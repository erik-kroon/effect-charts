// The short examples of docs/guide.md, so that they compile.
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import type { Still } from "effect-charts"
import { Bins, Chart, Draw, Figure, Format, Grid, Notes, Ranking, type Shares, Svg, type Theme, Zone, zoom } from "effect-charts"

interface Row {
  readonly at: Date
  readonly value: number | null
}
interface Cell {
  readonly at: number
  readonly bucket: string
  readonly count: number
}
declare const rows: ReadonlyArray<Row>
declare const cells: ReadonlyArray<Cell>
declare const errors: ReadonlyArray<{ readonly weekday: string; readonly hour: string; readonly count: number }>
declare const durations: Float64Array

export const Message = UiSchema.TaggedEnum({
  OpenedTraces: { at: Schema.Number, service: Schema.NullOr(Schema.String) },
  OpenedCustomer: { name: Schema.String }
})

export const inches: Format.Format = {
  write: (value) => `${value} in`,
  step: (distance) => (distance < 6 ? Format.round(distance) : 12 * Format.round(distance / 12))
}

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

export const inSwedish = (x: Chart.X<Row>, marks: ReadonlyArray<Chart.Mark<Row>>) =>
  Chart.make(rows, { ...swedish, x, marks })

export const against = (x: Chart.X<Row>, marks: ReadonlyArray<Chart.Mark<Row>>) =>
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

export const customers = (h: Html.H<typeof Message.Type>, shares: Shares.Shares) =>
  Ranking(h, shares, "Largest customers", { onPress: ({ name }) => Message.OpenedCustomer({ name }) })

export const pressed = (h: Html.H<typeof Message.Type>, chart: Chart.Chart) =>
  Figure(h, {
    props: { chart, label: "Latency", zoom },
    onEmit: (event) => (event._tag === "Pressed" ? Message.OpenedTraces({ at: event.x, service: event.name }) : undefined)
  })

export const chartOf = (at: Float64Array, value: Float64Array, count: number) =>
  Chart.make(at.subarray(0, count), {
    x: Chart.time(at.subarray(0, count)),
    marks: [Chart.line({ name: "Requests", y: value.subarray(0, count) })]
  })

export const heat = () =>
  // Columns over time, so it can stand in a group and be zoomed. The first row is at the top.
  Grid.make(cells, {
    column: Chart.time((cell) => cell.at, { every: 300_000 }),
    row: (cell) => cell.bucket,
    rows: ["over 1 s", "300 ms to 1 s", "100 to 300 ms", "under 100 ms"],
    value: (cell) => cell.count,
    name: "Requests"
  })

export const week = () =>
  // Names as columns, such as the hours of a day, in the order that you say. A cell that is not there is one that nobody knows.
  Grid.make(errors, {
    column: (cell) => cell.hour,
    columns: Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0")),
    row: (cell) => cell.weekday,
    rows: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    value: (cell) => cell.count,
    name: "Errors"
  })

export const histogram = () => {
  // How long requests take is far apart, so the bins go 1, 2, 5, 10, 20, and each has the same room.
  return Chart.make(Bins.of(durations, { isInTens: true }), {
    x: Chart.category((bin) => Bins.text(bin, Format.duration("en"))),
    y: { step: 1 },
    marks: [Chart.bar({ name: "Requests", y: (bin) => bin.count })]
  })
}

interface Month {
  readonly at: Date
  readonly cash: number | null
  readonly isForecast: boolean
}

export const cashPerMonth = (rows: ReadonlyArray<Month>) => {
  // In the place where the rows come, such as the result of a query. Not in a view.
  return Chart.make(rows, {
    x: Chart.time((row) => row.at, { every: "month" }),
    y: { format: Format.money("sv-SE", "SEK") },
    marks: [Chart.line({ name: "Cash", y: (row) => row.cash, estimate: { name: "Forecast", when: (row) => row.isForecast } })],
    notes: Notes.make({ rules: [{ name: "Least", y: 100_000, color: "critical" }] })
  })
}

/** An image with the parts of a look that was made for a page. */
export const imageOf = (chart: Chart.Chart, brand: Theme.Theme, average: Still) =>
  Svg.chart(chart, { title: "Sales", theme: brand, parts: Svg.parts({ grid: Draw.columns, marks: Draw.marks, over: average, yAxis: false }) })
