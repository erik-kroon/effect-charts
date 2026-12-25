// Which part of x is in view, and how it moves. Pure functions of a window and the whole.
import type { Window } from "../Scene.ts"

/** A window that stays inside the whole, or `null` when it is all of it. `least` is the smallest that it gets. */
export const kept = ({ from, to }: Window, whole: Window, least: number): Window | null => {
  const all = whole.to - whole.from
  const wide = Math.min(all, Math.max(least, to - from))
  if (!(wide < all * (1 - 1e-9))) return null
  // One that was too small grows from its middle.
  const start = to - from < least ? (from + to) / 2 - wide / 2 : from
  const first = Math.min(whole.to - wide, Math.max(whole.from, start))
  return { from: first, to: first + wide }
}

/** The window made larger or smaller around a place that stays where it is. */
export const scaled = ({ from, to }: Window, at: number, by: number): Window => ({
  from: at - (at - from) * by,
  to: at + (to - at) * by
})

/** The window moved so that a place is in it, with some room, or as it was when the place is in it already. */
export const moved = (window: Window, at: number): Window => {
  if (at >= window.from && at <= window.to) return window
  const wide = window.to - window.from
  const from = at < window.from ? at - wide * 0.1 : at - wide * 0.9
  return { from, to: from + wide }
}

/** Whether two windows show the same. */
export const isSame = (one: Window | null, other: Window | null): boolean =>
  one === other || (one !== null && other !== null && one.from === other.from && one.to === other.to)
