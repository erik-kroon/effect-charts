import { columns } from "./data.js"; import { euiMany } from "./run-eui.js"; import { tanstackSvg, tanstackCanvas } from "./run-tanstack.js"; import { uplot } from "./run-uplot.js"
const libs = { tanstackSvg, tanstackCanvas, uplot }
const wait = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)))
const q = (a, p) => a.sort((x, y) => x - y)[Math.floor(a.length * p)]
window.hover = async (name, n) => { document.body.innerHTML = ""; const el = document.createElement("div"); el.style.width = "600px"; document.body.append(el)
  if (name === "eui") euiMany(el, n, 20); else for (let i = 0; i < 20; i++) { const d = document.createElement("div"); el.append(d); libs[name].mount(d, columns(n, i + 1)) }
  await wait(); await wait()
  const target = name === "eui" ? el.querySelector(".eui") : name === "uplot" ? el.querySelector(".u-over") : (el.querySelector("svg") ?? el.querySelector("canvas")); const box = target.getBoundingClientRect(), times = []; let changed = 0
  new MutationObserver((l) => (changed += l.length)).observe(el, { subtree: true, childList: true, attributes: true, characterData: true })
  for (let i = 0; i < 80; i++) { let a; const o = { bubbles: true, clientX: box.left + 60 + i * 6, clientY: box.top + 80, pointerType: "mouse", pointerId: 1 }
    await new Promise((res) => { requestAnimationFrame(() => (a = performance.now())); const t = performance.now(); target.dispatchEvent(new PointerEvent("pointermove", o)); target.dispatchEvent(new MouseEvent("mousemove", o)); const sync = performance.now() - t; requestAnimationFrame(() => { queueMicrotask(() => { const c = new MessageChannel(); document.body.getBoundingClientRect(); times.push(sync + performance.now() - a); c.port1.onmessage = res; c.port2.postMessage(0) }) }) }) }
  return { p50: q(times.slice(10), 0.5), p95: q(times.slice(10), 0.95), changed } }
