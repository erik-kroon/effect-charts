import { assert, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Chart, Figure, Followed, GroupEvents, Notes, Pie, Plot, PlotEvents, PlotGroup, Shares, zoom } from "../src/index.ts"
import { hear } from "./follow.ts"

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
  view: (h) => PlotGroup(h, { props: { zoom }, onEmit: (event) => ({ told: event }), view: () => h.div.children(
    h.div.class("one").children(Figure(h, { key: "one", props: { chart: h.props.one, label: "one" } })),
    h.div.class("two").children(Figure(h, { key: "two", props: { chart: h.props.two, label: "two" } }))) })
})

layer(TestHost.layer(), { buildPerTest: true })("a chart that changes", (it) => {
  const Goes = swap((h, isLater) => PlotGroup(h, { props: { zoom }, ...quiet, view: () => h.div.children(
    h.div.class("one").children(Figure(h, { key: "one", props: { chart: at(101), label: "one" }, ...quiet })),
    !isLater && h.div.class("two").children(Figure(h, { key: "two", props: { chart: at(101), label: "two" }, ...quiet }))) }))

  it.effect("a chart that goes away while it is read leaves nothing in the group", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Goes, {})
      yield* hear(play, Followed.Moved({ across: 0.4, down: 0 }), plotOf("two"))
      yield* play.click(Locator.className("next"))
      yield* play.expect(plotOf("two")).toBeAbsent()
      yield* play.expect(reading).toBeAbsent()
    }))

  it.effect("a chart that goes away during a drag leaves no mark in the group", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Goes, {})
      yield* hear(play, Followed.Dragged({ from: 0.2, to: 0.6 }), plotOf("two"))
      yield* play.click(Locator.className("next"))
      yield* play.expect(Locator.className("ec-marked")).toBeAbsent()
    }))

  it.effect("a chart that goes away while the wheel turns does not lock the zoom", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Goes, {})
      yield* hear(play, Followed.Wheeled({ across: 0.5, by: 0.5, sideways: 0 }), plotOf("two"))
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
      const play = yield* HtmlPlay.make(Figure, { chart, label: "one", zoom })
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
      const One = swap((h, isLater) => Figure(h, { props: { chart: isLater ? at(101, 50) : at(101), label: "one", zoom }, ...quiet }))
      const play = yield* HtmlPlay.make(One, {})
      yield* hear(play, Followed.Dragged({ from: 0.6, to: 0.8 }))
      yield* play.expect(Locator.className("ec-part")).toHaveText("60 – 80")
      yield* play.click(Locator.className("next"))
      yield* hear(play, Followed.Dragged({ from: 0.6, to: 0.8 }))
      yield* play.expect(Locator.className("ec-part")).toHaveText("60 – 130")
    }))

  it.effect("a chart that may no longer be zoomed shows all of it", () =>
    Effect.gen(function*() {
      const chart = at(101)
      const One = swap((h, isLater) => Figure(h, { props: { chart, label: "one", zoom: !isLater && zoom }, ...quiet }))
      const play = yield* HtmlPlay.make(One, {})
      yield* play.focus(plotOf("one"))
      yield* play.keydown(plotOf("one"), "+")
      yield* play.click(Locator.className("next"))
      yield* play.expect(tick("0")).toExist()
    }))

  it.effect("a drag is forgotten when the zoom is taken away, also when it comes back", () =>
    Effect.gen(function*() {
      const chart = at(101)
      const Flips = Html.component({ name: "Flips", model: Schema.Boolean, message: Schema.Literal("ClickedNext") }).make({
        init: () => true,
        update: ($) => !$.model,
        view: (h, isOn) => h.div.children(h.button.class("next").on("click", "ClickedNext").children("Next"), Figure(h, { props: { chart, label: "one", zoom: isOn && zoom } }))
      })
      const play = yield* HtmlPlay.make(Flips, {})
      yield* hear(play, Followed.Dragged({ from: 0.2, to: 0.6 }))
      yield* play.expect(Locator.className("ec-marked")).toExist()
      yield* play.click(Locator.className("next"))
      yield* hear(play, Followed.Dropped())
      yield* play.click(Locator.className("next"))
      yield* play.expect(Locator.className("ec-marked")).toBeAbsent()
      yield* play.expect(tick("100")).toExist()
    }))

  it.effect("the keys go on from the row they read, after the pointer was on another chart", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pair, { one: at(101), two: at(101) })
      yield* play.focus(plotOf("one"))
      yield* play.keydown(plotOf("one"), "Home")
      yield* play.keydown(plotOf("one"), "ArrowRight")
      yield* hear(play, Followed.Moved({ across: 0.4, down: 0 }), plotOf("two"))
      yield* hear(play, Followed.Left(), plotOf("two"))
      yield* play.keydown(plotOf("one"), "ArrowRight")
      yield* play.expect(plotOf("one")).toHaveAttribute("aria-valuenow", "3")
    }))

  it.effect("leaving the focus of one chart does not end what the pointer reads on another", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pair, { one: at(101), two: at(101) })
      yield* play.focus(plotOf("one"))
      yield* hear(play, Followed.Moved({ across: 0.4, down: 0 }), plotOf("two"))
      yield* play.blur(plotOf("one"))
      yield* play.expect(inside("two", reading)).toExist()
    }))

  it.effect("one row is told once when the owner reads nothing", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart: at(5), label: "one", reading: null })
      for (const across of [0.01, 0.02, 0.03, 0.04]) yield* hear(play, Followed.Moved({ across, down: 0.5 }))
      assert.deepStrictEqual(play.root.emitted, [PlotEvents.Read({ row: 0, x: 0 })])
    }))

  it.effect("a drag over all of a short chart zooms the long one to it", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pair, { one: at(31), two: at(101) })
      yield* hear(play, Followed.Dragged({ from: 0, to: 1 }), plotOf("one"))
      yield* play.expect(inside("one", Locator.className("ec-part"))).toHaveText("0 – 30")
      // The dates stand once, on the chart that is dragged on. The other shows where.
      yield* play.expect(inside("two", Locator.className("ec-part"))).toBeAbsent()
      yield* play.expect(inside("two", Locator.className("ec-marked"))).toExist()
      yield* hear(play, Followed.Dropped(), plotOf("one"))
      assert.deepStrictEqual(play.root.emitted, [{ told: GroupEvents.Zoomed({ window: { from: 0, to: 30 } }) }])
    }))

  it.effect("the table opens for a period that has not ended", () =>
    Effect.gen(function*() {
      const chart = Chart.make([0, 1, 2], { x: Chart.time((m) => Date.UTC(2026, m)), marks: [Chart.line({ name: "A", y: (x) => x })], notes: Notes.make({ periods: [{ name: "Incident", from: Date.UTC(2026, 1), to: Infinity }] }) })
      const play = yield* HtmlPlay.make(Figure, { chart, label: "one" })
      yield* play.expect(Locator.attr("data-period", "Incident")).toExist()
      yield* play.fire(Locator.tag("details"), "toggle", { open: true, wasOpen: false })
      yield* play.expect(Locator.tag("table")).toExist()
    }))

  it.effect("a drag shows only what it marked, also when the rows are uneven", () =>
    Effect.gen(function*() {
      const rows = [0, 1, 2, 3, 4, 5, 6, 7, 8, 1000]
      const chart = Chart.make(rows, { x: Chart.number((x) => x), marks: [Chart.line({ name: "A", y: (x) => x })] })
      const play = yield* HtmlPlay.make(Figure, { chart, label: "one", zoom })
      yield* hear(play, Followed.Dragged({ from: 0, to: 0.01 }))
      yield* hear(play, Followed.Dropped())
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
      const chart = Chart.make([0, 1, 2, 3, 4, 5], { x: Chart.number((x) => x), marks: [Chart.line({ name: "A", y: (x) => x })], notes: Notes.make({ periods: [{ name: "Incident", from: 0.5, to: 3 }, { name: "Incident", from: 1, to: 4 }] }) })
      const play = yield* HtmlPlay.make(Figure, { chart, label: "one", zoom })
      yield* play.expect(plotOf("one")).toExist()
      yield* hear(play, Followed.Dragged({ from: 0.4, to: 1 }))
      yield* hear(play, Followed.Dropped())
      yield* play.expect(plotOf("one")).toExist()
    }))

  it.effect("a ring whose part under the pointer is gone fades nothing, and says the total", () =>
    Effect.gen(function*() {
      const of = (names: ReadonlyArray<string>) => Shares.make(names, { name: (n) => n, value: (n) => n.length, inOrder: true })
      const [first, second] = [of(["Chrome", "Firefox"]), of(["Chrome", "Safari!"])]
      const One = swap((h, isLater) => Pie(h, { props: { shares: isLater ? second : first, label: "one", hole: true }, ...quiet }))
      const play = yield* HtmlPlay.make(One, {})
      yield* hear(play, Followed.Moved({ across: 0.1, down: 0.5 }))
      yield* play.expect(Locator.className("ec-amount")).toHaveText("7")
      yield* play.click(Locator.className("next"))
      yield* play.expect(Locator.attr("data-faded", "")).toHaveCount(0)
      yield* play.expect(Locator.className("ec-amount")).toHaveText("13")
    }))

  it.effect("a group goes where the pointer is, and not where the keys are on another chart", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pair, { one: at(101), two: at(101) })
      yield* play.focus(plotOf("one"))
      yield* hear(play, Followed.Moved({ across: 0.4, down: 0 }), plotOf("two"))
      yield* hear(play, Followed.Left(), plotOf("two"))
      assert.deepStrictEqual(play.root.emitted, [100, 40, 100].map((x) => ({ told: GroupEvents.Read({ x }) })))
    }))

  it.effect("a histogram beside charts over time is read and zoomed by itself", () =>
    Effect.gen(function*() {
      const times = Chart.make([0, 1, 2, 3].map((i) => Date.UTC(2026, i)), { x: Chart.time((each) => each), marks: [Chart.line({ name: "A", y: () => 1 })] })
      const play = yield* HtmlPlay.make(Pair, { one: times, two: at(101) })
      yield* hear(play, Followed.Moved({ across: 0.4, down: 0 }), plotOf("two"))
      yield* play.expect(plotOf("two")).toHaveAttribute("aria-valuetext", "40, A: 40")
      yield* play.expect(inside("one", Locator.className("ec-cursor"))).toBeAbsent()
      yield* hear(play, Followed.Dragged({ from: 0.3, to: 0.7 }), plotOf("one"))
      yield* hear(play, Followed.Dropped(), plotOf("one"))
      yield* play.expect(inside("two", tick("100"))).toExist()
      // An app that hears of a period from 30 to 70 would load the year 1970.
      yield* hear(play, Followed.Dragged({ from: 0.3, to: 0.7 }), plotOf("two"))
      yield* hear(play, Followed.Dropped(), plotOf("two"))
      assert.strictEqual(play.root.emitted.length, 1)
    }))

  const barsOf = (stack: boolean, ...marks: ReadonlyArray<readonly [name: string, value: number]>) =>
    Chart.make([0, 1, 2], { x: Chart.category((i: number) => `c${i}`), marks: marks.map(([name, value]) => Chart.bar<number>({ name, y: () => value, ...(stack && { stack: "s" }) })) })
  const pressedOn = (chart: Chart.Chart, ...places: ReadonlyArray<readonly [across: number, down: number]>) =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart, label: "one" })
      for (const [across, down] of places) yield* hear(play, Followed.Pressed({ across, down }))
      return play.root.emitted.map((event) => (event._tag === "Pressed" ? event.name : event._tag))
    })

  it.effect("the part of a stack that is pressed is the one that the pointer is in", () =>
    Effect.gen(function*() {
      // What is nothing has no part. It would else win from the part that its line lies on.
      const calm = Chart.make([0, 1, 2], { x: Chart.category((i: number) => `c${i}`), y: { domain: [0, 20] }, marks: [["ok", 10], ["error", 0]].map(([name, value]) => Chart.bar<number>({ name: name as string, stack: "s", y: () => value as number })) })
      assert.deepStrictEqual(yield* pressedOn(calm, [0.5, 0.6], [0.5, 0.48]), ["ok", "ok"])
      assert.deepStrictEqual(yield* pressedOn(barsOf(true, ["in", 50], ["out", -50]), [0.5, 0.3], [0.5, 0.7]), ["in", "out"])
      assert.deepStrictEqual(yield* pressedOn(barsOf(true, ["low", 5], ["high", 5]), [0.5, 0.9], [0.5, 0.1]), ["low", "high"])
    }))

  it.effect("of two bars beside each other, the one that is pressed is the one under the pointer, from its foot to its top", () =>
    Effect.gen(function*() {
      const chart = barsOf(false, ["left", 100], ["right", 98])
      assert.deepStrictEqual(yield* pressedOn(chart, [0.52, 0.03], [0.48, 0.03], [0.48, 0.6], [0.52, 0.9]), ["right", "left", "left", "right"])
    }))

  it.effect("a line over bars is pressed when the pointer is near it, and else the bar", () =>
    Effect.gen(function*() {
      const chart = Chart.make([0, 1, 2], { x: Chart.category((i: number) => `c${i}`), y: { domain: [0, 100] }, marks: [Chart.bar({ name: "bar", y: () => 100 }), Chart.line({ name: "line", y: () => 50 })] })
      assert.deepStrictEqual(yield* pressedOn(chart, [0.5, 0.51], [0.5, 0.8]), ["line", "bar"])
    }))

  it.effect("nobody can press what is not known, or what is far away", () =>
    Effect.gen(function*() {
      const chart = Chart.make([0, 1, 2], { x: Chart.number((i) => i), y: { domain: [0, 100] }, marks: [Chart.line({ name: "known", y: () => 90 }), Chart.line({ name: "unknown", y: () => null })] })
      assert.deepStrictEqual(yield* pressedOn(chart, [0.5, 0.11], [0.5, 0.6], [0.5, 0.99]), ["known", null, null])
    }))

  it.effect("a thin bar is pressed without being hit by the pixel", () =>
    Effect.gen(function*() {
      const chart = Chart.make(Array.from({ length: 3000 }, (_, i) => i), { x: Chart.number((i) => i), marks: [Chart.bar({ name: "A", stack: "s", y: () => 5 }), Chart.bar({ name: "B", stack: "s", y: () => 5 })] })
      assert.deepStrictEqual(yield* pressedOn(chart, [0.4567, 0.1], [0.4567, 0.9], [0.4571, 0.9]), ["B", "A", "A"])
    }))

  it.effect("what the owner reads out of view has no box and no line, and the keys go on from it", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart: at(101), label: "one", zoom, reading: 90, window: { from: 0, to: 10 } })
      yield* play.expect(reading).toBeAbsent()
      yield* play.expect(Locator.className("ec-cursor")).toBeAbsent()
      yield* play.expect(tick("10")).toExist()
    }))

  it.effect("what the keys read goes out of view with the wheel, and the next key brings it back", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart: at(101), label: "one", zoom })
      yield* play.focus(plotOf("one"))
      yield* play.keydown(plotOf("one"), "Home")
      yield* play.expect(reading).toHaveText("0A0")
      yield* hear(play, Followed.Wheeled({ across: 1, by: 0.2, sideways: 0 }))
      yield* hear(play, Followed.Rested())
      yield* play.expect(reading).toBeAbsent()
      yield* play.expect(Locator.className("ec-cursor")).toBeAbsent()
      yield* play.expect(tick("82")).toExist()
      yield* play.keydown(plotOf("one"), "ArrowRight")
      yield* play.expect(reading).toHaveText("1A1")
    }))

  it.effect("the focus never moves what is in view, and no key does while its row is there", () =>
    Effect.gen(function*() {
      // The owner shows more than there is, and then only a part of it.
      for (const [window, key] of [[{ from: 0, to: 100 }, "ArrowLeft"], [{ from: 60, to: 100 }, "ArrowLeft"], [{ from: 0, to: 30 }, "Home"]] as const) {
        const play = yield* HtmlPlay.make(Figure, { chart: at(91, 5), label: "one", zoom, window })
        yield* play.focus(plotOf("one"))
        yield* play.keydown(plotOf("one"), key)
        assert.deepStrictEqual(play.root.emitted.map(({ _tag }) => _tag), ["Read", "Read"])
      }
      // The latest row is a bar at the edge, of which only a part can be seen.
      const bars = Chart.make(Array.from({ length: 101 }, (_, i) => i), { x: Chart.number((x) => x), marks: [Chart.bar({ name: "A", y: (x) => x + 1 })] })
      const play = yield* HtmlPlay.make(Figure, { chart: bars, label: "one", zoom, window: { from: 0.5, to: 32.8 }, size: { width: 640, height: 240 } })
      yield* play.focus(plotOf("one"))
      assert.deepStrictEqual(play.root.emitted, [PlotEvents.Read({ row: 33, x: 33 })])
    }))

  it.effect("a key that goes to a row out of view takes the view with it", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart: at(101), label: "one", zoom, window: { from: 0, to: 20 } })
      yield* play.focus(plotOf("one"))
      yield* play.keydown(plotOf("one"), "ArrowRight")
      assert.deepStrictEqual(play.root.emitted.map((event) => (event._tag === "Zoomed" ? event.window : event._tag)), ["Read", { from: 3, to: 23 }, "Read"])
    }))

  it.effect("the keys stay in what is shown when nobody can zoom", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart: at(101), label: "one", window: { from: 20, to: 40 } })
      yield* play.focus(plotOf("one"))
      for (const key of ["End", "ArrowRight", "Home", "ArrowLeft"]) yield* play.keydown(plotOf("one"), key)
      assert.deepStrictEqual(play.root.emitted, [40, 20].map((x) => PlotEvents.Read({ row: x, x })))
      yield* play.expect(reading).toHaveText("20A20")
    }))

  it.effect("a part that was chosen in old data is forgotten by the first key in the new, without a jump", () =>
    Effect.gen(function*() {
      const all: Array<string> = []
      const Told = UiSchema.TaggedEnum({ Next: {}, Heard: { tag: Schema.String } })
      const [one, two] = [at(101), at(101, 1000)]
      const Later = Html.component({ name: "Later", model: Schema.Boolean, message: Told }).make({
        init: () => false,
        update: ($, message) => (message._tag === "Next" ? true : (all.push(message.tag), $.model)),
        view: (h, isLater) => h.div.children(h.button.class("next").on("click", Told.Next()).children("Next"), Figure(h, { props: { chart: isLater ? two : one, label: "one", zoom }, onEmit: ({ _tag }) => Told.Heard({ tag: _tag }) }))
      })
      const play = yield* HtmlPlay.make(Later, {})
      yield* hear(play, Followed.Dragged({ from: 0.2, to: 0.25 }))
      yield* hear(play, Followed.Dropped())
      yield* play.click(Locator.className("next"))
      yield* play.expect(tick("1,100")).toExist()
      yield* play.focus(plotOf("one"))
      yield* play.expect(tick("1,100")).toExist()
      assert.deepStrictEqual(all, ["Zoomed", "Read"])
    }))

  it.effect("a drag ends with nothing when the owner ends the zoom on its way", () =>
    Effect.gen(function*() {
      const all: Array<string> = []
      const chart = at(101)
      const Ends = UiSchema.TaggedEnum({ Next: {}, Heard: { tag: Schema.String } })
      const One = Html.component({ name: "Ends", model: Schema.Boolean, message: Ends }).make({
        init: () => true,
        update: ($, message) => (message._tag === "Next" ? false : (all.push(message.tag), $.model)),
        view: (h, isOn) => h.div.children(h.button.class("next").on("click", Ends.Next()).children("Next"), Figure(h, { props: { chart, label: "one", zoom: isOn && zoom }, onEmit: ({ _tag }) => Ends.Heard({ tag: _tag }) }))
      })
      const play = yield* HtmlPlay.make(One, {})
      yield* hear(play, Followed.Dragged({ from: 0.2, to: 0.4 }))
      yield* play.click(Locator.className("next"))
      yield* hear(play, Followed.Dropped())
      yield* play.expect(Locator.className("ec-marked")).toBeAbsent()
      assert.deepStrictEqual(all, [])
    }))

  it.effect("a pointer that moves on one row does not wake the other charts of the group", () =>
    Effect.gen(function*() {
      const drawn = { one: 0, two: 0 }
      const chart = at(5)
      const Both = Html.component({ name: "Both", model: Schema.Null, message: Schema.Never }).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) =>
          PlotGroup(h, { props: {}, view: () =>
            h.div.children((["one", "two"] as const).map((label) =>
              Plot(h, { key: label, props: { chart, label }, view: ({ area, near, reading }) => {
                drawn[label]++
                return area(h.div).children(`${reading?.text} ${near?.name}`)
              } }))) })
      })
      const play = yield* HtmlPlay.make(Both, {})
      yield* hear(play, Followed.Moved({ across: 0.5, down: 0.1 }), plotOf("one"))
      yield* play.expect(plotOf("two")).toHaveText("2 undefined")
      const before = { ...drawn }
      for (const across of [0.51, 0.52, 0.53]) yield* hear(play, Followed.Moved({ across, down: 0.2 }), plotOf("one"))
      assert.strictEqual(drawn.two, before.two)
    }))

  it.effect("who did something last is the one who reads, also when a mouse lies on another chart", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pair, { one: at(101), two: at(101) })
      yield* hear(play, Followed.Moved({ across: 0.4, down: 0 }), plotOf("two"))
      yield* play.focus(plotOf("one"))
      yield* play.keydown(plotOf("one"), "Home")
      yield* play.keydown(plotOf("one"), "ArrowRight")
      yield* play.expect(inside("one", reading)).toHaveText("1A1")
      yield* play.expect(inside("two", Locator.className("ec-chip"))).toHaveText("1")
      // Then the mouse moves again. A screen reader still says the row of the keys.
      yield* hear(play, Followed.Moved({ across: 0.5, down: 0 }), plotOf("two"))
      yield* play.expect(inside("two", reading)).toHaveText("50A50")
      yield* play.expect(inside("one", Locator.className("ec-chip"))).toHaveText("50")
      yield* play.expect(plotOf("one")).toHaveAttribute("aria-valuetext", "1, A: 1")
      // New data under a mouse that rests is not the mouse.
      yield* play.keydown(plotOf("one"), "ArrowRight")
      yield* hear(play, Followed.Moved({ across: 0.6, down: 0, isAgain: true }), plotOf("two"))
      yield* play.expect(inside("one", reading)).toHaveText("2A2")
      yield* play.blur(plotOf("one"))
      yield* play.expect(inside("two", reading)).toHaveText("60A60")
    }))

  it.effect("what was chosen among numbers is no time", () =>
    Effect.gen(function*() {
      const times = Chart.make([0, 1, 2, 3].map((i) => Date.UTC(2026, i)), { x: Chart.time((each) => each), marks: [Chart.line({ name: "A", y: () => 1 })] })
      const names = Chart.make(Array.from({ length: 101 }, (_, i) => `n${i}`), { x: Chart.category((name) => name), marks: [Chart.line({ name: "A", y: () => 1 })] })
      const later = (chart: Chart.Chart) => swap((h, isLater) => PlotGroup(h, { props: { zoom }, ...quiet, view: () => Figure(h, { key: "one", props: { chart: isLater ? chart : at(101), label: "one" }, ...quiet }) }))
      const One = later(times)
      const play = yield* HtmlPlay.make(One, {})
      yield* hear(play, Followed.Dragged({ from: 0.2, to: 0.4 }))
      yield* hear(play, Followed.Dropped())
      yield* play.expect(tick("40")).toExist()
      yield* play.expect(HtmlLocator.role("button", { name: "Show all" })).toExist()
      yield* play.click(Locator.className("next"))
      yield* play.expect(HtmlLocator.role("button", { name: "Show all" })).toBeAbsent()
      yield* play.expect(tick("Feb")).toExist()
      // Names have places from 0 on, so there the old part would have shown some of them.
      const other = yield* HtmlPlay.make(later(names), {})
      yield* hear(other, Followed.Dragged({ from: 0.2, to: 0.4 }))
      yield* hear(other, Followed.Dropped())
      yield* other.click(Locator.className("next"))
      yield* other.expect(HtmlLocator.role("button", { name: "Show all" })).toBeAbsent()
    }))
})
