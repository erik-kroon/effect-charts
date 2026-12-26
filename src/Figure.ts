/**
 * A finished chart: its legend, both scales, what is read, and the rows as a table. Import `effect-charts/charts.css` once.
 *
 * ```ts
 * Figure(h, { props: { chart: model.cash, label: "Cash per month" } })
 * ```
 *
 * Every part of it is a prop. `false` leaves it out, and a function draws it in your way, with all of the behaviour around it as it was:
 *
 * ```ts
 * Figure(h, { props: { chart, label, yAxis: false, grid: Draw.columns, tooltip: ourBox, over: averageLine } })
 * ```
 *
 * The parts that it has by itself are the functions of `Draw`, so yours can call them. `figureOf` makes a figure with only the parts that you
 * give it, and an app then carries no others.
 */
import * as Schema from "effect/Schema"
import * as Struct from "effect/Struct"
import * as UiSchema from "effect/ui/UiSchema"
import type * as View from "effect/ui/View"
import { Html } from "effect/ui/html"
import type { Series } from "./Chart.ts"
import * as Draw from "./Draw.ts"
import { hiddenAfter, Plot, PlotEvents, PlotProps } from "./Plot.ts"
import type { Reading, Scene } from "./Scene.ts"
import type { Words } from "./Words.ts"

export const FigureMessage = UiSchema.TaggedEnum({
  EmittedPlot: { event: PlotEvents },
  ToggledTable: { isOpen: Schema.Boolean },
  PressedName: { name: Schema.String, isMore: Schema.Boolean },
  PointedAtName: { name: Schema.NullOr(Schema.String) }
})
export type FigureMessage = typeof FigureMessage.Type

/**
 * A part that stands still while a pointer moves. It is drawn again only when the chart, its size or what is in view is another. It gives
 * back one element: for some of them, put them in an `h.g`.
 */
export type Still = (h: Html.H<never>, scene: Scene) => View.Content<never>

/** What stands at the row that is read: an element, some of them, words, or nothing. `near` is the mark that the pointer is on. */
export type Moving = (h: Html.H<never>, reading: Reading, words: Words, near?: Series) => View.Input<never> | ReadonlyArray<View.Input<never>>

/** What the box beside a row says. */
export type Tooltip = Moving

/** What the parts around the plot get. Give what they have in `onPress` and the others to the `on` of your elements. */
export interface Around extends Draw.LegendOf<FigureMessage> {
  readonly label: string
  readonly isOpen: boolean
  /** The table was opened or closed. */
  readonly onOpen: (isOpen: boolean) => FigureMessage
}
export type AroundPart = (h: Html.H<FigureMessage>, around: Around) => View.Input<FigureMessage> | ReadonlyArray<View.Input<FigureMessage>>

const partOf = <A extends Still | Moving | AroundPart>() => Schema.declare((value): value is A => typeof value === "function")
const partOrNone = <A extends Still | Moving>() => Schema.optionalKey(Schema.Union([Schema.Literal(false), partOf<A>()]))
const [StillPart, MovingPart] = [partOrNone<Still>(), partOrNone<Moving>()]
const RoundPart = Schema.Union([Schema.Boolean, partOf<AroundPart>()])

/** Write a part once, outside of a view: a new function for each render draws it again. */
const parts = {
  /**
   * The names of the marks over the plot. They are there when there is more than one, unless this is `false`. With `true` the name of the only
   * one is too, so that the plots of a row start at the same height. "bottom" and "right" say where else they stand.
   */
  legend: Schema.optionalKey(Schema.Union([RoundPart, Schema.Literals(["bottom", "right"])])),
  /**
   * The rows as a table that can be opened under the plot, which some people read in place of the chart. Leave it out only where your page
   * has the same numbers in another way.
   */
  table: Schema.optionalKey(RoundPart),
  /** The words of the scales. `y: { ticks, side }` and `ticks` of x say which there are. */
  yAxis: StillPart,
  xAxis: StillPart,
  /** The lines of the scale. `Draw.columns` are the ones from top to foot. */
  grid: StillPart,
  /** The limits, what was true for a while, and what happened. A chart that has none does not draw them. */
  rules: StillPart,
  periods: StillPart,
  events: StillPart,
  /** Something of your own under the marks, and over them. Places are in percent of the plot: see `Scene.placeOf` and `Scene.placeOfX`. */
  under: StillPart,
  over: StillPart,
  /** The marks themselves. A `paint` changes one of them. */
  marks: StillPart,
  /** The line at the row that is read, and its points. */
  cursor: MovingPart,
  /**
   * What the box beside the row says. `Draw.readout(h, reading, words, near)` is what it has without this, to add something to it. The box
   * is not heard: what a person has to know belongs in the `text` of a mark. With `false` there is no box.
   */
  tooltip: MovingPart
}

