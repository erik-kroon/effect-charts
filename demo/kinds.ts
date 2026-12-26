import { Result, Schema } from "effect"
import { Bins, Chart, Dots, Format, Grid, Log, Notes, Shares, Spec, Zone } from "../src/index.ts"

// One working example for each kind of chart that Maple draws, by the names that it has for them. All data is made up.

const hour = 3_600_000
const start = Date.UTC(2026, 11, 14, 8)
const zone = Zone.make("Europe/Stockholm")
const locale = "en-GB"
const hours = Array.from({ length: 48 }, (_, i) => start + i * hour)
const curve = "smooth"

/** The same made-up numbers on every run. From 0 to 1. */
const some = (i: number, seed: number) => {
  const all = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453
  return all - Math.floor(all)
}
/** A day that goes up and down, with some noise. From 0 to 1. */
const daily = (i: number, seed: number) => 0.5 + 0.32 * Math.sin((i / 24) * 2 * Math.PI + seed) + 0.18 * (some(i, seed) - 0.5)

const byHour = { x: Chart.time<number>((at) => at, { every: "hour" }), zone, locale }
const milliseconds = Format.duration(locale)
const chart = (title: string, chart: Chart.Chart): Spec.Drawing => ({ type: "chart", title, chart })

/** What a language model writes. */
export const written: Schema.Json = {
  type: "chart",
  title: "Errors after the release",
  x: { field: "at", kind: "time", every: "hour" },
  y: { step: 1 },
  marks: [{ kind: "line", field: "checkout", name: "Checkout", curve: "smooth" }, { kind: "line", field: "search", name: "Search", curve: "smooth" }],
  events: [{ name: "Release 42", at: "2026-12-14T15:00" }],
  rows: Array.from({ length: 14 }, (_, i) => ({
    at: `2026-12-14T${String(8 + i).padStart(2, "0")}:00`,
    checkout: i < 7 ? 2 + (i % 3) : 9 + ((i * 5) % 7),
    search: 4 + ((i * 3) % 4)
  }))
}

/** What a language model writes when it counts by name. */
export const ranked: Schema.Json = {
  type: "ranking",
  title: "Slowest routes",
  format: "milliseconds",
  rows: [["/checkout", 1840], ["/search", 960], ["/account/orders", 720], ["/", 310], ["/api/prices", 120], ["/health", null]]
    .map(([name, value]) => ({ name: String(name), value: value as number | null }))
}

const drawn = (spec: Schema.Json) => Result.getOrThrow(Spec.make(Schema.decodeUnknownSync(Spec.Spec)(spec)))

const durations = Array.from({ length: 4000 }, (_, i) => 40 * Math.exp(1.1 * Math.sqrt(-2 * Math.log(some(i, 1) || 0.5)) * Math.cos(2 * Math.PI * some(i, 2))))
const bins = Bins.of(durations.filter((each) => each < 400), { count: 40 })

const severities = [["Error", "critical"], ["Warning", "warning"], ["Info", "#257de0"], ["Debug", "#8a8a8a"]] as const
const cost = [["Traces", 3.1], ["Logs", 1.9], ["Metrics", 0.8]] as const
const days = Array.from({ length: 31 }, (_, i) => Date.UTC(2026, 11, 1 + i))
/** What was spent until the end of a day. From the 21st on it is what will be spent at this rate. */
const spent = (day: number, rate: number, seed: number) =>
  Array.from({ length: day + 1 }, (_, i) => rate * (i < 20 ? 0.7 + 0.6 * some(i, seed) : 1)).reduce((all, each) => all + each, 0)

const services = ["checkout", "search", "accounts", "prices", "mail", "a-service-with-a-name-that-is-far-too-long"]
const buckets = Array.from({ length: 48 }, (_, i) => start + i * hour)

