import type { Tooltip } from "effect-charts"
import { Draw, Theme } from "effect-charts"

// One colour is enough. The others are chosen to go with it, in light and in dark, and can be told apart by everyone.
export const brand = Theme.make({ colors: ["#5b21b6"], radius: "2px", stroke: 2.5 })

// The text for a style sheet, to write to a file when you build.
export const css = Theme.css(brand)

// The box beside a row, with a line of your own under the usual ones. It is written once, outside of a view.
export const withDifference: Tooltip = (h, reading, words, near) => {
  const [one, other] = reading.items
  return [
    ...Draw.readout(h, reading, words, near),
    h.p.key("difference").class("ec-happened").children(`Difference: ${(one?.value ?? 0) - (other?.value ?? 0)}`)
  ]
}
