// The part of x that is in view, and how it changes.
import type { Window } from "../Scene.ts"

export const isSame = (one: Window | null, other: Window | null): boolean =>
  one === other || (one !== null && other !== null && one.from === other.from && one.to === other.to)

/** From the first place of both to the last. */
export const union = (one: Window | null, other: Window): Window =>
  one === null ? other : { from: Math.min(one.from, other.from), to: Math.max(one.to, other.to) }

/** What a person chose, or `null` when new data is all beside it. Else they would look at nothing, and not know why. */
export const partOf = (window: Window | null, whole: Window | null): Window | null =>
  window !== null && whole !== null && window.to > whole.from && window.from < whole.to ? window : null

/** The part that a drag has marked so far. It can go to the left. */
export const spanOf = (drag: { readonly start: number; readonly end: number } | null): Window | null =>
  drag === null ? null : { from: Math.min(drag.start, drag.end), to: Math.max(drag.start, drag.end) }
