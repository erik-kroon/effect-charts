/**
 * Charts as SVG text, for a place with no page: a server, a worker, a message in a chat, a letter. It has every colour and letter
 * size in it, so it needs no style sheet, and a program that turns SVG into PNG can read it.
 *
 * ```ts
 * const image = Svg.chart(chart, { title: "Response time", theme: "dark" })
 * ```
 */
import type { Chart, Series } from "./Chart.ts"
import type { Grid } from "./Grid.ts"
import { sceneOf, steps } from "./Grid.ts"
import { isPlainColor } from "./internal/color.ts"
import { entriesOf } from "./internal/labels.ts"
import { slicesOf, wide } from "./internal/slices.ts"
import { widthOf } from "./Scale.ts"
import * as Scenes from "./Scene.ts"
import type { Share, Shares } from "./Shares.ts"
import type { Drawing } from "./Spec.ts"

export interface Theme {
  readonly surface: string
  readonly ink: string
  readonly quiet: string
  readonly line: string
  /** The colours of the marks, in order. */
  readonly tones: ReadonlyArray<string>
}

export const light: Theme = {
  surface: "#ffffff",
  ink: "#191919",
  quiet: "#666666",
  line: "#e7e7e7",
  tones: ["#257de0", "#de5a1c", "#009a7d", "#b27a00", "#dd5c92", "#008a17", "#6a4ce2", "#e23d3e"]
}

export const dark: Theme = {
  surface: "#191919",
  ink: "#efefef",
  quiet: "#9c9c9c",
  line: "#303030",
  tones: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"]
}

export interface Options {
  /** What stands over the chart, and what a screen reader says. */
  readonly title: string
  readonly width?: number
  readonly height?: number
  readonly theme?: "light" | "dark" | Theme
  readonly font?: string
}

/** Letters that XML does not allow. One of them in a name would break the whole image. */
// oxlint-disable-next-line no-control-regex
const refused = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g

const escaped = (text: string): string =>
  text.replace(refused, "\ufffd").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

type Attributes = Readonly<Record<string, string | number | undefined>>

const tag = (name: string, attributes: Attributes, ...children: ReadonlyArray<string>): string => {
  const all = Object.entries(attributes).flatMap(([name, value]) => (value === undefined ? [] : [` ${name}="${escaped(String(value))}"`])).join("")
  return children.length === 0 ? `<${name}${all}/>` : `<${name}${all}>${children.join("")}</${name}>`
}

const text = (words: string, attributes: Attributes): string => tag("text", attributes, escaped(words))

const pad = 16

interface Sheet {
  readonly theme: Theme
  readonly width: number
  readonly height: number
  /** Where the chart starts, under the title. */
  readonly top: number
}

/** The image around a chart: its size, its ground, its title and its letters. */
const sheet = (options: Options, usual: Scenes.Size, draw: (sheet: Sheet) => string, height?: number): string => {
  const theme = options.theme === "dark" ? dark : options.theme === "light" || options.theme === undefined ? light : options.theme
  const width = options.width ?? usual.width
  const tall = height ?? options.height ?? usual.height
  return tag(
    "svg",
    {
      xmlns: "http://www.w3.org/2000/svg",
      width,
      height: tall,
      viewBox: `0 0 ${width} ${tall}`,
      role: "img",
      "font-family": options.font ?? "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
      "font-size": 12,
      fill: theme.quiet
    },
    tag("title", {}, escaped(options.title)),
    tag("rect", { width, height: tall, fill: theme.surface }),
    text(options.title, { x: pad, y: pad + 13, fill: theme.ink, "font-size": 15, "font-weight": 600 }),
    draw({ theme, width, height: tall, top: pad + 26 })
  )
}

/** The colour of a mark. A variable of a style sheet means nothing here, so the mark then has its colour of the theme. */
const colorOf = ({ color, tone }: Pick<Series | Share, "color" | "tone">, theme: Theme): string =>
  color !== undefined && isPlainColor(color) ? color : theme.tones[tone - 1] ?? theme.quiet

