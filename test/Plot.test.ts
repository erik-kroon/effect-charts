import { assert, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Chart, Figure, Follow, Followed, PlotEvents, PlotGroup } from "../src/index.ts"

const rows = [
  { month: "Jan", cash: 10, isForecast: false },
  { month: "Feb", cash: null, isForecast: false },
  { month: "Mar", cash: 30, isForecast: false },
  { month: "Apr", cash: 40, isForecast: true }
]
const chartOf = (all: typeof rows) =>
  Chart.make(all, {
    x: Chart.category(({ month }) => month),
    marks: [Chart.line({ name: "Cash", y: ({ cash }) => cash, text: ({ cash }) => `${cash} kr`, estimate: { name: "Forecast", when: ({ isForecast }) => isForecast } })]
  })
const chart = chartOf(rows)
const plot = HtmlLocator.role("slider", { name: "Cash per month" })
const props = { chart, label: "Cash per month" }
const reading = Locator.className("ec-reading")
const stopped = PlotEvents.Read({ row: undefined, x: null })
const read = (row: number, x = row) => PlotEvents.Read({ row, x })
const moved = (across: number, down = 0.5) => Followed.Moved({ across, down })

layer(TestHost.layer(), { buildPerTest: true })("a chart", (it) => {
  it.effect("is read with the keys, from the latest settled row on", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, props)
      yield* play.expect(plot).toHaveAttribute("aria-valuetext", "Mar, Cash: 30 kr")
      yield* play.expect(reading).toBeAbsent()
      yield* play.focus(plot)
      yield* play.expect(reading).toExist()
      yield* play.keydown(plot, "ArrowRight")
      yield* play.expect(plot).toHaveAttribute("aria-valuetext", "Apr, Forecast: 40 kr")
      yield* play.expect(plot).toHaveAttribute("aria-valuenow", "4")
      yield* play.keydown(plot, "ArrowRight")
      yield* play.keydown(plot, "Home")
      yield* play.keydown(plot, "End")
      yield* play.keydown(plot, "ArrowLeft", { shift: true })
      yield* play.blur(plot)
      yield* play.expect(reading).toBeAbsent()
      assert.deepStrictEqual(play.root.emitted, [read(2), read(3), read(0), read(3), read(0), stopped])
    }))

  it.effect("says that a value is missing", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, props)
      yield* play.focus(plot)
      yield* play.keydown(plot, "ArrowLeft")
      yield* play.expect(plot).toHaveAttribute("aria-valuetext", "Feb, Cash: No data")
    }))

  it.effect("stops with Escape, and starts again with the next key", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, props)
      yield* play.focus(plot)
      yield* play.keydown(plot, "Escape")
      yield* play.expect(reading).toBeAbsent()
      yield* play.keydown(plot, "ArrowLeft")
      yield* play.expect(plot).toHaveAttribute("aria-valuetext", "Feb, Cash: No data")
    }))

  it.effect("takes the row nearest to the pointer, tells it once, and stops when the pointer leaves", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, props)
      yield* play.mounted(Follow, moved(0.05))
      yield* play.expect(reading).toHaveText("JanCash10 kr")
      yield* play.mounted(Follow, moved(0.1))
      yield* play.mounted(Follow, moved(0.95))
      yield* play.expect(reading).toHaveText("AprForecast40 kr")
      yield* play.mounted(Follow, Followed.Left())
      yield* play.expect(reading).toBeAbsent()
      assert.deepStrictEqual(play.root.emitted, [read(0), read(3), stopped])
    }))

  it.effect("does not leave a row behind after a press, but the keys keep theirs", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, props)
      yield* play.mounted(Follow, moved(0))
      yield* play.focus(plot)
      yield* play.mounted(Follow, Followed.Left())
      yield* play.expect(reading).toBeAbsent()
      yield* play.keydown(plot, "Home")
      yield* play.mounted(Follow, Followed.Left())
      yield* play.expect(reading).toExist()
    }))

  it.effect("reads what its owner decides, and nothing when that is null", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { ...props, reading: 2.2 })
      yield* play.expect(reading).toHaveText("MarCash30 kr")
      yield* play.mounted(Follow, moved(0))
      yield* play.expect(reading).toHaveText("MarCash30 kr")
      assert.deepStrictEqual(play.root.emitted, [read(0)])
    }))

  it.effect("reads nothing when its owner says null", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { ...props, reading: null })
      yield* play.mounted(Follow, moved(0))
      yield* play.expect(reading).toBeAbsent()
    }))

  it.effect("names its marks, and the forecast as one of them", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, props)
      yield* play.expect(Locator.className("ec-legend")).toHaveText("CashForecast")
    }))

  it.effect("needs no names when there is only one", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { ...props, chart: chartOf(rows.slice(0, 3)) })
      yield* play.expect(Locator.className("ec-legend")).toBeAbsent()
    }))

  it.effect("says in your words that it has no data", () =>
    Effect.gen(function*() {
      const chart = Chart.make([1, 2], { x: Chart.number((at) => at), words: { empty: "Inget än" }, marks: [Chart.line({ name: "Cash", y: () => null })] })
      const play = yield* HtmlPlay.make(Figure, { ...props, chart })
      yield* play.expect(Locator.text("Inget än")).toExist()
      // Its place on x is known, so it can still be read and zoomed with the charts beside it.
      yield* play.expect(plot).toHaveAttribute("tabindex", "0")
      yield* play.expect(Locator.inside(Locator.className("ec-frame"), Locator.text("2"))).toExist()
    }))

  it.effect("has every row in its table, with what is missing and what is a forecast", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, props)
      yield* play.expect(Locator.tag("table")).toBeAbsent()
      yield* play.fire(Locator.tag("details"), "toggle", { open: true, wasOpen: false })
      yield* play.expect(Locator.tag("table")).toHaveText(
        "Cash per monthCashJan10 krFebNo dataMar30 krApr40 kr (Forecast)"
      )
    }))

  it.effect("says what matters of a chart with too many rows for a table", () =>
    Effect.gen(function*() {
      const all = Array.from({ length: 600 }, (_, i) => (i === 0 ? null : i === 7 ? -5 : i))
      const long = Chart.make(all, { x: Chart.number((_, i) => i), marks: [Chart.line({ name: "A", y: (value) => value })] })
      const play = yield* HtmlPlay.make(Figure, { chart: long, label: "Many" })
      yield* play.fire(Locator.tag("details"), "toggle", { open: true, wasOpen: false })
      yield* play.expect(Locator.tag("table")).toHaveText("ManyAFirst1, 1Last599, 599Lowest-5, 7Highest599, 599No data1")
    }))

  it.effect("keeps the row that a person reads when new rows come before it", () =>
    Effect.gen(function*() {
      const at = (all: ReadonlyArray<number>) =>
        Chart.make(all, { x: Chart.number((x) => x), marks: [Chart.line({ name: "A", y: (x) => x * 2 })] })
      const Message = UiSchema.TaggedEnum({ ClickedNext: {} })
      const [first, second] = [at([10, 20, 30]), at([0, 10, 20, 30])]
      const Parent = Html.component({ name: "Parent", model: Schema.Boolean, message: Message }).make({
        init: () => false,
        update: () => true,
        view: (h, isLater) =>
          h.div.children(
            h.button.on("click", Message.ClickedNext()).children("Next"),
            Figure(h, { props: { chart: isLater ? second : first, label: "Cash per month" }, onEmit: () => undefined })
          )
      })
      const play = yield* HtmlPlay.make(Parent, {})
      yield* play.mounted(Follow, moved(0.5))
      yield* play.expect(reading).toHaveText("20A40")
      yield* play.click("Next")
      yield* play.expect(reading).toHaveText("20A40")
    }))
})

