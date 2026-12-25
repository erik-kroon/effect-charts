// Compares this library with others at the same job. `npm install` in this folder, then `node run.mjs`. The numbers are the time that
// the main thread of Chrome worked, with painting and collecting garbage, so other programs on the computer hardly change them.
import { build } from "esbuild"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { launch } from "../../test/browser/chrome.mjs"

const at = (file) => new URL(file, import.meta.url).pathname
mkdirSync(at("out"), { recursive: true })
await build({
  entryPoints: [at("page.js")], bundle: true, minify: !process.env.PLAIN, format: "iife", outfile: at("out/page.js"), logLevel: "error",
  // Each as an app ships it. React reads the first, and Effect UI the second: without it, it checks the page as an author wants it to.
  define: { "process.env.NODE_ENV": `"production"` }, conditions: ["production"], alias: { "effect-charts": at("../../src/index.ts") }
})
await build({ entryPoints: [at("../../src/charts.css")], bundle: true, outdir: at("out"), logLevel: "error" })
writeFileSync(at("out/charts.css"), readFileSync(at("out/charts.css"), "utf8") + readFileSync(at("node_modules/uplot/dist/uPlot.min.css"), "utf8"))
writeFileSync(at("out/index.html"), `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="charts.css"><style>
body { margin: 0; font: 12px system-ui } .grid { display: grid; grid-template-columns: repeat(4, 380px); gap: 8px } .grid .grid { grid-column: 1 / -1 } .ec-figure { --chart-height: 130px }</style><body><script src="page.js"></script>`)

const browser = await launch()
const open = async () => {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1200 } })
  const page = await context.newPage()
  const problems = []
  page.on("pageerror", (error) => problems.push(String(error)))
  await page.goto(`file://${at("out/index.html")}`)
  const session = await context.newCDPSession(page)
  await session.send("Performance.enable", { timeDomain: "threadTicks" })
  const work = async (run) => {
    const now = async () => (await session.send("Performance.getMetrics")).metrics.find(({ name }) => name === "TaskDuration").value * 1000
    const before = await now()
    await run()
    return (await now()) - before
  }
  return { page, problems, work, close: () => context.close() }
}
const middle = (all) => all.sort((one, other) => one - other)[Math.floor(all.length / 2)]
const { linkable, names } = await (async () => {
  const { close, page } = await open()
  const found = await page.evaluate(() => ({ names: window.rivals.names, linkable: window.rivals.linkable }))
  await close()
  return found
})()

/** What one job costs a library: a new page for each run, and the middle of the runs. */
const job = async (name, { count, hasStarted = false, isLinked = false, moves = 0, rows, runs = 5 }) => {
  const all = []
  for (let run = 0; run < runs; run++) {
    const { close, page, problems, work } = await open()
    await page.evaluate(([count, rows]) => window.rivals.prepare(count, rows), [count, rows])
    if (hasStarted) await page.evaluate((name) => window.rivals.start(name), name)
    const mount = () => page.evaluate(([name, isLinked]) => window.rivals.mount(name, isLinked), [name, isLinked])
    if (moves === 0) all.push(await work(mount))
    else {
      await mount()
      await page.evaluate(() => window.rivals.move(20))
      all.push((await work(() => page.evaluate((moves) => window.rivals.move(moves), moves))) / moves)
    }
    if (process.env.SHOW && run === 0) await page.screenshot({ path: at(`out/${name} ${count} ${rows} ${moves}.png`) })
    if (problems.length > 0) throw new Error(`${name}: ${problems[0]}`)
    await close()
  }
  return middle(all)
}

const only = process.argv[2]?.split(",")
const jobs = [
  ["20 charts of 3 x 145 values appear", { count: 20, rows: 145 }],
  ["the same, on a page that has a chart already", { count: 20, rows: 145, hasStarted: true }],
  ["1 chart of 3 x 10,000 values appears", { count: 1, rows: 10_000 }],
  ["1 chart of 3 x 100,000 values appears", { count: 1, rows: 100_000, runs: 3 }],
  ["1 chart, one move of the pointer", { count: 1, rows: 145, moves: 60 }],
  ["20 linked charts, one move of the pointer", { count: 20, rows: 145, moves: 60, isLinked: true }]
]
const shown = names.filter((name) => only === undefined || only.includes(name))
console.log(["ms".padEnd(44), ...shown.map((name) => name.padStart(16))].join(""))
for (const [what, options] of jobs) {
  const cells = []
  for (const name of shown) cells.push(options.isLinked && !linkable.includes(name) ? "-" : (await job(name, options)).toFixed(options.moves ? 2 : 1))
  console.log([what.padEnd(44), ...cells.map((cell) => cell.padStart(16))].join(""))
}
await browser.close()
