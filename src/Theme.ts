/**
 * One look for every chart, with types. It gives a page its CSS, gives an image the same colours, and says what is hard to see.
 *
 * ```ts
 * // One colour is enough. The others are chosen so that neighbours can be told apart, in light and in dark.
 * export const brand = Theme.make({ colors: ["#5b21b6"], radius: 0 })
 * ```
 *
 * `Theme.css(brand)` is text for a style sheet. Write it to a file when you build, and a page carries nothing for it but the variables.
 * `Theme.variables(brand)` is for one element: `h.main.style(Theme.variables(brand))`. Where a security policy refuses styles, that needs
 * Effect 4.2.2, and `Theme.css(brand, ".reports")` works with every version. `Svg.chart(chart, { title, theme: brand })` is an
 * image with the same look. Whoever would rather write CSS sets the same variables by hand: `charts.css` lists them.
 */
import * as Schema from "effect/Schema"
import type { Rgb } from "./internal/palette.ts"
import { apart, contrast, hexOf, over, placesOf, read, readOn, seen, shades, wheel } from "./internal/palette.ts"
import { besideMeanings, darkMeanings, darkTones, lightMeanings, lightTones } from "./internal/style.ts"

const functions = /\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark|var|calc|min|max|clamp)\(/gi

/**
 * Whether a text is one value of CSS and nothing more. What ends a declaration, or opens something that it does not close, would let a theme
 * from outside write CSS of its own, and `url` would let it load something.
 */
const isValue = (text: string): boolean => {
  if (text.trim() === "" || text.length > 200 || /[;{}<>\\@"'\n]|\/\*/.test(text)) return false
  let open = 0
  for (const each of text.replace(functions, "\0")) {
    if (each === "(") return false
    if (each === "\0") open++
    else if (each === ")" && --open < 0) return false
  }
  return open === 0
}

const Value = Schema.String.check(Schema.makeFilter((text) => isValue(text) || "Expected one value of CSS, such as #5b21b6, 1rem or oklch(0.45 0.2 290). It cannot load something or have ; { } in it"))

/** A colour of CSS, or one for a light page and one for a dark one. */
export const Color = Schema.Union([Value, Schema.Struct({ light: Value, dark: Value })])
export type Color = typeof Color.Type

const Length = Schema.Union([Schema.Finite, Value])
const Part = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }))

/** What a theme can say. What it does not say stays as it is in `charts.css`. A number for a length is in pixels. */
export const Theme = Schema.Struct({
  /** The colours of the marks, in order. Up to eight. */
  colors: Schema.optionalKey(Schema.Array(Color).check(Schema.isMaxLength(8))),
  /** The colours that mean something: `color: "critical"`, `"warning"` and `"good"`. */
  critical: Schema.optionalKey(Color),
  warning: Schema.optionalKey(Color),
  good: Schema.optionalKey(Color),
  /** What the chart stands on, and the box of what is read. */
  surface: Schema.optionalKey(Color),
  /** The words that are read first. */
  ink: Schema.optionalKey(Color),
  /** The words of the scales, and the names. */
  quiet: Schema.optionalKey(Color),
  /** The lines of the scale. */
  grid: Schema.optionalKey(Color),
  /** The ring around what the keys are at. */
  focus: Schema.optionalKey(Color),
  /** How large the words are. */
  text: Schema.optionalKey(Length),
  /** How thick a line is, in pixels. */
  stroke: Schema.optionalKey(Schema.Finite),
  /** How strong the colour under a line is, from 0 to 1. */
  area: Schema.optionalKey(Part),
  /** How round the box of what is read is. */
  radius: Schema.optionalKey(Length),
  /** The edge and the shadow of that box, as the `box-shadow` of CSS. `none` for neither. */
  shadow: Schema.optionalKey(Value),
  /** How high the plot is. */
  height: Schema.optionalKey(Length),
  /** The least room for the words of the y scale, so that charts under each other line up. */
  gutter: Schema.optionalKey(Length)
})
export type Theme = typeof Theme.Type

/** Reads a theme that comes from outside, such as the settings of a customer. A name that no theme has is an error. */
export const decode = Schema.decodeUnknownEffect(Theme, { errors: "all", onExcessProperty: "error" })

/** The colours that a chart has when nobody says another. */
export const standard = {
  colors: lightTones.map((light, i) => ({ light, dark: darkTones[i]! })),
  critical: { light: lightMeanings.critical, dark: darkMeanings.critical },
  warning: { light: lightMeanings.warning, dark: darkMeanings.warning },
  good: { light: lightMeanings.good, dark: darkMeanings.good },
  surface: { light: "#ffffff", dark: "#191919" },
  ink: { light: "#191919", dark: "#efefef" },
  quiet: { light: "#666666", dark: "#9c9c9c" },
  grid: { light: "#ececec", dark: "#2b2b2b" }
} satisfies Theme

