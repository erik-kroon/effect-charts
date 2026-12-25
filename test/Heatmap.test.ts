import { assert, describe, it, layer } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { Follow, Followed, Grid, Heatmap, HeatmapEvents, Log } from "../src/index.ts"

type Row = readonly [row: string, column: string, value: number | null]
const of = (rows: ReadonlyArray<Row>, more: Partial<Grid.Options<Row>> = {}) =>
  Grid.make(rows, { row: ([row]) => row, column: ([, column]) => column, value: ([, , value]) => value, ...more })

const grid = of([["a", "Mon", 0], ["a", "Tue", 100], ["b", "Mon", null], ["b", "Wed", 50]])

describe("a grid", () => {
  it("has a place for each row and column, and says which values are missing", () => {
    assert.deepStrictEqual([grid.columns, grid.rows], [["Mon", "Tue", "Wed"], ["a", "b"]])
    assert.deepStrictEqual([0, 1, 2].flatMap((column) => [0, 1].map((row) => grid.textAt(column, row))), ["0", "No data", "100", "No data", "No data", "50"])
  })

  it("gives the lowest value the first step of colour and the highest the last", () => {
    assert.deepStrictEqual([0, 50, 100, 1000, -5].map((value) => grid.stepOf(value)), [0, 6, 11, 11, 0])
    assert.strictEqual(of([["a", "b", 7]]).stepOf(7), 11)
  })

  it("gives each ten the same number of steps on a scale of tens", () => {
    const tens = of([["a", "1", 1], ["a", "2", 100], ["a", "3", 10_000], ["a", "4", 0]], { scale: Log.log })
    assert.deepStrictEqual([1, 100, 10_000, 0].map((value) => tens.stepOf(value)), [0, 6, 11, 0])
    assert.strictEqual(tens.low, 1)
  })

  it("takes the order that it is given, and leaves out the rest", () => {
    const some = of([["b", "2", 1], ["a", "1", 2], ["c", "1", 900]], { rows: ["a", "b"], columns: ["1", "2"] })
    assert.deepStrictEqual([some.valueAt(0, 0), some.valueAt(1, 1), some.high], [2, 1, 2])
  })

  it("refuses two values for one place", () => {
    assert.throws(() => of([["a", "b", 1], ["a", "b", null]]), /two rows for "b" and "a"/)
  })

  it("draws each cell once, inside its room, and marks the missing ones", () => {
    const { layers, missing } = Grid.sceneOf(grid, { width: 300, height: 100 })
    assert.deepStrictEqual(layers.map(({ d, step }) => [step, d]), [[0, "M0 0h98v48h-98Z"], [6, "M200 50h98v48h-98Z"], [11, "M100 0h98v48h-98Z"]])
    assert.strictEqual(missing.outline.match(/M/g)!.length, 3)
    assert.strictEqual(missing.hatching, "M200 48L298 0M0 98L98 50M100 98L198 50")
    // In small cells the lines would be all that one sees.
    assert.strictEqual(Grid.sceneOf(grid, { width: 12, height: 8 }).missing.hatching, "")
  })

  it("draws ten thousand cells as a few paths, with as many names as there is room for", () => {
    const large = of(Array.from({ length: 10_000 }, (_, i) => [`row ${Math.floor(i / 100)}`, `c${i % 100}`, i] as const))
    const { xTicks, layers, yTicks } = Grid.sceneOf(large, { width: 640, height: 240 })
    assert.strictEqual(layers.length, 12)
    assert.isTrue(yTicks.length <= 15 && xTicks.length < 40)
  })
})

const cells = HtmlLocator.role("slider", { name: "Errors" })
const read = (row: string, column: string) => HeatmapEvents.Read({ cell: { row, column } })

layer(TestHost.layer(), { buildPerTest: true })("a heatmap", (it) => {
  it.effect("is read with the arrow keys in both directions, and stops at its edges", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Heatmap, { grid, label: "Errors" })
      yield* play.focus(cells)
      yield* play.expect(cells).toHaveAttribute("aria-valuetext", "a, Mon: 0")
      yield* play.keydown(cells, "ArrowLeft")
      yield* play.keydown(cells, "ArrowDown")
      yield* play.expect(cells).toHaveAttribute("aria-valuetext", "b, Mon: No data")
      yield* play.keydown(cells, "End")
      yield* play.expect(cells).toHaveAttribute("aria-valuenow", "6")
      yield* play.keydown(cells, "PageUp")
      yield* play.expect(cells).toHaveAttribute("aria-valuetext", "a, Wed: No data")
      assert.deepStrictEqual(play.root.emitted, [read("a", "Mon"), read("b", "Mon"), read("b", "Wed"), read("a", "Wed")])
    }))

  it.effect("is read where the pointer is, and tells each cell once", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Heatmap, { grid, label: "Errors" })
      yield* play.mounted(Follow, Followed.Moved({ across: 0.5, down: 0.2 }))
      yield* play.mounted(Follow, Followed.Moved({ across: 0.6, down: 0.3 }))
      yield* play.expect(cells).toHaveAttribute("aria-valuetext", "a, Tue: 100")
      yield* play.mounted(Follow, Followed.Moved({ across: 1, down: 1 }))
      yield* play.mounted(Follow, Followed.Left())
      assert.deepStrictEqual(play.root.emitted, [read("a", "Tue"), read("b", "Wed"), HeatmapEvents.Read({ cell: null })])
    }))
})
