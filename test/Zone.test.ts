import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { Chart, Scene, Zone } from "../src/index.ts"
import * as Scale from "../src/Scale.ts"

const hour = 3_600_000
const day = 24 * hour
const at = (text: string) => Date.parse(text)

// Places with something odd: no midnight on one day of the year, half an hour of summer time, a whole day that never was, an
// offset of 45 minutes, summer time in the winter, and clocks that change for a month.
const names = [
  "Europe/Stockholm", "America/New_York", "America/Santiago", "America/Havana", "Africa/Cairo", "Asia/Beirut", "Asia/Tehran",
  "Australia/Lord_Howe", "Pacific/Apia", "Asia/Kathmandu", "Africa/Casablanca", "Europe/Dublin", "America/Sao_Paulo", "UTC"
]
const Zones = Schema.Literals(names)
const Times = Schema.Int.check(Schema.isBetween({ minimum: Date.UTC(1975, 0) / 1000, maximum: Date.UTC(2035, 0) / 1000 }))

const zones = new Map(names.map((name) => [name, Zone.make(name)]))
const clocks = new Map(names.map((name) => [name, new Intl.DateTimeFormat("sv-SE", { timeZone: name, dateStyle: "short", timeStyle: "medium" })]))
const clockOf = (name: string, time: number) => clocks.get(name)!.format(time)
const written = (local: number) => new Date(local).toISOString().slice(0, 19).replace("T", " ")

describe("a zone", () => {
  it.prop("shows what the clock there shows", [Zones, Times], ([name, seconds]) => {
    assert.strictEqual(written(zones.get(name)!.toLocal(seconds * 1000)), clockOf(name, seconds * 1000))
  })

  it.prop("goes back to the same time, or to the first of two", [Zones, Times], ([name, seconds]) => {
    const { toLocal, toUtc } = zones.get(name)!
    const [time, back] = [seconds * 1000, toUtc(toLocal(seconds * 1000))]
    assert.strictEqual(toLocal(back), toLocal(time))
    assert.isTrue(back <= time && time - back <= 2 * hour)
  })

  it("goes on when the clock goes past an hour, and takes the first of an hour that comes twice", () => {
    const { toUtc } = zones.get("Europe/Stockholm")!
    assert.strictEqual(toUtc(at("2026-03-29T02:30Z")), at("2026-03-29T01:30Z"))
    assert.strictEqual(toUtc(at("2026-10-25T02:30Z")), at("2026-10-25T00:30Z"))
  })

  it("is an error when nobody knows it", () => {
    assert.throws(() => Zone.make("Europe/Stokholm"), RangeError)
  })
})

describe("ticks in a zone", () => {
  it.prop("have one for each day, also when a day has no midnight", [Zones, Times], ([name, seconds]) => {
    const zone = zones.get(name)!
    const from = seconds * 1000
    const ticks = Scale.timeTicks(from, from + 10 * day, [day, "ms", day, "day"], zone)
    ticks.slice(1).forEach((tick, i) => assert.isTrue(tick.at > ticks[i]!.at))
    for (const tick of ticks) {
      assert.strictEqual(tick.local % day, 0)
      // It is the first moment of that day: the one before it belongs to another.
      assert.strictEqual(clockOf(name, tick.at).slice(0, 10), written(tick.local).slice(0, 10))
      assert.notStrictEqual(clockOf(name, tick.at - 1000).slice(0, 10), written(tick.local).slice(0, 10))
    }
  })

  const clocks = (from: number, to: number, step: Scale.TimeStep) =>
    Scale.timeTicks(from, to, step, zones.get("Europe/Stockholm")!).map(({ local }) => new Date(local).toISOString().slice(11, 16))

  it("stand on whole hours of the clock through a change, and never on an hour that the clock went past", () => {
    const from = zones.get("Europe/Stockholm")!.toUtc(at("2026-03-28T18:00Z"))
    assert.deepStrictEqual(clocks(from, from + 23 * hour, [3 * hour, "ms", 3 * hour, "minute"]), ["18:00", "21:00", "00:00", "03:00", "06:00", "09:00", "12:00", "15:00", "18:00"])
    assert.deepStrictEqual(clocks(from + 6 * hour, from + 10 * hour, [hour, "ms", hour, "minute"]), ["00:00", "01:00", "03:00", "04:00", "05:00"])
  })

  it("are twice in the hour that comes twice", () => {
    assert.deepStrictEqual(clocks(at("2026-10-25T00:00Z"), at("2026-10-25T02:00Z"), [hour / 2, "ms", hour / 2, "minute"]), ["02:00", "02:30", "02:00", "02:30", "03:00"])
  })
})

