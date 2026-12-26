// What an eye makes of colours: whether one can be seen on another, and whether two can be told apart. Only `Theme` and `Svg` have this.

/** Red, green and blue, from 0 to 1. */
export type Rgb = readonly [red: number, green: number, blue: number]
type Three = Rgb

const linear = (part: number): number => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)
const curved = (part: number): number => (part <= 0.0031308 ? part * 12.92 : 1.055 * part ** (1 / 2.4) - 0.055)
const within = (value: number, low = 0, high = 1): number => Math.max(low, Math.min(high, value))
type Rows = readonly [Three, Three, Three]
// Written out, since a theme from one colour asks for this some ten thousand times.
const times = ([one, two, three]: Rows, [a, b, c]: Three): Three => [
  one[0] * a + one[1] * b + one[2] * c,
  two[0] * a + two[1] * b + two[2] * c,
  three[0] * a + three[1] * b + three[2] * c
]

// OKLab, by Björn Ottosson: a room where the distance between two colours is how much they differ to an eye.
const toCones: Rows = [[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]]
const toLab: Rows = [[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]]
const fromLab: Rows = [[1, 0.3963377774, 0.2158037573], [1, -0.1055613458, -0.0638541728], [1, -0.0894841775, -1.291485548]]
const fromCones: Rows = [[4.0767416621, -3.3077115913, 0.2309699292], [-1.2684380046, 2.6097574011, -0.3413193965], [-0.0041960863, -0.7034186147, 1.7076147010]]

const labOf = (line: Three): Three => times(toLab, times(toCones, line).map(Math.cbrt) as unknown as Three)
const lineOf = (lab: Three): Three => times(fromCones, times(fromLab, lab).map((each) => each ** 3) as unknown as Three)

/** A colour by its lightness from 0 to 1, how strong it is, and its hue in degrees. One that a screen does not have is made less strong. */
const ofLch = (lightness: number, chroma: number, hue: number): Rgb => {
  const at = (strong: number) => lineOf([lightness, strong * Math.cos((hue * Math.PI) / 180), strong * Math.sin((hue * Math.PI) / 180)])
  const isThere = (line: Three) => line.every((part) => part >= -0.0005 && part <= 1.0005)
  let [low, high] = [0, chroma]
  if (!isThere(at(chroma))) {
    for (let i = 0; i < 12; i++) {
      const middle = (low + high) / 2
      if (isThere(at(middle))) low = middle
      else high = middle
    }
    high = low
  }
  return at(high).map((part) => curved(within(part))) as unknown as Rgb
}

const lchOf = (rgb: Rgb): Three => {
  const [lightness, a, b] = labOf(rgb.map(linear) as unknown as Three)
  return [lightness, Math.hypot(a, b), (Math.atan2(b, a) * 180) / Math.PI]
}

/** A number of CSS: `40%` of `whole`, or as it stands. */
const numberOf = (text: string, whole: number): number => (text.endsWith("%") ? (parseFloat(text) / 100) * whole : parseFloat(text))

/** Reads a colour that is written in numbers: hex, `rgb`, `hsl`, `oklch` or `oklab`. A name or a variable is none. */
export const read = (text: string): Rgb | undefined => {
  const color = text.trim().toLowerCase()
  const hex = /^#([0-9a-f]{3,8})$/.exec(color)?.[1]
  if (hex !== undefined) {
    if (hex.length === 5 || hex.length === 7) return undefined
    const each = hex.length < 6 ? 1 : 2
    return [0, 1, 2].map((i) => parseInt(hex.slice(i * each, (i + 1) * each).repeat(3 - each), 16) / 255) as unknown as Rgb
  }
  const [, kind, inside] = /^(rgb|hsl|oklch|oklab)a?\(([^()]+)\)$/.exec(color) ?? []
  const parts = inside?.split("/")[0]!.trim().split(/[\s,]+/) ?? []
  if (parts.length < 3) return undefined
  const [one, two, three] = parts as [string, string, string]
  const found: Three = kind === "rgb"
    ? [one, two, three].map((part) => within(numberOf(part, 255) / 255)) as unknown as Rgb
    : kind === "hsl"
    ? ofHsl(parseFloat(one), within(numberOf(two, 1) / (two.endsWith("%") ? 1 : 100)), within(numberOf(three, 1) / (three.endsWith("%") ? 1 : 100)))
    : kind === "oklch"
    ? ofLch(within(numberOf(one, 1)), numberOf(two, 0.4), parseFloat(three))
    : ofLch(within(numberOf(one, 1)), Math.hypot(numberOf(two, 0.4), numberOf(three, 0.4)), (Math.atan2(numberOf(three, 0.4), numberOf(two, 0.4)) * 180) / Math.PI)
  return found.every(Number.isFinite) ? found : undefined
}

