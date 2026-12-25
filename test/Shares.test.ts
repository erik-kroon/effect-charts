import { assert, describe, it, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html, HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Chart, Follow, Followed, Pie, PieEvents, Ranking, Shares, Spark } from "../src/index.ts"
import { slicesOf } from "../src/internal/slices.ts"

type Row = readonly [name: string, value: number | null]
const of = (rows: ReadonlyArray<Row>, more: Partial<Shares.Options<Row>> = {}) => Shares.make(rows, { name: ([name]) => name, value: ([, value]) => value, ...more })
const Amounts = Schema.Array(Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1e9 })))

describe("shares", () => {
  it("come with the largest first, and keep one that nobody knows at the end", () => {
    const shares = of([["A", 1], ["B", null], ["C", 3]])
    assert.deepStrictEqual(shares.all.map(({ name, partText, text }) => [name, text, partText]), [["C", "3", "75%"], ["A", "1", "25%"], ["B", "No data", ""]])
    assert.deepStrictEqual(of([["A", 1], ["C", 3]], { inOrder: true }).all.map(({ name }) => name), ["A", "C"])
  })

  it("add up the smallest of too many, and say which rows they were", () => {
    const shares = of([["A", 1], ["B", 50], ["C", 2], ["D", 40]], { most: 3 })
    assert.deepStrictEqual(shares.all.map(({ name, rows, tone, value }) => [name, value, tone, [...rows]]), [["B", 50, 1, [1]], ["D", 40, 2, [3]], ["Other", 3, 0, [2, 0]]])
    assert.strictEqual(shares.total, 93)
  })

  it("add what the data calls other to it, and do not have two of that name", () => {
    const shares = of([["Other", 90], ["A", 5], ["B", 4], ["C", 1]], { most: 3 })
    assert.deepStrictEqual(shares.all.map(({ name, value }) => [name, value]), [["A", 5], ["Other", 95]])
  })

  it("do not call a sum of what nobody knows a zero", () => {
    assert.deepStrictEqual(of([["A", 5], ["B", null], ["C", null]], { most: 2 }).all.map(({ text }) => text), ["5", "No data"])
  })

  it("refuse what has no part of a whole, and two rows of one name", () => {
    assert.throws(() => of([["A", -1]]), /"A" is -1/)
    assert.throws(() => of([["A", 1], ["A", 2]]), /two rows for "A"/)
  })

  it.prop("always add up", [Amounts], ([values]) => {
    const shares = of(values.map((value, i) => [`n${i}`, value]))
    assert.isAtMost(shares.all.length, 8)
    // Amounts that are all zero have no parts to add up.
    if (shares.total === 0) return
    assert.closeTo(shares.all.reduce((all, { part }) => all + part, 0), 1, 1e-9)
    assert.deepStrictEqual(shares.all.flatMap(({ rows }) => rows).sort((one, other) => one - other), values.map((_, i) => i))
    for (const hole of [0, 0.62]) {
      const slices = slicesOf(shares, hole)
      slices.forEach(({ d, from, to }, i) => {
        assert.notMatch(d, /NaN|e/)
        assert.isTrue(to >= from && from === (slices[i - 1]?.to ?? 0))
      })
      assert.closeTo(slices.at(-1)!.to, 1, 1e-9)
    }
  })
})

describe("a slice", () => {
  it("that is all of it is a whole circle", () => {
    // From the top, over the bottom, and back. One arc from a place to itself would be nothing.
    assert.strictEqual(slicesOf(of([["A", 5]]), 0)[0]!.d, "M100 4A96 96 0 1 1 100 196A96 96 0 1 1 100 4Z")
    assert.strictEqual(slicesOf(of([["A", 5]]), 0.5)[0]!.d.match(/A/g)!.length, 4)
  })

  it("of three quarters goes the long way", () => {
    assert.strictEqual(slicesOf(of([["A", 3], ["B", 1]]), 0)[0]!.d, "M100 100L100 4A96 96 0 1 1 4 100Z")
  })

  it("of a quarter goes from the top to the right", () => {
    const [half, quarter] = slicesOf(of([["A", 1], ["B", 1], ["C", 2]]), 0).slice(0, 2)
    assert.strictEqual(half!.d, "M100 100L100 4A96 96 0 0 1 100 196Z")
    assert.strictEqual(quarter!.d, "M100 100L100 196A96 96 0 0 1 4 100Z")
  })
})

const visits = of([["Safari", 25], ["Chrome", 50], ["Firefox", 25]])
const pie = HtmlLocator.role("slider", { name: "Visits" })
const moved = (across: number, down: number) => Followed.Moved({ across, down })
const read = (name: string | null, ...rows: ReadonlyArray<number>) => PieEvents.Read({ name, rows })

