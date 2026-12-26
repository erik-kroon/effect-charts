/**
 * The behaviour of a chart, with no look of its own: its size, reading and zooming it with a mouse, a finger or the keys, and
 * what a screen reader says. You draw it, with `Draw` or with your own elements.
 *
 * ```ts
 * Plot(h, {
 *   props: { chart: model.cash, label: "Cash per month" },
 *   onEmit: (event) => (event._tag === "Pressed" ? Message.OpenedMonth({ row: event.row }) : undefined),
 *   view: (plot) =>
 *     plot.area(h.div.class("plot")).children(
 *       h.svg.attrs({ width: "100%", height: "100%" }).children(h.lazy(Draw.marks, plot.scene)),
 *       plot.reading && h.p(plot.reading.text)
 *     )
 * })
 * ```
 *
 * `area` goes on the element that is exactly as large as the plot. Give it a size of its own in CSS. Inside a `PlotGroup`, what
 * is read and what is in view are those of the group.
 *
 * | Key | What it does |
 * | --- | --- |
 * | Left, Right | The row before or after. With Shift, ten rows |
 * | Page Up, Page Down | A tenth of the chart |
 * | Home, End | The first or the last row |
 * | Enter | The same as a click on the row that is read |
 * | Escape | Stops a drag, or stops reading |
 *
 * With `zoom` as its prop, a person can zoom it too: see `Zoom.ts`.
 */
import * as Schema from "effect/Schema"
import * as UiSchema from "effect/ui/UiSchema"
import { Html } from "effect/ui/html"
import { ChartSchema } from "./Chart.ts"
import type { Chart, Series } from "./Chart.ts"
import { follow } from "./Follow.ts"
import type { Followed } from "./Followed.ts"
import type { Report, Shared, Zoom } from "./internal/look.ts"
import { GroupKey, GroupMessage, passed, WindowSchema, ZoomProp } from "./internal/look.ts"
import { nearest } from "./internal/path.ts"
import { isSame, partOf, spanOf, union } from "./internal/zoom.ts"
import type { Reading, Scene, Window } from "./Scene.ts"
import * as Scenes from "./Scene.ts"
import { widthOf } from "./Scale.ts"
import type { Words } from "./Words.ts"

export const PlotMessage = UiSchema.TaggedEnum({
  FollowedArea: { followed: passed<Followed>() },
  FocusedArea: {},
  BlurredArea: {},
  PressedKey: { key: Schema.String, shift: Schema.Boolean },
  PressedReset: {}
})

export const PlotEvents = UiSchema.TaggedEnum({
  /**
   * A person reads another row, or none when `x` is `null`. `row` is its index in the rows given to `Chart.make`, or `undefined`
   * where a row did not come. `name` is the row of a heatmap.
   */
  Read: { row: Schema.UndefinedOr(Schema.Number), x: Schema.NullOr(Schema.Number), name: Schema.optionalKey(Schema.String) },
  /** Another part of x was chosen, or all of it. It comes once a drag or the wheel has ended. In a group, the group tells it. */
  Zoomed: { window: Schema.NullOr(WindowSchema) },
  /**
   * A click or Enter on a row, or a tap on the one that is read: the first tap of a finger only reads. `name` is the mark that the pointer
   * is on, when it is on one.
   */
  Pressed: { row: Schema.UndefinedOr(Schema.Number), x: Schema.Number, name: Schema.NullOr(Schema.String) }
})

const SizeSchema = Schema.Struct({ width: Schema.Number, height: Schema.Number, letters: Schema.optionalKey(Schema.Number) })

export const PlotProps = Schema.Struct({
  chart: ChartSchema,
  /** What the chart shows, for a screen reader. */
  label: Schema.String,
  /** Whether a person can zoom: `zoom`, which brings all that it needs. In a group, the group says. */
  zoom: ZoomProp,
  /** The part of x to show, when you decide it. `null` is all of it. Without this, the plot keeps what a person chose. */
  window: Schema.optionalKey(Schema.UndefinedOr(Schema.NullOr(WindowSchema))),
  /** The place on x that is read, when you decide it. `null` reads nothing. Without this, the plot keeps its own. */
  reading: Schema.optionalKey(Schema.UndefinedOr(Schema.NullOr(Schema.Number))),
  /** The names of the marks to leave out. `hiddenAfter` says which they are after a press in a legend. */
  hidden: Schema.optionalKey(Schema.Array(Schema.String)),
  /** The size to draw for until the browser has measured it. */
  size: Schema.optionalKey(Schema.UndefinedOr(SizeSchema))
})
export type PlotProps = typeof PlotProps.Type

