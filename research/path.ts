// The hot loops: columns of numbers in, one SVG path out. A path never has more corners than the pixels can show, so a
// million points draw as fast as a thousand. Everything here works on typed arrays and makes no object for a point.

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

/** A tenth of a pixel is as fine as anyone can see, and keeps the path short. */
const round = (value: number): number => Math.round(value * 10) / 10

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

/** The indexes to draw, from the first up to but not with the last: what is in view, and one more on each side. */
export const visible = (xs: Column, view: Pick<View, "fromX" | "toX">): readonly [number, number] => {
  const first = lowerBound(xs, view.fromX)
  let last = lowerBound(xs, view.toX)
  while (last < xs.length && xs[last]! <= view.toX) last++
  return [Math.max(0, first - 1), Math.min(xs.length, last + 1)]
}

/** More points than this for each pixel column are drawn as the first, the lowest, the highest and the last of the column. */
const most = 4

const isDense = (first: number, last: number, view: View): boolean => last - first > view.width * most

/**
 * A line through more points than there are pixels. Each pixel column keeps its first, lowest, highest and last value (M4),
 * which are the ones that decide which pixels the line covers. A gap ends the line, also inside a column.
 */
const denseLine = (xs: Column, ys: Column, first: number, last: number, view: View): string => {
  const sx = view.width / (view.toX - view.fromX)
  const sy = view.height / (view.toY - view.fromY)
  const { fromX, toY } = view
  let d = ""
  let isDown = false
  let column = Number.NaN
  let start = 0
  let end = 0
  let low = 0
  let high = 0
  let isLowFirst = true
  const flush = () => {
    if (column !== column) return
    const x = column + 0.5
    const y = round((toY - start) * sy)
    d += isDown ? `L${x} ${y}` : `M${x} ${y}h0`
    isDown = true
    if (low !== high) {
      const one = round((toY - (isLowFirst ? low : high)) * sy)
      const other = round((toY - (isLowFirst ? high : low)) * sy)
      const to = round((toY - end) * sy)
      if (one !== y) d += `V${one}`
      if (other !== one) d += `V${other}`
      if (to !== other) d += `V${to}`
    }
    column = Number.NaN
  }
  for (let i = first; i < last; i++) {
    const y = ys[i]!
    if (y !== y) {
      flush()
      isDown = false
      continue
    }
    const at = Math.floor((xs[i]! - fromX) * sx)
    if (at !== column) {
      flush()
      column = at
      start = end = low = high = y
      isLowFirst = true
      continue
    }
    end = y
    if (y < low) {
      low = y
      isLowFirst = false
    } else if (y > high) {
      high = y
      isLowFirst = true
    }
  }
  flush()
  return d
}

/** Goes through the known values, and calls `draw` with the places of each run that has no gap in it. */
const eachRun = (
  xs: Column,
  ys: Column,
  first: number,
  last: number,
  view: View,
  draw: (x: ReadonlyArray<number>, y: ReadonlyArray<number>, from: number) => void,
): void => {
  const sx = view.width / (view.toX - view.fromX)
  const sy = view.height / (view.toY - view.fromY)
  let x: Array<number> = []
  let y: Array<number> = []
  let from = first
  for (let i = first; i <= last; i++) {
    const value = i < last ? ys[i]! : Number.NaN
    if (value === value) {
      if (x.length === 0) from = i
      x.push((xs[i]! - view.fromX) * sx)
      y.push((view.toY - value) * sy)
    } else if (x.length > 0) {
      draw(x, y, from)
      x = []
      y = []
    }
  }
}

const sign = (value: number): number => (value < 0 ? -1 : 1)

/** The slope at each point of a curve that never goes above or below the values it joins (Fritsch and Carlson). */
const slopes = (x: ReadonlyArray<number>, y: ReadonlyArray<number>): ReadonlyArray<number> => {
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
  let d = ""
  if (curve === "smooth" && n > 1) {
    const slope = slopes(x, y)
    for (let k = 1; k < n; k++) {
      const from = isBack ? n - k : k - 1
      const to = isBack ? n - 1 - k : k
      const third = (x[to]! - x[from]!) / 3
      d += `C${round(x[from]! + third)} ${round(y[from]! + third * slope[from]!)} ${round(x[to]! - third)} ${round(y[to]! - third * slope[to]!)} ${round(x[to]!)} ${round(y[to]!)}`
    }
    return d
  }
  for (let k = 1; k < n; k++) {
    const to = isBack ? n - 1 - k : k
    if (curve === "step") d += isBack ? `V${round(y[to]!)}H${round(x[to]!)}` : `H${round(x[to]!)}V${round(y[to]!)}`
    else d += `L${round(x[to]!)} ${round(y[to]!)}`
  }
  return d
}

/** A line through `ys`. NaN is a gap. A value that stands alone is a dot, since the ends of the line are round. */
export const line = (xs: Column, ys: Column, view: View, curve: Curve): string => {
  const [first, last] = visible(xs, view)
  if (isDense(first, last, view)) return denseLine(xs, ys, first, last, view)
  let d = ""
  eachRun(xs, ys, first, last, view, (x, y) => {
    d += `M${round(x[0]!)} ${round(y[0]!)}h0${join(x, y, curve)}`
  })
  return d
}

