/**
 * Charts that are read and zoomed together. Every `Plot` and `Figure` inside it shares one place that is read and one part of x,
 * however deep it stands.
 *
 * ```ts
 * PlotGroup(h, {
 *   props: { zoom },
 *   onEmit: (event) => (event._tag === "Zoomed" ? Message.ChosePeriod({ window: event.window }) : undefined),
 *   view: () => h.div.children(LatencyChart(h, { key: "latency" }), ErrorChart(h, { key: "errors" }))
 * })
 * ```
 *
 * `view` gets the place that is read, the part in view, and a button that shows all of it again.
 *
 * They are read at the same place on x, and not at the same row. A chart with no row near that place shows the place and says
 * nothing, so a service that stopped does not look as if it went on.
 *
 * Only charts with the same kind of x can be linked. In a group with charts over time, a histogram is read and zoomed by itself, since
 * its numbers are no times.
 */
import * as Schema from "effect/Schema"
import * as UiSchema from "effect/ui/UiSchema"
import { Html } from "effect/ui/html"
import { brief } from "./Draw.ts"
import type { Report, Shared } from "./internal/look.ts"
import { GroupKey, GroupMessage, groupName, passed, WindowSchema, ZoomProp } from "./internal/look.ts"
import { isSame, partOf, union } from "./internal/zoom.ts"

export const GroupEvents = UiSchema.TaggedEnum({
  /** Another place is read, or none. */
  Read: { x: Schema.NullOr(Schema.Number) },
  /** Another part of x was chosen, or all of it. It comes once a drag or the wheel has ended. */
  Zoomed: { window: Schema.NullOr(WindowSchema) }
})

export const GroupProps = Schema.Struct({
  /** Whether a person can zoom: `zoom`, which brings all that it needs. */
  zoom: ZoomProp,
  /** The part of x to show, when you decide it. `null` is all of it. Without this, the group keeps what a person chose. */
  window: Schema.optionalKey(Schema.UndefinedOr(Schema.NullOr(WindowSchema)))
})
type GroupProps = typeof GroupProps.Type
type Plots = ReadonlyArray<Report>

const GroupModel = Schema.Struct({
  /** The part of x that a person chose, and the kind of x that it is a part of. */
  window: Schema.NullOr(WindowSchema),
  kind: Schema.NullOr(Schema.Literals(["time", "number", "category"])),
  x: Schema.NullOr(Schema.Number),
  resets: Schema.Number
})
type GroupModel = typeof GroupModel.Type

/** What the plots say together. Who did something last is the one who reads: a mouse can lie on one chart while the keys are on another. */
const togetherOf = (props: GroupProps, model: GroupModel, plots: Plots): Shared => {
  const kind = (["time", "number", "category"] as const).find((each) => plots.some((plot) => plot.kind === each)) ?? null
  const own = plots.filter((plot) => plot.kind === kind)
  const whole = own.reduce<Shared["whole"]>((all, { whole }) => union(all, whole), null)
  const latest = own.reduce<Plots[number] | undefined>((last, plot) => (plot.x !== null && plot.turn > (last?.turn ?? 0) ? plot : last), undefined)
  return {
    kind,
    zoom: props.zoom || undefined,
    brief,
    // When a chart over time comes into a group of numbers, what was chosen among the numbers is no time.
    isOwned: props.window !== undefined,
    window: props.window !== undefined ? props.window : model.kind === kind ? partOf(model.window, whole) : null,
    x: latest?.x ?? null,
    turn: latest?.turn ?? 0,
    drag: own.find(({ drag }) => drag !== null)?.drag ?? null,
    moving: own.find(({ moving }) => moving !== null)?.moving ?? null,
    whole,
    acted: own.reduce((most, { acted }) => Math.max(most, acted), 0),
    resets: model.resets
  }
}

export const PlotGroup = Html.component({
  name: groupName,
  props: GroupProps,
  model: GroupModel,
  message: GroupMessage,
  events: GroupEvents,
  shares: {
    key: GroupKey,
    schema: passed<Shared>(),
    value: ({ collected, model, props }) => togetherOf(props, model, collected),
    receives: ["ChoseWindow"],
    collects: {
      schema: passed<Report>(),
      onChange: () => GroupMessage.HeardPlots()
    }
  },
  restore: false
}).make({
  init: () => ({ window: null, kind: null, x: null, resets: 0 }),
  update: ($, message) => {
    const { model, props } = $
    const together = togetherOf(props, model, $.collected)
    const choose = (window: Shared["window"]) =>
      isSame(window, together.window) ? model : $.evolve({ window, kind: together.kind }).emit(GroupEvents.Zoomed({ window }))
    return GroupMessage.match(message, {
      ChoseWindow: ({ window }) => choose(window),
      // The button is often gone after this, and the focus would go with it. The plot that a person was at last takes it.
      PressedReset: () => (together.window === null ? model : $.evolve({ window: null, kind: together.kind, resets: model.resets + 1 }).emit(GroupEvents.Zoomed({ window: null }))),
      HeardPlots: () => {
        const { kind, whole, x } = together
        const read = x === model.x ? $.set(model) : $.evolve({ x }).emit(GroupEvents.Read({ x }))
        // New data has gone past the part that was chosen, so all of it is in view again, and an app that keeps the part has to hear it.
        const isGone = model.window !== null && whole !== null && model.kind === kind && partOf(model.window, whole) === null
        return isGone ? $.evolve({ x, window: null, kind: null }).emit(...(x === model.x ? [] : [GroupEvents.Read({ x })]), GroupEvents.Zoomed({ window: null })) : read
      }
    })
  },
  parts: (p, model) => {
    const { moving, window, x } = togetherOf(p.props, model, p.collected)
    return {
      /** The place on x that is read, or `null`. */
      x,
      /** The part of x that is in view, or `null` for all of it. */
      window: moving ?? window,
      /** A button that shows all of x again. */
      reset: p.part("button", (button) => button.attr("type", "button").on("click", GroupMessage.PressedReset()))
    }
  }
})