export const kinds: ReadonlyArray<{ readonly kind: string; readonly drawing: Spec.Drawing }> = [
  { kind: "ToolSeries", drawing: drawn(written) },
  {
    kind: "Pie",
    drawing: {
      type: "pie",
      title: "Visits by browser",
      hole: true,
      shares: Shares.make([["Chrome", 5120], ["Safari", 2904], ["Firefox", 811], ["Edge", 640], ["Samsung", 212], ["Opera", 90], ["Brave", 71], ["Arc", 60], ["Vivaldi", 22]] as const, {
        name: ([name]) => name,
        value: ([, value]) => value,
        locale
      })
    }
  },
  {
    kind: "NumericHistogram",
    drawing: chart("How long requests take", Chart.make(bins, {
      x: Chart.number((bin) => bin.from, { to: (bin) => bin.to, format: milliseconds }),
      y: { step: 1 },
      locale,
      marks: [Chart.bar({ name: "Requests", y: (bin) => bin.count })]
    }))
  },
  {
    kind: "CategoricalHistogram",
    drawing: chart("Requests by status", Chart.make([["200", 48210], ["201", 3120], ["304", 9100], ["404", 610], ["429", 74], ["500", 12]] as const, {
      x: Chart.category(([name]) => name),
      y: { scale: Log.log },
      locale,
      marks: [Chart.bar({ name: "Requests", y: ([, count]) => count })]
    }))
  },
  {
    kind: "QueryBuilderArea",
    drawing: chart("Requests by region", Chart.make(hours, {
      ...byHour,
      marks: ["eu-north", "us-east", "ap-south"].map((name, k) =>
        Chart.area({ name, curve, y: (_, i) => Math.round(900 * daily(i, k)), estimate: { name: "So far", when: (_, i) => i === hours.length - 1 } })
      )
    }))
  },
  {
    kind: "QueryBuilderBar",
    drawing: chart("Jobs by queue", Chart.make(hours.slice(0, 24), {
      ...byHour,
      y: { step: 1 },
      marks: ["mail", "reports", "sync"].map((name, k) => Chart.bar({ name, stack: "jobs", y: (_, i) => Math.round(60 * daily(i, k * 2)) }))
    }))
  },
  {
    kind: "Occurrences",
    drawing: chart("How often it happened", Chart.make(hours, {
      ...byHour,
      y: { step: 1 },
      marks: [Chart.bar({ name: "Times", color: "#e23d3e", y: (_, i) => (i > 14 && i < 30 ? Math.round(8 * some(i, 3)) : 0) })],
      notes: Notes.make({ events: [{ name: "Came back in release 41", at: hours[15]!, color: "#e23d3e" }, { name: "Fixed in release 42", at: hours[30]!, color: "#008a17" }] })
    }))
  },
  {
    kind: "LogsVolume",
    drawing: chart("Log lines by severity", Chart.make(hours, {
      ...byHour,
      marks: severities.map(([name, color], k) => Chart.bar({ name, color, stack: "lines", y: (_, i) => Math.round([9, 40, 420, 260][k]! * daily(i, k)) }))
    }))
  },
  {
    kind: "InfraMetric",
    drawing: chart("Memory by container", Chart.make(hours.filter((_, i) => i < 18 || i > 23), {
      ...byHour,
      y: { format: Format.bytes(locale) },
      marks: ["web", "worker", "proxy"].map((name, k) => Chart.area({ name, stack: "memory", y: (_, i) => [740, 420, 90][k]! * 1024 ** 2 * (0.8 + 0.4 * daily(i, k)) })),
      notes: Notes.make({
        rules: [{ name: "Limit", y: 1.75 * 1024 ** 3 }],
        events: [{ name: "Deploy 7f3a", at: hours[30]! }]
      })
    }))
  },
  {
    kind: "BenchOverview",
    drawing: chart("Throughput of each run", Chart.make(Array.from({ length: 12 }, (_, i) => `run ${i + 1}`), {
      x: Chart.category((name) => name),
      y: { format: Format.number(locale, " op/s") },
      locale,
      marks: [Chart.line({ name: "New", y: (_, i) => 5200 + 260 * i * some(i, 4) }), Chart.line({ name: "Old", y: (_, i) => 3100 + 240 * some(i, 5) })]
    }))
  },
  {
    kind: "FixedMetric: throughput",
    drawing: chart("Throughput", Chart.make(hours, {
      ...byHour,
      y: { format: Format.number(locale, " req/s") },
      marks: [Chart.area({ name: "Requests", curve, y: (_, i) => 310 * daily(i, 1), estimate: { name: "So far", when: (_, i) => i === hours.length - 1 } })]
    }))
  },
  {
    kind: "FixedMetric: error rate",
    drawing: chart("Error rate", Chart.make(hours, {
      ...byHour,
      y: { format: Format.percent(locale) },
      marks: [Chart.area({ name: "Errors", color: "#e23d3e", y: (_, i) => 0.004 + (i > 20 && i < 26 ? 0.05 : 0.006) * some(i, 6) })]
    }))
  },
  {
    kind: "FixedMetric: latency",
    drawing: chart("Latency", Chart.make(hours, {
      ...byHour,
      y: { format: milliseconds },
      marks: ([["P99", 620], ["P95", 280], ["P50", 70]] as const).map(([name, level], k) => Chart.line({ name, curve, y: (_, i) => level * (0.6 + 0.6 * daily(i, k)) }))
    }))
  },
  {
    kind: "FixedMetric: Apdex",
    drawing: chart("Apdex", Chart.make(hours, {
      ...byHour,
      y: { domain: [0, 1] },
      marks: [Chart.line({ name: "Apdex", color: "#008a17", y: (_, i) => 0.97 - (i > 20 && i < 26 ? 0.4 : 0.04) * some(i, 6) })]
    }))
  },
  {
    kind: "AlertRule",
    drawing: chart("Error rate against its alert", Chart.make(hours, {
      ...byHour,
      y: { format: Format.percent(locale) },
      marks: [Chart.line({ name: "Error rate", y: (_, i) => (i > 36 && i < 40 ? null : 0.01 + (i > 18 && i < 27 ? 0.06 : 0.012) * some(i, 8)) })],
      notes: Notes.make({
        rules: [{ name: "Critical", y: 0.05, color: "critical" }, { name: "Warning", y: 0.03, color: "warning" }, { name: "Usual", y: 0.004, to: 0.02, color: "good" }],
        periods: [{ name: "Incident", from: hours[20]!, to: hours[27]!, color: "#e23d3e" }, { name: "Held back", from: hours[8]!, to: hours[12]! }]
      })
    }))
  },
  {
    kind: "StackedBreakdown",
    drawing: chart("Traffic by cache status", Chart.make(hours, {
      ...byHour,
      y: { format: Format.bytes(locale, "second") },
      marks: ["Hit", "Miss", "Expired", "Other"].map((name, k) => Chart.area({ name, stack: "traffic", y: (_, i) => [9, 3, 1.2, 0.5][k]! * 1024 ** 2 * daily(i, k / 3) }))
    }))
  },
  {
    kind: "AnalyticsTraffic",
    drawing: chart("Visitors and page views", Chart.make(days, {
      x: Chart.time((at) => at, { every: "day" }),
      locale,
      marks: [
        Chart.area({ name: "Page views", curve, y: (at, i) => Math.round(([0, 6].includes(new Date(at).getUTCDay()) ? 2100 : 4200) * (0.9 + 0.3 * some(i, 9))) }),
        Chart.area({ name: "Visitors", curve, y: (at, i) => Math.round(([0, 6].includes(new Date(at).getUTCDay()) ? 900 : 1700) * (0.9 + 0.3 * some(i, 10))) })
      ]
    }))
  },
  {
    kind: "PlanetScaleMetric",
    drawing: chart("Replica lag", Chart.make(hours, {
      ...byHour,
      y: { format: (value, exactness) => milliseconds.write(value * 1000, exactness) },
      marks: [Chart.line({ name: "Lag", y: (_, i) => (i > 30 && i < 34 ? null : 0.2 + (i === 12 ? 4 : 0.5) * some(i, 11)) })],
      notes: Notes.make({ events: [{ name: "New replica", at: hours[34]! }] })
    }))
  },
  {
    kind: "AnomalySignal",
    drawing: chart("A sudden rise in errors", Chart.make(hours, {
      ...byHour,
      marks: [Chart.area({ name: "Errors", y: (_, i) => Math.round((i > 28 && i < 37 ? 160 : 28) * (0.7 + 0.6 * some(i, 12))) })],
      notes: Notes.make({
        rules: [{ name: "Threshold", y: 90, color: "#e23d3e" }, { name: "Usual", y: 27 }],
        periods: [{ name: "Anomaly", from: hours[29]!, to: hours[37]!, color: "#e23d3e" }]
      })
    }))
  },
  {
    kind: "SpendCumulative",
    drawing: chart("Spent in December", Chart.make(days, {
      x: Chart.time((at) => at, { every: "day" }),
      y: { format: Format.money("en-US", "USD") },
      marks: cost.map(([name, rate], k) =>
        Chart.area({ name, stack: "cost", y: (_, i) => Math.round(spent(i, rate, k)), estimate: { name: "Expected", when: (_, i) => i > 19 } })
      ),
      notes: Notes.make({ rules: [{ name: "Budget", y: 200 }] }),
      locale
    }))
  },
  {
    kind: "Heatmap",
    drawing: {
      type: "heatmap",
      title: "Errors by service and hour",
      grid: Grid.make(
        services.flatMap((service, k) =>
          buckets.map((at, i) => ({ service, at, errors: k === 4 && i < 5 ? null : Math.round(120 * some(i, k) * (i % 24 > 2 && i % 24 < 11 ? 1 : 0.3) * (k === 0 ? 2 : 1) - 12 * k) }))
        ).map((cell) => ({ ...cell, errors: cell.errors === null ? null : Math.max(0, cell.errors) })),
        { column: Chart.time((cell) => cell.at, { every: "hour" }), row: (cell) => cell.service, value: (cell) => cell.errors, name: "Errors", zone, locale }
      )
    }
  },
  { kind: "Ranked, from a language model", drawing: drawn(ranked) }
]

