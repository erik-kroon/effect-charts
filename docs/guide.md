# Guide

Everything that you need to make a chart, in the order that you meet it. Each example is a file in [examples](../examples), so it
compiles. [demo/kinds.ts](../demo/kinds.ts) has many more.

- [Rows](#rows) · [Marks](#marks) · [Values and their words](#values-and-their-words) · [Language, clock and words](#language-clock-and-words)
- [What is not known, and what is not settled](#what-is-not-known-and-what-is-not-settled)
- [Reading, pressing and zooming](#reading-pressing-and-zooming) · [Charts that belong together](#charts-that-belong-together) · [Live data](#live-data)
- [The look](#the-look) · [Every part is yours](#every-part-is-yours) · [The other kinds are yours too](#the-other-kinds-are-yours-too) · [A look of your own](#a-look-of-your-own) · [Size and place](#size-and-place) · [Heatmaps, histograms and the rest](#heatmaps-histograms-and-the-rest) · [Images](#images)
- [Server, security and speed](#server-security-and-speed) · [For everyone](#for-everyone)

## Rows

`Chart.make(rows, { x, y, marks })` reads your rows once into columns of numbers. Make the chart where the data comes, such as in the
result of a query, and keep it in the Model or give it as a prop. It is compared by reference, so do not make it in a view.

| Where a row stands | Write |
| --- | --- |
| At a time | `Chart.time((row) => row.at)`: milliseconds, a `Date` or a `DateTime`. Rows that are all at midnight in UTC, as `new Date("2026-12-01")` is, are dates: the same day in every zone. See [dates and moments](#dates-and-moments). Not text: `"2026-1-1"` is another time on another computer |
| At a number | `Chart.number((row) => row.size)` |
| At a name | `Chart.category((row) => row.country)` |

| For a time or a number | |
| --- | --- |
| `every: "day"` or `every: 300_000` | How often a row should come. One that is not there is then shown as missing. A number is in milliseconds |
| `until: askedAt` | With `every`: up to when rows should have come. What should be there after the last one is then missing too. Without it, a service that stopped looks as if the chart ended there |
| `domain: [from, to]` | The ends of x, whatever the rows are. A bar stands around its place, so give half a step more on each side, or the first and the last bar are cut in half |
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

`color` is any CSS colour, or `"critical"`, `"warning"` or `"good"` for the ones of the theme that mean this. `var(--chart-1)` is the
first colour of the look, for a line and the range around it that have the same. A name that is no colour is drawn black. The colours that marks get by
themselves are told apart beside each other, also with a common colour blindness, and beside one of these three they are only the ones that
cannot be taken for it. Some of your own have no such promise.

In a stack of areas, a very small part looks like a line over all of it. Bars show such a part as what it is.

Beside its marks a chart can have what they are read against. They come with `Notes`, so an app whose charts have none does not carry them:

```ts
Chart.make(rows, {
  x,
  marks,
  notes: Notes.make({
    // A line at a value, or with `to` a field between two.
    rules: [{ name: "Limit", y: 0.8, color: "critical" }, { name: "Usual", y: 0.2, to: 0.5, color: "good" }],
    // From one place on x to another. `Infinity` is a period that has not ended.
    periods: [{ name: "Incident 431", from: new Date("2026-12-24T10:00Z"), to: Infinity, color: "critical" }],
    events: [{ name: "Release 2.14", at: new Date("2026-12-24T09:40Z") }]
  })
})
```

A chart has one `notes`. Where some charts share their events, keep those as a plain object, and give each chart `Notes.make({ ...shared, rules })`.

A limit is a dashed line. A goal is one too, and no mark: it then takes no colour from the marks, and no line in the box.

The value of a limit stands after its name, so the first one is "Limit 0.8". One with a name that has it already is left as it is. A limit is
always on the scale, and an event or a period is where its time is, also between two rows. Their times are what a row can have:
milliseconds, a `Date` or a `DateTime`. The name of a limit stands beside its line, where it hides the least. The name of an event stands beside its mark
where there is room for it. All names of periods and events are in the box of what is read, in the words of a screen reader, in the table, and
over an image.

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

Nothing on a scale is rounded: a tick is 1.75 GB, and not 1.8 beside a line at 1.75. From 10,000 on, the ticks of numbers and money are short, such as 12.5K. A limit is written
in full. What is read is as short as people like it. For an amount that has to be exact, give the mark its own words: `text: (row) => row.amountText`. For
prices that all have two decimals, change only how a value is written, and keep the scale: `{ ...Format.money("en-GB", "EUR"), write: (value) => euros.format(value) }`, where
`euros` is an `Intl.NumberFormat`.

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

### Dates and moments

In a chart, every time is a moment. When all rows are dates and the chart has a `zone`, each date is the moment when that day starts there.

- `domain`, `window`, `until`, `reading`, periods and events can be dates or moments, also in one pair: `domain: [new Date("2026-12-01"), Date.now()]`.
- What a chart tells, such as the window of `Zoomed`, is in moments, ready for a database of moments. `zone.toLocal(x)` makes a date of it again.
- Give the charts of a group the same `zone`. A chart with a row for each day, week or month is then read at the one that the hours beside it are in.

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
  props: { chart, label: "Latency", zoom },
  onEmit: (event) => (event._tag === "Pressed" ? Message.OpenedTraces({ at: event.x, service: event.name }) : undefined)
})
```

| Event | When |
| --- | --- |
| `Read: { row, x }` | Another row is read, or none. `row` is its index in your rows |
| `Pressed: { row, x, name }` | A click or Enter, or a tap on the row that is read. The first tap of a finger only reads, since a finger has no other way to. `name` is the mark under the pointer, or `null`. `x` is a number, and for a time it is in milliseconds |
| `Zoomed: { window }` | Another part of x was chosen: `{ from, to }`, or `null` for all of it. Once, at the end of a drag or a turn of the wheel |

`effect/ui` wants a handler for every event when `onEmit` is a record, so a function is shorter here.

`zoom` is an import, `import { zoom } from "effect-charts"`, and brings all that zooming needs. An app that gives it to no chart does not carry that. With
it, a person drags over the part to see, pinches with two fingers, or turns the wheel with Control or Command. The keys + and - go closer and further away,
and 0 or a double click shows all again. `zoom: canZoom && zoom` turns it on and off.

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
import { Chart, Figure, Format, PlotGroup, Zone, zoom } from "effect-charts"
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
      props: { zoom, window: h.props.period },
      onEmit: (event) => (event._tag === "Zoomed" ? Message.ChosePeriod({ window: event.window }) : undefined),
      view: ({ reset, window }) =>
        h.div.children(
          // Always there, so that nothing moves under the pointer after a drag.
          reset(h.button).disabled(window === null).children("The whole day"),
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

## The look

Import the look once, in your CSS: `@import "effect-charts/charts.css";`. It is light or dark as the CSS `color-scheme` of the page is.
There are three ways to change it, and each works with the others. None of them costs a chart anything when it draws.

![The same two charts in five looks](looks.png)

**1. A theme, from one colour.** `Theme.make` chooses what you leave out, so that it goes with what you say: eight colours that can be told
apart, also with a colour blindness, and words that can be read on your ground. What you say stays, but for a colour that nobody could see:
that one is made lighter or darker. To hear of it and choose yourself, give your own object to `Theme.check` first.

```ts
import type { Html } from "effect/ui/html"
import type { Chart, Tooltip } from "effect-charts"
import { Draw, Figure, Theme } from "effect-charts"

// One colour is enough. The others are chosen to go with it, in light and in dark, and can be told apart by everyone.
export const brand = Theme.make({ colors: ["#5b21b6"], radius: "2px", stroke: 2.5 })

// The text for a style sheet, to write to a file when you build.
export const css = Theme.css(brand)

// The box beside a row, with a line of your own under the usual ones. It is written once, outside of a view.
export const withDifference: Tooltip = (h, reading, words, near) => {
  const usual = Draw.readout(h, reading, words, near)
  const [one, other] = reading.items
  // With a value that nobody knows, there is no difference to tell.
  if (one?.value == null || other?.value == null) return usual
  return [...usual, h.p.key("difference").class("ec-happened").children(`Difference: ${one.value - other.value}`)]
}

/** The function is a prop, and the rest of the chart stays as it is. */
export const compared = (h: Html.H<never>, chart: Chart.Chart) => Figure(h, { props: { chart, label: "Cash and budget", tooltip: withDifference } })
```

| You want | Do this |
| --- | --- |
| It on every page | Write `Theme.css(brand)` to a file when you build, and import it. The page then has no code for it |
| It for one part of a page | `h.section.style(Theme.variables(brand))`, or `Theme.css(brand, ".reports")` in a style sheet. Effect 4.2.1 needs the second where a security policy refuses styles |
| Images with the same look | `Svg.chart(chart, { title, theme: brand, scheme: "dark" })` |
| Exactly your colours | Write the object yourself, as `Theme.Theme`. A name with a mistake in it is a type error |
| To know that it can be seen | `expect(Theme.check(brand)).toEqual([])` in a test. Each problem says what is wrong, and the nearest colour that is right |
| A theme that a customer chose | `Theme.decode(json)`. It takes values, and never CSS that does more |

**2. The CSS variables.** Set them on `:root`, or on any element around a chart. A theme has the same names, without `--chart-`.

| Variable | What it is | Without it |
| --- | --- | --- |
| `--chart-1` to `--chart-8` | The colours of the marks, in order. In a theme, `colors` | Blue, orange, teal, plum, pink, green, violet, red |
| `--chart-critical`, `--chart-warning`, `--chart-good` | The colours that mean this | Red, amber and green, which also differ in how light they are |
| `--chart-ink`, `--chart-quiet` | Words that are read first, and the words of scales and names | |
| `--chart-grid` | The lines of the scale | |
| `--chart-surface` | What the chart stands on, and the box of what is read | White, or `#191919` in the dark |
| `--chart-focus` | The ring around what the keys are at | The first colour |
| `--chart-text` | How large the words are. They get their room by themselves | `0.75rem` |
| `--chart-stroke` | How thick a line is, with its unit | `2px` |
| `--chart-area` | How strong the colour under a line is, from 0 to 1 | `0.12` |
| `--chart-radius`, `--chart-shadow` | How round the box is, and its edge and shadow | `0.5rem`, and a soft one |
| `--chart-height` | How high the plot is | `15rem` |
| `--chart-gutter` | The least room for the words of the y scale, so that charts under each other line up | `0` |

**3. The classes.** All of the look is in the layer `effect-charts`, so any rule of yours goes before it, with nothing to outweigh.
[Draw.ts](../src/Draw.ts) lists every class.

```css
/* No lines behind the marks, and no scale at the side. */
.ec-grid, .ec-y { display: none; }
/* The names under the plot. */
.ec-figure { display: flex; flex-direction: column; }
.ec-legend { order: 1; margin: 0.75rem 0 0; }
/* A dark box on a light page. */
.ec-reading { color-scheme: dark; }
/* Only one mark. */
[data-mark="Cash"] .ec-line { stroke-width: 4; }
```

With **shadcn/ui** or another set of Tailwind variables, `--chart-1` to `--chart-5` are taken as they are. Say the rest once:

```css
:root {
  --chart-surface: var(--card);
  --chart-ink: var(--card-foreground);
  --chart-quiet: var(--muted-foreground);
  --chart-grid: var(--border);
  --chart-focus: var(--ring);
  --chart-radius: var(--radius);
}
/* Where a class makes the page dark, the browser has to know it too. Its own scroll bars and fields then follow as well. */
.dark { color-scheme: dark; }
```

## Every part is yours

A theme changes how the parts look. This changes the parts themselves. Each of them is a prop of the `Figure`: `false` leaves it out, and a function
draws it in your way. The keys, the words for a screen reader, the zoom and the groups stay as they are, whatever you put there.

![The same days in six designs: one with everything changed, a terminal, bars with a colour for each row, a newspaper, dots, and only a trend](parts.png)

```ts
import type { Html } from "effect/ui/html"
import type { AroundPart, Still, Tooltip } from "effect-charts"
import { Chart, Draw, Figure, figureOf, Format, Notes, Paint, Scene } from "effect-charts"

interface Day {
  readonly at: Date
  readonly sales: number | null
  readonly result: number
}

// What a mark can have: a colour for each row, a pattern of its own, and paints that change it or add to it.
export const chartOf = (days: ReadonlyArray<Day>, goal: number) =>
  Chart.make(days, {
    // Only the places that you want to have words, with your words where you like.
    x: Chart.time((day) => day.at, { every: "day", ticks: (_, to) => [days[0]!.at.getTime(), { at: to, text: "Today" }] }),
    y: { side: "right", ticks: 3, format: Format.short("en", " kr") },
    marks: [
      Chart.bar({ name: "Result", y: (day) => day.result, color: (day) => (day.result < 0 ? "critical" : undefined), radius: 2 }),
      Chart.area({ name: "Sales", y: (day) => day.sales, curve: "smooth", paint: [Paint.fade(), glow, Paint.points({ shape: "diamond" }), Paint.labels({ which: "highest" })] })
    ],
    notes: Notes.make({ rules: [{ name: "Goal", y: goal, color: "good" }] })
  })

// A paint of your own gets what is drawn already, and gives back what to draw.
const glow: Paint.Paint = {
  mark: (h, usual, { line }) => [h.path.key("glow").attrs({ ...Paint.pen, d: line, "stroke-width": "10", "stroke-opacity": "0.15" }), ...usual]
}

/** The mean of what is in view, as a line of the app over all marks. Places are in percent of the plot. */
export const average: Still = (h, scene) => {
  const [first, last] = Scene.inView(scene)
  const known = scene.chart.series.at(-1)!.values.slice(first, last).filter((value) => !Number.isNaN(value))
  const mean = known.reduce((sum, value) => sum + value, 0) / known.length
  const y = `${Scene.placeOf(scene, mean) ?? 0}%`
  return h.g.class("average").children(
    h.line.attrs({ x1: "0%", x2: "100%", y1: y, y2: y, stroke: "currentColor", "stroke-dasharray": "2 4" }),
    h.svgText.attrs({ x: "0%", y, dy: "-0.4em", "font-size": "12", fill: "currentColor" }).children(`Mean ${scene.chart.valueText(mean)}`)
  )
}

/** Names of your own, that still hide and light up their marks. */
export const names: AroundPart = (h, { chart, hidden, onPoint, onPress }) =>
  h.nav.class("names").attr("aria-label", "What is shown").children(
    chart.all.map((series) =>
      h.button.key(series.name).attrs({ type: "button", "aria-pressed": hidden.includes(series.name) ? "false" : "true" })
        .on("click", onPress(series.name, true))
        .on("pointerenter", onPoint(series.name))
        .on("pointerleave", onPoint(null))
        .children(Draw.sample(h, series), series.name)
    )
  )

/** The box at the pointer, in one sentence. */
const inShort: Tooltip = (h, { items, text }) => h.p(`${text}: ${items.map(({ text }) => text).join(" and ")}`)

// Any part can be yours, and `false` leaves it out. The keys, the words for a screen reader, the zoom and the rest stay as they are.
export const own = (h: Html.H<never>, chart: Chart.Chart) =>
  Figure(h, {
    props: {
      chart,
      label: "Sales",
      legend: names,
      table: false,
      grid: Draw.columns,
      over: average,
      tooltip: inShort
    }
  })

// A figure of only these parts. An app that uses no other one does not carry the rest.
export const Trend = figureOf("Trend", { yAxis: Draw.yAxis, xAxis: Draw.xAxis, tooltip: Draw.readout })
```

| Part | What it is | Your function gets |
| --- | --- | --- |
| `legend` | The names. Also `"bottom"`, `"right"`, or `true` for a chart with one mark | `chart`, `hidden`, and what to tell: `onPress`, `onPoint` |
| `yAxis`, `xAxis` | The words of the scales | The scene: `yTicks` and `xTicks`, with `place` and `text` |
| `grid` | The lines of the scale. `Draw.columns` are the ones from top to foot | The scene |
| `periods`, `rules`, `events` | What was true for a while, the limits, and what happened | The scene, which has them with their places |
| `marks` | All of the marks | The scene: `layers`, with a path for each part of each mark |
| `under`, `over` | Something of your own, under the marks and over them | The scene |
| `cursor` | The line at the row that is read, and its points | What is read |
| `tooltip` | The box beside that row | What is read, `words`, and `near`: the mark that the pointer is on |
| `table` | The rows as a table | `chart`, `label`, `isOpen` and `onOpen` |

What `Figure` has by itself are functions of `Draw`, so yours can call them and add to them. A part that gets the scene gives back one element: put
several in an `h.g`. Places are in percent of the plot, `Scene.placeOf(scene, value)` and `Scene.placeOfX(scene, x)` say where a value and a time stand,
and `Scene.placesOf(scene, series)` where each value of a mark does. Write a part once, outside of a view, and it is drawn again only when it has to be.

A mark can be changed too:

| You want | Give the mark |
| --- | --- |
| A colour for each row | `color: (row) => (row.result < 0 ? "critical" : undefined)`, for bars and dots |
| The colour to go away towards the foot | `paint: [Paint.fade()]`, for an area |
| Points on a line | `paint: [Paint.points({ shape: "square", isHollow: true })]`. They go away where they would be a thick line |
| Its values as words | `paint: [Paint.labels()]`, or only one: `{ which: "last" }`, `"highest"`, `"lowest"`, or a function. `text` says other words |
| Another line | `width: 4`, `dash: "2 6"`, `curve: "smooth"` or `"step"` |
| Another area | `strength: 0.6` |
| Thicker or square bars | `width: 40`, `radius: 0` |
| Anything else | A `Paint` of your own, as `glow` above. It gets what is drawn already, and gives back what to draw |

And so can the scales: `ticks` says about how many places have words, which ones, or gives them from what is in view, for x and for y. `y: { side: "right" }`
moves the scale of y, and `Log.make` takes a way of your own to place values, as `Log.log` is one.

`figureOf(name, parts)` makes a figure of the parts that you give it. An app that uses only that one does not carry the others.

An image has the colours, the ticks and the patterns of a mark by itself, and your parts when you [give them](#images).

## The other kinds are yours too

A pie, a ranking and a heatmap are changed in the same way. The usual ones stay as they are for whoever says nothing.

```ts
import type { Html } from "effect/ui/html"
import type { Grid, GridPart, Middle, RowPart, Shares } from "effect-charts"
import { Draw, Heatmap, heatmapOf, Pie, Ranking, Scene } from "effect-charts"

// The hole of a ring is a drawing of 200 by 200. What is read is a part, or the whole.
const inTheMiddle: Middle = (h, { share, text }) =>
  h.svgText.class("big").attrs({ x: "50%", y: "50%", dy: "0.35em", "text-anchor": "middle", "font-size": "30", fill: "currentColor" }).children(share?.partText ?? text)

/** A thin ring, with round samples beside the names. */
export const ring = (h: Html.H<never>, shares: Shares.Shares) =>
  Pie(h, { props: { shares, label: "Visits", hole: 0.86, middle: inTheMiddle, sample: (h, share) => h.svg.class("ec-sample").attrs({ ...Draw.shareColor(share), width: "8", height: "8" }).children(h.circle.attrs({ cx: "4", cy: "4", r: "4", fill: "currentColor" })) } })

/** A line as long as the longest amount, with a bar on it and a dot at its end. */
const onALine: RowPart = (h, _, part) => [
  h.line.key("line").attrs({ x1: "0%", x2: "100%", y1: "50%", y2: "50%", stroke: "currentColor", "stroke-opacity": "0.2" }),
  h.line.key("bar").attrs({ x1: "0%", x2: `${part * 100}%`, y1: "50%", y2: "50%", stroke: "currentColor", "stroke-width": "2" }),
  h.circle.key("dot").attrs({ cx: `${part * 100}%`, cy: "50%", r: "4", fill: "currentColor" })
]
export const ranked = (h: Html.H<never>, shares: Shares.Shares) => Ranking(h, shares, "Visits", { height: 10, bar: onALine })

/** The hour now, as a line of the app over the cells. */
const now: GridPart = (h, { scene }) => {
  const x = `${Scene.placeOfX(scene, 9) ?? 0}%`
  return h.line.class("now").attrs({ x1: x, x2: x, y1: "0%", y2: "100%", stroke: "currentColor" })
}
export const heat = (h: Html.H<never>, grid: Grid.Grid) => Heatmap(h, { props: { grid, label: "Errors in a week", table: false, over: now } })

// Only the cells and the names of the rows. An app that uses no other one does not carry the rest.
export const Calendar = heatmapOf("Calendar", { cells: Draw.cells, yAxis: Draw.yAxis, cursor: Draw.cell })
```

| `Pie` | What it is | Your function gets |
| --- | --- | --- |
| `hole` | `true`, or how much of it the hole is: `0.86` is a thin ring | |
| `middle` | What stands in the hole, as SVG | `name`, `text`, the `share` that is read, or none for the whole, and `hole` |
| `names` | The table beside it | `shares`, the name that is `read`, `sample`, and `onPoint`: give each name `.on("pointerenter", onPoint(name))` and it is read |
| `sample` | The sample beside a name | The share. `Draw.shareColor(share)` is its colour |

| `Ranking(h, shares, label, options)` | What it is | Your function gets |
| --- | --- | --- |
| `height`, `radius` | How high a bar is, and how round: 8 and 3 | |
| `bar` | The bar, as SVG in the colour of its row | The share, and its `part` of the longest, from 0 to 1 |
| `name`, `amount` | What stands on each side of it | The same. A press on a row is still told by its name |

| `Heatmap` | What it is | Your function gets |
| --- | --- | --- |
| `legend` | What the colours mean | The grid. `Grid.rampOf(grid)` has its steps, and `Draw.stepColor(grid, step)` the colour of one |
| `yAxis`, `xAxis` | The names of the rows, and the words of the columns | `yTicks`, and the `scene` with its `xTicks` |
| `cells`, `over` | The cells, and something of yours over them | `layers`: one path for each step of colour. And `scene` and `grid` |
| `cursor` | What stands at the cell that is read | Where it is, in percent: `from`, `width`, `top`, `height` |
| `tooltip`, `table` | The box beside a cell, and the values as a table | What those of a `Figure` get |

The colours of a heatmap belong to its values, so an image has them too. `Grid.make({ …, color: "#0a7d55", below: "critical" })` is one colour for what is above zero and
one for what is below, each in twelve strengths. A list is steps of your own, from the faintest to the strongest: `color: ["#fee0d2", "#fc9272", "#de2d26"]`.

What a function draws in a pie or beside it can be anything, and reading, the keys, and what is said aloud stay. Only what you leave out is gone, so say the names and the
amounts somewhere else when you leave out `names`. `pieOf` and `heatmapOf` make a kind of your own with only the parts that you give, as `figureOf` does.

## A look of your own

For other colours or sizes, or other parts, keep the `Figure`: see [the look](#the-look) and [every part](#every-part-is-yours). `Plot` is for a chart that is put together in
another way. It has the behaviour and no look. You get what to draw, and draw it with the parts in `Draw` or with your own elements.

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
| `area` | Makes an element the plot: `area(h.div.class("my-plot"))`. It has to be there, or the chart has no size and nobody can read it. Give it a height |
| `scene` | What to draw. The same object until something changes, so give it to `h.lazy` |
| `reading` | The row that is read: `text`, `place` in percent, and `items` with `name`, `value`, `text`, `place`, `isMissing`, `isEstimate`. `total` is the sum of a stack, when the chart has that stack and nothing else |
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
- **In a test:** `Followed` has what a hand can do, such as `Followed.Moved({ across: 0.5, down: 0.5 })`. Fire it at the plot as the event `followed`. `follow` is the
  element that hears a real pointer, for a plot that is not made with `Plot`.

## Size and place

| You want | Do this |
| --- | --- |
| Another height | The CSS variable `--chart-height`, on any element around the chart. 15rem without it |
| As high as a panel | `fills: true`. The plot takes what the names and the words leave, so plots in one row end at the same line. Its table opens over the plot |
| Plots in one row that start at the same line too | `legend: true` for all of them, so that a chart with one mark has its name as well |
| Charts under each other in line | The same `--chart-gutter` for all of them, such as `4rem`. In a `PlotGroup`, charts of the same rows then line up, also lines and bars. Without one, give them the same `domain` |
| The last value beside each name | `values: true` |
| No table under it | `table: false` |
| Many charts that appear at once, a little sooner | `size: { width, height }` of the plot, when you know it. It saves a tenth of the time at most, since a chart is measured before it is painted |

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

// Names as columns, such as the hours of a day, in the order that you say. A cell that is not there is one that nobody knows.
Grid.make(errors, {
  column: (cell) => cell.hour,
  columns: Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0")),
  row: (cell) => cell.weekday,
  rows: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  value: (cell) => cell.count,
  name: "Errors"
})

// How long requests take is far apart, so the bins go 1, 2, 5, 10, 20, and each has the same room.
Chart.make(Bins.of(durations, { isInTens: true }), {
  x: Chart.category((bin) => Bins.text(bin, Format.duration("en"))),
  y: { step: 1 },
  marks: [Chart.bar({ name: "Requests", y: (bin) => bin.count })]
})
```

`Shares.make(rows, { name, value })` is for a `Ranking` and a `Pie`. Of more than eight rows, it lists the seven largest and the sum of the rest. `most: 6` lists five and
the sum. What cannot be added, such as response times, needs `most: rows.length`. `inOrder: true` keeps the order of your rows, and `words: { other: "The rest" }`
names the sum.

A cell that is not among the rows is one that nobody knows, and so is one of `null`: it has slanted lines, and is never taken for zero.
`rows` and `columns` say which names there are and in which order, such as the hours of a day. Without them, it is the order of the data. As a
prop, a grid has the schema `Grid.GridSchema`, shares have `Shares.SharesSchema`, and a chart has `Chart.ChartSchema`. `Shares.make` takes a
`format` too.

In a heatmap, zero has no colour, what is above it is blue and what is below is orange, [unless you say others](#the-other-kinds-are-yours-too). `Bins.of(values)` without options makes even bins, for
`Chart.number((bin) => bin.from, { to: (bin) => bin.to })`. With `edges` of your own that are not even, a wide bin has more in it only because it is
wide. Draw how many there are for each unit then: `y: (bin) => bin.count / (bin.to - bin.from)`.

## Images

`Svg.chart(chart, { title })` is a picture as text, with nothing else in it: also `Svg.pie`, `Svg.ranking` and `Svg.heatmap`. When its words
need more room than the `height` that you give, it is higher. It has the names of
incidents and releases over the plot, and the values on bars and cells where they fit, since nobody can point at an image.

The parts of a look are functions, and an image takes the same ones. `Svg.parts` brings what turns them into text:

```ts
Svg.chart(chart, { title: "Sales", theme: brand, parts: Svg.parts({ grid: Draw.columns, marks: Draw.marks, over: average, yAxis: false }) })
```

These are the ones that are drawings: `grid`, `under`, `marks`, `over`, `yAxis` and `xAxis` of a figure, `cells` of a heatmap with its scales and `over`, `middle` of a pie, and
`bar` of a ranking. `Draw.marks` are the marks with their paints, which an image does not have by itself. An image has no style sheet, so of your parts it has what their
attributes say, in the colours of the `theme`, and not what a class of yours would say. The names, the box and the table are HTML, and stay on the page.

Most chats and mail programs show no SVG. [resvg](https://github.com/thx/resvg-js) makes a PNG of it. This was tested with 2.6.2:

```js
import { Resvg } from "@resvg/resvg-js"

const png = new Resvg(Svg.chart(chart, { title: "Error rate", scheme: "dark", width: 640 }), {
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
- A chart of lines adds 24 KiB with gzip to a small app of `effect/ui`, and a dashboard with groups, bars, zoom, limits, money and a time zone 31. When a page can show itself first, load the charts on demand,
  and it is 2:

```ts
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
```

- `npm run speed` checks the limits, and [bench/rivals](../bench/rivals) compares this library with others.

## For everyone

- Each plot is one stop for the Tab key. The arrow keys go from row to row, + and - zoom, Enter presses, and a screen reader says each row.
  Where a pixel has many rows, one press goes on by as many, so zoom in for each of them. Escape closes the box, wherever the focus is.
- `label` is what a screen reader calls the chart. Say what it shows.
- Under a `Figure` there is a table with every row, or with the first, last, lowest and highest value of a long one. `table: false` leaves it
  out. Do that only where the page has the numbers in another way.
- Colours have 3:1 against the page in light and dark, and are told apart with any common colour blindness when they stand beside each other.
