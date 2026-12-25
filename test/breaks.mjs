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
  ["a forecast is read as if it had happened", "src/Scene.ts", "name: isEstimate ? estimateTextOf(scene.chart, series) : series.name", "name: series.name"],
  ["a forecast is drawn as settled", "src/Scene.ts", "if (part.isEstimate !== isEstimate || first >= last) continue", "if (isEstimate || first >= last) continue"],
  ["the caller gets the index of the sorted rows", "src/Chart.ts", "order === undefined ? position : order[position]!\n    return row", "position\n    return row"],
  ["rows with no date vanish without a count", "src/Chart.ts", "skipped: rows.length - known.xs.length", "skipped: 0"],
  ["charts are compared by what they hold", "src/Chart.ts", "return this === that", "return that instanceof Chart && that.length === this.length"],
  ["words of a scale stand on each other", "src/internal/labels.ts", "if (start < end + 10) return", ""],
  ["the first month does not say its year", "src/Scale.ts", `{ month: "short", year: "numeric" }).format(each)`, `{ month: "short" }).format(each)`],
  ["a tick shows how a computer counts", "src/Scale.ts", "(isExact ? i / inverse : i * step) + 0", "i * step"],
  ["the keys do nothing", "src/Plot.ts", "ArrowRight: (at, step) => at + step", "ArrowRight: (at) => at"],
  ["a zone forgets that its clock changes", "src/Zone.ts", "return at < known.from ? known.before : known.after", "return known.before"],
  ["a day with no midnight has no tick", "src/Zone.ts", "      return before\n", "      return NaN\n"],
  ["days are counted as 24 hours", "src/Scale.ts", "zone === undefined || typeof every", "true || typeof every"],
  ["an hour that comes twice has its ticks once", "src/Scale.ts", `if (unit === "ms" && length < hour)`, `if (false)`],
  ["a zero on a scale of tens looks missing", "src/Chart.ts", "if (place !== place && value === value) unplaced++", "if (place !== place && value === value) each.values[each.values.indexOf(value)] = NaN"],
  ["a limit is outside the scale", "src/Scene.ts", "...chart.rules.map(({ y }) => y), ", ""],
  ["a mark that is hidden still takes its room in a stack", "src/Chart.ts", "const series = restacked(this.#own.all.filter(({ name }) => !hidden.includes(name)), this.length, this.y)", "const series = this.#own.all.filter(({ name }) => !hidden.includes(name))"],
  ["a zoom goes past the ends of the chart", "src/internal/zoom.ts", "Math.min(whole.to - wide, Math.max(whole.from, start))", "start"],
  ["the wheel tells every turn", "src/Plot.ts", "looks({ moving: next ?? whole })", "looks({ window: next })"],
  ["a chart of a group reads a row that is far away", "src/Plot.ts", "position: isFar ? undefined : near", "position: near"],
  ["the group does not hear of a zoom", "src/PlotGroup.ts", "look.moving === null && !isSame(", "false && !isSame("],
  ["the owner does not decide what is in view", "src/Plot.ts", "group === undefined && props.window !== undefined ? props.window : shared.window", "shared.window"],
  ["the end of a drag is a click", "src/Follow.ts", "event.timeStamp - draggedAt < 50", "false", "a drag zooms every chart"],
  ["the wheel no longer scrolls the page", "src/Follow.ts", "if (!isPinch && !isSideways) return", "", "the wheel scrolls the page"],
  ["Escape does not end a drag", "src/Follow.ts", `event.key !== "Escape" || drag?.isDrag !== true`, "true", "Escape forgets a drag"],
  ["bytes are counted in thousands", "src/Scene.ts", "base === undefined || most < base ? 1 :", "true ? 1 :"],
  ["charts under each other do not line up", "src/Scene.ts", "if (domain !== undefined) return domain\n", ""],
  ["a chart takes the pointer of its neighbour for its own", "src/Plot.ts", "isHere: model.position !== null", "isHere: position !== undefined"],
  ["a round number is moved a whole step", "src/Scale.ts", "Math.abs(steps - nearest) <= 1e-9 + Math.abs(steps) * 1e-12 ? nearest : round(steps)", "round(steps)"],
  ["the page cannot use its own keys", "src/Plot.ts", `(key === "Escape" && position !== undefined)`, "true", "still belongs to the page"],
  ["what is read goes outside the page", "src/Figure.ts", "- 1rem)`", "+ 9rem)`", "stays inside the page"],
  ["a finger cannot scroll the page", "src/Follow.ts", `node.style.touchAction = "pan-y"`, `node.style.touchAction = "none"`, "a finger reads"],
  ["a tap beside the chart does not end the reading", "src/Follow.ts", `    isHeld = event.pointerType === "touch"\n    soon()\n  })\n  on(node, "pointerup"`, `    isHeld = false\n    soon()\n  })\n  on(node, "pointerup"`, "a finger that slides"],
  ["points are moved to the middle of their column", "src/internal/path.ts", "pen.to(placeX(view, xs[i]!), placeY(view, ys[i]!))", "pen.to(Math.floor(placeX(view, xs[i]!)) + 0.5, placeY(view, ys[i]!))", "looks like the full one: walk"],
  ["the page jumps when the chart is measured", "src/Draw.ts", "`${Math.ceil((longest + 3) / 1.2) / 10}em`", "`${scene.width / 10}`", "nothing moves: cash"],
  ["what was read stays when the mouse leaves", "src/Plot.ts", "Left: () => (model.isByKeys ? $.model : stop())", "Left: () => $.model"],
  ["the mouse takes the row from the keys", "src/Plot.ts", "Left: () => (model.isByKeys ? $.model : stop())", "Left: () => stop()"],
  ["reading starts in the forecast", "src/Plot.ts", "if (values[i] === values[i] && estimated?.[i] !== 1) return i", "if (values[i] === values[i]) return i"],
  ["new rows move what a person reads", "src/Plot.ts", "model.position !== null && chart.xs[model.position] === x", "model.position !== null"],
  ["the owner of the reading is not heard", "src/Plot.ts", "const x = props.reading === undefined ? look.x : props.reading", "const x = look.x"],
  ["the same row is told on every move", "src/Plot.ts", "if (position === now && model.position === position)", "if (false)"],
  ["a screen reader does not hear that a row is a forecast", "src/Draw.ts", "` (${estimateName})`", `""`],
  ["a line runs far outside the plot", "src/internal/path.ts", "x >= left && x <= right && y >= top && y <= foot", "true"],
  ["bars run far outside the plot", "src/internal/path.ts", "if (x > box.right || x + width < box.left) continue", ""],
  ["a value outside the scale is drawn over the page", "src/Scene.ts", "|| found[0] < low || found[1] > high", ""],
  ["a window between two rows is empty", "src/Scene.ts", "if (isWhole || series.kind === \"bar\" || series.kind === \"dot\") continue", "continue"],
  ["a month that did not come is not seen", "src/Chart.ts", "x.every === undefined ? known : withMissing(known, x.every, zone)", "known"],
  ["one odd row takes the width of every bar", "src/Chart.ts", "step > widest / 10_000 && step < least", "step > 0 && step < least"],
  ["two ticks say the same", "src/Scale.ts", "if (new Set(texts).size === all.length) break", "break"],
  ["half of a thing is counted", "src/Scene.ts", "Math.max(least, stepOf(extent[0] / unit, extent[1] / unit, count) * unit)", "stepOf(extent[0] / unit, extent[1] / unit, count) * unit"],
  ["a year has a sign between its digits", "src/Scale.ts", "canBeYears && areYears(all)", "false"],
  ["a scale that goes down is drawn wrong and says nothing", "src/Chart.ts", "each !== undefined && !(each[0] < each[1])", "false"],
  ["a large chart has no words", "src/Figure.ts", "chart.length <= mostRows ? h.lazy(Draw.table, chart, label) : h.lazy(Draw.summary, chart, label, summary)", "chart.length <= mostRows && h.lazy(Draw.table, chart, label)"],
  ["a style in the page of a server", "src/Draw.ts", `h.g.key("grid").children(`, `h.g.key("grid").style({ opacity: "1" }).children(`],
  // Histograms, dots, pies, rankings, heatmaps, images and JSON.
  ["a bar of a histogram has the width of the narrowest", "src/internal/path.ts", "const width = ends === undefined ? slot.width : ", "const width = true ? slot.width : "],
  ["the end of a histogram is outside", "src/Scene.ts", "if (ends !== undefined && ends.length > 0 && ends[ends.length - 1]! > xs[0]!) return { from: xs[0]!, to: ends[ends.length - 1]! }\n", ""],
  ["a bin is read by where it starts", "src/Scene.ts", "ends === undefined ? path.nearest(xs, x) : path.lowerBound(ends, x)", "path.nearest(xs, x)"],
  ["the highest value is in no bin", "src/Bins.ts", "Math.min(counts.length - 1, Math.floor((value - first) / step + 1e-9))", "Math.floor((value - first) / step + 1e-9)"],
  ["the pointer reads the dot over it and not the nearest", "src/Plot.ts", "if (!Scenes.isOfDots(chart)) return go", "if (true) return go", "the dot that is nearest"],
  ["a dot is read from far away", "src/Dots.ts", "const reach = 40", "const reach = 4000"],
  ["each dot is drawn, however many stand on each other", "src/Dots.ts", "if (seen[cell] === 1) continue", ""],
  ["a dot that is not settled looks settled", "src/Dots.ts", "if (y !== y || !isDrawn(i)) continue", "if (y !== y) continue"],
  ["the thin line of an empty stack is gone", "src/Chart.ts", "first === index && up[i] === 0 && down[i] === 0", "false"],
  ["a part inside a stack has round corners", "src/Chart.ts", "(value < 0 ? down : up)[i] === index + 1", "true"],
  ["two estimates have the same name where they are read", "src/internal/labels.ts", "isShared(chart, series) ? `${series.name}, ${series.estimateName}` : series.estimateName", "series.estimateName"],
  ["two places on x say the same", "src/Scene.ts", "new Set(own).size === all.length ? own", "own.length > 0 ? own"],
  ["a part of a whole is below zero", "src/Shares.ts", "if (value !== null && value < 0) throw", "if (false) throw"],
  ["two amounts of one name become one", "src/Shares.ts", "if (seen.has(name)) throw", "if (false) throw"],
  ["the rest is there twice", "src/Shares.ts", "if (each.name === other) small.add(each)", ""],
  ["what nobody knows is added up to zero", "src/Shares.ts", "const isKnown = [...small].some(({ value }) => value !== null)", "const isKnown = true"],
  ["what is added up forgets its rows", "src/Shares.ts", "rows: [...small].flatMap(({ rows }) => rows)", "rows: []"],
  ["a pie of one part is empty", "src/internal/slices.ts", "to - start > 0.9999\n        ?", "false\n        ?"],
  ["a slice of more than half goes the short way", "src/internal/slices.ts", "to - start > 0.5 ? 1 : 0", "0"],
  ["the hole of a ring is read", "src/Pie.ts", "away > 1 || away < holeOf(props.hole)", "away > 1"],
  ["the corners of a pie are read", "src/Pie.ts", "away > 1 || away < holeOf(props.hole)", "away < holeOf(props.hole)"],
  ["the pointer reads a pie the other way around", "src/Pie.ts", "Math.atan2(x, -y)", "Math.atan2(-x, -y)"],
  ["the pie takes the reading from a name", "src/Pie.ts", `model.by === "pie" ? go(null, "pie") : model`, `model.by === "keys" ? model : go(null, "pie")`],
  ["a pie is not round", "src/charts.css", "  .ec-round svg { display: block; }\n", "", "a pie is read"],
  ["a known zero in a ranking cannot be seen", "src/Ranking.ts", "Math.max(0.4, ", "Math.max(0, "],
  ["two values of a heatmap stand in one place", "src/Grid.ts", "if (seen[at] === 1) throw", "if (false) throw"],
  ["a missing cell has the lowest colour", "src/Grid.ts", "paths[value === value ? grid.stepOf(value) : steps]", "paths[value === value ? grid.stepOf(value) : 0]"],
  ["a missing cell looks like a low one", "src/Grid.ts", "if (value !== value && Math.min(w, h) >= 6) hatching", "if (false) hatching"],
  ["a heatmap has its names on each other", "src/Grid.ts", "const every = Math.max(1, Math.ceil(16 / tall))", "const every = 1"],
  ["the keys leave a heatmap", "src/Heatmap.ts", "Math.min(count - 1, Math.max(0, value))", "value"],
  ["the frame stands on another cell", "src/Heatmap.ts", "((column + 1) / columns) * 100, (row / rows) * 100]", "((column + 1) / columns) * 100, (column / columns) * 100]", "a heatmap is read"],
  ["what is read in a heatmap goes outside the page", "src/Heatmap.ts", "% - 1rem)`", "% + 9rem)`", "a heatmap is read"],
  ["a name can end the image", "src/Svg.ts", `.replace(/</g, "&lt;")`, ""],
  ["a letter that XML does not know breaks the image", "src/Svg.ts", `text.replace(refused, "\\ufffd")`, "text"],
  ["an image has a colour that only a page knows", "src/Svg.ts", "color !== undefined && isPlainColor(color) ? color : theme.tones", "color !== undefined ? color : theme.tones"],
  ["an image draws outside its scale", "src/Svg.ts", `scene.isCut ? "svg" : "g"`, `"g"`],
  ["the names of an image go outside", "src/Svg.ts", "if (x > pad && x + room > width - pad) [x, y] = [pad, y + 18]\n", ""],
  ["a time with no zone depends on the computer", "src/Spec.ts", "withoutZone.test(value) ?", "false ?"],
  ["a time in a form that engines read in their own way", "src/Spec.ts", `typeof value !== "string" || !/^\\d{4}(-\\d\\d(-\\d\\d)?)?($|[T ])/.test(value)`, `typeof value !== "string"`],
  ["a field that no row has is an empty chart", "src/Spec.ts", "if (!has(field)) return fail", "if (false) return fail"],
  ["a number as text is a gap", "src/Spec.ts", "if (wrong >= 0) return fail", "if (false) return fail"],
  ["a colour can load something", "src/internal/color.ts", "/i.test(text.trim())", "/i.test(text.trim()) || true"],
  ["a mistake in the name of a field is not seen", "src/Spec.ts", `errors: "all", onExcessProperty: "error"`, `errors: "all", onExcessProperty: "ignore"`],
  ["a period over names ends in the middle of one", "src/Spec.ts", `x.kind === "category" ? 0.5 : 0`, "0"]
]

