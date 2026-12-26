import { Effect, Layer } from "effect"
import { BrowserHost, HtmlHydrate } from "effect/ui/html"
import * as data from "../../demo/data.ts"
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { Chart, Draw, Figure, Grid, Heatmap, Notes, Pie, Plot, PlotGroup, Ranking, Scene, Shares, Svg, Theme, zoom } from "../../src/index.ts"
import { extent } from "../../src/internal/blocks.ts"
import * as path from "../../src/internal/path.ts"
import { imageOf, wrongImages } from "./images.ts"
import { drawings, Kinds } from "./kinds.ts"

// What the browser checks call. `run.mjs` opens the page and asks.

const charts = { cash: data.cash, result: data.result, flow: data.flow, latency: data.latency(145), cpu: data.cpu }
export type Name = keyof typeof charts

const app = () => document.getElementById("app")!

/**
 * How much of a line looks different when only the points that matter are drawn, at a number of screen pixels for each pixel. With `finer`, each
 * of those is the mean of that many times as many on each side, so that how a browser smooths an edge does not count.
 */
const difference = (kind: "walk" | "noise" | "spikes" | "gaps", ratio: number, n = 20_000, finer = 1) => {
  const [width, height] = [400, 200]
  let walk = 0
  const ys = Float64Array.from({ length: n }, (_, i) => {
    const noise = Math.sin(i * 12.9898) * 43758.5453
    const random = noise - Math.floor(noise)
    if (kind === "walk") return (walk += random - 0.5)
    if (kind === "noise") return random
    if (kind === "spikes") return i % 997 === 0 ? 1 : 0.05 * random
    return i % 1500 < 300 ? NaN : Math.sin(i / 900) + random * 0.1
  })
  const xs = Float64Array.from({ length: n }, (_, i) => i)
  const [fromY, toY] = extent(ys, [0, n])!
  const view = { width, height, fromX: 0, toX: n - 1, fromY, toY }
  let full = ""
  let isDown = false
  ys.forEach((y, i) => {
    if (y !== y) isDown = false
    else {
      full += `${isDown ? "L" : "M"}${(i / (n - 1)) * width} ${((toY - y) / (toY - fromY)) * height}`
      isDown = true
    }
  })
  const paint = (d: string) => {
    const canvas = new OffscreenCanvas(width * ratio * finer, height * ratio * finer)
    const context = canvas.getContext("2d")!
    context.scale(ratio * finer, ratio * finer)
    context.lineWidth = 2
    context.lineJoin = context.lineCap = "round"
    context.stroke(new Path2D(d))
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    const inks = new Float64Array(width * ratio * height * ratio)
    for (let i = 0; i < data.length / 4; i++) {
      const across = Math.floor((i % canvas.width) / finer)
      const down = Math.floor(i / canvas.width / finer)
      inks[down * width * ratio + across]! += data[i * 4 + 3]! / finer ** 2
    }
    return inks
  }
  const [one, other] = [paint(full), paint(path.line(xs, ys, [0, n], view, "straight").line)]
  let inked = 0
  let different = 0
  let furthest = 0
  for (let i = 0; i < one.length; i++) {
    const by = Math.abs(one[i]! - other[i]!)
    if (one[i]! > 0 || other[i]! > 0) inked++
    if (by > 64) different++
    furthest = Math.max(furthest, by)
  }
  return { different: different / inked, furthest: Math.round(furthest) }
}

const boxes = () =>
  [...app().querySelectorAll("*")].filter((node) => !node.closest("svg svg, g") && !(node instanceof SVGTextElement))
    .map((node) => {
      const { height, width, x, y } = node.getBoundingClientRect()
      return `${node.tagName} ${[x, y, width, height].map((side) => side.toFixed(1)).join(" ")}`
    })

