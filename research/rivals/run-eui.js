// The same core drawn by Effect UI: 20 charts in one component tree, a hover that goes through the Model.
import { Effect, Layer, Schema, Equal } from "effect"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { line, extent } from "../path.ts"
import { ticks, timeTicks, timeTexts, numberTexts } from "../scale.ts"
import { columns, W, H, colors } from "./data.js"
class Data { constructor(c) { this.c = c } ["~effect/Equal"](o) { return this === o } ["~effect/Hash"]() { return 1 } }
const DataSchema = Schema.declare((u) => u instanceof Data)
const scenes = new WeakMap()
const sceneOf = (data) => { if (scenes.has(data)) return scenes.get(data); const { xs, ys } = data.c; let hi = 0; for (const y of ys) hi = Math.max(hi, extent(y, 0, y.length)[1]); const v = { width: W, height: H, fromX: xs[0], toX: xs[xs.length - 1], fromY: 0, toY: hi }; const s = { d: ys.map((y) => line(xs, y, v, "straight")), y: numberTexts(ticks(0, hi, 5), "en"), x: timeTexts(timeTicks(v.fromX, v.toX, 6), "en") }; scenes.set(data, s); return s }
const Message = UiSchema.TaggedEnum({ Moved: { x: Schema.Number } })
const marks = (h, s) => h.svg.attrs({ viewBox: `0 0 ${W} ${H}`, width: `${W}`, height: `${H}`, fill: "none" }).children(...s.d.map((d, i) => h.path.attrs({ d, stroke: colors[i], "stroke-width": "2" })))
const axes = (h, s) => h.div.children(...s.y.map((t) => h.span(t)), ...s.x.map((t) => h.span(t)))
const Chart = Html.component({ name: "Chart", props: Schema.Struct({ data: DataSchema }), model: Schema.Struct({ x: Schema.Number }), message: Message }).make({
  init: () => ({ x: -1 }), update: { Moved: ($, { x }) => $.evolve({ x }) },
  view: (h, model) => { const s = sceneOf(h.props.data); return h.div.class("eui").on("pointermove", ({ x }) => Message.Moved({ x })).children(h.lazy(marks, s), h.lazy(axes, s), model.x >= 0 && h.div.class("tip").style({ position: "absolute", transform: `translateX(${model.x}px)` }).children(...colors.map((c, i) => h.div(h.b(String(h.props.data.c.ys[i][Math.min(h.props.data.c.xs.length - 1, Math.round(model.x))]))))) ) }
})
const App = Html.component({ name: "App", props: Schema.Struct({ all: Schema.Array(DataSchema) }), model: Schema.Null, message: Schema.Never }).make({ init: () => null, update: ($) => $.model, view: (h) => h.div.children(...h.props.all.map((data, i) => Chart(h, { key: String(i), props: { data } }))) })
export const euiMany = (el, n, count) => { const all = Array.from({ length: count }, (_, i) => new Data(columns(n, i + 1))); const t = performance.now(); Effect.runFork(Layer.launch(BrowserHost.mount(App, { all }, el))); return t }
