// How much each library adds to an app for the same job, with gzip, as Vite bundles it. `npm install` in this folder, then
// `node sizes.mjs`. What the app has anyway is not counted: Effect for ours, and React for Recharts.
import { mkdirSync, writeFileSync } from "node:fs"
import { gzipSync } from "node:zlib"
import { rolldown } from "rolldown"

const at = (file) => new URL(file, import.meta.url).pathname
mkdirSync(at("out"), { recursive: true })
const cases = {
  // uPlot zooms with a drag, so ours has to beside it.
  "effect-charts, lines and zoom": `import { Chart, Figure, zoom } from "../../../src/index.ts"; export const make = Chart.make, time = Chart.time, line = Chart.line; export { Figure, zoom }`,
  "effect-charts, lines": `import { Chart, Figure } from "../../../src/index.ts"; export const make = Chart.make, time = Chart.time, line = Chart.line; export { Figure }`,
  "effect-charts, all of a chart": `import { Chart, Figure, Notes, zoom } from "../../../src/index.ts"; export const notes = Notes.make; export { Chart, Figure, zoom }`,
  uPlot: `export { default } from "uplot"`,
  "TanStack Charts": `export { defineChart, lineY } from "@tanstack/charts"; export { mountChart } from "@tanstack/charts/dom"; export { scaleLinear } from "@tanstack/charts/scales/linear"; export { tooltip } from "@tanstack/charts/tooltip"`,
  "Chart.js": `import { Chart, LineController, LineElement, PointElement, LinearScale, TimeScale, Tooltip, Legend, Decimation } from "chart.js"; Chart.register(LineController, LineElement, PointElement, LinearScale, TimeScale, Tooltip, Legend, Decimation); export { Chart }`,
  Recharts: `export { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts"`,
  ECharts: `import * as echarts from "echarts/core"; import { LineChart } from "echarts/charts"; import { GridComponent, TooltipComponent, LegendComponent } from "echarts/components"; import { CanvasRenderer } from "echarts/renderers"; echarts.use([LineChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer]); export { echarts }`
}
for (const [name, code] of Object.entries(cases)) {
  writeFileSync(at("out/entry.ts"), code)
  const bundle = await rolldown({
    input: at("out/entry.ts"), external: [/^effect(\/|$)/, /^react(-dom)?(\/|$)/], logLevel: "silent",
    transform: { define: { "process.env.NODE_ENV": `"production"` } }
  })
  const { output } = await bundle.generate({ format: "esm", minify: true })
  console.log(name.padEnd(32), `${(output.reduce((sum, { code = "" }) => sum + gzipSync(code).length, 0) / 1024).toFixed(1)} KiB`)
}