/** Two charts that belong together, and what the group told. */
const told: Array<unknown> = []
const Pair = Html.component({ name: "Pair", model: Schema.Struct({ clicks: Schema.Number }), message: Schema.Union([Schema.Struct({ told: Schema.Unknown }), Schema.Literal("ClickedPlot")]) }).make({
  init: () => ({ clicks: 0 }),
  update: ($, message) => {
    if (message === "ClickedPlot") return $.evolve({ clicks: $.model.clicks + 1 })
    told.push(message.told)
    return $.model
  },
  view: (h, { clicks }) =>
    PlotGroup(h, {
      props: { zoom },
      onEmit: (event) => ({ told: event }),
      view: () =>
        h.div.attr("data-clicks", String(clicks)).children(
          h.div.on("click", "ClickedPlot").children(Figure(h, { key: "one", props: { chart: data.latency(145), label: "one" } })),
          Figure(h, { key: "two", props: { chart: data.latency(140, 7), label: "two" } })
        )
    })
})

/** Numbers that go on: each press shows the next ones, as live data does. */
const hundred = (from: number) => Chart.make(Array.from({ length: 101 }, (_, i) => from + i), { x: Chart.number((at) => at), marks: [Chart.line({ name: "A", y: (at) => at })] })
const Live = Html.component({ name: "Live", model: Schema.Number, message: Schema.Literal("ClickedNext") }).make({
  init: () => 0,
  update: ($) => $.model + 30,
  view: (h, from) => h.div.children(h.button.class("next").on("click", "ClickedNext").children("Next"), Figure(h, { props: { chart: hundred(from), label: "live" } }))
})

/** A chart that each press takes away, or brings back. */
const Turn = Html.component({ name: "Turn", model: Schema.Boolean, message: Schema.Literal("ClickedTurn") }).make({
  init: () => true,
  update: ($) => !$.model,
  view: (h, isThere) => h.div.children(h.button.class("turn").on("click", "ClickedTurn").children("Turn"), isThere && Figure(h, { props: { chart: hundred(0), label: "turn" } }))
})
/** What ends each listener that a chart has put on the window or the document. */
const listening: Array<AbortSignal> = []

let pressed: unknown = null
/** Something that keeps no state of its own. */
const still = (view: (h: Html.H<{ readonly pressed: unknown }>) => unknown) =>
  Html.component({ name: "Still", model: Schema.Null, message: Schema.Struct({ pressed: Schema.Unknown }) }).make({
    init: () => null,
    update: ($, message) => {
      pressed = message.pressed
      return $.model
    },
    view: (h) => h.div.children(view(h) as never)
  })
const launch = (component: ReturnType<typeof still>) => void Effect.runFork(Layer.launch(BrowserHost.mount(component, {}, app())))
const style = (text: string) => {
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(text)
  document.adoptedStyleSheets.push(sheet)
}

