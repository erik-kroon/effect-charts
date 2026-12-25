/**
 * A chart at a size, as plain data: the paths, the ticks, and where everything stands. It knows no page, so it works on a
 * server and in a test. Draw it with `Draw`, or with your own elements.
 *
 * Places are percents of the plot from its top left corner, so what is drawn with them fits any width. Paths are in the
 * pixels of the scene, `width` by `height`.
 */
import type { Chart, Event, Period, Rule, Series } from "./Chart.ts"
import type { Range, Slot, View } from "./internal/path.ts"
import type { Tick } from "./internal/labels.ts"
import { estimateTextOf, percent, placedTicks } from "./internal/labels.ts"
import * as path from "./internal/path.ts"
import { nice, numberTexts, stepOf, ticks, timeTexts, timeTicks, widthOf } from "./Scale.ts"

/** The part of x that is in view. */
export interface Window {
  readonly from: number
  readonly to: number
}

export interface Size {
  readonly width: number
  readonly height: number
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

export interface Scene extends Size {
  readonly chart: Chart
  readonly window: Window
  /** Whether a mark goes on outside the plot, and has to be cut at its edge. */
  readonly isCut: boolean
  readonly from: number
  readonly to: number
  readonly xTicks: ReadonlyArray<Tick>
  readonly yTicks: ReadonlyArray<Tick>
  /** Where zero is, or `undefined` when the scale has no zero. */
  readonly zero: number | undefined
  readonly layers: ReadonlyArray<Layer>
  readonly rules: ReadonlyArray<{ readonly rule: Rule; readonly place: number; readonly text: string }>
  readonly periods: ReadonlyArray<{ readonly period: Period; readonly from: number; readonly width: number }>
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
  const hasBars = series.some(({ kind }) => kind === "bar")
  const first = xs[0] ?? 0
  const last = xs[xs.length - 1] ?? 0
  const room = hasBars || first === last ? (hasBars || kind !== "number" ? step / 2 : 0.5) : 0
  return { from: first - room, to: last + room }
}

/** Where a line is on y at a place between two rows that are both known. */
const between = (chart: Chart, column: Float64Array, curve: Series["curve"], at: number, after: number): number => {
  const [from, to] = [column[after - 1], column[after]]
  if (from === undefined || to === undefined) return NaN
  if (curve === "step") return from === from && to === to ? from : NaN
  const [left, right] = [chart.xs[after - 1]!, chart.xs[after]!]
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
    const isOnFloor = series.kind === "line" || series.kind === "dot" || chart.y.scale !== undefined
    for (const column of isOnFloor ? [series.high] : [series.low, series.high]) {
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
  const always = [...include, ...chart.rules.map(({ y }) => y), ...(zero && scale === undefined ? [0] : [])]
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

/** The bars of a row stand beside each other, and together take most of its room. A bar is never thicker than 24 pixels. */
const slotsOf = (chart: Chart, view: View): ReadonlyMap<Series, Slot> => {
  const bars = chart.series.filter(({ kind }) => kind === "bar")
  const groups = [...new Set(bars.map((series) => series.stack ?? series))]
  // Rows that are parts of x have bars as wide as themselves. What matters here is whether they can be told apart.
  if (chart.ends !== undefined) {
    const width = view.width / Math.max(1, chart.length * ((view.toX - view.fromX) / (wholeOf(chart).to - wholeOf(chart).from)))
    return new Map(bars.map((series) => [series, { width, offset: 0 }]))
  }
  const room = (chart.step * view.width) / (view.toX - view.fromX)
  const gap = room > 12 * groups.length ? 2 : 0
  const width = Math.min(24, (room * 0.72 - gap * (groups.length - 1)) / Math.max(1, groups.length))
  const all = groups.length * width + (groups.length - 1) * gap
  return new Map(
    bars.map((series) => [series, { width, offset: -all / 2 + groups.indexOf(series.stack ?? series) * (width + gap) }])
  )
}

const none = { area: "", line: "", points: "" }

const layerOf = (chart: Chart, series: Series, range: Range, view: View, slots: ReadonlyMap<Series, Slot>): Layer => {
  const { curve, dots, ends, estimated, high, kind, low, parts } = series
  const rest = { series, isDense: false, ...none }
  if (kind === "bar") {
    const slot = slots.get(series)!
    const isEnd = (index: number) => ends === undefined || ends[index] === 1
    const draw = (isEstimate: boolean) =>
      path.bars(chart.xs, low, high, range, view, slot, isEnd, (index) => (estimated?.[index] === 1) === isEstimate, chart.ends)
    return { ...rest, area: draw(false), estimate: { ...none, area: estimated === undefined ? "" : draw(true) } }
  }
  if (dots !== undefined) {
    const draw = (isEstimate: boolean) => dots.draw(chart.xs, high, range, view, (index) => (estimated?.[index] === 1) === isEstimate)
    return { ...rest, points: draw(false), estimate: { ...none, points: estimated === undefined ? "" : draw(true) } }
  }
  const drawn = [false, true].map((isEstimate) => {
    const all = { ...none }
    for (const part of parts) {
      const first = Math.max(part.first, range[0])
      const last = Math.min(part.last, range[1])
      if (part.isEstimate !== isEstimate || first >= last) continue
      const made = path.line(chart.xs, high, [first, last], view, curve)
      all.line += made.line
      all.points += made.alone
      if (kind === "area") all.area += path.area(chart.xs, low, high, [first, last], view, curve)
    }
    return all
  })
  return { series, isDense: path.isDense(range, view), ...drawn[0]!, estimate: drawn[1]! }
}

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
    if (series.unknown === 0) continue
    const slot = slots.get(series)
    const own: Array<[number, number]> = []
    for (let i = range[0]; i < range[1]; i++) {
      const value = series.values[i]!
      if (value === value || series.absent?.[i] === 1) continue
      const at = (xs[i]! - view.fromX) * sx
      const before = i === 0 ? at : (at + (xs[i - 1]! - view.fromX) * sx) / 2
      const after = i === xs.length - 1 ? at : (at + (xs[i + 1]! - view.fromX) * sx) / 2
      const end = chart.ends?.[i]
      const from = slot === undefined ? before : at + slot.offset
      const to = slot === undefined ? after : end === undefined ? from + slot.width : (end - view.fromX) * sx
      if (to >= 0 && from <= view.width) join(own, Math.max(0, from), Math.min(view.width, to))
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

const xTicksOf = (chart: Chart, window: Window, width: number): ReadonlyArray<Tick> => {
  if (chart.length === 0) return []
  if (chart.kind === "time") {
    const all = timeTicks(window.from, window.to, width / 90, chart.zone)
    return placedTicks(all.map(({ at }) => at), timeTexts(all.map(({ local }) => local), chart.locale), window, width)
  }
  if (chart.kind === "number") {
    // Between two rows at whole numbers there is nothing to stand at a half.
    const step = stepOf(window.from, window.to, width / 80)
    const all = ticks(window.from, window.to, width / 80, chart.isWhole ? Math.max(1, step) : step)
    const own = chart.tickText === undefined ? [] : all.map(chart.tickText)
    // Words that are the same for two places help nobody.
    return placedTicks(all, new Set(own).size === all.length ? own : numberTexts(all, chart.locale, true), window, width)
  }
  const [first, last] = path.within(chart.xs, window.from, window.to)
  let longest = 1
  for (let i = first; i < last; i++) longest = Math.max(longest, widthOf(chart.nameAt(i)!))
  const every = Math.max(1, Math.ceil(((last - first) * (longest + 12)) / width))
  const all: Array<number> = []
  for (let i = Math.ceil(first / every) * every; i < last; i += every) all.push(i)
  return placedTicks(all, all.map((i) => chart.nameAt(i)!), window, width)
}

/** The ends of the y scale and its ticks. */
const yOf = (chart: Chart, extent: readonly [number, number], count: number) => {
  const { base, domain, format, nice: isNice = true, scale, step: least = 0 } = chart.y
  if (scale !== undefined) {
    const found = scale.scaleOf(...extent, count)
    const isRound = isNice && domain === undefined
    const [from, to] = isRound ? [found.from, found.to] : extent
    const values = found.ticks.filter((value) => scale.place(value) >= from - 1e-9 && scale.place(value) <= to + 1e-9)
    return { from, to, values, texts: format === undefined ? scale.texts(values, chart.locale) : values.map(format) }
  }
  // One step for the ends and the ticks, so that a tick stands on each end.
  const most = Math.max(Math.abs(extent[0]), Math.abs(extent[1]))
  const unit = base === undefined || most < base ? 1 : base ** Math.floor(Math.log(most) / Math.log(base) + 1e-9)
  const step = Math.max(least, stepOf(extent[0] / unit, extent[1] / unit, count) * unit)
  const [from, to] = isNice && domain === undefined ? nice(...extent, step) : extent
  const values = ticks(from, to, count, step)
  return { from, to, values, texts: format === undefined ? numberTexts(values, chart.locale) : values.map(format) }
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

const make_ = (chart: Chart, { height, width }: Size, window: Window | undefined): Scene => {
  const { from, to } = window ?? wholeOf(chart)
  const range = rowsIn(chart, { from, to })
  const count = Math.max(2, Math.round(height / 56))
  const found = foundIn(chart, range, { from, to })
  const y = yOf(chart, extentOf(chart, found), count)
  const [low, high] = [y.from, y.to]
  const view: View = { width, height, fromX: from, toX: to, fromY: low, toY: high }
  const drawn = path.widened(range, chart.length)
  const slots = slotsOf(chart, view)
  const place = chart.y.scale?.place ?? ((value: number) => value)
  const placeY = (value: number) => percent((high - place(value)) / (high - low))
  const placeX = (value: number) => percent((Math.min(to, Math.max(from, value)) - from) / (to - from))
  return {
    chart,
    width,
    height,
    window: { from, to },
    isCut: window !== undefined || chart.domain !== undefined || found[0] < low || found[1] > high || chart.y.scale !== undefined,
    from: low,
    to: high,
    xTicks: xTicksOf(chart, { from, to }, width),
    yTicks: y.values.map((value, index) => ({ value, place: placeY(value), text: y.texts[index]!, anchor: "end" })),
    zero: chart.y.scale === undefined && low <= 0 && high >= 0 ? placeY(0) : undefined,
    layers: chart.series.map((series) => layerOf(chart, series, drawn, view, slots)),
    rules: chart.rules
      .map((rule) => ({ rule, place: placeY(rule.y), text: rule.text ?? chart.valueText(rule.y) }))
      .filter(({ place }) => place >= 0 && place <= 100),
    periods: chart.periods
      .filter((each) => each.to > from && each.from < to)
      .map(({ period, ...each }) => ({ period, from: placeX(each.from), width: percent((Math.min(to, each.to) - Math.max(from, each.from)) / (to - from)) })),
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
  const key = `${width} ${height} ${window?.from} ${window?.to}`
  const kept = made.get(chart) ?? []
  const same = kept.find((each) => each.key === key)
  if (same !== undefined) return same.scene
  const scene = make_(chart, { width, height }, window)
  made.set(chart, [{ key, scene }, ...kept].slice(0, 4))
  return scene
}

/** One value, as a person reads it. */
export interface Item {
  readonly series: Series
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
  /** What happened here: the events that no other row is nearer to. */
  readonly events: ReadonlyArray<Event>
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

/** The row that is nearest to a place on x. A row that is a part of x is there anywhere on it. */
const rowNear = ({ ends, xs }: Chart, x: number): number => (ends === undefined ? path.nearest(xs, x) : path.lowerBound(ends, x))

/** What the chart says about the row at a position from the left. A mark that has nothing to do with it is left out. */
export const read = (scene: Scene, position: number): Reading | undefined => {
  const { chart, window } = scene
  const x = chart.xs[position]
  if (x === undefined) return undefined
  const wide = window.to - window.from
  const end = chart.ends?.[position]
  const middle = end === undefined ? x : (x + end) / 2
  return {
    row: chart.rowAt(position),
    position,
    x,
    text: chart.textAt(position),
    place: percent((middle - window.from) / wide),
    band: chart.series.some(({ kind }) => kind === "bar")
      ? end === undefined
        ? { from: percent((x - chart.step / 2 - window.from) / wide), width: percent(chart.step / wide) }
        : { from: percent((x - window.from) / wide), width: percent((end - x) / wide) }
      : undefined,
    items: chart.series.flatMap((series): ReadonlyArray<Item> => {
      if (series.absent?.[position] === 1) return []
      const isMissing = series.values[position] !== series.values[position]
      const isEstimate = series.estimated?.[position] === 1
      return [{
        series,
        name: isEstimate ? estimateTextOf(scene.chart, series) : series.name,
        text: series.textAt(position),
        isEstimate,
        isMissing,
        place: isMissing ? undefined : onScale(scene, series.high[position]!)
      }]
    }),
    events: chart.events.filter(({ at }) => rowNear(chart, at) === position).map(({ event }) => event)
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
  const [first, last] = path.within(xs, from, to)
  // A row that started before the window can still be in it.
  return ends === undefined ? [first, last] : [Math.min(first, path.within(ends, from, Infinity)[0]), last]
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
  const ends = [chart.xs[first]!, chart.xs[last - 1]!] as const
  const text = first >= last
    ? ""
    : last - first === 1
    ? chart.textAt(first)
    : chart.kind === "category"
    ? `${chart.textAt(first)} – ${chart.textAt(last - 1)}`
    : chart.rangeText(...ends)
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
  const { chart, height, width, window } = scene
  const view: View = { width, height, fromX: window.from, toX: window.to, fromY: scene.from, toY: scene.to }
  const slot = slotsOf(chart, view).get(series) ?? { width: 0, offset: 0 }
  const [first, last] = inView(scene)
  const all: Array<Place> = []
  for (let i = first; i < last; i++) {
    const value = series.values[i]!
    if (value !== value) continue
    const low = percent((scene.to - Math.max(scene.chart.y.scale === undefined ? -Infinity : scene.from, series.low[i]!)) / (scene.to - scene.from))
    const high = percent((scene.to - series.high[i]!) / (scene.to - scene.from))
    all.push({
      position: i,
      value,
      x: percent((chart.xs[i]! - window.from) / (window.to - window.from) + slot.offset / width),
      y: series.kind === "line" ? high : Math.min(low, high),
      width: chart.ends === undefined ? percent(slot.width / width) : percent((chart.ends[i]! - chart.xs[i]!) / (window.to - window.from)),
      height: Math.abs(low - high)
    })
  }
  return all
}
