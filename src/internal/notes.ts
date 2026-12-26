// Where the limits, the periods and the events of a chart stand, and at which rows they are said. It comes with `Notes`, so that a chart that has
// none does not carry it.
import type { Chart, NotesCode, Series } from "../Chart.ts"
import { isUsable } from "../Chart.ts"
import type { EventMark, Scene, Window } from "../Scene.ts"
import { limitText } from "../Scene.ts"
import { widthOf } from "../Scale.ts"
import type { Slot } from "./bars.ts"
import { percent, shortened } from "./labels.ts"
import type { View } from "./path.ts"
import * as path from "./path.ts"
import { endOf, isOfDays, rowNear, rowsSeen } from "./rows.ts"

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

/** Where the notes of a chart stand in a part of x. `view` is as large as the plot would be with the usual letters, and `width` as it is. */
export const placed: NotesCode["placed"] = (chart, view, width, slots, placeY) => {
  const { fromX: from, toX: to } = view
  const rules = rulesOf(chart, view, slots, placeY)
  const placeX = (value: number) => percent((Math.min(to, Math.max(from, value)) - from) / (to - from))
  return {
    rules,
    periods: chart.periods
      .map((each, index) => ({ ...each, index }))
      .filter((each) => each.to >= from && each.from <= to)
      .map(({ index, period, ...each }) => ({ period, index, from: placeX(each.from), width: percent((Math.min(to, each.to) - Math.max(from, each.from)) / (to - from)) })),
    events: eventsOf(chart, { from, to }, width, view.width, rules)
  }
}

/** What happened at a row, and what was true there. */
export const saidAt: NotesCode["saidAt"] = (scene, position) => ({
  events: scene.chart.events.filter(({ at }) => isSaidAt(scene, position, at, at) || isUnder(scene, position, at)).map(({ event }) => event),
  periods: scene.chart.periods.filter(({ from, to }) => isSaidAt(scene, position, from, to)).map(({ period }) => period)
})

export const told: NotesCode["told"] = ({ events, periods, rules }, { isShown, momentOf, partOf }) => {
  const all = {
    rules: rules.filter(({ to = 0, y }) => isUsable(y) && isUsable(to)),
    periods: periods.map((period) => ({ period, ...partOf(period.from, period.to) })).filter(({ from, to }) => from <= to),
    events: events.map((event) => ({ event, at: momentOf(event.at) })).filter(({ at }) => isShown(at)).sort((one, other) => one.at - other.at)
  }
  return { ...all, skipped: periods.length - all.periods.length + events.length - all.events.length }
}