/** What a person has in front of them: charts by name, alone or in a group, that they or the page zoom. */
interface Desk {
  readonly charts: ReadonlyArray<string>
  readonly isGroup?: boolean
  /** How many milliseconds the page takes to give back the part that was chosen. Without it, the charts keep it themselves. */
  readonly late?: number
}
const [aHour, aDay] = [3_600_000, 86_400_000]
const desks: Record<string, (count: number) => Chart.Chart> = {
  rows: (count) => Chart.make(Array.from({ length: count }, (_, i) => i), { x: Chart.number((i) => i), marks: ["A", "B"].map((name, k) => Chart.line({ name, y: (i) => 50 + 30 * Math.sin(i / 7 + k) })) }),
  spaced: (gap) => Chart.make(Array.from({ length: 100 / gap + 1 }, (_, i) => i * gap), { x: Chart.number((i) => i, { domain: [0, 100] }), marks: [Chart.line({ name: "A", y: (i) => i })] }),
  bars: (count) => Chart.make(Array.from({ length: count }, (_, i) => i), { x: Chart.number((i) => i), marks: [Chart.bar({ name: "A", y: (i) => i + 5 })] }),
  hours: (count) => Chart.make(Array.from({ length: count }, (_, i) => i), { x: Chart.time((i) => Date.UTC(2026, 11, 10) + i * aHour, { every: "hour" }), marks: [Chart.line({ name: "A", y: (i) => i % 9 })] }),
  days: (count) => Chart.make(Array.from({ length: count }, (_, i) => i), { x: Chart.time((i) => Date.UTC(2026, 11, 1) + i * aDay, { every: "day" }), marks: [Chart.bar({ name: "B", y: (i) => i % 7 })] }),
  many: (count) => Chart.make([1, 2, 3, 4], { x: Chart.number((at) => at), marks: Array.from({ length: count }, (_, k) => Chart.line({ name: `Service ${k + 1}`, y: (at) => at * k })) })
}
const grid = Grid.make(Array.from({ length: 120 }, (_, i) => i), { column: Chart.number((i) => i % 20), row: (i) => `lane ${Math.floor(i / 20)}`, value: (i) => i % 13 })
let desk: Desk = { charts: [] }
let given: Scene.Window | null = null
/** Says in the page which part of x is drawn. */
const probe = (h: Html.H<never>, { chart, window }: Scene.Scene) => h.g.class("probe").attrs({ "data-from": String(window.from), "data-to": String(window.to), "data-step": String(chart.step) })
const Desk = Html.component({ name: "Desk", model: Schema.Struct({ desk: Schema.Any, window: Schema.Any }), message: Schema.Struct({ event: Schema.optionalKey(Schema.Any), isChange: Schema.optionalKey(Schema.Boolean) }) }).make({
  init: () => ({ desk, window: null }),
  update: ($, { event, isChange }) => {
    if (isChange === true) return $.set({ desk, window: given })
    told.push(event)
    if (event._tag === "Zoomed" && desk.late !== undefined) {
      setTimeout(() => {
        given = event.window
        page.change({})
      }, desk.late)
    }
    return $.model
  },
  view: (h, { desk, window }) => {
    const props = { zoom, ...(desk.late !== undefined && { window }) }
    const all = desk.charts.map((each: string, i: number) => {
      const [name, count] = each.split(" ")
      const own = { label: String(i), ...(desk.isGroup !== true && props) }
      return h.div.key(String(i)).class("card").children(
        name === "grid"
          ? Heatmap(h, { key: String(i), props: { grid, ...own }, onEmit: (event) => ({ event }) })
          : Figure(h, { key: String(i), props: { chart: desks[name!]!(Number(count ?? 0)), over: probe, table: false, legend: false, ...own }, onEmit: (event) => ({ event }) })
      )
    })
    return h.div.class("board").children(
      h.button.class("change").attr("hidden", "").on("click", { isChange: true }).children("Change"),
      desk.isGroup === true ? PlotGroup(h, { props, onEmit: (event) => ({ event }), view: () => h.div.children(all) }) : all
    )
  }
})