export const PlotModel = Schema.Struct({
  size: Schema.NullOr(SizeSchema),
  /** Whether the browser says its size before it paints. A server does not, so there the chart is drawn for a usual one. */
  isMeasured: Schema.Boolean,
  /** A plot that nobody can see does not draw what passes in its group. */
  isSeen: Schema.Boolean,
  /** The part of x that a person chose, for a plot with no group. */
  window: Schema.NullOr(WindowSchema),
  /** The part in view while the wheel still turns. */
  moving: Schema.NullOr(WindowSchema),
  /** Where a drag started, and where it is. */
  drag: Schema.NullOr(WindowSchema),
  /**
   * The row that is read on this plot, and not on another of the group. `across` and `down` are where the pointer is, from 0 to 1. The
   * keys read on when the mouse leaves, and the mouse does not. The highest `turn` in a group is the one that all of it shows.
   */
  read: Schema.NullOr(Schema.Struct({ position: Schema.Number, x: Schema.Number, isByKeys: Schema.Boolean, down: Schema.NullOr(Schema.Number), across: Schema.NullOr(Schema.Number), turn: Schema.Number })),
  /** Whether the plot stands in the right half of the page, and how many pixels can be seen over it, up to a thousand. */
  isRight: Schema.Boolean,
  above: Schema.Number,
  /** The place that was pressed last. The keys go on from there, also when the mouse has left since. */
  pressed: Schema.NullOr(Schema.Number),
  /** The last turn that it had in its group. */
  acted: Schema.Number,
  /** Whether a key has just changed what is in view, and no row was read since. That is then said before the row. */
  isTold: Schema.Boolean,
  /** How often its own button showed all again. */
  resets: Schema.Number,
  /** Where a finger tapped to read. The next tap there, or on the same row, is a press. */
  tapped: Schema.NullOr(Schema.Struct({ x: Schema.NullOr(Schema.Number), across: Schema.Number, down: Schema.Number }))
})
export type PlotModel = typeof PlotModel.Type

/** What a plot shows, from its props, its Model and its group. */
interface State {
  readonly chart: Chart
  /** The group, when this chart belongs to it. */
  readonly group: Shared | undefined
  /** What a person can zoom with, when it can be zoomed. */
  readonly zoom: Zoom | undefined
  /** All of x that a hand on this chart goes through: its own, and what is in view when that is of another one in the group. */
  readonly whole: Window
  /** All of x, of this chart and of the others in the group. */
  readonly all: Window
  /** The part that was chosen, and the one in view while the wheel turns. */
  readonly window: Window | null
  readonly drag: Window | null
  readonly scene: Scene
  readonly isZoomed: boolean
  /** Whether what is read is read here, and not on another plot of the group. */
  readonly isHere: boolean
  /** The place that is read, and the row there. There is no row when the nearest one is far away, or out of view. */
  readonly x: number | null
  readonly position: number | undefined
}

const stateOf = (props: PlotProps, model: PlotModel, above: Shared | undefined): State => {
  const chart = props.chart.without(props.hidden ?? [])
  // A group of charts over time has nothing to say to a histogram.
  const group = above?.kind === chart.kind ? above : undefined
  const passing = model.isSeen ? group : undefined
  // A chart that has nothing to do with the others of its group is zoomed by itself.
  const zoom = (above === undefined ? props.zoom : above.zoom) || undefined
  const own = Scenes.wholeOf(chart)
  const window = group !== undefined ? group.window : props.window !== undefined ? props.window && chart.partOf(props.window) : zoom ? partOf(model.window, own) : null
  const size = model.size ?? props.size
  const all = union(group?.whole ?? null, own)
  // Bars have room beside the first and the last one, and lines do not. Under each other they still show the same part of x. A chart that is
  // shorter than the others by more than a row shows all of its own.
  const isNear = chart.domain === undefined && !isSame(all, own) && own.from - all.from < chart.step && all.to - own.to < chart.step
  const usual = isNear ? all : own
  // Nothing goes on past all of a chart while the wheel turns, since that is also where it ends.
  const turning = model.moving ?? passing?.moving
  const isAll = turning && turning.from <= usual.from && turning.to >= usual.to
  // A chart with nothing in this part says so. To show another part would look as if it was the same one.
  const shown = isAll ? undefined : turning ?? window ?? undefined
  const scene = Scenes.make(chart, size ?? Scenes.usual, shown ?? (isNear ? all : undefined), size === undefined && model.isMeasured)
  // The group hears of it a moment later, so what is new here does not wait for that.
  const isHere = model.read !== null && model.read.turn >= (passing?.turn ?? 0)
  const x = props.reading !== undefined ? props.reading && chart.placeOf(props.reading) : (isHere ? model.read?.x : passing?.x) ?? null
  const isOwn = model.read !== null && x === model.read.x && chart.xs[model.read.position] === x
  const near = x === null ? undefined : isOwn ? model.read!.position : Scenes.rowFor(scene, x)
  return {
    chart,
    group,
    zoom,
    whole: union(window, usual),
    all,
    window,
    drag: spanOf(model.drag) ?? passing?.drag ?? null,
    scene,
    // Not before the hand rests. A button that shows all again would else come under it, and take the rest of the turn.
    isZoomed: window !== null,
    isHere,
    x,
    position: near === undefined || !isInView(scene, near) ? undefined : near
  }
}

