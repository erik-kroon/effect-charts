// Puts the package together in `out/package`: `node tools/package.mjs`. What stands in this repository is TypeScript, which Node does not run out of
// `node_modules`, so an app gets JavaScript with types. This repository itself is private, so nothing but that folder can be published.
import { execFileSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join, relative } from "node:path"

const root = new URL("..", import.meta.url).pathname
const out = `${root}out/package/`
rmSync(out, { recursive: true, force: true })
mkdirSync(`${out}dist`, { recursive: true })
execFileSync(process.execPath, [`${root}node_modules/typescript/bin/tsc`, "-p", `${root}tsconfig.build.json`], { stdio: "inherit" })
for (const each of ["charts.css", "layout.css"]) cpSync(`${root}src/${each}`, `${out}dist/${each}`)
for (const each of ["README.md", "CHANGELOG.md", "LICENSE", "llms.txt", "docs/guide.md", "skills"]) cpSync(`${root}${each}`, `${out}${each}`, { recursive: true })

// Not all that the documents link to is in the package. The types say what a source file says, and the rest is on GitHub.
for (const file of ["README.md", "CHANGELOG.md", "llms.txt", "docs/guide.md", "skills/effect-charts/SKILL.md"]) {
  const linkOf = (to) => {
    const [path, hash = ""] = join(dirname(file), to).split(/(?=#)/)
    const types = path.replace(/^src\/(.*)\.ts$/, "dist/$1.d.ts")
    return existsSync(out + types) ? relative(dirname(file), types) + hash : `https://github.com/erik-kroon/effect-charts/${/\.png$/.test(path) ? "raw" : "blob"}/main/${path}${hash}`
  }
  writeFileSync(out + file, readFileSync(out + file, "utf8").replace(/\]\((?!https?:|#)([^)]+)\)/g, (_, to) => `](${linkOf(to)})`))
}

const { author, bugs, description, homepage, keywords, license, name, peerDependencies, repository, sideEffects, type, version } = JSON.parse(readFileSync(`${root}package.json`, "utf8"))
const files = (path) => ({ types: `./dist/${path}.d.ts`, default: `./dist/${path}.js` })
writeFileSync(`${out}package.json`, `${JSON.stringify({
  name, version, description, keywords, homepage, bugs, repository, license, author, type, sideEffects,
  exports: {
    ".": files("index"),
    "./charts.css": "./dist/charts.css",
    "./layout.css": "./dist/layout.css",
    "./internal/*": null,
    "./*": files("*"),
    "./package.json": "./package.json"
  },
  types: "./dist/index.d.ts",
  files: ["dist", "docs", "skills", "llms.txt", "CHANGELOG.md"],
  peerDependencies,
  publishConfig: { access: "public" }
}, null, 2)}\n`)
console.log(`${name} ${version} stands in out/package`)
