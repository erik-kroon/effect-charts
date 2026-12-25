/**
 * Ways to write the values of a chart, for `y.format` and wherever a value is read. Each is made once for a language.
 *
 * ```ts
 * Chart.make(rows, { x, y: Format.y(Format.bytes("en")), marks })
 * ```
 */
import type { Y } from "./Chart.ts"
import { numberFormat } from "./Scale.ts"

export interface Format {
  readonly write: (value: number) => string
  /** What the values are counted in, so that the ticks are round numbers of it. */
  readonly base?: number
}

/** What `Chart.make` needs for a format, with what else you want to say about y. */
export const y = ({ base, write }: Format, more: Omit<Y, "format" | "base"> = {}): Y => ({
  ...more,
  format: write,
  ...(base !== undefined && { base })
})

/** A number with something after it, such as " req/s". */
export const number = (locale: string, after = ""): Format => {
  const large = numberFormat(locale, { maximumFractionDigits: 2, notation: "compact" })
  const small = numberFormat(locale, { maximumSignificantDigits: 3 })
  return { write: (value) => (Math.abs(value) >= 1000 ? large : small).format(value) + after }
}

/** A part of one as percent: 0.25 is 25%. */
export const percent = (locale: string): Format => {
  const format = numberFormat(locale, { style: "percent", maximumFractionDigits: 1 })
  return { write: (value) => format.format(value) }
}

/** An amount of money, in full. An amount that has to be exact should come with its own `text` in place of this. */
export const money = (locale: string, currency: string): Format => {
  const whole = numberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 })
  const exact = numberFormat(locale, { style: "currency", currency })
  return { write: (value) => (Number.isInteger(value) ? whole : exact).format(value) }
}

const sizes = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte", "petabyte"] as const

/** An amount of data, where each step is 1024 of the one before. With `each`, it is for each second. */
export const bytes = (locale: string, each: "" | "second" = ""): Format => ({
  base: 1024,
  write: (value) => {
    // Nothing is nothing in every unit.
    if (value === 0) return "0"
    const size = Math.min(sizes.length - 1, Math.max(0, Math.floor(Math.log2(Math.abs(value) || 1) / 10)))
    const unit = each === "" ? sizes[size]! : `${sizes[size]!}-per-second`
    return numberFormat(locale, { style: "unit", unit, unitDisplay: "short", maximumFractionDigits: 1 }).format(value / 1024 ** size)
  }
})

const spans = [
  [86_400_000, "day"],
  [3_600_000, "hour"],
  [60_000, "minute"],
  [1000, "second"],
  [1, "millisecond"],
  [0.001, "microsecond"]
] as const

/** How long something took, from milliseconds: 0.25 is 250μs, and 1500 is 1.5s. */
export const duration = (locale: string): Format => ({
  write: (value) => {
    const [length, unit] = value === 0 ? spans[4] : spans.find(([length]) => Math.abs(value) >= length) ?? spans[5]
    return numberFormat(locale, { style: "unit", unit, unitDisplay: "narrow", maximumFractionDigits: 1 }).format(value / length)
  }
})
