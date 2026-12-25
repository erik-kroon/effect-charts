/**
 * Charts as data with no functions, so that JSON can hold one: from a server, a file, or a language model. What does not fit is
 * an error that says where, and never a chart that is half right.
 *
 * ```ts
 * const drawing = yield* Spec.decode(JSON.parse(text))
 * ```
 *
 * `Spec.Spec` is an ordinary Schema, so it can also tell a language model what to write.
 */
import * as Effect from "effect/Effect"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as Charts from "./Chart.ts"
import { dot } from "./Dots.ts"
import * as Format from "./Format.ts"
import * as Grids from "./Grid.ts"
import { isPlainColor } from "./internal/color.ts"
import { log } from "./Log.ts"
import * as Share from "./Shares.ts"
import * as Zone from "./Zone.ts"

const Color = Schema.String.check(Schema.makeFilter(isPlainColor, { message: "Expected a plain CSS colour, such as #257de0" }))

const optional = <S extends Schema.Top>(schema: S) => Schema.optionalKey(schema)

/** How a number is written. A currency by its three letters, such as "SEK", goes before a format. */
const written = {
  format: optional(Schema.Literals(["number", "percent", "bytes", "bytes per second", "milliseconds"])),
  currency: optional(Schema.String.check(Schema.isPattern(/^[A-Z]{3}$/))),
  /** What stands after each number, such as " req/s". */
  after: optional(Schema.String)
}

const about = {
  /** What it shows, in a few words. */
  title: Schema.String,
  locale: optional(Schema.String),
  /** What is read out in place of a value that nobody knows. */
  missing: optional(Schema.String)
}

/** A place on x: a number, a name of a row, or a time as text or in milliseconds since 1970. A text with no zone in it is in UTC. */
const Place = Schema.Union([Schema.Finite, Schema.String])

export const Mark = Schema.Struct({
  kind: Schema.Literals(["line", "area", "bar", "dot"]),
  /** The field of a row that has the value. */
  field: Schema.String,
  /** What the values are. Without it, the name of the field. */
  name: optional(Schema.String),
  /** Marks with the same stack stand on each other. For areas and bars. */
  stack: optional(Schema.String),
  curve: optional(Schema.Literals(["straight", "smooth", "step"])),
  color: optional(Color),
  /** The field that is true in the rows that are not settled, and what to call them. */
  estimate: optional(Schema.Struct({ field: Schema.String, name: Schema.String }))
})

/** Lines, areas, bars and dots over a scale. */
export const ChartSpec = Schema.Struct({
  type: Schema.Literal("chart"),
  ...about,
  rows: Schema.Array(Schema.Record(Schema.String, Schema.Union([Schema.Finite, Schema.String, Schema.Boolean, Schema.Null]))),
  x: Schema.Struct({
    field: Schema.String,
    kind: Schema.Literals(["time", "number", "category"]),
    /** The field with the end of each row, for rows that are a part of x, such as the bins of a histogram. */
    to: optional(Schema.String),
    /** How often a row comes, for times. A number is in milliseconds. */
    every: optional(Schema.Union([Schema.Literals(["year", "month", "week", "day", "hour", "minute", "second"]), Schema.Finite.check(Schema.isGreaterThan(0))]))
  }),
  marks: Schema.Array(Mark).check(Schema.isMinLength(1)),
  y: optional(Schema.Struct({
    ...written,
    /** On a scale of tens, each step is ten times the one before. */
    scale: optional(Schema.Literals(["even", "tens"])),
    zero: optional(Schema.Boolean),
    /** Values that the scale always has. */
    include: optional(Schema.Array(Schema.Finite)),
    /** The least distance between two ticks. 1 for things that are counted. */
    step: optional(Schema.Finite.check(Schema.isGreaterThan(0)))
  })),
  rules: optional(Schema.Array(Schema.Struct({ name: Schema.String, y: Schema.Finite, color: optional(Color) }))),
  periods: optional(Schema.Array(Schema.Struct({ name: Schema.String, from: Place, to: Place, color: optional(Color) }))),
  events: optional(Schema.Array(Schema.Struct({ name: Schema.String, at: Place, color: optional(Color) }))),
  /** The name of a time zone, such as "Europe/Stockholm". */
  zone: optional(Schema.String)
})
export type ChartSpec = typeof ChartSpec.Type

/** Named amounts: bars from the left, or the parts of a whole. */
export const SharesSpec = Schema.Struct({
  type: Schema.Literals(["ranking", "pie"]),
  ...about,
  ...written,
  rows: Schema.Array(Schema.Struct({
    name: Schema.String,
    value: Schema.NullOr(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))),
    color: optional(Color)
  })),
  /** Whether a pie is a ring. */
  hole: optional(Schema.Boolean),
  /** How many are shown on their own, and what the rest is called. */
  most: optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))),
  other: optional(Schema.String),
  inOrder: optional(Schema.Boolean)
})
export type SharesSpec = typeof SharesSpec.Type

