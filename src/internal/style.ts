// How each part of a chart looks, in one place for a page and for an image. It goes into the elements as attributes, which any style
// sheet can change, so a chart can also be read where nobody has written one.
import type { Series } from "../Chart.ts"

/** The colours of the marks, in order, on white and on black. The style sheet has the same. */
export const lightTones = ["#297ae3", "#e76a38", "#17a188", "#c08406", "#dd5d95", "#2a9040", "#745dd6", "#e04c4f"] as const
export const darkTones = ["#458fee", "#ea7545", "#2aac92", "#d79928", "#e1619e", "#4ca538", "#9a8bee", "#e96768"] as const

/**
 * The colours that mean something, on white and on black. A person who does not see red or green tells them apart by how light they are, so
 * they are not three of the eight.
 */
export const lightMeanings = { critical: "#cf2845", warning: "#c37900", good: "#1e7100" } as const
export const darkMeanings = { critical: "#f56b76", warning: "#dfa700", good: "#3e9727" } as const
export type Meaning = keyof typeof lightMeanings

export const isMeaning = (color: string | undefined): color is Meaning => color !== undefined && Object.hasOwn(lightMeanings, color)

/**
 * The colours that marks get by themselves beside one that means something. The others are too near to those: nobody can tell the second
 * colour from "critical", and with a colour blindness that is common not from "warning" either. In this order, neighbours are far apart.
 */
export const besideMeanings = [1, 3, 7, 5]

/** Which colour each mark has by itself, from 1 to 8, and how many times all of them were used before it. */
export const tonesFor = (colors: ReadonlyArray<string | undefined>, isBeside = false): ReadonlyArray<{ readonly tone: number; readonly round: number }> => {
  if (!isBeside && !colors.some(isMeaning)) return colors.map((_, i) => ({ tone: (i % 8) + 1, round: Math.floor(i / 8) }))
  let own = 0
  return colors.map((color) => {
    const at = color === undefined ? own++ : 0
    return { tone: besideMeanings[at % besideMeanings.length]!, round: Math.floor(at / besideMeanings.length) }
  })
}

/** A colour of the theme, or the one that was given. `color` is for a page with no style sheet: the sheet knows `data-tone`. */
export const colored = (color: string | undefined, tone?: number, round = 0) =>
  color !== undefined
    ? isMeaning(color) ? { color: lightMeanings[color], "data-tone": color } : { color }
    : tone === undefined
    ? {}
    : { color: lightTones[tone - 1], "data-tone": String(tone), "data-round": round === 0 ? undefined : String(Math.min(round, 3)) }

/** The dashes of a line: an estimate, a comparison, or a colour that is used again. */
export const dashOf = ({ dash, round }: Series, isEstimate: boolean): string | undefined =>
  isEstimate ? "1 5" : typeof dash === "string" ? dash : dash ? "7 4" : [undefined, "12 3", "3 3", "12 3 3 3"][Math.min(round, 3)]

/** The same in a small sample, where there is room for two of them. */
export const sampleDashOf = ({ dash, round }: Series, isEstimate: boolean): string | undefined =>
  isEstimate ? "1 5" : typeof dash === "string" ? dash : dash ? "4 4" : [undefined, "8 3", "3 3", "6 3 1 3"][Math.min(round, 3)]

/** `usual` is what a theme says. On a page, the style sheet has it. The edges of a band are thin, so the line in it is read first. */
export const thicknessOf = ({ kind, width }: Series, isDense: boolean, usual = 2): number => width ?? usual * (kind === "band" ? 0.5 : isDense ? 0.75 : 1)

/** How much of its colour a field has. An estimated bar is nearly empty, with an edge that can be seen as well as a settled one. */
export const strengthOf = ({ kind, round, stack, strength }: Series, isEstimate: boolean, usual = 0.12): number =>
  kind === "bar" ? (isEstimate ? 0.2 : round > 0 ? 0.6 : 1) : kind === "band" ? 0.2 : (strength ?? (stack === undefined ? usual : 0.35)) * (isEstimate ? 0.45 : 1)

/** Whether a bar is so faint that it needs an edge in its full colour, or nobody could see how high it is. */
export const hasEdge = (series: Series, isEstimate: boolean): boolean => series.kind === "bar" && strengthOf(series, isEstimate) < 1

/** The same in a small sample. A part of a stack is faint only because the ones under it can be seen through it. */
export const sampleStrengthOf = (series: Series, isEstimate: boolean): number =>
  series.kind === "bar" || series.kind === "band" ? strengthOf(series, isEstimate) : isEstimate ? 0.2 : 1

/** The size of a dot. Of very many, smaller ones show more. */
export const dotOf = (isEstimate: boolean, isDense: boolean): number => (isEstimate || isDense ? 3.5 : 6)

export const hatchingOpacity = 0.72
