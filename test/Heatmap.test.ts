import { assert, describe, it, layer } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Chart, Follow, Followed, Grid, Heatmap, HeatmapEvents, Log, Scene } from "../src/index.ts"

type Row = readonly [row: string, column: string, value: number | null]
const of = (rows: ReadonlyArray<Row>, more: Partial<Grid.Options<Row>> = {}) =>
  Grid.make(rows, { row: ([row]) => row, column: ([, column]) => column, value: ([, , value]) => value, ...more })

const grid = of([["a", "Mon", 0], ["a", "Tue", 100], ["b", "Mon", null], ["b", "Wed", 50]])
const textsOf = ({ chart }: Grid.Grid) => chart.series.map(({ textAt }) => Array.from(chart.xs, (_, i) => textAt(i)))
const drawn = (grid: Grid.Grid, size: Scene.Size, window?: Scene.Window) => Grid.sceneOf(grid, Scene.make(grid.chart, size, window))

describe("a grid", () => {
  it("has a place for each row and column, and says which values are missing", () => {
    assert.deepStrictEqual([grid.rows, [0, 1, 2].map((i) => grid.chart.nameAt(i))], [["a", "b"], ["Mon", "Tue", "Wed"]])
    assert.deepStrictEqual(textsOf(grid), [["0", "100", "No data"], ["No data", "No data", "50"]])
  })

  it("gives zero no colour, and anything above it at least the first step", () => {
    assert.deepStrictEqual([0, 0.1, 50, 100, 1000].map((value) => grid.stepOf(value)), [0, 1, 6, 12, 12])
    assert.deepStrictEqual([of([["a", "b", 7]]).stepOf(7), of([["a", "b", 0]]).stepOf(0)], [12, 0])
    assert.deepStrictEqual([40, 50, 60].map((value) => of([["a", "1", 40], ["a", "2", 60]]).stepOf(value)), [1, 6, 12])
  })

  it("gives what is below zero another colour, as strong as the same distance above it", () => {
    const both = of([["a", "1", -20], ["a", "2", 40], ["a", "3", 0]])
    assert.deepStrictEqual([-40, -20, -0.1, 0, 20, 40].map((value) => both.stepOf(value)), [-12, -6, -1, 0, 6, 12])
    assert.deepStrictEqual([-1, -10].map((value) => of([["a", "1", -1], ["a", "2", -10]]).stepOf(value)), [-1, -12])
  })

  it("gives each ten the same number of steps on a scale of tens", () => {
    const tens = of([["a", "1", 1], ["a", "2", 100], ["a", "3", 10_000], ["a", "4", 0]], { scale: Log.log })
    assert.deepStrictEqual([1, 100, 10_000, 0].map((value) => tens.stepOf(value)), [1, 6, 12, 0])
    assert.throws(() => of([["a", "1", 1]], { scale: Log.log, domain: [0, 100] }), /has to go up/)
  })

  it("takes the order that it is given, and leaves out nothing without a word", () => {
    const some = of([["b", "2", 1], ["a", "1", 2]], { rows: ["a", "b"], columns: ["1", "2"] })
    assert.deepStrictEqual([textsOf(some), some.high], [[["2", "No data"], ["No data", "1"]], 2])
    assert.throws(() => of([["b", "2", 1]], { rows: ["a"] }), /"b" is not one of the rows/)
    assert.throws(() => of([["b", "2", 1]], { columns: ["1"] }), /"2" is not one of the columns/)
  })

  it("refuses two values for one place, and more cells than anyone can see", () => {
    assert.throws(() => of([["a", "b", 1], ["a", "b", null]]), /two rows for "b" and "a"/)
    assert.throws(() => of(Array.from({ length: 2001 }, (_, i) => [`r${i}`, `c${i}`, i])), /more cells than anyone can see/)
  })

  it("draws each cell once, inside its room, and marks the missing ones", () => {
    const { layers, missing } = drawn(grid, { width: 300, height: 100 })
    assert.deepStrictEqual(layers.map(({ d, step }) => [step, d]), [[6, "M200 50h98v48h-98Z"], [12, "M100 0h98v48h-98Z"]])
    assert.strictEqual(missing.outline.match(/M/g)!.length, 3)
    assert.strictEqual(missing.hatching, "M200 48L298 0M0 98L98 50M100 98L198 50")
    // In small cells the lines would be all that one sees.
    assert.strictEqual(drawn(grid, { width: 12, height: 8 }).missing.hatching, "")
  })

  it("draws very many cells as a few paths, never finer than one can see, and loses no high value", () => {
    const many = Array.from({ length: 1_000_000 }, (_, i) => [`row ${Math.floor(i / 5000)}`, `c${i % 5000}`, i === 777_777 ? 500 : 1] as const)
    const { layers, yTicks } = drawn(of(many), { width: 640, height: 240 })
    assert.deepStrictEqual(layers.map(({ step }) => step), [1, 12])
    assert.isBelow(layers[0]!.d.length, 640 * 240 * 5)
    assert.isTrue(yTicks.length <= 15)
  })
})

