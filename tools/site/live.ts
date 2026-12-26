// The charts of the documents, alive: each stands over the code that makes it. The rows are made up, and the code is that of `examples/`.
import { Effect, Layer, Schema } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { Chart, Figure, Format, Heatmap, Pie, Ranking, Shares, Theme } from "effect-charts"
import { Dashboard } from "../../examples/dashboard.ts"
import { CashPage, cashOf } from "../../examples/finished.ts"
import { drawing, image, view as fromJson } from "../../examples/from-json.ts"
import { brand, compared } from "../../examples/looks.ts"
import { Sales } from "../../examples/own-look.ts"
import { Calendar, heat, ranked, ring } from "../../examples/other-kinds.ts"
import { chartOf as partsOf, own, Trend } from "../../examples/parts.ts"

const hour = 3_600_000
const day = 24 * hour
/** A number from 0 to 1 that looks like chance, and is the same each time. */
const some = (i: number, seed = 1) => {
  const part = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453
  return part - Math.floor(part)
}
const list = <A>(length: number, of: (i: number) => A): ReadonlyArray<A> => Array.from({ length }, (_, i) => of(i))

// What the short examples take from the app that they stand in.
const start = Date.UTC(2026, 11, 24)
const rows = list(24, (i) => ({ at: new Date(start + i * hour), value: i === 15 ? null : Math.round((0.35 + 0.3 * Math.sin(i / 3) + 0.2 * some(i)) * 100) / 100 }))
const buckets = ["over 1 s", "300 ms to 1 s", "100 to 300 ms", "under 100 ms"]
Object.assign(globalThis, {
  rows,
  cells: list(48, (i) => buckets.map((bucket, k) => ({ at: start + i * 300_000, bucket, count: Math.round([3, 14, 60, 150][k]! * (0.4 + some(i, k)) * (i > 20 && i < 28 ? [6, 3, 1, 0.5][k]! : 1)) }))).flat(),
  errors: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].flatMap((weekday, k) => list(24, (i) => ({ weekday, hour: String(i).padStart(2, "0"), count: Math.round(some(i, k) * (k > 4 ? 3 : 14) * (i > 7 && i < 19 ? 1 : 0.2)) }))),
  durations: Float64Array.from(list(3000, (i) => 40 * Math.exp(Math.sqrt(-2 * Math.log(some(i, 1) || 0.5)) * Math.cos(2 * Math.PI * some(i, 2))))),
  loadRows: (from: number, to: number, every: number) =>
    Effect.succeed(list(Math.floor((to - from) / every), (i) => from + i * every).map((at) => {
      const i = Math.round(at / 60_000)
      return { at, p95: Math.round(180 + 90 * Math.sin(i / 180) + 60 * some(i, 3)), errors: Math.floor(4 * some(i, 4) ** 3) }
    })).pipe(Effect.delay("400 millis"))
})
const pieces = await import("../../examples/pieces.ts")

const months = (count: number) => list(count, (i) => ({ start: new Date(Date.UTC(2026, i)), at: new Date(Date.UTC(2026, i)), cash: i === 4 ? null : Math.round(210_000 + 24_000 * i + 60_000 * Math.sin(i * 1.3)), isForecast: i > 8 }))
const days = list(40, (i) => ({ at: new Date(Date.UTC(2026, 10, 1 + i)), sales: i === 12 ? null : Math.round(820 + 9 * i + 240 * Math.sin(i / 3) + 90 * some(i)), result: Math.round(260 * Math.sin(i / 2.2) + 120 * (some(i, 2) - 0.4)) }))
const shops = Chart.make(list(12, (i) => i), {
  x: Chart.time((i) => Date.UTC(2026, i), { every: "month" }),
  marks: ["Stockholm", "Gothenburg", "Malmö"].map((name, k) => Chart.bar({ name, stack: "shops", y: (i) => Math.round([420, 260, 180][k]! * (0.7 + 0.03 * i + 0.4 * some(i, k))) }))
})
const budget = Chart.make(list(12, (i) => i), {
  x: Chart.time((i) => Date.UTC(2026, i), { every: "month" }),
  marks: [Chart.area({ name: "Cash", y: (i) => Math.round(400 + 30 * i + 70 * Math.sin(i)) }), Chart.line({ name: "Budget", dash: true, y: (i) => 420 + 26 * i })]
})
const shares = Shares.make([["Search", 5120], ["Direct", 2904], ["Social", 811], ["Email", 640], ["Referral", 212]] as const, { name: ([name]) => name, value: ([, value]) => value })
const customers = Shares.make([["Exempelbolaget Norr AB", 812_400], ["Exempelbolaget Söder AB", 304_100], ["Exempelbolaget Väst AB", 98_000]] as const, { name: ([name]) => name, value: ([, value]) => value, format: Format.money("en-IE", "EUR") })
const x = Chart.time<(typeof rows)[number]>((row) => row.at, { every: "hour" })

