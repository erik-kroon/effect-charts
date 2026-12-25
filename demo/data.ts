import { Chart } from "../src/index.ts"

// Made-up amounts of a made-up company.

const months = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03"]
const start = (month: string) => new Date(`${month}-01T00:00:00Z`)
const kr = (amount: number) => `${amount.toLocaleString("sv-SE")} kr`

const cashRows = months.map((month, i) => ({ month, amount: [412300, 389120, 455010, 430760, 512480, 498200, 471930, 540015, 602450, 588700, 634120, 610400, 655000, 702000, 748000][i]!, isForecast: i > 11 }))

export const cash = Chart.make(cashRows, {
  x: Chart.time((row) => start(row.month)),
  locale: "sv-SE",
  marks: [Chart.area({ name: "Utfall", y: (row) => row.amount, text: (row) => kr(row.amount), curve: "smooth", estimate: { name: "Prognos", when: (row) => row.isForecast } })]
})

const resultRows = months.slice(0, 12).map((month, i) => ({ month, income: [310, 95, 344, 372, 390, 410, 280, 402, 455, 470, 498, 520][i]! * 1000, costs: [260, 281, 270, null, 300, 322, 240, 330, 338, 351, 360, 402][i]! }))

export const result = Chart.make(resultRows, {
  x: Chart.time((row) => start(row.month)),
  locale: "sv-SE",
  missing: "Saknas",
  marks: [
    Chart.bar({ name: "Intäkter", y: (row) => row.income, text: (row) => kr(row.income) }),
    Chart.bar({ name: "Kostnader", y: (row) => (row.costs === null ? null : row.costs * 1000), text: (row) => kr((row.costs ?? 0) * 1000) })
  ]
})

export const flow = Chart.make(resultRows, {
  x: Chart.category((row) => row.month.slice(5)),
  marks: [
    Chart.bar({ name: "In", stack: "a", y: (row) => row.income }),
    Chart.bar({ name: "Other in", stack: "a", y: (_, i) => 40000 + i * 4000 }),
    Chart.bar({ name: "Out", stack: "a", y: (row) => (row.costs === null ? undefined : -row.costs * 1000) })
  ]
})

export const wave = (n: number, seed = 1, level = 50): Float64Array => {
  const all = new Float64Array(n)
  let value = level
  for (let i = 0; i < n; i++) all[i] = value = Math.max(1, value + Math.sin(i * 12.9898 * seed) * 2 + Math.sin(i / (n / 9)) * (level / n) * 9)
  return all
}

export const latency = (n: number, seed = 1) => {
  const at = Float64Array.from({ length: n }, (_, i) => Date.UTC(2026, 11, 24) + i * 60000)
  return Chart.make(at, {
    x: Chart.time(at),
    y: { format: (value) => `${Math.round(value)} ms` },
    marks: [
      Chart.line({ name: "p99", y: wave(n, seed, 120) }),
      Chart.line({ name: "p95", y: wave(n, seed + 1, 80) }),
      Chart.line({ name: "p50", y: wave(n, seed + 2, 40) })
    ]
  })
}
