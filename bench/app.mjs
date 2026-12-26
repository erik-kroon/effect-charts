// What a small app of `effect/ui` gets heavier by, with gzip, as Vite builds it: this library and what it needs of Effect that the app has not got.
// `node bench/app.mjs`
import { gzipSync } from "node:zlib"
import { rolldown } from "rolldown"

const library = new URL("../src/index.ts", import.meta.url).pathname
const here = new URL("app.ts", import.meta.url).pathname

/** An app with a component, a message, a state and a list, as any app has. */
const app = (more, imports = "") => `
import { Effect, Layer, Schema } from "effect"
import { BrowserHost, Html } from "effect/ui/html"
import { Component, UiSchema } from "effect/ui"
${imports}
const Message = UiSchema.TaggedEnum({ Added: { name: Schema.String }, Removed: { index: Schema.Number } })
const App = Html.component({ name: "App", props: Schema.Struct({ title: Schema.String }), model: Schema.Struct({ names: Schema.Array(Schema.String) }), message: Message }).make({
  init: () => ({ names: ["one"] }),
  update: ($, message) => Message.match(message, {
    Added: ({ name }) => $.evolve({ names: [...$.model.names, name] }),
    Removed: ({ index }) => $.evolve({ names: $.model.names.filter((_, i) => i !== index) })
  }),
  view: (h, { names }) => h.main.children(
    h.h1(h.props.title),
    h.button.on("click", Message.Added({ name: "more" })).children("Add"),
    h.ul.children(names.map((name, i) => h.li.key(name + i).on("click", Message.Removed({ index: i })).children(name))),
    ${more}
  )
})
Effect.runFork(Layer.launch(BrowserHost.mount(App, { title: "App" }, document.body)))
void Component`

const chart = `const chart = Chart.make([1, 2, 3], { x: Chart.number((_, i) => i), marks: [Chart.line({ name: "A", y: (value) => value })] })`
const from = JSON.stringify(library)
const cases = [
  ["a chart of lines", app(`Figure(h, { props: { chart, label: "A" } })`, `import { Chart, Figure } from ${from}\n${chart}`)],
  ["the same with zoom and notes", app(`Figure(h, { props: { chart, label: "A", zoom } })`, `import { Chart, Figure, Notes, zoom } from ${from}\n${chart.replace("marks:", `notes: Notes.make({ rules: [{ name: "L", y: 2 }] }), marks:`)}`)],
  ["a dashboard: groups, bars, areas, zoom, notes, money, a zone", app(`PlotGroup(h, { props: { zoom }, view: () => Figure(h, { props: { chart, label: "A" } }) })`,
    `import { Chart, Figure, Format, Notes, PlotGroup, Zone, zoom } from ${from}
const x = Chart.time((_, i) => i * 1000)
const chart = Chart.make([1, 2, 3], { x, zone: Zone.make("Europe/Stockholm"), y: { format: Format.money("sv-SE", "SEK") }, notes: Notes.make({ rules: [{ name: "L", y: 2 }] }),
  marks: [Chart.line({ name: "A", y: (value) => value }), Chart.bar({ name: "B", y: (value) => value }), Chart.area({ name: "C", y: (value) => value })] })`)]
]
// The dashboard is a module of its own, that the browser fetches when a page shows it.
const later = app(`Later(h, { props: {} })`, `const Later = Component.lazy("Later", () => import("./later.ts").then(({ Later }) => Later))`)
const laterModule = `import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { Chart, Figure, Notes, PlotGroup, zoom } from ${from}
${chart}
export const Later = Html.component({ name: "Later", props: Schema.Struct({}), model: Schema.Null, message: Schema.Never }).make({
  init: () => null, update: ($) => $.model, view: (h) => PlotGroup(h, { props: { zoom }, view: () => Figure(h, { props: { chart, label: "A" } }) })
})
export const notes = Notes.make`

const weigh = async (code) => {
  const bundle = await rolldown({
    input: here,
    logLevel: "silent",
    // As a build for the web has it: without the checks that Effect UI does for an author.
    resolve: { conditionNames: ["production", "browser", "import", "module", "default"] },
    transform: { define: { "process.env.NODE_ENV": `"production"` } },
    plugins: [{ name: "app", resolveId: (id) => (id === here ? id : id === "./later.ts" ? new URL("later.ts", import.meta.url).pathname : null), load: (id) => (id === here ? { code, moduleType: "ts" } : id.endsWith("/bench/later.ts") ? { code: laterModule, moduleType: "ts" } : null) }]
  })
  const { output } = await bundle.generate({ format: "esm", minify: true })
  // What is loaded on demand is in files of its own, and does not count before the page shows.
  return gzipSync(output.find(({ isEntry }) => isEntry).code).length / 1024
}

const none = await weigh(app(""))
console.log(`${"an app with no chart".padEnd(62)} ${none.toFixed(1).padStart(6)} KiB`)
for (const [what, code] of [...cases, ["a dashboard that is loaded on demand, before the page shows", later]]) console.log(`${what.padEnd(62)} ${`+${(await weigh(code) - none).toFixed(1)}`.padStart(6)} KiB`)