const isInView = (scene: Scene, position: number): boolean => {
  const [first, last] = Scenes.inView(scene)
  return position >= first && position < last
}

/** The row that somebody reads on this plot, also when the group shows another, or when it is out of view. */
const ownOf = ({ xs }: Chart, { read }: PlotModel): number | undefined =>
  read !== null && xs[read.position] === read.x ? read.position : undefined

/** The row that is nearest to the one that was read or pressed last, when that is gone, as in live data. */
const lastOf = (scene: Scene, { pressed, read }: PlotModel): number | undefined => {
  const x = read?.x ?? pressed
  return x === null ? undefined : Scenes.nearest(scene, x)
}

/** What a plot tells its group. */
const reportOf = (model: PlotModel, props: PlotProps): Report => ({
  kind: props.chart.kind,
  x: model.read?.x ?? null,
  turn: model.read?.turn ?? 0,
  drag: spanOf(model.drag),
  moving: model.moving,
  whole: Scenes.wholeOf(props.chart),
  acted: model.acted
})

/** The row that reading starts at: the latest one in view, and not one in a forecast. */
const latestOf = (scene: Scene): number | undefined => Scenes.latestIn(scene.chart, Scenes.inView(scene))

/** How far each key goes, or where to. `count` is how many rows are in view. */
const steps: Readonly<Record<string, (at: number, step: number, count: number, length: number) => number>> = {
  ArrowRight: (at, step) => at + step,
  ArrowUp: (at, step) => at + step,
  ArrowLeft: (at, step) => at - step,
  ArrowDown: (at, step) => at - step,
  PageUp: (at, _, count) => at + Math.max(1, Math.round(count / 10)),
  PageDown: (at, _, count) => at - Math.max(1, Math.round(count / 10)),
  Home: () => 0,
  End: (_, __, ___, length) => length - 1
}

/** What a heatmap brings with its rows. The pointer and the keys then go up and down too. */
const cellsOf = ({ series }: Chart) => series[0]?.code?.cells

/** The mark that the pointer is on. */
const nearOf = (scene: Scene, position: number, across: number | null, down: number | null): Series | undefined => {
  const cells = cellsOf(scene.chart)
  return down === null
    ? undefined
    : cells !== undefined
    ? scene.chart.series[cells.laneOf(scene.chart, down)]
    : across === null
    ? undefined
    : Scenes.markAt(scene, position, across, down)
}

/** One row as a sentence: its time or name, then each value, then what happened. Of very many marks, the highest. */
export const spokenOf = ({ events, items, periods, text }: Reading, { more }: Pick<Words, "more">): string => {
  const rest = items.length - 8
  return [text, ...Scenes.highest(items, 8).map((item) => `${item.name}: ${item.text}`), ...(rest > 0 ? [more(rest)] : []), ...[...periods, ...events].map(({ name }) => name)].join(", ")
}

/** About how many pixels high the box is that says all of this. A long name takes more than one line. */
const heightOf = ({ events, items, periods, total }: Reading, { letters, width }: Scene): number => {
  const room = Math.max(width, 224) / letters - 24
  const linesOf = (name: string, less = 0) => Math.ceil((widthOf(name) * 1.15) / Math.max(40, room - less))
  const lines = [
    ...Scenes.highest(items, 8).map(({ name, text }) => linesOf(name, widthOf(text) + 40)),
    ...[...periods, ...events].map(({ name }) => linesOf(name)),
    total ? 1 : 0,
    items.length > 8 ? 1 : 0
  ]
  return (lines.reduce((sum, each) => sum + each, 1) * 21 + 34) * letters
}

