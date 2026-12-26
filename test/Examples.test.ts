import { assert, it, layer } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { existsSync, readFileSync } from "node:fs"
import { Dashboard } from "../examples/dashboard.ts"
import { Overview } from "../examples/on-demand.ts"
import { Sales } from "../examples/own-look.ts"
import * as library from "../src/index.ts"
import { hear } from "./follow.ts"
import { Chart, Followed } from "../src/index.ts"

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8")

// `npm run check` compiles the examples, so what the documents show compiles too.
it("the documents show the examples as they are", () => {
  for (const file of ["finished", "start", "from-json"]) assert.include(read("README.md"), read(`examples/${file}.ts`))
  for (const file of ["own-look", "dashboard", "looks", "parts", "other-kinds", "on-demand"]) assert.include(read("docs/guide.md"), read(`examples/${file}.ts`))
  // The short ones too, but for `export`, `return` and how far they stand from the edge.
  const plain = (text: string) => text.replace(/\b(export|return) /g, "").replace(/\s+/g, " ")
  const all = plain(["finished", "start", "own-look", "from-json", "dashboard", "looks", "parts", "other-kinds", "on-demand", "pieces"].map((file) => read(`examples/${file}.ts`)).join("\n"))
  for (const [, code] of (read("README.md") + read("docs/guide.md") + read("skills/effect-charts/SKILL.md")).matchAll(/```ts\n([\s\S]*?)```/g)) {
    for (const part of code!.split("\n\n")) assert.include(all, plain(part).trim())
  }
})

it("the documents name only what is there", () => {
  const files = ["README.md", "docs/guide.md", "skills/effect-charts/SKILL.md", "llms.txt"]
  for (const file of files) {
    for (const [, name, member] of read(file).matchAll(/\b(Bins|Chart|Dots|Draw|Format|Grid|Log|Paint|Scene|Shares|Spec|Svg|Theme|Zone)\.([a-zA-Z]+)/g)) {
      if (member === "ts") continue
      const isValue = member! in (library as unknown as Record<string, object>)[name!]!
      assert.isTrue(isValue || new RegExp(`export (interface|type|class) ${member}\\b`).test(read(`src/${name}.ts`)), `${file} speaks of ${name}.${member}`)
    }
    // A link to a file goes to one.
    for (const [, to] of read(file).matchAll(/\]\((?!http|#)([^)#]+)/g)) assert.isTrue(existsSync(new URL(to!, new URL(`../${file}`, import.meta.url))), `${file} links to ${to}`)
  }
})

layer(TestHost.layer(), { buildPerTest: true })("the examples", (it) => {
  it.effect("a dashboard loads finer rows for the part that was chosen, and can still show the whole day", () =>
    Effect.gen(function*() {
      const asked: Array<ReadonlyArray<number>> = []
      const loadRows = (from: number, to: number, every: number) =>
        Effect.sync(() => {
          asked.push([from, to, every])
          return Array.from({ length: 5 }, (_, i) => ({ at: from + (i * (to - from)) / 4, p95: 100 + i, errors: i }))
        })
      Object.assign(globalThis, { loadRows })
      const day = { from: Date.UTC(2026, 11, 24), to: Date.UTC(2026, 11, 25) }
      const latency = HtmlLocator.role("slider", { name: "Latency" })
      const play = yield* HtmlPlay.make(Dashboard, { day, period: null })
      yield* play.expect(latency).toExist()
      yield* hear(play, Followed.Dragged({ from: 0.25, to: 0.5 }), latency)
      yield* hear(play, Followed.Dropped(), latency)
      const window = { from: Date.UTC(2026, 11, 24, 6), to: Date.UTC(2026, 11, 24, 12) }
      assert.deepStrictEqual(asked, [[day.from, day.to, 144_000], [window.from, window.to, 36_000]])
      assert.deepStrictEqual(play.root.emitted, [{ _tag: "ChosePeriod", window }])
    }))

  it.effect("a look of your own reads a row and adds it up", () =>
    Effect.gen(function*() {
      const sales = Chart.make([[3, 4], [5, 6]] as const, { x: Chart.category((_, i) => `Day ${i + 1}`), marks: ["North", "South"].map((name, k) => Chart.bar<readonly [number, number]>({ name, y: (row) => row[k]! })) })
      const play = yield* HtmlPlay.make(Sales, { sales })
      yield* hear(play, Followed.Moved({ across: 0.9, down: 0.5 }))
      yield* play.expect(HtmlLocator.role("slider", { name: "Sales by shop" })).toHaveAttribute("aria-valuetext", "Day 2, North: 5, South: 6")
      yield* play.expect(Locator.tag("p")).toHaveText("Day 2: North 5, South 6. Together 11")
    }))
})

it.live("a page whose charts are loaded on demand does not wait for them on a server", () =>
  Effect.gen(function*() {
    Object.assign(globalThis, { loadRows: () => Effect.succeed([]) })
    const { html } = yield* HtmlServer.renderToHtml(Overview, { day: { from: Date.UTC(2026, 11, 24), to: Date.UTC(2026, 11, 25) } })
    assert.isTrue(html.includes("The last day") && html.includes("<p>Loading</p>") && !html.includes("Loading the charts"), html.slice(0, 400))
  }))
