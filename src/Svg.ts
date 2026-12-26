/**
 * Charts as SVG text, for a place with no page: a server, a worker, a message in a chat, a letter. It has every colour and letter
 * size in it, so it needs no style sheet, and a program that turns SVG into PNG can read it.
 *
 * ```ts
 * const image = Svg.chart(chart, { title: "Response time", scheme: "dark" })
 * ```
 */
import type { Chart, Series } from "./Chart.ts"
import type { Grid } from "./Grid.ts"
import { hasMissing, rampOf, sceneOf, strengthOf } from "./Grid.ts"
import { isPlainColor } from "./internal/color.ts"
import type { Tick } from "./internal/labels.ts"
import { entriesOf, shortened as shortenedTo } from "./internal/labels.ts"
import { inHole, slicesOf, wide } from "./internal/slices.ts"
import type { Rgb } from "./internal/palette.ts"
import { contrast, hexOf, over, read, readOn } from "./internal/palette.ts"
import type { Meaning } from "./internal/style.ts"
import { dashOf, dotOf, hasEdge, hatchingOpacity, isMeaning, sampleDashOf, sampleStrengthOf, strengthOf as fillOf, thicknessOf } from "./internal/style.ts"
import { widthOf as usualWidthOf } from "./Scale.ts"
import * as Scenes from "./Scene.ts"
import type { Share, Shares } from "./Shares.ts"
import type { Drawing } from "./Spec.ts"
import type { Color, Scheme, Theme } from "./Theme.ts"
import { standard } from "./Theme.ts"

/** A theme for one image: each colour as a number that every reader of SVG knows. */
interface Look {
  readonly surface: string
  readonly ink: string
  readonly quiet: string
  readonly grid: string
  readonly colors: ReadonlyArray<string>
  readonly meanings: Readonly<Record<Meaning, string>>
  readonly stroke: number | undefined
  readonly area: number | undefined
}

/** A colour as every reader of SVG knows it: a hex number, or its name. Not all of them read `oklch`. A variable is none. */
const known = (color: string | undefined, ground: Rgb): string | undefined => {
  if (color === undefined || !isPlainColor(color)) return undefined
  const rgb = readOn(color, ground)
  return rgb === undefined ? color : hexOf(rgb)
}

/** A variable of a style sheet means nothing in an image, so in its place is the colour of the usual theme. */
const lookOf = (theme: Theme, scheme: Scheme): Look => {
  const shown = (color: Color | undefined) => (typeof color === "object" ? color[scheme] : color)
  const surface = known(shown(theme.surface), [1, 1, 1]) ?? standard.surface[scheme]
  const ground = read(surface) ?? [1, 1, 1]
  const one = (color: Color | undefined, usual: Color): string => known(shown(color), ground) ?? shown(usual)!
  return {
    surface,
    ink: one(theme.ink, standard.ink),
    quiet: one(theme.quiet, standard.quiet),
    grid: one(theme.grid, standard.grid),
    colors: standard.colors.map((usual, i) => one(theme.colors?.[i], usual)),
    meanings: { critical: one(theme.critical, standard.critical), warning: one(theme.warning, standard.warning), good: one(theme.good, standard.good) },
    stroke: theme.stroke,
    area: theme.area
  }
}