export type Scheme = "light" | "dark"
const schemes = ["light", "dark"] as const

const inScheme = (color: Color, scheme: Scheme): string => (typeof color === "string" ? color : color[scheme])

const written = (color: Color): string =>
  typeof color === "string" ? color : color.light === color.dark ? color.light : `light-dark(${color.light}, ${color.dark})`

const length = (value: number | string): string => (typeof value === "number" ? `${value}px` : value)

/** The CSS variables of a theme, for the `style` of an element. All charts in it have the look, and those outside do not. */
export const variables = (theme: Theme): Readonly<Record<`--chart-${string}`, string>> => {
  const { colors = [], ...rest } = theme
  const found: Record<`--chart-${string}`, string> = {}
  colors.forEach((color, i) => (found[`--chart-${i + 1}`] = written(color)))
  for (const [name, value] of Object.entries(rest)) {
    if (value === undefined) continue
    found[`--chart-${name}`] = typeof value === "object" ? written(value) : name === "area" ? String(value) : length(value)
  }
  return found
}

/** A theme as a rule for a style sheet. */
export const css = (theme: Theme, selector = ":root"): string =>
  `${selector} {\n${Object.entries(variables(theme)).map(([name, value]) => `  ${name}: ${value};\n`).join("")}}\n`

/** Something in a theme that is hard to see. */
export interface Problem {
  /** The part of the theme, such as `colors[1]`. */
  readonly part: string
  readonly scheme: Scheme
  /** What is wrong, and what would be right. */
  readonly message: string
  /** The nearest colour that can be seen, where that is what is wrong. */
  readonly instead?: string
}

/** What a mark and a word need, by WCAG 2.2. */
const [forMarks, forWords] = [3, 4.5]
/** How far two colours have to be from each other: side by side, and where one of them means something. */
const [sideBySide, besideMeaning] = [10, 7]

const roles = { critical: forMarks, warning: forMarks, good: forMarks, focus: forMarks, ink: forWords, quiet: forWords } as const
const meanings = ["critical", "warning", "good"] as const

/** The pairs of colours that stand beside each other: in order, and in a chart where one mark has a colour that means something. */
const pairs = (many: number): ReadonlyArray<readonly [number, number]> => [
  ...Array.from({ length: Math.max(0, many - 1) }, (_, i) => [i, i + 1] as const),
  ...besideMeanings.slice(1).map((tone, i) => [besideMeanings[i]! - 1, tone - 1] as const)
]

const rounded = (value: number): number => Math.floor(value * 10) / 10

/**
 * Everything in a theme that is hard to see: a mark or a word that is too near to its ground, and two colours that a person cannot tell
 * apart, also with a colour blindness. An empty list is a good theme, so this fits in a test: `expect(Theme.check(brand)).toEqual([])`.
 */
