import { assert, it } from "@effect/vitest"
import { readFileSync } from "node:fs"

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8")

// `npm run check` compiles the examples, so what the README shows compiles too.
it("the README shows the examples as they are", () => {
  for (const file of ["examples/finished.ts", "examples/own-look.ts", "examples/from-json.ts"]) assert.include(read("README.md"), read(file))
})
