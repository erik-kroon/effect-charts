/**
 * Time zones, with summer time. An app that does not import this does not ship it.
 *
 * ```ts
 * Chart.make(rows, { x: Chart.time((row) => row.at), zone: Zone.make("Europe/Stockholm"), marks })
 * ```
 *
 * A local time is written as the milliseconds that UTC would have at the same place on the clock and in the calendar. The rest
 * of the library then counts days and months with one calendar.
 */

export interface Zone {
  readonly name: string
  /** What the clock and the calendar show at a time. */
  readonly toLocal: (at: number) => number
  /**
   * The time when the clock and the calendar show this. When they never do, since the clock went past it, it is the time when it
   * went past. When they do twice, it is the first.
   */
  readonly toUtc: (local: number) => number
  /**
   * What tells a time from another one when the clock shows the same, as on the night when summer time ends: "UTC-4", and an hour later
   * "UTC-5". It is empty at every other time.
   */
  readonly note?: (at: number) => string
}

const hour = 3_600_000
const day = 24 * hour

/** How long the clock is looked at in one go. No zone has changed its clock twice in so few days. */
const block = 12 * day

/** A zone by its name in the IANA database, such as "Europe/Stockholm". A name that nobody knows is an error at once. */
export const make = (name: string): Zone => {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone: name,
    calendar: "gregory",
    numberingSystem: "latn",
    hourCycle: "h23",
    era: "short",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric"
  })

  const ask = (at: number): number => {
    const parts: Record<string, string> = {}
    for (const { type, value } of format.formatToParts(at)) parts[type] = value
    const local = new Date(0)
    local.setUTCFullYear(Number(parts["year"]) * 1, Number(parts["month"]) - 1, Number(parts["day"]))
    if (parts["era"] === "BC") local.setUTCFullYear(1 - Number(parts["year"]))
    local.setUTCHours(Number(parts["hour"]), Number(parts["minute"]), Number(parts["second"]))
    return local.getTime() - Math.floor(at / 1000) * 1000
  }

  // To ask is slow, and a chart asks for each of its rows. So each block remembers its offset, or where it changes.
  const blocks = new Map<number, { readonly before: number; readonly after: number; readonly from: number }>()
  let latest = NaN
  let known = { before: 0, after: 0, from: 0 }

  const offsetAt = (at: number): number => {
    const index = Math.floor(at / block)
    if (index !== latest) {
      let found = blocks.get(index)
      if (found === undefined) {
        let [low, high] = [index * block, (index + 1) * block]
        const [before, after] = [ask(low), ask(high)]
        while (before !== after && high - low > 1000) {
          const middle = Math.floor((low + high) / 2000) * 1000
          if (ask(middle) === before) low = middle
          else high = middle
        }
        found = { before, after, from: high }
        blocks.set(index, found)
      }
      latest = index
      known = found
    }
    return at < known.from ? known.before : known.after
  }

  const toLocal = (at: number): number => at + offsetAt(at)

  return {
    name,
    toLocal,
    note: (at) => {
      const by = Math.abs(offsetAt(at - 3 * hour) - offsetAt(at + 3 * hour))
      const local = toLocal(at)
      if (by === 0 || (toLocal(at - by) !== local && toLocal(at + by) !== local)) return ""
      const minutes = Math.round((local - at) / 60_000)
      const rest = Math.abs(minutes) % 60
      return `UTC${minutes < 0 ? "-" : "+"}${Math.floor(Math.abs(minutes) / 60)}${rest === 0 ? "" : `:${String(rest).padStart(2, "0")}`}`
    },
    toUtc: (local) => {
      const before = local - offsetAt(local - day)
      const after = local - offsetAt(local + day)
      const [first, second] = before < after ? [before, after] : [after, before]
      if (toLocal(first) === local) return first
      if (toLocal(second) === local) return second
      // The clock went from before this to after it, so this is counted on from what it was before.
      return before
    }
  }
}

/**
 * The zone of the computer that this runs on. A page that comes from a server is then drawn in the zone of the server first, and can
 * change when it comes alive. To avoid that, keep the zone of each person, and give it to `make` in both places.
 */
export const ofThisComputer = (): Zone => make(Intl.DateTimeFormat().resolvedOptions().timeZone)
