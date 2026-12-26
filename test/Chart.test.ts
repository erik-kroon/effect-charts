import { assert, describe, it } from "@effect/vitest"
import { DateTime, Equal, Schema } from "effect"
import { Chart, Scene } from "../src/index.ts"
import * as Scale from "../src/Scale.ts"

const Value = Schema.Int.check(Schema.isBetween({ minimum: -1e6, maximum: 1e6 }))
const Values = Schema.Array(Schema.NullOr(Value)).check(Schema.isMinLength(1), Schema.isMaxLength(40))

type Row = { readonly a: number | null; readonly b: number | null }
const rowsOf = (a: ReadonlyArray<number | null>, b: ReadonlyArray<number | null> = a): ReadonlyArray<Row> =>
  a.map((each, i) => ({ a: each, b: b[i] ?? null }))
const a = { name: "A", y: (row: Row) => row.a }
const b = { name: "B", y: (row: Row) => row.b }
const byIndex = Chart.category<Row>((_, i) => `row ${i}`)
const sceneOf = (rows: ReadonlyArray<Row>, marks: Chart.Options<Row>["marks"], y: Chart.Y = {}) => Scene.make(Chart.make(rows, { x: byIndex, marks, y }))
const placesOf = (scene: Scene.Scene, index: number) => Scene.placesOf(scene, scene.chart.series[index]!)

describe("the scale", () => {
  it.prop("has zero, and leaves no value outside", [Values], ([values]) => {
    const scene = sceneOf(rowsOf(values), [Chart.line(a)])
    assert.isTrue(scene.from <= 0 && scene.to >= 0)
    for (const { y } of placesOf(scene, 0)) assert.isTrue(y >= 0 && y <= 100)
  })

  it("leaves zero out only when you say so, and never under a bar", () => {
    const rows = rowsOf([100, 104])
    assert.isAbove(sceneOf(rows, [Chart.line(a)], { zero: false }).from, 90)
    assert.strictEqual(sceneOf(rows, [Chart.bar(a)], { zero: false }).from, 0)
    assert.strictEqual(sceneOf(rows, [Chart.area(a)], { zero: false }).from, 0)
  })

  it("works with one row, equal values, no value and no row", () => {
    for (const values of [[5], [0], [5, 5], [null], [null, null], []]) {
      for (const mark of [Chart.line, Chart.area, Chart.bar]) {
        const scene = sceneOf(rowsOf(values), [mark(a)])
        assert.isTrue(scene.to > scene.from && scene.window.to > scene.window.from)
        assert.notMatch(JSON.stringify([scene.layers.map(({ area, line, points }) => [area, line, points]), scene.yTicks, scene.xTicks]), /NaN|Infinity|null/)
      }
    }
  })

  it("has the exact ends that you give", () => {
    const { from, to } = sceneOf(rowsOf([3, 7]), [Chart.line(a)], { domain: [1, 9.5] })
    assert.deepStrictEqual([from, to], [1, 9.5])
  })
})

