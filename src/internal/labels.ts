// Where the words of a scale stand, and which names a chart has.
import type { Chart, Series } from "../Chart.ts"
import type { Label } from "../Scale.ts"
import { widthOf } from "../Scale.ts"
import type { Window } from "../Scene.ts"

export interface Tick {
  readonly value: number
  /** Where the tick stands, in percents. */
  readonly place: number
  readonly text: string
  /** What stands under the words: the day of an hour, or the year of a month. Empty where it is the same as before. */
  readonly under: string
  /** Where the middle of the words stands. At an edge they are moved just so far that they stay inside. */
  readonly middle: number
}

/** A part of one as a percent, as fine as a browser places things. `+ 0` turns -0 into 0. */
export const percent = (part: number): number => Math.round(part * 100_000) / 1000 + 0

/** The least room between two words, in pixels. */
const apart = 12

/** Ticks that a scale could have. */
export interface Candidate {
  readonly values: ReadonlyArray<number>
  readonly labels: ReadonlyArray<Label>
}

/** Places the words of ticks. When two of them would stand on each other, it gives back `undefined`, or leaves out the second with `canSkip`. */
export const placed = ({ labels, values }: Candidate, { from, to }: Window, width: number, canSkip = false): ReadonlyArray<Tick> | undefined => {
  const all: Array<Tick> = []
  let end = -Infinity
  let endUnder = -Infinity
  for (const [i, value] of values.entries()) {
    const { text, under } = labels[i]!
    const at = ((value - from) / (to - from)) * width
    const half = Math.max(widthOf(text), widthOf(under)) / 2
    // In a plot that is narrower than the words, they stand in the middle.
    const middle = Math.max(Math.min(half, width / 2), Math.min(width - Math.min(half, width / 2), at))
    const start = middle - widthOf(text) / 2
    if (start < end + apart) {
      if (canSkip) continue
      return undefined
    }
    end = start + widthOf(text)
    // Two days so near each other: the later one says more, since the rest of the scale belongs to it.
    if (under !== "" && middle - widthOf(under) / 2 < endUnder + apart) all.push({ ...all.pop()!, under: "" })
    if (under !== "") endUnder = middle + widthOf(under) / 2
    all.push({ value, place: percent(at / width), text, under, middle: percent(middle / width) })
  }
  return all
}

/**
 * The ticks of a scale: the most that have room, with one step for all of them. `candidates` gives some from about `most` down. The
 * first try nearly always fits. Only a scale that would have fewer than two, and say nothing, is tried again with less air.
 */
export const chosen = (candidates: (most: number) => Iterable<Candidate>, window: Window, width: number): ReadonlyArray<Tick> => {
  let best: ReadonlyArray<Tick> = []
  let crowded: Candidate | undefined
  for (const room of [62, 40, 24]) {
    for (const candidate of candidates(Math.max(2, width / room))) {
      const ticks = candidate.values.length === 0 ? [] : placed(candidate, window, width)
      if (ticks === undefined) {
        crowded = candidate
        continue
      }
      if (ticks.length > 1) return ticks
      if (best.length === 0) best = ticks
      break
    }
  }
  // One step has too many words, and the next one has none in view. Then one of them says more than nothing.
  return best.length > 0 || crowded === undefined ? best : placed(crowded, window, width, true)!
}

/** A name that has room in some pixels. It is whole where it is read. */
export const shortened = (name: string, room: number): string => {
  let width = 0
  let kept = ""
  // Letter by letter, and no further than there is room: a name can be a whole letter long.
  for (const letter of name) {
    width += widthOf(letter)
    if (width > room) return `${kept.trimEnd()}…`
    if (width <= room - 12 || kept === "") kept += letter
  }
  return name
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
    const entry = { key: `mark ${series.name}`, name: series.name, series, isEstimate: false }
    const { estimateName } = series
    if (estimateName === undefined || !hasEstimate(series) || hidden.includes(series.name)) return [entry]
    if (!isShared(chart, series)) return [entry, { key: `estimate of ${series.name}`, name: estimateName, series, isEstimate: true }]
    // It belongs to no one mark, so it has the colour of none.
    shared.set(estimateName, { key: `estimate ${estimateName}`, name: estimateName, series: { ...series, color: undefined, tone: 0 }, isEstimate: true })
    return [entry]
  })
  return [...own, ...shared.values()]
}
