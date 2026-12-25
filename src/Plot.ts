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
 * | + and - | Closer and further away, with `zoom` |
 * | 0 | All of the chart again, with `zoom` |
 *
 * | With `zoom` | What it does |
 * | --- | --- |
 * | Drag with a mouse or a pen | Shows only the part that was marked |
 * | Two fingers, or the wheel with Control or Command | Closer and further away. A wheel alone still scrolls the page |
 * | Two fingers sideways | Moves along a chart that is zoomed |
 * | Double click | All of the chart again |
 */
import * as Schema from "effect/Schema"
import * as Component from "effect/ui/Component"
import * as Mount from "effect/ui/Mount"
import * as UiSchema from "effect/ui/UiSchema"
import { Html, HtmlCommand } from "effect/ui/html"
import { ChartSchema } from "./Chart.ts"
import type { Chart, Series } from "./Chart.ts"
import { Follow, Followed } from "./Follow.ts"
import type { Report, Shared } from "./internal/look.ts"
import { GroupKey, GroupMessage, WindowSchema } from "./internal/look.ts"
import { nearest } from "./internal/path.ts"
import { isSame, kept, moved, partOf, scaled, union } from "./internal/zoom.ts"
import type { Reading, Scene, Window } from "./Scene.ts"
import * as Scenes from "./Scene.ts"
import { widthOf } from "./Scale.ts"
import type { Words } from "./Words.ts"

export const PlotMessage = UiSchema.TaggedEnum({
  FollowedArea: { followed: Followed },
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
  /** Whether a person can zoom. In a group, the group says. */
  zoom: Schema.optionalKey(Schema.Boolean),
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
  drag: Schema.NullOr(Schema.Struct({ start: Schema.Number, end: Schema.Number })),
  /**
   * The row that is read on this plot, and not on another of the group. `across` and `down` are where the pointer is, from 0 to 1. The
   * keys read on when the mouse leaves, and the mouse does not. The highest `turn` in a group is the one that all of it shows.
   */
  read: Schema.NullOr(Schema.Struct({ position: Schema.Number, x: Schema.Number, isByKeys: Schema.Boolean, down: Schema.NullOr(Schema.Number), across: Schema.NullOr(Schema.Number), turn: Schema.Number })),
  /** Whether the plot stands in the right half of the page, and how much of the screen is over it when that is little. */
  isRight: Schema.Boolean,
  above: Schema.NullOr(Schema.Number),
  /** The place that was pressed last. The keys go on from there, also when the mouse has left since. */
  pressed: Schema.NullOr(Schema.Number),
  /** The last turn that it had in its group. */
  acted: Schema.Number,
  /** Where a finger tapped to read. The next tap there, or on the same row, is a press. */
  tapped: Schema.NullOr(Schema.Struct({ x: Schema.NullOr(Schema.Number), across: Schema.Number, down: Schema.Number }))
})
export type PlotModel = typeof PlotModel.Type

const spanOf = (drag: PlotModel["drag"]): Window | null =>
  drag === null ? null : { from: Math.min(drag.start, drag.end), to: Math.max(drag.start, drag.end) }

