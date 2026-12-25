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
import * as Draw from "./Draw.ts"
import type { Grid, GridScene } from "./Grid.ts"
import { GridSchema, rampOf, sceneOf, strengthOf } from "./Grid.ts"
import { WindowSchema } from "./internal/look.ts"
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

const HeatmapMessage = UiSchema.TaggedEnum({ EmittedPlot: { event: PlotEvents } })

const toneOf = (step: number) => ({ "data-tone": step < 0 ? "2" : "1", "data-step": String(step), fill: "currentColor", "fill-opacity": strengthOf(step) })

const cells = <M>(h: Html.H<M>, { layers, missing, scene: { height, width } }: GridScene) =>
  h.svg.key("cells").attrs({ viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: "none", width: "100%", height: "100%" })
    .children(
      missing.outline !== "" && h.path.key("missing").class("ec-missing").attrs({ fill: "currentColor", d: missing.outline }),
      missing.hatching !== "" &&
        h.path.key("hatching").class("ec-hatching").attrs({ fill: "none", stroke: "currentColor", "vector-effect": "non-scaling-stroke", d: missing.hatching }),
      ...layers.map(({ d, step }) => h.path.key(String(step)).attrs({ ...toneOf(step), d }))
    )

/** What the colours mean, from the lowest value to the highest. */
const ramp = <M>(h: Html.H<M>, grid: Grid) => {
  const all = rampOf(grid)
  return h.p.class("ec-ramp").children(
    grid.name,
    h.span(grid.chart.valueText(grid.low)),
    h.svg.attrs({ width: String(all.length * 8), height: "10", "aria-hidden": "true" }).children(
      all.map((step, i) => h.rect.key(String(step)).attrs({ ...toneOf(step), x: String(i * 8), width: "8", height: "10" }))
    ),
    h.span(grid.chart.valueText(grid.high))
  )
}

export const Heatmap = Html.component({
  name: "effect-charts/Heatmap",
  props: Schema.Struct({ grid: GridSchema, ...Struct.omit(PlotProps.fields, ["chart", "hidden"]) }),
  model: Schema.Null,
  message: HeatmapMessage,
  events: HeatmapEvents
}).make({
  init: () => null,
  update: ($, { event }) => {
    const { chart } = $.props.grid
    const cellOf = (x: number, name: string | null) => ({ row: name ?? "", column: chart.xWords(x), x })
    return $.emit(PlotEvents.match(event, {
      Read: ({ name = null, x }) => HeatmapEvents.Read({ cell: x === null ? null : cellOf(x, name) }),
      Zoomed: ({ window }) => HeatmapEvents.Zoomed({ window }),
      Pressed: ({ name, x }) => HeatmapEvents.Pressed({ cell: cellOf(x, name) })
    }))
  },
  view: (h) => {
    const { grid, ...props } = h.props
    const { chart } = grid
    const { words } = chart
    return h.div.class("ec-figure").children(
      !grid.isEmpty && h.lazy(ramp, grid),
      Plot(h, {
        props: { ...props, chart },
        onEmit: (event) => HeatmapMessage.EmittedPlot({ event }),
        view: ({ area, isLinked, isZoomed, marked, near, reading, reset, scene }) => {
          const drawn = sceneOf(grid, scene)
          const item = reading?.items.find(({ series }) => series.name === near?.name)
          const lane = near === undefined ? -1 : chart.series.findIndex(({ name }) => name === near.name)
          const tall = 100 / Math.max(1, chart.series.length)
          return h.div.class("ec-frame").children(
            h.lazy(Draw.yAxis, drawn),
            area(h.div.class("ec-plot")).children(
              h.svg.attrs({ width: "100%", height: "100%", overflow: "visible", "aria-hidden": "true" }).children(
                h.lazy(cells, drawn),
                reading?.band !== undefined &&
                  h.rect.key("read").class("ec-cell").attrs({
                    x: `${reading.band.from}%`,
                    width: `${reading.band.width}%`,
                    // In a chart that is read together with this one, the pointer is at a time, and at no row.
                    y: lane < 0 ? "0%" : `${lane * tall}%`,
                    height: lane < 0 ? "100%" : `${tall}%`
                  }),
                marked !== undefined && Draw.marked(h, marked)
              ),
              grid.isEmpty && h.p.key("empty").class("ec-empty").children(words.empty),
              marked !== undefined
                ? marked.text !== "" && Draw.beside(h, marked.from + marked.width / 2, h.p.class("ec-part").children(marked.text))
                : reading !== undefined && item !== undefined &&
                  Draw.beside(
                    h,
                    reading.place,
                    h.div.class("ec-reading").children(
                      h.p.class("ec-row").children(reading.text),
                      h.p.class("ec-row ec-name").children(item.name),
                      h.p.class("ec-total").attr("data-missing", item.isMissing ? "" : undefined).children(h.span(grid.name ?? ""), h.b(item.text))
                    )
                  )
            ),
            isZoomed && reset(h.button.class("ec-reset")).attr("data-linked", isLinked ? "" : undefined).children(words.all),
            h.lazy(Draw.xAxis, scene)
          )
        }
      })
    )
  }
})
