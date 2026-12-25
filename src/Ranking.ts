/**
 * Named amounts as bars from the left, the largest first. It is a table, so a screen reader reads it like any other, and it has
 * no state.
 *
 * ```ts
 * Ranking(h, shares, "Slowest pages")
 * ```
 */
import type { Html } from "effect/ui/html"
import type { Shares } from "./Shares.ts"

export const Ranking = <M>(h: Html.H<M>, { all }: Shares, label: string) => {
  const most = all.reduce((most, { value }) => Math.max(most, value ?? 0), 0)
  return h.div.class("ec-figure").children(
    h.table.class("ec-ranking").children(
      h.caption(label),
      h.tbody.children(
        all.map(({ color, name, text, tone, value }) =>
          h.tr.key(name).attr("data-missing", value === null ? "" : undefined).children(
            h.th.attr("scope", "row").children(name),
            h.td.attr("aria-hidden", "true").children(
              h.svg.attrs({ width: "100%", height: "12", ...(color === undefined ? { "data-tone": tone === 0 ? "0" : "1" } : { color }) })
                .children(
                  value !== null &&
                    h.rect.attrs({
                      // A known zero is a thin line, so nobody takes it for an amount that is missing.
                      width: most === 0 ? "2" : `${Math.max(0.4, Math.round((value / most) * 10_000) / 100)}%`,
                      height: "12",
                      rx: "3",
                      fill: "currentColor"
                    })
                )
            ),
            h.td(text)
          )
        )
      )
    )
  )
}
