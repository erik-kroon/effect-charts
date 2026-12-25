/**
 * Draws a scene. Every function takes `h` first and gives back plain elements, so you can use one and leave out another.
 *
 * Put `marks`, `grid`, `band` and `cursor` in one `<svg>` that is as large as the plot, with a width and a height of 100%.
 * They have no colours of their own: `effect-charts/charts.css` gives them, or your own CSS does, by the classes below.
 *
 * | Class | What it is |
 * | --- | --- |
 * | `ec-mark` | One mark. Its CSS `color` is the colour of the mark. `data-tone` is its number in the theme, and `data-faded` says that another one is lit |
 * | `ec-area`, `ec-bars`, `ec-line`, `ec-points` | The parts of a mark. With `data-estimate`, the part is not settled. A line with `data-dense` has more points than there is room for |
 * | `ec-dots` | The dots of a mark that has only dots |
 * | `ec-missing`, `ec-hatching` | Where a value is missing: the field, and the lines in it |
 * | `ec-grid`, `ec-zero` | The lines of the scale |
 * | `ec-tick` | The words of a scale |
 * | `ec-cursor`, `ec-band`, `ec-dot` | What is read: a line, the room of a bar, and a point on each mark |
 * | `ec-rule`, `ec-period`, `ec-event` | A limit, a period, and something that happened. Their CSS `color` is their colour |
 * | `ec-marked` | The part that a drag has marked so far |
 */
import type { Html } from "effect/ui/html"
import type { Chart, Series } from "./Chart.ts"
import { entriesOf } from "./internal/labels.ts"
import { widthOf } from "./Scale.ts"
import type { Layer, Marked, Reading, Scene } from "./Scene.ts"

const at = (place: number): string => `${place}%`

// Lines and fields go from one side of the plot to the other.
const upright = (place: number) => ({ x1: at(place), x2: at(place), y1: "0%", y2: "100%" })
const level = (place: number) => ({ x1: "0%", x2: "100%", y1: at(place), y2: at(place) })
const over = ({ from, width }: { readonly from: number; readonly width: number }) => ({ x: at(from), width: at(width), y: "0%", height: "100%" })

/** The colour of a mark: the next one of the theme, or its own. */
export const colorOf = ({ color, tone }: Series) => (color === undefined ? { "data-tone": String(tone) } : { color })

// A path is drawn for the size of the scene and stretched to the size of the plot. Its lines keep their thickness.
const pen = { fill: "none", stroke: "currentColor", "vector-effect": "non-scaling-stroke" }

const layer = <M>(h: Html.H<M>, { area, estimate, isDense, line, points, series }: Layer, isFaded: boolean) => {
  const fill = series.kind === "bar" ? "ec-bars" : "ec-area"
  const dots = series.kind === "dot" ? "ec-dots" : "ec-points"
  const part = (name: string, d: string, isEstimate: boolean) =>
    d !== "" &&
    h.path.key(`${name} ${isEstimate}`).class(name).attrs({
      ...(name === fill ? { fill: "currentColor" } : { ...pen, "stroke-linecap": "round", "stroke-linejoin": "round" }),
      "data-estimate": isEstimate ? "" : undefined,
      "data-dense": isDense && name === "ec-line" ? "" : undefined,
      d
    })
  return h.g.key(series.name).class("ec-mark").attrs({ ...colorOf(series), "data-mark": series.name, "data-faded": isFaded ? "" : undefined }).children(
    part(fill, area, false),
    part(fill, estimate.area, true),
    part("ec-line", line, false),
    part("ec-line", estimate.line, true),
    part(dots, points, false),
    part(dots, estimate.points, true)
  )
}

/** The marks, and where values are missing. The others fade when one of them is `lit`. */
export const marks = <M>(h: Html.H<M>, scene: Scene, lit?: string) =>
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
    ...scene.layers.map((each) => layer(h, each, lit !== undefined && each.series.name !== lit))
  )

/** A line across the plot for each tick of the y scale, and a stronger one at zero. */
export const grid = <M>(h: Html.H<M>, scene: Scene) =>
  h.g.key("grid").children(
    scene.yTicks.map(({ place, value }) =>
      h.line.key(String(value)).class(value === 0 ? "ec-zero" : "ec-grid")
        .attrs(level(place))
    )
  )

/** The room of the row that is read, for a chart with bars. Draw it under the marks. */
export const band = <M>(h: Html.H<M>, { band }: Reading) =>
  band !== undefined &&
  h.rect.key("band").class("ec-band").attrs(over(band))

