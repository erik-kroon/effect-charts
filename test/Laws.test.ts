import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { Chart, Format, Grid, Log, Scene, Svg, Zone } from "../src/index.ts"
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
  a: Value,
  b: Value,
  c: Value,
  isGuess: Schema.Boolean
})
type Row = typeof Row.Type & { readonly at: number; readonly to: number }

const Kind = Schema.Literals(["line", "area", "bar", "band", "stacked bar", "stacked area"])
const Drawn = Schema.Struct({
  rows: Schema.Array(Row).check(Schema.isMaxLength(14)),
  copies: Schema.Literals([1, 1, 1, 60]),
  isEven: Schema.Boolean,
  x: Schema.Literals(["number", "day", "minute", "month", "name"]),
  hasEnds: Schema.Boolean,
  kinds: Schema.Array(Kind).check(Schema.isMinLength(1), Schema.isMaxLength(3)),
  hasGuess: Schema.Boolean,
  scale: Schema.Literals(["usual", "usual", "no zero", "tens", "fixed"]),
  rules: Schema.Array(Amount).check(Schema.isMaxLength(3)),
  width: Schema.Literals([30, 160, 390, 640, 1400]),
  height: Schema.Literals([24, 80, 240, 500]),
  letters: Schema.Literals([1, 1, 1.5, 2]),
  /** The part of x that is in view, from 0 to 1. */
  view: Schema.NullOr(Schema.Struct({ from: Schema.Literals([0, 0.2, 0.5, 0.9]), wide: Schema.Literals([0.01, 0.1, 0.5]) }))
})

const start = Date.UTC(2026, 10, 25)
const steps = { number: 1, day: 86_400_000, minute: 60_000, month: 1, name: 1 }

const chartOf = ({ copies, hasEnds, hasGuess, isEven, kinds, rows, rules, scale, x }: typeof Drawn.Type) => {
  const all: Array<Row> = []
  let at = 0
  for (let copy = 0; copy < copies; copy++) {
    for (const row of rows) {
      at += isEven ? 1 : row.gap
      all.push({ ...row, at, to: at })
    }
  }
  const placed = all.map((row, i): Row => ({ ...row, to: all[i + 1]?.at ?? row.at + 1 }))
  const timeOf = (at: number) => (x === "month" ? Date.UTC(2026, Math.floor(at), 1) : start + at * steps[x])
  const isLog = scale === "tens"
  const positive = (value: number | null) => (isLog && value !== null ? Math.abs(value) : value)
  const isTime = x !== "number" && x !== "name"
  return Chart.make(placed, {
    x: x === "name"
      ? Chart.category((_, i) => `Name ${i}`)
      : isTime
      ? Chart.time(({ at }) => timeOf(at), hasEnds ? { to: ({ to }) => timeOf(to) } : {})
      : Chart.number(({ at }) => at, hasEnds ? { to: ({ to }) => to } : {}),
    y: scale === "tens" ? { scale: Log.log } : scale === "no zero" ? { zero: false } : scale === "fixed" ? { domain: [-10, 50] } : {},
    marks: kinds.map((kind, k) => {
      const y = (row: Row) => positive([row.a, row.b, row.c][k]!)
      const name = `mark ${k}`
      const estimate = hasGuess ? { estimate: { name: `guess ${k}`, when: ({ isGuess }: Row) => isGuess } } : {}
      if (kind === "band") return Chart.band<Row>({ name, low: y, high: (row) => { const value = y(row); return value === null ? null : value + 3 } })
      if (kind === "line") return Chart.line({ name, y, ...estimate })
      const isStacked = kind.startsWith("stacked") && !isLog
      return kind.endsWith("bar") ? Chart.bar({ name, y, ...estimate, ...(isStacked && { stack: "s" }) }) : Chart.area({ name, y, ...estimate, ...(isStacked && { stack: "s" }) })
    }),
    rules: rules.map((y, i) => ({ name: `Limit ${i}`, y: positive(y)! })).filter(({ y }) => !isLog || y > 0)
  })
}
const sceneOf = (drawn: typeof Drawn.Type) => {
  const chart = chartOf(drawn)
  const { from, to } = Scene.wholeOf(chart)
  const { view } = drawn
  return Scene.make(chart, drawn, view === null ? undefined : { from: from + view.from * (to - from), to: from + (view.from + view.wide) * (to - from) })
}

/** The boxes of a path, one for each piece. */
const boxesOf = (d: string) =>
  d.split(/(?=M)/).filter((each) => each !== "").map(placesOf).map((places) => {
    const [xs, ys] = [places.map(([x]) => x), places.map(([, y]) => y)]
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), foot: Math.max(...ys) }
  })

