import { assert, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Chart, Figure, PlotGroup, Scene, zoom } from "../src/index.ts"
import { hear } from "./follow.ts"

// What agents ran into that had only the documents, and wrote charts that nobody had shown them.

const day = 86_400_000
const size = { width: 640, height: 240 }
const reading = Locator.className("ec-reading")
const x = Chart.time((i: number) => i * day)

layer(TestHost.layer(), { buildPerTest: true })("charts of somebody new", (it) => {
  it.effect("a line and bars of the same days stand under each other in a group, and a domain that is given stays", () =>
    Effect.gen(function*() {
      const days = [0, 1, 2, 3, 4]
      const line = Chart.make(days, { x, marks: [Chart.line({ name: "A", y: (i) => i })] })
      const bars = Chart.make(days, { x, marks: [Chart.bar({ name: "B", y: (i) => i })] })
      const exact = Chart.make(days, { x: Chart.time((i: number) => i * day, { domain: [0, 4 * day] }), marks: [Chart.line({ name: "C", y: (i) => i })] })
      const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) => PlotGroup(h, { props: { zoom }, view: () => h.div.children(...Object.entries({ line, bars, exact }).map(([name, chart]) => h.div.key(name).class(name).children(Figure(h, { key: name, props: { chart, label: name } })))) })
      })
      const play = yield* HtmlPlay.make(Page, {})
      const startOf = (name: string) => play.root.get(Locator.inside(Locator.className(name), Locator.className("ec-line"))).attrs?.["d"]
      // Five days with half a day more on each side, in 640 pixels.
      assert.match(startOf("line")!, /^M64 /)
      assert.match(startOf("exact")!, /^M0 /)
    }))

  it.effect("the box says a stack in the order of the picture, also under zero", () =>
    Effect.gen(function*() {
      const parts = { Water: 5, Sun: 7, Pumps: -2, Export: -3 }
      const chart = Chart.make([0, 1, 2], { x, marks: Object.entries(parts).map(([name, value]) => Chart.area({ name, stack: value < 0 ? "out" : "in", y: () => value })) })
      const { items } = Scene.read(Scene.make(chart, size), 1)!
      const seen = [...items].sort((one, other) => one.place! - other.place!).map(({ name }) => name)
      assert.deepStrictEqual(seen, ["Sun", "Water", "Pumps", "Export"])
      const play = yield* HtmlPlay.make(Figure, { chart, label: "T" })
      yield* hear(play, { _tag: "Moved", across: 0.5, down: 0.5 } as never)
      yield* play.expect(reading).toHaveText("Jan 2, 1970Sun7Water5Pumps-2Export-3")
    }))
})
