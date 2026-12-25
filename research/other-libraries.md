# What to take from other chart libraries

Written by a research agent on 25 December 2026. Sources and commits are in section 5.

**How to read it.** Each claim has a label. *Measured*: I ran it. *Seen*: I read it in the code at the line given. *Docs*: it is
in their documentation or issue list. *Guess*: not checked. "Ours" is `src/` as it was at 16:37. Since the code moves, I name
functions and not lines.

**How I measured.** Node 26 and headless Chromium, on a Mac that was busy (load 19 to 36). Times are the least of many runs, so
compare them with each other and not with the numbers in `PLAN.md`. I tested no Safari, no Firefox and no phone.

**Size of the work.** S is under 20 lines, M is up to 100, L is more.

**Licences.** uPlot, TanStack Charts, Chart.js, Recharts, visx, LayerChart, Visa: MIT. Plot and d3: ISC. Vega: BSD-3. lightweight-charts and
ECharts: Apache-2.0, and both have a NOTICE file that must come along with ported code. Grafana: AGPL, ideas only. Highcharts: proprietary, docs
only. Chartability: I found no licence file, so ideas only. Our own repo has no LICENSE file yet.

---

## 1. Take now (phase 1)

### Four things in the plan that do not hold

| The plan says | What I found |
| --- | --- |
| "A million points become one short path" | Not with gaps. A million rows with a gap at every tenth give a path of 3.8 MB, against 44 KiB without gaps. *Measured*. See 1.4 |
| 3 × 1,000,000 points mount in 16 ms | Not on a time scale. `Chart.make` alone takes 50 ms, and 3 ms without `finestOf`. *Measured*. See 1.3 |
| "An unknown value is a gap that can be seen" | Only when the row is there with `null`. When the row itself is missing, the line goes straight across. *Measured*. See 1.5 |
| Canvas for dense dots and heatmaps | SVG does as well at the sizes I tried, if it is one path for each colour and not one element for each cell. *Measured*. See 2.12 |

### The list, by how much it changes

**1.1 Cut lines at the edge of the plot, in the path itself.** Size M. In `line`, `area` and `bars` in `internal/path.ts`.

A line that runs far outside the plot breaks in Chrome. *Measured*, with one straight line at 2x:

| Length outside the plot, on each side | Solid line | Dashed line, `1 5` |
| --- | --- | --- |
| 1,000 plots | right | right, but the frame takes 405 ms and not 25, and the dashes start elsewhere |
| 10,000 plots | right | **drawn solid** |
| 1,000,000 plots | **gone** | **gone** |

The second row matters most. Our dashes mean "forecast", so a forecast then looks like a settled amount. A deep zoom gets there, and
so does one very large value over a fixed `y.domain`.

`y.domain` has a second fault. `isCut` in `Scene.ts` is true only when there is a `window`. With `domain: [0, 10]` and a value of 100, the line is drawn
2,160 px above the plot, over the rest of the page. *Measured*. So `isCut` must also be true when a `domain` is given.

What to do: before writing a segment, cut it to the box plus a margin of about 10 px. Keep the CSS cut as well, for thick lines. ECharts has a
function that moves points to the edge of a box, which bends the line, so do not port it. A search of the sources found no other.

**1.2 Fit the y scale to the line, not only to the rows in view.** Size S. In `extentOf` in `Scene.ts`.

When the window lies between two rows, no row is in view. Our scale then becomes 0 to 1 and the line is about 120,000 px away, so the plot is
empty. *Measured* with values 500 and 600 and a window between them. With one row in view, the line leaves through the top.

uPlot keeps the outer row on each side when the two are neighbours (`src/uPlot.js:1789-1795`, MIT, *seen*). Better for us: also count the value of the line at
each edge of the window, worked out between the two rows. Then the scale does not jump while a person pans.

**1.3 Make `finestOf` fast.** Size S. In `Scale.ts`. This is our own finding and has no source.

It does up to three `%` on each time. A million times one second apart take **82 ms**. Asking "is `at / 1000` a whole number" for all rows, then the
same for 60,000 and for a day, takes **0.5 ms**, because the first `false` ends each pass. Only when all are whole days does the calendar code
run. The answers were the same in 22,000 random lists, also before 1970. *Measured*.

