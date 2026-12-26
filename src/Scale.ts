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

/** How many whole steps a number is. One that is whole but for how a computer counts is not moved to the next. */
const wholeSteps = (steps: number, round: (steps: number) => number): number => {
  const nearest = Math.round(steps)
  return Math.abs(steps - nearest) <= 1e-9 + Math.abs(steps) * 1e-12 ? nearest : round(steps)
}

/** Some steps from zero, written as a person counts them. `+ 0` turns -0 into 0. */
const multiple = (steps: number, step: number): number => {
  // A step under 1 is most often one part of a whole number. To divide by that is exact, and to multiply by 0.1 is not.
  const inverse = Math.round(1 / step)
  return (Number.isInteger(step) ? steps * step : Math.abs(inverse * step - 1) < 1e-12 ? steps / inverse : Number((steps * step).toPrecision(15))) + 0
}

/** The multiples of a round step from `from` to `to`. Without a step, it is the one that gives about `count` of them. */
export const ticks = (from: number, to: number, count: number, step = stepOf(from, to, count), most = 1000): ReadonlyArray<number> => {
  // The numbers are so large that a step from one is hardly another number, so only the ends can be told apart.
  if (Math.max(Math.abs(from), Math.abs(to)) / step > 2 ** 50) return from === to ? [from] : [from, to]
  const first = wholeSteps(from / step, Math.ceil)
  const last = wholeSteps(to / step, Math.floor)
  const all: Array<number> = []
  for (let i = first; i <= last && all.length < most; i++) all.push(multiple(i, step))
  return all
}

/** `from` and `to` moved out to the nearest multiple of a step. */
export const nice = (from: number, to: number, step: number): readonly [number, number] => [
  Math.min(from, multiple(wholeSteps(from / step, Math.floor), step)),
  Math.max(to, multiple(wholeSteps(to / step, Math.ceil), step))
]

/** Another way to place values than side by side at the same distance. `Log.log` is one, and `Log.make` makes one of yours. */
export interface Placing {
  /** Where a value stands. NaN is a value with no place. */
  readonly place: (value: number) => number
  /** The value that stands at a place. */
  readonly valueAt: (place: number) => number
  /** The ends of the scale in places, and the values that get a tick. */
  readonly scaleOf: (from: number, to: number, count: number) => {
    readonly from: number
    readonly to: number
    readonly ticks: ReadonlyArray<number>
  }
}

/** What a scale of values brings for a chart, so that one without it does not carry it. */
export interface YScale extends Pick<Placing, "place" | "valueAt"> {
  /** Where the values of a mark stand, from the lowest place to the highest, and how many have none. */
  readonly placed: (values: Float64Array) => { readonly high: Float64Array; readonly extent: readonly [number, number] | undefined; readonly unplaced: number }
  /** The lowest and the highest place of some rows, but for what goes on below every plot. */
  readonly extentOf: (places: Float64Array, range: readonly [first: number, last: number]) => readonly [number, number] | undefined
  /** The ends of the scale and its ticks. `isRound` says that the ends may be rounded. */
  readonly rounded: (extent: readonly [number, number], count: number, isRound: boolean) => { readonly from: number; readonly to: number; readonly values: ReadonlyArray<number> }
}

const second = 1000
const minute = 60 * second
const hour = 60 * minute
const day = 24 * hour

/** What a time tick is a start of. It decides how the tick is written. */
export type TimeUnit = "ms" | "second" | "minute" | "day" | "month" | "year"

/** How long each of them is at least. */
export const leastOf: Readonly<Record<TimeUnit, number>> = { ms: 1, second, minute, day, month: 28 * day, year: 365 * day }

/** A step of a time scale: about how long it is, what it counts, how many of them, and what its ticks are written as. */
export type TimeStep = readonly [length: number, counts: "ms" | "week" | "month", every: number, unit: TimeUnit]

const of = (length: number, unit: TimeUnit, ...counts: ReadonlyArray<number>) => counts.map((n): TimeStep => [n * length, "ms", n * length, unit])
const months = (unit: TimeUnit, ...counts: ReadonlyArray<number>) => counts.map((n): TimeStep => [n * 30.4375 * day, "month", n, unit])

/** Every step a time scale may take, from the finest. */
export const timeSteps: ReadonlyArray<TimeStep> = [
  ...of(1, "ms", 1, 2, 5, 10, 20, 50, 100, 200, 500),
  ...of(second, "second", 1, 2, 5, 10, 15, 30),
  ...of(minute, "minute", 1, 2, 5, 10, 15, 30),
  ...of(hour, "minute", 1, 2, 3, 6, 12),
  ...of(day, "day", 1, 2, 4),
  [7 * day, "week", 7 * day, "day"],
  [14 * day, "week", 14 * day, "day"],
  ...months("month", 1, 3, 6),
  ...months("year", ...[1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].map((years) => years * 12))
]

/** The first and the last time that a chart can show. A date can go a little further, and a tick has to stand outside too. */
export const lastTime = 8e15

