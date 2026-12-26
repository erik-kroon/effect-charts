import { Effect, Layer, Schema } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { view } from "../examples/from-json.ts"
import { Figure, PlotGroup, zoom } from "../src/index.ts"
import * as data from "./data.ts"
import { kinds, more, scattered } from "./kinds.ts"

const charts = [
  ["Kassa per månad", data.cash],
  ["Intäkter och kostnader", data.result],
  ["Stacked, above and below zero", data.flow],
  ["Latency, 145 points", data.latency(145)],
  ["Latency, 3 × 1,000,000 points", data.latency(1_000_000)]
] as const

const Demo = Html.component({ name: "Demo", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.main.children(
    PlotGroup(h, {
      props: { zoom },
      view: () =>
        h.div.class("group").children(
          ([["CPU, with a limit and an incident", data.cpu], ["Response time, on a scale of tens", data.wait]] as const).map(([label, chart]) =>
            h.section.key(label).children(h.h2(label), Figure(h, { key: label, props: { chart, label } }))
          )
        )
    }),
    charts.map(([label, chart]) => h.section.key(label).children(h.h2(label), Figure(h, { key: label, props: { chart, label } }))),
    [...more, scattered, ...kinds.map(({ drawing }) => drawing)].map((drawing) => h.section.key(drawing.title).children(h.h2(drawing.title), view(h, drawing)))
  )
})

BrowserHost.mount(Demo, {}, document.getElementById("app")!).pipe(Layer.launch, Effect.runFork)
