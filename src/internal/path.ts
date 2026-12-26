// The hot loops: columns of numbers in, SVG paths out. A path never has more corners than the pixels can show, so a million
// points draw as fast as a thousand. Nothing here makes an object for a point, and nothing here knows the page.

import type { Blocks } from "./blocks.ts"
import { blocksOf, placeIn, shift, size } from "./blocks.ts"
import * as ink from "./ink.ts"

/** One value for each row. NaN is a value that nobody knows. */
export type Column = Float64Array

/** The part of the data that is drawn, and the box it is drawn in, in pixels. */
export interface View {
  readonly width: number
  readonly height: number
  readonly fromX: number
  readonly toX: number
  readonly fromY: number
  readonly toY: number
}

export type Curve = "straight" | "smooth" | "step"

/** From the first index up to, but not with, the last. */
export type Range = readonly [first: number, last: number]

/** A tenth of a pixel is as fine as anyone can see, and keeps the path short. `+ 0` turns -0 into 0. */
export const round = (value: number): number => Math.round(value * 10) / 10 + 0

/** The first index whose value is `at` or more. `xs` goes up. */
export const lowerBound = (xs: Column, at: number): number => {
  let low = 0
  let high = xs.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (xs[middle]! < at) low = middle + 1
    else high = middle
  }
  return low
}

/** The first index whose value is more than `at`. */
export const upperBound = (xs: Column, at: number): number => {
  let low = 0
  let high = xs.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (xs[middle]! <= at) low = middle + 1
    else high = middle
  }
  return low
}

/** The rows between two places on x. */
export const within = (xs: Column, from: number, to: number): Range => [lowerBound(xs, from), upperBound(xs, to)]

/** One more row on each side, so that a line goes on to the edge of the plot and past it. */
export const widened = ([first, last]: Range, length: number): Range => [
  Math.max(0, first - 1),
  Math.min(length, last + 1)
]

/** The index of the value nearest to `at`, or -1 when there is none. */
export const nearest = (xs: Column, at: number): number => {
  const after = lowerBound(xs, at)
  if (after === 0) return xs.length === 0 ? -1 : 0
  if (after === xs.length) return after - 1
  return at - xs[after - 1]! <= xs[after]! - at ? after - 1 : after
}

/** A place under every plot, for what has no foot on a scale. */
export const below = -1e300

/**
 * How many columns each pixel is parted into, for a line with more points than there is room for. Against the full line, one
 * column changes up to 14% of the pixels of a noisy line, two change 5% and four change 1%. Each doubles the path.
 */
const parts = 2

/** With more points than this for each column, only the ones that decide what the column looks like are drawn. */
const most = 4

export const isDense = ([first, last]: Range, view: Pick<View, "width">): boolean => last - first > view.width * parts * most

/**
 * How far a path may go outside the plot. It is cut there, since a browser draws a dashed line as a solid one when it runs ten
 * thousand plots away, and no line at all when it runs a million. A dash here means that something is not settled.
 */
export const margin = 10

interface Box {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly foot: number
}

export const boxOf = ({ height, width }: View): Box => ({ left: -margin, right: width + margin, top: -margin, foot: height + margin })

export const isIn = ({ foot, left, right, top }: Box, x: number, y: number): boolean => x >= left && x <= right && y >= top && y <= foot

/** A place on y. A number too large to count with stands very far away instead. */
export const placeY = (view: View, value: number): number => {
  const y = ((view.toY - value) / (view.toY - view.fromY)) * view.height
  return Math.max(-1e15, Math.min(1e15, y))
}

export const placeX = (view: View, value: number): number => ((value - view.fromX) / (view.toX - view.fromX)) * view.width

/** Draws straight lines, and leaves out what is outside the box. What it draws is taken from the ink. */
class Pen {
  #isDown = false
  #wasIn = false
  #x = NaN
  #y = NaN
  readonly #box: Box

  constructor(box: Box) {
    this.#box = box
  }

  /** The next place starts a new line. */
  lift(): void {
    this.#isDown = false
    this.#x = NaN
  }

