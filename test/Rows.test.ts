import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { Bins, Chart, Dots, Format, Notes, Scene } from "../src/index.ts"

const size = { width: 400, height: 200 }

describe("rows that are parts of x", () => {
  const rows = [{ from: 0, to: 10, n: 4 }, { from: 10, to: 20, n: 2 }, { from: 20, to: 40, n: 1 }]
  const chart = Chart.make(rows, { x: Chart.number((row) => row.from, { to: (row) => row.to }), marks: [Chart.bar({ name: "N", y: (row) => row.n })] })
  const scene = Scene.make(chart, size)

  it("have bars as wide as they are, from the first start to the last end", () => {
    assert.deepStrictEqual(scene.window, { from: 0, to: 40 })
    const places = Scene.placesOf(scene, scene.chart.series[0]!)
    places.forEach(({ width, x }, i) => {
      assert.closeTo(x, [0, 25, 50][i]!, 0.6)
      assert.closeTo(x + width, [25, 50, 100][i]!, 0.6)
    })
  })

  it("are drawn as wide as they are, but for a pixel between them", () => {
    // Each corner takes four pixels of the width.
    const widths = [...scene.layers[0]!.area.matchAll(/ h([\d.]+)q|\dh([\d.]+)q/g)].map((each) => Number(each[1] ?? each[2]) + 8)
    assert.deepStrictEqual(widths, [99, 99, 199])
  })

  it("are read anywhere in them, and with both ends", () => {
    assert.deepStrictEqual([1, 9, 11, 19, 22, 39].map((x) => Scene.nearest(scene, x)), [0, 0, 1, 1, 2, 2])
    assert.strictEqual(Scene.read(scene, 2)!.text, "20 – 40")
  })

  it("have what happened in them, also near their end", () => {
    const events = [{ name: "E", at: 19 }, { name: "F", at: 38 }]
    const scene = Scene.make(Chart.make(rows, { x: Chart.number((row) => row.from, { to: (row) => row.to }), marks: [Chart.bar({ name: "N", y: (row) => row.n })], notes: Notes.make({ events }) }), size)
    assert.deepStrictEqual([0, 1, 2].map((position) => Scene.read(scene, position)!.events.map(({ name }) => name)), [[], ["E"], ["F"]])
  })

  it("are still there when one looks at the middle of one", () => {
    const close = Scene.make(chart, size, { from: 25, to: 30 })
    assert.notStrictEqual(close.layers[0]!.area, "")
    assert.strictEqual(Scene.nearest(close, 27), 2)
  })

  it("cannot end before they start", () => {
    assert.throws(() => Chart.make([1], { x: Chart.number((at) => at, { to: () => 0 }), marks: [] }), /a row that starts at 1 ends at 0/)
  })
})

describe("numbers on x with words of their own", () => {
  const ticksOf = (text: (at: number) => string) =>
    Scene.make(Chart.make([0, 100], { x: Chart.number((at) => at, { format: text }), marks: [Chart.line({ name: "A", y: (at) => at })] }), size).xTicks.map(({ text }) => text)

  it("have them on the scale, unless two places would have the same", () => {
    assert.deepStrictEqual(ticksOf((at) => `${at} ms`), ["0 ms", "20 ms", "40 ms", "60 ms", "80 ms", "100 ms"])
    assert.deepStrictEqual(ticksOf((at) => `${Math.round(at / 100)} s`), ["0", "20", "40", "60", "80", "100"])
  })
})

describe("bins", () => {
  it.prop("count every value once, side by side, with nothing outside", [Schema.Array(Schema.Finite.check(Schema.isBetween({ minimum: -1e6, maximum: 1e6 })))], ([values]) => {
    const bins = Bins.of(values)
    // An end can be a hundred millionth of a bin from a round number, and is then that number.
    const near = ((bins[0]?.to ?? 0) - (bins[0]?.from ?? 0)) * 1e-8
    assert.strictEqual(bins.reduce((all, { count }) => all + count, 0), values.length)
    bins.forEach((bin, i) => {
      assert.isTrue(bin.to > bin.from)
      if (i > 0) assert.strictEqual(bin.from, bins[i - 1]!.to)
      const inside = values.filter((value) => value >= bin.from - near && value <= bin.to + near).length
      assert.isAtMost(bin.count, inside)
    })
    assert.isAtMost(bins.length, 100)
    if (values.length > 0) assert.isTrue(bins[0]!.from <= Math.min(...values) + near && bins.at(-1)!.to >= Math.max(...values) - near)
  })

  it("have round ends, and are there when nothing is in them", () => {
    assert.deepStrictEqual(Bins.of([1, 2, 9.5], { count: 5 }), [{ from: 0, to: 2, count: 1 }, { from: 2, to: 4, count: 1 }, { from: 4, to: 6, count: 0 }, { from: 6, to: 8, count: 0 }, { from: 8, to: 10, count: 1 }])
  })

  it("leave out what is no number, and stand for one value alone", () => {
    assert.deepStrictEqual(Bins.of([NaN, Infinity]), [])
    assert.deepStrictEqual(Bins.of([5, 5, NaN]).map(({ count, from }) => [from, count]), [[5, 2]])
  })
})

