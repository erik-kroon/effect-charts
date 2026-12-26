import { assert, describe, it, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html, HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Bins, Chart, Draw, Figure, Followed, Format, Notes, Pie, PlotGroup, Scene, Shares, Spec, Zone, zoom } from "../src/index.ts"
import { hear } from "./follow.ts"
import { lightMeanings } from "../src/internal/style.ts"
import * as Scale from "../src/Scale.ts"

// What people found who tried to break it, each kept from coming back by the rule behind it.

const x = Chart.number<number>((_, i) => i)
const a = { name: "A", y: (value: number) => value }
const hour = 3_600_000
const slider = (name: string) => HtmlLocator.role("slider", { name })

describe("a step that is given", () => {
  const Steps = Schema.Literals([0.05, 0.1, 0.15, 0.25, 0.3, 0.6, 0.7, 0.75, 0.8, 1, 1.1, 1.5, 2.5, 7, 12])
  it.prop("is between all ticks, and none is outside", [Steps, Schema.Finite.check(Schema.isBetween({ minimum: -50, maximum: 50 })), Schema.Finite.check(Schema.isBetween({ minimum: 0.5, maximum: 100 }))], ([step, from, wide]) => {
    const all = Scale.ticks(from, from + wide, 5, step)
    for (const [i, at] of all.entries()) {
      assert.isTrue(at >= from - 1e-8 * step && at <= from + wide + 1e-8 * step)
      assert.closeTo(at / step, Math.round(at / step), 1e-9)
      if (i > 0) assert.closeTo(at - all[i - 1]!, step, 1e-9)
      // As a person counts, and not as a computer does.
      assert.isAtMost(String(at).length, 8, String(at))
    }
  })
  it("is the least that a chart has between two", () => {
    const { yTicks } = Scene.make(Chart.make([0, 2], { x, y: { step: 0.7 }, marks: [Chart.line(a)] }))
    assert.isTrue(yTicks.every(({ place, value }, i) => place >= 0 && place <= 100 && (i === 0 || value - yTicks[i - 1]!.value >= 0.7)))
  })
})

describe("money", () => {
  it("is never nothing when it is something, whatever stands beside it", () => {
    const format = Format.money("en", "USD")
    const shares = Shares.make([["a", 0.00042], ["b", 0.0031], ["c", 12.5]] as const, { name: ([name]) => name, value: ([, value]) => value, format })
    assert.deepStrictEqual(shares.all.map(({ text }) => text), ["$12.50", "$0.0031", "$0.00042"])
    assert.strictEqual(Chart.make([0.0004, 5], { x, y: { format }, marks: [Chart.line(a)] }).series[0]!.textAt(0), "$0.0004")
  })
  it("and any number that is very small has few letters", () => {
    const textOf = (value: number) => Chart.make([value], { x, marks: [Chart.line(a)] }).series[0]!.textAt(0)
    assert.deepStrictEqual([0.0004, 1e-9, -2.5e-300].map(textOf), ["0.0004", "1E-9", "-2.5E-300"])
  })
  it("that is short is as short on the scale as beside it", () => {
    const { rules, yTicks } = Scene.make(Chart.make([0, 7900], { x, y: { format: Format.short("en") }, notes: Notes.make({ rules: [{ name: "Limit", y: 7000 }] }), marks: [Chart.line(a)] }))
    assert.deepStrictEqual([yTicks.at(-1)!.text, rules[0]!.words], ["8K", "Limit 7K"])
  })
})

describe("a limit", () => {
  it("does not say its value twice", () => {
    const words = (name: string) => Scene.make(Chart.make([0, 2], { x, y: { format: Format.percent("en") }, notes: Notes.make({ rules: [{ name, y: 0.01 }] }), marks: [Chart.line(a)] })).rules[0]!.words
    assert.deepStrictEqual([words("Limit"), words("Limit 1%")], ["Limit 1%", "Limit 1%"])
  })
})

