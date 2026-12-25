import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { Chart, Format, Log, Scene } from "../src/index.ts"
import * as Scale from "../src/Scale.ts"

// Mistakes that other chart libraries made, or that a study of them found here. research/other-libraries.md says which.

const utc = (...parts: [number, number, number?, number?, number?, number?]) => Date.UTC(...parts)
const size = { width: 640, height: 240 }
const lineOf = (points: ReadonlyArray<readonly [x: number, y: number | null]>, y: Chart.Y = {}, options: Partial<Chart.AreaOptions<readonly [number, number | null]>> = {}, mark: typeof Chart.area = Chart.line) =>
  Chart.make(points, { x: Chart.number(([x]) => x), y, marks: [mark({ name: "A", y: ([, y]) => y, ...options })] })
const pathsOf = (scene: Scene.Scene) => scene.layers.map(({ area, estimate, line, points }) => [area, line, points, estimate.area, estimate.line, estimate.points].join("")).join("")

/** Every place that a path goes to, also with the relative steps that we write. */
const placesOf = (d: string) => {
  const places: Array<readonly [number, number]> = []
  let [x, y] = [0, 0]
  for (const [, command, rest] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const n = rest!.trim().split(/[\s,]+/).filter((each) => each !== "").map(Number)
    if (command === "M" || command === "L") [x, y] = [n[0]!, n[1]!]
    else if (command === "C") {
      places.push([n[0]!, n[1]!], [n[2]!, n[3]!])
      ;[x, y] = [n[4]!, n[5]!]
    } else if (command === "H") x = n[0]!
    else if (command === "V") y = n[0]!
    else if (command === "h") x += n[0]!
    else if (command === "v") y += n[0]!
    else if (command === "q") [x, y] = [x + n[2]!, y + n[3]!]
    else if (command !== "Z") throw new Error(`an unknown command ${command}`)
    places.push([x, y])
  }
  return places
}

const Real = Schema.Int.check(Schema.isBetween({ minimum: -1000, maximum: 1000 }))
const Points = Schema.Array(Schema.Struct({ x: Real, y: Schema.NullOr(Real) })).check(Schema.isMinLength(2), Schema.isMaxLength(12))

describe("a path", () => {
  it.prop("never leaves the plot by more than a little, however far one zooms or whatever the scale is", [
    Points,
    Schema.Literals(["straight", "smooth", "step"]),
    Schema.Literals(["line", "area", "bar"]),
    Real,
    Schema.Literals([1e-6, 0.01, 3, 5000]),
    Schema.Literals(["fit", "fixed"])
  ], ([points, curve, kind, from, wide, scale]) => {
    const chart = lineOf(points.map(({ x, y }) => [x, y] as const), scale === "fixed" ? { domain: [0, 0.001] } : {}, { curve }, kind === "bar" ? Chart.bar : Chart[kind])
    const scene = Scene.make(chart, size, { from, to: from + wide })
    for (const [x, y] of placesOf(pathsOf(scene))) assert.isTrue(x >= -40 && x <= 680 && y >= -40 && y <= 280, `${x} ${y}`)
  })

  it("is in the plot from edge to edge in a window between two rows", () => {
    for (const curve of ["straight", "smooth"] as const) {
      const scene = Scene.make(lineOf([[0, 100], [10, 500], [20, 600], [30, 900]], { zero: false }, { curve }), size, { from: 14, to: 14.001 })
      const places = placesOf(pathsOf(scene))
      assert.isTrue(Math.min(...places.map(([x]) => x)) <= 0 && Math.max(...places.map(([x]) => x)) >= 640)
      // The line goes on ten pixels past each side, and a little up or down on the way.
      assert.isTrue(places.every(([, y]) => y >= -10 && y <= 250), JSON.stringify(places))
      assert.isTrue(scene.from > 400 && scene.to < 700)
    }
  })

  it("is cut when a value is outside the scale that you give", () => {
    assert.isTrue(Scene.make(lineOf([[0, 1], [1, 100]], { domain: [0, 10] })).isCut)
    assert.isFalse(Scene.make(lineOf([[0, 1], [1, 9]], { domain: [0, 10] })).isCut)
  })

  it("does not grow with the gaps", () => {
    const n = 200_000
    const xs = Float64Array.from({ length: n }, (_, i) => i)
    for (const every of [10, 2]) {
      const ys = Float64Array.from({ length: n }, (_, i) => (i % every === 0 ? NaN : Math.sin(i)))
      for (const mark of [Chart.line, Chart.area]) {
        const scene = Scene.make(Chart.make(xs, { x: Chart.number(xs), marks: [mark({ name: "A", y: ys })] }), size)
        assert.isAtMost(pathsOf(scene).length, 200_000)
        assert.isAtLeast(scene.missing.fields.length, 1)
        assert.isAtMost(scene.missing.fields.length, 640)
      }
    }
  })

  it("still ends at a gap that is wider than a pixel", () => {
    const n = 100_000
    const xs = Float64Array.from({ length: n }, (_, i) => i)
    const ys = Float64Array.from({ length: n }, (_, i) => (i > 50_000 && i < 51_000 ? NaN : 1))
    assert.strictEqual(pathsOf(Scene.make(Chart.make(xs, { x: Chart.number(xs), marks: [Chart.line({ name: "A", y: ys })] }), size)).split("M").length, 3)
  })
})

