import { assert, describe, it, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html, HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Chart, Draw, Figure, Follow, Followed, Format, Grid, PlotEvents, PlotGroup, Scene, Zone } from "../src/index.ts"
import { placesOf } from "./places.ts"

// What a third person who tried to break it found: most of it was not where things stand, but what the words say.

const hour = 3_600_000
const day = 24 * hour
const size = { width: 640, height: 240 }
const stockholm = Zone.make("Europe/Stockholm")
const plotOf = (name: string) => HtmlLocator.role("slider", { name })
const inside = (name: string, locator: Locator.Locator) => Locator.inside(Locator.className(name), locator)
const tick = (text: string) => Locator.and(Locator.className("ec-tick"), Locator.text(text))
/** What a chart says at each of its rows. */
const saidBy = (chart: Chart.Chart, window?: Scene.Window) => {
  const scene = Scene.make(chart, size, window)
  const [first, last] = Scene.inView(scene)
  return Array.from({ length: last - first }, (_, i) => {
    const { events, periods } = Scene.read(scene, first + i)!
    return [...events, ...periods].map(({ name }) => name).join()
  })
}

describe("a row that did not come", () => {
  const march = (days: ReadonlyArray<number>, options: Chart.TimeOptions<number> = {}) =>
    Chart.make(days.map((at) => Date.UTC(2026, 2, at)), { x: Chart.time((at) => at, { every: "day", ...options }), zone: stockholm, marks: [Chart.bar({ name: "A", y: () => 1 })] })

  it("is missing on the day when summer time starts, for days in UTC and for days there", () => {
    const chart = march([27, 28, 29, 31], { to: (at) => at + day })
    assert.deepStrictEqual(Array.from(chart.xs, (at) => new Date(at).getUTCDate()), [27, 28, 29, 30, 31])
    const local = Chart.make([27, 28, 29, 31].map((at) => stockholm.toUtc(Date.UTC(2026, 2, at))), {
      x: Chart.time((at) => at, { every: "day", to: (at) => at + day }), zone: stockholm, marks: [Chart.bar({ name: "A", y: () => 1 })]
    })
    assert.deepStrictEqual(Array.from(local.xs, (at) => new Date(stockholm.toLocal(at)).getUTCDate()), [27, 28, 29, 30, 31])
    // That day has 23 hours, so the row of it ends where the next one starts.
    assert.strictEqual(local.ends![2], local.xs[3])
    // Two rows that lie over each other by more than that are still a mistake.
    assert.throws(() => march([27, 28], { to: (at) => at + 26 * hour }), /after the next one starts/)
  })

  it("is missing after the last one too, up to when it should have come", () => {
    const rows = [0, 1, 2, 3].map((at) => at * hour)
    const of = (until?: number) => Chart.make(rows, { x: Chart.time((at) => at, { every: "hour", ...(until !== undefined && { until }) }), marks: [Chart.line({ name: "A", y: () => 1 })] })
    assert.deepStrictEqual([of().length, of(3.4 * hour).length, of(6.6 * hour).length], [4, 4, 7])
    const { missing } = Scene.make(of(6.6 * hour), size)
    assert.deepStrictEqual(missing.fields.map(({ from, width }) => Math.round(from + width)), [100])
    const bins = Chart.make(rows, { x: Chart.time((at) => at, { every: "hour", until: 6.6 * hour, to: (at) => at + hour }), marks: [Chart.bar({ name: "A", y: () => 1 })] })
    assert.deepStrictEqual(Array.from(bins.ends!, (end) => end / hour), [1, 2, 3, 4, 5, 6, 6.6])
  })
})

