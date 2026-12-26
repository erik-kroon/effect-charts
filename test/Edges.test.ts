import { assert, describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html, HtmlServer } from "effect/ui/html"
import { Chart, Dots, Draw, Format, Grid, Log, Notes, Scene, Shares, Spec, Svg, Zone } from "../src/index.ts"
import { shortened } from "../src/internal/labels.ts"
import { spokenOf } from "../src/Plot.ts"
import { rampOf } from "../src/Grid.ts"
import { placesOf } from "./places.ts"

// What a second person who tried to break it found: rows, words and numbers at the edge of what is usual.

const day = 86_400_000
const start = Date.UTC(2026, 11, 1)
const size = { width: 640, height: 240 }
const layersOf = (chart: Chart.Chart, window?: Scene.Window) => Scene.make(chart, size, window).layers
/** Each closed or open piece of a path, as its left and right end and its top. */
const piecesOf = (d: string) =>
  d.split(/(?=M)/).filter((each) => each !== "").map(placesOf).map((places) => ({
    left: Math.min(...places.map(([x]) => x)),
    right: Math.max(...places.map(([x]) => x)),
    top: Math.min(...places.map(([, y]) => y))
  }))

describe("bars", () => {
  it("of days are as wide as days, also when two rows are a minute apart", () => {
    const rows = [0, 1, 2, 3, 3 + 1 / 1440, 4, 5, 6]
    const chart = Chart.make(rows, { x: Chart.time((at) => start + at * day), marks: [Chart.bar({ name: "A", y: () => 1 })] })
    const pieces = piecesOf(layersOf(chart)[0]!.area)
    assert.strictEqual(pieces.length, 8)
    assert.isTrue(pieces.every(({ left, right }) => right - left > 20), JSON.stringify(pieces))
  })

  it("are as wide as their own part of x, each on its own, when some of them have no room", () => {
    // A hundred bins of one, and then one of a thousand.
    const rows = [...Array.from({ length: 1000 }, (_, i) => ({ from: i, to: i + 1, count: i === 500 ? 9 : 1 })), { from: 1000, to: 2000, count: 5 }]
    const chart = Chart.make(rows, { x: Chart.number(({ from }) => from, { to: ({ to }) => to }), marks: [Chart.bar({ name: "A", y: ({ count }) => count })] })
    const pieces = piecesOf(layersOf(chart)[0]!.area)
    const wide = pieces.filter(({ left, right }) => right - left > 300)
    assert.strictEqual(wide.length, 1)
    assert.isAtLeast(wide[0]!.left, 319)
    // The highest of the thin ones is still there.
    assert.isBelow(Math.min(...pieces.filter(({ right }) => right < 319).map(({ top }) => top)), 30)
  })

  it("lose no high value in the last row, which stands on the edge itself", () => {
    const chart = Chart.make(Array.from({ length: 5000 }, (_, i) => i), { x: Chart.number((i) => i, { domain: [0, 4999] }), marks: [Chart.bar({ name: "A", y: (i) => (i === 4999 ? 100 : 1) })] })
    assert.isBelow(Math.min(...placesOf(layersOf(chart)[0]!.area).map(([, y]) => y)), 30)
    // It counts for the scale too, and the ones of 1 are low beside it.
    assert.strictEqual(Scene.make(chart, size).to, 100)
    assert.strictEqual(piecesOf(layersOf(chart)[0]!.area).filter(({ top }) => top < 200).length, 1)
  })
})

describe("a range", () => {
  const of = (rows: ReadonlyArray<readonly [low: number | null, high: number | null]>) =>
    Chart.make(rows, { x: Chart.number((_, i) => i), marks: [Chart.band({ name: "A", low: ([low]) => low, high: ([, high]) => high })] })

  it("is unknown where one of its ends is", () => {
    const chart = of([[1, 2], [null, 3], [1, 2], [1, null], [1, 2], [1, 2]])
    const scene = Scene.make(chart, size)
    assert.deepStrictEqual([0, 1, 3].map((at) => Scene.read(scene, at)!.items.map(({ isMissing, value }) => [isMissing, value])), [[[false, 2]], [[true, null]], [[true, null]]])
  })

  it("is drawn at a row that is alone between two that are missing", () => {
    const [layer] = layersOf(of([[null, null], [1, 2], [null, null], [1, 2], [1, 2]]))
    // A point at each of its ends.
    assert.strictEqual(piecesOf(layer!.points).length, 2)
  })
})

