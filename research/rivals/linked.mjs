import { build } from "esbuild"; import { chromium } from "playwright-core"; import { writeFileSync } from "node:fs"
await build({ entryPoints: ["linked.js"], bundle: true, format: "iife", outfile: "out/linked.js", minify: true, logLevel: "error", nodePaths: ["node_modules"] })
writeFileSync("out/linked.html", `<!doctype html><meta charset=utf8><body><script src="linked.js"></script>`)
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ["--single-process", "--no-sandbox"] }); const p = await b.newPage(); p.on("pageerror", (e) => console.log("ERR", String(e).slice(0, 300)))
await p.goto("file://" + process.cwd() + "/out/linked.html")
for (const [n, c] of [[145, 20], [145, 50], [10000, 20]]) console.log(`one cursor on ${c} charts x ${n}`, JSON.stringify(await p.evaluate(([n, c]) => window.linked(n, c), [n, c])))
await b.close()
