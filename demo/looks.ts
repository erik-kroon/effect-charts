import { Effect, Layer, Schema } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { Chart, Figure, Format, Notes, Theme } from "../src/index.ts"

// The same two charts in some looks. `node demo/looks.mjs` makes the picture of them that the guide has.

const lines = Chart.make(Array.from({ length: 90 }, (_, i) => i), {
  x: Chart.time((i) => Date.UTC(2026, 8, 1 + i), { every: "day" }),
  y: { format: Format.short("en") },
  marks: [
    Chart.area({ name: "Requests", y: (i) => 5200 + 1400 * Math.sin(i / 9) + 260 * Math.sin(i * 1.7) }),
    Chart.line({ name: "Last quarter", dash: true, y: (i) => 4300 + 900 * Math.sin(i / 8 + 1) })
  ],
  notes: Notes.make({
    rules: [{ name: "Limit", y: 7000, color: "critical" }],
    events: [{ name: "Release 42", at: Date.UTC(2026, 9, 12) }]
  })
})

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const bars = Chart.make(months, {
  x: Chart.category((month) => month),
  marks: [
    Chart.bar({ name: "North", stack: "all", y: (_, i) => Math.round(40 + 12 * Math.sin(i / 2) + 3 * i) }),
    Chart.bar({ name: "South", stack: "all", y: (_, i) => Math.round(30 + 9 * Math.cos(i / 2) + 2 * i) }),
    Chart.bar({ name: "West", stack: "all", y: (_, i) => 18 + ((i * 7) % 11) })
  ]
})
const wide = Chart.make(months, { x: Chart.category((month) => month), marks: [Chart.bar({ name: "North", width: 60, radius: 0, y: (_, i) => Math.round(40 + 12 * Math.sin(i / 2) + 3 * i) })] })

const violet = Theme.make({ colors: ["#5b21b6"], radius: 2, stroke: 2.5 })
const forest = Theme.make({ colors: ["#14532d", "#d97706"], surface: { light: "#faf7f0", dark: "#10201a" }, area: 0.25 })
const looks: ReadonlyArray<readonly [name: string, code: string, theme: Theme.Theme, isDark: boolean]> = [
  ["usual", "The usual one", {}, false],
  ["usual", "color-scheme: dark", {}, true],
  ["violet", `Theme.make({ colors: ["#5b21b6"], stroke: 2.5 })`, violet, false],
  ["violet", "The same in the dark", violet, true],
  ["forest", `Theme.make({ colors: ["#14532d", "#d97706"], surface, area: 0.25 })`, forest, false],
  ["forest", "The same in the dark", forest, true],
  ["shadcn", "The variables of shadcn/ui, as they are", {}, false],
  ["bare", ".ec-grid, .ec-y { display: none }, and bars of 60 pixels", { stroke: 3, area: 0 }, false]
]

const Looks = Html.component({ name: "Looks", model: Schema.Null, message: Schema.Never }).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.main.children(looks.map(([name, code, theme, isDark], i) =>
      h.section.key(String(i)).class(`look ${name} ${isDark ? "dark" : ""}`).style(Theme.variables(theme)).children(
        h.h2(code),
        ...[lines, name === "bare" ? wide : bars].map((chart, k) => Figure(h, { key: `${i} ${k}`, props: { chart, label: `${code} ${k}`, table: false } }))
      )
    ))
})

void Effect.runFork(Layer.launch(BrowserHost.mount(Looks, {}, document.getElementById("app")!)))
