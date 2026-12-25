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
import { rampOf, sceneOf, strengthOf } from "./Grid.ts"
import { isPlainColor } from "./internal/color.ts"
import type { Tick } from "./internal/labels.ts"
import { entriesOf, shortened } from "./internal/labels.ts"
import { inHole, slicesOf, wide } from "./internal/slices.ts"
import { darkTones, dashOf, dotOf, hatchingOpacity, lightTones, sampleDashOf, strengthOf as fillOf, thicknessOf, toneOf } from "./internal/style.ts"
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
  tones: lightTones
}

export const dark: Theme = {
  surface: "#191919",
  ink: "#efefef",
  quiet: "#9c9c9c",
  line: "#303030",
  tones: darkTones
}

export interface Options {
  /** What stands over the chart, and what a screen reader says. */
  readonly title: string
  readonly width?: number
  readonly height?: number
  readonly theme?: "light" | "dark" | Theme
  /** Whether bars and cells have their value on them, where all of them have room. They do, unless this is `false`: nobody can point at an image. */
  readonly values?: boolean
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
    text(shortened(options.title, ((width - 2 * pad) * 12) / 16), { x: pad, y: pad + 13, fill: theme.ink, "font-size": 15, "font-weight": 600 }),
    draw({ theme, width, height: tall, top: pad + 26 })
  )
}

/** A colour that was given, or one of the theme. A variable of a style sheet means nothing here, so it is not one that was given. */
const plain = (color: string | undefined, theme: Theme, or: string): string => {
  const tone = toneOf(color)
  return tone !== undefined ? theme.tones[tone - 1] ?? or : color !== undefined && isPlainColor(color) ? color : or
}

const colorOf = ({ color, tone }: Pick<Series | Share, "color" | "tone">, theme: Theme): string => plain(color, theme, theme.tones[tone - 1] ?? theme.quiet)

/** The names of the marks beside a sample, on as many lines as they need. */
const names = (chart: Chart, theme: Theme, width: number, top: number): { readonly drawn: string; readonly height: number } => {
  const entries = entriesOf(chart, chart.hidden).filter(({ isEstimate, name }) => isEstimate || !chart.hidden.includes(name))
  if (entries.length < 2) return { drawn: "", height: 0 }
  let [x, y] = [pad, top + 6]
  const drawn = entries.map(({ isEstimate, name, series }) => {
    const room = 20 + widthOf(name) + 14
    if (x > pad && x + room > width - pad) [x, y] = [pad, y + 18]
    const color = colorOf(series, theme)
    const isField = series.kind === "bar" || series.kind === "band" || series.stack !== undefined
    const sample = isField
      ? tag("rect", { x, y: y - 5, width: 10, height: 10, rx: 2.5, fill: color, "fill-opacity": isEstimate || series.kind === "band" ? 0.2 : undefined, stroke: isEstimate || series.kind === "band" ? color : undefined })
      : series.kind === "dot"
      ? tag("circle", { cx: x + 5, cy: y, r: 3.5, fill: color })
      : tag("path", { d: `M${x + 1} ${y}h12`, stroke: color, "stroke-width": Math.min(3, thicknessOf(series, false)), "stroke-linecap": "round", "stroke-dasharray": sampleDashOf(series, isEstimate) })
    const words = text(name, { x: x + (isField ? 16 : 20), y: y + 4 })
    x += room
    return sample + words
  }).join("")
  return { drawn, height: y - top + 14 }
}

/** The words under a plot, on one line, or on two for a chart over time. */
const xWords = (ticks: ReadonlyArray<Tick>, theme: Theme, width: number, height: number): string =>
  ticks.map(({ middle, place, text: words, under }) => {
    const [x, at] = [Math.round(middle * width) / 100, Math.round(place * width) / 100]
    return tag("path", { d: `M${at} ${height}v4`, stroke: theme.quiet, "stroke-opacity": 0.6 }) +
      text(words, { x, y: height + 17, "text-anchor": "middle" }) +
      (under === "" ? "" : text(under, { x, y: height + 32, "text-anchor": "middle" }))
  }).join("")

const underPlot = (chart: Chart): number => (chart.kind === "time" ? 36 : 20)

interface Placed {
  readonly x: number
  readonly text: string
  readonly color: string
}