export const check = (theme: Theme): ReadonlyArray<Problem> => {
  const problems: Array<Problem> = []
  const all = { ...standard, ...theme, colors: standard.colors.map((usual, i): Color => theme.colors?.[i] ?? usual) }
  for (const scheme of schemes) {
    const tell = (part: string, message: string, instead?: string) => problems.push({ part, scheme, message, ...(instead !== undefined && { instead }) })
    const reads = (part: string, color: Color, ground: Rgb = [1, 1, 1]): Rgb | undefined => {
      const text = inScheme(color, scheme)
      const rgb = readOn(text, ground)
      if (rgb === undefined) tell(part, `${text} cannot be checked, and an image cannot have it. Write the colour in numbers, such as #5b21b6 or oklch(0.45 0.2 290)`)
      return rgb
    }
    const surface = reads("surface", all.surface)
    if (surface === undefined) continue
    const isSeen = (part: string, color: Color, least: number): Rgb | undefined => {
      const rgb = reads(part, color, surface)
      if (rgb === undefined || contrast(rgb, surface) >= least) return rgb
      const instead = hexOf(seen(rgb, surface, least))
      const kind = least === forWords ? "words need" : "what is drawn needs"
      tell(part, `${inScheme(color, scheme)} has a contrast of ${rounded(contrast(rgb, surface))} on ${inScheme(all.surface, scheme)}, and ${kind} ${least}. ${instead} is the nearest that has it`, instead)
      return rgb
    }
    const colors = all.colors.map((color, i) => isSeen(`colors[${i}]`, color, forMarks))
    const named = Object.fromEntries(Object.entries(roles).map(([name, least]) => {
      const color = all[name as keyof typeof roles]
      return [name, color === undefined ? undefined : isSeen(name, color, least)]
    }))
    const places = colors.map((color) => color && placesOf(color))
    for (const [one, other] of pairs(8)) {
      const [a, b] = [places[one], places[other]]
      if (a === undefined || b === undefined || apart(a, b) >= sideBySide) continue
      tell(`colors[${other}]`, `${inScheme(all.colors[other]!, scheme)} and colors[${one}], ${inScheme(all.colors[one]!, scheme)}, stand beside each other and are hard to tell apart. Give them another order, or make one much lighter`)
    }
    for (const [i, meaning] of meanings.entries()) {
      const color = named[meaning]
      if (color === undefined) continue
      const place = placesOf(color)
      for (const other of meanings.slice(0, i)) {
        const rgb = named[other]
        if (rgb === undefined || apart(placesOf(rgb), place) >= besideMeaning) continue
        tell(meaning, `${inScheme(all[meaning], scheme)} looks like "${other}", ${inScheme(all[other], scheme)}, to some who do not see red or green. Make one of them much lighter`)
      }
      for (const tone of besideMeanings) {
        const a = places[tone - 1]
        if (a === undefined || apart(a, place) >= besideMeaning) continue
        tell(`colors[${tone - 1}]`, `${inScheme(all.colors[tone - 1]!, scheme)} looks like "${meaning}", ${inScheme(all[meaning], scheme)}. Colours 1, 3, 5 and 7 stand beside those, so move it to another place, or give "${meaning}" another colour`)
      }
    }
  }
  return problems
}

type Pair = Readonly<Record<Scheme, Rgb>>

const toColor = ({ dark, light }: Pair): Color => {
  const [one, other] = [hexOf(light), hexOf(dark)]
  return one === other ? one : { light: one, dark: other }
}

const pairOf = (color: Color): Pair | undefined => {
  const [light, dark] = [read(inScheme(color, "light")), read(inScheme(color, "dark"))]
  return light === undefined || dark === undefined ? undefined : { light, dark }
}

type Place = ReturnType<typeof placesOf> | undefined
interface Placed {
  readonly color: Color
  /** Where it stands in light and in dark. Of a colour that is a variable, nothing is known. */
  readonly places: readonly [NonNullable<Place>, NonNullable<Place>] | undefined
}
const placed = (color: Color): Placed => {
  const pair = pairOf(color)
  return { color, places: pair && [placesOf(pair.light), placesOf(pair.dark)] }
}
const far = ({ places: one }: Placed, { places: other }: Placed): number =>
  one === undefined || other === undefined ? Infinity : Math.min(apart(one[0], other[0]), apart(one[1], other[1]))

/**
 * A whole theme from what you have: one colour is enough. What you say is only made lighter or darker where it could not be seen. What you
 * leave out is chosen to fit: colours that can be told apart from yours and from each other, and words and lines for your surface. A colour
 * that is a variable stays as it is, since nobody knows here what it will be. `check` says what is still hard to see.
 */
export const make = (theme: Theme): Theme => {
  const surface = pairOf(theme.surface ?? standard.surface)
  if (surface === undefined) return theme
  const fit = (color: Color, least: number): Color => {
    const pair = pairOf(color)
    if (pair === undefined) return color
    const next = { light: seen(pair.light, surface.light, least), dark: seen(pair.dark, surface.dark, least) }
    // One that can be seen stays as it was written.
    return next.light === pair.light && next.dark === pair.dark ? color : toColor(next)
  }
  const ink = fit(theme.ink ?? standard.ink, forWords)
  const own = (theme.colors ?? []).map((color) => placed(fit(color, forMarks)))
  const named = meaningsFor(theme, own, (color) => fit(color, forMarks))
  const usual = standard.colors.map((color) => placed(fit(color, forMarks)))
  const wide = (isFine: boolean) => wheel(isFine).map((rgb) => placed(fit(hexOf(rgb), forMarks)))
  const lines = pairOf(ink)
  return {
    ...theme,
    colors: (filled(own, usual, wide(false), named) ?? filled(own, usual, wide(true), named) ?? [...own, ...usual.slice(own.length)]).map(({ color }) => color),
    ...Object.fromEntries(meanings.map((name, i) => [name, named[i]!.color])),
    ink,
    quiet: fit(theme.quiet ?? standard.quiet, forWords),
    ...(theme.focus !== undefined && { focus: fit(theme.focus, forMarks) }),
    // The lines of the usual theme are for its own surface.
    ...(theme.surface !== undefined && theme.grid === undefined && lines !== undefined && {
      grid: toColor({ light: over(lines.light, 0.1, surface.light), dark: over(lines.dark, 0.1, surface.dark) })
    })
  }
}