describe("a row that is not there", () => {
  const rows = [{ at: utc(2026, 0), v: 1 }, { at: utc(2026, 1), v: 2 }, { at: utc(2026, 4), v: 5 }]
  const chart = Chart.make(rows, { x: Chart.time(({ at }) => at, { every: "month" }), marks: [Chart.line({ name: "A", y: ({ v }) => v })] })

  it("is a gap when you say how often a row comes", () => {
    assert.deepStrictEqual([...chart.xs], [0, 1, 2, 3, 4].map((month) => utc(2026, month)))
    const scene = Scene.make(chart)
    const reading = Scene.read(scene, 2)!
    assert.deepStrictEqual([reading.text, reading.row, reading.items[0]!.isMissing], ["March 2026", undefined, true])
    assert.strictEqual(Scene.read(scene, 4)!.row, 2)
    assert.isAtLeast(scene.missing.fields.length, 1)
  })

  it("counts in the calendar and in milliseconds, and lets a row come a little late", () => {
    const all = (every: Chart.Every, ...at: ReadonlyArray<number>) => Chart.make(at, { x: Chart.time((each) => each, { every }), marks: [] }).length
    assert.strictEqual(all("day", utc(2026, 2, 28), utc(2026, 3, 2)), 6)
    assert.strictEqual(all("year", utc(2020, 0), utc(2026, 0)), 7)
    assert.strictEqual(all(60_000, 0, 61_000, 119_500, 300_000), 6)
    assert.strictEqual(all("month", utc(2026, 0, 31), utc(2026, 1, 28), utc(2026, 2, 31)), 3)
  })

  it("does not fill the memory when the interval is wrong", () => {
    assert.throws(() => Chart.make([0, 1e12], { x: Chart.time((at) => at, { every: 1 }), marks: [] }), /every/)
  })
})

describe("bars", () => {
  it("keep their width when two rows nearly share a place", () => {
    const at = [0, 1, 2, 3, 4, 5].map((month) => utc(2026, month))
    const chart = Chart.make([...at, at[2]! + 1000], { x: Chart.time((each) => each), marks: [Chart.bar({ name: "A", y: () => 1 })] })
    assert.isAbove(Scene.placesOf(Scene.make(chart), chart.series[0]!)[0]!.width, 2)
  })
})

describe("the words of a scale", () => {
  it("are never the same twice, in any language", () => {
    for (const locale of ["en", "ja", "zh", "ko", "en-IN", "de", "sv-SE", "ar"]) {
      for (const all of [[10_000, 15_000, 20_000], [0, 50_000, 100_000, 150_000], [1e6, 1.05e6], [100_000, 150_000, 200_000], [1e-22, 2e-22]]) {
        assert.strictEqual(new Set(Scale.numberTexts(all, locale)).size, all.length, `${locale}: ${Scale.numberTexts(all, locale).join(" ")}`)
      }
    }
  })

  it("write a year as a year", () => {
    const chart = lineOf([[2020, 1], [2024, 2]])
    assert.deepStrictEqual(Scene.make(chart, size).xTicks.map(({ text }) => text), ["2020", "2021", "2022", "2023", "2024"])
    assert.strictEqual(chart.textAt(0), "2020")
    assert.strictEqual(lineOf([[1000, 1], [9000, 2]]).textAt(1), "9,000")
  })

  it("have no half of a thing that is counted", () => {
    const { yTicks } = Scene.make(lineOf([[0, 0], [1, 2]], { step: 1 }), size)
    assert.deepStrictEqual(yTicks.map(({ value }) => value), [0, 1, 2])
  })

  it("have as much room as their letters need", () => {
    const names = ["WWWWWWWW", "東京都渋谷区", "Konsultarvoden", "iiiiiiiiii"]
    const real = [93, 72, 88, 28]
    names.forEach((name, i) => assert.closeTo(Scale.widthOf(name), real[i]!, 8, name))
  })
})

