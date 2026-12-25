// Checks in a real browser what no other test can. `node test/browser/run.mjs`, with CHROME as the path of a Chromium.
import { build } from "esbuild"
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import assert from "node:assert/strict"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { launch } from "./chrome.mjs"
import * as data from "../../demo/data.ts"
import { Figure } from "../../src/index.ts"
import { Kinds } from "./kinds.ts"

const at = (file) => new URL(file, import.meta.url).pathname
mkdirSync(at("out"), { recursive: true })
await build({ entryPoints: [at("page.ts")], bundle: true, minify: true, format: "iife", outfile: at("out/page.js"), logLevel: "error" })
writeFileSync(at("out/charts.css"), readFileSync(at("../../src/charts.css")))

// Effect 4.2.1 writes a style that changes as an attribute, which a strict policy refuses. 4.2.2 sets it in another way.
const isStrict = createRequire(import.meta.url)("effect/package.json").version !== "4.2.1"
if (!isStrict) console.log("With Effect 4.2.1, the policy of the pages lets styles through")

/** A page of its own for each check. The policy refuses every style that is written in the page. */
const html = (body = "") => `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="style-src 'self' file:${isStrict ? "" : " 'unsafe-inline'"}; script-src 'self' file:">
<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="charts.css"><div id="app">${body}</div><button>Next</button><script src="page.js"></script></html>`

const only = process.argv[2]
const checks = []
/** Each check has a browser of its own, so that they can run beside each other and one cannot disturb another. */
const check = async (name, run, options = {}) => {
  if (only === undefined || name.includes(only)) checks.push({ name, run, options })
}
const perform = async ({ name, options, run }, count) => {
  const said = []
  const file = at(`out/${count}.html`)
  writeFileSync(file, html(options.body))
  const browser = await launch()
  const context = await browser.newContext({ viewport: { width: options.width ?? 700, height: 600 }, hasTouch: options.touch ?? false })
  const page = await context.newPage()
  const problems = []
  page.on("pageerror", (error) => problems.push(String(error)))
  page.on("console", (message) => ["error", "warning"].includes(message.type()) && problems.push(message.text()))
  try {
    // SLOW=8 is a computer that is eight times as slow, as one that does much else. Only Chromium can do this.
    if (process.env.SLOW) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.SLOW) })
    await page.goto(`file://${file}`)
    await run(page, page.locator(".ec-plot"), page.locator(".ec-reading"), (words) => said.push(`\n      ${words}`))
    assert.deepEqual(problems, [])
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

for (const kind of ["walk", "noise", "spikes", "gaps"]) {
  for (const ratio of [1, 2]) {
    await check(`a line of fewer points looks like the full one: ${kind}, ${ratio} screen pixels`, async (page, _, __, say) => {
      const { different, furthest } = await page.evaluate(([kind, ratio]) => window.page.difference(kind, ratio), [kind, ratio])
      say(`${(different * 100).toFixed(2)}% of its pixels differ, by ${furthest} of 255 at most`)
      // WebKit smooths the edge of a line that goes over itself in another way, so there the two differ more.
      const most = process.env.BROWSER === "webkit" ? 0.1 : ratio === 1 ? 0.025 : 0.06
      assert.ok(different < most, `${different}`)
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
  assert.equal(await plot.evaluate((node) => getComputedStyle(node).touchAction), "pan-y")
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
        const { width: wide, x } = await reading.boundingBox()
        assert.ok(x >= 0 && x + wide <= width, `from ${x} to ${x + wide} at ${across}`)
        // Clear of the row that it is about.
        const row = box.x + box.width * across
        assert.ok(x > row - box.width / 20 || x + wide < row + box.width / 20)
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
  const ticks = (i) => page.locator(".ec-frame").nth(i).locator(".ec-axis:last-child .ec-tick").allInnerTexts()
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

await check("every image can be read by a browser, and has its words inside", async (page) => {
  assert.deepEqual(await page.evaluate(() => window.page.images()), [])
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

for (const width of [320, 390]) {
  await check(`a heatmap is read cell by cell, and what is read stays inside the page at ${width} pixels`, async (page, plot, reading) => {
    await kind(page, "Errors by service and hour")
    const box = await plot.boundingBox()
    for (const [across, down, words] of [[0.01, 0.05, "checkout, 00:00"], [0.99, 0.05, "checkout, 23:00"], [0.51, 0.3, "search, 12:00"], [0.02, 0.7, "mail, 00:00"], [0.51, 0.95, "a-service-with-a-name-that-is-far-too-long, 12:00"], [0.47, 0.95, "a-service-with-a-name-that-is-far-too-long, 11:00"], [0.99, 0.95, "a-service-with-a-name-that-is-far-too-long, 23:00"]]) {
      await page.mouse.move(box.x + box.width * across, box.y + box.height * down)
      await soon(async () => assert.ok((await reading.innerText()).startsWith(words), `${await reading.innerText()} is not ${words}`))
      const { width: wide, x } = await reading.boundingBox()
      assert.ok(x >= 0 && x + wide <= width, `from ${x} to ${x + wide} at ${words}`)
      // The frame stands on the cell that is read.
      const cell = await page.locator(".ec-cell").boundingBox()
      const [left, top] = [box.x + box.width * across, box.y + box.height * down]
      assert.ok(cell.x <= left + 1 && cell.x + cell.width >= left - 1 && cell.y <= top + 1 && cell.y + cell.height >= top - 1)
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }, { width })
}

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
console.log(failed === 0 ? "every check passed" : `${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
