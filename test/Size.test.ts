import { assert, describe, it } from "@effect/vitest"
import { limits, sizeOf } from "../bench/size.mjs"

describe("what an app carries, in KiB with gzip", () => {
  // It is the same on every computer, so a limit that is passed is a mistake and no bad luck.
  for (const [what, names, most] of limits) {
    it(`${what}, at most ${most}`, async () => {
      const size = await sizeOf(names)
      assert.isAtMost(size, most, what)
      // Something is there. A name that nobody exports would weigh nothing.
      assert.isAbove(size, 15, what)
    })
  }
})