/** Names over the plot, on as many lines as they need, so that none is on another. */
const headed = (all: ReadonlyArray<Placed>, width: number): { readonly drawn: string; readonly height: number } => {
  const ends: Array<number> = []
  const drawn = [...all].sort((one, other) => one.x - other.x).map(({ color, text: words, x }) => {
    const long = widthOf(words)
    const from = Math.max(0, Math.min(x, width - long))
    const free = ends.findIndex((end) => from >= end + 10)
    const line = free < 0 ? ends.length : free
    ends[line] = from + long
    return { from, line, words, color }
  })
  const height = ends.length * 15
  return { drawn: drawn.map(({ color, from, line, words }) => text(words, { x: from, y: (line + 1) * 15 - height - 8, fill: color })).join(""), height }
}

/** The value of each bar over it, or nothing when one of them has no room. */
const valuesOf = (chart: Chart, scene: Scenes.Scene, theme: Theme): string => {
  const bars = chart.series.filter(({ kind }) => kind === "bar")
  if (bars.length !== 1 || bars[0]!.stack !== undefined) return ""
  const all = Scenes.placesOf(scene, bars[0]!).map(({ height, value, width, x, y }) => ({
    middle: ((x + width / 2) * scene.width) / 100,
    y: ((value < 0 ? y + height : y) * scene.height) / 100 + (value < 0 ? 13 : -5),
    text: chart.valueText(value)
  }))
  const hasRoom = all.every(({ middle, text }, i) => i === 0 || (widthOf(text) + widthOf(all[i - 1]!.text)) / 2 + 4 < middle - all[i - 1]!.middle)
  return hasRoom ? all.map(({ middle, text: words, y }) => text(words, { x: Math.round(middle), y: Math.round(Math.max(10, y)), "text-anchor": "middle", fill: theme.ink })).join("") : ""
}

/** A chart of lines, areas, bars and dots, with its limits, periods and events by name. */
export const chart = (chart: Chart, options: Options): string =>
  sheet(options, { width: 720, height: 340 }, ({ height, theme, top, width }) => {
    if (chart.isEmpty) return text(chart.words.empty, { x: width / 2, y: height / 2, "text-anchor": "middle" })
    const legend = names(chart, theme, width, top)
    const unit = chart.y.name === undefined ? "" : text(chart.y.name, { x: pad, y: top + legend.height + 8 })
    const above = top + legend.height + (unit === "" ? 4 : 20)
    const roomFor = (tall: number) => pad + Scenes.make(chart, { width, height: tall }).yTicks.reduce((most, { text }) => Math.max(most, widthOf(text)), 0) + 8
    // The names over the plot take some of its height, and how many lines they need depends on its width.
    const happened = (scene: Scenes.Scene) =>
      headed([
        ...scene.periods.map(({ from, period }) => ({ x: (from * scene.width) / 100, text: period.name, color: plain(period.color, theme, theme.quiet) })),
        ...scene.events.flatMap(({ events, place }) =>
          events.map(({ event }) => ({ x: (place * scene.width) / 100, text: event.name, color: plain(event.color, theme, theme.tones[6] ?? theme.quiet) })))
      ], scene.width)
    const all = Math.max(40, height - above - pad - underPlot(chart))
    const left = roomFor(all)
    const over = happened(Scenes.make(chart, { width: width - left - pad, height: all }))
    const start = above + over.height
    const scene = Scenes.make(chart, { width: width - left - pad, height: Math.max(40, all - over.height) })
    const x = (place: number) => Math.round(place * scene.width) / 100
    const y = (place: number) => Math.round(place * scene.height) / 100
    const line = { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }
    const marks = scene.layers.map(({ area, estimate, isDense, line: solid, points, series }) => {
      const color = colorOf(series, theme)
      const isDots = series.kind === "dot"
      const part = (d: string, attributes: Attributes) => (d === "" ? "" : tag("path", { d, ...attributes }))
      const half = (own: typeof estimate, isEstimate: boolean) => {
        const dot = dotOf(isEstimate, isDense)
        return part(own.area, { fill: color, "fill-opacity": fillOf(series, isEstimate), stroke: isEstimate && series.kind === "bar" ? color : undefined }) +
          part(own.line, { stroke: color, ...line, "stroke-width": thicknessOf(series, isDense), "stroke-dasharray": dashOf(series, isEstimate) }) +
          part(own.points, { stroke: color, ...line, "stroke-width": isDots ? dot.width : 6, "stroke-opacity": isDots ? dot.opacity : undefined })
      }
      return half({ area, line: solid, points }, false) + half(estimate, true)
    }).join("")
    const plot = [
      ...scene.periods.map(({ from, period, width }) =>
        tag("rect", { x: x(from), width: Math.max(1, x(width)), height: scene.height, fill: plain(period.color, theme, theme.quiet), "fill-opacity": 0.1 })),
      ...scene.yTicks.map(({ place, value }) =>
        tag("path", { d: `M0 ${y(place)}H${scene.width}`, stroke: value === 0 ? theme.quiet : theme.line, "stroke-opacity": value === 0 ? 0.6 : undefined })),
      // An image inside the image cuts what goes outside, with no id that another image on the same page could have too.
      tag(
        scene.isCut ? "svg" : "g",
        scene.isCut ? { width: scene.width, height: scene.height } : {},
        scene.missing.outline === "" ? "" : tag("path", { d: scene.missing.outline, fill: theme.quiet, "fill-opacity": 0.05 }),
        scene.missing.hatching === "" ? "" : tag("path", { d: scene.missing.hatching, stroke: theme.quiet, "stroke-opacity": hatchingOpacity }),
        marks
      ),
      ...scene.rules.map(({ isLeft, middle, place, rule, until, words }) => {
        const color = plain(rule.color, theme, theme.quiet)
        return (until === undefined
          ? tag("path", { d: `M0 ${y(place)}H${scene.width}`, stroke: color, "stroke-width": 1.5, "stroke-dasharray": "6 4" })
          : tag("rect", { y: y(place), width: scene.width, height: y(until - place), fill: color, "fill-opacity": 0.12 })) +
          (middle === undefined ? "" : text(words, { x: isLeft ? 0 : scene.width, y: y(middle) + 4, "text-anchor": isLeft ? "start" : "end" }))
      }),
      ...scene.events.map(({ events, place }) => {
        const color = plain(events[0]!.event.color, theme, theme.tones[6] ?? theme.quiet)
        return tag("path", { d: `M${x(place)} 0V${scene.height}`, stroke: color, "stroke-opacity": 0.6, "stroke-dasharray": "2 2" }) +
          tag("circle", { cx: x(place), cy: 0, r: 3.5, fill: color })
      }),
      happened(scene).drawn,
      options.values === false ? "" : valuesOf(chart, scene, theme),
      ...scene.yTicks.map(({ place, text: words }) => text(words, { x: -8, y: y(place) + 4, "text-anchor": "end" })),
      xWords(scene.xTicks, theme, scene.width, scene.height)
    ]
    return legend.drawn + unit + tag("g", { transform: `translate(${Math.round(left)} ${start})` }, ...plot)
  })

