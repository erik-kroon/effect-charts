/**
 * Values in rows and columns, for a `Heatmap`.
 *
 * ```ts
 * const requests = Grid.make(cells, {
 *   column: Chart.time((cell) => cell.at, { every: 300_000 }),
 *   row: (cell) => cell.service,
 *   value: (cell) => cell.count,
 *   name: "Requests"
 * })
 * ```
 *
 * Columns are places on x, like the rows of a chart, or names. Zero has no colour. What is above it has one of twelve steps of a
 * colour, and what is below has another colour. A place whose value nobody knows is marked, so that it does not look like a low one.
 */
import * as Equal from "effect/Equal"
import * as Schema from "effect/Schema"
import type { Chart, Code, Mark, Notes, Time, X } from "./Chart.ts"
import * as Charts from "./Chart.ts"
import type { Write } from "./Format.ts"
import type { Tick } from "./internal/labels.ts"
import { percent, shortened } from "./internal/labels.ts"
import { placeX, round } from "./internal/path.ts"
import type { YScale } from "./Scale.ts"
import type { Scene } from "./Scene.ts"
import { inView } from "./Scene.ts"
import type { Words } from "./Words.ts"
import type { Zone } from "./Zone.ts"

/** How many steps each colour has. More could not be told apart. */
export const steps = 12

export interface Options<in A> {
  /** Where a value stands from left to right: a place on x, or a name. */
  readonly column: X<A> | ((row: A, index: number) => string)
  readonly row: (row: A, index: number) => string
  /** `null` is a value that nobody knows. */
  readonly value: (row: A, index: number) => number | null
  /** What the values are, such as "Requests". */
  readonly name?: string
  /** Every row from the top, and every column when they are names. Without them, they come in the order of the data. */
  readonly rows?: ReadonlyArray<string>
  readonly columns?: ReadonlyArray<string>
  /** `Log.log` gives each ten the same number of steps, for values that are far apart. */
  readonly scale?: YScale
  /** The ends of the colours. Without it, the lowest and the highest value. */
  readonly domain?: readonly [from: number, to: number]
  /**
   * The colour of what is above zero, in twelve strengths: a CSS colour, or "critical", "warning" or "good". Or steps of your own, from the faintest to
   * the strongest. Without it, it is the first colour of the theme.
   */
  readonly color?: Steps
  /** The same for what is below zero. Without it, the second colour of the theme. */
  readonly below?: Steps
  /** What was true for a while, and what happened, as in a chart: `Notes.make({ periods, events })`. */
  readonly notes?: Notes
  readonly format?: Write
  readonly locale?: string
  readonly zone?: Zone
  readonly words?: Partial<Words>
}

/** A colour in twelve strengths, or steps of your own from the faintest to the strongest. */
export type Steps = string | ReadonlyArray<string>

type Fields = Pick<Grid, "chart" | "low" | "high" | "name" | "color" | "below">

export class Grid {
  /** The columns as the rows of a chart, with a mark for each row of the grid. */
  declare readonly chart: Chart
  declare readonly low: number
  declare readonly high: number
  declare readonly name: string | undefined
  declare readonly color: Steps | undefined
  declare readonly below: Steps | undefined
  readonly #place: (value: number) => number

  constructor(fields: Fields, place: (value: number) => number) {
    Object.assign(Equal.byReferenceUnsafe(this), fields)
    this.#place = place
  }

  get rows(): ReadonlyArray<string> {
    return this.chart.series.map(({ name }) => name)
  }

