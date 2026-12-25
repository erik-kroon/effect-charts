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
import type { Write } from "./Format.ts"
import { nice, stepOf, ticks } from "./Scale.ts"

export interface Bin {
  readonly from: number
  readonly to: number
  readonly count: number
}

export interface Options {
  /** About how many bins there are, up to 5,000. Without it, it is the rule of Freedman and Diaconis, from 5 to 60. */
  readonly count?: number
  /** Where the bins start and end, from the lowest up. A value outside them is not counted. */
  readonly edges?: ReadonlyArray<number>
  /**
   * 1, 2, 5, 10, 20, 50 and so on, for values that are far apart, such as how long requests take. Give them to `Chart.category`, so
   * that each has the same room, with `Bins.text` for the name. Values of zero and below are not counted.
   */
  readonly isInTens?: boolean
}

/** How many values are in each bin. An end that was made round can be the last digit of a number away from a value that is in it. */
const counted = (all: Float64Array, edges: ReadonlyArray<number>, isGiven: boolean): ReadonlyArray<Bin> => {
  const bins = edges.slice(1).map((to, i) => ({ from: edges[i]!, to, count: 0 }))
  let at = 0
  for (const value of all) {
    if (bins.length === 0 || (isGiven && (value < edges[0]! || value > edges[edges.length - 1]!))) continue
    while (at < bins.length - 1 && value >= bins[at]!.to) at++
    // The highest value belongs to the last bin, and not to one after it.
    bins[at]!.count++
  }
  return bins
}

/** The bins of some values, from the lowest to the highest, with round ends. A bin with no value in it is there with a count of zero. */
export const of = (values: ArrayLike<number>, options: Options = {}): ReadonlyArray<Bin> => {
  const all = Float64Array.from(values).filter(Number.isFinite).sort()
  if (options.edges !== undefined) {
    if (options.edges.some((edge, i, edges) => i > 0 && !(edge > edges[i - 1]!))) throw new RangeError("Bins.of: edges have to go up")
    return counted(all, options.edges, true)
  }
  const [low, high] = [all.find((value) => options.isInTens !== true || value > 0), all[all.length - 1]]
  if (low === undefined || high === undefined) return []
  if (options.isInTens === true) {
    const edges: Array<number> = []
    for (let ten = Math.floor(Math.log10(low)); edges.length === 0 || edges[edges.length - 1]! <= high; ten++) {
      for (const part of [1, 2, 5]) edges.push(Number(`${part}e${ten}`))
    }
    const [first, last] = [edges.findLastIndex((edge) => edge <= low), edges.findIndex((edge) => edge > high)]
    return counted(all, edges.slice(first, last + 1), true)
  }
  if (low === high) return [{ from: low, to: low + (Math.abs(low) * 1e-3 || 1), count: all.length }]
  const at = (part: number) => all[Math.floor((all.length - 1) * part)]!
  const width = (2 * (at(0.75) - at(0.25))) / Math.cbrt(all.length)
  const wanted = Math.min(5000, options.count ?? Math.min(60, Math.max(5, width > 0 ? (high - low) / width : Math.sqrt(all.length))))
  const step = stepOf(low, high, wanted)
  const edges = ticks(...nice(low, high, step), wanted, step, 10_000)
  return edges.length < 2 ? [{ from: low, to: high, count: all.length }] : counted(all, edges, false)
}

/** What is in a bin, in words, with the unit once where both ends have the same: 100–200ms, and 500ms–1s. */
export const text = ({ from, to }: Pick<Bin, "from" | "to">, format: Write): string => {
  const [first, last] = [from, to].map((value) => (typeof format === "function" ? format(value) : format.write(value))) as [string, string]
  const unit = /\D*$/.exec(last)![0]
  return `${unit !== "" && /\D*$/.exec(first)![0] === unit ? first.slice(0, -unit.length) : first}–${last}`
}
