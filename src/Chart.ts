/**
 * What a chart shows: rows, where each one stands on x, and the marks that draw its values.
 *
 * `make` reads the rows once into columns of numbers. The chart it gives back never changes and is compared by reference, so
 * it can be a prop or a part of the Model however many rows it has. Make it when the data comes, not in a view.
 *
 * A `Float64Array` is used as it is, so do not write in it afterwards. For live data, make a new chart from a new column.
 *
 * ```ts
 * const cash = Chart.make(rows, {
 *   x: Chart.time((row) => row.month),
 *   marks: [
 *     Chart.line({
 *       name: "Cash",
 *       y: (row) => row.cash,
 *       estimate: { name: "Forecast", when: (row) => row.isForecast }
 *     })
 *   ]
 * })
 * ```
 */
import * as Equal from "effect/Equal"
import * as Hash from "effect/Hash"
import * as Schema from "effect/Schema"
import type { Column, Curve, Range, View } from "./internal/path.ts"
import { inkOf, slotsOf } from "./internal/bars.ts"
import * as path from "./internal/path.ts"
import { blocksOf, extent, forget } from "./internal/blocks.ts"
import { below } from "./internal/path.ts"
import { isMeaning, tonesFor } from "./internal/style.ts"
import type { Span, Stacked } from "./internal/stacks.ts"
import { stacked } from "./internal/stacks.ts"
import type { Format, Write } from "./Format.ts"
import { formatOf } from "./Format.ts"
import type { Every, YScale } from "./Scale.ts"
import { areYears, isWhole, lastTime, leastOf, missingBetween, numberText, timeText, unitFor } from "./Scale.ts"
import type { Paint } from "./Paint.ts"
import type { events as drawEvents, notes as drawNotes, periods as drawPeriods, rules as drawRules } from "./Draw.ts"
import type { Reading, Scene } from "./Scene.ts"
import type { Words } from "./Words.ts"
import { wordsOf } from "./Words.ts"
import type { Zone } from "./Zone.ts"

export type { Every } from "./Scale.ts"

/**
 * The value of a row. `null` is a value that nobody knows: the chart shows a gap there, and says that it is missing.
 * `undefined` is for a row that the mark has nothing to do with, and nothing is said about it.
 */
export type Value = number | null | undefined

/** One value for each row: a function of the row, or a column that is used as it is, without a copy. */
export type Values<A> = ((row: A, index: number) => Value) | Float64Array

/** A time: milliseconds since 1970, a `Date`, or a `DateTime` of Effect. */
export type Time = number | Date | { readonly epochMilliseconds: number }

/** Where the rows stand on x. */
export interface X<in A> {
  readonly kind: "time" | "number" | "category"
  readonly at: ((row: A, index: number) => Time) | Float64Array | undefined
  readonly name: ((row: A, index: number) => string) | undefined
  readonly format: Format | undefined
  readonly every: Every | undefined
  readonly until: Time | undefined
  readonly domain: readonly [from: Time, to: Time] | undefined
  readonly to: ((row: A, index: number) => Time) | undefined
  readonly ticks: Ticks | undefined
}

/** A place on a scale that gets words: with its own, or with the ones that the scale would write. */
export type TickAt = number | { readonly at: number; readonly text: string; readonly under?: string }

/**
 * Which places of a scale have words, when you decide it: about how many at most, the places themselves, or a function that gets what is
 * in view and gives them. Words that would stand on others are left out.
 */
export type Ticks = number | ReadonlyArray<TickAt> | ((from: number, to: number) => ReadonlyArray<TickAt>)

export interface NumberOptions<in A = never, T = number> {
  /**
   * Where each row ends, for rows that are a part of x and not a place on it, such as the bins of a histogram. A bar is then as
   * wide as its row. The rows may not lie over each other.
   */
  readonly to?: (row: A, index: number) => T
  /** The ends of x, whatever the rows are. Give charts that stand under each other the same ones, and their places line up. */
  readonly domain?: readonly [from: T, to: T]
  /** Writes a place on x where a person reads its values. Numbers are written like this on the scale too. */
  readonly format?: Write
  readonly ticks?: Ticks
}

export interface TimeOptions<in A = never> extends NumberOptions<A, Time> {
  /**
   * How often a row comes. A row that is not there is then a gap that can be seen. Without this, a line goes straight from
   * February to April and says nothing about March, since only you know that there should have been one.
   */
  readonly every?: Every
  /**
   * Up to when rows should have come, for data that can stop: with `every`, what should be there after the last row is missing too. Give the
   * time when you asked for the rows. Without it, a service that stopped an hour ago looks as if the chart ended there.
   */
  readonly until?: Time
}

/** Rows at a time. Ticks and dates are in UTC, or in the `zone` of the chart. Give dates as "2026-01-01": a browser reads "2026-1-1" as a local time. */
export const time = <A>(at: ((row: A, index: number) => Time) | Float64Array, options?: TimeOptions<A>): X<A> => ({
  kind: "time",
  at,
  name: undefined,
  format: options?.format === undefined ? undefined : formatOf(options.format),
  every: options?.every,
  until: options?.until,
  domain: options?.domain,
  to: options?.to,
  ticks: options?.ticks
})

