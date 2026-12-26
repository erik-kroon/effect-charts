/**
 * The parts of a whole, as a pie or a ring, with their names, amounts and shares beside it. The names are a table, so nobody has
 * to measure an angle. For more than a few parts, or parts of nearly the same size, a `Ranking` is easier to read.
 *
 * ```ts
 * Pie(h, { props: { shares, label: "Visits by browser", hole: true } })
 * ```
 *
 * What stands in the hole and beside the pie is a prop, as in a `Figure`: `false` leaves it out, and a function draws it in your way. `pieOf` makes a
 * pie with only the parts that you give it.
 */
import * as Schema from "effect/Schema"
import * as UiSchema from "effect/ui/UiSchema"
import type * as View from "effect/ui/View"
import { Html } from "effect/ui/html"
import * as Draw from "./Draw.ts"
import { follow } from "./Follow.ts"
import { chosen, partOf, passed } from "./internal/look.ts"
import type { Followed } from "./Followed.ts"
import { holeOf, slicesOf, wide } from "./internal/slices.ts"
import { SharesSchema } from "./Shares.ts"

const PieMessage = UiSchema.TaggedEnum({
  FollowedPie: { followed: passed<Followed>() },
  FocusedPie: {},
  BlurredPie: {},
  PressedKey: { key: Schema.String },
  PointedAtName: { name: Schema.NullOr(Schema.String) }
})
type PieMessage = typeof PieMessage.Type

export const PieEvents = UiSchema.TaggedEnum({
  /** A person reads another part, or none. `rows` are its indexes in the rows given to `Shares.make`. */
  Read: { name: Schema.NullOr(Schema.String), rows: Schema.Array(Schema.Number) },
  /** A click, a tap or Enter on a part. */
  Pressed: { name: Schema.String, rows: Schema.Array(Schema.Number) }
})

/** What stands in the hole of a ring. */
export type Middle = (h: Html.H<never>, read: Draw.PieRead) => View.Input<never> | ReadonlyArray<View.Input<never>>
/** What stands beside a pie. Give each name what `onPoint` makes of it, so that pointing at one reads it. */
export type Names = (h: Html.H<PieMessage>, named: Draw.Named<PieMessage>) => View.Input<PieMessage> | ReadonlyArray<View.Input<PieMessage>>

const PieProps = Schema.Struct({
  shares: SharesSchema,
  /** What the pie shows, for a screen reader. */
  label: Schema.String,
  /** Whether it is a ring, or how much of it the hole is, from 0 to 1. `true` is 0.7. */
  hole: Schema.optionalKey(Schema.Union([Schema.Boolean, Schema.Number])),
  /** What stands in the hole: the whole, or the part that is read. It is SVG, in a drawing of 200 by 200. */
  middle: partOf<Middle>(),
  /** What stands beside the pie. Leave it out only where your page has the names and the amounts in another way. */
  names: partOf<Names>(),
  /** The sample of a colour beside a name. */
  sample: partOf<Draw.ShareSample>()
})

/** What the person reads with. Each ends only what it began, since word that the pointer left the pie can come after it is on a name. */
const By = Schema.Literals(["pie", "names", "keys"])

const still = {}

/** The parts of a pie, beside its slices. */
export interface PieParts {
  readonly middle?: Middle
  readonly names?: Names
  readonly sample?: Draw.ShareSample
}

/**
 * A pie with the parts that you give, under a name of its own. An app that uses only this one does not carry the others.
 *
 * ```ts
 * export const Gauge = pieOf("Gauge", { middle: ourAmount })
 * ```
 */
export const pieOf = <const Name extends string>(name: Name, own: PieParts) => Html.component({
  name,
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
    const { label, shares } = h.props
    const [middle, names] = [chosen(h.props.middle, own.middle), chosen(h.props.names, own.names)]
    const hole = holeOf(h.props.hole)
    const { words } = shares
    if (shares.isEmpty) return h.div.class("ec-figure").children(h.p.class("ec-nothing").children(words.empty))
    const slices = slicesOf(shares, hole)
    // What was read can be gone from new data.
    const read = slices.some(({ share }) => share.name === model.read) ? model.read : null
    const position = Math.max(0, slices.findIndex(({ share }) => share.name === read))
    const said = slices[position]?.share
    const all = { name: words.total, text: shares.totalText }
    const share = read === null ? undefined : said
    const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]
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
                .attrs({ ...Draw.shareColor(share), d, "data-share": share.name, "data-faded": read !== null && read !== share.name ? "" : undefined })
            ),
            ...(hole > 0 && middle ? Draw.listOf(middle(h as unknown as Html.H<never>, { name: (share ?? all).name, text: (share ?? all).text, share, hole })) : [])
          )
        ),
      ...(names ? Draw.listOf<PieMessage>(names(h as unknown as Html.H<PieMessage>, { shares, label, read, sample: chosen(h.props.sample, own.sample), onPoint: (name) => PieMessage.PointedAtName({ name }) })) : [])
    )
  }
})

// An app that makes its own pie does not carry this one.
export const Pie = /* @__PURE__ */ pieOf("effect-charts/Pie", { middle: Draw.middle, names: Draw.names, sample: Draw.shareSample })