describe("a range on a scale of tens", () => {
  const of = (rows: ReadonlyArray<readonly [low: number, high: number]>) =>
    Scene.make(Chart.make(rows, { x: Chart.number((_, i) => i), y: { scale: Log.log }, marks: [Chart.band({ name: "A", low: ([low]) => low, high: ([, high]) => high })] }), size)

  it("has both of its ends on the scale", () => {
    const { from, layers: [layer], to } = of([[10, 100], [10, 1000]])
    assert.deepStrictEqual([from, to], [1, 3])
    assert.deepStrictEqual(piecesOf(layer!.line).map(({ top }) => top), [0, 240])
  })

  it("is in an image too, beside a bar of zero that has no place there", () => {
    const chart = Chart.make([1000], { x: Chart.number((_, i) => i), y: { scale: Log.log }, marks: [Chart.line({ name: "A", y: (value) => value }), Chart.bar({ name: "B", y: () => 0 })] })
    assert.notMatch(Svg.chart(chart, { title: "T" }), /NaN/)
  })

  it("goes on below the plot when it starts at zero, and the scale stays, also between two rows", () => {
    const zoomed = Scene.make(Chart.make([[10, 100], [0, 1000], [10, 100]] as const, { x: Chart.number((_, i) => i), y: { scale: Log.log }, marks: [Chart.band({ name: "A", low: ([low]) => low, high: ([, high]) => high })] }), size, { from: 0.4, to: 0.6 })
    assert.isTrue(zoomed.from >= 1 && zoomed.to <= 3, `${zoomed.from} to ${zoomed.to}`)
    const { from, layers: [layer], to } = of([[10, 100], [0, 1000], [10, 100]])
    assert.deepStrictEqual([from, to], [1, 3])
    assert.isAtLeast(Math.max(...placesOf(layer!.area).map(([, y]) => y)), 240)
  })
})

describe("rows that are parts of x", () => {
  it("have their value in their middle, for a line, a dot and what is read", () => {
    const x = Chart.number((i: number) => i * 10, { to: (i) => i * 10 + 10 })
    const scene = Scene.make(Chart.make([0, 1, 2, 3], { x, marks: [Chart.line({ name: "A", y: (i) => i }), Dots.dot({ name: "B", y: (i) => i })] }), size)
    const [line, dot] = scene.layers
    assert.deepStrictEqual(placesOf(line!.line).map(([x]) => x), [80, 240, 400, 560])
    assert.deepStrictEqual(placesOf(dot!.points).filter((_, i) => i % 2 === 0).map(([x]) => x), [80, 240, 400, 560])
    assert.deepStrictEqual([0, 1, 2, 3].map((at) => Scene.read(scene, at)!.place * 6.4), [80, 240, 400, 560])
    // The pointer is on the dot, in the middle of its row, and on none at the start of it.
    assert.deepStrictEqual([80, 0].map((x) => Dots.nearest(scene, x / 640, 1)), [0, undefined])
  })

  it("have a step from their start to their end, also the last one", () => {
    const x = Chart.number((i: number) => i * 10, { to: (i) => i * 10 + 10 })
    const [layer] = Scene.make(Chart.make([0, 1, 2, 3], { x, marks: [Chart.line({ name: "A", y: (i) => i, curve: "step" })] }), size).layers
    const places = placesOf(layer!.line)
    assert.deepStrictEqual([places[0], places.at(-1)], [[0, 240], [640, 0]])
  })

  const days = (count: number, options: Chart.TimeOptions<number> = {}) =>
    Chart.make(Array.from({ length: count }, (_, i) => i), { x: Chart.time((i) => start + i * day, { to: (i) => start + (i + 1) * day, ...options }), marks: [Chart.bar({ name: "A", y: () => 1 })] })

  it("say the last day that is in them, and not the first that is not", () => {
    const scene = Scene.make(days(10), size)
    assert.strictEqual(Scene.markedOf(scene, { from: start + day, to: start + 4 * day }).text, "Dec 2\u2009–\u20094, 2026")
    assert.strictEqual(Scene.markedOf(scene, { from: start + day, to: start + 2 * day }).text, "Dec 2, 2026")
  })

  it("leave the room of a row where one did not come", () => {
    const chart = Chart.make([0, 1, 4], { x: Chart.time((i) => start + i * day, { to: (i) => start + (i + 1) * day, every: "day" }), marks: [Chart.bar({ name: "A", y: () => 1 })] })
    assert.deepStrictEqual(Array.from(chart.ends!, (end) => (end - start) / day), [1, 2, 3, 4, 5])
  })

  it("have to end at a time that is one", () => {
    for (const to of [Infinity, start * 1e6, NaN]) {
      assert.throws(() => Chart.make([0], { x: Chart.time(() => start, { to: () => to }), marks: [Chart.bar({ name: "A", y: () => 1 })] }), RangeError)
    }
  })
})

