import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { kinds, scattered } from "../../demo/kinds.ts"
import { view } from "../../examples/from-json.ts"

export const drawings = [scattered, ...kinds.map(({ drawing }) => drawing)]

/** Every kind of chart under each other, or only one of them. */
export const Kinds = Html.component({ name: "Kinds", props: Schema.Struct({ only: Schema.NullOr(Schema.String) }), model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { only } = h.props
    return h.div.children(drawings.filter(({ title }) => only === null || title === only).map((drawing) => h.section.key(drawing.title).children(view(h, drawing))))
  }
})