describe("dots", () => {
  const dotsOf = (rows: ReadonlyArray<readonly [x: number, y: number]>) =>
    Scene.make(Chart.make(rows, { x: Chart.number(([x]) => x, { domain: [0, 100] }), y: { domain: [0, 100] }, marks: [Dots.dot({ name: "A", y: ([, y]) => y })] }), size)

  it("are each read where they are, also when two stand over each other", () => {
    const scene = dotsOf([[50, 10], [50, 90], [80, 50]])
    assert.isTrue(Scene.isOfDots(scene.chart))
    assert.strictEqual(Dots.nearest(scene, 0.5, 0.88), 0)
    assert.strictEqual(Dots.nearest(scene, 0.51, 0.12), 1)
    assert.strictEqual(Dots.nearest(scene, 0.79, 0.52), 2)
  })

  it("are not read from far away", () => {
    assert.isUndefined(Dots.nearest(dotsOf([[10, 10]]), 0.9, 0.9))
  })

  it("do not make a longer drawing than there are places for them", () => {
    const rows = Array.from({ length: 200_000 }, (_, i) => [(i * 7919) % 100, (i * 104_729) % 97] as const)
    assert.isBelow(dotsOf(rows).layers[0]!.points.length, 200_000)
    assert.isAbove(dotsOf(rows).layers[0]!.points.length, 1000)
  })

  it("that are not settled are drawn on their own", () => {
    const mark = Dots.dot<number>({ name: "A", y: (at) => at, estimate: { name: "Guess", when: (at) => at > 1 } })
    const { estimate, points } = Scene.make(Chart.make([1, 2, 3], { x: Chart.number((at) => at), marks: [mark] }), size).layers[0]!
    assert.deepStrictEqual([points, estimate.points].map((d) => d.match(/M/g)?.length), [1, 2])
  })

  it("do not say that something is missing between them", () => {
    assert.strictEqual(dotsOf([[1, 1], [99, 99]]).missing.fields.length, 0)
  })
})

describe("an estimate that marks share the name of", () => {
  const chart = Chart.make([1, 2, 3], {
    x: Chart.number((at) => at),
    marks: ["A", "B"].map((name) => Chart.line<number>({ name, y: (at) => at, estimate: { name: "Expected", when: (at) => at === 3 } }))
  })

  it("is read with the name of its mark, so that nobody mixes them up", () => {
    assert.deepStrictEqual(Scene.read(Scene.make(chart), 2)!.items.map(({ name }) => name), ["A, Expected", "B, Expected"])
    assert.deepStrictEqual(Scene.read(Scene.make(chart), 0)!.items.map(({ name }) => name), ["A", "B"])
  })
})

describe("formats", () => {
  it("write what people know", () => {
    const write = (format: Format.Format, ...values: ReadonlyArray<number>) => values.map((value) => format.write(value))
    assert.deepStrictEqual(write(Format.bytes("en"), 0, 512, 1024, 1.5 * 1024 ** 3), ["0", "512 byte", "1 kB", "1.5 GB"])
    assert.deepStrictEqual(write(Format.bytes("en", "second"), 2 * 1024 ** 2, -2048), ["2 MB/s", "-2 kB/s"])
    assert.deepStrictEqual(write(Format.duration("en"), 0, 0.25, 960, 1500, 90_000, 7_200_000, 172_800_000), ["0ms", "250μs", "960ms", "1.5s", "1.5m", "2h", "2d"])
    assert.deepStrictEqual(write(Format.percent("en"), 0.25, 1, 0.004), ["25%", "100%", "0.4%"])
    assert.deepStrictEqual(write(Format.money("en-US", "USD"), 200, 199.5), ["$200", "$199.50"])
    assert.deepStrictEqual(write(Format.number("en", " req/s"), 12.345, 45_200), ["12.35 req/s", "45,200 req/s"])
    assert.deepStrictEqual(write(Format.short("en", " req/s"), 12.345, 45_200), ["12.3 req/s", "45.2K req/s"])
  })

  it("write as many digits as one has to see", () => {
    const [percent, bytes] = [Format.percent("en"), Format.bytes("en")]
    assert.deepStrictEqual([percent.write(0.010801), percent.write(0.010801, { fine: 1e-6 }), percent.write(0.010801, { fine: 0 })], ["1.08%", "1.0801%", "1.0801%"])
    assert.deepStrictEqual([bytes.write(1.754321 * 1024 ** 3), bytes.write(1.75 * 1024 ** 3, { fine: 0 })], ["1.75 GB", "1.75 GB"])
    assert.deepStrictEqual(Format.money("sv-SE", "SEK").ticks!([0, 8000, 10_000]).map((text) => text.replace(/\s/g, " ")), ["0 kr", "8 tn kr", "10 tn kr"])
  })

  it("make ticks that differ, or give way to plain numbers", () => {
    const ticksOf = (values: ReadonlyArray<number>, format: Format.Write) =>
      Scene.make(Chart.make(values, { x: Chart.number((_, i) => i), y: { format, zero: false }, marks: [Chart.line({ name: "A", y: (value) => value })] }), size).yTicks.map(({ text }) => text)
    assert.deepStrictEqual(ticksOf([0.0004, 0.001], Format.percent("en")), ["0.04%", "0.06%", "0.08%", "0.1%"])
    assert.deepStrictEqual(ticksOf([0.0004, 0.001], (value) => `${Math.round(value * 100)}%`), ["0.0004", "0.0006", "0.0008", "0.001"])
  })
})

describe("what a person reads", () => {
  it("has the digits that tell two values of the scale apart", () => {
    const chart = Chart.make([1.0801, 1.0849, 1.0832], { x: Chart.number((_, i) => i), y: { zero: false }, marks: [Chart.line({ name: "A", y: (value) => value })] })
    assert.deepStrictEqual([0, 1, 2].map((i) => chart.series[0]!.textAt(i)), ["1.0801", "1.0849", "1.0832"])
  })
})
