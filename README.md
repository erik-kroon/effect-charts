# effect-charts

Charts for [`effect/ui`](https://effect.website). Fast enough for millions of values, and honest about what it does not know.

> **Early.** Every kind of chart below works, and is tested in Chromium, Firefox and WebKit. It is not on npm yet, and nobody has
> tried it with a real phone or a screen reader: see [PLAN.md](PLAN.md). `effect/ui` is itself marked experimental, so an update
> of Effect may break this.

- **One path for each mark.** A million points become an SVG path with about eight corners for each pixel of width, and look the same. So it
  has your CSS, it works on a server, and a test can read it.
- **Every part is yours.** The names, the scales, the lines, the marks, the cursor, the box and the table: leave one out, or give a function that
  draws it. The keys, the zoom and the words for a screen reader stay. Colours come from a theme, CSS variables or any class.
- **Its state is in the Model.** Reading and zooming with a mouse, a finger or the keys go through `update`, like the rest of your
  app. One cursor on a page of 20 charts takes about a millisecond of work for each move.
- **Made for dashboards.** Charts in a `PlotGroup` are read and zoomed together. Limits, incidents and releases can stand in them.
- **No value is made up.** What nobody knows is a field with slanted lines, and is read out as missing. It is never zero, and no
  line goes across it. A zero has no ink. The scale has zero unless you say no.
- **Your words.** Each value can have its own text, so an amount of money is shown as you wrote it.
- **For everyone.** The keys go from row to row, and each is heard. With more rows than pixels they go in larger steps until you zoom in. There
  is a table too.
- **No style in the HTML of a server,** and none in the page that a strict security policy refuses.
- **For agents too.** The package has [a skill](skills/effect-charts/SKILL.md) that says which piece to use and what others got wrong. A new agent made five charts from
  these documents alone: all five compiled at the first run, and two were wholly right at the first look. On five tasks that the documents were tuned on, it was four.
- 23 KiB with gzip for a finished chart of lines as Vite builds it, and 25 with every kind of mark. Zooming is 1.6 more, and limits with events 2.0. An app
  carries what it imports: a small one gets 24 KiB heavier with a chart of lines, 31 with a whole dashboard, or 2 before the page shows when it is
  [loaded on demand](docs/guide.md#server-security-and-speed). The style sheet is 3.6. No other package.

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

To show it on a page, with the file above as `finished.ts`:

```ts
import { Effect, Layer } from "effect"
import { BrowserHost } from "effect/ui/html"
import { CashPage, cashOf } from "./finished.ts"

const months = [210_000, 232_000, 245_000, 251_000].map((cash, i) => ({ start: new Date(Date.UTC(2026, i)), cash, isForecast: i === 3 }))

BrowserHost.mount(CashPage, { cash: cashOf(months) }, document.body).pipe(Layer.launch, Effect.runFork)
```

Import the look once, in your CSS: `@import "effect-charts/charts.css";`. It follows the light or dark of the page, and takes the
`--chart-1` to `--chart-5` of shadcn/ui as they are. To make it yours:

```ts
// One colour is enough. The others are chosen to go with it, in light and in dark, and can be told apart by everyone.
export const brand = Theme.make({ colors: ["#5b21b6"], radius: "2px", stroke: 2.5 })
```

![The same two charts in the usual look, from one violet colour, from two colours on a ground of their own, with the variables of shadcn/ui, and without lines and scale, in light and in dark](docs/looks.png)

`Theme.css(brand)` is text for your style sheet, and `Svg` takes the same theme for images. `Theme.check` says which colours are hard to see,
and what would be right. If you would rather write CSS, set the same variables by hand: [the look](docs/guide.md#the-look) lists all of them,
with the classes. Colours, letters, line widths, the box and the height cost a chart nothing when it draws.

A theme changes how the parts look. To change the parts themselves, of a figure, a pie, a ranking or a heatmap, give your own: `Figure(h, { props: { chart, label, yAxis: false, grid: Draw.columns,
tooltip: ourBox, over: averageLine } })`. Marks take paints, such as `Paint.fade()` and `Paint.labels()`, and a colour for each row. These are the same
days in six designs, with [nothing that you do not have](docs/guide.md#every-part-is-yours):

![The same days in six designs](docs/parts.png)

Import `zoom` and give it to a figure, `props: { chart, label, zoom }`, and a person can zoom with a drag, two fingers or the keys. Put charts in a
`PlotGroup`, and they are read and zoomed together. **[The guide](docs/guide.md)** has the rest: live data, finer data after a zoom, your own tooltip, languages, and more.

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

/** Fails with a `SpecError` that says each mistake once, and where: `marks[0].field: No row has a field "p96". The first one has at, p95`. */
export const drawing = Spec.decode(text)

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
```

## What there is

| You want | Use | KiB more |
| --- | --- | --- |
| Lines, areas, ranges and bars, in stacks too | `Chart.line`, `Chart.area`, `Chart.band`, `Chart.bar` in a `Figure` | |
| Charts that are read and zoomed together | `PlotGroup` | 0.7 |
| Zooming with a drag, two fingers, the wheel or the keys | `zoom`, as a prop of a figure or a group | 1.6 |
| Limits, incidents, releases | `notes: Notes.make({ rules, periods, events })` | 2.0 |
| Dots | `Dots.dot`, a mark like the others. The pointer reads the nearest one | 0.5 |
| A histogram | `Bins.of(values)`, then bars with `Chart.number((bin) => bin.from, { to: (bin) => bin.to })` | 0.4 |
| Named amounts, the largest first | `Ranking` with `Shares.make`. It is a table with bars in it, and its rows can be pressed | 1.0 |
| Parts of a whole | `Pie` with `Shares.make`. `hole: true` makes it a ring | 2.3 |
| Values in rows and columns, over time too | `Heatmap` with `Grid.make` | 3.0 |
| A small chart beside a number | `Spark(h, chart, "Cash, the last twelve months")`. It is 96 by 24 pixels, unless you give another `{ width, height }` after its words | 0.1 |
| A figure with only the parts that you choose | `figureOf(name, parts)` | |
| Fades, points and words on a mark | `Paint.fade`, `Paint.points`, `Paint.labels`, or a paint of your own | 1.2 |
| Bytes, money, percent, how long something took | `y: { format: Format.bytes("en") }` | 0.4 |
| A scale of tens, a time zone | `Log.log`, `Zone.make` | 0.4, 0.6 |
| A look of your own from one colour, and a check of it | `Theme.make`, `Theme.check`. As CSS from your build it adds nothing | 4.2 |
| Charts from JSON | `Spec.decode`. `Spec.Spec` is a Schema that says what each field means, so it can tell a language model what to write | 13.4 |
| Images | `Svg.of`, or `Svg.chart`, `Svg.pie`, `Svg.ranking`, `Svg.heatmap`. `parts: Svg.parts({ … })` for the parts of your look | 8.1 |

[demo/kinds.ts](demo/kinds.ts) has 27 working examples, among them one for each kind of chart that a real dashboard draws. `npm run demo` shows
them.

## Work on it

| Command | What it does |
| --- | --- |
| `npm run check` | Types |
| `npm test` | Rules on random data, the component, and a page from a server |
| `npm run browser` | What only a browser can show: how a line looks, touch, keys, sizes. `BROWSER=webkit` for Safari's engine, `SLOW=8` for a slow computer, `WIDE=1` for the wide letters that Linux has |
| `npm run breaks` | Plants one mistake at a time. The tests must find each. `npm run breaks -- 1/2` runs the first half |
| `npm run speed` | The limits for speed and size. The ones for size are tests too |
| `node bench/app.mjs` | What a small app gets heavier by, with what it needs of Effect |
| `npm run demo` | Builds `demo/index.html` |
| `npm run site` | Builds these documents as pages, with every example alive: `out/site/index.html` |
| `npm run package`, `npm run try` | Puts the package together, and uses it in an empty app: types, Vite, a server and a browser |

MIT. Ideas came from [uPlot](https://github.com/leeoniya/uPlot), [Observable Plot](https://github.com/observablehq/plot),
[TanStack Charts](https://github.com/TanStack/charts), [Recharts](https://github.com/recharts/recharts) and
[Maple](https://github.com/MapleTechLabs/maple). No code was copied. [research/](research/) says what came from where.
