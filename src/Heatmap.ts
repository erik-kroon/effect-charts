/**
 * A table of values as colours, for finding where something is high among very many. Each cell can be read with the pointer and with
 * the arrow keys, in both directions. In a `PlotGroup` it is read and zoomed together with the charts beside it.
 *
 * ```ts
 * Heatmap(h, { props: { grid, label: "Errors by service and hour" } })
 * ```
 *
 * What is above zero has steps of `--chart-1`, and what is below has steps of `--chart-2`.
 */
import * as Schema from "effect/Schema"
import * as Struct from "effect/Struct"
import * as UiSchema from "effect/ui/UiSchema"
import { Html } from "effect/ui/html"
import { lowerBound } from "./internal/path.ts"
import * as Draw from "./Draw.ts"
import type { Tooltip } from "./Figure.ts"
import type { Grid, GridScene } from "./Grid.ts"
import { GridSchema, hasMissing, rampOf, sceneOf, strengthOf } from "./Grid.ts"
import { WindowSchema } from "./internal/look.ts"
import { lightTones } from "./internal/style.ts"
import { Plot, PlotEvents, PlotProps } from "./Plot.ts"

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

const toneOf = (step: number) => ({ "data-tone": step < 0 ? "2" : "1", color: lightTones[step < 0 ? 1 : 0], "data-step": String(step), fill: "currentColor", "fill-opacity": strengthOf(step) })

const cells = <M>(h: Html.H<M>, { layers, missing, scene: { height, width } }: GridScene) =>
  h.svg.key("cells").attrs({ viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: "none", width: "100%", height: "100%" })
    .children(
      ...Draw.missing(h, missing),
      ...layers.map(({ d, step }) => h.path.key(String(step)).attrs({ ...toneOf(step), d }))
    )

/** What the colours mean, from the lowest value to the highest. */
const ramp = <M>(h: Html.H<M>, grid: Grid) => {
  const all = rampOf(grid)
  return h.p.class("ec-ramp").children(
    grid.name,
    h.span(grid.chart.valueText(grid.low)),
    h.svg.attrs({ width: String(all.length * 8), height: "10", "aria-hidden": "true" }).children(
      all.map((step, i) =>
        // Zero is an empty cell here too, with an edge so that it can be seen.
        step === 0
          ? h.rect.key("0").class("ec-nought").attrs({ x: String(i * 8 + 0.5), y: "0.5", width: "7", height: "9", fill: "none", stroke: "currentColor", "stroke-opacity": "0.4" })
          : h.rect.key(String(step)).attrs({ ...toneOf(step), x: String(i * 8), width: "8", height: "10" })
      )
    ),
    h.span(grid.chart.valueText(grid.high)),
    hasMissing(grid) &&
      h.span.key("missing").class("ec-unknown").children(
        h.svg.attrs({ width: "10", height: "10", "aria-hidden": "true" }).children(...Draw.missing(h, { outline: "M0 0h10v10h-10Z", hatching: "M0 10L10 0" })),
        grid.chart.words.missing
      )
  )
}

export const Heatmap = Html.component({
  name: "effect-charts/Heatmap",
  props: Schema.Struct({
    grid: GridSchema,
    ...Struct.omit(PlotProps.fields, ["chart", "hidden"]),
    /** Whether the values can be opened as a table under the plot. */
    table: Schema.optionalKey(Schema.Boolean),
    /** Whether a zoomed heatmap has a button that shows all of it. */
    reset: Schema.optionalKey(Schema.Boolean),
    /** Whether the colours and what they are stand over the plot. */
    legend: Schema.optionalKey(Schema.Boolean),
    /** What the box beside the cell says, or `false` for no box. */
    tooltip: Schema.optionalKey(Schema.Union([Schema.Literal(false), Schema.declare((value): value is Tooltip => typeof value === "function")])),
    /** Whether it is as high as the element around it, in place of the CSS variable `--chart-height`. */
    fills: Schema.optionalKey(Schema.Boolean)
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
    const { fills = false, grid, legend = true, reset: hasReset = true, table = true, tooltip, ...props } = h.props
    const { chart } = grid
    const { words } = chart
    return h.div.class(fills ? "ec-figure ec-fills" : "ec-figure").children(
      legend && !grid.isEmpty && h.lazy(ramp, grid),
      Plot(h, {
        props: { ...props, chart },
        onEmit: (event) => HeatmapMessage.EmittedPlot({ event }),
        view: ({ area, isLinked, isMarking, isZoomed, marked, near, reading, reset, scene, zoom }) => {
          const drawn = sceneOf(grid, scene)
          const item = reading?.items.find(({ series }) => series.name === near?.name)
          const lane = near === undefined ? -1 : chart.series.findIndex(({ name }) => name === near.name)
          const tall = 100 / Math.max(1, chart.series.length)
          return h.div.class("ec-frame").children(
            h.lazy(Draw.yAxis, drawn),
            area(h.div.class("ec-plot")).children(
              h.svg.attrs({ width: "100%", height: "100%", overflow: "visible", "aria-hidden": "true" }).children(
                h.lazy(cells, drawn),
                // Over the cells, since they leave no room behind them.
                scene.periods.length > 0 && h.lazy(scene.chart.notes!.periods, scene),
                scene.events.length > 0 && h.lazy(scene.chart.notes!.events, scene),
                reading?.band !== undefined &&
                  h.rect.key("read").class("ec-cell").attrs({
                    x: `${reading.band.from}%`,
                    width: `${reading.band.width}%`,
                    // In a chart that is read together with this one, the pointer is at a time, and at no row.
                    y: lane < 0 ? "0%" : `${lane * tall}%`,
                    height: lane < 0 ? "100%" : `${tall}%`
                  }),
                marked !== undefined && zoom!.marked(h, marked)
              ),
              grid.isEmpty && h.p.key("empty").class("ec-empty").children(words.empty),
              marked !== undefined
                ? isMarking && zoom!.part(h, marked)
                : reading !== undefined && item !== undefined && tooltip !== false &&
                  Draw.beside(
                    h,
                    reading.place,
                    h.div.class("ec-reading").children(...Draw.listOf<typeof HeatmapMessage.Type>(tooltip === undefined
                      ? [
                        h.p.class("ec-row").children(reading.text),
                        h.p.class("ec-row ec-name").children(item.name),
                        h.p.class("ec-total").attr("data-missing", item.isMissing ? "" : undefined).children(h.span(grid.name ?? ""), h.b(item.text)),
                        ...[...reading.periods, ...reading.events].map(({ name }, i) => h.p.key(String(i)).class("ec-happened").children(name))
                      ]
                      : tooltip(h as unknown as Html.H<never>, reading, words, near)))
                  )
            ),
            hasReset && isZoomed && reset(h.button.class("ec-reset")).attr("data-linked", isLinked ? "" : undefined).children(words.all),
            h.lazy(Draw.xAxis, scene)
          )
        }
      }),
      table && Draw.details(h, { chart, label: props.label, isOpen: isTableOpen, onOpen: (isOpen) => HeatmapMessage.ToggledTable({ isOpen }) })
    )
  }
})
