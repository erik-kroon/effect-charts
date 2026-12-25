/**
 * Charts that are read and zoomed together. Every `Plot` and `Figure` inside it shares one place that is read and one part of x,
 * however deep it stands.
 *
 * ```ts
 * PlotGroup(h, {
 *   props: { zoom: true },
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
import type { Shared as SharedLook } from "./internal/look.ts"
import { GroupKey, GroupMessage, groupName, Report, Shared, WindowSchema } from "./internal/look.ts"
import { isSame, union } from "./internal/zoom.ts"

export const GroupEvents = UiSchema.TaggedEnum({
  /** Another place is read, or none. */
  Read: { x: Schema.NullOr(Schema.Number) },
  /** Another part of x was chosen, or all of it. It comes once a drag or the wheel has ended. */
  Zoomed: { window: Schema.NullOr(WindowSchema) }
})

export const GroupProps = Schema.Struct({
  /** Whether a person can zoom. */
  zoom: Schema.optionalKey(Schema.Boolean),
  /** The part of x to show, when you decide it. `null` is all of it. Without this, the group keeps what a person chose. */
  window: Schema.optionalKey(Schema.UndefinedOr(Schema.NullOr(WindowSchema)))
})
type GroupProps = typeof GroupProps.Type
type Plots = ReadonlyArray<typeof Report.Type>

const windowOf = (props: GroupProps, model: { readonly window: SharedLook["window"] }) => (props.window === undefined ? model.window : props.window)

/** What the plots say together. Where the pointer is goes before what somebody reads with the keys on another one. */
const togetherOf = (props: GroupProps, model: { readonly window: SharedLook["window"] }, plots: Plots): SharedLook => {
  const kind = (["time", "number", "category"] as const).find((each) => plots.some((plot) => plot.kind === each)) ?? null
  const own = plots.filter((plot) => plot.kind === kind)
  return {
    kind,
    zoom: props.zoom === true,
    window: windowOf(props, model),
    x: (own.find(({ isByKeys, x }) => x !== null && !isByKeys) ?? own.find(({ x }) => x !== null))?.x ?? null,
    drag: own.find(({ drag }) => drag !== null)?.drag ?? null,
    moving: own.find(({ moving }) => moving !== null)?.moving ?? null,
    whole: own.reduce<SharedLook["whole"]>((all, { whole }) => union(all, whole), null)
  }
}

export const PlotGroup = Html.component({
  name: groupName,
  props: GroupProps,
  model: Schema.Struct({ window: Schema.NullOr(WindowSchema), x: Schema.NullOr(Schema.Number) }),
  message: GroupMessage,
  events: GroupEvents,
  shares: {
    key: GroupKey,
    schema: Shared,
    value: ({ collected, model, props }) => togetherOf(props, model, collected),
    receives: ["ChoseWindow"],
    collects: {
      schema: Report,
      onChange: () => GroupMessage.HeardPlots()
    }
  },
  restore: false
}).make({
  init: () => ({ window: null, x: null }),
  update: ($, message) => {
    const { model, props } = $
    const choose = (window: SharedLook["window"]) =>
      isSame(window, windowOf(props, model)) ? model : $.evolve({ window }).emit(GroupEvents.Zoomed({ window }))
    return GroupMessage.match(message, {
      ChoseWindow: ({ window }) => choose(window),
      PressedReset: () => choose(null),
      HeardPlots: () => {
        const { x } = togetherOf(props, model, $.collected)
        return x === model.x ? model : $.evolve({ x }).emit(GroupEvents.Read({ x }))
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
