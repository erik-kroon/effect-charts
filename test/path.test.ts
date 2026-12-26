import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { Chart, Scene } from "../src/index.ts"
import { blocksOf, extent } from "../src/internal/blocks.ts"
import * as path from "../src/internal/path.ts"

const Value = Schema.Int.check(Schema.isBetween({ minimum: -1000, maximum: 1000 }))
const Values = Schema.Array(Schema.NullOr(Value)).check(Schema.isMinLength(1))
/** Few enough pixels that even a short list has many values in each. */
const width = 5
// Each value then stands on an exact tenth of a pixel, so no rounding decides a test.
const height = 200

const viewOf = (length: number): path.View => ({ width, height, fromX: 0, toX: Math.max(1, length - 1), fromY: -1000, toY: 1000 })
const column = (values: ReadonlyArray<number | null>) => Float64Array.from(values, (value) => value ?? NaN)
const indexes = (length: number) => Float64Array.from({ length }, (_, i) => i)
const yOf = (value: number) => Math.round(((1000 - value) / 2000) * height * 10) / 10

/** The lowest and highest point of a path in each pixel column. */
const reachOf = (d: string): ReadonlyMap<number, readonly [number, number]> => {
  const reach = new Map<number, readonly [number, number]>()
  for (const [, x, y] of d.matchAll(/[ML](\S+?) ([\d.-]+)/g)) {
    const at = Math.min(width - 1, Math.floor(Number(x)))
    const [top, foot] = reach.get(at) ?? [Number(y), Number(y)]
    reach.set(at, [Math.min(top, Number(y)), Math.max(foot, Number(y))])
  }
  return reach
}

describe("a line with more points than pixels", () => {
  it.prop("reaches the lowest and the highest value of every pixel column, and nothing else", [Values], ([some]) => {
    // Repeated until it is dense. With 101 rows each one stands on an exact twentieth of a pixel, never rounded into the next.
    const values = Array.from({ length: 101 }, (_, i) => some[i % some.length]!)
    const view = viewOf(values.length)
    const made = path.line(indexes(values.length), column(values), [0, values.length], view, "straight")
    const wanted = new Map<number, readonly [number, number]>()
    values.forEach((value, i) => {
      if (value === null) return
      const at = Math.min(width - 1, Math.floor((i / view.toX) * width))
      const [top, foot] = wanted.get(at) ?? [yOf(value), yOf(value)]
      wanted.set(at, [Math.min(top, yOf(value)), Math.max(foot, yOf(value))])
    })
    assert.deepStrictEqual(new Map([...reachOf(made.line + made.alone)].sort(([a], [b]) => a - b)), new Map([...wanted].sort(([a], [b]) => a - b)))
  })

  it("has a path that does not grow with the rows", () => {
    const lengthOf = (rows: number) => {
      const ys = Float64Array.from({ length: rows }, (_, i) => Math.sin(i) * 900)
      return path.line(indexes(rows), ys, [0, rows], { ...viewOf(rows), width: 600 }, "straight").line.length
    }
    assert.isAtMost(lengthOf(1_000_000), 600 * 100)
    assert.isAtMost(lengthOf(1_000_000) / lengthOf(100_000), 1.05)
  })

  it("is one line over gaps that nobody can see, which does not grow with them, at any number of rows", () => {
    // 60,000 rows are read one by one, and more are read in blocks.
    for (const rows of [10_000, 60_000, 200_000, 1_000_000]) {
      const lengthOf = (every: number) => {
        const ys = Float64Array.from({ length: rows }, (_, i) => (i % every === 0 ? NaN : Math.sin(i) * 900))
        const { alone, line } = path.line(indexes(rows), ys, [0, rows], { ...viewOf(rows), width: 600 }, "straight")
        assert.strictEqual(line.split("M").length - 1, 1, `${rows} rows, with a gap at every ${every}`)
        return line.length + alone.length
      }
      assert.isAtMost(lengthOf(10) / lengthOf(rows), 1.1, `${rows} rows`)
    }
  })
})

describe("a line", () => {
  it.prop("starts again after each gap, and shows a value that stands alone", [Values], ([values]) => {
    const { alone, line } = path.line(indexes(values.length), column(values), [0, values.length], { ...viewOf(values.length), width: 1000 }, "straight")
    const runs = values.map((value) => (value === null ? " " : "x")).join("").split(" ").filter((run) => run !== "")
    assert.strictEqual(line.split("M").length - 1, runs.filter((run) => run.length > 1).length)
    assert.strictEqual(alone.split("M").length - 1, runs.filter((run) => run.length === 1).length)
  })

  it.prop("never goes outside the values it joins when it is smooth", [Schema.Array(Value).check(Schema.isMinLength(3))], ([values]) => {
    const { line } = path.line(indexes(values.length), column(values), [0, values.length], { ...viewOf(values.length), width: 1000 }, "smooth")
    values.slice(1).forEach((value, i) => {
      const [, y1, , y2] = line.split("C")[i + 1]!.split(" ").map(Number)
      const low = Math.min(yOf(value), yOf(values[i]!)) - 0.11
      const high = Math.max(yOf(value), yOf(values[i]!)) + 0.11
      for (const y of [y1!, y2!]) assert.isTrue(y >= low && y <= high, `${y} is outside ${low} to ${high}`)
    })
  })
})

