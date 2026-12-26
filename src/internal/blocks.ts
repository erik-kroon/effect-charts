// The lowest and the highest of every 32 values, and of every 1,024, so that a zoom does not read a million of them for each step. It is
// worked out once for a column, when it has many values.
import type { Column, Range } from "./path.ts"

/** How many values a block has, as a power of two. */
export const shift = 5
export const size = 1 << shift

export interface Blocks {
  /** The lowest and the highest known value of each block. Where nobody knows any, the lowest is above the highest. */
  readonly low: Column
  readonly high: Column
  /** Whether a value of a block is not known. Such a block has to be read value by value. */
  readonly hasGap: Uint8Array
  /** The same for every 32 blocks, for the lowest and the highest of very many. */
  readonly wide: { readonly low: Column; readonly high: Column }
  /** How many values of the whole column nobody knows. */
  readonly unknown: number
}

/** With fewer values than this, reading them all is as fast. */
export const least = 1 << 14

const known = new WeakMap<Column, Blocks>()

/** The lowest and the highest of every 32 of some lows and highs. */
const widened = (low: Column, high: Column) => {
  const count = Math.ceil(low.length / size)
  const [lows, highs] = [new Float64Array(count).fill(Infinity), new Float64Array(count).fill(-Infinity)]
  for (let i = 0; i < low.length; i++) {
    const at = i >> shift
    if (low[i]! < lows[at]!) lows[at] = low[i]!
    if (high[i]! > highs[at]!) highs[at] = high[i]!
  }
  return { low: lows, high: highs }
}

/** The blocks of a column. What is left over at its end has none. */
export const blocksOf = (ys: Column): Blocks | undefined => {
  if (ys.length < least) return undefined
  const found = known.get(ys)
  if (found !== undefined) return found
  const count = ys.length >> shift
  const [low, high, hasGap] = [new Float64Array(count), new Float64Array(count), new Uint8Array(count)]
  let unknown = 0
  for (let block = 0; block < count; block++) {
    const from = block << shift
    const to = from + size
    // With no question for each value, a computer has nothing to guess. That is twice as fast, and NaN goes through to the end.
    let lowest = ys[from]!
    let highest = lowest
    for (let i = from + 1; i < to; i++) {
      const y = ys[i]!
      lowest = Math.min(lowest, y)
      highest = Math.max(highest, y)
    }
    if (lowest !== lowest) {
      hasGap[block] = 1
      lowest = Infinity
      highest = -Infinity
      for (let i = from; i < to; i++) {
        const y = ys[i]!
        if (y !== y) unknown++
        if (y < lowest) lowest = y
        if (y > highest) highest = y
      }
    }
    low[block] = lowest
    high[block] = highest
  }
  for (let i = count << shift; i < ys.length; i++) if (ys[i] !== ys[i]) unknown++
  const made = { low, high, hasGap, wide: widened(low, high), unknown }
  known.set(ys, made)
  return made
}

/** Forgets a column of the caller, who may have written new values into it since. */
export const forget = (ys: Column): void => void known.delete(ys)

/** Says of a column that it has the same value everywhere, so that nobody has to read it. */
export const sameEverywhere = (ys: Column): Column => {
  if (ys.length >= least) {
    const count = ys.length >> shift
    const same = new Float64Array(count).fill(ys[0]!)
    known.set(ys, { low: same, high: same, hasGap: new Uint8Array(count), wide: widened(same, same), unknown: 0 })
  }
  return ys
}

/** The lowest and the highest known value of a range, or `undefined` when none is known. */
export const extent = (ys: Column, [first, last]: Range): readonly [number, number] | undefined => {
  const blocks = last - first < least ? undefined : blocksOf(ys)
  let low = Infinity
  let high = -Infinity
  /** Reads some of the values, or of the lows and highs. */
  const read = (lows: Column, highs: Column, from: number, to: number) => {
    for (let i = from; i < to; i++) {
      if (lows[i]! < low) low = lows[i]!
      if (highs[i]! > high) high = highs[i]!
    }
  }
  if (blocks === undefined) read(ys, ys, first, last)
  else {
    const [from, to] = [Math.ceil(first / size), Math.min(blocks.low.length, last >> shift)]
    const [start, stop] = [Math.ceil(from / size), to >> shift]
    read(ys, ys, first, from << shift)
    read(ys, ys, to << shift, last)
    if (start < stop) {
      read(blocks.low, blocks.high, from, start << shift)
      read(blocks.wide.low, blocks.wide.high, start, stop)
      read(blocks.low, blocks.high, stop << shift, to)
    } else read(blocks.low, blocks.high, from, to)
  }
  return low <= high ? [low, high] : undefined
}

/** Where a value stands in a block. An app can have written over it since, and a search with no end would stop the page. */
export const placeIn = (ys: Column, block: number, value: number): number => {
  const start = block << shift
  let i = start
  while (i < start + size && ys[i] !== value) i++
  return i < start + size ? i : start
}
