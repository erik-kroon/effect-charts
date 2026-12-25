import { toneOf } from "./style.ts"

/**
 * Whether a text is a plain CSS colour: a name, a hex number, or a function of numbers. A colour can come from data, and must not
 * be able to load something or to end the attribute that it stands in.
 */
export const isPlainColor = (text: string): boolean =>
  /^(#[0-9a-f]{3,8}|[a-z]{3,24}|(rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch)\([\d\s.,%/+a-z-]{1,60}\))$/i.test(text.trim())

// The names that most people know. There are 148, and most of them are guesses in the hands of a language model.
const names = "aqua black blue brown coral crimson cyan gold gray green grey indigo lime magenta maroon navy olive orange pink purple red salmon silver teal tomato turquoise violet white yellow"
  .split(" ")

/** Whether a text is a colour that every browser and every reader of SVG knows. */
export const isKnownColor = (text: string): boolean => {
  const color = text.trim().toLowerCase()
  if (color.startsWith("#")) return /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(color)
  return names.includes(color) || toneOf(color) !== undefined || (color.includes("(") && isPlainColor(color))
}
