import { assert, describe, it } from "@effect/vitest"
import * as data from "../demo/data.ts"
import { Chart, Grid, Shares, Svg } from "../src/index.ts"
import { assertXml } from "./xml.ts"

const x = Chart.number<number>((_, i) => i)

describe("a chart as an image", () => {
  it("has its title, its names, its scales, and its limits, periods and events", () => {
    const image = Svg.chart(data.cpu, { title: "CPU" })
    assertXml(image)
    for (const words of ["CPU", "user", "system", "wait", "Limit 80%", "100%", "23:00"]) assert.include(image, `>${words}</text>`)
    assert.match(image, /<rect [^>]*fill="#e23d3e" fill-opacity="0.1"/)
    assert.match(image, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="720" height="340" viewBox="0 0 720 340"/)
  })

  it("does not take a colour that means something only in a page, or that is no colour", () => {
    const of = (color: string) => Svg.chart(Chart.make([1, 2], { x, marks: [Chart.line({ name: "A", y: (y) => y, color })], rules: [{ name: "R", y: 1, color }] }), { title: "T" })
    assert.include(of("var(--brand)"), `stroke="${Svg.light.tones[0]}"`)
    assert.notInclude(of("url(https://example.com)"), "example")
    assert.include(of("oklch(0.6 0.2 250)"), `stroke="oklch(0.6 0.2 250)"`)
  })

  it("cuts what goes outside a scale that was given, and needs no id for it", () => {
    const image = Svg.chart(Chart.make([1, 500], { x, y: { domain: [0, 10] }, marks: [Chart.line({ name: "A", y: (y) => y })] }), { title: "T" })
    assertXml(image)
    assert.strictEqual(image.match(/<svg /g)!.length, 2)
  })

  it("says when there is nothing", () => {
    const words = (image: string) => {
      assertXml(image)
      return image
    }
    assert.include(words(Svg.chart(Chart.make([], { x, marks: [], words: { empty: "Inget" } }), { title: "T" })), ">Inget</text>")
    words(Svg.pie(Shares.make([], { name: String, value: () => 0 }), { title: "T" }))
    words(Svg.ranking(Shares.make([], { name: String, value: () => 0 }), { title: "T" }))
    assert.include(words(Svg.heatmap(Grid.make([], { row: String, column: String, value: () => 0 }), { title: "T" })), ">No data</text>")
  })

  it("keeps the words of a legend and a long name inside", () => {
    const many = Chart.make([1], { x, marks: Array.from({ length: 12 }, (_, i) => Chart.line({ name: `a name that is long ${i}`, y: (y: number) => y })) })
    const places = [...Svg.chart(many, { title: "T", width: 400 }).matchAll(/<text x="([\d.]+)" y="([\d.]+)">a name/g)].map((each) => [Number(each[1]), Number(each[2])] as const)
    assert.strictEqual(places.length, 12)
    assert.isTrue(places.every(([x]) => x < 400 - 100))
    assert.isAbove(new Set(places.map(([, y]) => y)).size, 3)
    const long = Shares.make(["n".repeat(300)], { name: String, value: () => 1 })
    for (const image of [Svg.pie(long, { title: "T" }), Svg.ranking(long, { title: "T" })]) assert.match(image, />n+…</)
  })

  it("says what happened by name, on as many lines as that needs", () => {
    const chart = Chart.make([0, 1, 2, 3], {
      x,
      marks: [Chart.line({ name: "A", y: (y) => y })],
      periods: [{ name: "Incident 431", from: 1, to: 2, color: "critical" }],
      events: [{ name: "Release 2.14.0", at: 1.05 }, { name: "Release 2.14.1", at: 1.1 }]
    })
    const image = Svg.chart(chart, { title: "T", width: 500 })
    assertXml(image)
    const lines = ["Incident 431", "Release 2.14.0", "Release 2.14.1"].map((name) => new RegExp(`<text x="([\\d.]+)" y="(-[\\d.]+)"[^>]*>${name}<`).exec(image)!.slice(1).map(Number))
    assert.deepStrictEqual(lines.map(([, y]) => y), [-38, -23, -8])
  })

  it("has the values on bars and cells where they fit, unless you say no", () => {
    const bars = (count: number) => Chart.make(Array.from({ length: count }, (_, i) => 1000 + i), { x, marks: [Chart.bar({ name: "A", y: (y) => y })] })
    assert.include(Svg.chart(bars(6), { title: "T" }), ">1,003</text>")
    assert.notInclude(Svg.chart(bars(60), { title: "T" }), ">1,003</text>")
    assert.notInclude(Svg.chart(bars(6), { title: "T", values: false }), ">1,003</text>")
    const grid = Grid.make([1, 12], { row: () => "r", column: (value) => `c${value}`, value: (value) => value })
    for (const [theme, ink] of [["light", Svg.light.ink], ["dark", Svg.dark.surface]] as const) {
      assert.match(Svg.heatmap(grid, { title: "T", theme }), new RegExp(`fill="${ink}">12</text>`))
    }
  })
})
