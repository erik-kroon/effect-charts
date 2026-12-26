// Checks in a real browser what no other test can. `node test/browser/run.mjs`, with CHROME as the path of a Chromium.
import { build } from "esbuild"
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import assert from "node:assert/strict"
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { launch } from "./chrome.mjs"
import * as data from "../../demo/data.ts"
import { Figure } from "../../src/index.ts"
import { Kinds } from "./kinds.ts"

const at = (file) => new URL(file, import.meta.url).pathname
// Two runs at the same time do not write in the same folder. KEEP=1 leaves the pages in `out`, to look at them.
const out = process.env.KEEP ? "out" : `out/${process.pid}`
mkdirSync(at(out), { recursive: true })
await build({ entryPoints: [at("page.ts")], bundle: true, minify: true, format: "iife", outfile: at(`${out}/page.js`), logLevel: "error" })
await build({ entryPoints: [at("../../src/charts.css")], bundle: true, outdir: at(out), logLevel: "error" })
// WIDE=1 has the letters of a computer with other fonts than this one. Linux has them, and so has what checks a pull request.
if (process.env.WIDE) appendFileSync(at(`${out}/charts.css`), "\nbody { font-family: Verdana, 'DejaVu Sans' }")

/** A page of its own for each check. The policy refuses every style that is written in the page. */
const html = (body = "") => `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="style-src 'self' file:; script-src 'self' file:">
<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="charts.css"><div id="app">${body}</div><button>Next</button><script src="page.js"></script></html>`

