/**
 * A chart at a size, as plain data: the paths, the ticks, and where everything stands. It knows no page, so it works on a
 * server and in a test. Draw it with `Draw`, or with your own elements.
 *
 * Places are percents of the plot from its top left corner, so what is drawn with them fits any width. Paths are in the
 * pixels of the scene, `width` by `height`.
 */
import type { Chart, Event, Period, Rule, Series, Ticks } from "./Chart.ts"
import type { Candidate, Tick } from "./internal/labels.ts"
import { chosen, estimateTextOf, percent, placed, shortened } from "./internal/labels.ts"
import type { Format } from "./Format.ts"
import { formatOf } from "./Format.ts"
import type { Slot } from "./internal/bars.ts"
import { thinnest } from "./internal/bars.ts"
import { extent } from "./internal/blocks.ts"
import type { Range, View } from "./internal/path.ts"
import * as path from "./internal/path.ts"
import type { Label } from "./Scale.ts"
import { finestOf, nice, numberTexts, stepOf, ticks, timeLabels, timeSteps, timeTicks, widthOf } from "./Scale.ts"

/** The part of x that is in view. */
export interface Window {
  readonly from: number
  readonly to: number
}

export interface Size {
  readonly width: number
  readonly height: number
  /** How large the letters are, against the usual 12 pixels. A person can make them larger, and the words then need more room. */
  readonly letters?: number
}

export type { Slot } from "./internal/bars.ts"
export type { Tick } from "./internal/labels.ts"

/** The paths of one mark. A path with nothing in it is an empty string. */
export interface Layer {
  readonly series: Series
  /** Whether the line has more points than there is room for. A thinner pen then shows more of it. */
  readonly isDense: boolean
  readonly area: string
  readonly line: string
  /** Values that stand alone between two gaps. Each is a line of no length, for a pen with round ends. */
  readonly points: string
  readonly estimate: { readonly area: string; readonly line: string; readonly points: string }
}

/** Events that stand so near each other that they are one mark. */
export interface EventMark {
  readonly place: number
  readonly events: ReadonlyArray<{ readonly event: Event; readonly at: number }>
  /** Its name, where there is room for all of it beside the line, and whether that is to the left. */
  readonly words: string | undefined
  readonly isLeft: boolean
}

export interface Scene extends Required<Size> {
  readonly chart: Chart
  /**
   * Whether it has only the scale of y, whose words decide how wide the plot is. In a browser, the first scene of a chart is measured before
   * anything is painted, so what is in it would be drawn for nobody.
   */
  readonly isDraft: boolean
  readonly window: Window
  /** Whether nothing that is in view has a known value. */
  readonly isEmpty: boolean
  /** Whether a mark goes on outside the plot, and has to be cut at its edge. */
  readonly isCut: boolean
  readonly from: number
  readonly to: number
  readonly xTicks: ReadonlyArray<Tick>
  readonly yTicks: ReadonlyArray<Tick>
  /** Where zero is, or `undefined` when the scale has no zero. */
  readonly zero: number | undefined
  readonly layers: ReadonlyArray<Layer>
  /** Where the bars of each mark stand. */
  readonly slots: ReadonlyMap<Series, Slot>
  /**
   * Where the words of a limit stand: how far down, and at which end. No two of them are on each other, or on a mark if that can be.
   * With more limits than there is room for, some have no words, and are named only in the table.
   */
  readonly rules: ReadonlyArray<{ readonly rule: Rule; readonly place: number; readonly words: string; readonly middle: number | undefined; readonly isLeft: boolean; readonly until: number | undefined }>
  /** `index` is the one in the periods of the chart. */
  readonly periods: ReadonlyArray<{ readonly period: Period; readonly index: number; readonly from: number; readonly width: number }>
  readonly events: ReadonlyArray<EventMark>
  /**
   * The places where a value should stand that nobody knows. They have no height, so they go over the whole plot. `fields`
   * are in percents, from left to right, and the paths draw them.
   */
  readonly missing: {
    readonly fields: ReadonlyArray<{ readonly from: number; readonly width: number }>
    readonly outline: string
    readonly hatching: string
  }
}

/** All of x that a chart has. */
export const wholeOf = (chart: Chart): Window => {
  const { domain, ends, kind, series, step, xs } = chart
  if (domain !== undefined) return domain
  if (ends !== undefined && ends.length > 0 && ends[ends.length - 1]! > xs[0]!) return { from: xs[0]!, to: ends[ends.length - 1]! }
  const hasBars = series.some(({ kind }) => kind === "bar" || kind === "cell")
  const first = xs[0] ?? 0
  const last = xs[xs.length - 1] ?? 0
  const room = hasBars || first === last ? (hasBars || kind !== "number" ? step / 2 : 0.5) : 0
  // Beside a very large number, a half is nothing at all.
  const least = first === last ? Math.abs(first) * 1e-9 : 0
  return { from: first - Math.max(room, least), to: last + Math.max(room, least) }
}

/** Where a line is on y at a place between two rows that are both known. */
const between = (chart: Chart, column: Float64Array, curve: Series["curve"], at: number, after: number): number => {
  const [from, to] = [column[after - 1], column[after]]
  if (from === undefined || to === undefined) return NaN
  if (curve === "step") return from === from && to === to ? from : NaN
  const [left, right] = [chart.middles[after - 1]!, chart.middles[after]!]
  return right === left ? to : from + ((at - left) / (right - left)) * (to - from)
}

