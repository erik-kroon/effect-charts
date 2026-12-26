// A colour for each row. It comes with bars and dots, so that a chart of lines does not carry it.

/** The colours that rows have, and which of them each row has, from 1. They are found once, so that what is drawn, read and pressed has the same. */
export const tinted = (length: number, colorAt: (position: number) => string | undefined): { readonly of: Uint16Array; readonly all: ReadonlyArray<string> } => {
  const all: Array<string> = []
  const of = Uint16Array.from({ length }, (_, position) => {
    const own = colorAt(position)
    return own === undefined ? 0 : (all.includes(own) ? all.indexOf(own) : all.push(own) - 1) + 1
  })
  return { of, all }
}
