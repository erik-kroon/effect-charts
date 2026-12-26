// Puts the package together in `out/package`: `node tools/package.mjs`. What stands in this repository is TypeScript, which Node does not run out of
// `node_modules`, so an app gets JavaScript with types. This repository itself is private, so nothing but that folder can be published.
import { execFileSync } from "node:child_process"
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"

const root = new URL("..", import.meta.url).pathname
const out = `${root}out/package/`
rmSync(out, { recursive: true, force: true })
mkdirSync(`${out}dist`, { recursive: true })
execFileSync(process.execPath, [`${root}node_modules/typescript/bin/tsc`, "-p", `${root}tsconfig.build.json`], { stdio: "inherit" })
for (const each of ["charts.css", "layout.css"]) cpSync(`${root}src/${each}`, `${out}dist/${each}`)
for (const each of ["README.md", "CHANGELOG.md", "LICENSE", "llms.txt", "docs/guide.md", "skills"]) cpSync(`${root}${each}`, `${out}${each}`, { recursive: true })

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
