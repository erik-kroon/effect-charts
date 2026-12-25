// Plants one mistake at a time and runs the tests, which must fail. A mistake that no test finds means that a promise has no
// guard. `node test/breaks.mjs` works on a copy, so your files stay as they are.
import { execFile } from "node:child_process"
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const breaks = [
  ["a gap is drawn as zero", "src/Chart.ts", "values[i] = isKnown ? value : NaN", "values[i] = isKnown ? value : 0"],
  ["a missing value has no name", "src/Chart.ts", "if (value !== value || from !== from) return words.missing", "if (value !== value || from !== from) return format.write(0)"],
  ["a row that a mark has nothing to do with is called missing", "src/Scene.ts", "if (series.absent?.[position] === 1) return []", ""],
  ["the scale starts at the lowest value", "src/Scene.ts", "zero && scale === undefined ? [0] : []", "[]"],
  ["bars may leave out zero", "src/Scene.ts", "isOnFloor ? [series.high] : [series.low, series.high]", "[series.high]"],
  ["a loss is drawn above zero", "src/internal/path.ts", "const up = to >= from ? -1 : 1", "const up = -1"],
  ["a small bar cannot be seen", "src/internal/path.ts", "Math.max(leastHeight, length)", "length"],
  ["a stack does not stand on what is under it", "src/internal/stacks.ts", "high[i] = top[i]! + value", "high[i] = value"],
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
  ["words of a scale stand on each other", "src/internal/labels.ts", "if (start < end + apart) {", "if (false) {"],
  ["a tick does not say its day or its year", "src/Scale.ts", "under: now === before ? \"\" : now", "under: \"\""],
  ["a tick shows how a computer counts", "src/Scale.ts", "all.push(multiple(i, step))", "all.push(i * step)"],
  ["the keys do nothing", "src/Plot.ts", "ArrowRight: (at, step) => at + step", "ArrowRight: (at) => at"],
  ["a zone forgets that its clock changes", "src/Zone.ts", "return at < known.from ? known.before : known.after", "return known.before"],
  ["a day with no midnight has no tick", "src/Zone.ts", "      return before\n", "      return NaN\n"],
  ["days are counted as 24 hours", "src/Scale.ts", "zone === undefined || typeof every", "true || typeof every"],
  ["an hour that comes twice has its ticks once", "src/Scale.ts", `if (counts === "ms" && length < hour)`, `if (false)`],
  ["a zero on a scale of tens looks missing", "src/Chart.ts", "if (place !== place && value === value) unplaced++", "if (place !== place && value === value) each.values[each.values.indexOf(value)] = NaN"],
  ["a limit is outside the scale", "src/Scene.ts", "...chart.rules.flatMap(({ to = [], y }) => [y].concat(to)), ", ""],
  ["a mark that is hidden still takes its room in a stack", "src/Chart.ts", "const series = restacked(this.#own.all.filter(({ name }) => !hidden.includes(name)), this.length, this.y)", "const series = this.#own.all.filter(({ name }) => !hidden.includes(name))"],
  ["a zoom goes past the ends of the chart", "src/internal/zoom.ts", "Math.min(whole.to - wide, Math.max(whole.from, start))", "start"],
  ["the wheel tells every turn", "src/Plot.ts", "$.evolve({ moving: next ?? whole })", "choose(next)"],
  ["a chart of a group reads a row that is far away", "src/Scene.ts", "x - (ends ?? xs)[row]!) > 1.5 * step", "x - (ends ?? xs)[row]!) > Infinity"],
  ["the group does not hear of a zoom", "src/PlotGroup.ts", "$.evolve({ window, kind: together.kind }).emit(GroupEvents.Zoomed({ window }))", "$.evolve({ window, kind: together.kind })"],
  ["the owner does not decide what is in view", "src/Plot.ts", "props.window !== undefined ? props.window && chart.partOf(props.window) : canZoom ? partOf(model.window, own) : null", "canZoom ? partOf(model.window, own) : null"],
  ["the end of a drag is a click", "src/Follow.ts", "event.timeStamp - draggedAt < 50", "false", "a drag zooms every chart"],
  ["the wheel no longer scrolls the page", "src/Follow.ts", "if (!isPinch && !(isSideways && isZoomed())) return", "", "the wheel scrolls the page"],
  ["Escape does not end a drag", "src/Follow.ts", `if (event.key !== "Escape") return`, "return", "Escape forgets a drag"],
  ["bytes are counted in thousands", "src/Format.ts", "2 ** Math.round(Math.log2(distance))", "round(distance)"],
  ["charts under each other do not line up", "src/Scene.ts", "if (domain !== undefined) return domain\n", ""],
  ["a chart takes the pointer of its neighbour for its own", "src/Plot.ts", "const isHere = model.read !== null && model.read.turn >= (passing?.turn ?? 0)", "const isHere = model.read !== null"],
  ["a round number is moved a whole step", "src/Scale.ts", "Math.abs(steps - nearest) <= 1e-9 + Math.abs(steps) * 1e-12 ? nearest : round(steps)", "round(steps)"],
  ["the page cannot use its own keys", "src/Plot.ts", "((key === \"Escape\" || key === \"Enter\") && (position !== undefined || model.read !== null))", "true", "still belongs to the page"],
  ["what is read goes outside the page", "src/layout.css", "  .ec-beside[data-side=\"left\"] { flex-direction: row-reverse; }\n", "  .ec-beside > div { flex: none; }\n", "stays inside the page"],
  ["a finger cannot scroll the page", "src/Follow.ts", `isZoomable() ? "pan-y" : "pan-y pinch-zoom"`, `"none"`, "a finger reads"],
  ["a tap beside the chart does not end the reading", "src/Follow.ts", `isHeld = event.pointerType === "touch"`, "isHeld = false", "a finger that slides"],
  ["points are moved to the middle of their column", "src/internal/path.ts", "pen.to(placeX(view, xs[i]!), placeY(view, ys[i]!))", "pen.to(Math.floor(placeX(view, xs[i]!)) + 0.5, placeY(view, ys[i]!))", "looks like the full one: walk"],
  ["the page jumps when the chart is measured", "src/Draw.ts", "`${Math.ceil((longest + 3) / 1.2) / 10}em`", "`${scene.width / 10}`", "nothing moves: cash"],
  ["what was read stays when the mouse leaves", "src/Plot.ts", "Left: () => (model.read?.isByKeys === true ? model : stop())", "Left: () => model"],
  ["the mouse takes the row from the keys", "src/Plot.ts", "Left: () => (model.read?.isByKeys === true ? model : stop())", "Left: () => stop()"],
  ["reading starts in the forecast", "src/Scene.ts", "values[i] === values[i] && estimated?.[i] !== 1)) return i", "values[i] === values[i])) return i"],
  ["new rows move what a person reads", "src/Plot.ts", "x === model.read.x && chart.xs[model.read.position] === x", "true"],
  ["the owner of the reading is not heard", "src/Plot.ts", "props.reading !== undefined ? props.reading && chart.placeOf(props.reading) : (isHere", "(isHere"],
  ["the same row is told on every move", "src/Plot.ts", "return isRead && isSameLane", "return false"],
  ["a screen reader does not hear that a row is a forecast", "src/Draw.ts", "` (${estimateName})`", `""`],
  ["a line runs far outside the plot", "src/internal/path.ts", "x >= left && x <= right && y >= top && y <= foot", "true"],
  ["bars run far outside the plot", "src/internal/path.ts", "if (x > box.right || x + width < box.left) continue", ""],
  ["a value outside the scale is drawn over the page", "src/Scene.ts", "|| found[0] < low || found[1] > high", ""],
  ["a window between two rows is empty", "src/Scene.ts", "if (isWhole || !isLine) continue", "continue"],
  ["a month that did not come is not seen", "src/Chart.ts", "    : withMissing(known, x.every, until, zone)", "    : known"],
  ["one odd row takes the width of every bar", "src/Chart.ts", "near * 5 > xs.length ? leastOfAll : least", "leastOfAll"],
  ["ticks lose their last digits", "src/Scale.ts", "maximumSignificantDigits: Math.max(1, ...all.map(digitsOf))", "maximumSignificantDigits: 1"],
  ["half of a thing is counted", "src/Scene.ts", "Math.max(least, format?.step?.(", "Math.max(0, format?.step?.("],
  ["a year has a sign between its digits", "src/Scale.ts", "canBeYears && areYears(all)", "false"],
  ["a scale that goes down is drawn wrong and says nothing", "src/Chart.ts", "if (each && !(each[0] < each[1])) refuse", "if (false) refuse"],
  ["a large chart has no words", "src/internal/details.ts", "chart.length <= mostRows ? Draw.table : Draw.summary", "Draw.table"],
  ["a style in the page of a server", "src/Draw.ts", `h.g.key("grid").attrs({`, `h.g.key("grid").style({ opacity: "1" }).attrs({`],
  // Histograms, dots, pies, rankings, heatmaps, images and JSON.
  ["a bar of a histogram has the width of the narrowest", "src/internal/bars.ts", "((ends[row]! - xs[row]!) * across) / groups.length - 1", "width"],
  ["the end of a histogram is outside", "src/Scene.ts", "if (ends !== undefined && ends.length > 0 && ends[ends.length - 1]! > xs[0]!) return { from: xs[0]!, to: ends[ends.length - 1]! }\n", ""],
  ["a bin is read by where it starts", "src/Scene.ts", "const row = Math.max(0, path.upperBound(xs, x) - 1)\n", "const row = path.nearest(xs, x)\n"],
  ["the highest value is in no bin", "src/Bins.ts", "while (at < bins.length - 1 && value >= bins[at]!.to) at++\n", "while (at < bins.length - 1 && value >= bins[at]!.to) at++\n    if (value >= bins[at]!.to) continue\n"],
  ["the pointer reads the dot over it and not the nearest", "src/Plot.ts", "if (Scenes.isOfDots(chart)) return", "if (false) return", "the dot that is nearest"],
  ["a dot is read from far away", "src/Dots.ts", "const reach = 40", "const reach = 4000"],
  ["each dot is drawn, however many stand on each other", "src/Dots.ts", "if (seen[cell] === 1) continue", ""],
  ["a dot that is not settled looks settled", "src/Dots.ts", "if (y !== y || !isDrawn(i)) continue", "if (y !== y) continue"],
  ["a zero has ink", "src/internal/path.ts", "to !== to || from === to || !isDrawn(i)", "to !== to || !isDrawn(i)"],
  ["a part inside a stack has round corners", "src/internal/stacks.ts", "(value < 0 ? down : up)[i] === index + 1", "true"],
  ["two estimates have the same name where they are read", "src/internal/labels.ts", "isShared(chart, series) ? `${series.name}, ${series.estimateName}` : series.estimateName", "series.estimateName"],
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
  ["a small amount in a ranking cannot be seen", "src/Ranking.ts", "Math.max(0.4, ", "Math.max(0, "],
  ["two values of a heatmap stand in one place", "src/Grid.ts", "if (seen.get(row)![column.index] === 1) throw", "if (false) throw"],
  ["a zero cell has the colour of a low one", "src/Grid.ts", "return Math.sign(value) * ", "return (value < 0 ? -1 : 1) * "],
  ["a missing cell looks like a zero", "src/Grid.ts", "        outline += d\n        if (Math.min(w, h) >= 6) hatching", "        if (false) hatching"],
  ["a heatmap has its names on each other", "src/Grid.ts", "const every = Math.max(1, Math.ceil((16 * letters) / tall))", "const every = 1"],
  ["the keys leave a heatmap", "src/Plot.ts", "Math.min(series.length - 1, Math.max(0, Math.floor(down * series.length)))", "Math.floor(down * series.length)"],
  ["the frame stands on another cell", "src/Heatmap.ts", "`${lane * tall}%`", "`${(lane + 1) * tall}%`", "a heatmap is read"],
  ["what is read has room only for a wide page", "src/layout.css", "@container ec-plot (max-width: 24rem)", "@container ec-plot (max-width: 1rem)", "small charts are read"],
  ["a name can end the image", "src/Svg.ts", `.replace(/</g, "&lt;")`, ""],
  ["a letter that XML does not know breaks the image", "src/Svg.ts", `text.replace(refused, "\\ufffd")`, "text"],
  ["an image has a colour that only a page knows", "src/Svg.ts", "if (color === undefined || !isPlainColor(color)) return undefined", "if (color === undefined) return undefined"],
  ["an image draws outside its scale", "src/Svg.ts", `scene.isCut ? "svg" : "g"`, `"g"`],
  ["the names of an image go outside", "src/Svg.ts", "if (x > pad && x + room > width - pad) [x, y] = [pad, y + 18]\n", ""],
  ["a time with no zone depends on the computer", "src/Spec.ts", `zone = "Z"]`, `zone = ""]`],
  ["the 30th of February is the 2nd of March", "src/Spec.ts", "getUTCDate() !== Number(day)) return NaN", "getUTCDate() !== Number(day) && false) return NaN"],
  ["a field that no row has is an empty chart", "src/Spec.ts", "if (!has(each)) return fail", "if (false) return fail"],
  ["a number as text is a gap", "src/Spec.ts", "typeof row[field] !== kind)", "false)"],
  ["a column that is no time", "src/Spec.ts", "if (wrong >= 0) return fail", "if (false) return fail"],
  ["a colour can load something", "src/internal/color.ts", "/i.test(text.trim())", "/i.test(text.trim()) || true"],
  ["a mistake in the name of a field is not seen", "src/Spec.ts", `errors: "all", onExcessProperty: "error"`, `errors: "all", onExcessProperty: "ignore"`],
  ["a period over names ends in the middle of one", "src/Spec.ts", `x.kind === "category" ? 0.5 : 0`, "0"],
  // What two reviews found.
  ["a chart that is gone is still read in its group", "src/PlotGroup.ts", "value: ({ collected, model, props }) => togetherOf(props, model, collected)", "value: ({ model, props }) => togetherOf(props, model, [{ kind: \"number\", x: 40, turn: 1, drag: null, moving: null, whole: { from: 0, to: 100 } }])"],
  ["the first one to read goes before the last", "src/PlotGroup.ts", "plot.turn > (last?.turn ?? 0) ? plot : last", "last === undefined ? plot : last"],
  ["a histogram is zoomed to a year", "src/Plot.ts", "above?.kind === chart.kind ? above : undefined", "above"],
  ["a chart out of sight draws what passes", "src/Plot.ts", "model.isSeen ? group : undefined", "group"],
  ["a drag starts where the pointer was on the screen", "src/Plot.ts", "start: model.drag?.start ?? at(from)", "start: at(from)"],
  ["a pointer that rests takes the row from the keys", "src/Plot.ts", "if (isAgain === true && model.read?.isByKeys !== false) return model", ""],
  ["new data does not reach a pointer that rests", "src/Follow.ts", "if (over === undefined || at !== undefined) return", "return", "new data moves under a pointer"],
  ["two fingers do nothing", "src/Follow.ts", "if (fingers.size === 2 && isZoomable()) turn(", "if (false) turn(", "two fingers zoom"],
  ["the button of a drag that Escape ended is a click", "src/Follow.ts", "if (isSpent) draggedAt = event.timeStamp", "", "Escape forgets a drag"],
  ["there is no way back from a zoom", "src/Figure.ts", "isZoomed && reset", "false && reset"],
  ["an address has parts of milliseconds", "src/Plot.ts", `found === null || chart.kind !== "time" || chart.step < 1 ? found`, "true ? found"],
  ["a press is not told", "src/Plot.ts", ": press(row, across, down)", ": model"],
  ["very many marks fill the page", "src/Scene.ts", "if (items.length <= most) return items", "if (true) return items"],
  ["a sum leaves out what nobody knows", "src/Scene.ts", "const isKnown = items.every(({ value }) => value !== null)", "const isKnown = true"],
  ["words of a stack are upside down", "src/Draw.ts", "? [...items].reverse() : highest(", "? items : highest("],
  ["hidden marks leave an empty chart", "src/Chart.ts", "wanted.length === this.#own.all.length ? [] : wanted", "wanted"],
  ["nanoseconds never end", "src/Chart.ts", "if (odd !== undefined) refuse", "if (false) refuse"],
  ["thin bars fill the places between them", "src/internal/bars.ts", "const isThin = (row: number) => shareOf(row) < thinnest", "const isThin = (_: number) => false"],
  ["thin bars lose the highest one", "src/internal/bars.ts", "if (sum > reach[at]!)", "if (rows[at]! < 0)"],
  ["thin bars stand on each other", "src/internal/bars.ts", "at * cell + 2 * k", "at * cell"],
  ["one long gap makes every bar wide", "src/Chart.ts", "[(all.length - 1) >> 1] ?? NaN", "[all.length - 1] ?? NaN"],
  ["a small part of a stack is gone", "src/internal/path.ts", "Math.max(1, width < 6 || length < 6 ? length : length - apart)", "Math.max(0, length - apart)"],
  ["a row that ends where the view starts is in it", "src/Scene.ts", "[path.upperBound(ends, from), path.lowerBound(xs, to)]", "path.within(xs, from, to)"],
  ["rows lie over each other and nothing is said", "src/Chart.ts", "if (end - xs[i + 1]! > (end - xs[i]!) * 1e-6) refuse", "if (false) refuse"],
  ["a scale of tens starts at zero", "src/Chart.ts", ", scale && y.domain && ([scale.place(y.domain[0]), scale.place(y.domain[1])] as const)", ""],
  ["the words of limits stand on each other", "src/Scene.ts", "Math.abs(other.middle - middle) >= lineHeight - 2", "true"],
  ["a limit is rounded", "src/Scene.ts", "chart.valueText(to === undefined ? y : Math.max(y, to), 0)", "chart.valueText(to === undefined ? y : Math.max(y, to))"],
  ["the words of a low plot stand on each other", "src/Scene.ts", ">= lineHeight) yTicks.push", ">= 0) yTicks.push"],
  ["a low plot has its words beside other lines", "src/layout.css", "    height: 0;\n    min-height: 100%;\n", "", "in a plot of 5rem"],
  ["a guess is made of the last settled value", "src/Scene.ts", "if (isEstimate && !high.subarray", "if (false && !high.subarray"],
  ["a time is finer than its rows", "src/Scale.ts", "Math.max(units.indexOf(finestOf(all)), units.indexOf(least))", "units.indexOf(finestOf(all))"],
  ["a clock does not say that it is UTC", "src/Scale.ts", `timeZoneName: "short"`, "hour12: false"],
  ["an hour that the clock went past has a tick", "src/Scale.ts", "if (length >= day || toLocal(at) === local) add(at, local)", "add(at, local)"],
  ["two values of a scale are read as one", "src/Chart.ts", "const fine = spread > 0 ? spread / 100 : undefined", "const fine = undefined"],
  ["a format writes two ticks the same", "src/Scene.ts", "return new Set(own).size === values.length ? own : numberTexts(values, locale, canBeYears)", "return own.length > 0 ? own : numberTexts(values, locale, canBeYears)"],
  ["two marks of one name", "src/Chart.ts", "if (twice !== undefined) refuse", "if (false) refuse"],
  ["a page from right to left turns the words around", "src/layout.css", "  .ec-frame, .ec-round, .ec-spark, .ec-beside { direction: ltr; }\n", "", "from right to left"],
  ["a ring shows the wrong part after new data", "src/Pie.ts", "slices.some(({ share }) => share.name === model.read) ? model.read : null", "model.read"],
  ["a heatmap has more cells than memory", "src/Grid.ts", "if (columns.size * names.length > mostCells) {", "if (false) {"],
  ["a heatmap loses its highest value", "src/Grid.ts", "!(Math.abs(value) <= Math.abs(strongest))", "strongest !== strongest"],
  ["below zero has the colour of above it", "src/Grid.ts", "return Math.sign(value) * ", "return "],
  ["a colour that nobody knows is no line at all", "src/internal/color.ts", "return names.includes(color) || isMeaning(color) ||", "return isPlainColor(color) ||"],
  ["a word in place of true is not a guess", "src/Spec.ts", `const wrong = wrongIn(estimate.field, "boolean")`, "const wrong = undefined as ReturnType<typeof wrongIn>"],
  ["the last value is a guess", "src/Scene.ts", "for (const some of guessed.length > 0 ? [guessed, series] : [series])", "for (const some of [series])"],
  ["a range has no lower edge", "src/Scene.ts", "        all.line += foot.line\n", ""],
  ["the ninth mark looks like the first", "src/internal/style.ts", `"data-round": round === 0 ? undefined : String(Math.min(round, 3))`, `"data-round": undefined`],
  ["what is missing can hardly be seen", "src/internal/style.ts", "hatchingOpacity = 0.72", "hatchingOpacity = 0.5"],
  ["an image has other colours than the page", "src/internal/style.ts", `"#257de0", "#de5a1c"`, `"#257de0", "#ff5a1c"`],
  // What the second round found.
  ["an incident does not say its name", "src/Scene.ts", "chart.periods.filter(({ from, to }) => isSaidAt(scene, position, from, to))", "chart.periods.filter(({ from }) => from !== from)"],
  ["an image does not say what happened", "src/Svg.ts", "tag(\"g\", { transform: `translate(0 ${-head})` }, happened.names),", ""],
  ["a click opens another row than the one that is read", "src/Follow.ts", "isSame ? over! : [event.clientX, event.clientY]", "[Math.round(event.clientX) + 1, event.clientY]", "what is pressed is what was read"],
  ["a wrong name in a heatmap is not told", "src/Grid.ts", "if (column === undefined || lane === undefined) {", "if (column === undefined || lane === undefined) continue\n    if (false as boolean) {"],
  ["a dense stack is only specks", "src/internal/path.ts", "width < 6 || length < 6 ? length : length - apart", "length - apart"],
  ["thin bars have round corners", "src/internal/path.ts", "isOuter && width >= 4 ?", "isOuter ?"],
  ["the names of bars are left out on a phone", "src/Scene.ts", "Math.min(longest, room) + 12", "room + 12"],
  ["a chart with no style sheet is black", "src/internal/style.ts", "{ color: lightTones[tone - 1], ", "{ ", "no style sheet"],
  ["a field with no style sheet hides the marks", "src/Draw.ts", `"fill-opacity": "0.05", d: outline`, "d: outline", "no style sheet"],
  ["a press on a ranking is not told", "src/Ranking.ts", `.on("click", onPress(share))`, ""],
  ["a ranking on a phone breaks its names", "src/charts.css", "@container ec-narrows (max-width: 26rem)", "@container ec-narrows (max-width: 1rem)", "a ranking on a phone"],
  ["the words of a limit hide the marks", "src/Scene.ts", "if (count < least) [best, least]", "if (least === Infinity) [best, least]"],
  ["a figure is higher than its panel", "src/layout.css", "  .ec-fills .ec-plot { height: 100%; }\n", "", "a figure fills its panel"],
  ["chips are cut", "src/Draw.ts", "const each = items.reduce((most, { text }) => Math.max(most, widthOf(text)), 0) * 1.1 + 28", "const each = 20", "small charts are read"],
  ["an error speaks of every type", "src/Spec.ts", "types.includes(type)", "false"],
  ["words on a strong cell cannot be read", "src/Svg.ts", "contrast([0, 0, 0], under) >= contrast([1, 1, 1], under) ?", "false ?"],
  ["an option that means nothing is not told", "src/Spec.ts", "if (odd !== undefined) return fail(...odd)", ""],
  ["a tick stands between two months", "src/Scene.ts", "step[0] < Math.max(wide / most, finest)", "step[0] < wide / most"],
  ["what is read out of view still has a box", "src/Plot.ts", "near === undefined || !isInView(scene, near) ? undefined", "near === undefined ? undefined"],
  ["a range with one end is drawn", "src/Chart.ts", "all.values[i] === all.values[i] && other.values[i] === other.values[i]", "all.values[i] === all.values[i]"],
  ["a range that is alone has one point", "src/Scene.ts", "        all.points += foot.alone\n", ""],
  ["a bar is pressed from beside it", "src/Scene.ts", "if (wide > thinnest && (x < left - 1 || x > left + wide + 1)) continue", ""],
  ["a part of nothing is pressed", "src/Scene.ts", "value !== value || (value === 0 && series.stack !== undefined)", "value !== value"],
  ["a loss is pressed as what is over it", "src/Scene.ts", "y >= top && y <= foot ? inside", "y >= top ? inside"],
  ["a bar hides the line over it from the pointer", "src/Scene.ts", "const inside = 8", "const inside = 0"],
  ["a line is pressed from anywhere", "src/Scene.ts", "const reach = 30", "const reach = 3000"],
  ["the keys say the row of the mouse on another chart", "src/Plot.ts", "const resting = ownOf(chart, model) ?? position", "const resting = position"],
  ["the colours of a heatmap are listed from one side to the other", "src/Grid.ts", "low < 0 ? grid.stepOf(low) : low === 0 ? 0 : 1", "low < 0 ? -steps : low === 0 ? 0 : 1"],
  ["one wide bin among thin ones is thin", "src/internal/bars.ts", "      if (isThin(i)) {\n", "      if (ends !== undefined || isThin(i)) {\n"],
  ["a part of ten days says eleven", "src/Chart.ts", "this.#own.lastOf(this.ends[last]!)", "this.ends[last]!"],
  ["a missing bin has no room", "src/Chart.ts", "row < 0 ? xs[position + 1] ?? Math.max(at, until) :", "row < 0 ? at :"],
  ["a row can end at a time that is none", "src/Chart.ts", "end <= lastTime : isUsable(end)", "true : isUsable(end)"],
  ["nearly all is all", "src/Format.ts", "value > 0.99 && value < 1 ?", "false ?"],
  ["a small amount of money is nothing", "src/Format.ts", "...(decimals > usual && { maximumFractionDigits: decimals })", ""],
  ["a time in seconds is as fine as one in milliseconds", "src/Format.ts", "fine === undefined ? undefined : fine / size", "undefined"],
  ["the last bar of very many is gone", "src/internal/bars.ts", "place > view.width ||", "place >= view.width ||"],
  ["a short table does not say what is an estimate", "src/Draw.ts", "`${toldAt(series, at)}, ${chart.textAt(at)}`", "`${series.textAt(at)}, ${chart.textAt(at)}`"],
  ["what happened before there were dates is shown", "src/Chart.ts", "Math.abs(at) <= lastTime : Number", "true : Number"],
  ["the focus moves what is in view", "src/Plot.ts", "canMove && canZoom && !isShown(scene, position) ?", "canZoom ?"],
  ["the keys go out of a view that nobody can move", "src/Plot.ts", "canZoom || first >= last ? [0, chart.length]", "true ? [0, chart.length]"],
  ["numbers that were chosen become dates", "src/PlotGroup.ts", "model.kind === kind ? partOf(model.window, whole) : null", "partOf(model.window, whole)"],
  ["words of limits stand on each other when there are many", "src/Scene.ts", "let best: { readonly middle: number; readonly isLeft: boolean } | undefined\n", "let best: { readonly middle: number; readonly isLeft: boolean } | undefined = { middle: line - 10, isLeft: false }\n"],
  ["a press that left the plot drags later", "src/Follow.ts", "    drag = undefined\n    leave()\n", "    leave()\n", "a press that leaves the plot"],
  ["another hand pulls a drag", "src/Follow.ts", "drag?.isDrag === true && event.pointerId !== drag.id", "false", "a press that leaves the plot"],
  ["a third finger makes the view jump", "src/Follow.ts", "if (before !== undefined) fingers.set(event.pointerId, event.clientX)\n", "if (before !== undefined && fingers.size === 2) fingers.set(event.pointerId, event.clientX)\n", "a third finger"],
  ["the wheel goes sideways over a chart that shows all", "src/Follow.ts", "!(isSideways && isZoomed())", "!isSideways", "the wheel goes sideways"],
  ["a name of wide letters is as long as one of thin ones", "src/internal/labels.ts", "width += widthOf(letter)", "width += 6"],
  ["there is nothing between a day and a week", "src/Scale.ts", "...of(day, \"day\", 1, 2, 4)", "...of(day, \"day\", 1, 2)"],
  ["there is nothing between a week and a month", "src/Scale.ts", "  [14 * day, \"week\", 14 * day, \"day\"],\n", ""],
  ["a dark page is printed dark", "src/charts.css", " color-scheme: only light;", "", "a dark page is printed"],
  ["nothing is less than nothing", "src/Scale.ts", "signDisplay: \"negative\", ", ""],
  ["a scale of tens has a limit at zero", "src/Spec.ts", "if (y.scale === \"tens\") {\n    const rule", "if (false) {\n    const rule"],
  ["a ranking has a hole", "src/Spec.ts", "spec.type === \"ranking\" && spec.hole !== undefined", "false"],
  ["a very small part is no part", "src/Shares.ts", "part > 0 && part < 0.0005 ? tiny", "false ? tiny"],
  ["a screen reader hears a hundred marks", "src/Plot.ts", "const said = Scenes.highest(items, 8)\n  const rest", "const said = items\n  const rest"],
  ["chips stand on the next chart", "src/layout.css", "  .ec-beside > svg:first-child { flex: 0 1 auto; min-width: 0; }\n", "  .ec-beside > svg:first-child { flex: none; }\n", "small charts are read"],
  ["nobody hears that nobody reads", "src/PlotGroup.ts", "$.evolve({ x }).emit(GroupEvents.Read({ x }))", "$.evolve({ x }).emit(GroupEvents.Read({ x: x ?? 0 }))"],
  ["a line over hours is beside its dot", "src/Scene.ts", "[chart.middles, high, low, last]", "[chart.xs, high, low, last]"],
  ["a dot over hours stands at their start", "src/Dots.ts", "(chart.middles[i]!", "(chart.xs[i]!"],
  ["the last step has no length", "src/Scene.ts", "if (ends === undefined || last < length) return", "if (true) return"],
  ["a row that is wider than the view is read out of it", "src/Scene.ts", "(isIn ? middle : (from + to) / 2)", "middle"],
  ["one missing row of very many cannot be seen", "src/Scene.ts", "const leastField = 2", "const leastField = 0"],
  ["the hour that is there twice is one", "src/Chart.ts", "zone?.note?.(at) ?? \"\"", "\"\""],
  ["a range cannot stand on a scale of tens", "src/Chart.ts", "marks.some(({ options }) => options.stack !== undefined)", "marks.some(({ kind, options }) => options.stack !== undefined || kind === \"band\")"],
  ["a range that starts at zero ends the scale of tens", "src/Scene.ts", "const isCut = chart.y.scale !== undefined && column === series.low", "const isCut = false"],
  ["the wheel takes back what a key did", "src/Plot.ts", "const next = { ...more, moving: null }", "const next = more"],
  ["a drag zooms a chart that nobody may zoom", "src/Plot.ts", "span === null || !canZoom ?", "span === null ?"],
  ["new data takes the turn", "src/Plot.ts", "(isAgain || model.read.turn >= (group?.turn ?? 0))", "model.read.turn >= (group?.turn ?? 0)"],
  ["a pointer that moves in one row wakes the whole group", "src/Plot.ts", "(isAgain || model.read.turn >= (group?.turn ?? 0)) ? model.read.turn : (group?.acted ?? 0) + 1", "isAgain ? model.read.turn : (group?.acted ?? 0) + 1"],
  ["words that are twice as large stand on each other", "src/Follow.ts", "/ 0.12) / 100", "/ 0.12) * 0", "twice as large"],
  ["a heatmap has the names of large letters on each other", "src/Grid.ts", "(16 * letters) / tall", "16 / tall"],
  ["a tick stands under a mark only in small letters", "src/Scene.ts", "const [wide, tall] = [width / letters, height / letters]", "const [wide, tall] = [width, height]"],
  ["a value with no place on its scale is drawn as NaN", "src/Scene.ts", "value !== value || series.high[i] !== series.high[i] ||", "value !== value ||"],
  ["ticks have more than one unit", "src/Format.ts", "return values.map((value) => writeIn(value, unit, { fine: 0 }))", "return values.map((value) => write(value, { fine: 0 }))"],
  ["a time is counted in tens", "src/Format.ts", "return clock.reduce(", "return true ? round(distance) : clock.reduce("],
  ["a limit of 100 seconds has fifteen digits", "src/Format.ts", "(exactness?.fine !== 0 || isShort(value / size))", "true"],
  ["dates are the day before in New York", "src/Chart.ts", "const isOfDates = zone !== undefined &&", "const isOfDates = false && zone !== undefined &&"],
  ["a day of 23 hours is an error", "src/Chart.ts", "end - xs[i]! >= 23 * hour", "end - xs[i]! >= 230 * hour"],
  ["a service that stopped shows another part of its day", "src/Plot.ts", "const shown = model.moving ?? passing?.moving ?? window ?? undefined", "const wanted = model.moving ?? passing?.moving ?? window\n  const shown = wanted === null || wanted.to <= own.from || wanted.from >= own.to ? undefined : wanted"],
  ["the edges of a zoomed heatmap are empty", "src/Scene.ts", "  if (!hasRoom(chart)) return rowsIn(chart, { from, to })\n", "  if (true) return rowsIn(chart, { from, to })\n"],
  ["what happened long ago is said at the first row", "src/Scene.ts", "  if (from > window.to || to < window.from) return false\n", ""],
  ["the afternoon belongs to the next day", "src/Scene.ts", "kind === \"time\" && finest >= day", "false"],
  ["an incident is said in the bin that it only touches", "src/Scene.ts", "if (first < length - 1 && endOf(chart, first) <= from) first++", "if (first < length - 1 && endOf(chart, first) < from) first++"],
  ["nothing has a line on a stack", "src/internal/stacks.ts", "isNone(i - 1) && isNone(i) && isNone(i + 1) ? NaN : at", "at"],
  ["names of limits stay small", "src/charts.css", " font-size: 1em; stroke: var(--ec-surface)", " stroke: var(--ec-surface)", "on a phone the box"],
  ["a box goes out of a phone", "src/layout.css", "      .ec-beside > .ec-reading { flex: none; min-width: min(100%, 14rem);", "      .ec-beside > .ec-reading { flex: none; min-width: 27rem;", "on a phone the box"],
  ["a sum goes out of its ring", "src/internal/slices.ts", "Math.min(24, Math.round((room * 120) / (widthOf(amount) * 1.3)) / 10)", "24", "on a phone the box"],
  ["two limits stand on each other", "src/Scene.ts", "wide + other.wide + lineHeight <= width", "wide < width / 2"],
  ["a long name of a limit goes over the scale", "src/Scene.ts", "shortened(name, width - widthOf(` ${each.text}`))", "name"],
  ["an hour that is there twice has one name on the scale", "src/Scene.ts", "const isNew = note !== \"\" && note !== before", "const isNew = false"],
  ["the button that shows all takes the focus with it", "src/Plot.ts", "choose(null).run(HtmlCommand.focus(PlotArea, () => Component.noop))", "choose(null)", "gives the focus back"],
  ["a range of a limit has one end in the table", "src/Draw.ts", "`${rule.name}: ${limitText(chart, rule)}`", "`${rule.name}: ${rule.text ?? chart.valueText(rule.y, 0)}`"],
  ["own words for times bring ticks between the rows", "src/Chart.ts", "const unit = x.kind === \"time\" ?", "const unit = x.kind === \"time\" && x.format === undefined ?"],
  ["a histogram in a group cannot be zoomed", "src/Plot.ts", "const canZoom = above?.zoom ??", "const canZoom = group?.zoom ??"],
  ["a press begins to read at the last row", "src/Plot.ts", "(focusVisible ? PlotMessage.FocusedArea() : undefined)", "(focusVisible || true ? PlotMessage.FocusedArea() : undefined)"],
  ["a sum has fewer digits than its parts", "src/Chart.ts", "valueText(value: number, fine = this.#own.fine)", "valueText(value: number, fine?: number)"],
  ["data that stopped is not missing", "src/Chart.ts", "i < xs.length ? xs[i]! : until", "xs[i]!"],
  ["a tap reads and presses", "src/Plot.ts", "isTouch === true && !isNear && !isSame", "false"],
  ["the keys forget the row that was clicked", "src/Plot.ts", "const x = read?.x ?? pressed", "const x = read?.x ?? null"],
  ["a small chart hides that it has more", "src/Draw.ts", "shown.length < items.length && h.span.key(\"more\")", "false && h.span.key(\"more\")"],
  ["a scale has no words when one step has too many", "src/internal/labels.ts", "best.length > 0 || crowded === undefined ? best :", "true ? best :"],
  ["bars of rows in pairs lie over each other", "src/Chart.ts", "near * 5 > xs.length ? leastOfAll : least\n}", "least\n}"],
  ["fields of what is missing are too wide", "src/Scene.ts", "join(own, start, Math.max(most, start + leastField))", "join(own, start - 6, Math.max(most, start + leastField) + 6)"],
  ["a bar is read at its foot", "src/Scene.ts", ": onScale(scene, series.high[position]!)", ": onScale(scene, series.low[position]!)"],
  ["a box goes over the top of the screen", "src/Follow.ts", "...(top < 400 && { above: Math.round(top / 20) * 20 })", "", "on a phone the box"],
  ["a bar out of view makes the scale", "src/Scene.ts", "Math.max(0, barsIn(chart)!.inkOf(chart, across) / 2 - 1) / across", "chart.step / 2"],
  ["an hour of the evening in New York is a day", "src/Chart.ts", "to - from < day && (from % day !== 0 || to % day !== 0) ?", "false ?"],
  ["the look of a figure is on pieces outside of one", "src/charts.css", ":where(.ec-figure) {", ":where(html) {", "own look beside our style sheet"],
  ["a second tap on live data only reads", "src/Plot.ts", "isTouch === true && !isNear && !isSame", "isTouch === true && !isSame"],
  ["a tap on another row of a heatmap presses", "src/Plot.ts", " && (!isOfCells(chart) || laneOf(chart, down) === laneOf(chart, tapped.down))", ""],
  ["the keys go to the other end of live data", "src/Plot.ts", "const x = read?.x ?? pressed", "const x = pressed"],
  ["nobody hears that live data has left the zoom", "src/Plot.ts", "group === undefined && model.window !== null && props.window === undefined", "false"],
  ["a ninth bar has no edge", "src/internal/style.ts", "series.kind === \"bar\" && strengthOf(series, isEstimate) < 1", "series.kind === \"bar\" && isEstimate"],
  ["the box forgets its sum and what happened", "src/Plot.ts", "(said + happened + more + 1)", "(Math.min(items.length, 8) + 1) * 0.5", "all of the lines of a box"],
  ["a pie of zeros has no data", "src/Shares.ts", "return this.all.every(({ value }) => value === null)", "return this.total === 0"],
  ["nearly all of a whole is all", "src/Shares.ts", "part < 1 ? Math.min(part, 0.999) : part", "part"],
  ["times in seconds are in 1970", "src/Chart.ts", "if (first >= 1e9 && last < 1e10 &&", "if (false &&"],
  ["a period that ends before it starts is not counted", "src/Chart.ts", "+ periods.length - told.periods.length", ""],
  ["edges that go down count nothing", "src/Bins.ts", "i > 0 && !(edge > edges[i - 1]!)", "false"],
  ["a value of a bar is on the name under it", "src/Svg.ts", "wanted.some(({ y }) => y > all - over - 2) ? 14 : 0", "0"],
  ["an image has words of narrow letters", "src/Svg.ts", "const letters = 1.13", "const letters = 0.9", "400 images"],
  ["an image is as high as it was to be", "src/Svg.ts", "return needed > (options.height ?? usual.height) ?", "return false ?", "400 images"],
  ["a heatmap image writes a million words", "src/Svg.ts", "if (tall < 18 || step * across < 14) return \"\"", ""],
  ["the button that shows all is on the date", "src/charts.css", "    .ec-frame:has(> .ec-reset) :is(.ec-reading, .ec-chip) { margin-top: 2.5rem; }\n", "", "never under the button"],
  ["a finger cannot read the names of a pie", "src/Pie.ts", "(pointerType === \"touch\" ? undefined : PieMessage.PointedAtName({ name: null }))", "PieMessage.PointedAtName({ name: null })", "a finger reads the names of a pie"],
  ["a chart is seen at a wrong size first", "src/Follow.ts", "    else measure(width, height)\n", "", "right in the first frame"],
  ["a chart in a tab that is not shown has no marks", "src/Follow.ts", "if (width === 0 || height === 0) tell(Followed.Unsized())\n    else ", "", "in a tab that is not shown"],
  ["the marks are painted again for each move", "src/layout.css", "  .ec-over, .ec-beside { will-change: transform; }\n", "", "a layer of its own"],
  ["a colour is taken for a warning", "src/internal/style.ts", "if (!colors.some(isMeaning)) return", "if (true) return"],
  ["a number is short where it is read", "src/Format.ts", "numberText(locale, exactness?.fine === 0 ? 1e-12 : exactness?.fine)(value) + after", "numberFormat(locale, { notation: \"compact\" }).format(value) + after"],
  ["an element of your own has no room at the edge", "src/layout.css", "  .ec-beside > svg:first-child { flex: 0 1 auto; min-width: 0; }\n", "  .ec-beside > svg:first-child { flex: none; }\n", "an element of your own over"],
  ["the button of a group takes the focus with it", "src/PlotGroup.ts", "resets: model.resets + 1 }", "resets: model.resets }", "the button of a group"],
  ["the key of a heatmap has a colour for zero", "src/Grid.ts", "low === 0 ? 0 : 1", "1"],
  ["the key of a heatmap does not say what is missing", "src/Heatmap.ts", "hasMissing(grid) &&", "false &&"],
  ["a missing row on the edge is lost to rounding", "src/Scene.ts", "if (to < -0.01 || from > view.width + 0.01) continue", "if (to < 0 || from > view.width) continue"],
  ["the skill speaks of what is not there", "src/Bins.ts", "export const of =", "export const count ="],
  // The look
  ["a colour of the page is taken for a warning", "src/charts.css", "--chart-warning, light-dark(#c37900, #dfa700)", "--chart-warning, var(--ec-4)"],
  ["good and warning look the same to one who does not see red", "src/internal/style.ts", `good: "#1e7100"`, `good: "#008a17"`],
  ["a theme says nothing of what cannot be seen", "src/Theme.ts", "if (rgb === undefined || contrast(rgb, surface) >= least) return rgb", "if (true) return rgb"],
  ["a theme says nothing of two colours that look the same", "src/Theme.ts", "apart(a, b) >= sideBySide", "true"],
  ["a theme says nothing of a colour that looks like critical", "src/Theme.ts", "a === undefined || apart(a, place) >= besideMeaning", "true"],
  ["a theme says nothing of two meanings that look the same", "src/Theme.ts", "rgb === undefined || apart(placesOf(rgb), place) >= besideMeaning", "true"],
  ["a theme from one colour has two that look the same", "src/Theme.ts", "(isBeside.has(i * 8 + at) ? sideBySide : least)", "0"],
  ["a theme changes a colour that could be seen", "src/Theme.ts", "next.light === pair.light && next.dark === pair.dark ? color : toColor(next)", "toColor({ light: seen(pair.light, surface.light, 7), dark: next.dark })"],
  ["a theme from outside writes CSS of its own", "src/Theme.ts", `/[;{}<>`, `/[<>`],
  ["a theme from outside loads something", "src/Theme.ts", `if (each === "(") return false`, ""],
  ["a theme from outside leaves something open", "src/Theme.ts", "return open === 0", "return true"],
  ["a part of the theme is not in the style sheet", "src/charts.css", "var(--chart-focus, var(--ec-1))", "var(--ec-1)"],
  ["a colour with a hue is read as another", "src/internal/palette.ts", "Math.sin((hue * Math.PI) / 180)", "Math.cos((hue * Math.PI) / 180)"],
  ["a colour that lets half through is as strong as a whole one", "src/internal/palette.ts", "rgb === undefined || cover === 1 ? rgb", "true ? rgb"],
  ["an image has a colour that few can read", "src/Svg.ts", "return rgb === undefined ? color : hexOf(rgb)", "return color"],
  ["an image forgets the line of its theme", "src/Svg.ts", "thicknessOf(series, isDense, theme.stroke)", "thicknessOf(series, isDense)"],
  ["a class is in the documents and nowhere else", "src/Draw.ts", `"data-dense": flag(isDense)`, ""],
  ["a line of very many points is too thin in Firefox", "src/Theme.ts", `name === "area" ? String(value)`, `name === "area" || name === "stroke" ? String(value)`],
  ["a theme changes a line with a width of its own", "src/charts.css", ".ec-line:not([data-width]) { stroke-width: var(--ec-stroke); }", ".ec-line { stroke-width: var(--ec-stroke); }", "a theme on one element"],
  ["the look outweighs a class of the page", "src/charts.css", "@layer effect-charts {", "@media all {", "any rule of the page"],
  ["a chart with no scale at its side is empty", "src/layout.css", "  .ec-frame > .ec-plot { grid-area: 1 / 2; }\n", "", "any rule of the page"],
  ["a chart has no box of your own", "src/Figure.ts", "tooltip ?? Draw.readout", "Draw.readout"],
  ["a heatmap has no box of your own", "src/Heatmap.ts", "tooltip === undefined\n", "true\n"],
  ["a legend cannot be left out", "src/Figure.ts", "(legend ?? Draw.hasLegend(chart, values))", "Draw.hasLegend(chart, values)"],
  ["a bar is as thick as all others", "src/internal/bars.ts", "Math.max(...bars.map(({ width = 24 }) => width))", "24"],
  ["a bar is round when it was to be square", "src/internal/path.ts", "Math.min(radius, width / 2, height)", "Math.min(4, width / 2, height)"],
  ["a heatmap of one row says nothing", "src/Plot.ts", "(chart.series.length < 2 && !isOfCells(chart))", "chart.series.length < 2"],
  // What the fifth hunt and the first tries found
  ["a day beside its hours is the next one", "src/Scene.ts", "  if (isOfDays(chart)) {\n    // Of rows", "  if (false) {\n    // Of rows"],
  ["a month ends after 28 days", "src/Scene.ts", "at + 1.11 * length", "at + length"],
  ["a day has 24 hours", "src/Scene.ts", "zone.toUtc(zone.toLocal(at) + day)", "at + day"],
  ["a part of a chart of dates is chosen by the clock of Greenwich", "src/Plot.ts", "props.window && chart.partOf(props.window)", "props.window"],
  ["a day with no midnight is written as an hour", "src/Chart.ts", "isOfDates || zone === undefined ? places", "zone === undefined ? places"],
  ["one day is a whole month", "src/Scale.ts", "leastOf[found] > day && !((every ?? step) > 27 * day) ? \"day\" : found", "found"],
  ["one day of many is a whole month", "src/Scale.ts", `if (typeof every === "string") return`, "if (false) return"],
  ["a step of 0.7 is one of 1", "src/Scale.ts", "Math.abs(inverse * step - 1) < 1e-12 ?", "step < 1 ?"],
  ["what is critical is black in a pie", "src/Pie.ts", "colored(color, color === undefined ? tone : undefined)", `(color === undefined ? { "data-tone": String(tone) } : { color })`],
  ["a small amount is nothing", "src/Format.ts", "Math.abs(value) < 10 ** -usual && Math.abs(value) > 1e-9 ? Math.abs(value) / 10 : 1", "1"],
  ["a scale is long and its limit short", "src/Format.ts", "numberTexts(values, locale, false, 1000)", "numberTexts(values, locale)"],
  ["a limit says its value twice", "src/Scene.ts", "name.includes(each.text) ?", "false ?"],
  ["the lowest of a range is that of its upper end", "src/Draw.ts", `kind === "band" ? low : values`, "values"],
  ["a short table hides what is missing", "src/Draw.ts", "...(isWhole ? [] : [words.missing])", ""],
  ["the names of two events are on each other", "src/Scene.ts", "if (words !== undefined && side >= 0) taken.push(sides[side]!)", ""],
  ["the name of an event is on that of a limit", "src/Scene.ts", "(middle > 12 ? [] :", "(true ? [] :"],
  ["a release is only said at one thin bar", "src/Scene.ts", "|| isUnder(scene, position, at)", ""],
  ["a month has the name of another calendar", "src/Scale.ts", `!/^[bgjr]/.test(calendar)`, "false"],
  ["a family is as wide as four", "src/Scale.ts", `text.includes("\\u200d")`, "false"],
  ["a bin has its unit twice", "src/Bins.ts", "first.slice(0, -unit.length)", "first"],
  ["a chart as text is nothing", "src/Spec.ts", `typeof given === "string"`, "false"],
  ["a wrong name does not hear of the right ones", "src/Spec.ts", "Schema.Struct(fields).annotate(", "Schema.Struct(fields).annotate({}); (("],
  ["a mistake in each row is told for each row", "src/Spec.ts", "if (known !== undefined) known.count++", "if (known !== undefined) kinds.set(kind + kinds.size, { ...known })"],
  ["a mistake does not say what it got", "src/Spec.ts", `message.startsWith("Expected") ? foundAt(input, keys) : ""`, `""`],
  ["a trace cannot be zoomed", "src/Plot.ts", " || chart.step < 1 ? found", " ? found"],
  ["the box of the keys is off the screen", "src/Plot.ts", "above === model.above && isRight === model.isRight ? model", "true ? model"],
  ["the plot does not hear where the focus is", "src/Follow.ts", `for (const name of ["focus", "keydown"] as const)`, `for (const name of [] as Array<"focus">)`, "what the keys read has its box"],
  ["a box cannot be sent away", "src/Follow.ts", "return void (over !== undefined && leave())", "return", "Escape ends what a resting mouse"],
  ["a table takes the room of the plot", "src/layout.css", "position: absolute; inset: 0 0 1.75rem; z-index: 4; max-height: none;", "", "a long table"],
  ["a table pushes the page away", "src/charts.css", "overflow: auto; max-height: 20rem;", "overflow: auto;", "a long table"],
  ["an amount is turned around", "src/layout.css", ", .ec-legend :is(span, b), :is(.ec-table, .ec-ranking) :is(th, td)", "", "amounts are not turned"],
]

const root = new URL("..", import.meta.url).pathname
const only = process.argv[2]

/** Runs a job in a copy of everything that the tests read. */
const inCopy = async (job) => {
  const copy = mkdtempSync(join(tmpdir(), "effect-charts-"))
  try {
    for (const each of ["src", "test", "demo", "examples", "docs", "skills", "llms.txt", "PLAN.md", "bench", "research", "README.md", "package.json", "tsconfig.json", "vitest.config.ts"]) {
      cpSync(join(root, each), join(copy, each), { recursive: true, filter: (path) => !path.endsWith("/out") && !path.endsWith("/node_modules") })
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
    // A test that is only slow, on a computer that does much else, has found nothing.
    if (output.includes("Test timed out")) return `SLOW   ${name}\n         in ${by}`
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
