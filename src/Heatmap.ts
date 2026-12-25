/**
 * A table of values as colours, for finding where something is high among very many. Each cell can be read with the pointer and
 * with the arrow keys, in both directions.
 *
 * ```ts
 * Heatmap(h, { props: { grid, label: "Errors by service and hour" } })
 * ```
 *
 * The colours are twelve steps of one colour, `--chart-1`, so they work in light and in dark.
 */
import * as Schema from "effect/Schema"
import * as Mount from "effect/ui/Mount"
import * as UiSchema from "effect/ui/UiSchema"
import { Html } from "effect/ui/html"
import * as Draw from "./Draw.ts"
import { Follow, Followed } from "./Follow.ts"
import type { GridScene } from "./Grid.ts"
import * as Grids from "./Grid.ts"
import { GridSchema } from "./Grid.ts"
import { usual } from "./Scene.ts"

const HeatmapMessage = UiSchema.TaggedEnum({
  FollowedCells: { followed: Followed },
  FocusedCells: {},
  BlurredCells: {},
  PressedKey: { key: Schema.String }
})

const Cell = Schema.Struct({ column: Schema.Number, row: Schema.Number })

export const HeatmapEvents = UiSchema.TaggedEnum({
  /** A person reads another cell, or none. */
  Read: { cell: Schema.NullOr(Schema.Struct({ column: Schema.String, row: Schema.String })) }
})

const SizeSchema = Schema.Struct({ width: Schema.Number, height: Schema.Number })

/** How much of the colour a step has. The first can still be seen. */
export const strengthOf = (step: number): string => String(Math.round((0.1 + (0.9 * step) / (Grids.steps - 1)) * 100) / 100)

const at = (place: number): string => `${place}%`

const cells = <M>(h: Html.H<M>, { height, layers, missing, width }: GridScene) =>
  h.svg.key("cells").attrs({ viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: "none", width: "100%", height: "100%", "data-tone": "1" })
    .children(
      missing.outline !== "" && h.path.key("missing").class("ec-missing").attrs({ fill: "currentColor", d: missing.outline }),
      missing.hatching !== "" &&
        h.path.key("hatching").class("ec-hatching").attrs({ fill: "none", stroke: "currentColor", "vector-effect": "non-scaling-stroke", d: missing.hatching }),
      ...layers.map(({ d, step }) => h.path.key(String(step)).attrs({ fill: "currentColor", "fill-opacity": strengthOf(step), "data-step": String(step), d }))
    )

/** What the colours mean, from the lowest value to the highest. */
const ramp = <M>(h: Html.H<M>, { grid }: GridScene) =>
  h.p.class("ec-ramp").children(
    grid.write(grid.low),
    h.svg.attrs({ width: "96", height: "10", "aria-hidden": "true", "data-tone": "1" }).children(
      Array.from({ length: Grids.steps }, (_, step) =>
        h.rect.key(String(step)).attrs({ x: String(step * 8), width: "8", height: "10", fill: "currentColor", "fill-opacity": strengthOf(step) }))
    ),
    grid.write(grid.high)
  )

