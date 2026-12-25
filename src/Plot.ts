/**
 * The behaviour of a chart, with no look of its own: its size, reading and zooming it with a mouse, a finger or the keys, and
 * what a screen reader says. You draw it, with `Draw` or with your own elements.
 *
 * ```ts
 * Plot(h, {
 *   props: { chart: model.cash, label: "Cash per month" },
 *   onEmit: { Read: ({ row }) => Message.ReadMonth({ row }) },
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
 * | Escape | Stops a drag, or stops reading |
 * | + and - | Closer and further away, with `zoom` |
 * | 0 | All of the chart again, with `zoom` |
 *
 * | With `zoom` and a mouse | What it does |
 * | --- | --- |
 * | Drag | Shows only the part that was marked |
 * | Pinch, or the wheel with Control or Command | Closer and further away. A wheel alone still scrolls the page |
 * | Two fingers sideways | Moves along a chart that is zoomed |
 * | Double click | All of the chart again |
 */
import * as Schema from "effect/Schema"
import * as Mount from "effect/ui/Mount"
import * as UiSchema from "effect/ui/UiSchema"
import { Html } from "effect/ui/html"
import { ChartSchema } from "./Chart.ts"
import type { Chart, Series } from "./Chart.ts"
import { Follow, Followed } from "./Follow.ts"
import { GroupKey, GroupMessage, Look, nowhere, WindowSchema } from "./internal/look.ts"
import { isSame, kept, moved, scaled } from "./internal/zoom.ts"
import type { Item, Reading, Scene, Window } from "./Scene.ts"
import * as Scenes from "./Scene.ts"

export const PlotMessage = UiSchema.TaggedEnum({
  FollowedArea: { followed: Followed },
  FocusedArea: {},
  BlurredArea: {},
  PressedKey: { key: Schema.String, shift: Schema.Boolean }
})

export const PlotEvents = UiSchema.TaggedEnum({
  /**
   * A person reads another row, or none when `x` is `null`. `row` is its index in the rows given to `Chart.make`, or `undefined`
   * where a row did not come.
   */
  Read: { row: Schema.UndefinedOr(Schema.Number), x: Schema.NullOr(Schema.Number) },
  /** Another part of x was chosen, or all of it. It comes once a drag or the wheel has ended. In a group, the group tells it. */
  Zoomed: { window: Schema.NullOr(WindowSchema) }
})

const SizeSchema = Schema.Struct({ width: Schema.Number, height: Schema.Number })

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
  look: Look,
  /** The row that a person reads on this plot, and not on another of the group. */
  position: Schema.NullOr(Schema.Number),
  /** How far down the pointer is, from 0 to 1. */
  down: Schema.NullOr(Schema.Number),
  // The keys read on when the mouse leaves, and the mouse does not.
  isByKeys: Schema.Boolean
})
export type PlotModel = typeof PlotModel.Type

type Group = { readonly look: Look; readonly zoom: boolean } | undefined

/** What a plot shows, from its props, its Model and its group. */
interface State {
  readonly chart: Chart
  readonly look: Look
  readonly canZoom: boolean
  readonly whole: Window
  readonly scene: Scene
  readonly isZoomed: boolean
  /** The place that is read, and the row there. There is no row when the nearest one is far away. */
  readonly x: number | null
  readonly position: number | undefined
}

/** The least part of x that one can zoom to: about two rows. */
const leastOf = (chart: Chart, whole: Window): number => (2 * (whole.to - whole.from)) / Math.max(2, chart.length)

const stateOf = (props: PlotProps, model: PlotModel, group: Group): State => {
  const chart = props.chart.without(props.hidden ?? [])
  const shared = group?.look ?? model.look
  const chosen = group === undefined && props.window !== undefined ? props.window : shared.window
  const look = { ...shared, window: chosen }
  const whole = Scenes.wholeOf(chart)
  const wanted = look.moving ?? look.window
  // A part that this chart has nothing in, such as one of older data, shows all of it.
  const window = wanted === null || wanted.to <= whole.from || wanted.from >= whole.to ? undefined : wanted
  const scene = Scenes.make(chart, model.size ?? props.size ?? Scenes.usual, window)
  const x = props.reading === undefined ? look.x : props.reading
  const isOwn = props.reading === undefined && model.position !== null && chart.xs[model.position] === x
  const near = x === null ? undefined : isOwn ? model.position! : Scenes.nearest(scene, x)
  const step = (whole.to - whole.from) / Math.max(1, chart.length - 1)
  const isFar = !isOwn && near !== undefined && Math.max(chart.xs[near]! - x!, x! - (chart.ends ?? chart.xs)[near]!) > 1.5 * step
  return { chart, look, canZoom: group?.zoom ?? props.zoom === true, whole, scene, isZoomed: window !== undefined, x, position: isFar ? undefined : near }
}

