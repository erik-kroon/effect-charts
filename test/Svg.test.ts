import { assert, describe, it } from "@effect/vitest"
import * as data from "../demo/data.ts"
import { Chart, Grid, Notes, Shares, Svg, Theme } from "../src/index.ts"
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
    const of = (color: string) => Svg.chart(Chart.make([1, 2], { x, marks: [Chart.line({ name: "A", y: (y) => y, color })], notes: Notes.make({ rules: [{ name: "R", y: 1, color }] }) }), { title: "T" })
    assert.include(of("var(--brand)"), `stroke="${Theme.standard.colors[0]!.light}"`)
    assert.notInclude(of("url(https://example.com)"), "example")
    // Not every reader of SVG knows this one, so it is a number that all of them do.
    assert.include(of("oklch(0.6 0.15 250)"), `stroke="#2784d5"`)
    assert.include(of("tomato"), `stroke="tomato"`)
    // Half of black on white.
    for (const clear of ["#00000080", "rgb(0 0 0 / 50%)", "rgba(0, 0, 0, 0.5)"]) assert.match(of(clear), /stroke="#(7f7f7f|808080)"/, clear)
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
      notes: Notes.make({
        periods: [{ name: "Incident 431", from: 1, to: 2, color: "critical" }],
        events: [{ name: "Release 2.14.0", at: 1.05 }, { name: "Release 2.14.1", at: 1.1 }]
      })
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
    for (const scheme of ["light", "dark"] as const) assert.match(Svg.heatmap(grid, { title: "T", scheme }), /fill="#000000">12<\/text>/)
  })
})

describe("the values of bars in an image", () => {
  it("have room over the highest bar and under the lowest one, and are not on the names under the plot", () => {
    const chart = Chart.make([120, -80, 45, -100], { x: Chart.category((_, i) => `Q${i + 1}`), marks: [Chart.bar({ name: "A", y: (y) => y })] })
    const image = Svg.chart(chart, { title: "T" })
    const yOf = (words: string) => Number(new RegExp(`y="([\\d.-]+)"[^>]*>${words}</text>`).exec(image)![1])
    assert.isAtLeast(yOf("Q4") - yOf("-100"), 13)
    assert.isAtLeast(yOf("120"), -4)
  })
})

describe("the words of an image", () => {
  const partsOf = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  const lightnessOf = (parts: ReadonlyArray<number>) => {
    const [red, green, blue] = parts.map((part) => (part / 255 <= 0.03928 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4))
    return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
  }
  const contrastOf = (one: ReadonlyArray<number>, other: ReadonlyArray<number>) => {
    const [low, high] = [lightnessOf(one), lightnessOf(other)].sort((a, b) => a - b)
    return (high! + 0.05) / (low! + 0.05)
  }

  it("can be read on every colour of a heatmap, on white and on black", () => {
    const values = [...Array.from({ length: 12 }, (_, i) => i + 1), ...Array.from({ length: 12 }, (_, i) => -i - 1)]
    const grid = Grid.make(values, { column: (value) => String(value), row: () => "A", value: (value) => value })
    for (const scheme of ["light", "dark"] as const) {
      const surface = Theme.standard.surface[scheme]
      const image = Svg.heatmap(grid, { title: "Steps", scheme, width: 1400 })
      for (const value of values) {
        const step = grid.stepOf(value)
        const words = new RegExp(`<text[^>]* fill="(#[0-9a-f]{6})">${value}</text>`).exec(image)![1]!
        const [tone, strength, ground] = [partsOf(Theme.standard.colors[step < 0 ? 1 : 0]![scheme]), Number(Grid.strengthOf(step)), partsOf(surface)]
        const under = tone.map((part, i) => part * strength + ground[i]! * (1 - strength))
        assert.isAtLeast(contrastOf(partsOf(words), under), 4.5, `${value} on ${surface}`)
      }
    }
  })

  it("have a colour that can be read, also the names of what happened", () => {
    const chart = Chart.make([1, 2, 3], {
      x: Chart.number((at) => at),
      marks: [Chart.line({ name: "A", y: (at) => at }), Chart.line({ name: "B", y: (at) => at })],
      notes: Notes.make({
        periods: [{ name: "Incident", from: 1, to: 2, color: "critical" }],
        events: [{ name: "Release", at: 2, color: "warning" }]
      })
    })
    for (const scheme of ["light", "dark"] as const) {
      const { quiet, surface } = Theme.standard
      const image = Svg.chart(chart, { title: "T", scheme })
      assert.isTrue(image.includes(">Incident</text>") && image.includes(">Release</text>"))
      const fills = [quiet[scheme], ...[...image.matchAll(/<text[^>]* fill="(#[0-9a-f]{6})"/g)].map((each) => each[1]!)]
      for (const fill of fills) assert.isAtLeast(contrastOf(partsOf(fill), partsOf(surface[scheme])), 4.5, fill)
    }
  })

  it("name what happened over a heatmap too", () => {
    const cells = [0, 1, 2].map((i) => ({ at: i * 3_600_000, i }))
    const grid = Grid.make(cells, { column: Chart.time(({ at }) => at), row: () => "A", value: ({ i }) => i, notes: Notes.make({ periods: [{ name: "Incident", from: 0, to: 3_600_000 }], events: [{ name: "Release", at: 7_200_000 }] }) })
    const image = Svg.heatmap(grid, { title: "T" })
    assert.isTrue(image.includes(">Incident</text>") && image.includes(">Release</text>"))
  })

  it("are left out of a heatmap with very many cells, before any of them is written", () => {
    let written = 0
    const cells = Array.from({ length: 300 * 300 }, (_, i) => i)
    const grid = Grid.make(cells, { column: (i) => String(i % 300), row: (i) => String(Math.floor(i / 300)), value: (i) => i, format: (value) => (written++, String(value)) })
    Svg.heatmap(grid, { title: "T" })
    assert.isBelow(written, 100)
    // Few columns have room for words, and so many rows do not.
    const tall = Grid.make(Array.from({ length: 4000 }, (_, i) => i), { column: (i) => String(i % 2), row: (i) => String(Math.floor(i / 2)), value: (i) => i, format: (value) => (written++, String(value)) })
    written = 0
    Svg.heatmap(tall, { title: "T" })
    assert.isBelow(written, 100)
  })
})