/** The parts of a whole, with their names, amounts and shares beside them. */
export const pie = (shares: Shares, options: Options & { readonly hole?: boolean }): string => {
  const list = Math.max(200, shares.all.length * 22)
  return sheet(options, { width: 480, height: list + 64 }, ({ height, theme, top, width }) => {
    if (shares.isEmpty) return text(shares.words.empty, { x: width / 2, y: height / 2, "text-anchor": "middle" })
    const size = Math.min(height - top - pad, width * 0.4)
    const slices = slicesOf(shares, options.hole === true ? 0.62 : 0).map(({ d, share }) =>
      tag("path", { d, fill: colorOf(share, theme), stroke: theme.surface, "stroke-width": 1.5 }))
    const inside = inHole(0.62, shares.totalText, shares.words.total)
    const middle = options.hole === true
      ? text(shares.totalText, { x: wide / 2, y: wide / 2 + 3, "text-anchor": "middle", fill: theme.ink, "font-size": inside.size, "font-weight": 600 }) +
        text(inside.name, { x: wide / 2, y: wide / 2 + 22, "text-anchor": "middle" })
      : ""
    const left = pad + size + 24
    const from = top + Math.max(0, (size - shares.all.length * 22) / 2) + 15
    const listed = shares.all.map((share, i) =>
      tag("rect", { x: left, y: from + i * 22 - 9, width: 10, height: 10, rx: 2.5, fill: colorOf(share, theme) }) +
      text(shortened(share.name, width - left - 170), { x: left + 18, y: from + i * 22, fill: theme.ink }) +
      text(share.text, { x: width - pad - 56, y: from + i * 22, "text-anchor": "end", fill: theme.ink }) +
      text(share.partText, { x: width - pad, y: from + i * 22, "text-anchor": "end" }))
    return tag("g", { transform: `translate(${pad} ${top}) scale(${Math.round((size / wide) * 1000) / 1000})` }, ...slices, middle) + listed.join("")
  })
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
      return text(shortened(share.name, name + 1), { x: pad, y, fill: theme.ink }) +
        (share.value === null || share.value === 0 ? "" : tag("rect", { x: left, y: y - 10, width: Math.max(2, Math.round((share.value / most) * room * 10) / 10), height: 12, rx: 3, fill: plain(share.color, theme, share.tone === 0 ? theme.quiet : theme.tones[0] ?? theme.quiet) })) +
        text(share.text, { x: width - pad, y, "text-anchor": "end", fill: share.value === null ? theme.quiet : theme.ink })
    }).join("")
  }, options.height ?? usual.height)
}

