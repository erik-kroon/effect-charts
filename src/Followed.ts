/**
 * What `follow` tells about an element, as a Schema for the message of an app that follows one of its own:
 *
 * ```ts
 * const Message = UiSchema.TaggedEnum({ Followed: { followed: Followed } })
 * ```
 */
import * as Schema from "effect/Schema"
import * as UiSchema from "effect/ui/UiSchema"

const onPage = { isRight: Schema.optionalKey(Schema.Boolean), above: Schema.optionalKey(Schema.NullOr(Schema.Number)) }

/** `across` and `down` are from 0 to 1, from the top left corner of the element. */
export const Followed = UiSchema.TaggedEnum({
  /** `letters` is how large its letters are, against the usual 12 pixels. */
  Resized: { width: Schema.Number, height: Schema.Number, letters: Schema.optionalKey(Schema.Number) },
  /** It has no size when it comes into the page, as in a tab that is not shown. */
  Unsized: {},
  /** Whether it can be seen, or is nearly on the screen. Until this is told, it can. */
  Seen: { isSeen: Schema.Boolean },
  /**
   * `isAgain` is a pointer that stands still while what is under it moves. `isRight` says that the element stands in the right half of
   * the page, so that something wider than it has more room to the left. `above` is how many pixels of the screen are over the element,
   * when that is little.
   */
  Moved: { across: Schema.Number, down: Schema.Number, isAgain: Schema.optionalKey(Schema.Boolean), ...onPage },
  /** The focus came, or a key was pressed: where the element stands then. */
  Placed: onPage,
  Left: {},
  /** A drag goes on. It may go to the left, so `from` can be more than `to`. */
  Dragged: { from: Schema.Number, to: Schema.Number },
  /** The drag has ended where it is. */
  Dropped: {},
  /** The drag has ended and is to be forgotten: Escape, or the browser took the pointer. */
  GaveUp: {},
  /** The wheel, or two fingers on a trackpad. `by` is how much more is in view, and `sideways` a part of what is in view. */
  Wheeled: { across: Schema.Number, by: Schema.Number, sideways: Schema.Number },
  /** The wheel has been still for a moment. */
  Rested: {},
  /** All of it is in view again, and only a part was before. */
  Unzoomed: {},
  PressedTwice: {},
  /** A click or a tap, and not the end of a drag. */
  Pressed: { across: Schema.Number, down: Schema.Number, isTouch: Schema.optionalKey(Schema.Boolean) }
})
export type Followed = typeof Followed.Type
