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
import * as SchemaIssue from "effect/SchemaIssue"
import * as Charts from "./Chart.ts"
import { dot } from "./Dots.ts"
import * as Format from "./Format.ts"
import * as Grids from "./Grid.ts"
import { isKnownColor } from "./internal/color.ts"
import { log } from "./Log.ts"
import * as Notes from "./Notes.ts"
import type { Every } from "./Scale.ts"
import { lastTime } from "./Scale.ts"
import * as Share from "./Shares.ts"
import * as Zone from "./Zone.ts"

/** An object that says which names it knows, when it gets another one. Whoever wrote it can then put it right in one go. */
const object = <F extends Schema.Struct.Fields>(fields: F) =>
  Schema.Struct(fields).annotate({ messageUnexpectedKey: `There is no such name here. The names are ${Object.keys(fields).join(", ")}` })

/** What a field means stands in the schema, so that a language model which is given it reads the same as a person does here. */
const field = <S extends Schema.Top>(schema: S, description: string) => schema.annotate({ description })
const optional = <S extends Schema.Top>(schema: S, description: string) => Schema.optionalKey(schema.annotate({ description }))

const Color = Schema.String.check(Schema.makeFilter(isKnownColor, { message: "Expected a colour such as #257de0" }))
const color = optional(Color, "critical, warning or good, or a colour such as #257de0. Leave it out unless the colour means something: each mark then gets one of its own")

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

const every = optional(
  Schema.Union([Schema.Literals(["year", "month", "week", "day", "hour", "minute", "second"]), Schema.Finite.check(Schema.isGreaterThan(0))]),
  "How often a row should come, for times. A row that is not there is then shown as missing. A number is in milliseconds"
)

const Place = Schema.Union([Schema.Finite, Schema.String])

const Rows = Schema.Array(Schema.Record(Schema.String, Schema.Union([Schema.Finite, Schema.String, Schema.Boolean, Schema.Null])))

export const Mark = object({
  kind: field(
    Schema.Literals(["line", "area", "band", "bar", "dot"]),
    "Lines and areas are for values that follow each other, bars for amounts, dots for rows that do not follow each other. A band is the space between two values"
  ),
  field: field(Schema.String, "The field of a row that has the value: a number, or null when nobody knows it. Never write zero for a value that is not known"),
  low: optional(Schema.String, "For a band: the field with its lower value. `field` then has the higher one"),
  name: optional(Schema.String, "What the values are. Without it, the name of the field. No two marks have the same"),
  stack: optional(Schema.String, "Areas or bars with the same word here stand on each other. Only for parts of one sum"),
  curve: optional(Schema.Literals(["straight", "smooth", "step"]), "How a line goes from one value to the next"),
  dash: optional(Schema.Boolean, "Long dashes, for a line that the others are compared with, such as a budget or last year"),
  color,
  estimate: optional(
    object({ field: Schema.String, name: Schema.String }),
    "For values that are not settled, such as a forecast: the field that is true in those rows, and what to call them"
  )
})

/** Lines, areas, bars and dots over a scale. */
export const ChartSpec = object({
  type: Schema.Literal("chart"),
  ...about,
  rows: field(Rows, "One object for each place on x, with all of its values"),
  x: object({
    field: field(Schema.String, "The field that says where a row stands"),
    kind: field(
      Schema.Literals(["time", "number", "category"]),
      "A time is text such as 2026-01-31 or 2026-01-31T12:00:00Z, or milliseconds since 1970. A text with no zone in it is in UTC. A category is a name"
    ),
    to: optional(Schema.String, "The field where a row ends, for rows that are parts of x, such as the bins of a histogram"),
    every,
    until: optional(Place, "With every: up to when rows should have come, such as when they were asked for. What should be there after the last row is then missing too")
  }),
  marks: Schema.Array(Mark).check(Schema.isMinLength(1)),
  y: optional(
    object({
      name: optional(Schema.String, "What the values are, such as \"Requests per second\", over the scale"),
      ...written,
      scale: optional(Schema.Literals(["even", "tens"]), "On a scale of tens, each step is ten times the one before. For values that are very far apart"),
      zero: optional(Schema.Boolean, "Whether the scale always has zero. It does, unless this is false"),
      include: optional(Schema.Array(Schema.Finite), "Values that the scale always has"),
      step: optional(Schema.Finite.check(Schema.isGreaterThan(0)), "The least distance between two numbers on the scale. 1 for things that are counted")
    }),
    "The scale of the values"
  ),
  rules: optional(
    Schema.Array(object({ name: Schema.String, y: Schema.Finite, to: optional(Schema.Finite, "The other end of a range that is good or bad"), color })),
    "Limits and goals: a line across the chart at a value, or a field between two"
  ),
  periods: optional(Schema.Array(object({ name: Schema.String, from: Place, to: Place, color })), "Parts of x that something was true for, such as an incident"),
  events: optional(Schema.Array(object({ name: Schema.String, at: Place, color })), "What happened at one place on x, such as a release"),
  zone: optional(Schema.String, "The time zone to show times in, such as Europe/Stockholm. UTC without it")
}).annotate({ description: "Lines, areas, bars and dots over a scale" })
export type ChartSpec = typeof ChartSpec.Type

