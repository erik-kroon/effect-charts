import { assert, layer } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Chart, Dots, Figure, Followed, GroupEvents, PlotEvents, PlotGroup, Zone, zoom } from "../src/index.ts"
import { hear } from "./follow.ts"

// Many hands on two charts of a group: pointers, keys, wheels, new data, and a chart that comes and goes, in an order that nobody would
// think of. The orders are always the same ones, so a failure can be run again.

const rowsOf = (count: number, from = 0) => Array.from({ length: count }, (_, i) => from + i)
const marks = [Chart.line({ name: "A", y: (x: number) => x }), Chart.line({ name: "B", y: (x: number) => 2 * x })]
const bars = [Chart.bar({ name: "A", stack: "s", y: (x: number) => x % 7 }), Chart.bar({ name: "B", stack: "s", y: (x: number) => (x % 5 === 0 ? null : -x) })]
const hour = 3_600_000
const start = Date.UTC(2026, 9, 24)
const at = (count: number, from = 0) => Chart.make(rowsOf(count, from), { x: Chart.number((x) => x), marks })

/** The charts that can be loaded in a group. The second chart of the group always has the first of them. */
const loads: Readonly<Record<string, ReadonlyArray<Chart.Chart>>> = {
  numbers: [at(101), at(61, 20), at(101, 30), at(101, 900), at(0), at(1, 50)],
  "hours in bars": [[48, 0], [30, 10], [48, 200], [1, 5]].map(([count, from]) =>
    Chart.make(rowsOf(count!, from), { x: Chart.time((i) => start + i * hour, { to: (i) => start + (i + 1) * hour }), zone: Zone.make("Europe/Stockholm"), marks: bars })),
  names: [[40, 0], [5, 0], [40, 7]].map(([count, from]) => Chart.make(rowsOf(count!, from), { x: Chart.category((i) => `n${i}`), marks: bars })),
  "one kind and another": [at(101), Chart.make(rowsOf(48), { x: Chart.time((i) => start + i * hour), marks }), Chart.make(rowsOf(30), { x: Chart.category((i) => `n${i}`), marks }), Chart.make(rowsOf(60), { x: Chart.number((x) => x), marks: [Dots.dot({ name: "A", y: (x: number) => (x * 37) % 60 })] })]
}
const plotOf = (name: string) => HtmlLocator.role("slider", { name })
const Told = Schema.Struct({ who: Schema.String, event: Schema.Union([PlotEvents, GroupEvents]) })
const Message = UiSchema.TaggedEnum({ Told: { told: Told }, Toggled: {}, Loaded: { which: Schema.Number } })

const App = Html.component({ name: "App", props: Schema.Struct({ data: Schema.Array(Chart.ChartSchema), zoom: Schema.Boolean }), model: Schema.Struct({ hasTwo: Schema.Boolean, which: Schema.Number }), message: Message, events: Told }).make({
  init: () => ({ hasTwo: true, which: 0 }),
  update: ($, message) =>
    message._tag === "Told" ? $.emit(message.told) : message._tag === "Toggled" ? $.evolve({ hasTwo: !$.model.hasTwo }) : $.evolve({ which: message.which }),
  view: (h, { hasTwo, which }) =>
    h.div.children(
      h.button.class("toggle").on("click", Message.Toggled()).children("Toggle"),
      ...h.props.data.map((_, i) => h.button.key(`data ${i}`).class(`data-${i}`).on("click", Message.Loaded({ which: i })).children("Load")),
      PlotGroup(h, {
        props: { zoom: h.props.zoom && zoom },
        onEmit: (event) => Message.Told({ told: { who: "group", event } }),
        view: () =>
          h.div.children(
            Figure(h, { key: "one", props: { chart: h.props.data[which]!, label: "one" }, onEmit: (event) => Message.Told({ told: { who: "one", event } }) }),
            hasTwo && Figure(h, { key: "two", props: { chart: h.props.data[0]!, label: "two" }, onEmit: (event) => Message.Told({ told: { who: "two", event } }) })
          )
      })
    )
})