/** Where something was true for a while. Draw it under the marks. */
export const periods = <M>(h: Html.H<M>, scene: Scene) =>
  h.g.key("periods").children(
    scene.periods.map(({ from, period: { color, name }, width }) =>
      h.rect.key(`${name} ${from}`).class("ec-period").attrs({
        color,
        "data-period": name,
        // What was over at once can still be seen.
        ...over({ from, width: Math.max(width, 0.3) })
      })
    )
  )

/** A line at each limit, with its name and its value over it. Draw it over the marks. */
export const rules = <M>(h: Html.H<M>, scene: Scene) =>
  h.g.key("rules").children(
    scene.rules.map(({ place, rule: { color, name }, text }) =>
      h.g.key(name).class("ec-rule").attrs({ color, "data-rule": name }).children(
        h.line.attrs(level(place)),
        // Under the line when there is no room over it.
        h.svgText.class("ec-note").attrs({ x: "100%", y: at(place), dy: place < 8 ? "1.2em" : "-0.4em", "text-anchor": "end" })
          .children(`${name} ${text}`)
      )
    )
  )

/** A line where each thing happened, with a mark at the top. A number says how many there are, when they stand together. */
export const events = <M>(h: Html.H<M>, scene: Scene) =>
  h.g.key("events").children(
    scene.events.map(({ events, place }) =>
      h.g.key(String(events[0]!.at)).class("ec-event").attrs({ color: events[0]!.event.color, "data-event": events[0]!.event.name })
        .children(
          h.line.attrs(upright(place)),
          h.circle.attrs({ cx: at(place), cy: "0%", r: events.length > 1 ? "7" : "3.5" }),
          events.length > 1 &&
            h.svgText.attrs({ x: at(place), y: "0%", dy: "0.33em", "text-anchor": "middle" }).children(String(events.length))
        )
    )
  )

/** The part that a drag has marked so far. Draw it over the marks. */
export const marked = <M>(h: Html.H<M>, marked: Marked) =>
  h.rect.key("marked").class("ec-marked").attrs(over(marked))

/** A line at a place that is read in another chart, where this one has no row. */
export const place = <M>(h: Html.H<M>, across: number) =>
  h.line.key("place").class("ec-cursor").attrs(upright(across))

