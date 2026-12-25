# Guide

Everything that you need to make a chart, in the order that you meet it. Each example is a file in [examples](../examples), so it
compiles. [demo/kinds.ts](../demo/kinds.ts) has many more.

- [Rows](#rows) · [Marks](#marks) · [Values and their words](#values-and-their-words) · [Language, clock and words](#language-clock-and-words)
- [What is not known, and what is not settled](#what-is-not-known-and-what-is-not-settled)
- [Reading, pressing and zooming](#reading-pressing-and-zooming) · [Charts that belong together](#charts-that-belong-together) · [Live data](#live-data)
- [A look of your own](#a-look-of-your-own) · [Size and place](#size-and-place) · [Heatmaps, histograms and the rest](#heatmaps-histograms-and-the-rest) · [Images](#images)
- [Server, security and speed](#server-security-and-speed) · [For everyone](#for-everyone)

## Rows

`Chart.make(rows, { x, y, marks })` reads your rows once into columns of numbers. Make the chart where the data comes, such as in the
result of a query, and keep it in the Model or give it as a prop. It is compared by reference, so do not make it in a view.

| Where a row stands | Write |
| --- | --- |
| At a time | `Chart.time((row) => row.at)`: milliseconds, a `Date` or a `DateTime`. Rows that are all at midnight in UTC, as `new Date("2026-12-01")` is, are dates: the same day in every zone. Not text: `"2026-1-1"` is another time on another computer |
| At a number | `Chart.number((row) => row.size)` |
| At a name | `Chart.category((row) => row.country)` |

| For a time or a number | |
| --- | --- |
| `every: "day"` or `every: 300_000` | How often a row should come. One that is not there is then shown as missing. A number is in milliseconds |
| `until: askedAt` | With `every`: up to when rows should have come. What should be there after the last one is then missing too. Without it, a service that stopped looks as if the chart ended there |
| `domain: [from, to]` | The ends of x, whatever the rows are. Charts under each other line up with the same one |
| `to: (row) => row.end` | For rows that are a part of x and not a place on it, such as the bins of a histogram. A bar fills the row, and a line goes through its middle |

Rows may come in any order. `chart.skipped` counts the ones whose place is not a number. A `Float64Array` in place of a function is used
as it is, with no copy, so do not write in it afterwards.

## Marks

| Mark | For |
| --- | --- |
| `Chart.line` | Values that follow each other. `curve: "smooth"` never goes past a value, and `"step"` is for what stays until it changes |
| `Chart.area` | The same, where the amount matters. It always has zero |
| `Chart.bar` | Amounts |
| `Chart.band({ low, high })` | The space between two values, such as from p25 to p75 |
| `Dots.dot` | Rows that do not follow each other |

Each has a `name` that no other mark has, and `y`. Areas or bars with the same `stack` stand on each other. `dash: true` is for what the
others are compared with, such as a budget or last year. After eight marks the colours come again, with other dashes. More than about
ten lines say little: `Shares.make` can add up the smallest.

`color` is any CSS colour, or `"critical"`, `"warning"` or `"good"` for the ones of the theme that mean this. The colours that marks get by
themselves are told apart beside each other, also with a common colour blindness, and beside one of these three they are only the ones that
cannot be taken for it. Some of your own have no such promise.

In a stack of areas, a very small part looks like a line over all of it. Bars show such a part as what it is.

Beside its marks a chart can have what they are read against:

```ts
Chart.make(rows, {
  x,
  marks,
  // A line at a value, or with `to` a field between two.
  rules: [{ name: "Limit", y: 0.8, color: "critical" }, { name: "Usual", y: 0.2, to: 0.5, color: "good" }],
  // From one place on x to another. `Infinity` is a period that has not ended.
  periods: [{ name: "Incident 431", from: new Date("2026-12-24T10:00Z"), to: Infinity, color: "critical" }],
  events: [{ name: "Release 2.14", at: new Date("2026-12-24T09:40Z") }]
})
```

A limit is always on the scale, and an event or a period is where its time is, also between two rows. Their times are what a row can have:
milliseconds, a `Date` or a `DateTime`. The name of a limit stands beside its line, where it hides the least. The names of periods and events are in the box of what is read, in the
words of a screen reader, in the table, and over an image.

## Values and their words

`y` has the scale:

| | |
| --- | --- |
| `format: Format.duration("en")` | How values are written: see below. Without it, they are numbers in full |
| `name: "Requests per second"` | What the numbers are. It stands over the scale |
| `zero: false` | For a line that never comes near zero. Bars and areas always have it |
| `include: [1]` | Values that the scale always has. It still grows past them |
| `domain: [0, 1]` | The exact ends. Marks are cut there |
| `step: 1` | For things that are counted, or the scale may show half a request |
| `scale: Log.log` | Each step is ten times the one before. Zero has no place there: it is read out, and not drawn. A `Chart.band` from zero goes on below the plot |

| Format | Takes | Writes |
| --- | --- | --- |
| `Format.number(locale, " req/s")` | any number | 45,200 req/s |
| `Format.short(locale, " req/s")` | any number | 45.2K req/s, also in the box and the table |
| `Format.percent(locale)` | a part of one: 0.25 | 25% |
| `Format.money(locale, "SEK")` | an amount in that currency | 499,001 kr |
| `Format.duration(locale)` | milliseconds | 1.5s |
| `Format.bytes(locale)`, `Format.bytes(locale, "second")` | bytes. Each step is 1,024, as computers count, so 1,000,000,000 is 954 MB | 1.75 GB |

A tick and a limit are written exactly, and what is read is as short as people like it: 1.75 GB, and not 1.8 beside a line at 1.75. For an
amount that has to be exact, give the mark its own words: `text: (row) => row.amountText`.

A `Format` is an object with `write`. `ticks` writes all the ticks of a scale in one unit, and `step` says which distances between them are round:

```ts
const inches: Format.Format = {
  write: (value) => `${value} in`,
  step: (distance) => (distance < 6 ? Format.round(distance) : 12 * Format.round(distance / 12))
}
```

## Language, clock and words

Keep them in one place, and spread them in each chart:

```ts
export const swedish = {
  locale: "sv-SE",
  zone: Zone.make("Europe/Stockholm"),
  words: {
    missing: "Uppgift saknas",
    empty: "Inget att visa",
    all: "Visa allt",
    table: "Visa som tabell",
    total: "Summa",
    other: "Övrigt",
    more: (count: number) => `${count} till`,
    first: "Första",
    last: "Sista",
    lowest: "Lägsta",
    highest: "Högsta"
  }
}

Chart.make(rows, { ...swedish, x, marks })
```

These are all of them. The ones that you leave out are English. Without a `zone`, times are in UTC, and the box of what is read says so.
`Zone.ofThisComputer()` is the zone of the reader. On a page from a server it is the zone of the server first, so ask people for theirs, or
take it from their account.

## What is not known, and what is not settled

| You have | Do this | It becomes |
| --- | --- | --- |
| A value that nobody knows | Give `null` | A field with slanted lines, and "No data" where it is read. No line goes across it |
| A row that a mark has nothing to do with | Give `undefined` | Nothing |
| A row that may not come at all | Say `every` | The same as `null` |
| Zero | Give `0` | No ink. It is read as 0 |
| A forecast, or a month that has not ended | `estimate: { name: "Forecast", when: (row) => row.isForecast }` | Dots or an empty bar, with a name of its own |

## Reading, pressing and zooming

A `Figure` tells what a person does. Handle what you need with a function:

```ts
Figure(h, {
  props: { chart, label: "Latency", zoom: true },
  onEmit: (event) => (event._tag === "Pressed" ? Message.OpenedTraces({ at: event.x, service: event.name }) : undefined)
})
```

| Event | When |
| --- | --- |
| `Read: { row, x }` | Another row is read, or none. `row` is its index in your rows |
| `Pressed: { row, x, name }` | A click or Enter, or a tap on the row that is read. The first tap of a finger only reads, since a finger has no other way to. `name` is the mark under the pointer, or `null`. `x` is a number, and for a time it is in milliseconds |
| `Zoomed: { window }` | Another part of x was chosen: `{ from, to }`, or `null` for all of it. Once, at the end of a drag or a turn of the wheel |

`effect/ui` wants a handler for every event when `onEmit` is a record, so a function is shorter here.

A `Heatmap` tells the same with `cell: { row, column, x }`, a `Pie` with `name` and `rows`, and a `Ranking` takes `onPress`:

```ts
Ranking(h, shares, "Largest customers", { onPress: ({ name }) => Message.OpenedCustomer({ name }) })
```

A zoom stays when new rows come, as long as some of them are in it, so live data does not throw a person out. When someone picks another range,
give the group or the figure another `key`, such as the name of the range, and all of the new one is there.

To decide yourself what is in view or what is read, give `window` or `reading`. The chart then only tells what a person wants, and shows
what you give it.

## Charts that belong together

Put them in a `PlotGroup`. They are read and zoomed at the same place on x. Charts of names are linked by the position of the row, so
give them the same names in the same order. The one that a person read last, with the pointer or with the keys, has the full box, and the
others show their values. Only charts with the same kind of x are linked, so a histogram among charts over time is left alone.

The group tells `Read: { x }` and `Zoomed: { window }`. A press belongs to one chart, so each `Figure` tells its own. When a chart is zoomed, it has
a button that shows all of it. For many small charts, give the group one with its `reset`, as below, and say `reset: false` to each `Figure`.

This one keeps the period in the address, loads finer rows for the part in view, and can always go back to the whole day. What makes that
work is `domain`: all of the day, also when the rows are only from a part of it.

```ts
import { Effect, Schema } from "effect"
import { Chart, Figure, Format, PlotGroup, Zone } from "effect-charts"
import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"

interface Row {
  readonly at: number
  readonly p95: number | null
  readonly errors: number
}
/** In an app, this is a `Command.Service`, so that a test can have another. */
declare const loadRows: (from: number, to: number, everyMs: number) => Effect.Effect<ReadonlyArray<Row>>

const Period = Schema.Struct({ from: Schema.Number, to: Schema.Number })
type Period = typeof Period.Type

/** One place for the language, the clock and the words of every chart. */
const english = { locale: "en-GB", zone: Zone.make("Europe/Stockholm"), words: { missing: "Not measured" } } as const

// `domain` is all of the day, also when the rows are only for the part in view. So a person can always zoom out again.
const chartsOf = (day: Period, rows: ReadonlyArray<Row>, every: number) => {
  const x = Chart.time<Row>((row) => row.at, { every, domain: [day.from, day.to] })
  return {
    latency: Chart.make(rows, { ...english, x, y: { format: Format.duration("en-GB") }, marks: [Chart.line({ name: "p95", y: (row) => row.p95 })] }),
    errors: Chart.make(rows, { ...english, x, y: { step: 1 }, marks: [Chart.bar({ name: "Errors", y: (row) => row.errors })] })
  }
}
const Charts = Schema.Struct({ latency: Chart.ChartSchema, errors: Chart.ChartSchema })

const Message = UiSchema.TaggedEnum({
  ChosePeriod: { window: Schema.NullOr(Period) },
  LoadedCharts: { charts: Charts }
})

const LoadCharts = Command.make("LoadCharts", { args: { day: Period, period: Period } }, ({ day, period }) => {
  // About as many rows as there are pixels, whatever the period is.
  const every = Math.max(1000, Math.round((period.to - period.from) / 600))
  return Effect.map(loadRows(period.from, period.to, every), (rows) => Message.LoadedCharts({ charts: chartsOf(day, rows, every) }))
})

export const Dashboard = Html.component({
  name: "Dashboard",
  // The period comes from the address, so that a link shows what its sender saw.
  props: Schema.Struct({ day: Period, period: Schema.NullOr(Period) }),
  model: Schema.Struct({ charts: Schema.NullOr(Charts) }),
  message: Message,
  events: UiSchema.TaggedEnum({ ChosePeriod: { window: Schema.NullOr(Period) } })
}).make({
  init: ($) => $.set({ charts: null }).run(LoadCharts.make({ day: $.props.day, period: $.props.period ?? $.props.day })),
  update: {
    // The owner puts it in the address, and gives it back as `period`. Until finer rows are here, the old ones are shown closer.
    ChosePeriod: ($, { window }) =>
      $.emit({ _tag: "ChosePeriod", window }).run(LoadCharts.make({ day: $.props.day, period: window ?? $.props.day })),
    LoadedCharts: ($, { charts }) => $.evolve({ charts })
  },
  view: (h, { charts }) =>
    charts === null ? h.p("Loading") : PlotGroup(h, {
      props: { zoom: true, window: h.props.period },
      onEmit: (event) => (event._tag === "Zoomed" ? Message.ChosePeriod({ window: event.window }) : undefined),
      view: ({ reset, window }) =>
        h.div.children(
          window !== null && reset(h.button).children("The whole day"),
          Figure(h, { key: "latency", props: { chart: charts.latency, label: "Latency" } }),
          Figure(h, { key: "errors", props: { chart: charts.errors, label: "Errors" } })
        )
    })
})
```

## Live data

Make a new chart for each new row or batch. For a million points that takes about 7 ms. `column.subarray(0, n)` of a longer array costs no copy:

```ts
const chartOf = (at: Float64Array, value: Float64Array, count: number) =>
  Chart.make(at.subarray(0, count), {
    x: Chart.time(at.subarray(0, count)),
    marks: [Chart.line({ name: "Requests", y: value.subarray(0, count) })]
  })
```

While a pointer rests on the chart, the place on the screen stays, and what is read is what is under it now. Someone who reads with the keys
stays on their row. A chart that is out of sight does not draw what passes.

## A look of your own

`Plot` has the behaviour and no look. You get what to draw, and draw it with the parts in `Draw` or with your own elements.

```ts
import { Schema } from "effect"
import { Chart, Draw, Plot } from "effect-charts"
import { Html } from "effect/ui/html"

// The behaviour of a chart, with a look of your own. What is read stands over the plot here, with the sum of the row.
export const Sales = Html.component({
  name: "Sales",
  props: Schema.Struct({ sales: Chart.ChartSchema }),
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Plot(h, {
      props: { chart: h.props.sales, label: "Sales by shop" },
      view: ({ area, reading, scene }) =>
        h.section.class("my-chart").children(
          // The area says the same to a screen reader, so this is hidden from it.
          h.p.attr("aria-hidden", "true").children(
            reading === undefined
              ? "Point at a day"
              : `${reading.text}: ${reading.items.map(({ name, text }) => `${name} ${text}`).join(", ")}. Together ${
                scene.chart.valueText(reading.items.reduce((sum, { value }) => sum + (value ?? 0), 0))
              }`
          ),
          // The area is as large as the plot. Give it a height in your CSS.
          area(h.div.class("my-plot")).children(
            h.svg.attrs({ width: "100%", height: "100%", overflow: "visible", "aria-hidden": "true" }).children(
              // `h.lazy` draws these again only when the chart, its size or what is in view changes.
              h.lazy(Draw.grid, scene),
              reading !== undefined && Draw.band(h, reading),
              h.lazy(Draw.marks, scene),
              reading !== undefined && Draw.cursor(h, reading)
            )
          ),
          h.lazy(Draw.xAxis, scene)
        )
    })
})
```

| You get | What it is |
| --- | --- |
| `area` | The element that is as large as the plot. Give it a height |
| `scene` | What to draw. The same object until something changes, so give it to `h.lazy` |
| `reading` | The row that is read: `text`, `place` in percent, and `items` with `name`, `value`, `text`, `place`, `isMissing`, `isEstimate`. `total` is the sum of a stack |
| `cursor` | Where the place that is read stands, also when this chart has no row there |
| `near` | The mark that the pointer is on |
| `marked` | The part that a drag has marked so far |
| `isHere`, `isLinked`, `isZoomed` | Whether it is read here, stands in a group, and shows only a part |
| `reset` | A button that shows all of it again |

[Draw.ts](../src/Draw.ts) lists its parts, the order to draw them in, and the class of each. They look right with no style sheet, since
colours and lines are attributes that any rule of yours goes before.

- **A box beside a place:** `Draw.beside(h, reading.place, child)`, and `Draw.centred` for one over it. They need
  `@import "effect-charts/layout.css"`, which has no colour in it.
- **A legend of your own:** `scene.chart.all` has every mark, with `name` and what `Draw.sample(h, series)` needs. Keep the names that are hidden, and
  give them to `Plot` as `hidden`. `hiddenAfter` says which they are after a press.
- **Only other colours:** keep the `Figure`, and set the CSS variables at the top of [charts.css](../src/charts.css).

## Size and place

| You want | Do this |
| --- | --- |
| Another height | The CSS variable `--chart-height`, on any element around the chart. 15rem without it |
| As high as a panel | `fills: true`. The plot takes what the names and the words leave, so plots in one row end at the same line |
| Charts under each other in line | The same `--chart-gutter` for all of them, such as `4rem`, and the same `domain` |
| The last value beside each name | `values: true` |
| No table under it | `table: false` |
| Many charts that appear at once, a little sooner | `size: { width, height }` of the plot, when you know it. A chart is else drawn once for a usual size, and again when the browser has measured it. For 20 charts that takes a fifth of the time |

## Heatmaps, histograms and the rest

```ts
// Columns over time, so it can stand in a group and be zoomed. The first row is at the top.
Grid.make(cells, {
  column: Chart.time((cell) => cell.at, { every: 300_000 }),
  row: (cell) => cell.bucket,
  rows: ["over 1 s", "300 ms to 1 s", "100 to 300 ms", "under 100 ms"],
  value: (cell) => cell.count,
  name: "Requests"
})

// How long requests take is far apart, so the bins go 1, 2, 5, 10, 20, and each has the same room.
const { write } = Format.duration("en")
Chart.make(Bins.of(durations, { isInTens: true }), {
  x: Chart.category((bin) => `< ${write(bin.to)}`),
  y: { step: 1 },
  marks: [Chart.bar({ name: "Requests", y: (bin) => bin.count })]
})
```

`Shares.make(rows, { name, value })` is for a `Ranking` and a `Pie`. `most: 6` lists five and the sum of the rest, `inOrder: true` keeps the order of
your rows, and `words: { other: "The rest" }` names the sum.

A cell that is not among the rows is one that nobody knows, and so is one of `null`: it has slanted lines, and is never taken for zero.
`rows` and `columns` say which names there are and in which order, such as the hours of a day. Without them, it is the order of the data. As a
prop, a grid has the schema `Grid.GridSchema`, shares have `Shares.SharesSchema`, and a chart has `Chart.ChartSchema`. `Shares.make` takes a
`format` too.

In a heatmap, zero has no colour, what is above it is blue and what is below is orange. `Bins.of(values)` without options makes even bins, for
`Chart.number((bin) => bin.from, { to: (bin) => bin.to })`. With `edges` of your own that are not even, a wide bin has more in it only because it is
wide. Draw how many there are for each unit then: `y: (bin) => bin.count / (bin.to - bin.from)`.

## Images

`Svg.chart(chart, { title })` is a picture as text, with nothing else in it: also `Svg.pie`, `Svg.ranking` and `Svg.heatmap`. When its words
need more room than the `height` that you give, it is higher. It has the names of
incidents and releases over the plot, and the values on bars and cells where they fit, since nobody can point at an image.

Most chats and mail programs show no SVG. [resvg](https://github.com/thx/resvg-js) makes a PNG of it. This was tested with 2.6.2:

```js
import { Resvg } from "@resvg/resvg-js"

const png = new Resvg(Svg.chart(chart, { title: "Error rate", theme: "dark", width: 640 }), {
  fitTo: { mode: "zoom", value: 2 },
  font: { loadSystemFonts: true, defaultFontFamily: "Arial" }
}).render().asPng()
```

A server with no fonts draws no letters, so give it one with `font: { fontFiles: ["Inter.ttf"] }`.

## Server, security and speed

- A page from a server has the whole chart in it. Give the plot its height in CSS, and `size` if it is far from 640 by 240 pixels, so that
  nothing moves when the page comes alive.
- Nothing has a style in the HTML or in the page, so a policy with `style-src 'self'` works.
- Text from your data is never read as HTML. A colour in `Chart.make` is used as you give it, and `Spec` takes only plain colours.
- `npm run speed` checks the limits, and [bench/rivals](../bench/rivals) compares this library with others.

## For everyone

- Each plot is one stop for the Tab key. The arrow keys go from row to row, + and - zoom, Enter presses, and a screen reader says each row.
- `label` is what a screen reader calls the chart. Say what it shows.
- Under a `Figure` there is a table with every row, or with the first, last, lowest and highest value of a long one. `table: false` leaves it
  out. Do that only where the page has the numbers in another way.
- Colours have 3:1 against the page in light and dark, and are told apart with any common colour blindness when they stand beside each other.