describe("dates in other calendars", () => {
  it("have the names of the months that the ticks stand at", () => {
    const of = (locale: string) => Chart.make([0], { locale, x: Chart.time(() => Date.UTC(2026, 0, 1), { every: "month" }), marks: [Chart.bar(a)] }).textAt(0)
// As the language writes them, which is not the same in every version of Node.
    const inCalendar = (locale: string, calendar: string) => new Intl.DateTimeFormat(locale, { calendar, month: "long", year: "numeric", timeZone: "UTC" }).format(Date.UTC(2026, 0, 1))
    assert.deepStrictEqual([of("fa-IR"), of("fa-IR-u-ca-persian"), of("th-TH")], [inCalendar("fa-IR", "gregory"), inCalendar("fa-IR", "gregory"), inCalendar("th-TH", "buddhist")])
    assert.notStrictEqual(of("fa-IR"), inCalendar("fa-IR", "persian"))
  })
  it("and letters that are joined are as wide as one", () => {
    assert.strictEqual(Scale.widthOf("👨‍👩‍👧‍👦"), Scale.widthOf("👨"))
  })
})

describe("the names of events", () => {
  const Places = Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 }))).check(Schema.isMaxLength(7))
  it.prop("have room: none is on another, on a limit or outside", [Places, Schema.Literals([200, 390, 640, 1200]), Schema.Literals([1, 1.5])], ([places, width, letters]) => {
    const names = ["v2", "Release 42", "Prices of the new year", "Flag"]
    const chart = Chart.make(Array.from({ length: 101 }, (_, i) => i), {
      x, marks: [Chart.line(a)], notes: Notes.make({ rules: [{ name: "Most", y: 100 }], events: places.map((at, i) => ({ name: names[i % names.length]!, at })) }) })
    const { events, rules } = Scene.make(chart, { width, height: 240, letters })
    const boxes = events.flatMap(({ events, isLeft, place, words }) => {
      if (words === undefined) return []
      assert.strictEqual(words, events[0]!.event.name)
      const [at, long, apart] = [(place / 100) * width, Scale.widthOf(words) * letters, 8 * letters]
      return [isLeft ? [at - apart - long, at - apart] as const : [at + apart, at + apart + long] as const]
    })
    for (const { isLeft, middle, words } of rules) {
      const long = Scale.widthOf(words) * letters
      if (middle !== undefined && (middle / 100) * 240 < 12 * letters) boxes.push(isLeft ? [0, long] : [width - long, width])
    }
    for (const [i, [from, to]] of boxes.entries()) {
      assert.isTrue(from >= -0.5 && to <= width + 0.5, `${from} to ${to}`)
      for (const [left, right] of boxes.slice(i + 1)) assert.isTrue(to <= left + 0.5 || from >= right - 0.5, `${from} to ${to} is on ${left} to ${right}`)
    }
  })

  it("stand beside the line, on the side with room, and a number is there for many", () => {
    const of = (...places: ReadonlyArray<number>) =>
      Scene.make(Chart.make([0, 100], { x: Chart.number((at) => at), marks: [Chart.line(a)], notes: Notes.make({ events: places.map((at) => ({ name: "Release 42", at })) }) })).events.map(({ events, isLeft, words }) => [words, isLeft, events.length])
    assert.deepStrictEqual(of(10, 99), [["Release 42", false, 1], ["Release 42", true, 1]])
    // Between two others there is no room for it.
    assert.deepStrictEqual(of(50, 53, 56).map(([words]) => words), ["Release 42", undefined, "Release 42"].map((each, i) => (i === 0 ? each : i === 1 ? undefined : each)))
    assert.deepStrictEqual(of(50, 50.2), [[undefined, false, 2]])
    // At the end, the only free side of the last one is where the name before it stands already.
    assert.deepStrictEqual(of(80, 97).map(([words]) => words), ["Release 42", undefined])
  })

  it("go to the other side of the line when the name of a limit is there", () => {
    const of = (rules: ReadonlyArray<Chart.Rule>) => {
      const chart = Chart.make([0, 100], { x: Chart.number((at) => at), y: { domain: [0, 100] }, marks: [Chart.line({ name: "A", y: () => 5 })], notes: Notes.make({ rules, events: [{ name: "Release 42", at: 80 }] }) })
      const { events: [event], rules: [rule] } = Scene.make(chart)
      return [event!.isLeft, rule && rule.middle! < 5 && !rule.isLeft]
    }
    assert.deepStrictEqual([of([]), of([{ name: "Most that is allowed", y: 93 }])], [[false, undefined], [true, true]])
  })

  it("are said at each row that a hand cannot tell from the one where it was", () => {
    const start = Date.UTC(2026, 11, 24)
    const chart = Chart.make(Array.from({ length: 288 }, (_, i) => start + i * 300_000), { x: Chart.time((at) => at), marks: [Chart.bar(a)], notes: Notes.make({ events: [{ name: "Release", at: start + 100 * 300_000 }] }) })
    const scene = Scene.make(chart, { width: 480, height: 200 })
    assert.deepStrictEqual(Array.from({ length: 288 }, (_, i) => i).filter((i) => Scene.read(scene, i)!.events.length > 0), [97, 98, 99, 100, 101, 102, 103])
  })
})