/** Named amounts: bars from the left, or the parts of a whole. */
export const SharesSpec = object({
  type: field(Schema.Literals(["ranking", "pie"]), "A ranking has the largest first, and is easier to read. A pie is for a few parts of one whole"),
  ...about,
  ...written,
  rows: Schema.Array(object({
    name: Schema.String,
    value: field(Schema.NullOr(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))), "Null when nobody knows it"),
    color
  })),
  hole: optional(Schema.Boolean, "Whether a pie is a ring"),
  most: optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)), "How many are listed. When there are more, the last one listed is the sum of the smallest. 8 without it"),
  other: optional(Schema.String, "What the ones that are added up are called. \"Other\" without it"),
  inOrder: optional(Schema.Boolean, "Whether the rows keep their order, in place of the largest first")
}).annotate({ description: "Named amounts, as bars from the left or as the parts of a whole" })
export type SharesSpec = typeof SharesSpec.Type

/** Values in rows and columns, as colours. */
export const HeatmapSpec = object({
  type: Schema.Literal("heatmap"),
  ...about,
  ...written,
  rows: field(
    Schema.Array(object({ row: Schema.String, column: Schema.String, value: field(Schema.NullOr(Schema.Finite), "Null when nobody knows it") })),
    "One object for each cell, in the order that rows and columns should have"
  ),
  columns: optional(Schema.Literals(["category", "time"]), "What the columns are. A time is text such as 2026-01-31T12:00:00Z. Names without it"),
  every,
  name: optional(Schema.String, "What the values are, such as Requests"),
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

/** A spec that cannot be drawn. The message is made to be given back to whoever wrote it, and is never long. */
export class SpecError extends Schema.TaggedError<SpecError>()("SpecError", {
  /** Where the first mistake is, such as `marks[1].field`. The message begins with it too. */
  path: Schema.String,
  /** One line for each kind of mistake: where it is first, what is wrong, and how many more places have it. */
  message: Schema.String
}) {}

/** A date, or a date and a clock with a zone or without. Every engine reads other forms in its own way. */
const isoTime = /^(\d{4})(?:-(\d\d)(?:-(\d\d)(?:[T ](\d\d:\d\d(?::\d\d(?:\.\d+)?)?)(Z|[+-]\d\d:?\d\d)?)?)?)?$/i

const timeOf = (value: unknown): number => {
  if (typeof value === "number") return Math.abs(value) <= lastTime ? value : NaN
  const [, year, month = "01", day = "01", clock = "00:00", zone = "Z"] = (typeof value === "string" ? isoTime.exec(value.trim()) : null) ?? []
  // The 30th of February would become the 2nd of March.
  if (year === undefined || new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))).getUTCDate() !== Number(day)) return NaN
  // With no zone in it, one computer would read it as a time in Sweden, and another as one in Japan.
  // Not every engine reads a zone without its colon.
  return Date.parse(`${year}-${month}-${day}T${clock}${zone.toUpperCase().replace(/(\d\d)(\d\d)$/, "$1:$2")}`)
}

const fail = (path: string, message: string) => Result.fail(new SpecError({ path, message: `${path}: ${message}` }))

const formatOf = (locale: string, { after = "", currency, format }: { readonly after?: string; readonly currency?: string; readonly format?: string }): Format.Format | undefined => {
  if (currency === undefined && format === undefined && after === "") return undefined
  const { step, ticks, write } = currency !== undefined
    ? Format.money(locale, currency)
    : format === "percent"
    ? Format.percent(locale)
    : format === "bytes" || format === "bytes per second"
    ? Format.bytes(locale, format === "bytes" ? "" : "second")
    : format === "milliseconds"
    ? Format.duration(locale)
    : Format.number(locale)
  return {
    write: (value, exactness) => write(value, exactness) + after,
    ...(ticks !== undefined && { ticks: (values) => ticks(values).map((text) => text + after) }),
    ...(step !== undefined && { step })
  }
}

