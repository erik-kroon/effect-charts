import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { Chart, Dots, Format, Grid, Log, Notes, Scene, Svg, Zone } from "../src/index.ts"
import * as Scale from "../src/Scale.ts"
import { placesOf } from "./places.ts"
import { assertXml } from "./xml.ts"

// What has to be true of every chart, whatever its rows are. The faults that others found here had only a few causes, and each law is
// against one of them, so that it finds the next fault of that kind too. `LAWS=5000` tries that many charts for each.

const arbitrary = { runs: Number(process.env.LAWS ?? 150) }

const Amount = Schema.Literals([0, 1, 2, 5, 9.5, 40, 1000, -1, -30, 0.001, 123_456])
const Value = Schema.NullOr(Amount)
const Row = Schema.Struct({
  /** How far it is from the row before it, in steps. */
  gap: Schema.Literals([1, 1, 1, 1, 1, 2, 3, 40, 0.01, 0]),
  a: Schema.UndefinedOr(Value),
  b: Value,
  c: Value,
  isGuess: Schema.Boolean
})
type Row = typeof Row.Type & { readonly at: number; readonly to: number }

const Kind = Schema.Literals(["line", "area", "bar", "band", "stacked bar", "stacked area", "dot"])
const Drawn = Schema.Struct({
  rows: Schema.Array(Row).check(Schema.isMaxLength(14)),
  copies: Schema.Literals([1, 1, 1, 60]),
  isEven: Schema.Boolean,
  x: Schema.Literals(["number", "day", "hour", "minute", "month", "name"]),
  zone: Schema.NullOr(Schema.Literals(["Europe/Stockholm", "America/New_York", "Asia/Kolkata"])),
  locale: Schema.Literals(["en-US", "sv-SE", "ja-JP"]),
  hasEvery: Schema.Boolean,
  hasEnds: Schema.Boolean,
  /** All of x is larger than the rows, or a part of them. */
  domain: Schema.Literals(["none", "none", "wider", "narrower"]),
  kinds: Schema.Array(Kind).check(Schema.isMinLength(1), Schema.isMaxLength(3)),
  curve: Schema.Literals(["straight", "smooth", "step"]),
  hasGuess: Schema.Boolean,
  isHidden: Schema.Boolean,
  /** Something that was true for a while, and an event at its start. */
  happened: Schema.Array(Schema.Struct({ at: Schema.Literals([-50, -1, 0, 1, 1.3, 2, 3.5, 7, 60]), wide: Schema.Literals([0, 0.2, 1, 2, 90]) })).check(Schema.isMaxLength(2)),
  scale: Schema.Literals(["usual", "usual", "no zero", "tens", "fixed"]),
  rules: Schema.Array(Amount).check(Schema.isMaxLength(3)),
  width: Schema.Literals([30, 160, 390, 640, 1400]),
  height: Schema.Literals([24, 80, 240, 500]),
  letters: Schema.Literals([1, 1, 1.5, 2]),
  /** The part of x that is in view, from 0 to 1. */
  view: Schema.NullOr(Schema.Struct({ from: Schema.Literals([0, 0.2, 0.5, 0.9]), wide: Schema.Literals([0.01, 0.1, 0.5]) }))
})

// Two days before the night when summer time ends in Stockholm, and a week before the one in New York.
const start = Date.UTC(2026, 9, 23)
const steps = { number: 1, day: 86_400_000, hour: 3_600_000, minute: 60_000, month: 1, name: 1 }

