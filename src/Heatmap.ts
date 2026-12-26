/**
 * A table of values as colours, for finding where something is high among very many. Each cell can be read with the pointer and with
 * the arrow keys, in both directions. In a `PlotGroup` it is read and zoomed together with the charts beside it.
 *
 * ```ts
 * Heatmap(h, { props: { grid, label: "Errors by service and hour" } })
 * ```
 *
 * What is above zero has steps of `--chart-1`, and what is below has steps of `--chart-2`. `color` and `below` of `Grid.make` say others.
 *
 * Every part of it is a prop, as in a `Figure`: `false` leaves it out, and a function draws it in your way. `heatmapOf` makes a heatmap with only
 * the parts that you give it.
 */
import * as Schema from "effect/Schema"
import * as Struct from "effect/Struct"
import * as UiSchema from "effect/ui/UiSchema"
import type * as View from "effect/ui/View"
import { Html } from "effect/ui/html"
import { lowerBound } from "./internal/path.ts"
import * as Draw from "./Draw.ts"
import type { Series } from "./Chart.ts"
import type { Grid, GridScene } from "./Grid.ts"
import { GridSchema, sceneOf } from "./Grid.ts"
import { chosen, partOf, WindowSchema } from "./internal/look.ts"
import { Plot, PlotEvents, PlotProps } from "./Plot.ts"
import type { Reading } from "./Scene.ts"
import type { Words } from "./Words.ts"

const CellSchema = Schema.Struct({
  /** The name of the row. */
  row: Schema.String,
  /** The column in words, and its place on x. */
  column: Schema.String,
  x: Schema.Number
})

export const HeatmapEvents = UiSchema.TaggedEnum({
  /** A person reads another cell, or none. */
  Read: { cell: Schema.NullOr(CellSchema) },
  /** Another part of x was chosen, or all of it. In a group, the group tells it. */
  Zoomed: { window: Schema.NullOr(WindowSchema) },
  /** A click, a tap or Enter on a cell. */
  Pressed: { cell: CellSchema }
})

const HeatmapMessage = UiSchema.TaggedEnum({ EmittedPlot: { event: PlotEvents }, ToggledTable: { isOpen: Schema.Boolean } })

type HeatmapMessage = typeof HeatmapMessage.Type

type Drawn<M> = View.Input<M> | ReadonlyArray<View.Input<M>>
/** A part that stands still while a pointer moves. `grid` has the values, and `scene` the chart that they stand in. It gives back one element. */
export type GridPart = (h: Html.H<never>, drawn: GridScene) => View.Content<never>
/** What the colours mean. */
export type RampPart = (h: Html.H<never>, grid: Grid) => View.Content<never>
/** What stands at the cell that is read. */
export type CellPart = (h: Html.H<never>, cell: Draw.Cell) => Drawn<never>
/** What the box beside a cell says. `name` is what the values are. */
export type CellTooltip = (h: Html.H<never>, reading: Reading, words: Words, near?: Series, name?: string) => Drawn<never>
/** The values as a table that can be opened. */
export type ValuesPart = (h: Html.H<HeatmapMessage>, details: Parameters<typeof Draw.details<HeatmapMessage>>[1]) => Drawn<HeatmapMessage>

/** The parts of a heatmap. */
export interface HeatmapParts {
  readonly legend?: RampPart
  readonly yAxis?: GridPart
  readonly xAxis?: GridPart
  readonly cells?: GridPart
  readonly over?: GridPart
  readonly cursor?: CellPart
  readonly tooltip?: CellTooltip
  readonly table?: ValuesPart
}

/**
 * A heatmap with the parts that you give, under a name of its own. An app that uses only this one does not carry the others.
 *
 * ```ts
 * export const Calendar = heatmapOf("Calendar", { cells: ourDots, yAxis: weekdays })
 * ```
 */
