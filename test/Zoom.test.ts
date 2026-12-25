import { assert, describe, it, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import * as zoom from "../src/internal/zoom.ts"
import { Chart, Figure, Follow, Followed, GroupEvents, hiddenAfter, Plot, PlotEvents, PlotGroup } from "../src/index.ts"

const Real = Schema.Int.check(Schema.isBetween({ minimum: -1000, maximum: 1000 }))

describe("a window", () => {
  it.prop("never leaves the whole, is never too small, and is null for all of it", [Real, Real, Real, Schema.Literals([0.001, 0.5, 2, 50])], ([one, other, at, by]) => {
    const whole = { from: -100, to: 100 }
    const next = zoom.kept(zoom.scaled({ from: Math.min(one, other), to: Math.max(one, other) }, at, by), whole, 5)
    if (next === null) return
    assert.isTrue(next.from >= -100 && next.to <= 100 + 1e-9 && next.to - next.from >= 5 - 1e-9 && next.to - next.from < 200)
  })

  it("keeps the place under the pointer where it is", () => {
    const next = zoom.scaled({ from: 0, to: 100 }, 25, 0.5)
    assert.strictEqual((25 - next.from) / (next.to - next.from), 0.25)
  })
})

const at = (count: number, from = 0) =>
  Chart.make(Array.from({ length: count }, (_, i) => from + i), { x: Chart.number((x) => x), marks: [Chart.line({ name: "A", y: (x) => x }), Chart.line({ name: "B", y: () => 5 })] })
const chart = at(101)
const plotOf = (name: string) => HtmlLocator.role("slider", { name })
const plot = plotOf("one")
const props = { chart, label: "one", zoom: true }
const reading = Locator.className("ec-reading")
const zoomed = (from: number, to: number) => PlotEvents.Zoomed({ window: { from, to } })
const tickOf = (text: string) => Locator.and(Locator.className("ec-tick"), Locator.text(text))

layer(TestHost.layer(), { buildPerTest: true })("zooming", (it) => {
  it.effect("shows what a drag marked, and tells it once, at the end", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, props)
      yield* play.mounted(Follow, Followed.Dragged({ from: 0.6, to: 0.3 }))
      yield* play.mounted(Follow, Followed.Dragged({ from: 0.6, to: 0.2 }))
      yield* play.expect(Locator.className("ec-part")).toHaveText("20 – 60")
      assert.deepStrictEqual(play.root.emitted, [])
      yield* play.mounted(Follow, Followed.Dropped())
      yield* play.expect(Locator.className("ec-part")).toBeAbsent()
      assert.deepStrictEqual(play.root.emitted, [zoomed(20, 60)])
      yield* play.mounted(Follow, Followed.PressedTwice())
      assert.deepStrictEqual(play.root.emitted.slice(1), [PlotEvents.Zoomed({ window: null })])
    }))

  it.effect("forgets a drag that was given up", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, props)
      yield* play.mounted(Follow, Followed.Dragged({ from: 0.2, to: 0.6 }))
      yield* play.mounted(Follow, Followed.GaveUp())
      yield* play.mounted(Follow, Followed.Dropped())
      assert.deepStrictEqual(play.root.emitted, [])
    }))

  it.effect("tells the wheel only when it has stopped", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, props)
      yield* play.mounted(Follow, Followed.Wheeled({ across: 0.5, by: 0.5, sideways: 0 }))
      yield* play.mounted(Follow, Followed.Wheeled({ across: 0.5, by: 0.8, sideways: 0 }))
      assert.deepStrictEqual(play.root.emitted, [])
      yield* play.mounted(Follow, Followed.Rested())
      assert.deepStrictEqual(play.root.emitted, [zoomed(30, 70)])
      yield* play.mounted(Follow, Followed.Wheeled({ across: 0.5, by: 1, sideways: 0.25 }))
      yield* play.mounted(Follow, Followed.Rested())
      assert.deepStrictEqual(play.root.emitted.slice(1), [zoomed(40, 80)])
      yield* play.mounted(Follow, Followed.Wheeled({ across: 0.5, by: 100, sideways: 0 }))
      yield* play.mounted(Follow, Followed.Rested())
      assert.deepStrictEqual(play.root.emitted.slice(2), [PlotEvents.Zoomed({ window: null })])
    }))

  it.effect("works with the keys, and follows the row that is read", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, props)
      yield* play.focus(plot)
      yield* play.keydown(plot, "Home")
      yield* play.keydown(plot, "+")
      assert.deepStrictEqual(play.root.emitted.slice(-1), [zoomed(0, 50)])
      yield* play.keydown(plot, "End")
      yield* play.expect(plot).toHaveAttribute("aria-valuetext", "100, A: 100, B: 5")
      yield* play.expect(tickOf("100")).toExist()
      yield* play.keydown(plot, "0")
      assert.deepStrictEqual(play.root.emitted.slice(-1), [PlotEvents.Zoomed({ window: null })])
    }))

  it.effect("does nothing without zoom", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart, label: "one" })
      yield* play.focus(plot)
      yield* play.keydown(plot, "Home")
      const before = play.root.emitted.length
      yield* play.expect(tickOf("100")).toExist()
      assert.strictEqual(play.root.emitted.length, before)
      yield* play.expectMount(Follow({ zoom: false, isZoomed: false, from: 0, to: 100 }))
    }))

  it.effect("only tells it when the owner decides what is in view", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { ...props, window: { from: 0, to: 10 } })
      yield* play.mounted(Follow, Followed.Dragged({ from: 0.2, to: 0.6 }))
      yield* play.mounted(Follow, Followed.Dropped())
      assert.deepStrictEqual(play.root.emitted, [zoomed(2, 6)])
      yield* play.expect(tickOf("10")).toExist()
    }))

  it.effect("says that there is nothing in the part that its owner shows, and has a button for all of it", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { ...props, window: { from: 500, to: 600 } })
      yield* play.expect(Locator.className("ec-empty")).toHaveText("No data")
      yield* play.expect(tickOf("100")).toBeAbsent()
      yield* play.click(HtmlLocator.role("button", { name: "Show all" }))
      assert.deepStrictEqual(play.root.emitted[0], PlotEvents.Zoomed({ window: null }))
    }))
})