export const FigureProps = Schema.Struct({
  ...Struct.omit(PlotProps.fields, ["hidden"]),
  /** Whether the last value of each mark stands beside its name. */
  values: Schema.optionalKey(Schema.Boolean),
  /** Whether a zoomed chart has a button that shows all of it. Say `false` where a group has one for all of its charts. */
  reset: Schema.optionalKey(Schema.Boolean),
  /** Whether it is as high as the element around it, in place of the CSS variable `--chart-height`. */
  fills: Schema.optionalKey(Schema.Boolean),
  ...parts
})
export type FigureProps = typeof FigureProps.Type

type StillNames = "yAxis" | "xAxis" | "grid" | "under" | "over" | "marks"

/**
 * The parts of a figure. What is not there is left out, unless the page gives it as a prop. Limits, periods and events are not among them: the
 * notes of a chart bring their own drawing, so every figure has them.
 */
export type Parts =
  & { readonly [K in "legend" | "table"]?: AroundPart }
  & { readonly [K in StillNames]?: Still }
  & { readonly [K in "cursor" | "tooltip"]?: Moving }

/**
 * A figure with the parts that you give, under a name of its own. An app that uses only this one carries no legend, no table and no box when it
 * did not give them.
 *
 * ```ts
 * export const Trend = figureOf("Trend", { yAxis: Draw.yAxis, xAxis: Draw.xAxis, tooltip: Draw.readout })
 * ```
 */
