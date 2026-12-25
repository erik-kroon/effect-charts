import { Schema } from "effect"
import { Chart, Draw, Plot } from "effect-charts"
import { Html } from "effect/ui/html"

// The behaviour of a chart, with a look of your own. What is read stands over the plot here, with the sum of the row.
export const Sales = Html.component({
  name: "Sales",
  props: Schema.Struct({ sales: Chart.ChartSchema }),
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Plot(h, {
      props: { chart: h.props.sales, label: "Sales by shop" },
      view: ({ area, reading, scene }) =>
        h.section.class("my-chart").children(
          // The area says the same to a screen reader, so this is hidden from it.
          h.p.attr("aria-hidden", "true").children(
            reading === undefined
              ? "Point at a day"
              : `${reading.text}: ${reading.items.map(({ name, text }) => `${name} ${text}`).join(", ")}. Together ${
                scene.chart.valueText(reading.items.reduce((sum, { value }) => sum + (value ?? 0), 0))
              }`
          ),
          // The area is as large as the plot. Give it a height in your CSS.
          area(h.div.class("my-plot")).children(
            h.svg.attrs({ width: "100%", height: "100%", overflow: "visible", "aria-hidden": "true" }).children(
              // `h.lazy` draws these again only when the chart, its size or what is in view changes.
              h.lazy(Draw.grid, scene),
              reading !== undefined && Draw.band(h, reading),
              h.lazy(Draw.marks, scene),
              reading !== undefined && Draw.cursor(h, reading)
            )
          ),
          h.lazy(Draw.xAxis, scene)
        )
    })
})
