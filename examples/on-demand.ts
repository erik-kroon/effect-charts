import { Schema } from "effect"
import { Component } from "effect/ui"
import { Html } from "effect/ui/html"

// The dashboard and this library are in a file of their own, which the browser fetches when a page shows it. The page itself carries neither. A
// server puts all of the charts in the page, and they stay as they are until the file is there.
const Dashboard = Component.lazy("Dashboard", () => import("./dashboard.ts").then(({ Dashboard }) => Dashboard))

const Period = Schema.Struct({ from: Schema.Number, to: Schema.Number })

export const Overview = Html.component({
  name: "Overview",
  props: Schema.Struct({ day: Period }),
  model: Schema.NullOr(Period),
  message: Schema.Struct({ window: Schema.NullOr(Period) })
}).make({
  init: () => null,
  update: (_, { window }) => window,
  view: (h, period) =>
    h.main.children(
      h.h1("The last day"),
      Dashboard(h, { props: { day: h.props.day, period }, onEmit: ({ window }) => ({ window }), fallback: () => h.p.children("Loading the charts") })
    )
})
