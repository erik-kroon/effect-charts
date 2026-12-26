import { assert, describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html, HtmlServer } from "effect/ui/html"
import { Chart, Figure, Log, Notes, Scene, Svg } from "../src/index.ts"
import { darkMeanings, lightMeanings } from "../src/internal/style.ts"
import { spokenOf } from "../src/Plot.ts"

const x = Chart.number<number>((_, i) => i)
const a = { name: "A", y: (value: number) => value }
const size = { width: 640, height: 240 }
const Positive = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1e9 }))

describe("a scale of tens", () => {
  const sceneOf = (values: ReadonlyArray<number>, mark = Chart.line, y: Chart.Y = {}) =>
    Scene.make(Chart.make(values, { x, y: { scale: Log.log, ...y }, marks: [mark(a)] }), size)

  it.prop("gives each ten the same room, and leaves no value outside", [Schema.Array(Positive).check(Schema.isMinLength(1))], ([values]) => {
    const scene = sceneOf(values)
    for (const { value, y } of Scene.placesOf(scene, scene.chart.series[0]!)) {
      assert.isTrue(y >= -0.01 && y <= 100.01)
      assert.closeTo(y, (100 * (scene.to - Math.log10(value))) / (scene.to - scene.from), 0.01)
    }
    const { yTicks } = scene
    assert.isTrue(yTicks.length >= 2 && yTicks.length <= 14, `${yTicks.length} ticks`)
    yTicks.slice(1).forEach((tick, i) => assert.isTrue(tick.value > yTicks[i]!.value && tick.place < yTicks[i]!.place))
    assert.strictEqual(new Set(yTicks.map(({ text }) => text)).size, yTicks.length)
  })

  it("has ticks that people know", () => {
    assert.deepStrictEqual(sceneOf([1, 1000]).yTicks.map(({ text }) => text), ["1", "3", "10", "30", "100", "300", "1,000"])
    assert.deepStrictEqual(sceneOf([1, 90]).yTicks.map(({ text }) => text), ["1", "2", "5", "10", "20", "50", "100"])
    assert.deepStrictEqual(sceneOf([0.001, 1e9]).yTicks.map(({ text }) => text).slice(-1), ["1B"])
    assert.deepStrictEqual(sceneOf([210, 480]).yTicks.map(({ value }) => value), [200, 250, 300, 350, 400, 450, 500])
  })

  it("reads a zero as zero, does not draw it, and counts it", () => {
    const scene = sceneOf([10, 0, -5, 100])
    const [series] = scene.chart.series
    const item = Scene.read(scene, 1)!.items[0]!
    assert.deepStrictEqual([item.text, item.isMissing, item.place, series!.unplaced, series!.unknown], ["0", false, undefined, 2, 0])
    assert.strictEqual(scene.missing.fields.length, 0)
  })

  it("lets a bar stand on the floor, wherever that is", () => {
    const scene = sceneOf([10, 1000], Chart.bar)
    const [low, high] = Scene.placesOf(scene, scene.chart.series[0]!)
    assert.closeTo(low!.y + low!.height, 100, 0.01)
    assert.closeTo(high!.y + high!.height, 100, 0.01)
    assert.strictEqual(scene.from, 1)
    assert.isTrue(scene.isCut)
  })

  it("refuses marks that stand on each other", () => {
    assert.throws(() => Chart.make([1], { x, y: { scale: Log.log }, marks: [Chart.bar({ ...a, stack: "s" })] }), /stand on each other/)
  })
})

