/**
 * A dot at each value, for rows that do not follow each other. In a chart of only dots, the pointer reads the nearest one.
 *
 * ```ts
 * Chart.make(requests, {
 *   x: Chart.number((request) => request.size),
 *   marks: [Dots.dot({ name: "Time", y: (request) => request.time })]
 * })
 * ```
 */
import type { ColorOf, DotKind, Mark, MarkOptions } from "./Chart.ts"
import { boxOf, isIn, margin, placeX, placeY, round } from "./internal/path.ts"
import type { Column, Range, View } from "./internal/path.ts"
import { dotOf } from "./internal/style.ts"
import { tinted } from "./internal/tints.ts"
import { inView } from "./Scene.ts"

/** Each dot is a line of no length, for a pen with round ends. Dots on the same pixel are drawn once. */
const draw = (xs: Column, ys: Column, [first, last]: Range, view: View, isDrawn: (index: number) => boolean): string => {
  const box = boxOf(view)
  const across = view.width + 2 * margin + 1
  // With few dots, each keeps its tenth of a pixel. With many, a pixel is as fine as anyone can see.
  const seen = last - first > 2000 ? new Uint8Array(across * (view.height + 2 * margin + 1)) : undefined
  let d = ""
  for (let i = first; i < last; i++) {
    const y = ys[i]!
    if (y !== y || !isDrawn(i)) continue
    const px = placeX(view, xs[i]!)
    const py = placeY(view, y)
    if (!isIn(box, px, py)) continue
    if (seen === undefined) {
      d += `M${round(px)} ${round(py)}h0`
      continue
    }
    const [column, row] = [Math.round(px), Math.round(py)]
    const cell = (row + margin) * across + column + margin
    if (seen[cell] === 1) continue
    seen[cell] = 1
    d += `M${column} ${row}h0`
  }
  return d
}

/** How near the pointer has to be to a dot to read it, in pixels. */
const reach = 40

/** The position of the row with the dot that is nearest to a place, from 0 to 1 across and down. */
export const nearest: DotKind["nearest"] = (scene, across, down) => {
  const { chart, from, height, to, width, window } = scene
  const sx = width / (window.to - window.from)
  const sy = height / (to - from)
  const [x, y] = [across * width, down * height]
  const [first, last] = inView(scene)
  let found: number | undefined
  let least = reach * reach
  for (const { high } of chart.series) {
    for (let i = first; i < last; i++) {
      const dx = (chart.middles[i]! - window.from) * sx - x
      const dy = (to - high[i]!) * sy - y
      const away = dx * dx + dy * dy
      if (away <= least) {
        least = away
        found = i
      }
    }
  }
  return found
}

const dots: DotKind = {
  layerOf: (chart, ys, range, view, isDrawn) => ({
    isDense: range[1] - range[0] > 1000,
    points: draw(chart.middles, ys, range, view, isDrawn(false)),
    estimate: { area: "", line: "", points: draw(chart.middles, ys, range, view, isDrawn(true)) }
  }),
  sizeOf: dotOf,
  sample: (h, isEstimate) => h.circle.class("ec-dots").attrs({ cx: "7", cy: "5", r: isEstimate ? "2" : "3.5", fill: "currentColor" }),
  nearest
}

export interface DotOptions<in A> extends Omit<MarkOptions<A>, "color"> {
  readonly color?: ColorOf<A>
}

export const dot = <A>(options: DotOptions<A>): Mark<A> => ({ kind: "dot", options, dots, code: { tinted } })
