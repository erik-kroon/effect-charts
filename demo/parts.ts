import { Effect, Layer, Schema } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { chartOf, own, Trend } from "../examples/parts.ts"
import type { Moving, Still } from "../src/index.ts"
import { Chart, Dots, Draw, Figure, figureOf, Format, Paint, Scene } from "../src/index.ts"

// The same days in very different designs, with nothing that an app does not have. `node demo/looks.mjs parts` makes the picture.

const day = 86_400_000
const start = Date.UTC(2026, 10, 25)
const days = Array.from({ length: 30 }, (_, i) => ({
  at: new Date(start + i * day),
  sales: i === 12 ? null : Math.round(4200 + 1500 * Math.sin(i / 4) + 900 * Math.sin(i * 1.9) + 60 * i),
  result: Math.round(1100 * Math.sin(i / 2.6) + 250 * Math.sin(i * 2.3))
}))
const x = Chart.time((row: typeof days[number]) => row.at, { every: "day" })

/** Prices, as a terminal has them: no legend, the scale at the right, a cross at the pointer, and the last value in a box. */
const prices = Chart.make(days, {
  x,
  y: { side: "right", zero: false, ticks: 5 },
  marks: [Chart.line({ name: "Price", y: ({ sales }) => sales, width: 1.5, color: "#f5a524" })]
})
const lastPrice: Still = (h, scene) => {
  const last = Scene.placesOf(scene, scene.chart.series[0]!).at(-1)!
  return h.g.children(
    h.line.attrs({ x1: "0%", x2: "100%", y1: `${last.y}%`, y2: `${last.y}%`, stroke: "#f5a524", "stroke-dasharray": "1 3" }),
    h.svg.attrs({ x: "100%", y: `${last.y}%`, overflow: "visible" }).children(
      h.rect.attrs({ x: "4", y: "-9", width: "44", height: "18", rx: "2", fill: "#f5a524" }),
      h.svgText.attrs({ x: "26", dy: "0.35em", "text-anchor": "middle", fill: "#000", "font-size": "12" }).children(String(last.value))
    )
  )
}
const cross: Moving = (h, reading) => {
  const y = reading.items[0]?.place
  return [
    h.line.attrs({ x1: `${reading.place}%`, x2: `${reading.place}%`, y1: "0%", y2: "100%", stroke: "#888", "stroke-dasharray": "3 3" }),
    y !== undefined && h.line.attrs({ x1: "0%", x2: "100%", y1: `${y}%`, y2: `${y}%`, stroke: "#888", "stroke-dasharray": "3 3" })
  ]
}
const Terminal = figureOf("Terminal", { yAxis: Draw.yAxis, xAxis: Draw.xAxis, grid: (h, scene) => h.g.children(Draw.grid(h, scene), Draw.columns(h, scene)), cursor: cross, over: lastPrice })

/** Profit and loss: a colour for each bar, its value on it, and no scale at all. */
const results = Chart.make(days.slice(0, 14), {
  x: Chart.category((row) => String(row.at.getUTCDate())),
  y: { format: Format.short("en") },
  marks: [Chart.bar({ name: "Result", y: ({ result }) => result, color: ({ result }) => (result < 0 ? "critical" : "good"), width: 60, radius: 0, paint: [Paint.labels()] })]
})

/** A newspaper: thick lines, their names at their ends, and one note that explains. */
const people = Chart.make(days, {
  x: Chart.time((row) => row.at, { ticks: (from, to) => [{ at: from, text: "25 November" }, { at: to, text: "Christmas" }] }),
  y: { ticks: [0, 2000, 4000, 6000, 8000], format: Format.number("en") },
  marks: [
    Chart.line({ name: "Shop", y: ({ sales }) => sales, width: 4, curve: "smooth", color: "#b3261e", paint: [Paint.labels({ which: "last", text: (_, { series }) => series.name })] }),
    Chart.line({ name: "Web", y: ({ sales }) => sales && sales * 0.45 + 600, width: 4, curve: "smooth", color: "#1a73a8", paint: [Paint.labels({ which: "last", text: (_, { series }) => series.name })] })
  ]
})
const note: Still = (h, scene) =>
  h.g.class("note").children(h.svgText.attrs({ x: `${Scene.placeOfX(scene, start + 12 * day) ?? 0}%`, y: "12%", "text-anchor": "middle", "font-size": "12", "font-style": "italic", fill: "currentColor" }).children("The till was broken"))

/** Dots with a colour for each row and their own shape. */
const dots = Chart.make(days, { x: Chart.number((row) => row.sales ?? 0, { ticks: 4 }), y: { ticks: 4 }, marks: [Dots.dot({ name: "Day", y: ({ result }) => result, color: ({ at }) => ([0, 6].includes(at.getUTCDay()) ? "#8b5cf6" : undefined) })] })

const Designs = Html.component({ name: "Designs", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.main.children(
      h.section.class("look").children(h.h2("Everything of examples/parts.ts at once"), own(h, chartOf(days, 5500))),
      h.section.class("look terminal").children(h.h2("A terminal"), Terminal(h, { props: { chart: prices, label: "Price" } })),
      h.section.class("look").children(h.h2("A colour for each row, and values in place of a scale"), Figure(h, { key: "results", props: { chart: results, label: "Result", yAxis: false, grid: false, table: false } })),
      h.section.class("look paper").children(h.h2("A newspaper"), Figure(h, { key: "people", props: { chart: people, label: "Sales", legend: false, table: false, over: note } })),
      h.section.class("look").children(h.h2("Dots"), Figure(h, { key: "dots", props: { chart: dots, label: "Days", table: false, grid: (h, scene) => h.g.children(Draw.grid(h, scene), Draw.columns(h, scene)) } })),
      h.section.class("look").children(h.h2("Only a trend"), Trend(h, { props: { chart: people, label: "Trend", legend: false } }))
    )
})
void Effect.runFork(Layer.launch(BrowserHost.mount(Designs, {}, document.getElementById("app")!)))