describe("a rule", () => {
  it("is always on the scale, at its value", () => {
    const scene = Scene.make(Chart.make([1, 2, 3], { x, marks: [Chart.line(a)], notes: Notes.make({ rules: [{ name: "Limit", y: 80 }] }) }), size)
    assert.strictEqual(scene.to, 80)
    assert.deepStrictEqual(scene.rules.map(({ place, words }) => [place, words]), [[0, "Limit 80"]])
    assert.strictEqual(Scene.make(Chart.make([1, 1000], { x, y: { scale: Log.log }, marks: [Chart.line(a)], notes: Notes.make({ rules: [{ name: "L", y: 100 }] }) }), size).rules[0]!.place, 33.333)
  })

  it("is left out when it is outside the ends that you give", () => {
    assert.deepStrictEqual(Scene.make(Chart.make([1], { x, y: { domain: [0, 10] }, marks: [Chart.line(a)], notes: Notes.make({ rules: [{ name: "L", y: 80 }] }) }), size).rules, [])
  })
})

describe("periods and events", () => {
  const chart = Chart.make(Array.from({ length: 11 }, (_, i) => i), {
    x,
    marks: [Chart.line(a)],
    notes: Notes.make({
      periods: [{ name: "Incident", from: 2, to: 4 }, { name: "Later", from: 20, to: 30 }, { name: "Before", from: -5, to: 1 }],
      events: [{ name: "C", at: 9 }, { name: "A", at: 5 }, { name: "B", at: 5.05 }, { name: "D", at: 40 }]
    })
  })

  it("stand where they were, cut at the edges, and are gone when out of view", () => {
    const { events, periods } = Scene.make(chart, size)
    assert.deepStrictEqual(periods.map(({ from, period, width }) => [period.name, from, width]), [["Incident", 20, 20], ["Before", 0, 10]])
    assert.deepStrictEqual(events.map(({ events, place }) => [events.map(({ event }) => event.name).join(), place]), [["A,B", 50], ["C", 90]])
  })

  it("come apart when one looks closer", () => {
    assert.strictEqual(Scene.make(chart, size, { from: 4.9, to: 5.2 }).events.length, 2)
  })

  it("are read out at the row that is nearest", () => {
    const scene = Scene.make(chart, size)
    assert.deepStrictEqual([4, 5, 9].map((at) => Scene.read(scene, at)!.events.map(({ name }) => name)), [[], ["A", "B"], ["C"]])
  })
})

describe("a part of time in words", () => {
  it("says what both ends share only once", () => {
    const at = (time: string) => Date.parse(`2026-10-01T${time}Z`)
    const chart = Chart.make([at("13:18"), at("13:35")], { x: Chart.time((each) => each), locale: "en-GB", marks: [Chart.line({ name: "A", y: () => 1 })] })
    assert.match(Scene.markedOf(Scene.make(chart), { from: at("13:00"), to: at("14:00") }).text, /^1 Oct 2026, 13:18\s*–\s*13:35 UTC$/)
  })
})

describe("a chart without one of its marks", () => {
  const chart = Chart.make([1, 2], {
    x,
    marks: [Chart.bar({ ...a, stack: "s" }), Chart.bar({ name: "B", y: () => 100, stack: "s" }), Chart.bar({ name: "C", y: () => 5, stack: "s" })]
  })

  it("lets the others stand on each other, with the colours they had, on a scale of their own", () => {
    const left = chart.without(["B"])
    assert.deepStrictEqual(left.series.map(({ low, name, tone }) => [name, tone, [...low]]), [["A", 1, [0, 0]], ["C", 3, [1, 2]]])
    assert.isBelow(Scene.make(left).to, 10)
    assert.deepStrictEqual(left.all.map(({ name }) => name), ["A", "B", "C"])
  })

  it("is the same chart again for the same names, and whole again for none", () => {
    assert.strictEqual(chart.without(["B"]), chart.without(["B", "nobody"]))
    assert.deepStrictEqual(chart.without(["B"]).without([]).series.map(({ low }) => [...low]), chart.series.map(({ low }) => [...low]))
    assert.strictEqual(chart.without([]), chart)
  })
})