const only = process.argv[2]
const checks = []
/** Each check has a browser of its own, so that they can run beside each other and one cannot disturb another. */
const check = async (name, run, options = {}) => {
  if (only === undefined || name.includes(only)) checks.push({ name, run, options })
}
const perform = async ({ name, options, run }, count) => {
  const said = []
  const file = at(`${out}/${count}.html`)
  writeFileSync(file, html(options.body))
  const browser = await launch()
  const context = await browser.newContext({ viewport: { width: options.width ?? 700, height: 600 }, hasTouch: options.touch ?? false })
  const page = await context.newPage()
  // What is not there after this comes no more. Without it, each try of `soon` would wait for half a minute.
  page.setDefaultTimeout(5000)
  const problems = []
  page.on("pageerror", (error) => problems.push(String(error)))
  page.on("console", (message) => ["error", "warning"].includes(message.type()) && problems.push(message.text()))
  try {
    // SLOW=8 is a computer that is eight times as slow, as one that does much else. Only Chromium can do this.
    if (process.env.SLOW) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.SLOW) })
    await page.goto(`file://${file}`)
    let late
    await Promise.race([
      run(page, page.locator(".ec-plot"), page.locator(".ec-reading"), (words) => said.push(`\n      ${words}`)),
      new Promise((_, reject) => (late = setTimeout(() => reject(new Error("it took more than a minute")), 60_000)))
    ]).finally(() => clearTimeout(late))
    assert.deepEqual(problems.filter((each) => options.expected?.test(each) !== true), [])
    console.log(`ok    ${name}${said.join("")}`)
    return 0
  } catch (error) {
    console.log(`FAIL  ${name}\n      ${String(error?.message ?? error).split("\n").slice(0, 14).join("\n      ")}`)
    return 1
  } finally {
    await browser.close()
  }
}
/** Tries until it is true, since a slow computer needs longer for a frame. What must NOT happen still needs a fixed wait. */
const soon = async (claim) => {
  for (let tries = 0; ; tries++) {
    try {
      return await claim()
    } catch (error) {
      if (tries > 60) throw error
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }
}
const mount = async (page, name) => {
  await page.evaluate((name) => window.page.mount(name), name)
  await page.locator(".ec-plot").waitFor()
  await page.waitForTimeout(80)
}

// Twenty thousand values are read one by one, and two hundred thousand block by block.
// The full line of noise is what takes a browser long: with 200,000 values, more than a minute on a slow computer. From 51,200 on, ours is drawn from blocks.
for (const [kind, rows] of [["walk"], ["noise"], ["spikes"], ["gaps"], ["walk", 200_000], ["noise", 60_000], ["spikes", 200_000]]) {
  for (const ratio of [1, 2]) {
    await check(`a line of fewer points looks like the full one: ${kind}, ${ratio} screen pixels${rows ? ", very many" : ""}`, async (page, _, __, say) => {
      // WebKit smooths the edge of a line that goes over itself in its own way: a full line of 200,000 values then differs by 16%. Eight times as fine, it does not.
      const finer = process.env.BROWSER === "webkit" ? 8 : 1
      const { different, furthest } = await page.evaluate(([kind, ratio, rows, finer]) => window.page.difference(kind, ratio, rows, finer), [kind, ratio, rows, finer])
      say(`${(different * 100).toFixed(2)}% of its pixels differ, by ${furthest} of 255 at most`)
      assert.ok(different < (ratio === 2 ? 0.06 : finer === 1 ? 0.025 : 0.03), `${different}`)
    })
  }
}

for (const name of ["cash", "result", "flow", "latency"]) {
  const rendered = await Effect.runPromise(HtmlServer.renderToHtml(Figure, { chart: data[name === "latency" ? "latency" : name] instanceof Function ? data.latency(145) : data[name], label: name }, { budget: 0 }))
  await check(`a server page comes alive and nothing moves: ${name}`, async (page, plot, reading) => {
    const before = await page.evaluate(() => window.page.boxes())
    assert.ok(before.length > 5)
    await page.evaluate(([name, state]) => window.page.hydrate(name, state), [name, JSON.parse(JSON.stringify(rendered.state))])
    await page.waitForTimeout(150)
    assert.deepEqual(await page.evaluate(() => window.page.boxes()), before)
    await plot.hover()
    await reading.waitFor()
  }, { body: rendered.html, width: 520 })
}

for (const title of ["Visits by browser", "Errors by service and hour", "Slowest routes", "How long requests take"]) {
  const rendered = await Effect.runPromise(HtmlServer.renderToHtml(Kinds, { only: title }, { budget: 0 }))
  await check(`a server page comes alive and nothing moves: ${title}`, async (page) => {
    const before = await page.evaluate(() => window.page.boxes())
    assert.ok(before.length > 5)
    await page.evaluate(([title, state]) => window.page.hydrateKinds(title, state), [title, JSON.parse(JSON.stringify(rendered.state))])
    await page.waitForTimeout(150)
    assert.deepEqual(await page.evaluate(() => window.page.boxes()), before)
  }, { body: rendered.html, width: 520 })
}

await check("a mouse reads the row under it, and nothing stays when it leaves", async (page, plot, reading) => {
  await mount(page, "result")
  const box = await plot.boundingBox()
  await page.mouse.move(box.x + 2, box.y + 50)
  await soon(async () => assert.equal(await plot.getAttribute("aria-valuetext"), "januari 2026, Intäkter: 310\u00a0000 kr, Kostnader: 260\u00a0000 kr"))
  await page.mouse.click(box.x + box.width - 2, box.y + 50)
  await soon(async () => assert.match(await plot.getAttribute("aria-valuetext"), /^december 2026/))
  await page.mouse.move(box.x, box.y + box.height + 200)
  await soon(async () => assert.equal(await reading.count(), 0))
})

await check("the keys read, with a ring that can be seen, and Tab goes on", async (page, plot, reading) => {
  await mount(page, "cash")
  await page.keyboard.press("Tab")
  assert.match(await plot.getAttribute("aria-valuetext"), /^december 2026, Utfall: 610/)
  assert.notEqual(await plot.evaluate((node) => getComputedStyle(node).outlineStyle), "none")
  await page.keyboard.press("ArrowRight")
  assert.match(await plot.getAttribute("aria-valuetext"), /^januari 2027, Prognos: 655/)
  await page.keyboard.press("Tab")
  assert.equal(await reading.count(), 0)
})

await check("a key that the chart does not use still belongs to the page", async (page, plot) => {
  await mount(page, "cash")
  await page.evaluate(() => {
    window.kept = []
    document.addEventListener("keydown", (event) => window.kept.push([event.key, event.altKey, event.defaultPrevented]))
  })
  await plot.focus()
  for (const key of ["ArrowLeft", "Alt+ArrowLeft", "Escape", "Escape", "a"]) await page.keyboard.press(key)
  assert.deepEqual((await page.evaluate(() => window.kept)).filter(([key]) => key !== "Alt"), [
    ["ArrowLeft", false, true], ["ArrowLeft", true, false], ["Escape", false, true], ["Escape", false, false], ["a", false, false]
  ])
})

await check("a finger reads, what it read stays, and a tap beside it ends it", async (page, plot, reading) => {
  await mount(page, "result")
  const box = await plot.boundingBox()
  // With two fingers the browser may zoom the page, since this chart does not zoom.
  assert.equal(await plot.evaluate((node) => getComputedStyle(node).touchAction), "pan-y pinch-zoom")
  await page.touchscreen.tap(box.x + box.width / 2, box.y + 80)
  await soon(async () => assert.equal(await reading.count(), 1))
  await page.touchscreen.tap(box.x + 20, box.y + box.height + 150)
  await soon(async () => assert.equal(await reading.count(), 0))
}, { touch: true, width: 390 })

// Only Chromium can be told to move a finger.
if ((process.env.BROWSER ?? "chromium") === "chromium") await check("a finger that slides reads on the way, and a tap beside it ends it", async (page, plot, reading) => {
  await mount(page, "result")
  const box = await plot.boundingBox()
  const session = await page.context().newCDPSession(page)
  const finger = (type, across) => session.send("Input.dispatchTouchEvent", { type, touchPoints: across === undefined ? [] : [{ x: box.x + box.width * across, y: box.y + 90 }] })
  const said = new Set()
  await finger("touchStart", 0.1)
  for (let across = 0.1; across < 0.9; across += 0.08) {
    await finger("touchMove", across)
    await page.waitForTimeout(30)
    said.add(await plot.getAttribute("aria-valuetext"))
  }
  await finger("touchEnd")
  await soon(async () => assert.ok(said.size > 5, `read ${said.size} rows`))
  assert.equal(await reading.count(), 1)
  assert.notEqual(await page.evaluate(() => document.activeElement.className), "ec-plot")
  await page.touchscreen.tap(box.x + 20, box.y + box.height + 150)
  await soon(async () => assert.equal(await reading.count(), 0))
}, { touch: true, width: 390 })

for (const width of [320, 390, 700]) {
  await check(`what is read stays inside the page at ${width} pixels`, async (page, plot, reading) => {
    await mount(page, "result")
    const box = await plot.boundingBox()
    for (const across of [0.01, 0.3, 0.49, 0.51, 0.7, 0.99]) {
      await page.mouse.move(box.x + box.width * across, box.y + 40)
      await soon(async () => {
        const { height, width: wide, x, y } = await reading.boundingBox()
        assert.ok(x >= 0 && x + wide <= width, `from ${x} to ${x + wide} at ${across}`)
        assert.ok(y >= 0, `it starts ${y} over the screen`)
        // Clear of the row that it is about: beside it, or over the whole plot when that is narrow. With too little screen over the plot, it
        // is on the side away from the row.
        const row = box.x + box.width * across
        const isAway = across < 0.5 ? x > box.x + 20 : x + wide < box.x + box.width - 20
        assert.ok(box.width <= 384 ? y + height <= box.y + 1 || isAway : Math.min(Math.abs(x - row), Math.abs(row - x - wide)) < 24 + box.width / 20, `${x} to ${x + wide} beside ${row}`)
      })
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }, { width })
}

const pair = async (page) => {
  await page.evaluate(() => window.page.pair())
  await page.locator(".ec-plot").nth(1).waitFor()
  await page.waitForTimeout(80)
  const box = await page.locator(".ec-plot").first().boundingBox()
  const ticks = (i) => page.locator(".ec-frame").nth(i).locator(".ec-axis:last-child .ec-tick").allTextContents()
  return { box, ticks, told: () => page.evaluate(() => window.page.told()) }
}

await check("a drag zooms every chart of a group, and is no click", async (page) => {
  const { box, ticks, told } = await pair(page)
  const before = await ticks(1)
  await page.mouse.move(box.x + box.width * 0.25, box.y + 60)
  await page.mouse.down()
  for (let part = 0.27; part <= 0.5; part += 0.02) await page.mouse.move(box.x + box.width * part, box.y + 60)
  await soon(async () => assert.equal(await page.locator(".ec-marked").count(), 2))
  assert.match(await page.locator(".ec-part").first().innerText(), /–/)
  assert.equal(await page.locator(".ec-reading").count(), 0)
  // Out of the plot and past the window's edge, as a hand does.
  await page.mouse.move(box.x + box.width * 0.5, box.y + 500)
  await page.mouse.up()
  await soon(async () => assert.equal(await page.locator(".ec-marked").count(), 0))
  assert.notDeepEqual(await ticks(1), before)
  assert.deepEqual(await ticks(0), await ticks(1))
  const { _tag, window: chosen } = (await told()).filter(({ _tag }) => _tag === "Zoomed").at(-1)
  assert.equal(_tag, "Zoomed")
  assert.ok(chosen.to - chosen.from > 1_900_000 && chosen.to - chosen.from < 2_300_000, JSON.stringify(chosen))
  assert.equal(await page.locator("[data-clicks]").getAttribute("data-clicks"), "0")
  assert.equal((await told()).filter(({ _tag }) => _tag === "Zoomed").length, 1)
  await page.waitForTimeout(550)
  await page.mouse.dblclick(box.x + 100, box.y + 60)
  await soon(async () => assert.deepEqual(await ticks(1), before))
  assert.equal((await told()).filter(({ _tag }) => _tag === "Zoomed").at(-1).window, null)
})

await check("Escape forgets a drag, and a small one is a click", async (page) => {
  const { box, ticks, told } = await pair(page)
  const before = await ticks(0)
  await page.mouse.move(box.x + 100, box.y + 60)
  await page.mouse.down()
  await page.mouse.move(box.x + 200, box.y + 60)
  await page.waitForTimeout(40)
  await page.keyboard.press("Escape")
  await soon(async () => assert.equal(await page.locator(".ec-marked").count(), 0))
  await page.mouse.move(box.x + 260, box.y + 60)
  await page.mouse.up()
  await page.waitForTimeout(40)
  assert.equal(await page.locator("[data-clicks]").getAttribute("data-clicks"), "0")
  await page.mouse.move(box.x + 100, box.y + 60)
  await page.mouse.down()
  await page.mouse.move(box.x + 103, box.y + 60)
  await page.mouse.up()
  await soon(async () => assert.deepEqual(await ticks(0), before))
  assert.equal((await told()).filter(({ _tag }) => _tag === "Zoomed").length, 0)
  assert.notEqual(await page.locator("[data-clicks]").getAttribute("data-clicks"), "0")
})

await check("the wheel scrolls the page, and zooms only with Control", async (page) => {
  const { box, ticks, told } = await pair(page)
  await page.evaluate(() => (document.body.style.height = "3000px"))
  const before = await ticks(1)
  await page.mouse.move(box.x + box.width / 2, box.y + 60)
  await page.mouse.wheel(0, 120)
  await page.waitForTimeout(250)
  assert.ok(await page.evaluate(() => scrollY) > 0)
  assert.deepEqual(await ticks(1), before)
  await page.evaluate(() => scrollTo(0, 0))
  await page.waitForTimeout(60)
  // One real turn, to see that the page stays where it is.
  await page.keyboard.down("Control")
  await page.mouse.wheel(0, -120)
  await page.keyboard.up("Control")
  await soon(async () => assert.equal((await told()).filter(({ _tag }) => _tag === "Zoomed").length, 1))
  // Then many in a row, sent from the page itself, since a slow computer can take longer between two real ones than the rest
  // that ends a turn.
  const during = await page.evaluate(() => {
    const plot = document.querySelector(".ec-plot")
    const { left, top } = plot.getBoundingClientRect()
    for (let i = 0; i < 4; i++) {
      plot.dispatchEvent(new WheelEvent("wheel", { deltaY: -60, ctrlKey: true, clientX: left + 200, clientY: top + 50, bubbles: true, cancelable: true }))
    }
    return window.page.told().filter(({ _tag }) => _tag === "Zoomed").length
  })
  assert.equal(during, 1)
  await soon(async () => assert.equal((await told()).filter(({ _tag }) => _tag === "Zoomed").length, 2))
  assert.equal(await page.evaluate(() => scrollY), 0)
  assert.notDeepEqual(await ticks(1), before)
})

await check("a name in the legend shows only its mark, and all again", async (page) => {
  await mount(page, "latency")
  const marks = page.locator(".ec-mark")
  await page.getByRole("button", { name: "p50" }).hover()
  await soon(async () => assert.equal(await page.locator(".ec-mark[data-faded]").count(), 2))
  await page.getByRole("button", { name: "p50" }).click()
  assert.equal(await marks.count(), 1)
  await page.getByRole("button", { name: "p99" }).click({ modifiers: ["Shift"] })
  assert.equal(await marks.count(), 2)
  await page.getByRole("button", { name: "p99" }).click()
  await page.getByRole("button", { name: "p99" }).click()
  assert.equal(await marks.count(), 3)
})

await check("the words of the scales stay inside the figure and apart", async (page) => {
  for (const name of ["latency"]) {
    await mount(page, name)
    const words = await page.locator(".ec-axis .ec-tick").evaluateAll((all) => all.map((node) => node.getBoundingClientRect()).map(({ bottom, left, right, top }) => ({ bottom, left, right, top })))
    for (const [i, one] of words.entries()) {
      assert.ok(one.left >= -0.5 && one.right <= 320.5, JSON.stringify(one))
      for (const other of words.slice(i + 1)) {
        assert.ok(one.right < other.left || other.right < one.left || one.bottom <= other.top + 3 || other.bottom <= one.top + 3, JSON.stringify([one, other]))
      }
    }
  }
}, { width: 320 })

await check("small charts are read and zoomed like large ones, on a wall of 24", async (page) => {
  await page.evaluate(() => window.page.wall())
  await page.locator(".ec-plot").nth(23).waitFor()
  await page.waitForTimeout(100)
  const plots = page.locator(".ec-plot")
  for (const [index, across] of [[0, 0.1], [5, 0.9], [8, 0.5], [23, 0.4]]) {
    const box = await plots.nth(index).boundingBox()
    await page.mouse.move(box.x + box.width * across, box.y + 30)
    await soon(async () => assert.equal(await plots.nth(index).locator(".ec-reading").count(), 1))
    const { height, width, x, y } = await page.locator(".ec-reading").boundingBox()
    assert.ok(x >= 0 && x + width <= 1200, `${index}: from ${x} to ${x + width}`)
    assert.ok(width >= 150 && height < 110, `${index}: ${width} by ${height}`)
    // Every chip has room for its words on one line, inside its plot, also with letters as wide as these.
    await soon(async () => assert.ok(await page.locator(".ec-chip").count() >= 20))
    const cut = await page.locator(".ec-chip").evaluateAll((all) =>
      all.filter((node) => {
        const [chip, plot] = [node.getBoundingClientRect(), node.closest(".ec-plot").getBoundingClientRect()]
        return node.scrollWidth > node.clientWidth + 1 || chip.height > 24 || chip.left < plot.left - 1 || chip.right > plot.right + 1
      }).length)
    assert.equal(cut, 0)
  }
}, { width: 1200 })

await check("what is pressed is what was read, also between two pixels", async (page, plot) => {
  await page.evaluate(() => window.page.pressed())
  await plot.waitFor()
  const box = await plot.boundingBox()
  for (let i = 0; i < 24; i++) {
    const [x, y] = [box.x + 20.37 + i * 23.61, box.y + 40.53]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.up()
    await soon(async () => assert.equal(await page.evaluate(() => window.page.lastPressed()), Number((await plot.getAttribute("aria-valuetext")).split(",")[0])))
  }
})

await check("a figure fills its panel, and plots beside each other end at one line", async (page) => {
  await page.evaluate(() => window.page.panels())
  await page.locator(".ec-plot").nth(1).waitFor()
  await page.waitForTimeout(100)
  const [one, two] = await page.locator(".ec-plot").evaluateAll((all) => all.map((node) => node.getBoundingClientRect()).map(({ bottom, height }) => ({ bottom, height })))
  assert.ok(Math.abs(one.bottom - two.bottom) < 1, `${one.bottom} and ${two.bottom}`)
  const panel = await page.locator(".panel").first().boundingBox()
  const figure = await page.locator(".ec-figure").first().boundingBox()
  assert.ok(Math.abs(panel.height - figure.height) < 1 && one.height > 340, JSON.stringify([panel, figure, one]))
})

await check("a ranking on a phone has whole names, and each row can be pressed with a finger and with the keys", async (page) => {
  await page.evaluate(() => window.page.ranking())
  const rows = page.locator(".ec-ranking tr")
  await rows.nth(2).waitFor()
  // A name on one line, though the page is narrow.
  assert.ok((await page.locator(".ec-open").first().boundingBox()).height < 24)
  const { height, width, x, y } = await rows.nth(1).boundingBox()
  await page.touchscreen.tap(x + width - 10, y + height - 4)
  await soon(async () => assert.equal(await page.evaluate(() => window.page.lastPressed()), "Exempelbolaget Söder AB"))
  await page.keyboard.press("Tab")
  await page.keyboard.press("Enter")
  await soon(async () => assert.match(await page.evaluate(() => window.page.lastPressed()), /AB$/))
  assert.deepEqual(await page.getByRole("rowheader").count(), 3)
}, { width: 390, touch: true })

await check("a chart with no style sheet can still be read", async (page, plot) => {
  await page.evaluate(() => document.querySelector("link").remove())
  await page.evaluate(() => window.page.bare())
  await plot.waitFor()
  const seen = await page.evaluate(() => Object.fromEntries([".ec-missing", ".ec-line", ".ec-grid", ".ec-mark:nth-of-type(2)"].map((selector) => {
    const { color, fill, fillOpacity, stroke } = getComputedStyle(document.querySelector(selector))
    return [selector, { color, fill, fillOpacity, stroke }]
  })))
  assert.equal(seen[".ec-missing"].fillOpacity, "0.05")
  assert.equal(seen[".ec-line"].fill, "none")
  assert.notEqual(seen[".ec-grid"].stroke, "none")
  assert.equal(seen[".ec-mark:nth-of-type(2)"].color, "rgb(231, 106, 56)")
})

await check("on paper there is a chart and no pointer, also when what is read was open", async (page, plot, reading) => {
  await mount(page, "result")
  const box = await plot.boundingBox()
  await page.mouse.move(box.x + 100, box.y + 50)
  await reading.waitFor()
  await page.emulateMedia({ media: "print" })
  assert.equal(await reading.isVisible(), false)
  assert.ok(await page.locator(".ec-marks").isVisible())
  // A page of paper is narrower than the screen, and places are parts of the plot.
  await page.setViewportSize({ width: 400, height: 600 })
  assert.ok((await page.locator(".ec-marks").boundingBox()).width < 400)
})

if ((process.env.BROWSER ?? "chromium") === "chromium") await check("with the colours of the system, the scale and what is read can still be seen", async (page, plot, reading) => {
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" })
  await mount(page, "result")
  const box = await plot.boundingBox()
  await page.mouse.move(box.x + 100, box.y + 50)
  await reading.waitFor()
  const seen = await page.evaluate(() => {
    const of = (selector) => getComputedStyle(document.querySelector(selector))
    return { border: of(".ec-reading").borderTopStyle, tick: of(".ec-tick").fill, ground: getComputedStyle(document.body).backgroundColor, motion: of(".ec-mark").transitionDuration }
  })
  assert.equal(seen.border, "solid")
  assert.equal(seen.motion, "0s")
  assert.notEqual(seen.tick, seen.ground)
})

if ((process.env.BROWSER ?? "chromium") === "chromium") await check("thousands of new charts leave nothing behind", async (page, plot) => {
  await page.evaluate(() => window.page.live())
  await plot.waitFor()
  const session = await page.context().newCDPSession(page)
  const used = async () => {
    await session.send("HeapProfiler.collectGarbage")
    return (await session.send("Runtime.getHeapUsage")).usedSize
  }
  const next = (count) => page.evaluate(async (count) => {
    for (let i = 0; i < count; i++) {
      window.page.next()
      if (i % 20 === 0) await new Promise((resolve) => setTimeout(resolve))
    }
  }, count)
  await next(400)
  const before = await used()
  await next(3000)
  const after = await used()
  assert.ok(after - before < 1_000_000, `${before} became ${after}`)
})

await check("a plot that is gone hears nothing more", async (page, plot) => {
  await page.evaluate(() => window.page.turning())
  for (let turn = 0; turn < 3; turn++) {
    await plot.waitFor()
    const { all, open } = await page.evaluate(() => window.page.listening())
    assert.ok(open > 0 && open === all / (turn + 1), `${open} of ${all}`)
    await page.locator(".turn").click()
    await plot.waitFor({ state: "detached" })
    await soon(async () => assert.equal((await page.evaluate(() => window.page.listening())).open, 0))
    await page.locator(".turn").click()
  }
})

await check("a chart with no rows says so", async (page) => {
  await page.evaluate(() => window.page.mountEmptyRows())
  await page.getByText("No data").waitFor()
})

const kind = async (page, title) => {
  await page.evaluate((title) => window.page.kinds(title), title)
  await page.locator(".ec-figure").waitFor()
  await page.waitForTimeout(80)
}

for (const width of [320, 700]) {
  await check(`every kind of chart fits in ${width} pixels`, async (page) => {
    await page.evaluate(() => window.page.kinds(null))
    await page.locator("section").last().waitFor()
    await page.waitForTimeout(150)
    assert.ok(await page.locator("section").count() > 20)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const outside = await page.locator(".ec-tick, .ec-names td, .ec-ranking td").evaluateAll((all) =>
      all.filter((node) => node.getBoundingClientRect().right > innerWidth || node.getBoundingClientRect().left < 0).map((node) => node.textContent))
    assert.deepEqual(outside, [])
  }, { width })
}

// A server, or a computer without the font of the page, has other letters than ours, and a person can make them twice as large.
const letters = {
  "as they are": "",
  "that are wide": "body { font-family: Verdana, 'DejaVu Sans' }",
  "that are narrow": "body { font-family: 'Arial Narrow', 'Liberation Sans Narrow' }",
  "twice as large": ":root { font-size: 200% }"
}
for (const [which, sheet] of Object.entries(letters)) {
  for (const width of [390, 900]) {
    await check(`no words are on each other or outside, with letters ${which}, in ${width} pixels`, async (page) => {
      await page.evaluate((sheet) => (window.page.style(sheet), window.page.kinds(null)), sheet)
      await page.locator("section").last().waitFor()
      await page.waitForTimeout(250)
      const wrong = await page.evaluate(() =>
        [...document.querySelectorAll("section")].flatMap((section) => {
          const words = []
          const walk = document.createTreeWalker(section, NodeFilter.SHOW_TEXT)
          while (walk.nextNode()) {
            const node = walk.currentNode
            // What only a screen reader reads has no place, and a table that is closed is not there.
            if (node.textContent.trim() === "" || node.parentElement.closest("caption, .ec-notes, details:not([open]) > :not(summary)")) continue
            const range = document.createRange()
            range.selectNodeContents(node)
            const { bottom, left, right, top } = range.getBoundingClientRect()
            if (right > left) words.push({ bottom, left, right, top, text: node.textContent })
          }
          const isOn = (one, other) => one.left < other.right - 1 && other.left < one.right - 1 && one.top < other.bottom - 4 && other.top < one.bottom - 4
          const title = section.textContent.slice(0, 30)
          return [
            ...words.filter(({ left, right }) => left < -1 || right > innerWidth + 1).map(({ text }) => `${title}: "${text}" is outside`),
            ...words.flatMap((one, i) => words.slice(i + 1).filter((other) => isOn(one, other)).map((other) => `${title}: "${one.text}" is on "${other.text}"`))
          ]
        }))
      assert.deepEqual(wrong.slice(0, 12), [], `${wrong.length} in all`)
    }, { width })
  }
}

await check("every image can be read by a browser, and has its words inside", async (page) => {
  assert.deepEqual(await page.evaluate(() => window.page.images()), [])
})

await check("no words are on each other or outside in 400 images with everything in them", async (page) => {
  const first = Number(process.env.SEED ?? 1) * 1000
  const wrong = await page.evaluate((first) => window.page.wrongImages(first, 400), first)
  assert.deepEqual(wrong.slice(0, Number(process.env.MOST ?? 15)), [], `${wrong.length} in all`)
})

await check("a pie is read under the mouse, by its names, and by its keys", async (page) => {
  await kind(page, "Visits by browser")
  const round = page.locator(".ec-round")
  const box = await round.boundingBox()
  assert.equal(Math.round(box.width), Math.round(box.height))
  const middle = page.locator(".ec-amount")
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height / 2)
  await soon(async () => assert.equal(await middle.innerHTML(), "5,120"))
  assert.equal(await page.locator(".ec-slice[data-faded]").count(), 7)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await soon(async () => assert.equal(await middle.innerHTML(), "9,930"))
  await page.getByRole("rowheader", { name: "Firefox" }).hover()
  await soon(async () => assert.equal(await middle.innerHTML(), "811"))
  await page.mouse.move(box.x + 100, box.y + box.height + 200)
  await soon(async () => assert.equal(await middle.innerHTML(), "9,930"))
  await page.keyboard.press("Tab")
  await page.keyboard.press("End")
  assert.match(await round.getAttribute("aria-valuetext"), /^Other: 82/)
  assert.notEqual(await round.evaluate((node) => getComputedStyle(node).outlineStyle), "none")
})

for (const width of [320, 390, 700]) {
  await check(`a heatmap is read cell by cell, and what is read stays inside the page at ${width} pixels`, async (page, plot, reading) => {
    await kind(page, "Errors by service and hour")
    const box = await plot.boundingBox()
    const long = "a-service-with-a-name-that-is-far-too-long"
    // The two cells in the middle, each at its own. They are three pixels wide on a phone, and WebKit gives a pointer whole ones.
    const [before, after] = [23.5 / 48, 24.5 / 48]
    for (const [across, down, name, time] of [[0.015, 0.05, "checkout", "14 Dec 2026, 09:00"], [0.985, 0.05, "checkout", "16 Dec 2026, 08:00"], [before, 0.3, "search", "15 Dec 2026, 08:00"], [0.015, 0.7, "mail", "14 Dec 2026, 09:00"], [after, 0.95, long, "15 Dec 2026, 09:00"], [before, 0.95, long, "15 Dec 2026, 08:00"]]) {
      await page.mouse.move(box.x + box.width * across, box.y + box.height * down)
      // Each browser has its own words between a date and a clock.
      await soon(async () => assert.deepEqual((await reading.innerText()).replace(" at ", ", ").split(/\n+/).slice(0, 2), [time, name]))
      const { width: wide, x } = await reading.boundingBox()
      assert.ok(x >= 0 && x + wide <= width, `from ${x} to ${x + wide} at ${name}`)
      // The frame stands on the cell that is read.
      const cell = await page.locator(".ec-cell").boundingBox()
      const [left, top] = [box.x + box.width * across, box.y + box.height * down]
      assert.ok(cell.x <= left + 1 && cell.x + cell.width >= left - 1 && cell.y <= top + 1 && cell.y + cell.height >= top - 1)
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }, { width })
}

for (const height of ["1.5rem", "5rem", "8rem", "15rem"]) {
  await check(`the words of the scale stand beside their lines in a plot of ${height}`, async (page) => {
    await page.evaluate((height) => document.documentElement.style.setProperty("--chart-height", height), height)
    await mount(page, "latency")
    const found = await page.evaluate(() => {
      const middle = (node) => { const { bottom, top } = node.getBoundingClientRect(); return (top + bottom) / 2 }
      return {
        words: [...document.querySelectorAll(".ec-y .ec-tick")].map(middle),
        lines: [...document.querySelectorAll(".ec-grid, .ec-zero")].map(middle)
      }
    })
    assert.equal(found.words.length, found.lines.length)
    found.words.forEach((at, i) => assert.ok(Math.abs(at - found.lines[i]) < 2, `${at} beside ${found.lines[i]}`))
  })
}

await check("a page that goes from right to left still has a chart that can be read", async (page, plot, reading) => {
  await page.evaluate(() => (document.documentElement.dir = "rtl"))
  await mount(page, "cpu")
  const box = await plot.boundingBox()
  const words = await page.locator(".ec-axis .ec-tick, .ec-note").evaluateAll((all) => all.map((node) => node.getBoundingClientRect()).map(({ left, right }) => ({ left, right })))
  assert.ok(words.every(({ left, right }) => left >= -1 && right <= 701), JSON.stringify(words))
  await page.mouse.move(box.x + 5, box.y + 40)
  await soon(async () => assert.match(await plot.getAttribute("aria-valuetext"), /22:0\d/))
  assert.ok((await reading.boundingBox()).x > box.x)
})

for (const isSet of [false, true]) await check(`a variable of the look is a colour, on a page that has ${isSet ? "set it" : "set none"}`, async (page) => {
  await page.evaluate((isSet) => window.page.borrowed(isSet), isSet)
  await page.locator(".ec-marks .ec-line").nth(2).waitFor()
  const strokes = await page.locator(".ec-marks .ec-line").evaluateAll((all) => all.map((node) => getComputedStyle(node).stroke))
  assert.equal(strokes[0], strokes[2])
  assert.equal(strokes[0] === "rgb(1, 2, 3)", isSet, strokes[0])
})

for (const dir of ["ltr", "rtl"]) await check(`the colours of a heatmap go the same way as their numbers, on a page that is ${dir}`, async (page) => {
  await page.evaluate((dir) => (document.documentElement.dir = dir), dir)
  await kind(page, "Errors by service and hour")
  const ramp = page.locator(".ec-ramp").first()
  const leftOf = async (selector, which) => (await ramp.locator(selector)[which]().boundingBox()).x
  const [low, first, last, high] = [await leftOf("> span:not(.ec-unknown)", "first"), await leftOf("> svg rect", "first"), await leftOf("> svg rect", "last"), await leftOf("> span:not(.ec-unknown)", "last")]
  const isRight = dir === "ltr" ? low < first && first < last && last < high : low > first && first > last && last > high
  assert.ok(isRight, JSON.stringify([low, first, last, high]))
})

// Effect 4.2.1 writes a style in a way that the policy of this page refuses. A rule of a style sheet works with every version.
const { version } = JSON.parse(readFileSync(at("../../node_modules/effect/package.json"), "utf8"))
for (const way of version === "4.2.1" ? ["a rule"] : ["a rule", "its style"]) await check(`a theme on one element by ${way} changes all that it says there, and nothing beside it`, async (page) => {
  await page.evaluate((isByStyle) => window.page.themed({ colors: ["#5b21b6"], critical: "#010203", stroke: 5, area: 0.5, text: 18, radius: 0, shadow: "none", height: 200, gutter: 90 }, isByStyle), way === "its style")
  await page.locator(".own .ec-plot").first().waitFor()
  await page.waitForTimeout(150)
  await page.locator(".own .ec-plot").first().hover()
  await page.locator(".own .ec-reading").waitFor()
  const of = (where) => page.evaluate((where) => {
    const all = (selector, name) => [...document.querySelectorAll(`${where} ${selector}`)].map((node) => getComputedStyle(node)[name])
    const one = (selector, name) => all(selector, name)[0]
    return {
      lines: all(".ec-marks .ec-line", "strokeWidth").map((each) => parseFloat(each.replace("calc(", ""))), areas: all(".ec-area", "fillOpacity").map((each) => Math.round(each * 1000) / 1000),
      first: one("[data-mark=Area]", "color"), rule: one(".ec-rule", "color"), letters: one(".ec-tick", "fontSize"), height: one(".ec-plot", "height"),
      gutter: parseFloat(one(".ec-y", "width"))
    }
  }, where)
  // The settled and the estimated part of the first one, then the line with a width of its own, and the parts of the stack.
  assert.deepEqual(await of(".usual"), {
    lines: [2, 2, 3, 2, 2, 1.5], areas: [0.12, 0.054, 0.35, 0.35], first: "rgb(41, 122, 227)", rule: "rgb(207, 40, 69)", letters: "12px", height: "240px", gutter: (await of(".usual")).gutter
  })
  assert.deepEqual(await of(".own"), { lines: [5, 5, 3, 5, 5, 3.75], areas: [0.5, 0.225, 0.35, 0.35], first: "rgb(91, 33, 182)", rule: "rgb(1, 2, 3)", letters: "18px", height: "200px", gutter: 90 })
  const box = await page.locator(".own .ec-reading").evaluate((node) => [getComputedStyle(node).borderRadius, getComputedStyle(node).boxShadow])
  assert.deepEqual(box, ["0px", "none"])
  // Larger words have their room: none stands on another.
  const words = await page.locator(".own .ec-frame").first().locator(".ec-x .ec-tick").evaluateAll((all) => all.map((node) => node.getBoundingClientRect()).map(({ left, right }) => [left, right]))
  assert.ok(words.length > 1 && words.every(([left], i) => i === 0 || left > words[i - 1][1]), JSON.stringify(words))
})

for (const width of [320, 700]) {
  await check(`what the keys read has its box on the page, with two charts beside each other on ${width} pixels`, async (page) => {
    await page.evaluate(() => window.page.narrow())
    await page.locator(".two .ec-plot").nth(1).waitFor()
    await page.waitForTimeout(100)
    for (const label of ["one", "two"]) {
      const plot = page.getByRole("slider", { name: label })
      await plot.focus()
      for (const key of ["Home", "End"]) {
        await page.keyboard.press(key)
        await soon(async () => {
          const box = await page.locator(".ec-reading").boundingBox()
          assert.ok(box.x >= -0.5 && box.x + box.width <= width + 0.5 && box.y >= -0.5, `${label} ${key}: ${JSON.stringify(box)}`)
        })
      }
      await page.keyboard.press("Escape")
    }
  }, { width })
}

// What hands do: small steps with a frame between them, and not one large jump. The sixth hunt found these, in a library that had passed all the others.
const desk = async (page, charts, options = {}) => {
  await page.evaluate((desk) => window.page.desk(desk), { charts, ...options })
  await page.locator(".ec-plot").first().waitFor()
  await page.waitForTimeout(100)
  const boxes = await page.locator(".ec-plot").evaluateAll((all) => all.map((node) => { const { height, left, top, width } = node.getBoundingClientRect(); return { x: left, y: top, width, height } }))
  const frame = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done())))
  const seen = (index = 0) => page.evaluate((index) => window.page.seen(index), index)
  return {
    box: boxes[0], boxes, frame, seen,
    glide: async ([fromX, fromY], [toX, toY], steps = 12) => {
      for (let i = 1; i <= steps; i++) {
        await page.mouse.move(fromX + ((toX - fromX) * i) / steps, fromY + ((toY - fromY) * i) / steps)
        await frame()
      }
    },
    /** A pinch on a trackpad comes as a wheel with Control. It is sent from the page, in every engine, to what is under the pointer. */
    pinch: async ([x, y], by, steps) => {
      const taken = []
      for (let i = 0; i < steps; i++) {
        taken.push(await page.evaluate(([x, y, by]) => !document.elementFromPoint(x, y).dispatchEvent(new WheelEvent("wheel", { deltaY: by, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true })), [x, y, by]))
        await frame()
      }
      return taken
    },
    /** The line of the pointer is on the row that is under it. */
    isUnder: (x) => soon(async () => {
      const { line, row } = await seen()
      assert.ok(line !== undefined && Math.abs(line - x) <= row / 2 + 2, `the line is at ${line}, and the mouse at ${x}`)
    })
  }
}
const hoursIn = ({ wide }) => wide / 3_600_000