describe("a chart in a zone", () => {
  // Midnight in Stockholm, before and after the clock changes on 29 March 2026.
  const days = ["2026-03-27T23:00Z", "2026-03-28T23:00Z", "2026-03-29T22:00Z", "2026-03-31T22:00Z"].map(at)
  const chart = Chart.make(days, {
    x: Chart.time((each) => each, { every: "day" }),
    zone: Zone.make("Europe/Stockholm"),
    locale: "sv-SE",
    marks: [Chart.line({ name: "A", y: () => 1 })]
  })

  it("reads its days as days, and knows which one did not come", () => {
    assert.deepStrictEqual(Array.from({ length: chart.length }, (_, i) => chart.textAt(i)), ["28 mars 2026", "29 mars 2026", "30 mars 2026", "31 mars 2026", "1 apr. 2026"])
    assert.strictEqual(chart.rowAt(3), undefined)
  })

  it("reads a million times without waiting", () => {
    const xs = Float64Array.from({ length: 1_000_000 }, (_, i) => days[0]! + i * 60_000)
    // To ask what a clock shows is what takes time, so it is counted. A test with a stopwatch fails on a computer that does much else.
    const { formatToParts } = Intl.DateTimeFormat.prototype
    let asked = 0
    Intl.DateTimeFormat.prototype.formatToParts = function(...parts) {
      asked++
      return formatToParts.apply(this, parts)
    }
    try {
      const made = Chart.make(xs, { x: Chart.time(xs), zone: Zone.make("America/New_York"), marks: [] })
      assert.strictEqual(made.textAt(0), "Mar 27, 2026, 7:00 PM")
    } finally {
      Intl.DateTimeFormat.prototype.formatToParts = formatToParts
    }
    assert.isTrue(asked > 0 && asked < 1000, `${asked}`)
  })

  it("is in UTC without one", () => {
    const { xTicks } = Scene.make(Chart.make(days, { x: Chart.time((each) => each), marks: [] }))
    assert.isTrue(xTicks.length > 2 && xTicks.every(({ value }) => value % (12 * hour) === 0))
  })
})

describe("a day that did not come", () => {
  it("is missing at its own midnight, also after a day of 23 hours", () => {
    // The clocks of Stockholm went forward on 29 March 2026.
    const midnights = ["2026-03-27T23:00Z", "2026-03-30T22:00Z"].map(Date.parse)
    const chart = Chart.make(midnights, {
      x: Chart.time((at) => at, { every: "day" }),
      zone: Zone.make("Europe/Stockholm"),
      marks: [Chart.line({ name: "A", y: () => 1 })]
    })
    assert.deepStrictEqual([...chart.xs].slice(1, 3).map((at) => new Date(at).toISOString()), ["2026-03-28T23:00:00.000Z", "2026-03-29T22:00:00.000Z"])
  })
})

