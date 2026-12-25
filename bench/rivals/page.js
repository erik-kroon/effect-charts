// The same job for each library: lines over time with both scales, and a box with the values under the pointer. Each is used as its
// own guide says, with motion off, since a chart that still moves cannot be compared.
import { Effect, Layer, Schema } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { Chart, Figure, PlotGroup } from "effect-charts"
import uPlot from "uplot"
import * as echarts from "echarts/core"
import { LineChart as ELine } from "echarts/charts"
import { GridComponent, TooltipComponent, LegendComponent } from "echarts/components"
import { CanvasRenderer } from "echarts/renderers"
import { Chart as ChartJs, LineController, LineElement, PointElement, LinearScale, TimeScale, Tooltip as JsTooltip, Legend as JsLegend, Decimation } from "chart.js"
import { createElement as r } from "react"
import { createRoot } from "react-dom/client"
import { flushSync } from "react-dom"
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts"
import { defineChart, lineY } from "@tanstack/charts"
import { mountChart } from "@tanstack/charts/dom"
import { scaleLinear } from "@tanstack/charts/scales/linear"
import { tooltip } from "@tanstack/charts/tooltip"

echarts.use([ELine, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer])
ChartJs.register(LineController, LineElement, PointElement, LinearScale, TimeScale, JsTooltip, JsLegend, Decimation)

const [width, height] = [380, 190]
const names = ["p99", "p95", "p50"]
const colors = ["#257de0", "#de5a1c", "#009a7d"]
const clock = (at) => new Date(at).toISOString().slice(11, 16)
const words = (value) => `${Math.round(value)} ms`

/** Columns of numbers, the same for each library. */
const columns = (rows, seed) => {
  const xs = Float64Array.from({ length: rows }, (_, i) => Date.UTC(2026, 11, 24) + i * 60_000)
  const ys = names.map((_, k) => {
    let value = 120 - 35 * k
    return Float64Array.from({ length: rows }, (_, i) => (value = Math.max(1, value + Math.sin(i * 12.9898 * (seed + k)) * 2)))
  })
  return { xs, ys }
}
const rowsOf = ({ xs, ys }) => Array.from(xs, (t, i) => ({ t, p99: ys[0][i], p95: ys[1][i], p50: ys[2][i] }))
const pairsOf = ({ xs, ys }, k) => Array.from(xs, (x, i) => ({ x, y: ys[k][i] }))
const boxes = (root, count) => Array.from({ length: count }, () => root.appendChild(document.createElement("div")))