layer(TestHost.layer(), { buildPerTest: true })("what a person does with a chart", (it) => {
  const Times = Chart.make(Array.from({ length: 11 }, (_, i) => i * 1000), {
    x: Chart.time((at) => at),
    marks: Array.from({ length: 12 }, (_, k) => Chart.line<number>({ name: `m${k}`, y: () => (k === 3 ? null : k * 10) }))
  })

  it.effect("tells a press: on which row, and on which mark", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, props)
      yield* play.mounted(Follow, Followed.Pressed({ across: 0.05, down: 0.75 }))
      yield* play.mounted(Follow, Followed.Pressed({ across: 0.05, down: 0.1 }))
      assert.deepStrictEqual(play.root.emitted, ["Cash", null].map((name) => PlotEvents.Pressed({ row: 0, x: 0, name })))
      const many = yield* HtmlPlay.make(Figure, { chart: Times, label: "Many" })
      yield* many.mounted(Follow, Followed.Pressed({ across: 0.5, down: 1 - 50 / 120 }))
      assert.deepStrictEqual(many.root.emitted, [PlotEvents.Pressed({ row: 5, x: 5000, name: "m5" })])
      yield* many.focus(HtmlLocator.role("slider", { name: "Many" }))
      yield* many.keydown(HtmlLocator.role("slider", { name: "Many" }), "Enter")
      assert.deepStrictEqual(many.root.emitted.slice(-1), [PlotEvents.Pressed({ row: 10, x: 10_000, name: null })])
    }))

  it.effect("says the highest of very many marks, and the one that the pointer is on", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart: Times, label: "Many" })
      yield* play.mounted(Follow, moved(0.5, 1))
      yield* play.expect(Locator.className("ec-item")).toHaveCount(8)
      yield* play.expect(reading).toHaveText("1 Jan 1970, 12:00:05 AM UTCm11110m10100m990m880m770m660m550m004 more".replace("1 Jan 1970", "Jan 1, 1970"))
    }))

  it.effect("reads another row when new data moves under a pointer that rests, but not under the keys", () =>
    Effect.gen(function*() {
      const again = Followed.Moved({ across: 0.95, down: 0.5, isAgain: true })
      const play = yield* HtmlPlay.make(Figure, props)
      yield* play.mounted(Follow, again)
      yield* play.expect(reading).toBeAbsent()
      yield* play.mounted(Follow, moved(0.05))
      yield* play.mounted(Follow, again)
      yield* play.expect(reading).toHaveText("AprForecast40 kr")
      yield* play.focus(plot)
      yield* play.keydown(plot, "Home")
      yield* play.mounted(Follow, again)
      yield* play.expect(plot).toHaveAttribute("aria-valuenow", "1")
    }))

  it.effect("can always go back to all of it, with a button, and is told whole milliseconds", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart: Times, label: "Many", zoom: true })
      const button = HtmlLocator.role("button", { name: "Show all" })
      yield* play.expect(button).toBeAbsent()
      yield* play.mounted(Follow, Followed.Dragged({ from: 1 / 3, to: 2 / 3 }))
      yield* play.mounted(Follow, Followed.Dropped())
      yield* play.click(button)
      yield* play.expect(button).toBeAbsent()
      assert.deepStrictEqual(play.root.emitted, [PlotEvents.Zoomed({ window: { from: 3333, to: 6667 } }), PlotEvents.Zoomed({ window: null })])
    }))

  it.effect("keeps its scales where there is nothing to see", () =>
    Effect.gen(function*() {
      const chart = Chart.make([0, 1, 2, 50, 51, 52], { x: Chart.number((at) => at, { domain: [0, 100] }), marks: [Chart.bar({ name: "A", y: () => 1 })] })
      const play = yield* HtmlPlay.make(Figure, { chart, label: "one", zoom: true })
      yield* play.mounted(Follow, Followed.Dragged({ from: 0.1, to: 0.4 }))
      yield* play.mounted(Follow, Followed.Dropped())
      yield* play.expect(Locator.className("ec-empty")).toHaveText("No data")
      yield* play.expect(Locator.inside(Locator.className("ec-frame"), Locator.text("20"))).toExist()
      yield* play.expect(HtmlLocator.role("button", { name: "Show all" })).toExist()
    }))

  it.effect("does not draw what passes in its group while nobody can see it", () =>
    Effect.gen(function*() {
      const Pair = Html.component({ name: "Pair", model: Schema.Null, message: Schema.Never }).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) => PlotGroup(h, { view: () => h.div.children(["one", "two"].map((label) => h.div.class(label).key(label).children(Figure(h, { key: label, props: { chart: Times, label } })))) })
      })
      const play = yield* HtmlPlay.make(Pair, {})
      const [one, two] = ["one", "two"].map((name) => HtmlLocator.role("slider", { name }))
      const chip = Locator.inside(Locator.className("two"), Locator.className("ec-chip"))
      yield* play.mounted(two!, Follow, Followed.Seen({ isSeen: false }))
      yield* play.mounted(one!, Follow, moved(0.5))
      yield* play.expect(chip).toBeAbsent()
      yield* play.mounted(two!, Follow, Followed.Seen({ isSeen: true }))
      yield* play.expect(chip).toExist()
    }))

  it.effect("sums a stack, and says that it cannot when a part is not known", () =>
    Effect.gen(function*() {
      const chart = Chart.make([1, 2], { x: Chart.number((_, i) => i), marks: ["A", "B"].map((name, k) => Chart.bar<number>({ name, stack: "s", y: (value) => (value === 2 && k === 1 ? null : value) })) })
      const play = yield* HtmlPlay.make(Figure, { chart, label: "Sum" })
      yield* play.mounted(Follow, moved(0.1))
      yield* play.expect(reading).toHaveText("0B1A1Total2")
      yield* play.mounted(Follow, moved(0.9))
      yield* play.expect(reading).toHaveText("1BNo dataA2TotalNo data")
    }))
})