const isLocale = (locale: string): boolean => {
  try {
    return Intl.getCanonicalLocales(locale).length === 1
  } catch {
    return false
  }
}

const makers = { line: Charts.line, area: Charts.area, bar: Charts.bar, dot }

/** What a mark or a scale cannot have. To leave it out without a word would show another chart than the one that was asked for. */
const unfit = ({ marks, rules = [], x, y = {} }: ChartSpec): readonly [path: string, message: string] | undefined => {
  if (y.scale === "tens") {
    const rule = rules.findIndex(({ to = 1, y }) => y <= 0 || to <= 0)
    if (rule >= 0) return [`rules[${rule}].y`, "A scale of tens has no zero, and nothing below it"]
    if (y.include?.some((value) => value <= 0) === true) return ["y.include", "A scale of tens has no zero, and nothing below it"]
    if (y.zero === true) return ["y.zero", "A scale of tens has no zero"]
  }
  if (x.every !== undefined && x.kind !== "time") return ["x.every", "Only times come every so often"]
  if (x.until !== undefined && x.every === undefined) return ["x.until", "Say with x.every how often a row should come"]
  if (x.to !== undefined && x.kind === "category") return ["x.to", "A name has no end. Use a number or a time"]
  for (const [i, { curve, dash, kind, low, stack }] of marks.entries()) {
    if (stack !== undefined && kind !== "area" && kind !== "bar") return [`marks[${i}].stack`, "Only areas and bars stand on each other"]
    if (curve !== undefined && (kind === "bar" || kind === "dot")) return [`marks[${i}].curve`, `A ${kind} has no curve`]
    if (dash !== undefined && kind !== "line" && kind !== "area") return [`marks[${i}].dash`, "Only lines have dashes"]
    if ((low === undefined) === (kind === "band")) return [`marks[${i}].low`, "A band needs the field of its lower value, and nothing else has one"]
  }
  return undefined
}

