// The hot loops: columns of numbers in, SVG paths out. A path never has more corners than the pixels can show, so a million
// points draw as fast as a thousand. Nothing here makes an object for a point, and nothing here knows the page.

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
const upperBound = (xs: Column, at: number): number => {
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

/** The lowest and the highest known value of a range, or `undefined` when none is known. */
export const extent = (ys: Column, [first, last]: Range): readonly [number, number] | undefined => {
  let low = Infinity
  let high = -Infinity
  for (let i = first; i < last; i++) {
    const y = ys[i]!
    if (y < low) low = y
    if (y > high) high = y
  }
  return low <= high ? [low, high] : undefined
}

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

/** Draws straight lines, and leaves out what is outside the box. */
class Pen {
  d = ""
  #isDown = false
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
    const [fromX, fromY] = [this.#x, this.#y]
    this.#x = x
    this.#y = y
    if (fromX !== fromX) return
    const box = this.#box
    if (isIn(box, x, y) && isIn(box, fromX, fromY)) {
      if (!this.#isDown) this.d += `M${round(fromX)} ${round(fromY)}`
      this.d += `L${round(x)} ${round(y)}`
      this.#isDown = true
      return
    }
    // The part of the way that is in the box (Liang and Barsky, 1984).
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
    const at = (part: number) =>
      `${round(Math.max(box.left, Math.min(box.right, fromX + part * byX)))} ${round(Math.max(box.top, Math.min(box.foot, fromY + part * byY)))}`
    if (!this.#isDown || first > 0) this.d += `M${at(first)}`
    this.d += `L${at(last)}`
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
  return { line: pen.d, alone }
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

/** The way from the first point to the last, or back, without the move to its start. */
const join = (x: ReadonlyArray<number>, y: ReadonlyArray<number>, curve: Curve, isBack = false): string => {
  const n = x.length
  const slopes = curve === "smooth" && n > 1 ? slopesOf(x, y) : undefined
  let d = ""
  for (let k = 1; k < n; k++) {
    const from = isBack ? n - k : k - 1
    const to = isBack ? n - 1 - k : k
    if (slopes !== undefined) {
      const third = (x[to]! - x[from]!) / 3
      d += `C${round(x[from]! + third)} ${round(y[from]! + third * slopes[from]!)}`
      d += ` ${round(x[to]! - third)} ${round(y[to]! - third * slopes[to]!)} ${round(x[to]!)} ${round(y[to]!)}`
    } else if (curve === "step") {
      d += isBack ? `V${round(y[to]!)}H${round(x[to]!)}` : `H${round(x[to]!)}V${round(y[to]!)}`
    } else {
      d += `L${round(x[to]!)} ${round(y[to]!)}`
    }
  }
  return d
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
  let d = ""
  let alone = ""
  eachRun(xs, ys, range, view, (x, y) => {
    if (x.length === 1) {
      if (isIn(box, x[0]!, y[0]!)) alone += `M${round(x[0]!)} ${round(y[0]!)}h0`
    } else if (x.every((each, k) => isIn(box, each, y[k]!))) d += `M${round(x[0]!)} ${round(y[0]!)}${join(x, y, curve)}`
    else {
      pen.lift()
      for (const [each, at] of flat(x, y, curve, box)) pen.to(each, at)
    }
  })
  return { line: d + pen.d, alone }
}

/** The space between two columns of numbers, for more points than there is room for: one step for each column. */
const denseArea = (xs: Column, low: Column, high: Column, [first, last]: Range, view: View): string => {
  const { fromX, height, toX, width } = view
  const columns = width * parts
  const across = columns / (toX - fromX)
  const place = (value: number) => round(Math.max(-margin, Math.min(height + margin, placeY(view, value))))
  let d = ""
  let top = ""
  let bottom = ""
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
    if (top !== "" && latest !== i - 1 && (xs[i]! - xs[latest]!) * across >= 1) {
      d += `${top}${bottom}Z`
      top = bottom = ""
    }
    const at = Math.min(column, columns - 1)
    const edge = at === columns - 1 ? pastEdge(view) : fromX + (at + 1) / across
    let from = Math.min(one, other)
    let to = Math.max(one, other)
    let known = i
    for (i++; i < last && xs[i]! < edge; i++) {
      const a = low[i]!
      const b = high[i]!
      if (a !== a || b !== b) continue
      if (a < from) from = a
      if (b < from) from = b
      if (a > to) to = a
      if (b > to) to = b
      known = i
    }
    latest = known
    top += `${top === "" ? "M" : "L"}${at / parts} ${place(to)}h${1 / parts}`
    bottom = `L${(at + 1) / parts} ${place(from)}h${-1 / parts}${bottom}`
  }
  return top === "" ? d : `${d}${top}${bottom}Z`
}

/** The space between two columns, where both are known. */
export const area = (xs: Column, low: Column, high: Column, range: Range, view: View, curve: Curve): string => {
  if (isDense(range, view)) return denseArea(xs, low, high, range, view)
  const box = boxOf(view)
  let d = ""
  eachRun(xs, high, range, view, (x, y, from) => {
    const n = x.length
    if (n === 1) return
    const base = x.map((_, k) => placeY(view, low[from + k]!))
    if (x.every((each, k) => isIn(box, each, y[k]!) && isIn(box, each, base[k]!))) {
      d += `M${round(x[0]!)} ${round(y[0]!)}${join(x, y, curve)}`
      d += `L${round(x[n - 1]!)} ${round(base[n - 1]!)}${join(x, base, curve, true)}Z`
      return
    }
    const shape = [...flat(x, y, curve, box), ...flat(x, base, curve, box).reverse()]
    const kept = cutAt(cutAt(shape, box.top, (y) => y >= box.top), box.foot, (y) => y <= box.foot)
    if (kept.length > 2) d += `M${kept.map(([x, y]) => `${round(x)} ${round(y)}`).join("L")}Z`
  })
  return d
}

/** The width of a bar, and how far its left side stands from the place of its row, in pixels. */
export interface Slot {
  readonly width: number
  readonly offset: number
}

/** Bars thinner than this cannot be told apart, so they are drawn as the space that they fill together. */
const thinnest = 1.5

/** The least height of a bar, so that a known zero is a thin line and nobody takes it for a gap. */
export const leastHeight = 1.5

/** Two parts of a stack have two pixels between them. */
const apart = 2

/**
 * Bars from `low` to `high`. They stand flat, and end round unless another part of the stack stands on them. `isDrawn` chooses
 * the rows, so that estimates can have a path of their own.
 */
export const bars = (
  xs: Column,
  low: Column,
  high: Column,
  range: Range,
  view: View,
  slot: Slot,
  isEnd: (index: number) => boolean,
  isDrawn: (index: number) => boolean,
  ends?: Column
): string => {
  if (slot.width < thinnest) return denseArea(xs, low, high, range, view)
  const [first, last] = range
  const box = boxOf(view)
  const within = (y: number) => Math.max(box.top, Math.min(box.foot, y))
  let d = ""
  for (let i = first; i < last; i++) {
    const from = low[i]!
    const to = high[i]!
    if (from !== from || to !== to || !isDrawn(i)) continue
    const start = placeX(view, xs[i]!)
    // A row that is a part of x has a bar as wide as itself, but for a pixel between it and the next.
    const width = ends === undefined ? slot.width : Math.max(0.5, placeX(view, ends[i]!) - start - 1)
    const x = ends === undefined ? start + slot.offset : start + 0.5
    if (x > box.right || x + width < box.left) continue
    const y = within(placeY(view, from))
    const end = within(placeY(view, to))
    // Not a part of the bar is in the plot.
    if (y === end && from !== to) continue
    const up = to >= from ? -1 : 1
    const length = Math.abs(end - y)
    const isOuter = isEnd(i)
    const height = isOuter ? Math.max(leastHeight, length) : length - apart
    if (height <= 0) continue
    const r = isOuter ? Math.min(4, width / 2, height) : 0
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
  const every = 6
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