await check("a mouse that rests reads what comes under it: a panel that opens, a page that scrolls, and other rows", async (page) => {
  await page.evaluate(() => window.page.style(".board { transition: margin-left 150ms; padding-bottom: 1500px } .open { margin-left: 200px } .card { margin-bottom: 40px }"))
  const { box, frame, glide, isUnder, seen } = await desk(page, ["spaced 10", "spaced 10"])
  const at = [box.x + 0.86 * box.width, box.y + 60]
  await glide([at[0] - 40, at[1]], at)
  await isUnder(at[0])
  await page.evaluate(() => document.querySelector(".board").classList.add("open"))
  await page.waitForTimeout(250)
  await isUnder(at[0])
  const { box: said } = await seen()
  await page.mouse.down()
  await page.mouse.up()
  await soon(async () => assert.equal(String((await page.evaluate(() => window.page.told())).findLast(({ _tag }) => _tag === "Pressed")?.x), said.split("\n")[0]))
  await page.evaluate(() => window.page.change({ charts: ["spaced 1", "spaced 10"] }))
  await isUnder(at[0])
  // Down to the second chart, and up again to the very same place.
  for (const [by, index] of [[1, 1], [-1, 0]]) {
    const far = await page.evaluate(() => document.querySelectorAll(".card")[1].offsetTop - document.querySelectorAll(".card")[0].offsetTop)
    for (let i = 0; i < 10; i++) { await page.evaluate((by) => scrollBy(0, by), (by * far) / 10); await frame() }
    // No browser of a test sends what a real one does when something else comes under a mouse, so it is moved by nothing.
    await page.mouse.move(...at)
    await soon(async () => assert.notEqual((await seen(index)).box, undefined, `${by > 0 ? "down" : "up again"}`))
  }
})

