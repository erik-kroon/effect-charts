import type { HtmlPlay } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import type { Followed } from "../src/index.ts"

/** What the pointer does, or what a browser says of the size, told to a plot of the page: the one that `where` finds, or the only one. */
export const hear = (play: Pick<HtmlPlay.HtmlPlay<never, never, never>, "fire">, followed: Followed, where: Locator.Locator = Locator.attr("role", "slider")) =>
  play.fire(where, "followed" as never, { detail: followed } as never)
