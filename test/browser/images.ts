import { Chart, Format, Grid, Log, Notes, Shares, Svg, Zone } from "../../src/index.ts"

// Images with everything in them, that nobody would think of. The same ones on every run.

const numbers = (seed: number) => {
  let state = seed * 7919 + 13
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
  return { random, pick: <A>(all: ReadonlyArray<A>): A => all[Math.floor(random() * all.length)]!, upTo: (count: number) => Math.floor(random() * (count + 1)) }
}

const names = ["A", "Checkout", "Exempelbolaget Norra Sverige AB med ett mycket långt namn", "売上高と利益", "Payments", "Search service", "p99", "Incident 431 in the north", "Release 42", "a-name-with-no-space-in-it-that-goes-on-for-long"]
const start = Date.UTC(2026, 9, 20)
const steps = { hour: 3_600_000, day: 86_400_000 }

/** One image from a number, and what it is. */
const imageOf = (seed: number): readonly [what: string, image: string] => {
  const { pick, random, upTo } = numbers(seed)
  const locale = pick(["en-US", "sv-SE", "ja-JP", "de-DE"])
  const size = { width: pick([300, 360, 480, 720, 1200]), height: pick([220, 340, 500]) }
  const options = { title: pick(names), scheme: pick(["light", "dark"] as const), ...(random() < 0.5 && size) }
  const format = pick([Format.money(locale, "SEK"), Format.number(locale), Format.bytes(locale), Format.duration(locale), Format.percent(locale)])
  const amount = () => pick([0, 1, 12, 340, 99_000, 1_234_567.5, 0.02]) * (random() < 0.3 ? 1 : random())
  const step = pick(["hour", "day"] as const)
  const count = pick([1, 2, 4, 12, 30])
  const at = (i: number) => start + i * steps[step]
  const some = (most: number) => Array.from({ length: upTo(most) }, (_, i) => `${pick(names)} ${i}`)
  const happened = {
    periods: some(3).map((name) => {
      const from = upTo(count)
      return { name, from: at(from), to: at(from + 1 + upTo(3)), color: pick(["critical", "warning", "good"]) }
    }),
    events: some(3).map((name) => ({ name, at: at(upTo(count)) }))
  }
  const about = { locale, zone: Zone.make("Europe/Stockholm"), notes: Notes.make(happened) }
  const what = `${seed}`
  const kind = pick(["chart", "chart", "bars", "heatmap", "pie", "ranking"])
  if (kind === "pie" || kind === "ranking") {
    const shares = Shares.make(Array.from({ length: 1 + upTo(9) }, (_, i) => ({ name: `${pick(names)} ${i}`, value: random() < 0.1 ? null : amount() })), { name: ({ name }) => name, value: ({ value }) => value, format, locale })
    return [`${what} ${kind}`, kind === "pie" ? Svg.pie(shares, { ...options, hole: random() < 0.5 }) : Svg.ranking(shares, options)]
  }
  const rows = Array.from({ length: count }, (_, i) => ({ i, values: [amount(), amount(), amount(), amount()] }))
  if (kind === "heatmap") {
    const lanes = Array.from({ length: 1 + upTo(6) }, (_, i) => `${pick(names)} ${i}`)
    const sign = pick([1, -1])
    const grid = Grid.make(rows.flatMap(({ i }) => lanes.map((lane) => ({ i, lane, value: random() < 0.1 ? null : amount() * (random() < 0.3 ? sign : 1) }))), {
      column: Chart.time(({ i }) => at(i)), row: ({ lane }) => lane, value: ({ value }) => value, name: pick(names), format, ...about
    })
    return [`${what} heatmap`, Svg.heatmap(grid, options)]
  }
  const isBars = kind === "bars"
  const isLog = !isBars && random() < 0.2
  const sign = pick([1, -1])
  const chart = Chart.make(rows, {
    ...about,
    x: random() < 0.5 ? Chart.time(({ i }) => at(i)) : Chart.category(({ i }) => `${pick(["Q", "Quarter ", "第"])}${i}`),
    y: { format, ...(random() < 0.4 && { name: pick(names) }), ...(isLog && { scale: Log.log }) },
    marks: Array.from({ length: isBars ? 1 : 1 + upTo(3) }, (_, k) => {
      const mark = { name: `${pick(names)} ${k}`, y: ({ values }: (typeof rows)[number]) => values[k]! * (k === 0 && !isLog && random() < 0.4 ? sign : 1) }
      return isBars ? Chart.bar(mark) : pick([Chart.line, Chart.bar])(mark)
    }),
    notes: Notes.make({ ...happened, rules: some(2).map((name) => ({ name, y: Math.round(amount() * 100) / 100 + 0.01 })) })
  })

  return [`${what} ${kind}`, Svg.chart(chart, options)]
}

/** Draws many images, and says where words are on others or outside. */
export const wrongImages = (first: number, count: number): ReadonlyArray<string> => {
  const host = document.createElement("div")
  document.body.append(host)
  const wrong: Array<string> = []
  for (let seed = first; seed < first + count; seed++) {
    const [what, image] = imageOf(seed)
    const { documentElement } = new DOMParser().parseFromString(image, "image/svg+xml")
    if (documentElement.localName !== "svg" || documentElement.querySelector("parsererror") !== null) {
      wrong.push(`${what} is no image`)
      continue
    }
    host.replaceChildren(document.importNode(documentElement, true))
    const box = host.firstElementChild!.getBoundingClientRect()
    const words = [...host.querySelectorAll("text")].filter((node) => node.textContent !== "").map((node) => ({ text: node.textContent!, ...node.getBoundingClientRect().toJSON() as DOMRect }))
    for (const [i, one] of words.entries()) {
      if (one.left < box.left - 1 || one.right > box.right + 1 || one.top < box.top - 1 || one.bottom > box.bottom + 1) wrong.push(`${what}: "${one.text}" is outside`)
      for (const other of words.slice(i + 1)) {
        if (one.left < other.right - 1 && other.left < one.right - 1 && one.top < other.bottom - 5 && other.top < one.bottom - 5) wrong.push(`${what}: "${one.text}" is on "${other.text}"`)
      }
    }
  }
  host.remove()
  return wrong
}
export { imageOf }
