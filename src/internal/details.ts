// What stands under a finished chart: its rows as a table, for those who would rather read it.
import type { Html } from "effect/ui/html"
import type { Chart } from "../Chart.ts"
import * as Draw from "../Draw.ts"

/** A table with more rows than this helps nobody, and is slow to open. The chart then has a short one of what matters. */
const mostRows = 500

export const detailsOf = <M>(h: Html.H<M>, chart: Chart, label: string, isOpen: boolean, onToggle: (isOpen: boolean) => M) =>
  h.details.class("ec-details").on("toggle", ({ open }) => onToggle(open)).children(
    h.summary(chart.words.table),
    // It scrolls, so the keys have to get to it.
    isOpen && h.div.class("ec-scroll").attrs({ tabindex: "0", role: "region", "aria-label": label }).children(
      h.lazy(chart.length <= mostRows ? Draw.table : Draw.summary, chart, label),
      chart.rules.length + chart.periods.length + chart.events.length > 0 && h.lazy(Draw.notes, chart)
    )
  )
