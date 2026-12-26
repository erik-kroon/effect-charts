// The slices of a pie or a ring. Plain data, that works on a server.
import { widthOf } from "../Scale.ts"
import type { Share, Shares } from "../Shares.ts"
import { shortened } from "./labels.ts"

/** The size of the drawing. Its places are parts of this. */
export const wide = 200

/** Where a turn of the whole stands, from 0 at the top and with the clock. */
const at = (turn: number, radius: number): string => {
  const angle = turn * 2 * Math.PI
  const round = (value: number) => Math.round(value * 100) / 100 + 0
  return `${round(wide / 2 + Math.sin(angle) * radius)} ${round(wide / 2 - Math.cos(angle) * radius)}`
}

/** What stands in the hole of a ring, as large as there is room for. The hole is narrower where the words are than across its middle. */
export const inHole = (hole: number, amount: string, name: string): { readonly size: number; readonly name: string } => {
  const room = wide * hole * 0.86
  // The amount is bold, and in some fonts that is a third wider than usual.
  return { size: Math.min(24, Math.round((room * 120) / (widthOf(amount) * 1.3)) / 10), name: shortened(name, room * 0.9) }
}

/** How much of a pie its hole is. `true` is the usual one, and one with no ring left would be nothing. */
export const holeOf = (hole: boolean | number = false): number => (hole === true ? 0.7 : Math.min(0.99, Math.max(0, Number(hole))))

export interface Slice {
  readonly share: Share
  readonly from: number
  readonly to: number
  readonly d: string
}

/** The slices of a pie, or of a ring with a hole. */
export const slicesOf = ({ all, isEmpty }: Shares, hole: number): ReadonlyArray<Slice> => {
  if (isEmpty) return []
  const [outer, inner] = [wide / 2 - 4, (wide / 2 - 4) * hole]
  let from = 0
  return all.filter(({ part }) => part > 0).map((share) => {
    const start = from
    const to = Math.min(1, from + share.part)
    from = to
    const isLarge = to - start > 0.5 ? 1 : 0
    // One slice that is all of it starts and ends at the same place, so it is drawn as two halves.
    const arc = (radius: number, a: number, b: number, turn: 0 | 1) =>
      b - a > 0.9999 || a - b > 0.9999
        ? `A${radius} ${radius} 0 1 ${turn} ${at((a + b) / 2, radius)}A${radius} ${radius} 0 1 ${turn} ${at(b, radius)}`
        : `A${radius} ${radius} 0 ${isLarge} ${turn} ${at(b, radius)}`
    const d = inner === 0
      ? to - start > 0.9999
        ? `M${at(0, outer)}${arc(outer, 0, 1, 1)}Z`
        : `M${wide / 2} ${wide / 2}L${at(start, outer)}${arc(outer, start, to, 1)}Z`
      : `M${at(start, outer)}${arc(outer, start, to, 1)}L${at(to, inner)}${arc(inner, to, start, 0)}Z`
    return { share, from: start, to, d }
  })
}
