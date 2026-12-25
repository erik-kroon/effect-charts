/**
 * A small chart with no words, to stand beside a number or in a row of a table. It has no state. What it shows must also be
 * said in words near it, since nobody can read a value from it.
 *
 * ```ts
 * Spark(h, chart, "Cash, the last twelve months")
 * ```
 */
import type { Html } from "effect/ui/html"
import type { Chart } from "./Chart.ts"
import * as Draw from "./Draw.ts"
import type { Size } from "./Scene.ts"
import { make } from "./Scene.ts"

export const Spark = <M>(h: Html.H<M>, chart: Chart, label: string, { height, width }: Size = { width: 96, height: 24 }) =>
  h.svg.class("ec-figure ec-spark").attrs({ role: "img", "aria-label": label, width: String(width), height: String(height), overflow: "visible" })
    .children(!chart.isEmpty && Draw.marks(h, make(chart, { width, height })))