/** Rows at a number. */
export const number = <A>(at: ((row: A, index: number) => number) | Float64Array, options?: NumberOptions<A>): X<A> => ({
  kind: "number",
  at,
  name: undefined,
  format: options?.format === undefined ? undefined : formatOf(options.format),
  every: undefined,
  until: undefined,
  domain: options?.domain,
  to: options?.to,
  ticks: options?.ticks
})

/** Rows beside each other in the order they come, each with a name. Two rows with the same name stay two. */
export const category = <A>(name: (row: A, index: number) => string): X<A> => ({
  kind: "category",
  at: undefined,
  name,
  format: undefined,
  every: undefined,
  until: undefined,
  domain: undefined,
  to: undefined,
  ticks: undefined
})

/**
 * The part of a mark that is not settled, such as a forecast or a month that has not ended. It is drawn with dashes or a
 * lighter fill, has a name of its own in the legend, and is read out with that name.
 */
export interface Estimate<in A> {
  readonly name: string
  readonly when: (row: A, index: number) => boolean
}

export interface MarkOptions<in A> {
  /** What the values are. A person reads it in the legend and beside each value, so two marks need two names. */
  readonly name: string
  readonly y: Values<A>
  /** The words for the value of a row. Give them when a value must be read exactly, such as an amount of money. */
  readonly text?: (row: A, index: number) => string
  /**
   * A CSS colour, or "critical", "warning" or "good" for the ones of the theme that mean this. Without one, the mark gets the next
   * colour of the theme.
   */
  readonly color?: string
  readonly estimate?: Estimate<A>
  /** What changes how the mark is drawn or adds to it, one after the other: from `Paint`, or your own. */
  readonly paint?: ReadonlyArray<Paint>
}

/** A colour for each row, such as "critical" for a loss. A row with `undefined` has the colour of the mark. */
export type ColorOf<A> = string | ((row: A, index: number) => string | undefined)

export interface LineOptions<in A> extends MarkOptions<A> {
  /** `smooth` never goes above or below the values. `straight` is the default, since it adds nothing of its own. */
  readonly curve?: Curve
  /** Long dashes, for what the other lines are compared with: a budget, or last year. Or a pattern of your own, such as "2 6". */
  readonly dash?: boolean | string
  /** How thick the line is, in pixels. 2 unless you say. */
  readonly width?: number
}

export interface BandOptions<in A> extends Omit<MarkOptions<A>, "y"> {
  readonly low: Values<A>
  readonly high: Values<A>
  readonly curve?: Curve
}

export interface AreaOptions<in A> extends LineOptions<A> {
  /** How strong the colour under the line is, from 0 to 1. The theme says it for all areas. */
  readonly strength?: number
  /** Marks of the same kind with the same `stack` stand on each other. */
  readonly stack?: string
}

export interface BarOptions<in A> extends Omit<MarkOptions<A>, "color"> {
  readonly color?: ColorOf<A>
  /** Bars with the same `stack` stand on each other. Other bars stand beside each other. */
  readonly stack?: string
  /** How thick a bar is at most, in pixels. 24 unless you say. Bars that stand beside each other have the same. */
  readonly width?: number
  /** How round the end of a bar is, in pixels. 4 unless you say, and 0 is square. */
  readonly radius?: number
}

export interface Mark<in A> {
  /** A `cell` is a row of a heatmap. `Grid` makes them, and a `Figure` does not draw them. */
  readonly kind: "line" | "area" | "band" | "bar" | "dot" | "cell"
  readonly options: Omit<LineOptions<A>, "color"> & { readonly color?: ColorOf<A>; readonly stack?: string; readonly radius?: number; readonly strength?: number; readonly low?: Values<A> }
  readonly dots?: DotKind
  readonly code?: Code
}

/** What draws a mark. It comes with the mark, so that a chart does not carry the code of marks that it does not have. */
export interface Code {
  readonly stacked?: typeof stacked
  readonly area?: typeof path.area
  readonly bars?: { readonly inkOf: typeof inkOf; readonly slotsOf: typeof slotsOf; readonly draw: typeof path.bars }
  /** For the rows of a heatmap, where the pointer and the keys go up and down too. `down` is from 0 to 1. */
  readonly cells?: {
    readonly laneOf: (chart: Chart, down: number) => number
    /** Where a key goes from there: up, down, or nowhere. */
    readonly downAfter: (chart: Chart, key: string, down: number) => number
    /** One cell as a sentence. */
    readonly said: (reading: Reading, series: Series) => string
  }
}

const areaCode: Code = { stacked, area: path.area }
const bandCode: Code = { area: path.area }
const barCode: Code = { stacked, bars: { inkOf, slotsOf, draw: path.bars } }

/** How dots are drawn and found. It comes with the mark, from `Dots`, so that a chart with no dots does not carry it. */
export interface DotKind {
  readonly draw: (xs: Column, ys: Column, range: Range, view: View, isDrawn: (index: number) => boolean) => string
  readonly nearest: (scene: Scene, across: number, down: number) => number | undefined
}

/** A line through the values. */
export const line = <A>(options: LineOptions<A>): Mark<A> => ({ kind: "line", options })

