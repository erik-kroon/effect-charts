import { columns } from "./data.js"
import { core } from "./run-core.js"; import { tanstackSvg, tanstackCanvas } from "./run-tanstack.js"; import { uplot } from "./run-uplot.js"; import { viz, vizDown } from "./run-viz.js"; import { euiMany } from "./run-eui.js"
const libs = { core, uplot, tanstackSvg, tanstackCanvas, viz, vizDown }
const frame = () => new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0) }))
const med = (a) => a.sort((x, y) => x - y)[a.length >> 1]
const box = () => { const d = document.createElement("div"); d.style.width = "600px"; document.body.append(d); return d }
window.one = async (name, n, runs) => { const a = columns(n, 1), b = columns(n, 2), m = [], u = [], mp = []
  for (let i = 0; i < runs + 2; i++) { const el = box(); await frame(); const t = performance.now(); const h = libs[name].mount(el, a); await Promise.resolve(); el.getBoundingClientRect(); const js = performance.now() - t; await frame(); const all = performance.now() - t; const t2 = performance.now(); h.update(b); await Promise.resolve(); el.getBoundingClientRect(); const up = performance.now() - t2; await frame(); if (i > 1) { m.push(js); mp.push(all); u.push(up) } el.remove() }
  return { mount: med(m), painted: med(mp), update: med(u) } }
window.many = async (name, n, count, runs) => { const all = Array.from({ length: count }, (_, i) => columns(n, i + 1)), m = [], nodes = []
  for (let r = 0; r < runs + 2; r++) { const els = all.map(box); await frame(); const t = performance.now(); els.forEach((el, i) => libs[name].mount(el, all[i])); await Promise.resolve(); document.body.getBoundingClientRect(); if (r > 1) m.push(performance.now() - t); nodes.push(document.body.querySelectorAll("*").length); await frame(); els.forEach((e) => e.remove()) }
  return { mount: med(m), nodes: nodes[0] } }
window.eui = async (n, count, runs) => { const m = [], hov = []
  for (let r = 0; r < runs + 2; r++) { const el = box(); for (let i = 0; i < count; i++) columns(n, i + 1); await frame(); const t = euiMany(el, n, count); while (el.querySelectorAll("svg").length < count) await Promise.resolve(); document.body.getBoundingClientRect(); if (r > 1) m.push(performance.now() - t); await frame()
    const target = el.querySelector(".eui"); for (let i = 0; i < 12; i++) { const t2 = performance.now(); let done; const seen = new Promise((res) => (done = res)); const o = new MutationObserver(() => { o.disconnect(); done(performance.now()) }); o.observe(el, { subtree: true, childList: true, attributes: true, characterData: true }); target.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 10 + i * 7, clientY: 20 })); const raf = await new Promise((res) => requestAnimationFrame(() => res(performance.now()))); const end = await seen; if (i > 2 && r > 1) hov.push(end - Math.min(raf, end)) }
    el.remove() }
  return { mount: med(m), hoverAfterFrame: med(hov) } }
