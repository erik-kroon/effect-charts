import { Schema } from "effect"
import { Chart, Draw, Plot, PlotGroup } from "effect-charts"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const Message = UiSchema.TaggedEnum({ ChosePeriod: { from: Schema.Number, to: Schema.Number }, ChoseAll: {} })

// Two charts with a look of their own. The group reads and zooms them together.
export const Service = Html.component({
  name: "Service",
  props: Schema.Struct({ latency: Chart.ChartSchema, errors: Chart.ChartSchema }),
  model: Schema.Struct({ title: Schema.String }),
  message: Message
}).make({
  init: () => ({ title: "All of it" }),
  update: {
    // An app would load finer rows for the part that was chosen here.
    ChosePeriod: ($, { from, to }) => $.evolve({ title: `${new Date(from).toISOString()} to ${new Date(to).toISOString()}` }),
    ChoseAll: ($) => $.evolve({ title: "All of it" })
  },
  view: (h, { title }) =>
    PlotGroup(h, {
      props: { zoom: true },
      onEmit: {
        Read: () => undefined,
        Zoomed: ({ window }) => (window === null ? Message.ChoseAll() : Message.ChosePeriod(window))
      },
      view: () =>
        h.div.children(
          h.h2(title),
          ([["Latency", h.props.latency], ["Errors", h.props.errors]] as const).map(([label, chart]) =>
            Plot(h, {
              key: label,
              props: { chart, label },
              view: (plot) =>
                h.section.children(
                  h.h3(label),
                  // What is read stands beside the name here, and not in a box over the chart.
                  h.p.attr("aria-hidden", "true").children(
                    plot.reading === undefined ? "" : plot.reading.items.map(({ name, text }) => `${name} ${text}`).join(" · ")
                  ),
                  // The area is as large as the plot. Give it a height in your CSS.
                  plot.area(h.div.class("my-plot")).children(
                    h.svg.attrs({ width: "100%", height: "100%", "aria-hidden": "true" }).children(
                      // `h.lazy` draws the marks again only when the chart, its size or what is in view changes.
                      h.lazy(Draw.marks, plot.scene),
                      plot.reading !== undefined && Draw.cursor(h, plot.reading),
                      plot.marked !== undefined && Draw.marked(h, plot.marked)
                    )
                  )
                )
            })
          )
        )
    })
})