describe("nearest", () => {
  it.prop("finds the row that no other is nearer than", [Schema.Array(Value).check(Schema.isMinLength(1)), Value], ([all, at]) => {
    const xs = Float64Array.from(all).sort()
    const found = Math.abs(xs[path.nearest(xs, at)]! - at)
    assert.isTrue(xs.every((x) => Math.abs(x - at) >= found))
  })
})

describe("very many values", () => {
  // The index of lowest and highest values has to give the same as reading all of them.
  const Kind = Schema.Literals(["walk", "noise", "gaps", "holes", "steps"])
  const columnOf = (kind: typeof Kind.Type, seed: number, rows: number) => {
    let [state, at] = [seed + 1, 0]
    const random = () => (state = (state * 16807) % 2147483647) / 2147483647
    return Float64Array.from({ length: rows }, (_, i) => {
      const next = random()
      if (kind === "walk") return (at += next - 0.5)
      if (kind === "gaps" && next < 0.02) return NaN
      if (kind === "holes" && Math.floor(i / 5000) % 3 === 1) return NaN
      return kind === "steps" ? Math.floor(i / 700) % 5 : next
    })
  }
  const Part = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }))

  it.prop("have the lowest and the highest of any range of them", [Kind, Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1e6 })), Part, Part], ([kind, seed, one, other]) => {
    const ys = columnOf(kind, seed, 70_001)
    const [first, last] = [Math.floor(Math.min(one, other) * 70_001), Math.floor(Math.max(one, other) * 70_001)]
    const known = ys.slice(first, last).filter((y) => y === y)
    const read = known.length === 0 ? undefined : [known.reduce((a, b) => Math.min(a, b)), known.reduce((a, b) => Math.max(a, b))]
    assert.deepStrictEqual<unknown>(extent(ys, [first, last]), read)
    assert.strictEqual(blocksOf(ys)!.unknown, ys.filter((y) => y !== y).length)
  }, { arbitrary: { runs: 40 } })

  it.prop("are drawn with every peak at its place, and with no line over a hole", [Kind, Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1e6 }))], ([kind, seed]) => {
    const [rows, width] = [200_000, 300]
    const ys = columnOf(kind, seed, rows)
    const view = { ...viewOf(rows), width }
    const [low, high] = extent(ys, [0, rows])!
    const drawn = { ...view, fromY: low, toY: high }
    const { line } = path.line(indexes(rows), ys, [0, rows], drawn, "straight")
    const places = [...line.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map(([, x, y]) => [Number(x), Number(y)] as const)
    // In each pixel, the line goes as high and as low as the values there.
    for (let pixel = 1; pixel < width - 1; pixel += 7) {
      const [from, to] = [pixel, pixel + 1].map((x) => Math.round((x / width) * (rows - 1)))
      const known = extent(ys.slice(from, to), [0, to! - from!])
      const near = places.filter(([x]) => x >= pixel - 0.6 && x <= pixel + 1.6).map(([, y]) => y)
      if (known === undefined) continue
      const [foot, top] = known.map((value) => ((high - value) / (high - low)) * drawn.height)
      assert.isTrue(Math.min(...near) <= top! + 0.06 && Math.max(...near) >= foot! - 0.06, `${kind} at ${pixel}: ${top} to ${foot}, and ${Math.min(...near)} to ${Math.max(...near)}`)
    }
    if (kind === "holes") assert.strictEqual(line.split("M").length - 1, 14)
  }, { arbitrary: { runs: 12 } })

  it("have their highest found at each end, and just after the last block", () => {
    for (const [at, rows] of [[0, 50_000], [49_999, 50_000], [50_016, 50_017], [31, 50_000], [32, 50_000], [1023, 50_000], [1024, 50_000]] as const) {
      const ys = new Float64Array(rows)
      ys[at] = 9
      ys[rows - 1 - at] ||= -9
      assert.deepStrictEqual(extent(ys, [0, rows]), [-9, 9], `${at} of ${rows}`)
    }
  })

  it("have no line over a hole, however many stand in a pixel", () => {
    for (const rows of [3000, 9000, 60_000, 200_000]) {
      const ys = Float64Array.from({ length: rows }, (_, i) => (Math.floor((i / rows) * 10) % 2 === 1 ? NaN : i % 7))
      const { line } = path.line(indexes(rows), ys, [0, rows], { ...viewOf(rows), width: 300 }, "straight")
      assert.strictEqual(line.split("M").length - 1, 5, `${rows} values`)
    }
  })

  it("that are written over after the chart was made give a wrong line at most, and never one without end", () => {
    const ys = Float64Array.from({ length: 50_000 }, (_, i) => Math.sin(i / 900) + (i % 7) / 10)
    const chart = Chart.make(ys, { x: Chart.number((_, i) => i), marks: [Chart.line({ name: "A", y: ys })] })
    const size = { width: 300, height: 100 }
    Scene.make(chart, size)
    ys.fill(0.5)
    const { layers } = Scene.make(chart, size, { from: 100, to: 49_900 })
    assert.match(layers[0]!.line, /^M[\d. ]+L/)
  })

  it("that are written into the same column again are read again", () => {
    const ys = Float64Array.from({ length: 50_000 }, (_, i) => i % 100)
    const of = () => Chart.make(ys, { x: Chart.number((_, i) => i), marks: [Chart.line({ name: "A", y: ys })] }).series[0]!.extent
    assert.deepStrictEqual(of(), [0, 99])
    ys.fill(700)
    // Both ends, since what is left over after the last block is read each time and would give one of them.
    assert.deepStrictEqual(of(), [700, 700])
  })
})
