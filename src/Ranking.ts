/**
 * Named amounts as bars from the left, the largest first. It is a table, so a screen reader reads it like any other, and it has
 * no state.
 *
 * ```ts
 * Ranking(h, shares, "Slowest pages", { onPress: ({ rows }) => Message.OpenedPage({ row: rows[0] }) })
 * ```
 *
 * What stands in a row can be yours, as in a `Figure`: `false` leaves it out, and a function draws it in your way.
 *
 * ```ts
 * Ranking(h, shares, "Slowest pages", { height: 4, radius: 2, amount: (h, { text }) => h.strong(text) })
 * ```
 */
import type * as View from "effect/ui/View"
import type { Html } from "effect/ui/html"
import { colored } from "./internal/style.ts"
import type { Share, Shares } from "./Shares.ts"

/** What stands in a row. `part` is how long its bar is, from 0 to 1, of the longest one. */
export type RowPart = (h: Html.H<never>, share: Share, part: number) => View.Input<never> | ReadonlyArray<View.Input<never>>

export interface RankingOptions<out M> {
  /** What a press on a row says. The name of each is then a button. */
  readonly onPress?: (share: Share) => M
  /** How high a bar is, in pixels: 8. And how round its corners are: 3. */
  readonly height?: number
  readonly radius?: number
  /** The bar. It is SVG, as wide as its cell and as high as `height`, in the colour of its row as `currentColor`. It is not heard. */
  readonly bar?: false | RowPart
  /** What stands in the place of the name. A screen reader hears it, so it is always there. */
  readonly name?: RowPart
  /** What stands in the place of the amount. Leave it out only where the row says it in another way, such as in its name. */
  readonly amount?: false | RowPart
}

const barOf = (height: number, radius: number): RowPart => (h, _, part) =>
  // Zero has no bar. What nobody knows says so in words.
  part > 0 && h.rect.attrs({ width: `${Math.max(0.4, Math.round(part * 10_000) / 100)}%`, height: String(height), rx: String(radius), fill: "currentColor" })

export const Ranking = <M>(h: Html.H<M>, { all }: Shares, label: string, options: RankingOptions<M> = {}) => {
  const { amount = (_, { text }) => text, height = 8, name = (_, { name }) => name, onPress, radius = 3 } = options
  const { bar = barOf(height, radius) } = options
  const most = all.reduce((most, { value }) => Math.max(most, value ?? 0), 0)
  return h.div.class("ec-figure ec-narrows").children(
    // On a narrow page its rows are laid out anew, and some browsers then forget that this is a table. So it says it itself.
    h.table.class("ec-ranking").attr("role", "table").children(
      h.caption(label),
      h.tbody.attr("role", "rowgroup").children(
        all.map((share) => {
          const { color, tone, value } = share
          const drawn = (part: false | RowPart) => (part ? [part(h as unknown as Html.H<never>, share, most > 0 ? (value ?? 0) / most : 0)].flat() : []) as ReadonlyArray<View.Input<M>>
          return h.tr.key(share.name).attrs({ role: "row", "data-missing": value === null ? "" : undefined }).children(
            h.th.attrs({ scope: "row", role: "rowheader" }).children(
              ...(onPress === undefined ? drawn(name) : [h.button.class("ec-open").attr("type", "button").on("click", onPress(share)).children(...drawn(name))])
            ),
            bar && h.td.attr("aria-hidden", "true").children(
              h.svg.attrs({ width: "100%", height: String(height), overflow: "visible", ...(tone === 0 && color === undefined ? { "data-tone": "0" } : colored(color, color === undefined ? 1 : undefined)) })
                .children(...drawn(bar))
            ),
            amount && h.td.attr("role", "cell").children(...drawn(amount))
          )
        })
      )
    )
  )
}
