/**
 * Ways to write values: on a scale, in the box of what is read, and wherever a value stands. Each is made once for a language.
 *
 * ```ts
 * Chart.make(rows, { x, y: { format: Format.bytes("en") }, marks })
 * ```
 *
 * A function `(value) => string` is a format too, wherever one is taken.
 */
import { numberFormat } from "./Scale.ts"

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
  /** Writes a number of the scale, when that should be shorter than elsewhere. */
  readonly tick?: (value: number) => string
  /** What the values are counted in, so that the ticks are round numbers of it. 1024 for bytes. */
  readonly base?: number
}

/** A format, or a function that writes a value. */
export type Write = Format | Format["write"]

export const formatOf = (write: Write): Format => (typeof write === "function" ? { write } : write)

/** How many digits a value needs, so that a difference of `fine` can be seen. */
const digits = (value: number, usual: number, fine: number | undefined): number =>
  fine === undefined || value === 0
    ? usual
    : fine === 0
    ? 15
    : Math.min(15, Math.max(usual, Math.floor(Math.log10(Math.abs(value))) - Math.floor(Math.log10(fine)) + 1))

/** How fine a difference is, once the value stands in a larger unit. */
const scaled = (exactness: Exactness | undefined, by: number): number | undefined => (exactness?.fine === undefined ? undefined : exactness.fine / by)

/** A number with something after it, such as " req/s". */
export const number = (locale: string, after = ""): Format => ({
  write: (value, exactness) =>
    numberFormat(locale, { maximumSignificantDigits: digits(value, 3, exactness?.fine), ...(Math.abs(value) >= 1000 && { notation: "compact" }) }).format(value) + after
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
  const whole = numberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 })
  const exact = numberFormat(locale, { style: "currency", currency })
  const usual = exact.resolvedOptions().maximumFractionDigits ?? 2
  const write: Format["write"] = (value, exactness) => {
    if (Number.isInteger(value)) return whole.format(value)
    const { fine = 1 } = exactness ?? {}
    // An amount for one request can be far less than the smallest coin.
    const decimals = fine === 0 ? 12 : Math.min(12, -Math.floor(Math.log10(fine)))
    return (decimals > usual ? numberFormat(locale, { style: "currency", currency, maximumFractionDigits: decimals }) : exact).format(value)
  }
  return {
    write,
    tick: (value) =>
      Math.abs(value) >= 10_000 || !Number.isInteger(value)
        ? numberFormat(locale, { style: "currency", currency, maximumSignificantDigits: 15, ...(Math.abs(value) >= 10_000 && { notation: "compact" }) }).format(value)
        : write(value)
  }
}

const sizes = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte", "petabyte"] as const

/** An amount of data, where each step is 1024 of the one before. With `each`, it is for each second. */
export const bytes = (locale: string, each: "" | "second" = ""): Format => ({
  base: 1024,
  write: (value, exactness) => {
    // Nothing is nothing in every unit.
    if (value === 0) return "0"
    const size = Math.min(sizes.length - 1, Math.max(0, Math.floor(Math.log2(Math.abs(value)) / 10)))
    const unit = each === "" ? sizes[size]! : `${sizes[size]!}-per-second`
    return numberFormat(locale, { style: "unit", unit, unitDisplay: "short", maximumSignificantDigits: digits(value / 1024 ** size, 3, scaled(exactness, 1024 ** size)) }).format(value / 1024 ** size)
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
  write: (value, exactness) => {
    const [length, unit] = value === 0 ? spans[4] : spans.find(([length]) => Math.abs(value) >= length) ?? spans[5]
    return numberFormat(locale, { style: "unit", unit, unitDisplay: "narrow", maximumSignificantDigits: digits(value / length, 3, scaled(exactness, length)) }).format(value / length)
  }
})
