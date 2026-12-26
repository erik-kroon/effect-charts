// Marks that stand on zero or on each other. It comes with areas and bars, so that a chart of lines does not carry it.
import type { Series } from "../Chart.ts"
import { sameEverywhere } from "./blocks.ts"
import type { Column } from "./path.ts"

/** Where a mark starts and ends, where its line goes, and the rows where it is the outermost of its stack. */
export type Span = Pick<Series, "low" | "high" | "edge" | "ends">

export type Stacked = Pick<Series, "kind" | "stack">

const stackKey = ({ kind, stack }: Stacked): string | undefined => (stack === undefined ? undefined : `${kind} ${stack}`)

/** What the marks of a stack stand on so far, above and below zero, and which mark is the last on each side: its index and one. */
interface Stack {
  readonly tops: readonly [up: Column, down: Column]
  readonly outer: readonly [up: Int32Array, down: Int32Array]
}

/** Puts the marks of each stack on each other. What is above zero and what is below grow away from it on their own. */
export const stacked = (marks: ReadonlyArray<Stacked>, values: ReadonlyArray<Column>, length: number, floor: number): ReadonlyArray<Span> => {
  const zero = sameEverywhere(new Float64Array(marks.some(({ kind }) => kind === "area" || kind === "bar") ? length : 0).fill(floor))
  const stacks = new Map<string | undefined, Stack>()
  const spans = marks.map((mark, index) => {
    const own = values[index]!
    if (mark.kind !== "area" && mark.kind !== "bar") return { low: own, high: own }
    const key = stackKey(mark)
    if (key === undefined) return { low: zero, high: own }
    const { outer, tops } = stacks.get(key) ??
      { tops: [new Float64Array(length), new Float64Array(length)] as const, outer: [new Int32Array(length), new Int32Array(length)] as const }
    if (!stacks.has(key)) stacks.set(key, { tops, outer })
    const low = new Float64Array(length)
    const high = new Float64Array(length)
    for (let i = 0; i < length; i++) {
      const value = own[i]!
      const side = value < 0 ? 1 : 0
      const top = tops[side]
      low[i] = top[i]!
      high[i] = top[i]! + value
      if (value === value) top[i] = high[i]!
      if (value < 0 || value > 0) outer[side][i] = index + 1
    }
    return { low, high }
  })
  return spans.map((span, index) => {
    const own = values[index]!
    const stack = stacks.get(stackKey(marks[index]!))
    if (stack === undefined) return { ...span, edge: span.high, ends: undefined }
    // A part of nothing has no edge. It would be a line on the top of the part under it, in the wrong colour.
    const isNone = (i: number) => !(Math.abs(own[i]!) > 0)
    if (marks[index]!.kind !== "bar") return { ...span, edge: span.high.map((at, i) => (isNone(i - 1) && isNone(i) && isNone(i + 1) ? NaN : at)), ends: undefined }
    const { outer: [up, down] } = stack
    const ends = values[index]!.map((value, i) =>
      (value < 0 ? down : up)[i] === index + 1 ? 1 : 0
    )
    return { ...span, edge: span.high, ends: Uint8Array.from(ends) }
  })
}