/** The lowest and the highest place on y of what is in view, with the lines at the edges of the window. */
const foundIn = (chart: Chart, window: Window, width: number): readonly [number, number] => {
  const [barsIn, linesIn] = [rowsSeen(chart, window, width), rowsIn(chart, window)]
  let low = Infinity
  let high = -Infinity
  const widen = (one: number, other: number) => {
    // NaN is never less or more.
    if (one < low) low = one
    if (other > high) high = other
  }
  for (const series of chart.series) {
    // A bar on a scale without a zero stands on the floor, wherever that is.
    const isOnFloor = series.kind === "line" || series.kind === "dot" || (chart.y.scale !== undefined && series.kind !== "band")
    const isLine = series.kind !== "bar" && series.kind !== "cell" && series.kind !== "dot"
    const range = isLine ? linesIn : barsIn
    const isWhole = range[0] === 0 && range[1] === chart.length
    for (const column of isOnFloor ? [series.high] : [series.low, series.high]) {
      // What goes on below every plot does not say where one of them ends.
      const isCut = chart.y.scale !== undefined && column === series.low
      const found = isWhole && isOnFloor
        ? series.extent
        : extent(isCut ? column.subarray(...range).map((at) => (at > path.below ? at : NaN)) : column, isCut ? [0, range[1] - range[0]] : range)
      if (found !== undefined) widen(...found)
      if (isWhole || !isLine) continue
      // A line goes on to the edge from a row outside. Without this, a window between two rows would be empty.
      for (const [at, after] of [[window.from, range[0]], [window.to, range[1]]] as const) {
        const value = between(chart, column, series.curve, at, after)
        if (value > path.below / 1e9) widen(value, value)
      }
    }
  }
  return [low, high]
}

/** The scale of y before it is made round. */
const extentOf = (chart: Chart, found: readonly [number, number]): readonly [number, number] => {
  const { domain, include = [], scale, zero = true } = chart.y
  const place = scale?.place ?? ((value: number) => value)
  if (domain !== undefined) return [place(domain[0]), place(domain[1])]
  const always = [...include, ...chart.rules.flatMap(({ to = [], y }) => [y].concat(to)), ...(zero && scale === undefined ? [0] : [])]
    .map(place).filter((each) => each === each)
  const low = Math.min(...always, found[0])
  const high = Math.max(...always, found[1])
  if (low > high) return [0, 1]
  // Numbers that differ by less than one part in ten million are the same to a person. Else noise would fill the plot.
  const size = Math.max(Math.abs(low), Math.abs(high))
  if (high - low > size * 1e-7) return [low, high]
  if (scale !== undefined) return [low - 0.5, high + 0.5]
  return size === 0 ? [0, 1] : [low - size / 10, high + size / 10]
}

const day = 86_400_000

/** The code that bars came with, when there are some. */
const barsIn = ({ series }: Chart) => series.find(({ code }) => code?.bars !== undefined)?.code!.bars

const none = { area: "", line: "", points: "" }

/** A step goes on from the start of each row, and the one of the last row up to its end. */
const stepsOf = ({ ends, length, xs }: Chart, { high, low }: Series, last: number): readonly [xs: Float64Array, high: Float64Array, low: Float64Array, last: number] => {
  if (ends === undefined || last < length) return [xs, high, low, last]
  const longer = (column: Float64Array, end: number) => Float64Array.of(...column, end)
  return [longer(xs, ends[length - 1]!), longer(high, high[length - 1]!), longer(low, low[length - 1]!), last + 1]
}

const layerOf = (chart: Chart, series: Series, range: Range, view: View, slots: ReadonlyMap<Series, Slot>, tint = -1): Layer => {
  const { code, curve, dots, edge, ends, estimated, high, kind, low, parts, radius, tints } = series
  const rest = { series: tint > 0 ? tints!.series[tint - 1]! : series, isDense: false, estimate: none, ...none }
  // A row of a heatmap is drawn with the others, one path for each step of colour.
  if (kind === "cell") return rest
  // A mark with colours for its rows has a layer for each of them.
  const isDrawn = (isEstimate: boolean) => (index: number) => (estimated?.[index] === 1) === isEstimate && (tint < 0 || tints!.of[index] === tint)
  if (kind === "bar") {
    const isEnd = (index: number) => ends === undefined || ends[index] === 1
    const draw = (isEstimate: boolean) => code!.bars!.draw(low, high, view, slots.get(series)!, isEnd, isDrawn(isEstimate), radius)
    return { ...rest, area: draw(false), estimate: { ...none, area: estimated === undefined ? "" : draw(true) } }
  }
  if (dots !== undefined) {
    const draw = (isEstimate: boolean) => dots.draw(chart.middles, high, range, view, isDrawn(isEstimate))
    return { ...rest, isDense: range[1] - range[0] > 1000, points: draw(false), estimate: { ...none, points: estimated === undefined ? "" : draw(true) } }
  }
  const drawn = [false, true].map((isEstimate) => {
    const all = { ...none }
    for (const part of parts) {
      const first = Math.max(part.first, range[0])
      const last = Math.min(part.last, range[1])
      if (part.isEstimate !== isEstimate || first >= last) continue
      // An estimate starts at the last settled value. With nothing known after it, that value would look like a guess.
      if (isEstimate && !high.subarray(first, last).some((value, i) => estimated![first + i] === 1 && value === value)) continue
      const [xs, highs, lows, end] = curve === "step" ? stepsOf(chart, series, last) : [chart.middles, high, low, last]
      const made = path.line(xs, edge === high ? highs : edge, [first, edge === high ? end : last], view, curve)
      all.line += made.line
      all.points += made.alone
      if (kind === "band") {
        // The field of a range is faint, so its edges say how far it goes.
        const foot = path.line(xs, lows, [first, end], view, curve)
        all.line += foot.line
        all.points += foot.alone
      }
      if (kind !== "line") all.area += code!.area!(xs, lows, highs, [first, end], view, curve)
    }
    return all
  })
  return { series, isDense: path.isDense(range, view), ...drawn[0]!, estimate: drawn[1]! }
}

