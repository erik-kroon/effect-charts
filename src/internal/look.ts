// What the plots of a group share. It stands by itself, so that an app with no group does not ship one.
import * as Schema from "effect/Schema"
import * as Component from "effect/ui/Component"
import type { Html } from "effect/ui/html"
import * as UiSchema from "effect/ui/UiSchema"
import type * as View from "effect/ui/View"
import type { Chart } from "../Chart.ts"
import type { brief as drawBrief } from "../Draw.ts"
import type { Followed, Following } from "../Follow.ts"
import type { PlotModel } from "../Plot.ts"
import type { Marked, Scene, Window } from "../Scene.ts"

export const WindowSchema = Schema.Struct({ from: Schema.Number, to: Schema.Number })

/** What the element of a plot gives to the hands that zoom it. */
export interface Ears {
  readonly node: HTMLElement
  readonly page: (globalThis.Window & typeof globalThis) | null
  readonly is: () => Following
  readonly tell: (followed: Followed) => void
  /** Hears an event for as long as the plot is there. */
  readonly on: <K extends keyof GlobalEventHandlersEventMap>(target: EventTarget | null, name: K, listener: (event: GlobalEventHandlersEventMap[K]) => void, options?: AddEventListenerOptions) => void
  /** How far across a place on the page is, from 0 to 1. */
  readonly part: (x: number, from: number, wide: number) => number
  /** The pointer is here now. */
  readonly point: (event: PointerEvent) => void
  /** Tells what there is in the next frame, or at once. */
  readonly soon: () => void
  readonly now: () => void
}

/** What a hand does beyond reading. `down`, `move`, `leave` and `escape` say whether they took what happened, so that nothing is read. */
export interface Hands {
  readonly down: (event: PointerEvent) => boolean
  readonly move: (event: PointerEvent) => boolean
  readonly cancel: (event: PointerEvent) => void
  readonly leave: () => boolean
  readonly escape: (event: KeyboardEvent) => boolean
  readonly frame: (box: DOMRect, across: number | undefined) => void
  readonly stop: () => void
}

/** What a plot is, for what a hand did to it, and what can be done with it. `null` is all of x. */
export interface Zoomed<Step> {
  readonly model: PlotModel
  readonly scene: Scene
  readonly whole: Window
  readonly window: Window | null
  readonly stay: Step
  readonly evolve: (more: Partial<PlotModel>) => Step
  readonly choose: (window: Window | null, more?: Partial<PlotModel>) => Step
}

/** All that zooming needs. `zoom` is one, and a plot only has the code that it is given. */
export interface Zoom {
  readonly hands: (ears: Ears) => Hands
  /** The keys that zoom, and how much more is in view after each. */
  readonly keys: Readonly<Record<string, number>>
  /** A part of x that can be shown: inside all of it, and not finer than two rows. */
  readonly fit: (chart: Chart, whole: Window, next: Window) => Window | null
  readonly pressed: (key: string, scene: Scene, whole: Window, around: number) => Window | null
  /** What has to be in view so that a row is. `undefined` when it is already. */
  readonly along: (scene: Scene, whole: Window, position: number) => Window | null | undefined
  readonly heard: <Step>(followed: Followed, zoomed: Zoomed<Step>) => Step
  readonly markedOf: (scene: Scene, marked: Window) => Marked
  /** What a drag has marked, and its words. */
  readonly marked: <M>(h: Html.H<M>, marked: Marked) => View.Input<M>
  readonly part: <M>(h: Html.H<M>, marked: Marked) => View.Input<M>
}

export const ZoomSchema: Schema.declare<Zoom> = Schema.declare((value): value is Zoom => typeof value === "object" && value !== null && "hands" in value)

/** Whether a person can zoom: `zoom`, which brings all that it needs. */
export const ZoomProp = Schema.optionalKey(Schema.UndefinedOr(Schema.Union([Schema.Literal(false), ZoomSchema])))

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
  zoom: Schema.UndefinedOr(ZoomSchema),
  /** Draws what a chart says while another one is read. It comes with the group, so that an app with no group does not carry it. */
  brief: Schema.declare((value): value is typeof drawBrief => typeof value === "function"),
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