describe("bars", () => {
  it.prop("start at zero, go to their side, and are as high as their value", [Values, Values], ([one, other]) => {
    const scene = sceneOf(rowsOf(one, other), [Chart.bar(a), Chart.bar(b)])
    for (const index of [0, 1]) {
      for (const { height, value, y } of placesOf(scene, index)) {
        assert.closeTo(value < 0 ? y : y + height, scene.zero!, 0.01)
        assert.closeTo(height, (Math.abs(value) / (scene.to - scene.from)) * 100, 0.01)
      }
    }
  })

  it("go up for a gain and down for a loss, from the same place", () => {
    const { layers, zero } = sceneOf(rowsOf([5, -5]), [Chart.bar(a)])
    const drawn = [...layers[0]!.area.matchAll(/M\S+ (\S+)v(-?[\d.]+)/g)].map(([, y, by]) => [Number(y), Math.sign(Number(by))])
    assert.deepStrictEqual(drawn, [[(zero! / 100) * 240, -1], [(zero! / 100) * 240, 1]])
  })

  it.prop("stand on each other in a stack, on each side of zero", [Values, Values], ([one, other]) => {
    const { chart } = sceneOf(rowsOf(one, other), [Chart.bar({ ...a, stack: "s" }), Chart.bar({ ...b, stack: "s" })])
    const [first, second] = chart.series
    one.forEach((value, i) => {
      const next = other[i] ?? null
      if (value === null || next === null) return
      assert.strictEqual(second!.low[i], Math.sign(value) * Math.sign(next) >= 0 && (value < 0) === (next < 0) ? value : 0)
      assert.strictEqual(second!.high[i]! - second!.low[i]!, next)
      assert.strictEqual(first!.low[i], 0)
    })
  })

  it("stand beside each other inside the room of their row", () => {
    for (const count of [1, 2, 12, 60]) {
      const scene = sceneOf(rowsOf(Array.from({ length: count }, () => 1)), [Chart.bar(a), Chart.bar(b)])
      const [first, second] = [placesOf(scene, 0), placesOf(scene, 1)]
      first.forEach((bar, i) => {
        assert.isAtLeast(bar.x, (i / count) * 100)
        assert.isAtMost(bar.x + bar.width, second[i]!.x + 0.001)
        assert.isAtMost(second[i]!.x + second[i]!.width, ((i + 1) / count) * 100)
        assert.isAtMost(bar.width * 6.4, 24.01)
      })
    }
  })

  it("have no ink for a zero, and tell it from a value that nobody knows", () => {
    const zero = sceneOf(rowsOf([0, 5]), [Chart.bar(a)])
    const missing = sceneOf(rowsOf([null, 5]), [Chart.bar(a)])
    assert.strictEqual(zero.layers[0]!.area.split("M").length, 2)
    assert.strictEqual(missing.layers[0]!.area.split("M").length, 2)
    assert.strictEqual(zero.missing.outline, "")
    assert.notStrictEqual(missing.missing.outline, "")
    assert.strictEqual(Scene.read(zero, 0)!.items[0]!.text, "0")
  })
})

describe("a value that nobody knows", () => {
  const rows = [{ v: 1 }, { v: null }, { v: undefined }, { v: 4 }]
  const chart = Chart.make(rows, { x: Chart.category((_, i) => String(i)), words: { missing: "Saknas" }, marks: [Chart.line({ name: "A", y: ({ v }) => v })] })

  it("is said to be missing, and never to be zero", () => {
    const [item] = Scene.read(Scene.make(chart), 1)!.items
    assert.deepStrictEqual([item!.text, item!.isMissing, item!.place], ["Saknas", true, undefined])
  })

  it("is not a row that the mark has nothing to do with", () => {
    assert.deepStrictEqual(Scene.read(Scene.make(chart), 2)!.items, [])
    assert.strictEqual(chart.series[0]!.unknown, 1)
  })

  it("is also a number that is none", () => {
    const column = Float64Array.of(1, NaN, Infinity, 4)
    const { series } = Chart.make(column, { x: Chart.number((_, i) => i), marks: [Chart.line({ name: "A", y: column })] })
    assert.strictEqual(series[0]!.unknown, 2)
    assert.deepStrictEqual([...series[0]!.values], [1, NaN, NaN, 4])
  })
})

describe("an estimate", () => {
  const rows = [10, 20, 30, 40, 50].map((value, i) => ({ value, isEstimate: i === 1 || i > 2 }))
  const chart = Chart.make(rows, {
    x: Chart.category((_, i) => String(i)),
    marks: [Chart.line({ name: "Actual", y: ({ value }) => value, estimate: { name: "Forecast", when: ({ isEstimate }) => isEstimate } })]
  })
  const scene = Scene.make(chart)

  it("has the lines to it and from it, and the settled part has the rest", () => {
    const { estimate, line, points } = scene.layers[0]!
    // Rows 0 to 2 and rows 2 to 4. Rows 0 and 2 are settled with no settled row beside them.
    assert.strictEqual(estimate.line.split("M").length, 3)
    assert.strictEqual(line, "")
    assert.strictEqual(points.split("M").length, 3)
  })

  it("is read with its own name", () => {
    assert.deepStrictEqual([0, 1].map((at) => Scene.read(scene, at)!.items[0]!.name), ["Actual", "Forecast"])
  })
})

