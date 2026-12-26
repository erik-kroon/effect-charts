/**
 * The parts of a whole, as a pie or a ring, with their names, amounts and shares beside it. The names are a table, so nobody has
 * to measure an angle. For more than a few parts, or parts of nearly the same size, a `Ranking` is easier to read.
 *
 * ```ts
 * Pie(h, { props: { shares, label: "Visits by browser", hole: true } })
 * ```
 */
import * as Schema from "effect/Schema"
import * as UiSchema from "effect/ui/UiSchema"
import { Html } from "effect/ui/html"
import { follow } from "./Follow.ts"
import { passed } from "./internal/look.ts"
import type { Followed } from "./Followed.ts"
import { colored } from "./internal/style.ts"
import { inHole, slicesOf, wide } from "./internal/slices.ts"
import type { Share } from "./Shares.ts"
import { SharesSchema } from "./Shares.ts"

const PieMessage = UiSchema.TaggedEnum({
  FollowedPie: { followed: passed<Followed>() },
  FocusedPie: {},
  BlurredPie: {},
  PressedKey: { key: Schema.String },
  PointedAtName: { name: Schema.NullOr(Schema.String) }
})

export const PieEvents = UiSchema.TaggedEnum({
  /** A person reads another part, or none. `rows` are its indexes in the rows given to `Shares.make`. */
  Read: { name: Schema.NullOr(Schema.String), rows: Schema.Array(Schema.Number) },
  /** A click, a tap or Enter on a part. */
  Pressed: { name: Schema.String, rows: Schema.Array(Schema.Number) }
})

const PieProps = Schema.Struct({
  shares: SharesSchema,
  /** What the pie shows, for a screen reader. */
  label: Schema.String,
  /** Whether it is a ring. The whole then stands in the middle, or the part that is read. */
  hole: Schema.optionalKey(Schema.Boolean)
})

/** What the person reads with. Each ends only what it began, since word that the pointer left the pie can come after it is on a name. */
const By = Schema.Literals(["pie", "names", "keys"])

const holeOf = (hole: boolean | undefined) => (hole === true ? 0.7 : 0)

const still = {}

