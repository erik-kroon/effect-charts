import { assert, describe, it, layer } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { CellPart, GridPart, Middle, Names, RampPart, RowPart, Still, ValuesPart } from "../src/index.ts"
import { Chart, Draw, Grid, Heatmap, heatmapOf, Pie, pieOf, Ranking, Shares, Svg } from "../src/index.ts"
import { hear } from "./follow.ts"

// The look of a pie, a ranking and a heatmap is anyone's to make. What a person reads and hears stays, whatever an app puts in place of a part.

const amounts = [["Search", 50], ["Direct", 30], ["Email", 20]] as const
const shares = Shares.make(amounts, { name: ([name]) => name, value: ([, value]) => value })
const grid = Grid.make(["a", "b"].flatMap((row, k) => [-2, 0, 1, 4].map((value, i) => ({ row, column: `c${i}`, value: k === 0 ? value : null }))), {
  column: ({ column }) => column, row: ({ row }) => row, value: ({ value }) => value, name: "Errors"
})
const slider = HtmlLocator.role("slider")
const htmlOf = (component: typeof Pie | typeof Heatmap, props: never) => Effect.map(HtmlServer.renderToHtml(component as typeof Pie, props, { budget: 0 }), ({ html }) => html)

layer(TestHost.layer(), { buildPerTest: true })("a pie", (it) => {
  const middle: Middle = (h, { hole, name, share, text }) => h.svgText.class("own").children(`${name} ${text} ${share?.partText ?? "all"} ${hole}`)
  const names: Names = (h, { onPoint, read, shares }) =>
    h.ul.class("own-names").children(shares.all.map(({ name, text }) => h.li.key(name).attr("data-read", read === name ? "" : undefined).on("pointerenter", onPoint(name)).on("pointerleave", onPoint(null)).children(`${name}: ${text}`)))

  it.effect("has a hole as large as you say, and a middle and names of your own that read and are read", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Pie, { shares, label: "Visits", hole: 0.9, middle, names })
      yield* play.expect(Locator.className("own")).toHaveText("Total 100 all 0.9")
      yield* play.expect(Locator.className("ec-names")).toBeAbsent()
      yield* play.focus(slider)
      yield* play.keydown(slider, "ArrowRight")
      yield* play.expect(Locator.className("own")).toHaveText("Direct 30 30% 0.9")
      yield* play.expect(slider).toHaveAttribute("aria-valuetext", "Direct: 30, 30%")
      yield* play.expect(Locator.attr("data-read", "")).toHaveText("Direct: 30")
      yield* play.fire(Locator.text("Email: 20"), "pointerenter" as never, { pointerType: "mouse" } as never)
      yield* play.expect(slider).toHaveAttribute("aria-valuetext", "Email: 20, 20%")
      // Nothing is read in the hole, which is larger now: this place was in the ring of the usual one.
      yield* hear(play, { _tag: "Moved", across: 0.5, down: 0.1 } as never)
      yield* play.expect(slider).toHaveAttribute("aria-valuetext", "Search: 50, 50%")
    }))

  it.effect("goes on without its middle, its names or its samples, and one of your own has only what you give it", () =>
    Effect.gen(function*() {
      const all = { shares, label: "Visits", hole: true }
      assert.include(yield* htmlOf(Pie, all as never), "ec-amount")
      assert.notInclude(yield* htmlOf(Pie, { ...all, middle: false } as never), "ec-amount")
      assert.notInclude(yield* htmlOf(Pie, { ...all, names: false } as never), "ec-names")
      const bare = yield* htmlOf(Pie, { ...all, sample: false } as never)
      assert.isTrue(bare.includes("ec-names") && !bare.includes("ec-sample"))
      assert.include(yield* htmlOf(Pie, { ...all, sample: (h: Parameters<Draw.ShareSample>[0]) => h.i.class("mine") } as never), "mine")
      const Gauge = pieOf("Gauge", { middle })
      const own = yield* htmlOf(Gauge as never, all as never)
      assert.isTrue(own.includes("Total 100") && !own.includes("ec-names"))
    }))

  it("has the same hole in an image", () => {
    const radii = (hole: boolean | number) => [...new Set([...Svg.pie(shares, { title: "T", hole }).matchAll(/A([\d.]+) /g)].map(([, radius]) => Number(radius)))]
    assert.deepStrictEqual(radii(true), radii(0.7))
    assert.closeTo(radii(0.5)[1]! / radii(0.5)[0]!, 0.5, 0.001)
  })
})