/** The space between zero and the values, with a line on its edge. */
export const area = <A>(options: AreaOptions<A>): Mark<A> => ({ kind: "area", options, code: areaCode })

/** The space between two values, such as the range of a forecast. It has no line of its own. */
export const band = <A>({ high, ...options }: BandOptions<A>): Mark<A> => ({ kind: "band", options: { ...options, y: high }, code: bandCode })

/** A bar from zero to each value. */
export const bar = <A>(options: BarOptions<A>): Mark<A> => ({ kind: "bar", options, code: barCode })

/** A line across the chart at a value, such as a limit. The scale always has it. */
export interface Rule {
  readonly name: string
  readonly y: number
  /** For a range that is good or bad: its other end. It is then a field, and not a line. */
  readonly to?: number
  /** The words for the value. */
  readonly text?: string
  readonly color?: string
}

/** A part of x that something was true for, such as an incident. */
export interface Period {
  readonly name: string
  readonly from: Time
  readonly to: Time
  readonly color?: string
}

/** Something that happened at one place on x, such as a release. */
export interface Event {
  readonly name: string
  readonly at: Time
  readonly color?: string
}

/** What a chart is told beside its values. `Notes.make` makes them, and brings what places them and draws them. */
export interface Notes {
  readonly rules: ReadonlyArray<Rule>
  readonly periods: ReadonlyArray<Period>
  readonly events: ReadonlyArray<Event>
  readonly code: NotesCode
}

/** What notes bring with them, so that a chart that has none does not carry it. */
export interface NotesCode {
  /** The notes with their places on x, from left to right, and how many have none. */
  readonly told: (
    notes: Notes,
    places: { readonly isShown: (at: number) => boolean; readonly momentOf: (time: Time) => number; readonly partOf: (from: Time, to: Time) => { readonly from: number; readonly to: number } }
  ) => Pick<Chart, "rules" | "periods" | "events" | "skipped">
  readonly placed: (chart: Chart, view: View, width: number, slots: Scene["slots"], placeY: (value: number) => number) => Pick<Scene, "rules" | "periods" | "events">
  readonly saidAt: (scene: Scene, position: number) => Pick<Reading, "events" | "periods">
  readonly rules: typeof drawRules
  readonly periods: typeof drawPeriods
  readonly events: typeof drawEvents
  readonly list: typeof drawNotes
}

export interface Y {
  /** What the numbers are, such as "Requests per second". It stands over the scale. */
  readonly name?: string
  /** `Log.log` for a scale where each step is ten times the one before. Such a scale has no zero. */
  readonly scale?: YScale
  /**
   * Whether the scale always has zero. It does unless this is `false`, since a scale from another number makes a small change
   * look large. Bars and areas always have zero.
   */
  readonly zero?: boolean
  /** Values that the scale always has. The scale still grows past them when a value does. */
  readonly include?: ReadonlyArray<number>
  /** The exact ends of the scale, whatever the values are. A mark is cut where it goes outside. */
  readonly domain?: readonly [from: number, to: number]
  /** The least distance between two ticks. Use 1 for things that are counted, since nobody has half a request. */
  readonly step?: number
  /** Whether the scale ends on round numbers. It does unless this is `false`. */
  readonly nice?: boolean
  /** Writes the numbers of the scale, and the values that have no `text` of their own: a `Format`, or a function. */
  readonly format?: Write
  readonly ticks?: Ticks
  /** At which side of the plot the scale stands. The left one, unless you say. */
  readonly side?: "left" | "right"
}

export interface Options<in A> {
  readonly x: X<A>
  readonly y?: Y
  readonly marks: ReadonlyArray<Mark<A>>
  /** Limits, what was true for a while, and what happened: `Notes.make({ rules, periods, events })`. */
  readonly notes?: Notes
  /** Where the clock and the calendar are read, from `Zone.make`. UTC without it. */
  readonly zone?: Zone
  /** The language of numbers and dates, such as "sv-SE". It is "en" unless you say, the same on a server and in a browser. */
  readonly locale?: string
  /** The words that this library says itself, where they should not be English. */
  readonly words?: Partial<Words>
}

/** A part of a mark that is all settled or all estimated. A line to an estimate belongs to the estimate. */
export interface Part {
  readonly first: number
  readonly last: number
  readonly isEstimate: boolean
}

/** A mark as columns of numbers. */
export interface Series {
  readonly kind: Mark<never>["kind"]
  readonly name: string
  readonly estimateName: string | undefined
  readonly color: string | undefined
  /** Which colour of the theme it has, from 1 to 8. */
  readonly tone: number
  /** How many times all of the colours were used before it. The same colour then has another dash, or is lighter. */
  readonly round: number
  readonly dash: boolean | string
  /** How thick its line is, or a bar at most. */
  readonly width: number | undefined
  readonly radius: number | undefined
  readonly strength: number | undefined
  readonly paint: ReadonlyArray<Paint>
  /** For a mark with colours for its rows: which one each row has, from 1, and the mark in each of them. 0 is its own colour. */
  readonly tints: { readonly of: Uint16Array; readonly series: ReadonlyArray<Series> } | undefined
  readonly curve: Curve
  readonly stack: string | undefined
  /** What a person reads. */
  readonly values: Column
  /** Where the mark starts and ends on y, as places on the scale. For a line, both are its values. */
  readonly low: Column
  readonly high: Column
  /** Where its line goes. In a stack of areas it is not there where the part is nothing. */
  readonly edge: Column
  /** How many values are known and have no place on the scale, such as zero on a scale of tens. */
  readonly unplaced: number
  /** The lowest and the highest place. */
  readonly extent: readonly [low: number, high: number] | undefined
  /** How many values nobody knows, and which rows have nothing to do with the mark. */
  readonly unknown: number
  readonly absent: Uint8Array | undefined
  readonly estimated: Uint8Array | undefined
  readonly parts: ReadonlyArray<Part>
  /** In a stack of bars, the rows where this part is the outermost. */
  readonly ends: Uint8Array | undefined
  readonly textAt: (position: number) => string
  readonly dots: DotKind | undefined
  readonly code: Code | undefined
}

