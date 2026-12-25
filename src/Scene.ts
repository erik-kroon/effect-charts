/**
 * A chart at a size, as plain data: the paths, the ticks, and where everything stands. It knows no page, so it works on a
 * server and in a test. Draw it with `Draw`, or with your own elements.
 *
 * Places are percents of the plot from its top left corner, so what is drawn with them fits any width. Paths are in the
 * pixels of the scene, `width` by `height`.
 */
import type { Chart, Event, Period, Rule, Series } from "./Chart.ts"
import type { Candidate, Tick } from "./internal/labels.ts"
import { chosen, estimateTextOf, percent, shortened } from "./internal/labels.ts"
import type { Range, Stand, View } from "./internal/path.ts"
import * as path from "./internal/path.ts"
import { nice, numberTexts, stepOf, ticks, timeLabels, timeSteps, timeTicks, widthOf } from "./Scale.ts"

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
}

export interface Scene extends Required<Size> {
  readonly chart: Chart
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
  readonly rules: ReadonlyArray<{ readonly rule: Rule; readonly place: number; readonly text: string; readonly middle: number | undefined; readonly isLeft: boolean; readonly until: number | undefined }>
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
const foundIn = (chart: Chart, range: Range, window: Window): readonly [number, number] => {
  let low = Infinity
  let high = -Infinity
  const widen = (one: number, other: number) => {
    // NaN is never less or more.
    if (one < low) low = one
    if (other > high) high = other
  }
  const isWhole = range[0] === 0 && range[1] === chart.length
  for (const series of chart.series) {
    // A bar on a scale without a zero stands on the floor, wherever that is.
    const isOnFloor = series.kind === "line" || series.kind === "dot" || (chart.y.scale !== undefined && series.kind !== "band")
    // What goes on below every plot does not say where one of them ends.
    const lows = chart.y.scale === undefined || isOnFloor ? series.low : series.low.map((at) => (at > path.below ? at : NaN))
    for (const column of isOnFloor ? [series.high] : [lows, series.high]) {
      const found = isWhole && isOnFloor ? series.extent : path.extent(column, range)
      if (found !== undefined) widen(...found)
      if (isWhole || series.kind === "bar" || series.kind === "dot") continue
      // A line goes on to the edge from a row outside. Without this, a window between two rows would be empty.
      for (const [at, after] of [[window.from, range[0]], [window.to, range[1]]] as const) {
        const value = between(chart, column, series.curve, at, after)
        widen(value, value)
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
const thinnest = 1.5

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

/** The bars of a row stand beside each other, and together take most of its room. A bar is never thicker than 24 pixels. */
const slotsOf = (chart: Chart, view: View, range: Range): ReadonlyMap<Series, Slot> => {
  const bars = chart.series.filter(({ kind }) => kind === "bar")
  const groups = [...new Set(bars.map((series) => series.stack ?? series))].map((key) => bars.filter((series) => (series.stack ?? series) === key))
  const across = view.width / (view.toX - view.fromX)
  const { ends, xs } = chart
  const room = chart.step * across
  const gap = room > 12 * groups.length ? 2 : 0
  const width = Math.min(24, (room * 0.72 - gap * (groups.length - 1)) / Math.max(1, groups.length))
  // Rows that are parts of x have bars as wide as themselves, but for a pixel between two of them.
  const shareOf = (row: number) => ends === undefined ? width : ((ends[row]! - xs[row]!) * across) / groups.length - 1
  const isThin = (row: number) => shareOf(row) < thinnest
  const cell = 2 * groups.length
  const all = groups.length * width + (groups.length - 1) * gap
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

const none = { area: "", line: "", points: "" }

/** A step goes on from the start of each row, and the one of the last row up to its end. */
const stepsOf = ({ ends, length, xs }: Chart, { high, low }: Series, last: number): readonly [xs: Float64Array, high: Float64Array, low: Float64Array, last: number] => {
  if (ends === undefined || last < length) return [xs, high, low, last]
  const longer = (column: Float64Array, end: number) => Float64Array.of(...column, end)
  return [longer(xs, ends[length - 1]!), longer(high, high[length - 1]!), longer(low, low[length - 1]!), last + 1]
}

const layerOf = (chart: Chart, series: Series, range: Range, view: View, slots: ReadonlyMap<Series, Slot>): Layer => {
  const { curve, dots, ends, estimated, high, kind, low, parts } = series
  const rest = { series, isDense: false, estimate: none, ...none }
  // A row of a heatmap is drawn with the others, one path for each step of colour.
  if (kind === "cell") return rest
  if (kind === "bar") {
    const isEnd = (index: number) => ends === undefined || ends[index] === 1
    const draw = (isEstimate: boolean) =>
      path.bars(low, high, view, slots.get(series)!, isEnd, (index) => (estimated?.[index] === 1) === isEstimate)
    return { ...rest, area: draw(false), estimate: { ...none, area: estimated === undefined ? "" : draw(true) } }
  }
  if (dots !== undefined) {
    const draw = (isEstimate: boolean) => dots.draw(chart.middles, high, range, view, (index) => (estimated?.[index] === 1) === isEstimate)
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
      const made = path.line(xs, highs, [first, end], view, curve)
      all.line += made.line
      all.points += made.alone
      if (kind === "band") {
        // The field of a range is faint, so its edges say how far it goes.
        const foot = path.line(xs, lows, [first, end], view, curve)
        all.line += foot.line
        all.points += foot.alone
      }
      if (kind !== "line") all.area += path.area(xs, lows, highs, [first, end], view, curve)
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
      if (to < 0 || from > view.width) continue
      // One row of very many has no width of its own. It would be missing, and nobody would see it.
      const [least, most] = [Math.max(0, from), Math.min(view.width, to)]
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

/** The ticks that a scale of x could have, from the most to the fewest. */
function* candidatesOf(chart: Chart, { from, to }: Window, width: number, most: number): Generator<Candidate> {
  const wide = to - from
  if (chart.kind === "time") {
    for (const step of timeSteps) {
      if (step[0] < Math.max(wide / most, chart.finest)) continue
      const all = timeTicks(from, to, step, chart.zone)
      yield { values: all.map(({ at }) => at), labels: timeLabels(all.map(({ local }) => local), chart.locale, step[3]) }
    }
    return
  }
  if (chart.kind === "number") {
    const { tickText } = chart
    for (let count = most; count >= 0.5; count /= 1.5) {
      const step = Math.max(chart.finest, stepOf(0, wide, count))
      const values = ticks(from, to, count, step)
      const own = tickText === undefined ? [] : values.map(tickText)
      // Words that are the same for two places help nobody.
      const texts = new Set(own).size === values.length ? own : numberTexts(values, chart.locale, true)
      yield { values, labels: texts.map((text) => ({ text, under: "" })) }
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

/** The ends of the y scale and its ticks. */
const yOf = (chart: Chart, extent: readonly [number, number], count: number) => {
  const { domain, format, nice: isNice = true, scale, step: least = 0 } = chart.y
  const base = typeof format === "object" ? format.base : undefined
  const isRound = isNice && domain === undefined
  const textsOf = (values: ReadonlyArray<number>) => {
    const own = format === undefined ? [] : values.map((value) => chart.scaleText(value))
    // A format that writes two of them the same is not fine enough for this scale.
    return new Set(own).size === values.length ? own : numberTexts(values, chart.locale)
  }
  if (scale !== undefined) {
    const found = scale.scaleOf(...extent, count)
    const [from, to] = isRound ? [found.from, found.to] : extent
    const values = found.ticks.filter((value) => scale.place(value) >= from - 1e-9 && scale.place(value) <= to + 1e-9)
    return { from, to, values, texts: textsOf(values) }
  }
  // One step for the ends and the ticks, so that a tick stands on each end.
  const most = Math.max(Math.abs(extent[0]), Math.abs(extent[1]))
  const unit = base === undefined || most < base ? 1 : base ** Math.floor(Math.log(most) / Math.log(base) + 1e-9)
  const step = Math.max(least, stepOf(extent[0] / unit, extent[1] / unit, count) * unit)
  const [from, to] = isRound ? nice(...extent, step) : extent
  const values = ticks(from, to, count, step)
  return { from, to, values, texts: textsOf(values) }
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

/**
 * Puts the words of each limit over its line or under it, at the right or the left end, where they hide the least of the marks, and never
 * on each other.
 */
const rulesOf = (chart: Chart, view: View, slots: ReadonlyMap<Series, Slot>, placeY: (value: number) => number): Scene["rules"] => {
  const { height, width } = view
  const taken: Array<{ readonly middle: number; readonly isLeft: boolean }> = []
  return chart.rules
    .map((rule) => {
      const { to, y } = rule
      const [place, until] = [placeY(to === undefined ? y : Math.max(y, to)), to === undefined ? undefined : placeY(Math.min(y, to))]
      const text = rule.text ?? (to === undefined ? "" : `${chart.valueText(Math.min(y, to), 0)} – `) + chart.valueText(to === undefined ? y : Math.max(y, to), 0)
      return { rule, place: until === undefined ? place : Math.max(0, place), text, until: until === undefined ? undefined : Math.min(100, until) }
    })
    .filter(({ place, until = 100 }) => place >= 0 && place <= 100 && until >= 0)
    .sort((one, other) => one.place - other.place)
    .map((each) => {
      const line = (each.place / 100) * height
      const wide = widthOf(`${each.rule.name} ${each.text}`)
      const isFree = (middle: number, isLeft: boolean) =>
        middle >= 6 && middle <= height - 6 && taken.every((other) => (other.isLeft !== isLeft && wide < width / 2) || Math.abs(other.middle - middle) >= lineHeight - 2)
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
      if (best !== undefined) taken.push(best)
      return { ...each, isLeft: best?.isLeft === true, middle: best && percent(best.middle / height) }
    })
}

/** Events nearer than this many pixels are drawn as one. */
const apart = 10

const eventsOf = ({ events }: Chart, { from, to }: Window, width: number): ReadonlyArray<EventMark> => {
  const all: Array<{ place: number; events: Array<EventMark["events"][number]> }> = []
  for (const each of events) {
    if (each.at < from || each.at > to) continue
    const place = percent((each.at - from) / (to - from))
    const last = all[all.length - 1]
    if (last !== undefined && ((place - last.place) / 100) * width < apart) last.events.push(each)
    else all.push({ place, events: [each] })
  }
  return all
}

const make_ = (chart: Chart, { height, letters, width }: Required<Size>, window: Window | undefined): Scene => {
  const { from, to } = window ?? wholeOf(chart)
  const range = rowsIn(chart, { from, to })
  // For the words, a plot with letters that are twice as large is one that is half as large.
  const [wide, tall] = [width / letters, height / letters]
  const count = Math.max(2, Math.round(tall / 56))
  const found = foundIn(chart, range, { from, to })
  const y = yOf(chart, extentOf(chart, found), count)
  const [low, high] = [y.from, y.to]
  const view: View = { width, height, fromX: from, toX: to, fromY: low, toY: high }
  const drawn = path.widened(range, chart.length)
  const slots = slotsOf(chart, view, drawn)
  const place = chart.y.scale?.place ?? ((value: number) => value)
  const placeY = (value: number) => percent((high - place(value)) / (high - low))
  const placeX = (value: number) => percent((Math.min(to, Math.max(from, value)) - from) / (to - from))
  const yTicks: Array<Tick> = []
  // A scale with no value on it, and no ends that were given, would only be made up.
  if (found[0] <= found[1] || chart.y.domain !== undefined) {
    y.values.forEach((value, index) => {
      const at = placeY(value)
      const last = yTicks[yTicks.length - 1]
      if (last === undefined || ((last.place - at) / 100) * tall >= lineHeight) yTicks.push({ value, place: at, middle: at, text: y.texts[index]!, under: "" })
    })
  }
  return {
    chart,
    width,
    height,
    letters,
    window: { from, to },
    isEmpty: found[0] > found[1],
    isCut: window !== undefined || chart.domain !== undefined || found[0] < low || found[1] > high || chart.y.scale !== undefined,
    from: low,
    to: high,
    xTicks: chart.length === 0 && chart.domain === undefined ? [] : chosen((most) => candidatesOf(chart, { from, to }, wide, most), { from, to }, wide),
    yTicks,
    zero: chart.y.scale === undefined && low <= 0 && high >= 0 ? placeY(0) : undefined,
    slots,
    layers: chart.series.map((series) => layerOf(chart, series, drawn, view, slots)),
    rules: rulesOf(chart, { ...view, width: wide, height: tall }, slots, placeY),
    periods: chart.periods
      .map((each, index) => ({ ...each, index }))
      .filter((each) => each.to >= from && each.from <= to)
      .map(({ index, period, ...each }) => ({ period, index, from: placeX(each.from), width: percent((Math.min(to, each.to) - Math.max(from, each.from)) / (to - from)) })),
    events: eventsOf(chart, { from, to }, width),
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
export const make = (chart: Chart, size: Size = usual, window?: Window | undefined): Scene => {
  const width = Math.max(1, Math.round(size.width))
  const height = Math.max(1, Math.round(size.height))
  const { letters = 1 } = size
  const key = `${width} ${height} ${letters} ${window?.from} ${window?.to}`
  const kept = made.get(chart) ?? []
  const same = kept.find((each) => each.key === key)
  if (same !== undefined) return same.scene
  const scene = make_(chart, { width, height, letters }, window)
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
  const end = chart.ends?.[position]
  // Of a row that is wider than the view, only the part in view can be pointed at.
  const [from, to] = end === undefined ? [x - chart.step / 2, x + chart.step / 2] : [Math.max(x, Math.min(end, window.from)), Math.min(end, Math.max(x, window.to))]
  const middle = chart.middles[position]!
  const isIn = middle >= window.from && middle <= window.to
  const items = chart.series.flatMap((series): ReadonlyArray<Item> => {
    if (series.absent?.[position] === 1) return []
    const value = series.values[position]!
    const isMissing = value !== value
    const isEstimate = series.estimated?.[position] === 1
    return [{
      series,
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
    place: percent(((isIn || end === undefined ? middle : (from + to) / 2) - window.from) / wide),
    band: chart.series.some(({ kind }) => kind === "bar" || kind === "cell")
      ? { from: percent((from - window.from) / wide), width: percent((to - from) / wide) }
      : undefined,
    items,
    total: totalOf(chart, items),
    events: chart.events.filter(({ at }) => rowNear(chart, at) === position).map(({ event }) => event),
    periods: chart.periods.filter(({ from, to }) => from <= (end ?? x) && to >= x).map(({ period }) => period)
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
export const inView = (scene: Scene): Range => rowsIn(scene.chart, scene.window)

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