describe("the ticks", () => {
  it("go up and are few for numbers that are nearly the same, very large or very small", () => {
    for (const value of [5, 1e8, 1e12, 1e15, 1e16, -1e16, 1e30, 1e-22, -1e-300]) {
      for (const other of [value, value * (1 + 1e-15), value * 1.5]) {
        const { from, to, yTicks } = Scene.make(lineOf([[0, value], [1, other]], { zero: false }), size)
        assert.isTrue(from < to && yTicks.length >= 1 && yTicks.length < 20, `${yTicks.length} for ${value}`)
        yTicks.slice(1).forEach((tick, i) => assert.isAbove(tick.value, yTicks[i]!.value))
        for (const { place } of yTicks) assert.isTrue(place >= -0.01 && place <= 100.01, `${place}`)
      }
    }
    assert.isAtMost(Scale.ticks(1e15, 1e15 + 0.5, 5).length, 10)
  })

  it("are refused for a scale that goes down, with words that say so", () => {
    assert.throws(() => lineOf([[0, 1]], { domain: [10, 0] }), /domain/)
  })
})

describe("the finest unit of a million times", () => {
  it("is found at once", () => {
    const all = Float64Array.from({ length: 1_000_000 }, (_, i) => utc(2026, 0) + i * 1000)
    // The best of some, since a computer that does much else stops now and then.
    const took = Array.from({ length: 8 }, () => {
      const from = performance.now()
      assert.strictEqual(Scale.finestOf(all), "second")
      return performance.now() - from
    })
    // Looking at each time by itself took 90 ms and more.
    assert.isBelow(Math.min(...took), 40)
  })

  it.prop("is the same as when each time is looked at alone", [
    Schema.Array(Schema.Tuple([Schema.Int.check(Schema.isBetween({ minimum: -300, maximum: 900 })), Schema.Literals([0, 0, 0, 86_400_000, 3_600_000, 61_000, 7])])).check(Schema.isMinLength(1))
  ], ([some]) => {
    const all = Float64Array.from(some, ([month, more]) => utc(1970, month) + more)
    const order = ["year", "month", "day", "minute", "second", "ms"]
    const finest = Math.max(...Array.from(all, (at) => order.indexOf(Scale.unitOf(at))))
    assert.strictEqual(Scale.finestOf(all), order[finest])
  })
})

// Below is what a second study found, by trying to break the library. Each was wrong once.

const x = Chart.number<unknown>((_, i) => i)
const barsIn = (d: string) =>
  d.split("M").slice(1).map((bar) => {
    const [, left, corner = "0", wide] = /^(-?[\d.]+) [^h]*?(?:q0 \S+ (\S+) [^h]*)?h([\d.]+)/.exec(bar)!
    return { left: Number(left), wide: Number(wide) + 2 * Number(corner) }
  })
const known = (...values: ReadonlyArray<number | null>) => Chart.make(values, { x, marks: [Chart.line({ name: "A", y: (value) => value })] })

describe("a time that is none", () => {
  it("is said to be one, and does not keep the computer busy without end", () => {
    const nanoseconds = [0, 1, 2].map((i) => 1.7e18 + i * 3.6e12)
    assert.throws(() => Chart.make(nanoseconds, { x: Chart.time((at) => at), marks: [] }), /no time in milliseconds.*nanoseconds/)
    assert.throws(() => Chart.make(["2026-01-01" as unknown as Date], { x: Chart.time((at) => at), marks: [] }), /"2026-01-01" is no place on x/)
  })

  it("is not something that happened at the first row", () => {
    const chart = Chart.make([1, 2], { x: Chart.time((at) => at), marks: [], events: [{ name: "E", at: new Date("x") }], periods: [{ name: "P", from: new Date("x"), to: 5 }] })
    assert.deepStrictEqual([chart.events, chart.periods], [[], []])
  })
})

