/**
 * Ways to write values: on a scale, in the box of what is read, and wherever a value stands. Each is made once for a language.
 *
 * ```ts
 * Chart.make(rows, { x, y: { format: Format.bytes("en") }, marks })
 * ```
 *
 * A function `(value) => string` is a format too, wherever one is taken.
 */
import { numberFormat, numberText, numberTexts, stepOf } from "./Scale.ts"

/** How exactly a value is written. */
export interface Exactness {
  /**
   * The smallest difference that a person has to see. 0 is every digit that there is: for a tick, or a limit that you gave. Without it,
   * a value is as short as people like to read it.
   */
  readonly fine: number | undefined
}

export interface Format {
  readonly write: (value: number, exactness?: Exactness) => string
  /** Writes all the ticks of a scale, so that they have one unit: 0.5m, 1m and 1.5m, and not 30s, 1m and 1.5m. */
  readonly ticks?: (values: ReadonlyArray<number>) => ReadonlyArray<string>
  /** The round distance between two ticks that is nearest to this one, for what is not counted in tens, such as seconds in a minute. */
  readonly step?: (distance: number) => number
}

/** A format, or a function that writes a value. */
export type Write = Format | Format["write"]

export const formatOf = (write: Write): Format => (typeof write === "function" ? { write } : write)

/** The number that is 1, 2 or 5 times a power of ten and nearest to a distance. */
export const round = (distance: number): number => stepOf(0, distance, 1)

/** How many digits a value needs, so that a difference of `fine` can be seen. */
const digits = (value: number, usual: number, fine: number | undefined): number =>
  fine === undefined || value === 0
    ? usual
    : fine === 0
    ? 15
    : Math.min(15, Math.max(usual, Math.floor(Math.log10(Math.abs(value))) - Math.floor(Math.log10(fine)) + 1))

/** A unit: how much it is, what it is called, and how many parts of one can be written. Half a minute can, and a tenth of one cannot. */
type Unit = readonly [size: number, name: string, parts: number]

/** Whether a value is a whole number of the parts of a unit. */
const fits = (value: number, [size, , parts]: Unit): boolean => {
  const count = (value / size) * parts
  return Math.abs(count - Math.round(count)) <= 1e-9 * Math.max(1, Math.abs(count))
}

/** Whether a number is all there with six digits. */
const isShort = (amount: number): boolean => Math.abs(Number(amount.toPrecision(6)) - amount) <= Math.abs(amount) * 1e-12

/** A format for what has units, from the largest to the smallest. */
const inUnits = (locale: string, units: ReadonlyArray<Unit>, unitDisplay: "narrow" | "short", zero?: Unit): Omit<Format, "step"> => {
  const smallest = units[units.length - 1]!
  const writeIn = (value: number, [size, unit]: Unit, exactness?: Exactness) => {
    const [amount, fine] = [value / size, exactness?.fine]
    return numberFormat(locale, { style: "unit", unit, unitDisplay, maximumSignificantDigits: digits(amount, 3, fine === undefined ? undefined : fine / size) }).format(amount)
  }
  const write: Format["write"] = (value, exactness) => {
    // Nothing is nothing in every unit.
    if (value === 0) return zero === undefined ? "0" : writeIn(0, zero)
    // Every digit of 100 seconds is in 100s, and not in 1.66666666666667m.
    return writeIn(value, units.find(([size]) => Math.abs(value) >= size && (exactness?.fine !== 0 || isShort(value / size))) ?? smallest, exactness)
  }
  return {
    write,
    ticks: (values) => {
      const sizes = values.map(Math.abs).filter((size) => size > 0)
      const [least, most] = [Math.min(...sizes), Math.max(...sizes)]
      // On a scale of tens, a millisecond and an hour have no unit that is good for both.
      if (least < most / 100) return values.map((value) => write(value, { fine: 0 }))
      const unit = units.find((unit) => unit[0] <= most && values.every((value) => fits(value, unit))) ?? smallest
      return values.map((value) => writeIn(value, unit, { fine: 0 }))
    }
  }
}

/** A number in full, as a chart with no format writes it, with something after it such as " req/s". */
export const number = (locale: string, after = ""): Format => ({
  write: (value, exactness) => numberText(locale, exactness?.fine === 0 ? 1e-12 : exactness?.fine)(value) + after,
  ticks: (values) => numberTexts(values, locale).map((text) => text + after)
})

