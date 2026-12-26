// The space between two values. It comes with the mark, so that a chart with no range does not carry it.
import type { YScale } from "../Scale.ts"
import { extent } from "./blocks.ts"
import type { Column } from "./path.ts"
import { below } from "./path.ts"

/** A column that was read from the rows, and what is known of it. */
export interface Read {
  readonly values: Column
  readonly unknown: number
  readonly absent: Uint8Array | undefined
  readonly estimated: Uint8Array | undefined
  readonly extent: readonly [number, number] | undefined
  /** The other end of a range: its values, and where they stand. */
  readonly low?: { readonly values: Column; readonly places: Column; readonly extent: Read["extent"] }
}

/** A range with one end that nobody knows is not known. A column of the caller stays as it is. */
export const ranged = (one: Read, { values: other }: Read, scale: Pick<YScale, "place"> | undefined): Read => {
  const isKnown = (i: number) => !Number.isNaN(one.values[i]! + other[i]!)
  const [values, lows] = [one.values, other].map((all) => all.map((value, i) => (isKnown(i) ? value : NaN))) as [Column, Column]
  const range = [0, values.length] as const
  return {
    ...one,
    values,
    unknown: values.reduce((sum, value, i) => sum + (value !== value && one.absent?.[i] !== 1 ? 1 : 0), 0),
    extent: extent(values, range),
    low: {
      values: lows,
      extent: extent(lows, range),
      // The lower end can be zero, which a scale of tens does not have. The range then goes on below the plot.
      places: scale === undefined ? lows : lows.map((value) => {
        const place = scale.place(value)
        return value === value && place !== place ? below : place
      })
    }
  }
}
