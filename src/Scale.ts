// Ticks: the round numbers and the calendar dates that a scale shows, and how they are written. Pure functions.
import type { Zone } from "./Zone.ts"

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

/** How many whole steps a number is. One that is whole but for how a computer counts is not moved to the next. */
const wholeSteps = (steps: number, round: (steps: number) => number): number => {
  const nearest = Math.round(steps)
  return Math.abs(steps - nearest) <= 1e-9 + Math.abs(steps) * 1e-12 ? nearest : round(steps)
}

/** The multiples of a round step from `from` to `to`. Without a step, it is the one that gives about `count` of them. */
export const ticks = (from: number, to: number, count: number, step = stepOf(from, to, count)): ReadonlyArray<number> => {
  // The numbers are so large that a step from one is hardly another number, so only the ends can be told apart.
  if (Math.max(Math.abs(from), Math.abs(to)) / step > 2 ** 50) return from === to ? [from] : [from, to]
  // A step under 1 is one part of a whole number. To divide by that is exact, and to multiply by 0.1 is not.
  const inverse = step < 1 ? Math.round(1 / step) : undefined
  const isExact = inverse !== undefined && Number.isSafeInteger(inverse)
  const first = wholeSteps(from / step, Math.ceil)
  const last = wholeSteps(to / step, Math.floor)
  const all: Array<number> = []
  // `+ 0` turns -0 into 0.
  for (let i = first; i <= last && all.length < 1000; i++) all.push((isExact ? i / inverse : i * step) + 0)
  return all
}

/** `from` and `to` moved out to the nearest multiple of a step. */
export const nice = (from: number, to: number, step: number): readonly [number, number] => [
  Math.min(from, wholeSteps(from / step, Math.floor) * step + 0),
  Math.max(to, wholeSteps(to / step, Math.ceil) * step + 0)
]

/** Another way to place values than side by side at the same distance. `Log.log` is one. */
export interface YScale {
  /** Where a value stands. NaN is a value with no place. */
  readonly place: (value: number) => number
  /** The ends of the scale in places, and the values that get a tick. */
  readonly scaleOf: (from: number, to: number, count: number) => {
    readonly from: number
    readonly to: number
    readonly ticks: ReadonlyArray<number>
  }
  readonly texts: (values: ReadonlyArray<number>, locale: string) => ReadonlyArray<string>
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
  ...[1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].map((n) => [n * 365.25 * day, "year", n] as const)
]

/** What a time tick is a start of. It decides how the tick is written. */
export type TimeUnit = "year" | "month" | "day" | "minute" | "second" | "ms"

/** A tick of a time scale: the time, and what the clock shows then. */
export interface TimeTick {
  readonly at: number
  readonly local: number
}

