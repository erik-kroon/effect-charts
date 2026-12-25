/**
 * Named amounts, for a `Pie` or a `Ranking`.
 *
 * ```ts
 * const browsers = Shares.make(rows, { name: (row) => row.browser, value: (row) => row.visits })
 * ```
 */
import * as Equal from "effect/Equal"
import * as Hash from "effect/Hash"
import * as Schema from "effect/Schema"
import type { Write } from "./Format.ts"
import { numberFormat, numberText } from "./Scale.ts"
import type { Words } from "./Words.ts"
import { wordsOf } from "./Words.ts"

export interface Options<in A> {
  readonly name: (row: A, index: number) => string
  /** `null` is an amount that nobody knows. It is listed, and has no part of the whole. */
  readonly value: (row: A, index: number) => number | null
  /** The words for the amount of a row. Give them when an amount must be read exactly. */
  readonly text?: (row: A, index: number) => string
  readonly color?: (row: A, index: number) => string | undefined
  /** Writes the amounts that have no `text`. */
  readonly format?: Write
  /** How many are listed. When there are more, the last one listed is the sum of the smallest. 8 unless you say. */
  readonly most?: number
  /** Whether the order of the rows stays. Without it, the largest comes first. */
  readonly inOrder?: boolean
  readonly locale?: string
  /** The words that this library says itself. `other` is the name of the ones that are added up. */
  readonly words?: Partial<Words>
}

export interface Share {
  readonly name: string
  readonly value: number | null
  readonly text: string
  /** Its part of the whole, from 0 to 1. */
  readonly part: number
  readonly partText: string
  readonly color: string | undefined
  /** Which colour of the theme it has, from 1 to 8. What was added up has none of its own, so it is 0. */
  readonly tone: number
  /** The indexes in the rows given to `make`. More than one for what was added up. */
  readonly rows: ReadonlyArray<number>
}

export class Shares {
  readonly all: ReadonlyArray<Share>
  readonly total: number
  readonly totalText: string
  readonly words: Words

  constructor(all: ReadonlyArray<Share>, total: number, totalText: string, words: Words) {
    this.words = words
    this.all = all
    this.total = total
    this.totalText = totalText
  }

  /** Whether nobody knows any amount. Amounts that are all zero are known, and are no reason to say that there is no data. */
  get isEmpty(): boolean {
    return this.all.every(({ value }) => value === null)
  }

  [Equal.symbol](that: Equal.Equal): boolean {
    return this === that
  }

  [Hash.symbol](): number {
    return Hash.string("effect-charts/Shares")
  }
}

export const SharesSchema: Schema.declare<Shares> = Schema.declare((value): value is Shares => value instanceof Shares)

/** Reads the rows into shares. An amount below zero has no part of a whole, so it is an error. So are two rows with one name. */
export const make = <A>(rows: ArrayLike<A>, options: Options<A>): Shares => {
  const { format, inOrder = false, locale = "en", most = 8 } = options
  const words = wordsOf(options.words)
  const { missing, other } = words
  const own = typeof format === "object" ? format.write : format
  const write = (value: number) => (own ?? numberText(locale))(value)
  const percent = numberFormat(locale, { style: "percent", maximumFractionDigits: 1 })
  // A very small part is not no part.
  const tiny = numberFormat(locale, { style: "percent", maximumSignificantDigits: 1 })
  const seen = new Set<string>()
  const read = Array.from(rows, (row, index) => {
    const given = options.value(row, index)
    const value = given === null || !Number.isFinite(given) ? null : given
    const name = options.name(row, index)
    if (seen.has(name)) throw new RangeError(`Shares.make: there are two rows for "${name}"`)
    seen.add(name)
    if (value !== null && value < 0) throw new RangeError(`Shares.make: "${name}" is ${value}, and a part of a whole cannot be below zero`)
    const text = value === null ? missing : options.text === undefined ? write(value) : options.text(row, index)
    return { name, value, text, color: options.color?.(row, index), rows: [index] }
  })
  const sorted = inOrder ? read : [...read].sort((one, two) => (two.value ?? -1) - (one.value ?? -1))
  // The ones to add up are the smallest, also when the order stays. Two and more: one alone would only lose its name.
  const small = new Set([...read].sort((one, two) => (two.value ?? -1) - (one.value ?? -1)).slice(Math.max(1, most) - 1))
  const isMany = read.length > most
  // The data may have a row for the rest too.
  for (const each of read) if (each.name === other) small.add(each)
  const kept = isMany ? sorted.filter((each) => !small.has(each)) : sorted
  const isKnown = [...small].some(({ value }) => value !== null)
  const sum = isKnown ? [...small].reduce((all, { value }) => all + (value ?? 0), 0) : null
  const shown = isMany
    ? [...kept, { name: other, value: sum, text: sum === null ? missing : write(sum), color: undefined, rows: [...small].flatMap(({ rows }) => rows) }]
    : kept
  const total = read.reduce((all, { value }) => all + (value ?? 0), 0)
  return new Shares(
    shown.map((each, index) => {
      const part = total === 0 ? 0 : (each.value ?? 0) / total
      return {
        ...each,
        part,
        // What is nearly all of it is not all of it, when another one has a part too.
        partText: each.value === null ? "" : (part > 0 && part < 0.0005 ? tiny : percent).format(part < 1 ? Math.min(part, 0.999) : part),
        tone: isMany && index === shown.length - 1 ? 0 : (index % 8) + 1
      }
    }),
    total,
    write(total),
    words
  )
}