layer(TestHost.layer(), { buildPerTest: true })("a ranking", (it) => {
  it.effect("has bars as you say, and rows with what you put in them", () =>
    Effect.gen(function*() {
      const { Html } = yield* Effect.promise(() => import("effect/ui/html"))
      const { Schema } = yield* Effect.promise(() => import("effect"))
      const htmlOf = (options: NonNullable<Parameters<typeof Ranking>[3]>) => {
        const Page = Html.component({ name: "Page", model: Schema.Null, message: Schema.Any }).make({ init: () => null, update: ($) => $.model, view: (h) => Ranking(h, shares, "Visits", options as never) as never })
        return Effect.map(HtmlServer.renderToHtml(Page, {}, { budget: 0 }), ({ html }) => html)
      }
      const usual = yield* htmlOf({})
      assert.isTrue(usual.includes('height="8"') && usual.includes('rx="3"'))
      const tall = yield* htmlOf({ height: 20, radius: 0 })
      // What stands at the end of a bar is not cut in half.
      assert.include(tall, 'overflow="visible"')
      assert.isTrue(tall.includes('height="20"') && tall.includes('rx="0"') && !tall.includes('height="8"'))
      const own = yield* htmlOf({ onPress: () => "pressed", name: (h, { name }) => h.i(name), amount: (h, { text }, part) => h.b(`${text} of ${part}`), bar: (h, _, part) => h.line.attrs({ x2: `${part * 100}%` }) })
      // The name is still what is pressed, and the bar is still not heard.
      assert.match(own, /<button[^>]*><i>Direct<\/i><\/button>/)
      assert.isTrue(own.includes("<b>30 of 0.6</b>") && own.includes('x2="60%"') && !own.includes("<rect"))
      assert.match(own, /<td[^>]*aria-hidden="true"/)
      const bare = yield* htmlOf({ bar: false, amount: false })
      assert.isTrue(!bare.includes("<td") && bare.includes("Direct"))
    }))
})

layer(TestHost.layer(), { buildPerTest: true })("a heatmap", (it) => {
  const props = { grid, label: "Errors" }

  it.effect("takes parts of your own, and still says and tells what is read", () =>
    Effect.gen(function*() {
      const legend: RampPart = (h, { high, low }) => h.p.class("own-legend").children(`${low} to ${high}`)
      const cells: GridPart = (h, { layers }) => h.g.class("own-cells").children(layers.map(({ step }) => h.circle.key(String(step)).attr("r", "1")))
      const cursor: CellPart = (h, { from, height, top, width }) => h.rect.class("own-cursor").attr("data-at", [from, width, top, height].join(" "))
      const table: ValuesPart = (h, { isOpen, onOpen }) => h.button.class("own-table").on("click", onOpen(!isOpen)).children(isOpen ? "open" : "closed")
      const play = yield* HtmlPlay.make(Heatmap, { ...props, legend, cells, cursor, table, yAxis: false, tooltip: (h, { text }, _, near, name) => h.p.class("own-box").children(`${near?.name} ${text} ${name}`) })
      yield* play.expect(Locator.className("own-legend")).toHaveText("-2 to 4")
      yield* play.expect(Locator.inside(Locator.className("own-cells"), Locator.attr("r", "1"))).toHaveCount(3)
      for (const name of ["ec-ramp", "ec-y", "ec-details"]) yield* play.expect(Locator.className(name)).toBeAbsent()
      yield* play.focus(slider)
      yield* play.keydown(slider, "Home")
      yield* play.keydown(slider, "ArrowDown")
      yield* play.expect(slider).toHaveAttribute("aria-valuetext", "b, c0: No data")
      yield* play.expect(Locator.className("own-cursor")).toHaveAttribute("data-at", "0 25 50 50")
      yield* play.expect(Locator.className("own-box")).toHaveText("b c0 Errors")
      yield* play.click(Locator.className("own-table"))
      yield* play.expect(Locator.className("own-table")).toHaveText("open")
    }))

  it.effect("leaves out what you say, and one of your own has only what you give it", () =>
    Effect.gen(function*() {
      const usual = yield* htmlOf(Heatmap, props as never)
      for (const [part, sign] of [["legend", "ec-ramp"], ["yAxis", "ec-y"], ["xAxis", "ec-x"], ["cells", "data-step=\"1\""], ["table", "ec-details"]] as const) {
        assert.include(usual, sign)
        const without = yield* htmlOf(Heatmap, { ...props, legend: part === "legend" ? false : (h: never) => (h as { p: (text: string) => unknown }).p("x"), [part]: false } as never)
        assert.notInclude(without, sign, part)
        assert.include(without, 'role="slider"')
      }
      const own = yield* htmlOf(heatmapOf("Calendar", { cells: Draw.cells }) as never, props as never)
      assert.isTrue(own.includes("data-step") && !own.includes("ec-ramp") && !own.includes("ec-x"))
    }))
})