/** Values in rows and columns, as colours. */
export const HeatmapSpec = Schema.Struct({
  type: Schema.Literal("heatmap"),
  ...about,
  ...written,
  rows: Schema.Array(Schema.Struct({ row: Schema.String, column: Schema.String, value: Schema.NullOr(Schema.Finite) })),
  scale: optional(Schema.Literals(["even", "tens"]))
})
export type HeatmapSpec = typeof HeatmapSpec.Type

export const Spec = Schema.Union([ChartSpec, SharesSpec, HeatmapSpec])
export type Spec = typeof Spec.Type

/** What a spec makes. `Svg.of` draws each of them. In a page, each has its component. */
export type Drawing =
  | { readonly type: "chart"; readonly title: string; readonly chart: Charts.Chart }
  | { readonly type: "ranking"; readonly title: string; readonly shares: Share.Shares }
  | { readonly type: "pie"; readonly title: string; readonly shares: Share.Shares; readonly hole: boolean }
  | { readonly type: "heatmap"; readonly title: string; readonly grid: Grids.Grid }

/** A spec that has the right shape, and still cannot be drawn. */
export class SpecError extends Schema.TaggedError<SpecError>()("SpecError", {
  /** Where in the spec, such as `marks[1].field`. */
  path: Schema.String,
  message: Schema.String
}) {}

/** A date and a clock with no zone after it. One computer would read it as a time in Sweden, and another as one in Japan. */
const withoutZone = /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?)?$/

const timeOf = (value: unknown): number => {
  if (typeof value === "number") return value
  // Only the ISO form, since every engine reads others in its own way.
  if (typeof value !== "string" || !/^\d{4}(-\d\d(-\d\d)?)?($|[T ])/.test(value)) return NaN
  return Date.parse(withoutZone.test(value) ? `${value.replace(" ", "T")}Z` : value)
}

const fail = (path: string, message: string) => Result.fail(new SpecError({ path, message }))

const formatOf = (locale: string, { after = "", currency, format }: { readonly after?: string; readonly currency?: string; readonly format?: string }): Format.Format | undefined => {
  if (currency === undefined && format === undefined && after === "") return undefined
  const { base, write } = currency !== undefined
    ? Format.money(locale, currency)
    : format === "percent"
    ? Format.percent(locale)
    : format === "bytes" || format === "bytes per second"
    ? Format.bytes(locale, format === "bytes" ? "" : "second")
    : format === "milliseconds"
    ? Format.duration(locale)
    : Format.number(locale)
  return { write: after === "" ? write : (value) => write(value) + after, ...(base !== undefined && { base }) }
}

const isLocale = (locale: string): boolean => {
  try {
    return Intl.getCanonicalLocales(locale).length === 1
  } catch {
    return false
  }
}

const makers = { line: Charts.line, area: Charts.area, bar: Charts.bar, dot }

