import { assert, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Chart, Figure, Follow, Followed, GroupEvents, Pie, PlotEvents, PlotGroup, Shares } from "../src/index.ts"

// What happens when data, props and charts change while a person is using them.

const reading = Locator.className("ec-reading")
const plotOf = (name: string) => HtmlLocator.role("slider", { name })
const at = (count: number, from = 0, names = ["A"]) =>
  Chart.make(Array.from({ length: count }, (_, i) => from + i), { x: Chart.number((x) => x), marks: names.map((name, k) => Chart.line({ name, y: (x: number) => x + k })) })
const inside = (name: string, locator: Locator.Locator) => Locator.inside(Locator.className(name), locator)
const tick = (text: string) => Locator.and(Locator.className("ec-tick"), Locator.text(text))

const Message = UiSchema.TaggedEnum({ ClickedNext: {} })
type Message = typeof Message.Type

/** Something that shows one thing, and after a press another. */
const swap = <C>(view: (h: Html.H<Message>, isLater: boolean) => C) =>
  Html.component({ name: "Swap", model: Schema.Boolean, message: Message }).make({
    init: () => false,
    update: () => true,
    view: (h, isLater) => h.div.children(h.button.class("next").on("click", Message.ClickedNext()).children("Next"), h.div.children(view(h, isLater) as never))
  })
const quiet = { onEmit: () => undefined }

const Pair = Html.component({ name: "Pair", props: Schema.Struct({ one: Chart.ChartSchema, two: Chart.ChartSchema }), model: Schema.Null, message: Schema.Struct({ told: GroupEvents }), events: Schema.Struct({ told: GroupEvents }) }).make({
  init: () => null, update: ($, message) => $.emit(message),
  view: (h) => PlotGroup(h, { props: { zoom: true }, onEmit: (event) => ({ told: event }), view: () => h.div.children(
    h.div.class("one").children(Figure(h, { key: "one", props: { chart: h.props.one, label: "one" } })),
    h.div.class("two").children(Figure(h, { key: "two", props: { chart: h.props.two, label: "two" } }))) })
})

