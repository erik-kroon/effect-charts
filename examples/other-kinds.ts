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
