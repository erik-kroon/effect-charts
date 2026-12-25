/**
 * A finished chart: its legend, both scales, what is read, and the rows as a table. Import `effect-charts/charts.css` once.
 * Its colours, letters and height are CSS variables. For another look, use `Plot` and `Draw`.
 *
 * ```ts
 * Figure(h, { props: { chart: model.cash, label: "Cash per month" } })
 * ```
 */
import * as Schema from "effect/Schema"
import * as Struct from "effect/Struct"
import * as UiSchema from "effect/ui/UiSchema"
import type * as View from "effect/ui/View"
import { Html } from "effect/ui/html"
import * as Draw from "./Draw.ts"
import type { Series } from "./Chart.ts"
import { detailsOf } from "./internal/details.ts"
import { hiddenAfter, Plot, PlotEvents, PlotProps } from "./Plot.ts"
import type { Reading } from "./Scene.ts"
import type { Words } from "./Words.ts"

export const FigureMessage = UiSchema.TaggedEnum({
  EmittedPlot: { event: PlotEvents },
  ToggledTable: { isOpen: Schema.Boolean },
  PressedName: { name: Schema.String, isMore: Schema.Boolean },
  PointedAtName: { name: Schema.NullOr(Schema.String) }
})

/** Makes what the box beside a row says. `near` is the mark that the pointer is on. */
export type Tooltip = (h: Html.H<never>, reading: Reading, words: Words, near?: Series) => View.Input<never> | ReadonlyArray<View.Input<never>>
const TooltipSchema: Schema.declare<Tooltip> = Schema.declare((value): value is Tooltip => typeof value === "function")

export const FigureProps = Schema.Struct({
  ...Struct.omit(PlotProps.fields, ["hidden"]),
  /** Whether the last value of each mark stands beside its name. */
  values: Schema.optionalKey(Schema.Boolean),
  /**
   * Whether the rows can be opened as a table, which some people read in place of the chart. It is there unless this is `false`. Leave
   * it out only where your page has the same numbers in another way.
   */
  table: Schema.optionalKey(Schema.Boolean),
  /** Whether a zoomed chart has a button that shows all of it. Say `false` where a group has one for all of its charts. */
  reset: Schema.optionalKey(Schema.Boolean),
  /**
   * Whether the names of the marks stand over the plot. They do when there is more than one, unless this is `false`. With `true` the name
   * of the only one does too, so that the plots of a row start at the same height.
   */
  legend: Schema.optionalKey(Schema.Boolean),
  /**
   * What the box beside the row says, in place of the names and the values: a function that makes elements from what is read. Write it
   * once, outside of a view. `Draw.readout(h, reading, words)` is what the box has without this, to add something to it. The box is not
   * heard: what a person has to know belongs in the `text` of a mark.
   */
  tooltip: Schema.optionalKey(TooltipSchema),
  /** Whether it is as high as the element around it, in place of the CSS variable `--chart-height`. */
  fills: Schema.optionalKey(Schema.Boolean)
})
export type FigureProps = typeof FigureProps.Type

export const Figure = Html.component({
  name: "effect-charts/Figure",
  props: FigureProps,
  model: Schema.Struct({ isTableOpen: Schema.Boolean, hidden: Schema.Array(Schema.String), pointed: Schema.NullOr(Schema.String) }),
  message: FigureMessage,
  events: PlotEvents
}).make({
  init: () => ({ isTableOpen: false, hidden: [], pointed: null }),
  update: {
    EmittedPlot: ($, { event }) => $.emit(event),
    ToggledTable: ($, { isOpen }) => $.evolve({ isTableOpen: isOpen }),
    PressedName: ($, { isMore, name }) =>
      $.evolve({ hidden: hiddenAfter($.props.chart.all.map((each) => each.name), $.props.chart.without($.model.hidden).hidden, name, isMore) }),
    PointedAtName: ($, { name }) => $.evolve({ pointed: name })
  },
  // Only what `Plot` draws is drawn again when the pointer moves. The names and the table stand outside it.
  view: (h, { isTableOpen, pointed, ...model }) => {
    const { fills = false, legend, reset: hasReset = true, table = true, tooltip, values = false, ...props } = h.props
    const { chart, label } = props
    const box: Tooltip = tooltip ?? Draw.readout
    const { words, y } = chart
    // New data can have other marks than the ones that a person has hidden.
    const { hidden } = chart.without(model.hidden)
    const lit = pointed !== null && !hidden.includes(pointed) ? pointed : undefined
    return h.div.class(fills ? "ec-figure ec-fills" : "ec-figure").children(
      (legend ?? Draw.hasLegend(chart, values)) && Draw.legend(h, chart, hidden, {
        onPress: (name, isMore) => FigureMessage.PressedName({ name, isMore }),
        onPoint: (name) => FigureMessage.PointedAtName({ name })
      }, values),
      y.name !== undefined && h.p.class("ec-unit").children(y.name),
      Plot(h, {
        props: { ...props, hidden },
        onEmit: (event) => FigureMessage.EmittedPlot({ event }),
        view: ({ area, cursor, isHere, isLinked, isMarking, isZoomed, marked, near, reading, reset, scene }) =>
          h.div.class("ec-frame").children(
            h.lazy(Draw.yAxis, scene),
            area(h.div.class("ec-plot")).children(
              h.svg.attrs({ width: "100%", height: "100%", overflow: "visible", "aria-hidden": "true" }).children(
                scene.periods.length > 0 && h.lazy(Draw.periods, scene),
                h.lazy(Draw.grid, scene),
                reading !== undefined && Draw.band(h, reading),
                h.lazy(Draw.marks, scene, lit),
                scene.rules.length > 0 && h.lazy(Draw.rules, scene),
                scene.events.length > 0 && h.lazy(Draw.events, scene)
              ),
              // What follows the pointer has a drawing of its own, or the browser would paint all of the marks again for each move.
              (cursor !== undefined || marked !== undefined) &&
                h.svg.key("over").class("ec-over").attrs({ width: "100%", height: "100%", overflow: "visible", "aria-hidden": "true" }).children(
                  reading !== undefined ? Draw.cursor(h, reading) : cursor !== undefined && Draw.place(h, cursor),
                  marked !== undefined && Draw.marked(h, marked)
                ),
              scene.isEmpty && h.p.key("empty").class("ec-empty").children(words.empty),
              // While a part is marked, what matters is which part. On a chart beside the one that is read, only the values are new.
              marked !== undefined
                ? isMarking && marked.text !== "" && Draw.centred(h, marked.from + marked.width / 2, h.p.class("ec-part").children(marked.text))
                : reading !== undefined &&
                  Draw.beside(
                    h,
                    reading.place,
                    isLinked && !isHere
                      ? h.p.class("ec-chip").children(...Draw.brief(h, reading, scene.width / scene.letters))
                      : h.div.class("ec-reading").children(...[box(h as never, reading, words, near)].flat())
                  )
            ),
            hasReset && isZoomed && reset(h.button.class("ec-reset")).attr("data-linked", isLinked ? "" : undefined).children(words.all),
            h.lazy(Draw.xAxis, scene)
          )
      }),
      table && detailsOf(h, chart, label, isTableOpen, (isOpen) => FigureMessage.ToggledTable({ isOpen }))
    )
  }
})