/** What a plot shows, from its props, its Model and its group. */
interface State {
  readonly chart: Chart
  /** The group, when this chart belongs to it. */
  readonly group: Shared | undefined
  readonly canZoom: boolean
  /** All of x, of this chart and of the others in the group. */
  readonly whole: Window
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
  const canZoom = above?.zoom ?? props.zoom === true
  const own = Scenes.wholeOf(chart)
  const window = group !== undefined ? group.window : props.window !== undefined ? props.window && chart.partOf(props.window) : canZoom ? partOf(model.window, own) : null
  // A chart with nothing in this part says so. To show another part would look as if it was the same one.
  const shown = model.moving ?? passing?.moving ?? window ?? undefined
  const size = model.size ?? props.size
  const scene = Scenes.make(chart, size ?? Scenes.usual, shown, size === undefined && model.isMeasured)
  // The group hears of it a moment later, so what is new here does not wait for that.
  const isHere = model.read !== null && model.read.turn >= (passing?.turn ?? 0)
  const x = props.reading !== undefined ? props.reading && chart.placeOf(props.reading) : (isHere ? model.read?.x : passing?.x) ?? null
  const isOwn = model.read !== null && x === model.read.x && chart.xs[model.read.position] === x
  const near = x === null ? undefined : isOwn ? model.read!.position : Scenes.rowFor(scene, x)
  return {
    chart,
    group,
    canZoom,
    whole: union(group?.whole ?? null, own),
    window,
    drag: spanOf(model.drag) ?? passing?.drag ?? null,
    scene,
    isZoomed: shown !== undefined,
    isHere,
    x,
    position: near === undefined || !isInView(scene, near) ? undefined : near
  }
}

const isInView = (scene: Scene, position: number): boolean => {
  const [first, last] = Scenes.inView(scene)
  return position >= first && position < last
}