/** A field with less than this many pixels cannot be seen. */
const leastField = 2

const missingOf = (chart: Chart, range: Range, view: View, slots: ReadonlyMap<Series, Slot>) => {
  const sx = view.width / (view.toX - view.fromX)
  const { xs } = chart
  // Fields that touch are one field, also when they belong to two marks. Else their lines would lie on each other. They are
  // joined on the way, since a chart can have a million of them.
  const join = (all: Array<[number, number]>, from: number, to: number) => {
    const last = all[all.length - 1]
    if (last !== undefined && from <= last[1] + 0.5) last[1] = Math.max(last[1], to)
    else all.push([from, to])
  }
  const fields: Array<[number, number]> = []
  for (const series of chart.series) {
    if (series.unknown === 0 || series.kind === "cell") continue
    const slot = slots.get(series)
    const own: Array<[number, number]> = []
    for (let i = range[0]; i < range[1]; i++) {
      const value = series.values[i]!
      if (value === value || series.absent?.[i] === 1) continue
      const at = (xs[i]! - view.fromX) * sx
      const before = i === 0 ? at : (at + (xs[i - 1]! - view.fromX) * sx) / 2
      const after = i === xs.length - 1 ? at : (at + (xs[i + 1]! - view.fromX) * sx) / 2
      const end = chart.ends?.[i]
      const hasSlot = slot !== undefined && slot.width > 0
      const from = end !== undefined ? at : hasSlot ? at + slot.offset : before
      const to = end !== undefined ? (end - view.fromX) * sx : hasSlot ? from + slot.width : after
      // The last digit of a number can put a row on the edge a little outside of it.
      if (to < -0.01 || from > view.width + 0.01) continue
      // One row of very many has no width of its own. It would be missing, and nobody would see it.
      const [least, most] = [Math.min(view.width, Math.max(0, from)), Math.max(0, Math.min(view.width, to))]
      const start = most - least < leastField ? Math.max(0, Math.min(view.width - leastField, (least + most - leastField) / 2)) : least
      join(own, start, Math.max(most, start + leastField))
    }
    fields.push(...own)
  }
  const merged: Array<[number, number]> = []
  for (const [from, to] of fields.sort((one, other) => one[0] - other[0])) join(merged, from, to)
  return {
    fields: merged.map(([from, to]) => ({ from: percent(from / view.width), width: percent((to - from) / view.width) })),
    ...path.fields(merged, view.height)
  }
}

const plain = (text: string): Label => ({ text, under: "" })

/** The places that were given for the ticks of a scale, and their words. */
const givenTicks = (ticks: Exclude<Ticks, number>, { from, to }: Window, write: (all: ReadonlyArray<number>) => ReadonlyArray<Label>): Candidate => {
  const all = (typeof ticks === "function" ? ticks(from, to) : ticks).map((tick): { readonly at: number; readonly text?: string; readonly under?: string } => (typeof tick === "number" ? { at: tick } : tick))
    .filter(({ at }) => at >= from && at <= to).sort((one, other) => one.at - other.at)
  const labels = write(all.map(({ at }) => at))
  return { values: all.map(({ at }) => at), labels: all.map(({ text, under = "" }, i) => (text === undefined ? labels[i]! : { text, under })) }
}

/** The ticks that a scale of x could have, from the most to the fewest. */
function* candidatesOf(chart: Chart, { from, to }: Window, width: number, most: number, finest: number): Generator<Candidate> {
  const wide = to - from
  if (chart.kind === "time") {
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
    return
  }
  if (chart.kind === "number") {
    for (let count = most; count >= 0.5; count /= 1.5) {
      const step = Math.max(finest, chart.xFormat?.step?.(wide / count) ?? stepOf(0, wide, count))
      const values = ticks(from, to, count, step)
      yield { values, labels: tickTexts(chart.xFormat, values, chart.locale, true).map(plain) }
    }
    return
  }
  const [first, last] = rowsIn(chart, { from, to })
  const count = Math.max(1, last - first)
  const room = Math.max(72, width / count - 12)
  let longest = 0
  for (let i = first; i < last; i++) longest = Math.max(longest, widthOf(chart.nameAt(i) ?? ""))
  // As many as their words have room for, so short names all stand there on a phone too.
  for (let every = Math.max(1, Math.ceil((count * (Math.min(longest, room) + 12)) / width)); every <= count; every++) {
    const values = Array.from({ length: Math.ceil(count / every) }, (_, i) => first + i * every)
    yield { values, labels: values.map((i) => ({ text: shortened(chart.nameAt(i) ?? "", room), under: "" })) }
  }
}

/** The words of the ticks of a scale. A format that writes two of them the same is not fine enough for it, so they are plain numbers then. */
const tickTexts = (format: Format | undefined, values: ReadonlyArray<number>, locale: string, canBeYears = false): ReadonlyArray<string> => {
  const own = format === undefined ? [] : format.ticks?.(values) ?? values.map((value) => format.write(value, { fine: 0 }))
  return new Set(own).size === values.length ? own : numberTexts(values, locale, canBeYears)
}