await check("a mouse that rests reads what comes under it when only a box around the chart scrolls", async (page) => {
  await page.evaluate(() => window.page.style(".board { overflow-x: auto } .card { width: 2400px }"))
  const { box, frame, glide, isUnder } = await desk(page, ["rows 101"])
  const at = [box.x + 400, box.y + 60]
  await glide([at[0] - 40, at[1]], at)
  await isUnder(at[0])
  for (let i = 0; i < 10; i++) { await page.evaluate(() => (document.querySelector(".board").scrollLeft += 23)); await frame() }
  await isUnder(at[0])
})

await check("in a group of hours and days, closer is never further away, also over the chart of days", async (page) => {
  const { boxes: [one, other], glide, pinch, seen } = await desk(page, ["hours 72", "days 31"], { isGroup: true })
  const [at, there] = [one, other].map(({ width, x, y }) => [x + width / 2, y + 60])
  await page.mouse.move(...at)
  await pinch(at, -48, 24)
  await page.waitForTimeout(250)
  const before = hoursIn(await seen())
  assert.ok(before < 12, `${before} hours`)
  await glide(at, there)
  await pinch(there, -2, 3)
  await page.waitForTimeout(250)
  await page.locator(".ec-plot").nth(1).focus()
  await page.keyboard.press("+")
  await page.waitForTimeout(100)
  assert.ok(hoursIn(await seen()) <= before * 1.02, `${before} hours in view before, and ${hoursIn(await seen())} after`)
})