describe("very many bars", () => {
  const sizeOf = { width: 640, height: 200 }

  it("leave the places empty where no row is", () => {
    const minutes = [0, 1, 700, 1400].map((minute) => Date.UTC(2026, 0, 1, 0, minute))
    const scene = Scene.make(Chart.make(minutes, { x: Chart.time((at) => at), marks: [Chart.bar({ name: "A", y: () => 1 })] }), sizeOf)
    const bars = barsIn(scene.layers[0]!.area)
    assert.isTrue(bars.length >= 3 && bars.length <= 4 && bars.every(({ wide }) => wide < 3), JSON.stringify(bars))
  })

  it("keep what is estimated apart, and stand beside each other", () => {
    const rows = Array.from({ length: 900 }, (_, i) => i)
    const { layers } = Scene.make(
      Chart.make(rows, {
        x,
        marks: [
          Chart.bar({ name: "A", y: () => 3, estimate: { name: "Guess", when: (_, i) => i >= 450 } }),
          Chart.bar({ name: "B", y: () => 9 })
        ]
      }),
      sizeOf
    )
    const [settled, guess, other] = [layers[0]!.area, layers[0]!.estimate.area, layers[1]!.area].map(barsIn)
    assert.isTrue(settled!.every(({ left }) => left < 322) && guess!.every(({ left }) => left > 317))
    const taken = new Set([...settled!, ...guess!].map(({ left }) => left))
    assert.isTrue(other!.length > 100 && other!.every(({ left }) => !taken.has(left)))
  })

  it("never lose the highest one", () => {
    const rows = Float64Array.from({ length: 100_000 }, (_, i) => (i === 77_777 ? 50 : 1))
    const scene = Scene.make(Chart.make(rows, { x, marks: [Chart.bar({ name: "A", y: rows })] }), sizeOf)
    assert.strictEqual(scene.to, 50)
    assert.include(scene.layers[0]!.area, "v-200")
    assert.isBelow(scene.layers[0]!.area.length, 40_000)
  })

  it("do not grow when one row comes much later", () => {
    const at = [...Array.from({ length: 60 }, (_, i) => i), 10_100]
    assert.strictEqual(Chart.make(at, { x: Chart.number((each) => each), marks: [Chart.bar({ name: "A", y: () => 1 })] }).step, 1)
  })
})

describe("a small part of a stack", () => {
  it("can still be seen", () => {
    const scene = Scene.make(Chart.make([1], { x, marks: [Chart.bar({ name: "A", y: () => 0.5, stack: "s" }), Chart.bar({ name: "B", y: () => 100, stack: "s" })] }), { width: 300, height: 240 })
    assert.match(scene.layers[0]!.area, /v-1h/)
  })

  it("is as high as one can see, also alone", () => {
    const scene = Scene.make(Chart.make([0.01, 100], { x, marks: [Chart.bar({ name: "A", y: (value) => value as number })] }), { width: 300, height: 240 })
    // A corner and the rest of the side, together a pixel and a half.
    assert.match(scene.layers[0]!.area, /^M[\d.]+ 240v0q0 -1.5 /)
  })
})

describe("rows that are parts of x, at an edge", () => {
  const chart = Chart.make([1000, 5, 2000], { x: Chart.number((_, i) => i * 10, { to: (_, i) => i * 10 + 10 }), marks: [Chart.bar({ name: "A", y: (v) => v })] })
  const scene = Scene.make(chart, undefined, { from: 10, to: 20 })

  it("are in view only when some of them is", () => {
    assert.deepStrictEqual([Scene.inView(scene), scene.to], [[1, 2], 5])
    assert.deepStrictEqual([10, 15, 19].map((at) => Scene.nearest(Scene.make(chart), at)), [1, 1, 1])
    assert.strictEqual(Scene.markedOf(Scene.make(chart), { from: 11, to: 29 }).text, "10 – 30")
  })

  it("cannot lie over each other", () => {
    assert.throws(() => Chart.make([0, 10, 30], { x: Chart.number((at) => at, { to: (at) => (at === 0 ? 100 : at + 10) }), marks: [] }), /after the next one starts/)
  })
})