/** A number that is short from 1,000 on, also where it is read: 45.2K. */
export const short = (locale: string, after = ""): Format => ({
  write: (value, exactness) =>
    numberFormat(locale, { maximumSignificantDigits: digits(value, 3, exactness?.fine), ...(Math.abs(value) >= 1000 && { notation: "compact" }) }).format(value) + after,
  // As short as the values beside it.
  ticks: (values) => numberTexts(values, locale, false, 1000).map((text) => text + after)
})

/** A part of one as percent: 0.25 is 25%. What is nearly all of it does not become all of it: 0.9996 is 99.96%. */
export const percent = (locale: string): Format => ({
  write: (value, exactness) => {
    const usual = value > 0.99 && value < 1 ? Math.min(15, Math.max(3, Math.ceil(-Math.log10(1 - value)))) : 3
    return numberFormat(locale, { style: "percent", maximumSignificantDigits: digits(value, usual, exactness?.fine) }).format(value)
  }
})

/** An amount of money, in full where it is read, and short on the scale. An amount that has to be exact can have its own `text`. */
export const money = (locale: string, currency: string): Format => {
  const style = { style: "currency", currency } as const
  const usual = numberFormat(locale, style).resolvedOptions().maximumFractionDigits ?? 2
  /** With as many decimals as a difference needs. An amount for one request can be far less than the smallest coin. */
  const writeTo = (value: number, fine: number) => {
    const decimals = fine === 0 ? 12 : Math.min(12, -Math.floor(Math.log10(fine)))
    return numberFormat(locale, { ...style, ...(decimals > usual && { maximumFractionDigits: decimals }) }).format(value)
  }
  const whole = (value: number) => numberFormat(locale, { ...style, maximumFractionDigits: 0 }).format(value)
  return {
    // What costs something is never written as if it cost nothing. What is left when a computer adds and takes away is nothing.
    write: (value, exactness) =>
      Number.isInteger(value) ? whole(value) : writeTo(value, Math.min(exactness?.fine ?? 1, Math.abs(value) < 10 ** -usual && Math.abs(value) > 1e-9 ? Math.abs(value) / 10 : 1)),
    ticks: (values) =>
      Math.max(...values.map(Math.abs)) >= 10_000
        ? values.map((value) => numberFormat(locale, { ...style, notation: "compact", maximumSignificantDigits: 15 }).format(value))
        : values.map(values.every(Number.isInteger) ? whole : (value) => writeTo(value, 0))
  }
}

const sizes = ["petabyte", "terabyte", "gigabyte", "megabyte", "kilobyte", "byte"]

/** An amount of data, where each step is 1024 of the one before. With `each`, it is for each second. */
export const bytes = (locale: string, each: "" | "second" = ""): Format => {
  const units = sizes.map((name, i): Unit => [1024 ** (sizes.length - 1 - i), each === "" ? name : `${name}-per-second`, 4])
  return { ...inUnits(locale, units, "short"), step: (distance) => (distance < 1 ? round(distance) : 2 ** Math.round(Math.log2(distance))) }
}

const [second, minute, hour, day] = [1000, 60_000, 3_600_000, 86_400_000]
const spans: ReadonlyArray<Unit> = [[day, "day", 2], [hour, "hour", 2], [minute, "minute", 2], [second, "second", 10], [1, "millisecond", 10], [0.001, "microsecond", 10]]

/** The steps of a clock, which is not counted in tens between a second and a day. */
const clock = [...[1, 2, 5, 10, 15, 30].flatMap((count) => [count * second, count * minute]), ...[1, 2, 3, 6, 12].map((count) => count * hour)]

/** How long something took, from milliseconds: 0.25 is 250μs, and 1500 is 1.5s. */
export const duration = (locale: string): Format => ({
  ...inUnits(locale, spans, "narrow", spans[4]!),
  step: (distance) => {
    if (distance < second) return round(distance)
    if (distance > 0.7 * day) return day * Math.max(1, round(distance / day))
    const away = (step: number) => Math.abs(Math.log(step / distance))
    return clock.reduce((nearest, step) => (away(step) < away(nearest) ? step : nearest))
  }
})
