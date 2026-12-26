// How much of this library an app carries, in KiB with gzip and without Effect, as Vite builds it: with Rolldown, which comes with Vitest here.
import { gzipSync } from "node:zlib"
import { rolldown } from "rolldown"

const library = new URL("../src/index.ts", import.meta.url).pathname

/** What an app imports, and the most that it may weigh. What only some charts need is counted too, or it would hide where nobody looks. */
export const limits = [
  ["a chart of lines", "Chart.make, Chart.time, Chart.line, Figure", 23.5],
  ["every kind of mark", "Chart, Figure", 25.5],
  ["a chart of lines, with zoom and notes", "Chart.make, Chart.time, Chart.line, Figure, zoom, Notes.make", 26.4],
  ["every kind of mark, with zoom and notes", "Chart, Figure, zoom, Notes.make", 28.5]
]

/** `names` are what it imports, such as "Chart.make, Figure". */
export const sizeOf = async (names) => {
  const all = names.split(", ")
  const code = `import { ${[...new Set(all.map((name) => name.split(".")[0]))].join(", ")} } from ${JSON.stringify(library)}\n` +
    all.map((name, i) => `export const own${i} = ${name}`).join("\n")
  const entry = "an-app"
  const bundle = await rolldown({
    input: entry,
    external: [/^effect(\/|$)/],
    logLevel: "silent",
    plugins: [{ name: entry, resolveId: (id) => (id === entry ? id : null), load: (id) => (id === entry ? { code, moduleType: "ts" } : null) }]
  })
  const { output } = await bundle.generate({ format: "esm", minify: true })
  return output.reduce((sum, { code = "" }) => sum + gzipSync(code).length, 0) / 1024
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  let failed = 0
  for (const [what, names, most] of limits) {
    const size = await sizeOf(names)
    if (size > most) failed++
    console.log(`${size <= most ? "ok   " : "OVER "} ${what.padEnd(44)} ${size.toFixed(2)} KiB, at most ${most}`)
  }
  process.exit(failed === 0 ? 0 : 1)
}
