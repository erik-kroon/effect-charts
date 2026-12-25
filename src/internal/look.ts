// What the plots of a group share. It stands by itself, so that an app with no group does not ship one.
import * as Schema from "effect/Schema"
import * as Component from "effect/ui/Component"
import * as UiSchema from "effect/ui/UiSchema"

export const WindowSchema = Schema.Struct({ from: Schema.Number, to: Schema.Number })

/** What charts can have on x. Only charts with the same kind of x can be read and zoomed together. */
export const KindSchema = Schema.Literals(["time", "number", "category"])

/** What passes on a plot: it is there while a person points, drags or turns the wheel, and is gone with the plot. */
const passing = {
  /** The place that is read. */
  x: Schema.NullOr(Schema.Number),
  /** Each plot that begins to read takes the next number, so that the last one to do something is known without a clock. */
  turn: Schema.Number,
  /** The part that a drag has marked so far. */
  drag: Schema.NullOr(WindowSchema),
  /** The part in view while the wheel still turns. */
  moving: Schema.NullOr(WindowSchema)
}

/** What each plot of a group says about itself. */
export const Report = Schema.Struct({
  ...passing,
  kind: KindSchema,
  /** All of x that it has. */
  whole: WindowSchema,
  /** The highest turn that it has had, also when nobody reads any more. */
  acted: Schema.Number
})
export type Report = typeof Report.Type

export const Shared = Schema.Struct({
  ...passing,
  /** The kind of x that the linked plots have, or `null` until one has said. */
  kind: Schema.NullOr(KindSchema),
  zoom: Schema.Boolean,
  /** The part of x that a person or the app chose, or `null` for all of it. */
  window: Schema.NullOr(WindowSchema),
  /** From the first place of any plot to the last. */
  whole: Schema.NullOr(WindowSchema),
  /** The turn of the plot that a person was at last, and how often all of x was shown again with a button of the group. */
  acted: Schema.Number,
  resets: Schema.Number
})
export type Shared = typeof Shared.Type

export const GroupMessage = UiSchema.TaggedEnum({
  ChoseWindow: { window: Schema.NullOr(WindowSchema) },
  HeardPlots: {},
  PressedReset: {}
})

export const groupName = "effect-charts/PlotGroup"

/** By this a plot finds the group that it stands in. */
export const GroupKey = Component.sharedKey({
  name: groupName,
  schema: Shared,
  message: GroupMessage,
  receives: ["ChoseWindow"],
  reports: Report
})