layer(TestHost.layer(), { buildPerTest: true })("a pie", (it) => {
  it.effect("is read where the pointer is, but not in the hole or outside", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pie, { shares: visits, label: "Visits", hole: true })
      yield* play.mounted(Follow, moved(0.95, 0.5))
      yield* play.expect(pie).toHaveAttribute("aria-valuetext", "Chrome: 50, 50%")
      yield* play.mounted(Follow, moved(0.5, 0.5))
      yield* play.mounted(Follow, moved(0.4, 0.97))
      yield* play.expect(pie).toHaveAttribute("aria-valuetext", "Safari: 25, 25%")
      yield* play.mounted(Follow, moved(0.02, 0.02))
      yield* play.mounted(Follow, moved(0.4, 0.03))
      yield* play.mounted(Follow, Followed.Left())
      assert.deepStrictEqual(play.root.emitted, [read("Chrome", 1), read(null), read("Safari", 0), read(null), read("Firefox", 2), read(null)])
    }))

  it.effect("is read with the keys, around and around", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pie, { shares: visits, label: "Visits" })
      yield* play.focus(pie)
      yield* play.expect(pie).toHaveAttribute("aria-valuetext", "Chrome: 50, 50%")
      yield* play.keydown(pie, "ArrowLeft")
      yield* play.expect(pie).toHaveAttribute("aria-valuenow", "3")
      yield* play.keydown(pie, "ArrowRight")
      yield* play.keydown(pie, "ArrowRight")
      yield* play.expect(pie).toHaveAttribute("aria-valuetext", "Safari: 25, 25%")
      yield* play.mounted(Follow, Followed.Left())
      yield* play.expect(pie).toHaveAttribute("aria-valuetext", "Safari: 25, 25%")
      yield* play.keydown(pie, "Escape")
      yield* play.expect(pie).toHaveAttribute("aria-valuenow", "1")
    }))

  it.effect("keeps the name under the pointer, when word comes late that it left the pie", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pie, { shares: visits, label: "Visits" })
      const name = HtmlLocator.role("row", { name: /Firefox/ })
      yield* play.mounted(Follow, moved(0.95, 0.5))
      yield* play.fire(name, "pointerenter")
      yield* play.mounted(Follow, Followed.Left())
      yield* play.expect(pie).toHaveAttribute("aria-valuetext", "Firefox: 25, 25%")
      yield* play.fire(name, "pointerleave")
      yield* play.expect(pie).toHaveAttribute("aria-valuenow", "1")
    }))

  it.effect("says that there is nothing when there is nothing", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pie, { shares: of([["A", null]], { words: { empty: "Nobody came" } }), label: "Visits" })
      yield* play.expect(pie).toBeAbsent()
      yield* play.expect(Locator.className("ec-nothing")).toHaveText("Nobody came")
    }))

  it.effect("of amounts that are all zero says that they are, and has nothing to go through", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pie, { shares: of([["A", 0], ["B", 0]]), label: "Visits", hole: true })
      yield* play.expect(pie).toHaveAttribute("aria-valuetext", "Total: 0")
      yield* play.expect(Locator.className("ec-nought")).toExist()
      yield* play.expect(Locator.className("ec-amount")).toHaveText("0")
      yield* play.expect(Locator.tag("tr")).toHaveCount(2)
    }))
})

const chart = Chart.make([1, 2, 3], { x: Chart.number((at) => at), marks: [Chart.line({ name: "A", y: (at) => at })] })
const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.div.children(Ranking(h, of([["/a", 200], ["/b", 50], ["/tiny", 0.01], ["/c", 0], ["/d", null]]), "Routes"), Spark(h, chart, "It goes up"))
})

layer(TestHost.layer(), { buildPerTest: true })("a ranking that can be pressed", (it) => {
  it.effect("tells which rows were pressed, also of the ones that were added up", () =>
    Effect.gen(function*() {
      const Pressed = Schema.Struct({ rows: Schema.Array(Schema.Number) })
      const shares = of([["A", 1], ["B", 50], ["C", 2], ["D", 40]], { most: 3 })
      const Page = Html.component({ name: "Page", model: Schema.Null, message: Pressed, events: Pressed }).make({
        init: () => null,
        update: ($, message) => $.emit(message),
        view: (h) => Ranking(h, shares, "Customers", { onPress: ({ rows }) => ({ rows }) })
      })
      const play = yield* HtmlPlay.make(Page, {})
      for (const name of ["D", "Other"]) yield* play.click(HtmlLocator.role("button", { name }))
      assert.deepStrictEqual(play.root.emitted, [{ rows: [3] }, { rows: [2, 0] }])
    }))
})

describe("a ranking and a small chart", () => {
  it.live("are plain elements: a table, and an image with a name", () =>
    Effect.gen(function*() {
      const { failures, html } = yield* HtmlServer.renderToHtml(Page, {}, { budget: 0 })
      assert.deepStrictEqual(failures, [])
      assert.deepStrictEqual([...html.matchAll(/<rect[^>]* width="([^"]+)"/g)].map((each) => each[1]), ["100%", "25%", "0.4%"])
      assert.match(html, /data-missing[^>]*><th[^>]*>\/d/)
      assert.match(html, /<svg(?=[^>]* role="img")(?=[^>]* aria-label="It goes up")/)
    }))
})
