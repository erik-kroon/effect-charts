/**
 * Values in rows and columns, for a `Heatmap`.
 *
 * ```ts
 * const errors = Grid.make(rows, {
 *   column: (row) => row.hour,
 *   row: (row) => row.service,
 *   value: (row) => row.errors
 * })
 * ```
 *
 * Each value has one of a few steps of colour, from the lowest to the highest. A place with no row, or whose value nobody knows,
 * has no colour, and is said to be missing.
 */
import * as Equal from "effect/Equal"
import * as Hash from "effect/Hash"
import * as Schema from "effect/Schema"
import type { Tick } from "./internal/labels.ts"
import { percent, placedTicks } from "./internal/labels.ts"
import type { YScale } from "./Scale.ts"
import { numberText, widthOf } from "./Scale.ts"
import type { Size } from "./Scene.ts"

/** How many steps of colour there are. More could not be told apart. */
export const steps = 12

export interface Options<in A> {
  readonly column: (row: A, index: number) => string
  readonly row: (row: A, index: number) => string
  readonly value: (row: A, index: number) => number | null
  /** The columns from left to right, and the rows from the top. Without them, they come in the order of the data. */
  readonly columns?: ReadonlyArray<string>
  readonly rows?: ReadonlyArray<string>
  /** `Log.log` gives each ten the same number of steps, for values that are far apart. */
  readonly scale?: YScale
  /** The ends of the colours. Without it, the lowest and the highest value. */
  readonly domain?: readonly [from: number, to: number]
  /** Writes a value. */
  readonly format?: (value: number) => string
  readonly locale?: string
  readonly missing?: string
}

export class Grid {
  readonly columns: ReadonlyArray<string>
  readonly rows: ReadonlyArray<string>
  /** The values, row after row. NaN is one that nobody knows. */
  readonly values: Float64Array
  readonly low: number
  readonly high: number
  readonly missing: string
  readonly write: (value: number) => string
  readonly #place: (value: number) => number

  constructor(fields: Pick<Grid, "columns" | "rows" | "values" | "low" | "high" | "missing" | "write"> & { readonly place: (value: number) => number }) {
    this.columns = fields.columns
    this.rows = fields.rows
    this.values = fields.values
    this.low = fields.low
    this.high = fields.high
    this.missing = fields.missing
    this.write = fields.write
    this.#place = fields.place
  }

  valueAt(column: number, row: number): number {
    return this.values[row * this.columns.length + column]!
  }

  textAt(column: number, row: number): string {
    const value = this.valueAt(column, row)
    return value === value ? this.write(value) : this.missing
  }