describe("days beside hours", () => {
  // Each way to write the rows of ten days: as dates, as dates with their ends, and as the midnights there.
  const daysOf = (name: string, first: number) => {
    const zone = zones.get(name)!
    const dates = Array.from({ length: 10 }, (_, i) => first + i * day)
    const make = (places: ReadonlyArray<number>, options: Chart.TimeOptions<number>) =>
      Chart.make(places, { x: Chart.time((at) => at, options), zone, marks: [Chart.bar({ name: "Cost", y: (_, i) => i })] })
    return [make(dates, {}), make(dates, { every: "day" }), make(dates, { every: day }), make(dates, { to: (at) => at + day }), make(dates.map(zone.toUtc), { every: "day" })]
  }

  it.prop("are read at the day of the clock there, in every zone and however they are written", [Zones, Times, Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 10 }))], ([name, seconds, days]) => {
    const zone = zones.get(name)!
    const first = Math.floor((seconds * 1000) / day) * day
    const local = first + days * day
    const time = zone.toUtc(local)
    const date = clockOf(name, time).slice(0, 10)
    for (const [k, chart] of daysOf(name, first).entries()) {
      const row = Scene.rowFor(Scene.make(chart), time)
      if (local >= first + 10 * day) continue
      assert.isDefined(row, `${k}`)
      assert.strictEqual(written(zone.toLocal(chart.xs[row!]!)).slice(0, 10), date, `${k}`)
    }
    // A day before all of them and one after are nobody's.
    for (const chart of daysOf(name, first)) {
      for (const other of [first - hour, first + 10 * day + hour]) assert.isUndefined(Scene.rowFor(Scene.make(chart), zone.toUtc(other)))
    }
  })

  it.prop("have a part of them in view by dates and by the midnights there", [Zones, Times], ([name, seconds]) => {
    const zone = zones.get(name)!
    const first = Math.floor((seconds * 1000) / day) * day
    const [chart] = daysOf(name, first)
    for (const at of [first + 2 * day, first + 5 * day]) assert.strictEqual(chart!.placeOf(at), zone.toUtc(at))
    // What is no date stays, and so does everything in a chart of moments.
    assert.strictEqual(chart!.placeOf(first + 1), first + 1)
    const hours = Chart.make([0, 1, 2], { x: Chart.time((i) => first + i * hour, { every: "hour" }), zone, marks: [Chart.line({ name: "A", y: (i) => i })] })
    assert.strictEqual(hours.placeOf(first), first)
  })

  it("are days also when one of them has no midnight", () => {
    // The clock in Cairo went from 23:59 on 24 April 2003 to 01:00.
    const dates = [23, 24, 25, 26].map((date) => Date.UTC(2003, 3, date))
    const chart = Chart.make(dates, { x: Chart.time((at) => at), zone: zones.get("Africa/Cairo")!, marks: [Chart.bar({ name: "A", y: () => 1 })] })
    assert.deepStrictEqual(dates.map((_, i) => chart.textAt(i)), ["Apr 23, 2003", "Apr 24, 2003", "Apr 25, 2003", "Apr 26, 2003"])
  })

  it("end when the day there does, also when it has 23 hours or 25", () => {
    const zone = zones.get("Europe/Stockholm")!
    const rowAt = (month: number, last: number, time: string) => {
      const chart = Chart.make([last - 1, last].map((date) => Date.UTC(2026, month, date)), { x: Chart.time((at) => at, { every: "day" }), zone, marks: [Chart.bar({ name: "A", y: () => 1 })] })
      return Scene.rowFor(Scene.make(chart), zone.toUtc(at(time)))
    }
    assert.deepStrictEqual([rowAt(9, 25, "2026-10-25T23:30Z"), rowAt(9, 25, "2026-10-26T00:30Z")], [1, undefined])
    assert.deepStrictEqual([rowAt(2, 29, "2026-03-29T23:30Z"), rowAt(2, 29, "2026-03-30T00:30Z")], [1, undefined])
  })

  it("belong to their month, and rows that are moments to the nearest", () => {
    const months = Chart.make([0, 1, 2].map((i) => Date.UTC(2026, i)), { x: Chart.time((at) => at, { every: "month" }), marks: [Chart.bar({ name: "A", y: () => 1 })] })
    const scene = Scene.make(months)
    assert.deepStrictEqual([Date.UTC(2026, 0, 31, 23), Date.UTC(2026, 2, 30), Date.UTC(2026, 5)].map((at) => Scene.rowFor(scene, at)), [0, 2, undefined])
    const moments = Scene.make(Chart.make([0, 1, 2, 3], { x: Chart.time((i) => Date.UTC(2026, 0, 1, i)), marks: [Chart.line({ name: "A", y: () => 1 })] }))
    assert.deepStrictEqual([1.4, 1.6, 4.4, 5].map((at) => Scene.rowFor(moments, Date.UTC(2026, 0, 1) + at * hour)), [1, 2, 3, undefined])
  })
})
