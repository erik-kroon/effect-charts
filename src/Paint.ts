/**
 * What changes how a mark is drawn, or adds to it. A mark can have as many as you like, one after the other:
 *
 * ```ts
 * Chart.area({ name: "Cash", y: (month) => month.cash, paint: [Paint.fade(), Paint.points(), Paint.labels({ which: "last" })] })
 * ```
 *
 * These are written with nothing that you do not have. One of your own is an object with one or both of the functions of `Paint`.
 *
 * ```ts
 * // A soft light around the line.
 * const glow: Paint.Paint = {
 *   mark: (h, usual, { line }) => [h.path.key("glow").attrs({ ...Paint.pen, d: line, "stroke-width": "10", "stroke-opacity": "0.2" }), ...usual]
 * }
 * ```
 */
import type { Html } from "effect/ui/html"
import type * as View from "effect/ui/View"
import { widthOf } from "./Scale.ts"
import type { Layer, Place, Scene } from "./Scene.ts"
import { placesOf } from "./Scene.ts"

/** An element, or nothing. */
export type Drawn = View.Input<never>

export interface Paint {
  /**
   * The paths of the mark. `usual` are the ones that are drawn already: its area, the area of its estimate, its line, that of the estimate,
   * and the same for values that stand alone. What the mark does not have is `false`. They are builders of `effect/ui`, so they can be
   * changed. `currentColor` is the colour of the mark. Places are in the pixels of the scene, and are stretched to the plot with the marks.
   */
  readonly mark?: (h: Html.H<never>, usual: ReadonlyArray<Drawn>, layer: Layer, scene: Scene) => ReadonlyArray<Drawn>
  /** What stands over all marks and is not stretched, such as words. Places are in percent of the plot, as `Scene.placesOf` has them. */
  readonly over?: (h: Html.H<never>, layer: Layer, scene: Scene) => ReadonlyArray<Drawn>
}

const rounded = (value: number): number => Math.round(value * 10) / 10

/** The attributes of a line that keeps its width when it is stretched. */
export const pen = { fill: "none", stroke: "currentColor", "vector-effect": "non-scaling-stroke", "stroke-linecap": "round", "stroke-linejoin": "round" } as const

/** The colour under a line goes away towards the foot of the plot. */
export const fade = (options: { /** How strong it is at the top, from 0 to 1. */ readonly from?: number; /** And at the foot. */ readonly to?: number } = {}): Paint => ({
  mark: (h, usual, { area, estimate, series }, scene) => {
    // Each chart has its own, since the same words can stand on one page twice, with other colours.
    const id = h.id(`fade ${series.name}`)
    const path = (key: string, d: string, by: number) =>
      d !== "" && h.path.key(key).class("ec-area").attrs({ fill: `url(#${id})`, "fill-opacity": String(by), "data-own": "", d })
    return [
      h.linearGradient.key("fade").attrs({ id, gradientUnits: "userSpaceOnUse", x1: "0", x2: "0", y1: "0", y2: String(scene.height) }).children(
        h.stop.key("from").attrs({ offset: "0", "stop-color": "currentColor", "stop-opacity": String(options.from ?? 0.35) }),
        h.stop.key("to").attrs({ offset: "1", "stop-color": "currentColor", "stop-opacity": String(options.to ?? 0) })
      ),
      path("ec-area false", area, 1),
      path("ec-area true", estimate.area, 0.45),
      ...usual.slice(2)
    ]
  }
})

export type Shape = "circle" | "square" | "diamond" | "triangle" | "cross"

/** Each shape around a point, with one as its reach. A circle and a square are points of the pen. */
const shapes: Partial<Record<Shape, (x: number, y: number, r: number) => string>> = {
  diamond: (x, y, r) => {
    const by = rounded(r * 1.3)
    return `M${x} ${rounded(y - by)}l${by} ${by}l${-by} ${by}l${-by} ${-by}Z`
  },
  triangle: (x, y, r) => {
    const by = rounded(r * 1.2)
    return `M${x} ${rounded(y - by)}l${by} ${rounded(r * 2.1)}h${-2 * by}Z`
  },
  cross: (x, y, r) => `M${rounded(x - r)} ${rounded(y - r)}l${2 * r} ${2 * r}m0 ${-2 * r}l${-2 * r} ${2 * r}`
}