```ts
const isWhole = (all: ArrayLike<number>, by: number) => {
  for (let i = 0; i < all.length; i++) { const part = all[i]! / by; if (part !== Math.floor(part)) return false }
  return true
}
```

It pays on every new chart with a time scale, so on every live row.

**1.4 A gap inside one column must not break a dense line.** Size M. In `denseLine` and `denseArea`.

Ours starts a new piece at each gap, so the path grows with the rows. uPlot found the same and draws one shape for the column. Only a gap at the start or the end
of a column breaks the line (`docs/README.md:140`, code in `src/paths/linear.js:93-128`, tests in `test/dense-linear.mjs:45-74`, MIT, *seen*).

This hides no gap, if `missingOf` still marks it. A gap narrower than a column cannot be seen in the line anyway. `missingOf` makes one array for each
unknown row before it joins them, so let it join while it goes.

**1.5 See a row that is not there.** Size M. A new option in `Chart.time`, such as `every: "month"` or a number of milliseconds.

If March has no row at all, our line goes from February to April, as if March were known, and nothing is marked as missing. *Measured*. For money that is a false statement. For Maple it hides that a service
stopped sending. Grafana puts an empty value in wherever two rows are further apart than the expected interval, and takes that interval from
the data source when it knows it (`nullInsertThreshold.ts:51`, *seen*, AGPL: idea only).

For months, count calendar months and not milliseconds. Do not guess the interval from the data: a guess would put gaps in honest, uneven data.

**1.6 The width of a bar must not come from two rows that nearly share a place.** Size S. In `leastStep` in `Chart.ts`.

Six months of bars are 24 px wide. Add one row a second after another, and all seven become **0 px** wide. *Measured*. Recharts had this as issue 4043. It leaves out every distance under
1/10,000 of the widest one (`src/util/ChartUtils.ts:703-718`, MIT, *seen*). Take the same rule.

**1.7 Labels that stay different from each other.** Size S. In `numberTexts` in `Scale.ts`. Our own finding.

- `ja` gives 1万, 2万, 2万 for 10,000, 15,000 and 20,000. `en-IN` gives 1L, 2L, 2L. *Measured*. The code thinks that short numbers go by thousands, and in these
  languages they do not. Write the ticks, and add a decimal until no two are the same.
- `Chart.number` with years gives 2,020 and 2,022. *Measured*. Plot drops the comma when every tick is a whole number from 1500 to 2500
  (`src/options.js:516-522`, ISC, *seen*).

**1.8 Ticks at very large and very small numbers.** Size S. In `ticks` and `extentOf`.

- From 1e15 to 1e15 + 0.5 we make **1,000 ticks with the same value**. From 0 to 1e-22 every tick is 0. *Measured*.
- d3 divides by a whole number when the step is under 1, in place of `toFixed` (`d3-array/src/ticks.js:5-24`, ISC, *seen*). This is exact, and has no limit at 20 decimals.
- uPlot treats a range under one ten-millionth of the value as flat (`src/utils.js:213-223`, MIT, *seen*). Without that, 5 and 5.00000001 fill the whole height, and
  the labels have sixteen decimals.
- Chart.js shows only the two ends when it cannot count the ticks (`src/scales/scale.linearbase.js:60-64` and `:122-127`, MIT, *seen*). A good last way out.

**1.9 Real widths of letters.** Size S. In `letter`, `placedTicks` and `xTicksOf` in `Scene.ts`, and `yAxis` in `Draw.ts`.

We count 6.6 px for each letter. Plot has a small table of widths that also works on a server (`src/marks/text.js:304-403`, ISC, *seen*). *Measured* at 12 px in Chrome:

| Words | Real | Ours | Plot's table |
| --- | --- | --- | --- |
| WWWWWWWW | 93 | 53 | 94 |
| 1,111,111 | 45 | 59 | 48 |
| januari 2026 | 71 | 79 | 73 |
| Konsultarvoden | 88 | 92 | 91 |
| 東京都渋谷区 | 72 | 40 | 42 |

