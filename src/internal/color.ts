/**
 * Whether a text is a plain CSS colour: a name, a hex number, or a function of numbers. A colour can come from data, and must not
 * be able to load something or to end the attribute that it stands in.
 */
export const isPlainColor = (text: string): boolean =>
  /^(#[0-9a-f]{3,8}|[a-z]{3,24}|(rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch)\([\d\s.,%/+a-z-]{1,60}\))$/i.test(text.trim())
