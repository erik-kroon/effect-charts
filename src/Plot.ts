/**
 * The behaviour of a chart, with no look of its own: its size, reading it with a mouse, a finger or the keys, and what a
 * screen reader says. You draw it, with `Draw` or with your own elements.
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
 * `area` goes on the element that is exactly as large as the plot. Give it a size of its own in CSS.
 *
 * | Key | What it does |
 * | --- | --- |
 * | Left, Right | The row before or after. With Shift, ten rows |
 * | Page Up, Page Down | A tenth of the chart |
 * | Home, End | The first or the last row |
 * | Escape | Stops reading |
 */
import * as Effect from "effect/Effect"
import * as Queue from "effect/Queue"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"
import * as Mount from "effect/ui/Mount"
import * as UiSchema from "effect/ui/UiSchema"
import { Html } from "effect/ui/html"
import { ChartSchema } from "./Chart.ts"
import type { Reading, Scene } from "./Scene.ts"
import * as Scenes from "./Scene.ts"

/** What the plot's element tells: its size, and where the pointer is, from 0 to 1 across it. */
export const Followed = UiSchema.TaggedEnum({
  Resized: { width: Schema.Number, height: Schema.Number },
  Moved: { across: Schema.Number },
  Left: {}
})
export type Followed = typeof Followed.Type

/**
 * Follows the size of an element and the pointer over it. A pointer is told once for each frame. A finger reads while it
 * moves sideways, and the page still scrolls when it moves up or down.
 */
export const Follow = Mount.makeStream("effect-charts/Follow", {}, (node: HTMLElement) =>
  Stream.callback<Followed>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const page = node.ownerDocument.defaultView
        const listening = new AbortController()
        const { signal } = listening
        const observer = page?.ResizeObserver === undefined
          ? undefined
          : new page.ResizeObserver(([entry]) => {
            const { height, width } = entry!.contentRect
            if (width > 0 && height > 0) Queue.offerUnsafe(queue, Followed.Resized({ width, height }))
          })
        observer?.observe(node)
        node.style.touchAction = "pan-y"

        let at: number | undefined
        let frame: number | undefined
        let isHeld = false
        const tell = () => {
          frame = undefined
          const box = node.getBoundingClientRect()
          if (at !== undefined && box.width > 0) {
            Queue.offerUnsafe(queue, Followed.Moved({ across: Math.min(1, Math.max(0, (at - box.left) / box.width)) }))
          }
        }
        let place = ""
        const move = ({ clientX, clientY, pointerType, type }: PointerEvent) => {
          // Some browsers send a move when nothing moved. It must not take the row from someone who reads with the keys.
          const now = `${clientX} ${clientY}`
          if (type === "pointermove" && now === place) return
          place = now
          at = clientX
          isHeld = pointerType === "touch"
          frame ??= page?.requestAnimationFrame(tell)
        }
        const leave = () => {
          at = undefined
          isHeld = false
          Queue.offerUnsafe(queue, Followed.Left())
        }
        node.addEventListener("pointerdown", move, { signal })
        node.addEventListener("pointermove", move, { signal })
        // A finger that is lifted leaves what it read, since nobody can read under a finger. A press elsewhere ends it.
        node.addEventListener("pointerleave", ({ pointerType }) => pointerType !== "touch" && leave(), { signal })
        node.addEventListener("pointercancel", leave, { signal })
        node.ownerDocument.addEventListener(
          "pointerdown",
          ({ target }) => isHeld && !node.contains(target as Node | null) && leave(),
          { signal }
        )
        return () => {
          listening.abort()
          observer?.disconnect()
          if (frame !== undefined) page?.cancelAnimationFrame(frame)
        }
      }),
      (stop) => Effect.sync(stop)
    )
  ))

export const PlotMessage = UiSchema.TaggedEnum({
  FollowedArea: { followed: Followed },
  FocusedArea: {},
  BlurredArea: {},
  PressedKey: { key: Schema.String, shift: Schema.Boolean }
})

export const PlotEvents = UiSchema.TaggedEnum({
  /** A person reads another row. `row` is its index in the rows given to `Chart.make`, or `undefined` where a row did not come. */
  Read: { row: Schema.UndefinedOr(Schema.Number), x: Schema.Number },
  /** Nobody reads the chart any more. */
  StoppedReading: {}
})

const WindowSchema = Schema.Struct({ from: Schema.Number, to: Schema.Number })

const SizeSchema = Schema.Struct({ width: Schema.Number, height: Schema.Number })

export const PlotProps = Schema.Struct({
  chart: ChartSchema,
  /** What the chart shows, for a screen reader. */
  label: Schema.String,
  /** The part of x to show. Without it, all of it. */
  window: Schema.optionalKey(Schema.UndefinedOr(WindowSchema)),
  /**
   * The place on x that is read, when you decide it. Give every chart of a page the same one, and they are read together.
   * `null` reads nothing. Without it, each chart keeps its own.
   */
  reading: Schema.optionalKey(Schema.UndefinedOr(Schema.NullOr(Schema.Number))),
  /** The size to draw for until the browser has measured it. */
  size: Schema.optionalKey(Schema.UndefinedOr(SizeSchema))
})
export type PlotProps = typeof PlotProps.Type

