import { assert, describe, it, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html, HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { build } from "esbuild"
import { gzipSync } from "node:zlib"
import { average, names, Trend } from "../examples/parts.ts"
import type { Still } from "../src/index.ts"
import { hear } from "./follow.ts"
import { Chart, Dots, Draw, Figure, figureOf, Followed, Log, Notes, Paint, Scene, Svg, Zone } from "../src/index.ts"
import * as Scale from "../src/Scale.ts"

const x = Chart.number<number>((_, i) => i)
const a = { name: "A", y: (value: number) => value }
const b = { name: "B", y: (value: number) => value + 1 }
const size = { width: 640, height: 240 }
const chart = Chart.make([1, 5, 3], {
  x, marks: [Chart.line(a), Chart.area(b)], notes: Notes.make({ rules: [{ name: "Most", y: 4 }], periods: [{ name: "Sale", from: 0, to: 1 }], events: [{ name: "Release", at: 1 }] }) })
const htmlOf = (props: Partial<Parameters<typeof Figure>[1]["props"]> & object = {}) =>
  Effect.map(HtmlServer.renderToHtml(Figure, { chart, label: "T", ...props } as never, { budget: 0 }), ({ html }) => html)
const mine: Still = (h) => h.g.class("mine")

describe("ticks of your own on a chart of days", () => {
  it("are written as fine as the ones with no words of their own need", () => {
    const day = 86_400_000
    const chart = Chart.make([0, 1, 2, 3], { x: Chart.time((i) => i * day, { every: "day", ticks: (_, to) => [0, day, { at: to, text: "Today" }] }), marks: [Chart.bar({ name: "A", y: (i) => i })] })
    assert.deepStrictEqual(Scene.make(chart, { width: 640, height: 240 }).xTicks.map(({ text }) => text), ["Jan 1", "Jan 2", "Today"])
  })
})

describe("the parts of a figure", () => {
  // Each part, and a class that only it has.
  const still = { yAxis: "ec-y", xAxis: "ec-x", grid: "ec-grid", rules: "ec-rule", periods: "ec-period", events: "ec-event", marks: "ec-marks" } as const

  it.effect("are there, are gone with `false`, and are yours with a function, each without the others", () =>
    Effect.gen(function*() {
      const usual = yield* htmlOf()
      for (const [part, name] of Object.entries(still)) {
        assert.include(usual, name, part)
        for (const [given, isMine] of [[false, false], [mine, true]] as const) {
          const html = yield* htmlOf({ [part]: given })
          assert.notInclude(html, `${name}"`, part)
          assert.strictEqual(html.includes(`class="mine"`), isMine, part)
          for (const [other, there] of Object.entries(still)) if (other !== part) assert.include(html, there, `${other} without ${part}`)
        }
      }
    }))

  it.effect("under and over the marks stand where they say", () =>
    Effect.gen(function*() {
      const html = yield* htmlOf({ under: mine, over: average })
      const at = (text: string) => html.indexOf(text)
      assert.isTrue(at("ec-grid") < at(`"mine"`) && at(`"mine"`) < at("ec-marks") && at("ec-marks") < at(`"average"`), `${at("ec-grid")} ${at(`"mine"`)} ${at("ec-marks")} ${at(`"average"`)}`)
      assert.include(html, ">Mean 4</text>")
    }))

  it.effect("stand at another side", () =>
    Effect.gen(function*() {
      const right = Chart.make([1, 5], { x, y: { side: "right" }, marks: [Chart.line(a), Chart.line(b)] })
      const html = yield* htmlOf({ chart: right, legend: "right" })
      assert.match(html, /class="ec-figure" data-legend="right"/)
      assert.match(html, /class="ec-frame" data-y="right"/)
      assert.match(html, /<text class="ec-tick" x="0%"/)
      const image = Svg.chart(right, { title: "T", width: 400 })
      assert.isTrue([...image.matchAll(/<text x="([\d.]+)" y="[\d.]+">[0-6]<\/text>/g)].some(([, x]) => Number(x) > 300), image)
    }))

  it("that an app leaves out are not in what it ships", async () => {
    const weigh = async (contents: string) => {
      const { outputFiles: [file] } = await build({ stdin: { contents, resolveDir: new URL("..", import.meta.url).pathname, loader: "ts" }, bundle: true, minify: true, format: "esm", write: false, external: ["effect", "effect/*"], logLevel: "error" })
      return { text: file!.text, size: gzipSync(file!.contents).length }
    }
    const of = (parts: string) => weigh(`import { figureOf } from "./src/Figure.ts"; import * as Draw from "./src/Draw.ts"; export const Own = figureOf("Own", { ${parts} })`)
    const [bare, full, noted] = await Promise.all([
      of("yAxis: Draw.yAxis, xAxis: Draw.xAxis"), weigh(`export { Figure } from "./src/Figure.ts"`), weigh(`export { Figure } from "./src/Figure.ts"; export * from "./src/Notes.ts"`)
    ])
    for (const part of ["ec-legend", "ec-table", "ec-items"]) {
      assert.include(full.text, part)
      assert.notInclude(bare.text, part)
    }
    // Limits, periods and events come with the notes of a chart.
    for (const part of ["ec-rule", "ec-event", "ec-period", "ec-notes"]) {
      assert.include(noted.text, part)
      assert.notInclude(full.text, part)
    }
    assert.isBelow(bare.size, full.size - 1000)
    assert.isBelow(full.size, noted.size - 1200)
  })
})

describe("the places that have words", () => {
  const ticksOf = (options: Chart.NumberOptions<number>, y: Chart.Y = {}) => {
    const { xTicks, yTicks } = Scene.make(Chart.make([0, 25, 100], { x: Chart.number((at) => at, options), y, marks: [Chart.line(a)] }), size)
    return [xTicks.map(({ text }) => text), yTicks.map(({ text }) => text)]
  }
  it("are the ones that you give, with your words where you give them", () => {
    assert.deepStrictEqual(ticksOf({ ticks: [100, 0, { at: 50, text: "Half" }, 400] }, { ticks: [0, { at: 80, text: "Goal" }] }), [["0", "Half", "100"], ["0", "Goal"]])
    assert.deepStrictEqual(ticksOf({ ticks: (from, to) => [from, (from + to) / 2] }, { ticks: (_, to) => [to] }), [["0", "50"], ["100"]])
  })
  it("are about as many as you say", () => {
    const [across, up] = ticksOf({ ticks: 3 }, { ticks: 3 })
    assert.isTrue(across!.length <= 4 && across!.length > 1 && up!.length <= 4 && up!.length > 1, JSON.stringify([across, up]))
  })
  it("are left out where they would stand on others", () => {
    const [across] = ticksOf({ ticks: Array.from({ length: 101 }, (_, i) => i) })
    assert.isTrue(across!.length > 10 && across!.length < 60, String(across!.length))
  })
  it("are dates of the zone, and values of a scale of tens", () => {
    const zone = Zone.make("Europe/Stockholm")
    const midnight = zone.toUtc(Date.UTC(2026, 11, 2))
    const times = Chart.make([0, 1, 2], { zone, x: Chart.time((i) => Date.UTC(2026, 11, 1 + i), { ticks: [midnight] }), marks: [Chart.line(a)] })
    assert.deepStrictEqual(Scene.make(times, size).xTicks.map(({ text, under }) => [text, under]), [["Dec 2", "2026"]])
    const tens = Chart.make([1, 1000], { x, y: { scale: Log.log, ticks: [1, 50, 1000, 1e9] }, marks: [Chart.line(a)] })
    assert.deepStrictEqual(Scene.make(tens, size).yTicks.map(({ text }) => text), ["1", "50", "1,000"])
  })
})

describe("a colour for each row", () => {
  const Values = Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: -9, maximum: 9 }))).check(Schema.isMinLength(1), Schema.isMaxLength(30))
  const colorOf = (value: number) => (value < 0 ? "critical" : value > 5 ? "#123456" : undefined)

  it.prop("gives each bar and each dot to one colour, at the place that it had", [Values, Schema.Literals(["bar", "dot"])], ([values, kind]) => {
    const of = (color?: typeof colorOf) => {
      const mark = kind === "bar" ? Chart.bar<number>({ ...a, ...(color && { color }) }) : Dots.dot<number>({ ...a, ...(color && { color }) })
      return Scene.make(Chart.make(values, { x, marks: [mark] }), size)
    }
    const piecesOf = ({ layers }: Scene.Scene) => layers.flatMap(({ area, points }) => (area + points).split(/(?=M)/).filter((each) => each !== "")).sort()
    const [own, usual] = [of(colorOf), of()]
    assert.deepStrictEqual(piecesOf(own), piecesOf(usual))
    // What is read has the colour that is drawn.
    values.forEach((value, i) => assert.strictEqual(Scene.read(own, i)!.items[0]!.series.color, colorOf(value)))
  })

  it("is in an image too, and the other marks keep clear of one that means something", () => {
    const chart = Chart.make([-3, 7, 2], { x, marks: [Chart.bar({ ...a, color: colorOf }), Chart.line(b), Chart.line({ name: "C", y: () => 1 })] })
    const image = Svg.chart(chart, { title: "T" })
    for (const color of ["#cf2845", "#123456", "#297ae3"]) assert.include(image, `fill="${color}"`)
    assert.deepStrictEqual(chart.series.map(({ tone }) => tone), [1, 3, 7])
  })
})

