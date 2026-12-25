/**
 * The words that this library says itself. Give your own in `words`, beside the language and the zone, so that they stand in one
 * place in your app:
 *
 * ```ts
 * export const swedish = {
 *   locale: "sv-SE",
 *   zone: Zone.make("Europe/Stockholm"),
 *   words: { missing: "Uppgift saknas", all: "Visa allt", more: (count) => `${count} till` }
 * } as const
 *
 * Chart.make(rows, { ...swedish, x, marks })
 * ```
 */
export interface Words {
  /** In place of a value that nobody knows. */
  readonly missing: string
  /** In place of a chart with no value at all. */
  readonly empty: string
  /** On the button that shows all of x again. */
  readonly all: string
  /** Opens the table under a chart. */
  readonly table: string
  /** After the marks that are listed, how many there are besides. */
  readonly more: (count: number) => string
  /** The sum of a stack, or of the parts of a whole. */
  readonly total: string
  /** The smallest parts, added up as one. */
  readonly other: string
  readonly first: string
  readonly last: string
  readonly lowest: string
  readonly highest: string
}

const english: Words = {
  missing: "No data",
  empty: "No data",
  all: "Show all",
  table: "Show as a table",
  more: (count) => `${count} more`,
  total: "Total",
  other: "Other",
  first: "First",
  last: "Last",
  lowest: "Lowest",
  highest: "Highest"
}

/** The words of an app, and English for the ones that it does not give. */
export const wordsOf = (own: Partial<Words> | undefined): Words => ({ ...english, ...own })
