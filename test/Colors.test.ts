import { assert, describe, it } from "@effect/vitest"
import { readFileSync } from "node:fs"
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Chart, Dots, Figure, Svg, Theme } from "../src/index.ts"
import { hatchingOpacity } from "../src/internal/style.ts"

const css = readFileSync(new URL("../src/charts.css", import.meta.url), "utf8")

type Rgb = readonly [number, number, number]
const rgbOf = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb
const light = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((each) => (each / 255 <= 0.04045 ? each / 255 / 12.92 : ((each / 255 + 0.055) / 1.055) ** 2.4)) as unknown as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (one: Rgb, other: Rgb) => {
  const [high, low] = [light(one), light(other)].sort((a, b) => b - a) as [number, number]
  return (high + 0.05) / (low + 0.05)
}
/** What is seen when a colour is partly clear. */
const over = (top: Rgb, opacity: number, ground: Rgb): Rgb => top.map((each, i) => each * opacity + ground[i]! * (1 - opacity)) as unknown as Rgb

/** The colour of a variable, in light and in dark. */
const colorOf = (name: string) => new RegExp(`--ec-${name}: var\\(--chart-[a-z0-9]+, light-dark\\((#[0-9a-f]{6}), (#[0-9a-f]{6})\\)\\)`).exec(css)!.slice(1).map(rgbOf)

const tones = [1, 2, 3, 4, 5, 6, 7, 8].map((tone) => colorOf(String(tone)))
const meanings = [colorOf("critical"), colorOf("warning"), colorOf("good")]
const [surface, quiet, ink] = [colorOf("surface"), colorOf("quiet"), colorOf("ink")]

describe("the colours", () => {
  for (const [theme, name] of [[0, "light"], [1, "dark"]] as const) {
    it(`can be seen in ${name}: 3 to 1 for what is drawn, and 4.5 to 1 for words`, () => {
      const ground = surface[theme]!
      for (const [i, tone] of [...tones, ...meanings].entries()) {
        assert.isAtLeast(contrast(tone[theme]!, ground), 3, `tone ${i + 1}`)
      }
      assert.isAtLeast(contrast(over(quiet[theme]!, hatchingOpacity, ground), ground), 3, "what is missing")
      for (const words of [quiet, ink]) assert.isAtLeast(contrast(words[theme]!, ground), 4.5)
    })
  }

  it.effect("are at their full strength in a dot, on a page and in an image, so what holds for a line holds for it too", () =>
    Effect.gen(function*() {
      const chart = Chart.make([1, 2, 3], { x: Chart.number((at) => at), marks: [Dots.dot({ name: "A", y: (at) => at })] })
      const { html } = yield* HtmlServer.renderToHtml(Figure, { chart, label: "Dots", table: false }, { budget: 0 })
      const [onPage, inImage] = [html.match(/<path[^>]*class="ec-dots"[^>]*>/g), Svg.chart(chart, { title: "Dots" }).match(/<path[^>]*stroke-width="6"[^>]*>/g)]
      assert.lengthOf(onPage ?? [], 1)
      assert.lengthOf(inImage ?? [], 1)
      assert.notMatch(`${onPage}${inImage}`, /opacity/)
    }))

  it("are the same with types as in the style sheet", () => {
    const { colors, critical, good, grid, ink: words, quiet: names, surface: ground, warning } = Theme.standard
    const pairs = (all: ReadonlyArray<{ light: string; dark: string }>) => all.map(({ dark, light }) => [light, dark].map(rgbOf))
    assert.deepStrictEqual(pairs([...colors, critical, warning, good, ground, words, names, grid]), [...tones, ...meanings, surface, ink, quiet, colorOf("grid")])
  })

  // How two colours differ for an eye, in OKLab times 100, for usual sight and for the two most common colour blindnesses (Machado, 2009).
  const sights = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
    [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]]
  ]
  const placeOf = (rgb: Rgb, sight: ReadonlyArray<ReadonlyArray<number>>) => {
    const line = rgb.map((each) => (each / 255 <= 0.04045 ? each / 255 / 12.92 : ((each / 255 + 0.055) / 1.055) ** 2.4))
    const [r, g, b] = sight.map((row) => Math.max(0, Math.min(1, row[0]! * line[0]! + row[1]! * line[1]! + row[2]! * line[2]!))) as [number, number, number]
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
  }
  /** The least difference between two tones, in both themes and for all three. */
  const between = (one: ReadonlyArray<Rgb>, other: ReadonlyArray<Rgb>) =>
    Math.min(...[0, 1].flatMap((theme) => sights.map((sight) => {
      const [a, b] = [placeOf(one[theme]!, sight), placeOf(other[theme]!, sight)]
      return 100 * Math.hypot(...a.map((each, i) => each - b[i]!))
    })))
  const apart = (one: number, other: number) => between(tones[one - 1]!, tones[other - 1]!)
  const tonesOf = (...colors: ReadonlyArray<string | undefined>) =>
    Chart.make([1], { x: Chart.number((at) => at), marks: colors.map((color, k) => Chart.line({ name: `m${k}`, y: () => 1, ...(color !== undefined && { color }) })) }).series.map(({ round, tone }) => [tone, round])

  it("are far apart where they stand beside each other", () => {
    for (let tone = 2; tone <= 8; tone++) assert.isAtLeast(apart(tone - 1, tone), 10, `${tone - 1} and ${tone}`)
    assert.deepStrictEqual(tonesOf(...Array.from({ length: 10 }, () => undefined)).slice(-3), [[8, 0], [1, 1], [2, 1]])
  })

  it("that marks get by themselves are not near one that means something, and still far from each other", () => {
    const own = tonesOf(undefined, "critical", undefined, undefined, "warning", undefined, undefined).filter((_, i) => i !== 1 && i !== 4)
    assert.deepStrictEqual(own, [[1, 0], [3, 0], [7, 0], [5, 0], [1, 1]])
    for (const [i, [tone]] of own.slice(0, 4).entries()) {
      if (i > 0) assert.isAtLeast(apart(own[i - 1]![0]!, tone!), 10)
      for (const [k, named] of meanings.entries()) assert.isAtLeast(between(tones[tone! - 1]!, named), 7, `${tone} beside ${["critical", "warning", "good"][k]}`)
    }
    // Red, amber and green are told apart also by who sees no red or no green.
    for (const [one, other] of [[0, 1], [0, 2], [1, 2]] as const) assert.isAtLeast(between(meanings[one]!, meanings[other]!), 9)
    // A colour of your own means nothing here.
    assert.deepStrictEqual(tonesOf("#123456", undefined).map(([tone]) => tone), [1, 2])
  })
})