const lastYear = (i: number) => 212_000 + 9_000 * i + 26_000 * Math.sin(i * 1.7)

/** What the kinds above do not show. */
export const more: ReadonlyArray<Spec.Drawing> = [
  chart("Revenue against last year and the budget", Chart.make(Array.from({ length: 12 }, (_, i) => i), {
    x: Chart.time((month) => Date.UTC(2026, month), { every: "month" }),
    y: { format: Format.money("sv-SE", "SEK") },
    locale: "sv-SE",
    marks: [
      Chart.bar({ name: "2026", y: (i) => Math.round(lastYear(i) * (1.08 + 0.05 * Math.sin(i))), estimate: { name: "Prognos", when: (i) => i > 9 } }),
      Chart.line({ name: "2025", y: (i) => Math.round(lastYear(i)), color: "#8a8a8a", width: 1.5 }),
      Chart.line({ name: "Budget", y: (i) => 240_000 + 11_000 * i, dash: true, width: 1.5 })
    ]
  })),
  chart("Half of all requests take this long", Chart.make(hours, {
    ...byHour,
    y: { format: milliseconds },
    marks: [
      Chart.band({ name: "From p25 to p75", low: (_, i) => 60 + 50 * daily(i, 1), high: (_, i) => 130 + 160 * daily(i, 1), curve }),
      Chart.line({ name: "p50", y: (_, i) => 90 + 100 * daily(i, 1), curve })
    ]
  })),
  chart("Twelve hosts", Chart.make(hours, {
    ...byHour,
    y: { format: Format.percent(locale), name: "Processor" },
    marks: Array.from({ length: 12 }, (_, k) => Chart.line({ name: `host-${k + 1}`, y: (_, i) => 0.06 * k + 0.25 * daily(i, k) }))
  })),
  {
    type: "heatmap",
    title: "Change since yesterday",
    grid: Grid.make(["Mon", "Tue", "Wed", "Thu", "Fri"].flatMap((day, i) => ["Orders", "Visits", "Returns"].map((what, k) => ({ day, what, change: Math.round(40 * Math.sin(i * 2 + k)) / 100 }))), {
      column: (cell) => cell.day,
      row: (cell) => cell.what,
      value: (cell) => cell.change,
      format: Format.percent(locale),
      name: "Change"
    })
  }
]

/** Rows that do not follow each other. */
export const scattered = chart("Size against time", Chart.make(Array.from({ length: 5000 }, (_, i) => i), {
  x: Chart.number((i) => 5 + 900 * some(i, 20) ** 2, { format: Format.number(locale, " kB") }),
  y: { format: milliseconds },
  locale,
  marks: [
    Dots.dot({ name: "Cached", y: (i) => (i % 3 === 0 ? undefined : 20 + 60 * some(i, 21) + 90 * some(i, 20) ** 2) }),
    Dots.dot({ name: "Not cached", y: (i) => (i % 3 === 0 ? 120 + 80 * some(i, 22) + 420 * some(i, 20) ** 2 : undefined) })
  ]
}))