const chartOf = ({ copies, curve, domain, happened, hasEnds, hasEvery, hasGuess, isEven, isHidden, kinds, locale, rows, rules, scale, x, zone }: typeof Drawn.Type) => {
  const all: Array<Row> = []
  let at = 0
  for (let copy = 0; copy < copies; copy++) {
    for (const row of rows) {
      at += isEven ? 1 : row.gap
      all.push({ ...row, at, to: at })
    }
  }
  const isTime = x !== "number" && x !== "name"
  const every = hasEvery && copies === 1 && x !== "number" && x !== "name" ? x : undefined
  const placed = all.map((row, i): Row => ({ ...row, to: Math.min(all[i + 1]?.at ?? row.at + 1, every === undefined ? Infinity : row.at + 1) }))
  const placeOf = (at: number) => (x === "month" ? Date.UTC(2026, Math.floor(at), 1) : isTime ? start + at * steps[x] : at)
  const last = placed[placed.length - 1]?.at ?? 1
  const ends = domain === "wider" ? [placeOf(-3), placeOf(last + 5)] as const : [placeOf(last * 0.3), placeOf(last * 0.7 + 1)] as const
  const isLog = scale === "tens"
  const positive = <A extends number | null | undefined>(value: A) => (isLog && typeof value === "number" ? Math.abs(value) : value) as A
  const options = { ...(domain !== "none" && ends[0] < ends[1] && { domain: ends }), ...(hasEnds && { to: ({ to }: Row) => placeOf(to) }) }
  const chart = Chart.make(placed, {
    locale,
    ...(zone !== null && { zone: Zone.make(zone) }),
    x: x === "name" ? Chart.category((_, i) => `Name ${i}`) : isTime
      ? Chart.time(({ at }) => placeOf(at), { ...options, ...(every !== undefined && { every }) })
      : Chart.number(({ at }) => at, options),
    y: isLog ? { scale: Log.log } : scale === "no zero" ? { zero: false } : scale === "fixed" ? { domain: [-10, 50] } : {},
    marks: kinds.map((kind, k) => {
      const y = (row: Row) => positive([row.a, row.b, row.c][k])
      const name = `mark ${k}`
      const estimate = hasGuess ? { estimate: { name: `guess ${k}`, when: ({ isGuess }: Row) => isGuess } } : {}
      if (kind === "band") return Chart.band<Row>({ name, curve, low: y, high: (row) => { const value = y(row); return typeof value === "number" ? value + 3 : value } })
      if (kind === "line") return Chart.line({ name, y, curve, ...estimate })
      if (kind === "dot") return Dots.dot({ name, y, ...estimate })
      const stack = kind.startsWith("stacked") && !isLog ? { stack: "s" } : {}
      return kind.endsWith("bar") ? Chart.bar({ name, y, ...estimate, ...stack }) : Chart.area({ name, y, curve, ...estimate, ...stack })
    }),
    notes: Notes.make({
      rules: rules.map((y, i) => ({ name: `Limit ${i}`, y: positive(y) })).filter(({ y }) => !isLog || y > 0),
      periods: happened.map(({ at, wide }, i) => ({ name: `period ${i}`, from: placeOf(at), to: placeOf(at + wide) })),
      events: happened.map(({ at }, i) => ({ name: `event ${i}`, at: placeOf(at) }))
    })
  })
  return isHidden ? chart.without(["mark 0"]) : chart
}
const sceneOf = (drawn: typeof Drawn.Type) => {
  const chart = chartOf(drawn)
  const { from, to } = Scene.wholeOf(chart)
  const { view } = drawn
  return Scene.make(chart, drawn, view === null ? undefined : { from: from + view.from * (to - from), to: from + (view.from + view.wide) * (to - from) })
}
/** Whether another row is so near that the two are at one place to a person. */
const hasTwin = ({ chart, width, window }: Scene.Scene, position: number, least = 2) =>
  [position - 1, position + 1].some((other) => Math.abs(chart.xs[other]! - chart.xs[position]!) * width < least * (window.to - window.from))

/** The boxes of a path, one for each piece. */
const boxesOf = (d: string) =>
  d.split(/(?=M)/).filter((each) => each !== "").map(placesOf).map((places) => {
    const [xs, ys] = [places.map(([x]) => x), places.map(([, y]) => y)]
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), foot: Math.max(...ys) }
  })