  /** The step of colour of a value: 1 to 12 above zero, -1 to -12 below, and 0 for zero or for what has no place on the scale. Steps of your own go as far as there are. */
  stepOf(value: number): number {
    const at = this.#place(Math.abs(value))
    if (at !== at) return 0
    // With values on both sides of zero, the same distance from it has the same strength.
    const [near, far] = this.low < 0 && this.high > 0
      ? [this.#place(0), this.#place(Math.max(-this.low, this.high))]
      : [this.#place(Math.min(Math.abs(this.low), Math.abs(this.high))), this.#place(Math.max(Math.abs(this.low), Math.abs(this.high)))]
    const from = near === near ? near : 0
    const own = value < 0 ? this.below : this.color
    const most = typeof own === "object" ? own.length : steps
    const strength = far > from ? Math.ceil(((at - from) / (far - from)) * most - 1e-9) : most
    return Math.sign(value) * Math.min(most, Math.max(1, strength))
  }

  /** The colour of a step, or `undefined` for the one of the theme, and how much of it the step has, from 0 to 1. */
  toneOf(step: number): { readonly color: string | undefined; readonly strength: string } {
    const own = step < 0 ? this.below : this.color
    return typeof own === "object" ? { color: own[Math.abs(step) - 1], strength: "1" } : { color: own, strength: strengthOf(step) }
  }

  get isEmpty(): boolean {
    return this.chart.isEmpty
  }
}

export const GridSchema: Schema.declare<Grid> = Schema.declare((value): value is Grid => value instanceof Grid)

/** More cells than this would fill the memory, and nobody could see them. */
const mostCells = 4_000_000

const laneOf = ({ series }: Chart, down: number): number => Math.min(series.length - 1, Math.max(0, Math.floor(down * series.length)))

const code: Code = {
  cells: {
    laneOf,
    downAfter: (chart, key, down) => (laneOf(chart, down) + (key === "ArrowUp" ? -0.5 : key === "ArrowDown" ? 1.5 : 0.5)) / chart.series.length,
    said: ({ items, text }, { name }) => `${name}, ${text}: ${items.find(({ series }) => series.name === name)?.text ?? ""}`
  }
}

/** Reads the rows into a grid. Two rows for the same place are an error, since one of them would be lost. */
export const make = <A>(data: ArrayLike<A>, options: Options<A>): Grid => {
  const { domain, format, locale, notes, scale, words, zone } = options
  const x: X<A> = typeof options.column === "function" ? Charts.category(options.column) : options.column
  const all = Array.from(data, (each, index) => ({
    each,
    row: options.row(each, index),
    at: x.name !== undefined ? x.name(each, index) : x.at instanceof Float64Array ? x.at[index]! : x.at!(each, index),
    to: x.to?.(each, index),
    value: options.value(each, index)
  }))
  const keyOf = (at: Time | string) => (typeof at === "object" ? ("epochMilliseconds" in at ? at.epochMilliseconds : at.getTime()) : at)
  const columns = new Map<string | number, { readonly at: Time | string; readonly to: Time | undefined; readonly index: number }>()
  for (const name of options.columns ?? []) columns.set(name, { at: name, to: undefined, index: columns.size })
  for (const { at, to } of all) {
    const key = keyOf(at)
    if (!columns.has(key) && options.columns === undefined) columns.set(key, { at, to, index: columns.size })
  }
  const names = options.rows ?? [...new Set(all.map(({ row }) => row))]
  if (columns.size * names.length > mostCells) {
    throw new RangeError(`Grid.make: ${columns.size} columns and ${names.length} rows are more cells than anyone can see. Put values together first`)
  }
  const lanes = new Map(names.map((name) => [name, new Float64Array(columns.size).fill(NaN)]))
  const seen = new Map(names.map((name) => [name, new Uint8Array(columns.size)]))
  const place = scale?.place ?? ((value: number) => value)
  let low = Infinity
  let high = -Infinity
  for (const { at, row, value } of all) {
    const [column, lane] = [columns.get(keyOf(at)), lanes.get(row)]
    // One wrong letter in a name would leave its values out, and nobody would know.
    if (column === undefined || lane === undefined) {
      throw new RangeError(`Grid.make: "${lane === undefined ? row : keyOf(at)}" is not one of the ${lane === undefined ? "rows" : "columns"} that you gave. Leave out its values first if you do not want them`)
    }
    if (seen.get(row)![column.index] === 1) throw new RangeError(`Grid.make: there are two rows for "${keyOf(at)}" and "${row}"`)
    seen.get(row)![column.index] = 1
    if (value === null || !(Math.abs(value) < 1e300)) continue
    lane[column.index] = value
    if (Number.isNaN(place(Math.abs(value)))) continue
    low = Math.min(low, value)
    high = Math.max(high, value)
  }
  const ends = domain ?? (low <= high ? [low, high] : [0, 0])
  if (domain !== undefined && !(place(domain[0]) < place(domain[1]))) {
    throw new RangeError(`Grid.make: a domain has to go up, not from ${domain[0]} to ${domain[1]}. A scale of tens has no zero`)
  }
  type Column = { readonly at: Time | string; readonly to: Time | undefined; readonly index: number }
  const chart = Charts.make<Column>([...columns.values()], {
    x: {
      ...x,
      at: x.name === undefined ? ({ at }) => at as Time : undefined,
      name: x.name === undefined ? undefined : ({ at }) => String(at),
      to: x.to === undefined ? undefined : ({ to }) => to!
    },
    y: format === undefined ? {} : { format },
    marks: names.map((name): Mark<Column> => ({ kind: "cell", code, options: { name, y: ({ index }) => lanes.get(name)![index]! } })),
    ...(notes !== undefined && { notes }),
    ...(locale !== undefined && { locale }),
    ...(zone !== undefined && { zone }),
    ...(words !== undefined && { words })
  })
  return new Grid({ chart, low: ends[0], high: ends[1], name: options.name, color: options.color, below: options.below }, place)
}

/** How much of the colour a step has. The first can still be seen. */
export const strengthOf = (step: number): string => String(Math.round((0.12 + (0.88 * (Math.abs(step) - 1)) / (steps - 1)) * 100) / 100)

/**
 * The steps from the lowest value to the highest, with 0 for zero, which has no colour. With values on both sides of zero, one side may have
 * only the first few.
 */
export const rampOf = (grid: Grid): ReadonlyArray<number> => {
  const { high, low } = grid
  const from = low < 0 ? grid.stepOf(low) : low === 0 ? 0 : 1
  const to = high > 0 ? grid.stepOf(high) : high === 0 ? 0 : -1
  return Array.from({ length: to - from + 1 }, (_, i) => from + i)
}

/** Whether a cell has a value that nobody knows. */
export const hasMissing = ({ chart }: Grid): boolean => chart.series.some(({ unknown }) => unknown > 0)

export interface GridScene {
  readonly grid: Grid
  readonly scene: Scene
  /** One path for each step of colour, for all the cells that have it. */
  readonly layers: ReadonlyArray<{ readonly step: number; readonly d: string }>
  /** The cells whose value nobody knows, and a line across each of them. */
  readonly missing: { readonly outline: string; readonly hatching: string }
  /** The names of the rows, as the ticks of a chart. */
  readonly yTicks: ReadonlyArray<Tick>
}

/** The longest name of a row, in pixels. */
const longest = 140

/** A cell smaller than this cannot be seen. It then stands for the strongest of the ones that it covers. */
const least = 3

const made = new WeakMap<Scene, GridScene>()

/** The cells of a grid, for the part of x and the size of a scene of its chart. The last one is kept, so a view can call this on every render. */
export const sceneOf = (grid: Grid, scene: Scene): GridScene => {
  const kept = made.get(scene)
  if (kept?.grid === grid) return kept
  const { chart, height, letters, width, window } = scene
  const { ends, series, step, xs } = chart
  const view = { width, height, fromX: window.from, toX: window.to, fromY: 0, toY: 1 }
  const [first, last] = scene.isDraft ? [0, 0] : inView(scene)
  const tall = height / Math.max(1, series.length)
  const lanes = Math.max(1, Math.ceil(least / tall))
  const paths = new Map<number, string>()
  let outline = ""
  let hatching = ""
  for (let lane = 0; lane < series.length; lane += lanes) {
    const y = round(lane * tall)
    const bottom = round(Math.min(height, (lane + lanes) * tall))
    for (let i = first; i < last;) {
      const from = placeX(view, ends === undefined ? xs[i]! - step / 2 : xs[i]!)
      let to = from
      let strongest = NaN
      // Cells that share a few pixels are one.
      do {
        to = placeX(view, ends === undefined ? xs[i]! + step / 2 : ends[i]!)
        for (let k = lane; k < Math.min(series.length, lane + lanes); k++) {
          const value = series[k]!.values[i]!
          if (value === value && !(Math.abs(value) <= Math.abs(strongest))) strongest = value
        }
        i++
      } while (i < last && to - from < least)
      const [left, right] = [Math.max(0, round(from)), Math.min(width, round(to))]
      // A pixel or two between the cells, while they are large enough to have it.
      const gap = Math.min(2, Math.max(0, Math.floor(Math.min(right - left, bottom - y) / 5)))
      const [w, h] = [round(right - left - gap), round(bottom - y - gap)]
      if (w <= 0) continue
      const d = `M${left} ${y}h${w}v${h}h${round(-w)}Z`
      if (strongest !== strongest) {
        outline += d
        if (Math.min(w, h) >= 6) hatching += `M${left} ${round(y + h)}L${round(left + w)} ${y}`
        continue
      }
      const at = grid.stepOf(strongest)
      if (at !== 0) paths.set(at, (paths.get(at) ?? "") + d)
    }
  }
  const every = Math.max(1, Math.ceil((16 * letters) / tall))
  const result: GridScene = {
    grid,
    scene,
    layers: [...paths].sort(([one], [other]) => one - other).map(([step, d]) => ({ step, d })),
    missing: { outline, hatching },
    yTicks: series.flatMap(({ name }, i) => {
      const place = percent((i + 0.5) / series.length)
      return i % every === 0 ? [{ value: i, place, middle: place, text: shortened(name, longest / letters), under: "" }] : []
    })
  }
  made.set(scene, result)
  return result
}
