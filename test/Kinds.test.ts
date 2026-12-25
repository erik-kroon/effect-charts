import { assert, describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html, HtmlServer } from "effect/ui/html"
import { kinds, scattered } from "../demo/kinds.ts"
import { view } from "../examples/from-json.ts"
import { Svg } from "../src/index.ts"
import { assertXml } from "./xml.ts"

const all = [...kinds, { kind: "dots", drawing: scattered }]

const One = Html.component({ name: "One", props: Schema.Struct({ at: Schema.Number }), model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => view(h, all[h.props.at]!.drawing)
})

describe("each kind of chart", () => {
  it.live("comes whole from a server, with no style that a strict policy refuses", () =>
    Effect.forEach(all, ({ kind }, at) =>
      Effect.gen(function*() {
        const { failures, html } = yield* HtmlServer.renderToHtml(One, { at }, { budget: 0 })
        assert.deepStrictEqual(failures, [], kind)
        assert.isAbove(html.length, 1000, kind)
        assert.notMatch(html, /style|NaN|undefined|Infinity/, kind)
      })))

  it("is an image too, in light and in dark", () => {
    for (const { drawing, kind } of all) {
      for (const scheme of ["light", "dark"] as const) {
        const image = Svg.of(drawing, { scheme })
        assertXml(image)
        assert.notMatch(image, /NaN|undefined|Infinity|currentColor|var\(|style=| id=/, kind)
        assert.include(image, `<title>${drawing.title}</title>`)
      }
    }
  })
})
