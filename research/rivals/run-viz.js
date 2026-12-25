import { compilePlot, columnTable } from "@opsydyn/foldkit-viz/plot"
import { plotSvg } from "@opsydyn/foldkit-viz/svg/plot"
import { W, H, colors } from "./data.js"
const html = ({ xs, ys }, ds) => { const data = columnTable({ t: xs, a: ys[0], b: ys[1], c: ys[2] }); return plotSvg(compilePlot({ width: W, height: H, data, marks: ["a", "b", "c"].map((y, i) => ({ mark: "line", x: "t", y, stroke: { value: colors[i] }, ...(ds ? { transform: { type: "downsample", method: "m4", width: W } } : {}) })) })) }
const make = (ds) => ({ mount: (el, d) => { el.innerHTML = html(d, ds); return { update: (d2) => { el.innerHTML = html(d2, ds) } } } })
export const viz = make(false)
export const vizDown = make(true)
