// Blood (native) against plain JavaScript, on the hot loop of a line chart: the lowest and highest value of each pixel column.
// Run with bun (it can call a C library): bun bench/kernel.mjs path/to/libplot.dylib. With node, only the JavaScript runs.
const parts = 800
const minmax = (ys, out) => {
  const n = ys.length
  let i = 0
  for (let p = 0; p < parts; p++) {
    const stop = Math.floor(((p + 1) * n) / parts)
    let lo = Infinity
    let hi = -Infinity
    for (; i < stop; i++) {
      const y = ys[i]
      if (y < lo) lo = y
      if (y > hi) hi = y
    }
    out[p * 2] = lo
    out[p * 2 + 1] = hi
  }
}
const median = (f, runs = 41) => {
  for (let i = 0; i < 20; i++) f()
  const times = Array.from({ length: runs }, () => { const t = performance.now(); f(); return performance.now() - t }).sort((a, b) => a - b)
  return times[runs >> 1].toFixed(3)
}
let blood
if (globalThis.Bun && process.argv[2]) {
  const { dlopen, ptr } = await import("bun:ffi")
  const lib = dlopen(process.argv[2], { plot_minmax: { args: ["ptr", "u64", "ptr", "u64"], returns: "u32" } })
  blood = (ys, out) => lib.symbols.plot_minmax(ptr(ys), ys.length, ptr(out), out.length)
}
for (const n of [1_000, 10_000, 100_000, 1_000_000, 10_000_000]) {
  const ys = new Float64Array(n)
  let v = 0
  for (let i = 0; i < n; i++) ys[i] = v += Math.sin(i * 12.9898) * 0.5
  const out = new Float64Array(parts * 2)
  const js = median(() => minmax(ys, out), n > 1e6 ? 11 : 41)
  let native = "-"
  if (blood) {
    const other = new Float64Array(parts * 2)
    native = median(() => blood(ys, other), n > 1e6 ? 11 : 41)
    for (let i = 0; i < out.length; i++) if (n >= parts && other[i] !== out[i]) throw new Error(`differs at ${i}`)
  }
  const copy = median(() => new Float64Array(ys), n > 1e6 ? 11 : 41)
  console.log(String(n).padStart(9), "js ms", js, "| blood native ms", native, "| one copy of the data ms", copy)
}