const chartOf = (spec: ChartSpec, locale: string): Result.Result<Charts.Chart, SpecError> => {
  const { events = [], marks, periods = [], rows, rules = [], x, y = {} } = spec
  const odd = unfit(spec)
  if (odd !== undefined) return fail(...odd)
  const has = (field: string) => rows.length === 0 || rows.some((row) => Object.hasOwn(row, field))
  const noField = (field: string) => `No row has a field "${field}". The first one has ${Object.keys(rows[0]!).slice(0, 20).join(", ") || "none"}`
  if (!has(x.field)) return fail("x.field", noField(x.field))
  if (x.to !== undefined && !has(x.to)) return fail("x.to", noField(x.to))
  const names = marks.map(({ field, name }) => name ?? field)
  /** The first row with something else than a kind of value, or nothing, in a field. */
  const wrongIn = (field: string, kind: "number" | "boolean") => {
    const row = rows.findIndex((row) => row[field] !== undefined && row[field] !== null && typeof row[field] !== kind)
    return row < 0 ? undefined : ([`rows[${row}].${field}`, `Expected a ${kind} or null, and got ${JSON.stringify(rows[row]![field])}`] as const)
  }
  for (const [i, { estimate, field, low, stack }] of marks.entries()) {
    for (const [key, each] of [["field", field], ["low", low]] as const) {
      if (each === undefined) continue
      if (!has(each)) return fail(`marks[${i}].${key}`, noField(each))
      const wrong = wrongIn(each, "number")
      if (wrong !== undefined) return fail(...wrong)
    }
    if (estimate !== undefined) {
      if (!has(estimate.field)) return fail(`marks[${i}].estimate.field`, noField(estimate.field))
      const wrong = wrongIn(estimate.field, "boolean")
      if (wrong !== undefined) return fail(...wrong)
    }
    if (names.indexOf(names[i]!) !== i) return fail(`marks[${i}].name`, `Two marks have the name "${names[i]}"`)
    if (stack !== undefined && y.scale === "tens") return fail(`marks[${i}].stack`, "Marks cannot stand on each other on a scale of tens, which has no zero")
  }

  type Row = ChartSpec["rows"][number]
  const nameOf = (row: Row) => String(row[x.field] ?? "")
  const placeOf = (value: unknown): number =>
    x.kind === "time" ? timeOf(value) : x.kind === "number" ? (typeof value === "number" ? value : NaN) : rows.findIndex((row) => nameOf(row) === String(value))
  const wanted = x.kind === "time" ? "a time such as 2026-01-31T12:00:00Z, or in milliseconds" : x.kind === "number" ? "a number" : "the name of a row"
  const isPlace = (at: number) => Number.isFinite(at) && (x.kind !== "category" || at >= 0)
  if (x.kind !== "category") {
    for (const [i, row] of rows.entries()) {
      if (!isPlace(placeOf(row[x.field]))) return fail(`rows[${i}].${x.field}`, `Expected ${wanted}, and got ${JSON.stringify(row[x.field] ?? null)}`)
      if (x.to !== undefined && !(placeOf(row[x.to]) >= placeOf(row[x.field]))) return fail(`rows[${i}].${x.to}`, `Expected ${wanted}, not before "${x.field}"`)
    }
  }
  if (x.until !== undefined && !isPlace(placeOf(x.until))) return fail("x.until", `Expected ${wanted}`)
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
        ? Charts.time((row) => placeOf(row[x.field]), { ...ends, ...(x.every !== undefined && { every: x.every }), ...(x.until !== undefined && { until: placeOf(x.until) }) })
        : x.kind === "number"
        ? Charts.number((row) => placeOf(row[x.field]), ends)
        : Charts.category(nameOf),
      y: {
        ...(y.name !== undefined && { name: y.name }),
        ...(format !== undefined && { format }),
        ...(y.scale === "tens" && { scale: log }),
        ...(y.zero !== undefined && { zero: y.zero }),
        ...(y.include !== undefined && { include: y.include }),
        ...(y.step !== undefined && { step: y.step })
      },
      marks: marks.map(({ color, curve, dash, estimate, field, kind, low, stack }, i) => {
        // A field that a row does not have has nothing to do with it. One that is null is not known.
        const valueOf = (field: string) => (row: Row) => row[field] as number | null | undefined
        const about = {
          name: names[i]!,
          ...(color !== undefined && { color }),
          ...(curve !== undefined && { curve }),
          ...(estimate !== undefined && { estimate: { name: estimate.name, when: (row: Row) => row[estimate.field] === true } })
        }
        if (kind === "band") return Charts.band<Row>({ ...about, low: valueOf(low!), high: valueOf(field) })
        return makers[kind]<Row>({ ...about, y: valueOf(field), ...(stack !== undefined && { stack }), ...(dash !== undefined && { dash }) })
      }),
      notes: Notes.make({
        rules,
        periods: periods.map((period) => ({ ...period, from: placeOf(period.from) - half, to: placeOf(period.to) + half })),
        events: events.map((event) => ({ ...event, at: placeOf(event.at) }))
      }),
      locale,
      ...(zone !== undefined && { zone }),
      ...(spec.missing !== undefined && { words: { missing: spec.missing } })
    }))
  } catch (error) {
    // What only the whole of the rows shows, such as an interval that would need a million rows.
    return fail("rows", error instanceof Error ? error.message : String(error))
  }
}

/** Makes what a spec says, or tells what is wrong with it. */
export const make = (spec: Spec): Result.Result<Drawing, SpecError> => {
  const { locale = "en", title } = spec
  if (!Array.isArray(spec.rows)) return fail("rows", "Expected a list of rows. Use Spec.decode for what comes from outside: it says all that is wrong")
  if (!isLocale(locale)) return fail("locale", `"${locale}" is not the name of a language`)
  if (spec.type === "chart") return Result.map(chartOf(spec, locale), (chart) => ({ type: "chart", title, chart }))
  const format = formatOf(locale, spec)
  const more = { locale, ...(format !== undefined && { format }) }
  const words = { ...(spec.missing !== undefined && { missing: spec.missing }) }
  try {
    if (spec.type === "heatmap") {
      const isTime = spec.columns === "time"
      if (spec.every !== undefined && !isTime) return fail("every", "Only times come every so often")
      const wrong = isTime ? spec.rows.findIndex(({ column }) => !Number.isFinite(timeOf(column))) : -1
      if (wrong >= 0) return fail(`rows[${wrong}].column`, `Expected a time such as 2026-01-31T12:00:00Z, and got ${JSON.stringify(spec.rows[wrong]!.column)}`)
      const grid = Grids.make<HeatmapSpec["rows"][number]>(spec.rows, {
        ...more,
        words,
        ...(spec.name !== undefined && { name: spec.name }),
        column: isTime
          ? Charts.time(({ column }) => timeOf(column), spec.every === undefined ? {} : { every: spec.every as Every })
          : ({ column }) => column,
        row: ({ row }) => row,
        value: ({ value }) => value,
        ...(spec.scale === "tens" && { scale: log })
      })
      return Result.succeed({ type: "heatmap", title, grid })
    }
    if (spec.type === "ranking" && spec.hole !== undefined) return fail("hole", "Only a pie has a hole")
    const shares = Share.make(spec.rows, {
      ...more,
      words: { ...words, ...(spec.other !== undefined && { other: spec.other }) },
      name: ({ name }) => name,
      value: ({ value }) => value,
      color: ({ color }) => color,
      ...(spec.most !== undefined && { most: spec.most }),
      ...(spec.inOrder !== undefined && { inOrder: spec.inOrder })
    })
    return Result.succeed(spec.type === "pie" ? { type: "pie", title, shares, hole: spec.hole === true } : { type: "ranking", title, shares })
  } catch (error) {
    return fail("rows", error instanceof Error ? error.message : String(error))
  }
}

