/**
 * Charts as data with no functions, so that JSON can hold one: from a server, a file, or a language model. What does not fit is
 * an error that says where, and never a chart that is half right.
 *
 * ```ts
 * const drawing = yield* Spec.decode(JSON.parse(text))
 * ```
 *
 * `Spec.Spec` is an ordinary Schema with a description of each field, so it can tell a language model what to write:
 * `Schema.toJsonSchemaDocument(Spec.Spec, { onExcessProperty: "error" })`.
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

/** What a field means stands in the schema, so that a language model which is given it reads the same as a person does here. */
const field = <S extends Schema.Top>(schema: S, description: string) => schema.annotate({ description })
const optional = <S extends Schema.Top>(schema: S, description: string) => Schema.optionalKey(schema.annotate({ description }))

const Color = Schema.String.check(Schema.makeFilter(isPlainColor, { message: "Expected a plain CSS colour, such as #257de0" }))
const color = optional(Color, "A plain CSS colour, such as #257de0. Leave it out unless the colour means something: each mark then gets one of its own")

const written = {
  format: optional(
    Schema.Literals(["number", "percent", "bytes", "bytes per second", "milliseconds"]),
    "How values are written. For percent, 0.25 is 25%. Give bytes and milliseconds as they are, without rounding them to megabytes or seconds"
  ),
  currency: optional(Schema.String.check(Schema.isPattern(/^[A-Z]{3}$/)), "For money: three letters, such as SEK. It goes before a format"),
  after: optional(Schema.String, "What stands after each value, such as \" req/s\", with its space")
}

const about = {
  title: field(Schema.String, "What it shows, in a few words"),
  locale: optional(Schema.String, "The language of numbers and dates, such as sv-SE. English without it"),
  missing: optional(Schema.String, "What stands in place of a value that nobody knows. \"No data\" without it")
}

const Place = Schema.Union([Schema.Finite, Schema.String])

const Rows = Schema.Array(Schema.Record(Schema.String, Schema.Union([Schema.Finite, Schema.String, Schema.Boolean, Schema.Null])))

export const Mark = Schema.Struct({
  kind: field(Schema.Literals(["line", "area", "bar", "dot"]), "Lines and areas are for values that follow each other, bars for amounts, dots for rows that do not follow each other"),
  field: field(Schema.String, "The field of a row that has the value: a number, or null when nobody knows it. Never write zero for a value that is not known"),
  name: optional(Schema.String, "What the values are. Without it, the name of the field. No two marks have the same"),
  stack: optional(Schema.String, "Areas or bars with the same word here stand on each other. Only for parts of one sum"),
  curve: optional(Schema.Literals(["straight", "smooth", "step"]), "How a line goes from one value to the next"),
  color,
  estimate: optional(
    Schema.Struct({ field: Schema.String, name: Schema.String }),
    "For values that are not settled, such as a forecast: the field that is true in those rows, and what to call them"
  )
})

/** Lines, areas, bars and dots over a scale. */
export const ChartSpec = Schema.Struct({
  type: Schema.Literal("chart"),
  ...about,
  rows: field(Rows, "One object for each place on x, with all of its values"),
  x: Schema.Struct({
    field: field(Schema.String, "The field that says where a row stands"),
    kind: field(
      Schema.Literals(["time", "number", "category"]),
      "A time is text such as 2026-01-31 or 2026-01-31T12:00:00Z, or milliseconds since 1970. A text with no zone in it is in UTC. A category is a name"
    ),
    to: optional(Schema.String, "The field where a row ends, for rows that are parts of x, such as the bins of a histogram"),
    every: optional(
      Schema.Union([Schema.Literals(["year", "month", "week", "day", "hour", "minute", "second"]), Schema.Finite.check(Schema.isGreaterThan(0))]),
      "How often a row should come, for times. A row that is not there is then shown as missing. A number is in milliseconds"
    )
  }),
  marks: Schema.Array(Mark).check(Schema.isMinLength(1)),
  y: optional(
    Schema.Struct({
      ...written,
      scale: optional(Schema.Literals(["even", "tens"]), "On a scale of tens, each step is ten times the one before. For values that are very far apart"),
      zero: optional(Schema.Boolean, "Whether the scale always has zero. It does, unless this is false"),
      include: optional(Schema.Array(Schema.Finite), "Values that the scale always has"),
      step: optional(Schema.Finite.check(Schema.isGreaterThan(0)), "The least distance between two numbers on the scale. 1 for things that are counted")
    }),
    "The scale of the values"
  ),
  rules: optional(Schema.Array(Schema.Struct({ name: Schema.String, y: Schema.Finite, color })), "Limits and goals: a line across the chart at a value"),
  periods: optional(Schema.Array(Schema.Struct({ name: Schema.String, from: Place, to: Place, color })), "Parts of x that something was true for, such as an incident"),
  events: optional(Schema.Array(Schema.Struct({ name: Schema.String, at: Place, color })), "What happened at one place on x, such as a release"),
  zone: optional(Schema.String, "The time zone to show times in, such as Europe/Stockholm. UTC without it")
}).annotate({ description: "Lines, areas, bars and dots over a scale" })
export type ChartSpec = typeof ChartSpec.Type

/** Named amounts: bars from the left, or the parts of a whole. */
export const SharesSpec = Schema.Struct({
  type: field(Schema.Literals(["ranking", "pie"]), "A ranking has the largest first, and is easier to read. A pie is for a few parts of one whole"),
  ...about,
  ...written,
  rows: Schema.Array(Schema.Struct({
    name: Schema.String,
    value: field(Schema.NullOr(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))), "Null when nobody knows it"),
    color
  })),
  hole: optional(Schema.Boolean, "Whether a pie is a ring"),
  most: optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)), "How many are shown. The smallest of the rest are added up as one. 8 without it"),
  other: optional(Schema.String, "What the ones that are added up are called. \"Other\" without it"),
  inOrder: optional(Schema.Boolean, "Whether the rows keep their order, in place of the largest first")
}).annotate({ description: "Named amounts, as bars from the left or as the parts of a whole" })
export type SharesSpec = typeof SharesSpec.Type

/** Values in rows and columns, as colours. */
export const HeatmapSpec = Schema.Struct({
  type: Schema.Literal("heatmap"),
  ...about,
  ...written,
  rows: field(
    Schema.Array(Schema.Struct({ row: Schema.String, column: Schema.String, value: field(Schema.NullOr(Schema.Finite), "Null when nobody knows it") })),
    "One object for each cell, in the order that rows and columns should have"
  ),
  scale: optional(Schema.Literals(["even", "tens"]), "On a scale of tens, a colour goes as far from 1 to 10 as from 10 to 100")
}).annotate({ description: "Values in rows and columns, as colours, to find where something is high" })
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