const isTimeObject = (at: Time): at is { readonly epochMilliseconds: number } =>
  typeof at === "object" && "epochMilliseconds" in at

const refuse = (why: string): never => {
  throw new RangeError(`Chart.make: ${why}`)
}

const toNumber = (at: Time): number => {
  if (typeof at === "number") return at
  if (typeof at !== "object" || at === null) {
    refuse(`${JSON.stringify(at)} is no place on x. Give a number, a Date or a DateTime`)
  }
  return isTimeObject(at) ? at.epochMilliseconds : at.getTime()
}

/** Numbers past this cannot be counted with: the distance between two of them is already without end. */
const largest = 1e300

export const isUsable = (value: unknown): value is number => typeof value === "number" && Math.abs(value) < largest

const checkLength = (column: Float64Array, length: number, what: string): Float64Array => {
  if (column.length === length) return column
  return refuse(`${what} has ${column.length} values for ${length} rows`)
}

/** A column that the caller made. Only a number without end makes a copy, where it is a value that nobody knows. */
const cleaned = (
  column: Float64Array
): { readonly values: Column; readonly unknown: number; readonly extent: readonly [number, number] | undefined } => {
  // Live data can come in the same column each time.
  forget(column)
  const found = extent(column, [0, column.length])
  if (found !== undefined && !(isUsable(found[0]) && isUsable(found[1]))) return cleaned(column.map((value) => (isUsable(value) ? value : NaN)))
  let unknown = blocksOf(column)?.unknown
  if (unknown === undefined) {
    unknown = 0
    for (let i = 0; i < column.length; i++) if (column[i] !== column[i]) unknown++
  }
  return { values: column, unknown, extent: found }
}

interface Placed {
  readonly xs: Column
  /** The index of each row, when they do not come from left to right. It is -1 where a row should have been. */
  readonly order: Int32Array | undefined
}

/** Where each row stands. */
const inOrder = <A>(rows: ArrayLike<A>, x: X<A>): Placed => {
  const { at } = x
  const all = at === undefined
    ? Float64Array.from({ length: rows.length }, (_, i) => i)
    : at instanceof Float64Array
    ? checkLength(at, rows.length, "x")
    : Float64Array.from({ length: rows.length }, (_, i) => toNumber(at(rows[i]!, i)))
  // In order, only the two ends can be too large. NaN is never at or after another number.
  let isInOrder = all.length === 0 || (isUsable(all[0]) && isUsable(all[all.length - 1]))
  for (let i = 1; isInOrder && i < all.length; i++) isInOrder = all[i]! >= all[i - 1]!
  if (isInOrder) return { xs: all, order: undefined }
  const order = Int32Array.from({ length: all.length }, (_, i) => i)
    .filter((i) => isUsable(all[i]))
    .sort((one, other) => all[one]! - all[other]! || one - other)
  return { xs: Float64Array.from(order, (i) => all[i]!), order }
}

/** More than this is a mistake in `every`, and would fill the memory. */
const mostAdded = 1_000_000

/** Puts a place where each row that did not come should have been. */
const withMissing = ({ order, xs }: Placed, every: Every, until: number, zone: Zone | undefined): Placed => {
  const places: Array<number> = []
  const indexes: Array<number> = []
  let added = 0
  for (let i = 0; i <= xs.length; i++) {
    if (i > 0) {
      // A row can be a little late, so the one that should come just now is not missing yet.
      const missing = missingBetween(xs[i - 1]!, i < xs.length ? xs[i]! : until, every, mostAdded - added, zone)
      added += missing.length
      if (added > mostAdded) refuse(`with every ${every}, more than a million rows are missing`)
      for (const at of missing) {
        places.push(at)
        indexes.push(-1)
      }
    }
    if (i === xs.length) break
    places.push(xs[i]!)
    indexes.push(order === undefined ? i : order[i]!)
  }
  return added === 0 ? { order, xs } : { xs: Float64Array.from(places), order: Int32Array.from(indexes) }
}

const partsOf = (estimated: Uint8Array | undefined, length: number): ReadonlyArray<Part> => {
  if (estimated === undefined) return [{ first: 0, last: length, isEstimate: false }]
  const parts: Array<Part> = []
  let first = 0
  for (let i = 1; i <= length; i++) {
    if (i < length && estimated[i] === estimated[first]) continue
    const isEstimate = estimated[first] === 1
    parts.push(isEstimate ? { first: Math.max(0, first - 1), last: Math.min(length, i + 1), isEstimate } : { first, last: i, isEstimate })
    first = i
  }
  return parts
}