describe("a row that nobody knows, at the same place as the last one", () => {
  it("is not lost to the last digit of a number", () => {
    for (let count = 3; count < 400; count++) {
      for (const step of [0.1, 0.7, 1 / 3, 1.01]) {
        const xs = [...Array.from({ length: count }, (_, i) => i * step), (count - 1) * step]
        const chart = Chart.make(xs, { x: Chart.number((at) => at), marks: [Chart.line({ name: "A", y: (_, i) => (i === count ? null : 1) })] })
        assert.isTrue(Scene.make(chart, { width: 390, height: 100 }).missing.fields.some(({ from, width }) => from + width > 99.9), `${count} rows of ${step}`)
      }
    }
  })
})

describe("what happened", () => {
  it("before or after the range of dates of the chart is not listed", () => {
    const chart = Chart.make([0, 1, 2], {
      x: Chart.time((i) => start + i * day),
      marks: [Chart.line({ name: "A", y: (i) => i })],
      notes: Notes.make({
        periods: [{ name: "Long ago", from: 0, to: 5 }, { name: "Now", from: start, to: start + day }],
        events: [{ name: "Much later", at: start + 900 * day }, { name: "Release", at: start + day }]
      })
    })
    const scene = Scene.make(chart, size)
    assert.deepStrictEqual([scene.periods.map(({ period }) => period.name), scene.events.flatMap(({ events }) => events.map(({ event }) => event.name))], [["Now"], ["Release"]])
  })
})

