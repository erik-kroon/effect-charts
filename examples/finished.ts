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
