// The documents as pages, with each example alive over its code: `node tools/site.mjs`, then open `out/site/index.html`. What they say is README.md and
// docs/guide.md, word for word, so there is one text to keep true.
import { build } from "esbuild"
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { launch } from "../test/browser/chrome.mjs"

const root = new URL("..", import.meta.url).pathname
const out = `${root}out/site/`
const repository = "https://github.com/erik-kroon/effect-charts/blob/main/"

const escaped = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
export const slugOf = (heading) => heading.toLowerCase().replace(/`/g, "").replace(/[^\p{L}\p{N} -]/gu, "").trim().replace(/ /g, "-")

/** Where a link of the repository goes: to a page here, or to the file on GitHub. */
const linkOf = (target, file) => {
  if (/^(https?:|#)/.test(target)) return target
  const path = new URL(target, `file:///${file}`).pathname.slice(1)
  const hash = target.includes("#") ? `#${target.split("#")[1]}` : ""
  return path === "README.md" ? `index.html${hash}` : path === "docs/guide.md" ? `guide.html${hash}` : /\.png$/.test(path) ? path.split("/").at(-1) : `${repository}${path}${hash}`
}

/** The words of a line. Code is taken out first, so that nothing in it is read as anything else. */
const inline = (text, file) => {
  const codes = []
  return escaped(text.replace(/`([^`]+)`/g, (_, code) => `\u0000${codes.push(code) - 1}\u0000`))
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, src) => `<img alt="${alt}" src="${linkOf(src, file)}" loading="lazy">`)
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, words, href) => `<a href="${linkOf(href, file)}">${words}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|\s)\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${escaped(codes[i])}</code>`)
}

const colored = (code) =>
  escaped(code).replace(/(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(`[^`]*`|&quot;.*?&quot;)|\b(import|export|from|const|type|interface|readonly|return|switch|case|default|declare|if|new|as)\b/g,
    (all, comment, string, word) => comment ? `<i>${comment}</i>` : string ? `<s>${string}</s>` : word ? `<b>${word}</b>` : all)

