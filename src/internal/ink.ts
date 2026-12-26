// Writes the letters of a path. A path of a busy line has ten thousand numbers, and to make a text of each and join them takes five times as
// long as to write their digits one after the other. There is one ink for all paths, so a path is taken before the next one begins.

let bytes = new Uint8Array(1 << 14)
let length = 0
const reader = new TextDecoder()

/** Writes a number with one decimal, and says where it ended. A tenth of a pixel is as fine as anyone can see. */
const digits = (page: Uint8Array, from: number, value: number): number => {
  let at = from
  let tenths = Math.round(value * 10)
  if (tenths < 0) {
    page[at++] = 45
    tenths = -tenths
  }
  if (tenths > 999_999) {
    for (const each of String(tenths / 10)) page[at++] = each.charCodeAt(0)
    return at
  }
  const whole = (tenths / 10) | 0
  if (whole > 9999) page[at++] = 48 + ((whole / 10_000) | 0)
  if (whole > 999) page[at++] = 48 + (((whole / 1000) | 0) % 10)
  if (whole > 99) page[at++] = 48 + (((whole / 100) | 0) % 10)
  if (whole > 9) page[at++] = 48 + (((whole / 10) | 0) % 10)
  page[at++] = 48 + (whole % 10)
  const tenth = tenths - whole * 10
  if (tenth > 0) {
    page[at++] = 46
    page[at++] = 48 + tenth
  }
  return at
}

const M = 77
const L = 76

/** A letter and a place, such as `L12.5 30`. */
const place = (letter: number, x: number, y: number): void => {
  if (length + 64 > bytes.length) {
    const more = new Uint8Array(bytes.length * 2)
    more.set(bytes)
    bytes = more
  }
  // Names of its own: one that a module shares is read again for each letter.
  const page = bytes
  page[length] = letter
  const end = digits(page, length + 1, x)
  page[end] = 32
  length = digits(page, end + 1, y)
}

export const move = (x: number, y: number): void => place(M, x, y)
export const lineTo = (x: number, y: number): void => place(L, x, y)
/** The next place of a curve, after its letter. Not called `then`: a module that has one looks like a promise, and whoever awaits its import waits for ever: ` 12.5 30`. */
export const andTo = (x: number, y: number): void => place(32, x, y)
export const curveTo = (x: number, y: number): void => place(67, x, y)

/** `H` or `V`, and how far. */
const along = (letter: number, to: number): void => {
  place(letter, to, 0)
  // `place` writes two numbers, and this has one.
  length -= 2
}
export const across = (to: number): void => along(72, to)
export const upTo = (to: number): void => along(86, to)
/** From where the pen is, to the side. */
export const aside = (by: number): void => along(104, by)
/** Back to the start. */
export const close = (): void => void (bytes[length++] = 90)

/** What was written, and an empty page. */
export const take = (): string => {
  const text = length === 0 ? "" : reader.decode(bytes.subarray(0, length))
  length = 0
  return text
}