await check("a hand that goes further away stops where the chart ends, and nothing jumps when it rests", async (page) => {
  const { box, pinch, seen } = await desk(page, ["hours 72", "days 31"], { isGroup: true })
  const at = [box.x + box.width / 2, box.y + 60]
  await page.mouse.move(...at)
  await pinch(at, -24, 6)
  await page.waitForTimeout(250)
  await pinch(at, 24, 40)
  const last = hoursIn(await seen())
  await page.waitForTimeout(300)
  assert.ok(Math.abs(hoursIn(await seen()) / last - 1) < 0.02, `${last} hours when the hand stopped, and ${hoursIn(await seen())} when it had rested`)
  assert.equal(hoursIn(await seen()), 71)
})

await check("a click with a hand that slips is a click, and a drag that is taken back is nothing", async (page) => {
  const { box, frame, glide, seen } = await desk(page, ["rows 1001"])
  const at = [box.x + 300, box.y + 60]
  const pressed = () => page.evaluate(() => window.page.told().filter(({ _tag }) => _tag === "Pressed").length)
  await page.mouse.move(...at)
  await page.mouse.down()
  await page.mouse.move(at[0] + 6, at[1])
  await frame()
  await page.mouse.up()
  await soon(async () => assert.equal(await pressed(), 1))
  await page.mouse.down()
  await glide([at[0] + 6, at[1]], [at[0] + 90, at[1]])
  await glide([at[0] + 90, at[1]], [at[0] + 8, at[1]])
  await page.mouse.up()
  await page.waitForTimeout(150)
  assert.equal(await pressed(), 1)
  assert.equal((await seen()).wide, 1000)
})

await check("in a shadow root the first tap reads too, and does not press", async (page) => {
  await page.evaluate(() => {
    const host = document.body.appendChild(document.createElement("div"))
    const root = host.attachShadow({ mode: "open" })
    root.adoptedStyleSheets = document.adoptedStyleSheets
    window.page.desk({ charts: ["rows 11"] }, root.appendChild(document.createElement("div")))
    window.root = root
  })
  await page.waitForTimeout(300)
  const { x, y } = await page.evaluate(() => { const { left, top } = window.root.querySelector(".ec-plot").getBoundingClientRect(); return { x: left, y: top } })
  await page.touchscreen.tap(x + 150, y + 60)
  await soon(async () => assert.notEqual(await page.evaluate(() => window.page.seen(0, window.root).box), undefined))
  assert.equal(await page.evaluate(() => window.page.told().filter(({ _tag }) => _tag === "Pressed").length), 0)
}, { touch: true })

for (const [where, css, width] of [
  ["a card that cuts it", ".board { padding-top: 420px } .card { overflow: hidden; padding: 8px }", 360],
  ["the foot of a page, in a low chart", ".ec-figure { --chart-height: 5rem } .board { padding-top: 460px }", 700]
]) await check(`every line of the box can be seen in ${where}`, async (page, plot, reading) => {
  await page.evaluate((css) => window.page.style(css), css)
  const { box, frame, glide } = await desk(page, ["many 8"])
  await page.evaluate(() => scrollTo(0, 9999))
  await frame()
  const { x, y, width } = await plot.boundingBox()
  await glide([x + 10, y + 30], [x + width * 0.4, y + 40])
  await reading.waitFor()
  const hidden = await reading.evaluate((node) => {
    node.style.pointerEvents = node.parentElement.style.pointerEvents = "auto"
    return [...node.querySelectorAll(".ec-row, .ec-item span")].filter((each) => {
      const { height, left, top } = each.getBoundingClientRect()
      return !node.contains(document.elementFromPoint(left + 2, top + height / 2))
    }).map(({ textContent }) => textContent)
  })
  assert.deepEqual(hidden, [], JSON.stringify(box))
}, { width })