describe("every chart", () => {
  it.prop("has only numbers that are numbers, and is an image that can be read", [Drawn], ([drawn]) => {
    const { chart, layers, missing, slots: _, ...rest } = sceneOf(drawn)
    const wrong: Array<string> = []
    const look = (value: unknown, path: string) => {
      if (typeof value === "number" && !Number.isFinite(value)) wrong.push(`${path} is ${value}`)
      else if (typeof value === "string" && /NaN|Infinity|undefined/.test(value)) wrong.push(`${path} is ${value.slice(0, 80)}`)
      else if (Array.isArray(value)) value.forEach((each, i) => look(each, `${path}[${i}]`))
      else if (typeof value === "object" && value !== null && !(value instanceof Chart.Chart)) for (const [key, each] of Object.entries(value)) look(each, `${path}.${key}`)
    }
    look({ missing, layers: layers.map(({ series: _, ...paths }) => paths), ...rest, rules: rest.rules.map(({ rule: _, until, ...each }) => ({ ...each, until: until ?? 0, middle: each.middle ?? 0 })), zero: rest.zero ?? 0 }, "scene")
    assert.deepStrictEqual(wrong, [])
    const image = Svg.chart(chart, { title: "Every chart", width: Math.max(200, drawn.width), height: Math.max(120, drawn.height) })
    assert.notMatch(image, /NaN|Infinity|undefined/)
    assertXml(image)
  }, { arbitrary })

  it.prop("draws a bar where it says that it is, and a press there names it", [Drawn], ([drawn]) => {
    const scene = sceneOf(drawn)
    const { chart, height, width } = scene
    const bars = chart.series.flatMap((series, k) => (series.kind === "bar" ? Scene.placesOf(scene, series).map((place) => ({ ...place, series, k })) : []))
      .map((bar) => ({ ...bar, left: (bar.x / 100) * width, right: ((bar.x + bar.width) / 100) * width, top: Math.max(0, (bar.y / 100) * height), foot: Math.min(height, ((bar.y + bar.height) / 100) * height) }))
    for (const layer of scene.layers) {
      const boxes = boxesOf(layer.area + layer.estimate.area)
      for (const { foot, left, position, right, series, top } of bars) {
        if (series !== layer.series || foot - top < 4 || left < 0 || right > width) continue
        const box = boxes.find((box) => Math.abs(box.left - left) <= 1 && Math.abs(box.right - right) <= 1 && Math.abs(Math.max(0, box.top) - top) <= 3 && Math.abs(Math.min(height, box.foot) - foot) <= 3)
        assert.isDefined(box, `${series.name} at ${position} from ${left} to ${right} and ${top} to ${foot} is not among ${JSON.stringify(boxes.slice(0, 5))}`)
      }
    }
    for (const bar of bars) {
      if (bar.foot - bar.top < 4 || bar.right - bar.left < 3) continue
      const [x, y] = [(bar.left + bar.right) / 2, (bar.top + bar.foot) / 2]
      if (x < 0 || x > width) continue
      // Another mark that is drawn over it there, such as a line, can be what is pressed.
      const others = chart.series.filter((series) => series !== bar.series && (series.kind !== "bar" || bars.some((other) => other.series === series && other.left <= x + 1 && other.right >= x - 1 && other.top <= y && other.foot >= y)))
      const pressed = Scene.markAt(scene, bar.position, x / width, y / height)
      assert.isTrue(pressed === bar.series || (pressed !== undefined && others.includes(pressed)), `a press on ${bar.series.name} at ${bar.position} names ${pressed?.name}`)
    }
  }, { arbitrary })

  it.prop("has a scale that something in view needs", [Drawn], ([drawn]) => {
    const scene = sceneOf(drawn)
    const { chart, height, width } = scene
    // A line can come from far outside, and a limit or a zero is always there.
    if (drawn.scale === "fixed" || drawn.scale === "tens" || drawn.rules.length > 0 || chart.series.length !== 1 || chart.series[0]!.kind !== "bar") return
    const drawnBars = Scene.placesOf(scene, chart.series[0]!).filter(({ width: wide, x }) => ((x + wide) / 100) * width > 0 && (x / 100) * width < width)
    if (drawnBars.length === 0 || drawnBars.every(({ height }) => height === 0)) return
    // Some bar goes over a fifth of the plot. Else all of them are flat, and nobody can see why.
    assert.isAbove((Math.max(...drawnBars.map((bar) => bar.height)) / 100) * height, height / 5)
  }, { arbitrary })

  it.prop("shows what nobody knows where it is, and nowhere else", [Drawn], ([drawn]) => {
    const scene = sceneOf(drawn)
    const { chart } = scene
    const [first, last] = Scene.inView(scene)
    const { fields } = scene.missing
    let unknown = 0
    for (const { width } of fields) assert.isAtLeast((width / 100) * scene.width, 1.9)
    for (let position = first; position < last; position++) {
      const { items, place } = Scene.read(scene, position)!
      const px = 100 / scene.width
      // A row that every mark knows is in no field, when no other row is so near that they share one.
      if (items.length === chart.series.length && items.every(({ isMissing }) => !isMissing) && !hasTwin(scene, position, 6) && place > 0 && place < 100) {
        const own = ((chart.middles[position]! - scene.window.from) / (scene.window.to - scene.window.from)) * 100
        const field = fields.find(({ from, width }) => from + 1.6 * px < own && own < from + width - 1.6 * px)
        assert.isUndefined(field, `every mark knows row ${position} at ${own}`)
      }
      for (const { isMissing, series } of items) {
        if (!isMissing) continue
        unknown++
        // A bar that stands beside others has room of its own.
        const slot = chart.ends === undefined ? scene.slots.get(series) : undefined
        const middle = chart.ends === undefined ? ((chart.xs[position]! - scene.window.from) / (scene.window.to - scene.window.from)) * 100 : place
        const at = middle + (slot === undefined || slot.width === 0 ? 0 : ((slot.offset + slot.width / 2) / scene.width) * 100)
        if (at >= 0 && at <= 100) assert.isTrue(fields.some(({ from, width }) => from - 0.1 <= at && at <= from + width + 0.1), `${series.name} at ${position}, ${at}, is not in ${JSON.stringify(fields)}`)
      }
    }
    if (unknown === 0 && first === 0 && last === chart.length) assert.deepStrictEqual(fields, [])
  }, { arbitrary })

  it.prop("is read in view, at the place where it is drawn, and as an estimate only where it is one", [Drawn], ([drawn]) => {
    const scene = sceneOf(drawn)
    const { chart, height, layers, width } = scene
    const [first, last] = Scene.inView(scene)
    const paths = new Map(layers.map(({ estimate, isDense, line, points, series }) => [series, { isDense, settled: placesOf(line + points), guessed: placesOf(estimate.line + estimate.points) }]))
    for (let position = first; position < last; position++) {
      const { band, items, place } = Scene.read(scene, position)!
      assert.isTrue(place >= 0 && place <= 100, `row ${position} is read at ${place}`)
      if (band !== undefined && chart.ends !== undefined) assert.isTrue(band.from >= 0 && band.from + band.width <= 100.01, JSON.stringify(band))
      for (const { isEstimate, isMissing, place: y, series, value } of items) {
        assert.strictEqual(isMissing, value === null)
        if (value === null || Number.isNaN(series.high[position]!)) continue
        // A part of nothing has no ink in a stack.
        if (value === 0 && series.stack !== undefined) continue
        const from = drawn.curve === "step" && series.kind !== "dot" ? chart.xs : chart.middles
        const x = ((from[position]! - scene.window.from) / (scene.window.to - scene.window.from)) * width
        const isIn = x >= 0 && x <= width && chart.middles[position]! <= scene.window.to && chart.middles[position]! >= scene.window.from
        if (series.kind === "bar" && y !== undefined && value !== 0) {
          // What is read of a bar is where it ends.
          const bar = Scene.placesOf(scene, series).find((each) => each.position === position)
          if (bar !== undefined) assert.isAtMost(Math.min(Math.abs(bar.y - y), Math.abs(bar.y + bar.height - y)), 0.01, `${series.name} at ${position}`)
        }
        // With ends of its own, a scale may leave a value out. Else each one that is in view is in the plot.
        if (drawn.scale !== "fixed" && (isIn || series.kind === "bar")) assert.isDefined(y, `${series.name} at ${position} is ${value}, and out of the plot`)
        const { guessed, isDense, settled } = paths.get(series)!
        // Of a line with very many points only the ones that can be seen are drawn. The layer says so itself, since it counts a row outside too.
        if (y === undefined || !isIn || isDense || series.kind === "bar") continue
        const isThere = (places: ReadonlyArray<readonly [number, number]>) => places.some(([a, b]) => Math.abs(a - x) < 0.2 && Math.abs(b - (y / 100) * height) < 0.2)
        assert.isTrue(isThere(isEstimate ? guessed : settled), `${series.name} at ${position} is not drawn at ${x} ${(y / 100) * height}`)
        // Estimates are joined to the settled values beside them, and no other settled value is drawn as an estimate.
        const isAlone = [position - 1, position + 1].every((other) => series.estimated?.[other] !== 1) && !hasTwin(scene, position)
        if (!isEstimate && isAlone && guessed.length > 0) {
          assert.isFalse(isThere(guessed), `${series.name} at ${position} is settled, and is drawn as an estimate`)
        }
      }
    }
  }, { arbitrary })

  it.prop("says what happened where it is drawn, and nothing else", [Drawn], ([drawn]) => {
    const scene = sceneOf(drawn)
    const [first, last] = Scene.inView(scene)
    if (first >= last) return
    const readings = Array.from({ length: last - first }, (_, i) => Scene.read(scene, first + i)!)
    const namesOf = (all: ReadonlyArray<{ readonly name: string }>) => [...new Set(all.map(({ name }) => name))].sort()
    assert.deepStrictEqual(namesOf(readings.flatMap(({ events }) => events)), namesOf(scene.events.flatMap(({ events }) => events.map(({ event }) => event))))
    assert.deepStrictEqual(namesOf(readings.flatMap(({ periods }) => periods)), namesOf(scene.periods.map(({ period }) => period)))
    // An event is one moment, so it is said at one place. Where rows are thinner than a hand can aim, also at the ones just beside it.
    for (const { events } of scene.events) {
      for (const { at, event } of events) {
        const all = [...new Set(readings.filter((reading) => reading.events.includes(event)).map(({ position }) => position))]
        const across = scene.width / (scene.window.to - scene.window.from)
        const far = all.filter((position) => Math.abs(scene.chart.middles[position]! - at) * across > 6)
        assert.isAtMost(new Set(far.map((position) => scene.chart.xs[position])).size, 1, event.name)
        if (scene.chart.step * across >= 6) assert.strictEqual(new Set(all.map((position) => scene.chart.xs[position])).size, 1, event.name)
      }
    }
  }, { arbitrary })

  it.prop("has words on its scales that are apart, inside, and different", [Drawn], ([drawn]) => {
    const { letters, xTicks, yTicks, rules, ...size } = sceneOf(drawn)
    assert.isTrue(xTicks.length > 0 || size.chart.length === 0 || size.width / letters < 150, "nothing says where it is on x")
    // For words, large letters are the same as a small plot.
    const [height, width] = [size.height / letters, size.width / letters]
    const boxes = xTicks.map(({ middle, text }) => ({ text, left: (middle / 100) * width - Scale.widthOf(text) / 2, right: (middle / 100) * width + Scale.widthOf(text) / 2 }))
    boxes.forEach(({ left, right, text }, i) => {
      assert.isTrue(right - left > width || (left >= -1 && right <= width + 1), `"${text}" from ${left} to ${right} of ${width}`)
      if (i > 0) assert.isAbove(left, boxes[i - 1]!.right, `"${boxes[i - 1]!.text}" and "${text}"`)
    })
    let under = ""
    const whole = xTicks.map((tick) => `${tick.text} ${(under = tick.under === "" ? under : tick.under)}`)
    assert.strictEqual(new Set(whole).size, whole.length, whole.join())
    assert.strictEqual(new Set(yTicks.map(({ text }) => text)).size, yTicks.length, yTicks.map(({ text }) => text).join())
    yTicks.forEach(({ place }, i) => i > 0 && assert.isAtLeast(((yTicks[i - 1]!.place - place) / 100) * height, 12))
    const shown = rules.flatMap(({ isLeft, middle, words }) => {
      const wide = Scale.widthOf(words)
      return middle === undefined ? [] : [{ words, y: (middle / 100) * height, left: isLeft ? 0 : width - wide, right: isLeft ? wide : width }]
    })
    for (const { left, right } of shown) assert.isTrue(left >= -1 && right <= width + 1, JSON.stringify(shown))
    shown.forEach((one, i) => shown.slice(i + 1).forEach((other) => assert.isTrue(one.right <= other.left || other.right <= one.left || Math.abs(one.y - other.y) >= 13, JSON.stringify(shown))))
  }, { arbitrary })
})