/** Calendar dates: the start of a year, a month, a Monday, a day, an hour. In UTC unless there is a zone. */
export const timeTicks = (from: number, to: number, count: number, zone?: Zone): ReadonlyArray<TimeTick> => {
  const toLocal = zone?.toLocal ?? ((at: number) => at)
  const toUtc = zone?.toUtc ?? ((local: number) => local)
  const rough = (to - from) / Math.max(1, count)
  if (!(rough > 0) || !Number.isFinite(rough)) return [{ at: from, local: toLocal(from) }]
  const [length, unit, every] = timeSteps.find(([length]) => length >= rough * 0.75) ?? timeSteps[timeSteps.length - 1]!
  const all: Array<TimeTick> = []
  const add = (at: number, local: number) => {
    // An hour that the clock went past gives the same time as the one after it.
    if (at >= from && at <= to && (all.length === 0 || at > all[all.length - 1]!.at)) all.push({ at, local })
  }
  if (unit === "ms" && length < hour) {
    // Under an hour, the time is counted and not the clock. So an hour that comes twice has its ticks twice.
    for (let at = Math.ceil(from / every) * every; at <= to && all.length < 1000; at += every) add(at, toLocal(at))
    return all
  }
  const [low, high] = [toLocal(from) - 2 * hour, toLocal(to) + 2 * hour]
  if (unit === "ms" || unit === "week") {
    // 1 January 1970 was a Thursday, so the first Monday is 4 days later.
    const offset = unit === "week" ? 4 * day : 0
    for (let local = Math.floor((low - offset) / every) * every + offset; local <= high && all.length < 1000; local += every) {
      add(toUtc(local), local)
    }
    return all
  }
  const start = new Date(low)
  const months = unit === "year" ? every * 12 : every
  for (let month = Math.floor((start.getUTCFullYear() * 12 + start.getUTCMonth()) / months) * months; all.length < 1000; month += months) {
    const date = new Date(0)
    date.setUTCFullYear(Math.floor(month / 12), month % 12, 1)
    if (date.getTime() > high) return all
    add(toUtc(date.getTime()), date.getTime())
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
  minute: { hour: "numeric", minute: "2-digit" },
  second: { hour: "numeric", minute: "2-digit", second: "2-digit" },
  ms: { second: "2-digit", fractionalSecondDigits: 3 }
}

/** Making a format takes longer than drawing a small chart, so each one is made once. */
const formats = new Map<string, Intl.DateTimeFormat>()

const numberFormats = new Map<string, Intl.NumberFormat>()

/** Writes numbers in a language. The same options give the same format again. */
export const numberFormat = (locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat => {
  const id = `${locale} ${JSON.stringify(options)}`
  const known = numberFormats.get(id)
  if (known !== undefined) return known
  const made = new Intl.NumberFormat(locale, options)
  numberFormats.set(id, made)
  return made
}

const timeFormat = (locale: string, key: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat => {
  const id = `${locale} ${key}`
  const known = formats.get(id)
  if (known !== undefined) return known
  let made = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" })
  // The language chooses between 1:15 PM and 13:15. In the second, an hour before ten is 09:15.
  if (options.hour !== undefined && made.resolvedOptions().hour12 !== true) {
    made = new Intl.DateTimeFormat(locale, { ...options, hour: "2-digit", timeZone: "UTC" })
  }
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

/**
 * Whether every number of a column is a multiple of another. It takes only a column: when it has seen a list as well, the engine
 * makes it twenty times slower for both.
 */
export const isWhole = (all: Float64Array, by: number): boolean => {
  for (let i = 0; i < all.length; i++) {
    const part = all[i]! / by
    if (part !== Math.floor(part)) return false
  }
  return true
}

/** The finest unit that the times need: "month" when each of them is the start of a month. */
export const finestOf = (all: Float64Array): TimeUnit => {
  // The first time that is not whole ends each question, so a million times take no time.
  if (!isWhole(all, second)) return "ms"
  if (!isWhole(all, minute)) return "second"
  if (!isWhole(all, day)) return "minute"
  let finest: TimeUnit = "year"
  for (let i = 0; i < all.length; i++) {
    const unit = unitOf(all[i]!)
    if (unit === "day") return "day"
    if (unit === "month") finest = "month"
  }
  return finest
}

/** Whether the numbers are years, which are written with no sign between their digits. */
export const areYears = (all: ArrayLike<number>): boolean => {
  for (let i = 0; i < all.length; i++) if (!(all[i]! >= 1500 && all[i]! <= 2500 && Number.isInteger(all[i]!))) return false
  return all.length > 0
}

/** How often something comes: a unit of the calendar, or a number of milliseconds. */
export type Every = "year" | "month" | "week" | "day" | "hour" | "minute" | "second" | number

const lengths = { second, minute, hour, day, week: 7 * day, month: 30.4 * day, year: 365.25 * day }

/** The times between two rows where a row should have been. A row may come up to half a step late. */
export const missingBetween = (from: number, to: number, every: Every, most: number, zone?: Zone): ReadonlyArray<number> => {
  const length = typeof every === "number" ? every : lengths[every]
  const isMonths = every === "month" || every === "year"
  // A day with summer time can have 23 or 25 hours, so days are counted in the calendar.
  const local = zone === undefined || typeof every === "number" || length < day ? undefined : zone.toLocal(from)
  const start = local ?? from
  const all: Array<number> = []
  for (let k = 1; all.length <= most; k++) {
    let at = start + k * length
    if (isMonths) {
      const date = new Date(start)
      const month = date.getUTCMonth() + k * (every === "year" ? 12 : 1)
      // The 31st of a month becomes the last day of a shorter one.
      const last = new Date(Date.UTC(date.getUTCFullYear(), month + 1, 0)).getUTCDate()
      at = Date.UTC(date.getUTCFullYear(), month, Math.min(last, date.getUTCDate())) + (((start % day) + day) % day)
    }
    if (local !== undefined) at = zone!.toUtc(at)
    if (!(at <= to - length / 2)) break
    all.push(at)
  }
  return all
}

const fullFormats: Record<TimeUnit, Intl.DateTimeFormatOptions> = {
  year: { year: "numeric" },
  month: { month: "long", year: "numeric" },
  day: { day: "numeric", month: "short", year: "numeric" },
  minute: { day: "numeric", month: "short", year: "numeric", ...timeFormats.minute },
  second: { day: "numeric", month: "short", year: "numeric", ...timeFormats.second },
  ms: { day: "numeric", month: "short", ...timeFormats.second, fractionalSecondDigits: 3 }
}

/** Writes what a clock and a calendar show, as fine as `unit` and no finer. */
export const timeText = (at: number, locale: string, unit: TimeUnit): string =>
  timeFormat(locale, `full ${unit}`, fullFormats[unit]).format(at)

/** Writes two times as one text that says what they share only once: "1 Oct 2026, 13:18 – 13:35". */
export const timeRangeText = (from: number, to: number, locale: string, unit: TimeUnit): string =>
  timeFormat(locale, `full ${unit}`, fullFormats[unit]).formatRange(from, to)

/** Writes the ticks of numbers, all in one style: in full under 10,000, and short from there, as in 10K and 20K. */
export const numberTexts = (all: ReadonlyArray<number>, locale: string, canBeYears = false): ReadonlyArray<string> => {
  const step = all.length > 1 ? Math.abs(all[1]! - all[0]!) : Math.abs(all[0] ?? 1) || 1
  const highest = all.reduce((high, each) => Math.max(high, Math.abs(each)), 0)
  const unit = highest >= 10_000 ? 1000 ** Math.min(4, Math.floor(Math.log10(highest) / 3)) : 1
  const options: Intl.NumberFormatOptions = canBeYears && areYears(all)
    ? { useGrouping: false }
    : highest > 0 && (highest < 1e-6 || highest >= 1e18)
    ? { notation: "scientific" }
    : unit > 1
    ? { notation: "compact" }
    : {}
  const fewest = options.notation === "scientific" ? 0 : Math.min(20, decimalsOf(step / unit))
  let texts: ReadonlyArray<string> = []
  // Not every language counts in thousands: 10,000 is 1万 in Japanese, and 15,000 is then 1.5万. More decimals until each differs.
  for (let decimals = fewest; decimals <= 20; decimals++) {
    const format = numberFormat(locale, { ...options, maximumFractionDigits: decimals })
    texts = all.map((each) => format.format(each))
    if (new Set(texts).size === all.length) break
  }
  return texts
}

/** Writes one number where a person reads it. */
export const numberText = (locale: string, all: ArrayLike<number> = []): (value: number) => string => {
  const large = numberFormat(locale, { maximumFractionDigits: 2, ...(areYears(all) && { useGrouping: false }) })
  const small = numberFormat(locale, { maximumSignificantDigits: 3 })
  return (value) => (Math.abs(value) >= 1 || value === 0 ? large : small).format(value)
}

/**
 * How wide each letter from the space to the tilde is, in hundredths of the size of the letters. Measured in Chrome on a Mac on
 * 25 December 2026: the wider of the system font and Arial.
 */
const widths = [
  28, 28, 40, 60, 60, 89, 67, 25, 33, 33, 40, 60, 28, 43, 28, 28, 61, 56, 57, 59, 60, 58, 62, 56, 60, 62, 28, 28, 60, 60, 60,
  56, 102, 67, 67, 72, 72, 67, 61, 78, 72, 28, 50, 67, 56, 83, 72, 78, 67, 78, 72, 67, 61, 72, 67, 94, 67, 67, 62, 32, 28, 32,
  60, 56, 50, 56, 56, 50, 56, 56, 30, 56, 56, 22, 22, 50, 22, 83, 56, 56, 56, 56, 33, 50, 30, 56, 50, 72, 50, 50, 50, 33, 26,
  33, 60
]

/** About how wide words are, in pixels, at the 12 pixels that labels have. It asks no browser, so a server gives the same. */
export const widthOf = (text: string): number => {
  let width = 0
  for (const each of text) {
    const code = each.codePointAt(0)!
    // From the Korean letters on, the scripts of East Asia have letters as wide as they are high.
    width += widths[code - 32] ?? (code === 0xa0 ? 28 : code === 0x202f ? 12 : code >= 0x1100 ? 100 : 60)
  }
  return width * 0.12
}
