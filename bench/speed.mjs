// The limits of PLAN.md for speed and size. Run it on a computer that does nothing else: `node bench/speed.mjs`.
import { build } from "esbuild"
import { mkdirSync, writeFileSync } from "node:fs"
import { gzipSync } from "node:zlib"
import { launch } from "../test/browser/chrome.mjs"

const at = (file) => new URL(file, import.meta.url).pathname
let failed = 0
const gate = (what, value, most, unit) => {
  if (!(value <= most)) failed++
  console.log(`${value <= most ? "ok   " : "OVER "} ${what.padEnd(66)} ${value.toFixed(1).padStart(7)} ${unit}, at most ${most}`)
}

mkdirSync(at("out"), { recursive: true })
await build({ entryPoints: [at("page.ts")], bundle: true, minify: true, format: "iife", outfile: at("out/page.js"), logLevel: "error" })
await build({ entryPoints: [at("../src/charts.css")], minify: true, outdir: at("out"), logLevel: "error" })
writeFileSync(at("out/index.html"), `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="charts.css"><body style="width:640px"><script src="page.js"></script>`)

const size = async (contents) => {
  const { outputFiles: [file] } = await build({ stdin: { contents, resolveDir: at("..") }, bundle: true, minify: true, format: "esm", write: false, external: ["effect", "effect/*"], logLevel: "error" })
  return gzipSync(file.contents).length / 1024
}
gate("the finished chart, everything in it, gzip, without Effect", await size(`export { Chart, Figure } from "./src/index.ts"`), 18, "KiB")
gate("the behaviour and the core alone", await size(`export { Plot } from "./src/index.ts"; export { make, time, line } from "./src/Chart.ts"`), 15, "KiB")

const browser = await launch()
const page = await browser.newPage()
page.on("pageerror", (error) => { failed++; console.log("ERROR", String(error)) })
await page.goto(`file://${at("out/index.html")}`)
const run = (name, ...input) => page.evaluate(([name, input]) => window.speed[name](...input), [name, input])
const session = await page.context().newCDPSession(page)
await session.send("Performance.enable")
const counted = async () => {
  const { metrics } = await session.send("Performance.getMetrics")
  return ["ScriptDuration", "RecalcStyleDuration", "LayoutDuration"].reduce((sum, each) => sum + metrics.find(({ name }) => name === each).value * 1000, 0)
}
/** What Chrome itself counts as work for each move: script, style and layout. On a busy computer the clock says much more. */
const moves = async (...input) => {
  const before = await counted()
  const result = await run("move", ...input)
  return { ...result, work: ((await counted()) - before) / 90 }
}

const many = await run("mount", 20, 145, 9)
gate("20 finished charts of 3 x 145 mount", many.p50, 5, "ms")
const move = await moves(20, 145, false)
gate("a pointer moves over 1 of 20 charts, the work of a move", move.work, 1, "ms")
gate("a pointer moves over 1 of 20 charts, 95 of 100 times", move.p95, 2, "ms")
const linked = await moves(20, 145, true)
if (linked.charts !== 20) { failed++; console.log(`OVER  only ${linked.charts} of 20 charts followed`) }
gate("one cursor moves on all 20 charts, the work of a move", linked.work, 2, "ms")
gate("one cursor moves on all 20 charts, 95 of 100 times", linked.p95, 2, "ms")
for (const [rows, most] of [[10_000, 2], [100_000, 5], [1_000_000, 16]]) {
  const { newData, zoom, zoomToHalf } = await run("scene", rows)
  gate(`3 x ${rows.toLocaleString("en")} new values become paths`, newData, most, "ms")
  gate(`3 x ${rows.toLocaleString("en")}, one step of a zoom, nearly all in view`, zoom, most, "ms")
  gate(`3 x ${rows.toLocaleString("en")}, one step of a zoom, half in view`, zoomToHalf, most, "ms")
}
const huge = await run("mount", 1, 1_000_000, 3)
gate("1 finished chart of 3 x 1,000,000 mounts", huge.p50, 16, "ms")
await browser.close()
console.log(failed === 0 ? "every limit held" : `${failed} over the limit`)
process.exit(failed === 0 ? 0 : 1)