/** Where each mark starts and ends. A line does at its values. */
const spansOf = (marks: ReadonlyArray<Stacked & { readonly code: Code | undefined }>, values: ReadonlyArray<Column>, length: number, floor: number): ReadonlyArray<Span> =>
  marks.find(({ code }) => code?.stacked !== undefined)?.code!.stacked!(marks, values, length, floor) ?? values.map((own) => ({ low: own, high: own, edge: own, ends: undefined }))

/** How far apart rows usually are: the middle of up to a thousand distances. One long gap, or two rows at once, do not change it. */
const usualStep = (xs: Column): number => {
  const all: Array<number> = []
  const every = Math.max(1, Math.floor(xs.length / 1000))
  for (let i = every; i < xs.length; i += every) if (xs[i]! > xs[i - 1]!) all.push(xs[i]! - xs[i - 1]!)
  return all.sort((one, other) => one - other)[(all.length - 1) >> 1] ?? NaN
}

/**
 * The least distance between two rows. A few rows that nearly share a place with another do not count, or every bar would become a hairline.
 * When many do, as when rows come in pairs, they are how the rows are.
 */
const leastStep = (xs: Column, usual: number): number => {
  let [least, leastOfAll, near] = [usual, usual, 0]
  for (let i = 1; i < xs.length; i++) {
    const step = xs[i]! - xs[i - 1]!
    if (step > usual / 20) least = Math.min(least, step)
    else if (step > 0) {
      near++
      leastOfAll = Math.min(leastOfAll, step)
    }
  }
  return near * 5 > xs.length ? leastOfAll : least
}

const hour = 3_600_000
const day = 24 * hour

/** Whether something that comes this often can be a date, with no hour. */
const isOfDays = (every: Every | undefined): boolean =>
  typeof every === "number" ? every >= day : every === undefined || every === "day" || every === "week" || every === "month" || every === "year"

const orBelow = (place: number): number => (place === place ? place : below)

type Fields = Omit<Chart, "length" | "isEmpty" | "without" | typeof Equal.symbol | typeof Hash.symbol>

/** A chart that is ready to be drawn. Make one with `make`. */
export class Chart {
  declare readonly kind: X<never>["kind"]
  /** Where the rows stand, from left to right. */
  declare readonly xs: Column
  /** Where each row ends, when rows are parts of x. */
  declare readonly ends: Column | undefined
  /** Where the value of each row stands: at its place, and in the middle of a row that is a part of x. */
  declare readonly middles: Column
  declare readonly series: ReadonlyArray<Series>
  declare readonly y: Y
  declare readonly locale: string
  declare readonly words: Words
  declare readonly rules: ReadonlyArray<Rule>
  declare readonly periods: ReadonlyArray<{ readonly period: Period; readonly from: number; readonly to: number }>
  /** What happened, from left to right. */
  declare readonly events: ReadonlyArray<{ readonly event: Event; readonly at: number }>
  /** What places its notes and draws them, when it has some. */
  declare readonly notes: NotesCode | undefined
  declare readonly zone: Zone | undefined
  /** The ends of x, when they were given. */
  declare readonly domain: { readonly from: number; readonly to: number } | undefined
  /** How far apart the rows are. A bar has this much room. */
  declare readonly step: number
  /** The names of the marks that are not shown. */
  declare readonly hidden: ReadonlyArray<string>
  /** How many rows, periods and events have no place on x. They cannot be drawn, so check this when your data can hold a wrong date. */
  declare readonly skipped: number
  /** How the numbers of the x scale are written, when that was given. */
  declare readonly xFormat: Format | undefined
  declare readonly xTicks: Ticks | undefined
  /** The least distance between two ticks. Between two whole numbers, or two months, there is no row that a tick could be for. */
  declare readonly finest: number
  /** Every mark, also those that are not shown. */
  declare readonly all: ReadonlyArray<Series>
  /** The index in the rows given to `make` of the row at a position from the left. `undefined` where a row did not come. */
  declare readonly rowAt: (position: number) => number | undefined
  /** The time, number or name of a row, in words. */
  declare readonly textAt: (position: number) => string
  /** The name of a category, or `undefined` for the other scales. */
  declare readonly nameAt: ((position: number) => string) | undefined
  /** The words for a value that no row has to have, such as a sum, as fine as the values of the marks. With 0 as `fine`, they have every digit. */
  declare readonly valueText: (value: number, fine?: number) => string
  /** The words for the rows from one position to another. */
  declare readonly rowsText: (first: number, last: number) => string
  /** The words for a place on x that no row has to be at, and for what is between two of them. */
  declare readonly xText: (at: number) => string
  declare readonly rangeText: (from: number, to: number) => string
  /**
   * Where a time stands on x. All times in a chart are moments. When its rows are dates and it has a zone, a date is the moment when its
   * day starts there, and `zone.toLocal` makes a date of it again.
   */
  declare readonly placeOf: (time: Time) => number
  /** The same for a part of x. */
  declare readonly partOf: (part: { readonly from: number; readonly to: number }) => { readonly from: number; readonly to: number }
  readonly #without = new Map<string, Chart>()

