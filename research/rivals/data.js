export const series = 3
const cache = new Map()
export const columns = (n, seed = 1) => {
  const id = n + ":" + seed
  if (cache.has(id)) return cache.get(id)
  const xs = new Float64Array(n), ys = []
  for (let i = 0; i < n; i++) xs[i] = 1.76e12 + i * 60000
  for (let s = 0; s < series; s++) { const y = new Float64Array(n); let v = 50 + 20 * s; for (let i = 0; i < n; i++) y[i] = v = Math.max(1, v + Math.sin(i * 12.9898 * seed + s) * 2); ys.push(y) }
  const rows = Array.from({ length: n }, (_, i) => ({ t: xs[i], a: ys[0][i], b: ys[1][i], c: ys[2][i] }))
  const r = { xs, ys, rows }; cache.set(id, r); return r
}
export const W = 600, H = 220
export const colors = ["#257de0", "#f47230", "#00b894"]
