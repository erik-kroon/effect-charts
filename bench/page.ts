import { Effect, Layer, Schema } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { latency, wave } from "../demo/data.ts"
import { Chart, Figure, PlotGroup, Scene, zoom } from "../src/index.ts"

// What `speed.mjs` measures, in a page. Every number is script and layout, up to where the page could be painted.

const frame = () => new Promise<number>((resolve) => requestAnimationFrame(() => resolve(performance.now())))
const at = (all: Array<number>, part: number) => all.sort((one, other) => one - other)[Math.floor(all.length * part)]!
const settle = () => void document.body.getBoundingClientRect()

/** Many finished charts on one page, with or without a group around them. */
const pageOf = (charts: ReadonlyArray<Chart.Chart>, isLinked: boolean) =>
  Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const all = () => h.div.children(charts.map((chart, i) => Figure(h, { key: String(i), props: { chart, label: `Chart ${i}` }})))
      return isLinked ? PlotGroup(h, { props: { zoom }, view: all }) : all()
    }
  })

const mount = async (component: ReturnType<typeof pageOf>, count: number) => {
  const root = document.createElement("div")
  document.body.append(root)
  await frame()
  const from = performance.now()
  Effect.runFork(Layer.launch(BrowserHost.mount(component, {}, root)))
  while (root.querySelectorAll(".ec-marks").length < count) await Promise.resolve()
  settle()
  return { root, took: performance.now() - from }
}

let held: HTMLElement | undefined

const speed = {
  mount: async (count: number, rows: number, runs: number) => {
    const all: Array<number> = []
    for (let run = 0; run < runs + 2; run++) {
      // New charts each time, since a chart keeps its scenes.
      const charts = Array.from({ length: count }, (_, i) => latency(rows, i + 1))
      const { root, took } = await mount(pageOf(charts, false), count)
      if (run > 1) all.push(took)
      root.remove()
    }
    return { p50: at(all, 0.5), p95: at(all, 0.95) }
  },
  /** Mounts the charts that `moves` moves over, so that what is measured has no mounting in it. */
  hold: async (count: number, rows: number, isLinked: boolean) => {
    held?.remove()
    held = (await mount(pageOf(Array.from({ length: count }, (_, i) => latency(rows, i + 1)), isLinked), count)).root
    await frame()
    await frame()
  },
  /** The pointer goes across the first chart, one move for each frame. */
  moves: async () => {
    const root = held!
    const plot = root.querySelector(".ec-plot")!
    const box = plot.getBoundingClientRect()
    const all: Array<number> = []
    let seen = 0
    for (let i = 0; i < 90; i++) {
      // The chart hears of the pointer in the next frame. What runs between two callbacks of that frame is its work.
      let from = 0
      requestAnimationFrame(() => (from = performance.now()))
      plot.dispatchEvent(
        new PointerEvent("pointermove", { bubbles: true, clientX: box.left + 4 + (i * (box.width - 8)) / 90, clientY: box.top + 40, pointerType: "mouse" })
      )
      await new Promise<void>((resolve) => requestAnimationFrame(() => {
        const wait = new MessageChannel()
        wait.port1.onmessage = () => {
          settle()
          if (i > 15) all.push(performance.now() - from)
          resolve()
        }
        wait.port2.postMessage(0)
      }))
      seen = Math.max(seen, root.querySelectorAll(".ec-reading, .ec-chip").length)
    }
    return { p50: at(all, 0.5), p95: at(all, 0.95), charts: seen }
  },
  /** From new columns of numbers to paths: what a live chart or a zoom costs on each frame. */
  scene: (rows: number) => {
    const xs = Float64Array.from({ length: rows }, (_, i) => i)
    const ys = [1, 2, 3].map((seed) => wave(rows, seed, 40 * seed))
    // Columns that the library has not seen, as new data is.
    const fresh = Array.from({ length: 6 }, () => ys.map((y) => y.slice()))
    const make = (i = 0) => Chart.make(xs, { x: Chart.number(xs), marks: fresh[i % 6]!.map((y, k) => Chart.line({ name: String(k), y })) })
    const time = (run: (i: number) => void) => {
      const all: Array<number> = []
      for (let i = 0; i < 24; i++) {
        const from = performance.now()
        run(i)
        if (i > 5) all.push(performance.now() - from)
      }
      return at(all, 0.5)
    }
    const chart = make()
    const size = { width: 600, height: 240 }
    return {
      newData: time((i) => Scene.make(make(i), size)),
      zoom: time((i) => Scene.make(chart, size, { from: rows * 0.001 * (i + 1), to: rows * (1 - 0.001 * (i + 1)) })),
      zoomToHalf: time((i) => Scene.make(chart, size, { from: rows * 0.25 + i, to: rows * 0.75 + i }))
    }
  }
}
export type Speed = typeof speed
Object.assign(window, { speed })