/** Whether the value of a row can be seen, and not only the edge of its bar. Of a bar that is wider than the view, that is any of it. */
const isShown = (scene: Scene, position: number): boolean => {
  const { from, to } = scene.window
  const middle = scene.chart.middles[position]!
  return isInView(scene, position) && ((middle >= from && middle <= to) || (scene.chart.ends?.[position] ?? 0) - scene.chart.xs[position]! > to - from)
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

/** How much more is in view after each key. */
const zooms: Readonly<Record<string, number>> = { "+": 0.5, "=": 0.5, "-": 2, "0": Infinity }

/** Whether each mark is a row of a heatmap. The pointer and the keys then go up and down too. */
const isOfCells = ({ series }: Chart): boolean => series.length > 0 && series[0]!.kind === "cell"

const laneOf = ({ series }: Chart, down: number): number => Math.min(series.length - 1, Math.max(0, Math.floor(down * series.length)))

/** The mark that the pointer is on. */
const nearOf = (scene: Scene, position: number, across: number | null, down: number | null): Series | undefined =>
  down === null
    ? undefined
    : isOfCells(scene.chart)
    ? scene.chart.series[laneOf(scene.chart, down)]
    : across === null
    ? undefined
    : Scenes.markAt(scene, position, across, down)

const cellOf = ({ items, text }: Reading, { name }: Series): string => `${name}, ${text}: ${items.find(({ series }) => series.name === name)?.text ?? ""}`

/** One row as a sentence: its time or name, then each value, then what happened. Of very many marks, the highest. */
export const spokenOf = ({ events, items, periods, text }: Reading, { more }: Pick<Words, "more">): string => {
  const said = Scenes.highest(items, 8)
  const rest = items.length - said.length
  return [text, ...said.map((item) => `${item.name}: ${item.text}`), ...(rest > 0 ? [more(rest)] : []), ...[...periods, ...events].map(({ name }) => name)].join(", ")
}

/** About how many pixels high the box is that says all of this. A long name takes more than one line. */
const heightOf = ({ events, items, periods, total }: Reading, { letters, width }: Scene): number => {
  const room = Math.max(width, 224) / letters - 24
  const linesOf = (name: string, less = 0) => Math.ceil((widthOf(name) * 1.15) / Math.max(40, room - less))
  const said = Scenes.highest(items, 8).reduce((sum, { name, text }) => sum + linesOf(name, widthOf(text) + 40), 0)
  const happened = [...periods, ...events].reduce((sum, { name }) => sum + linesOf(name), 0)
  const more = (total === undefined ? 0 : 1) + (items.length > 8 ? 1 : 0)
  return ((said + happened + more + 1) * 21 + 34) * letters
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

const PlotArea = Html.ref("PlotArea", "div")

export const Plot = Html.component({
  name: "effect-charts/Plot",
  props: PlotProps,
  model: PlotModel,
  message: PlotMessage,
  events: PlotEvents,
  reads: { group: { provider: GroupKey, optional: true, report: reportOf } }
}).make({
  init: () => ({ size: null, isMeasured: typeof ResizeObserver !== "undefined", isSeen: true, window: null, moving: null, drag: null, read: null, isRight: false, above: null, pressed: null, acted: 0, tapped: null }),
  update: ($, message) => {
    const { model, props } = $
    const state = stateOf(props, model, $.reads.group)
    const { canZoom, chart, group, position: now, scene, whole } = state
    const { from, to } = scene.window
    const at = (across: number) => from + across * (to - from)
    const fit = (next: Window) => {
      const found = kept(next, whole, 2 * chart.step)
      // Nobody can say a part of a millisecond, and an address with one is hard to read. Only the spans of a trace are shorter than that.
      return found === null || chart.kind !== "time" || chart.step < 1 ? found : { from: Math.round(found.from), to: Math.round(found.to) }
    }

    /** Shows another part of x, here or in the group. A turn of the wheel that has not come to rest does not take it back. */
    const choose = (window: Window | null, more: Partial<PlotModel> = {}) => {
      const next = { ...more, moving: null }
      return isSame(window, state.window)
        ? $.evolve(next)
        : group !== undefined
        ? $.evolve(next).send(GroupKey, GroupMessage.ChoseWindow({ window }))
        : $.evolve({ ...next, window }).emit(PlotEvents.Zoomed({ window }))
    }
    const go = (
      position: number | undefined,
      { above = model.above, across = null, canMove = false, down = null, isAgain = false, isByKeys = false, isRight = model.isRight }: {
        readonly isByKeys?: boolean
        readonly across?: number | null
        readonly down?: number | null
        readonly isRight?: boolean
        readonly above?: number | null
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
      const name = isOfCells(chart) ? chart.series[laneOf(chart, down ?? 0)]!.name : null
      const isSameLane = name === null || (model.read !== null && laneOf(chart, model.read.down ?? 0) === laneOf(chart, down ?? 0))
      // Only a key that goes on to a row out of view takes the view with it. Nothing else about reading does.
      const step = canMove && canZoom && !isShown(scene, position) ? choose(fit(moved(scene.window, x)), { read, isRight, above, acted: turn }) : $.evolve({ read, isRight, above, acted: turn })
      return isRead && isSameLane
        ? step
        : step.emit(PlotEvents.Read({ row: chart.rowAt(position), x, ...(name !== null && { name }) }))
    }
    const stop = () => (model.read === null ? model : $.evolve({ read: null, tapped: null }).emit(PlotEvents.Read({ row: undefined, x: null })))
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
      FollowedArea: ({ followed }) =>
        Followed.match(followed, {
          Resized: ({ _tag: _, ...size }) => $.evolve({ size }),
          Unsized: () => $.evolve({ isMeasured: false }),
          Seen: ({ isSeen }) => $.evolve({ isSeen }),
          Moved: ({ above = null, across, down, isAgain, isRight = false }) => {
            // A pointer that rests does not take the row from someone who reads with the keys.
            if (isAgain === true && model.read?.isByKeys !== false) return model
            const row = rowUnder(across, down)
            return row === undefined ? stop() : go(row, { above, across, down, isRight, isAgain: isAgain === true })
          },
          Placed: ({ above = null, isRight = false }) => (above === model.above && isRight === model.isRight ? model : $.evolve({ above, isRight })),
          Left: () => (model.read?.isByKeys === true ? model : stop()),
          // The start is kept as a place on x, since the chart can move while a person drags.
          Dragged: ({ from, to }) => !canZoom ? model : $.evolve({ drag: { start: model.drag?.start ?? at(from), end: at(to) } }),
          Dropped: () => {
            const span = spanOf(model.drag)
            // Its owner can end the zoom while a person drags.
            return span === null || !canZoom ? $.evolve({ drag: null }) : choose(fit(span) ?? state.window, { drag: null })
          },
          GaveUp: () => $.evolve({ drag: null }),
          Wheeled: ({ across, by, sideways }) => {
            const aside = sideways * (to - from)
            const next = fit(scaled({ from: from + aside, to: to + aside }, at(across), by))
            // All of it is a window too while the wheel turns, so that the end of the turn can tell it.
            return state.window === null && next === null ? model : $.evolve({ moving: next ?? whole })
          },
          Rested: () => (model.moving === null ? model : choose(fit(model.moving))),
          PressedTwice: () => choose(null),
          Pressed: ({ across, down, isTouch }) => {
            const row = rowUnder(across, down)
            const x = row === undefined ? null : chart.xs[row]!
            // A finger has no other way to read than a tap, so the first one does not press as well. On live data, the row under the second
            // tap can be another one, so a tap at the same place counts too.
            const { tapped } = model
            const isNear = tapped !== null && Math.abs(across - tapped.across) * scene.width < 24 && Math.abs(down - tapped.down) * scene.height < 24
            const isSame = tapped !== null && x === tapped.x && (!isOfCells(chart) || laneOf(chart, down) === laneOf(chart, tapped.down))
            return isTouch === true && !isNear && !isSame ? $.evolve({ tapped: { x, across, down } }) : press(row, across, down)
          },
          Unzoomed: () =>
            group === undefined && model.window !== null && props.window === undefined
              ? $.evolve({ window: null }).emit(PlotEvents.Zoomed({ window: null }))
              : model
        }),
      FocusedArea: () => (model.read === null ? go(now ?? latestOf(scene), { isByKeys: true, down: isOfCells(chart) ? 0 : null }) : model),
      BlurredArea: () => (model.read?.isByKeys === true ? stop() : model),
      // The button goes away, and the focus would go with it.
      PressedReset: () => choose(null).run(HtmlCommand.focus(PlotArea, () => Component.noop)),
      PressedKey: ({ key, shift }) => {
        if (key === "Escape") return stop()
        if (key === "Enter") return press(ownOf(chart, model) ?? now, null, isOfCells(chart) ? model.read?.down ?? 0 : null)
        const by = zooms[key]
        if (by !== undefined) {
          const around = now === undefined ? (from + to) / 2 : chart.xs[now]!
          return canZoom ? choose(by > 2 ? null : fit(scaled(scene.window, around, by))) : model
        }
        const [first, last] = Scenes.inView(scene)
        // On from the row that the keys read here, also when the pointer has read another chart since.
        const start = ownOf(chart, model) ?? now ?? lastOf(scene, model) ?? latestOf(scene)
        if (chart.length === 0) return model
        // With many rows on each pixel, one step has to be so many that the eye can follow it.
        const step = Math.max(1, Math.round((last - first) / scene.width)) * (shift ? 10 : 1)
        const lanes = isOfCells(chart) ? chart.series.length : 0
        const lane = laneOf(chart, model.read?.down ?? 0)
        const down = lanes === 0 ? null : ((key === "ArrowUp" ? lane - 1 : key === "ArrowDown" ? lane + 1 : lane) + 0.5) / lanes
        if (lanes > 0 && start !== undefined && (key === "ArrowUp" || key === "ArrowDown")) return go(start, { isByKeys: true, down, canMove: true })
        // With no row in view, the keys go to the nearest one.
        const wanted = start === undefined ? nearest(chart.xs, (from + to) / 2) : steps[key]!(start, step, last - first, chart.length)
        // A person who cannot zoom cannot go where nothing is shown either.
        const [least, most] = canZoom || first >= last ? [0, chart.length] : [first, last]
        return go(Math.min(most - 1, Math.max(least, wanted)), { isByKeys: true, down, canMove: true })
      }
    })
  },
  parts: (p, model) => {
    const { props } = p
    const { canZoom, chart, drag, group, isHere, isZoomed, position, scene, x } = stateOf(props, model, p.reads.group)
    const reading = position === undefined ? undefined : Scenes.read(scene, position)
    // A screen reader says the row that is read here, and not the one of another chart in the group.
    const resting = ownOf(chart, model) ?? position ?? lastOf(scene, model) ?? latestOf(scene)
    const said = resting === undefined ? undefined : resting === position ? reading : Scenes.read(scene, resting)
    const near = reading === undefined || !isHere || model.read === null || (chart.series.length < 2 && !isOfCells(chart)) ? undefined : nearOf(scene, reading.position, model.read.across, model.read.down)
    return {
      /** What to draw. It is the same object until the chart, its size or its window changes, so pass it to `h.lazy`. */
      scene,
      /** The row that is read, or `undefined`. */
      reading,
      /** Whether it is read here, by the pointer or the keys, and not only in another chart of the group. */
      isHere,
      /** Whether it stands in a group with other charts. */
      isLinked: group !== undefined,
      /** Where the place that is read stands. It is there also when no row is near it, as in a chart of a group. */
      cursor: x === null ? undefined : reading?.place ?? Scenes.placeOfX(scene, x),
      /** The mark that the pointer is on. */
      near,
      /** Whether the drag is on this plot, and not on another of the group. */
      isMarking: model.drag !== null,
      /** The part that a drag has marked so far. */
      marked: drag === null ? undefined : Scenes.markedOf(scene, drag),
      /** Whether only a part of the chart is in view. */
      isZoomed,
      /** A button that shows all of x again. */
      reset: p.part("button", (button) => button.attr("type", "button").on("click", PlotMessage.PressedReset())),
      /** The element that is as large as the plot. */
      area: p.part("div", (area) =>
        area
          .ref(PlotArea)
          .attrs({
            role: "slider",
            tabindex: chart.length === 0 ? undefined : "0",
            "aria-label": props.label,
            "aria-orientation": "horizontal",
            "aria-valuemin": said === undefined ? "0" : "1",
            "aria-valuemax": String(chart.length),
            "aria-valuenow": said === undefined ? "0" : String(said.position + 1),
            "aria-valuetext": said === undefined
              ? chart.words.missing
              : isOfCells(chart)
              ? cellOf(said, chart.series[laneOf(chart, model.read?.down ?? 0)]!)
              : spokenOf(said, chart.words),
            "data-zoom": canZoom ? "" : undefined,
            "aria-keyshortcuts": canZoom ? "+ - 0" : undefined,
            "data-here": isHere ? "" : undefined,
            "data-edge": model.isRight ? "right" : undefined,
            // A box over the plot would go out of the screen. It is about as high as its lines.
            "data-high": reading !== undefined && model.above !== null && model.above < heightOf(reading, scene) ? "" : undefined
          })
          .onMount(
            Follow({
              zoom: canZoom,
              isZoomed,
              from: scene.window.from,
              to: scene.window.to,
              ...(group !== undefined && { resets: group.resets, isLast: model.acted > 0 && model.acted === group.acted })
            })
              .pipe(Mount.map((followed) => PlotMessage.FollowedArea({ followed })))
          )
          // A press gives the focus too, and is no wish to read from the last row on. A browser knows which one it was.
          .on("focus", ({ focusVisible }) => (focusVisible ? PlotMessage.FocusedArea() : undefined))
          .on("blur", PlotMessage.BlurredArea())
          .on(
            "keydown",
            ({ alt, ctrl, key, meta, shift }) =>
              !alt && !ctrl && !meta &&
                (key in steps || ((key === "Escape" || key === "Enter") && (position !== undefined || model.read !== null)) || (canZoom && key in zooms))
                ? PlotMessage.PressedKey({ key, shift })
                : undefined,
            { preventDefault: true }
          ))
    }
  }
})
