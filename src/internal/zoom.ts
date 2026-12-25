// The part of x that is in view, and how it changes.
import type { Window } from "../Scene.ts"

/** A window of at least `least`, inside `whole`. `null` when it would be all of it. */
export const kept = ({ from, to }: Window, whole: Window, least: number): Window | null => {
  const all = whole.to - whole.from
  const wide = Math.min(all, Math.max(least, to - from))
  if (!(wide < all * 0.999999999)) return null
  // One that is too narrow grows on both sides.
  const start = to - from < least ? (from + to) / 2 - wide / 2 : from
  const inside = Math.min(whole.to - wide, Math.max(whole.from, start))
  return { from: inside, to: inside + wide }
}

/** The window `by` times as wide, with the same place under `at`. */
export const scaled = ({ from, to }: Window, at: number, by: number): Window => ({ from: at - (at - from) * by, to: at + (to - at) * by })

/** The window moved just so far that a place is in it, a tenth of it from the edge. */
export const moved = (window: Window, at: number): Window => {
  if (at >= window.from && at <= window.to) return window
  const wide = window.to - window.from
  const from = at < window.from ? at - wide * 0.1 : at - wide * 0.9
  return { from, to: from + wide }
}

export const isSame = (one: Window | null, other: Window | null): boolean =>
  one === other || (one !== null && other !== null && one.from === other.from && one.to === other.to)

/** From the first place of both to the last. */
export const union = (one: Window | null, other: Window): Window =>
  one === null ? other : { from: Math.min(one.from, other.from), to: Math.max(one.to, other.to) }

/** What a person chose, or `null` when new data is all beside it. Else they would look at nothing, and not know why. */
export const partOf = (window: Window | null, whole: Window | null): Window | null =>
  window !== null && whole !== null && window.to > whole.from && window.from < whole.to ? window : null