const plain = (color: string | undefined, or: string): string => (color !== undefined && isPlainColor(color) ? color : or)

/** The names of the marks beside a sample, on as many lines as they need. */
const names = (chart: Chart, theme: Theme, width: number, top: number): { readonly drawn: string; readonly height: number } => {
  const entries = entriesOf(chart, chart.hidden).filter(({ isEstimate, name }) => isEstimate || !chart.hidden.includes(name))
  if (entries.length < 2) return { drawn: "", height: 0 }
  let [x, y] = [pad, top + 6]
  const drawn = entries.map(({ isEstimate, name, series }) => {
    const room = 20 + widthOf(name) + 14
    if (x > pad && x + room > width - pad) [x, y] = [pad, y + 18]
    const color = colorOf(series, theme)
    const sample = series.kind === "bar"
      ? tag("rect", { x, y: y - 5, width: 10, height: 10, rx: 2.5, fill: color, "fill-opacity": isEstimate ? 0.4 : undefined })
      : series.kind === "dot"
      ? tag("circle", { cx: x + 5, cy: y, r: 3.5, fill: color })
      : tag("path", { d: `M${x + 1} ${y}h12`, stroke: color, "stroke-width": 2, "stroke-linecap": "round", "stroke-dasharray": isEstimate ? "1 5" : undefined })
    const words = text(name, { x: x + (series.kind === "bar" ? 16 : 20), y: y + 4 })
    x += room
    return sample + words
  }).join("")
  return { drawn, height: y - top + 14 }
}

/** A chart of lines, areas, bars and dots, with its limits, periods and events. */
export const chart = (chart: Chart, options: Options): string =>
  sheet(options, { width: 720, height: 340 }, ({ height, theme, top, width }) => {
    if (chart.isEmpty) return text(chart.missing, { x: width / 2, y: height / 2, "text-anchor": "middle" })
    const legend = names(chart, theme, width, top)
    const start = top + legend.height + 4
    const tall = Math.max(40, height - start - pad - 20)
    // The room beside the plot depends on its words, and they depend only on its height.
    const words = Scenes.make(chart, { width, height: tall }).yTicks
    const left = pad + words.reduce((most, { text }) => Math.max(most, widthOf(text)), 0) + 8
    const scene = Scenes.make(chart, { width: width - left - pad, height: tall })
    const x = (place: number) => Math.round(place * scene.width) / 100
    const y = (place: number) => Math.round(place * scene.height) / 100
    const line = { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }
    const marks = scene.layers.map(({ area, estimate, isDense, line: solid, points, series }) => {
      const color = colorOf(series, theme)
      const isBar = series.kind === "bar"
      const filled = (d: string, opacity: number) => (d === "" ? "" : tag("path", { d, fill: color, "fill-opacity": opacity }))
      const drawn = (d: string, more: Attributes) => (d === "" ? "" : tag("path", { d, stroke: color, ...line, ...more }))
      const dot = series.kind === "dot" ? { "stroke-width": 6, "stroke-opacity": 0.55 } : { "stroke-width": 6 }
      return filled(area, isBar ? 1 : 0.12) + filled(estimate.area, isBar ? 0.4 : 0.05) +
        drawn(solid, { "stroke-width": isDense ? 1.5 : 2 }) + drawn(estimate.line, { "stroke-width": 2, "stroke-dasharray": "1 5" }) +
        drawn(points, dot) + drawn(estimate.points, series.kind === "dot" ? { ...dot, "stroke-opacity": 0.25 } : dot)
    }).join("")
    const plot = [
      ...scene.periods.map(({ from, period, width }) =>
        tag("rect", { x: x(from), width: Math.max(1, x(width)), height: scene.height, fill: plain(period.color, theme.quiet), "fill-opacity": 0.1 })),
      ...scene.yTicks.map(({ place, value }) =>
        tag("path", { d: `M0 ${y(place)}H${scene.width}`, stroke: value === 0 ? theme.quiet : theme.line, "stroke-opacity": value === 0 ? 0.6 : undefined })),
      // An image inside the image cuts what goes outside, with no id that another image on the same page could have too.
      tag(
        scene.isCut ? "svg" : "g",
        scene.isCut ? { width: scene.width, height: scene.height } : {},
        scene.missing.outline === "" ? "" : tag("path", { d: scene.missing.outline, fill: theme.quiet, "fill-opacity": 0.05 }),
        scene.missing.hatching === "" ? "" : tag("path", { d: scene.missing.hatching, stroke: theme.quiet, "stroke-opacity": 0.28 }),
        marks
      ),
      ...scene.rules.map(({ place, rule, text: words }) =>
        tag("path", { d: `M0 ${y(place)}H${scene.width}`, stroke: plain(rule.color, theme.quiet), "stroke-width": 1.5, "stroke-dasharray": "6 4" }) +
        text(`${rule.name} ${words}`.trim(), { x: scene.width, y: y(place) + (place < 8 ? 15 : -5), "text-anchor": "end" })),
      ...scene.events.map(({ events, place }) => {
        const color = plain(events[0]!.event.color, theme.tones[6] ?? theme.quiet)
        return tag("path", { d: `M${x(place)} 0V${scene.height}`, stroke: color, "stroke-opacity": 0.6, "stroke-dasharray": "2 2" }) +
          tag("circle", { cx: x(place), cy: 0, r: 3.5, fill: color })
      }),
      ...scene.yTicks.map(({ place, text: words }) => text(words, { x: -8, y: y(place) + 4, "text-anchor": "end" })),
      ...scene.xTicks.map(({ anchor, place, text: words }) => text(words, { x: x(place), y: scene.height + 18, "text-anchor": anchor }))
    ]
    return legend.drawn + tag("g", { transform: `translate(${Math.round(left)} ${start})` }, ...plot)
  })

