// Where the words of a scale stand, and which names a chart has.
import type { Chart, Series } from "../Chart.ts"
import { widthOf } from "../Scale.ts"
import type { Window } from "../Scene.ts"

export interface Tick {
  readonly value: number
  readonly place: number
  readonly text: string
  /** Which end of the words stands at the place. The words at the edges then stay inside the plot. */
  readonly anchor: "start" | "middle" | "end"
}

/** A part of one as a percent, as fine as a browser places things. `+ 0` turns -0 into 0. */
export const percent = (part: number): number => Math.round(part * 100_000) / 1000 + 0

/** Places the words, and leaves out the ones that would stand on the words before them. */
export const placedTicks = (
  values: ReadonlyArray<number>,
  texts: ReadonlyArray<string>,
  { from, to }: Window,
  width: number
): ReadonlyArray<Tick> => {
  const placed: Array<Tick> = []
  let end = -Infinity
  values.forEach((value, index) => {
    const text = texts[index]!
    const at = ((value - from) / (to - from)) * width
    const half = widthOf(text) / 2
    const anchor = at < half ? "start" : at > width - half ? "end" : "middle"
    const start = anchor === "start" ? at : anchor === "end" ? at - 2 * half : at - half
    if (start < end + 10) return
    end = start + 2 * half
    placed.push({ value, place: percent(at / width), text, anchor })
  })
  return placed
}

const hasEstimate = ({ estimated, estimateName }: Series): boolean => estimated !== undefined && estimateName !== undefined

/** Whether more than one mark has the same name for what is not settled, such as "Expected". */
const isShared = ({ all }: Chart, { estimateName }: Series): boolean =>
  all.filter((each) => hasEstimate(each) && each.estimateName === estimateName).length > 1

/** What the estimate of a mark is called where it is read. A name that marks share does not say which one it is. */
export const estimateTextOf = (chart: Chart, series: Series): string =>
  series.estimateName === undefined ? series.name : isShared(chart, series) ? `${series.name}, ${series.estimateName}` : series.estimateName

export interface Entry {
  readonly key: string
  readonly name: string
  readonly series: Series
  readonly isEstimate: boolean
}

/** The names that a legend has: each mark, with its estimate after it. A name that estimates share comes once, at the end. */
export const entriesOf = (chart: Chart, hidden: ReadonlyArray<string>): ReadonlyArray<Entry> => {
  const shared = new Map<string, Entry>()
  const own = chart.all.flatMap((series): ReadonlyArray<Entry> => {
    const entry = { key: series.name, name: series.name, series, isEstimate: false }
    const { estimateName } = series
    if (estimateName === undefined || !hasEstimate(series) || hidden.includes(series.name)) return [entry]
    if (!isShared(chart, series)) return [entry, { key: `${series.name} estimate`, name: estimateName, series, isEstimate: true }]
    // It belongs to no one mark, so it has the colour of none.
    shared.set(estimateName, { key: `estimate ${estimateName}`, name: estimateName, series: { ...series, color: undefined, tone: 0 }, isEstimate: true })
    return [entry]
  })
  return [...own, ...shared.values()]
}