describe("every heatmap", () => {
  const Cells = Schema.Struct({
    columns: Schema.Literals([1, 3, 12, 40]),
    lanes: Schema.Literals([1, 2, 7, 20]),
    values: Schema.Array(Value).check(Schema.isMinLength(1), Schema.isMaxLength(9)),
    x: Schema.Literals(["name", "time", "bin"]),
    width: Schema.Literals([30, 390, 1400]),
    height: Schema.Literals([24, 240, 500])
  })

  it.prop("has the colour of a cell where it is read, and no colour where nothing is", [Cells], ([{ columns, height, lanes, values, width, x }]) => {
    const hour = 3_600_000
    const cells = Array.from({ length: columns * lanes }, (_, i) => ({ column: i % columns, lane: Math.floor(i / columns), value: values[i % values.length]! }))
    const grid = Grid.make(cells, {
      column: x === "name"
        ? ({ column }) => `c${column}`
        : Chart.time(({ column }) => start + column * hour, x === "bin" ? { to: ({ column }) => start + (column + 1) * hour } : {}),
      row: ({ lane }) => `r${lane}`,
      value: ({ value }) => value
    })
    const scene = Scene.make(grid.chart, { width, height })
    const drawn = Grid.sceneOf(grid, scene)
    const boxes = [...drawn.layers.map(({ d, step }) => ({ step, all: boxesOf(d) })), { step: undefined, all: boxesOf(drawn.missing.outline) }]
    const [wide, tall] = [width / columns, height / lanes]
    if (wide < 4 || tall < 4) return
    const items = Array.from({ length: columns }, (_, column) =>
      Scene.read(scene, Scene.nearest(scene, scene.window.from + ((column + 0.5) / columns) * (scene.window.to - scene.window.from))!)!.items)
    for (const { column, lane, value } of cells) {
      const [px, py] = [(column + 0.5) * wide, (lane + 0.5) * tall]
      const item = items[column]!.find(({ series }) => series.name === `r${lane}`)!
      assert.strictEqual(item.value, value, `the cell at ${column} ${lane}`)
      const there = boxes.filter(({ all }) => all.some((box) => box.left <= px && box.right >= px && box.top <= py && box.foot >= py)).map(({ step }) => step)
      assert.deepStrictEqual(there, value === 0 ? [] : [value === null ? undefined : grid.stepOf(value)], `the colour at ${column} ${lane}, which is ${value}`)
    }
  }, { arbitrary })
})