describe("a paint", () => {
  const drawn = (paint: ReadonlyArray<Paint.Paint>, values: ReadonlyArray<number> = [1, 5, 3], mark = Chart.area) =>
    htmlOf({ chart: Chart.make(values, { x, marks: [mark({ ...a, paint })] }), size })

  it.effect("gets what the one before it made, and what it gives is drawn", () =>
    Effect.gen(function*() {
      const add = (name: string): Paint.Paint => ({ mark: (h, usual) => [...usual, h.path.key(name).class(name).attr("d", String(usual.length))] })
      const html = yield* drawn([add("one"), { mark: (_, usual) => usual.slice(2) }, add("two")])
      assert.notInclude(html, "ec-area")
      assert.match(html, /class="ec-line"[\s\S]*<path class="one" d="6"><\/path><path class="two" d="5">/)
    }))

  it.effect("that fades has an id of its own in each chart", () =>
    Effect.gen(function*() {
      const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Never }).make({
        init: () => null,
        update: ($) => $.model,
        view: (h) => h.div.children(["one", "two"].map((label) => Figure(h, { key: label, props: { chart: Chart.make([1, 2], { x, marks: [Chart.area({ ...a, paint: [Paint.fade()] })] }), label, size } })))
      })
      const { html } = yield* HtmlServer.renderToHtml(Page, {}, { budget: 0 })
      const [ids, uses] = [/<linearGradient[^>]* id="([^"]+)"/g, /fill="url\(#([^)]+)\)"/g].map((each) => [...html.matchAll(each)].map(([, id]) => id))
      assert.deepStrictEqual([new Set(ids).size, uses], [2, ids])
      assert.match(html, /stop-color="currentColor"/)
    }))

  it.effect("has a point at each value, and none where they would be a thick line", () =>
    Effect.gen(function*() {
      for (const [shape, d] of [["circle", /class="ec-point"[^>]*stroke-linecap="round"[^>]*d="M0 \d+h0M/], ["square", /class="ec-point"[^>]*stroke-linecap="square"/], ["diamond", /class="ec-point"[^>]*d="M0 [\d.-]+l4.6 4.6l-4.6 4.6l-4.6 -4.6Z/], ["triangle", /ec-point/], ["cross", /ec-point/]] as const) {
        assert.match(yield* drawn([Paint.points({ shape })]), d, shape)
      }
      assert.match(yield* drawn([Paint.points({ shape: "diamond", isHollow: true })]), /class="ec-point"[^>]*data-hollow/)
      const many = Array.from({ length: 200 }, (_, i) => i)
      assert.notInclude(yield* drawn([Paint.points()], many), "ec-point")
      assert.include(yield* drawn([Paint.points({ always: true })], many), "ec-point")
    }))

  it.effect("writes the values that you choose, in your words", () =>
    Effect.gen(function*() {
      const labelsOf = (html: string) => [...html.matchAll(/class="ec-note ec-label"[^>]*>([^<]*)</g)].map(([, text]) => text)
      const of = (options: Paint.LabelOptions) => Effect.map(drawn([Paint.labels(options)]), labelsOf)
      assert.deepStrictEqual([yield* of({}), yield* of({ which: "last" }), yield* of({ which: "highest" }), yield* of({ which: "lowest" })], [["1", "5", "3"], ["3"], ["5"], ["1"]])
      assert.deepStrictEqual(yield* of({ which: ({ value }) => value > 2, text: ({ value }, { series }) => `${series.name} ${value}!` }), ["A 5!", "A 3!"])
    }))

  it.effect("leaves a value out that is wider than the plot", () =>
    Effect.gen(function*() {
      // The first one, since any other could also be left out for standing on the one before it.
      const chart = Chart.make([1, 2, 3], { x, marks: [Chart.line({ ...a, paint: [Paint.labels({ text: ({ value }) => (value === 1 ? "a very long story about the first value" : "ok") })] })] })
      const html = yield* htmlOf({ chart, size: { width: 150, height: 100 } })
      assert.include(html, ">ok</text>")
      assert.notInclude(html, "long story</text>")
      assert.notInclude(html, "first value</text>")
    }))

  const Numbers = Schema.Array(Schema.Finite.check(Schema.isBetween({ minimum: -1e6, maximum: 1e6 }))).check(Schema.isMinLength(1), Schema.isMaxLength(60))
  it.effect.prop("never writes two values on each other, or outside", [Numbers, Schema.Literals([200, 640]), Schema.Literals(["bar", "line"])], ([values, width, kind]) =>
    Effect.gen(function*() {
      const mark = kind === "bar" ? Chart.bar<number>({ ...a, paint: [Paint.labels()] }) : Chart.line<number>({ ...a, paint: [Paint.labels()] })
      const html = yield* htmlOf({ chart: Chart.make(values, { x, marks: [mark] }), size: { width, height: 240 } })
      const boxes = [...html.matchAll(/class="ec-note ec-label" x="([\d.]+)%"[^>]*>([^<]*)</g)].map(([, at, text]) => {
        const [middle, half] = [(Number(at) / 100) * width, Scale.widthOf(text!) / 2]
        return [middle - half, middle + half] as const
      })
      assert.isAbove(boxes.length, 0)
      boxes.forEach(([from, to], i) => assert.isTrue(from >= -1 && to <= width + 1 && (i === 0 || from > boxes[i - 1]![1]), JSON.stringify(boxes)))
    }), { arbitrary: { runs: 40 } })
})