describe("what happened", () => {
  const start = Date.UTC(2026, 11, 14)
  const of = (step: number, count: number, about: Partial<Chart.Options<number>>, options: Chart.TimeOptions<number> = {}) =>
    Chart.make(Array.from({ length: count }, (_, i) => start + i * step), { x: Chart.time((at) => at, options), marks: [Chart.line({ name: "A", y: () => 1 })], ...about })

  it("in the afternoon of a day is said at that day, and not at the next one", () => {
    assert.deepStrictEqual(saidBy(of(day, 4, { events: [{ name: "Release", at: start + day + 20 * hour }] })), ["", "Release", "", ""])
    const months = Chart.make([0, 1, 2, 3].map((i) => Date.UTC(2026, i)), { x: Chart.time((at) => at), marks: [Chart.line({ name: "A", y: () => 1 })], periods: [{ name: "Incident", from: Date.UTC(2026, 2, 20), to: Date.UTC(2026, 2, 28) }] })
    assert.deepStrictEqual(saidBy(months), ["", "", "Incident", ""])
  })

  it("between two rows is said at the nearest one", () => {
    assert.deepStrictEqual(saidBy(of(hour, 6, { periods: [{ name: "Incident", from: start + 3.25 * hour, to: start + 3.6 * hour }] })), ["", "", "", "Incident", "", ""])
  })

  it("long before the rows or after them is said at none", () => {
    const events = [{ name: "Before", at: start - 365 * day }, { name: "After", at: start + 365 * day }]
    const periods = [{ name: "Long ago", from: start - 9 * day, to: start - 8 * day }]
    assert.deepStrictEqual(saidBy(of(hour, 3, { events, periods })), ["", "", ""])
  })

  it("in one bin is not said in the ones that only touch it", () => {
    assert.deepStrictEqual(saidBy(of(hour, 5, { periods: [{ name: "Incident", from: start + 2 * hour, to: start + 3 * hour }] }, { to: (at) => at + hour })), ["", "", "Incident", "", ""])
  })

  it("between two bins is not said in the one that ended before it", () => {
    const chart = Chart.make([0, 5, 6], { x: Chart.number((at) => at, { to: (at) => at + 1 }), marks: [Chart.bar({ name: "A", y: () => 1 })], periods: [{ name: "Incident", from: 1, to: 5.5 }] })
    assert.deepStrictEqual(saidBy(chart), ["", "Incident", ""])
  })

  it("is said at a row in view, also when the row that is nearest to it is not", () => {
    const chart = of(hour, 9, { periods: [{ name: "Incident", from: start + 4.6 * hour, to: start + 5.5 * hour }] })
    assert.deepStrictEqual(saidBy(chart, { from: start + 2 * hour, to: start + 4.9 * hour }), ["", "", "Incident"])
  })
})

describe("the words of a chart", () => {
  it("are the same for a limit in the table and in the plot", () =>
    Effect.gen(function*() {
      const chart = Chart.make([1, 2], { x: Chart.number((at) => at), marks: [Chart.line({ name: "A", y: (at) => at })], rules: [{ name: "Usual", y: 0.5, to: 0.2 }] })
      const Notes = Html.component({ name: "Notes", model: Schema.Null, message: Schema.Never }).make({ init: () => null, update: ($) => $.model, view: (h) => h.div.children(Draw.notes(h, chart)) })
      const { html } = yield* HtmlServer.renderToHtml(Notes, {}, { budget: 0 })
      assert.include(html, "Usual: 0.2 – 0.5")
      assert.strictEqual(Scene.make(chart, size).rules[0]!.words, "Usual 0.2 – 0.5")
    }).pipe(Effect.runPromise))

  it("are there for a sum with the digits that its parts have", () => {
    const chart = Chart.make([0], { x: Chart.number((at) => at), y: { format: Format.money("en-US", "USD") }, marks: [["A", 0.0042], ["B", 0.0011]].map(([name, value]) => Chart.bar({ name: name as string, stack: "s", y: () => value as number })) })
    assert.strictEqual(Scene.read(Scene.make(chart, size), 0)!.total!.text, "$0.0053")
  })

  it("say which of two hours it is under a scale too, on the night when summer time ends", () => {
    const from = Date.UTC(2026, 9, 24, 23, 30)
    const chart = Chart.make([0, 1, 2, 3, 4, 5, 6].map((i) => from + i * 0.5 * hour), { x: Chart.time((at) => at), zone: stockholm, locale: "en-GB", marks: [Chart.line({ name: "A", y: () => 1 })] })
    assert.deepStrictEqual(Scene.make(chart, size).xTicks.map(({ text, under }) => `${text} ${under}`.trim()), ["01:30 25 Oct", "02:00 UTC+2", "02:30", "02:00 UTC+1", "02:30", "03:00", "03:30"])
  })

  it("stand at the rows also when an app writes the times itself", () => {
    const chart = Chart.make([0, 1, 2, 3].map((i) => Date.UTC(2026, i)), { x: Chart.time((at) => at, { every: "month", format: (at) => new Date(at).toISOString().slice(0, 7) }), marks: [Chart.line({ name: "A", y: () => 1 })] })
    assert.deepStrictEqual(Scene.make(chart, { width: 1200, height: 240 }).xTicks.map(({ text }) => text), ["Jan", "Feb", "Mar", "Apr"])
    assert.strictEqual(chart.textAt(2), "2026-03")
  })

  it("say an amount that has to be exact in a unit that it is short in", () => {
    const { write } = Format.duration("en")
    assert.deepStrictEqual([100_000, 90_000, 3_700_000, 1234.5].map((value) => write(value, { fine: 0 })), ["100s", "1.5m", "3,700s", "1.2345s"])
    assert.deepStrictEqual([1.5e6, 1.75 * 1024 ** 3].map((value) => Format.bytes("en").write(value, { fine: 0 })), ["1,500,000 byte", "1.75 GB"])
  })

  it("are on every scale, also when each step has too many or none", () => {
    const chart = Chart.make([600, 180_600], { x: Chart.time((at) => at, { to: (at) => at + (at === 600 ? 180_000 : 60_000) }), marks: [Chart.line({ name: "A", y: () => 1 })] })
    assert.strictEqual(Scene.make(chart, { width: 160, height: 240 }).xTicks.length, 1)
  })

  it("of two limits are never on each other, and a long name is cut and its value is not", () => {
    const chart = Chart.make([0, 1100], { x: Chart.number((_, i) => i), marks: [Chart.line({ name: "A", y: (value) => value })], rules: [{ name: "Agreed budget for 2026", y: 1000 }, { name: "Last year", y: 990 }] })
    const flat = Chart.make([0, 0], { x: Chart.number((_, i) => i), marks: [Chart.line({ name: "A", y: (value) => value })], rules: chart.rules })
    const [one, other] = Scene.make(flat, { width: 240, height: 200 }).rules
    assert.isAtLeast(Math.abs(one!.middle! - other!.middle!) * 2, 13)
    const narrow = Scene.make(chart, { width: 120, height: 200 }).rules[0]!.words
    assert.isTrue(narrow.endsWith("… 1,000") && narrow.startsWith("Agreed"), narrow)
  })
})

