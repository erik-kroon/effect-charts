// What the plots of a group share. It stands by itself, so that an app with no group does not ship one.
import * as Schema from "effect/Schema"
import * as Component from "effect/ui/Component"
import type { Html } from "effect/ui/html"
import * as UiSchema from "effect/ui/UiSchema"
import type * as View from "effect/ui/View"
import type { Chart } from "../Chart.ts"
import type { brief as drawBrief } from "../Draw.ts"
import type { Following } from "../Follow.ts"
import type { Followed } from "../Followed.ts"
import type { PlotModel } from "../Plot.ts"
import type { Marked, Scene, Window } from "../Scene.ts"

export const WindowSchema = Schema.Struct({ from: Schema.Number, to: Schema.Number })

/** What the element of a plot gives to the hands that zoom it. */
export interface Ears {
  readonly node: HTMLElement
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
}

/** What a plot is, for what a hand did to it, and what can be done with it. `null` is all of x. */
export interface Zoomed<Step> {
  readonly model: PlotModel
  readonly scene: Scene
  readonly whole: Window
  readonly all: Window
  readonly window: Window | null
  readonly evolve: (more: Partial<PlotModel>) => Step
  readonly choose: (window: Window | null, more?: Partial<PlotModel>) => Step
}

/** All that zooming needs. `zoom` is one, and a plot only has the code that it is given. */
export interface Zoom {
  readonly hands: (ears: Ears) => Hands
  /** The keys that zoom, and how much more is in view after each. */
  readonly keys: Readonly<Record<string, number>>
  readonly pressed: (key: string, scene: Scene, whole: Window, around: number) => Window | null
  /** What has to be in view so that a row is. `undefined` when it is already. */
  readonly along: (scene: Scene, whole: Window, position: number) => Window | null | undefined
  readonly heard: <Step>(followed: Followed, zoomed: Zoomed<Step>) => Step | PlotModel
  readonly markedOf: (scene: Scene, marked: Window) => Marked
  /** What a drag has marked, and its words. */
  readonly marked: <M>(h: Html.H<M>, marked: Marked) => View.Input<M>
  readonly part: <M>(h: Html.H<M>, marked: Marked) => View.Input<M>
}

export const ZoomSchema: Schema.declare<Zoom> = Schema.declare((value): value is Zoom => typeof value === "object" && value !== null && "hands" in value)

/** Whether a person can zoom: `zoom`, which brings all that it needs. */
export const ZoomProp = Schema.optionalKey(Schema.UndefinedOr(Schema.Union([Schema.Literal(false), ZoomSchema])))

/** What passes on a plot: it is there while a person points, drags or turns the wheel, and is gone with the plot. */
interface Passing {
  /** The place that is read. */
  readonly x: number | null
  /** Each plot that begins to read takes the next number, so that the last one to do something is known without a clock. */
  readonly turn: number
  /** The part that a drag has marked so far. */
  readonly drag: Window | null
  /** The part in view while the wheel still turns. */
  readonly moving: Window | null
}

/** What each plot of a group says about itself. */
export interface Report extends Passing {
  /** Only charts with the same kind of x can be read and zoomed together. */
  readonly kind: Chart["kind"]
  /** All of x that it has. */
  readonly whole: Window
  /** The highest turn that it has had, also when nobody reads any more. */
  readonly acted: number
}

/** What the plots of a group are told. */
export interface Shared extends Passing {
  /** The kind of x that the linked plots have, or `null` until one has said. */
  readonly kind: Chart["kind"] | null
  readonly zoom: Zoom | undefined
  /** Draws what a chart says while another one is read. It comes with the group, so that an app with no group does not carry it. */
  readonly brief: typeof drawBrief
  /** The part of x that a person or the app chose, or `null` for all of it. And whether it is the app that says it. */
  readonly window: Window | null
  readonly isOwned: boolean
  /** From the first place of any plot to the last. */
  readonly whole: Window | null
  /** The turn of the plot that a person was at last, and how often all of x was shown again with a button of the group. */
  readonly acted: number
  readonly resets: number
}

/** What passes between the parts of this library and never leaves the page. It has a type, and needs no Schema that describes it. */
export const passed = <A>(): Schema.declare<A> => Schema.declare((value): value is A => typeof value === "object")

const part = /* @__PURE__ */ Schema.optionalKey(/* @__PURE__ */ Schema.Union([Schema.Boolean, /* @__PURE__ */ Schema.declare((value) => typeof value === "function")]))
/** A part of a chart as a prop: a function that draws it, or whether it is there. */
export const partOf = <A>() => part as unknown as Schema.optionalKey<Schema.Union<[typeof Schema.Boolean, Schema.declare<A>]>>

/** What the page gives, what the chart has by itself, or nothing. */
export const chosen = <A>(given: A | boolean | undefined, usual: A | undefined): A | undefined => (typeof given === "function" ? given : given === false ? undefined : usual)

export const GroupMessage = UiSchema.TaggedEnum({
  ChoseWindow: { window: Schema.NullOr(WindowSchema) },
  HeardPlots: {},
  PressedReset: {}
})

export const groupName = "effect-charts/PlotGroup"

/** By this a plot finds the group that it stands in. */
export const GroupKey = Component.sharedKey({
  name: groupName,
  schema: passed<Shared>(),
  message: GroupMessage,
  receives: ["ChoseWindow"],
  reports: passed<Report>()
})