/** A line at the row that is read, and a point on each line. Draw it over the marks. */
export const cursor = <M>(h: Html.H<M>, reading: Reading) =>
  h.g.key("cursor").children(
    // Dots do not stand over each other, so there is nothing to line up.
    reading.band === undefined && reading.items.some(({ series }) => series.kind !== "dot") &&
      h.line.class("ec-cursor").attrs(upright(reading.place)),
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
export const yAxis = <M>(h: Html.H<M>, { yTicks }: Pick<Scene, "yTicks">) => {
  const longest = yTicks.reduce((most, { text }) => Math.max(most, widthOf(text)), 1)
  return h.svg.key("y").class("ec-axis").attrs({
    width: `${Math.ceil((longest + 3) / 1.2) / 10}em`,
    height: "100%",
    overflow: "visible",
    "aria-hidden": "true"
  }).children(
    yTicks.map(({ place, text, value }) =>
      h.svgText.key(String(value)).class("ec-tick").attrs({ x: "100%", y: at(place), dy: "0.32em", "text-anchor": "end" })
        .children(text)
    )
  )
}

/** The words of the x scale, in an element of its own under the plot. */
export const xAxis = <M>(h: Html.H<M>, { xTicks }: Pick<Scene, "xTicks">) =>
  h.svg.key("x").class("ec-axis").attrs({ width: "100%", height: "1.5em", overflow: "visible", "aria-hidden": "true" })
    .children(
      xTicks.map(({ anchor, place, text, value }) =>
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
      : series.kind === "dot"
      ? h.circle.class("ec-dots").attrs({ cx: "7", cy: "5", r: "3.5", fill: "currentColor" })
      : h.path.class("ec-line").attrs({
        d: "M1 5H13",
        fill: "none",
        stroke: "currentColor",
        "stroke-linecap": "round",
        "data-estimate": isEstimate ? "" : undefined
      })
  )

/** Whether a chart needs its names. With only one, the title of the chart says it. */
export const hasLegend = ({ all }: Chart): boolean =>
  all.length > 1 || all.some(({ estimated, estimateName }) => estimated !== undefined && estimateName !== undefined)

/** What the legend is told about: the name under the pointer, and a press on one. */
export interface LegendHandlers<M> {
  /** `isMore` is a press with Control, Command or Shift, or on a name that is one of many to choose from. */
  readonly onPress: (name: string, isMore: boolean) => M
  readonly onPoint: (name: string | null) => M
}

/** The names of the marks and of their estimates. With more than one mark, the name of each is a button. */
export const legend = <M>(h: Html.H<M>, chart: Chart, hidden: ReadonlyArray<string>, { onPoint, onPress }: LegendHandlers<M>) =>
  h.ul.key("legend").class("ec-legend").children(
    entriesOf(chart, hidden).map(({ isEstimate, key, name, series }) =>
      h.li.key(key).children(
        isEstimate || chart.all.length === 1 ? [sample(h, series, isEstimate), name] : h.button.class("ec-entry")
          .attrs({ type: "button", "aria-pressed": hidden.includes(name) ? "false" : "true" })
          .on("click", ({ ctrl, meta, shift }) => onPress(name, ctrl || meta || shift))
          // A finger does not point at a name before it presses it.
          .on("pointerenter", ({ pointerType }) => (pointerType === "touch" ? undefined : onPoint(name)))
          .on("pointerleave", onPoint(null))
          .on("focus", onPoint(name))
          .on("blur", onPoint(null))
          .children(sample(h, series), name)
      )
    )
  )

/** What the chart says about a row: its time or name, then the value and the name of each mark, then what happened. */
export const readout = <M>(h: Html.H<M>, { events, items, text }: Reading, near?: Series) => [
  h.p.key("row").class("ec-row").children(text),
  ...items.map(({ isEstimate, isMissing, name, series, text }) =>
    h.p.key(series.name).class("ec-item")
      .attrs({ "data-missing": isMissing ? "" : undefined, "data-near": near?.name === series.name ? "" : undefined })
      .children(h.lazy(sample, series, isEstimate), h.b(text), h.span(name))
  ),
  ...events.map(({ name }, i) => h.p.key(`event ${i}`).class("ec-happened").children(name))
]

/** The limits, the periods and the events of a chart as a list, for those who would rather read it, or cannot see the chart. */
export const notes = <M>(h: Html.H<M>, chart: Chart) =>
  h.ul.class("ec-notes").children(
    ...chart.rules.map(({ name, text, y }) => h.li.key(`rule ${name}`).children(`${name}: ${text ?? chart.valueText(y)}`)),
    ...chart.periods.map(({ from, period: { name }, to }, i) => h.li.key(`period ${i}`).children(`${name}: ${chart.rangeText(from, to)}`)),
    ...chart.events.map(({ at, event: { name } }, i) => h.li.key(`event ${i}`).children(`${name}: ${chart.xText(at)}`))
  )

/** A table with a column for each mark. */
const columns = <M>(
  h: Html.H<M>,
  { series }: Chart,
  label: string,
  rows: ReadonlyArray<string>,
  cell: (series: Series, row: number, column: number) => string
) =>
  h.table.class("ec-table").children(
    h.caption(label),
    h.thead(h.tr.children(h.td(), ...series.map(({ name }) => h.th.key(name).attr("scope", "col").children(name)))),
    h.tbody.children(
      rows.map((row, i) =>
        h.tr.key(String(i)).children(h.th.attr("scope", "row").children(row), ...series.map((each, k) => h.td.key(each.name).children(cell(each, i, k))))
      )
    )
  )

/** Every row as a table, for those who would rather read it, or cannot see the chart. */
export const table = <M>(h: Html.H<M>, chart: Chart, label: string) =>
  columns(h, chart, label, Array.from(chart.xs, (_, position) => chart.textAt(position)), ({ absent, estimated, estimateName, textAt }, position) =>
    (absent?.[position] === 1 ? "" : textAt(position)) +
    // Nobody hears a dash, so the words say what is an estimate.
    (estimated?.[position] === 1 && estimateName !== undefined ? ` (${estimateName})` : ""))

/** The words of a summary. */
export interface SummaryWords {
  readonly first: string
  readonly last: string
  readonly lowest: string
  readonly highest: string
}

/** The first, last, lowest and highest value of each mark, and where they are. For a chart with too many rows for a table. */
export const summary = <M>(h: Html.H<M>, chart: Chart, label: string, words: SummaryWords) => {
  const found = chart.series.map(({ values }) => {
    let at: [first: number, last: number, lowest: number, highest: number] | undefined
    values.forEach((value, i) => {
      if (value !== value) return
      at ??= [i, i, i, i]
      at[1] = i
      if (value < values[at[2]]!) at[2] = i
      if (value > values[at[3]]!) at[3] = i
    })
    return at
  })
  return columns(h, chart, label, [words.first, words.last, words.lowest, words.highest], (series, i, k) => {
    const at = found[k]?.[i]
    return at === undefined ? chart.missing : `${series.textAt(at)}, ${chart.textAt(at)}`
  })
}