const root = new URL("..", import.meta.url).pathname
const only = process.argv[2]

/** Runs a job in a copy of everything that the tests read. */
const inCopy = async (job) => {
  const copy = mkdtempSync(join(tmpdir(), "effect-charts-"))
  try {
    for (const each of ["src", "test", "demo", "examples", "README.md", "package.json", "tsconfig.json", "vitest.config.ts"]) {
      cpSync(join(root, each), join(copy, each), { recursive: true, filter: (path) => !path.endsWith("/out") })
    }
    symlinkSync(join(root, "node_modules"), join(copy, "node_modules"))
    return await job(copy)
  } finally {
    rmSync(copy, { recursive: true })
  }
}

/** Runs the tests of a copy, or one check in a browser. */
const test = (copy, inBrowser) => {
  const command = inBrowser === undefined
    ? [join(root, "node_modules/vitest/vitest.mjs"), "run", "--bail", "1", "--maxWorkers", "1"]
    : [join(copy, "test/browser/run.mjs"), inBrowser]
  return new Promise((resolve) =>
    execFile(process.execPath, command, { cwd: copy }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, output: stdout + stderr })))
}

const run = ([name, file, from, to, inBrowser]) =>
  inCopy(async (copy) => {
    const text = readFileSync(join(copy, file), "utf8")
    if (text.split(from).length !== 2) return `STALE  ${name}: its code stands ${text.split(from).length - 1} times in ${file}`
    writeFileSync(join(copy, file), text.replace(from, () => to))
    // Some mistakes can only be seen in a browser. They name the check that has to find them.
    const { code, output } = await test(copy, inBrowser)
    const by = output.match(/FAIL\s+(.*)/)?.[1]
    return code !== 0 && by !== undefined ? `found  ${name}\n         by ${by}` : `MISSED ${name}`
  })