/** The ends of the y scale and its ticks. */
const yOf = (chart: Chart, extent: readonly [number, number], count: number) => {
  const { domain, nice: isNice = true, scale, step: least = 0, ticks: given } = chart.y
  const format = chart.y.format && formatOf(chart.y.format)
  const own = (from: number, to: number) => {
    if (given === undefined || typeof given === "number") return undefined
    const [low, high] = scale === undefined ? [from, to] : [scale.valueAt(from), scale.valueAt(to)]
    const { labels, values } = givenTicks(given, { from: low, to: high }, (all) => tickTexts(format, all, chart.locale).map(plain))
    return { values, texts: labels.map(({ text }) => text) }
  }
  const isRound = isNice && domain === undefined
  if (scale !== undefined) {
    const found = scale.scaleOf(...extent, count)
    const [from, to] = isRound ? [found.from, found.to] : extent
    const values = found.ticks.filter((value) => scale.place(value) >= from - 1e-9 && scale.place(value) <= to + 1e-9)
    return { from, to, ...(own(from, to) ?? { values, texts: tickTexts(format, values, chart.locale) }) }
  }
  // One step for the ends and the ticks, so that a tick stands on each end.
  const step = Math.max(least, format?.step?.((extent[1] - extent[0]) / count) ?? stepOf(...extent, count))
  const [from, to] = isRound ? nice(...extent, step) : extent
  const values = ticks(from, to, count, step)
  return { from, to, ...(own(from, to) ?? { values, texts: tickTexts(format, values, chart.locale) }) }
}

/** How high a line of words is, in pixels. */
const lineHeight = 16

/** How many of some rows have a mark where words would stand, from `left` to `right` and around `middle`. All in pixels. */
const hidden = (chart: Chart, view: View, slots: ReadonlyMap<Series, Slot>, left: number, right: number, middle: number): number => {
  const [first, last] = path.within(chart.middles, view.fromX + (left / view.width) * (view.toX - view.fromX), view.fromX + (right / view.width) * (view.toX - view.fromX))
  const every = Math.max(1, Math.floor((last - first) / 40))
  let count = 0
  for (const series of chart.series) {
    for (let i = first; i < last; i += every) {
      const [top, foot] = [path.placeY(view, series.high[i]!), path.placeY(view, series.low[i]!)]
      if (slots.has(series) ? top < middle + 8 && foot > middle - 8 : Math.abs(top - middle) < 12) count++
    }
  }
  return count
}

/** The words for a limit, from one end to the other when it has two. */
export const limitText = (chart: Chart, { text, to, y }: Rule): string =>
  text ?? (to === undefined ? "" : `${chart.valueText(Math.min(y, to), 0)} – `) + chart.valueText(to === undefined ? y : Math.max(y, to), 0)

/**
 * Puts the words of each limit over its line or under it, at the right or the left end, where they hide the least of the marks, and never
 * on each other.
 */
const rulesOf = (chart: Chart, view: View, slots: ReadonlyMap<Series, Slot>, placeY: (value: number) => number): Scene["rules"] => {
  const { height, width } = view
  const taken: Array<{ readonly middle: number; readonly isLeft: boolean; readonly wide: number }> = []
  return chart.rules
    .map((rule) => {
      const { to, y } = rule
      const [place, until] = [placeY(to === undefined ? y : Math.max(y, to)), to === undefined ? undefined : placeY(Math.min(y, to))]
      return { rule, place: until === undefined ? place : Math.max(0, place), text: limitText(chart, rule), until: until === undefined ? undefined : Math.min(100, until) }
    })
    .filter(({ place, until = 100 }) => place >= 0 && place <= 100 && until >= 0)
    .sort((one, other) => one.place - other.place)
    .map((each) => {
      const line = (each.place / 100) * height
      // A long name is shorter, and never the value.
      const { name } = each.rule
      // One that is named "Limit 1%" says its value already.
      const words = name.includes(each.text) ? shortened(name, width) : `${shortened(name, width - widthOf(` ${each.text}`))} ${each.text}`.trim()
      const wide = widthOf(words)
      const isFree = (middle: number, isLeft: boolean) =>
        middle >= 6 && middle <= height - 6 &&
        taken.every((other) => (other.isLeft !== isLeft && wide + other.wide + lineHeight <= width) || Math.abs(other.middle - middle) >= lineHeight - 2)
      let best: { readonly middle: number; readonly isLeft: boolean } | undefined
      let least = Infinity
      for (let away = 10; away < height && least === Infinity; away += 4) {
        for (const isLeft of [false, true]) {
          for (const middle of [line - away, line + away]) {
            if (!isFree(middle, isLeft)) continue
            const count = hidden(chart, view, slots, isLeft ? 0 : width - wide, isLeft ? wide : width, middle)
            if (count < least) [best, least] = [{ middle, isLeft }, count]
          }
        }
      }
      // In a plot that is narrower than its words, only the line is there.
      if (wide > width) best = undefined
      if (best !== undefined) taken.push({ ...best, wide })
      return { ...each, words, isLeft: best?.isLeft === true, middle: best && percent(best.middle / height) }
    })
}

/** Events nearer than this many pixels are drawn as one. */
const apart = 10