  constructor(fields: Fields) {
    Object.assign(this, fields)
  }

  /** How many rows are drawn. */
  get length(): number {
    return this.xs.length
  }

  /**
   * The same chart without some of its marks. What is left keeps its colours, stands on what is left under it, and gets the
   * whole scale. The same names give the same chart again.
   */
  without(names: ReadonlyArray<string>): Chart {
    if (names.length === 0 && this.hidden.length === 0) return this
    const wanted = this.all.filter(({ name }) => names.includes(name)).map(({ name }) => name)
    // With nothing left to see, all of them are there. New data can have other marks than the ones that were hidden.
    const hidden = wanted.length === this.all.length ? [] : wanted
    const key = JSON.stringify(hidden)
    const known = key === JSON.stringify(this.hidden) ? this : this.#without.get(key)
    if (known !== undefined) return known
    const series = restacked(this.all.filter(({ name }) => !hidden.includes(name)), this.length, this.y)
    const made = new Chart({ ...this, series, hidden })
    this.#without.set(key, made)
    return made
  }

  /** Whether no mark has a known value. */
  get isEmpty(): boolean {
    return this.series.every(({ values }) => values.every((value) => value !== value))
  }

  // A chart can hold a million numbers, so it is never compared by what is in it.
  [Equal.symbol](that: Equal.Equal): boolean {
    return this === that
  }

  [Hash.symbol](): number {
    return Hash.string("effect-charts/Chart")
  }
}

/** Puts marks on each other again, after one of them is gone. */
const restacked = (all: ReadonlyArray<Series>, length: number, { scale }: Y): ReadonlyArray<Series> => {
  if (all.every(({ stack }) => stack === undefined)) return all
  const spans = spansOf(all, all.map(({ values }) => values), length, 0)
  return all.map((series, index) => (series.stack === undefined || scale !== undefined ? series : { ...series, ...spans[index]! }))
}

/** A chart as a prop, or as a part of a Model. */
export const ChartSchema: Schema.declare<Chart> = Schema.declare((value): value is Chart => value instanceof Chart)