await check("who reads with the keys keeps the focus while the rows are gone, and goes on from there after Tab", async (page, plot) => {
  const { seen } = await desk(page, ["rows 101", "rows 11"])
  await plot.first().focus()
  await page.keyboard.press("Home")
  for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowRight")
  await soon(async () => assert.match((await seen()).says, /^20,/))
  await page.keyboard.press("Tab")
  await page.keyboard.press("Shift+Tab")
  await soon(async () => assert.match((await seen()).says, /^20,/))
  for (const charts of [["rows 0", "rows 11"], ["rows 101", "rows 11"]]) {
    await page.evaluate((charts) => window.page.change({ charts }), charts)
    await page.waitForTimeout(80)
    assert.equal((await seen()).hasFocus, true, charts[0])
  }
  // Nobody comes to a chart with nothing in it by Tab.
  await page.evaluate(() => (document.activeElement.blur(), window.page.change({ charts: ["rows 0", "rows 11"] })))
  await page.waitForTimeout(80)
  assert.deepEqual(await page.locator(".ec-plot").evaluateAll((all) => all.map((node) => node.tabIndex)), [-1, 0])
})

await check("a finger that is lifted while a pen drags is gone, and a palm that is taken away ends no drag", async (page) => {
  for (const end of ["pointerup", "pointercancel"]) {
    const { told } = await pair(page)
    const [send, touch, pen] = [hands(page), { pointerType: "touch" }, { pointerType: "pen" }]
    const count = (await zooms(told)).length
    await send(["pointerdown", 2, 0.9, touch], ["pointerdown", 1, 0.2, pen], ["pointermove", 1, 0.3, pen], [end, 2, 0.9, touch], ["pointermove", 1, 0.4, pen], ["pointerup", 1, 0.4, pen])
    await soon(async () => assert.equal((await zooms(told)).length, count + 1, end))
    const { from, to } = (await zooms(told)).at(-1)
    assert.ok(Math.abs((to - from) / (144 * 60_000) - 0.2) < 0.02, `${from} to ${to}`)
    // One finger reads from then on. With the ghost of the other one, it would zoom.
    await send(["pointerdown", 3, 0.3, touch], ["pointermove", 3, 0.4, touch], ["pointermove", 3, 0.6, touch], ["pointerup", 3, 0.6, touch])
    await page.waitForTimeout(250)
    assert.equal((await zooms(told)).length, count + 1, `after ${end}`)
    await page.reload()
  }
})

await check("a pinch in the corner stays with the chart when the button for all of it comes", async (page) => {
  const { box, pinch } = await desk(page, ["rows 1001"])
  const at = [box.x + box.width - 30, box.y + 12]
  await page.mouse.move(...at)
  const taken = await pinch(at, -4, 30)
  assert.equal(taken.filter((each) => !each).length, 0, "the page got a part of it")
  await page.getByRole("button", { name: "Show all" }).waitFor()
})

for (const isGroup of [false, true]) await check(`a part that the page gives back a moment later stays in view until then, ${isGroup ? "in a group" : "alone"}`, async (page) => {
  const { box, pinch, seen } = await desk(page, ["rows 1001"], { late: 80, isGroup })
  const at = [box.x + 300, box.y + 60]
  await page.mouse.move(...at)
  await pinch(at, -8, 12)
  const last = (await seen()).wide
  assert.ok(last < 900, `${last}`)
  const wides = await page.evaluate(async () => {
    const all = []
    for (const start = performance.now(); performance.now() - start < 900;) {
      all.push(window.page.seen().wide)
      await new Promise(requestAnimationFrame)
    }
    return all
  })
  assert.ok(wides.every((wide) => Math.abs(wide - last) < 1), `${last} rows in view, and then ${[...new Set(wides)].join(", ")}`)
})

for (const chart of ["rows 11", "bars 11", "grid"]) await check(`on paper there is nothing of what was read: ${chart.split(" ")[0]}`, async (page) => {
  const { box, frame } = await desk(page, [chart])
  await page.mouse.move(box.x + 200, box.y + 60)
  await page.locator(".ec-reading").waitFor()
  await page.emulateMedia({ media: "print" })
  await frame()
  const left = await page.evaluate(() => [".ec-beside", ".ec-cursor", ".ec-dot", ".ec-band", ".ec-cell"].filter((name) => [...document.querySelectorAll(name)].some((node) => getComputedStyle(node).display !== "none")))
  assert.deepEqual(left, [])
})

await check("a mouse that comes back to the very place that it left reads again", async (page, plot, reading) => {
  await mount(page, "latency")
  const box = await plot.boundingBox()
  for (let i = 0; i < 2; i++) {
    await page.mouse.move(box.x + 100, box.y + 60)
    await reading.waitFor()
    await page.mouse.move(box.x + 100, box.y + box.height + 200)
    await soon(async () => assert.equal(await reading.count(), 0))
  }
})

await check("a ring in a card beside a chart leaves no hole under it", async (page) => {
  await page.evaluate(() => window.page.cards())
  await page.locator(".ec-marks").waitFor()
  const [chart, pie, ring] = await Promise.all([".ec-figure:not(.ec-pie)", ".ec-pie", ".ec-round"].map((each) => page.locator(each).boundingBox()))
  assert.ok(Math.abs(chart.height - pie.height) < 12, JSON.stringify([chart, pie]))
  const [above, below] = [ring.y - chart.y, chart.y + chart.height - ring.y - ring.height]
  assert.ok(Math.abs(above - below) < 12, `${above} over it and ${below} under it`)
}, { width: 900 })

for (const [what, isTold] of [["forgotten", true], ["there", false], ["no rows", false]]) {
  await check(`a look of your own with \`area\` ${what} ${isTold ? "says so" : "says nothing"}`, async (page) => {
    const told = []
    page.on("pageerror", ({ message }) => told.push(message))
    await page.evaluate((what) => window.page.forgotten(what), what)
    await page.waitForTimeout(300)
    assert.equal(told.length, isTold ? 1 : 0, JSON.stringify(told))
  }, { expected: isTold ? /area\(h\.div/ : undefined })
}

await check("Escape ends what a resting mouse reads, also when the focus is elsewhere", async (page, plot, reading) => {
  await mount(page, "latency")
  await plot.hover()
  await reading.waitFor()
  await page.keyboard.press("Escape")
  await soon(async () => assert.equal(await reading.count(), 0))
})

await check("a long table scrolls in its place, by the keys too, and in a panel it leaves the plot as it is", async (page) => {
  await page.evaluate(() => window.page.narrow())
  const panel = page.locator(".panel")
  await panel.locator(".ec-plot").waitFor()
  await page.waitForTimeout(100)
  const before = await panel.locator(".ec-plot").boundingBox()
  const summary = await panel.locator("summary").boundingBox()
  await panel.locator("summary").click()
  await panel.locator(".ec-table").waitFor()
  assert.deepEqual(await panel.locator(".ec-plot").boundingBox(), before)
  // The mark beside it is another one now, and in Safari a little narrower.
  const { x, y } = await panel.locator("summary").boundingBox()
  assert.deepEqual([x, y], [summary.x, summary.y])
  const [table, whole] = [await panel.locator(".ec-scroll").boundingBox(), await panel.boundingBox()]
  assert.ok(table.y >= whole.y - 1 && table.y + table.height <= summary.y + 1 && table.height > 100, JSON.stringify([table, whole, summary]))
  await page.locator(".two summary").first().click()
  const scroll = page.locator(".two .ec-scroll")
  await scroll.waitFor()
  assert.ok((await scroll.boundingBox()).height <= 321)
  await scroll.focus()
  await page.keyboard.press("End")
  await soon(async () => assert.ok(await scroll.evaluate((node) => node.scrollTop) > 1000))
  // The names of the columns stay.
  const [head, top] = [await scroll.locator("thead th").first().boundingBox(), await scroll.boundingBox()]
  assert.ok(Math.abs(head.y - top.y) < 2, JSON.stringify([head, top]))
})

await check("amounts are not turned around on a page that goes from right to left", async (page) => {
  await page.evaluate(() => (document.documentElement.dir = "rtl"))
  await page.evaluate(() => window.page.narrow())
  await page.locator(".two .ec-legend b").first().waitFor()
  // The letter that is written first stands to the left.
  const isInOrder = (selector) => page.locator(selector).evaluateAll((all) => all.every((node) => {
    const text = [...node.childNodes].find((each) => each.nodeType === 3)
    const at = (from) => { const range = document.createRange(); range.setStart(text, from); range.setEnd(text, from + 1); return range.getBoundingClientRect().left }
    return at(0) < at(text.length - 1)
  }))
  assert.ok(await isInOrder(".two .ec-legend b"))
  await page.locator(".two summary").first().click()
  await page.locator(".two .ec-table td").nth(5).waitFor()
  assert.ok(await isInOrder(".two tbody td"))
})

await check("the name of what happened stands beside its mark, and what is thin can still be seen when it is read", async (page) => {
  await page.evaluate(() => window.page.narrow())
  const panel = page.locator(".panel")
  await panel.locator(".ec-event .ec-note").waitFor()
  const [name, mark] = [await panel.locator(".ec-event .ec-note").boundingBox(), await panel.locator(".ec-event circle").boundingBox()]
  assert.ok(name.x > mark.x + mark.width && Math.abs(name.y + name.height / 2 - mark.y - mark.height / 2) < 3, JSON.stringify([name, mark]))
})

await check("a chart inside another one tells only itself how large it is, and is drawn in its own size", async (page) => {
  await page.evaluate(() => window.page.nested())
  await page.locator(".inner .ec-marks").waitFor()
  await page.waitForTimeout(150)
  // The plot, and not the drawing in it: Firefox says of a drawing how wide it is with the lines in it.
  const sizes = await page.locator(".ec-marks").evaluateAll((all) => all.map((node) => [node.getAttribute("viewBox"), Math.round(node.closest(".ec-plot").getBoundingClientRect().width)]))
  assert.equal(sizes.length, 2)
  for (const [box, width] of sizes) assert.equal(Number(box.split(" ")[2]), width, JSON.stringify(sizes))
})

await check("any rule of the page goes before the look, by a class alone", async (page, plot, reading) => {
  await page.evaluate(() => window.page.style(`
    .ec-grid, .ec-y { display: none }
    .ec-figure { display: flex; flex-direction: column }
    .ec-legend { order: 1 }
    .ec-reading { color-scheme: dark }
    [data-mark=Intäkter] .ec-bars { fill-opacity: 0.4 }
    .ec-bars { fill-opacity: 0.8 }
    [data-mark=Kostnader] { color: rgb(1, 2, 3) }`))
  await mount(page, "result")
  const [figure, box] = [await page.locator(".ec-figure").boundingBox(), await plot.boundingBox()]
  const [words, legend] = [await page.locator(".ec-x").boundingBox(), await page.locator(".ec-legend").boundingBox()]
  // With no scale at the side, the plot has its room, and the words under it are still under it.
  assert.ok(box.x - figure.x < 12 && Math.abs(figure.x + figure.width - box.x - box.width) < 1, JSON.stringify([figure, box]))
  assert.ok(Math.abs(words.x - box.x) < 1 && words.y >= box.y + box.height)
  assert.ok(legend.y >= words.y + words.height - 1)
  assert.equal(await page.locator(".ec-grid").first().isVisible(), false)
  await plot.hover()
  await reading.waitFor()
  assert.deepEqual(await reading.evaluate((node) => [getComputedStyle(node).backgroundColor, getComputedStyle(node).color]), ["rgb(25, 25, 25)", "rgb(239, 239, 239)"])
  assert.deepEqual(await page.locator(".ec-marks .ec-bars").evaluateAll((all) => [...new Set(all.map((node) => getComputedStyle(node).fillOpacity))].sort()), ["0.4", "0.8"])
  // The look says the colour of a mark with two classes, and one of the page is still enough.
  assert.equal(await page.locator(".ec-mark[data-mark=Kostnader]").evaluate((node) => getComputedStyle(node).color), "rgb(1, 2, 3)")
})

await check("a name with no spaces does not make the page wider", async (page, plot, reading) => {
  await page.evaluate(() => window.page.longNames())
  await plot.waitFor()
  const box = await plot.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + 40)
  await reading.waitFor()
  const { width, x } = await reading.boundingBox()
  assert.ok(x >= 0 && x + width <= 320, `from ${x} to ${x + width}`)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
}, { width: 320 })

