// Where bars stand. It comes with the mark, so that a chart with no bars does not carry it.
import type { Chart, Series } from "../Chart.ts"
import type { Range, Stand, View } from "./path.ts"
import * as path from "./path.ts"

/**
 * Where the bars of a mark stand, in pixels. It is worked out once, so what is drawn, pressed, labelled and called missing is at one place.
 * Each row has room at `offset` from its place, as wide as `width`.
 */
export interface Slot extends Stand {
  readonly rows: ReadonlyArray<number>
  readonly offset: number
  readonly width: number
}

/** A bar thinner than this cannot be told from the one beside it. */
export const thinnest = 1.5

/** With less room than its bars need, a part of the plot shows only the row that reaches the furthest, so nothing high is lost. */
const furthest = (chart: Chart, group: ReadonlyArray<Series>, [first, last]: Range, view: View, cell: number, isThin: (row: number) => boolean): Int32Array => {
  const rows = new Int32Array(Math.ceil(view.width / cell)).fill(-1)
  const reach = new Float64Array(rows.length).fill(-1)
  for (let i = first; i < last; i++) {
    const place = path.placeX(view, chart.xs[i]!)
    if (place < 0 || place > view.width || !isThin(i)) continue
    // The last row can stand on the edge itself.
    const at = Math.min(rows.length - 1, Math.floor(place / cell))
    let sum = -1
    for (const { values } of group) {
      const value = Math.abs(values[i]!)
      if (value === value) sum = Math.max(0, sum) + value
    }
    if (sum > reach[at]!) {
      reach[at] = sum
      rows[at] = i
    }
  }
  return rows
}

/**
 * The bars of a row stand beside each other, and together take most of its room. A bar is not thicker than its mark says. `across` is how many
 * pixels one of x has.
 */
const barsOf = ({ series, step }: Chart, across: number) => {
  const bars = series.filter(({ kind }) => kind === "bar")
  const groups = [...new Set(bars.map((series) => series.stack ?? series))].map((key) => bars.filter((series) => (series.stack ?? series) === key))
  const room = step * across
  const gap = room > 12 * groups.length ? 2 : 0
  const width = Math.min(Math.max(...bars.map(({ width = 24 }) => width)), (room * 0.72 - gap * (groups.length - 1)) / Math.max(1, groups.length))
  return { groups, gap, width, all: groups.length * width + (groups.length - 1) * gap }
}

/** Where each bar stands. */
export const slotsOf = (chart: Chart, view: View, range: Range): ReadonlyMap<Series, Slot> => {
  const across = view.width / (view.toX - view.fromX)
  const { all, gap, groups, width } = barsOf(chart, across)
  const { ends, xs } = chart
  // Rows that are parts of x have bars as wide as themselves, but for a pixel between two of them.
  const shareOf = (row: number) => ends === undefined ? width : ((ends[row]! - xs[row]!) * across) / groups.length - 1
  const isThin = (row: number) => shareOf(row) < thinnest
  const cell = 2 * groups.length
  return new Map(groups.flatMap((group, k) => {
    const [rows, lefts, widths]: [Array<number>, Array<number>, Array<number>] = [[], [], []]
    const offset = -all / 2 + k * (width + gap)
    const add = (row: number, left: number, width: number) => {
      rows.push(row)
      lefts.push(left)
      widths.push(width)
    }
    let hasThin = false
    for (let i = range[0]; i < range[1]; i++) {
      if (isThin(i)) {
        hasThin = true
        // Without ends, all of them are.
        if (ends === undefined) break
        continue
      }
      const at = path.placeX(view, xs[i]!)
      if (ends === undefined) add(i, at + offset, width)
      else add(i, at + k * (shareOf(i) + 1) + 0.5, shareOf(i))
    }
    if (hasThin) furthest(chart, group, range, view, cell, isThin).forEach((row, at) => row >= 0 && add(row, at * cell + 2 * k, thinnest))
    return group.map((series): [Series, Slot] => [series, { rows, lefts, widths, offset, width: ends === undefined && width < thinnest ? 0 : width }])
  }))
}

/** How many pixels the bars of a row have together. */
export const inkOf = (chart: Chart, across: number): number => barsOf(chart, across).all
