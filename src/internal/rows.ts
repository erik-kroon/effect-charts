// Which rows are where on x: in view, nearest to a place, and up to when each of them goes.
import type { Chart } from "../Chart.ts"
import type { Window } from "../Scene.ts"
import type { Range } from "./path.ts"
import * as path from "./path.ts"

export const day = 86_400_000

/** The code that bars came with, when there are some. */
export const barsIn = ({ series }: Chart) => series.find(({ code }) => code?.bars !== undefined)?.code!.bars

/** The row that is nearest to a place on x. A row that is a part of x is there from its start up to its end. */
export const rowNear = ({ ends, xs }: Chart, x: number): number => {
  if (ends === undefined) return path.nearest(xs, x)
  const row = Math.max(0, path.upperBound(xs, x) - 1)
  return row + 1 < xs.length && xs[row + 1]! - x < x - ends[row]! ? row + 1 : row
}

/** Where a row ends. A row that is written as a day is all of that day, and so is a week or a month. */
export const endOf = ({ ends, finest, step, xs, zone }: Chart, row: number): number => {
  if (ends !== undefined) return ends[row]!
  const [at, length] = [xs[row]!, Math.max(step, finest)]
  // A day can have 23 or 25 hours, and the step is of the shortest month.
  return Math.min(xs[row + 1] ?? Infinity, length > 1.5 * day ? at + 1.11 * length : zone === undefined ? at + day : zone.toUtc(zone.toLocal(at) + day))
}

export const isOfDays = ({ finest, kind }: Chart): boolean => kind === "time" && finest >= day

/** The positions of the rows in a part of x, from the first up to but not with the last. */
export const rowsIn = ({ ends, xs }: Chart, { from, to }: Window): Range => {
  // A row that is a part of x is in view when some of it is, and not when it only ends where the view starts.
  return ends === undefined ? path.within(xs, from, to) : [path.upperBound(ends, from), path.lowerBound(xs, to)]
}

/** Whether each row has as much room as the step between two of them, and not only a place. */
export const hasRoom = ({ ends, series }: Chart): boolean => ends === undefined && series.some(({ kind }) => kind === "bar" || kind === "cell")

/**
 * The rows that can be seen in a part of x: also a bar that is only partly in it. A bar has less ink than room, and one that has only some
 * of its empty room in view is not there. It would else give the scale a height that nobody can see a reason for.
 */
export const rowsSeen = (chart: Chart, { from, to }: Window, width: number): Range => {
  if (!hasRoom(chart)) return rowsIn(chart, { from, to })
  const across = width / (to - from)
  const half = chart.series.some(({ kind }) => kind === "cell") ? chart.step / 2 : Math.max(0, barsIn(chart)!.inkOf(chart, across) / 2 - 1) / across
  // A thin bar has no width to speak of, and one that stands on the edge itself is in view.
  return half === 0 ? path.within(chart.xs, from, to) : [path.upperBound(chart.xs, from - half), path.lowerBound(chart.xs, to + half)]
}
