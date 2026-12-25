// How each part of a chart looks, in one place for a page and for an image. It goes into the elements as attributes, which any style
// sheet can change, so a chart can also be read where nobody has written one.
import type { Series } from "../Chart.ts"

/** The colours of the marks, in order, on white and on black. The style sheet has the same. */
export const lightTones = ["#257de0", "#de5a1c", "#009a7d", "#b27a00", "#dd5c92", "#008a17", "#6a4ce2", "#e23d3e"] as const
export const darkTones = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"] as const

/** Colours that mean something, and which of the eight each is unless the theme says another. */
const meanings: Readonly<Record<string, number>> = { critical: 8, warning: 4, good: 6 }

export const toneOf = (color: string | undefined): number | undefined => (color === undefined ? undefined : meanings[color])

/**
 * The colours that marks get by themselves beside one that means something. The others are too near to those: nobody can tell the second
 * colour from "critical", and with a colour blindness that is common not from "warning" either. In this order, neighbours are far apart.
 */
const besideMeanings = [1, 3, 7, 5]

/** Which colour each mark has by itself, from 1 to 8, and how many times all of them were used before it. */
export const tonesFor = (colors: ReadonlyArray<string | undefined>): ReadonlyArray<{ readonly tone: number; readonly round: number }> => {
  if (colors.every((color) => toneOf(color) === undefined)) return colors.map((_, i) => ({ tone: (i % 8) + 1, round: Math.floor(i / 8) }))
  let own = 0
  return colors.map((color) => {
    const at = color === undefined ? own++ : 0
    return { tone: besideMeanings[at % besideMeanings.length]!, round: Math.floor(at / besideMeanings.length) }
  })
}

/** A colour of the theme, or the one that was given. `color` is for a page with no style sheet: the sheet knows `data-tone`. */
export const colored = (color: string | undefined, tone?: number, round = 0) => {
  const found = tone ?? toneOf(color)
  return color !== undefined && toneOf(color) === undefined
    ? { color }
    : found === undefined
    ? {}
    : { color: lightTones[found - 1], "data-tone": color ?? String(tone), "data-round": round === 0 ? undefined : String(Math.min(round, 3)) }
}

/** The dashes of a line: an estimate, a comparison, or a colour that is used again. */
export const dashOf = ({ dash, round }: Series, isEstimate: boolean): string | undefined =>
  isEstimate ? "1 5" : dash ? "7 4" : [undefined, "12 3", "3 3", "12 3 3 3"][Math.min(round, 3)]

/** The same in a small sample, where there is room for two of them. */
export const sampleDashOf = ({ dash, round }: Series, isEstimate: boolean): string | undefined =>
  isEstimate ? "1 5" : dash ? "4 4" : [undefined, "8 3", "3 3", "6 3 1 3"][Math.min(round, 3)]

export const thicknessOf = ({ kind, width }: Series, isDense: boolean): number => width ?? (kind === "band" ? 1 : isDense ? 1.5 : 2)

/** How much of its colour a field has. An estimated bar is nearly empty, with an edge that can be seen as well as a settled one. */
export const strengthOf = ({ kind, round, stack }: Series, isEstimate: boolean): number =>
  kind === "bar" ? (isEstimate ? 0.2 : round > 0 ? 0.6 : 1) : kind === "band" ? 0.2 : (stack === undefined ? 0.12 : 0.35) * (isEstimate ? 0.45 : 1)

/** Whether a bar is so faint that it needs an edge in its full colour, or nobody could see how high it is. */
export const hasEdge = (series: Series, isEstimate: boolean): boolean => series.kind === "bar" && strengthOf(series, isEstimate) < 1

/** The same in a small sample. A part of a stack is faint only because the ones under it can be seen through it. */
export const sampleStrengthOf = (series: Series, isEstimate: boolean): number =>
  series.kind === "bar" || series.kind === "band" ? strengthOf(series, isEstimate) : isEstimate ? 0.2 : 1

/** The size of a dot. Of very many, smaller ones show more. */
export const dotOf = (isEstimate: boolean, isDense: boolean) => ({ width: isEstimate || isDense ? 3.5 : 6, opacity: 0.9 })

export const hatchingOpacity = 0.72
