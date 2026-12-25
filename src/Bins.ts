/**
 * Counts values into parts of the same width, for a histogram.
 *
 * ```ts
 * const bins = Bins.of(durations)
 * Chart.make(bins, {
 *   x: Chart.number((bin) => bin.from, { to: (bin) => bin.to }),
 *   y: { step: 1 },
 *   marks: [Chart.bar({ name: "Requests", y: (bin) => bin.count })]
 * })
 * ```
 */
import { nice, stepOf, ticks } from "./Scale.ts"

export interface Bin {
  readonly from: number
  readonly to: number
  readonly count: number
}

/**
 * The bins of some values, from the lowest to the highest, with round ends. A bin with no value in it is there with a count of
 * zero. `count` is about how many bins there are. Without it, it is the rule of Freedman and Diaconis, from 5 to 60.
 */
export const of = (values: ArrayLike<number>, options: { readonly count?: number } = {}): ReadonlyArray<Bin> => {
  const all = Float64Array.from(values).filter(Number.isFinite).sort()
  const [low, high] = [all[0], all[all.length - 1]]
  if (low === undefined || high === undefined) return []
  if (low === high) return [{ from: low, to: low + (Math.abs(low) * 1e-3 || 1), count: all.length }]
  const at = (part: number) => all[Math.floor((all.length - 1) * part)]!
  const width = (2 * (at(0.75) - at(0.25))) / Math.cbrt(all.length)
  const wanted = options.count ?? Math.min(60, Math.max(5, width > 0 ? (high - low) / width : Math.sqrt(all.length)))
  const step = stepOf(low, high, wanted)
  const [first, last] = nice(low, high, step)
  const edges = ticks(first, last, wanted, step)
  if (edges.length < 2) return [{ from: low, to: high, count: all.length }]
  const counts = new Array<number>(edges.length - 1).fill(0)
  // The highest value belongs to the last bin, and not to one after it.
  for (const value of all) counts[Math.min(counts.length - 1, Math.floor((value - first) / step + 1e-9))]!++
  return counts.map((count, i) => ({ from: edges[i]!, to: edges[i + 1]!, count }))
}
