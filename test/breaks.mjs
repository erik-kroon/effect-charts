// Plants one mistake at a time and runs the tests, which must fail. A mistake that no test finds means that a promise has no
// guard. `node test/breaks.mjs` works on a copy, so your files stay as they are.
import { execFile } from "node:child_process"
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const breaks = [
  ["a gap is drawn as zero", "src/Chart.ts", "values[i] = isKnown ? value : NaN", "values[i] = isKnown ? value : 0"],
  ["a missing value has no name", "src/Chart.ts", "if (value !== value) return missing", "if (value !== value) return format(0)"],
  ["a row that a mark has nothing to do with is called missing", "src/Scene.ts", "if (series.absent?.[position] === 1) return []", ""],
  ["the scale starts at the lowest value", "src/Scene.ts", "zero && scale === undefined ? [0] : []", "[]"],
  ["bars may leave out zero", "src/Scene.ts", "isOnFloor ? [series.high] : [series.low, series.high]", "[series.high]"],
  ["a loss is drawn above zero", "src/internal/path.ts", "const up = to >= from ? -1 : 1", "const up = -1"],
  ["a known zero cannot be seen", "src/internal/path.ts", "Math.max(leastHeight, length)", "length"],
  ["a stack does not stand on what is under it", "src/Chart.ts", "high[i] = top[i]! + value", "high[i] = value"],
  ["a line loses its highest point", "src/internal/path.ts", "        highest = next\n        high = i\n", "        highest = next\n"],
  ["a line goes on over a gap", "src/internal/path.ts", "(xs[i]! - xs[latest]!) * across >= 1) end()", "false) end()"],
  ["a path grows with its gaps", "src/internal/path.ts", "        gaps++\n        continue\n", "        break\n"],
  ["a value alone between gaps is gone", "src/internal/path.ts", "if (x.length === 1) {\n", "if (x.length === 1) return\n    else if (x.length === 0) {\n"],
  ["a smooth line goes past its values", "src/internal/path.ts", "Math.min(Math.abs(one), Math.abs(other), 0.5 * Math.abs(middle))", "3 * Math.abs(middle)"],
  ["a forecast is read as if it had happened", "src/Scene.ts", "name: isEstimate ? series.estimateName ?? series.name : series.name", "name: series.name"],
  ["a forecast is drawn as settled", "src/Scene.ts", "if (part.isEstimate !== isEstimate || first >= last) continue", "if (isEstimate || first >= last) continue"],
  ["the caller gets the index of the sorted rows", "src/Chart.ts", "this.#order === undefined ? position : this.#order[position]!", "position"],
  ["rows with no date vanish without a count", "src/Chart.ts", "skipped: rows.length - known.xs.length", "skipped: 0"],
  ["charts are compared by what they hold", "src/Chart.ts", "return this === that", "return that instanceof Chart && that.length === this.length"],
  ["words of a scale stand on each other", "src/Scene.ts", "if (start < end + 10) return", ""],
  ["the first month does not say its year", "src/Scale.ts", `{ month: "short", year: "numeric" }).format(each)`, `{ month: "short" }).format(each)`],
  ["a tick shows how a computer counts", "src/Scale.ts", "(isExact ? i / inverse : i * step) + 0", "i * step"],
  ["the keys do nothing", "src/Plot.ts", "ArrowRight: (at, step) => at + step", "ArrowRight: (at) => at"],
  ["a zone forgets that its clock changes", "src/Zone.ts", "return at < known.from ? known.before : known.after", "return known.before"],
  ["a day with no midnight has no tick", "src/Zone.ts", "      return before\n", "      return NaN\n"],
  ["days are counted as 24 hours", "src/Scale.ts", "zone === undefined || typeof every", "true || typeof every"],
  ["an hour that comes twice has its ticks once", "src/Scale.ts", `if (unit === "ms" && length < hour)`, `if (false)`],
  ["a zero on a scale of tens looks missing", "src/Chart.ts", "const high = each.values.map(scale.place)\n", "const high = each.values.map(scale.place)\n    each.values.forEach((value, i) => { if (high[i] !== high[i]) each.values[i] = NaN })\n"],
  ["a limit is outside the scale", "src/Scene.ts", "...chart.rules.map(({ y }) => y), ", ""],
  ["a mark that is hidden still takes its room in a stack", "src/Chart.ts", "const series = restacked(this.#fields.all.filter(({ name }) => !hidden.includes(name)), this.length, this.y)", "const series = this.#fields.all.filter(({ name }) => !hidden.includes(name))"],
  ["a zoom goes past the ends of the chart", "src/internal/zoom.ts", "Math.min(whole.to - wide, Math.max(whole.from, start))", "start"],
  ["the wheel tells every turn", "src/Plot.ts", "looks({ moving: next ?? whole })", "looks({ window: next })"],
  ["a chart of a group reads a row that is far away", "src/Plot.ts", "position: isFar ? undefined : near", "position: near"],
  ["the group does not hear of a zoom", "src/PlotGroup.ts", "look.moving === null && !isSame(", "false && !isSame("],
  ["the owner does not decide what is in view", "src/Plot.ts", "group === undefined && props.window !== undefined ? props.window : shared.window", "shared.window"],
  ["the end of a drag is a click", "src/Follow.ts", "event.timeStamp - draggedAt < 50", "false", "a drag zooms every chart"],
  ["the wheel no longer scrolls the page", "src/Follow.ts", "if (!isPinch && !isSideways) return", "", "the wheel scrolls the page"],
  ["Escape does not end a drag", "src/Follow.ts", `event.key !== "Escape" || drag?.isDrag !== true`, "true", "Escape forgets a drag"],
  ["bytes are counted in thousands", "src/Scene.ts", "base === undefined || most < base ? 1 :", "true ? 1 :"],
  ["charts under each other do not line up", "src/Scene.ts", "if (domain !== undefined) return domain\n  const hasBars", "const hasBars"],
  ["a chart takes the pointer of its neighbour for its own", "src/Plot.ts", "isHere: model.position !== null", "isHere: position !== undefined"],
  ["a round number is moved a whole step", "src/Scale.ts", "Math.abs(steps - nearest) <= 1e-9 + Math.abs(steps) * 1e-12 ? nearest : round(steps)", "round(steps)"],
  ["the page cannot use its own keys", "src/Plot.ts", `(key === "Escape" && position !== undefined)`, "true", "still belongs to the page"],
  ["what is read goes outside the page", "src/Figure.ts", "- 1rem)`", "+ 9rem)`", "stays inside the page"],
  ["a finger cannot scroll the page", "src/Follow.ts", `node.style.touchAction = "pan-y"`, `node.style.touchAction = "none"`, "a finger reads"],
  ["a tap beside the chart does not end the reading", "src/Follow.ts", `    isHeld = event.pointerType === "touch"\n    soon()\n  }, { signal })\n  node.addEventListener("pointerup"`, `    isHeld = false\n    soon()\n  }, { signal })\n  node.addEventListener("pointerup"`, "a finger that slides"],
  ["points are moved to the middle of their column", "src/internal/path.ts", "pen.to(placeX(view, xs[i]!), placeY(view, ys[i]!))", "pen.to(Math.floor(placeX(view, xs[i]!)) + 0.5, placeY(view, ys[i]!))", "looks like the full one: walk"],
  ["the page jumps when the chart is measured", "src/Draw.ts", "`${Math.ceil((longest + 3) / 1.2) / 10}em`", "`${scene.width / 10}`", "nothing moves: cash"],
  ["what was read stays when the mouse leaves", "src/Plot.ts", "Left: () => (model.isByKeys ? $.model : stop())", "Left: () => $.model"],
  ["the mouse takes the row from the keys", "src/Plot.ts", "Left: () => (model.isByKeys ? $.model : stop())", "Left: () => stop()"],
  ["reading starts in the forecast", "src/Plot.ts", "if (values[i] === values[i] && estimated?.[i] !== 1) return i", "if (values[i] === values[i]) return i"],
  ["new rows move what a person reads", "src/Plot.ts", "model.position !== null && chart.xs[model.position] === x", "model.position !== null"],
  ["the owner of the reading is not heard", "src/Plot.ts", "const x = props.reading === undefined ? look.x : props.reading", "const x = look.x"],
  ["the same row is told on every move", "src/Plot.ts", "if (position === now && model.position === position)", "if (false)"],
  ["a screen reader does not hear that a row is a forecast", "src/Draw.ts", "` (${series.estimateName})`", `""`],
  ["a line runs far outside the plot", "src/internal/path.ts", "x >= left && x <= right && y >= top && y <= foot", "true"],
  ["bars run far outside the plot", "src/internal/path.ts", "if (x > box.right || x + slot.width < box.left) continue", ""],
  ["a value outside the scale is drawn over the page", "src/Scene.ts", "|| found[0] < low || found[1] > high", ""],
  ["a window between two rows is empty", "src/Scene.ts", "if (isWhole || series.kind === \"bar\") continue", "continue"],
  ["a month that did not come is not seen", "src/Chart.ts", "x.every === undefined ? known : withMissing(known, x.every, zone)", "known"],
  ["one odd row takes the width of every bar", "src/Chart.ts", "step > widest / 10_000 && step < least", "step > 0 && step < least"],
  ["two ticks say the same", "src/Scale.ts", "if (new Set(texts).size === all.length) break", "break"],
  ["half of a thing is counted", "src/Scene.ts", "Math.max(least, stepOf(extent[0] / unit, extent[1] / unit, count) * unit)", "stepOf(extent[0] / unit, extent[1] / unit, count) * unit"],
  ["a year has a sign between its digits", "src/Scale.ts", "canBeYears && areYears(all)", "false"],
  ["a scale that goes down is drawn wrong and says nothing", "src/Chart.ts", "y.domain !== undefined && !(y.domain[0] < y.domain[1])", "false"],
  ["a large chart has no words", "src/Figure.ts", "chart.length <= mostRows ? h.lazy(Draw.table, chart, label) : h.lazy(Draw.summary, chart, label, summary)", "chart.length <= mostRows && h.lazy(Draw.table, chart, label)"],
  ["a style in the page of a server", "src/Draw.ts", `h.g.key("grid").children(`, `h.g.key("grid").style({ opacity: "1" }).children(`]
]

