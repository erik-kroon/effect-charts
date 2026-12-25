// What the plots of a group share. It stands by itself, so that an app with no group does not ship one.
import * as Schema from "effect/Schema"
import * as Component from "effect/ui/Component"
import * as UiSchema from "effect/ui/UiSchema"

export const WindowSchema = Schema.Struct({ from: Schema.Number, to: Schema.Number })

/** What a person looks at: the place that is read, and the part of x that is in view. */
export const Look = Schema.Struct({
  x: Schema.NullOr(Schema.Number),
  window: Schema.NullOr(WindowSchema),
  /** The part in view while the wheel still turns. */
  moving: Schema.NullOr(WindowSchema),
  /** The part that a drag has marked so far. */
  drag: Schema.NullOr(WindowSchema)
})
export type Look = typeof Look.Type

export const nowhere: Look = { x: null, window: null, moving: null, drag: null }

export const GroupMessage = UiSchema.TaggedEnum({ LookedElsewhere: { look: Look } })

export const Shared = Schema.Struct({ look: Look, zoom: Schema.Boolean })

export const groupName = "effect-charts/PlotGroup"

/** By this a plot finds the group that it stands in. */
export const GroupKey = Component.sharedKey({
  name: groupName,
  schema: Shared,
  message: GroupMessage,
  receives: ["LookedElsewhere"]
})