describe("every chart", () => {
  it.prop("has only numbers that are numbers, and is an image that can be read", [Drawn], ([drawn]) => {
    const { chart, layers, missing, ...rest } = sceneOf(drawn)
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

  it.prop("shows what nobody knows where it is, and nowhere else", [Drawn], ([drawn]) => {
    const scene = sceneOf(drawn)
    const { chart } = scene
    const [first, last] = Scene.inView(scene)
    const { fields } = scene.missing
    let unknown = 0
    for (const { width } of fields) assert.isAtLeast((width / 100) * scene.width, 1.9)
    for (let position = first; position < last; position++) {
      const { items, place } = Scene.read(scene, position)!
      for (const { isMissing, series } of items) {
        if (!isMissing) continue
        unknown++
        // A bar that stands beside others has room of its own.
        const slot = chart.ends === undefined ? scene.slots.get(series) : undefined
        const at = place + (slot === undefined || slot.width === 0 ? 0 : ((slot.offset + slot.width / 2) / scene.width) * 100)
        if (at >= 0 && at <= 100) assert.isTrue(fields.some(({ from, width }) => from - 0.1 <= at && at <= from + width + 0.1), `${series.name} at ${position}, ${at}, is not in ${JSON.stringify(fields)}`)
      }
    }
    if (unknown === 0 && first === 0 && last === chart.length) assert.deepStrictEqual(fields, [])
  }, { arbitrary })

  it.prop("is read in view, at the place where it is drawn, and as an estimate only where it is one", [Drawn], ([drawn]) => {
    const scene = sceneOf(drawn)
    const { chart, height, layers, width } = scene
    const [first, last] = Scene.inView(scene)
    const isDense = last - first > width * 8
    const paths = new Map(layers.map(({ estimate, line, points, series }) => [series, { settled: placesOf(line + points), guessed: placesOf(estimate.line + estimate.points) }]))
    for (let position = first; position < last; position++) {
      const { band, items, place } = Scene.read(scene, position)!
      assert.isTrue(place >= 0 && place <= 100, `row ${position} is read at ${place}`)
      if (band !== undefined && chart.ends !== undefined) assert.isTrue(band.from >= 0 && band.from + band.width <= 100.01, JSON.stringify(band))
      for (const { isEstimate, isMissing, place: y, series, value } of items) {
        assert.strictEqual(isMissing, value === null)
        if (value === null || Number.isNaN(series.high[position]!)) continue
        const x = ((chart.middles[position]! - scene.window.from) / (scene.window.to - scene.window.from)) * width
        const isIn = x >= 0 && x <= width
        // With ends of its own, a scale may leave a value out. Else each one that is in view is in the plot.
        if (drawn.scale !== "fixed" && (isIn || series.kind === "bar")) assert.isDefined(y, `${series.name} at ${position} is ${value}, and out of the plot`)
        if (y === undefined || isDense || (series.kind !== "line" && series.kind !== "area")) continue
        const { guessed, settled } = paths.get(series)!
        const isThere = (places: ReadonlyArray<readonly [number, number]>) => places.some(([a, b]) => Math.abs(a - x) < 0.2 && Math.abs(b - (y / 100) * height) < 0.2)
        assert.isTrue(isThere(isEstimate ? guessed : settled), `${series.name} at ${position} is not drawn at ${x} ${(y / 100) * height}`)
        // Estimates are joined to the settled values beside them, and no other settled value is drawn as an estimate.
        const isAlone = [position - 1, position + 1].every((other) => series.estimated?.[other] !== 1 && !(Math.abs(chart.xs[other]! - chart.xs[position]!) * width < 2 * (scene.window.to - scene.window.from)))
        if (!isEstimate && isAlone && guessed.length > 0) {
          assert.isFalse(isThere(guessed), `${series.name} at ${position} is settled, and is drawn as an estimate`)
        }
      }
    }
  }, { arbitrary })

  it.prop("has words on its scales that are apart, inside, and different", [Drawn], ([drawn]) => {
    const { letters, xTicks, yTicks, rules, ...size } = sceneOf(drawn)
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
    const shown = rules.flatMap(({ isLeft, middle }) => (middle === undefined ? [] : [{ isLeft, y: (middle / 100) * height }]))
    shown.forEach((one, i) => shown.slice(i + 1).forEach((other) => assert.isTrue(one.isLeft !== other.isLeft || Math.abs(one.y - other.y) >= 13, JSON.stringify(shown))))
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

  it.prop("on a scale has words of its own", [Real, Schema.Literals([0.0001, 0.02, 1, 3, 5000, 1e7]), Schema.Literals(["number", "percent", "money", "yen", "bytes", "duration"]), Locale], ([from, wide, name, locale]) => {
    const chart = Chart.make([from, from + wide], { x: Chart.number((_, i) => i), y: { format: formats[name](locale), zero: false }, marks: [Chart.line({ name: "A", y: (value) => value })], locale })
    const texts = Scene.make(chart, { width: 640, height: 400 }).yTicks.map(({ text }) => text)
    assert.strictEqual(new Set(texts).size, texts.length, texts.join("; "))
    assert.isAtLeast(texts.length, 2)
  }, { arbitrary })

  it.prop("of time says which row it is, in every zone", [Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 60_000 })), Schema.Literals([1000, 60_000, 900_000, 3_600_000, 86_400_000]), Schema.Literals(["Europe/Stockholm", "America/New_York", "Asia/Kolkata", "UTC", "Australia/Lord_Howe"]), Locale], ([minutes, step, name, locale]) => {
    const chart = Chart.make(Array.from({ length: 30 }, (_, i) => Date.UTC(2026, 9, 1) + minutes * 60_000 + i * step), { x: Chart.time((at) => at), marks: [Chart.line({ name: "A", y: () => 1 })], locale, zone: Zone.make(name) })
    const texts = Array.from({ length: 30 }, (_, i) => chart.textAt(i))
    assert.strictEqual(new Set(texts).size, texts.length, texts.join("; "))
  }, { arbitrary })
})
