/**
 * Draws a scene. Every function takes `h` first and gives back plain elements, so you can use one and leave out another.
 *
 * Put `periods`, `grid`, `band`, `marks`, `rules`, `events` and `cursor`, in this order, in one `<svg>` that is as large as the plot,
 * with a width and a height of 100%. `yAxis` and `xAxis` are elements of their own beside it. They have no colours of their own:
 * `effect-charts/charts.css` gives them, or your own CSS does, by the classes below.
 *
 * Any of these classes can be changed in your CSS. Whatever is in a layer goes after it, so the class alone is enough, with nothing to
 * outweigh: `.ec-grid { display: none }`. For one mark: `[data-mark="Cash"] .ec-line { stroke-width: 4 }`.
 *
 * | In the plot | What it is |
 * | --- | --- |
 * | `ec-mark` | One mark, by its name in `data-mark`. Its CSS `color` is the colour of the mark. `data-tone` is its number in the theme, or what it means, `data-round` how many times the colours were used before, and `data-faded` says that another one is lit |
 * | `ec-line`, `ec-area`, `ec-bars`, `ec-range`, `ec-points`, `ec-dots` | The parts of a mark: a line, the colour under it, bars, the space of a band, values that stand alone, and the dots of a mark that has only those. `data-own` is an area with a strength of its own, `data-estimate` is a part that is not settled, `data-stack` a part of a stack, `data-dash` a line to compare with, `data-width` one with a width of its own, and `data-dense` one with more points than there is room for |
 * | `ec-marks`, `ec-missing`, `ec-hatching` | All of the marks, the field where a value is missing, and the lines in it |
 * | `ec-grid`, `ec-zero`, `ec-column` | The lines of the scale, the one at zero, and the ones from top to foot |
 * | `ec-cursor`, `ec-band`, `ec-dot`, `ec-cell` | What is read: a line, the room of a bar, a point on each mark, and a cell of a heatmap |
 * | `ec-rule`, `ec-period`, `ec-event`, `ec-note` | A limit, a period and something that happened, by their names in `data-rule`, `data-period` and `data-event`, and the words beside them. Their CSS `color` is their colour |
 * | `ec-paint`, `ec-label`, `ec-point`, `ec-halo` | What a paint has over the marks, the words of a value, points, and what keeps them free of the line. `data-hollow` is a point with nothing in it |
 * | `ec-marked`, `ec-part` | The part that a drag has marked so far, and its words |
 * | `ec-over`, `ec-beside`, `ec-centred` | The drawing of what follows the pointer, and what stands beside a place or over it, to the side in `data-side` |
 *
 * | Around the plot | What it is |
 * | --- | --- |
 * | `ec-figure`, `ec-fills` | The whole chart, and one that is as high as the element around it. `data-legend` says where the names stand, when that is not over it |
 * | `ec-frame`, `ec-plot` | The plot with its scales, and the plot. `data-y` says at which side the scale of y is. `data-zoom` is one that can be zoomed, `data-here` one that is read. `data-high` and `data-edge` say where its box has no room |
 * | `ec-follow` | An element that nobody sees, which hears the pointer for the plot that it stands in |
 * | `ec-axis`, `ec-y`, `ec-x` | The words of a scale: any, the one at the side, and the one under the plot |
 * | `ec-words`, `ec-tick`, `ec-under`, `ec-notch`, `ec-unit` | In it: all words, one of them, the day or the year under it, the small lines, and what the numbers are |
 * | `ec-legend`, `ec-entry`, `ec-sample`, `ec-told` | The names, one that can be pressed, the sample beside it, and what a press has changed, for a screen reader |
 * | `ec-reading`, `ec-row`, `ec-items`, `ec-item`, `ec-total`, `ec-happened` | The box of what is read: its row, the marks and one of them, their sum, and what happened. `data-near` is the mark that the pointer is on, and `data-missing` a value that nobody knows |
 * | `ec-chip`, `ec-value` | The small box on a chart that is read together with another one, and a value in it |
 * | `ec-reset` | The button that shows all. `data-linked` is one in a group |
 * | `ec-details`, `ec-scroll`, `ec-table`, `ec-notes` | The rows as a table, what it scrolls in, and the list of limits and events under it |
 * | `ec-empty`, `ec-nothing` | The words where there is nothing to show |
 *
 * | Other charts | What it is |
 * | --- | --- |
 * | `ec-ramp`, `ec-unknown`, `ec-nought`, `ec-name` | The colours of a heatmap and what they are, a value that nobody knows, the one for zero, and the name of a row in its box. `data-step` is how strong a colour is, from 1, and under zero from -1 |
 * | `ec-pie`, `ec-round`, `ec-slice`, `ec-amount`, `ec-names` | A pie, its drawing, one part by its name in `data-share`, the amount in the hole, and the table beside it |
 * | `ec-ranking`, `ec-narrows`, `ec-open` | A ranking, what it is laid out in, and a name that can be pressed |
 * | `ec-spark` | A small chart beside a number |
 */
