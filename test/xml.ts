import { assert } from "@effect/vitest"

/** Fails unless a text is one well-formed XML element, as far as an SVG needs. */
export const assertXml = (text: string) => {
  const open: Array<string> = []
  let at = 0
  for (const found of text.matchAll(/<(\/?)([a-zA-Z]+)((?: [a-zA-Z:-]+="[^"<&]*(?:&(?:amp|lt|gt|quot);[^"<&]*)*")*)(\/?)>/g)) {
    assert.match(text.slice(at, found.index), /^([^<&>]|&(amp|lt|gt|quot);)*$/)
    at = found.index + found[0].length
    const names = [...found[3]!.matchAll(/ ([a-zA-Z:-]+)="/g)].map((each) => each[1])
    assert.strictEqual(new Set(names).size, names.length, `an attribute comes twice in ${found[0].slice(0, 200)}`)
    if (found[1] === "/") assert.strictEqual(open.pop(), found[2])
    else if (found[4] === "") open.push(found[2]!)
    if (open.length === 0) break
  }
  assert.deepStrictEqual([open.length, at], [0, text.length], `it stops at ${text.slice(at, at + 200)}`)
}
