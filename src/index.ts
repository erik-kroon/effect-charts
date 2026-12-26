/**
 * Charts for `effect/ui`.
 *
 * - `Chart`: what a chart shows. `Chart.make(rows, { x, marks })`
 * - `Figure`: a finished chart
 * - `figureOf`: a figure of the parts that you choose
 * - `Paint`: fades, points and words on a mark, and paints of your own
 * - `Plot`: the behaviour alone, for a look of your own
 * - `PlotGroup`: charts that are read and zoomed together
 * - `zoom`: what a person zooms with, as a prop of any of these
 * - `Draw`: the elements of a chart, one by one
 * - `Scene`: a chart as plain data, with no page
 * - `Heatmap` with `Grid`, `Pie` and `Ranking` with `Shares`: values in a grid, parts of a whole, and named amounts
 * - `Spark`: a small chart beside a number
 * - `Dots`: marks for rows that do not follow each other
 * - `Bins`: values counted into the bars of a histogram
 * - `Notes`: limits, what was true for a while, and what happened
 * - `Format`, `Zone` and `Log`: ways to write values, time zones and scales of tens
 * - `Spec`: a chart as JSON
 * - `Svg`: charts as images, for a server
 * - `Theme`: a look for all of them, with types
 */
export * as Bins from "./Bins.ts"
export * as Chart from "./Chart.ts"
export * as Dots from "./Dots.ts"
export * as Draw from "./Draw.ts"
export { Figure, figureOf, FigureProps } from "./Figure.ts"
export type { Around, AroundPart, Moving, Parts, Still, Tooltip } from "./Figure.ts"
export { follow } from "./Follow.ts"
export { Followed } from "./Followed.ts"
export * as Format from "./Format.ts"
export * as Grid from "./Grid.ts"
export { Heatmap, HeatmapEvents, heatmapOf } from "./Heatmap.ts"
export type { CellPart, CellTooltip, GridPart, HeatmapParts, RampPart, ValuesPart } from "./Heatmap.ts"
export * as Log from "./Log.ts"
export * as Notes from "./Notes.ts"
export * as Paint from "./Paint.ts"
export { hiddenAfter, Plot, PlotEvents, PlotProps } from "./Plot.ts"
export { GroupEvents, PlotGroup } from "./PlotGroup.ts"
export { Pie, PieEvents, pieOf } from "./Pie.ts"
export type { Middle, Names, PieParts } from "./Pie.ts"
export { Ranking } from "./Ranking.ts"
export type { RankingOptions, RowPart } from "./Ranking.ts"
export * as Scene from "./Scene.ts"
export * as Shares from "./Shares.ts"
export { Spark } from "./Spark.ts"
export * as Spec from "./Spec.ts"
export * as Svg from "./Svg.ts"
export * as Theme from "./Theme.ts"
export type { Words } from "./Words.ts"
export * as Zone from "./Zone.ts"
export { zoom } from "./Zoom.ts"
export type { Zoom } from "./Zoom.ts"
