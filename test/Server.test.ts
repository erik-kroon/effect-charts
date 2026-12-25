import { assert, describe, it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import * as data from "../demo/data.ts"
import { Figure } from "../src/index.ts"

describe("a page from a server", () => {
  // Rendering waits on a real clock.
  it.live("has the whole chart, and no style that a strict policy refuses", () =>
    Effect.gen(function*() {
      for (const chart of [data.cash, data.result, data.flow, data.latency(145)]) {
        const { failures, html } = yield* HtmlServer.renderToHtml(Figure, { chart, label: "A chart" }, { budget: 0 })
        assert.deepStrictEqual(failures, [])
        assert.include(html, 'd="M')
        assert.include(html, 'role="slider"')
        assert.notMatch(html, /style|NaN|undefined/)
      }
    }))
})