layer(TestHost.layer(), { buildPerTest: true })("a group", (it) => {
  /** `HANDS=100` tries that many orders of each. */
  const rounds = Number(process.env.HANDS ?? 10)
  for (const [name, data] of Object.entries(loads)) for (const zoom of [true, false]) {
    it.effect(`is told nothing twice, never moves by itself, and keeps nothing when nobody is there: ${name}, ${zoom ? "with" : "without"} zoom`, () =>
      Effect.gen(function*() {
        let state = Number(process.env.SEED ?? 1) * 7919
        const random = () => {
          state = (state * 1664525 + 1013904223) >>> 0
          return state / 2 ** 32
        }
        const pick = <A>(all: ReadonlyArray<A>): A => all[Math.floor(random() * all.length)]!
        const hundredth = () => Math.round(random() * 100) / 100
        for (let round = 0; round < rounds; round++) {
          const steps: Array<string> = []
          const play = yield* HtmlPlay.make(App, { data, zoom })
          let hasTwo = true
          let focused: string | undefined
          let pressed = ""
          const hand = (who: string, followed: typeof Followed.Type) => {
            steps.push(`${who} ${JSON.stringify(followed)}`)
            return hear(play, followed, plotOf(who))
          }
          /** A wheel comes to rest long before a hand is on the other chart. */
          let turning: string | undefined
          const rest = Effect.suspend(() => {
            const who = turning
            turning = undefined
            return who === undefined ? Effect.void : hand(who, Followed.Rested())
          })
          const blur = Effect.suspend(() => {
            if (focused === undefined) return Effect.void
            const who = focused
            focused = undefined
            steps.push(`blur ${who}`)
            return play.blur(plotOf(who))
          })
          const zoomed = () => play.root.emitted.filter(({ event }) => event._tag === "Zoomed").length
          for (let step = 0; step < 14; step++) {
            const who = hasTwo ? pick(["one", "two"]) : "one"
            if (turning !== undefined && turning !== who) yield* rest
            const before = zoomed()
            pressed = ""
            const [across, down] = [hundredth(), hundredth()]
            const what = pick(["move", "move", "again", "left", "drag", "drop", "wheel", "rest", "focus", "focus", "key", "key", "key", "blur", "toggle", "data"])
            if (what === "move") yield* hand(who, Followed.Moved({ across, down }))
            else if (what === "again") yield* hand(who, Followed.Moved({ across, down, isAgain: true }))
            else if (what === "left") yield* hand(who, Followed.Left())
            else if (what === "drag") yield* hand(who, Followed.Dragged({ from: across, to: down }))
            else if (what === "drop") yield* hand(who, Followed.Dropped())
            else if (what === "wheel" && zoom) yield* hand(who, Followed.Wheeled({ across, by: pick([0.5, 0.9, 1, 3]), sideways: pick([0, 0.2, -0.3]) })).pipe(Effect.tap(() => Effect.sync(() => (turning = who))))
            else if (what === "rest") yield* rest
            else if (what === "blur") yield* blur
            else if (what === "focus" && focused !== who && play.root.get(plotOf(who)).attrs?.["tabindex"] === "0") {
              yield* blur
              focused = who
              steps.push(`focus ${who}`)
              yield* play.focus(plotOf(who))
            } else if (what === "key" && focused === who) {
              pressed = pick(["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", ...(zoom ? ["+", "-", "0"] : [])])
              steps.push(`${pressed} on ${focused}`)
              yield* play.keydown(plotOf(focused), pressed)
            } else if (what === "toggle") {
              yield* blur
              hasTwo = !hasTwo
              if (turning === "two") turning = undefined
              steps.push("toggle two")
              yield* play.click(Locator.className("toggle"))
            } else if (what === "data") {
              yield* blur
              const which = Math.floor(random() * data.length)
              steps.push(`load ${which}`)
              yield* play.click(Locator.className(`data-${which}`))
            }
            const after = steps.join("; ")
            // Only a hand that zooms, or a key that goes out of view, moves what is in view.
            if (!zoom || ["move", "again", "left", "focus", "blur", "toggle", "data"].includes(what)) assert.strictEqual(zoomed(), before, `it moved by itself after ${after}`)
            for (const each of hasTwo ? ["one", "two"] : ["one"]) {
              const plot = play.root.get(plotOf(each))
              const numberOf = (name: string) => Number(plot.attrs?.[name] ?? NaN)
              const boxes = Locator.all(plot, Locator.className("ec-reading")).length
              assert.isAtMost(boxes, 1, `there are two boxes on ${each} after ${after}`)
              if (numberOf("aria-valuemax") > 0) {
                assert.isTrue(numberOf("aria-valuenow") >= numberOf("aria-valuemin") && numberOf("aria-valuenow") <= numberOf("aria-valuemax"), `${each} says row ${plot.attrs?.["aria-valuenow"]} after ${after}`)
                // Who did something last is the one who reads. A dot can be far from the pointer, and then none is read.
                if (what === "move" && each === who && !after.includes("load 3") && numberOf("aria-valuenow") > 0 && play.root.all(Locator.className("ec-marked")).length === 0) {
                  assert.strictEqual(boxes, 1, `the pointer reads nothing on ${each} after ${after}`)
                }
                // Who moves with the keys sees where they are.
                if (each === focused && pressed.length > 1 && play.root.all(Locator.className("ec-marked")).length === 0) assert.strictEqual(boxes, 1, `the keys read nothing on ${each} after ${after}`)
              }
            }
            for (const { attrs = {}, text = "" } of Locator.elements(play.root.container)) {
              assert.notMatch([text, ...Object.values(attrs)].join(" "), /NaN|undefined|Infinity/, `after ${after}`)
            }
          }
          for (const who of hasTwo ? ["one", "two"] : ["one"]) {
            for (const last of [Followed.GaveUp(), Followed.Rested(), Followed.Left()]) yield* hand(who, last)
          }
          yield* blur
          for (const name of ["ec-reading", "ec-chip", "ec-cursor", "ec-marked"]) {
            assert.deepStrictEqual(play.root.all(Locator.className(name)).length, 0, `${name} is left after ${steps.join("; ")}`)
          }
          for (const who of ["one", "two", "group"]) {
            for (const tag of ["Read", "Zoomed"]) {
              const own = play.root.emitted.filter((told) => told.who === who && told.event._tag === tag).map(({ event }) => JSON.stringify(event))
              own.forEach((each, i) => assert.notStrictEqual(each, own[i - 1], `${who} is told twice after ${steps.join("; ")}`))
              // A chart that went away while it was read could not tell it.
              if (tag === "Read" && who !== "two" && own.length > 0) assert.include(own.at(-1), '"x":null', `${who} is not told that nobody reads after ${steps.join("; ")}`)
            }
          }
        }
      }))
  }
})
