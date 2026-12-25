# effect-charts

Charts for [`effect/ui`](https://effect.website). Fast enough for millions of values, and honest about what it does not know.

> **Early.** Every kind of chart below works, and is tested in Chromium, Firefox and WebKit. It is not on npm yet, and nobody has
> tried it with a real phone or a screen reader: see [PLAN.md](PLAN.md). `effect/ui` is itself marked experimental, so an update
> of Effect may break this.

- **One path for each mark.** A million points become a path of about 5,000 corners, as SVG. So it has your CSS, it works on a
  server, and a test can read it.
- **Its state is in the Model.** Reading and zooming with a mouse, a finger or the keys go through `update`, like the rest of your
  app. One cursor over 20 charts takes about a millisecond of work for each move.
- **Made for dashboards.** Charts in a `PlotGroup` are read and zoomed together. Limits, incidents and releases can stand in them.
- **No value is made up.** What nobody knows is a field with slanted lines, and is read out as missing. It is never zero, and no
  line goes across it. The scale has zero unless you say no.
- **Your words.** Each value can have its own text, so an amount of money is shown as you wrote it.
- **For everyone.** Every row can be reached with the keys and heard, and there is a table.
- **No style in the HTML of a server,** so a strict security policy can stay on. In the browser that takes Effect 4.2.2: with 4.2.1, such a
  policy blocks where the box of what is read stands.
- About 18 KiB with gzip for a finished chart, beside Effect. No other package. What you do not import is not there.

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

## A look of your own

`Plot` has the behaviour and no look. You draw, with the parts in `Draw` or with your own elements. `PlotGroup` lets charts be read
and zoomed together. A `Figure` in a group does the same with no more code.

```ts
import { Schema } from "effect"
import { Chart, Draw, Plot, PlotGroup } from "effect-charts"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

const Message = UiSchema.TaggedEnum({ ChosePeriod: { from: Schema.Number, to: Schema.Number }, ChoseAll: {} })

// Two charts with a look of their own. The group reads and zooms them together.
export const Service = Html.component({
  name: "Service",
  props: Schema.Struct({ latency: Chart.ChartSchema, errors: Chart.ChartSchema }),
  model: Schema.Struct({ title: Schema.String }),
  message: Message
}).make({
  init: () => ({ title: "All of it" }),
  update: {
    // An app would load finer rows for the part that was chosen here.
    ChosePeriod: ($, { from, to }) => $.evolve({ title: `${new Date(from).toISOString()} to ${new Date(to).toISOString()}` }),
    ChoseAll: ($) => $.evolve({ title: "All of it" })
  },
  view: (h, { title }) =>
    PlotGroup(h, {
      props: { zoom: true },
      onEmit: {
        Read: () => undefined,
        Zoomed: ({ window }) => (window === null ? Message.ChoseAll() : Message.ChosePeriod(window))
      },
      view: () =>
        h.div.children(
          h.h2(title),
          ([["Latency", h.props.latency], ["Errors", h.props.errors]] as const).map(([label, chart]) =>
            Plot(h, {
              key: label,
              props: { chart, label },
              view: (plot) =>
                h.section.children(
                  h.h3(label),
                  // What is read stands beside the name here, and not in a box over the chart.
                  h.p.attr("aria-hidden", "true").children(
                    plot.reading === undefined ? "" : plot.reading.items.map(({ name, text }) => `${name} ${text}`).join(" · ")
                  ),
                  // The area is as large as the plot. Give it a height in your CSS.
                  plot.area(h.div.class("my-plot")).children(
                    h.svg.attrs({ width: "100%", height: "100%", "aria-hidden": "true" }).children(
                      // `h.lazy` draws the marks again only when the chart, its size or what is in view changes.
                      h.lazy(Draw.marks, plot.scene),
                      plot.reading !== undefined && Draw.cursor(h, plot.reading),
                      plot.marked !== undefined && Draw.marked(h, plot.marked)
                    )
                  )
                )
            })
          )
        )
    })
})
```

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
| Lines, areas, bars, in stacks too | `Chart.line`, `Chart.area`, `Chart.bar` in a `Figure` | |
| Charts that are read and zoomed together | `PlotGroup` | 0.3 |
| Dots | `Dots.dot`, a mark like the others. The pointer reads the nearest one | 0.4 |
| A histogram | `Bins.of(values)`, then bars with `Chart.number((bin) => bin.from, { to: (bin) => bin.to })` | 0.2 |
| Named amounts, the largest first | `Ranking` with `Shares.make`. It is a table with bars in it | 0.8 |
| Parts of a whole | `Pie` with `Shares.make`. `hole: true` makes it a ring | 2.0 |
| Values in rows and columns | `Heatmap` with `Grid.make` | 2.2 |
| A small chart beside a number | `Spark` | 0.1 |
| Bytes, money, percent, how long something took | `y: Format.y(Format.bytes("en"))` | 0.5 |
| A scale of tens, a time zone | `Log.log`, `Zone.make` | 0.4, 0.5 |
| Charts from JSON | `Spec.decode`. `Spec.Spec` is a Schema that says what each field means, so it can tell a language model what to write | 6.4 |
| Images | `Svg.of`, or `Svg.chart`, `Svg.pie`, `Svg.ranking`, `Svg.heatmap` | 3.7 |

[demo/kinds.ts](demo/kinds.ts) has 22 working examples, one for each kind of chart that a real dashboard draws. `npm run demo` shows
them.

## Good to know

| You have | Do this |
| --- | --- |
| A value that nobody knows | Give `null`. For a row that a mark has nothing to do with, give `undefined` |
| Rows that may not come at all | Say how often they come: `Chart.time(at, { every: "day" })`. Without it, a line goes straight past a day with no row |
| A forecast, or a month that has not ended | `estimate: { name, when }`. It gets dashes, a name in the legend, and is read out with that name |
| Columns of numbers | Give a `Float64Array` in place of a function. It is used as it is, so do not write in it afterwards |
| Live data | Make a new chart for each new column. `column.subarray(0, n)` of a longer array costs no copy |
| Charts that belong together | Put them in a `PlotGroup`. With `zoom: true`, a drag, a pinch or + and - choose a part of x in all of them |
| A limit, an incident, a release | `rules`, `periods` and `events` of `Chart.make` |
| Values from 1 to a million | `y: { scale: Log.log }`. Zero has no place there: it is read out, and not drawn |
| Things that are counted | `y: { step: 1 }`, or the scale may show half a request |
| A line that never comes near zero | `y: { zero: false }`. Bars and areas always have zero |
| A chart that is not 640 by 240 pixels | Give its `size`, so that a page from a server has the right labels before it comes alive |
| Bytes | `Format.bytes`, or `y: { base: 1024 }` with a `format` of your own. The scale then says 10 MB and 20 MB, and not 9.5 and 19.1 |
| Forecasts for many marks | Give them the same name. It stands once in the legend, and is read with the name of its mark |
| A colour from a person or a model | `Spec` takes only plain colours, so a colour cannot load anything. In `Chart.make` a colour is used as you give it |
| An image for a program that knows no fonts | Give `font`. The room for words is measured for Arial and the system fonts |
| Charts under each other | Give them the same `domain` of x, and the CSS variable `--chart-gutter`. They then line up |
| Dates | In UTC, or `zone: Zone.make("Europe/Stockholm")`. `"2026-01-01"` is a UTC date, and `"2026-1-1"` is not |
| Rows whose date is wrong | They cannot be drawn. `chart.skipped` counts them |

## Work on it

| Command | What it does |
| --- | --- |
| `npm run check` | Types |
| `npm test` | Rules on random data, the component, and a page from a server |
| `npm run browser` | What only a browser can show: how a line looks, touch, keys, sizes. `BROWSER=webkit` for Safari's engine, `SLOW=8` for a slow computer |
| `npm run breaks` | Plants one mistake at a time. The tests must find each. `npm run breaks -- 1/2` runs the first half |
| `npm run speed` | The limits for speed and size |
| `npm run demo` | Builds `demo/index.html` |

MIT. Ideas came from [uPlot](https://github.com/leeoniya/uPlot), [Observable Plot](https://github.com/observablehq/plot),
[TanStack Charts](https://github.com/TanStack/charts), [Recharts](https://github.com/recharts/recharts) and
[Maple](https://github.com/MapleTechLabs/maple). No code was copied. [research/](research/) says what came from where.