import type { Html } from "effect/ui/html"
import type * as View from "effect/ui/View"
import type { Chart, Series } from "./Chart.ts"
import { entriesOf } from "./internal/labels.ts"
import { colored, dashOf, hasEdge, hatchingOpacity, sampleDashOf, sampleStrengthOf, strengthOf, thicknessOf } from "./internal/style.ts"
import { numberText, widthOf } from "./Scale.ts"
import type { Item, Layer, Marked, Reading, Scene } from "./Scene.ts"
import { highest, latestIn, limitText } from "./Scene.ts"
import type { Grid, GridScene } from "./Grid.ts"
import { hasMissing, rampOf } from "./Grid.ts"
import type { Share, Shares } from "./Shares.ts"
import { inHole } from "./internal/slices.ts"
import type { Words } from "./Words.ts"

const at = (place: number): string => `${place}%`

/** What a part gives back, as a list. */
export const listOf = <M = never>(drawn: View.Input<M> | ReadonlyArray<View.Input<M>>): ReadonlyArray<View.Input<M>> => [drawn].flat() as ReadonlyArray<View.Input<M>>

// Lines and fields go from one side of the plot to the other.
const upright = (place: number) => ({ x1: at(place), x2: at(place), y1: "0%", y2: "100%" })
const level = (place: number) => ({ x1: "0%", x2: "100%", y1: at(place), y2: at(place) })
const over = ({ from, width }: { readonly from: number; readonly width: number }) => ({ x: at(from), width: at(width), y: "0%", height: "100%" })

/** The colour of a mark: the next one of the theme, or its own. */
export const colorOf = ({ color, round, tone }: Series) => colored(color, color === undefined ? tone : undefined, round)

const flag = (is: boolean) => (is ? "" : undefined)

// A path is drawn for the size of the scene and stretched to the size of the plot. Its lines keep their thickness.
const pen = { fill: "none", stroke: "currentColor", "vector-effect": "non-scaling-stroke" }

/** The style sheet has a thickness for all lines, and one with a width of its own keeps it. */
const widthAttributes = (series: Series, isDense: boolean) => ({ "stroke-width": String(thicknessOf(series, isDense)), "data-width": flag(series.width !== undefined) })

const layer = <M>(h: Html.H<M>, scene: Scene, drawn: Layer, isFaded: boolean) => {
  const { area, estimate, isDense, line, points, series } = drawn
  const isBar = series.kind === "bar"
  const fill = isBar ? "ec-bars" : series.kind === "band" ? "ec-range" : "ec-area"
  const dots = series.dots === undefined ? "ec-points" : "ec-dots"
  const part = (name: string, d: string, isEstimate: boolean) => {
    return d !== "" &&
      h.path.key(`${name} ${isEstimate}`).class(name).attrs({
        ...(name === fill
          ? { fill: "currentColor", "fill-opacity": String(strengthOf(series, isEstimate)), ...(hasEdge(series, isEstimate) && { stroke: "currentColor", "vector-effect": "non-scaling-stroke" }) }
          : {
            ...pen,
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
            ...(name === "ec-line"
              ? { ...widthAttributes(series, isDense), "stroke-dasharray": dashOf(series, isEstimate), "data-dash": flag(series.dash !== false), "data-dense": flag(isDense) }
              : { "stroke-width": String(series.dots?.sizeOf(isEstimate, isDense) ?? 6) })
          }),
        "data-estimate": flag(isEstimate),
        "data-stack": flag(series.stack !== undefined),
        "data-own": flag(series.strength !== undefined),
        d
      })
  }
  const usual = [part(fill, area, false), part(fill, estimate.area, true), part("ec-line", line, false), part("ec-line", estimate.line, true), part(dots, points, false), part(dots, estimate.points, true)]
  // Each paint gets what the one before it made.
  const all = series.paint.reduce<ReadonlyArray<View.Input<never>>>((all, { mark }) => mark?.(h as never, all, drawn, scene) ?? all, usual as never)
  return h.g.key(keyOf(series)).class("ec-mark").attrs({ ...colorOf(series), "data-mark": series.name, "data-faded": flag(isFaded) }).children(all as never)
}

