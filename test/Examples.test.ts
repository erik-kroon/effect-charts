import { assert, it, layer } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { readFileSync } from "node:fs"
import { Dashboard } from "../examples/dashboard.ts"
import { Sales } from "../examples/own-look.ts"
import { Chart, Follow, Followed } from "../src/index.ts"

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8")

// `npm run check` compiles the examples, so what the documents show compiles too.
it("the documents show the examples as they are", () => {
  for (const file of ["finished", "from-json"]) assert.include(read("README.md"), read(`examples/${file}.ts`))
  for (const file of ["own-look", "dashboard"]) assert.include(read("docs/guide.md"), read(`examples/${file}.ts`))
  // The short ones too, but for `export`, `return` and how far they stand from the edge.
  const plain = (text: string) => text.replace(/\b(export|return) /g, "").replace(/\s+/g, " ")
  const all = plain(["finished", "own-look", "from-json", "dashboard", "pieces"].map((file) => read(`examples/${file}.ts`)).join("\n"))
  for (const [, code] of read("docs/guide.md").matchAll(/```ts\n([\s\S]*?)```/g)) {
    for (const part of code!.split("\n\n")) assert.include(all, plain(part).trim())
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
      yield* play.mounted(latency, Follow, Followed.Dragged({ from: 0.25, to: 0.5 }))
      yield* play.mounted(latency, Follow, Followed.Dropped())
      const window = { from: Date.UTC(2026, 11, 24, 6), to: Date.UTC(2026, 11, 24, 12) }
      assert.deepStrictEqual(asked, [[day.from, day.to, 144_000], [window.from, window.to, 36_000]])
      assert.deepStrictEqual(play.root.emitted, [{ _tag: "ChosePeriod", window }])
    }))

  it.effect("a look of your own reads a row and adds it up", () =>
    Effect.gen(function*() {
      const sales = Chart.make([[3, 4], [5, 6]] as const, { x: Chart.category((_, i) => `Day ${i + 1}`), marks: ["North", "South"].map((name, k) => Chart.bar<readonly [number, number]>({ name, y: (row) => row[k]! })) })
      const play = yield* HtmlPlay.make(Sales, { sales })
      yield* play.mounted(Follow, Followed.Moved({ across: 0.9, down: 0.5 }))
      yield* play.expect(HtmlLocator.role("slider", { name: "Sales by shop" })).toHaveAttribute("aria-valuetext", "Day 2, North: 5, South: 6")
      yield* play.expect(Locator.tag("p")).toHaveText("Day 2: North 5, South 6. Together 11")
    }))
})