describe("the name of a bin", () => {
  it("has its unit once where both ends have the same", () => {
    const of = (from: number, to: number, format: Format.Write) => Bins.text({ from, to }, format)
    const time = Format.duration("en")
    assert.deepStrictEqual([of(100, 200, time), of(500, 1000, time), of(1, 2, String), of(1000, 2000, Format.money("en", "USD")), of(1000, 2000, Format.number("sv-SE", " kr"))], ["100–200ms", "500ms–1s", "1–2", "$1,000–$2,000", "1\u00a0000–2\u00a0000 kr"])
  })
})

describe("a chart as JSON", () => {
  const spec = { type: "ranking", title: "T", rows: [{ name: "A", value: 1 }] }
  const messageOf = (input: unknown) => Effect.map(Effect.flip(Spec.decode(input)), ({ message }) => message)
  it.effect("can be text, and says so when it is no JSON", () =>
    Effect.gen(function*() {
      assert.strictEqual((yield* Spec.decode(JSON.stringify(spec))).title, "T")
      assert.match(yield* messageOf("```json {}"), /^text: This is not JSON/)
    }))
  it.effect("says which names there are when one is wrong", () =>
    Effect.gen(function*() {
      assert.match(yield* messageOf({ ...spec, colour: "red" }), /^colour: There is no such name here\. The names are type, title, locale, [a-zA-Z, ]+$/)
      assert.match(yield* messageOf({ type: "chart", title: "T", rows: [{ a: 1 }], x: { field: "a", kind: "number", from: 1 }, marks: [{ kind: "line", field: "a" }] }), /The names are field, kind, to, every, until/)
    }))
  it.effect("tells a mistake once, however many rows have it, with what it got", () =>
    Effect.gen(function*() {
      const rows = Array.from({ length: 1000 }, (_, i) => ({ name: `Product ${i}`, value: "12" }))
      assert.strictEqual(yield* messageOf({ ...spec, rows }), `rows[0].value: Expected number | null, and got "12". The same in 999 more`)
      const wrong = yield* Effect.flip(Spec.decode({ ...spec, title: 3, rows: [...rows, { name: 1, value: -4 }] }))
      assert.deepStrictEqual([wrong._tag, wrong.path, wrong.message.split("\n")], ["SpecError", "title", [
        `title: Expected string, and got 3`,
        `rows[0].value: Expected number | null, and got "12". The same in 999 more`,
        `rows[1000].name: Expected string, and got 1`,
        `rows[1000].value: Expected a value greater than or equal to 0, and got -4`
      ]])
      // Neither what it got nor the number of kinds makes it long.
      const names = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`name${i}`, 1]))
      const long = yield* messageOf({ ...spec, title: ["x".repeat(5000)], ...names })
      assert.isBelow(long.length, 3000)
      assert.match(long, /\nAnd 31 other mistakes$/)
    }))
  it.effect("does not take the name of a part of every object for a colour", () =>
    Effect.gen(function*() {
      for (const color of ["constructor", "__proto__", "toString"]) assert.match(yield* messageOf({ ...spec, rows: [{ name: "A", value: 1, color }] }), /Expected a colour/)
    }))
})

