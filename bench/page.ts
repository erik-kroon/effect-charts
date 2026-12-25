import { Effect, Layer, Schema } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { UiSchema } from "effect/ui"
import { latency, wave } from "../demo/data.ts"
import { Chart, Figure, Scene } from "../src/index.ts"

// What `speed.mjs` measures, in a page. Every number is script and layout, up to where the page could be painted.

const frame = () => new Promise<number>((resolve) => requestAnimationFrame(() => resolve(performance.now())))
const at = (all: Array<number>, part: number) => all.sort((one, other) => one - other)[Math.floor(all.length * part)]!
const settle = () => void document.body.getBoundingClientRect()

/** Many finished charts on one page, with or without one cursor over all of them. */
const Message = UiSchema.TaggedEnum({ Read: { x: Schema.NullOr(Schema.Number) } })
const pageOf = (charts: ReadonlyArray<Chart.Chart>, isLinked: boolean) =>
  Html.component({ name: "Page", model: Schema.Struct({ x: Schema.NullOr(Schema.Number) }), message: Message }).make({
    init: () => ({ x: null }),
    update: ($, { x }) => $.evolve({ x }),
    view: (h, { x }) =>
      h.div.children(charts.map((chart, i) =>
        Figure(h, {
          key: String(i),
          props: { chart, label: `Chart ${i}`, ...(isLinked && { reading: x }) },
          onEmit: { Read: ({ x }) => (isLinked ? Message.Read({ x }) : undefined), StoppedReading: () => (isLinked ? Message.Read({ x: null }) : undefined) }
        })
      ))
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
  move: async (count: number, rows: number, isLinked: boolean) => {
    const { root } = await mount(pageOf(Array.from({ length: count }, (_, i) => latency(rows, i + 1)), isLinked), count)
    await frame()
    await frame()
    const plot = root.querySelector(".ec-plot")!
    const box = plot.getBoundingClientRect()
    const all: Array<number> = []
    let seen = 0
    for (let i = 0; i < 90; i++) {
      // The chart hears of the pointer in the next frame. What runs between two callbacks of that frame is its work.
      let from = 0
      requestAnimationFrame(() => (from = performance.now()))
      plot.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: box.left + 10 + i * 5, clientY: box.top + 40, pointerType: "mouse" }))
      await new Promise<void>((resolve) => requestAnimationFrame(() => {
        const wait = new MessageChannel()
        wait.port1.onmessage = () => {
          settle()
          if (i > 15) all.push(performance.now() - from)
          resolve()
        }
        wait.port2.postMessage(0)
      }))
      seen = Math.max(seen, root.querySelectorAll(".ec-reading").length)
    }
    root.remove()
    return { p50: at(all, 0.5), p95: at(all, 0.95), charts: seen }
  },
  /** From new columns of numbers to paths: what a live chart or a zoom costs on each frame. */
  scene: (rows: number) => {
    const xs = Float64Array.from({ length: rows }, (_, i) => i)
    const ys = [1, 2, 3].map((seed) => wave(rows, seed, 40 * seed))
    const make = () => Chart.make(xs, { x: Chart.number(xs), marks: ys.map((y, i) => Chart.line({ name: String(i), y })) })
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
      newData: time(() => Scene.make(make(), size)),
      zoom: time((i) => Scene.make(chart, size, { from: rows * 0.001 * (i + 1), to: rows * (1 - 0.001 * (i + 1)) })),
      zoomToHalf: time((i) => Scene.make(chart, size, { from: rows * 0.25 + i, to: rows * 0.75 + i }))
    }
  }
}
export type Speed = typeof speed
Object.assign(window, { speed })