/** The space between `low` and `high` in each pixel column, for more points than there are pixels. */
const denseArea = (xs: Column, low: Column, high: Column, first: number, last: number, view: View): string => {
  const sx = view.width / (view.toX - view.fromX)
  const sy = view.height / (view.toY - view.fromY)
  let d = ""
  let top = ""
  let bottom = ""
  let column = Number.NaN
  let from = 0
  let to = 0
  const flush = () => {
    if (column !== column) return
    const y = round((view.toY - to) * sy)
    top += `${top === "" ? "M" : "L"}${column} ${y}h1`
    bottom = `L${column + 1} ${round((view.toY - from) * sy)}h-1${bottom}`
    column = Number.NaN
  }
  const close = () => {
    flush()
    if (top !== "") d += `${top}${bottom}Z`
    top = bottom = ""
  }
  for (let i = first; i < last; i++) {
    const one = low[i]!
    const other = high[i]!
    if (one !== one || other !== other) {
      close()
      continue
    }
    const at = Math.floor((xs[i]! - view.fromX) * sx)
    const less = one < other ? one : other
    const more = one < other ? other : one
    if (at !== column) {
      flush()
      column = at
      from = less
      to = more
      continue
    }
    if (less < from) from = less
    if (more > to) to = more
  }
  close()
  return d
}

/** The space between `low` and `high`. */
export const area = (xs: Column, low: Column, high: Column, view: View, curve: Curve): string => {
  const [first, last] = visible(xs, view)
  if (isDense(first, last, view)) return denseArea(xs, low, high, first, last, view)
  const sy = view.height / (view.toY - view.fromY)
  let d = ""
  eachRun(xs, high, first, last, view, (x, y, from) => {
    const base = x.map((_, k) => (view.toY - low[from + k]!) * sy)
    const n = x.length
    d += `M${round(x[0]!)} ${round(y[0]!)}${join(x, y, curve)}L${round(x[n - 1]!)} ${round(base[n - 1]!)}${join(x, base, curve, true)}Z`
  })
  return d
}

export interface BarShape {
  /** The width of a bar, and how far its left side stands from the place of its value, in pixels. */
  readonly width: number
  readonly offset: number
  /** Which bars end round. In a stack only the outermost does. */
  readonly isEnd: (index: number) => boolean
}

/** Bars from `low` to `high`. They end round and stand flat. A value of zero is a thin line, so nobody takes it for a gap. */
export const bars = (xs: Column, low: Column, high: Column, view: View, shape: BarShape): string => {
  const [first, last] = visible(xs, view)
  // Bars thinner than about a pixel cannot be told apart, so they are drawn as the space that they fill together.
  if (shape.width < 1.5) return denseArea(xs, low, high, first, last, view)
  const sx = view.width / (view.toX - view.fromX)
  const sy = view.height / (view.toY - view.fromY)
  let d = ""
  for (let i = first; i < last; i++) {
    const from = low[i]!
    const to = high[i]!
    if (from !== from || to !== to) continue
    const x = (xs[i]! - view.fromX) * sx + shape.offset
    const y = (view.toY - from) * sy
    const isUp = to >= from
    const isEnd = shape.isEnd(i)
    const length = Math.max(1.5, Math.abs(to - from) * sy)
    // Two parts of a stack have two pixels between them.
    const height = isEnd ? length : Math.max(0.5, length - 2)
    const r = isEnd ? Math.min(4, shape.width / 2, height) : 0
    const up = isUp ? -1 : 1
    d += `M${round(x)} ${round(y)}v${round(up * (height - r))}`
    if (r > 0) d += `q0 ${round(up * r)} ${round(r)} ${round(up * r)}h${round(shape.width - 2 * r)}q${round(r)} 0 ${round(r)} ${round(-up * r)}`
    else d += `h${round(shape.width)}`
    d += `v${round(-up * (height - r))}Z`
  }
  return d
}

/** One dot for each value, as a line of no length with round ends. Dots on the same pixel are drawn once. */
export const dots = (xs: Column, ys: Column, view: View): string => {
  const [first, last] = visible(xs, view)
  const sx = view.width / (view.toX - view.fromX)
  const sy = view.height / (view.toY - view.fromY)
  const across = Math.ceil(view.width) + 1
  const seen = last - first > 2000 ? new Uint8Array(across * (Math.ceil(view.height) + 1)) : undefined
  let d = ""
  for (let i = first; i < last; i++) {
    const y = ys[i]!
    if (y !== y || xs[i]! < view.fromX || xs[i]! > view.toX || y < view.fromY || y > view.toY) continue
    const px = (xs[i]! - view.fromX) * sx
    const py = (view.toY - y) * sy
    if (seen === undefined) {
      d += `M${round(px)} ${round(py)}h0`
      continue
    }
    const cell = Math.round(py) * across + Math.round(px)
    if (seen[cell] === 1) continue
    seen[cell] = 1
    d += `M${Math.round(px)} ${Math.round(py)}h0`
  }
  return d
}

/** The lowest and the highest known value between two indexes, or `undefined` when there is none. */
export const extent = (ys: Column, first: number, last: number): readonly [number, number] | undefined => {
  let low = Number.POSITIVE_INFINITY
  let high = Number.NEGATIVE_INFINITY
  for (let i = first; i < last; i++) {
    const y = ys[i]!
    if (y < low) low = y
    if (y > high) high = y
  }
  return low <= high ? [low, high] : undefined
}