await check("a chart that is removed and one that comes disturb nobody, and a hidden one is drawn when it is seen", async (page) => {
  const { box } = await pair(page)
  await page.evaluate(() => { document.querySelectorAll(".ec-figure")[1].style.marginTop = "3000px" })
  await page.waitForTimeout(150)
  await page.mouse.move(box.x + 200, box.y + 60)
  await soon(async () => assert.equal(await page.locator(".ec-reading").count(), 1))
  assert.equal(await page.locator(".ec-chip").count(), 0)
  await page.evaluate(() => { document.querySelectorAll(".ec-figure")[1].style.marginTop = "0" })
  await soon(async () => assert.equal(await page.locator(".ec-chip").count(), 1))
})

await check("new data moves under a pointer that rests, and what is read is what is under it", async (page, plot) => {
  await page.evaluate(() => window.page.live())
  await plot.waitFor()
  await page.waitForTimeout(80)
  const box = await plot.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + 60)
  await soon(async () => assert.equal(await plot.getAttribute("aria-valuetext"), "50, A: 50"))
  const before = await page.locator(".ec-cursor").getAttribute("x1")
  await page.evaluate(() => window.page.next())
  await soon(async () => assert.equal(await plot.getAttribute("aria-valuetext"), "80, A: 80"))
  assert.equal(await page.locator(".ec-cursor").getAttribute("x1"), before)
})

// Only Chromium can be told to move two fingers.
if ((process.env.BROWSER ?? "chromium") === "chromium") await check("two fingers zoom", async (page) => {
  const { box, told } = await pair(page)
  const session = await page.context().newCDPSession(page)
  const fingers = (type, ...places) => session.send("Input.dispatchTouchEvent", { type, touchPoints: places.map((across, id) => ({ id, x: box.x + box.width * across, y: box.y + 90 })) })
  await fingers("touchStart", 0.4)
  await fingers("touchStart", 0.4, 0.6)
  for (let by = 0.02; by <= 0.2; by += 0.02) {
    await fingers("touchMove", 0.4 - by, 0.6 + by)
    await page.waitForTimeout(20)
  }
  await fingers("touchEnd")
  await soon(async () => {
    const { from, to } = (await told()).filter(({ _tag }) => _tag === "Zoomed").at(-1).window
    // From a fifth of the plot between them to three fifths: a third is in view.
    assert.ok(Math.abs((to - from) / (144 * 60_000) - 1 / 3) < 0.05, `${(to - from) / (144 * 60_000)}`)
  })
}, { touch: true })

/** Sends events of a pointer to the first plot, for what a test cannot do with one mouse. */
const hands = (page) => (...events) =>
  page.evaluate((events) => {
    const plot = document.querySelector(".ec-plot")
    const { left, top, width } = plot.getBoundingClientRect()
    for (const [type, pointerId, across, about = {}] of events) {
      const isDown = type === "pointerdown" || type === "pointermove"
      plot.dispatchEvent(new PointerEvent(type, { pointerId, pointerType: "mouse", button: 0, buttons: isDown ? 1 : 0, clientX: left + width * across, clientY: top + 60, bubbles: type !== "pointerleave", cancelable: true, ...about }))
    }
  }, events)
const zooms = async (told) => (await told()).filter(({ _tag }) => _tag === "Zoomed").map(({ window }) => window)

await check("a press that leaves the plot is no drag, and another hand does not pull one", async (page) => {
  const { told } = await pair(page)
  const send = hands(page)
  await send(["pointerdown", 1, 0.5], ["pointerleave", 1, 0.5], ["pointermove", 1, 0.7], ["pointermove", 1, 0.8])
  await page.waitForTimeout(60)
  assert.equal(await page.locator(".ec-marked").count(), 0)
  await send(["pointerup", 1, 0.8], ["pointerdown", 1, 0.2], ["pointermove", 1, 0.4])
  await page.locator(".ec-marked").first().waitFor()
  const before = await page.locator(".ec-part").innerText()
  await send(["pointerdown", 2, 0.9], ["pointermove", 2, 0.95], ["pointerup", 2, 0.95])
  await page.waitForTimeout(60)
  assert.equal(await page.locator(".ec-part").innerText(), before)
  await send(["pointerup", 1, 0.4])
  await soon(async () => {
    const [{ from, to }, ...more] = await zooms(told)
    assert.ok(more.length === 0 && Math.abs((to - from) / (144 * 60_000) - 0.2) < 0.02, `${from} to ${to}`)
  })
})

await check("a third finger does not make the view jump", async (page) => {
  const { told } = await pair(page)
  const touch = { pointerType: "touch" }
  await hands(page)(
    ["pointerdown", 1, 0.3, touch], ["pointerdown", 2, 0.5, touch], ["pointerdown", 3, 0.7, touch],
    ["pointermove", 1, 0.1, touch], ["pointerup", 3, 0.7, touch], ["pointermove", 1, 0.12, touch], ["pointermove", 1, 0.1, touch],
    ["pointerup", 1, 0.1, touch], ["pointerup", 2, 0.5, touch]
  )
  await page.waitForTimeout(300)
  for (const window of await zooms(told)) assert.ok(window === null || window.to - window.from > 0.9 * 144 * 60_000, JSON.stringify(window))
})

await check("the wheel goes sideways over a chart that is zoomed, and else over the page", async (page) => {
  await pair(page)
  const isTaken = () =>
    page.evaluate(() => !document.querySelector(".ec-plot").dispatchEvent(new WheelEvent("wheel", { deltaX: 40, clientX: 200, clientY: 60, bubbles: true, cancelable: true })))
  assert.equal(await isTaken(), false)
  await hands(page)(["pointerdown", 1, 0.2], ["pointermove", 1, 0.4], ["pointerup", 1, 0.4])
  await page.getByRole("button", { name: "Show all" }).first().waitFor()
  await soon(async () => assert.equal(await isTaken(), true))
})