/** The last row in view that a mark has a settled value for. Reading starts there, and not in a forecast. */
const latestOf = (scene: Scene): number | undefined => {
  const [first, last] = Scenes.inView(scene)
  for (let i = last - 1; i >= first; i--) {
    for (const { estimated, values } of scene.chart.series) {
      if (values[i] === values[i] && estimated?.[i] !== 1) return i
    }
  }
  return first < last ? last - 1 : undefined
}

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

/** The pointer is on a mark when it is this many pixels above or below it, or nearer. */
const reach = 30

const nearestItem = ({ height }: Scene, { items }: Reading, down: number): Series | undefined => {
  let found: Item | undefined
  let least = (reach / height) * 100
  for (const item of items) {
    if (item.place === undefined) continue
    const away = Math.abs(item.place - down * 100)
    // Of two at the same place, the last one is drawn over the other.
    if (away <= least) [found, least] = [item, away]
  }
  return found?.series
}

/** One row in words: its time or name, then each value, then what happened. */
export const wordsOf = ({ events, items, text }: Reading): string =>
  [text, ...items.map((item) => `${item.name}: ${item.text}`), ...events.map(({ name }) => name)].join(", ")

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
  reads: { group: { provider: GroupKey, optional: true } }
}).make({
  init: () => ({ size: null, look: nowhere, position: null, down: null, isByKeys: false }),
  update: ($, message) => {
    const { model, props } = $
    const group = $.reads.group
    const { canZoom, chart, look, position: now, scene, whole } = stateOf(props, model, group)
    const { window } = scene
    const at = (across: number) => window.from + across * (window.to - window.from)
    const fit = (next: Window) => kept(next, whole, leastOf(chart, whole))

    /** Looks at something else, here or in the group. */
    const looks = (next: Partial<Look>, own: Partial<PlotModel> = {}) => {
      const after = { ...look, ...next }
      if (group !== undefined) return $.evolve(own).send(GroupKey, GroupMessage.LookedElsewhere({ look: after }))
      const step = $.evolve({ ...own, look: after })
      return after.moving === null && !isSame(after.window, look.window)
        ? step.emit(PlotEvents.Zoomed({ window: after.window }))
        : step
    }
    const go = (position: number | undefined, isByKeys: boolean, down: number | null = null) => {
      if (position === undefined) return $.model
      if (position === now && model.position === position) return $.evolve({ isByKeys, down })
      const x = chart.xs[position]!
      // The keys can go on to a row that is out of view. The view then follows.
      const next = look.window === null ? {} : { window: fit(moved(look.window, x)) }
      return looks({ x, ...(isByKeys && next) }, { position, isByKeys, down })
        .emit(PlotEvents.Read({ row: chart.rowAt(position), x }))
    }
    const stop = () =>
      model.position === null
        ? $.model
        : looks({ x: null }, { position: null, isByKeys: false, down: null }).emit(PlotEvents.Read({ row: undefined, x: null }))

    return PlotMessage.match(message, {
      FollowedArea: ({ followed }) =>
        Followed.match(followed, {
          Resized: (size) => $.evolve({ size: { width: size.width, height: size.height } }),
          Moved: ({ across, down }) => {
            if (!Scenes.isOfDots(chart)) return go(Scenes.nearest(scene, at(across)), false, down)
            const dot = chart.series[0]!.dots!.nearest(scene, across, down)
            return dot === undefined ? stop() : go(dot, false, down)
          },
          Left: () => (model.isByKeys ? $.model : stop()),
          Dragged: ({ from, to }) => looks({ drag: { from: at(Math.min(from, to)), to: at(Math.max(from, to)) } }),
          Dropped: () => {
            if (look.drag === null) return $.model
            // A part with no row in it would show nothing.
            const [first, last] = Scenes.rowsIn(chart, look.drag)
            return looks(last - first < 2 ? { drag: null } : { drag: null, window: fit(look.drag) })
          },
          GaveUp: () => looks({ drag: null }),
          Wheeled: ({ across, by, sideways }) => {
            const next = fit(scaled({ from: window.from + sideways * (window.to - window.from), to: window.to + sideways * (window.to - window.from) }, at(across), by))
            // All of it is a window too while the wheel turns, so that the end of the turn can tell it.
            return look.window === null && next === null ? $.model : looks({ moving: next ?? whole })
          },
          Rested: () => (look.moving === null ? $.model : looks({ moving: null, window: fit(look.moving) })),
          PressedTwice: () => (look.window === null ? $.model : looks({ window: null }))
        }),
      // A press gives the focus too, and the pointer has then already chosen a row.
      FocusedArea: () => (model.position === null ? go(now ?? latestOf(scene), true) : $.model),
      BlurredArea: () => stop(),
      PressedKey: ({ key, shift }) => {
        if (key === "Escape") return stop()
        const by = zooms[key]
        if (by !== undefined) {
          const around = now === undefined ? (window.from + window.to) / 2 : chart.xs[now]!
          return canZoom ? looks({ window: by > 2 ? null : fit(scaled(window, around, by)) }) : $.model
        }
        const [first, last] = Scenes.inView(scene)
        const from = now ?? latestOf(scene)
        if (from === undefined) return $.model
        // With many rows on each pixel, one step has to be so many that the eye can follow it.
        const step = Math.max(1, Math.round((last - first) / scene.width)) * (shift ? 10 : 1)
        const wanted = steps[key]!(from, step, last - first, chart.length)
        return go(Math.min(chart.length - 1, Math.max(0, wanted)), true)
      }
    })
  },
  parts: (p, model) => {
    const { props } = p
    const { canZoom, chart, isZoomed, look, position, scene, x } = stateOf(props, model, p.reads.group)
    const reading = position === undefined ? undefined : Scenes.read(scene, position)
    const resting = position ?? latestOf(scene)
    const said = resting === undefined ? undefined : Scenes.read(scene, resting)
    const near = reading === undefined || model.down === null || model.position === null || reading.items.length < 2
      ? undefined
      : nearestItem(scene, reading, model.down)
    return {
      /** What to draw. It is the same object until the chart, its size or its window changes, so pass it to `h.lazy`. */
      scene,
      /** The row that is read, or `undefined`. */
      reading,
      /** Whether it is read here, by the pointer or the keys, and not only in another chart of the group. */
      isHere: model.position !== null,
      /** Where the place that is read stands. It is there also when no row is near it, as in a chart of a group. */
      cursor: x === null ? undefined : reading?.place ?? Scenes.placeOfX(scene, x),
      /** The mark that the pointer is on. */
      near,
      /** The part that a drag has marked so far. */
      marked: look.drag === null ? undefined : Scenes.markedOf(scene, look.drag),
      /** Whether only a part of the chart is in view. */
      isZoomed,
      /** The element that is as large as the plot. */
      area: p.part("div", (area) =>
        area
          .attrs({
            role: "slider",
            tabindex: said === undefined ? undefined : "0",
            "aria-label": props.label,
            "aria-orientation": "horizontal",
            "aria-valuemin": chart.length === 0 ? "0" : "1",
            "aria-valuemax": String(chart.length),
            "aria-valuenow": said === undefined ? "0" : String(said.position + 1),
            "aria-valuetext": said === undefined ? chart.missing : wordsOf(said),
            "data-zoom": canZoom ? "" : undefined
          })
          .onMount(Follow({ zoom: canZoom }).pipe(Mount.map((followed) => PlotMessage.FollowedArea({ followed }))))
          .on("focus", PlotMessage.FocusedArea())
          .on("blur", PlotMessage.BlurredArea())
          .on(
            "keydown",
            ({ alt, ctrl, key, meta, shift }) =>
              !alt && !ctrl && !meta &&
                (key in steps || (key === "Escape" && position !== undefined) || (canZoom && key in zooms))
                ? PlotMessage.PressedKey({ key, shift })
                : undefined,
            { preventDefault: true }
          ))
    }
  }
})