export interface Options {
  /** What stands over the chart, and what a screen reader says. */
  readonly title: string
  readonly width?: number
  readonly height?: number
  /** For a light or a dark place. An image cannot see where it stands, so it is light unless you say. */
  readonly scheme?: Scheme
  /** The colours, how thick a line is and how strong an area is, from a `Theme`. Its lengths are for a page. */
  readonly theme?: Theme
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

/** Nobody knows which letters the one who looks at an image has, so there is room for wide ones. */
const letters = 1.13
const widthOf = (words: string): number => usualWidthOf(words) * letters
const shortened = (words: string, room: number): string => shortenedTo(words, room / letters)

interface Sheet {
  readonly theme: Look
  readonly width: number
  readonly height: number
  /** Where the chart starts, under the title. */
  readonly top: number
}

/** The image around a chart: its size, its ground, its title and its letters. */
const sheet = (options: Options, usual: Scenes.Size, draw: (sheet: Sheet) => string, height?: number): string => {
  const theme = lookOf(options.theme ?? {}, options.scheme ?? "light")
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
const plain = (color: string | undefined, theme: Look, or: string): string =>
  isMeaning(color) ? theme.meanings[color] : known(color, read(theme.surface) ?? [1, 1, 1]) ?? or

const colorOf = ({ color, tone }: Pick<Series | Share, "color" | "tone">, theme: Look): string => plain(color, theme, theme.colors[tone - 1] ?? theme.quiet)

/** The words that can be read best on a colour of some strength: black or white, since a theme's own are too near to a strong colour. */
const wordsOn = (color: string, strength: number, { surface }: Look): string => {
  const [top, ground] = [read(color), read(surface)]
  if (top === undefined || ground === undefined) return "#000000"
  const under = over(top, strength, ground)
  return contrast([0, 0, 0], under) >= contrast([1, 1, 1], under) ? "#000000" : "#ffffff"
}

/** The names of the marks beside a sample, on as many lines as they need. */
const names = (chart: Chart, theme: Look, width: number, top: number): { readonly drawn: string; readonly height: number } => {
  const entries = entriesOf(chart, chart.hidden).filter(({ isEstimate, name }) => isEstimate || !chart.hidden.includes(name))
  if (entries.length < 2) return { drawn: "", height: 0 }
  let [x, y] = [pad, top + 6]
  const drawn = entries.map(({ isEstimate, name: whole, series }) => {
    const name = shortened(whole, width - 2 * pad - 20)
    const room = 20 + widthOf(name) + 14
    if (x > pad && x + room > width - pad) [x, y] = [pad, y + 18]
    const color = colorOf(series, theme)
    const isField = series.kind === "bar" || series.kind === "band" || series.stack !== undefined
    const sample = isField
      ? tag("rect", { x, y: y - 5, width: 10, height: 10, rx: 2.5, fill: color, "fill-opacity": sampleStrengthOf(series, isEstimate), stroke: color })
      : series.kind === "dot"
      ? tag("circle", { cx: x + 5, cy: y, r: 3.5, fill: color })
      : tag("path", { d: `M${x + 1} ${y}h12`, stroke: color, "stroke-width": Math.min(6, thicknessOf(series, false, theme.stroke)), "stroke-linecap": "round", "stroke-dasharray": sampleDashOf(series, isEstimate) })
    const words = text(name, { x: x + (isField ? 16 : 20), y: y + 4 })
    x += room
    return sample + words
  }).join("")
  return { drawn, height: y - top + 14 }
}

/** The words under a plot, on one line, or on two for a chart over time. */
const xWords = (ticks: ReadonlyArray<Tick>, theme: Look, width: number, height: number): string =>
  ticks.map(({ middle, place, text: words, under }) => {
    const [x, at] = [Math.round(middle * width) / 100, Math.round(place * width) / 100]
    return tag("path", { d: `M${at} ${height}v4`, stroke: theme.quiet, "stroke-opacity": 0.6 }) +
      text(words, { x, y: height + 17, "text-anchor": "middle" }) +
      (under === "" ? "" : text(under, { x, y: height + 32, "text-anchor": "middle" }))
  }).join("")

const underPlot = (chart: Chart): number => (chart.kind === "time" ? 36 : 20)

interface Happened {
  readonly x: number
  readonly name: string
  readonly color: string
  /** An event has a dot, and a period a field. */
  readonly isEvent: boolean
}

/** What was true for a while, and what happened, with their names over the plot on as many lines as they need. None is on another. */
const happenedIn = (scene: Scenes.Scene, theme: Look) => {
  const x = (place: number) => Math.round(place * scene.width) / 100
  const colorOf = (color: string | undefined) => plain(color, theme, theme.quiet)
  const eventColorOf = (color: string | undefined) => plain(color, theme, theme.colors[6] ?? theme.quiet)
  const all: ReadonlyArray<Happened> = [
    ...scene.periods.map(({ from, period }) => ({ x: x(from), name: period.name, color: colorOf(period.color), isEvent: false })),
    ...scene.events.flatMap(({ events, place }) => events.map(({ event }) => ({ x: x(place), name: event.name, color: eventColorOf(event.color), isEvent: true })))
  ]
  const ends: Array<number> = []
  const placed = [...all].sort((one, other) => one.x - other.x).map((each) => {
    // The words have the colour of words, since a colour that can be told from others is often too light to read.
    const words = shortened(each.name, scene.width - 12)
    const long = widthOf(words) + 12
    const from = Math.max(0, Math.min(each.x, scene.width - long))
    const free = ends.findIndex((end) => from >= end + 10)
    const line = free < 0 ? ends.length : free
    ends[line] = from + long
    return { color: each.color, isEvent: each.isEvent, from, line, words }
  })
  const height = ends.length * 15
  return {
    height,
    names: placed.map(({ color, from, isEvent, line, words }) => {
      const y = (line + 1) * 15 - height - 8
      return (isEvent ? tag("circle", { cx: from + 4, cy: y - 4, r: 3.5, fill: color }) : tag("rect", { x: from, y: y - 8, width: 8, height: 8, rx: 2, fill: color, "fill-opacity": 0.6 })) +
        text(words, { x: from + 12, y })
    }).join(""),
    fields: scene.periods.map(({ from, period, width }) =>
      tag("rect", { x: x(from), width: Math.max(1, x(width)), height: scene.height, fill: colorOf(period.color), "fill-opacity": 0.1 })).join(""),
    lines: scene.events.map(({ events, place }) => {
      const color = eventColorOf(events[0]!.event.color)
      return tag("path", { d: `M${x(place)} 0V${scene.height}`, stroke: color, "stroke-opacity": 0.6, "stroke-dasharray": "2 2" }) + tag("circle", { cx: x(place), cy: 0, r: 3.5, fill: color })
    }).join("")
  }
}

interface Box {
  readonly left: number
  readonly right: number
  readonly y: number
}

/** Whether two lines of words, at the foot of each, are on each other. */
const isOn = (one: Box, other: Box): boolean => one.left < other.right + 4 && other.left < one.right + 4 && Math.abs(one.y - other.y) < 13

interface Value extends Box {
  readonly text: string
}

/** The value of each bar at its end, or nothing when one of them would be on another, or on the name of a limit. */
const valuesOf = (chart: Chart, scene: Scenes.Scene): ReadonlyArray<Value> => {
  const bars = chart.series.filter(({ kind }) => kind === "bar")
  if (bars.length !== 1 || bars[0]!.stack !== undefined) return []
  const all = Scenes.placesOf(scene, bars[0]!).map(({ height, value, width, x, y }): Value => {
    const text = chart.valueText(value)
    const [middle, half] = [((x + width / 2) * scene.width) / 100, widthOf(text) / 2]
    return { text, left: middle - half, right: middle + half, y: ((value < 0 ? y + height : y) * scene.height) / 100 + (value < 0 ? 13 : -5) }
  })
  const limits = scene.rules.flatMap(({ isLeft, middle, words }): ReadonlyArray<Box> => {
    const long = widthOf(words)
    return middle === undefined ? [] : [{ left: isLeft ? 0 : scene.width - long, right: isLeft ? long : scene.width, y: (middle * scene.height) / 100 + 4 }]
  })
  const isFree = all.every((each, i) => (i === 0 || !isOn({ ...each, y: 0 }, { ...all[i - 1]!, y: 0 })) && limits.every((limit) => !isOn(each, limit)))
  return isFree ? all : []
}

/** The least height of a plot in an image. */
const leastPlot = 60

/** Draws an image, and again when what stands over the plot and under it leaves too little of it. The image is then higher than it was to be. */
const highEnough = (options: Options, usual: Scenes.Size, draw: (sheet: Sheet, need: (height: number) => void) => string): string => {
  let needed = 0
  const image = sheet(options, usual, (each) => draw(each, (height) => (needed = Math.max(needed, height))))
  return needed > (options.height ?? usual.height) ? sheet({ ...options, height: Math.ceil(needed) }, usual, (each) => draw(each, () => undefined)) : image
}

/** A chart of lines, areas, bars and dots, with its limits, periods and events by name. */
export const chart = (chart: Chart, options: Options): string =>
  highEnough(options, { width: 720, height: 340 }, ({ height, theme, top, width }, need) => {
    if (chart.isEmpty) return text(chart.words.empty, { x: width / 2, y: height / 2, "text-anchor": "middle" })
    const isRight = chart.y.side === "right"
    const legend = names(chart, theme, width, top)
    const unit = chart.y.name === undefined ? "" : text(shortened(chart.y.name, width - 2 * pad), { x: pad, y: top + legend.height + 8 })
    const above = top + legend.height + (unit === "" ? 4 : 20)
    const roomFor = (tall: number) => pad + Scenes.make(chart, { width, height: tall, letters }).yTicks.reduce((most, { text }) => Math.max(most, widthOf(text)), 0) + 8
    const all = Math.max(40, height - above - pad - underPlot(chart))
    const left = roomFor(all)
    // The names over the plot take some of its height, and how many lines they need depends on its width. So do the values of the bars that
    // go up to its edge, and down to it.
    const sceneOf = (tall: number) => Scenes.make(chart, { width: Math.max(40, width - left - pad), height: Math.max(40, tall), letters })
    const over = happenedIn(sceneOf(all), theme).height
    const valuesIn = (scene: Scenes.Scene) => (options.values === false ? [] : valuesOf(chart, scene))
    const wanted = valuesIn(sceneOf(all - over))
    const head = wanted.some(({ y }) => y < 10) ? 14 : 0
    const foot = wanted.some(({ y }) => y > all - over - 2) ? 14 : 0
    need(above + over + head + leastPlot + foot + underPlot(chart) + pad)
    const start = above + over + head
    const scene = sceneOf(all - over - head - foot)
    const happened = happenedIn(scene, theme)
    const y = (place: number) => Math.round(place * scene.height) / 100
    const line = { fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }
    const marks = scene.layers.map(({ area, estimate, isDense, line: solid, points, series }) => {
      const color = colorOf(series, theme)
      const isDots = series.kind === "dot"
      const part = (d: string, attributes: Attributes) => (d === "" ? "" : tag("path", { d, ...attributes }))
      const half = (own: typeof estimate, isEstimate: boolean) => {
        const dot = dotOf(isEstimate, isDense)
        return part(own.area, { fill: color, "fill-opacity": fillOf(series, isEstimate, theme.area), stroke: hasEdge(series, isEstimate) ? color : undefined }) +
          part(own.line, { stroke: color, ...line, "stroke-width": thicknessOf(series, isDense, theme.stroke), "stroke-dasharray": dashOf(series, isEstimate) }) +
          part(own.points, { stroke: color, ...line, "stroke-width": isDots ? dot.width : 6, "stroke-opacity": isDots ? dot.opacity : undefined })
      }
      return half({ area, line: solid, points }, false) + half(estimate, true)
    }).join("")
    const plot = [
      happened.fields,
      ...scene.yTicks.map(({ place, value }) =>
        tag("path", { d: `M0 ${y(place)}H${scene.width}`, stroke: value === 0 ? theme.quiet : theme.grid, "stroke-opacity": value === 0 ? 0.6 : undefined })),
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
      happened.lines,
      tag("g", { transform: `translate(0 ${-head})` }, happened.names),
      ...valuesIn(scene).map(({ left, right, text: words, y }) => text(words, { x: Math.round((left + right) / 2), y: Math.round(y), "text-anchor": "middle", fill: theme.ink })),
      ...scene.yTicks.map(({ place, text: words }) => text(words, isRight ? { x: scene.width + 8, y: y(place) + 4 } : { x: -8, y: y(place) + 4, "text-anchor": "end" })),
      xWords(scene.xTicks, theme, scene.width, scene.height + foot)
    ]
    return legend.drawn + unit + tag("g", { transform: `translate(${isRight ? pad : Math.round(left)} ${start})` }, ...plot)
  })

/** How high the ground of an image is over its chart: its title, and the room under it. */
const around = 58

/** The parts of a whole, with their names, amounts and shares beside them, or under them where that is too narrow. It is as high as they need. */
export const pie = (shares: Shares, options: Options & { readonly hole?: boolean }): string => {
  const { all } = shares
  const width = options.width ?? 480
  // The amounts and the shares have the room that they need, and the names get what is left.
  const [amount, part] = [Math.max(0, ...all.map(({ text }) => widthOf(text))), Math.max(0, ...all.map(({ partText }) => widthOf(partText)))]
  const [list, words] = [all.length * 22, 18 + 12 + amount + 16 + part]
  const across = width - 2 * pad - words - 24 - 80
  const isUnder = across < 100
  const tall = Math.max(options.height ?? 0, isUnder ? around + 160 + 16 + list : around + Math.max(options.height === undefined ? 200 : 0, list))
  return sheet({ ...options, width }, { width, height: tall }, ({ height, theme, top }) => {
    if (shares.isEmpty) return text(shares.words.empty, { x: width / 2, y: height / 2, "text-anchor": "middle" })
    const size = isUnder ? Math.min(160, width - 2 * pad) : Math.min(height - top - pad, width * 0.4, across)
    const slices = slicesOf(shares, options.hole === true ? 0.62 : 0).map(({ d, share }) =>
      tag("path", { d, fill: colorOf(share, theme), stroke: theme.surface, "stroke-width": 1.5 }))
    const inside = inHole(0.62, shares.totalText, shares.words.total)
    const middle = options.hole === true
      ? text(shares.totalText, { x: wide / 2, y: wide / 2 + 3, "text-anchor": "middle", fill: theme.ink, "font-size": inside.size, "font-weight": 600 }) +
        text(inside.name, { x: wide / 2, y: wide / 2 + 22, "text-anchor": "middle" })
      : ""
    const left = isUnder ? pad : pad + size + 24
    const from = top + (isUnder ? size + 16 : Math.max(0, (size - list) / 2)) + 15
    const listed = all.map((share, i) =>
      tag("rect", { x: left, y: from + i * 22 - 9, width: 10, height: 10, rx: 2.5, fill: colorOf(share, theme) }) +
      text(shortened(share.name, width - pad - left - words), { x: left + 18, y: from + i * 22, fill: theme.ink }) +
      text(share.text, { x: width - pad - part - 16, y: from + i * 22, "text-anchor": "end", fill: theme.ink }) +
      text(share.partText, { x: width - pad, y: from + i * 22, "text-anchor": "end" }))
    return tag("g", { transform: `translate(${pad} ${top}) scale(${Math.round((size / wide) * 1000) / 1000})` }, ...slices, middle) + listed.join("")
  }, tall)
}

/** Named amounts as bars from the left, the largest first. It is as high as they need. */
export const ranking = ({ all }: Shares, options: Options): string => {
  const most = all.reduce((most, { value }) => Math.max(most, value ?? 0), 0)
  const usual = { width: 560, height: around + all.length * 26 }
  return sheet(options, usual, ({ theme, top, width }) => {
    const amount = Math.max(...all.map((each) => widthOf(each.text)), 0)
    const name = Math.max(40, Math.min(width * 0.35, width - 2 * pad - amount - 84, Math.max(...all.map((each) => widthOf(each.name)), 0)))
    const [left, room] = [pad + name + 12, width - 2 * pad - name - amount - 24]
    return all.map((share, i) => {
      const y = top + i * 26 + 14
      return text(shortened(share.name, name + 1), { x: pad, y, fill: theme.ink }) +
        (share.value === null || share.value === 0 ? "" : tag("rect", { x: left, y: y - 10, width: Math.max(2, Math.round((share.value / most) * room * 10) / 10), height: 12, rx: 3, fill: plain(share.color, theme, share.tone === 0 ? theme.quiet : theme.colors[0] ?? theme.quiet) })) +
        text(share.text, { x: width - pad, y, "text-anchor": "end", fill: share.value === null ? theme.quiet : theme.ink })
    }).join("")
  }, Math.max(options.height ?? 0, usual.height))
}

/** The value of each cell on it, or nothing when one of them has no room. */
const cellsOf = ({ chart, stepOf }: { readonly chart: Chart; readonly stepOf: (value: number) => number }, scene: Scenes.Scene, colorOf: (step: number) => string): string => {
  const { ends, series, step, xs } = chart
  const tall = scene.height / series.length
  const across = scene.width / (scene.window.to - scene.window.from)
  // Most grids have too many cells for words, so that is seen before any of them is written.
  if (tall < 18 || step * across < 14) return ""
  const drawn: Array<string> = []
  for (const [lane, { textAt, values }] of series.entries()) {
    for (const [i, value] of values.entries()) {
      if (value !== value) continue
      const [from, to] = ends === undefined ? [xs[i]! - step / 2, xs[i]! + step / 2] : [xs[i]!, ends[i]!]
      const words = textAt(i)
      if (widthOf(words) > (to - from) * across - 8) return ""
      drawn.push(text(words, { x: Math.round(((from + to) / 2 - scene.window.from) * across), y: Math.round((lane + 0.5) * tall + 4), "text-anchor": "middle", fill: colorOf(stepOf(value)) }))
    }
  }
  return drawn.join("")
}

/** Values in rows and columns, as steps of a colour. */
export const heatmap = (grid: Grid, options: Options): string =>
  highEnough(options, { width: 720, height: 118 + Math.min(400, Math.max(120, grid.rows.length * 22)) }, ({ height, theme, top, width }, need) => {
    const { chart } = grid
    if (grid.isEmpty) return text(chart.words.empty, { x: width / 2, y: height / 2, "text-anchor": "middle" })
    const toneOf = (step: number) => theme.colors[step < 0 ? 1 : 0] ?? theme.ink
    const colored = (step: number) => ({ fill: toneOf(step), "fill-opacity": strengthOf(step) })
    const onStep = (step: number) => (step === 0 ? theme.ink : wordsOn(toneOf(step), Number(strengthOf(step)), theme))
    const [low, high] = [chart.valueText(grid.low), chart.valueText(grid.high)]
    const steps = rampOf(grid)
    // The colours are narrower, and then the name is shorter, when the ends of the scale need the room.
    const sample = 22 + 14 + widthOf(chart.words.missing)
    const scale = widthOf(low) + widthOf(high) + 12
    // In a very narrow image there is only room for the colours. The cells themselves still have their lines.
    const unknown = hasMissing(grid) && width - 2 * pad - scale - sample > 40 ? sample : 0
    const ends = scale + unknown
    const free = width - 2 * pad - ends
    const each = Math.max(0.5, Math.min(8, (free > 100 ? free - 60 : free) / steps.length))
    const name = grid.name === undefined ? "" : free - steps.length * each < 40 ? "" : shortened(grid.name, free - steps.length * each - 12)
    const first = pad + (name === "" ? 0 : widthOf(name) + 12)
    const after = first + widthOf(low) + 12 + steps.length * each
    const ramp = [
      name === "" ? "" : text(name, { x: pad, y: top + 9 }),
      text(low, { x: first, y: top + 9 }),
      ...steps.map((step, i) => {
        const x = first + widthOf(low) + 6 + i * each
        return step === 0
          ? tag("rect", { x: x + 0.5, y: top + 0.5, width: Math.max(0.5, each - 1), height: 9, fill: "none", stroke: theme.quiet, "stroke-opacity": 0.4 })
          : tag("rect", { x, y: top, width: each, height: 10, ...colored(step) })
      }),
      text(high, { x: after, y: top + 9 }),
      ...(unknown === 0 ? [] : [
        tag("path", { d: `M${after + widthOf(high) + 22} ${top}h10v10h-10Z`, fill: theme.quiet, "fill-opacity": 0.05 }),
        tag("path", { d: `M${after + widthOf(high) + 22} ${top + 10}l10 -10`, stroke: theme.quiet, "stroke-opacity": hatchingOpacity }),
        text(chart.words.missing, { x: after + widthOf(high) + 36, y: top + 9 })
      ])
    ]
    const above = top + 22
    const left = pad + grid.rows.reduce((most, name) => Math.max(most, widthOf(shortened(name, 140))), 0) + 8
    const sceneIn = (tall: number) => Scenes.make(chart, { width: Math.max(40, width - left - pad), height: Math.max(40, tall), letters })
    const tall = height - above - pad - underPlot(chart)
    const over = happenedIn(sceneIn(tall), theme).height
    need(above + over + leastPlot + underPlot(chart) + pad)
    const start = above + over
    const scene = sceneIn(tall - over)
    const happened = happenedIn(scene, theme)
    const drawn = sceneOf(grid, scene)
    return ramp.join("") + tag(
      "g",
      { transform: `translate(${Math.round(left)} ${start})` },
      drawn.missing.outline === "" ? "" : tag("path", { d: drawn.missing.outline, fill: theme.quiet, "fill-opacity": 0.05 }),
      drawn.missing.hatching === "" ? "" : tag("path", { d: drawn.missing.hatching, stroke: theme.quiet, "stroke-opacity": hatchingOpacity }),
      ...drawn.layers.map(({ d, step }) => tag("path", { d, ...colored(step) })),
      options.values === false ? "" : cellsOf({ chart, stepOf: (value) => grid.stepOf(value) }, scene, onStep),
      // Over the cells, since they leave no room behind them.
      happened.fields,
      happened.lines,
      happened.names,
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
