import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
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

describe("the ticks of time", () => {
  it("are starts of months, also after a month of 28 days", () => {
    assert.deepStrictEqual(Scale.timeTicks(utc(2026, 0, 15), utc(2026, 5, 2), 5).map(({ at }) => at), [1, 2, 3, 4, 5].map((month) => utc(2026, month)))
  })

  it("are Mondays when they are weeks", () => {
    const ticks = Scale.timeTicks(utc(2026, 11, 1), utc(2027, 0, 20), 7).map(({ at }) => at)
    assert.isTrue(ticks.length > 4 && ticks.every((at) => new Date(at).getUTCDay() === 1))
  })

  it("are few from a second to a thousand years", () => {
    for (let wide = 1000; wide < 3e13; wide *= 1.7) {
      const { length } = Scale.timeTicks(utc(2026, 3, 11), utc(2026, 3, 11) + wide, 6)
      assert.isTrue(length >= 2 && length <= 13, `${length} ticks for ${wide} ms`)
    }
  })

  it("say only what is new, and always which year it is", () => {
    const texts = (...months: ReadonlyArray<number>) => Scale.timeTexts(months.map((month) => utc(2026, month)), "en")
    assert.deepStrictEqual(texts(1, 2, 3), ["Feb 2026", "Mar", "Apr"])
    assert.deepStrictEqual(texts(10, 11, 12, 13), ["Nov", "Dec", "2027", "Feb"])
    assert.deepStrictEqual(Scale.timeTexts([utc(2026, 1, 3, 23), utc(2026, 1, 4), utc(2026, 1, 4, 1)], "en"), ["Feb 3, 11:00 PM", "Feb 4", "1:00 AM"])
    assert.deepStrictEqual(Scale.timeTexts([utc(2026, 1, 3, 23), utc(2026, 1, 4), utc(2026, 1, 4, 1)], "sv-SE"), ["3 feb. 23:00", "4 feb.", "01:00"])
  })
})

describe("a time in full", () => {
  it("is as fine as the data and no finer", () => {
    assert.strictEqual(Scale.finestOf(Float64Array.of(utc(2026, 0), utc(2027, 0))), "year")
    assert.strictEqual(Scale.finestOf(Float64Array.of(utc(2026, 0), utc(2026, 1))), "month")
    assert.strictEqual(Scale.finestOf(Float64Array.of(utc(2026, 0), utc(2026, 1, 2))), "day")
    assert.strictEqual(Scale.finestOf(Float64Array.of(utc(2026, 1, 2), utc(2026, 1, 2, 3, 5))), "minute")
    assert.strictEqual(Scale.timeText(utc(2026, 1), "sv-SE", "month"), "februari 2026")
  })
})