describe("every value", () => {
  const Locale = Schema.Literals(["en-US", "sv-SE", "de-DE", "de-CH", "fr-FR", "ja-JP", "hi-IN", "ar-EG", "pt-BR"])
  const formats = { number: Format.number, percent: Format.percent, money: (locale: string) => Format.money(locale, "SEK"), yen: (locale: string) => Format.money(locale, "JPY"), bytes: Format.bytes, duration: Format.duration }
  const Real = Schema.Finite.check(Schema.isBetween({ minimum: -1e9, maximum: 1e9 }))

  it.prop("has other words than a value that is as far from it as matters", [Real, Schema.Literals([0.001, 0.05, 1, 250, 40_000]), Schema.Literals(["number", "percent", "money", "yen", "bytes", "duration"]), Locale], ([value, fine, name, locale]) => {
    const { write } = formats[name](locale)
    // The two are apart by more than what is fine enough, so no rounding can make them one.
    const [one, other] = [value, value + fine * 1.01]
    assert.notStrictEqual(write(one, { fine }), write(other, { fine }), `${one} and ${other}`)
  }, { arbitrary })

  const wides = [0.0001, 0.02, 1, 3, 47, 900, 5000, 194_000, 1e7, 4e8]
  it.prop("on a scale has words of its own, short ones, all in one unit", [Schema.Literals([0, 0, 1, 1000]), Schema.Literals(wides), Schema.Literals([1, 1.3, 2.2, 7]), Schema.Literals(["number", "percent", "money", "yen", "bytes", "duration"]), Locale, Schema.Literals([100, 240, 500])], ([from, wide, times, name, locale, height]) => {
    const chart = Chart.make([from, from + wide * times], { x: Chart.number((_, i) => i), y: { format: formats[name](locale) }, marks: [Chart.line({ name: "A", y: (value) => value })], locale })
    const texts = Scene.make(chart, { width: 640, height }).yTicks.map(({ text }) => text)
    assert.isTrue(texts.length >= 2 && new Set(texts).size === texts.length, texts.join("; "))
    // Without its numbers, only the unit is left: one "dia", and more "dias". A large number is short in its own way in each language, as in 500K and 1M.
    const units = new Set(texts.map((text) => text.replace(/[\p{Nd}.,\s\u066b\u066c’'-]/gu, "").slice(0, 2)))
    if (name === "bytes" || name === "duration" || name === "percent") assert.strictEqual(units.size, 1, texts.join("; "))
    // Six digits are more than anyone reads at a glance, but for what is very small.
    if (wide * times >= 0.1 && !(name === "percent" && wide > 47)) assert.isAtMost(Math.max(...texts.map((text) => (text.match(/\p{Nd}/gu) ?? []).length)), 6, texts.join("; "))
  }, { arbitrary })

  it("has the steps of a clock when it is a time, and of a computer when it is data", () => {
    const ticksOf = (format: Format.Write, most: number) => Scene.make(Chart.make([0, most], { x: Chart.number((_, i) => i), y: { format }, marks: [Chart.line({ name: "A", y: (value) => value })] }), { width: 640, height: 240 }).yTicks.map(({ text }) => text)
    const [minute, hour, day] = [60_000, 3_600_000, 86_400_000]
    assert.deepStrictEqual([0.004, 0.9, 700, 45_000, 194_000, 40 * minute, 5 * hour, 1.6 * day, 30 * day].map((most) => ticksOf(Format.duration("en"), most).join(" ")), [
      "0μs 1μs 2μs 3μs 4μs",
      "0ms 0.2ms 0.4ms 0.6ms 0.8ms 1ms",
      "0ms 200ms 400ms 600ms 800ms",
      "0s 10s 20s 30s 40s 50s",
      "0m 1m 2m 3m 4m",
      "0m 10m 20m 30m 40m",
      "0h 1h 2h 3h 4h 5h",
      "0d 0.5d 1d 1.5d 2d",
      "0d 10d 20d 30d"
    ])
    assert.deepStrictEqual([900, 3e6, 1.2 * 1024 ** 3].map((most) => ticksOf(Format.bytes("en"), most).join(" ")), ["0 kB 0.25 kB 0.5 kB 0.75 kB 1 kB", "0 MB 1 MB 2 MB 3 MB", "0 GB 0.25 GB 0.5 GB 0.75 GB 1 GB 1.25 GB"])
    assert.deepStrictEqual([0.004, 3, 9000, 45_000].map((most) => ticksOf(Format.money("en-US", "USD"), most).join(" ")), ["$0.00 $0.001 $0.002 $0.003 $0.004", "$0 $1 $2 $3", "$0 $2K $4K $6K $8K $10K", "$0 $10K $20K $30K $40K $50K"])
  })

  it.prop("that is a date is the same day in every zone", [
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 20_000 })),
    Schema.Literals([1, 7, 30]),
    Schema.Literals(["Europe/Stockholm", "America/New_York", "Pacific/Auckland", "America/Los_Angeles", "Asia/Kolkata"]),
    Locale,
    Schema.Literals(["none", "day", "week"])
  ], ([first, step, name, locale, every]) => {
    const days = Array.from({ length: 8 }, (_, i) => (first + i * step) * 86_400_000)
    const of = (zone?: Zone.Zone) => Chart.make(days, { x: Chart.time((at) => at, every === "none" ? {} : { every }), marks: [Chart.line({ name: "A", y: () => 1 })], locale, ...(zone !== undefined && { zone }) })
    const zone = Zone.make(name)
    const [there, plain] = [of(zone), of()]
    const namesOf = (chart: Chart.Chart) => Array.from({ length: chart.length }, (_, i) => chart.textAt(i))
    assert.deepStrictEqual(namesOf(there), namesOf(plain))
    /** The words of each tick, by the date that it stands at. */
    const ticksOf = (chart: Chart.Chart) => new Map(Scene.make(chart).xTicks.map(({ text, under, value }) => [chart.zone?.toLocal(value) ?? value, { text, under }]))
    const [own, usual] = [ticksOf(there), ticksOf(plain)]
    // When the clock changes, a day has 23 hours or 25 and stands a little to the side, so one word more or less can have room.
    if (new Set(days.map((at) => zone.toUtc(at) - at)).size === 1) return assert.deepStrictEqual(own, usual)
    assert.isTrue(own.size > 1 && [...own.keys()].every((at) => at % 86_400_000 === 0))
    for (const [at, { text }] of own) if (usual.has(at)) assert.strictEqual(text, usual.get(at)!.text)
  }, { arbitrary })

  it.prop("of time says which row it is, in every zone", [Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 60_000 })), Schema.Literals([1000, 60_000, 900_000, 3_600_000, 86_400_000]), Schema.Literals(["Europe/Stockholm", "America/New_York", "Asia/Kolkata", "UTC", "Australia/Lord_Howe"]), Locale], ([minutes, step, name, locale]) => {
    const chart = Chart.make(Array.from({ length: 30 }, (_, i) => Date.UTC(2026, 9, 1) + minutes * 60_000 + i * step), { x: Chart.time((at) => at), marks: [Chart.line({ name: "A", y: () => 1 })], locale, zone: Zone.make(name) })
    const texts = Array.from({ length: 30 }, (_, i) => chart.textAt(i))
    assert.strictEqual(new Set(texts).size, texts.length, texts.join("; "))
  }, { arbitrary })
})