describe("a line and an area", () => {
  it.effect("have a pattern and a strength of their own, on a page and in an image", () =>
    Effect.gen(function*() {
      const chart = Chart.make([1, 2], { x, marks: [Chart.line({ ...a, dash: "2 6" }), Chart.area({ ...b, strength: 0.8 })] })
      for (const drawn of [yield* htmlOf({ chart }), Svg.chart(chart, { title: "T" })]) {
        // The line itself, and the sample beside its name.
        assert.strictEqual(drawn.split(`stroke-dasharray="2 6"`).length - 1, 2)
        assert.include(drawn, `fill-opacity="0.8"`)
      }
      assert.match(yield* htmlOf({ chart }), /class="ec-area"[^>]*data-own/)
    }))
})

layer(TestHost.layer(), { buildPerTest: true })("with parts of your own", (it) => {
  const slider = HtmlLocator.role("slider", { name: "T" })

  it.effect("names hide their marks, and light them up", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart, label: "T", legend: names })
      const own = HtmlLocator.role("button", { name: "A" })
      yield* play.expect(Locator.className("ec-legend")).toHaveCount(0)
      yield* play.expect(Locator.className("ec-mark")).toHaveCount(2)
      yield* play.click(own)
      yield* play.expect(own).toHaveAttribute("aria-pressed", "false")
      yield* play.expect(Locator.className("ec-mark")).toHaveCount(1)
    }))

  it.effect("the keys and the words of a screen reader stay, with nothing else there", () =>
    Effect.gen(function*() {
      const Bare = figureOf("Bare", {})
      const play = yield* HtmlPlay.make(Bare, { chart, label: "T" })
      yield* play.keydown(slider, "Home")
      yield* play.expect(slider).toHaveAttribute("aria-valuetext", "0, A: 1, B: 2, Sale")
      for (const name of ["ec-reading", "ec-legend", "ec-details", "ec-y", "ec-cursor"]) yield* play.expect(Locator.className(name)).toHaveCount(0)
      yield* play.expect(Locator.className("ec-marks")).toHaveCount(1)
    }))

  it.effect("a figure of some parts has those, and takes others as props", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Trend, { chart, label: "T", grid: Draw.columns, cursor: (h, { place }) => h.circle.class("mine").attr("cx", `${place}%`) })
      yield* hear(play, Followed.Moved({ across: 0.9, down: 0.5 }))
      yield* play.expect(Locator.className("ec-reading")).toExist()
      yield* play.expect(Locator.className("mine")).toHaveAttribute("cx", "100%")
      yield* play.expect(Locator.className("ec-column")).toExist()
      yield* play.expect(Locator.className("ec-details")).toHaveCount(0)
    }))

  it.effect("a box can be left out, and what is read is still told", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart, label: "T", tooltip: false, cursor: false })
      yield* hear(play, Followed.Moved({ across: 0.9, down: 0.5 }))
      yield* play.expect(slider).toHaveAttribute("aria-valuetext", "2, A: 3, B: 4")
      for (const name of ["ec-reading", "ec-cursor"]) yield* play.expect(Locator.className(name)).toHaveCount(0)
    }))
})