/** A tick of a time scale: the time, and what the clock shows then. */
export interface TimeTick {
  readonly at: number
  readonly local: number
}

/** The calendar dates of a step: the start of a year, a month, a Monday, a day, an hour. In UTC unless there is a zone. */
export const timeTicks = (from: number, to: number, [length, counts, every]: TimeStep, zone?: Zone): ReadonlyArray<TimeTick> => {
  const toLocal = zone?.toLocal ?? ((at: number) => at)
  const toUtc = zone?.toUtc ?? ((local: number) => local)
  const all: Array<TimeTick> = []
  const add = (at: number, local: number) => {
    // An hour that the clock went past gives the same time as the one after it.
    if (at >= from && at <= to && (all.length === 0 || at > all[all.length - 1]!.at)) all.push({ at, local })
  }
  if (counts === "ms" && length < hour) {
    // Under an hour, the time is counted and not the clock. So an hour that comes twice has its ticks twice.
    for (let at = Math.ceil(from / every) * every; at <= to; at += every) add(at, toLocal(at))
    return all
  }
  const [low, high] = [toLocal(from) - 2 * hour, toLocal(to) + 2 * hour]
  if (counts === "month") {
    const date = new Date(low)
    for (let month = Math.floor((date.getUTCFullYear() * 12 + date.getUTCMonth()) / every) * every;; month += every) {
      date.setTime(0)
      date.setUTCFullYear(Math.floor(month / 12), month % 12, 1)
      if (!(date.getTime() <= high)) return all
      add(toUtc(date.getTime()), date.getTime())
    }
  }
  // 1 January 1970 was a Thursday, so the first Monday is 4 days later.
  const offset = counts === "week" ? 4 * day : 0
  for (let local = Math.floor((low - offset) / every) * every + offset; local <= high; local += every) {
    const at = toUtc(local)
    // A clock that is put forward never shows some hour. A day that starts in one still has its tick.
    if (length >= day || toLocal(at) === local) add(at, local)
  }
  return all
}

const date: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }
const fullDate: Intl.DateTimeFormatOptions = { ...date, year: "numeric" }

const timeFormats: Record<TimeUnit, Intl.DateTimeFormatOptions> = {
  year: { year: "numeric" },
  month: { month: "short" },
  day: date,
  minute: { hour: "numeric", minute: "2-digit" },
  second: { hour: "numeric", minute: "2-digit", second: "2-digit" },
  ms: { second: "2-digit", fractionalSecondDigits: 3 }
}

/** What stands under the ticks of a unit, where it changes. */
const underneath: Record<TimeUnit, Intl.DateTimeFormatOptions | undefined> = {
  year: undefined,
  month: timeFormats.year,
  day: timeFormats.year,
  minute: date,
  second: date,
  ms: timeFormats.minute
}

/** Making a format takes longer than drawing a small chart, so each one is made once. */
const once = <A, F>(make: (locale: string, options: A) => F) => {
  const all = new Map<string, F>()
  return (locale: string, options: A): F => {
    const id = locale + JSON.stringify(options)
    const known = all.get(id)
    if (known !== undefined) return known
    const made = make(locale, options)
    all.set(id, made)
    return made
  }
}

/** Writes numbers in a language. The same options give the same format again. A little less than nothing is 0, and never -0. */
export const numberFormat = once((locale, options: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale, { signDisplay: "negative", ...options }))

const timeFormat = once((locale, usual: Intl.DateTimeFormatOptions) => {
  // Ticks stand where the months of this calendar start. The Persian ones start on other days, so their names would be wrong there. The
  // Buddhist and the Japanese calendar and that of Taiwan (roc) have the same months, and only count other years.
  const { calendar } = new Intl.DateTimeFormat(locale).resolvedOptions()
  const options = { ...usual, ...(!/^[bgjr]/.test(calendar) && { calendar: "gregory" }) }
  const made = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" })
  // The language chooses between 1:15 PM and 13:15. In the second, an hour before ten is 09:15.
  if (options.hour !== undefined && made.resolvedOptions().hour12 !== true) {
    return new Intl.DateTimeFormat(locale, { ...options, hour: "2-digit", timeZone: "UTC" })
  }
  return made
})

/** The words of a tick, and what stands under them: the day of an hour, the year of a month. */
export interface Label {
  readonly text: string
  readonly under: string
}

