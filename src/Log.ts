/**
 * A scale where each step is ten times the one before. An app that does not import this does not ship it.
 *
 * ```ts
 * Chart.make(rows, { x, y: { scale: Log.log }, marks })
 * ```
 *
 * Zero and what is below have no place on it. They are read out as they are, are not drawn, and `series.unplaced` counts them.
 */
import { extent } from "./internal/blocks.ts"
import { below } from "./internal/path.ts"
import type { Placing, YScale } from "./Scale.ts"
import { nice, stepOf, ticks } from "./Scale.ts"

/** A scale of your own: where a value stands, which one stands at a place, and the ends and the ticks of the scale. */
export const make = ({ place, scaleOf, valueAt }: Placing): YScale => ({
  place,
  valueAt,
  placed: (values) => {
    let unplaced = 0
    const high = values.map((value) => {
      const at = place(value)
      if (at !== at && value === value) unplaced++
      return at
    })
    return { high, extent: extent(high, [0, high.length]), unplaced }
  },
  extentOf: (places, range) => {
    const some = places.subarray(...range).map((at) => (at > below ? at : NaN))
    return extent(some, [0, some.length])
  },
  rounded: (extent, count, isRound) => {
    const found = scaleOf(...extent, count)
    const [from, to] = isRound ? [found.from, found.to] : extent
    return { from, to, values: found.ticks.filter((value) => place(value) >= from - 1e-9 && place(value) <= to + 1e-9) }
  }
})

const back = (place: number): number => Number((10 ** place).toPrecision(12))

/** Which numbers of each ten have a tick, with less and less room. */
const parts: ReadonlyArray<ReadonlyArray<number>> = [[1, 2, 3, 5, 7], [1, 2, 5], [1, 3], [1]]

export const log: YScale = /* @__PURE__ */ make({
  place: (value) => (value > 0 ? Math.log10(value) : NaN),
  valueAt: back,
  scaleOf: (from, to, count) => {
    // With less than two tens there are too few round tens to read, so the ticks are the ones of ordinary numbers.
    if (to - from < 1.2) {
      const [low, high] = [10 ** from, 10 ** to]
      const step = stepOf(low, high, count)
      const ends = nice(low, high, step)
      const first = ends[0] > 0 ? ends[0] : low
      return { from: Math.log10(first), to: Math.log10(ends[1]), ticks: ticks(first, ends[1], count, step) }
    }
    const [low, high] = [Math.floor(from + 1e-9), Math.ceil(to - 1e-9)]
    const tens = high - low
    const chosen = parts.find((each) => each.length * tens <= count * 1.6) ?? [1]
    const every = Math.max(1, Math.ceil(tens / (count * 1.6)))
    const all: Array<number> = []
    for (let ten = low; ten <= high; ten += every) {
      for (const part of every > 1 ? [1] : chosen) if (ten < high || part === 1) all.push(back(ten + Math.log10(part)))
    }
    return { from: low, to: high, ticks: all }
  }
})