/** The parts of a whole, with their names, amounts and shares beside them. */
export const pie = (shares: Shares, options: Options & { readonly hole?: boolean; readonly total?: string }): string => {
  const list = Math.max(200, shares.all.length * 22)
  return sheet(options, { width: 480, height: list + 64 }, ({ height, theme, top, width }) => {
    if (shares.isEmpty) return text("–", { x: width / 2, y: height / 2, "text-anchor": "middle" })
    const size = Math.min(height - top - pad, width * 0.4)
    const slices = slicesOf(shares, options.hole === true ? 0.62 : 0).map(({ d, share }) =>
      tag("path", { d, fill: colorOf(share, theme), stroke: theme.surface, "stroke-width": 1.5 }))
    const middle = options.hole === true
      ? text(shares.totalText, { x: wide / 2, y: wide / 2 + 3, "text-anchor": "middle", fill: theme.ink, "font-size": 24, "font-weight": 600 }) +
        text(options.total ?? "Total", { x: wide / 2, y: wide / 2 + 22, "text-anchor": "middle" })
      : ""
    const left = pad + size + 24
    const from = top + Math.max(0, (size - shares.all.length * 22) / 2) + 15
    const listed = shares.all.map((share, i) =>
      tag("rect", { x: left, y: from + i * 22 - 9, width: 10, height: 10, rx: 2.5, fill: colorOf(share, theme) }) +
      text(cutTo(share.name, width - left - 170), { x: left + 18, y: from + i * 22, fill: theme.ink }) +
      text(share.text, { x: width - pad - 56, y: from + i * 22, "text-anchor": "end", fill: theme.ink }) +
      text(share.partText, { x: width - pad, y: from + i * 22, "text-anchor": "end" }))
    return tag("g", { transform: `translate(${pad} ${top}) scale(${Math.round((size / wide) * 1000) / 1000})` }, ...slices, middle) + listed.join("")
  })
}

