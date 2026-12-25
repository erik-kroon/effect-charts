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
  /** What stands in place of a chart with no value. "No data" unless you say. */
  empty: Schema.optionalKey(Schema.String),
  /** The words that open the table. "Show as a table" unless you say. */
  table: Schema.optionalKey(Schema.String),
  /** The words of the short table that a chart with more than 500 rows has: "First", "Last", "Lowest", "Highest". */
  summary: Schema.optionalKey(Schema.Struct({ first: Schema.String, last: Schema.String, lowest: Schema.String, highest: Schema.String }))
})
export type FigureProps = typeof FigureProps.Type

/** A table with more rows than this helps nobody, and is slow to open. The chart then has a short one of what matters. */
const mostRows = 500

const inEnglish: Draw.SummaryWords = { first: "First", last: "Last", lowest: "Lowest", highest: "Highest" }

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
      $.evolve({ hidden: hiddenAfter($.props.chart.all.map((each) => each.name), $.model.hidden, name, isMore) }),
    PointedAtName: ($, { name }) => $.evolve({ pointed: name })
  },
  // Only what `Plot` draws is drawn again when the pointer moves. The names and the table stand outside it.
  view: (h, { hidden, isTableOpen, pointed }) => {
    const { empty = "No data", summary = inEnglish, table = "Show as a table", ...props } = h.props
    const { chart, label } = props
    if (chart.isEmpty) return h.div.class("ec-figure").children(h.p.class("ec-empty").children(empty))
    const hasNotes = chart.rules.length + chart.periods.length + chart.events.length > 0
    const lit = pointed !== null && !hidden.includes(pointed) ? pointed : undefined
    return h.div.class("ec-figure").children(
      Draw.hasLegend(chart) && Draw.legend(h, chart, hidden, {
        onPress: (name, isMore) => FigureMessage.PressedName({ name, isMore }),
        onPoint: (name) => FigureMessage.PointedAtName({ name })
      }),
      Plot(h, {
        props: { ...props, hidden },
        onEmit: (event) => FigureMessage.EmittedPlot({ event }),
        view: ({ area, cursor, marked, near, reading, scene }) =>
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
              // While a part is marked, what matters is which part.
              marked !== undefined && marked.text !== "" &&
                h.p.key("marked").class("ec-part").attr("aria-hidden", "true")
                  .style({ left: `${Math.min(85, Math.max(15, marked.from + marked.width / 2))}%` }).children(marked.text),
              reading !== undefined && marked === undefined &&
                h.div.key("reading").class("ec-reading")
                  .attrs({ "aria-hidden": "true", "data-side": reading.place > 50 ? "left" : "right" })
                  // It stands on the side with more room, and is never wider than that side.
                  .style({
                    left: `${reading.place}%`,
                    maxWidth: `calc(${Math.max(reading.place, 100 - reading.place)}% - 1rem)`
                  })
                  .children(Draw.readout(h, reading, near))
            ),
            h.lazy(Draw.xAxis, scene)
          )
      }),
      h.details.class("ec-details").on("toggle", ({ open }) => FigureMessage.ToggledTable({ isOpen: open })).children(
        h.summary(table),
        isTableOpen &&
          (chart.length <= mostRows ? h.lazy(Draw.table, chart, label) : h.lazy(Draw.summary, chart, label, summary)),
        isTableOpen && hasNotes && h.lazy(Draw.notes, chart)
      )
    )
  }
})