for (const size of ["100%", "200%"]) {
  await check(`on a phone the box, the names of limits and the sum in a ring fit, with letters at ${size}`, async (page) => {
    // Letters as wide as these are the usual ones on some computers.
    await page.evaluate((size) => (window.page.style(`:root { font-size: ${size} } body { font-family: Verdana, 'DejaVu Sans' }`), window.page.large()), size)
    const plot = page.locator(".ec-plot")
    await plot.waitFor()
    await page.waitForTimeout(150)
    const sizeOf = (name) => page.locator(name).first().evaluate((node) => getComputedStyle(node).fontSize)
    assert.equal(await sizeOf(".ec-note"), await sizeOf(".ec-tick"))
    const box = await plot.boundingBox()
    for (const across of [0.05, 0.5, 0.95]) {
      await page.touchscreen.tap(box.x + box.width * across, box.y + 60)
      await page.locator(".ec-reading").waitFor()
      const { width, x } = await page.locator(".ec-reading").boundingBox()
      assert.ok(x >= 0 && x + width <= 375, `from ${x} to ${x + width}`)
    }
    // The chart is the first thing on the page, so there is no room over it.
    const { y } = await page.locator(".ec-reading").boundingBox()
    assert.ok(y >= 0, `it starts ${y} over the screen`)
    const hole = (await page.locator(".ec-round").boundingBox()).width * 0.92 * 0.7
    const { width } = await page.locator(".ec-amount").boundingBox()
    assert.ok(width <= hole, `${width} in a hole of ${hole}`)
  }, { width: 375, touch: true })
}

for (const down of [0, 60, 120, 200]) {
  await check(`all of the lines of a box are on the screen, ${down} pixels down the page`, async (page) => {
    await page.evaluate((down) => window.page.busy(down), down)
    const plot = page.locator(".ec-plot")
    await plot.waitFor()
    await page.waitForTimeout(150)
    const box = await plot.boundingBox()
    await page.touchscreen.tap(box.x + box.width * 0.62, box.y + 60)
    await page.locator(".ec-reading").waitFor()
    assert.equal(await page.locator(".ec-happened").count(), 4)
    const { y } = await page.locator(".ec-reading").boundingBox()
    assert.ok(y >= 0, `it starts ${y} over the screen`)
  }, { width: 375, touch: true })
}

await check("a finger reads the names of a pie, and what it read stays until it taps it again", async (page) => {
  await page.evaluate(() => window.page.large())
  const amount = page.locator(".ec-amount")
  await amount.waitFor()
  const all = await amount.textContent()
  const name = page.locator(".ec-names th").first()
  await name.tap()
  await soon(async () => assert.notEqual(await amount.textContent(), all))
  await page.waitForTimeout(100)
  assert.notEqual(await amount.textContent(), all)
  await name.tap()
  await soon(async () => assert.equal(await amount.textContent(), all))
}, { width: 375, touch: true })

await check("what is read is never under the button that shows all", async (page) => {
  const { box } = await pair(page)
  await hands(page)(["pointerdown", 1, 0.2], ["pointermove", 1, 0.5], ["pointerup", 1, 0.5])
  const button = page.getByRole("button", { name: "Show all" }).first()
  await button.waitFor()
  for (const across of [0.9, 0.95, 0.995]) {
    await page.mouse.move(box.x + box.width * across, box.y + 60)
    await page.waitForTimeout(60)
    const [one, other] = [await page.locator(".ec-reading").boundingBox(), await button.boundingBox()]
    assert.ok(one.x + one.width <= other.x || one.x >= other.x + other.width || one.y >= other.y + other.height, JSON.stringify([one, other]))
  }
})

await check("an element of your own over a place stays inside the plot, with all of its words", async (page, plot) => {
  await page.evaluate(() => window.page.ownBox())
  await plot.waitFor()
  await page.waitForTimeout(100)
  const box = await plot.boundingBox()
  for (const across of [0.01, 0.2, 0.5, 0.8, 0.99]) {
    await page.mouse.move(box.x + box.width * across, box.y + 60)
    await page.waitForTimeout(60)
    const mine = await page.locator(".mine-box").evaluate((node) => ({ ...node.getBoundingClientRect().toJSON(), words: node.scrollWidth, room: node.clientWidth }))
    assert.ok(mine.left >= box.x - 1 && mine.right <= box.x + box.width + 1 && mine.words <= mine.room + 1, `${across}: ${JSON.stringify(mine)}`)
  }
})

await check("the button of a group gives the focus to the chart that a person was at", async (page) => {
  await page.evaluate(() => window.page.oneButton())
  const second = page.locator(".ec-plot").nth(1)
  await second.waitFor()
  await second.focus()
  await page.keyboard.press("+")
  const button = page.locator(".all")
  await button.waitFor()
  await button.focus()
  await page.keyboard.press("Enter")
  await soon(async () => assert.equal(await page.locator(".all").count(), 0))
  await soon(async () => assert.ok(await second.evaluate((node) => node === document.activeElement)))
})

await check("a chart is right in the first frame that a person sees", async (page) => {
  const seen = await page.evaluate(() => window.page.first())
  assert.equal(new Set(seen).size, 1, seen.join("; "))
  assert.ok(!seen[0].startsWith("0 0 640 240") && / 3 \d+$/.test(seen[0]), seen[0])
})

await check("a chart in a tab that is not shown has its marks, and its size when it is", async (page) => {
  await page.evaluate(() => window.page.tab())
  await page.locator(".ec-marks").waitFor({ state: "attached" })
  await page.waitForTimeout(100)
  assert.equal(await page.locator(".ec-mark path").count(), 3)
  await page.evaluate(() => window.page.showTab())
  const box = await page.locator(".ec-plot").boundingBox()
  await soon(async () => assert.equal(await page.locator(".ec-marks").getAttribute("viewBox"), `0 0 ${Math.round(box.width)} ${Math.round(box.height)}`))
})

await check("what follows the pointer is in a layer of its own", async (page, plot) => {
  await mount(page, "latency")
  await plot.hover()
  const over = page.locator(".ec-over")
  await over.waitFor()
  assert.equal(await over.evaluate((node) => getComputedStyle(node).willChange), "transform")
  assert.equal(await page.locator(".ec-over .ec-cursor").count(), 1)
  assert.equal(await page.locator(".ec-over .ec-mark").count(), 0)
})

await check("pieces with an own look beside our style sheet keep it", async (page) => {
  await page.evaluate(() => window.page.bare())
  const grid = page.locator(".ec-grid").first()
  await grid.waitFor({ state: "attached" })
  const look = await grid.evaluate((node) => [getComputedStyle(node).strokeOpacity, getComputedStyle(node).stroke === getComputedStyle(document.body).color])
  assert.deepEqual(look, ["0.12", true])
})

await check("the first tap reads the row under the finger, and the second presses it", async (page, plot) => {
  await page.evaluate(() => window.page.pressed())
  await plot.waitFor()
  await page.waitForTimeout(80)
  const { height, width, x, y } = await plot.boundingBox()
  const tap = () => page.touchscreen.tap(x + width / 4, y + height / 2)
  await tap()
  await soon(async () => assert.match(await plot.getAttribute("aria-valuetext"), /^(99|100),/))
  await page.waitForTimeout(80)
  assert.equal(await page.evaluate(() => window.page.lastPressed()), null)
  await tap()
  await soon(async () => assert.ok([99, 100].includes(await page.evaluate(() => window.page.lastPressed()))))
}, { touch: true })

await check("the button that shows all gives the focus back to its chart", async (page) => {
  const { box } = await pair(page)
  await page.mouse.move(box.x + 100, box.y + 60)
  await page.keyboard.press("Tab")
  const plot = page.locator(".ec-plot").first()
  await plot.focus()
  await page.keyboard.press("+")
  const button = page.getByRole("button", { name: "Show all" }).first()
  await button.waitFor()
  await button.focus()
  await page.keyboard.press("Enter")
  await soon(async () => assert.ok(await plot.evaluate((node) => node === document.activeElement)))
  assert.equal(await page.getByRole("button", { name: "Show all" }).count(), 0)
})

await check("a dark page is printed with dark words on white", async (page) => {
  await page.emulateMedia({ colorScheme: "dark" })
  await page.evaluate(() => (document.documentElement.style.colorScheme = "light dark"))
  await mount(page, "latency")
  const light = () => page.locator(".ec-figure").evaluate((node) => {
    const [red] = getComputedStyle(node).color.match(/[\d.]+/g).map(Number)
    return red
  })
  const onScreen = await light()
  await page.emulateMedia({ media: "print", colorScheme: "dark" })
  const onPaper = await light()
  assert.ok(onPaper < onScreen, `${onPaper} on paper and ${onScreen} on the screen`)
})

await check("the pointer reads the dot that is nearest", async (page, plot) => {
  await kind(page, "Size against time")
  const box = await plot.boundingBox()
  const said = async (across, down) => {
    await page.mouse.move(box.x + box.width * across, box.y + box.height * down)
    await page.waitForTimeout(60)
    return plot.getAttribute("aria-valuetext")
  }
  assert.match(await said(0.5, 0.86), /, Cached: /)
  assert.match(await said(0.5, 0.5), /, Not cached: /)
  assert.equal(await page.locator(".ec-dot").count(), 1)
  await said(0.5, 0.05)
  assert.equal(await page.locator(".ec-dot").count(), 0)
})

let failed = 0
let next = 0
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < checks.length) {
    const result = await perform(checks[next], next++)
    failed += result
  }
}))
if (!process.env.KEEP) rmSync(at(out), { recursive: true })
console.log(failed === 0 ? "every check passed" : `${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