/** A mark with colours for its rows is drawn once for each of them. */
const keyOf = ({ color, name }: Series): string => (color === undefined ? name : `${name} ${color}`)

/** What the paints of marks have over them, such as the words of values. It is not stretched, so draw it beside `marks` and not in it. */
export const painted = <M>(h: Html.H<M>, scene: Scene) =>
  h.g.key("painted").children(
    scene.layers.flatMap((each) =>
      each.series.paint.flatMap(({ over }, i) =>
        over === undefined ? [] : [h.g.key(`${keyOf(each.series)} ${i}`).class("ec-paint").attrs({ ...colorOf(each.series), "data-mark": each.series.name }).children(over(h as never, each, scene) as never)]
      )
    )
  )

/** Whether some mark has a paint that stands over the marks. */
export const isPainted = ({ series }: Chart): boolean => series.some(({ paint }) => paint.some(({ over }) => over !== undefined))

/** The field of each value that nobody knows, and the lines in it. */
export const missing = <M>(h: Html.H<M>, { hatching, outline }: Pick<Scene["missing"], "hatching" | "outline">) => [
  outline !== "" && h.path.key("missing").class("ec-missing").attrs({ fill: "currentColor", "fill-opacity": "0.05", d: outline }),
  hatching !== "" && h.path.key("hatching").class("ec-hatching").attrs({ ...pen, "stroke-opacity": String(hatchingOpacity), d: hatching })
]

/** The marks, and where values are missing. The others fade when one of them is `lit`. */
export const marks = <M>(h: Html.H<M>, scene: Scene, lit?: string) =>
  h.svg.key("marks").class("ec-marks").attrs({
    viewBox: `0 0 ${scene.width} ${scene.height}`,
    preserveAspectRatio: "none",
    width: "100%",
    height: "100%",
    overflow: scene.isCut ? "hidden" : "visible"
  }).children(...missing(h, scene.missing), ...scene.layers.map((each) => layer(h, scene, each, lit !== undefined && each.series.name !== lit)))

/** A line across the plot for each tick of the y scale, and a stronger one at zero. */
export const grid = <M>(h: Html.H<M>, scene: Scene) =>
  h.g.key("grid").attrs({ stroke: "currentColor", "stroke-opacity": "0.12" }).children(
    scene.yTicks.map(({ place, value }) =>
      h.line.key(String(value)).class(value === 0 ? "ec-zero" : "ec-grid").attrs({ ...level(place), "stroke-opacity": value === 0 ? "0.5" : undefined })
    )
  )

/** A line from the top to the foot for each tick of the x scale, for a chart where the time of something has to be found. */
export const columns = <M>(h: Html.H<M>, scene: Scene) =>
  h.g.key("columns").attrs({ stroke: "currentColor", "stroke-opacity": "0.12" }).children(
    scene.xTicks.map(({ place, value }) => h.line.key(String(value)).class("ec-grid ec-column").attrs(upright(place)))
  )

/** The room of the row that is read, for a chart with bars. Draw it under the marks. */
export const band = <M>(h: Html.H<M>, { band }: Reading) =>
  band !== undefined &&
  h.rect.key("band").class("ec-band").attrs({ ...over(band), fill: "currentColor", "fill-opacity": "0.1" })

/** Where something was true for a while. Draw it under the marks. */
export const periods = <M>(h: Html.H<M>, scene: Scene) =>
  h.g.key("periods").children(
    scene.periods.map(({ from, index, period: { color, name }, width }) =>
      h.rect.key(String(index)).class("ec-period").attrs({
        ...colored(color),
        fill: "currentColor",
        "fill-opacity": "0.1",
        "data-period": name,
        // What was over at once can still be seen.
        ...over({ from, width: Math.max(width, 0.3) })
      })
    )
  )

/** Words beside a line in the plot. */
const note = <M>(h: Html.H<M>, place: Readonly<Record<string, string>>, words: string) =>
  h.svgText.class("ec-note").attrs({ ...place, fill: "currentColor", "font-size": "12" }).children(words)

/** A line at each limit, with its name and its value beside it. Draw it over the marks. A limit with a `to` is a field. */
export const rules = <M>(h: Html.H<M>, scene: Scene) =>
  h.g.key("rules").children(
    scene.rules.map(({ isLeft, middle, place, rule: { color, name }, until, words }, i) =>
      h.g.key(String(i)).class("ec-rule").attrs({ ...colored(color), "data-rule": name }).children(
        until === undefined
          ? h.line.attrs({ ...level(place), stroke: "currentColor", "stroke-width": "1.5", "stroke-dasharray": "6 4" })
          : h.rect.attrs({ x: "0%", width: "100%", y: at(Math.min(place, until)), height: at(Math.abs(until - place)), fill: "currentColor", "fill-opacity": "0.12" }),
        middle !== undefined && note(h, { x: isLeft ? "0%" : "100%", y: at(middle), dy: "0.35em", "text-anchor": isLeft ? "start" : "end" }, words)
      )
    )
  )

