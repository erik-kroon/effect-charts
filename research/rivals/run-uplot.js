import uPlot from "uplot"
import { W, H, colors } from "./data.js"
export const uplot = { mount: (el, { xs, ys }) => { const u = new uPlot({ width: W, height: H, ms: 1, series: [{}, ...colors.map((stroke) => ({ stroke, width: 2 }))] }, [xs, ...ys], el); return { u, update: (d) => u.setData([d.xs, ...d.ys]) } } }
