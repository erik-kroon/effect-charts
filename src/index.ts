/**
 * Charts for `effect/ui`.
 *
 * - `Chart`: what a chart shows. `Chart.make(rows, { x, marks })`
 * - `Figure`: a finished chart
 * - `Plot`: the behaviour alone, for a look of your own
 * - `Draw`: the elements of a chart, one by one
 * - `Scene`: a chart as plain data, with no page
 */
export * as Chart from "./Chart.ts"
export * as Draw from "./Draw.ts"
export { Figure, FigureProps } from "./Figure.ts"
export { Follow, Followed, Plot, PlotEvents, PlotProps } from "./Plot.ts"
export * as Scene from "./Scene.ts"