/**
 * A line where each thing happened, with a mark over the plot, and its name where there is room. A number says how many stand together. They
 * are as far over the plot as their letters are large.
 */
export const events = <M>(h: Html.H<M>, scene: Scene) =>
  h.g.key("events").children(
    scene.events.map(({ events, isLeft, place, words }) =>
      h.g.key(String(events[0]!.at)).class("ec-event").attrs({ ...colored(events[0]!.event.color), "data-event": events[0]!.event.name, "font-size": "12" })
        .children(
          h.line.attrs({ ...upright(place), y1: "-0.65em", stroke: "currentColor", "stroke-opacity": "0.6", "stroke-dasharray": "2 2" }),
          h.circle.attrs({ cx: at(place), cy: "-0.65em", r: events.length > 1 ? "7" : "3.5", fill: "currentColor" }),
          events.length > 1 &&
            h.svgText.attrs({ x: at(place), y: "-0.45em", "text-anchor": "middle", fill: "Canvas", "font-size": "10" }).children(String(events.length)),
          words !== undefined &&
            note(h, { x: at(place), dx: isLeft ? "-8" : "8", y: "-0.3em", "text-anchor": isLeft ? "end" : "start" }, words)
        )
    )
  )

/** The part that a drag has marked so far. Draw it over the marks. */
export const marked = <M>(h: Html.H<M>, marked: Marked) =>
  h.rect.key("marked").class("ec-marked").attrs({ ...over(marked), fill: "currentColor", "fill-opacity": "0.12" })

/** A line at a place that is read in another chart, where this one has no row. */
export const place = <M>(h: Html.H<M>, across: number) =>
  h.line.key("place").class("ec-cursor").attrs({ ...upright(across), stroke: "currentColor", "stroke-opacity": "0.6" })

/** A line at the row that is read, and a point on each line. Draw it over the marks. */
export const cursor = <M>(h: Html.H<M>, reading: Reading) =>
  h.g.key("cursor").children(
    // Dots do not stand over each other, so there is nothing to line up. The room of a very thin bar cannot be seen, so it has a line too.
    (reading.band === undefined || reading.band.width < 1.2) && !reading.items.every(({ series }) => series.kind === "dot") &&
      h.line.class("ec-cursor").attrs({ ...upright(reading.place), stroke: "currentColor", "stroke-opacity": "0.6" }),
    // With very many marks, a point on each would hide them.
    ...highest(reading.items, reading.items.length > 40 ? 8 : 40).map(({ isEstimate, place, series }) =>
      place !== undefined && series.kind !== "bar" && series.kind !== "band" &&
      h.circle.key(series.name).class("ec-dot").attrs({
        ...colorOf(series),
        "data-estimate": isEstimate ? "" : undefined,
        cx: at(reading.place),
        cy: at(place),
        r: "4",
        ...(isEstimate ? { fill: "Canvas", stroke: "currentColor" } : { fill: "currentColor", stroke: "Canvas" }),
        "stroke-width": "2"
      })
    )
  )

// What all the words of a scale have is said once, since a page can have thousands of them.
const words = <M>(h: Html.H<M>, anchor: "start" | "middle" | "end") => h.g.key("words").class("ec-words").attrs({ fill: "currentColor", "font-size": "12", "text-anchor": anchor })

/** The words of the y scale, in an element of its own at the side of the plot, as wide as the longest of them. */
export const yAxis = <M>(h: Html.H<M>, { chart, yTicks }: { readonly chart?: { readonly y: { readonly side?: "left" | "right" } }; readonly yTicks: Scene["yTicks"] }) => {
  const isRight = chart?.y.side === "right"
  const longest = yTicks.reduce((most, { text }) => Math.max(most, widthOf(text)), 1)
  return h.svg.key("y").class("ec-axis ec-y").attrs({
    width: `${Math.ceil((longest + 3) / 1.2) / 10}em`,
    height: "100%",
    overflow: "visible",
    "aria-hidden": "true"
  }).children(
    words(h, isRight ? "start" : "end").children(yTicks.map(({ place, text, value }) => h.svgText.key(String(value)).class("ec-tick").attrs({ x: isRight ? "0%" : "100%", y: at(place), dy: "0.32em" }).children(text)))
  )
}