export const Pie = Html.component({
  name: "effect-charts/Pie",
  props: PieProps,
  model: Schema.Struct({ read: Schema.NullOr(Schema.String), by: By }),
  message: PieMessage,
  events: PieEvents
}).make({
  init: () => ({ read: null, by: "pie" as const }),
  update: ($, message) => {
    const { model, props } = $
    const slices = slicesOf(props.shares, holeOf(props.hole))
    const now = slices.findIndex(({ share }) => share.name === model.read)
    const rowsOf = (name: string | null) => slices.find(({ share }) => share.name === name)?.share.rows ?? []
    const go = (name: string | null, by: typeof By.Type) => {
      const next = $.evolve({ read: name, by })
      return name === model.read ? next : next.emit(PieEvents.Read({ name, rows: rowsOf(name) }))
    }
    const press = (name: string | undefined) => (name === undefined ? model : $.set(model).emit(PieEvents.Pressed({ name, rows: rowsOf(name) })))
    const under = (across: number, down: number) => {
      const [x, y] = [across - 0.5, down - 0.5]
      const away = Math.hypot(x, y) * 2
      // The hole and the corners belong to no part.
      if (away > 1 || away < holeOf(props.hole)) return undefined
      const turn = (Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1
      return slices.find(({ from, to }) => turn >= from && turn < to)?.share.name
    }
    return PieMessage.match(message, {
      FollowedPie: ({ followed }) => {
        if (followed._tag === "Left") return model.by === "pie" ? go(null, "pie") : model
        if (followed._tag === "Pressed") return press(under(followed.across, followed.down))
        return followed._tag === "Moved" ? go(under(followed.across, followed.down) ?? null, "pie") : model
      },
      FocusedPie: () => (model.read === null ? go(slices[0]?.share.name ?? null, "keys") : model),
      BlurredPie: () => go(null, "keys"),
      PressedKey: ({ key }) => {
        if (key === "Escape") return go(null, "keys")
        if (key === "Enter") return press(slices[now]?.share.name)
        const last = slices.length - 1
        // It goes around, as the pie does.
        const next = key === "Home" ? 0 : key === "End" ? last : key === "ArrowRight" || key === "ArrowDown" ? (now + 1) % slices.length : now <= 0 ? last : now - 1
        return go(slices[next]?.share.name ?? null, "keys")
      },
      PointedAtName: ({ name }) => {
        if (name === null && model.by !== "names") return model
        return go(slices.some(({ share }) => share.name === name) ? name : null, "names")
      }
    })
  },
  view: (h, model) => {
    const { hole, label, shares } = h.props
    const { words } = shares
    if (shares.isEmpty) return h.div.class("ec-figure").children(h.p.class("ec-nothing").children(words.empty))
    const slices = slicesOf(shares, holeOf(hole))
    // What was read can be gone from new data.
    const read = slices.some(({ share }) => share.name === model.read) ? model.read : null
    const position = Math.max(0, slices.findIndex(({ share }) => share.name === read))
    const said = slices[position]?.share
    const all = { name: words.total, text: shares.totalText }
    const middle = read === null || said === undefined ? all : said
    const inside = inHole(holeOf(true), middle.text, middle.name)
    const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]
    const tone = ({ color, tone }: Share) => colored(color, color === undefined ? tone : undefined)
    return h.div.class("ec-figure ec-pie").children(
      follow(h.div.class("ec-round"), still, (followed) => PieMessage.FollowedPie({ followed })).attrs({
        role: "slider",
        // Amounts that are all zero have no slices to go through.
        tabindex: said === undefined ? undefined : "0",
        "aria-label": label,
        "aria-valuemin": said === undefined ? "0" : "1",
        "aria-valuemax": String(slices.length),
        "aria-valuenow": said === undefined ? "0" : String(position + 1),
        "aria-valuetext": said === undefined ? `${all.name}: ${all.text}` : `${said.name}: ${said.text}, ${said.partText}`
      })
        .on("focus", PieMessage.FocusedPie())
        .on("blur", PieMessage.BlurredPie())
        .on(
          "keydown",
          ({ alt, ctrl, key, meta }) =>
            !alt && !ctrl && !meta && (keys.includes(key) || ((key === "Escape" || key === "Enter") && read !== null)) ? PieMessage.PressedKey({ key }) : undefined,
          { preventDefault: true }
        )
        .children(
          h.svg.attrs({ viewBox: `0 0 ${wide} ${wide}`, width: "100%", height: "100%", "aria-hidden": "true" }).children(
            said === undefined && h.circle.class("ec-nought").attrs({ cx: "50%", cy: "50%", r: String(wide / 2 - 5), fill: "none", stroke: "currentColor", "stroke-opacity": "0.3", "stroke-width": "2" }),
            ...slices.map(({ d, share }) =>
              h.path.key(share.name).class("ec-slice")
                .attrs({ ...tone(share), d, "data-share": share.name, "data-faded": read !== null && read !== share.name ? "" : undefined })
            ),
            ...(hole === true
              ? [
                h.svgText.key("amount").class("ec-amount").attrs({ x: "50%", y: "50%", dy: "0.1em", "text-anchor": "middle", "font-size": String(inside.size) }).children(middle.text),
                h.svgText.key("name").class("ec-tick").attrs({ x: "50%", y: "50%", dy: "1.6em", "text-anchor": "middle", "font-size": "12" }).children(inside.name)
              ]
              : [])
          )
        ),
      h.table.class("ec-table ec-names").children(
        h.caption(label),
        h.tbody.children(
          shares.all.map((share) =>
            h.tr.key(share.name).attrs({ "data-near": read === share.name ? "" : undefined })
              // A finger has left as soon as it is lifted, so what it read stays until it taps the same name again.
              .on("pointerenter", ({ pointerType }) => PieMessage.PointedAtName({ name: pointerType === "touch" && read === share.name ? null : share.name }))
              .on("pointerleave", ({ pointerType }) => (pointerType === "touch" ? undefined : PieMessage.PointedAtName({ name: null })))
              .children(
                h.th.attr("scope", "row").children(
                  h.svg.class("ec-sample").attrs({ ...tone(share), width: "10", height: "10", "aria-hidden": "true" })
                    .children(h.rect.attrs({ width: "10", height: "10", rx: "2.5", fill: "currentColor" })),
                  share.name
                ),
                h.td(share.text),
                h.td(share.partText)
              )
          )
        )
      )
    )
  }
})