export const figureOf = <const Name extends string>(name: Name, own: Parts) =>
  Html.component({
    name,
    props: FigureProps,
    model: Schema.Struct({ isTableOpen: Schema.Boolean, hidden: Schema.Array(Schema.String), pointed: Schema.NullOr(Schema.String), isPressed: Schema.Boolean }),
    message: FigureMessage,
    events: PlotEvents
  }).make({
    init: () => ({ isTableOpen: false, hidden: [], pointed: null, isPressed: false }),
    update: {
      EmittedPlot: ($, { event }) => $.emit(event),
      ToggledTable: ($, { isOpen }) => $.evolve({ isTableOpen: isOpen }),
      PressedName: ($, { isMore, name }) =>
        $.evolve({ isPressed: true, hidden: hiddenAfter($.props.chart.all.map((each) => each.name), $.props.chart.without($.model.hidden).hidden, name, isMore) }),
      PointedAtName: ($, { name }) => $.evolve({ pointed: name })
    },
    // Only what `Plot` draws is drawn again when the pointer moves. The names and the table stand outside it.
    view: (h, { isTableOpen, pointed, ...model }) => {
      const {
        cursor = own.cursor, events, fills = false, grid = own.grid, legend, marks = own.marks, over = own.over, periods,
        reset: hasReset = true, rules, table = true, tooltip = own.tooltip, under = own.under, values = false, xAxis = own.xAxis,
        yAxis = own.yAxis, ...props
      } = h.props
      const { chart, label } = props
      const { notes, words, y } = chart
      // New data can have other marks than the ones that a person has hidden.
      const { hidden, series } = chart.without(model.hidden)
      const lit = pointed !== null && !hidden.includes(pointed) ? pointed : undefined
      const around: Around = {
        chart, hidden, label, values, isOpen: isTableOpen,
        onPress: (name, isMore) => FigureMessage.PressedName({ name, isMore }),
        onPoint: (name) => FigureMessage.PointedAtName({ name }),
        onOpen: (isOpen) => FigureMessage.ToggledTable({ isOpen })
      }
      // A part that is given tells the figure nothing, so any figure can have it.
      const quiet = h as unknown as Html.H<never>
      /** The page keeps a part that stands still as long as its scene is the same. */
      const still = (part: Still | false | undefined, scene: Scene, isThere = true) => part && isThere ? quiet.lazy(part as Still, scene) : false
      const roundOf = (part: AroundPart | undefined) => (part === undefined ? [] : Draw.listOf<FigureMessage>(part(h as unknown as Html.H<FigureMessage>, around)))
      const names = typeof legend === "function" ? legend : legend === false || (!Draw.hasLegend(chart, values) && legend === undefined) ? undefined : own.legend
      return h.div.class(fills ? "ec-figure ec-fills" : "ec-figure").attr("data-legend", typeof legend === "string" ? legend : undefined).children(
        ...roundOf(names),
        // A press on a name changes the others, and those who cannot see that have to hear it.
        names !== undefined && chart.all.length > 1 && h.p.class("ec-told").attr("role", "status").children(model.isPressed && series.map(({ name }) => name).join(", ")),
        y.name !== undefined && h.p.class("ec-unit").children(y.name),
        Plot(h, {
          props: { ...props, hidden },
          onEmit: (event) => FigureMessage.EmittedPlot({ event }),
          view: ({ area, brief, cursor: place, isLinked, isMarking, isZoomed, marked, near, reading, reset, scene, zoom }) =>
            h.div.class("ec-frame").attr("data-y", y.side === "right" ? "right" : undefined).children(
              still(yAxis, scene),
              area(h.div.class("ec-plot")).children(
                h.svg.attrs({ width: "100%", height: "100%", overflow: "visible", "aria-hidden": "true" }).children(
                  still(periods ?? notes?.periods, scene, scene.periods.length > 0),
                  still(grid, scene),
                  still(under, scene),
                  reading !== undefined && cursor !== false && Draw.band(h, reading),
                  marks === false ? false : marks === undefined ? h.lazy(Draw.marks, scene, lit) : still(marks, scene),
                  still(rules ?? notes?.rules, scene, scene.rules.length > 0),
                  still(events ?? notes?.events, scene, scene.events.length > 0),
                  Draw.isPainted(scene.chart) && h.lazy(Draw.painted, scene),
                  still(over, scene)
                ),
                // What follows the pointer has a drawing of its own, or the browser would paint all of the marks again for each move.
                (place !== undefined || marked !== undefined) &&
                  h.svg.key("over").class("ec-over").attrs({ width: "100%", height: "100%", overflow: "visible", "aria-hidden": "true" }).children(
                    ...(cursor === false || cursor === undefined ? [] : reading !== undefined ? Draw.listOf(cursor(quiet, reading, words, near)) : place !== undefined ? [Draw.place(h, place)] : []),
                    marked !== undefined && zoom!.marked(h, marked)
                  ),
                scene.isEmpty && h.p.key("empty").class("ec-empty").children(words.empty),
                // While a part is marked, what matters is which part. On a chart beside the one that is read, only the values are new.
                marked !== undefined
                  ? isMarking && zoom!.part(h, marked)
                  : reading !== undefined && tooltip !== undefined && tooltip !== false &&
                    Draw.beside(
                      h,
                      reading.place,
                      brief !== undefined
                        ? h.p.class("ec-chip").children(...brief(h, reading, scene.width / scene.letters))
                        : h.div.class("ec-reading").children(...Draw.listOf(tooltip(quiet, reading, words, near)))
                    )
              ),
              hasReset && isZoomed && reset(h.button.class("ec-reset")).attr("data-linked", isLinked ? "" : undefined).children(words.all),
              still(xAxis, scene)
            )
        }),
        ...roundOf(typeof table === "function" ? table : table ? own.table : undefined)
      )
    }
  })

// An app that makes its own figure does not carry this one.
export const Figure = /* @__PURE__ */ figureOf("effect-charts/Figure", {
  legend: Draw.legend,
  yAxis: Draw.yAxis,
  xAxis: Draw.xAxis,
  grid: Draw.grid,
  cursor: Draw.cursor,
  tooltip: Draw.readout,
  table: Draw.details
})