/** Reads the rows into a chart. The rows may come in any order. */
export const make = <A>(rows: ArrayLike<A>, options: Options<A>): Chart => {
  const { locale = "en", marks, notes, x, y = {} } = options
  const words = wordsOf(options.words)
  const { scale } = y
  const names = marks.map(({ options: { name } }) => name)
  const twice = names.find((name, index) => names.indexOf(name) !== index)
  if (twice !== undefined) refuse(`two marks have the name "${twice}"`)
  if (scale !== undefined && marks.some(({ options }) => options.stack !== undefined)) {
    refuse("marks cannot stand on each other on a scale with no zero")
  }
  const known = inOrder(rows, x)
  const { zone } = options
  // Rows that are all at midnight in UTC are dates, such as "2026-12-01", and no moments. In New York that moment is the evening before, so
  // a clock there would write another day. In a chart, every time is a moment, so that all of its times and those of the charts beside it
  // go together: a date is where its day starts in the zone.
  const isOfDates = zone !== undefined && x.kind === "time" && known.xs.length > 0 && isOfDays(x.every) && isWhole(known.xs, day)
  const momentOf = (time: Time): number => {
    const at = toNumber(time)
    return isOfDates && at % day === 0 ? zone.toUtc(at) : at
  }
  const partOf: Chart["partOf"] = ({ from, to }) =>
    // An hour from 19:00 in New York starts at midnight in UTC, and is no date for that.
    to - from < day && (from % day !== 0 || to % day !== 0) ? { from, to } : { from: momentOf(from), to: momentOf(to) }
  const domain = x.domain && partOf({ from: toNumber(x.domain[0]), to: toNumber(x.domain[1]) })
  for (const each of [domain && [domain.from, domain.to] as const, y.domain, scale && y.domain && ([scale.place(y.domain[0]), scale.place(y.domain[1])] as const)]) {
    if (each && !(each[0] < each[1])) refuse(`a domain has to go up, not from ${each[0]} to ${each[1]}. A scale of tens has no zero`)
  }
  if (x.kind === "time") {
    const odd = [known.xs[0], known.xs[known.xs.length - 1], domain?.from, domain?.to].find((at) => at !== undefined && Math.abs(at) > lastTime)
    if (odd !== undefined) refuse(`${odd} is no time in milliseconds. Is it in nanoseconds?`)
    // Seconds would be drawn as some weeks of 1970, and every date would be wrong. All of 2001 to 2286 is in this part of them.
    const [first = 0, last = 0] = [known.xs[0], known.xs[known.xs.length - 1]]
    if (first >= 1e9 && last < 1e10 && !isWhole(known.xs, day)) refuse(`the times go from ${first} to ${last}, early in 1970. Are they in seconds? Give milliseconds`)
    if (x.until !== undefined && x.every === undefined) refuse("with until, say with every how often rows should come")
  }
  const until = x.until === undefined ? -Infinity : momentOf(x.until)
  // Between dates, the ones that did not come are found in the calendar, where each day is as long.
  const { xs: places, order } = x.every === undefined
    ? known
    : isOfDates
    ? withMissing(known, x.every, until === -Infinity ? until : zone.toLocal(until), undefined)
    : withMissing(known, x.every, until, zone)
  const xs = isOfDates ? places.map(momentOf) : places
  const length = xs.length
  const rowOf = (position: number) => (order === undefined ? position : order[position]!)

  const readColumn = (from: Values<A>, name: string, estimate: Estimate<A> | undefined) => {
    if (from instanceof Float64Array && order === undefined && estimate === undefined) {
      return { ...cleaned(checkLength(from, rows.length, `"${name}"`)), absent: undefined, estimated: undefined }
    }
    const values = new Float64Array(length)
    let absent: Uint8Array | undefined
    let estimated: Uint8Array | undefined
    let unknown = 0
    for (let i = 0; i < length; i++) {
      const row = rowOf(i)
      // Where a row did not come, nobody knows the value. It is an estimate when the row before it is.
      const value = row < 0 ? null : typeof from === "function" ? from(rows[row]!, row) : from[row]
      const isKnown = isUsable(value)
      values[i] = isKnown ? value : NaN
      if (value === undefined) (absent ??= new Uint8Array(length))[i] = 1
      else if (!isKnown) unknown++
      if (row < 0 ? estimated?.[i - 1] === 1 : estimate?.when(rows[row]!, row) === true) (estimated ??= new Uint8Array(length))[i] = 1
    }
    return { values, unknown, absent, estimated, extent: extent(values, [0, length]) }
  }
  const read = marks.map(({ options: { estimate, low, name, y } }) => {
    const all = readColumn(y, name, estimate)
    if (low === undefined) return { ...all, low: undefined }
    // A range with one end that nobody knows is not known. A column of the caller stays as it is.
    const other = readColumn(low, name, undefined)
    const isKnown = (i: number) => all.values[i] === all.values[i] && other.values[i] === other.values[i]
    const values = all.values.map((value, i) => (isKnown(i) ? value : NaN))
    const lows = other.values.map((value, i) => (isKnown(i) ? value : NaN))
    let unknown = 0
    values.forEach((value, i) => value !== value && all.absent?.[i] !== 1 && unknown++)
    return { ...all, values, unknown, extent: extent(values, [0, length]), low: { values: lows, extent: extent(lows, [0, length]) } }
  })

  // On a scale of its own, a mark is drawn at the place of each value, and a bar stands on the floor of the plot.
  const placed = read.map((each) => {
    if (scale === undefined) return { high: each.values, extent: each.extent, unplaced: 0 }
    let unplaced = 0
    const high = each.values.map((value) => {
      const place = scale.place(value)
      if (place !== place && value === value) unplaced++
      return place
    })
    return { high, extent: extent(high, [0, length]), unplaced }
  })
  const kinds = marks.map(({ code, kind, options: { stack } }) => ({ code, kind, stack }))
  const spans = spansOf(kinds, placed.map(({ high }) => high), length, scale === undefined ? 0 : below)

  // Two values that differ by a hundredth of the plot are not read as the same.
  const all = read.flatMap(({ extent, low }) => [...(extent ?? []), ...(low?.extent ?? [])])
  const spread = Math.max(...all) - Math.min(...all)
  const fine = spread > 0 ? spread / 100 : undefined
  const given = y.format
  const own = given === undefined ? undefined : typeof given === "function" ? { write: given } : given
  const format: Format = own ?? { write: (value, exactness) => numberText(locale, exactness?.fine === 0 ? 1e-12 : exactness?.fine)(value) }

  // The colours that rows have are found once, so that what is drawn, read and pressed has the same.
  const tints = marks.map(({ options: { color } }) => {
    if (typeof color !== "function") return undefined
    const all: Array<string> = []
    const of = Uint16Array.from(xs, (_, position) => {
      const own = rowOf(position) < 0 ? undefined : color(rows[rowOf(position)]!, rowOf(position))
      return own === undefined ? 0 : (all.includes(own) ? all.indexOf(own) : all.push(own) - 1) + 1
    })
    return { of, all }
  })
  const colors = marks.map(({ options: { color } }) => (typeof color === "function" ? undefined : color))
  const tones = tonesFor(colors, tints.some((each) => each?.all.some(isMeaning)))
  const series = marks.map(({ code, dots, kind, options }, index): Series => {
    const { absent, estimated, low, unknown, values } = read[index]!
    const { extent, unplaced } = placed[index]!
    const { text } = options
    const tint = tints[index]
    const made: Series = {
      kind,
      dots,
      code,
      name: options.name,
      estimateName: options.estimate?.name,
      color: colors[index],
      ...tones[index]!,
      dash: options.dash ?? false,
      width: options.width,
      radius: options.radius,
      strength: options.strength,
      paint: options.paint ?? [],
      tints: undefined,
      curve: options.curve ?? "straight",
      stack: options.stack,
      values,
      ...spans[index]!,
      // The lower end of a range can be zero, which a scale of tens does not have. The range then goes on below the plot.
      ...(low !== undefined && { low: scale === undefined ? low.values : low.values.map((value) => (value === value ? orBelow(scale.place(value)) : NaN)) }),
      extent,
      unplaced,
      unknown,
      absent,
      estimated,
      parts: partsOf(estimated, length),
      textAt: (position) => {
        const value = values[position]!
        const from = low?.values[position]
        if (value !== value || from !== from) return words.missing
        const row = rowOf(position)
        if (text !== undefined) return text(rows[row]!, row)
        return (from === undefined ? "" : `${format.write(from, { fine })} – `) + format.write(value, { fine })
      }
    }
    return tint === undefined ? made : { ...made, tints: { of: tint.of, series: tint.all.map((color) => ({ ...made, color })) } }
  })

  const toOf = x.to
  // The end of a date is counted in the same calendar as its start, also when it is an hour of that day.
  const endOf = (at: number) => (isOfDates && isUsable(at) ? zone.toUtc(at) : at)
  const ends = toOf === undefined ? undefined : Float64Array.from(xs, (at, position) => {
    const row = rowOf(position)
    // A row that did not come has the room up to the next one, so that it can be seen that it is missing.
    const end = row < 0 ? xs[position + 1] ?? Math.max(at, until) : endOf(toNumber(toOf(rows[row]!, row)))
    if (!(end >= at && (x.kind === "time" ? end <= lastTime : isUsable(end)))) refuse(`a row that starts at ${at} ends at ${end}`)
    return end
  })
  ends?.forEach((end, i) => {
    // The night when summer time starts is an hour shorter, so a row of 24 hours goes on into the next day.
    if (x.kind === "time" && end - xs[i]! >= 23 * hour && end > xs[i + 1]! && end - xs[i + 1]! <= hour) end = ends[i] = xs[i + 1]!
    // The last digits of a number that was added up do not make two rows lie over each other.
    if (end - xs[i + 1]! > (end - xs[i]!) * 1e-6) refuse(`a row that starts at ${xs[i]} ends at ${end}, after the next one starts`)
  })

  const usual = usualStep(xs)
  const step = marks.some(({ kind }) => kind === "bar" || kind === "cell") ? leastStep(xs, usual) : usual
  const nameOf = x.name
  const nameAt = nameOf && ((position: number) => nameOf(rows[rowOf(position)]!, rowOf(position)))
  const toLocal = zone?.toLocal ?? ((at: number) => at)
  const unit = x.kind === "time" ? unitFor(isOfDates || zone === undefined ? places : xs.map(toLocal), step, x.every) : undefined
  const writeTime = unit === undefined || x.format !== undefined ? undefined : timeText(locale, unit, zone === undefined)
  // A row from 1 January to 1 February is January. One from 10:00 to 11:00 is both.
  const lastOf = (end: number) => (unit === "day" || unit === "month" || unit === "year" ? end - 1 : end)
  const isShown = (at: number) => (x.kind === "time" ? Math.abs(at) <= lastTime : Number.isFinite(at))
  // A day is there only once, also when an hour of it is there twice.
  const noteOf = (at: number) => (unit === "ms" || unit === "second" || unit === "minute" ? zone?.note?.(at) ?? "" : "")
  const write = writeTime === undefined ? x.format?.write ?? numberText(locale, undefined, areYears(xs)) : (at: number) => `${writeTime(toLocal(at))} ${noteOf(at)}`.trimEnd()
  const rangeText = (from: number, to: number) =>
    // A period that has not ended, or that nobody knows the start of.
    !isShown(to)
      ? `${write(from)} –`
      : !isShown(from)
      ? `– ${write(to)}`
      : writeTime === undefined || noteOf(from) + noteOf(to) !== ""
      ? `${write(from)} – ${write(to)}`
      : writeTime(toLocal(from), toLocal(to))

  const told = notes?.code.told(notes, { isShown, momentOf, partOf: (from, to) => partOf({ from: toNumber(from), to: toNumber(to) }) }) ?? { rules: [], periods: [], events: [], skipped: 0 }

  const textAt = nameAt ?? ((position) => (ends === undefined ? write(xs[position]!) : rangeText(xs[position]!, Math.max(xs[position]!, lastOf(ends[position]!)))))

  return new Chart({
    rowAt: (position) => (rowOf(position) < 0 ? undefined : rowOf(position)),
    textAt,
    nameAt,
    valueText: (value, exact = fine) => format.write(value, { fine: exact }),
    rowsText: (first, last) =>
      first === last
        ? textAt(first)
        : nameAt !== undefined
        ? `${textAt(first)} – ${textAt(last)}`
        : rangeText(xs[first]!, ends === undefined ? xs[last]! : lastOf(ends[last]!)),
    xText: write,
    rangeText,
    placeOf: momentOf,
    partOf,
    all: series,
    hidden: [],
    xFormat: x.kind === "number" ? x.format : undefined,
    xTicks: x.ticks,
    ...told,
    notes: notes?.code,
    zone,
    domain,
    kind: x.kind,
    finest: unit !== undefined ? leastOf[unit] : x.kind === "number" && isWhole(xs, 1) ? 1 : 0,
    xs,
    ends,
    middles: ends === undefined ? xs : xs.map((at, i) => (at + ends[i]!) / 2),
    series,
    y,
    locale,
    words,
    step: Number.isFinite(step) ? step : x.kind === "time" ? day : 1,
    skipped: rows.length - known.xs.length + told.skipped
  })
}