export const PlotModel = Schema.Struct({
  size: Schema.NullOr(SizeSchema),
  // The place on x and the position of the row there. New data can move the row, and then the place finds it again.
  at: Schema.NullOr(Schema.Struct({ x: Schema.Number, position: Schema.Number })),
  // The keys read on when the mouse leaves, and the mouse does not.
  isByKeys: Schema.Boolean
})
export type PlotModel = typeof PlotModel.Type

const sceneOf = (props: PlotProps, model: PlotModel): Scene =>
  Scenes.make(props.chart, model.size ?? props.size ?? Scenes.usual, props.window)

/** Where the chart is read now. */
const positionOf = (scene: Scene, props: PlotProps, model: PlotModel): number | undefined => {
  if (props.reading !== undefined) return props.reading === null ? undefined : Scenes.nearest(scene, props.reading)
  if (model.at === null) return undefined
  const { position, x } = model.at
  const [first, last] = Scenes.inView(scene)
  return position >= first && position < last && scene.chart.xs[position] === x ? position : Scenes.nearest(scene, x)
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

/** How far each key goes, or where to. */
const steps: Readonly<Record<string, (at: number, step: number, range: readonly [number, number]) => number>> = {
  ArrowRight: (at, step) => at + step,
  ArrowUp: (at, step) => at + step,
  ArrowLeft: (at, step) => at - step,
  ArrowDown: (at, step) => at - step,
  PageUp: (at, _, [first, last]) => at + Math.max(1, Math.round((last - first) / 10)),
  PageDown: (at, _, [first, last]) => at - Math.max(1, Math.round((last - first) / 10)),
  Home: (_, __, [first]) => first,
  End: (_, __, [, last]) => last - 1
}

/** One row in words: its time or name, then each value. */
export const wordsOf = ({ items, text }: Reading): string =>
  [text, ...items.map((item) => `${item.name}: ${item.text}`)].join(", ")

export const Plot = Html.component({
  name: "effect-charts/Plot",
  props: PlotProps,
  model: PlotModel,
  message: PlotMessage,
  events: PlotEvents
}).make({
  init: () => ({ size: null, at: null, isByKeys: false }),
  update: ($, message) => {
    const { model, props } = $
    const scene = sceneOf(props, model)
    const now = positionOf(scene, props, model)
    const go = (position: number | undefined, isByKeys: boolean) => {
      if (position === undefined || position === now) return $.evolve({ isByKeys })
      const x = scene.chart.xs[position]!
      return $.evolve({ at: { x, position }, isByKeys }).emit(PlotEvents.Read({ row: scene.chart.rowAt(position), x }))
    }
    const stop = () => {
      const next = $.evolve({ at: null, isByKeys: false })
      return now === undefined ? next : next.emit(PlotEvents.StoppedReading())
    }

    return PlotMessage.match(message, {
      FollowedArea: ({ followed }) =>
        Followed.match(followed, {
          Resized: (size) => $.evolve({ size: { width: size.width, height: size.height } }),
          Moved: ({ across }) =>
            go(Scenes.nearest(scene, scene.window.from + across * (scene.window.to - scene.window.from)), false),
          Left: () => (model.isByKeys ? $.model : stop())
        }),
      // A press gives the focus too, and the pointer has then already chosen a row.
      FocusedArea: () => (now === undefined ? go(latestOf(scene), true) : $.model),
      BlurredArea: () => stop(),
      PressedKey: ({ key, shift }) => {
        if (key === "Escape") return stop()
        const range = Scenes.inView(scene)
        const [first, last] = range
        const from = now ?? latestOf(scene)
        if (from === undefined) return $.model
        // With many rows on each pixel, one step has to be so many that the eye can follow it.
        const step = Math.max(1, Math.round((last - first) / scene.width)) * (shift ? 10 : 1)
        return go(Math.min(last - 1, Math.max(first, steps[key]!(from, step, range))), true)
      }
    })
  },
  parts: (p, model) => {
    const { props } = p
    const scene = sceneOf(props, model)
    const position = positionOf(scene, props, model)
    const reading = position === undefined ? undefined : Scenes.read(scene, position)
    const [first, last] = Scenes.inView(scene)
    const resting = position ?? latestOf(scene)
    const said = resting === undefined ? undefined : Scenes.read(scene, resting)
    return {
      /** What to draw. It is the same object until the chart, its size or its window changes, so pass it to `h.lazy`. */
      scene,
      /** The row that is read, or `undefined`. */
      reading,
      /** The element that is as large as the plot. */
      area: p.part("div", (area) =>
        area
          .attrs({
            role: "slider",
            tabindex: said === undefined ? undefined : "0",
            "aria-label": props.label,
            "aria-orientation": "horizontal",
            "aria-valuemin": String(Math.min(first + 1, last)),
            "aria-valuemax": String(last),
            "aria-valuenow": said === undefined ? "0" : String(said.position + 1),
            "aria-valuetext": said === undefined ? props.chart.missing : wordsOf(said)
          })
          .onMount(Follow().pipe(Mount.map((followed) => PlotMessage.FollowedArea({ followed }))))
          .on("focus", PlotMessage.FocusedArea())
          .on("blur", PlotMessage.BlurredArea())
          .on(
            "keydown",
            ({ alt, ctrl, key, meta, shift }) =>
              !alt && !ctrl && !meta && (key in steps || (key === "Escape" && position !== undefined))
                ? PlotMessage.PressedKey({ key, shift })
                : undefined,
            { preventDefault: true }
          ))
    }
  }
})