/** Writes the ticks of a time scale. What is under them stands at the first one, and where it changes. */
export const timeLabels = (at: ReadonlyArray<number>, locale: string, unit: TimeUnit): ReadonlyArray<Label> => {
  const under = underneath[unit]
  const hasNoon = unit === "minute" && timeFormat(locale, timeFormats.minute).resolvedOptions().hour12 === true
  // "9 AM" says as much as "9:00 AM". "09" would not.
  const text = timeFormat(locale, hasNoon && at.every((each) => each % hour === 0) ? { hour: "numeric" } : timeFormats[unit])
  let before = ""
  return at.map((each) => {
    const now = under === undefined ? "" : timeFormat(locale, under).format(each)
    const label = { text: text.format(each), under: now === before ? "" : now }
    before = now
    return label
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
    const date = new Date(all[i]!)
    if (date.getUTCDate() !== 1) return "day"
    if (date.getUTCMonth() !== 0) finest = "month"
  }
  return finest
}

const units: ReadonlyArray<TimeUnit> = ["ms", "second", "minute", "day", "month", "year"]

/** The finest unit that says something when rows come this often. A row each minute needs no seconds, however odd its time is. */
export const unitFor = (all: Float64Array, step: number, every: Every | undefined): TimeUnit => {
  // Rows that come each day are days, also when there is only one so far and it is the first of a month.
  if (typeof every === "string") return every === "week" ? "day" : every === "hour" ? "minute" : every
  const often = every ?? step
  const least = often >= minute ? "minute" : often >= second ? "second" : "ms"
  const found = units[Math.max(units.indexOf(finestOf(all)), units.indexOf(least))]!
  // Nor does one row alone say that it is a month.
  return leastOf[found] > day && !(often > 27 * day) ? "day" : found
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
  day: fullDate,
  minute: { ...fullDate, ...timeFormats.minute },
  second: { ...fullDate, ...timeFormats.second },
  ms: { ...date, ...timeFormats.second, fractionalSecondDigits: 3 }
}

/**
 * Writes what a clock and a calendar show, as fine as `unit` and no finer. With `to`, it writes both and says what they share only
 * once: "1 Oct 2026, 13:18 – 13:35". A clock that shows UTC says so, since nobody who reads it would guess it.
 */
export const timeText = (locale: string, unit: TimeUnit, isUtc: boolean) => {
  const format = timeFormat(locale, { ...fullFormats[unit], ...(isUtc && units.indexOf(unit) < 3 && { timeZoneName: "short" }) })
  return (at: number, to?: number): string => (to === undefined ? format.format(at) : format.formatRange(at, to))
}

/** The fewest digits that write a number as it is, but for how a computer counts. */
const digitsOf = (value: number): number => {
  let digits = 1
  while (digits < 15 && Number(value.toPrecision(digits)) !== value) digits++
  return digits
}

/**
 * Writes the ticks of numbers, all in one style: in full under `short`, and short from there, as in 10K and 20K. Each has all of its
 * digits: 15,000 is 1.5万 in Japanese, which does not count in thousands.
 */
export const numberTexts = (all: ReadonlyArray<number>, locale: string, canBeYears = false, short = 10_000): ReadonlyArray<string> => {
  const highest = Math.max(0, ...all.map(Math.abs))
  const format = numberFormat(locale, {
    maximumSignificantDigits: Math.max(1, ...all.map(digitsOf)),
    ...(canBeYears && areYears(all)
      ? { useGrouping: false }
      : highest > 0 && (highest < 1e-6 || highest >= 1e18)
      ? { notation: "scientific" }
      : highest >= short
      ? { notation: "compact" }
      : {})
  })
  return all.map((each) => format.format(each))
}

/**
 * Writes one number where a person reads it, with two decimals, or with more when a difference of `fine` matters. A number that would
 * then be zero has three digits.
 */
export const numberText = (locale: string, fine = 1, isYears = false): (value: number) => string => {
  const decimals = Math.min(12, Math.max(2, -Math.floor(Math.log10(fine))))
  const large = numberFormat(locale, { maximumFractionDigits: decimals, ...(isYears && { useGrouping: false }) })
  // Nobody counts the zeros of a millionth of a millionth.
  const small = (value: number) => numberFormat(locale, { maximumSignificantDigits: 3, ...(Math.abs(value) < 1e-6 && { notation: "scientific" }) })
  return (value) => (value === 0 || Math.abs(value) >= 10 ** (1 - decimals) ? large : small(value)).format(value)
}

/**
 * How wide each letter from the space to the tilde is, in 25ths of the size of the letters: the code of the letter that stands for it here,
 * less 90. Common letters take the least room in a file. Measured in Chrome on a Mac on 25 December 2026: the wider of the system font and
 * Arial.
 */
const widths = "aadiipk`bbdiaeaaihhiihjhijaaiiihtkkllkinlafkholnknlkilkrkkjbabihfhhfhhbhh``f`ohhhhbfbhflfffb`bi"

/** About how wide words are, in pixels, at the 12 pixels that labels have. It asks no browser, so a server gives the same. */
export const widthOf = (text: string): number => {
  let width = 0
  // Letters that are joined, as in the image of a family, are drawn as one.
  for (const each of text.includes("\u200d") ? text.replace(/\u200d./gu, "") : text) {
    const code = each.codePointAt(0)!
    // From the Korean letters on, the scripts of East Asia have letters as wide as they are high.
    width += (widths.charCodeAt(code - 32) - 90) * 4 || (code === 0xa0 ? 28 : code === 0x202f ? 12 : code === 0x2026 || code >= 0x1100 ? 100 : 60)
  }
  return width * 0.12
}