/** A name that fits in some pixels. */
const cutTo = (name: string, room: number): string => {
  if (widthOf(name) <= room) return name
  let end = name.length
  while (end > 1 && widthOf(name.slice(0, end)) > room - 12) end--
  return `${name.slice(0, end)}…`
}

/** Named amounts as bars from the left, the largest first. */
export const ranking = ({ all }: Shares, options: Options): string => {
  const most = all.reduce((most, { value }) => Math.max(most, value ?? 0), 0)
  const usual = { width: 560, height: 58 + all.length * 26 }
  return sheet(options, usual, ({ theme, top, width }) => {
    const [name, amount] = [Math.min(width * 0.35, Math.max(...all.map((each) => widthOf(each.name)), 0)), Math.max(...all.map((each) => widthOf(each.text)), 0)]
    const [left, room] = [pad + name + 12, width - 2 * pad - name - amount - 24]
    return all.map((share, i) => {
      const y = top + i * 26 + 14
      return text(cutTo(share.name, name + 1), { x: pad, y, fill: theme.ink }) +
        (share.value === null ? "" : tag("rect", { x: left, y: y - 10, width: Math.max(2, most === 0 ? 0 : Math.round((share.value / most) * room * 10) / 10), height: 12, rx: 3, fill: plain(share.color, share.tone === 0 ? theme.quiet : theme.tones[0] ?? theme.quiet) })) +
        text(share.text, { x: width - pad, y, "text-anchor": "end", fill: share.value === null ? theme.quiet : theme.ink })
    }).join("")
  }, options.height ?? usual.height)
}

/** Values in rows and columns, as steps of one colour. */
export const heatmap = (grid: Grid, options: Options): string =>
  sheet(options, { width: 720, height: 90 + Math.min(400, Math.max(120, grid.rows.length * 22)) }, ({ height, theme, top, width }) => {
    if (grid.isEmpty) return text(grid.missing, { x: width / 2, y: height / 2, "text-anchor": "middle" })
    const tall = Math.max(40, height - top - pad - 20)
    const left = pad + sceneOf(grid, { width, height: tall }).yTicks.reduce((most, { text }) => Math.max(most, widthOf(text)), 0) + 8
    const scene = sceneOf(grid, { width: width - left - pad, height: tall })
    const color = theme.tones[0] ?? theme.ink
    return tag(
      "g",
      { transform: `translate(${Math.round(left)} ${top})` },
      scene.missing.outline === "" ? "" : tag("path", { d: scene.missing.outline, fill: theme.quiet, "fill-opacity": 0.05 }),
      scene.missing.hatching === "" ? "" : tag("path", { d: scene.missing.hatching, stroke: theme.quiet, "stroke-opacity": 0.28 }),
      ...scene.layers.map(({ d, step }) => tag("path", { d, fill: color, "fill-opacity": Math.round((0.1 + (0.9 * step) / (steps - 1)) * 100) / 100 })),
      ...scene.yTicks.map(({ place, text: words }) => text(words, { x: -8, y: (place * scene.height) / 100 + 4, "text-anchor": "end" })),
      ...scene.xTicks.map(({ anchor, place, text: words }) => text(words, { x: (place * scene.width) / 100, y: scene.height + 18, "text-anchor": anchor }))
    )
  })

/** What a `Spec` makes, as an image. */
export const of = (drawing: Drawing, options: Partial<Options> = {}): string => {
  const all = { title: drawing.title, ...options }
  if (drawing.type === "chart") return chart(drawing.chart, all)
  if (drawing.type === "heatmap") return heatmap(drawing.grid, all)
  return drawing.type === "pie" ? pie(drawing.shares, { ...all, hole: drawing.hole }) : ranking(drawing.shares, all)
}