const eventsOf = ({ events }: Chart, { from, to }: Window, width: number, wide: number, rules: Scene["rules"]): ReadonlyArray<EventMark> => {
  const all: Array<{ place: number; events: Array<EventMark["events"][number]> }> = []
  for (const each of events) {
    if (each.at < from || each.at > to) continue
    const place = percent((each.at - from) / (to - from))
    const last = all[all.length - 1]
    if (last !== undefined && ((place - last.place) / 100) * width < apart) last.events.push(each)
    else all.push({ place, events: [each] })
  }
  const at = all.map(({ place }) => (place / 100) * wide)
  // What has its place already: the lines, and the names of limits that stand as high as these.
  const taken = [
    ...at.map((x) => [x - 6, x + 6] as const),
    ...rules.flatMap(({ isLeft, middle = 99, words }) => (middle > 12 ? [] : [isLeft ? [0, widthOf(words)] as const : [wide - widthOf(words), wide] as const]))
  ]
  return all.map(({ events, place }, i) => {
    const words = events.length === 1 ? events[0]!.event.name : undefined
    const sides = [8, -8 - widthOf(words ?? "")].map((by) => [at[i]! + by, at[i]! + by + widthOf(words ?? "")] as const)
    const side = sides.findIndex(([from, to]) => from >= 0 && to <= wide && taken.every(([left, right]) => to < left || from > right))
    if (words !== undefined && side >= 0) taken.push(sides[side]!)
    return { events, place, words: side < 0 ? undefined : words, isLeft: side === 1 }
  })
}

const noSlots: ReadonlyMap<Series, Slot> = new Map()

const nothing = { xTicks: [], slots: noSlots, layers: [], rules: [], periods: [], events: [], missing: { fields: [], outline: "", hatching: "" } }

const make_ = (chart: Chart, { height, letters, width }: Required<Size>, window: Window | undefined, isDraft: boolean): Scene => {
  const { from, to } = window ?? wholeOf(chart)
  const range = rowsSeen(chart, { from, to }, width)
  // For the words, a plot with letters that are twice as large is one that is half as large.
  const [wide, tall] = [width / letters, height / letters]
  const count = typeof chart.y.ticks === "number" ? Math.max(1, chart.y.ticks - 1) : Math.max(2, Math.round(tall / 56))
  const found = foundIn(chart, { from, to }, width)
  const y = yOf(chart, extentOf(chart, found), count)
  const [low, high] = [y.from, y.to]
  const view: View = { width, height, fromX: from, toX: to, fromY: low, toY: high }
  const place = chart.y.scale?.place ?? ((value: number) => value)
  const placeY = (value: number) => percent((high - place(value)) / (high - low))
  const yTicks: Array<Tick> = []
  // A scale with no value on it, and no ends that were given, would only be made up.
  if (found[0] <= found[1] || chart.y.domain !== undefined) {
    y.values.forEach((value, index) => {
      const at = placeY(value)
      const last = yTicks[yTicks.length - 1]
      if (last === undefined || ((last.place - at) / 100) * tall >= lineHeight) yTicks.push({ value, place: at, middle: at, text: y.texts[index]!, under: "" })
    })
  }
  const scale = {
    chart,
    isDraft,
    width,
    height,
    letters,
    window: { from, to },
    isEmpty: found[0] > found[1],
    isCut: window !== undefined || chart.domain !== undefined || found[0] < low || found[1] > high || chart.y.scale !== undefined,
    from: low,
    to: high,
    yTicks,
    zero: chart.y.scale === undefined && low <= 0 && high >= 0 ? placeY(0) : undefined
  }
  if (isDraft) return { ...scale, ...nothing }
  const drawn = path.widened(range, chart.length)
  const slots = barsIn(chart)?.slotsOf(chart, view, drawn) ?? noSlots
  const { xTicks: given } = chart
  const xTicksOf = (finest: number) =>
    given === undefined || typeof given === "number"
      ? chosen((most) => candidatesOf(chart, { from, to }, wide, Math.min(most, given ?? most), finest), { from, to }, wide)
      : placed(givenTicks(given, { from, to }, (all) => {
        if (chart.kind !== "time") return tickTexts(chart.xFormat, all, chart.locale, true).map(plain)
        const local = Float64Array.from(all, chart.zone?.toLocal ?? ((at) => at))
        return timeLabels([...local], chart.locale, finestOf(local))
      }), { from, to }, wide, true)!
  const xTicks = chart.length === 0 && chart.domain === undefined ? [] : xTicksOf(chart.finest)
  const rules = rulesOf(chart, { ...view, width: wide, height: tall }, slots, placeY)
  const placeX = (value: number) => percent((Math.min(to, Math.max(from, value)) - from) / (to - from))
  return {
    ...scale,
    // Between two rows there is no tick for one. The finer ones then say where that is, such as the days in a week of a month.
    xTicks: xTicks.length === 0 && chart.finest > 0 && chart.length > 0 ? xTicksOf(0) : xTicks,
    slots,
    layers: chart.series.flatMap((series) =>
      series.tints === undefined
        ? [layerOf(chart, series, drawn, view, slots)]
        : [undefined, ...series.tints.series].map((_, tint) => layerOf(chart, series, drawn, view, slots, tint))),
    rules,
    periods: chart.periods
      .map((each, index) => ({ ...each, index }))
      .filter((each) => each.to >= from && each.from <= to)
      .map(({ index, period, ...each }) => ({ period, index, from: placeX(each.from), width: percent((Math.min(to, each.to) - Math.max(from, each.from)) / (to - from)) })),
    events: eventsOf(chart, { from, to }, width, wide, rules),
    missing: missingOf(chart, drawn, view, slots)
  }
}

const made = new WeakMap<Chart, ReadonlyArray<{ readonly key: string; readonly scene: Scene }>>()

/** The size that a chart is drawn for until its own is known. The browser stretches it to the room there is. */
export const usual: Size = { width: 640, height: 240 }

