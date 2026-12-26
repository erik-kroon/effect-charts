// Makes docs/looks.png, the picture of some looks, and docs/parts.png, that of some designs: `node demo/looks.mjs` and `node demo/looks.mjs parts`.
import { build } from "esbuild"
import { mkdirSync, writeFileSync } from "node:fs"
import { launch } from "../test/browser/chrome.mjs"

const name = process.argv[2] ?? "looks"
const at = (file) => new URL(file, import.meta.url).pathname
mkdirSync(at("out"), { recursive: true })
await build({ entryPoints: [at(`${name}.ts`)], bundle: true, minify: true, format: "iife", conditions: ["production"], outfile: at(`out/${name}.js`), logLevel: "error" })
await build({ entryPoints: [at("../src/charts.css")], bundle: true, outdir: at("out"), logLevel: "error" })
writeFileSync(at(`out/${name}.html`), `<!doctype html><html lang="en"><meta charset="utf-8"><title>Looks</title><link rel="stylesheet" href="charts.css"><style>
  body { margin: 0; font-family: system-ui; color-scheme: light }
  main { display: grid; grid-template-columns: 1fr 1fr }
  .look { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 28px; padding: 16px 20px 18px; background: #fff; color: #191919; --chart-height: 9rem }
  .look h2 { grid-column: 1 / -1; margin: 0; font: 600 12px ui-monospace, monospace }
  .dark { color-scheme: dark; background: #191919; color: #efefef }
  .forest { background: #faf7f0 }
  .forest.dark { background: #10201a }
  .shadcn {
    --chart-1: oklch(0.646 0.222 41.116); --chart-2: oklch(0.6 0.118 184.704); --chart-3: oklch(0.398 0.07 227.392); --chart-4: oklch(0.828 0.189 84.429); --chart-5: oklch(0.769 0.188 70.08);
    --border: oklch(0.922 0 0); --chart-grid: var(--border)
  }
  main:has(.terminal) .look { grid-template-columns: minmax(0, 1fr) }
  main:has(.terminal) .look h2 { grid-column: auto }
  .average { color: #7a7a7a }
  .names { display: flex; gap: 6px; margin-bottom: 10px }
  .names button { display: flex; gap: 6px; align-items: center; padding: 2px 10px; border: 1px solid #ddd; border-radius: 99px; background: none; color: inherit; font: inherit }
  .names button[aria-pressed="false"] { opacity: 0.4 }
  .terminal { color-scheme: dark; background: #000; color: #ddd; --chart-surface: #000; --chart-grid: #1c1c1c }
  .terminal .ec-tick { font-family: ui-monospace, monospace }
  .paper { background: #f6f1e7; font-family: Georgia, serif; --chart-surface: #f6f1e7; --chart-grid: #ddd4c2; --chart-quiet: #5b5346; --chart-text: 13px }
  .paper .ec-label { fill: currentColor; font-weight: 700 }
  .bare .ec-grid, .bare .ec-y { display: none }
</style><div id="app"></div><script src="${name}.js"></script></html>`)
const browser = await launch()
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1.25 })).newPage()
page.on("pageerror", (error) => { throw error })
await page.goto(`file://${at(`out/${name}.html`)}`)
await page.locator(".ec-plot").nth(name === "looks" ? 15 : 5).waitFor()
if (name === "parts") await page.locator(".terminal .ec-plot").hover({ position: { x: 260, y: 60 } })
await page.waitForTimeout(200)
await page.locator("main").screenshot({ path: at(`../docs/${name}.png`) })
await browser.close()