/** How much a colour covers, from 0 to 1. */
const coverOf = (text: string): number => {
  const color = text.trim().toLowerCase()
  if (/^#([0-9a-f]{4}|[0-9a-f]{8})$/.test(color)) return parseInt(color.length === 5 ? color.slice(4).repeat(2) : color.slice(7), 16) / 255
  const last = /(?:\/|^(?:rgb|hsl)a?\([^,/]+,[^,/]+,[^,/]+,)\s*([\d.]+%?)\s*\)$/.exec(color)?.[1]
  return last === undefined ? 1 : within(numberOf(last, 1))
}

/** What is seen of a colour on a ground, also when it lets some of it through. */
export const readOn = (text: string, ground: Rgb): Rgb | undefined => {
  const [rgb, cover] = [read(text), coverOf(text)]
  return rgb === undefined || cover === 1 ? rgb : over(rgb, cover, ground)
}

const ofHsl = (hue: number, saturation: number, lightness: number): Rgb =>
  [0, 8, 4].map((n) => {
    const k = (((n + hue / 30) % 12) + 12) % 12
    return lightness - saturation * Math.min(lightness, 1 - lightness) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }) as unknown as Rgb

export const hexOf = (rgb: Rgb): string => `#${rgb.map((part) => Math.round(within(part) * 255).toString(16).padStart(2, "0")).join("")}`

const lightOf = (rgb: Rgb): number => {
  const [red, green, blue] = rgb.map(linear) as unknown as Three
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

/** How well one colour is seen on another, from 1 to 21, as WCAG has it. */
export const contrast = (one: Rgb, other: Rgb): number => {
  const [a, b] = [lightOf(one), lightOf(other)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** What is seen of a colour that lets some of its ground through. */
export const over = (top: Rgb, opacity: number, ground: Rgb): Rgb => top.map((part, i) => part * opacity + ground[i]! * (1 - opacity)) as unknown as Rgb

// Usual sight, and what an eye without red and one without green has, by Machado and others, 2009.
const sights: ReadonlyArray<Rows> = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]]
]

/** Where a colour stands for each sight. To compare very many, work this out once for each. */
export const placesOf = (rgb: Rgb): ReadonlyArray<Three> => {
  const line = rgb.map(linear) as unknown as Three
  return sights.map((sight) => labOf(times(sight, line).map((part) => within(part)) as unknown as Three))
}

/** How much two colours differ, for the sight that tells them apart the least. Under 2 nobody can, and at 10 everybody. */
export const apart = (one: ReadonlyArray<Three>, other: ReadonlyArray<Three>): number =>
  100 * Math.sqrt(Math.min(...one.map(([l, a, b], i) => (l - other[i]![0]) ** 2 + (a - other[i]![1]) ** 2 + (b - other[i]![2]) ** 2)))

/** The same hue, only as much lighter or darker as it has to be to be seen. The colour itself when it can be seen already. */
export const seen = (rgb: Rgb, ground: Rgb, least: number): Rgb => {
  // As text it has whole steps, so what is counted is the colour that is written.
  const isSeen = (each: Rgb) => contrast(read(hexOf(each))!, ground) >= least
  if (isSeen(rgb)) return rgb
  const [lightness, chroma, hue] = lchOf(rgb)
  // Away from where it is, a colour is not seen up to some lightness, and seen from there on.
  const nearest = [0, 1].flatMap((end) => {
    let [near, far] = [lightness, end]
    if (!isSeen(ofLch(far, chroma, hue))) return []
    for (let i = 0; i < 10; i++) {
      const middle = (near + far) / 2
      if (isSeen(ofLch(middle, chroma, hue))) far = middle
      else near = middle
    }
    return [far]
  }).sort((one, other) => Math.abs(one - lightness) - Math.abs(other - lightness))[0]
  // On a ground that is neither light nor dark, only black or white can be seen, or nothing.
  return nearest === undefined ? (contrast([0, 0, 0], ground) > contrast([1, 1, 1], ground) ? [0, 0, 0] : [1, 1, 1]) : ofLch(nearest, chroma, hue)
}

/** Colours of every hue, to choose from. A fine one has five times as many, for a colour that few others go with. */
export const wheel = (isFine = false): ReadonlyArray<Rgb> =>
  (isFine ? [0.6, 0.45, 0.75, 0.52, 0.68] : [0.6, 0.45, 0.75]).flatMap((lightness) =>
    (isFine ? [0.16, 0.09] : [0.16]).flatMap((chroma) => Array.from({ length: isFine ? 36 : 24 }, (_, i) => ofLch(lightness, chroma, i * (isFine ? 10 : 15)))))

/** The same hue in other strengths of light, the nearest first. */
export const shades = (rgb: Rgb): ReadonlyArray<Rgb> => {
  const [lightness, chroma, hue] = lchOf(rgb)
  return [0, 0.05, -0.05, 0.1, -0.1, 0.15, -0.15, 0.2, -0.2, 0.25, -0.25, 0.3, -0.3].flatMap((by) =>
    lightness + by < 0.2 || lightness + by > 0.95 ? [] : [by === 0 ? rgb : ofLch(lightness + by, chroma, hue)])
}