const page = {
  style,
  /** Puts charts in front of a person, in the page or in an element of it. */
  desk: (next: Desk, at: HTMLElement = app()) => {
    desk = next
    Effect.runFork(Layer.launch(BrowserHost.mount(Desk, {}, at)) as Effect.Effect<never>)
  },
  /** Other charts, or another part of x. */
  change: (next: Partial<Desk>) => {
    desk = { ...desk, ...next }
    document.querySelector<HTMLButtonElement>(".change")!.click()
  },
  /** What a chart shows: the part in view, where the line of the pointer is on the screen, how wide a row is, its box, and what it says aloud. */
  seen: (index = 0, root: ParentNode = document) => {
    const plot = root.querySelectorAll<HTMLElement>(".ec-plot")[index]!
    const { from, step, to } = plot.querySelector<SVGElement>(".probe")?.dataset ?? {}
    const line = plot.querySelector(".ec-cursor")?.getBoundingClientRect()
    return {
      from: Number(from), to: Number(to), wide: Number(to) - Number(from),
      line: line?.left, row: (plot.clientWidth * Number(step)) / (Number(to) - Number(from)),
      box: plot.querySelector<HTMLElement>(".ec-reading")?.innerText, says: plot.getAttribute("aria-valuetext"), hasFocus: document.activeElement === plot
    }
  },
  lastPressed: () => pressed,
  wall: () => {
    style(".wall { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 16px } .ec-figure { --chart-height: 5rem } body { margin: 0; font-family: Verdana, 'DejaVu Sans' }")
    launch(still((h) =>
      PlotGroup(h, { props: { zoom }, view: () => h.div.class("wall").children(Array.from({ length: 24 }, (_, i) => Figure(h, { key: String(i), props: { chart: data.latency(145, i + 1), label: `chart ${i}`, table: false } }))) })
    ))
  },
  pressed: () => {
    const chart = Chart.make(Array.from({ length: 400 }, (_, i) => i), { x: Chart.number((at) => at), marks: [Chart.line({ name: "A", y: (at) => at })] })
    launch(still((h) => Figure(h, { props: { chart, label: "press" }, onEmit: (event) => (event._tag === "Pressed" ? { pressed: event.x } : undefined) })))
  },
  /** A phone with a limit, and a ring with a long sum. */
  large: () => {
    const chart = Chart.make(Array.from({ length: 30 }, (_, i) => i), {
      x: Chart.number((at) => at),
      marks: ["Checkout service", "Search service", "Payments"].map((name, k) => Chart.line({ name, y: (at) => at * (k + 1) })),
      notes: Notes.make({ rules: [{ name: "Limit", y: 70 }] })
    })
    const shares = Shares.make([["Norr", 700_000], ["Söder", 570_800]] as const, { name: ([name]) => name, value: ([, value]) => value, format: (value) => `${value.toLocaleString("en-US")} kronor` })
    launch(still((h) => h.div.children(Figure(h, { key: "one", props: { chart, label: "one" } }), Pie(h, { key: "two", props: { shares, label: "two", hole: true } }))))
  },
  /** A chart with much to say about one row, some way down the page. */
  busy: (down: number) => {
    const chart = Chart.make([0, 1, 2, 3], {
      x: Chart.number((at) => at),
      marks: ["Checkout service in the north", "Payments"].map((name) => Chart.bar<number>({ name, stack: "s", y: (at) => at + 1 })),
      notes: Notes.make({
        periods: [{ name: "Incident 431 in the north of the country", from: 0, to: 3 }, { name: "Holiday", from: 0, to: 3 }],
        events: [{ name: "Release 42 of the checkout", at: 2 }, { name: "New prices", at: 2 }]
      })
    })
    style(`.down { height: ${down}px }`)
    launch(still((h) => h.div.children(h.div.class("down"), Figure(h, { key: "one", props: { chart, label: "one" } }))))
  },
  /** What is on the page in each of the first frames: the size that the chart was drawn for, and how many marks it has. */
  first: async () => {
    style("body { width: 420px } .ec-figure { --chart-height: 9rem }")
    page.mount("latency")
    while (document.querySelector(".ec-marks") === null) await Promise.resolve()
    const seen: Array<string> = []
    for (let i = 0; i < 4; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      seen.push(`${document.querySelector(".ec-marks")?.getAttribute("viewBox")} ${document.querySelectorAll(".ec-mark path").length} ${document.querySelectorAll(".ec-tick").length}`)
    }
    return seen
  },
  /** A chart in a part of the page that is not shown yet. */
  tab: () => {
    style("[hidden] { display: none !important }")
    app().hidden = true
    page.mount("latency")
  },
  showTab: () => void (app().hidden = false),
  /** A small chart with an own look: what is read is over it, in an element of the app. */
  ownBox: () => {
    style(".mine { height: 8rem; width: 280px } .mine-box { margin: 0; padding: 4px 8px; white-space: nowrap }")
    const chart = Chart.make(Array.from({ length: 30 }, (_, i) => i), { x: Chart.number((at) => at), marks: [Chart.line({ name: "A", y: (at) => at })] })
    launch(still((h) =>
      Plot(h, { props: { chart, label: "own" }, view: ({ area, reading, scene }) =>
        area(h.div.class("ec-plot mine")).children(
          h.svg.attrs({ width: "100%", height: "100%" }).children(Draw.marks(h, scene)),
          reading !== undefined && Draw.centred(h, reading.place, h.p.class("mine-box").children(`${reading.text} is the number read here`))
        ) })
    ))
  },
  /** Two charts of a group, and one button for both that is there only while a part is shown. */
  oneButton: () => {
    const chart = Chart.make(Array.from({ length: 101 }, (_, i) => i), { x: Chart.number((at) => at), marks: [Chart.line({ name: "A", y: (at) => at })] })
    launch(still((h) =>
      PlotGroup(h, { props: { zoom }, view: ({ reset, window }) =>
        h.div.children(window !== null && reset(h.button.class("all")).children("All"), ...["one", "two"].map((label) => Figure(h, { key: label, props: { chart, label, reset: false } }))) })
    ))
  },
  panels: () => {
    style(".panels { display: grid; grid-template-columns: 1fr 1fr; gap: 16px } .panel { height: 480px }")
    launch(still((h) => h.div.class("panels").children([data.result, data.wait].map((chart, i) => h.div.class("panel").key(String(i)).children(Figure(h, { key: String(i), props: { chart: i === 0 ? chart : chart.without(["p50"]), label: `panel ${i}`, fills: true, table: false } }))))))
  },
  ranking: () => {
    const shares = Shares.make([["Exempelbolaget Norr AB", 812_400], ["Exempelbolaget Söder AB", 304_100], ["Exempelbolaget Väst AB", 98_000]] as const, { name: ([name]) => name, value: ([, value]) => value, format: (value) => `${value} kr` })
    launch(still((h) => Ranking(h, shares, "Customers", { onPress: ({ name }) => ({ pressed: name }) })))
  },
  bare: () => {
    const chart = Chart.make([1, null, 3, 4], { x: Chart.number((_, i) => i), marks: [Chart.line({ name: "A", y: (value) => value }), Chart.line({ name: "B", y: (value) => value && value * 2 })] })
    launch(still((h) => Plot(h, { props: { chart, label: "bare" }, view: ({ area, scene }) => area(h.div.class("ec-plot")).children(h.svg.attrs({ width: "100%", height: "200" }).children(Draw.grid(h, scene), Draw.marks(h, scene))) })))
  },
  /** Two small charts beside each other, a chart in a panel, and one with many rows and a legend, for what only a page can show. */
  narrow: () => {
    style(".two { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 0 } .panel { height: 260px } body { margin: 0 }")
    const chart = Chart.make(Array.from({ length: 300 }, (_, i) => i), {
      x: Chart.number((at) => at),
      y: { format: (value) => `${value < 0 ? "−" : ""}${Math.abs(value)} kr` },
      marks: ["Checkout service", "Payments"].map((name, k) => Chart.line<number>({ name, y: (at) => at * (k + 1) - 400 })),
      notes: Notes.make({ events: [{ name: "Release 42", at: 150 }] })
    })
    launch(still((h) => h.div.children(
      h.div.class("two").children(...["one", "two"].map((label) => Figure(h, { key: label, props: { chart, label, values: true } }))),
      h.div.class("panel").children(Figure(h, { key: "panel", props: { chart, label: "panel", fills: true } }))
    )))
  },
  /** A chart that comes and goes, and how many of its listeners on the page have not ended. */
  turning: () => {
    for (const target of [window, document]) {
      const add = target.addEventListener.bind(target) as (...input: ReadonlyArray<unknown>) => void
      target.addEventListener = (...input: ReadonlyArray<unknown>) => {
        const { signal } = (input[2] ?? {}) as AddEventListenerOptions
        if (signal !== undefined) listening.push(signal)
        add(...input)
      }
    }
    void Effect.runFork(Layer.launch(BrowserHost.mount(Turn, {}, app())))
  },
  listening: () => ({ all: listening.length, open: listening.filter(({ aborted }) => !aborted).length }),
  /** A chart inside the area of another one. */
  nested: () => {
    style(".inner { position: absolute; left: 200px; top: 40px; width: 240px; background: #fff }")
    const of = (name: string) => Chart.make([1, 2, 3, 4], { x: Chart.number((at) => at), marks: [Chart.line({ name, y: (at) => at })] })
    launch(still((h) =>
      Plot(h, { key: "outer", props: { chart: of("Outer"), label: "outer" }, view: ({ area, scene }) =>
        area(h.div.class("ec-plot")).children(
          h.svg.attrs({ width: "100%", height: "100%" }).children(Draw.marks(h, scene)),
          h.div.class("inner").children(Figure(h, { key: "inner", props: { chart: of("Inner"), label: "inner", table: false } }))
        ) })
    ))
  },
  /** The same chart twice: once with the look of the page, and once with a theme of its own. */
  themed: (theme: Theme.Theme, isByStyle: boolean) => {
    if (!isByStyle) style(Theme.css(theme, ".own"))
    const x = Chart.number<number>((_, i) => i)
    const y = (value: number) => value
    const chart = Chart.make(Array.from({ length: 40 }, (_, i) => 1000 * i), {
      x,
      marks: [
        Chart.area({ name: "Area", y, estimate: { name: "Guess", when: (_, i) => i > 30 } }), Chart.line({ name: "Own", y: (value) => value * 2, width: 3 }),
        ...[1, 2].map((k) => Chart.area({ name: `Part ${k}`, y, stack: "s" }))
      ],
      notes: Notes.make({ rules: [{ name: "Most", y: 60_000, color: "critical" }] })
    })
    const many = Chart.make(Array.from({ length: 50_000 }, (_, i) => Math.sin(i)), { x, marks: [Chart.line({ name: "Many", y })] })
    const both = (h: Html.H<never>, key: string) => [Figure(h, { key: `${key} a`, props: { chart, label: `${key} a` } }), Figure(h, { key: `${key} b`, props: { chart: many, label: `${key} b` } })]
    launch(still((h) => h.div.children(h.div.class("usual").children(...both(h as never, "usual")), h.div.class("own").style(isByStyle ? Theme.variables(theme) : {}).children(...both(h as never, "own")))))
  },
  /** Two cards in a row: a chart with names, and a ring. */
  cards: () => {
    style(".row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; --chart-height: 10rem }")
    const chart = Chart.make([1, 2, 3], { x: Chart.time((at: number) => at * 86_400_000), marks: ["A", "B"].map((name) => Chart.line({ name, y: (at) => at })) })
    const shares = Shares.make([["Search", 5], ["Direct", 3], ["Email", 1]] as const, { name: ([name]) => name, value: ([, value]) => value })
    launch(still((h) => h.div.class("row").children(
      h.section.key("chart").children(Figure(h, { props: { chart, label: "chart" } })),
      h.section.key("ring").children(Pie(h, { props: { shares, label: "ring", hole: true } }))
    )))
  },
  /** A look of somebody who has forgotten `area`, or has it, or has no rows and says so. */
  forgotten: (what: "forgotten" | "there" | "no rows") => {
    const chart = Chart.make(what === "no rows" ? [] : [1, 2, 3], { x: Chart.number((at: number) => at), marks: [Chart.line({ name: "A", y: (at) => at })] })
    launch(still((h) =>
      Plot(h, { props: { chart, label: "own" }, view: ({ area, scene }) => {
        const drawing = h.svg.attrs({ width: "100%", height: "100%" }).children(Draw.marks(h, scene))
        return what === "there" ? area(h.div.class("ec-plot")).children(drawing) : h.div.class("own").children(what === "no rows" ? "Nothing yet" : drawing)
      } })
    ))
  },
  /** Three marks, and the first has the third colour of the look by its variable, on a page that has set it or not. */
  borrowed: (isSet: boolean) => {
    if (isSet) style(":root { --chart-3: rgb(1, 2, 3) }")
    const chart = Chart.make([1, 2, 3], { x: Chart.number((at) => at), marks: ["var(--chart-3)", undefined, undefined].map((color, k) => Chart.line({ name: `${k}`, ...(color !== undefined && { color }), y: (at) => k + at })) })
    Effect.runFork(Layer.launch(BrowserHost.mount(Figure, { chart, label: "borrowed" }, app())))
  },
  live: () => void Effect.runFork(Layer.launch(BrowserHost.mount(Live, {}, app()))),
  next: () => app().querySelector<HTMLButtonElement>(".next")!.click(),
  longNames: () => {
    const name = "a".repeat(120)
    const chart = Chart.make([1, 2, 3], { x: Chart.number((at) => at), marks: [Chart.line({ name, y: (at) => at }), Chart.line({ name: `${name}b`, y: (at) => at })] })
    Effect.runFork(Layer.launch(BrowserHost.mount(Figure, { chart, label: "long" }, app())))
  },
  kinds: (only: string | null) => void Effect.runFork(Layer.launch(BrowserHost.mount(Kinds, { only }, app()))),
  hydrateKinds: (only: string, state: unknown) => void Effect.runFork(Layer.launch(HtmlHydrate.hydrate(Kinds, { only }, app(), state as never))),
  /** Reads each image as a browser does, and gives back what is wrong with them. */
  images: () =>
    Promise.all(drawings.flatMap((drawing) => (["light", "dark"] as const).map(async (scheme) => {
      const text = Svg.of(drawing, { scheme })
      const { documentElement } = new DOMParser().parseFromString(text, "image/svg+xml")
      if (documentElement.localName !== "svg" || documentElement.querySelector("parsererror") !== null) return `${drawing.title}: ${documentElement.textContent}`
      // Nothing that is written goes outside.
      const host = document.createElement("div")
      host.append(document.importNode(documentElement, true))
      document.body.append(host)
      const box = host.firstElementChild!.getBoundingClientRect()
      const outside = [...host.querySelectorAll("text")].filter((node) => {
        const { bottom, left, right, top } = node.getBoundingClientRect()
        return left < box.left - 1 || right > box.right + 1 || top < box.top - 1 || bottom > box.bottom + 1
      }).map((node) => node.textContent)
      host.remove()
      return outside.length === 0 ? "" : `${drawing.title}: ${outside.join()} outside`
    }))).then((all) => all.filter((each) => each !== "")),
  wrongImages,
  imageOf,
  told: () => told,
  pair: () => void Effect.runFork(Layer.launch(BrowserHost.mount(Pair, {}, app()))),
  difference,
  boxes,
  mount: (name: Name) => void Effect.runFork(Layer.launch(BrowserHost.mount(Figure, { chart: charts[name], label: name }, app()))),
  hydrate: (name: Name, state: unknown) =>
    void Effect.runFork(Layer.launch(HtmlHydrate.hydrate(Figure, { chart: charts[name], label: name }, app(), state as never))),
  mountEmptyRows: () => {
    const chart = Chart.make([] as ReadonlyArray<number>, { x: Chart.number((x) => x), marks: [Chart.line({ name: "A", y: (x) => x })] })
    Effect.runFork(Layer.launch(BrowserHost.mount(Figure, { chart, label: "empty" }, app())))
  },
  scene: (name: Name, width: number, height: number) => Scene.make(charts[name], { width, height }).layers.map(({ line }) => line.length)
}
export type Page = typeof page
Object.assign(window, { page })
