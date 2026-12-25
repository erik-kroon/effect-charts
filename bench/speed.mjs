// The limits of PLAN.md for speed and size. Run it on a computer that does nothing else: `node bench/speed.mjs`.
import { build } from "esbuild"
import { mkdirSync, writeFileSync } from "node:fs"
import { gzipSync } from "node:zlib"
import { rolldown } from "rolldown"
import { launch } from "../test/browser/chrome.mjs"

const at = (file) => new URL(file, import.meta.url).pathname
let failed = 0
const gate = (what, value, most, unit) => {
  if (!(value <= most)) failed++
  console.log(`${value <= most ? "ok   " : "OVER "} ${what.padEnd(66)} ${value.toFixed(1).padStart(7)} ${unit}, at most ${most}`)
}

mkdirSync(at("out"), { recursive: true })
// As an app ships it: without the checks that Effect UI does for an author.
await build({ entryPoints: [at("page.ts")], bundle: true, minify: true, format: "iife", conditions: ["production"], outfile: at("out/page.js"), logLevel: "error" })
await build({ entryPoints: [at("../src/charts.css")], bundle: true, minify: true, outdir: at("out"), logLevel: "error" })
writeFileSync(at("out/index.html"), `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="charts.css"><body style="width:640px"><script src="page.js"></script>`)

/** As Vite builds it: with Rolldown, which comes with Vitest here. */
const size = async (code) => {
  writeFileSync(at("out/entry.ts"), code)
  const bundle = await rolldown({ input: at("out/entry.ts"), external: [/^effect(\/|$)/], logLevel: "silent" })
  const { output } = await bundle.generate({ format: "esm", minify: true })
  return output.reduce((sum, { code = "" }) => sum + gzipSync(code).length, 0) / 1024
}
gate("a finished chart of lines, gzip, without Effect", await size(`import { Chart, Figure } from "../../src/index.ts"; export const make = Chart.make, time = Chart.time, line = Chart.line; export { Figure }`), 23.5, "KiB")
gate("the same with every kind of mark", await size(`export { Chart, Figure } from "../../src/index.ts"`), 25.5, "KiB")

const browser = await launch()
const page = await browser.newPage()
page.on("pageerror", (error) => { failed++; console.log("ERROR", String(error)) })
await page.goto(`file://${at("out/index.html")}`)
const run = (name, ...input) => page.evaluate(([name, input]) => window.speed[name](...input), [name, input])
const session = await page.context().newCDPSession(page)
// The time that the main thread worked, with painting and collecting garbage. Other programs on the computer hardly change it.
await session.send("Performance.enable", { timeDomain: "threadTicks" })
const worked = async () => (await session.send("Performance.getMetrics")).metrics.find(({ name }) => name === "TaskDuration").value * 1000
const moves = async (...input) => {
  await run("hold", ...input)
  const before = await worked()
  const result = await run("moves")
  return { ...result, work: ((await worked()) - before) / 90 }
}

const many = await run("mount", 20, 145, 9)
gate("20 finished charts of 3 x 145 mount", many.p50, 5, "ms")
const move = await moves(20, 145, false)
gate("a pointer moves over 1 of 20 charts, the work of a move", move.work, 1, "ms")
gate("a pointer moves over 1 of 20 charts, 95 of 100 times", move.p95, 2, "ms")
// 20 charts under each other. The ones out of sight have to draw nothing, and the ones in sight have to follow.
const page20 = await moves(20, 145, true)
if (page20.charts < 2 || page20.charts > 8) { failed++; console.log(`OVER  ${page20.charts} of 20 charts followed, and about four can be seen`) }
gate("one cursor on a page of 20 charts, the work of a move", page20.work, 2, "ms")
gate("one cursor on a page of 20 charts, 95 of 100 times", page20.p95, 2, "ms")
// The hardest case: all 20 on one large screen.
await page.setViewportSize({ width: 1600, height: 1000 })
await page.addStyleTag({ content: "body { width: 1600px !important } body > div > * { display: grid; grid-template-columns: repeat(5, 1fr); gap: 16px } .ec-figure { --chart-height: 8rem }" })
const wall = await moves(20, 145, true)
if (wall.charts !== 20) { failed++; console.log(`OVER  only ${wall.charts} of 20 charts followed`) }
gate("one cursor on 20 charts that can all be seen, the work of a move", wall.work, 3, "ms")
await page.reload()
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