/** A path as it is written in code: `rows[0].value`. */
const pathText = (path: ReadonlyArray<PropertyKey>): string =>
  path.reduce<string>((all, each) => (typeof each === "number" ? `${all}[${each}]` : `${all}${all === "" ? "" : "."}${String(each)}`), "")

/** What stands at a place, short enough to be read. */
const foundAt = (input: unknown, path: ReadonlyArray<PropertyKey>): string => {
  const value = path.reduce<unknown>((all, key) => (typeof all === "object" && all !== null ? (all as Record<PropertyKey, unknown>)[key] : undefined), input)
  const text = value === undefined ? "" : JSON.stringify(value) ?? ""
  return text === "" ? "" : `, and got ${text.length > 60 ? `${text.slice(0, 60)}…` : text}`
}

/** More kinds of mistakes than this are not told at once. Most of the others are gone with the first ones. */
const mostKinds = 10

/** All that a schema says is wrong. A mistake that is in a thousand rows is one mistake, so it is told once. */
const together = (issue: SchemaIssue.Issue, input: unknown): SpecError => {
  const kinds = new Map<string, { readonly path: string; readonly message: string; count: number }>()
  for (const { message, path = [] } of SchemaIssue.makeFormatterStandardSchemaV1()(issue).issues) {
    const keys = path.map((each) => (typeof each === "object" ? each.key : each))
    const kind = `${message} ${keys.map((key) => (typeof key === "number" ? "*" : String(key))).join(".")}`
    const known = kinds.get(kind)
    if (known !== undefined) known.count++
    else kinds.set(kind, { path: pathText(keys) || "spec", message: message + (message.startsWith("Expected") ? foundAt(input, keys) : ""), count: 0 })
  }
  const all = [...kinds.values()]
  const lines = all.slice(0, mostKinds).map(({ count, message, path }) => `${path}: ${message}${count === 0 ? "" : `. The same in ${count} more`}`)
  return new SpecError({ path: all[0]?.path ?? "spec", message: [...lines, ...(all.length > mostKinds ? [`And ${all.length - mostKinds} other mistakes`] : [])].join("\n") })
}

const strict = { errors: "all", onExcessProperty: "error" } as const
const decoders = {
  chart: Schema.decodeUnknownEffect(ChartSpec, strict),
  ranking: Schema.decodeUnknownEffect(SharesSpec, strict),
  pie: Schema.decodeUnknownEffect(SharesSpec, strict),
  heatmap: Schema.decodeUnknownEffect(HeatmapSpec, strict)
}
const types = Object.keys(decoders)

/** What is wrong is said of the type that was asked for, and not of the others too. */
const decodeSpec = (given: unknown): Effect.Effect<Spec, SpecError> => {
  let input = given
  if (typeof given === "string") {
    try {
      input = JSON.parse(given)
    } catch (error) {
      return Effect.fromResult(fail("text", `This is not JSON: ${error instanceof Error ? error.message : String(error)}`))
    }
  }
  const type = typeof input === "object" && input !== null && "type" in input ? input.type : undefined
  return typeof type === "string" && types.includes(type)
    ? Effect.mapError(decoders[type as keyof typeof decoders](input) as Effect.Effect<Spec, Schema.SchemaError>, ({ issue }) => together(issue, input))
    : Effect.fromResult(fail("type", `Expected one of ${types.join(", ")}, and got ${JSON.stringify(type) ?? "nothing"}`))
}

/** Reads anything into a drawing, also JSON that is still text. A field that nobody knows is an error too, since it is most often a name with a mistake in it. */
export const decode = (input: unknown): Effect.Effect<Drawing, SpecError> =>
  Effect.flatMap(decodeSpec(input), (spec) => Effect.fromResult(make(spec)))
