import { Effect } from "effect"
import type { Html } from "effect/ui/html"
import { Figure, Heatmap, Pie, Ranking, Spec, Svg } from "effect-charts"

// Text from a server, or from a language model that was given the schema `Spec.Spec`.
const text = `{
  "type": "chart",
  "title": "Response time",
  "x": { "field": "at", "kind": "time", "every": "hour" },
  "y": { "format": "milliseconds" },
  "marks": [{ "kind": "line", "field": "p95" }],
  "rules": [{ "name": "Goal", "y": 200 }],
  "rows": [
    { "at": "2026-12-01T10:00", "p95": 118 },
    { "at": "2026-12-01T11:00", "p95": 164 },
    { "at": "2026-12-01T12:00", "p95": 141 }
  ]
}`

/** Fails with a `SpecError` that says each mistake once, and where: `marks[0].field: No row has a field "p96". The first one has at, p95`. */
export const drawing = Spec.decode(JSON.parse(text))

/** In a page. */
export const view = <M>(h: Html.H<M>, drawing: Spec.Drawing) => {
  const label = drawing.title
  switch (drawing.type) {
    case "chart":
      return Figure(h, { key: label, props: { chart: drawing.chart, label } })
    case "heatmap":
      return Heatmap(h, { key: label, props: { grid: drawing.grid, label } })
    case "pie":
      return Pie(h, { key: label, props: { shares: drawing.shares, label, hole: drawing.hole } })
    case "ranking":
      return Ranking(h, drawing.shares, label)
  }
}

/** On a server, for a chat or a letter. */
export const image = Effect.map(drawing, (drawing) => Svg.of(drawing, { scheme: "dark", width: 640 }))