describe("the ends of x", () => {
  it("are the ones that you give, so that charts line up", () => {
    const at = (rows: ReadonlyArray<number>) =>
      Scene.make(Chart.make(rows, { x: Chart.number((row) => row, { domain: [0, 100] }), marks: [Chart.line({ name: "A", y: () => 1 })] }), size)
    const [short, long] = [at([40, 50, 60]), at([0, 50, 100])]
    assert.deepStrictEqual(short.xTicks, long.xTicks)
    assert.strictEqual(Scene.read(short, 1)!.place, Scene.read(long, 1)!.place)
    assert.throws(() => Chart.make([1], { x: Chart.number((row) => row, { domain: [5, 5] }), marks: [] }), /has to go up/)
  })
})

describe("a scale of bytes", () => {
  it("has ticks at whole units", () => {
    const { yTicks } = Scene.make(Chart.make([33e6], { x, y: { format: { step: (distance) => 2 ** Math.round(Math.log2(distance)), write: (value) => `${value / 1024 ** 2} MB` } }, marks: [Chart.line(a)] }), size)
    assert.deepStrictEqual(yTicks.map(({ text }) => text), ["0 MB", "8 MB", "16 MB", "24 MB", "32 MB"])
  })
})

describe("a stack of bars", () => {
  it("is round only where it ends, above zero and below", () => {
    const cornersOf = (...values: ReadonlyArray<number | null>) =>
      Scene.make(Chart.make([0], { x, marks: values.map((value, k) => Chart.bar({ name: `${k}`, stack: "s", y: () => value })) }), size)
        .layers.map(({ area }) => (area.match(/q/g) ?? []).length)
    assert.deepStrictEqual(cornersOf(2, 3), [0, 2])
    assert.deepStrictEqual(cornersOf(2, 3, null), [0, 2, 0])
    assert.deepStrictEqual(cornersOf(2, 3, 0), [0, 2, 0])
    assert.deepStrictEqual(cornersOf(2, -3, 4, -1), [0, 0, 2, 2])
  })
})

describe("a mark with a look of its own", () => {
  const rows = [1, 2, 3]
  const drawnOf = (marks: ReadonlyArray<Chart.Mark<number>>, props: object = {}) => {
    const One = Html.component({ name: "One", model: Schema.Null, message: Schema.Never }).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) => Figure(h, { props: { chart: Chart.make(rows, { x, marks }), label: "one", ...props } })
    })
    return Effect.map(HtmlServer.renderToHtml(One, {}, { budget: 0 }), ({ html }) => html)
  }

  it.live("can have long dashes, a width, and after eight marks the colours again with another dash", () =>
    Effect.gen(function*() {
      const html = yield* drawnOf(Array.from({ length: 10 }, (_, k) => Chart.line<number>({ name: `m${k}`, y: (value) => value + k, ...(k === 0 && { dash: true, width: 3 }) })))
      const marks = [...html.matchAll(/<g[^>]*class="ec-mark"[^>]*>/g)].map(([tag]) => [/data-tone="(\d)"/.exec(tag)![1], /data-round="(\d)"/.exec(tag)?.[1]])
      assert.deepStrictEqual([marks[0], marks[7], marks[8], marks[9]], [["1", undefined], ["8", undefined], ["1", "1"], ["2", "1"]])
      assert.match(html, /<path(?=[^>]*class="ec-line")(?=[^>]*stroke-width="3")(?=[^>]*stroke-dasharray="7 4")/)
    }))

  it.live("can be the space between two values, read as both, with an edge on each side", () =>
    Effect.gen(function*() {
      const band = Chart.band<number>({ name: "Range", low: (value) => value, high: (value) => value * 10 })
      const chart = Chart.make(rows, { x, marks: [band] })
      assert.strictEqual(chart.series[0]!.textAt(2), "3 – 30")
      const { layers, to } = Scene.make(chart)
      assert.deepStrictEqual([layers[0]!.line.match(/M/g)!.length, layers[0]!.points, to], [2, "", 30])
      assert.match(yield* drawnOf([band]), /class="ec-range"/)
    }))

  it.live("shows its last settled value beside its name, and leaves out the table, when you say so", () =>
    Effect.gen(function*() {
      const mark = Chart.line<number>({ name: "Cash", y: (value) => value * 11, estimate: { name: "Guess", when: (value) => value === 3 } })
      const [plain, told] = [yield* drawnOf([mark]), yield* drawnOf([mark], { values: true, table: false })]
      assert.deepStrictEqual([plain, told].map((html) => (html.match(/<b[^>]*>22<\/b>/g) ?? []).length), [0, 1])
      assert.deepStrictEqual([plain, told].map((html) => html.includes("<details")), [true, false])
    }))
})