describe("a part of nothing in a stack", () => {
  it("has no line on the part under it, and is there again where it is something", () => {
    const of = (values: ReadonlyArray<number>) =>
      Scene.make(Chart.make(values, { x: Chart.number((_, i) => i), marks: [Chart.area<number>({ name: "OK", stack: "s", y: () => 5 }), Chart.area<number>({ name: "Failed", stack: "s", y: (value) => value })] }), size).layers[1]!
    assert.strictEqual(of([0, 0, 0, 0]).line, "")
    // From the last nothing before it to the first after it.
    assert.deepStrictEqual(placesOf(of([0, 0, 0, 3, 0, 0, 0]).line).map(([x]) => Math.round(x)), [213, 320, 427])
  })
})

describe("rows that come in pairs", () => {
  it("have bars that do not lie over each other", () => {
    // One of three distances is short, so they are how the rows are, and no accident.
    const xs = Array.from({ length: 40 }, (_, i) => Math.floor(i / 3) * 81 + [0, 1, 41][i % 3]!)
    const chart = Chart.make(xs, { x: Chart.number((at) => at), marks: [Chart.bar({ name: "A", y: () => 1 })] })
    assert.strictEqual(chart.step, 1)
  })
})

describe("a heatmap that is zoomed", () => {
  it("has its colour up to both edges, and what is under the pointer is what is read", () => {
    const grid = Grid.make(Array.from({ length: 12 }, (_, i) => i), { column: Chart.time((i) => i * hour), row: () => "A", value: () => 50 })
    const scene = Scene.make(grid.chart, { width: 600, height: 100 }, { from: 4.4 * hour, to: 6.4 * hour })
    const places = Grid.sceneOf(grid, scene).layers.flatMap(({ d }) => placesOf(d)).map(([x]) => x)
    assert.isTrue(Math.min(...places) <= 0 && Math.max(...places) >= 598, `${Math.min(...places)} to ${Math.max(...places)}`)
    assert.strictEqual(Scene.nearest(scene, 4.42 * hour), 4)
    const { band, place } = Scene.read(scene, 4)!
    assert.isTrue(place > 0 && place < 5 && band!.from === 0, JSON.stringify([place, band]))
  })
})