/** The words of the x scale, in an element of its own under the plot. A chart over time has a second line, for days and years. */
export const xAxis = <M>(h: Html.H<M>, { chart, xTicks }: { readonly chart?: Pick<Chart, "kind">; readonly xTicks: Scene["xTicks"] }) =>
  h.svg.key("x").class("ec-axis ec-x").attrs({ width: "100%", height: chart?.kind === "time" ? "2.75em" : "1.6em", overflow: "visible", "aria-hidden": "true" })
    .children(
      // One path for all of them, stretched over the width of the plot, since a page can have thousands.
      h.svg.key("notches").attrs({ viewBox: "0 0 100 4", preserveAspectRatio: "none", width: "100%", height: "4", overflow: "visible" }).children(
        h.path.class("ec-notch").attrs({ d: xTicks.map(({ place }) => `M${place} 0v4`).join(""), stroke: "currentColor", "stroke-opacity": "0.6", "vector-effect": "non-scaling-stroke" })
      ),
      words(h, "middle").children(xTicks.flatMap(({ middle, text, under, value }) => [
        h.svgText.key(String(value)).class("ec-tick").attrs({ x: at(middle), y: "1.35em" }).children(text),
        under !== "" && h.svgText.key(`under ${value}`).class("ec-tick ec-under").attrs({ x: at(middle), y: "2.55em" }).children(under)
      ]))
    )

/** Whether a mark is a field of colour, and not a line. */
const isField = ({ kind, stack }: Series): boolean => kind === "bar" || kind === "band" || stack !== undefined

/** A small sample of how a mark is drawn, to stand beside its name. */
export const sample = <M>(h: Html.H<M>, series: Series, isEstimate = false) =>
  h.svg.class("ec-sample").attrs({
    ...colorOf(series),
    width: isField(series) ? "10" : "14",
    height: "10",
    "aria-hidden": "true"
  }).children(
    isField(series)
      ? h.rect.class(series.kind === "band" ? "ec-range" : "ec-bars").attrs({
        x: "0.5",
        y: "0.5",
        width: "9",
        height: "9",
        rx: "2",
        fill: "currentColor",
        "fill-opacity": String(sampleStrengthOf(series, isEstimate)),
        // Its edge says that it is the same colour, where the field is faint.
        stroke: "currentColor"
      })
      : series.dots?.sample(h, isEstimate) ?? h.path.class("ec-line").attrs({
        d: "M1 5H13",
        fill: "none",
        stroke: "currentColor",
        ...widthAttributes(series, false),
        "stroke-linecap": "round",
        "stroke-dasharray": sampleDashOf(series, isEstimate)
      })
  )

/** Whether a chart needs its names. With only one, the title of the chart says it. */
export const hasLegend = (chart: Chart, hasValues = false): boolean =>
  hasValues || entriesOf(chart, []).length > 1

/** What a legend shows, and what it tells: the name under the pointer, and a press on one. */
export interface LegendOf<M> {
  readonly chart: Chart
  /** The names that a person has hidden. */
  readonly hidden: ReadonlyArray<string>
  /** Whether the last value of each mark stands beside its name. */
  readonly values?: boolean
  /** `isMore` is a press with Control, Command or Shift, or on a name that is one of many to choose from. */
  readonly onPress: (name: string, isMore: boolean) => M
  readonly onPoint: (name: string | null) => M
}

/** The value of a mark at the latest row of its chart, so that all of them are from one time. A mark that has stopped has none there. */
const latest = (chart: Chart, { absent, textAt, values }: Series): string => {
  let i = latestIn(chart, [0, chart.length]) ?? -1
  while (i >= 0 && absent?.[i] === 1) i--
  return i < 0 || values[i] !== values[i] ? "–" : textAt(i)
}

/**
 * The names of the marks and of their estimates. With more than one mark, the name of each is a button.
 */
export const legend = <M>(h: Html.H<M>, { chart, hidden, onPoint, onPress, values: hasValues = false }: LegendOf<M>) =>
  h.ul.key("legend").class("ec-legend").children(
    entriesOf(chart, hidden).map(({ isEstimate, key, name, series }) =>
      h.li.key(key).children(
        isEstimate || chart.all.length === 1 ? [sample(h, series, isEstimate), name, hasValues && !isEstimate && h.b(latest(chart, series))] : h.button.class("ec-entry")
          .attrs({ type: "button", "aria-pressed": hidden.includes(name) ? "false" : "true" })
          .on("click", ({ ctrl, meta, shift }) => onPress(name, ctrl || meta || shift))
          // A finger does not point at a name before it presses it.
          .on("pointerenter", ({ pointerType }) => (pointerType === "touch" ? undefined : onPoint(name)))
          .on("pointerleave", onPoint(null))
          .on("focus", onPoint(name))
          .on("blur", onPoint(null))
          .children(sample(h, series), h.span(name), hasValues && h.b(latest(chart, series)))
      )
    )
  )