describe("an incident", () => {
  it("is read with every row that it touches, until it ends, or on if it has not", () => {
    const chart = Chart.make([0, 1, 2, 3, 4], {
      x,
      marks: [Chart.line(a)],
      notes: Notes.make({
        periods: [{ name: "Incident 431", from: 1, to: 2 }, { name: "Slow", from: 3.5, to: Infinity }],
        events: [{ name: "Release", at: 2 }]
      })
    })
    const scene = Scene.make(chart, size)
    assert.deepStrictEqual([0, 1, 2, 3, 4].map((at) => Scene.read(scene, at)!.periods.map(({ name }) => name)), [[], ["Incident 431"], ["Incident 431"], [], ["Slow"]])
    assert.strictEqual(spokenOf(Scene.read(scene, 2)!, chart.words), "2, A: 2, Incident 431, Release")
  })
})

describe("a range that is good or bad", () => {
  const chart = Chart.make([1, 2, 3], { x, marks: [Chart.line(a)], notes: Notes.make({ rules: [{ name: "Usual", y: 6, to: 2, color: "good" }] }) })

  it("is a field from one end to the other, on the scale, and says both", () => {
    const { rules: [rule], to } = Scene.make(chart, size)
    assert.deepStrictEqual([to, rule!.place, rule!.until, rule!.words], [6, 0, 66.667, "Usual 2 – 6"])
  })

  it("has the colour of the theme that means it, on a page and in an image", () => {
    assert.include(Svg.chart(chart, { title: "T" }), `fill="${lightMeanings.good}" fill-opacity="0.12"`)
    assert.include(Svg.chart(chart, { title: "T", scheme: "dark" }), `fill="${darkMeanings.good}" fill-opacity="0.12"`)
  })
})

describe("the names of bars", () => {
  it("all stand there when they have room, also on a phone", () => {
    const codes = ["200", "201", "304", "404", "429", "500"]
    const ticksAt = (width: number, names: ReadonlyArray<string>) =>
      Scene.make(Chart.make(names, { x: Chart.category((name) => name), marks: [Chart.bar({ name: "A", y: () => 1 })] }), { width, height: 200 }).xTicks.map(({ text }) => text)
    assert.deepStrictEqual(ticksAt(300, codes), codes)
    assert.deepStrictEqual(ticksAt(300, codes.map((code) => `status code ${code}`)).length, 3)
  })
})

describe("a dense stack", () => {
  it("has no space between its parts and no round corners, where that would leave only specks", () => {
    const rows = Array.from({ length: 300 }, (_, i) => i)
    const chart = Chart.make(rows, { x, marks: [98, 1, 1].map((value, k) => Chart.bar<number>({ name: `${k}`, stack: "s", y: () => value })) })
    const { layers } = Scene.make(chart, { width: 600, height: 200 })
    assert.isTrue(layers.every(({ area }) => !area.includes("q")))
    // Two pixels each, one on the other.
    assert.deepStrictEqual(layers.map(({ area }) => /^M\S+ (\S+)v(\S+?)h/.exec(area)!.slice(1).map(Number)), [[200, -196], [4, -2], [2, -2]])
  })
})