/**
 * Which marks are hidden after a press on the name of one. A press shows only that mark, and a press on the only one shows all
 * again. With `isMore`, it hides or shows that one.
 */
export const hiddenAfter = (names: ReadonlyArray<string>, hidden: ReadonlyArray<string>, name: string, isMore: boolean): ReadonlyArray<string> => {
  const others = names.filter((each) => each !== name)
  const isOnly = !hidden.includes(name) && others.every((each) => hidden.includes(each))
  const next = isMore
    ? hidden.includes(name) ? hidden.filter((each) => each !== name) : [...hidden, name]
    : isOnly ? [] : others
  // With nothing left to see, all of them come back.
  return names.every((each) => next.includes(each)) ? [] : next
}


export const Plot = Html.component({
  name: "effect-charts/Plot",
  props: PlotProps,
  model: PlotModel,
  message: PlotMessage,
  events: PlotEvents,
  reads: { group: { provider: GroupKey, optional: true, report: reportOf } }
}).make({
  init: () => ({ size: null, isMeasured: typeof ResizeObserver !== "undefined", isSeen: true, window: null, moving: null, drag: null, read: null, isRight: false, above: 1000, pressed: null, acted: 0, isTold: false, resets: 0, tapped: null }),
  update: ($, message) => {
    const { model, props } = $
    const state = stateOf(props, model, $.reads.group)
    const { chart, group, position: now, scene, whole, zoom } = state
    const { from, to } = scene.window
    const at = (across: number) => from + across * (to - from)
    const cells = cellsOf(chart)
    /** Which row of a heatmap is so far down. In any other chart, all of it is one. */
    const laneAt = (down: number | null | undefined) => cells?.laneOf(chart, down ?? 0) ?? 0
    /** Shows another part of x, here or in the group. A turn of the wheel that has not come to rest does not take it back. */
    const choose = (window: Window | null, more: Partial<PlotModel> = {}) => {
      const isOwned = group !== undefined ? group.isOwned : props.window !== undefined
      // An owner can need a moment to give it back. What was there before is not shown again until then.
      const next = { ...more, moving: isOwned && more.moving !== undefined ? more.moving : null }
      return isSame(window, state.window)
        ? $.evolve(next)
        : group !== undefined
        ? $.evolve(next).send(GroupKey, GroupMessage.ChoseWindow({ window }))
        : $.evolve({ ...next, window }).emit(PlotEvents.Zoomed({ window }))
    }
    const go = (
      position: number | undefined,
      { across = null, canMove = false, down = null, isAgain = false, isByKeys = false }: {
        readonly isByKeys?: boolean
        readonly across?: number | null
        readonly down?: number | null
        readonly isAgain?: boolean
        /** Whether the view follows to a row that is out of it. */
        readonly canMove?: boolean
      }
    ) => {
      if (position === undefined) return model
      const x = chart.xs[position]!
      // Who has the turn keeps it, so the group hears nothing new while a pointer moves on one row. New data is nobody's turn.
      const turn = model.read !== null && (isAgain || model.read.turn >= (group?.turn ?? 0)) ? model.read.turn : (group?.acted ?? 0) + 1
      const isRead = model.read?.position === position && model.read.x === x
      const read = { position, x, isByKeys, down, across, turn }
      const name = cells === undefined ? null : chart.series[laneAt(down)]!.name
      // Only a key that goes on to a row out of view takes the view with it. Nothing else about reading does.
      const next = canMove ? zoom?.along(scene, whole, position) : undefined
      const now = { read, acted: turn, isTold: false }
      const step = next !== undefined ? choose(next, now) : $.evolve(now)
      return isRead && laneAt(model.read?.down) === laneAt(down)
        ? step
        : step.emit(PlotEvents.Read({ row: chart.rowAt(position), x, ...(name !== null && { name }) }))
    }
    // Who read with the keys goes on from there when the focus comes back.
    const stop = () => (model.read === null ? model : $.evolve({ read: null, tapped: null, pressed: model.read.isByKeys ? model.read.x : model.pressed }).emit(PlotEvents.Read({ row: undefined, x: null })))
    const rowUnder = (across: number, down: number) => {
      if (Scenes.isOfDots(chart)) return chart.series[0]!.dots!.nearest(scene, across, down)
      return Scenes.nearest(scene, at(across))
    }
    const press = (position: number | undefined, across: number | null, down: number | null) => {
      const reading = position === undefined ? undefined : Scenes.read(scene, position)
      if (reading === undefined) return model
      const name = nearOf(scene, reading.position, across, down)?.name ?? null
      return $.evolve({ pressed: reading.x }).emit(PlotEvents.Pressed({ row: reading.row, x: reading.x, name }))
    }

    return PlotMessage.match(message, {
      FollowedArea: ({ followed }) => {
        switch (followed._tag) {
          case "Resized": {
            const { _tag: _, ...size } = followed
            return $.evolve({ size })
          }
          case "Unsized":
            return $.evolve({ isMeasured: false })
          case "Seen":
            return $.evolve({ isSeen: followed.isSeen })
          case "Moved": {
            const { across, down, isAgain } = followed
            // A pointer that rests does not take the row from someone who reads with the keys.
            if (isAgain === true && model.read?.isByKeys !== false) return model
            const row = rowUnder(across, down)
            return row === undefined ? stop() : go(row, { across, down, isAgain: isAgain === true })
          }
          case "Placed":
            return $.evolve({ above: followed.above, isRight: followed.isRight })
          case "Left":
            return model.read?.isByKeys === true ? model : stop()
          case "Pressed": {
            const { across, down, isTouch } = followed
            const row = rowUnder(across, down)
            const x = row === undefined ? null : chart.xs[row]!
            // A finger has no other way to read than a tap, so the first one does not press as well. On live data, the row under the second
            // tap can be another one, so a tap at the same place counts too.
            const { tapped } = model
            const isKnown = tapped !== null &&
              ((Math.abs(across - tapped.across) * scene.width < 24 && Math.abs(down - tapped.down) * scene.height < 24) || (x === tapped.x && laneAt(down) === laneAt(tapped.down)))
            return isTouch === true && !isKnown ? $.evolve({ tapped: { x, across, down } }) : press(row, across, down)
          }
          // New data is all beside what was chosen, or the owner has ended the zoom.
          case "Unzoomed":
            return group === undefined && model.window !== null && props.window === undefined
              ? $.evolve({ window: null }).emit(PlotEvents.Zoomed({ window: null }))
              : model
          default:
            // Its owner can end the zoom while a person drags.
            return zoom === undefined
              ? $.evolve({ drag: null, moving: null })
              : zoom.heard(followed, {
                model, scene, whole, all: state.all, window: state.window, evolve: (more) => $.evolve(more), choose
              })
        }
      },
      FocusedArea: () => (model.read === null ? go(now ?? lastOf(scene, model) ?? latestOf(scene), { isByKeys: true, down: cells === undefined ? null : 0 }) : model),
      BlurredArea: () => (model.read?.isByKeys === true ? stop() : model),
      // The button goes away, and the focus would go with it.
      PressedReset: () => choose(null, { resets: model.resets + 1 }),
      PressedKey: ({ key, shift }) => {
        if (key === "Escape") return stop()
        if (key === "Enter") return press(ownOf(chart, model) ?? now, null, cells === undefined ? null : model.read?.down ?? 0)
        if (zoom !== undefined && key in zoom.keys) return choose(zoom.pressed(key, scene, whole, now === undefined ? (from + to) / 2 : chart.xs[now]!), { isTold: true })
        const [first, last] = Scenes.inView(scene)
        // On from the row that the keys read here, also when the pointer has read another chart since.
        const start = ownOf(chart, model) ?? now ?? lastOf(scene, model) ?? latestOf(scene)
        if (chart.length === 0) return model
        // With many rows on each pixel, one step has to be so many that the eye can follow it.
        const step = Math.max(1, Math.round((last - first) / scene.width)) * (shift ? 10 : 1)
        const down = cells?.downAfter(chart, key, model.read?.down ?? 0) ?? null
        if (down !== null && start !== undefined && (key === "ArrowUp" || key === "ArrowDown")) return go(start, { isByKeys: true, down, canMove: true })
        // With no row in view, the keys go to the nearest one.
        const wanted = start === undefined ? nearest(chart.xs, (from + to) / 2) : steps[key]!(start, step, last - first, chart.length)
        // A person who cannot zoom cannot go where nothing is shown either.
        const [least, most] = zoom !== undefined || first >= last ? [0, chart.length] : [first, last]
        return go(Math.min(most - 1, Math.max(least, wanted)), { isByKeys: true, down, canMove: true })
      }
    })
  },
  parts: (p, model) => {
    const { props } = p
    const { chart, drag, group, isHere, isZoomed, position, scene, x, zoom } = stateOf(props, model, p.reads.group)
    const cells = cellsOf(chart)
    const reading = position === undefined ? undefined : Scenes.read(scene, position)
    // A screen reader says the row that is read here, and not the one of another chart in the group.
    const resting = ownOf(chart, model) ?? position ?? lastOf(scene, model) ?? latestOf(scene)
    const said = resting === undefined ? undefined : resting === position ? reading : Scenes.read(scene, resting)
    // On the page, the first drawing has no size yet, and only `area` can say it. A chart with no rows can do without.
    let isThere = model.size !== null || !model.isMeasured || chart.isEmpty
    if (!isThere) {
      queueMicrotask(() => {
        if (!isThere) throw new Error("Plot: put the drawing in the `area` that you get, or nobody can read it: area(h.div).children(…)")
      })
    }
    const near = reading === undefined || !isHere || model.read === null || (chart.series.length < 2 && cells === undefined) ? undefined : nearOf(scene, reading.position, model.read.across, model.read.down)
    return {
      /** What to draw. It is the same object until the chart, its size or its window changes, so pass it to `h.lazy`. */
      scene,
      /** The row that is read, or `undefined`. */
      reading,
      /** Whether it is read here, by the pointer or the keys, and not only in another chart of the group. */
      isHere,
      /** Whether it stands in a group with other charts. */
      isLinked: group !== undefined,
      /** What draws the values of a row that is read on another chart of the group. */
      brief: isHere ? undefined : group?.brief,
      /** Where the place that is read stands. It is there also when no row is near it, as in a chart of a group. */
      cursor: x === null ? undefined : reading?.place ?? Scenes.placeOfX(scene, x),
      /** The mark that the pointer is on. */
      near,
      /** Whether the drag is on this plot, and not on another of the group. */
      isMarking: model.drag !== null,
      /** The part that a drag has marked so far. */
      marked: drag === null ? undefined : zoom?.markedOf(scene, drag),
      /** What draws the part that is marked, on a chart that a person can zoom. */
      zoom,
      /** Whether only a part of the chart is in view. */
      isZoomed,
      /** A button that shows all of x again. */
      reset: p.part("button", (button) => button.attr("type", "button").on("click", PlotMessage.PressedReset())),
      /** The element that is as large as the plot. */
      area: p.part("div", (area) => {
        isThere = true
        return follow(area, {
          zoom,
          isZoomed,
          view: scene,
          // Of a group, the plot that a person was at last takes the focus.
          focus: model.resets + (group !== undefined && model.acted > 0 && model.acted === group.acted ? group.resets : 0)
        }, (followed) => PlotMessage.FollowedArea({ followed }))
          .attrs({
            role: "slider",
            // With no rows there is nothing to go through. It still keeps the focus of who is on it, since rows can come back.
            tabindex: chart.length === 0 ? "-1" : "0",
            "aria-label": props.label,
            "aria-valuemin": said === undefined ? "0" : "1",
            "aria-valuemax": String(chart.length),
            "aria-valuenow": said === undefined ? "0" : String(said.position + 1),
            "aria-valuetext": (model.isTold && zoom ? `${zoom.markedOf(scene, scene.window).text}, ` : "") + (said === undefined
              ? chart.words.missing
              : cells !== undefined
              ? cells.said(said, chart.series[cells.laneOf(chart, model.read?.down ?? 0)]!)
              : spokenOf(said, chart.words)),
            "data-zoom": zoom && "",
            "aria-keyshortcuts": zoom && "+ - 0",
            "data-here": isHere ? "" : undefined,
            "data-edge": model.isRight ? "right" : undefined,
            // A box over the plot would go out of the screen. It is about as high as its lines.
            "data-high": reading !== undefined && model.above < heightOf(reading, scene) ? "" : undefined
          })
          // A press gives the focus too, and is no wish to read from the last row on. A browser knows which one it was.
          .on("focus", ({ focusVisible }) => (focusVisible ? PlotMessage.FocusedArea() : undefined))
          .on("blur", PlotMessage.BlurredArea())
          .on(
            "keydown",
            ({ alt, ctrl, key, meta, shift }) =>
              !alt && !ctrl && !meta &&
                (key in steps || ((key === "Escape" || key === "Enter") && (position !== undefined || model.read !== null)) || (zoom !== undefined && key in zoom.keys))
                ? PlotMessage.PressedKey({ key, shift })
                : undefined,
            { preventDefault: true }
          )
      })
    }
  }
})
