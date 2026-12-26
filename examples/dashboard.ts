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
