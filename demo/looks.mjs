// Makes docs/looks.png, the picture of some looks: `node demo/looks.mjs`.
import { build } from "esbuild"
import { mkdirSync, writeFileSync } from "node:fs"
import { launch } from "../test/browser/chrome.mjs"

const at = (file) => new URL(file, import.meta.url).pathname
mkdirSync(at("out"), { recursive: true })
await build({ entryPoints: [at("looks.ts")], bundle: true, minify: true, format: "iife", conditions: ["production"], outfile: at("out/looks.js"), logLevel: "error" })
await build({ entryPoints: [at("../src/charts.css")], bundle: true, outdir: at("out"), logLevel: "error" })
writeFileSync(at("out/looks.html"), `<!doctype html><html lang="en"><meta charset="utf-8"><title>Looks</title><link rel="stylesheet" href="charts.css"><style>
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
  .bare .ec-grid, .bare .ec-y { display: none }
</style><div id="app"></div><script src="looks.js"></script></html>`)
const browser = await launch()
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1.25 })).newPage()
page.on("pageerror", (error) => { throw error })
await page.goto(`file://${at("out/looks.html")}`)
await page.locator(".ec-plot").nth(15).waitFor()
await page.waitForTimeout(200)
await page.locator("main").screenshot({ path: at("../docs/looks.png") })
await browser.close()
