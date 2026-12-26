import { Schema } from "effect"
import { Component } from "effect/ui"
import { Html } from "effect/ui/html"

// The dashboard and this library are in a file of their own, which the browser fetches when a page shows it. The page itself carries neither. On a
// server it is there at once, and what the server has drawn stays until the file has come.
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
