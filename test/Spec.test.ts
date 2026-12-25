import { assert, describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { ranked, written } from "../demo/kinds.ts"
import { drawing, image } from "../examples/from-json.ts"
import { Scene, Spec, Svg } from "../src/index.ts"
import { assertXml } from "./xml.ts"

const base = {
  type: "chart",
  title: "T",
  x: { field: "at", kind: "time" },
  marks: [{ kind: "line", field: "a" }],
  rows: [{ at: "2026-01-01", a: 1 }, { at: "2026-01-02", a: 2 }]
}
const chartOf = (spec: object) =>
  Effect.map(Spec.decode(spec), (drawing) => {
    assert.strictEqual(drawing.type, "chart")
    return drawing.type === "chart" ? drawing.chart : undefined!
  })
/** What is said about a spec that cannot be drawn. */
const said = (spec: unknown) => Effect.map(Effect.flip(Spec.decode(spec)), (error) => (assert.isTrue(error._tag !== "SpecError" || error.message.startsWith(`${error.path}: `)), error.message))

describe("a chart as JSON", () => {
  it.effect("is the chart that it says", () =>
    Effect.gen(function*() {
      const chart = yield* chartOf(JSON.parse(JSON.stringify(written)))
      assert.deepStrictEqual(chart.series.map(({ curve, kind, name }) => [kind, name, curve]), [["line", "Checkout", "smooth"], ["line", "Search", "smooth"]])
      assert.deepStrictEqual(chart.events.map(({ at }) => at), [Date.UTC(2026, 11, 14, 15)])
      assert.strictEqual(chart.length, 14)
    }))

  it.effect("has every part that a chart has", () =>
    Effect.gen(function*() {
      const chart = yield* chartOf({
        ...base,
        x: { field: "at", kind: "time", every: "day" },
        y: { currency: "SEK", zero: false, include: [10], step: 1 },
        marks: [{ kind: "area", field: "a", name: "A", stack: "s", color: "#123456", estimate: { field: "guess", name: "Guess" } }, { kind: "area", field: "b", stack: "s" }],
        rows: [{ at: "2026-01-01", a: 1, b: null }, { at: "2026-01-04", a: 2.5, guess: true }],
        rules: [{ name: "R", y: 5 }],
        periods: [{ name: "P", from: "2026-01-01", to: "2026-01-02" }],
        zone: "Europe/Stockholm",
        locale: "sv-SE",
        missing: "Saknas"
      })
      const [a, b] = chart.series
      assert.deepStrictEqual([chart.length, a!.unknown, b!.unknown, b!.absent?.[3]], [4, 2, 3, 1])
      assert.deepStrictEqual([a!.textAt(1), a!.textAt(3), a!.color, a!.estimateName], ["Saknas", "2,50\u00a0kr", "#123456", "Guess"])
      // Its rows are dates, which are the same in every zone.
      assert.deepStrictEqual([chart.rules.length, chart.periods.length, chart.textAt(0)], [1, 1, "1 jan. 2026"])
    }))

  it.effect("reads a time with no zone as UTC, whatever computer it is on", () =>
    Effect.gen(function*() {
      const at = (time: string | number) => Effect.map(chartOf({ ...base, rows: [{ at: time, a: 1 }] }), ({ xs }) => xs[0])
      const noon = Date.UTC(2026, 0, 31, 12)
      for (const time of ["2026-01-31T12:00", "2026-01-31 12:00:00", "2026-01-31T12:00:00.000", "2026-01-31T12:00:00Z", "2026-01-31T13:00:00+01:00", noon]) assert.strictEqual(yield* at(time), noon)
    }))

  it.effect("can have a band, and a line that the others are compared with", () =>
    Effect.gen(function*() {
      const [range, budget] = (yield* chartOf({
        ...base,
        marks: [{ kind: "band", field: "high", low: "a", name: "Range" }, { kind: "line", field: "a", name: "Budget", dash: true }],
        rows: [{ at: "2026-01-01", a: 1, high: 4 }]
      })).series
      assert.deepStrictEqual([range!.textAt(0), range!.kind, budget!.dash], ["1 – 4", "band", true])
    }))

  it.effect("can be a heatmap over time", () =>
    Effect.gen(function*() {
      const drawing = yield* Spec.decode({ type: "heatmap", title: "T", columns: "time", every: "hour", name: "Errors", rows: [{ row: "r", column: "2026-01-01T10:00", value: 1 }, { row: "r", column: "2026-01-01T12:00", value: 2 }] })
      assert.isTrue(drawing.type === "heatmap" && drawing.grid.chart.kind === "time" && drawing.grid.chart.length === 3)
    }))

  it.effect("can have names on x, and then a period goes over all of its names", () =>
    Effect.gen(function*() {
      const chart = yield* chartOf({
        ...base,
        x: { field: "m", kind: "category" },
        marks: [{ kind: "bar", field: "a" }],
        rows: [{ m: "Jan", a: 1 }, { m: "Feb", a: 2 }, { m: "Mar", a: 3 }, { m: "Apr", a: 4 }],
        periods: [{ name: "P", from: "Feb", to: "Mar" }],
        events: [{ name: "E", at: "Apr" }]
      })
      const { events, periods } = Scene.make(chart)
      assert.deepStrictEqual([periods[0]!.from, periods[0]!.width, events[0]!.place], [25, 50, 87.5])
    }))

  it.effect("can be a histogram, a ranking, a pie and a heatmap", () =>
    Effect.gen(function*() {
      const histogram = yield* chartOf({ ...base, x: { field: "from", kind: "number", to: "to" }, marks: [{ kind: "bar", field: "a" }], rows: [{ from: 0, to: 5, a: 1 }] })
      assert.deepStrictEqual([...histogram.ends!], [5])
      const ranking = yield* Spec.decode(ranked)
      assert.isTrue(ranking.type === "ranking" && ranking.shares.all[0]!.text === "1.84s")
      const pie = yield* Spec.decode({ type: "pie", title: "T", hole: true, most: 2, other: "Rest", rows: [{ name: "a", value: 3 }, { name: "b", value: 2, color: "red" }, { name: "c", value: 1 }] })
      assert.isTrue(pie.type === "pie" && pie.hole && pie.shares.all[1]!.name === "Rest")
      const heatmap = yield* Spec.decode({ type: "heatmap", title: "T", scale: "tens", after: " st", rows: [{ row: "r", column: "c", value: 10 }] })
      assert.isTrue(heatmap.type === "heatmap" && heatmap.grid.chart.series[0]!.textAt(0) === "10 st")
    }))

  it.effect("says where it is wrong", () =>
    Effect.gen(function*() {
      const mark = base.marks[0]!
      const wrong: ReadonlyArray<readonly [spec: object, said: RegExp]> = [
        [{ marks: [{ ...mark, field: "b" }] }, /^marks\[0\]\.field: No row has a field "b"\. The first one has at, a$/],
        [{ x: { field: "when", kind: "time" } }, /^x\.field: No row has a field "when"\. The first one has at, a$/],
        [{ rows: [{ at: "2026-01-01", a: "12" }] }, /^rows\[0\]\.a: Expected a number or null, and got "12"$/],
        [{ rows: [{ at: "2026-01-01", a: 1 }, { at: "yesterday", a: 1 }] }, /^rows\[1\]\.at: Expected a time .*"yesterday"$/],
        [{ rows: [{ at: "01/02/2026", a: 1 }] }, /^rows\[0\]\.at/],
        [{ rows: [{ at: "2026-13-45", a: 1 }] }, /^rows\[0\]\.at/],
        [{ rows: [{ at: "2026-02-30", a: 1 }] }, /^rows\[0\]\.at/],
        [{ rows: [{ at: "2026-01-31 9:00", a: 1 }] }, /^rows\[0\]\.at/],
        [{ rows: [{ at: 1.7e18, a: 1 }] }, /^rows\[0\]\.at: .*in milliseconds/],
        [{ marks: [{ ...mark, estimate: { field: "guess", name: "G" } }], rows: [{ at: "2026-01-01", a: 1, guess: "true" }] }, /^rows\[0\]\.guess: Expected a boolean/],
        [{ marks: [{ ...mark, stack: "s" }] }, /^marks\[0\]\.stack: Only areas and bars/],
        [{ marks: [{ ...mark, kind: "band" }] }, /^marks\[0\]\.low: A band needs/],
        [{ marks: [{ ...mark, kind: "bar", curve: "smooth" }] }, /^marks\[0\]\.curve/],
        [{ x: { field: "a", kind: "number", every: "day" } }, /^x\.every/],
        [{ x: { field: "at", kind: "category", to: "a" } }, /^x\.to/],
        [{ marks: [{ ...mark, color: "brand" }] }, /a colour such as/],
        [{ marks: [{ ...mark, color: "#12345" }] }, /a colour such as/],
        [{ marks: [mark, mark] }, /^marks\[1\]\.name: Two marks have the name "a"$/],
        [{ marks: [{ ...mark, kind: "bar", stack: "s" }], y: { scale: "tens" } }, /^marks\[0\]\.stack/],
        [{ marks: [{ ...mark, estimate: { field: "guess", name: "G" } }] }, /^marks\[0\]\.estimate\.field/],
        [{ events: [{ name: "E", at: "soon" }] }, /^events\[0\]\.at/],
        [{ periods: [{ name: "P", from: "2026-02-01", to: "2026-01-01" }] }, /^periods\[0\]/],
        [{ zone: "Europe/Atlantis" }, /^zone: .*Atlantis/],
        [{ locale: "not a language" }, /^locale: /],
        [{ x: { field: "at", kind: "time", every: 0.001 } }, /^rows: .*more than a million/],
        [{ marks: [] }, /marks/],
        [{ marks: [{ ...mark, color: "url(https://example.com/x)" }] }, /a colour such as/],
        [{ marks: [{ ...mark, colour: "red" }] }, /colour/],
        [{ type: "bubbles" }, /^type: Expected one of chart, ranking, pie, heatmap, and got "bubbles"$/]
      ]
      for (const [change, words] of wrong) assert.match(yield* said({ ...base, ...change }), words)
      assert.match(yield* said({ type: "pie", title: "T", rows: [{ name: "a", value: -1 }] }), /value/)
      assert.match(yield* said({ type: "ranking", title: "T", rows: [{ name: "a", value: 1 }, { name: "a", value: 2 }] }), /^rows: .*two rows for "a"/)
      assert.match(yield* said({ type: "heatmap", title: "T", rows: [{ row: "a", column: "b", value: 1 }, { row: "a", column: "b", value: 1 }] }), /^rows: /)
      assert.match(yield* said({ type: "heatmap", title: "T", columns: "time", rows: [{ row: "a", column: "soon", value: 1 }] }), /^rows\[0\]\.column/)
      assert.match(yield* said({ type: "heatmap", title: "T", every: "day", rows: [{ row: "a", column: "b", value: 1 }] }), /^every/)
      // Only of the type that was asked for, and not of the others too.
      const { length } = (yield* said({ ...base, marks: [{ ...mark, kind: "lines" }] })).split("\n")
      assert.isAtMost(length, 3)
      assert.match(yield* said(null), /^type: .*got nothing/)
      yield* said("text")
    }))

  it.effect("with no rows is a chart with no data", () =>
    Effect.gen(function*() {
      const chart = yield* chartOf({ ...base, rows: [] })
      assert.isTrue(chart.isEmpty)
    }))

  it("tells a language model what to write", () => {
    const { schema } = Schema.toJsonSchemaDocument(Spec.Spec, { onExcessProperty: "error" })
    const text = JSON.stringify(schema)
    for (const word of ["chart", "ranking", "heatmap", "rows", "marks", "bytes per second"]) assert.include(text, `"${word}"`)
    // A field that it makes up is refused by the schema already.
    assert.include(text, `"additionalProperties":false`)
    // What the names alone do not say.
    for (const words of ["Never write zero for a value that is not known", "A text with no zone in it is in UTC", "0.25 is 25%"]) assert.include(text, words)
  })

  it.effect("works as the README shows it", () =>
    Effect.gen(function*() {
      assert.strictEqual((yield* drawing).title, "Response time")
      const made = yield* image
      assertXml(made)
      assert.include(made, "164ms".slice(3))
    }))
})

describe("what comes from outside", () => {
  it.effect("cannot end the image, or put something of its own in it", () =>
    Effect.gen(function*() {
      const bad = `</title><script>alert(1)</script>" onload="x" & ]]> \u0000\u0008\ud800 <`
      const chart = yield* Spec.decode({
        ...base,
        title: bad,
        x: { field: "at", kind: "category" },
        marks: [{ kind: "line", field: "a", name: bad }, { kind: "bar", field: "b", name: `${bad} two` }],
        rows: [{ at: bad, a: 1, b: 2 }, { at: "x", a: 2, b: null }],
        rules: [{ name: bad, y: 1 }],
        missing: bad
      })
      const rows = [{ name: bad, value: 1 }, { name: "b", value: null }]
      for (const drawing of [
        chart,
        yield* Spec.decode({ type: "pie", title: bad, rows, after: bad }),
        yield* Spec.decode({ type: "ranking", title: bad, rows, missing: bad }),
        yield* Spec.decode({ type: "heatmap", title: bad, rows: [{ row: bad, column: bad, value: 1 }] })
      ]) {
        const made = Svg.of(drawing)
        assertXml(made)
        assert.notMatch(made, /<script|onload="x"/)
        // oxlint-disable-next-line no-control-regex
        assert.notMatch(made, /[\u0000-\u0008]|[\ud800-\udfff]/)
      }
    }))
})