/** The items to list: as they stand on each other in a stack, from the top, and the highest first when there are more than fit. */
const listed = (items: ReadonlyArray<Item>, near: Series | undefined, most: number): ReadonlyArray<Item> =>
  items.length <= most && items.every(({ series }) => series.stack !== undefined)
    ? items.reduce<ReadonlyArray<Item>>((all, item) => (item.value! < 0 ? [...all, item] : [item, ...all]), [])
    : highest(items, most, near)

/**
 * What the chart says about a row: its time or name, then the name and the value of each mark, then what happened. Of very many
 * marks it says the highest, and the one that the pointer is on.
 */
export const readout = <M>(h: Html.H<M>, { events, items, periods, text, total }: Reading, words: Words, near?: Series, most = 8) => {
  const shown = listed(items, near, most)
  return [
    h.p.key("row").class("ec-row").children(text),
    h.div.key("items").class("ec-items").children(
      ...shown.map(({ isEstimate, isMissing, name, series, text }) =>
        h.p.key(series.name).class("ec-item")
          .attrs({ "data-missing": flag(isMissing), "data-near": flag(near?.name === series.name) })
          .children(h.lazy(sample, series, isEstimate), h.span(name), h.b(text))
      )
    ),
    total !== undefined && h.p.key("total").class("ec-total").children(h.span(words.total), h.b(total.text)),
    shown.length < items.length && h.p.key("more").class("ec-row").children(words.more(items.length - shown.length)),
    ...[...periods, ...events].map(({ name }, i) => h.p.key(`happened ${i}`).class("ec-happened").children(name))
  ]
}

/** Only the values of a row, for a chart that is read together with another one, where the names and the time stand already. */
export const brief = <M>(h: Html.H<M>, { items, place }: Reading, width: number) => {
  // As many as fit on one line, on the side with more room.
  const each = items.reduce((most, { text }) => Math.max(most, widthOf(text)), 0) * 1.1 + 28
  const room = (Math.max(place, 100 - place) * width) / 100
  // One more has to have room for how many there are besides.
  const fit = Math.floor(room / each)
  const most = Math.max(1, Math.min(4, fit >= items.length ? fit : Math.floor((room - 24) / each)))
  const shown = listed(items, undefined, most)
  return [
    ...shown.map(({ isEstimate, isMissing, series, text }) =>
      h.span.key(series.name).class("ec-value").attr("data-missing", flag(isMissing)).children(h.lazy(sample, series, isEstimate), text)
    ),
    shown.length < items.length && h.span.key("more").class("ec-value").attr("data-missing", "").children(`+${items.length - shown.length}`)
  ]
}

/** An image with nothing in it, as wide as a part of the plot. So what stands after it needs no style to be at its place. */
const spacer = <M>(h: Html.H<M>, width: number) => h.svg.attrs({ width: at(Math.min(100, Math.max(0, width))), height: "1" })

/**
 * Puts something beside a place in the plot, given in percent from the left, on the side with more room. It needs
 * `effect-charts/layout.css`, or the rules of `ec-beside` in your own.
 */
export const beside = <M, C>(h: Html.H<M>, place: number, child: C) =>
  h.div.key("beside").class("ec-beside").attrs({ "aria-hidden": "true", "data-side": place > 50 ? "left" : "right" })
    .children(spacer(h, place > 50 ? 100 - place : place), child as never)

/** Puts something over a place in the plot, with its middle there. */
export const centred = <M, C>(h: Html.H<M>, place: number, child: C) =>
  h.div.key("beside").class("ec-beside ec-centred").attrs({ "aria-hidden": "true", "data-side": place > 50 ? "right" : "left" })
    .children(spacer(h, Math.abs(2 * place - 100)), child as never)

/** The limits, the periods and the events of a chart as a list, for those who would rather read it, or cannot see the chart. */
export const notes = <M>(h: Html.H<M>, chart: Chart) =>
  h.ul.class("ec-notes").children(
    [
      ...chart.rules.map((rule) => [rule.name, limitText(chart, rule)] as const),
      ...chart.periods.map(({ from, period: { name }, to }) => [name, chart.rangeText(from, to)] as const),
      ...chart.events.map(({ at, event: { name } }) => [name, chart.xText(at)] as const)
      // One that is named "Limit 1%" says its value already.
    ].map(([name, text], i) => h.li.key(String(i)).children(name.includes(text) ? name : `${name}: ${text}`))
  )