layer(TestHost.layer(), { buildPerTest: true })("charts that a person uses", (it) => {
  const of = (from: number, to: number) => Chart.make(Array.from({ length: to - from + 1 }, (_, i) => from + i), { x: Chart.number((at) => at), marks: [Chart.line({ name: "A", y: (at) => at })] })
  const pairOf = (one: Chart.Chart, two: Chart.Chart) =>
    Html.component({ name: "Pair", model: Schema.Null, message: Schema.Never }).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) => PlotGroup(h, { props: { zoom: true }, view: () => h.div.children(
        h.div.class("one").children(Figure(h, { key: "one", props: { chart: one, label: "one" } })),
        h.div.class("two").children(Figure(h, { key: "two", props: { chart: two, label: "two" } }))) })
    })

  it.effect("a service that stopped does not show another part of its day when the group is zoomed", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(pairOf(of(0, 100), of(0, 40)), {})
      yield* play.mounted(plotOf("one"), Follow, Followed.Dragged({ from: 0.6, to: 0.8 }))
      yield* play.mounted(plotOf("one"), Follow, Followed.Dropped())
      yield* play.expect(inside("one", tick("80"))).toExist()
      yield* play.expect(inside("two", tick("80"))).toExist()
      yield* play.expect(inside("two", Locator.className("ec-empty"))).toHaveText("No data")
      yield* play.expect(plotOf("two")).toHaveAttribute("aria-valuetext", "No data")
    }))

  it.effect("a histogram in a group of charts over time is zoomed by itself", () =>
    Effect.gen(function*() {
      const times = Chart.make([0, 1, 2, 3].map((i) => Date.UTC(2026, i)), { x: Chart.time((at) => at), marks: [Chart.line({ name: "A", y: () => 1 })] })
      const play = yield* HtmlPlay.make(pairOf(times, of(0, 100)), {})
      yield* play.focus(plotOf("two"))
      yield* play.keydown(plotOf("two"), "+")
      yield* play.expect(inside("two", tick("100"))).toExist()
      yield* play.expect(inside("two", tick("50"))).toExist()
      yield* play.expect(inside("two", HtmlLocator.role("button", { name: "Show all" }))).toExist()
      yield* play.expect(inside("one", HtmlLocator.role("button", { name: "Show all" }))).toBeAbsent()
      yield* play.expect(inside("one", tick("Feb"))).toExist()
    }))

  it.effect("a finger reads with its first tap on a row, and presses with the next one", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart: of(0, 10), label: "one" })
      const tap = (across: number) => Effect.andThen(play.mounted(Follow, Followed.Moved({ across, down: 0.5 })), play.mounted(Follow, Followed.Pressed({ across, down: 0.5, isTouch: true })))
      yield* tap(0.3)
      yield* tap(0.6)
      yield* tap(0.6)
      const read = (x: number) => PlotEvents.Read({ row: x, x })
      assert.deepStrictEqual(play.root.emitted, [read(3), read(6), PlotEvents.Pressed({ row: 6, x: 6, name: "A" })])
    }))

  it.effect("a press gives the focus, and does not begin to read at the last row", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart: of(0, 10), label: "one" })
      yield* play.fire(plotOf("one"), "focus", { focusVisible: false }).pipe(Effect.andThen(play.expectIgnored()))
      yield* play.expect(Locator.className("ec-reading")).toBeAbsent()
      assert.deepStrictEqual(play.root.emitted, [])
    }))

  it.effect("the keys go on from the row that was clicked, after the mouse has left", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart: of(0, 10), label: "one" })
      yield* play.mounted(Follow, Followed.Moved({ across: 0.3, down: 0.5 }))
      yield* play.mounted(Follow, Followed.Pressed({ across: 0.3, down: 0.5 }))
      yield* play.mounted(Follow, Followed.Left())
      yield* play.keydown(plotOf("one"), "ArrowRight")
      yield* play.expect(plotOf("one")).toHaveAttribute("aria-valuetext", "4, A: 4")
    }))

  it.effect("a legend with values has all of them from one time, and none for what has stopped", () =>
    Effect.gen(function*() {
      const rows = [{ cash: 10, budget: 9, old: 1 }, { cash: 20, budget: 19, old: null }, { cash: 30, budget: 29, old: null }, { cash: 40, budget: 39, old: null }]
      const chart = Chart.make(rows, {
        x: Chart.number((_, i) => i),
        marks: [
          Chart.line({ name: "Cash", y: ({ cash }) => cash, estimate: { name: "Forecast", when: (_, i) => i > 1 } }),
          Chart.line({ name: "Budget", y: ({ budget }) => budget }),
          Chart.line({ name: "Old", y: ({ old }) => old })
        ]
      })
      const play = yield* HtmlPlay.make(Figure, { chart, label: "one", values: true })
      yield* play.expect(Locator.className("ec-legend")).toHaveText("Cash20ForecastBudget19Old–")
    }))

  it.effect("a small chart beside the one that is read says how many values it has no room for", () =>
    Effect.gen(function*() {
      const many = Chart.make([0, 1, 2], { x: Chart.number((at) => at), marks: ["A", "B", "C", "D", "E", "F"].map((name, k) => Chart.line({ name, y: () => 10 * k })) })
      const play = yield* HtmlPlay.make(pairOf(of(0, 2), many), {})
      yield* play.mounted(plotOf("one"), Follow, Followed.Moved({ across: 0.5, down: 0.5 }))
      yield* play.expect(inside("two", Locator.className("ec-chip"))).toHaveText("50403020+2")
    }))
})
