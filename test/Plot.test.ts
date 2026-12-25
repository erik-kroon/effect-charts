import { assert, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Chart, Figure, Follow, Followed, PlotEvents } from "../src/index.ts"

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
const stopped = PlotEvents.StoppedReading()
const read = (row: number, x = row) => PlotEvents.Read({ row, x })
const moved = (across: number) => Followed.Moved({ across })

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
      yield* play.expect(reading).toHaveText("Jan10 krCash")
      yield* play.mounted(Follow, moved(0.1))
      yield* play.mounted(Follow, moved(0.95))
      yield* play.expect(reading).toHaveText("Apr40 krForecast")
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
      yield* play.expect(reading).toHaveText("Mar30 krCash")
      yield* play.mounted(Follow, moved(0))
      yield* play.expect(reading).toHaveText("Mar30 krCash")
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
      const play = yield* HtmlPlay.make(Figure, { ...props, chart: chartOf(rows.slice(1, 2)), empty: "Inget än" })
      yield* play.expect(Locator.text("Inget än")).toExist()
      yield* play.expect(plot).toBeAbsent()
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
      yield* play.expect(Locator.tag("table")).toHaveText("ManyAFirst1, 1Last599, 599Lowest-5, 7Highest599, 599")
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
            Figure(h, { props: { chart: isLater ? second : first, label: "Cash per month" }, onEmit: { Read: () => undefined, StoppedReading: () => undefined } })
          )
      })
      const play = yield* HtmlPlay.make(Parent, {})
      yield* play.mounted(Follow, moved(0.5))
      yield* play.expect(reading).toHaveText("2040A")
      yield* play.click("Next")
      yield* play.expect(reading).toHaveText("2040A")
    }))
})
