import { assert, describe, it } from "@effect/vitest"
import { readFileSync } from "node:fs"
import { Svg } from "../src/index.ts"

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
const opacityOf = (selector: string, property: string) => Number(new RegExp(`\\n  \\${selector} \\{[^}]*${property}: ([\\d.]+)`).exec(css)![1])

const tones = [1, 2, 3, 4, 5, 6, 7, 8].map((tone) => colorOf(String(tone)))
const [surface, quiet, ink] = [colorOf("surface"), colorOf("quiet"), colorOf("ink")]

describe("the colours", () => {
  for (const [theme, name] of [[0, "light"], [1, "dark"]] as const) {
    it(`can be seen in ${name}: 3 to 1 for what is drawn, and 4.5 to 1 for words`, () => {
      const ground = surface[theme]!
      for (const [i, tone] of tones.entries()) {
        assert.isAtLeast(contrast(tone[theme]!, ground), 3, `tone ${i + 1}`)
        assert.isAtLeast(contrast(over(tone[theme]!, opacityOf(".ec-dots", "stroke-opacity"), ground), ground), 3, `dots of tone ${i + 1}`)
      }
      assert.isAtLeast(contrast(over(quiet[theme]!, opacityOf(".ec-hatching", "stroke-opacity"), ground), ground), 3, "what is missing")
      for (const words of [quiet, ink]) assert.isAtLeast(contrast(words[theme]!, ground), 4.5)
    })
  }

  it("are the same in an image", () => {
    for (const [theme, colors] of [[0, Svg.light], [1, Svg.dark]] as const) {
      assert.deepStrictEqual([colors.surface, colors.ink, colors.quiet, ...colors.tones].map(rgbOf), [surface, ink, quiet, ...tones].map((each) => each[theme]!))
    }
  })
})
