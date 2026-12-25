import { build } from "esbuild"; import { chromium } from "playwright-core"; import { writeFileSync } from "node:fs"
await build({ entryPoints: ["page.js"], bundle: true, format: "iife", outfile: "out/page.js", minify: true, target: "es2023", nodePaths: ["node_modules"], logLevel: "error" })
writeFileSync("out/index.html", `<!doctype html><meta charset=utf8><body><script src="page.js"></script>`)
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ["--single-process", "--no-sandbox"] }).catch(() => chromium.launch({ executablePath: process.env.CHROME }))
const p = await b.newPage(); p.on("pageerror", (e) => console.log("ERR", String(e).slice(0, 300))); p.on("console", (m) => m.type() === "error" && console.log("LOG", m.text().slice(0, 300)))
await p.goto("file://" + process.cwd() + "/out/index.html")
const f = (x) => (x === undefined ? "-" : x.toFixed(2)).padStart(9)
console.log("20 charts x 145 buckets x 3 series: mount ms, DOM nodes")
for (const n of ["core", "uplot", "tanstackSvg", "tanstackCanvas", "viz"]) { const r = await p.evaluate(([n]) => window.many(n, 145, 20, 9), [n]).catch((e) => ({ err: String(e).slice(0, 200) })); console.log(n.padEnd(16), r.err ?? f(r.mount) + String(r.nodes).padStart(7)) }
const e = await p.evaluate(() => window.eui(145, 20, 9)).catch((e) => ({ err: String(e).slice(0, 300) })); console.log("core in Effect UI", e.err ?? f(e.mount) + "  hover message to DOM ms" + f(e.hoverAfterFrame))
for (const [n, runs] of [[1000, 15], [10000, 9], [100000, 5], [1000000, 3]]) { console.log(`one chart, 3 series x ${n}: mount js, mount to painted, update js`); for (const l of ["core", "uplot", "tanstackSvg", "tanstackCanvas", "viz", "vizDown"]) { if (n > 1e5 && (l.startsWith("tan") || l === "viz")) continue; const r = await p.evaluate(([l, n, runs]) => window.one(l, n, runs), [l, n, runs]).catch((e) => ({ err: String(e).slice(0, 200) })); console.log(l.padEnd(16), r.err ?? f(r.mount) + f(r.painted) + f(r.update)) } }
await b.close()