/** The value of each cell on it, or nothing when one of them has no room. */
const cellsOf = (grid: Grid, scene: Scenes.Scene, theme: Theme): string => {
  const { chart } = grid
  const tall = scene.height / chart.series.length
  const all = chart.series.flatMap((series, lane) =>
    Array.from({ length: chart.length }, (_, i) => {
      const { from, width } = Scenes.read(scene, i)!.band!
      const value = series.values[i]!
      return { value, text: value === value ? series.textAt(i) : "", x: ((from + width / 2) * scene.width) / 100, y: (lane + 0.5) * tall + 4, room: (width * scene.width) / 100 - 8 }
    })
  )
  if (tall < 18 || all.some(({ room, text }) => widthOf(text) > room)) return ""
  // Strong colours are of a middle lightness, where dark words can be read better than light ones.
  const brightness = (color: string) => [1, 3, 5].reduce((sum, i) => sum + parseInt(color.slice(i, i + 2), 16), 0)
  const dark = brightness(theme.surface) < brightness(theme.ink) ? theme.surface : theme.ink
  return all.map(({ text: words, value, x, y }) =>
    text(words, { x: Math.round(x), y: Math.round(y), "text-anchor": "middle", fill: Math.abs(grid.stepOf(value)) > 6 ? dark : theme.ink })
  ).join("")
}

/** Values in rows and columns, as steps of a colour. */
export const heatmap = (grid: Grid, options: Options): string =>
  sheet(options, { width: 720, height: 118 + Math.min(400, Math.max(120, grid.rows.length * 22)) }, ({ height, theme, top, width }) => {
    const { chart } = grid
    if (grid.isEmpty) return text(chart.words.empty, { x: width / 2, y: height / 2, "text-anchor": "middle" })
    const colored = (step: number) => ({ fill: theme.tones[step < 0 ? 1 : 0] ?? theme.ink, "fill-opacity": strengthOf(step) })
    const [low, high] = [chart.valueText(grid.low), chart.valueText(grid.high)]
    const steps = rampOf(grid)
    const first = pad + (grid.name === undefined ? 0 : widthOf(grid.name) + 12)
    const ramp = [
      grid.name === undefined ? "" : text(grid.name, { x: pad, y: top + 9 }),
      text(low, { x: first, y: top + 9 }),
      ...steps.map((step, i) => tag("rect", { x: first + widthOf(low) + 6 + i * 8, y: top, width: 8, height: 10, ...colored(step) })),
      text(high, { x: first + widthOf(low) + 12 + steps.length * 8, y: top + 9 })
    ]
    const start = top + 22
    const tall = Math.max(40, height - start - pad - underPlot(chart))
    const left = pad + grid.rows.reduce((most, name) => Math.max(most, widthOf(shortened(name, 140))), 0) + 8
    const scene = Scenes.make(chart, { width: width - left - pad, height: tall })
    const drawn = sceneOf(grid, scene)
    return ramp.join("") + tag(
      "g",
      { transform: `translate(${Math.round(left)} ${start})` },
      drawn.missing.outline === "" ? "" : tag("path", { d: drawn.missing.outline, fill: theme.quiet, "fill-opacity": 0.05 }),
      drawn.missing.hatching === "" ? "" : tag("path", { d: drawn.missing.hatching, stroke: theme.quiet, "stroke-opacity": hatchingOpacity }),
      ...drawn.layers.map(({ d, step }) => tag("path", { d, ...colored(step) })),
      options.values === false ? "" : cellsOf(grid, scene, theme),
      ...drawn.yTicks.map(({ place, text: words }) => text(words, { x: -8, y: (place * scene.height) / 100 + 4, "text-anchor": "end" })),
      xWords(scene.xTicks, theme, scene.width, scene.height)
    )
  })

/** What a `Spec` makes, as an image. */
export const of = (drawing: Drawing, options: Partial<Options> = {}): string => {
  const all = { title: drawing.title, ...options }
  if (drawing.type === "chart") return chart(drawing.chart, all)
  if (drawing.type === "heatmap") return heatmap(drawing.grid, all)
  return drawing.type === "pie" ? pie(drawing.shares, { ...all, hole: drawing.hole }) : ranking(drawing.shares, all)
}
