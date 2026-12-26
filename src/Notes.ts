/**
 * What a chart is told beside its values: limits, what was true for a while, and what happened. A chart that has none carries nothing of this.
 *
 * ```ts
 * Chart.make(rows, {
 *   x,
 *   marks,
 *   notes: Notes.make({
 *     rules: [{ name: "Limit", y: 0.8, color: "critical" }, { name: "Usual", y: 0.2, to: 0.5, color: "good" }],
 *     periods: [{ name: "Incident 431", from: start, to: Infinity }],
 *     events: [{ name: "Release 2.14", at: release }]
 *   })
 * })
 * ```
 *
 * They are drawn, read out at the rows that they belong to, and listed under the table.
 */
import type { Event, Notes, Period, Rule } from "./Chart.ts"
import * as Draw from "./Draw.ts"
import { placed, saidAt, told } from "./internal/notes.ts"

export type { Event, Notes, Period, Rule }

export interface Options {
  /** Lines across the chart at a value, such as a limit or a goal, or a field between two. The scale always has them. */
  readonly rules?: ReadonlyArray<Rule>
  /** Parts of x that something was true for, such as an incident. One that has not ended goes to `Infinity`. */
  readonly periods?: ReadonlyArray<Period>
  /** What happened at one place on x, such as a release. */
  readonly events?: ReadonlyArray<Event>
}

const code = { told, placed, saidAt, rules: Draw.rules, periods: Draw.periods, events: Draw.events, list: Draw.notes }

/** The notes of a chart, with what places them and draws them. */
export const make = ({ events = [], periods = [], rules = [] }: Options): Notes => ({ events, periods, rules, code })