describe("the colours of a grid", () => {
  const of = (options: Partial<Parameters<typeof Grid.make<number>>[1]>) => Grid.make([-3, -1, 0, 1, 2, 3], { column: (value) => String(value), row: () => "a", value: (value) => value, ...options })
  const drawn = (grid: Grid.Grid) => Svg.heatmap(grid, { title: "T", values: false })

  it("are steps of your own, from the faintest to the strongest, as many as you give", () => {
    const own = of({ color: ["#fee0d2", "#fc9272", "#de2d26"], below: ["#9ecae1", "#3182bd"] })
    assert.deepStrictEqual([-3, -1, 0, 1, 2, 3].map((value) => own.stepOf(value)), [-2, -1, 0, 1, 2, 3])
    assert.deepStrictEqual([1, 3, -2].map((step) => own.toneOf(step)), [{ color: "#fee0d2", strength: "1" }, { color: "#de2d26", strength: "1" }, { color: "#3182bd", strength: "1" }])
    assert.deepStrictEqual(Grid.rampOf(own), [-2, -1, 0, 1, 2, 3])
    // What a page has, an image has too.
    for (const color of ["#fee0d2", "#fc9272", "#de2d26", "#9ecae1", "#3182bd"]) assert.include(drawn(own), color)
  })

  it("are one colour above zero and one below, in twelve strengths each", () => {
    const own = of({ color: "critical", below: "#123456" })
    assert.strictEqual(own.stepOf(3), 12)
    assert.isTrue(drawn(own).includes("#123456") && !drawn(own).includes("#297ae3"))
    assert.strictEqual(Draw.stepColor(own, 12)["data-tone" as never], "critical")
    assert.strictEqual(Draw.stepColor(of({}), -1)["data-tone" as never], "2")
  })
})

describe("parts of a page in an image", () => {
  const chart = Chart.make([3, 1, 4], { x: Chart.number((_, i) => i), marks: [Chart.line({ name: "A", y: (value) => value }), Chart.line({ name: "B", y: (value) => value + 1 })] })
  const draw = (parts: Svg.Parts, options: Partial<Svg.Options> = {}) => Svg.chart(chart, { title: "T", ...options, parts: Svg.parts(parts) })
  const mine: Still = (h, { yTicks }) => h.svg.class("mine").attrs({ width: "5em", height: "100%" }).children(yTicks.map(({ text }) => h.svgText.key(text).children(`<${text}>`)))

  it("are what they are on the page, as text that every reader of SVG can read", () => {
    const image = draw({ over: mine })
    // What an app writes is words here too, and nothing of the machine is in it.
    assert.isTrue(image.includes('class="mine"') && image.includes("&lt;4&gt;") && !image.includes("<!--"))
    assert.deepStrictEqual(Svg.chart(chart, { title: "T", parts: Svg.parts({}) }), Svg.chart(chart, { title: "T" }))
  })

  it("take the place of the usual ones, and a scale the room that it needs", () => {
    const plotAt = (image: string) => Number(/<g transform="translate\((\d+) /.exec(image)![1])
    const bare = draw({ yAxis: false, xAxis: false, grid: false, marks: false })
    // Only the samples of the names are left.
    assert.strictEqual(bare.split("<path").length - 1, 2)
    assert.strictEqual(plotAt(bare), 16)
    // Five letters of 12 pixels, and the room at the edge and beside the plot.
    assert.strictEqual(plotAt(draw({ yAxis: mine })), 16 + 60 + 8)
    assert.isTrue(draw({ grid: Draw.columns }).includes("ec-column") && !Svg.chart(chart, { title: "T" }).includes("ec-column"))
  })

  it("have the colours of the theme, where a page has them from its style sheet", () => {
    const image = draw({ marks: Draw.marks }, { theme: { colors: ["#010203", "#040506"] } })
    assert.isTrue(image.includes('color="#010203"') && image.includes('color="#040506"') && !image.includes("data-tone"))
  })

  it("are there for a ring, a ranking and a heatmap too", () => {
    const [middle, bar, over]: [Middle, RowPart, GridPart] = [
      (h, { name, text }) => h.svgText.children(`${name} is ${text}`), (h, { name }, part) => h.circle.attrs({ "data-of": name, r: `${part * 4}` }), (h, { grid }) => h.g.attr("data-high", String(grid.high))
    ]
    assert.include(Svg.pie(shares, { title: "T", hole: true, parts: Svg.parts({ middle }) }), "Total is 100")
    assert.include(Svg.ranking(shares, { title: "T", parts: Svg.parts({ bar }) }), 'data-of="Direct" r="2.4"')
    const heat = Svg.heatmap(grid, { title: "T", parts: Svg.parts({ over, cells: Draw.cells, yAxis: false }) })
    assert.isTrue(heat.includes('data-high="4"') && heat.includes('data-step="12"'))
  })
})