describe("a scale", () => {
  it("of tens refuses an end at zero, and says why", () => {
    assert.throws(() => Chart.make([1], { x, y: { scale: Log.log, domain: [0, 100] }, marks: [Chart.line({ name: "A", y: () => 1 })] }), /A scale of tens has no zero/)
  })

  it("holds numbers that are nearly too large, and places that stand alone", () => {
    for (const chart of [known(1e308, -1e308, 5), Chart.make([1e17], { x: Chart.number((at) => at), marks: [Chart.line({ name: "A", y: () => 1 })] })]) {
      assert.notMatch(JSON.stringify(Scene.make(chart).layers.map(({ line, points }) => [line, points])), /NaN|Infinity/)
    }
  })

  it("has only as many words as there is room for", () => {
    for (const height of [12, 30, 48, 80, 240]) {
      const places = Scene.make(known(0, 97), { width: 300, height }).yTicks.map(({ place }) => (place / 100) * height)
      places.slice(1).forEach((place, i) => assert.isAtLeast(places[i]! - place, 15))
      assert.isAtLeast(places.length, height < 16 ? 1 : 2)
    }
  })

  it("does not pretend to have numbers when nobody knows a value", () => {
    assert.deepStrictEqual(Scene.make(known(null, null)).yTicks, [])
    assert.isTrue(Scene.make(known(null, null)).isEmpty)
  })
})

describe("an estimate that nobody knows yet", () => {
  it("does not make a guess of the last settled value", () => {
    const chart = Chart.make([1, 2, null, null], { x, marks: [Chart.line({ name: "A", y: (value) => value, estimate: { name: "Guess", when: (_, i) => i > 1 } })] })
    const { estimate } = Scene.make(chart).layers[0]!
    assert.deepStrictEqual(estimate, { area: "", line: "", points: "" })
  })
})

describe("the words of limits", () => {
  const rulesOf = (...ys: ReadonlyArray<number>) =>
    Scene.make(Chart.make([0, 100], { x, marks: [Chart.line({ name: "A", y: (v) => v as number })], rules: ys.map((y) => ({ name: "Limit", y })) }), { width: 400, height: 240 })
      .rules.map(({ isLeft, middle }) => ({ isLeft, middle: (middle / 100) * 240 }))

  it("are apart, also when the limits are not", () => {
    for (const all of [rulesOf(70, 73), rulesOf(98, 99, 100), rulesOf(0, 1, 2, 3), rulesOf(48, 49, 50, 51, 52)]) {
      all.forEach((one, i) => all.slice(i + 1).filter(({ isLeft }) => isLeft === one.isLeft).forEach((other) => assert.isAtLeast(Math.abs(one.middle - other.middle), 13)))
      assert.isTrue(all.every(({ middle }) => middle >= 5 && middle <= 235))
    }
  })

  it("stand where the marks are not, if there is such a place", () => {
    // The line goes from the lower left to the upper right, so words at the right end of a high limit would be on it.
    const at = (y: number, mark: Chart.Mark<number>) =>
      Scene.make(Chart.make(Array.from({ length: 50 }, (_, i) => i * 2), { x, marks: [mark], rules: [{ name: "The least cash", y }] }), { width: 400, height: 240 }).rules[0]!
    const line = Chart.line<number>({ name: "A", y: (value) => value })
    assert.isTrue(at(92, line).isLeft)
    assert.isFalse(at(8, line).isLeft)
    // Among bars, over the low ones.
    const { isLeft, middle } = at(50, Chart.bar({ name: "A", y: (value) => value }))
    assert.isTrue(isLeft && middle < 50)
  })

  it("say the limit as it is, and not as a value is read", () => {
    const chart = Chart.make([1], { x, y: { format: Format.bytes("en") }, marks: [], rules: [{ name: "Limit", y: 1.8125 * 1024 ** 3 }] })
    assert.strictEqual(chart.valueText(1.8125 * 1024 ** 3), "1.81 GB")
    assert.strictEqual(Scene.make(chart).rules[0]!.text, "1.8125 GB")
  })
})

describe("two marks of one name", () => {
  it("are refused, since nobody could tell them apart", () => {
    assert.throws(() => Chart.make([1], { x, marks: [Chart.line({ name: "A", y: () => 1 }), Chart.bar({ name: "A", y: () => 1 })] }), /two marks have the name "A"/)
  })
})
