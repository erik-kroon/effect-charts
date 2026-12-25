# effect-charts

Charts for [`effect/ui`](https://effect.website). Fast enough for millions of values, and honest about what it does not know.

> **Early.** Lines, areas, bars, zoom and linked charts work. Histograms, heatmaps, pies and pictures from a server come next:
> see [PLAN.md](PLAN.md). It is not on npm yet. `effect/ui` is itself marked experimental, so an update of Effect may
> break this.

- **One path for each mark.** A million points become a path of about 5,000 corners, as SVG. So it has your CSS, it works on a
  server, and a test can read it.
- **Its state is in the Model.** Reading and zooming with a mouse, a finger or the keys go through `update`, like the rest of your
  app. One cursor over 20 charts takes about a millisecond of work for each move.
- **Made for dashboards.** Charts in a `PlotGroup` are read and zoomed together. Limits, incidents and releases can stand in them.
- **No value is made up.** What nobody knows is a field with slanted lines, and is read out as missing. It is never zero, and no
  line goes across it. The scale has zero unless you say no.
- **Your words.** Each value can have its own text, so an amount of money is shown as you wrote it.
- **For everyone.** Every row can be reached with the keys and heard, and there is a table.
- **No style in the HTML of a server,** so a strict security policy can stay on.
- About 17 KiB with gzip for a finished chart, beside Effect. No other package.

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
| Bytes | `y: { base: 1024 }`, so that the scale says 10 MB and 20 MB, and not 9.5 and 19.1 |
| Charts under each other | Give them the same `domain` of x, and the CSS variable `--chart-gutter`. They then line up |
| Dates | In UTC, or `zone: Zone.make("Europe/Stockholm")`. `"2026-01-01"` is a UTC date, and `"2026-1-1"` is not |
| Rows whose date is wrong | They cannot be drawn. `chart.skipped` counts them |

## Work on it

| Command | What it does |
| --- | --- |
| `npm run check` | Types |
| `npm test` | Rules on random data, the component, and a page from a server |
| `npm run browser` | What only a browser can show: how a line looks, touch, keys, sizes. `BROWSER=webkit` for Safari's engine |
| `npm run breaks` | Plants one mistake at a time. The tests must find each |
| `npm run speed` | The limits for speed and size |
| `npm run demo` | Builds `demo/index.html` |

MIT. Ideas came from [uPlot](https://github.com/leeoniya/uPlot), [Observable Plot](https://github.com/observablehq/plot),
[TanStack Charts](https://github.com/TanStack/charts), [Recharts](https://github.com/recharts/recharts) and
[Maple](https://github.com/MapleTechLabs/maple). No code was copied. [research/](research/) says what came from where.