const chartOf = (spec: ChartSpec, locale: string): Result.Result<Charts.Chart, SpecError> => {
  const { events = [], marks, periods = [], rows, rules = [], x, y = {} } = spec
  const has = (field: string) => rows.length === 0 || rows.some((row) => Object.hasOwn(row, field))
  if (!has(x.field)) return fail("x.field", `No row has a field "${x.field}"`)
  if (x.to !== undefined && !has(x.to)) return fail("x.to", `No row has a field "${x.to}"`)
  const names = marks.map(({ field, name }) => name ?? field)
  for (const [i, { estimate, field, stack }] of marks.entries()) {
    if (!has(field)) return fail(`marks[${i}].field`, `No row has a field "${field}"`)
    const wrong = rows.findIndex((row) => row[field] !== undefined && row[field] !== null && typeof row[field] !== "number")
    if (wrong >= 0) return fail(`rows[${wrong}].${field}`, `Expected a number or null, and got ${JSON.stringify(rows[wrong]![field])}`)
    if (estimate !== undefined && !has(estimate.field)) return fail(`marks[${i}].estimate.field`, `No row has a field "${estimate.field}"`)
    if (names.indexOf(names[i]!) !== i) return fail(`marks[${i}].name`, `Two marks have the name "${names[i]}"`)
    if (stack !== undefined && y.scale === "tens") return fail(`marks[${i}].stack`, "Marks cannot stand on each other on a scale of tens, which has no zero")
  }

  type Row = ChartSpec["rows"][number]
  const nameOf = (row: Row) => String(row[x.field] ?? "")
  const placeOf = (value: unknown): number =>
    x.kind === "time" ? timeOf(value) : x.kind === "number" ? (typeof value === "number" ? value : NaN) : rows.findIndex((row) => nameOf(row) === String(value))
  const wanted = x.kind === "time" ? "a time such as 2026-01-31T12:00:00Z" : x.kind === "number" ? "a number" : "the name of a row"
  const isPlace = (at: number) => Number.isFinite(at) && (x.kind !== "category" || at >= 0)
  if (x.kind !== "category") {
    for (const [i, row] of rows.entries()) {
      if (!isPlace(placeOf(row[x.field]))) return fail(`rows[${i}].${x.field}`, `Expected ${wanted}, and got ${JSON.stringify(row[x.field] ?? null)}`)
      if (x.to !== undefined && !(placeOf(row[x.to]) >= placeOf(row[x.field]))) return fail(`rows[${i}].${x.to}`, `Expected ${wanted}, not before "${x.field}"`)
    }
  }
  for (const [i, { at }] of events.entries()) if (!isPlace(placeOf(at))) return fail(`events[${i}].at`, `Expected ${wanted}`)
  for (const [i, { from, to }] of periods.entries()) {
    const [start, end] = [placeOf(from), placeOf(to)]
    if (!isPlace(start) || !isPlace(end) || end < start) return fail(`periods[${i}]`, `Expected ${wanted}, with "from" before "to"`)
  }

  let zone: Zone.Zone | undefined
  try {
    if (spec.zone !== undefined) zone = Zone.make(spec.zone)
  } catch {
    return fail("zone", `Nobody knows the zone "${spec.zone}"`)
  }

  const format = formatOf(locale, y)
  const to = x.to
  const ends = to === undefined ? {} : { to: (row: Row) => placeOf(row[to]) }
  // The room of a name goes half a step to each side of it.
  const half = x.kind === "category" ? 0.5 : 0
  try {
    return Result.succeed(Charts.make<Row>(rows, {
      x: x.kind === "time"
        ? Charts.time((row) => placeOf(row[x.field]), { ...ends, ...(x.every !== undefined && { every: x.every }) })
        : x.kind === "number"
        ? Charts.number((row) => placeOf(row[x.field]), ends)
        : Charts.category(nameOf),
      y: {
        ...(format !== undefined && Format.y(format)),
        ...(y.scale === "tens" && { scale: log }),
        ...(y.zero !== undefined && { zero: y.zero }),
        ...(y.include !== undefined && { include: y.include }),
        ...(y.step !== undefined && { step: y.step })
      },
      marks: marks.map(({ color, curve, estimate, field, kind, stack }, i) =>
        makers[kind]<Row>({
          name: names[i]!,
          // A field that a row does not have has nothing to do with it. One that is null is not known.
          y: (row) => row[field] as number | null | undefined,
          ...(color !== undefined && { color }),
          ...(curve !== undefined && { curve }),
          ...(stack !== undefined && { stack }),
          ...(estimate !== undefined && { estimate: { name: estimate.name, when: (row: Row) => row[estimate.field] === true } })
        })
      ),
      rules,
      periods: periods.map((period) => ({ ...period, from: placeOf(period.from) - half, to: placeOf(period.to) + half })),
      events: events.map((event) => ({ ...event, at: placeOf(event.at) })),
      locale,
      ...(zone !== undefined && { zone }),
      ...(spec.missing !== undefined && { missing: spec.missing })
    }))
  } catch (error) {
    // What only the whole of the rows shows, such as an interval that would need a million rows.
    return fail("rows", error instanceof Error ? error.message : String(error))
  }
}

/** Makes what a spec says, or tells what is wrong with it. */
export const make = (spec: Spec): Result.Result<Drawing, SpecError> => {
  const { locale = "en", title } = spec
  if (!isLocale(locale)) return fail("locale", `"${locale}" is not the name of a language`)
  if (spec.type === "chart") return Result.map(chartOf(spec, locale), (chart) => ({ type: "chart", title, chart }))
  const format = formatOf(locale, spec)
  const more = { locale, ...(format !== undefined && { format: format.write }), ...(spec.missing !== undefined && { missing: spec.missing }) }
  try {
    if (spec.type === "heatmap") {
      const grid = Grids.make(spec.rows, {
        ...more,
        column: ({ column }) => column,
        row: ({ row }) => row,
        value: ({ value }) => value,
        ...(spec.scale === "tens" && { scale: log })
      })
      return Result.succeed({ type: "heatmap", title, grid })
    }
    const shares = Share.make(spec.rows, {
      ...more,
      name: ({ name }) => name,
      value: ({ value }) => value,
      color: ({ color }) => color,
      ...(spec.most !== undefined && { most: spec.most }),
      ...(spec.other !== undefined && { other: spec.other }),
      ...(spec.inOrder !== undefined && { inOrder: spec.inOrder })
    })
    return Result.succeed(spec.type === "pie" ? { type: "pie", title, shares, hole: spec.hole === true } : { type: "ranking", title, shares })
  } catch (error) {
    return fail("rows", error instanceof Error ? error.message : String(error))
  }
}

const decodeSpec = Schema.decodeUnknownEffect(Spec, { errors: "all", onExcessProperty: "error" })

/** Reads anything into a drawing. A field that nobody knows is an error too, since it is most often a name with a mistake in it. */
export const decode = (input: unknown): Effect.Effect<Drawing, Schema.SchemaError | SpecError> =>
  Effect.flatMap(decodeSpec(input), (spec) => Effect.fromResult(make(spec)))
