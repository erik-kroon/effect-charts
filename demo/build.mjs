import { build } from "esbuild"
const at = (file) => new URL(file, import.meta.url).pathname
await build({ entryPoints: { main: at("main.ts") }, bundle: true, minify: true, format: "iife", outdir: at("out"), logLevel: "error" })
await build({ entryPoints: { main: at("../src/charts.css") }, bundle: true, minify: true, outdir: at("out"), logLevel: "error" })