/** The colours that mean something: the ones you say, and else the usual hue, as light or dark as it takes to be none of the others. */
const meaningsFor = (theme: Theme, own: ReadonlyArray<Placed>, fit: (color: Color) => Color): ReadonlyArray<Placed> => {
  const beside = own.filter((_, i) => besideMeanings.includes(i + 1))
  // Light and dark are chosen apart from each other, since nobody sees both at once.
  const [light, dark] = schemes.map((scheme, at) => {
    const choices = meanings.map((name) => {
      const given = theme[name]
      const all = given !== undefined ? [pairOf(fit(given))?.[scheme]] : shades(read(standard[name][scheme])!).map((rgb) => pairOf(fit(hexOf(rgb)))![scheme])
      return all.map((rgb) => ({ rgb, place: rgb && placesOf(rgb) }))
    })
    const isFar = (one: Place, other: Place) => one === undefined || other === undefined || apart(one, other) >= besideMeaning
    const free = choices.map((all) => all.map(({ place }) => beside.every(({ places }) => isFar(place, places?.[at]))))
    // The least that has to change.
    let found: { readonly by: number; readonly which: ReadonlyArray<number> } = { by: Infinity, which: [0, 0, 0] }
    choices[0]!.forEach((one, i) => choices[1]!.forEach((two, j) => {
      if (!free[0]![i] || !free[1]![j] || i + j >= found.by || !isFar(one.place, two.place)) return
      choices[2]!.forEach((three, k) => {
        if (free[2]![k] && i + j + k < found.by && isFar(one.place, three.place) && isFar(two.place, three.place)) found = { by: i + j + k, which: [i, j, k] }
      })
    }))
    return found.which.map((which, i) => choices[i]![which]!.rgb)
  }) as unknown as readonly [ReadonlyArray<Rgb | undefined>, ReadonlyArray<Rgb | undefined>]
  return meanings.map((name, i) => {
    const given = theme[name]
    return placed(given !== undefined ? fit(given) : toColor({ light: light[i]!, dark: dark[i]! }))
  })
}

/** Fills the colours up to eight: with the usual ones in their own order where those fit, and else with ones that do, when there are any. */
const filled = (own: ReadonlyArray<Placed>, usual: ReadonlyArray<Placed>, wide: ReadonlyArray<Placed>, named: ReadonlyArray<Placed>): ReadonlyArray<Placed> | undefined => {
  if (own.length >= 8) return own
  const all = [...own, ...usual, ...wide]
  // The search asks about the same two very often, so how far they are from each other is worked out before it.
  const apartFrom = all.map((one) => Float64Array.from(all, (other) => far(one, other)))
  const nearest = all.map((one) => Math.min(...named.map((other) => far(one, other))))
  const isBeside = new Set(pairs(8).map(([a, b]) => Math.min(a, b) * 8 + Math.max(a, b)))
  /** Whether a colour can come after the ones that are chosen, given by where they stand in `all`. */
  const isFree = (each: number, chosen: ReadonlyArray<number>, least: number): boolean => {
    const at = chosen.length
    if (besideMeanings.includes(at + 1) && nearest[each]! < besideMeaning) return false
    for (let i = 0; i < at; i++) if (apartFrom[each]![chosen[i]!]! < (isBeside.has(i * 8 + at) ? sideBySide : least)) return false
    return true
  }
  const start = own.map((_, i) => i)
  // The usual ones are known to go together.
  const rest = usual.map((_, i) => own.length + i).slice(own.length)
  const isUsual = rest.every((each, i) => isFree(each, [...start, ...rest.slice(0, i)], 0) && start.every((other) => apartFrom[each]![other]! >= besideMeaning))
  let found: ReadonlyArray<number> | undefined = isUsual ? [...start, ...rest] : undefined
  // All of them as far from each other as they can be, and not only from their neighbours.
  for (const least of [9, 7, 5, 3, 1]) {
    let tries = 0
    const next = (chosen: ReadonlyArray<number>): ReadonlyArray<number> | undefined => {
      if (chosen.length === 8) return chosen
      for (let each = own.length; each < all.length && tries++ < 3000; each++) {
        const whole = nearest[each]! >= 2 && isFree(each, chosen, least) ? next([...chosen, each]) : undefined
        if (whole !== undefined) return whole
      }
      return undefined
    }
    found ??= next(start)
  }
  return found?.map((each) => all[each]!)
}