describe("a grid over time", () => {
  const minute = 60_000
  const cells = [0, 1, 2, 4].flatMap((at) => ["fast", "slow"].map((row) => ({ at: Date.UTC(2026, 11, 24, 10, at * 5), row, count: at })))
  const times = Grid.make(cells, { column: Chart.time((cell) => cell.at, { every: 5 * minute }), row: (cell) => cell.row, value: (cell) => cell.count, locale: "en-GB" })

  it("stands on a real scale, and shows the column that did not come", () => {
    assert.strictEqual(times.chart.length, 5)
    assert.strictEqual(times.chart.series[0]!.textAt(3), "No data")
    assert.deepStrictEqual(Scene.make(times.chart, { width: 500, height: 100 }).xTicks.map(({ text }) => text), ["10:00", "10:05", "10:10", "10:15", "10:20"])
  })

  it("can be zoomed like any other chart", () => {
    const { layers } = drawn(times, { width: 300, height: 100 }, { from: cells[0]!.at + 4 * minute, to: cells[0]!.at + 6 * minute })
    assert.deepStrictEqual(layers.map(({ d }) => d.match(/M/g)!.length), [2])
  })
})

const cells = HtmlLocator.role("slider", { name: "Errors" })
const at = (x: number, column: string) => (row: string) => ({ row, column, x })
const [monday, tuesday, wednesday] = [at(0, "Mon"), at(1, "Tue"), at(2, "Wed")]
const read = (cell: ReturnType<typeof monday> | null) => HeatmapEvents.Read({ cell })

layer(TestHost.layer(), { buildPerTest: true })("a heatmap", (it) => {
  it.effect("is read with the arrow keys in both directions, and stops at its edges", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Heatmap, { grid, label: "Errors" })
      yield* play.focus(cells)
      yield* play.expect(cells).toHaveAttribute("aria-valuetext", "a, Wed: No data")
      yield* play.keydown(cells, "Home")
      yield* play.expect(cells).toHaveAttribute("aria-valuetext", "a, Mon: 0")
      yield* play.keydown(cells, "ArrowLeft")
      yield* play.keydown(cells, "ArrowUp")
      yield* play.keydown(cells, "ArrowDown")
      yield* play.keydown(cells, "ArrowDown")
      yield* play.expect(cells).toHaveAttribute("aria-valuetext", "b, Mon: No data")
      yield* play.keydown(cells, "End")
      yield* play.expect(cells).toHaveAttribute("aria-valuetext", "b, Wed: 50")
      yield* play.keydown(cells, "Enter")
      assert.deepStrictEqual(play.root.emitted, [read(wednesday("a")), read(monday("a")), read(monday("b")), read(wednesday("b")), HeatmapEvents.Pressed({ cell: wednesday("b") })])
    }))

  it.effect("is read where the pointer is, tells each cell once, and hears a press", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Heatmap, { grid, label: "Errors" })
      yield* play.mounted(Follow, Followed.Moved({ across: 0.5, down: 0.2 }))
      yield* play.mounted(Follow, Followed.Moved({ across: 0.6, down: 0.3 }))
      yield* play.expect(cells).toHaveAttribute("aria-valuetext", "a, Tue: 100")
      yield* play.mounted(Follow, Followed.Pressed({ across: 0.6, down: 0.3 }))
      yield* play.mounted(Follow, Followed.Moved({ across: 1, down: 1 }))
      yield* play.mounted(Follow, Followed.Left())
      assert.deepStrictEqual(play.root.emitted, [read(tuesday("a")), HeatmapEvents.Pressed({ cell: tuesday("a") }), read(wednesday("b")), read(null)])
    }))

  it.effect("has its values as a table, and says what happened", () =>
    Effect.gen(function*() {
      const told = Grid.make([["a", 0, 7], ["b", 1, 9]] as const, {
        row: ([row]) => row,
        column: Chart.number(([, at]) => at),
        value: ([, , value]) => value,
        name: "Errors",
        periods: [{ name: "Incident", from: 1, to: 1 }]
      })
      const play = yield* HtmlPlay.make(Heatmap, { grid: told, label: "Errors" })
      yield* play.mounted(Follow, Followed.Moved({ across: 0.9, down: 0.9 }))
      yield* play.expect(Locator.className("ec-reading")).toHaveText("1bErrors9Incident")
      yield* play.fire(Locator.tag("details"), "toggle", { open: true, wasOpen: false })
      yield* play.expect(Locator.tag("table")).toHaveText("Errorsab07No data1No data9")
      yield* play.expect(Locator.className("ec-notes")).toHaveText("Incident: 1 – 1")
    }))

  it.effect("has a key that says what a cell with no colour is, and one with lines", () =>
    Effect.gen(function*() {
      const of = (...values: ReadonlyArray<number | null>) => Grid.make(values, { column: (_, i) => `c${i}`, row: () => "A", value: (value) => value })
      const key = Locator.className("ec-ramp")
      const some = yield* HtmlPlay.make(Heatmap, { grid: of(0, 3, null), label: "some" })
      yield* some.expect(key).toHaveText("03No data")
      yield* some.expect(Locator.inside(key, Locator.className("ec-nought"))).toExist()
      const all = yield* HtmlPlay.make(Heatmap, { grid: of(1, 3), label: "all" })
      yield* all.expect(key).toHaveText("13")
      yield* all.expect(Locator.inside(key, Locator.className("ec-nought"))).toBeAbsent()
    }))
})
