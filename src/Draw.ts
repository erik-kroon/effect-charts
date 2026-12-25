/**
 * Draws a scene. Every function takes `h` first and gives back plain elements, so you can use one and leave out another.
 *
 * Put `marks`, `grid`, `band` and `cursor` in one `<svg>` that is as large as the plot, with a width and a height of 100%.
 * They have no colours of their own: `effect-charts/charts.css` gives them, or your own CSS does, by the classes below.
 *
 * | Class | What it is |
 * | --- | --- |
 * | `ec-mark` | One mark. Its CSS `color` is the colour of the mark. `data-tone` is its number in the theme |
 * | `ec-area`, `ec-bars`, `ec-line`, `ec-points` | The parts of a mark. With `data-estimate`, the part is not settled. A line with `data-dense` has more points than there is room for |
 * | `ec-missing`, `ec-hatching` | Where a value is missing: the field, and the lines in it |
 * | `ec-grid`, `ec-zero` | The lines of the scale |
 * | `ec-tick` | The words of a scale |
 * | `ec-cursor`, `ec-band`, `ec-dot` | What is read: a line, the room of a bar, and a point on each mark |
 */
import type { Html } from "effect/ui/html"
import type { Series } from "./Chart.ts"
import { widthOf } from "./Scale.ts"
import type { Layer, Reading, Scene } from "./Scene.ts"

const at = (place: number): string => `${place}%`

/** The colour of a mark: the next one of the theme, or its own. */
export const colorOf = ({ color, tone }: Series) => (color === undefined ? { "data-tone": String(tone) } : { color })

// A path is drawn for the size of the scene and stretched to the size of the plot. Its lines keep their thickness.
const pen = { fill: "none", stroke: "currentColor", "vector-effect": "non-scaling-stroke" }

const layer = <M>(h: Html.H<M>, { area, estimate, isDense, line, points, series }: Layer) => {
  const fill = series.kind === "bar" ? "ec-bars" : "ec-area"
  const part = (name: string, d: string, isEstimate: boolean) =>
    d !== "" &&
    h.path.key(`${name} ${isEstimate}`).class(name).attrs({
      ...(name === fill ? { fill: "currentColor" } : { ...pen, "stroke-linecap": "round", "stroke-linejoin": "round" }),
      "data-estimate": isEstimate ? "" : undefined,
      "data-dense": isDense && name === "ec-line" ? "" : undefined,
      d
    })
  return h.g.key(series.name).class("ec-mark").attrs({ ...colorOf(series), "data-mark": series.name }).children(
    part(fill, area, false),
    part(fill, estimate.area, true),
    part("ec-line", line, false),
    part("ec-line", estimate.line, true),
    part("ec-points", points, false),
    part("ec-points", estimate.points, true)
  )
}

/** The marks, and where values are missing. */
export const marks = <M>(h: Html.H<M>, scene: Scene) =>
  h.svg.key("marks").class("ec-marks").attrs({
    viewBox: `0 0 ${scene.width} ${scene.height}`,
    preserveAspectRatio: "none",
    width: "100%",
    height: "100%",
    overflow: scene.isCut ? "hidden" : "visible"
  }).children(
    scene.missing.outline !== "" &&
      h.path.key("missing").class("ec-missing").attrs({ fill: "currentColor", d: scene.missing.outline }),
    scene.missing.hatching !== "" &&
      h.path.key("hatching").class("ec-hatching").attrs({ ...pen, d: scene.missing.hatching }),
    ...scene.layers.map((each) => layer(h, each))
  )

/** A line across the plot for each tick of the y scale, and a stronger one at zero. */
export const grid = <M>(h: Html.H<M>, scene: Scene) =>
  h.g.key("grid").children(
    scene.yTicks.map(({ place, value }) =>
      h.line.key(String(value)).class(value === 0 ? "ec-zero" : "ec-grid")
        .attrs({ x1: "0%", x2: "100%", y1: at(place), y2: at(place) })
    )
  )

/** The room of the row that is read, for a chart with bars. Draw it under the marks. */
export const band = <M>(h: Html.H<M>, { band }: Reading) =>
  band !== undefined &&
  h.rect.key("band").class("ec-band").attrs({ x: at(band.from), width: at(band.width), y: "0%", height: "100%" })

/** A line at the row that is read, and a point on each line. Draw it over the marks. */
export const cursor = <M>(h: Html.H<M>, reading: Reading) =>
  h.g.key("cursor").children(
    reading.band === undefined &&
      h.line.class("ec-cursor").attrs({ x1: at(reading.place), x2: at(reading.place), y1: "0%", y2: "100%" }),
    ...reading.items.map(({ isEstimate, place, series }) =>
      place !== undefined && series.kind !== "bar" &&
      h.circle.key(series.name).class("ec-dot").attrs({
        ...colorOf(series),
        "data-estimate": isEstimate ? "" : undefined,
        cx: at(reading.place),
        cy: at(place),
        r: "4"
      })
    )
  )

/** The words of the y scale, in an element of its own at the side of the plot, as wide as the longest of them. */
export const yAxis = <M>(h: Html.H<M>, scene: Scene) => {
  const longest = scene.yTicks.reduce((most, { text }) => Math.max(most, widthOf(text)), 1)
  return h.svg.key("y").class("ec-axis").attrs({
    width: `${Math.ceil((longest + 3) / 1.2) / 10}em`,
    height: "100%",
    overflow: "visible",
    "aria-hidden": "true"
  }).children(
    scene.yTicks.map(({ place, text, value }) =>
      h.svgText.key(String(value)).class("ec-tick").attrs({ x: "100%", y: at(place), dy: "0.32em", "text-anchor": "end" })
        .children(text)
    )
  )
}

