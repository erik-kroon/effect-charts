import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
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
    assert.closeTo(lengthOf(1_000_000) / lengthOf(100_000), 1, 0.05)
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