describe("the words of a chart", () => {
  it("of limits are left out where there is no place for them, and none stands on another", () => {
    const chart = Chart.make([0, 100], { x: Chart.number((_, i) => i), marks: [Chart.line({ name: "A", y: (value) => value })], notes: Notes.make({ rules: Array.from({ length: 30 }, (_, i) => ({ name: `Limit ${i}`, y: i * 3 })) }) })
    const { rules } = Scene.make(chart, { width: 200, height: 100 })
    const shown = rules.filter(({ middle }) => middle !== undefined)
    assert.isTrue(shown.length > 3 && shown.length < 30, `${shown.length}`)
    shown.forEach((one, i) => shown.slice(i + 1).forEach((other) => assert.isTrue(Math.abs(one.middle! - other.middle!) >= 13 || one.isLeft !== other.isLeft)))
    const image = Svg.chart(chart, { title: "Limits", width: 260, height: 180 })
    assert.notInclude(image, "NaN")
    assert.isBelow(image.match(/Limit \d+/g)!.length, 30)
  })

  it("are cut at the last letter that has room, whatever stands before it", () => {
    const [long, short] = [shortened("iiiiiiiiiiiiiiiiiiiiWWWWWWWWWWWW", 120), shortened("WWWWWWWWWWWWiiiiiiiiiiiiiiiiiiii", 120)]
    assert.isTrue(long.length > short.length && long.endsWith("…") && short.endsWith("…"))
    assert.strictEqual(shortened("short", 120), "short")
  })

  it("have a step of four days and of two weeks between a day and a month", () => {
    const stepsOf = (days: number, width: number) => {
      const chart = Chart.make([0, 1, days], { x: Chart.time((i) => start + i * day), marks: [Chart.line({ name: "A", y: (i) => i })] })
      const [one, two] = Scene.make(chart, { width, height: 240 }).xTicks.slice(1)
      return (two!.value - one!.value) / day
    }
    const found = new Set(Array.from({ length: 40 }, (_, i) => stepsOf(10 + i * 3, 460)))
    assert.isTrue(found.has(4) && found.has(14), [...found].join())
  })

  it("of a scale stand at months when the rows do, and at days when they do", () => {
    const wordsOf = (rows: ReadonlyArray<number>, width = 640) => Scene.make(Chart.make(rows, { x: Chart.time((at) => at), marks: [Chart.line({ name: "A", y: () => 1 })] }), { width, height: 240 }).xTicks.map(({ text }) => text)
    assert.deepStrictEqual(wordsOf([0, 1, 2, 3].map((i) => Date.UTC(2026, i))), ["Jan", "Feb", "Mar", "Apr"])
    assert.deepStrictEqual(wordsOf([0, 1, 2].map((i) => start + i * day), 1200), ["Dec 1", "Dec 2", "Dec 3"])
    assert.isAbove(wordsOf([0, 1, 2.5].map((i) => start + i * day), 1200).length, 3)
  })

  it("tell two hours apart when the clock shows the same, on the night when summer time ends", () => {
    const rows = [-1, 0, 1, 2].map((hours) => Date.UTC(2026, 9, 25, 0) + hours * 3_600_000)
    const of = (options: Chart.TimeOptions<number> = {}) => Chart.make(rows, { x: Chart.time((at) => at, options), zone: Zone.make("Europe/Stockholm"), locale: "en-GB", marks: [Chart.line({ name: "A", y: () => 1 })] })
    assert.deepStrictEqual([0, 1, 2, 3].map((at) => of().textAt(at)), ["25 Oct 2026, 01:00", "25 Oct 2026, 02:00 UTC+2", "25 Oct 2026, 02:00 UTC+1", "25 Oct 2026, 03:00"])
    const chart = of({ to: (at) => at + 3_600_000 })
    assert.strictEqual(chart.textAt(1), "25 Oct 2026, 02:00 UTC+2 – 25 Oct 2026, 02:00 UTC+1")
    assert.strictEqual(Zone.make("Australia/Lord_Howe").note!(Date.UTC(2026, 3, 4, 14, 45)), "UTC+11")
    assert.strictEqual(Zone.make("Australia/Lord_Howe").note!(Date.UTC(2026, 3, 4, 15, 15)), "UTC+10:30")
  })

  it("have more room when a person makes them larger", () => {
    const chart = Chart.make([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], { x: Chart.time((i) => start + i * day), marks: [Chart.line({ name: "A", y: (i) => i })] })
    const [usual, large] = [1, 2].map((letters) => Scene.make(chart, { ...size, letters }))
    assert.isBelow(large!.xTicks.length, usual!.xTicks.length)
    assert.isBelow(large!.yTicks.length, usual!.yTicks.length)
    // The marks stay where they are.
    assert.strictEqual(large!.layers[0]!.line, usual!.layers[0]!.line)
    const grid = Grid.make(Array.from({ length: 20 }, (_, i) => i), { column: () => "A", row: (i) => `row ${i}`, value: (i) => i })
    const places = Grid.sceneOf(grid, Scene.make(grid.chart, { ...size, letters: 2 })).yTicks.map(({ place }) => (place / 100) * 240)
    places.forEach((place, i) => i > 0 && assert.isAtLeast(place - places[i - 1]!, 32))
  })

  it("never say minus nothing", () => {
    assert.deepStrictEqual([Format.number("en-US").write(-0), Format.percent("en-US").write(-0), Format.money("en-US", "USD").write(-1e-12)], ["0", "0%", "$0.00"])
  })

  it("say the difference between two values that are nearly the same", () => {
    const { write } = Format.percent("en-US")
    assert.deepStrictEqual([write(0.9996), write(0.99996), write(1), write(0.25)], ["99.96%", "99.996%", "100%", "25%"])
    assert.strictEqual(Format.money("en-US", "USD").write(0.00042, { fine: 0.00001 }), "$0.00042")
    assert.strictEqual(Format.duration("en-US").write(1001, { fine: 1 }), "1.001s")
    assert.strictEqual(Format.bytes("en-US").write(1024 * 1024 + 1024, { fine: 1024 }), "1.001 MB")
  })

  // Rendering waits on a real clock.
  it.live("say that a value is an estimate, also in a short table", () =>
    Effect.gen(function*() {
      const rows = Array.from({ length: 5000 }, (_, i) => i)
      const chart = Chart.make(rows, { x: Chart.number((i) => i), marks: [Chart.line({ name: "A", y: (i) => i, estimate: { name: "Forecast", when: (i) => i > 4990 } })] })
      const Short = Html.component({ name: "Short", model: Schema.Null, message: Schema.Never }).make({ init: () => null, update: ($) => $.model, view: (h) => h.div.children(Draw.summary(h, chart, "A")) })
      const { html } = yield* HtmlServer.renderToHtml(Short, {}, { budget: 0 })
      // It is the last one, and the highest.
      assert.strictEqual(html.match(/\(Forecast\)/g)?.length, 2)
    }))

  it("name the highest of very many marks, and say how many there are besides", () => {
    const chart = Chart.make([1], { x: Chart.number((i) => i), marks: Array.from({ length: 30 }, (_, k) => Chart.line({ name: `m${k}`, y: () => k })) })
    assert.strictEqual(spokenOf(Scene.read(Scene.make(chart, size), 0)!, chart.words), `1, ${[29, 28, 27, 26, 25, 24, 23, 22].map((k) => `m${k}: ${k}`).join(", ")}, 22 more`)
  })

  it("do not say that a very small part is no part", () => {
    const { all } = Shares.make([["A", 99_994], ["B", 6]] as const, { name: ([name]) => name, value: ([, value]) => value })
    assert.deepStrictEqual(all.map(({ partText }) => partText), ["99.9%", "0.006%"])
  })
})