/**
 * The scene of a chart at a size. The last few scenes of each chart are kept, so a view can call this on every render, and
 * `h.lazy` sees that nothing changed.
 */
export const make = (chart: Chart, size: Size = usual, window?: Window | undefined, isDraft = false): Scene => {
  const width = Math.max(1, Math.round(size.width))
  const height = Math.max(1, Math.round(size.height))
  const { letters = 1 } = size
  const key = `${width} ${height} ${letters} ${window?.from} ${window?.to} ${isDraft}`
  const kept = made.get(chart) ?? []
  const same = kept.find((each) => each.key === key)
  if (same !== undefined) return same.scene
  const scene = make_(chart, { width, height, letters }, window, isDraft)
  made.set(chart, [{ key, scene }, ...kept].slice(0, 4))
  return scene
}

/** One value, as a person reads it. */
export interface Item {
  readonly series: Series
  /** The value itself, or `null` when nobody knows it. */
  readonly value: number | null
  /** The name of the mark, or of its estimate. */
  readonly name: string
  readonly text: string
  readonly isEstimate: boolean
  readonly isMissing: boolean
  /** How far down the value stands, or `undefined` when it is missing or out of the plot. */
  readonly place: number | undefined
}

/** Everything that the chart says about one row. */
export interface Reading {
  /** The index of the row in the rows given to `Chart.make`. `undefined` where a row did not come: see `every`. */
  readonly row: number | undefined
  /** Which row it is from the left. */
  readonly position: number
  readonly x: number
  readonly text: string
  readonly place: number
  /** The part of the plot that belongs to the row, for a chart with bars. */
  readonly band: { readonly from: number; readonly width: number } | undefined
  readonly items: ReadonlyArray<Item>
  /** The sum of a stack, when the chart has one and nothing else. It is not known when a part of it is not. */
  readonly total: { readonly value: number | null; readonly text: string } | undefined
  /** What happened here: the events that no other row is nearer to. */
  readonly events: ReadonlyArray<Event>
  /** What was true here, such as an incident. */
  readonly periods: ReadonlyArray<Period>
}

const onScale = (scene: Scene, place: number): number | undefined => {
  const at = percent((scene.to - place) / (scene.to - scene.from))
  return at >= 0 && at <= 100 ? at : undefined
}

/** Where a value on y stands. */
export const placeOf = (scene: Scene, value: number): number | undefined =>
  onScale(scene, scene.chart.y.scale === undefined ? value : scene.chart.y.scale.place(value))

/** Where a place on x stands, or `undefined` when it is out of view. */
export const placeOfX = ({ window }: Scene, x: number): number | undefined =>
  x >= window.from && x <= window.to ? percent((x - window.from) / (window.to - window.from)) : undefined

/** The row that is nearest to a place on x. A row that is a part of x is there from its start up to its end. */
const rowNear = ({ ends, xs }: Chart, x: number): number => {
  if (ends === undefined) return path.nearest(xs, x)
  const row = Math.max(0, path.upperBound(xs, x) - 1)
  return row + 1 < xs.length && xs[row + 1]! - x < x - ends[row]! ? row + 1 : row
}

/** Where a row ends. A row that is written as a day is all of that day, and so is a week or a month. */
const endOf = ({ ends, finest, step, xs, zone }: Chart, row: number): number => {
  if (ends !== undefined) return ends[row]!
  const [at, length] = [xs[row]!, Math.max(step, finest)]
  // A day can have 23 or 25 hours, and the step is of the shortest month.
  return Math.min(xs[row + 1] ?? Infinity, length > 1.5 * day ? at + 1.11 * length : zone === undefined ? at + day : zone.toUtc(zone.toLocal(at) + day))
}

const isOfDays = ({ finest, kind }: Chart): boolean => kind === "time" && finest >= day

/**
 * The row that has something to say about a place on x that is read in another chart. Four in the afternoon belongs to its day, though the
 * next midnight is nearer. Rows that are moments have none when the nearest one is far away: the chart then says nothing.
 */
export const rowFor = (scene: Scene, x: number): number | undefined => {
  const { chart } = scene
  const { ends, step, xs } = chart
  if (isOfDays(chart)) {
    // Of rows at the same place, the first one.
    const row = path.lowerBound(xs, xs[path.upperBound(xs, x) - 1] ?? Infinity)
    return row < xs.length && x < endOf(chart, row) ? row : undefined
  }
  const row = nearest(scene, x)
  return row === undefined || Math.max(xs[row]! - x, x - (ends ?? xs)[row]!) > 1.5 * step ? undefined : row
}

/** From where to where a row has room, with nothing else there. A row that is only a place has none. */
const roomOf = (chart: Chart, position: number): readonly [from: number, to: number] => {
  const { ends, step, xs } = chart
  const x = xs[position]!
  return ends !== undefined ? [x, ends[position]!] : hasRoom(chart) ? [x - step / 2, x + step / 2] : [x, x]
}

/**
 * Whether something that happened, or was true for a while, is said at a row: at each row that it touches, and at the nearest one when it
 * was between two of them. A row that is written as a day is all of that day, so what happened in its afternoon belongs to it, and not to
 * the next day, which can be nearer.
 */
