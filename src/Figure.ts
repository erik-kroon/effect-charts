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
import { Html } from "effect/ui/html"
import * as Draw from "./Draw.ts"
import { hiddenAfter, Plot, PlotEvents, PlotProps } from "./Plot.ts"

export const FigureMessage = UiSchema.TaggedEnum({
  EmittedPlot: { event: PlotEvents },
  ToggledTable: { isOpen: Schema.Boolean },
  PressedName: { name: Schema.String, isMore: Schema.Boolean },
  PointedAtName: { name: Schema.NullOr(Schema.String) }
})

export const FigureProps = Schema.Struct({
  ...Struct.omit(PlotProps.fields, ["hidden"]),
  /** Whether the last value of each mark stands beside its name. */
  values: Schema.optionalKey(Schema.Boolean),
  /**
   * Whether the rows can be opened as a table, which some people read in place of the chart. It is there unless this is `false`. Leave
   * it out only where your page has the same numbers in another way.
   */
  table: Schema.optionalKey(Schema.Boolean)
})
export type FigureProps = typeof FigureProps.Type

/** A table with more rows than this helps nobody, and is slow to open. The chart then has a short one of what matters. */
const mostRows = 500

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
    const { table = true, values = false, ...props } = h.props
    const { chart, label } = props
    const { words, y } = chart
    // New data can have other marks than the ones that a person has hidden.
    const { hidden } = chart.without(model.hidden)
    const hasNotes = chart.rules.length + chart.periods.length + chart.events.length > 0
    const lit = pointed !== null && !hidden.includes(pointed) ? pointed : undefined
    return h.div.class("ec-figure").children(
      Draw.hasLegend(chart, values) && Draw.legend(h, chart, hidden, {
        onPress: (name, isMore) => FigureMessage.PressedName({ name, isMore }),
        onPoint: (name) => FigureMessage.PointedAtName({ name })
      }, values),
      y.name !== undefined && h.p.class("ec-unit").children(y.name),
      Plot(h, {
        props: { ...props, hidden },
        onEmit: (event) => FigureMessage.EmittedPlot({ event }),
        view: ({ area, cursor, isHere, isLinked, isZoomed, marked, near, reading, reset, scene }) =>
          h.div.class("ec-frame").children(
            h.lazy(Draw.yAxis, scene),
            area(h.div.class("ec-plot")).children(
              h.svg.attrs({ width: "100%", height: "100%", overflow: "visible", "aria-hidden": "true" }).children(
                scene.periods.length > 0 && h.lazy(Draw.periods, scene),
                h.lazy(Draw.grid, scene),
                reading !== undefined && Draw.band(h, reading),
                h.lazy(Draw.marks, scene, lit),
                scene.rules.length > 0 && h.lazy(Draw.rules, scene),
                scene.events.length > 0 && h.lazy(Draw.events, scene),
                reading !== undefined ? Draw.cursor(h, reading) : cursor !== undefined && Draw.place(h, cursor),
                marked !== undefined && Draw.marked(h, marked)
              ),
              scene.isEmpty && h.p.key("empty").class("ec-empty").children(words.empty),
              // While a part is marked, what matters is which part. On a chart beside the one that is read, only the values are new.
              marked !== undefined
                ? marked.text !== "" && Draw.beside(h, marked.from + marked.width / 2, h.p.class("ec-part").children(marked.text))
                : reading !== undefined &&
                  Draw.beside(
                    h,
                    reading.place,
                    isLinked && !isHere
                      ? h.p.class("ec-chip").children(...Draw.brief(h, reading))
                      : h.div.class("ec-reading").children(...Draw.readout(h, reading, words, near))
                  )
            ),
            isZoomed && reset(h.button.class("ec-reset")).attr("data-linked", isLinked ? "" : undefined).children(words.all),
            h.lazy(Draw.xAxis, scene)
          )
      }),
      table &&
        h.details.class("ec-details").on("toggle", ({ open }) => FigureMessage.ToggledTable({ isOpen: open })).children(
          h.summary(words.table),
          isTableOpen && h.lazy(chart.length <= mostRows ? Draw.table : Draw.summary, chart, label),
          isTableOpen && hasNotes && h.lazy(Draw.notes, chart)
        )
    )
  }
})