/** The part of Markdown that these documents use. */
export const pageOf = (text, file, live) => {
  const lines = text.split("\n")
  const html = []
  const headings = []
  const waiting = new Set(live)
  let slug = ""
  const take = (until) => { const all = []; while (lines.length > 0 && !until(lines[0])) all.push(lines.shift()); return all }
  while (lines.length > 0) {
    const line = lines[0]
    const heading = line.match(/^(#+) (.*)/)
    if (line.trim() === "") lines.shift()
    else if (heading) {
      lines.shift()
      slug = slugOf(heading[2])
      const level = heading[1].length
      if (level === 2) headings.push([slug, inline(heading[2], file)])
      html.push(`<h${level} id="${slug}">${inline(heading[2], file)}</h${level}>`)
    } else if (line.startsWith("```")) {
      const language = lines.shift().slice(3)
      const code = take((each) => each.startsWith("```")).join("\n")
      lines.shift()
      if (waiting.delete(slug)) html.push(`<div class="stage" data-live="${slug}"></div>`)
      html.push(`<pre data-language="${language}"><code>${language === "ts" ? colored(code) : escaped(code)}</code></pre>`)
    } else if (line.startsWith("|")) {
      const cells = (row) => row.trim().slice(1, -1).split(/(?<!\\)\|/).map((cell) => inline(cell.trim().replace(/\\\|/g, "|"), file))
      const [head, , ...body] = take((each) => !each.startsWith("|"))
      html.push(`<div class="wide"><table><thead><tr>${cells(head).map((cell) => `<th scope="col">${cell}</th>`).join("")}</tr></thead><tbody>${body.map((row) => `<tr>${cells(row).map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`)
    } else if (line.startsWith(">")) {
      html.push(`<blockquote>${inline(take((each) => !each.startsWith(">")).map((each) => each.replace(/^> ?/, "")).join(" "), file)}</blockquote>`)
    } else if (/^- /.test(line)) {
      const items = []
      while (lines.length > 0 && (/^- /.test(lines[0]) || /^  \S/.test(lines[0]))) {
        const next = lines.shift()
        if (/^- /.test(next)) items.push(next.slice(2))
        else items[items.length - 1] += ` ${next.trim()}`
      }
      html.push(`<ul>${items.map((item) => `<li>${inline(item, file)}</li>`).join("")}</ul>`)
    } else html.push(`<p>${inline(take((each) => each.trim() === "" || /^(#|\||```|- |>)/.test(each)).join(" "), file)}</p>`)
  }
  if (waiting.size > 0) throw new Error(`${file} has no code under ${[...waiting].join(", ")}`)
  return { body: html.join("\n"), headings }
}

/** The headings that have something alive, in each document. */
export const alive = {
  "README.md": ["a-finished-chart", "a-chart-as-json-and-as-an-image"],
  "docs/guide.md": [
    "marks", "values-and-their-words", "language-clock-and-words", "reading-pressing-and-zooming", "charts-that-belong-together", "live-data", "the-look", "every-part-is-yours", "the-other-kinds-are-yours-too",
    "a-look-of-your-own", "heatmaps-histograms-and-the-rest", "images"
  ]
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  await build({ entryPoints: [`${root}tools/site/live.ts`], bundle: true, minify: true, format: "esm", conditions: ["production"], outfile: `${out}live.js`, logLevel: "error" })
  await build({ entryPoints: [`${root}src/charts.css`], bundle: true, minify: true, outdir: out, logLevel: "error" })
  cpSync(`${root}tools/site/site.css`, `${out}site.css`)
  for (const picture of ["looks", "parts"]) cpSync(`${root}docs/${picture}.png`, `${out}${picture}.png`)
  for (const [file, name, title] of [["README.md", "index", "effect-charts"], ["docs/guide.md", "guide", "Guide, effect-charts"]]) {
    const { body, headings } = pageOf(readFileSync(root + file, "utf8"), file, alive[file])
    writeFileSync(`${out}${name}.html`, `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<meta name="description" content="Charts for effect/ui: fast SVG that is read with a mouse, a finger, the keys or a screen reader">
<link rel="stylesheet" href="charts.css"><link rel="stylesheet" href="site.css">
<a class="skip" href="#content">To the text</a>
<header><a href="index.html"${name === "index" ? ` aria-current="page"` : ""}>effect-charts</a><a href="guide.html"${name === "guide" ? ` aria-current="page"` : ""}>Guide</a><a href="https://github.com/erik-kroon/effect-charts">GitHub</a></header>
<div class="page"><nav aria-label="On this page">${headings.map(([slug, words]) => `<a href="#${slug}">${words}</a>`).join("")}</nav><main id="content">${body}</main></div>
<script type="module" src="live.js"></script></html>
`)
  }
  console.log("out/site/index.html and guide.html")
  // `--check` opens them: each example has a chart, nothing fails, and no page is wider than its window.
  if (process.argv.includes("--check")) {
    const browser = await launch()
    const types = { html: "text/html", js: "text/javascript", css: "text/css", png: "image/png" }
    let failed = 0
    for (const [name, stages] of [["index", alive["README.md"]], ["guide", alive["docs/guide.md"]]]) for (const width of [390, 1280]) {
      const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage()
      const problems = []
      page.on("pageerror", (error) => problems.push(String(error)))
      page.on("console", (message) => message.type() === "error" && problems.push(message.text()))
      // With no server, since a file cannot load a module.
      await page.route("http://docs.test/**", (route) => {
        const file = new URL(route.request().url()).pathname.slice(1)
        return existsSync(out + file) ? route.fulfill({ body: readFileSync(out + file), contentType: types[file.split(".").at(-1)] }) : route.fulfill({ status: 404 })
      })
      await page.goto(`http://docs.test/${name}.html`)
      await page.waitForTimeout(1200)
      for (const slug of stages) {
        const stage = page.locator(`[data-live="${slug}"]`)
        if (await stage.locator(".ec-marks path, .ec-slice, .ec-ranking, img").count() === 0) problems.push(`${slug} has no chart`)
      }
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) problems.push("it is wider than its window")
      const lost = await page.evaluate(() => [...document.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute("href").slice(1)).filter((id) => id !== "" && !document.getElementById(id)))
      if (lost.length > 0) problems.push(`links to nothing: ${lost.join(", ")}`)
      if (process.env.SHOW) await page.screenshot({ path: `${out}${name}-${width}.png`, fullPage: true })
      failed += problems.length
      console.log(problems.length === 0 ? `ok    ${name}, ${width} pixels wide` : `FAIL  ${name}, ${width} pixels wide\n      ${problems.join("\n      ")}`)
      await page.context().close()
    }
    await browser.close()
    process.exit(failed === 0 ? 0 : 1)
  }
}