export const heatmapOf = <const Name extends string>(name: Name, own: HeatmapParts) => Html.component({
  name,
  props: Schema.Struct({
    grid: GridSchema,
    ...Struct.omit(PlotProps.fields, ["chart", "hidden"]),
    /** Whether a zoomed heatmap has a button that shows all of it. */
    reset: Schema.optionalKey(Schema.Boolean),
    /** Whether it is as high as the element around it, in place of the CSS variable `--chart-height`. */
    fills: Schema.optionalKey(Schema.Boolean),
    /** What the colours mean, over the plot. */
    legend: partOf<RampPart>(),
    /** The names of the rows, and the words of the columns. */
    yAxis: partOf<GridPart>(),
    xAxis: partOf<GridPart>(),
    /** The cells. `Draw.cells` is what they are without this. */
    cells: partOf<GridPart>(),
    /** Something of your own over the cells. */
    over: partOf<GridPart>(),
    /** What stands at the cell that is read. It is SVG, with places in percent. */
    cursor: partOf<CellPart>(),
    /** What the box beside the cell says. */
    tooltip: partOf<CellTooltip>(),
    /** The values as a table that can be opened under the plot. */
    table: partOf<ValuesPart>()
  }),
  model: Schema.Struct({ isTableOpen: Schema.Boolean }),
  message: HeatmapMessage,
  events: HeatmapEvents
}).make({
  init: () => ({ isTableOpen: false }),
  update: ($, message) => {
    if (message._tag === "ToggledTable") return $.evolve({ isTableOpen: message.isOpen })
    const { chart } = $.props.grid
    const cellOf = (x: number, name: string | null) => {
      const position = lowerBound(chart.xs, x)
      return { row: name ?? "", column: chart.xs[position] === x ? chart.textAt(position) : chart.xText(x), x }
    }
    return $.emit(PlotEvents.match(message.event, {
      Read: ({ name = null, x }) => HeatmapEvents.Read({ cell: x === null ? null : cellOf(x, name) }),
      Zoomed: ({ window }) => HeatmapEvents.Zoomed({ window }),
      Pressed: ({ name, x }) => HeatmapEvents.Pressed({ cell: cellOf(x, name) })
    }))
  },
  view: (h, { isTableOpen }) => {
    const { cells, cursor, fills = false, grid, legend, over, reset: hasReset = true, table, tooltip, xAxis, yAxis, ...props } = h.props
    const { chart } = grid
    const { words } = chart
    // A part that is given tells the heatmap nothing, so any heatmap can have it.
    const quiet = h as unknown as Html.H<never>
    const still = <A>(part: ((h: Html.H<never>, of: A) => View.Content<never>) | undefined, of: A) => part !== undefined && quiet.lazy(part, of)
    const [ramp, box, values, read] = [chosen(legend, own.legend), chosen(tooltip, own.tooltip), chosen(table, own.table), chosen(cursor, own.cursor)]
    return h.div.class(fills ? "ec-figure ec-fills" : "ec-figure").children(
      !grid.isEmpty && still(ramp, grid),
      Plot(h, {
        props: { ...props, chart },
        onEmit: (event) => HeatmapMessage.EmittedPlot({ event }),
        view: ({ area, isLinked, isMarking, isZoomed, marked, near, reading, reset, scene, zoom }) => {
          const drawn = sceneOf(grid, scene)
          const item = reading?.items.find(({ series }) => series.name === near?.name)
          const lane = near === undefined ? -1 : chart.series.findIndex(({ name }) => name === near.name)
          const tall = 100 / Math.max(1, chart.series.length)
          return h.div.class("ec-frame").children(
            still(chosen(yAxis, own.yAxis), drawn),
            area(h.div.class("ec-plot")).children(
              h.svg.attrs({ width: "100%", height: "100%", overflow: "visible", "aria-hidden": "true" }).children(
                still(chosen(cells, own.cells), drawn),
                // Over the cells, since they leave no room behind them.
                scene.periods.length > 0 && h.lazy(scene.chart.notes!.periods, scene),
                scene.events.length > 0 && h.lazy(scene.chart.notes!.events, scene),
                still(chosen(over, own.over), drawn),
                // In a chart that is read together with this one, the pointer is at a time, and at no row.
                ...(reading?.band === undefined || read === undefined ? [] : Draw.listOf(read(quiet, { ...reading.band, ...(lane < 0 ? { top: 0, height: 100 } : { top: lane * tall, height: tall }) }))),
                marked !== undefined && zoom!.marked(h, marked)
              ),
              grid.isEmpty && h.p.key("empty").class("ec-empty").children(words.empty),
              marked !== undefined
                ? isMarking && zoom!.part(h, marked)
                : reading !== undefined && item !== undefined && box !== undefined &&
                  Draw.beside(h, reading.place, h.div.class("ec-reading").children(...Draw.listOf<HeatmapMessage>(box(quiet, reading, words, near, grid.name))))
            ),
            hasReset && isZoomed && reset(h.button.class("ec-reset")).attr("data-linked", isLinked ? "" : undefined).children(words.all),
            still(chosen(xAxis, own.xAxis), drawn)
          )
        }
      }),
      ...(values === undefined ? [] : Draw.listOf(values(h as unknown as Html.H<HeatmapMessage>, { chart, label: props.label, isOpen: isTableOpen, onOpen: (isOpen) => HeatmapMessage.ToggledTable({ isOpen }) })))
    )
  }
})

// An app that makes its own heatmap does not carry this one.
export const Heatmap = /* @__PURE__ */ heatmapOf("effect-charts/Heatmap", {
  legend: Draw.ramp,
  yAxis: Draw.yAxis,
  xAxis: (h, { scene }) => Draw.xAxis(h, scene),
  cells: Draw.cells,
  cursor: Draw.cell,
  tooltip: Draw.cellReadout,
  table: Draw.details
})