/** The words of the x scale, in an element of its own under the plot. */
export const xAxis = <M>(h: Html.H<M>, scene: Scene) =>
  h.svg.key("x").class("ec-axis").attrs({ width: "100%", height: "1.5em", overflow: "visible", "aria-hidden": "true" })
    .children(
      scene.xTicks.map(({ anchor, place, text, value }) =>
        h.svgText.key(String(value)).class("ec-tick").attrs({ x: at(place), y: "1.1em", "text-anchor": anchor })
          .children(text)
      )
    )

/** A small sample of how a mark is drawn, to stand beside its name. */
export const sample = <M>(h: Html.H<M>, series: Series, isEstimate = false) =>
  h.svg.class("ec-sample").attrs({
    ...colorOf(series),
    width: series.kind === "bar" ? "10" : "14",
    height: "10",
    "aria-hidden": "true"
  }).children(
    series.kind === "bar"
      ? h.rect.class("ec-bars").attrs({
        width: "10",
        height: "10",
        rx: "2.5",
        fill: "currentColor",
        "data-estimate": isEstimate ? "" : undefined
      })
      : h.path.class("ec-line").attrs({
        d: "M1 5H13",
        fill: "none",
        stroke: "currentColor",
        "stroke-linecap": "round",
        "data-estimate": isEstimate ? "" : undefined
      })
  )

const namesOf = ({ chart }: Scene) =>
  chart.series.flatMap((series) => [
    { name: series.name, series, isEstimate: false },
    ...(series.estimated !== undefined && series.estimateName !== undefined
      ? [{ name: series.estimateName, series, isEstimate: true }]
      : [])
  ])

/** Whether a chart needs its names. With only one, the title of the chart says it. */
export const hasLegend = (scene: Scene): boolean => namesOf(scene).length > 1

/** The names of the marks and of their estimates. */
export const legend = <M>(h: Html.H<M>, scene: Scene) =>
  h.ul.key("legend").class("ec-legend").children(
    namesOf(scene).map(({ isEstimate, name, series }) =>
      h.li.key(`${series.name} ${name}`).children(sample(h, series, isEstimate), name)
    )
  )

/** What the chart says about a row: its time or name, then the value and the name of each mark. */
export const readout = <M>(h: Html.H<M>, { items, text }: Reading) => [
  h.p.key("row").class("ec-row").children(text),
  ...items.map(({ isEstimate, isMissing, name, series, text }) =>
    h.p.key(series.name).class("ec-item").attr("data-missing", isMissing ? "" : undefined).children(
      sample(h, series, isEstimate),
      h.b(text),
      h.span(name)
    )
  )
]

/** Every row as a table, for those who would rather read it, or cannot see the chart. */
export const table = <M>(h: Html.H<M>, scene: Scene, label: string) => {
  const { chart } = scene
  return h.table.class("ec-table").children(
    h.caption(label),
    h.thead(h.tr.children(h.td(), ...chart.series.map(({ name }) => h.th.key(name).attr("scope", "col").children(name)))),
    h.tbody.children(
      Array.from({ length: chart.length }, (_, position) =>
        h.tr.key(String(position)).children(
          h.th.attr("scope", "row").children(chart.textAt(position)),
          ...chart.series.map((series) =>
            h.td.key(series.name).children(
              series.absent?.[position] === 1 ? "" : series.textAt(position),
              // Nobody hears a dash, so the words say what is an estimate.
              series.estimated?.[position] === 1 && series.estimateName !== undefined ? ` (${series.estimateName})` : ""
            )
          )
        )
      )
    )
  )
}

/** The words of a summary. */
export interface SummaryWords {
  readonly first: string
  readonly last: string
  readonly lowest: string
  readonly highest: string
}

/** The first, last, lowest and highest value of each mark, and where they are. For a chart with too many rows for a table. */
export const summary = <M>(h: Html.H<M>, scene: Scene, label: string, words: SummaryWords) => {
  const { chart } = scene
  const found = chart.series.map(({ values }) => {
    const at = { first: -1, last: -1, lowest: -1, highest: -1 }
    values.forEach((value, i) => {
      if (value !== value) return
      if (at.first < 0) at.first = at.lowest = at.highest = i
      at.last = i
      if (value < values[at.lowest]!) at.lowest = i
      if (value > values[at.highest]!) at.highest = i
    })
    return at
  })
  return h.table.class("ec-table").children(
    h.caption(label),
    h.thead(h.tr.children(h.td(), ...chart.series.map(({ name }) => h.th.key(name).attr("scope", "col").children(name)))),
    h.tbody.children(
      (["first", "last", "lowest", "highest"] as const).map((which) =>
        h.tr.key(which).children(
          h.th.attr("scope", "row").children(words[which]),
          ...chart.series.map((series, i) => {
            const at = found[i]![which]
            return h.td.key(series.name).children(at < 0 ? chart.missing : `${series.textAt(at)}, ${chart.textAt(at)}`)
          })
        )
      )
    )
  )
}