const isSaidAt = ({ chart, width, window }: Scene, position: number, from: number, to: number): boolean => {
  const { ends, length, xs } = chart
  // What is not drawn is not said, and what is drawn is said at a row that is in view too.
  if (from > window.to || to < window.from) return false
  const [least, most] = rowsSeen(chart, window, width)
  const middle = (Math.max(from, window.from) + Math.min(to, window.to)) / 2
  const isIn = (first: number, last: number) =>
    Math.max(first, least) < Math.min(last, most) ? position >= first && position < last : position === Math.min(most - 1, Math.max(least, rowNear(chart, middle)))
  if (ends === undefined && !isOfDays(chart)) {
    return isIn(path.lowerBound(xs, from), path.upperBound(xs, to))
  }
  let first = Math.max(0, path.upperBound(xs, from) - 1)
  if (first < length - 1 && endOf(chart, first) <= from) first++
  const last = from === to ? first : path.lowerBound(xs, to) - 1
  // An event where there is no row is at the nearest one.
  const isThere = first <= last && (from !== to || (xs[first]! <= from && endOf(chart, first) >= from))
  return isThere ? isIn(first, last + 1) : isIn(0, 0)
}

/** Whether something that happened stands under the pointer at a row. Where rows are narrower than a hand can aim, that is more than one. */
const isUnder = ({ chart, width, window }: Scene, position: number, at: number): boolean => {
  const across = width / (window.to - window.from)
  return chart.step * across < 6 && at >= window.from && at <= window.to && Math.abs(chart.middles[position]! - at) * across <= 6
}

const totalOf = (chart: Chart, items: ReadonlyArray<Item>): Reading["total"] => {
  const [first] = chart.series
  if (first?.stack === undefined || chart.series.length < 2 || !chart.series.every(({ kind, stack }) => kind === first.kind && stack === first.stack)) return undefined
  const isKnown = items.every(({ value }) => value !== null)
  const value = isKnown ? items.reduce((sum, { value }) => sum + value!, 0) : null
  return { value, text: value === null ? chart.words.missing : chart.valueText(value) }
}

/** What the chart says about the row at a position from the left. A mark that has nothing to do with it is left out. */
export const read = (scene: Scene, position: number): Reading | undefined => {
  const { chart, window } = scene
  const x = chart.xs[position]
  if (x === undefined) return undefined
  const wide = window.to - window.from
  // Of a row that is only partly in view, only that part can be pointed at.
  const [start, stop] = roomOf(chart, position)
  const [from, to] = [Math.max(start, Math.min(stop, window.from)), Math.min(stop, Math.max(start, window.to))]
  const middle = chart.middles[position]!
  const isIn = middle >= window.from && middle <= window.to
  const items = chart.series.flatMap((series): ReadonlyArray<Item> => {
    if (series.absent?.[position] === 1) return []
    const value = series.values[position]!
    const isMissing = value !== value
    const isEstimate = series.estimated?.[position] === 1
    const tint = series.tints?.of[position] ?? 0
    return [{
      series: tint === 0 ? series : series.tints!.series[tint - 1]!,
      value: isMissing ? null : value,
      name: isEstimate ? estimateTextOf(scene.chart, series) : series.name,
      text: series.textAt(position),
      isEstimate,
      isMissing,
      place: isMissing || !(isIn || series.kind === "bar") ? undefined : onScale(scene, series.high[position]!)
    }]
  })
  return {
    row: chart.rowAt(position),
    position,
    x,
    text: chart.textAt(position),
    place: percent(((isIn ? middle : (from + to) / 2) - window.from) / wide),
    band: chart.series.some(({ kind }) => kind === "bar" || kind === "cell")
      ? { from: percent((from - window.from) / wide), width: percent((to - from) / wide) }
      : undefined,
    items,
    total: totalOf(chart, items),
    events: chart.events.filter(({ at }) => isSaidAt(scene, position, at, at) || isUnder(scene, position, at)).map(({ event }) => event),
    periods: chart.periods.filter(({ from, to }) => isSaidAt(scene, position, from, to)).map(({ period }) => period)
  }
}

/** The position of the row in view that is nearest to a place on x, or `undefined` when there is none. */
export const nearest = (scene: Scene, x: number): number | undefined => {
  const { chart } = scene
  const [first, last] = inView(scene)
  if (first >= last) return undefined
  return Math.min(last - 1, Math.max(first, rowNear(chart, x)))
}

/** Whether a chart has only dots, so that the pointer reads the nearest one and not the row above or below it. */
export const isOfDots = ({ series }: Chart): boolean => series.length > 0 && series.every(({ dots }) => dots !== undefined)

/** The positions of the rows in a part of x, from the first up to but not with the last. */
export const rowsIn = ({ ends, xs }: Chart, { from, to }: Window): Range => {
  // A row that is a part of x is in view when some of it is, and not when it only ends where the view starts.
  return ends === undefined ? path.within(xs, from, to) : [path.upperBound(ends, from), path.lowerBound(xs, to)]
}

/** Whether each row has as much room as the step between two of them, and not only a place. */
const hasRoom = ({ ends, series }: Chart): boolean => ends === undefined && series.some(({ kind }) => kind === "bar" || kind === "cell")

/**
 * The rows that can be seen in a part of x: also a bar that is only partly in it. A bar has less ink than room, and one that has only some
 * of its empty room in view is not there. It would else give the scale a height that nobody can see a reason for.
 */
const rowsSeen = (chart: Chart, { from, to }: Window, width: number): Range => {
  if (!hasRoom(chart)) return rowsIn(chart, { from, to })
  const across = width / (to - from)
  const half = chart.series.some(({ kind }) => kind === "cell") ? chart.step / 2 : Math.max(0, barsIn(chart)!.inkOf(chart, across) / 2 - 1) / across
  // A thin bar has no width to speak of, and one that stands on the edge itself is in view.
  return half === 0 ? path.within(chart.xs, from, to) : [path.upperBound(chart.xs, from - half), path.lowerBound(chart.xs, to + half)]
}