// Each takes the data of its charts, and whether they are linked. It gives back what the pointer moves over.
const libraries = {
  "effect-charts": (root, all, isLinked) => {
    const charts = all.map(({ xs, ys }) => Chart.make(xs, {
      x: Chart.time(xs), y: { format: words }, marks: names.map((name, k) => Chart.line({ name, y: ys[k] }))
    }))
    const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
      init: () => null, update: ($) => $.model,
      view: (h) => {
        const list = () => h.div.class("grid").children(charts.map((chart, i) => Figure(h, { key: `${i}`, props: { chart, label: `Chart ${i}` } })))
        return isLinked ? PlotGroup(h, { props: {}, view: list }) : list()
      }
    })
    Effect.runFork(Layer.launch(BrowserHost.mount(Page, {}, root)))
    return { target: ".ec-plot", event: "pointermove" }
  },
  uPlot: (root, all, isLinked) => {
    for (const [i, host] of boxes(root, all.length).entries()) {
      new uPlot({
        width, height, ms: 1, ...(isLinked && { cursor: { sync: { key: "linked" } } }),
        axes: [{}, { values: (_, ticks) => ticks.map(words) }],
        series: [{}, ...names.map((label, k) => ({ label, stroke: colors[k], width: 2, value: (_, v) => (v == null ? "" : words(v)) }))]
      }, [all[i].xs, ...all[i].ys], host)
    }
    return { target: ".u-over", event: "mousemove" }
  },
  ECharts: (root, all, isLinked) => {
    for (const [i, host] of boxes(root, all.length).entries()) {
      host.style.cssText = `width:${width}px;height:${height}px`
      const chart = echarts.init(host)
      chart.setOption({
        animation: false, legend: { data: names }, grid: { left: 50, right: 10, top: 30, bottom: 25 },
        tooltip: { trigger: "axis", transitionDuration: 0, valueFormatter: words }, xAxis: { type: "time" }, yAxis: { type: "value" },
        series: names.map((name, k) => ({ type: "line", name, showSymbol: false, sampling: "minmax", data: Array.from(all[i].xs, (x, j) => [x, all[i].ys[k][j]]) }))
      })
      if (isLinked) chart.group = "linked"
    }
    if (isLinked) echarts.connect("linked")
    return { target: "canvas", event: "mousemove" }
  },
  "Chart.js": (root, all) => {
    for (const [i, host] of boxes(root, all.length).entries()) {
      host.style.cssText = `width:${width}px;height:${height}px`
      new ChartJs(host.appendChild(document.createElement("canvas")), {
        type: "line",
        data: { datasets: names.map((label, k) => ({ label, data: pairsOf(all[i], k), borderColor: colors[k], borderWidth: 2, pointRadius: 0 })) },
        options: {
          animation: false, parsing: false, normalized: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
          plugins: { decimation: { enabled: true, algorithm: "min-max" } },
          scales: { x: { type: "linear", ticks: { callback: clock } }, y: { beginAtZero: true, ticks: { callback: words } } }
        }
      })
    }
    return { target: "canvas", event: "mousemove" }
  },
  Recharts: (root, all, isLinked) => {
    const data = all.map(rowsOf)
    flushSync(() => createRoot(root).render(r("div", { className: "grid" }, data.map((rows, i) =>
      r(LineChart, { key: i, width, height, data: rows, ...(isLinked && { syncId: "linked" }) },
        r(CartesianGrid, { vertical: false }), r(XAxis, { dataKey: "t", type: "number", domain: ["dataMin", "dataMax"], tickFormatter: clock }),
        r(YAxis, { tickFormatter: words }), r(Tooltip, { isAnimationActive: false, formatter: words, labelFormatter: clock }),
        names.map((name, k) => r(Line, { key: name, dataKey: name, stroke: colors[k], strokeWidth: 2, dot: false, isAnimationActive: false })))))))
    return { target: ".recharts-wrapper", event: "mousemove" }
  },
  "TanStack Charts": (root, all) => {
    for (const [i, host] of boxes(root, all.length).entries()) {
      const rows = rowsOf(all[i])
      mountChart(host, {
        width, height, ariaLabel: "Latency",
        definition: defineChart({
          marks: names.map((name, k) => lineY(rows, { x: "t", y: name, stroke: colors[k], strokeWidth: 2 })),
          scales: { x: { scale: scaleLinear, tickFormat: clock }, y: { scale: scaleLinear, nice: true, grid: true, tickFormat: words } },
          focus: "group-x", tooltip
        })
      })
    }
    return { target: "svg", event: "pointermove" }
  }
}
export const linkable = ["effect-charts", "uPlot", "ECharts", "Recharts"]

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
const root = document.body.appendChild(document.createElement("div"))
root.className = "grid"
let over
const page = {
  names: Object.keys(libraries), linkable,
  prepare: (count, rows) => { page.all = Array.from({ length: count }, (_, i) => columns(rows, i + 1)) },
  /** One chart, somewhere else on the page, so that the library has started. */
  start: async (name) => {
    libraries[name](document.body.appendChild(document.createElement("div")), [columns(145, 99)], false)
    for (let i = 0; i < 6; i++) await frame()
  },
  mount: async (name, isLinked) => {
    over = libraries[name](root, page.all, isLinked)
    for (let i = 0; i < 6; i++) await frame()
  },
  /** One move for each frame, from the left edge of the first chart to the right. */
  move: async (count) => {
    const target = root.querySelector(over.target)
    const box = target.getBoundingClientRect()
    const Event = over.event === "pointermove" ? PointerEvent : MouseEvent
    const at = (i) => ({ bubbles: true, clientX: box.left + box.width * (0.2 + (0.7 * i) / count), clientY: box.top + box.height / 2, pointerType: "mouse", movementX: 3 })
    target.dispatchEvent(new PointerEvent("pointerenter", at(0))); target.dispatchEvent(new MouseEvent("mouseenter", at(0)))
    target.dispatchEvent(new MouseEvent("mouseover", at(0))); target.dispatchEvent(new PointerEvent("pointerover", at(0)))
    for (let i = 0; i < count; i++) {
      target.dispatchEvent(new Event(over.event, at(i)))
      await frame()
    }
  },
  text: () => root.innerText.slice(0, 200)
}
Object.assign(window, { rivals: page })
