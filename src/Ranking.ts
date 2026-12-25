/**
 * Named amounts as bars from the left, the largest first. It is a table, so a screen reader reads it like any other, and it has
 * no state.
 *
 * ```ts
 * Ranking(h, shares, "Slowest pages", { onPress: ({ rows }) => Message.OpenedPage({ row: rows[0] }) })
 * ```
 */
import type { Html } from "effect/ui/html"
import { colored } from "./internal/style.ts"
import type { Share, Shares } from "./Shares.ts"

export interface RankingOptions<out M> {
  /** What a press on a row says. The name of each is then a button. */
  readonly onPress?: (share: Share) => M
}

export const Ranking = <M>(h: Html.H<M>, { all }: Shares, label: string, { onPress }: RankingOptions<M> = {}) => {
  const most = all.reduce((most, { value }) => Math.max(most, value ?? 0), 0)
  return h.div.class("ec-figure ec-narrows").children(
    // On a narrow page its rows are laid out anew, and some browsers then forget that this is a table. So it says it itself.
    h.table.class("ec-ranking").attr("role", "table").children(
      h.caption(label),
      h.tbody.attr("role", "rowgroup").children(
        all.map((share) => {
          const { color, name, text, tone, value } = share
          return h.tr.key(name).attrs({ role: "row", "data-missing": value === null ? "" : undefined }).children(
            h.th.attrs({ scope: "row", role: "rowheader" }).children(
              onPress === undefined ? name : h.button.class("ec-open").attr("type", "button").on("click", onPress(share)).children(name)
            ),
            h.td.attr("aria-hidden", "true").children(
              h.svg.attrs({ width: "100%", height: "12", ...(tone === 0 && color === undefined ? { "data-tone": "0" } : colored(color, color === undefined ? 1 : undefined)) })
                .children(
                  // Zero has no bar. What nobody knows says so in words.
                  value !== null && value > 0 &&
                    h.rect.attrs({
                      width: `${Math.max(0.4, Math.round((value / most) * 10_000) / 100)}%`,
                      height: "12",
                      rx: "3",
                      fill: "currentColor"
                    })
                )
            ),
            h.td.attr("role", "cell").children(text)
          )
        })
      )
    )
  )
}