describe("the rows", () => {
  const dated = [["2026-03-01", 3], ["2026-01-01", 1], ["not a date", 9], ["2026-02-01", 2]] as const
  const chart = Chart.make(dated, { x: Chart.time(([at]) => new Date(at)), marks: [Chart.line({ name: "A", y: ([, v]) => v, text: ([at, v]) => `${v} at ${at}` })] })

  it("may come in any order, and keep the index that you know", () => {
    assert.deepStrictEqual([...chart.series[0]!.values], [1, 2, 3])
    assert.deepStrictEqual([0, 1, 2].map((at) => chart.rowAt(at)), [1, 3, 0])
    assert.strictEqual(Scene.read(Scene.make(chart), 0)!.items[0]!.text, "1 at 2026-01-01")
  })

  it("are counted when they have no place", () => {
    assert.strictEqual(chart.skipped, 1)
    assert.strictEqual(chart.length, 3)
  })

  it("take a time of Effect", () => {
    const at = DateTime.makeUnsafe("2026-05-01T00:00:00Z")
    assert.strictEqual(Chart.make([at], { x: Chart.time((row) => row), marks: [] }).xs[0], Date.UTC(2026, 4))
  })

  it("are used without a copy when they are columns", () => {
    const xs = Float64Array.of(1, 2)
    const ys = Float64Array.of(3, 4)
    const made = Chart.make(xs, { x: Chart.number(xs), marks: [Chart.line({ name: "A", y: ys })] })
    assert.strictEqual(made.xs, xs)
    assert.strictEqual(made.series[0]!.values, ys)
  })

  it("fail with a clear message when a column is too short", () => {
    assert.throws(() => Chart.make([1, 2, 3], { x: Chart.number((row) => row), marks: [Chart.line({ name: "Cash", y: Float64Array.of(1) })] }), /"Cash" has 1 values for 3 rows/)
  })
})

describe("a chart", () => {
  it("is compared by reference, however many rows it has", () => {
    const one = Chart.make([1], { x: Chart.number((row) => row), marks: [] })
    assert.isTrue(Equal.equals(one, one))
    // All that is in it is the same. To find that out, a million numbers would have to be read.
    assert.isFalse(Equal.equals(one, new Chart.Chart({ ...one })))
  })

  it("gives the same scene until something changes", () => {
    const { chart } = sceneOf(rowsOf([1, 2, 3]), [Chart.line(a)])
    assert.strictEqual(Scene.make(chart), Scene.make(chart))
    assert.notStrictEqual(Scene.make(chart), Scene.make(chart, { width: 300, height: 100 }))
    assert.notStrictEqual(Scene.make(chart), Scene.make(chart, undefined, { from: 0, to: 1 }))
  })
})

describe("a window", () => {
  const values = Float64Array.from({ length: 100 }, (_, i) => i)
  const scene = Scene.make(Chart.make(values, { x: Chart.number(values), marks: [Chart.line({ name: "A", y: values })] }), undefined, { from: 10, to: 19 })

  it("fits the scale to what is in view, and the line goes on past the edges", () => {
    assert.strictEqual(scene.to, 20)
    assert.match(scene.layers[0]!.line, /^M-/)
    assert.deepStrictEqual(Scene.inView(scene), [10, 20])
  })

  it("reads nothing outside it", () => {
    assert.strictEqual(Scene.nearest(scene, 50), 19)
    assert.strictEqual(Scene.nearest(Scene.make(scene.chart, undefined, { from: 10.2, to: 10.4 }), 10.3), undefined)
  })
})

describe("the words of the scales", () => {
  it("never stand on each other", () => {
    const names = Array.from({ length: 400 }, (_, i) => `category ${i}`)
    const chart = Chart.make(names, { x: Chart.category((name) => name), marks: [Chart.bar({ name: "A", y: () => 1 })] })
    for (const width of [200, 360, 900]) {
      const { xTicks } = Scene.make(chart, { width, height: 200 })
      const spans = xTicks.map(({ middle, text }) => {
        const [at, wide] = [(middle / 100) * width, Scale.widthOf(text)]
        return [at - wide / 2, at + wide / 2] as const
      })
      assert.isAtLeast(spans.length, 2)
      spans.slice(1).forEach(([from], i) => assert.isAbove(from, spans[i]![1]))
      assert.isTrue(spans[0]![0] >= -0.1 && spans[spans.length - 1]![1] <= width + 0.1)
      // One step for all of them, also where some would have had room for more.
      assert.strictEqual(new Set(xTicks.slice(1).map(({ value }, i) => value - xTicks[i]!.value)).size, 1)
    }
  })
})