  to(x: number, y: number): void {
    const [fromX, fromY, wasIn] = [this.#x, this.#y, this.#wasIn]
    const isNow = isIn(this.#box, x, y)
    this.#x = x
    this.#y = y
    this.#wasIn = isNow
    if (fromX !== fromX) return
    if (isNow && wasIn) {
      if (!this.#isDown) ink.move(fromX, fromY)
      ink.lineTo(x, y)
      this.#isDown = true
    } else this.#cut(fromX, fromY, x, y)
  }

  /** The part of the way that is in the box (Liang and Barsky, 1984). */
  #cut(fromX: number, fromY: number, x: number, y: number): void {
    const box = this.#box
    const [byX, byY] = [x - fromX, y - fromY]
    let first = 0
    let last = 1
    const cut = (by: number, room: number) => {
      if (by === 0) {
        if (room < 0) last = -1
      } else if (by < 0) first = Math.max(first, room / by)
      else last = Math.min(last, room / by)
    }
    cut(-byX, fromX - box.left)
    cut(byX, box.right - fromX)
    cut(-byY, fromY - box.top)
    cut(byY, box.foot - fromY)
    if (first > last) {
      this.#isDown = false
      return
    }
    const at = (part: number) => [Math.max(box.left, Math.min(box.right, fromX + part * byX)), Math.max(box.top, Math.min(box.foot, fromY + part * byY))] as const
    if (!this.#isDown || first > 0) ink.move(...at(first))
    ink.lineTo(...at(last))
    this.#isDown = last === 1
  }
}

export interface Line {
  readonly line: string
  /** The values that no line reaches, since the values on both sides are missing. Each is a line of no length. */
  readonly alone: string
}

/** The number after the right edge, so that a row on the edge belongs to the last column and not to one after it. */
const pastEdge = ({ fromX, toX }: View): number => toX + (toX - fromX) * 1e-9

/**
 * The same with so many points that whole blocks of them stand in each column. A column then starts where a block does, which moves its edge by
 * less than a hundredth of a pixel, and no value is read but the ones that are drawn.
 */
const wideLine = (xs: Column, ys: Column, [first, last]: Range, view: View, { high, low }: Blocks): Line => {
  const { fromX, toX, width } = view
  const across = (width * parts) / (toX - fromX)
  const box = boxOf(view)
  const pen = new Pen(box)
  let alone = ""
  // The run of known values that is drawn: its first and its latest one.
  let started = -1
  let latest = -1
  const go = (i: number) => {
    if (i === latest || ys[i] !== ys[i]) return
    if (started < 0) started = i
    latest = i
    pen.to(placeX(view, xs[i]!), placeY(view, ys[i]!))
  }
  const end = () => {
    if (started >= 0 && started === latest) {
      const [x, y] = [placeX(view, xs[latest]!), placeY(view, ys[latest]!)]
      if (isIn(box, x, y)) alone += `M${round(x)} ${round(y)}h0`
    }
    pen.lift()
    started = latest = -1
  }
  const count = Math.min(low.length, Math.ceil(last / size))
  let block = first >> shift
  while (block < count) {
    const start = block << shift
    const edge = fromX + (Math.floor((xs[start]! - fromX) * across) + 1) / across
    let lowest = Infinity
    let highest = -Infinity
    let one = -1
    let other = -1
    for (; block < count && (block << shift === start || xs[block << shift]! < edge); block++) {
      if (low[block]! < lowest) {
        lowest = low[block]!
        one = block
      }
      if (high[block]! > highest) {
        highest = high[block]!
        other = block
      }
    }
    // Nobody knows a value of this column.
    if (one < 0) {
      end()
      continue
    }
    const [lowAt, highAt] = [placeIn(ys, one, lowest), placeIn(ys, other, highest)]
    // The last value of a column stands right beside the first one of the next, so one of them is enough.
    go(start)
    go(Math.min(lowAt, highAt))
    go(Math.max(lowAt, highAt))
  }
  // What is left over after the last block.
  for (let i = count << shift; i < last; i++) go(i)
  end()
  return { line: ink.take(), alone }
}

/**
 * A line through more points than there is room for. Each column keeps its first, lowest, highest and last point (M4),
 * the ones that decide which pixels a line covers. The points stay where they are, and are not moved to the middle of the
 * column: that would change how one pixel in six looks.
 *
 * A gap ends the line only when it is as wide as a column. A narrower one cannot be seen in a line, and a million of them would
 * make a path that no browser can draw.
 */
const denseLine = (xs: Column, ys: Column, [first, last]: Range, view: View): Line => {
  const { fromX, toX, width } = view
  const columns = width * parts
  const across = columns / (toX - fromX)
  const box = boxOf(view)
  const pen = new Pen(box)
  const blocks = manyFor(ys, first, last, columns)
  if (blocks !== undefined) return wideLine(xs, ys, [first, last], view, blocks)
  let alone = ""
  // How many values the line has since it last ended, and which was the latest. A line of one value is a dot.
  let count = 0
  let latest = -1
  const go = (i: number) => pen.to(placeX(view, xs[i]!), placeY(view, ys[i]!))
  const end = () => {
    if (count === 1) {
      const [x, y] = [placeX(view, xs[latest]!), placeY(view, ys[latest]!)]
      if (isIn(box, x, y)) alone += `M${round(x)} ${round(y)}h0`
    }
    pen.lift()
    count = 0
  }
  let i = first
  // The inner loop is the hot one. Its variables are its own: one that a function shares makes it several times slower.
  while (i < last) {
    const y = ys[i]!
    if (y !== y) {
      i++
      continue
    }
    if (count > 0 && latest !== i - 1 && (xs[i]! - xs[latest]!) * across >= 1) end()
    const column = Math.floor((xs[i]! - fromX) * across)
    const edge = column === columns - 1 ? pastEdge(view) : fromX + (column + 1) / across
    const start = i
    let low = i
    let high = i
    let lowest = y
    let highest = y
    let known = i
    let gaps = 0
    for (i++; i < last && xs[i]! < edge; i++) {
      const next = ys[i]!
      if (next < lowest) {
        lowest = next
        low = i
      } else if (next > highest) {
        highest = next
        high = i
      } else if (next !== next) {
        gaps++
        continue
      }
      known = i
    }
    const one = low < high ? low : high
    const other = low < high ? high : low
    go(start)
    if (one !== start) go(one)
    if (other !== one && other !== start) go(other)
    if (known !== other && known !== one && known !== start) go(known)
    count += i - start - gaps
    latest = known
  }
  end()
  return { line: ink.take(), alone }
}

/** Calls `draw` with the places of each run of known values that has no gap in it. */
const eachRun = (
  xs: Column,
  ys: Column,
  [first, last]: Range,
  view: View,
  draw: (x: ReadonlyArray<number>, y: ReadonlyArray<number>, from: number) => void
): void => {
  let x: Array<number> = []
  let y: Array<number> = []
  let from = first
  for (let i = first; i <= last; i++) {
    const value = i < last ? ys[i]! : NaN
    if (value === value) {
      if (x.length === 0) from = i
      x.push(placeX(view, xs[i]!))
      y.push(placeY(view, value))
    } else if (x.length > 0) {
      draw(x, y, from)
      x = []
      y = []
    }
  }
}

const sign = (value: number): number => (value < 0 ? -1 : 1)

/** The slope at each point of a curve that never goes above or below the values it joins (Fritsch and Carlson, 1980). */
const slopesOf = (x: ReadonlyArray<number>, y: ReadonlyArray<number>): ReadonlyArray<number> => {
  const n = x.length
  const rise = (i: number) => (y[i + 1]! - y[i]!) / (x[i + 1]! - x[i]! || 1)
  const all = new Array<number>(n).fill(0)
  for (let i = 1; i < n - 1; i++) {
    const before = x[i]! - x[i - 1]!
    const after = x[i + 1]! - x[i]!
    const one = rise(i - 1)
    const other = rise(i)
    const middle = (one * after + other * before) / (before + after || 1)
    all[i] = (sign(one) + sign(other)) * Math.min(Math.abs(one), Math.abs(other), 0.5 * Math.abs(middle)) || 0
  }
  all[0] = n > 2 ? (3 * rise(0) - all[1]!) / 2 : rise(0)
  all[n - 1] = n > 2 ? (3 * rise(n - 2) - all[n - 2]!) / 2 : rise(0)
  return all
}

/** Draws the way from the first point to the last, or back, without the move to its start. */
const join = (x: ReadonlyArray<number>, y: ReadonlyArray<number>, curve: Curve, isBack = false): void => {
  const n = x.length
  const slopes = curve === "smooth" && n > 1 ? slopesOf(x, y) : undefined
  for (let k = 1; k < n; k++) {
    const from = isBack ? n - k : k - 1
    const to = isBack ? n - 1 - k : k
    if (slopes !== undefined) {
      const third = (x[to]! - x[from]!) / 3
      ink.curveTo(x[from]! + third, y[from]! + third * slopes[from]!)
      ink.andTo(x[to]! - third, y[to]! - third * slopes[to]!)
      ink.andTo(x[to]!, y[to]!)
    } else if (curve === "step") {
      if (isBack) ink.upTo(y[to]!)
      ink.across(x[to]!)
      if (!isBack) ink.upTo(y[to]!)
    } else ink.lineTo(x[to]!, y[to]!)
  }
}

/** A curve as short straight lines, only where it is over the plot from side to side. For a curve that has to be cut. */
const flat = (x: ReadonlyArray<number>, y: ReadonlyArray<number>, curve: Curve, { left, right }: Box) => {
  const all: Array<readonly [x: number, y: number]> = []
  const slopes = curve === "smooth" ? slopesOf(x, y) : []
  for (let k = 1; k < x.length; k++) {
    const [fromX, toX, fromY, toY] = [x[k - 1]!, x[k]!, y[k - 1]!, y[k]!]
    const wide = toX - fromX
    const first = wide === 0 ? 0 : Math.max(0, (left - fromX) / wide)
    const last = wide === 0 ? 1 : Math.min(1, (right - fromX) / wide)
    if (first > last) continue
    const steps = curve === "smooth" ? Math.max(1, Math.min(200, Math.ceil(((last - first) * wide) / 6))) : 1
    for (let step = all.length === 0 || first > 0 ? 0 : 1; step <= steps; step++) {
      const t = first + ((last - first) * step) / steps
      if (curve === "smooth") {
        const s = 1 - t
        const third = wide / 3
        const one = fromY + third * slopes[k - 1]!
        const other = toY - third * slopes[k]!
        all.push([fromX + t * wide, s * s * s * fromY + 3 * s * s * t * one + 3 * s * t * t * other + t * t * t * toY])
      } else all.push([fromX + t * wide, curve === "step" ? fromY : fromY + t * (toY - fromY)])
    }
    if (curve === "step" && last === 1) all.push([toX, toY])
  }
  return all
}

/** The part of a closed shape that is above or below a height (Sutherland and Hodgman, 1974). */
const cutAt = (shape: ReadonlyArray<readonly [number, number]>, height: number, isKept: (y: number) => boolean) => {
  const all: Array<readonly [number, number]> = []
  shape.forEach(([x, y], i) => {
    const [beforeX, beforeY] = shape[(i + shape.length - 1) % shape.length]!
    if (isKept(y) !== isKept(beforeY)) all.push([beforeX + ((height - beforeY) / (y - beforeY)) * (x - beforeX), height])
    if (isKept(y)) all.push([x, y])
  })
  return all
}

/** A line through the known values of a range. */
export const line = (xs: Column, ys: Column, range: Range, view: View, curve: Curve): Line => {
  if (isDense(range, view)) return denseLine(xs, ys, range, view)
  const box = boxOf(view)
  const pen = new Pen(box)
  let alone = ""
  const dot = (x: number, y: number) => {
    if (isIn(box, x, y)) alone += `M${round(x)} ${round(y)}h0`
  }
  if (curve === "straight") {
    let count = 0
    const [first, last] = range
    for (let i = first; i <= last; i++) {
      const value = i < last ? ys[i]! : NaN
      if (value === value) {
        pen.to(placeX(view, xs[i]!), placeY(view, value))
        count++
      } else {
        if (count === 1) dot(placeX(view, xs[i - 1]!), placeY(view, ys[i - 1]!))
        pen.lift()
        count = 0
      }
    }
    return { line: ink.take(), alone }
  }
  eachRun(xs, ys, range, view, (x, y) => {
    if (x.length === 1) dot(x[0]!, y[0]!)
    else if (x.every((each, k) => isIn(box, each, y[k]!))) {
      ink.move(x[0]!, y[0]!)
      join(x, y, curve)
    } else {
      pen.lift()
      for (const [each, at] of flat(x, y, curve, box)) pen.to(each, at)
    }
  })
  return { line: ink.take(), alone }
}

/** The blocks of a column, when so many of its values stand in each part of a pixel that it is faster to use them. */
const manyFor = (ys: Column, first: number, last: number, columns: number): Blocks | undefined => (last - first > 2 * size * columns ? blocksOf(ys) : undefined)

/** The first index from `low` up to `high` whose place is not before `edge`. */
const until = (xs: Column, edge: number, low: number, high: number): number => {
  while (low < high) {
    const middle = (low + high) >>> 1
    if (xs[middle]! < edge) low = middle + 1
    else high = middle
  }
  return low
}

/** The space between two columns of numbers, for more points than there is room for: one step for each column. */
const denseArea = (xs: Column, low: Column, high: Column, [first, last]: Range, view: View): string => {
  const { fromX, height, toX, width } = view
  const columns = width * parts
  const across = columns / (toX - fromX)
  const place = (value: number) => Math.max(-margin, Math.min(height + margin, placeY(view, value)))
  const [lows, highs] = [manyFor(low, first, last, columns), manyFor(high, first, last, columns)]
  // The lower edge is drawn on the way back, so it waits here: which column, and how low.
  let back: Array<number> = []
  const end = () => {
    for (let k = back.length - 2; k >= 0; k -= 2) {
      ink.lineTo((back[k]! + 1) / parts, back[k + 1]!)
      ink.aside(-1 / parts)
    }
    if (back.length > 0) ink.close()
    back = []
  }
  let latest = -1
  let i = first
  while (i < last) {
    const one = low[i]!
    const other = high[i]!
    const column = Math.floor((xs[i]! - fromX) * across)
    // The rows on each side of the plot are here for the lines. A step of an area there would not be seen.
    if (one !== one || other !== other || column < 0 || xs[i]! > toX) {
      i++
      continue
    }
    if (latest !== i - 1 && (xs[i]! - xs[latest]!) * across >= 1) end()
    const at = Math.min(column, columns - 1)
    const edge = at === columns - 1 ? pastEdge(view) : fromX + (at + 1) / across
    let from = Math.min(one, other)
    let to = Math.max(one, other)
    let known = i
    i++
    const stop = lows !== undefined && highs !== undefined ? until(xs, edge, i, last) : last
    while (i < stop && (stop < last || xs[i]! < edge)) {
      const block = i >> shift
      if (lows !== undefined && highs !== undefined && (i & (size - 1)) === 0 && i + size <= stop && lows.hasGap[block] === 0 && highs.hasGap[block] === 0) {
        from = Math.min(from, lows.low[block]!, highs.low[block]!)
        to = Math.max(to, lows.high[block]!, highs.high[block]!)
        i += size
        known = i - 1
        continue
      }
      const a = low[i]!
      const b = high[i]!
      if (a === a && b === b) {
        if (a < from) from = a
        if (b < from) from = b
        if (a > to) to = a
        if (b > to) to = b
        known = i
      }
      i++
    }
    latest = known
    if (back.length === 0) ink.move(at / parts, place(to))
    else ink.lineTo(at / parts, place(to))
    ink.aside(1 / parts)
    back.push(at, place(from))
  }
  end()
  return ink.take()
}

/** The space between two columns, where both are known. */
export const area = (xs: Column, low: Column, high: Column, range: Range, view: View, curve: Curve): string => {
  if (isDense(range, view)) return denseArea(xs, low, high, range, view)
  const box = boxOf(view)
  eachRun(xs, high, range, view, (x, y, from) => {
    const n = x.length
    if (n === 1) return
    const base = x.map((_, k) => placeY(view, low[from + k]!))
    if (x.every((each, k) => isIn(box, each, y[k]!) && isIn(box, each, base[k]!))) {
      ink.move(x[0]!, y[0]!)
      join(x, y, curve)
      ink.lineTo(x[n - 1]!, base[n - 1]!)
      join(x, base, curve, true)
      ink.close()
      return
    }
    const shape = [...flat(x, y, curve, box), ...flat(x, base, curve, box).reverse()]
    const kept = cutAt(cutAt(shape, box.top, (y) => y >= box.top), box.foot, (y) => y <= box.foot)
    if (kept.length < 3) return
    kept.forEach(([x, y], k) => (k === 0 ? ink.move(x, y) : ink.lineTo(x, y)))
    ink.close()
  })
  return ink.take()
}

/** Where the bars of a mark stand: the row of each, its left side and its width, in pixels. */
export interface Stand {
  readonly rows: ArrayLike<number>
  readonly lefts: ArrayLike<number>
  readonly widths: ArrayLike<number>
}

/** The least height of a bar that is not zero. A zero has no height, since ink is read as an amount. */
const leastHeight = 1.5

/** Two parts of a stack have two pixels between them, where that leaves most of both. In thin bars it would leave only specks. */
const apart = 2

/**
 * Bars from `low` to `high`. They stand flat, and end round unless another part of the stack stands on them. `isDrawn` chooses
 * the rows, so that estimates can have a path of their own.
 */
export const bars = (
  low: Column,
  high: Column,
  view: View,
  { lefts, rows, widths }: Stand,
  isEnd: (index: number) => boolean,
  isDrawn: (index: number) => boolean,
  radius = 4
): string => {
  const box = boxOf(view)
  const within = (y: number) => Math.max(box.top, Math.min(box.foot, y))
  let d = ""
  for (let k = 0; k < rows.length; k++) {
    const i = rows[k]!
    const from = low[i]!
    const to = high[i]!
    if (from !== from || to !== to || from === to || !isDrawn(i)) continue
    const [x, width] = [lefts[k]!, widths[k]!]
    if (x > box.right || x + width < box.left) continue
    const y = within(placeY(view, from))
    const end = within(placeY(view, to))
    // Not a part of the bar is in the plot.
    if (y === end && y !== placeY(view, from)) continue
    const up = to >= from ? -1 : 1
    const length = Math.abs(end - y)
    const isOuter = isEnd(i)
    const height = isOuter ? Math.max(leastHeight, length) : Math.max(1, width < 6 || length < 6 ? length : length - apart)
    const r = isOuter && width >= 4 ? Math.max(0, Math.min(radius, width / 2, height)) : 0
    d += `M${round(x)} ${round(y)}v${round(up * (height - r))}`
    d += r > 0
      ? `q0 ${round(up * r)} ${round(r)} ${round(up * r)}h${round(width - 2 * r)}q${round(r)} 0 ${round(r)} ${round(-up * r)}`
      : `h${round(width)}`
    d += `v${round(-up * (height - r))}Z`
  }
  return d
}

/** Fields over the whole height, from left to right, and the slanted lines in them. */
export const fields = (all: ReadonlyArray<readonly [from: number, to: number]>, height: number) => {
  const every = 8
  let outline = ""
  let hatching = ""
  for (const [from, to] of all) {
    outline += `M${round(from)} 0H${round(to)}V${round(height)}H${round(from)}Z`
    // Each slanted line is x + y = c, cut where it leaves the field. With very many fields the outline says enough.
    if (all.length > 60) continue
    for (let c = Math.ceil(from / every) * every; c < to + height; c += every) {
      const x1 = Math.max(from, c - height)
      const x2 = Math.min(to, c)
      if (x2 > x1) hatching += `M${round(x1)} ${round(c - x1)}L${round(x2)} ${round(c - x2)}`
    }
  }
  return { outline, hatching }
}