const root = new URL("..", import.meta.url).pathname
const only = process.argv[2]
const run = async ([name, file, from, to, inBrowser]) => {
  const copy = mkdtempSync(join(tmpdir(), "effect-charts-"))
  try {
    for (const each of ["src", "test", "demo", "package.json", "tsconfig.json", "vitest.config.ts"]) {
      cpSync(join(root, each), join(copy, each), { recursive: true, filter: (path) => !path.endsWith("/out") })
    }
    symlinkSync(join(root, "node_modules"), join(copy, "node_modules"))
    const text = readFileSync(join(copy, file), "utf8")
    if (text.split(from).length !== 2) return `STALE  ${name}: its code stands ${text.split(from).length - 1} times in ${file}`
    writeFileSync(join(copy, file), text.replace(from, () => to))
    // Some mistakes can only be seen in a browser. They name the check that has to find them.
    const command = inBrowser === undefined
      ? [join(root, "node_modules/vitest/vitest.mjs"), "run", "--bail", "1", "--maxWorkers", "1"]
      : [join(copy, "test/browser/run.mjs"), inBrowser]
    const { code, output } = await new Promise((resolve) =>
      execFile(process.execPath, command, { cwd: copy }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, output: stdout + stderr })))
    const by = output.match(/FAIL\s+(.*)/)?.[1]
    return code !== 0 && by !== undefined ? `found  ${name}\n         by ${by}` : `MISSED ${name}`
  } finally {
    rmSync(copy, { recursive: true })
  }
}

const waiting = breaks.filter(([name]) => only === undefined || name.includes(only))
let failed = 0
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let next = waiting.shift(); next !== undefined; next = waiting.shift()) {
    const said = await run(next)
    if (!said.startsWith("found")) failed++
    console.log(said)
  }
}))
console.log(failed === 0 ? "every mistake was found" : `${failed} not found`)
process.exit(failed === 0 ? 0 : 1)
