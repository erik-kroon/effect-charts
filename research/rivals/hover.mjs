import { build } from "esbuild"; import { chromium } from "playwright-core"; import { writeFileSync } from "node:fs"
await build({ entryPoints: ["hover.js"], bundle: true, format: "iife", outfile: "out/hover.js", minify: true, logLevel: "error" })
writeFileSync("out/hover.html", `<!doctype html><meta charset=utf8><body><script src="hover.js"></script>`)
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ["--single-process", "--no-sandbox"] }); const p = await b.newPage(); p.on("pageerror", (e) => console.log("ERR", String(e).slice(0, 300)))
await p.goto("file://" + process.cwd() + "/out/hover.html")
for (const [l, n] of [["eui", 145], ["uplot", 145], ["tanstackSvg", 145], ["tanstackCanvas", 145], ["eui", 10000], ["uplot", 10000], ["tanstackSvg", 10000]]) console.log("hover 1 of 20 charts", l.padEnd(15), String(n).padStart(6), JSON.stringify(await p.evaluate(([l, n]) => window.hover(l, n), [l, n]).catch((e) => String(e).slice(0, 200))))
await b.close()
