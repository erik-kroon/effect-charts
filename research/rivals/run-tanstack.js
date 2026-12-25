import { mountChart } from "@tanstack/charts/dom"
import { mountCanvasChart } from "@tanstack/charts/canvas"
import { defineChart, lineY } from "@tanstack/charts"
import { scaleLinear } from "@tanstack/charts/scales/linear"
import { W, H, colors } from "./data.js"
const def = ({ rows }) => defineChart({ marks: ["a", "b", "c"].map((k, i) => lineY(rows, { x: "t", y: k, stroke: colors[i] })), scales: { x: { scale: scaleLinear }, y: { scale: scaleLinear, nice: true, grid: true } } })
const make = (mount) => ({ mount: (el, data) => { const o = (d) => ({ definition: def(d), width: W, height: H, ariaLabel: "x" }); const host = mount(el, o(data)); return { update: (d) => host.update(o(d)) } } })
export const tanstackSvg = make(mountChart)
export const tanstackCanvas = make(mountCanvasChart)
