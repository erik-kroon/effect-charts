// The ticks that a scale of x can have. Each kind of scale brings its own, so that a chart over time carries neither numbers nor names.
import type { Chart } from "../Chart.ts"
import type { Format } from "../Format.ts"
import type { Label } from "../Scale.ts"
import { finestOf, numberTexts, stepOf, ticks, timeLabels, timeSteps, timeTicks, widthOf } from "../Scale.ts"
import type { Window } from "../Scene.ts"
import type { Candidate } from "./labels.ts"
import { shortened } from "./labels.ts"
import { rowsIn } from "./rows.ts"

/** What a kind of scale can do. */
export interface TicksOf {
  /** The ticks that it could have, from the most to the fewest. */
  readonly candidates: (chart: Chart, window: Window, width: number, most: number, finest: number) => Iterable<Candidate>
  /** The words of places that an app gave. */
  readonly words: (chart: Chart, all: ReadonlyArray<number>) => ReadonlyArray<Label>
}

export const plain = (text: string): Label => ({ text, under: "" })

export /** The words of the ticks of a scale. A format that writes two of them the same is not fine enough for it, so they are plain numbers then. */
const tickTexts = (format: Format | undefined, values: ReadonlyArray<number>, locale: string, canBeYears = false): ReadonlyArray<string> => {
  const own = format === undefined ? [] : format.ticks?.(values) ?? values.map((value) => format.write(value, { fine: 0 }))
  return new Set(own).size === values.length ? own : numberTexts(values, locale, canBeYears)
}

const words: TicksOf["words"] = ({ locale, xFormat }, all) => tickTexts(xFormat, all, locale, true).map(plain)

export const times: TicksOf = {
  *candidates(chart, { from, to }, _, most, finest) {
    const wide = to - from
    for (const step of timeSteps) {
      if (step[0] < Math.max(wide / most, finest)) continue
      const all = timeTicks(from, to, step, chart.zone)
      const labels = timeLabels(all.map(({ local }) => local), chart.locale, step[3])
      let before = ""
      yield {
        values: all.map(({ at }) => at),
        // On the night when summer time ends, an hour is there twice, and what is under it says which one it is.
        labels: labels.map((label, i) => {
          const note = chart.zone?.note?.(all[i]!.at) ?? ""
          const isNew = note !== "" && note !== before
          before = note
          return isNew ? { ...label, under: `${label.under} ${note}`.trim() } : label
        })
      }
    }
  },
  words: ({ locale, zone }, all) => {
    const local = Float64Array.from(all, zone?.toLocal ?? ((at) => at))
    return timeLabels([...local], locale, finestOf(local))
  }
}

export const numbers: TicksOf = {
  *candidates(chart, { from, to }, _, most, finest) {
    const wide = to - from
    for (let count = most; count >= 0.5; count /= 1.5) {
      const step = Math.max(finest, chart.xFormat?.step?.(wide / count) ?? stepOf(0, wide, count))
      const values = ticks(from, to, count, step)
      yield { values, labels: tickTexts(chart.xFormat, values, chart.locale, true).map(plain) }
    }
  },
  words
}

export const names: TicksOf = {
  *candidates(chart, { from, to }, width) {
    const [first, last] = rowsIn(chart, { from, to })
    const count = Math.max(1, last - first)
    const room = Math.max(72, width / count - 12)
    let longest = 0
    for (let i = first; i < last; i++) longest = Math.max(longest, widthOf(chart.nameAt?.(i) ?? ""))
    // As many as their words have room for, so short names all stand there on a phone too.
    for (let every = Math.max(1, Math.ceil((count * (Math.min(longest, room) + 12)) / width)); every <= count; every++) {
      const values = Array.from({ length: Math.ceil(count / every) }, (_, i) => first + i * every)
      yield { values, labels: values.map((i) => ({ text: shortened(chart.nameAt?.(i) ?? "", room), under: "" })) }
    }
  },
  words
}
