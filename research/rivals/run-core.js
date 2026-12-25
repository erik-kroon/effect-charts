import { line, extent } from "../path.ts"
import { ticks, timeTicks, timeTexts, numberTexts } from "../scale.ts"
import { W, H, colors } from "./data.js"
const scene = ({ xs, ys }) => {
  let lo = 0, hi = 0
  for (const y of ys) { const e = extent(y, 0, y.length); if (e[1] > hi) hi = e[1] }
  const v = { width: W, height: H, fromX: xs[0], toX: xs[xs.length - 1], fromY: lo, toY: hi }
  return { d: ys.map((y) => line(xs, y, v, "straight")), yt: numberTexts(ticks(lo, hi, 5), "en"), xt: timeTexts(timeTicks(v.fromX, v.toX, 6), "en") }
}
export const core = {
  mount: (el, data) => { const s = scene(data); el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">${s.d.map((d, i) => `<path d="${d}" stroke="${colors[i]}" stroke-width="2"/>`).join("")}</svg><div>${s.yt.map((t) => `<span>${t}</span>`).join("")}${s.xt.map((t) => `<span>${t}</span>`).join("")}</div>`; return { update: (d2) => { const s2 = scene(d2); el.querySelectorAll("path").forEach((p, i) => p.setAttribute("d", s2.d[i])) } } },
}