Add one rule of our own: a Chinese, Japanese or Korean letter is a full 12 px. Plot gets that wrong too.

**1.10 Colours that can be seen on white.** Size S. In `charts.css`.

Four of the eight light colours have less than 3:1 against white: orange 2.88, green 2.54, yellow 2.05 and pink 2.54. The other four pass, and so do all eight in the dark theme. *Measured*. Low contrast is the most common critical failure in Chartability's audits (88%, `workbook.md:139-162`, *docs*). A thin line needs it more than a wide bar does. Take darker
light-theme values for 2, 3, 4 and 5, and add a check of all eight to the tests.

**1.11 No half things.** Size S. A new `y.step` for the least step, in `Y` and `make_`.

A count of errors from 0 to 2 gets ticks at 0.5 and 1.5. *Measured*. Vega has a least step for this (`packages/vega-scale/src/ticks.js:28-39`, BSD-3, *seen*). Maple counts requests and errors on most of its
pages.

**1.12 A chart with many rows still needs words.** Size M. In `Figure.ts`.

Over 500 rows there is no table, so the slider is the only way in. The ARIA guide warns that gestures of screen readers on touch screens may not work with this pattern, and says to
test it on such devices first ([APG, slider](https://www.w3.org/WAI/ARIA/apg/patterns/slider/), *docs*). Such a person may then get nothing. Show a short table for each mark in place of
the long one: first, last, lowest and highest value, each with its time. It also answers "what is the shape", which Chartability asks for (`workbook.md:1107`, *docs*).

**1.13 Ignore a pointer that did not move.** Size S. In `move` in `Plot.ts`.

uPlot leaves out events with a movement of 0, since Chrome on Windows sends one that nobody made (`src/uPlot.js:3555-3561`, MIT, *seen*). It does this only while dragging. For us the risk is another:
a mouse at rest over the chart could take the reading from a person who uses the keys. *Guess*: I did not see it happen here. Compare `clientX` and `clientY` with the last ones.

**1.14 A thinner line when there is much of it.** Size S. In `charts.css`, with a mark in `Layer` for a dense line.

Plot draws 1.5 px with round joins (`src/marks/line.js:15-18`, ISC, *seen*). We draw 2 px, which is right for twelve months and heavy for a noisy signal, where the
line becomes a solid field. Use 1.25 px when the line is dense. This is taste, so look at it first.

### Already right, and now confirmed

- **Two columns for each pixel, with points at their own place.** At 1x, 2x and 3x, 0 to 3.2% of the inked pixels differ clearly from the full line. *Measured* on noise, a random walk and rare spikes. The worst case is
  a 1 px line with rare spikes at 3x. One column for each pixel gave up to 29% at 2x.
- **Places in percent, with no measuring of the tooltip.** TanStack's linked cursors make each chart force a layout of its own: 6.2 for six charts, against 1.6 for one
  ([issue 286](https://github.com/TanStack/charts/issues/286), *docs*). We avoid that by design. Do not add a `getBoundingClientRect` for each chart in `PlotGroup`.
- **No limit on distance along x.** TanStack first lost the cursor between two months, since it only looks 48 px around (`API-FRICTION.md`, F-074, *seen*).
- **The scan is fast enough.** 3 × 1M points take 3.3 ms now. A search for the end of each column takes 2.2 ms, with
  half as many columns, so the real gain is smaller. *Measured*. Not worth the code.

---

## 2. Take later

### Phase 2: dashboards

**2.1 Zoom is what people ask for most.** It has the most votes of all issues in Plot ([1590](https://github.com/observablehq/plot/issues/1590), 447 votes, and brushing, 5, with 229) and in Recharts (710, with 94). *Docs*. So do it early in
this phase. The details that others had to fix:

| Detail | Value | Source |
| --- | --- | --- |
| Least drag that counts | 5 px | Grafana `TooltipPlugin2.tsx:106` (idea); lightweight-charts `mouse-event-handler.ts:77-82` |
| Pointer leaves the plot while dragging | Go to that edge, since browsers can miss the last move | uPlot `uPlot.js:3772-3789` |
| Within 1 px of an edge | Snap to it | uPlot `uPlot.js:3568-3570` |
| Buttons | Only the first one | LayerChart `CHANGELOG.md:33` |
| Two quick drags | Not a double click | LayerChart `CHANGELOG.md:145` |
| Click at the end of a drag | Must not press what is under it | LayerChart `CHANGELOG.md:267` |
| Escape | Goes back to how it was before the drag | TanStack `interaction-zoom.ts:525-552` |
| What we tell the app | One event while it moves and one at the end, so that only the last goes in the address | TanStack `interaction-zoom.ts:391-397` and `:511-517` |

All *seen*, all MIT or Apache-2.0 but Grafana. Size L. In `Follow` and a new `Zoomed` event.

**2.2 The wheel belongs to the page.** Zoom only with Ctrl or Command, or when the plot has the focus. TanStack has three settings for this
(`interaction-zoom.ts:64-65`, MIT). A pinch on a trackpad arrives as a wheel with Ctrl, and must always zoom the chart, or the browser zooms the page (LayerChart `CHANGELOG.md:47`).
Good values: a factor of `2 ** (delta / 240)`, and the change is final after 150 ms of rest (`interaction-zoom.ts:385` and `:401`). Some browsers count in lines, so multiply by 16, or 240 for pages (`:956-961`).
*Seen*. Size M.

**2.3 New rows without reading the old ones.** Size L. A new `Chart.append`, beside `Chart.make`.

After 1.3, a new row still reads all of them: about 3 ms for 3 × 1M points, *measured*. That is enough for one chart a few times a second, and
not for a page of them. uPlot has had a wish for this since issue 62, still open (*docs*). Two parts:

- Keep the lowest and highest value of each 64 rows. A zoom step over 3 × 1M points then takes **0.6 ms and not 3.3**, and making it takes 2 ms once. *Measured*, with
  one column for each pixel. With two, expect somewhat more. A new row changes only the last block.
  lightweight-charts does it with 30 rows (`src/model/plot-list.ts:34` and `:212-258`, Apache-2.0, *seen*).
- Let the caller give `column.subarray(0, n)` of a longer array. This works today with no copy. Write it in the docs.

It pays for live charts, and for a page with many large ones. For one chart it does not.

**2.4 Live data must not move what a person looks at.** Follow the newest row only when it was in view. Otherwise keep the window. lightweight-charts has this as a setting
(`src/model/time-scale.ts:171-177`) and a folder of tests for rows that come in the middle of a drag (`tests/e2e/interactions/test-cases/scroll-while-appending/`, Apache-2.0, *seen*). Size M. In
`PlotGroup`.

**2.5 Time zones and summer time.** Size L. In `timeTicks`.

- Port the way of thinking from uPlot (`src/opts.js:167-253` and `src/fmtDate.js:293-329`, MIT). Take a step, then move to the nearest midnight in that zone, and never into the day before.
- Take its list of hard days as our test (`test/helpers/time-axis-dst.mjs:14-75`). In some places midnight does not exist on one day of the year, and in Lord Howe the clock moves half an hour.
- Hour ticks: with a step over an hour, check that the hour still divides by the step after the change (`src/opts.js:243-244`).

**2.6 Log scale.** Size M. In `Scale.ts`.

- Ticks: `d3-scale/src/log.js:70-107`. Labels: write only 1, 2, 3, 5 and 7, then 1, 2 and 5, then only 1, as room shrinks (uPlot `src/opts.js:727-740`). *Seen*.
- Zero and below have no place. uPlot puts them at a tenth of the lowest value (`src/opts.js:835-845`), which looks like a real value. For us they should be "cannot be shown here", with a
  count, as `skipped` does.
- Both ends must be checked first. uPlot's loop once never ended ([849](https://github.com/leeoniya/uPlot/issues/849), *docs*).

**2.7 Soft limits.** Take uPlot's rule word for word: a soft limit counts only while no value is past it. Hard limits win over soft ones, and soft ones over padding (`docs/README.md:602-640`, MIT). Size S. In `Y`.

**2.8 Legend.** Size M. In `Draw.legend`.

- A click shows only that mark. A click on the only one shows all again. With Ctrl or Command, a click hides or shows one. uPlot has both, the other way around (`src/uPlot.js:919-929`, MIT, *seen*).
- Over a name, the others fade to 0.3 (`src/uPlot.js:1269`, *seen*).
- Real buttons with `aria-pressed`, 44 px high on touch (TanStack `docs/guides/accessibility.md`, *docs*).
- When marks are hidden, fit the scale again. When new data comes, keep what was hidden, by name (LayerChart 1056).

**2.9 Which line is meant.** With many lines, make the one nearest to the pointer stand out in the list, if it is within 30 px up or down (Grafana `TimeSeries/utils.ts:732`, idea). Plot uses 40 px
(`src/interactions/pointer.js:9`) and TanStack 48 (`renderer.ts:1276`). At a tie, uPlot takes the last one drawn (`src/uPlot.js:3353`). Size S. `Followed.Moved` then needs `down` as well as `across`.

**2.10 Touch: hold to read.** Size M. In `Follow`.

A finger that moves sideways reads today. When drag to zoom comes, the two collide. lightweight-charts lets a hold of 240 ms start reading and a tap end it. It gives the page the benefit of the doubt: a finger
must go more than twice as far sideways as down before the chart takes it (`src/gui/mouse-event-handler.ts:71-82` and `:276-300`, Apache-2.0, *seen*).

**2.11 Say what is new, but seldom.** For live data, Highcharts speaks at most every 5 seconds, politely, and the app chooses what is worth saying ([docs](https://www.highcharts.com/docs/accessibility/accessible-dynamic-data), *docs*). Off by default. Size S.

Also for this phase: join event markers that stand on each other into one with a count (Grafana, idea), and dash patterns for more than eight lines, which must not look like our forecast.

### Phase 3: the rest of Maple

**2.12 Heatmaps and dots in SVG first.** Size M. In place of a canvas layer. *Measured* at 2x, least of 4:

| What | Script and layout, ms | With paint and a screenshot, ms |
| --- | --- | --- |
| 10,000 cells, one `rect` each | 19.7 | 61 |
| 10,000 cells, one path for each of 24 colours | **3.1** | **33** |
| 10,000 dots, one `circle` each | 13.7 | 61 |
| 10,000 dots, one path of `h0` with round ends | **2.1** | **63** |
| 10,000 dots on canvas | 1.2 | 72 |
| 50,000 dots, one path | 10.4 | 121 |
| 50,000 dots on canvas | 5.8 | 116 |

We use the `h0` trick already, for a value that stands alone. A path for each colour is how uPlot paints heatmaps too (`src/paths/disp.js:73-102`, MIT, *seen*). It keeps themes, server
rendering and tests, and avoids the canvas trouble that Maple has today. Two dots on the same pixel can be drawn once, so the path has an upper limit. Move canvas to "only if a real page needs it".

**2.13 Find the nearest of many dots.** A plain scan is fine up to about 10,000 points (17 µs, their number). Over that, take TanStack's grid (`spatial-grid-index-internal.ts`, MIT): 24 bytes for each point. It is slower than a scan when the dots
lie in a tight cluster (`docs/guides/large-data.md`, *docs*). Size M.

**2.14 Pictures on a server.** Replace letters that XML does not allow, or the whole picture fails. TanStack does it in 20 lines (`markup-internal.ts:12-27`, MIT, *seen*). A log message can hold them. Write the colours in the picture, since a mail program has no
CSS variables. Size S.

### Phase 4: release

**2.15 What people praise and complain about.** Votes were read on 25 December through a tool that sums up the page, so check a number before you quote it. *Docs*.

| Wish or complaint | Where | We |
| --- | --- | --- |
| Good colours with no options | Chart.js 815, 112 votes | have them, but see 1.10 |
| Own content in the tooltip | Plot 1767, 80. Recharts 488, 76 | have it, with `Plot`. Show it first in the docs |
| Show the tooltip from code | Recharts 1231, 69 | have it, with `reading` |
| Does not follow the size of its room | Chart.js 11005, 49. Recharts 172, 43 | have `min-width: 0`. Add a test |
| Tooltip cut off at the edge | Chart.js 622, 34 | have a side with more room. Test 320 px |
| Keyboard | Chart.js 1976, 29, still open | have it. Say so |
| Inline style against a strict policy | TanStack 281 | have it. Say so |

---

## 3. Traps

Ranked by how likely we are to meet them. "Ours: yes" means that I made it happen in our code.

| Bug | Who hit it | Ours | The test that catches it |
| --- | --- | --- | --- |
| Dashes become a solid line, or the line is gone, far outside the plot | Found here | yes | Every number in a path stays within the plot and 20 px, for any window and any `domain` |
| A window between two rows is empty | uPlot `uPlot.js:1789` | yes | For any window, the line is inside the plot at both edges |
| Values over a fixed `domain` are drawn on the page | Found here | yes | `isCut` is true with a `domain` that a value is outside of |
| The path grows with the gaps | uPlot, docs line 140 | yes | The test that a path does not grow, with every tenth value missing |
| Bars get no width from two rows at nearly the same place | Recharts 4043 | yes | Months, and one row a second later: each bar is over 1 px |
| The same label twice | Found here | yes | No two labels are the same, in `ja`, `zh`, `ko`, `en-IN`, `de` and `sv-SE` |
| A thousand ticks at one place, or a NaN place | lightweight-charts [1650](https://github.com/tradingview/lightweight-charts/issues/1650), uPlot 620 (Chrome crashed) | yes | Ticks go up, and are under 20, for flat values of 1e8, 1e12, 1e16, -1e16 and 1e30 (their list) |
| A reversed `domain` has no ticks | d3 `ticks.js:33` handles it | yes | `[10, 0]` gives the ticks of `[0, 10]`, or an error that says no |
| Midnight does not exist | uPlot 1159 (Santiago) | later | The list in 2.5, run also with `TZ` set to each zone |
| A date in words is read as local time | lightweight-charts `time-utils.ts:61-66`, ECharts 3623 | the app's data | Say in the docs of `Chart.time` that `2026-1-1` is not `2026-01-01` |
| Labels change the room, which changes the labels, without end | LayerChart 1062, Vega 2881 | no: the y scale does not depend on the width | A plot 40 px wide, and a hidden one, draw a fixed number of times |
| The first size from the observer is a little off, and starts everything again | TanStack `renderer.ts:373-393` | no: sizes are rounded | A size of 300.4 after 300 gives the same `Scene` |
| The tooltip stays after a finger starts to scroll | LayerChart `CHANGELOG.md:483`, TanStack F-077 | handled | Keep a test of `pointercancel` |
| On touch, `pointerleave` comes before `click` | LayerChart `CHANGELOG.md:317` | later, with a pinned tooltip | Tap: the order is down, up, leave, click |
| The tooltip glides in from where it was last | LayerChart `CHANGELOG.md:161` | later, with motion | None until there is motion |
| A missing part breaks the sum of a stack | ECharts 21685 | no: the sum goes on. But the top then looks like the whole | Say in the reading that a part is missing |
| A stack to 100% ends at 110% | LayerChart `CHANGELOG.md:111` | later | A part-of-whole scale ends at exactly 100 |
| Printing keeps the width of the screen | TanStack [228](https://github.com/TanStack/charts/issues/228) | *guess*: no, places are percents | A PDF at 400 px has labels at their normal size |
| Fonts come late and the measured words are wrong | LayerChart `CHANGELOG.md:87` | no: we measure nothing | None. A reason to keep the table of 1.9 |
| Memory grows with live data | LayerChart 585: 20 times | not tested | 10,000 new charts, and the heap is back where it was |

**Fixtures worth having.**

- uPlot's list of summer time cases (MIT).
- lightweight-charts' list of flat values (Apache-2.0).
- uPlot's tests of dense lines, as a list of values and the wanted columns (MIT, `test/dense-linear.mjs`).
- Three signals for the pixel check: noise, a random walk, and rare spikes. The spikes are the hardest.
- A pixel limit that I would set: under 4% of the inked pixels clearly off (more than half of the way from black to white) at 1x, 2x and 3x. Plant the old rule of one column for each pixel, and it must fail.

---

## 4. Left out on purpose

| Idea | Why not |
| --- | --- |
| LTTB sampling (ECharts, Chart.js) | It keeps one point for each group of rows, so a spike can go. ECharts also groups by count and not by place on x (`dataSample.ts:96`). Ours keeps every lowest and highest |
| WebGL, WebGPU, workers | The scan takes 3 ms for 3 × 1M points. The rest is paint |
| Lowest and highest of blocks, now | 3.3 ms is good enough until live data. See 2.3 |
| Asking the browser for the width of words | Not possible on a server, so the page would shift when it comes alive. It also has to wait for fonts |
| Motion when data comes | ECharts turns it off by itself for large changes (`LineView.ts:1358-1366`), and LayerChart had memory trouble. For money, a number between two real ones is wrong |
| Drawing over gaps (`spanGaps`) by default | It invents values |
| Jumping to the nearest known value when a missing one is read (Grafana, 15 px) | Good for dashboards, wrong for money. We say that it is missing |
| Putting zero in the scale only when it is near (uPlot, 10%) | Our rule is simpler to trust. `zero: false` is there |
| Scrolling that goes on after the finger (lightweight-charts) | It is for a price chart that never ends. Ours has a period |
| Zoom with the wheel alone | It stops the page from scrolling |
| One element in the page for each point, for screen readers (Visa) | Costs a node for each point. Our slider and table give the same with two. Visa's idea of moving between marks with other keys is good for later |
| Patterns on bars by default (ECharts, Visa) | Our hatching means "missing". A second pattern would confuse |
| Charts as sound (Highcharts) | Nobody has asked, and I could not read their page about it |
| A description made of all values (ECharts `aria.ts:138-248`) | A long list that nobody can stop. See 1.12 for the short one |
| A second y axis (Plot 147, 38 votes) | Already out in the plan. The title of that issue asks whether it is a bad idea |

---

## 5. Sources

| Library | Version | Commit | Read |
| --- | --- | --- | --- |
| uPlot | 1.6.32 and work after it | `cc70580` | Paths, ranges, ticks, dates, cursor, sync, tooltip, docs, tests |
| TanStack Charts | 1.6.1 | `4c39c06` | Changelog, friction log (index and seven entries), zoom, text, guides |
| Observable Plot | 0.6.19 | `fddb8ce` | Pointer, tip, time, axis, text |
| lightweight-charts | 5.4.0 | `f095ffc` | Plot list, conflation, pointer, wheel, tests |
| ECharts | 6.1.0 | `51b1f21` | Sampling, scale, stack, line, aria |
| Chart.js | 4.6.4 | `75ccd56` | Ticks, size, reduction |
| Recharts | 3.11.3 | `e77afa7` | Only the places that name an issue |
| LayerChart | 2.17.1 | `fe08610` | Only the changelog |
| visx | | `485c035` | Searched for issue notes. Nothing new |
| Vega | | `8b003e1` | Tick steps and label overlap. Its overlap rule is no better than ours |
| d3 | | array `24c015e`, scale `69056cd`, time `9831a93` | Ticks and log |
| Grafana | 13.4.0-pre | `135da22` | Time series panel, tooltip, keyboard, gaps. Ideas only |
| Visa Chart Components | | `8b657d1` | Outline of the keyboard and texture code |
| Chartability | | `1eec6bb` | The workbook, its critical tests |

**What I could not do.**

- Highcharts: the page about sound came back empty. The other three pages were read through a tool that sums them up.
- Issues: I read lists by votes, and three TanStack issues. I did not read discussions.
- Safari, Firefox, a phone and a real screen reader: not tested. Nothing here is a claim about them, but for the notes that name another library.
- Right to left: not studied beyond one line in TanStack's changelog. We have no support and no plan for it.
- Speed on a quiet machine: not measured.
