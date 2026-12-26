import type { Html } from "effect/ui/html"
import type { AroundPart, Still, Tooltip } from "effect-charts"
import { Chart, Draw, Figure, figureOf, Format, Notes, Paint, Scene } from "effect-charts"

interface Day {
  readonly at: Date
  readonly sales: number | null
  readonly result: number
}

// What a mark can have: a colour for each row, a pattern of its own, and paints that change it or add to it.
export const chartOf = (days: ReadonlyArray<Day>, goal: number) =>
  Chart.make(days, {
    // Only the places that you want to have words, with your words where you like.
    x: Chart.time((day) => day.at, { every: "day", ticks: (_, to) => [days[0]!.at.getTime(), { at: to, text: "Today" }] }),
    y: { side: "right", ticks: 3, format: Format.short("en", " kr") },
    marks: [
      Chart.bar({ name: "Result", y: (day) => day.result, color: (day) => (day.result < 0 ? "critical" : undefined), radius: 2 }),
      Chart.area({ name: "Sales", y: (day) => day.sales, curve: "smooth", paint: [Paint.fade(), glow, Paint.points({ shape: "diamond" }), Paint.labels({ which: "highest" })] })
    ],
    notes: Notes.make({ rules: [{ name: "Goal", y: goal, color: "good" }] })
  })

// A paint of your own gets what is drawn already, and gives back what to draw.
const glow: Paint.Paint = {
  mark: (h, usual, { line }) => [h.path.key("glow").attrs({ ...Paint.pen, d: line, "stroke-width": "10", "stroke-opacity": "0.15" }), ...usual]
}

/** The mean of what is in view, as a line of the app over all marks. Places are in percent of the plot. */
export const average: Still = (h, scene) => {
  const [first, last] = Scene.inView(scene)
  const known = scene.chart.series.at(-1)!.values.slice(first, last).filter((value) => !Number.isNaN(value))
  const mean = known.reduce((sum, value) => sum + value, 0) / known.length
  const y = `${Scene.placeOf(scene, mean) ?? 0}%`
  return h.g.class("average").children(
    h.line.attrs({ x1: "0%", x2: "100%", y1: y, y2: y, stroke: "currentColor", "stroke-dasharray": "2 4" }),
    h.svgText.attrs({ x: "0%", y, dy: "-0.4em", "font-size": "12", fill: "currentColor" }).children(`Mean ${scene.chart.valueText(mean)}`)
  )
}

/** Names of your own, that still hide and light up their marks. */
export const names: AroundPart = (h, { chart, hidden, onPoint, onPress }) =>
  h.nav.class("names").attr("aria-label", "What is shown").children(
    chart.all.map((series) =>
      h.button.key(series.name).attrs({ type: "button", "aria-pressed": hidden.includes(series.name) ? "false" : "true" })
        .on("click", onPress(series.name, true))
        .on("pointerenter", onPoint(series.name))
        .on("pointerleave", onPoint(null))
        .children(Draw.sample(h, series), series.name)
    )
  )

/** The box at the pointer, in one sentence. */
const inShort: Tooltip = (h, { items, text }) => h.p(`${text}: ${items.map(({ text }) => text).join(" and ")}`)

// Any part can be yours, and `false` leaves it out. The keys, the words for a screen reader, the zoom and the rest stay as they are.
export const own = (h: Html.H<never>, chart: Chart.Chart) =>
  Figure(h, {
    props: {
      chart,
      label: "Sales",
      legend: names,
      table: false,
      grid: Draw.columns,
      over: average,
      tooltip: inShort
    }
  })

// A figure of only these parts. An app that uses no other one does not carry the rest.
export const Trend = figureOf("Trend", { yAxis: Draw.yAxis, xAxis: Draw.xAxis, tooltip: Draw.readout })