/** A part of x that a person marks. */
export interface Marked {
  readonly from: number
  readonly width: number
  /** The first and the last row in it, or an empty text when it has none. */
  readonly text: string
}

/** Where a part of x stands, and what is in it. */
export const markedOf = (scene: Scene, marked: Window): Marked => {
  const { chart, window } = scene
  const wide = window.to - window.from
  const [from, to] = [Math.max(window.from, marked.from), Math.min(window.to, marked.to)]
  const [first, last] = rowsIn(chart, marked)
  const text = first >= last ? "" : chart.rowsText(first, last - 1)
  return { from: percent((from - window.from) / wide), width: percent(Math.max(0, to - from) / wide), text }
}

/** The positions in view, from the first up to but not with the last. */
export const inView = (scene: Scene): Range => rowsSeen(scene.chart, scene.window, scene.width)

/**
 * The latest row of some rows: the last one with a settled value, and where a chart has estimates, of a mark that has them. A budget is
 * known for the whole year, and does not say where the year is now.
 */
export const latestIn = ({ series }: Chart, [first, last]: Range): number | undefined => {
  const guessed = series.filter(({ estimated }) => estimated !== undefined)
  for (const some of guessed.length > 0 ? [guessed, series] : [series]) {
    for (let i = last - 1; i >= first; i--) {
      if (some.some(({ estimated, values }) => values[i] === values[i] && estimated?.[i] !== 1)) return i
    }
  }
  return first < last ? last - 1 : undefined
}

/** Where one value is drawn, in percents of the plot. */
export interface Place {
  readonly position: number
  readonly value: number
  /** For a line or an area, the point. For a bar, its left side and its top. */
  readonly x: number
  readonly y: number
  /** The size of a bar. Zero for a line. For an area, the height is the space under the point. */
  readonly width: number
  readonly height: number
}

/**
 * Where each known value of a mark is drawn, one for each row in view. Use it to draw a mark yourself or to put something on
 * it, such as a label on each bar. It makes an object for each row, so it is not for a chart with very many.
 */
export const placesOf = (scene: Scene, series: Series): ReadonlyArray<Place> => {
  const { chart, width, window } = scene
  const [first, last] = inView(scene)
  const slot = scene.slots.get(series)
  const rows = slot?.rows ?? Array.from({ length: Math.max(0, last - first) }, (_, i) => first + i)
  return Array.from(rows).flatMap((i, k) => {
    const value = series.values[i]!
    // Zero has no place on a scale of tens. The rows on each side of the plot are drawn too, but are not in it.
    if (value !== value || series.high[i] !== series.high[i] || i < first || i >= last) return []
    const placed = (at: number) => percent((scene.to - at) / (scene.to - scene.from))
    const low = placed(Math.max(chart.y.scale === undefined ? -Infinity : scene.from, series.low[i]!))
    const high = placed(series.high[i]!)
    return [{
      position: i,
      value,
      x: slot === undefined ? percent((chart.middles[i]! - window.from) / (window.to - window.from)) : percent(slot.lefts[k]! / width),
      y: series.kind === "line" ? high : Math.min(low, high),
      width: slot === undefined ? 0 : percent(slot.widths[k]! / width),
      height: Math.abs(low - high)
    }]
  })
}

/** The pointer is on a line when it is this many pixels above or below it, or nearer. */
const reach = 30

/** Inside a bar or a part of a stack, a line has to be this near to go before it. */
const inside = 8

/**
 * The mark that is under a place in the plot, from 0 to 1 across and down: the bar or the part of a stack that it is in, or the nearest
 * line, for the row at a position.
 */
export const markAt = (scene: Scene, position: number, across: number, down: number): Series | undefined => {
  const { chart, height, width, window } = scene
  const view: View = { width, height, fromX: window.from, toX: window.to, fromY: scene.from, toY: scene.to }
  const [x, y] = [across * width, down * height]
  let found: Series | undefined
  let least = reach
  for (const series of chart.series) {
    const value = series.values[position]!
    // Nobody can point at what is not known, or at a part of nothing.
    if (value !== value || (value === 0 && series.stack !== undefined)) continue
    const [one, other] = [path.placeY(view, series.high[position]!), path.placeY(view, series.low[position]!)]
    const [top, foot] = [Math.min(one, other), Math.max(one, other)]
    const slot = scene.slots.get(series)
    const at = slot?.rows.indexOf(position) ?? -1
    const [left, wide] = [slot?.lefts[at] ?? 0, slot?.widths[at] ?? 0]
    // A thin bar stands for all the rows around it, so nobody has to be on it.
    if (wide > thinnest && (x < left - 1 || x > left + wide + 1)) continue
    const isField = slot !== undefined || series.stack !== undefined || series.kind === "band"
    const away = isField ? (y >= top && y <= foot ? inside : inside + Math.min(Math.abs(y - top), Math.abs(y - foot))) : Math.abs(y - one)
    // Of two at the same place, the last one is drawn over the other.
    if (away <= least) [found, least] = [series, away]
  }
  return found
}

/** The items to name when there are more than fit: the highest, and the one that is pointed at. */
export const highest = (items: ReadonlyArray<Item>, most: number, near?: Series): ReadonlyArray<Item> => {
  if (items.length <= most) return items
  const first = [...items].sort((one, other) => (other.value ?? -Infinity) - (one.value ?? -Infinity))
  const found = first.findIndex(({ series }) => series.name === near?.name)
  return found < most ? first.slice(0, most) : [...first.slice(0, most - 1), first[found]!]
}