layer(TestHost.layer(), { buildPerTest: true })("a chart that changes", (it) => {
  const Goes = swap((h, isLater) => PlotGroup(h, { props: { zoom: true }, ...quiet, view: () => h.div.children(
    h.div.class("one").children(Figure(h, { key: "one", props: { chart: at(101), label: "one" }, ...quiet })),
    !isLater && h.div.class("two").children(Figure(h, { key: "two", props: { chart: at(101), label: "two" }, ...quiet }))) }))

  it.effect("a chart that goes away while it is read leaves nothing in the group", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Goes, {})
      yield* play.mounted(plotOf("two"), Follow, Followed.Moved({ across: 0.4, down: 0 }))
      yield* play.click(Locator.className("next"))
      yield* play.expect(plotOf("two")).toBeAbsent()
      yield* play.expect(reading).toBeAbsent()
    }))

  it.effect("a chart that goes away during a drag leaves no mark in the group", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Goes, {})
      yield* play.mounted(plotOf("two"), Follow, Followed.Dragged({ from: 0.2, to: 0.6 }))
      yield* play.click(Locator.className("next"))
      yield* play.expect(Locator.className("ec-marked")).toBeAbsent()
    }))

  it.effect("a chart that goes away while the wheel turns does not lock the zoom", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Goes, {})
      yield* play.mounted(plotOf("two"), Follow, Followed.Wheeled({ across: 0.5, by: 0.5, sideways: 0 }))
      yield* play.click(Locator.className("next"))
      yield* play.focus(plotOf("one"))
      yield* play.keydown(plotOf("one"), "0")
      yield* play.expect(inside("one", tick("100"))).toExist()
    }))

  it.effect("new data without the only mark that is shown still shows something", () =>
    Effect.gen(function*() {
      const One = swap((h, isLater) => Figure(h, { props: { chart: at(5, 0, isLater ? ["B", "C"] : ["A", "B", "C"]), label: "one" }, ...quiet }))
      const play = yield* HtmlPlay.make(One, {})
      yield* play.click(HtmlLocator.role("button", { name: "A" }))
      yield* play.click(Locator.className("next"))
      yield* play.expect(Locator.className("ec-mark")).toExist()
    }))

  it.effect("a ring whose read part is gone says the total", () =>
    Effect.gen(function*() {
      const of = (names: ReadonlyArray<string>) => Shares.make(names, { name: (n) => n, value: (n) => n.length, inOrder: true })
      const [first, second] = [of(["Chrome", "Firefox"]), of(["Chrome", "Safari!"])]
      const One = swap((h, isLater) => Pie(h, { props: { shares: isLater ? second : first, label: "one", hole: true }, ...quiet }))
      const play = yield* HtmlPlay.make(One, {})
      yield* play.focus(plotOf("one"))
      yield* play.keydown(plotOf("one"), "End")
      yield* play.expect(Locator.className("ec-amount")).toHaveText("7")
      yield* play.click(Locator.className("next"))
      yield* play.expect(Locator.className("ec-amount")).toHaveText("13")
    }))

  it.effect("the keys can always zoom out again", () =>
    Effect.gen(function*() {
      const rows = [...Array.from({ length: 10 }, (_, i) => i), ...Array.from({ length: 10 }, (_, i) => 90 + i)]
      const chart = Chart.make(rows, { x: Chart.number((x) => x), marks: [Chart.line({ name: "A", y: (x) => x })] })
      const play = yield* HtmlPlay.make(Figure, { chart, label: "one", zoom: true })
      yield* play.focus(plotOf("one"))
      yield* play.keydown(plotOf("one"), "Escape")
      yield* play.keydown(plotOf("one"), "+")
      yield* play.keydown(plotOf("one"), "+")
      yield* play.expect(plotOf("one")).toHaveAttribute("tabindex", "0")
    }))

  it.effect("the keys go past two rows at one place when the owner keeps what is read", () =>
    Effect.gen(function*() {
      const chart = Chart.make([0, 1, 1, 2], { x: Chart.number((x) => x), marks: [Chart.line({ name: "A", y: (_, i) => i })] })
      const Owner = Html.component({ name: "Owner", model: Schema.NullOr(Schema.Number), message: UiSchema.TaggedEnum({ Read: { x: Schema.NullOr(Schema.Number) } }) }).make({
        init: () => 0, update: (_, { x }) => x,
        view: (h, x) => Figure(h, { props: { chart, label: "one", reading: x }, onEmit: (event) => (event._tag === "Read" ? { _tag: "Read" as const, x: event.x } : undefined) })
      })
      const play = yield* HtmlPlay.make(Owner, {})
      yield* play.focus(plotOf("one"))
      for (let i = 0; i < 6; i++) yield* play.keydown(plotOf("one"), "ArrowRight")
      yield* play.expect(plotOf("one")).toHaveAttribute("aria-valuenow", "4")
    }))

  it.effect("a drag keeps the place where it began when new data comes", () =>
    Effect.gen(function*() {
      const One = swap((h, isLater) => Figure(h, { props: { chart: isLater ? at(101, 50) : at(101), label: "one", zoom: true }, ...quiet }))
      const play = yield* HtmlPlay.make(One, {})
      yield* play.mounted(Follow, Followed.Dragged({ from: 0.6, to: 0.8 }))
      yield* play.expect(Locator.className("ec-part")).toHaveText("60 – 80")
      yield* play.click(Locator.className("next"))
      yield* play.mounted(Follow, Followed.Dragged({ from: 0.6, to: 0.8 }))
      yield* play.expect(Locator.className("ec-part")).toHaveText("60 – 130")
    }))

  it.effect("a chart that may no longer be zoomed shows all of it", () =>
    Effect.gen(function*() {
      const chart = at(101)
      const One = swap((h, isLater) => Figure(h, { props: { chart, label: "one", zoom: !isLater }, ...quiet }))
      const play = yield* HtmlPlay.make(One, {})
      yield* play.focus(plotOf("one"))
      yield* play.keydown(plotOf("one"), "+")
      yield* play.click(Locator.className("next"))
      yield* play.expect(tick("0")).toExist()
    }))

  it.effect("the keys go on from the row they read, after the pointer was on another chart", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pair, { one: at(101), two: at(101) })
      yield* play.focus(plotOf("one"))
      yield* play.keydown(plotOf("one"), "Home")
      yield* play.keydown(plotOf("one"), "ArrowRight")
      yield* play.mounted(plotOf("two"), Follow, Followed.Moved({ across: 0.4, down: 0 }))
      yield* play.mounted(plotOf("two"), Follow, Followed.Left())
      yield* play.keydown(plotOf("one"), "ArrowRight")
      yield* play.expect(plotOf("one")).toHaveAttribute("aria-valuenow", "3")
    }))

  it.effect("leaving the focus of one chart does not end what the pointer reads on another", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pair, { one: at(101), two: at(101) })
      yield* play.focus(plotOf("one"))
      yield* play.mounted(plotOf("two"), Follow, Followed.Moved({ across: 0.4, down: 0 }))
      yield* play.blur(plotOf("one"))
      yield* play.expect(inside("two", reading)).toExist()
    }))

  it.effect("one row is told once when the owner reads nothing", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart: at(5), label: "one", reading: null })
      for (const across of [0.01, 0.02, 0.03, 0.04]) yield* play.mounted(Follow, Followed.Moved({ across, down: 0.5 }))
      assert.deepStrictEqual(play.root.emitted, [PlotEvents.Read({ row: 0, x: 0 })])
    }))

  it.effect("a drag over all of a short chart zooms the long one to it", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pair, { one: at(31), two: at(101) })
      yield* play.mounted(plotOf("one"), Follow, Followed.Dragged({ from: 0, to: 1 }))
      yield* play.expect(inside("one", Locator.className("ec-part"))).toHaveText("0 – 30")
      // The dates stand once, on the chart that is dragged on. The other shows where.
      yield* play.expect(inside("two", Locator.className("ec-part"))).toBeAbsent()
      yield* play.expect(inside("two", Locator.className("ec-marked"))).toExist()
      yield* play.mounted(plotOf("one"), Follow, Followed.Dropped())
      assert.deepStrictEqual(play.root.emitted, [{ told: GroupEvents.Zoomed({ window: { from: 0, to: 30 } }) }])
    }))

  it.effect("the table opens for a period that has not ended", () =>
    Effect.gen(function*() {
      const chart = Chart.make([0, 1, 2], { x: Chart.time((m) => Date.UTC(2026, m)), marks: [Chart.line({ name: "A", y: (x) => x })], periods: [{ name: "Incident", from: Date.UTC(2026, 1), to: Infinity }] })
      const play = yield* HtmlPlay.make(Figure, { chart, label: "one" })
      yield* play.expect(Locator.attr("data-period", "Incident")).toExist()
      yield* play.fire(Locator.tag("details"), "toggle", { open: true, wasOpen: false })
      yield* play.expect(Locator.tag("table")).toExist()
    }))

  it.effect("a drag shows only what it marked, also when the rows are uneven", () =>
    Effect.gen(function*() {
      const rows = [0, 1, 2, 3, 4, 5, 6, 7, 8, 1000]
      const chart = Chart.make(rows, { x: Chart.number((x) => x), marks: [Chart.line({ name: "A", y: (x) => x })] })
      const play = yield* HtmlPlay.make(Figure, { chart, label: "one", zoom: true })
      yield* play.mounted(Follow, Followed.Dragged({ from: 0, to: 0.01 }))
      yield* play.mounted(Follow, Followed.Dropped())
      assert.deepStrictEqual(play.root.emitted, [PlotEvents.Zoomed({ window: { from: 0, to: 10 } })])
    }))

  it.effect("a zoom onto one bin reads that bin", () =>
    Effect.gen(function*() {
      const chart = Chart.make([1000, 5, 2000], { x: Chart.number((_, i) => i * 10, { to: (_, i) => i * 10 + 10 }), marks: [Chart.bar({ name: "A", y: (v) => v })] })
      const play = yield* HtmlPlay.make(Figure, { chart, label: "one", window: { from: 10, to: 20 } })
      yield* play.expect(plotOf("one")).toHaveAttribute("aria-valuetext", "10 – 20, A: 5")
    }))

  it.effect("two incidents with one name, zoomed", () =>
    Effect.gen(function*() {
      const chart = Chart.make([0, 1, 2, 3, 4, 5], { x: Chart.number((x) => x), marks: [Chart.line({ name: "A", y: (x) => x })], periods: [{ name: "Incident", from: 0.5, to: 3 }, { name: "Incident", from: 1, to: 4 }] })
      const play = yield* HtmlPlay.make(Figure, { chart, label: "one", zoom: true })
      yield* play.expect(plotOf("one")).toExist()
      yield* play.mounted(Follow, Followed.Dragged({ from: 0.4, to: 1 }))
      yield* play.mounted(Follow, Followed.Dropped())
      yield* play.expect(plotOf("one")).toExist()
    }))

  it.effect("a ring whose part under the pointer is gone fades nothing, and says the total", () =>
    Effect.gen(function*() {
      const of = (names: ReadonlyArray<string>) => Shares.make(names, { name: (n) => n, value: (n) => n.length, inOrder: true })
      const [first, second] = [of(["Chrome", "Firefox"]), of(["Chrome", "Safari!"])]
      const One = swap((h, isLater) => Pie(h, { props: { shares: isLater ? second : first, label: "one", hole: true }, ...quiet }))
      const play = yield* HtmlPlay.make(One, {})
      yield* play.mounted(Follow, Followed.Moved({ across: 0.1, down: 0.5 }))
      yield* play.expect(Locator.className("ec-amount")).toHaveText("7")
      yield* play.click(Locator.className("next"))
      yield* play.expect(Locator.attr("data-faded", "")).toHaveCount(0)
      yield* play.expect(Locator.className("ec-amount")).toHaveText("13")
    }))

  it.effect("a group goes where the pointer is, and not where the keys are on another chart", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pair, { one: at(101), two: at(101) })
      yield* play.focus(plotOf("one"))
      yield* play.mounted(plotOf("two"), Follow, Followed.Moved({ across: 0.4, down: 0 }))
      yield* play.mounted(plotOf("two"), Follow, Followed.Left())
      assert.deepStrictEqual(play.root.emitted, [100, 40, 100].map((x) => ({ told: GroupEvents.Read({ x }) })))
    }))

  it.effect("a histogram beside charts over time is read and zoomed by itself", () =>
    Effect.gen(function*() {
      const times = Chart.make([0, 1, 2, 3].map((i) => Date.UTC(2026, i)), { x: Chart.time((each) => each), marks: [Chart.line({ name: "A", y: () => 1 })] })
      const play = yield* HtmlPlay.make(Pair, { one: times, two: at(101) })
      yield* play.mounted(plotOf("two"), Follow, Followed.Moved({ across: 0.4, down: 0 }))
      yield* play.expect(plotOf("two")).toHaveAttribute("aria-valuetext", "40, A: 40")
      yield* play.expect(inside("one", Locator.className("ec-cursor"))).toBeAbsent()
      yield* play.mounted(plotOf("one"), Follow, Followed.Dragged({ from: 0.3, to: 0.7 }))
      yield* play.mounted(plotOf("one"), Follow, Followed.Dropped())
      yield* play.expect(inside("two", tick("100"))).toExist()
      // An app that hears of a period from 30 to 70 would load the year 1970.
      yield* play.mounted(plotOf("two"), Follow, Followed.Dragged({ from: 0.3, to: 0.7 }))
      yield* play.mounted(plotOf("two"), Follow, Followed.Dropped())
      assert.strictEqual(play.root.emitted.length, 1)
    }))
})
