// Uses the package as a stranger does: in an empty app, outside of this repository. `node tools/try.mjs`, with EFFECT as the version of Effect.
// It installs, checks the types of every example in the guide, builds with Vite, draws on a server, and opens the page in a browser.
import { execFileSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, extname, join } from "node:path"
import assert from "node:assert/strict"
import { launch } from "../test/browser/chrome.mjs"

const root = new URL("..", import.meta.url).pathname
const effect = process.env.EFFECT ?? "4.2.2"
const app = mkdtempSync(join(tmpdir(), "an-empty-app-"))
const run = (command, args, options = {}) => execFileSync(command, args, { cwd: app, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8", ...options })
const step = (what) => console.log(`ok    ${what}`)
try {
  run(process.execPath, [`${root}tools/package.mjs`])
  const [{ filename }] = JSON.parse(run("npm", ["pack", "--json", "--pack-destination", app], { cwd: `${root}out/package` }))
  step(`${filename} is packed`)

  writeFileSync(join(app, "package.json"), JSON.stringify({ name: "an-empty-app", private: true, type: "module" }))
  run("npm", ["install", "--no-audit", "--no-fund", "--ignore-scripts", `effect@${effect}`, `./${filename}`, "vite@8", "typescript@7.0.2"])
  const own = join(app, "node_modules/effect-charts")
  for (const each of ["dist/index.js", "dist/index.d.ts", "dist/charts.css", "docs/guide.md", "skills/effect-charts/SKILL.md", "llms.txt"]) assert.ok(existsSync(join(own, each)), each)
  for (const each of ["README.md", "CHANGELOG.md", "llms.txt", "docs/guide.md", "skills/effect-charts/SKILL.md"]) {
    for (const [, to] of readFileSync(join(own, each), "utf8").matchAll(/\]\((?!https?:|#)([^)#]+)/g)) assert.ok(existsSync(join(own, dirname(each), to)), `${each} links to ${to}, which is not in the package`)
  }
  step(`it installs beside effect ${effect}, and its documents link to what is there`)

  mkdirSync(join(app, "src"))
  for (const each of ["dashboard", "finished", "from-json", "looks", "on-demand", "other-kinds", "own-look", "parts", "pieces", "start"]) cpSync(`${root}examples/${each}.ts`, join(app, `src/${each}.ts`))
  writeFileSync(join(app, "src/main.ts"), `
import { Effect, Layer, Schema } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { Chart, Figure, Notes, zoom } from "effect-charts"
import "effect-charts/charts.css"

const chart = Chart.make([3, 1, 4, 1, 5], {
  x: Chart.category((_, i) => \`Day \${i + 1}\`),
  marks: [Chart.line({ name: "Orders", y: (value) => value }), Chart.bar({ name: "Returns", y: (value) => value / 2 })],
  notes: Notes.make({ rules: [{ name: "Goal", y: 4 }] })
})
const App = Html.component({ name: "App", model: Schema.Null, message: Schema.Never }).make({
  init: () => null, update: ($) => $.model, view: (h) => h.main.children(Figure(h, { props: { chart, label: "Orders", zoom } }))
})
BrowserHost.mount(App, {}, document.body).pipe(Layer.launch, Effect.runFork)
`)
  writeFileSync(join(app, "src/css.d.ts"), `declare module "*.css"\n`)
  writeFileSync(join(app, "index.html"), `<!doctype html><meta charset="utf-8"><title>App</title><body><script type="module" src="/src/main.ts"></script>`)
  for (const [module, moduleResolution] of [["ESNext", "Bundler"], ["NodeNext", "NodeNext"]]) {
    // The types of the package itself are checked too: an app can have that on.
    writeFileSync(join(app, "tsconfig.json"), JSON.stringify({
      compilerOptions: { target: "ES2023", lib: ["ES2023", "DOM", "DOM.Iterable"], module, moduleResolution, strict: true, noEmit: true, allowImportingTsExtensions: true, skipLibCheck: false, types: [] },
      include: ["src"]
    }))
    run("npx", ["tsc"], { stdio: "inherit" })
    step(`every example compiles, as ${moduleResolution} finds modules`)
  }

  writeFileSync(join(app, "server.mjs"), `
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { Chart, Figure, Svg } from "effect-charts"
import * as Alone from "effect-charts/Chart"
const chart = Chart.make([1, 2, 3], { x: Chart.number((_, i) => i), marks: [Chart.line({ name: "A", y: (value) => value })] })
const { html } = await Effect.runPromise(HtmlServer.renderToHtml(Figure, { chart, label: "On a server" }, { budget: 0 }))
if (!html.includes("ec-line") || html.includes("style=") || !Svg.chart(chart, { title: "T" }).startsWith("<svg") || Alone.make !== Chart.make) throw new Error(html)
`)
  run(process.execPath, ["server.mjs"])
  step("Node draws it as a page and as an image")

  run("npx", ["vite", "build", "--logLevel", "error"])
  const files = join(app, "dist")
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" }
  const browser = await launch()
  const page = await browser.newPage()
  const problems = []
  page.on("pageerror", (error) => problems.push(String(error)))
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()))
  await page.route("http://app.test/**", (route) => {
    const path = new URL(route.request().url()).pathname
    const file = join(files, path === "/" ? "index.html" : path)
    return existsSync(file) ? route.fulfill({ body: readFileSync(file), contentType: types[extname(file)] ?? "application/octet-stream" }) : route.fulfill({ status: 404 })
  })
  await page.goto("http://app.test/")
  await page.locator(".ec-marks .ec-line").waitFor()
  await page.locator(".ec-plot").hover()
  await page.locator(".ec-reading").waitFor()
  assert.match(await page.locator(".ec-reading").innerText(), /Orders\s+4/)
  assert.deepEqual(problems.filter((each) => !each.includes("404")), [])
  await browser.close()
  step("Vite builds it, and a browser shows it and reads a row")
} finally {
  if (process.env.KEEP) console.log(app)
  else rmSync(app, { recursive: true, force: true })
}