export const Heatmap = Html.component({
  name: "effect-charts/Heatmap",
  props: Schema.Struct({
    grid: GridSchema,
    /** What the values are, for a screen reader. */
    label: Schema.String,
    /** What stands in place of a grid with no value. "No data" unless you say. */
    empty: Schema.optionalKey(Schema.String),
    /** The size to draw for until the browser has measured it. */
    size: Schema.optionalKey(Schema.UndefinedOr(SizeSchema))
  }),
  model: Schema.Struct({ size: Schema.NullOr(SizeSchema), cell: Schema.NullOr(Cell), isByKeys: Schema.Boolean }),
  message: HeatmapMessage,
  events: HeatmapEvents
}).make({
  init: () => ({ size: null, cell: null, isByKeys: false }),
  update: ($, message) => {
    const { model, props: { grid } } = $
    const [columns, rows] = [grid.columns.length, grid.rows.length]
    const go = (cell: typeof Cell.Type | null, isByKeys: boolean) => {
      const next = $.evolve({ cell, isByKeys })
      if (cell?.column === model.cell?.column && cell?.row === model.cell?.row) return next
      return next.emit(HeatmapEvents.Read({ cell: cell && { column: grid.columns[cell.column]!, row: grid.rows[cell.row]! } }))
    }
    const kept = (value: number, count: number) => Math.min(count - 1, Math.max(0, value))
    return HeatmapMessage.match(message, {
      FollowedCells: ({ followed }) => {
        if (followed._tag === "Resized") return $.evolve({ size: { width: followed.width, height: followed.height } })
        if (followed._tag === "Left") return model.isByKeys ? model : go(null, false)
        if (followed._tag !== "Moved") return model
        return go({ column: kept(Math.floor(followed.across * columns), columns), row: kept(Math.floor(followed.down * rows), rows) }, false)
      },
      FocusedCells: () => (model.cell === null ? go({ column: 0, row: 0 }, true) : model),
      BlurredCells: () => go(null, false),
      PressedKey: ({ key }) => {
        if (key === "Escape") return go(null, false)
        const { column, row } = model.cell ?? { column: 0, row: 0 }
        const to = (nextColumn: number, nextRow: number) => go({ column: kept(nextColumn, columns), row: kept(nextRow, rows) }, true)
        if (key === "ArrowRight") return to(column + 1, row)
        if (key === "ArrowLeft") return to(column - 1, row)
        if (key === "ArrowDown") return to(column, row + 1)
        if (key === "ArrowUp") return to(column, row - 1)
        if (key === "Home") return to(0, row)
        if (key === "End") return to(columns - 1, row)
        return to(column, key === "PageUp" ? 0 : rows - 1)
      }
    })
  },
  view: (h, { cell, size }) => {
    const { empty = "No data", grid, label } = h.props
    if (grid.isEmpty) return h.div.class("ec-figure").children(h.p.class("ec-empty").children(empty))
    const scene = Grids.sceneOf(grid, size ?? h.props.size ?? usual)
    const [columns, rows] = [grid.columns.length, grid.rows.length]
    // New data can have fewer rows than the one that is read.
    const read = cell !== null && cell.column < columns && cell.row < rows ? cell : null
    const { column, row } = read ?? { column: 0, row: 0 }
    const [names, text] = [`${grid.rows[row]}, ${grid.columns[column]}`, grid.textAt(column, row)]
    const [left, right, top] = [(column / columns) * 100, ((column + 1) / columns) * 100, (row / rows) * 100]
    // What is read stands on the side with more room, and is never wider than that side.
    const isLeft = left > 100 - right
    const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]
    return h.div.class("ec-figure").children(
      h.lazy(ramp, scene),
      h.div.class("ec-frame").children(
        h.lazy(Draw.yAxis, scene),
        h.div.class("ec-plot").attrs({
          role: "slider",
          tabindex: "0",
          "aria-label": label,
          "aria-valuemin": "1",
          "aria-valuemax": String(columns * rows),
          "aria-valuenow": String(row * columns + column + 1),
          "aria-valuetext": `${names}: ${text}`
        })
          .onMount(Follow({ zoom: false }).pipe(Mount.map((followed) => HeatmapMessage.FollowedCells({ followed }))))
          .on("focus", HeatmapMessage.FocusedCells())
          .on("blur", HeatmapMessage.BlurredCells())
          .on(
            "keydown",
            ({ alt, ctrl, key, meta }) =>
              !alt && !ctrl && !meta && (keys.includes(key) || (key === "Escape" && read !== null)) ? HeatmapMessage.PressedKey({ key }) : undefined,
            { preventDefault: true }
          )
          .children(
            h.svg.attrs({ width: "100%", height: "100%", overflow: "visible", "aria-hidden": "true" }).children(
              h.lazy(cells, scene),
              read !== null &&
                h.rect.key("read").class("ec-cell").attrs({ x: at(left), y: at(top), width: at(100 / columns), height: at(100 / rows) })
            ),
            read !== null &&
              h.div.key("reading").class("ec-reading ec-over")
                .attrs({ "aria-hidden": "true", "data-side": isLeft ? "left" : "right" })
                .style({ left: at(isLeft ? left : right), top: at(top), maxWidth: `calc(${Math.max(left, 100 - right)}% - 1rem)` })
                .children(h.p.class("ec-row").children(names), h.p.class("ec-item").attr("data-missing", text === grid.missing ? "" : undefined).children(h.b(text)))
          ),
        h.lazy(Draw.xAxis, scene)
      )
    )
  }
})