layer(TestHost.layer(), { buildPerTest: true })("on a page", (it) => {
  it.effect("a pie has the colours that mean something", () =>
    Effect.gen(function*() {
      const shares = Shares.make([["Failed", 3], ["Fine", 9]] as const, { name: ([name]) => name, value: ([, value]) => value, color: ([name]) => (name === "Failed" ? "critical" : "#123456") })
      const play = yield* HtmlPlay.make(Pie, { shares, label: "T" })
      yield* play.expect(Locator.attr("data-share", "Failed")).toHaveAttribute("color", lightMeanings.critical)
      yield* play.expect(Locator.attr("data-share", "Failed")).toHaveAttribute("data-tone", "critical")
      yield* play.expect(Locator.attr("data-share", "Fine")).toHaveAttribute("color", "#123456")
    }))

  it.effect("the hours of a day are read beside the amount of that day", () =>
    Effect.gen(function*() {
      const zone = Zone.make("Europe/Stockholm")
      const daily = Chart.make([1, 2, 3, 4, 5], { zone, x: Chart.time((i) => Date.UTC(2026, 11, i), { every: "day" }), marks: [Chart.bar({ name: "Cost", y: (i) => i * 100 })] })
      const hourly = Chart.make(Array.from({ length: 97 }, (_, i) => Date.UTC(2026, 11, 1) + i * hour), { zone, x: Chart.time((at) => at), marks: [Chart.line({ name: "Latency", y: (_, i) => i })] })
      const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) => PlotGroup(h, { props: {}, view: () => h.div.children(Figure(h, { key: "one", props: { chart: hourly, label: "latency" } }), Figure(h, { key: "two", props: { chart: daily, label: "cost" } })) })
      })
      const play = yield* HtmlPlay.make(Page, {})
      yield* hear(play, Followed.Moved({ across: 15 / 96, down: 0.5 }), slider("latency"))
      yield* play.expect(Locator.className("ec-reading")).toHaveText("Dec 1, 2026, 4:00 PMLatency15")
      yield* play.expect(Locator.className("ec-chip")).toHaveText("100")
    }))

  it.effect("a part of a chart of dates can be chosen by dates, and by the midnights there", () =>
    Effect.gen(function*() {
      const zone = Zone.make("America/New_York")
      const chart = Chart.make([1, 2, 3, 4, 5, 6], { zone, x: Chart.time((i) => Date.UTC(2026, 11, i), { every: "day" }), marks: [Chart.line(a)] })
      for (const toTime of [(at: number) => at, zone.toUtc]) {
        const window = { from: toTime(Date.UTC(2026, 11, 3)), to: toTime(Date.UTC(2026, 11, 5)) }
        const play = yield* HtmlPlay.make(Figure, { chart, label: "T", window, reading: toTime(Date.UTC(2026, 11, 4)) })
        yield* play.expect(Locator.className("ec-reading")).toHaveText("Dec 4, 2026A4")
        yield* play.expect(Locator.className("ec-x")).toHaveText("Dec 32026Dec 4Dec 5")
      }
    }))

  it.effect("the spans of a trace, which are shorter than a millisecond, can be zoomed", () =>
    Effect.gen(function*() {
      const start = Date.UTC(2026, 11, 24)
      const chart = Chart.make(Array.from({ length: 31 }, (_, i) => i), { x: Chart.time((i) => start + i / 10), marks: [Chart.line(a)] })
      const play = yield* HtmlPlay.make(Figure, { chart, label: "T", zoom })
      yield* hear(play, Followed.Dragged({ from: 0.4, to: 0.6 }))
      yield* hear(play, Followed.Dropped())
      const [zoomed] = play.root.emitted as ReadonlyArray<{ readonly window: { readonly from: number; readonly to: number } }>
      assert.closeTo(zoomed!.window.to - zoomed!.window.from, 0.6, 0.01)
    }))

  it.effect("the box of what the keys read knows where it stands", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart: Chart.make([1, 2, 3], { x, marks: [Chart.line(a)] }), label: "T" })
      yield* hear(play, Followed.Placed({ isRight: true, above: 20 }))
      yield* play.keydown(slider("T"), "Home")
      yield* play.expect(slider("T")).toHaveAttribute("data-edge", "right")
      yield* play.expect(slider("T")).toHaveAttribute("data-high", "")
    }))

  it.effect("a chart that can be zoomed says with which keys", () =>
    Effect.gen(function*() {
      const chart = Chart.make([1, 2, 3], { x, marks: [Chart.line(a)] })
      const play = yield* HtmlPlay.make(Figure, { chart, label: "T", zoom })
      yield* play.expect(slider("T")).toHaveAttribute("aria-keyshortcuts", "+ - 0")
    }))

  it.effect("a chart with too many rows for a table says where the lowest of a range is, and how many rows nobody knows", () =>
    Effect.gen(function*() {
      const band = Chart.make(Array.from({ length: 600 }, (_, i) => i), { x, marks: [Chart.band({ name: "Usual", low: (i) => (i === 300 ? 1 : 40), high: (i) => (i === 10 ? 50 : i < 5 ? null : 90) })] })
      const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({ init: () => null, update: ($) => $.model, view: (h) => h.div.children(Draw.summary(h, band, "T")) })
      const { html } = yield* HtmlServer.renderToHtml(Page, {}, { budget: 0 })
      assert.include(html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|"), "|Lowest|1 – 90, 300|Highest|40 – 90, 5|No data|5|")
    }))
})