layer(TestHost.layer(), { buildPerTest: true })("a group", (it) => {
  const Pair = Html.component({ name: "Pair", props: Schema.Struct({ other: Chart.ChartSchema }), model: Schema.Null, message: Schema.Struct({ told: GroupEvents }), events: Schema.Struct({ told: GroupEvents }) }).make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) =>
      PlotGroup(h, {
        props: { zoom: true },
        onEmit: (event) => ({ told: event }),
        view: () => h.div.children(
          h.div.class("one").children(Figure(h, { key: "one", props: { chart, label: "one" } })),
          h.div.class("two").children(Figure(h, { key: "two", props: { chart: h.props.other, label: "two" } }))
        )
      })
  })
  const inside = (name: string, locator: Locator.Locator) => Locator.inside(Locator.className(name), locator)

  it.effect("reads the same place in every chart, and tells it once", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pair, { other: at(101) })
      yield* play.mounted(plotOf("one"), Follow, Followed.Moved({ across: 0.4, down: 0 }))
      yield* play.expect(inside("two", reading)).toBeAbsent()
      yield* play.expect(inside("two", Locator.className("ec-chip"))).toHaveText("405")
      yield* play.mounted(plotOf("one"), Follow, Followed.Left())
      yield* play.expect(reading).toBeAbsent()
      assert.deepStrictEqual(play.root.emitted, [{ told: GroupEvents.Read({ x: 40 }) }, { told: GroupEvents.Read({ x: null }) }])
    }))

  it.effect("knows which chart the pointer is on", () =>
    Effect.gen(function*() {
      const Here = Html.component({ name: "Here", model: Schema.Null, message: Schema.Never }).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) =>
          PlotGroup(h, {
            view: ({ x }) =>
              h.div.children(
                h.p.class("at").children(String(x)),
                ["one", "two"].map((label) =>
                  Plot(h, { key: label, props: { chart, label }, view: ({ area, isHere, reading }) => h.div.children(area(h.div), h.p.class(label).children(`${isHere} ${reading?.text}`)) })
                )
              )
          })
      })
      const play = yield* HtmlPlay.make(Here, {})
      yield* play.mounted(plotOf("two"), Follow, Followed.Moved({ across: 0.4, down: 0 }))
      yield* play.expect(Locator.className("at")).toHaveText("40")
      yield* play.expect(Locator.className("one")).toHaveText("false 40")
      yield* play.expect(Locator.className("two")).toHaveText("true 40")
    }))

  it.effect("says nothing for a chart that has no row there, and still shows the place", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pair, { other: at(31) })
      yield* play.mounted(plotOf("one"), Follow, Followed.Moved({ across: 0.31, down: 0 }))
      yield* play.expect(inside("two", Locator.className("ec-chip"))).toHaveText("305")
      yield* play.mounted(plotOf("one"), Follow, Followed.Moved({ across: 0.6, down: 0 }))
      yield* play.expect(inside("two", Locator.className("ec-chip"))).toBeAbsent()
      yield* play.expect(inside("two", Locator.className("ec-cursor"))).toBeAbsent()
      yield* play.expect(inside("one", reading)).toExist()
    }))

  it.effect("zooms every chart with a drag on one, and tells it once", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pair, { other: at(101) })
      yield* play.mounted(plotOf("two"), Follow, Followed.Dragged({ from: 0.2, to: 0.6 }))
      yield* play.expect(Locator.className("ec-marked")).toHaveCount(2)
      yield* play.mounted(plotOf("two"), Follow, Followed.Dropped())
      yield* play.expect(inside("one", tickOf("60"))).toExist()
      yield* play.expect(inside("one", tickOf("100"))).toBeAbsent()
      assert.deepStrictEqual(play.root.emitted, [{ told: GroupEvents.Zoomed({ window: { from: 20, to: 60 } }) }])
    }))
})

layer(TestHost.layer(), { buildPerTest: true })("the legend", (it) => {
  const button = (name: string) => HtmlLocator.role("button", { name })
  const mark = (name: string) => Locator.attr("data-mark", name)

  it.effect("shows only the mark that is pressed, then all again", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, props)
      yield* play.click(button("B"))
      yield* play.expect(mark("A")).toBeAbsent()
      yield* play.expect(button("A")).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(tickOf("100")).toExist()
      yield* play.click(button("B"))
      yield* play.expect(mark("A")).toExist()
    }))

  it("hides one more with a second key, and never the last one", () => {
    const names = ["A", "B", "C"]
    assert.deepStrictEqual(hiddenAfter(names, [], "B", false), ["A", "C"])
    assert.deepStrictEqual(hiddenAfter(names, ["A", "C"], "B", false), [])
    assert.deepStrictEqual(hiddenAfter(names, ["A", "C"], "A", false), ["B", "C"])
    assert.deepStrictEqual(hiddenAfter(names, ["A"], "B", true), ["A", "B"])
    assert.deepStrictEqual(hiddenAfter(names, ["A", "B"], "A", true), ["B"])
    assert.deepStrictEqual(hiddenAfter(names, ["A", "B"], "C", true), [])
  })
})