describe("the colours of a heatmap", () => {
  const rampFor = (...values: ReadonlyArray<number>) => {
    const ramp = rampOf(Grid.make(values, { column: (value) => String(value), row: () => "A", value: (value) => value }))
    return [ramp[0], ramp[ramp.length - 1], ramp.length]
  }
  it("are listed from the one of the lowest value to the one of the highest", () => {
    assert.deepStrictEqual([rampFor(-1, 12), rampFor(-12, 3), rampFor(5, 10), rampFor(-10, -5), rampFor(0), rampFor(-4, 0)], [[-1, 12, 14], [-12, 3, 16], [1, 12, 12], [-12, -1, 12], [0, 0, 1], [-12, 0, 13]])
  })
})

describe("a chart from JSON", () => {
  /** Where a spec is wrong, or nothing. */
  const wrongIn = (spec: object) =>
    Effect.match(Spec.decode({ title: "T", ...spec }), { onFailure: (error) => (error._tag === "SpecError" ? error.path : error.message), onSuccess: () => undefined })
  const base = { type: "chart", x: { field: "at", kind: "number" }, marks: [{ kind: "line", field: "a" }], rows: [{ at: 1, a: 5 }, { at: 2, a: 50 }] }

  it.effect("is refused with a limit that a scale of tens cannot have", () =>
    Effect.gen(function*() {
      const tens = (spec: object, y: object = {}) => wrongIn({ ...base, y: { scale: "tens", ...y }, ...spec })
      assert.deepStrictEqual([
        yield* tens({ rules: [{ name: "Zero", y: 0 }] }),
        yield* tens({ rules: [{ name: "Limit", y: 10 }, { name: "Usual", y: 5, to: -1 }] }),
        yield* tens({}, { include: [0] }),
        yield* tens({ rules: [{ name: "Limit", y: 10 }] }, { include: [1] })
      ], ["rules[0].y", "rules[1].y", "y.include", undefined])
    }))

  it.effect("is refused with a hole in a ranking", () =>
    Effect.gen(function*() {
      const shares = { rows: [{ name: "A", value: 5 }], hole: true }
      assert.deepStrictEqual([yield* wrongIn({ type: "ranking", ...shares }), yield* wrongIn({ type: "pie", ...shares })], ["hole", undefined])
    }))

  it.effect("can have a zone with no colon in its times", () =>
    Effect.gen(function*() {
      const drawing = yield* Spec.decode({ ...base, title: "T", x: { field: "at", kind: "time" }, rows: [{ at: "2026-01-31T13:00:00+0100", a: 1 }] })
      assert.strictEqual(drawing.type === "chart" ? drawing.chart.xs[0] : undefined, Date.UTC(2026, 0, 31, 12))
    }))
})
