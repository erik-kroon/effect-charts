/**
 * A finished chart: its legend, both scales, what is read, and the rows as a table. Import `effect-charts/charts.css` once.
 * Its colours, letters and height are CSS variables. For another look, use `Plot` and `Draw`.
 *
 * ```ts
 * Figure(h, { props: { chart: model.cash, label: "Cash per month" } })
 * ```
 */
import * as Schema from "effect/Schema"
import * as UiSchema from "effect/ui/UiSchema"
import { Html } from "effect/ui/html"
import * as Draw from "./Draw.ts"
import { Plot, PlotEvents, PlotProps } from "./Plot.ts"

export const FigureMessage = UiSchema.TaggedEnum({
  EmittedPlot: { event: PlotEvents },
  ToggledTable: { isOpen: Schema.Boolean }
})

export const FigureProps = Schema.Struct({
  ...PlotProps.fields,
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
  model: Schema.Struct({ isTableOpen: Schema.Boolean }),
  message: FigureMessage,
  events: PlotEvents
}).make({
  init: () => ({ isTableOpen: false }),
  update: {
    EmittedPlot: ($, { event }) => $.emit(event),
    ToggledTable: ($, { isOpen }) => $.evolve({ isTableOpen: isOpen })
  },
  view: (h, { isTableOpen }) => {
    const { empty = "No data", summary = inEnglish, table = "Show as a table", ...props } = h.props
    const { chart, label } = props
    if (chart.isEmpty) return h.div.class("ec-figure").children(h.p.class("ec-empty").children(empty))
    const heard = (event: typeof PlotEvents.Type) => FigureMessage.EmittedPlot({ event })
    return Plot(h, {
      props,
      onEmit: { Read: heard, StoppedReading: heard },
      view: ({ area, reading, scene }) =>
        h.div.class("ec-figure").children(
          Draw.hasLegend(scene) && h.lazy(Draw.legend, scene),
          h.div.class("ec-frame").children(
            h.lazy(Draw.yAxis, scene),
            area(h.div.class("ec-plot")).children(
              h.svg.attrs({ width: "100%", height: "100%", overflow: "visible", "aria-hidden": "true" }).children(
                h.lazy(Draw.grid, scene),
                reading !== undefined && Draw.band(h, reading),
                h.lazy(Draw.marks, scene),
                reading !== undefined && Draw.cursor(h, reading)
              ),
              reading !== undefined &&
                h.div.key("reading").class("ec-reading")
                  .attrs({ "aria-hidden": "true", "data-side": reading.place > 50 ? "left" : "right" })
                  // It stands on the side with more room, and is never wider than that side.
                  .style({
                    left: `${reading.place}%`,
                    maxWidth: `calc(${Math.max(reading.place, 100 - reading.place)}% - 1rem)`
                  })
                  .children(Draw.readout(h, reading))
            ),
            h.lazy(Draw.xAxis, scene)
          ),
          h.details.class("ec-details").on("toggle", ({ open }) => FigureMessage.ToggledTable({ isOpen: open })).children(
            h.summary(table),
            isTableOpen &&
              (chart.length <= mostRows ? h.lazy(Draw.table, scene, label) : h.lazy(Draw.summary, scene, label, summary))
          )
        )
    })
  }
})