// `2/3` takes the second of three parts, so that they can run beside each other.
const part = only?.match(/^(\d+)\/(\d+)$/)
const waiting = breaks.filter(([name], i) => (part ? i % Number(part[2]) === Number(part[1]) - 1 : only === undefined || name.includes(only)))

/** Does a job for each of some things, a few at a time. */
const inTurn = (all, job) => {
  const left = [...all]
  return Promise.all(Array.from({ length: 4 }, async () => {
    for (let next = left.shift(); next !== undefined; next = left.shift()) await job(next)
  }))
}

// A test that fails with no mistake in the code would find every one of them, and prove nothing.
const wrong = []
await inTurn([...new Set(waiting.map(([, , , , inBrowser]) => inBrowser ?? "all"))], (each) =>
  inCopy(async (copy) => {
    const { code, output } = await test(copy, each === "all" ? undefined : each)
    if (code !== 0) wrong.push(output.match(/FAIL\s+(?:.*\n){1,8}/)?.[0] ?? output.slice(-500))
    else if (each !== "all" && !output.includes("ok ")) wrong.push(`no check is called "${each}"`)
  }))
if (wrong.length > 0) {
  console.log(`These fail with no mistake in the code, so nothing can be said:\n  ${wrong.join("\n  ")}`)
  process.exit(1)
}

let failed = 0
await inTurn(waiting, async (each) => {
  const said = await run(each)
  if (!said.startsWith("found")) failed++
  console.log(said)
})
console.log(failed === 0 ? `every mistake was found, ${waiting.length} of them` : `${failed} of ${waiting.length} not found`)
process.exit(failed === 0 ? 0 : 1)
