/**
 * Charts that are read and zoomed together. Every `Plot` and `Figure` inside it shares one place that is read and one part of x,
 * however deep it stands.
 *
 * ```ts
 * PlotGroup(h, {
 *   props: { zoom: true },
 *   onEmit: { Zoomed: ({ window }) => Message.ChangedPeriod({ window }) },
 *   view: () => h.div.children(LatencyChart(h, { key: "latency" }), ErrorChart(h, { key: "errors" }))
 * })
 * ```
 *
 * `view` gets the place that is read and the part in view, for what stands around the charts.
 *
 * They are read at the same place on x, and not at the same row. A chart with no row near that place shows the place and says
 * nothing, so a service that stopped does not look as if it went on.
 */
import * as Schema from "effect/Schema"
import * as UiSchema from "effect/ui/UiSchema"
import { Html } from "effect/ui/html"
import { GroupKey, GroupMessage, groupName, Look, nowhere, Shared, WindowSchema } from "./internal/look.ts"
import { isSame } from "./internal/zoom.ts"

export const GroupEvents = UiSchema.TaggedEnum({
  /** Another place is read, or none. */
  Read: { x: Schema.NullOr(Schema.Number) },
  /** Another part of x was chosen, or all of it. It comes once a drag or the wheel has ended. */
  Zoomed: { window: Schema.NullOr(WindowSchema) }
})

export const PlotGroup = Html.component({
  name: groupName,
  props: Schema.Struct({
    /** Whether a person can zoom. */
    zoom: Schema.optionalKey(Schema.Boolean),
    /** The part of x to show, when you decide it. `null` is all of it. Without this, the group keeps what a person chose. */
    window: Schema.optionalKey(Schema.UndefinedOr(Schema.NullOr(WindowSchema)))
  }),
  model: Look,
  message: GroupMessage,
  events: GroupEvents,
  shares: {
    key: GroupKey,
    schema: Shared,
    value: ({ model, props }) => ({
      look: props.window === undefined ? model : { ...model, window: props.window },
      zoom: props.zoom === true
    }),
    receives: ["LookedElsewhere"]
  },
  restore: false
}).make({
  init: () => nowhere,
  update: ($, { look }) => {
    const { model } = $
    const isRead = look.x !== model.x
    const isZoomed = look.moving === null && !isSame(look.window, $.props.window === undefined ? model.window : $.props.window)
    const next = $.set(look)
    const read = isRead ? next.emit(GroupEvents.Read({ x: look.x })) : next
    return isZoomed ? read.emit(GroupEvents.Zoomed({ window: look.window })) : read
  },
  parts: (p, model) => ({
    /** The place on x that is read, or `null`. */
    x: model.x,
    /** The part of x that is in view, or `null` for all of it. */
    window: model.moving ?? (p.props.window === undefined ? model.window : p.props.window)
  })
})
