import { assert, describe, it, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { HtmlServer } from "effect/ui/html"
import { HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { readdirSync, readFileSync } from "node:fs"
import { withDifference } from "../examples/looks.ts"
import { Chart, Figure, Followed, Grid, Heatmap, Scene, Svg, Theme } from "../src/index.ts"
import { hear } from "./follow.ts"
import { apart, contrast, hexOf, placesOf, read } from "../src/internal/palette.ts"

const css = readFileSync(new URL("../src/charts.css", import.meta.url), "utf8")
const x = Chart.number<number>((_, i) => i)
const a = { name: "A", y: (value: number) => value }
const b = { name: "B", y: (value: number) => value + 1 }

const Hex = Schema.String.check(Schema.isPattern(/^#[0-9a-f]{6}$/))

describe("a colour in numbers", () => {
  it("is read as a browser reads it", () => {
    // The colours of Tailwind 4, with the numbers that it had for them before.
    for (const [color, hex] of [
      ["oklch(0.541 0.281 293.009)", "#7f22fe"], ["oklch(63.7% 0.237 25.331)", "#fb2c36"], ["oklch(0.985 0 0)", "#fafafa"],
      ["hsl(12 76% 61%)", "#e76e50"], ["hsl(173, 58%, 39%)", "#2a9d90"], ["rgb(100% 0% 50%)", "#ff0080"], ["#ABC", "#aabbcc"], ["#aabbccdd", "#aabbcc"]
    ] as const) assert.strictEqual(hexOf(read(color)!), hex, color)
    for (const color of ["var(--brand)", "red", "#12345", "rgb(1 2)", "oklch(a b c)", ""]) assert.isUndefined(read(color), color)
  })
})

describe("a theme", () => {
  it("has a variable for each of its parts, and the style sheet uses all of them and no other", () => {
    const theme: Required<Theme.Theme> = {
      ...Theme.standard, focus: "#000000", text: 14, stroke: 3, area: 0.2, radius: "1rem", shadow: "none", height: 200, gutter: "4rem"
    }
    const names = Object.keys(Theme.variables(theme))
    const sheets = css + readFileSync(new URL("../src/layout.css", import.meta.url), "utf8")
    const used = new Set([...sheets.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/--chart-[a-z0-9]+/g)].map(([name]) => name))
    assert.deepStrictEqual([...used].sort(), [...names].sort())
    // Whoever reads only the top of the sheet or only the guide finds all of them too.
    const guide = readFileSync(new URL("../docs/guide.md", import.meta.url), "utf8")
    for (const name of names) {
      const isInRow = /--chart-[2-7]$/.test(name)
      assert.isTrue(isInRow || (css.slice(0, css.indexOf("*/")).includes(name) && guide.includes(`\`${name}\``)), name)
    }
    assert.deepStrictEqual(Object.keys(Theme.Theme.fields).sort(), Object.keys(theme).sort())
  })

  it("is CSS for a sheet or for one element", () => {
    const theme: Theme.Theme = { colors: ["#111111", { light: "#222222", dark: "#dddddd" }], grid: { light: "red", dark: "red" }, stroke: 3, area: 0.3, radius: 0, height: "20rem", text: 14 }
    assert.strictEqual(
      Theme.css(theme, ".dashboard"),
      ".dashboard {\n  --chart-1: #111111;\n  --chart-2: light-dark(#222222, #dddddd);\n  --chart-grid: red;\n  --chart-stroke: 3px;\n  --chart-area: 0.3;\n  --chart-radius: 0px;\n  --chart-height: 20rem;\n  --chart-text: 14px;\n}\n"
    )
    assert.deepStrictEqual(Theme.variables({}), {})
  })

  it.effect("from outside cannot write CSS of its own or load something, and a wrong name is an error", () =>
    Effect.gen(function*() {
      assert.deepStrictEqual(yield* Theme.decode({ colors: ["#123456"], radius: 4 }), { colors: ["#123456"], radius: 4 })
      const right = { ink: "color-mix(in oklab, var(--a), rgb(0 0 0 / 50%))", shadow: "0 0 0 1px light-dark(rgb(0 0 0 / 0.1), #fff), 0 1px 2px red", height: "calc(10rem + 2px)" }
      assert.deepStrictEqual(yield* Theme.decode(right), right)
      for (const wrong of [
        { ink: "red; } body { display: none" }, { ink: "url(https://example.com)" }, { ink: "URL (x)" }, { shadow: "0 0 1px red}" }, { colours: ["red"] },
        { colors: Array.from({ length: 9 }, () => "red") }, { area: 2 }, { ink: { light: "red" } }, { ink: "@import x" }, { ink: "\\72 ed" }, { ink: "image-set('x' 1x)" }, { ink: "src(x)" }, { ink: "rgb(1 2 3" }, { ink: "a)" }, { ink: "red /* " }, { ink: "" }, { ink: "calc((1px)" }
      ]) assert.strictEqual((yield* Effect.exit(Theme.decode(wrong)))._tag, "Failure", JSON.stringify(wrong))
    }))
})

describe("a check of a theme", () => {
  it("finds nothing in the usual one", () => assert.deepStrictEqual(Theme.check(Theme.standard), []))

  it("says what cannot be seen, and which colour can", () => {
    const [problem, ...rest] = Theme.check({ ink: { light: "#aaaaaa", dark: "#efefef" } })
    assert.deepStrictEqual(rest, [])
    assert.deepStrictEqual([problem!.part, problem!.scheme], ["ink", "light"])
    assert.match(problem!.message, /^#aaaaaa has a contrast of 2\.3 on #ffffff, and words need 4\.5\. #[0-9a-f]{6} is the nearest that has it$/)
    assert.isAtLeast(contrast(read(problem!.instead!)!, [1, 1, 1]), 4.5)
    // Half of a colour is as hard to see as what is left of it.
    assert.strictEqual(Theme.check({ ink: { light: "rgb(0 0 0 / 0.3)", dark: "#efefef" } })[0]!.part, "ink")
  })

  it("says which two look the same, also to who does not see red or green", () => {
    const messages = (theme: Theme.Theme) => Theme.check(theme).map(({ message, part, scheme }) => `${part} ${scheme}: ${message}`).join("\n")
    assert.match(messages({ colors: ["#3366cc", "#3869cc"] }), /colors\[1\] light: #3869cc and colors\[0\], #3366cc, stand beside each other/)
    assert.match(messages({ colors: ["#cf2845"] }), /colors\[0\] light: #cf2845 looks like "critical", #cf2845/)
    assert.match(messages({ warning: "#b27a00", good: "#008a17" }), /good light: #008a17 looks like "warning", #b27a00, to some who do not see red or green/)
  })

  it("says that it cannot know a variable or a name", () => {
    assert.match(Theme.check({ ink: "var(--text)" })[0]!.message, /^var\(--text\) cannot be checked/)
    assert.lengthOf(Theme.check({ ink: "var(--text)" }), 2)
  })
})

describe("a theme from one colour", () => {
  it.prop("has eight that everybody can tell apart, on white and on black", [Hex], ([color]) => {
    const theme = Theme.make({ colors: [color] })
    assert.lengthOf(theme.colors!, 8)
    assert.deepStrictEqual(Theme.check(theme), [])
    // A colour that can be seen stays as it is.
    const first = theme.colors![0]!
    for (const [scheme, ground] of [["light", "#ffffff"], ["dark", "#191919"]] as const) {
      const shown = typeof first === "string" ? first : first[scheme]
      if (contrast(read(color)!, read(ground)!) >= 3) assert.strictEqual(shown, color)
    }
    // Made again, it is the same.
    assert.deepStrictEqual(Theme.make(theme), theme)
  }, { arbitrary: { runs: 30 } })

  it("finds the others for a purple that few colours go with", () => {
    for (const color of ["#b459a8", "#ab64a7", "#b05da8", "#c04fa7", "#a863a8"]) assert.deepStrictEqual(Theme.check(Theme.make({ colors: [color] })), [], color)
  })

  it.prop("can be seen on any ground", [Hex, Hex, Hex], ([color, light, dark]) => {
    const theme = Theme.make({ colors: [color], surface: { light, dark } })
    assert.deepStrictEqual(Theme.check(theme).filter(({ message }) => message.includes("contrast")), [])
  }, { arbitrary: { runs: 20 } })

  it("leaves the usual one as it is, and keeps what it does not know", () => {
    const { grid: _, surface: __, ...usual } = Theme.standard
    assert.deepStrictEqual(Theme.make({}), usual)
    const { colors, ink, shadow } = Theme.make({ colors: ["var(--brand)"], ink: "var(--text)", shadow: "none" })
    assert.deepStrictEqual([colors![0], colors!.length, ink, shadow], ["var(--brand)", 8, "var(--text)", "none"])
  })

  it("moves a meaning that looks like a colour of yours, and no colour that you said", () => {
    const { colors, critical } = Theme.make({ colors: ["#cf2845"] })
    assert.strictEqual((colors![0] as { light: string }).light ?? colors![0], "#cf2845")
    const light = (critical as { light: string }).light
    assert.isAtLeast(apart(placesOf(read(light)!), placesOf(read("#cf2845")!)), 7)
    assert.strictEqual(Theme.make({ colors: ["#cf2845"], critical: "#cf2845" }).critical, "#cf2845")
  })
})

describe("an image with a theme", () => {
  const chart = Chart.make([1, 5, 3], { x, marks: [Chart.area(a), Chart.line({ ...b, color: "critical" })] })
  it("has its colours as every reader knows them, its line and its area", () => {
    const theme: Theme.Theme = { colors: [{ light: "oklch(0.541 0.281 293.009)", dark: "#aabbcc" }], critical: "#010203", surface: { light: "#fefefe", dark: "#111111" }, stroke: 4, area: 0.5 }
    const image = Svg.chart(chart, { title: "T", theme })
    for (const part of [`stroke="#7f22fe"`, `stroke="#010203"`, `fill="#fefefe"`, `fill-opacity="0.5"`]) assert.include(image, part)
    // The line itself, and the sample beside its name.
    assert.lengthOf([...image.matchAll(/<path [^>]*stroke="#7f22fe"[^>]*stroke-width="4"/g)], 2)
    assert.include(Svg.chart(chart, { title: "T", theme, scheme: "dark" }), `stroke="#aabbcc"`)
  })
  it("has the usual colour where the theme has a variable", () => {
    assert.strictEqual(Svg.chart(chart, { title: "T", theme: { colors: ["var(--brand)"], ink: "var(--text)" } }), Svg.chart(chart, { title: "T" }))
  })
})

describe("the classes and marks for a style sheet", () => {
  it("are all in the table of `Draw`, and nothing is there that is not drawn", async () => {
    const table = readFileSync(new URL("../src/Draw.ts", import.meta.url), "utf8").split("*/")[0]!
    const source = readdirSync(new URL("../src", import.meta.url)).filter((file) => file.endsWith(".ts") && file !== "Draw.ts").map((file) => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8")).join("\n") +
      readFileSync(new URL("../src/Draw.ts", import.meta.url), "utf8").slice(table.length) + readFileSync(new URL("../src/internal/style.ts", import.meta.url), "utf8")
    const inTable = new Set([...table.matchAll(/`((?:ec|data)-[a-z-]+)`/g)].map(([, name]) => name!))
    const drawn = new Set([...source.matchAll(/"((?:ec-[a-z-]+ ?)+)"/g)].flatMap(([, names]) => names!.trim().split(" ")))
    for (const name of source.matchAll(/"(data-[a-z]+)"/g)) drawn.add(name[1]!)
    assert.deepStrictEqual([...inTable].filter((name) => !drawn.has(name)), [])
    assert.deepStrictEqual([...drawn].filter((name) => !inTable.has(name)).sort(), [])
  })

  it.effect("say what a line or an area is", () => Effect.gen(function*() {
    const many = Array.from({ length: 3000 }, (_, i) => Math.sin(i))
    const chart = Chart.make(many, { x, marks: [Chart.line({ ...a, dash: true, width: 5 }), Chart.area({ ...b, stack: "s" })] })
    const { html } = yield* HtmlServer.renderToHtml(Figure, { chart, label: "T", size: { width: 300, height: 100 } })
    assert.match(html, /<path[^>]*class="ec-line"[^>]*stroke-width="5" data-width [^>]*data-dash data-dense/)
    assert.match(html, /<path[^>]*class="ec-area"[^>]*data-stack/)
  }))
})

describe("bars", () => {
  const dOf = (options: { readonly width?: number; readonly radius?: number }) => Scene.make(Chart.make([4, 2], { x, marks: [Chart.bar({ ...a, ...options })] }), { width: 400, height: 100 }).layers[0]!.area
  it("are as thick and as round as they are told, and thinner where there is no room", () => {
    const widthOf = (options: { readonly width?: number; readonly radius?: number }) => Number(/h([\d.]+)/.exec(dOf({ radius: 0, ...options }))![1])
    assert.deepStrictEqual([{}, { width: 60 }, { width: 8 }, { width: 500 }].map(widthOf), [24, 60, 8, 144])
    assert.notInclude(dOf({ radius: 0 }), "q")
    assert.include(dOf({ radius: 9 }), "q0 -9 9 -9")
    // Never rounder than half of it, or there would be no bar.
    assert.include(dOf({ width: 10, radius: 99 }), "q0 -5 5 -5h0q5 0 5 5")
    assert.notInclude(dOf({ radius: -3 }), "q")
  })
  it("beside each other have one thickness", () => {
    const chart = Chart.make([4, 2], { x, marks: [Chart.bar({ ...a, width: 40 }), Chart.bar(b)] })
    const { slots } = Scene.make(chart, { width: 600, height: 100 })
    assert.deepStrictEqual([...slots.values()].map(({ width }) => width), [40, 40])
  })
})

layer(TestHost.layer(), { buildPerTest: true })("a figure", (it) => {
  const chart = Chart.make([1, 5], { x, marks: [Chart.line(a), Chart.line(b)] })
  const legend = Locator.className("ec-legend")
  const box = Locator.className("ec-reading")

  it.effect("has names when there is more than one, unless it is told", () =>
    Effect.gen(function*() {
      const one = Chart.make([1, 5], { x, marks: [Chart.line(a)] })
      for (const [props, count] of [[{ chart }, 1], [{ chart, legend: false }, 0], [{ chart: one }, 0], [{ chart: one, legend: true }, 1]] as const) {
        const play = yield* HtmlPlay.make(Figure, { label: "T", ...props })
        yield* play.expect(legend).toHaveCount(count)
      }
    }))

  it.effect("has a box of your own, with what is read and the usual parts", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Figure, { chart, label: "T", tooltip: withDifference })
      yield* hear(play, Followed.Moved({ across: 0.9, down: 0.5 }))
      yield* play.expect(box).toHaveText("1A5B6Difference: -1")
      // The example of the guide makes up nothing where a value is not known.
      const unknown = yield* HtmlPlay.make(Figure, { chart: Chart.make([1, 2], { x, marks: [Chart.line({ name: "A", y: (value) => (value === 2 ? null : value) }), Chart.line({ name: "B", y: () => 2 })] }), label: "T", tooltip: withDifference })
      yield* hear(unknown, Followed.Moved({ across: 0.9, down: 0.5 }))
      yield* unknown.expect(box).toHaveText("1ANo dataB2")
    }))

  it.effect("so has a heatmap, and it can go without its colours", () =>
    Effect.gen(function*() {
      const grid = Grid.make([1, 12], { row: () => "r", column: (value) => `c${value}`, value: (value) => value })
      const play = yield* HtmlPlay.make(Heatmap, { grid, label: "T", legend: false, tooltip: (h, { text }, _, near) => h.p(`${near?.name} at ${text}`) })
      yield* play.expect(Locator.className("ec-ramp")).toHaveCount(0)
      yield* hear(play, Followed.Moved({ across: 0.9, down: 0.5 }))
      yield* play.expect(box).toHaveText("r at c12")
    }))
})