/** Where the known values of a mark are, in the pixels of the scene. */
const pixelsOf = (scene: Scene, { series }: Layer): ReadonlyArray<Place> => placesOf(scene, series).map((each) => ({ ...each, x: rounded((each.x * scene.width) / 100), y: rounded((each.y * scene.height) / 100) }))

export interface PointOptions {
  readonly shape?: Shape
  /** How wide each is, in pixels. */
  readonly size?: number
  /** Whether they are empty inside. */
  readonly isHollow?: boolean
  /** Whether they are there also when they have less room than two of them need. They would then be a thick line. */
  readonly always?: boolean
}

/** A point at each value of a line or an area. They go away where rows stand so near each other that nobody could tell them apart. */
export const points = ({ always = false, isHollow = false, shape = "circle", size = 7 }: PointOptions = {}): Paint => ({
  mark: (h, usual, layer, scene) => {
    const places = pixelsOf(scene, layer)
    if (!always && places.length * size * 2 > scene.width) return usual
    const own = shapes[shape]
    const d = places.map(({ x, y }) => own === undefined ? `M${x} ${y}h0` : own(x, y, size / 2)).join("")
    const cap = shape === "square" ? "square" : "round"
    const drawn = (name: string, key: string, width: number, more = {}) =>
      h.path.key(key).class(name).attrs({ ...pen, "stroke-linecap": cap, "stroke-width": String(width), d, ...more })
    return d === "" ? usual : [
      ...usual,
      // What is under a point does not run into it.
      drawn("ec-halo", "halo", own === undefined ? size + 3 : 4, { stroke: "Canvas" }),
      drawn("ec-point", "points", own === undefined ? size : 2, own === undefined || shape === "cross" ? {} : isHollow ? { fill: "Canvas", "data-hollow": "" } : { fill: "currentColor" }),
      own === undefined && isHollow && drawn("ec-halo", "hollow", size - 3.5, { stroke: "Canvas" })
    ]
  }
})

export interface LabelOptions {
  /** Which values have words: all that have room, the last one, the highest or the lowest, or the ones that you choose. */
  readonly which?: "all" | "last" | "highest" | "lowest" | ((place: Place) => boolean)
  /** The words. Without it, they are the ones of the value as it is read. */
  readonly text?: (place: Place, layer: Layer) => string
}

/** The value beside where it is drawn: over a point, at the end of a bar, or in a part of a stack. None is on another one of its mark. */
export const labels = ({ text = ({ position }, { series }) => series.textAt(position), which = "all" }: LabelOptions = {}): Paint => ({
  over: (h, layer, scene) => {
    const { kind, stack } = layer.series
    const all = placesOf(scene, layer.series)
    const furthest = (sign: number) => all.reduce<Place | undefined>((most, each) => (most === undefined || each.value * sign > most.value * sign ? each : most), undefined)
    const wanted = typeof which === "function"
      ? all.filter(which)
      : which === "all"
      ? all
      : [which === "last" ? all[all.length - 1] : furthest(which === "highest" ? 1 : -1)].flatMap((each) => each ?? [])
    let end = -Infinity
    return wanted.flatMap((place) => {
      const words = text(place, layer)
      const isInside = kind === "bar" && stack !== undefined
      const middle = ((place.x + place.width / 2) / 100) * scene.width
      const long = widthOf(words) * scene.letters
      // The first and the last stay inside, and one that would stand on the one before it is left out.
      const start = Math.max(0, Math.min(scene.width - long, middle - long / 2))
      if (words === "" || long > scene.width || start < end + 4 || (isInside && (place.height / 100) * scene.height < 15 * scene.letters)) return []
      end = start + long
      const isBelow = kind === "bar" && place.value < 0
      return [
        h.svgText.key(`${layer.series.name} ${place.position}`).class("ec-note ec-label").attrs({
          x: `${rounded(((start + long / 2) / scene.width) * 100)}%`,
          y: `${isInside ? place.y + place.height / 2 : isBelow ? place.y + place.height : place.y}%`,
          dy: isInside ? "0.35em" : isBelow ? "1.2em" : kind === "bar" ? "-0.4em" : "-0.7em",
          "text-anchor": "middle",
          fill: "currentColor",
          "font-size": "12"
        }).children(words)
      ]
    })
  }
})
