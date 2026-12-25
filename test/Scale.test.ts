import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { Chart, Scene } from "../src/index.ts"
import * as Scale from "../src/Scale.ts"

const Number_ = Schema.Int.check(Schema.isBetween({ minimum: -1e9, maximum: 1e9 }))
const utc = (...parts: [number, number, number?, number?, number?]) => Date.UTC(...parts)

describe("the ticks of numbers", () => {
  it.prop("are few, go up, and stand on both ends of a round scale", [Number_, Number_, Schema.Literals([1, 10, 1000, 1e6])], ([one, other, part]) => {
    if (one === other) return
    const [from, to] = [Math.min(one, other) / part, Math.max(one, other) / part]
    const step = Scale.stepOf(from, to, 5)
    const [low, high] = Scale.nice(from, to, step)
    const ticks = Scale.ticks(low, high, 5, step)
    assert.isTrue(low <= from + step * 1e-6 && high >= to - step * 1e-6)
    assert.isTrue(ticks.length >= 2 && ticks.length <= 10, `${ticks.length} ticks`)
    assert.closeTo(ticks[0]!, low, step * 1e-6)
    assert.closeTo(ticks[ticks.length - 1]!, high, step * 1e-6)
  })

  it("leave a round number where it is, also when it is very large and the step is small", () => {
    assert.closeTo(Scale.nice(-99999997.8, -99999997, 0.2)[0], -99999997.8, 1e-6)
  })

  it("have no trace of how a computer counts", () => {
    assert.deepStrictEqual(Scale.ticks(0, 0.6, 6), [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6])
    assert.isFalse(Object.is(Scale.ticks(-1, 1, 2)[1], -0))
  })

  it("are written in one style, and never as the same words twice", () => {
    assert.deepStrictEqual(Scale.numberTexts([0, 2000, 4000], "en"), ["0", "2,000", "4,000"])
    assert.deepStrictEqual(Scale.numberTexts([0, 10_000, 20_000], "en"), ["0", "10K", "20K"])
    assert.deepStrictEqual(Scale.numberTexts([1_000_000, 1_050_000, 1_100_000], "en"), ["1M", "1.05M", "1.1M"])
    assert.deepStrictEqual(Scale.numberTexts([0.001, 0.002], "en"), ["0.001", "0.002"])
  })
})

/** The ticks that a chart of some width has. */
const ticksOf = (from: number, to: number, width: number, locale = "en") =>
  Scene.make(Chart.make([from, to], { x: Chart.time((at) => at), locale, marks: [] }), { width, height: 200 }).xTicks
const textsOf = (ticks: ReturnType<typeof ticksOf>) => ticks.map(({ text, under }) => (under === "" ? text : `${text} / ${under}`))

describe("the numbers of a language", () => {
  it("are what they say, also where people do not count in thousands", () => {
    assert.deepStrictEqual(Scale.numberTexts([0, 5000, 10_000, 15_000], "ja"), ["0", "5000", "1万", "1.5万"])
    assert.deepStrictEqual(Scale.numberTexts([100_000, 150_000], "en-IN"), ["1L", "1.5L"])
    assert.deepStrictEqual(Scale.numberTexts([1_001_000, 1_002_000], "en"), ["1.001M", "1.002M"])
  })
})

describe("the ticks of time", () => {
  it("are starts of months, also after a month of 28 days", () => {
    assert.deepStrictEqual(ticksOf(utc(2026, 0, 15), utc(2026, 5, 2), 400).map(({ value }) => value), [1, 2, 3, 4, 5].map((month) => utc(2026, month)))
  })

  it("are Mondays when they are weeks", () => {
    const ticks = ticksOf(utc(2026, 11, 1), utc(2027, 0, 20), 560).map(({ value }) => value)
    assert.isTrue(ticks.length > 4 && ticks.every((at) => new Date(at).getUTCDay() === 1))
  })

  it("are at least two, and have room, from a second to a thousand years", () => {
    for (const width of [320, 390, 900]) {
      for (let wide = 1000; wide < 3e13; wide *= 1.7) {
        const ticks = ticksOf(utc(2026, 3, 11, 7, 13), utc(2026, 3, 11, 7, 13) + wide, width)
        assert.isTrue(ticks.length >= 2 && ticks.length <= Math.max(2, width / 60), `${ticks.length} ticks for ${wide} ms in ${width}`)
      }
    }
  })

  it("say the day under the hour, and the year under the month, where it changes", () => {
    assert.deepStrictEqual(textsOf(ticksOf(utc(2026, 10), utc(2027, 1), 300)), ["Nov / 2026", "Dec", "Jan / 2027", "Feb"])
    assert.deepStrictEqual(textsOf(ticksOf(utc(2026, 1, 3, 22), utc(2026, 1, 4, 2), 340)), ["10 PM / Feb 3", "11 PM", "12 AM / Feb 4", "1 AM", "2 AM"])
    assert.deepStrictEqual(textsOf(ticksOf(utc(2026, 1, 3, 22), utc(2026, 1, 4, 2), 340, "sv-SE")), ["22:00 / 3 feb.", "23:00", "00:00 / 4 feb.", "01:00", "02:00"])
    assert.deepStrictEqual(textsOf(ticksOf(utc(2020, 0), utc(2024, 0), 400)), ["2020", "2021", "2022", "2023", "2024"])
  })

  it("stand under their words, but for the ones at an edge", () => {
    const ticks = ticksOf(utc(2026, 0), utc(2027, 0), 700)
    ticks.slice(1, -1).forEach(({ middle, place }) => assert.strictEqual(middle, place))
    assert.isTrue(ticks[0]!.place === 0 && ticks[0]!.middle > 0 && ticks[0]!.middle < 4)
  })
})

describe("a time in full", () => {
  it("is as fine as the data and no finer", () => {
    const unit = (...all: ReadonlyArray<number>) => Scale.unitFor(Float64Array.from(all), all[1]! - all[0]!, undefined)
    assert.deepStrictEqual([unit(utc(2026, 0), utc(2027, 0)), unit(utc(2026, 0), utc(2026, 1)), unit(utc(2026, 0), utc(2026, 1, 2)), unit(utc(2026, 1, 2), utc(2026, 1, 2, 3, 5))], ["year", "month", "day", "minute"])
    assert.strictEqual(Scale.timeText("sv-SE", "month", true)(utc(2026, 1)), "februari 2026")
  })

  it("is no finer than how often a row comes", () => {
    const odd = utc(2026, 1, 2, 3, 5) + 10_993
    const unit = (step: number, every?: Scale.Every) => Scale.unitFor(Float64Array.of(odd, odd + step), step, every)
    assert.deepStrictEqual([unit(20), unit(5000), unit(60_000), unit(86_400_000), unit(86_400_000, "day"), unit(3_600_000, "hour")], ["ms", "second", "minute", "minute", "day", "minute"])
  })

  it("says that it is in UTC when it shows a clock", () => {
    assert.strictEqual(Scale.timeText("en-GB", "minute", true)(utc(2026, 1, 2, 3, 5)), "2 Feb 2026, 03:05 UTC")
    assert.strictEqual(Scale.timeText("en-GB", "minute", false)(utc(2026, 1, 2, 3, 5)), "2 Feb 2026, 03:05")
  })
})