  /** The step of colour of a value, from 0. A value with no place on the scale, such as zero on a scale of tens, has the first. */
  stepOf(value: number): number {
    const [low, high, at] = [this.#place(this.low), this.#place(this.high), this.#place(value)]
    if (at !== at || high <= low) return at === at && high <= low ? steps - 1 : 0
    return Math.min(steps - 1, Math.max(0, Math.floor(((at - low) / (high - low)) * steps)))
  }

  get isEmpty(): boolean {
    return this.values.every((value) => value !== value)
  }

  [Equal.symbol](that: Equal.Equal): boolean {
    return this === that
  }

  [Hash.symbol](): number {
    return Hash.string("effect-charts/Grid")
  }
}

export const GridSchema: Schema.declare<Grid> = Schema.declare((value): value is Grid => value instanceof Grid)

/** Reads the rows into a grid. Two rows for the same place are an error, since one of them would be lost. */
export const make = <A>(data: ArrayLike<A>, options: Options<A>): Grid => {
  const { domain, locale = "en", missing = "No data", scale } = options
  const names = (given: ReadonlyArray<string> | undefined, of: (row: A, index: number) => string) =>
    given ?? [...new Set(Array.from(data, of))]
  const columns = names(options.columns, options.column)
  const rows = names(options.rows, options.row)
  const columnAt = new Map(columns.map((name, i) => [name, i]))
  const rowAt = new Map(rows.map((name, i) => [name, i]))
  const values = new Float64Array(columns.length * rows.length).fill(NaN)
  const seen = new Uint8Array(values.length)
  const place = scale?.place ?? ((value: number) => value)
  let low = Infinity
  let high = -Infinity
  Array.from(data, (each, index) => {
    const [columnName, rowName] = [options.column(each, index), options.row(each, index)]
    const [column, row] = [columnAt.get(columnName), rowAt.get(rowName)]
    // A row or a column that was not asked for.
    if (column === undefined || row === undefined) return
    const at = row * columns.length + column
    if (seen[at] === 1) throw new RangeError(`Grid.make: there are two rows for "${columnName}" and "${rowName}"`)
    seen[at] = 1
    const value = options.value(each, index)
    if (value === null || !Number.isFinite(value)) return
    values[at] = value
    if (Number.isNaN(place(value))) return
    low = Math.min(low, value)
    high = Math.max(high, value)
  })
  const ends = domain ?? (low <= high ? [low, high] : [0, 0])
  return new Grid({ columns, rows, values, low: ends[0], high: ends[1], missing, write: options.format ?? numberText(locale), place })
}

export interface GridScene extends Size {
  readonly grid: Grid
  /** One path for each step of colour, for all the cells that have it. */
  readonly layers: ReadonlyArray<{ readonly step: number; readonly d: string }>
  /** The cells whose value nobody knows, and a line across each of them. */
  readonly missing: { readonly outline: string; readonly hatching: string }
  /** The names of the columns and of the rows, as the ticks of a chart. */
  readonly xTicks: ReadonlyArray<Tick>
  readonly yTicks: ReadonlyArray<Tick>
}

const round = (value: number): number => Math.round(value * 10) / 10

/** The longest name of a row, in pixels. A longer one is cut, and is whole where it is read. */
const longest = 140

const short = (name: string): string => {
  if (widthOf(name) <= longest) return name
  let end = name.length
  while (end > 1 && widthOf(name.slice(0, end)) > longest - 10) end--
  return `${name.slice(0, end)}…`
}

const made = new WeakMap<Grid, GridScene>()

/** The scene of a grid at a size. The last one is kept, so a view can call this on every render. */
export const sceneOf = (grid: Grid, size: Size): GridScene => {
  const [width, height] = [Math.max(1, Math.round(size.width)), Math.max(1, Math.round(size.height))]
  const kept = made.get(grid)
  if (kept !== undefined && kept.width === width && kept.height === height) return kept
  const [columns, rows] = [grid.columns.length, grid.rows.length]
  const [wide, tall] = [width / Math.max(1, columns), height / Math.max(1, rows)]
  // A pixel or two between the cells, while they are large enough to have it.
  const gap = Math.min(2, Math.floor(Math.min(wide, tall) / 5))
  const paths = new Array<string>(steps + 1).fill("")
  let hatching = ""
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const value = grid.valueAt(column, row)
      const [x, y] = [round(column * wide), round(row * tall)]
      const [w, h] = [round((column + 1) * wide) - x - gap, round((row + 1) * tall) - y - gap]
      paths[value === value ? grid.stepOf(value) : steps] += `M${x} ${y}h${round(w)}v${round(h)}h${round(-w)}Z`
      if (value !== value && Math.min(w, h) >= 6) hatching += `M${x} ${round(y + h)}L${round(x + w)} ${y}`
    }
  }
  const every = Math.max(1, Math.ceil(16 / tall))
  const scene: GridScene = {
    grid,
    width,
    height,
    layers: paths.slice(0, steps).flatMap((d, step) => (d === "" ? [] : [{ step, d }])),
    missing: { outline: paths[steps]!, hatching },
    xTicks: placedTicks(grid.columns.map((_, i) => i + 0.5), grid.columns, { from: 0, to: Math.max(1, columns) }, width),
    yTicks: grid.rows.flatMap((name, i) => (i % every === 0 ? [{ value: i, place: percent((i + 0.5) / rows), text: short(name), anchor: "end" as const }] : []))
  }
  made.set(grid, scene)
  return scene
}
