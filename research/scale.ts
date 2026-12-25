// Ticks: the round numbers and the calendar dates that a scale shows. Pure, and with no state.

/** The round step, 1, 2 or 5 times a power of ten, that gives about `count` steps between `from` and `to`. */
export const stepOf = (from: number, to: number, count: number): number => {
  const rough = (to - from) / Math.max(1, count)
  if (!(rough > 0) || !Number.isFinite(rough)) return 1
  const power = 10 ** Math.floor(Math.log10(rough))
  const part = rough / power
  // The borders are the geometric middles between 1, 2, 5 and 10.
  return power * (part >= 7.0711 ? 10 : part >= 3.1623 ? 5 : part >= 1.4142 ? 2 : 1)
}

const decimalsOf = (step: number): number => Math.max(0, -Math.floor(Math.log10(step) + 1e-9))

/** The multiples of the round step from `from` to `to`. */
export const ticks = (from: number, to: number, count: number): ReadonlyArray<number> => {
  const step = stepOf(from, to, count)
  const decimals = Math.min(20, decimalsOf(step))
  const first = Math.ceil(from / step - 1e-9)
  const last = Math.floor(to / step + 1e-9)
  const all: Array<number> = []
  // A multiple of 0.1 is not exact, so it is rounded to the decimals of the step. `+ 0` turns -0 into 0.
  for (let i = first; i <= last && all.length < 1000; i++) all.push(Number((i * step).toFixed(decimals)) + 0)
  return all
}

/** `from` and `to` moved out to the nearest round step. */
export const nice = (from: number, to: number, count: number): readonly [number, number] => {
  const step = stepOf(from, to, count)
  return [Math.floor(from / step + 1e-9) * step + 0, Math.ceil(to / step - 1e-9) * step + 0]
}

const second = 1000
const minute = 60 * second
const hour = 60 * minute
const day = 24 * hour

/** Every step a time scale may take: its length, about, and how it counts. */
const timeSteps: ReadonlyArray<readonly [length: number, unit: "ms" | "week" | "month" | "year", every: number]> = [
  ...[1, 2, 5, 10, 20, 50, 100, 200, 500].map((n) => [n, "ms", n] as const),
  ...[1, 5, 15, 30].map((n) => [n * second, "ms", n * second] as const),
  ...[1, 5, 15, 30].map((n) => [n * minute, "ms", n * minute] as const),
  ...[1, 3, 6, 12].map((n) => [n * hour, "ms", n * hour] as const),
  [day, "ms", day],
  [2 * day, "ms", 2 * day],
  [7 * day, "week", 7 * day],
  [30.4 * day, "month", 1],
  [91.3 * day, "month", 3],
  [182.6 * day, "month", 6],
  ...[1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].map((n) => [n * 365.25 * day, "year", n] as const),
]

/** What a time tick is a start of. It decides how the tick is written. */
export type TimeUnit = "year" | "month" | "day" | "minute" | "second" | "ms"

/** Calendar dates in UTC: the start of a year, a month, a Monday, a day, an hour. */
export const timeTicks = (from: number, to: number, count: number): ReadonlyArray<number> => {
  const rough = (to - from) / Math.max(1, count)
  if (!(rough > 0) || !Number.isFinite(rough)) return [from]
  const [, unit, every] = timeSteps.find(([length]) => length >= rough * 0.75) ?? timeSteps[timeSteps.length - 1]!
  const all: Array<number> = []
  if (unit === "ms" || unit === "week") {
    // 1 January 1970 was a Thursday, so the first Monday is 4 days later.
    const offset = unit === "week" ? 4 * day : 0
    for (let at = Math.ceil((from - offset) / every) * every + offset; at <= to && all.length < 1000; at += every) all.push(at)
    return all
  }
  const start = new Date(from)
  const months = unit === "year" ? every * 12 : every
  let month = Math.floor((start.getUTCFullYear() * 12 + start.getUTCMonth()) / months) * months
  for (; all.length < 1000; month += months) {
    const at = new Date(0)
    at.setUTCFullYear(Math.floor(month / 12), month % 12, 1)
    if (at.getTime() > to) return all
    if (at.getTime() >= from) all.push(at.getTime())
  }
  return all
}

/** The largest unit that `at` is a start of. */
export const unitOf = (at: number): TimeUnit => {
  const date = new Date(at)
  if (at % second !== 0) return "ms"
  if (at % minute !== 0) return "second"
  if (at % day !== 0) return "minute"
  if (date.getUTCDate() !== 1) return "day"
  return date.getUTCMonth() === 0 ? "year" : "month"
}

const timeFormats: Record<TimeUnit, Intl.DateTimeFormatOptions> = {
  year: { year: "numeric" },
  month: { month: "short" },
  day: { day: "numeric", month: "short" },
  minute: { hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
  second: { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" },
  ms: { second: "2-digit", fractionalSecondDigits: 3 },
}

const formats = new Map<string, Intl.DateTimeFormat>()

const timeFormat = (locale: string, key: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat => {
  const id = `${locale} ${key}`
  const known = formats.get(id)
  if (known !== undefined) return known
  const made = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" })
  formats.set(id, made)
  return made
}

/**
 * Writes the ticks of a time scale. Each one says only what is new: "2026", "Feb", "Mar". The first one also says the year
 * when no other tick does, since "Feb" alone does not tell which year it is.
 */
export const timeTexts = (at: ReadonlyArray<number>, locale: string): ReadonlyArray<string> => {
  const hasYear = at.some((each) => unitOf(each) === "year")
  return at.map((each, index) => {
    const unit = unitOf(each)
    if (index > 0 || hasYear) return timeFormat(locale, unit, timeFormats[unit]).format(each)
    if (unit === "month") return timeFormat(locale, "first month", { month: "short", year: "numeric" }).format(each)
    if (unit === "day") return timeFormat(locale, "first day", { day: "numeric", month: "short", year: "numeric" }).format(each)
    return timeFormat(locale, "first time", { day: "numeric", month: "short", ...timeFormats[unit] }).format(each)
  })
}

/** Writes one time in full, as exactly as the data needs: with no clock when every time is a start of a day. */
export const timeText = (at: number, locale: string, withClock: boolean): string =>
  withClock
    ? timeFormat(locale, "full", { dateStyle: "medium", timeStyle: at % minute === 0 ? "short" : "medium" }).format(at)
    : timeFormat(locale, "date", { dateStyle: "medium" }).format(at)

/** Writes the ticks of numbers, all in one style: in full under 10,000, and short from there, as in 10K and 20K. */
export const numberTexts = (all: ReadonlyArray<number>, locale: string): ReadonlyArray<string> => {
  const step = all.length > 1 ? Math.abs(all[1]! - all[0]!) : Math.abs(all[0] ?? 1) || 1
  const highest = all.reduce((high, each) => Math.max(high, Math.abs(each)), 0)
  const unit = highest >= 10_000 ? 1000 ** Math.min(4, Math.floor(Math.log10(highest) / 3)) : 1
  const format = new Intl.NumberFormat(locale, {
    maximumFractionDigits: Math.min(20, decimalsOf(step / unit)),
    ...(unit > 1 && { notation: "compact" as const }),
  })
  return all.map((each) => format.format(each))
}
