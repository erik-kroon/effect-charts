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
