import { Schema } from "effect"
import { Chart, Draw, Plot } from "effect-charts"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const Message = UiSchema.TaggedEnum({ ReadChart: { x: Schema.Number }, StoppedReading: {} })

// Two charts with a look of their own, read together: the page keeps the place that is read, and gives it to both.
export const Service = Html.component({
  name: "Service",
  props: Schema.Struct({ latency: Chart.ChartSchema, errors: Chart.ChartSchema }),
  model: Schema.Struct({ reading: Schema.NullOr(Schema.Number) }),
  message: Message
}).make({
  init: () => ({ reading: null }),
  update: {
    ReadChart: ($, { x }) => $.evolve({ reading: x }),
    StoppedReading: ($) => $.evolve({ reading: null })
  },
  view: (h, { reading }) =>
    h.div.children(
      ([["Latency", h.props.latency], ["Errors", h.props.errors]] as const).map(([label, chart]) =>
        Plot(h, {
          key: label,
          props: { chart, label, reading },
          onEmit: { Read: ({ x }) => Message.ReadChart({ x }), StoppedReading: () => Message.StoppedReading() },
          view: (plot) =>
            h.section.children(
              h.h3(label),
              // What is read stands in the heading here, and not in a box over the chart.
              h.p.attr("aria-hidden", "true").children(
                plot.reading === undefined ? "" : plot.reading.items.map(({ name, text }) => `${name} ${text}`).join(" · ")
              ),
              // The area is as large as the plot. Give it a height in your CSS.
              plot.area(h.div.class("my-plot")).children(
                h.svg.attrs({ width: "100%", height: "100%", "aria-hidden": "true" }).children(
                  // `h.lazy` draws the marks again only when the chart or its size changes.
                  h.lazy(Draw.marks, plot.scene),
                  plot.reading !== undefined && Draw.cursor(h, plot.reading)
                )
              )
            )
        })
      )
    )
})