type H = Html.H<any>
const figure = (h: H, chart: Chart.Chart, label: string) => Figure(h, { key: label, props: { chart, label } })

/** New rows come, and the chart moves on. */
const Live = Html.component({ name: "Live", model: Schema.Number, message: Schema.Literal("ClickedMore") }).make({
  init: () => 60,
  update: ($) => ($.model >= 300 ? 60 : $.model + 20),
  view: (h, count) => {
    const at = Float64Array.from(list(count, (i) => start + i * 60_000))
    return h.div.children(
      h.button.class("more").attr("type", "button").on("click", "ClickedMore").children("20 rows more"),
      Figure(h, { props: { chart: pieces.chartOf(at, at.map((_, i) => Math.round(90 + 40 * Math.sin(i / 11) + 25 * some(i))), count), label: "Requests" } })
    )
  }
})

/** What stands over the first code under each heading. */
const views: Record<string, (h: H) => ReadonlyArray<unknown>> = {
  "a-finished-chart": (h) => [CashPage(h, { props: { cash: cashOf(months(12)) } })],
  "a-chart-as-json-and-as-an-image": (h) => [fromJson(h, Effect.runSync(drawing))],
  marks: (h) => [figure(h, pieces.against(x, [Chart.line({ name: "CPU", y: (row) => row.value })]), "CPU")],
  "values-and-their-words": (h) => [figure(h, pieces.cashPerMonth(months(12)), "Cash per month")],
  "language-clock-and-words": (h) => [figure(h, pieces.inSwedish(x, [Chart.area({ name: "Beläggning", y: (row) => row.value })]), "Beläggning")],
  "reading-pressing-and-zooming": (h) => [pieces.pressed(h, pieces.against(x, [Chart.area({ name: "Latency", y: (row) => row.value })])), pieces.customers(h, customers)],
  "charts-that-belong-together": (h) => [Dashboard(h, { props: { day: { from: start, to: start + day }, period: null }, onEmit: () => undefined })],
  "live-data": (h) => [Live(h, {})],
  "the-look": (h) => [h.div.key("brand").class("brand").children(compared(h as never, budget)), compared(h as never, budget)],
  "every-part-is-yours": (h) => [h.div.key("own").children(own(h as never, partsOf(days, 900))), Trend(h, { props: { chart: budget, label: "Trend" } })],
  "the-other-kinds-are-yours-too": (h) => [ring(h as never, shares), ranked(h as never, shares), heat(h as never, pieces.week()), Calendar(h, { props: { grid: pieces.week(), label: "Only the cells" } })],
  "a-look-of-your-own": (h) => [Sales(h, { props: { sales: shops } })],
  "heatmaps-histograms-and-the-rest": (h) => [
    Heatmap(h, { key: "heat", props: { grid: pieces.heat(), label: "How long requests take" } }),
    Heatmap(h, { key: "week", props: { grid: pieces.week(), label: "Errors in a week" } }),
    figure(h, pieces.histogram(), "How long requests take, counted"),
    Pie(h, { key: "pie", props: { shares, label: "Visits", hole: true } }),
    Ranking(h, shares, "Visits")
  ],
  images: (h) => [h.img.attrs({ alt: "The chart from JSON as an image", src: `data:image/svg+xml,${encodeURIComponent(Effect.runSync(image))}` })]
}

const sheet = new CSSStyleSheet()
sheet.replaceSync(Theme.css(brand, ".brand"))
document.adoptedStyleSheets.push(sheet)

for (const place of document.querySelectorAll<HTMLElement>("[data-live]")) {
  const view = views[place.dataset.live!]!
  const Shown = Html.component({ name: `Live ${place.dataset.live}`, model: Schema.Null, message: Schema.Any }).make({
    init: () => null, update: ($) => $.model, view: (h) => h.div.class("live").children(view(h).map((each, i) => h.div.key(String(i)).class("one").children(each as never)))
  })
  void Effect.runFork(Layer.launch(BrowserHost.mount(Shown, {}, place)))
}
