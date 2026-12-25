# effect-charts

Charts for [`effect/ui`](https://effect.website). Fast enough for millions of values, and honest about what it does not know.

> **Early.** Every kind of chart below works, and is tested in Chromium, Firefox and WebKit. It is not on npm yet, and nobody has
> tried it with a real phone or a screen reader: see [PLAN.md](PLAN.md). `effect/ui` is itself marked experimental, so an update
> of Effect may break this.

- **One path for each mark.** A million points become a path of about 5,000 corners, as SVG. So it has your CSS, it works on a
  server, and a test can read it.
- **Its state is in the Model.** Reading and zooming with a mouse, a finger or the keys go through `update`, like the rest of your
  app. One cursor on a page of 20 charts takes about a millisecond of work for each move.
- **Made for dashboards.** Charts in a `PlotGroup` are read and zoomed together. Limits, incidents and releases can stand in them.
- **No value is made up.** What nobody knows is a field with slanted lines, and is read out as missing. It is never zero, and no
  line goes across it. A zero has no ink. The scale has zero unless you say no.
- **Your words.** Each value can have its own text, so an amount of money is shown as you wrote it.
- **For everyone.** Every row can be reached with the keys and heard, and there is a table.
- **No style in the HTML of a server,** and none in the page that a strict security policy refuses.
- About 23 KiB with gzip for a finished chart of lines, beside Effect, and 25 with every kind of mark. No other package. What you do not import
  is not there.

## A finished chart

```ts
import { Schema } from "effect"
import { Chart, Figure } from "effect-charts"
import { Html } from "effect/ui/html"

interface Month {
  readonly start: Date
  readonly cash: number | null
  readonly isForecast: boolean
}

// Make the chart when the data comes, and keep it. It is compared by reference, however many rows it has.
export const cashOf = (months: ReadonlyArray<Month>) =>
  Chart.make(months, {
    x: Chart.time((month) => month.start, { every: "month" }),
    marks: [
      Chart.area({
        name: "Cash",
        y: (month) => month.cash,
        estimate: { name: "Forecast", when: (month) => month.isForecast }
      })
    ]
  })

export const CashPage = Html.component({
  name: "CashPage",
  props: Schema.Struct({ cash: Chart.ChartSchema }),
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.main.children(h.h2("Cash"), Figure(h, { props: { chart: h.props.cash, label: "Cash per month" } }))
})
```

Import the look once, in your CSS: `@import "effect-charts/charts.css";`. Its colours, its height and more are CSS variables,
listed at the top of [charts.css](src/charts.css).

Give it `zoom: true`, and a person can zoom with a drag, two fingers or the keys. Put charts in a `PlotGroup`, and they are read and zoomed
together. **[The guide](docs/guide.md)** has the rest: live data, finer data after a zoom, your own tooltip, languages, and more.

## A chart as JSON, and as an image

`Spec` reads a chart that has no functions in it, so it can come from a server or a language model. `Svg` makes an image as text,
with no page around it. Both work in a worker. For a language model, `Schema.toJsonSchemaDocument(Spec.Spec, { onExcessProperty: "error" })`
says what to write.

```ts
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

/** Fails with a `SchemaError`, or with a `SpecError` that says where: `marks[0].field: No row has a field "p96"`. */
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
export const image = Effect.map(drawing, (drawing) => Svg.of(drawing, { theme: "dark", width: 640 }))
```

## What there is

| You want | Use | KiB more |
| --- | --- | --- |
| Lines, areas, ranges and bars, in stacks too | `Chart.line`, `Chart.area`, `Chart.band`, `Chart.bar` in a `Figure` | |
| Charts that are read and zoomed together | `PlotGroup` | 0.3 |
| Dots | `Dots.dot`, a mark like the others. The pointer reads the nearest one | 0.4 |
| A histogram | `Bins.of(values)`, then bars with `Chart.number((bin) => bin.from, { to: (bin) => bin.to })` | 0.2 |
| Named amounts, the largest first | `Ranking` with `Shares.make`. It is a table with bars in it, and its rows can be pressed | 1.0 |
| Parts of a whole | `Pie` with `Shares.make`. `hole: true` makes it a ring | 2.2 |
| Values in rows and columns, over time too | `Heatmap` with `Grid.make` | 2.8 |
| A small chart beside a number | `Spark` | 0.1 |
| Bytes, money, percent, how long something took | `y: { format: Format.bytes("en") }` | 0.5 |
| A scale of tens, a time zone | `Log.log`, `Zone.make` | 0.4, 0.5 |
| Charts from JSON | `Spec.decode`. `Spec.Spec` is a Schema that says what each field means, so it can tell a language model what to write | 8.0 |
| Images | `Svg.of`, or `Svg.chart`, `Svg.pie`, `Svg.ranking`, `Svg.heatmap` | 5.0 |

[demo/kinds.ts](demo/kinds.ts) has 27 working examples, among them one for each kind of chart that a real dashboard draws. `npm run demo` shows
them.

## Work on it

| Command | What it does |
| --- | --- |
| `npm run check` | Types |
| `npm test` | Rules on random data, the component, and a page from a server |
| `npm run browser` | What only a browser can show: how a line looks, touch, keys, sizes. `BROWSER=webkit` for Safari's engine, `SLOW=8` for a slow computer, `WIDE=1` for the wide letters that Linux has |
| `npm run breaks` | Plants one mistake at a time. The tests must find each. `npm run breaks -- 1/2` runs the first half |
| `npm run speed` | The limits for speed and size |
| `npm run demo` | Builds `demo/index.html` |

MIT. Ideas came from [uPlot](https://github.com/leeoniya/uPlot), [Observable Plot](https://github.com/observablehq/plot),
[TanStack Charts](https://github.com/TanStack/charts), [Recharts](https://github.com/recharts/recharts) and
[Maple](https://github.com/MapleTechLabs/maple). No code was copied. [research/](research/) says what came from where.