/** A table with a column for each mark. */
const tableOf = <M>(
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

/** The value of a row. Nobody hears a dash, so the words say what is an estimate. */
const toldAt = ({ absent, estimated, estimateName, textAt }: Series, position: number): string =>
  (absent?.[position] === 1 ? "" : textAt(position)) + (estimated?.[position] === 1 && estimateName !== undefined ? ` (${estimateName})` : "")

/** Every row as a table, for those who would rather read it, or cannot see the chart. */
export const table = <M>(h: Html.H<M>, chart: Chart, label: string) =>
  tableOf(h, chart, label, Array.from(chart.xs, (_, position) => chart.textAt(position)), toldAt)

/** The first, last, lowest and highest value of each mark, where they are, and how many nobody knows. For a chart with too many rows for a table. */
export const summary = <M>(h: Html.H<M>, chart: Chart, label: string) => {
  const { words } = chart
  const found = chart.series.map(({ kind, low, values }) => {
    // The lowest of a range is where its lower end is.
    const lows = kind === "band" ? low : values
    let at: [first: number, last: number, lowest: number, highest: number] | undefined
    values.forEach((value, i) => {
      if (value !== value) return
      at ??= [i, i, i, i]
      at[1] = i
      if (lows[i]! < lows[at[2]]!) at[2] = i
      if (value > values[at[3]]!) at[3] = i
    })
    return at
  })
  const isWhole = chart.series.every(({ unknown }) => unknown === 0)
  return tableOf(h, chart, label, [words.first, words.last, words.lowest, words.highest, ...(isWhole ? [] : [words.missing])], (series, i, k) => {
    if (i === 4) return numberText(chart.locale)(series.unknown)
    const at = found[k]?.[i]
    return at === undefined ? words.missing : `${toldAt(series, at)}, ${chart.textAt(at)}`
  })
}

/** A table with more rows than this helps nobody, and is slow to open. The chart then has a short one of what matters. */
const mostRows = 500

/** The rows as a table that can be opened, for those who would rather read it. */
export const details = <M>(h: Html.H<M>, { chart, isOpen, label, onOpen }: { readonly chart: Chart; readonly label: string; readonly isOpen: boolean; readonly onOpen: (isOpen: boolean) => M }) =>
  h.details.class("ec-details").on("toggle", ({ open }) => onOpen(open)).children(
    h.summary(chart.words.table),
    // It scrolls, so the keys have to get to it.
    isOpen && h.div.class("ec-scroll").attrs({ tabindex: "0", role: "region", "aria-label": label }).children(
      h.lazy(chart.length <= mostRows ? table : summary, chart, label),
      chart.rules.length + chart.periods.length + chart.events.length > 0 && h.lazy(chart.notes!.list, chart)
    )
  )

// What stands in a pie and beside it. `Pie` has these by itself.

/** What a pie reads: a part, or the whole. */
export interface PieRead {
  readonly name: string
  readonly text: string
  /** The part, or `undefined` for the whole. */
  readonly share: Share | undefined
  /** How much of the pie the hole is, from 0 to 1. */
  readonly hole: number
}

/** The colour of a share: the next one of the theme, or its own. */
export const shareColor = ({ color, tone }: Pick<Share, "color" | "tone">) => colored(color, color === undefined ? tone : undefined)

/** What is read, in the hole of a ring. It is as large as there is room for. */
export const middle = <M>(h: Html.H<M>, { hole, name, text }: PieRead) => {
  const inside = inHole(hole, text, name)
  return [
    h.svgText.key("amount").class("ec-amount").attrs({ x: "50%", y: "50%", dy: "0.1em", "text-anchor": "middle", "font-size": String(inside.size) }).children(text),
    h.svgText.key("name").class("ec-tick").attrs({ x: "50%", y: "50%", dy: "1.6em", "text-anchor": "middle", "font-size": "12" }).children(inside.name)
  ]
}

/** The sample of a colour beside the name of a share. */
export type ShareSample = (h: Html.H<never>, share: Share) => View.Input<never>

export const shareSample = <M>(h: Html.H<M>, share: Share) =>
  h.svg.class("ec-sample").attrs({ ...shareColor(share), width: "10", height: "10", "aria-hidden": "true" })
    .children(h.rect.attrs({ width: "10", height: "10", rx: "2.5", fill: "currentColor" }))

/** What the names beside a pie get, and what they tell. */
export interface Named<M> {
  readonly shares: Shares
  readonly label: string
  /** The name that is read, or `null`. */
  readonly read: string | null
  readonly sample?: ShareSample | undefined
  /** A name is pointed at, or none. */
  readonly onPoint: (name: string | null) => M
}

/** The names, the amounts and the parts of a pie as a table. Pointing at one reads it. */
export const names = <M>(h: Html.H<M>, { label, onPoint, read, sample, shares }: Named<M>) =>
  h.table.class("ec-table ec-names").children(
    h.caption(label),
    h.tbody.children(
      shares.all.map((share) =>
        h.tr.key(share.name).attrs({ "data-near": flag(read === share.name) })
          // A finger has left as soon as it is lifted, so what it read stays until it taps the same name again.
          .on("pointerenter", ({ pointerType }) => onPoint(pointerType === "touch" && read === share.name ? null : share.name))
          .on("pointerleave", ({ pointerType }) => (pointerType === "touch" ? undefined : onPoint(null)))
          .children(
            h.th.attr("scope", "row").children(sample?.(h as unknown as Html.H<never>, share) as View.Input<M>, share.name),
            h.td(share.text),
            h.td(share.partText)
          )
      )
    )
  )

// What stands in a heatmap. `Heatmap` has these by itself, and the scales of a chart.

/** The colour of a step of a grid: 1 is the faintest above zero, and -1 the one below. */
export const stepColor = (grid: Grid, step: number) => {
  const { color, strength } = grid.toneOf(step)
  return { ...colored(color, color === undefined ? (step < 0 ? 2 : 1) : undefined), "data-step": String(step), fill: "currentColor", "fill-opacity": strength }
}

/** The cells, as one path for each step of colour, and the ones that nobody knows. */
export const cells = <M>(h: Html.H<M>, { grid, layers, missing: unknown, scene: { height, width } }: GridScene) =>
  h.svg.key("cells").attrs({ viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: "none", width: "100%", height: "100%" })
    .children(
      ...missing(h, unknown),
      ...layers.map(({ d, step }) => h.path.key(String(step)).attrs({ ...stepColor(grid, step), d }))
    )

/** What the colours mean, from the lowest value to the highest. */
export const ramp = <M>(h: Html.H<M>, grid: Grid) => {
  const all = rampOf(grid)
  return h.p.class("ec-ramp").children(
    grid.name,
    h.span(grid.chart.valueText(grid.low)),
    h.svg.attrs({ width: String(all.length * 8), height: "10", "aria-hidden": "true" }).children(
      all.map((step, i) =>
        // Zero is an empty cell here too, with an edge so that it can be seen.
        step === 0
          ? h.rect.key("0").class("ec-nought").attrs({ x: String(i * 8 + 0.5), y: "0.5", width: "7", height: "9", fill: "none", stroke: "currentColor", "stroke-opacity": "0.4" })
          : h.rect.key(String(step)).attrs({ ...stepColor(grid, step), x: String(i * 8), width: "8", height: "10" })
      )
    ),
    h.span(grid.chart.valueText(grid.high)),
    hasMissing(grid) &&
      h.span.key("missing").class("ec-unknown").children(
        h.svg.attrs({ width: "10", height: "10", "aria-hidden": "true" }).children(...missing(h, { outline: "M0 0h10v10h-10Z", hatching: "M0 10L10 0" })),
        grid.chart.words.missing
      )
  )
}

/** Where the cell stands that is read, in percent of the plot. In a group, it is a whole column when another chart is read. */
export interface Cell {
  readonly from: number
  readonly width: number
  readonly top: number
  readonly height: number
}

/** A line around the cell that is read. */
export const cell = <M>(h: Html.H<M>, { height, top, ...across }: Cell) =>
  h.rect.key("read").class("ec-cell").attrs({ ...over(across), y: at(top), height: at(height) })

/** What the box says beside a cell: its column, its row, and its value. `name` is what the values are. */
export const cellReadout = <M>(h: Html.H<M>, { events, items, periods, text }: Reading, _: Words, near?: Series, name = "") => {
  const item = items.find(({ series }) => series.name === near?.name)
  return [
    h.p.key("column").class("ec-row").children(text),
    item !== undefined && h.p.key("row").class("ec-row ec-name").children(item.name),
    item !== undefined && h.p.key("value").class("ec-total").attr("data-missing", flag(item.isMissing)).children(h.span(name), h.b(item.text)),
    ...[...periods, ...events].map(({ name }, i) => h.p.key(String(i)).class("ec-happened").children(name))
  ]
}
