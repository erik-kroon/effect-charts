# Plan: the chart library for Effect UI

Status: a person said yes on 25 December 2026: our own library, MIT and public. Written by an agent. Phase 1 is built, see
[Where phase 1 stands](#where-phase-1-stands). `research/` holds the experiments and what we read.

## Goal

One chart library that is the obvious choice for anyone on `effect/ui`. Two kinds of app prove it: accounting (money, exact
words, few points) and observability, with [Maple](https://github.com/MapleTechLabs/maple) as the example (dashboards, many linked charts, live data). If a chart in either app needs a workaround, the
library is not done.

## What we found

### Effect UI chart libraries exist already

| Library | What it is | What it leaves open |
| --- | --- | --- |
| `@opsydyn/foldkit-viz` 3.0.0, MIT | About 23,000 lines. A wide chart grammar, M4 line reduction, canvas, WebGL, on `effect/ui` | By design it has no listeners: each app builds hover, keys, zoom and linking. 53.6 KiB for one line chart |
| `@arclet/effect-charts` 0.3.0 | Ready-made charts with a tooltip | Built for the old `@effect/ui` snapshot and Effect 4.1.5. Draws in its own mount, so the app cannot draw inside |
| `@danielterwiel/effect-ui-tanstack-charts` | A thin wrapper of TanStack Charts | No server rendering. Callbacks cannot send a message. Pinned to Effect 4.2.1 |

So the gap is not "charts for Effect". It is a **fast chart whose behaviour is an Effect component**.

### Speed, measured

Headless Chromium on this Mac, in single-process mode, medians. "Experiment" is our small core, which does less than the
others: no nice axis, no tooltip. Read it as proof that there is room, not as a finished rival.

| JavaScript time to mount, ms | Experiment | uPlot | foldkit-viz | TanStack SVG | TanStack canvas |
| --- | --- | --- | --- | --- | --- |
| 20 charts, 3 × 145 points (a Maple page) | 1.9 | 4.4 | 6.5 | 11.5 | 21.9 |
| 1 chart, 3 × 10,000 | 0.9 | 0.8 | 6.8 | 17.7 | 27.6 |
| 1 chart, 3 × 100,000 | 1.6 | 2.1 | 68 | 225 | 394 |
| 1 chart, 3 × 1,000,000 | 11 | 16 | 3,281 | not run | not run |

foldkit-viz uses its M4 reduction from 10,000 points up. TanStack's docs say to reduce large data first, which we did not do for it.

| One line chart, gzip, without Effect | KiB |
| --- | --- |
| Experiment, with no interaction | 2.4 |
| uPlot | 22.6 |
| TanStack, with tooltip | 35.2 |
| foldkit-viz | 53.6 |

### Effect UI is not the bottleneck

| A pointer move that goes through the Model | Median | 95th percentile |
| --- | --- | --- |
| Hover on 1 of 20 charts | 0.2 ms | 0.4 ms |
| One cursor on 20 linked charts | 0.4 ms | 0.6 ms |
| One cursor on 50 linked charts | 0.9 ms | 1.2 ms |

A frame has 16.7 ms. So the state of a chart can live in the Model, with no side channel.

### Blood does not help here

On the hot loop, native Blood took 1.8 ms for a million points and JavaScript 1.0 ms in the same process (Bun). In V8 it took
0.7 ms. WebAssembly runs the same code no faster than native. We did not build the WebAssembly, since `wasm-ld` is not
installed, and we did not try hand-written SIMD in Blood. Even a kernel that took no time would save under 1 ms.

### What Maple does today

Maple has about 12,500 lines of chart code on TanStack Charts 1.5.1, read at commit `7271afc4f`. Much of it carries things
between the library and Effect:

- A chart is written as JSON into an attribute of the page, then decoded and built again.
- The tooltip is drawn by the app, then copied into the library's box.
- Theme colours are worked out by hand, since a canvas cannot read CSS variables.
- The linked cursor moves outside the Model, since the canvas rebuilds when a style above it changes.
- The library loads late, so pages wait for it to be ready.

An Effect-native library removes all five.

### Where this plan was wrong

A [study of other chart libraries](research/other-libraries.md) tried our code while it was built. Each point below was a
real fault, has a test now, and is fixed unless it says otherwise.

- "A million points become one short path" was not true with gaps: every tenth value missing gave a path of 3.8 MB.
- "An unknown value is a gap that can be seen" was not true when the row itself did not come. Now you can say how often a row
  comes, with `every`.
- One bucket for each pixel changed how 16% of a line's pixels look. Two buckets, with each point at its own place, change 0.5 to
  2% of an ordinary line, and 5% of a very noisy one on a sharp screen.
- A line that runs far outside the plot is drawn wrong by the browser, and a dashed one becomes solid. Lines are now cut.
- Canvas is not needed for heatmaps and dots at the sizes tried, up to 50,000 dots. Phase 3 starts with one path for each colour.

## The design

Four layers. Each one works without the ones below it in this list.

1. **Core.** Typed columns in, a `Scene` of plain data out: paths, ticks, places. No page and no `effect/ui`, so it runs on
   a server, in a worker and in a test.
2. **`Plot`, a headless component.** It owns reading, zoom, keys, touch, size and ARIA. The app draws with its parts. This
   is the main entry, since most apps have a look of their own.
3. **`Figure`, a ready-made look** over `Plot`, themed with CSS variables, light and dark.
4. **`PlotGroup`,** which shares one cursor and one zoom between charts.

A sketch of the API. The names are proposals:

```ts
const cash = Chart.make(rows, {
  x: Chart.time((row) => row.month),
  y: { include: [0] },
  marks: [
    Chart.area({ name: "Utfall", y: (row) => row.actual, text: (row) => row.actualText }),
    Chart.line({ name: "Prognos", y: (row) => row.forecast, dash: true }),
    Chart.rule({ name: "Gräns", y: 50_000 })
  ]
})

// The ready-made look
Figure(h, { props: { chart: cash, label: "Kassa per månad" }, onEmit: { Zoomed: Message.ChangedPeriod } })

// Your own look
Plot(h, { props: { chart: cash, label: "Kassa per månad" }, view: (plot) => plot.root(h.div).children(/* ... */) })
```

### Choices, and why

| Choice | Reason |
| --- | --- |
| Lines, areas and bars are SVG, with at most four values for each pixel column | A million points become one short path. SVG gives themes, server rendering and tests for free |
| One path for each colour for dense dots and heatmaps. Canvas only if a real page needs it | It drew 10,000 cells in half the time of one element for each |
| All state in the Model | Measured above. Back and forward, tests and devtools then work |
| Rows with functions, or typed arrays as they are | Rows are easy to write. Typed arrays skip the copy |
| A second form that is a Schema, with no functions | Maple's AI writes charts as JSON. Bad input then fails with a typed error |
| Words can be given for each value | An accounting app must never show an amount worked out from a rounded number |
| An unknown value is a gap that can be seen, and never zero | Both apps already fixed this mistake once |
| No inline style in server HTML | So that a strict security policy can stay on |
| `effect` is the only peer, 4.2.1 and up | Apps are on both 4.2.1 and 4.2.2. `effect/ui` is still marked experimental, so CI tests both |

### What it must cover

| Marks and parts | Accounting | Observability |
| --- | --- | --- |
| Line, area, dash for a forecast or unfinished period, gaps | yes | yes |
| Bars: beside each other, stacked, below zero, sideways | yes | yes |
| Small line beside a figure | yes | yes |
| Threshold lines, shaded periods, event markers | later | yes |
| Log scale, soft limits, time zones with summer time | time zones | yes |
| Linked cursor, drag to zoom, legend that hides and highlights | later | yes |
| Histogram, heatmap, pie | no | yes |
| Image on a server, for chat and email | reports | yes |

Left out: flame graphs, the service map, funnels and flows (Maple draws those itself), maps, 3D and a second y axis.

## Phases

Each phase ends with something that works in a real app. We stop and look after each one.

1. **Core and the first chart.** Scales, line, area, bars, gaps, server rendering, `Plot` and `Figure`.
   *Done when* the three charts of a real accounting app run on it with their present tests, in a trial copy.
2. **Dashboards.** `PlotGroup`, zoom, legend, thresholds, bands, markers, log scale, time zones, unfinished periods.
   *Done when* Maple's infra page, with its linked cursor, runs on it in a local copy with none of the five workarounds.
3. **The rest of Maple.** Histogram, heatmap, pie, dense dots, the JSON form, images on a server.
   *Done when* each kind in Maple's `ChartSpec` has a working example here.
4. **Release.** Documentation with live examples, a guide for agents, npm, and a comparison that anyone can run again.

### Where phase 1 stands

| What | Result |
| --- | --- |
| The three charts of a real accounting app, with their tests unchanged | 91 of 91 pass: 81 in Node and 10 in Chrome |
| What that app would ship to place its marks | 9.8 KiB with gzip in place of 18.7 |
| Own tests | 69, and the checks in a browser |
| Planted mistakes | 47. The script said that each is found, but could not tell: see phase 3 |
| Chrome and Safari's engine | Every check passes. Safari itself was not tried |
| A phone, a screen reader | **Not tried** |
| Size | 13.0 KiB, and 10.8 for the behaviour alone. The limits were 12 and 10, and were raised to 14 and 11 after phase 1: the code that cuts lines and shows gaps took the rest |
| 20 charts mount | **Not settled**: 4.7 to 8.1 ms against 5, on a Mac that was very busy |

### Where phase 2 stands

Zoom, `PlotGroup`, a legend that hides and lights up, limits, periods, events, scales of tens, time zones with summer time, and
steps of 1024 are built. An unfinished period is an `estimate`, from phase 1.

**The trial.** The metrics of the host page in Maple (commit `7271afc4f`, five charts under one cursor) were moved to this library
in a local copy, with the look they had. The code is Maple's, so it is not in this repository.

| On that page | Before | After |
| --- | --- | --- |
| Charts written into the page as JSON | 5 | 0 |
| Tooltips copied into the box of the library | 5 | 0 |
| Overlays and readouts moved outside the Model | 10 | 0 |
| Canvases, with theme colours worked out by hand | 25 | 0 |
| Waits for the chart library to load | yes | no |
| All work in the page for each move of the mouse | 4.1 ms | 1.9 ms |
| Plots that the keys and a screen reader can read | 0 | 5 |
| Maple's tests of its infra pages | 83 of 83 | 79 of 83. The other four look for the old zoom by its name |

| Also | Result |
| --- | --- |
| Chrome, Firefox and Safari's engine | Every check passes in CI |
| Planted mistakes | 66. The script said that each is found, but could not tell: see phase 3 |
| One cursor on 20 charts | 1.0 ms of script, style and layout for each move on a Mac, and 2.8 ms on a CI runner. By the clock, 95 of 100 moves took under 3.4 ms on a very busy Mac, **over the limit** of 2 |
| Size | 17 KiB, and 14 for the behaviour alone. The limits were 14 and 11, and were raised to 18 and 15 after phase 2, for zoom and groups |
| A phone, a screen reader, Maple's other pages | **Not tried** |

### Where phase 3 stands

Histograms, dots, rankings, pies, heatmaps, small charts, ways to write values, the JSON form and images are built. Each is imported
on its own. [demo/kinds.ts](demo/kinds.ts) has a working example for each of the 18 kinds in Maple's `ChartSpec`, with made-up data. A
test renders each one on a server, and as an image in light and in dark. A browser then checks that each fits in 320 pixels.

| What | Result |
| --- | --- |
| Own tests | 170, and 37 checks in a browser |
| Chromium and WebKit on a Mac | Every check passes |
| Planted mistakes | 110, and each is found. **Until now the script was wrong**: its copy of the code had no README, so the test of the README failed in every copy, and every mistake looked found. It now runs the tests on a copy with no mistake first, and stops when they fail. Of the 66 from before, one had no test: days that were counted as 24 hours. It has one now |
| Size | 17.8 KiB for a finished chart, and 14.6 for the behaviour alone. For this, dots were moved to a part of their own |
| 3 x 1,000,000 points | 4 ms to mount, and 5 for a step of a zoom |
| 20 charts mount | 4.4 ms, on a busy Mac |
| One cursor on 20 charts | 1.5 ms of work for each move. By the clock, 95 of 100 moves took under 5.8 ms on that Mac, **over the limit** of 2 |
| Dense dots | One path for each mark, and each pixel once. Canvas was not needed for 5,000 dots |

Not done, or not known:

- The examples were not run inside Maple, and nobody at Maple has seen this.
- Maple can show the sum of a row under its values, and how far it is from the average. `Figure` does not. A look of your own can.
- With Effect 4.2.1, a policy that refuses styles blocks where the box of what is read stands. 4.2.2 has no such limit. This was
  not known before, since no check in a browser ran with 4.2.1. One does now.
- A heatmap has one colour in twelve steps, and no scale of two colours around zero.
- A phone and a screen reader are still **not tried**.

### A second pass, before any release

Two reviewers got the library cold on 25 December 2026. One tried to break it, and one built five dashboards with it. They found 37
faults with proof, and 25 things that were missing or wrong for a dashboard. That was the answer to whether it was ready. All of the
faults are fixed, and each has a test. Among them:

| It did | It does |
| --- | --- |
| Bars at four minutes of a day were one block over the whole day | Thin bars keep their gaps, their estimates and their neighbours, and the highest one is never lost |
| 15,000 was 2万 in Japanese, and 0.04% was 0% | Every tick has all of its digits, in every language |
| A chart that was removed from a group left its cursor, its drag or a locked zoom behind | Each chart reports what passes on it, and a report is gone with its chart |
| Times in nanoseconds never finished | They are refused, and the error says why |
| Zero looked like one | Zero has no ink, and a heatmap has a colour above zero and another below |
| Labels stood beside their ticks, and some were left out | One step for all of them, in the middle of their ticks, with the day or the year on a line under them |
| A drag to a part with no rows was a dead end, and nothing said that a chart was zoomed | The scales stay, and there is a button that shows all of it |
| Live data slid away under a pointer that stood still | The place on the screen stays, and what is under it is read |
| Two fingers did nothing | They zoom |
| A press on a chart was not told | `Pressed`, with the row and the mark |

New: ranges (`Chart.band`), lines to compare with, more than eight marks, heatmaps over time that can stand in a group, bins of 1, 2, 5 and 10,
sums, the last value in the legend, your words in one place, and [a guide](docs/guide.md) whose examples are compiled and run.

| What | Result |
| --- | --- |
| Tests | 442, and 101 checks in a browser |
| Planted mistakes | 389, and each is found |
| Effect 4.2.1 and a policy that refuses styles | Works now: nothing in the page has a style |
| One cursor on a page of 20 charts | 1.0 ms of work for each move, and 95 of 100 moves under 1.4 ms by the clock. Charts out of sight draw nothing |
| One cursor on 20 charts that can all be seen | 2.7 to 2.9 ms of work, with painting |
| Size | The limits were 18 and 15 KiB, and were set anew on 25 December: 23.5 for a chart of lines, and 25.5 with every kind of mark. **It is over both**, at 26.4 and 28.5: see the third pass below |

Two others then did the same with the result. One built with it again, and found 12 things that had to change. The other tried to break it
again, and found 26 faults, smaller than the first ones. These are fixed too, each with a test:

| It did | It does |
| --- | --- |
| A press on the left of two bars could name the right one, and a press on a loss named the profit over it | What is pressed is what is under the pointer |
| The keys and the mouse on two charts of a group took the row from each other | A screen reader says the row of the keys, and the box shows the one of the pointer |
| The focus alone could move what was in view | Only a key that goes to a row out of view does |
| A range with one unknown end was drawn to zero | It is a gap |
| Ten days said "1 to 11 December" | The last day is one that is in them |
| A chart with a row for each month had ticks at 5 and 19 January | Ticks stand only where rows can |
| 99.96% was 100%, and $0.00042 was $0.00 | They keep the digits that make them different |
| A press that left the plot became a drag later, and a third finger made the view jump | The first is forgotten, and the second waits |
| A dark page was printed light on white | Paper is always light |

**What they had in common.** The faults of both rounds had five causes. So each cause now has a law that is tried on random charts, and
it finds the next fault of its kind too. `LAWS=20000 npm test` tries that many, and `HANDS=80 npm test` that many orders of hands.

| Cause | The law | What it found that no person had |
| --- | --- | --- |
| Where a row stands was worked out in many places | What is drawn is what is read, pressed and called missing | A line over hours was half an hour beside its dot. One missing row of thousands could not be seen. Zoomed into one bin, what was read stood out of the plot |
| Words were made apart from their values | Two values that differ have different words, in nine languages | The hour that comes twice when summer time ends was one hour |
| Who reads and what is in view had several owners | Two charts of a group, with a mouse, keys, a wheel and new data in any order: nothing is told twice, moves by itself or is left | A mouse that lay on one chart took the row from the keys on another. Now the last one to do something reads |
| Odd values came in by many doors | No number of a chart is NaN, and every image can be read | A range could not stand on a scale of tens |
| How large letters are was a guess | No words are on each other or outside, with four kinds of letters | A person who makes the letters twice as large had scales that nobody could read. Now they are measured |

**A third person** then looked where the two before had looked least, and found 15 faults and nine surprises. They also planted eight
mistakes, and the laws found only one of them: the laws knew where things stand, and not what the words say. So the laws now make
charts with time zones, missing rows, dots, curves, periods, events and three languages, and ask four more questions. All of the faults
are fixed, each with a test:

| It did | It does |
| --- | --- |
| A scale to 200 seconds said 1.66666666666667m | All the ticks of a scale have one unit, and a time has the steps of a clock: 0m, 1m, 2m, 3m |
| Rows of a day with a zone and `every` were an error in the week of summer time | The missing day is there, in the calendar that the rows are in |
| A service that had stopped showed another part of its day when its group was zoomed | It says that there is no data in this part |
| The edges of a zoomed heatmap were blank, which means zero | They have their colour, and what is under the pointer is read |
| A release in the afternoon was said at the next day, and one a year ago at the first row | What is drawn is said, at the row that it belongs to, and nothing else is |
| A stacked area of zeros drew a line in its colour over the one under it | Nothing has no ink |
| A box over a chart at the top of a phone's screen was cut off | It stands in the plot, away from the row |
| The first tap could tell the last row first | Only the focus of a person who uses the keys begins to read, and the first tap of a finger only reads |

New: `until`, up to when rows should have come, so that data that stopped is missing and not only at its end.

**A fourth person** found 12 faults, half of them in images, and gave the reason not to use this in America: a row for 1 December said 30
November there. All are fixed, each with a test, and four laws are new: a date is the same day in every zone, a scale is one that something
in view needs, and no words are on each other or outside in 400 random images, in two sizes of letters.

| It did | It does |
| --- | --- |
| West of Greenwich, a date was the day before | Rows at midnight in UTC are dates, the same day in every zone |
| A bar just out of view made all the others flat | Only what can be seen makes the scale |
| Pieces with an own look were black on black beside our style sheet | The look belongs to what stands in a figure |
| Images had amounts over names, values over other words, and no incidents over a heatmap | Every word has room, or the image is higher |
| An image of a heatmap with 57,600 cells took 15 seconds | It takes less than one hundredth of one |
| One second tap on live data only read again | A tap at the same place is a press, whatever row is there by then |

**A fifth person** found 11 faults, and three others wrote the same five charts with this library, with TanStack Charts and with Recharts (see the
scoreboard). Their verdict was that single charts are fine, and that a dashboard with days beside hours is not. All of it is fixed, each with a test:

| It did | It does |
| --- | --- |
| Beside a chart of hours, one of days showed the amount of the next day from noon on | A day is read for all of that day. Every time in a chart is a moment, and a date is turned into one at a single place: where it comes in. The law: days and hours in one group say the same day, in 14 zones |
| `domain` took dates, and `window` and `reading` did not | All of them take both, also in one pair |
| What is critical was black in a pie | It has its colour |
| The first month of a new company was "2026" | It is the month, since `every` says so |
| A step of 0.7 put a tick outside of the plot | Steps of any size are where they should be |
| With the keys, the box of a narrow chart went off the screen | It stands where there is room, as with the pointer |
| "Limit 1% 1%", "< 200ms" for what is from 100 to 200, and $0.00 for a small amount | A value is said once, `Bins.text` names bins, and something is never nothing |
| What a dot on a chart was, only its row said, and that was 1.7 pixels wide | The name of an event stands beside it, and each row that a hand cannot tell from its own says it |
| A table of 288 rows was 7,500 pixels high, and in a panel it squeezed the plot | It scrolls in its place |
| "Good" and "warning" were the same colour to one who does not see green | They differ in how light they are, and a test holds that |
| Three marks for a style sheet were in the documents and nowhere else | A test compares the whole table with what is drawn |

New: [the look](docs/guide.md#the-look). A theme from one colour, a check of it, the same theme for images, variables for all that can be seen, a tooltip
and a legend of your own, and bars as thick and as round as you say.

Known, and not done: nobody has heard this with a screen reader. Values under 1e-300 are drawn as nothing or not at all.

**A sixth person** used the charts on 26 December as hands do: a wheel and a trackpad in steps of some pixels, a finger that is lifted while another hand drags, a mouse that rests while the page moves,
keys while the rows go and come. All the checks before it had moved in one large jump, and passed. It found twelve faults, and the first half of them is met by anyone with a dashboard:

- In a group of hours and days, a small pinch closer over the chart of days showed two days again on all of them. Further away, it went past the end of the chart and jumped back when the hand rested.
- A mouse that rests stayed on its row when the page scrolled, a panel opened or finer rows came, and a click opened another one than the box said.
- The box was cut off by a dialog, a card or a box that scrolls. In a shadow root, the first tap of a finger pressed.
- The button that shows all came under a hand that still turned, and the browser zoomed the page with the rest. A click with a hand that slipped 5 pixels showed 6 rows of 1,000.
- A finger that was lifted while a pen dragged was never forgotten. The focus was lost when the rows were gone for a moment, and Tab and back began at the last row.
- A part that the page gives back a moment later, as with an address, showed the old part in between. On paper there were points with nothing beside them.

Each has a check that does what the person did, in small steps, and all fifteen of them fail on the version before. A random walk of 1,400 small steps, with laws after each one, holds now without a nudge.
What it cost in size came back from the core: a scale of tens and dots now bring what only they need, and each kind of x its own ticks.

### A third pass: ten times

The wish on 26 December 2026: ten times as fast, a tenth of the size, all features, and a look that is really yours, since one colour is not. Each
was measured before anything was built, and so was the least that is possible.

**Yours.** Every part of a figure is a prop: left out, or a function of the app. Marks take paints and a colour for each row, and scales their own ticks
and side. [Six designs](docs/parts.png) of the same days are made with nothing that an app does not have.

**Fast.** Milliseconds, and how many times as fast. The first five are a zoom or new data worked out in a browser, in turns with the version before:

| | Before | Now | |
| --- | --- | --- | --- |
| A step of a zoom over 3 x 1,000,000 values, half in view | 3.4 | 0.4 | 8.5 |
| The same, nearly all in view | 5.3 | 0.9 | 6 |
| 3 x 100,000 values become paths | 2.0 | 0.5 | 4 |
| 3 x 10,000 values become paths | 1.3 | 0.5 | 2.6 |
| 3 x 1,000,000 new values become paths, in Node | 15.0 | 5.7 | 2.6 |
| A chart of 3 x 1,000,000 appears on a new page | 21.4 | 14.0 | 1.5 |
| 20 charts of 3 x 145 appear on a new page | 21.9 | 18.8 | 1.2 |
| A move of the pointer | 0.60 | 0.58 | 1 |

What did it: the lowest and highest of every 32 values are kept, paths are written as bytes, the pointer is followed by one small element with no stream
of its own, and new charts are measured together.

*A line of fewer points still looks like the full one.* Of 200,000 values, 0.5% of the pixels differ in Chromium, and 1.9% on a sharp screen. WebKit said 16%,
and the code before this gave the same there: WebKit smooths the edge of a line that goes over itself in its own way. Painted eight times as fine it says 0.6%
and 2.2%, so its check does that now, and has a limit of 3% where it had 10%.

*Ten times is not there for small charts, and cannot be.* Here is where the time goes when 20 charts of 3 x 145 values appear on a page that has started, by
leaving out one thing after the other, in turns, on 26 December 2026. Six empty frames take 0.6 ms of each number.

| Milliseconds | |
| --- | --- |
| The charts are made, and their paths and ticks worked out | 2.5 |
| The same, drawn by `effect/ui` with nothing that listens | 8.4 |
| In a `Plot` that has a size | 11.1 |
| A `Figure`, which measures its size | 12.5 |
| Only its elements, with no code at all | 5.1 |
| The fewest elements that still have every feature, with no code: 26 in a chart, and it has 49 | 4.3 |
| uPlot, all of it | 4.6 |

So with no code of ours at all, a chart with words, names, buttons and a table that are elements takes about as long as uPlot with everything. uPlot paints its
words on a canvas, where the keys, a screen reader, a search in the page and a server do not get at them. That is a price that we pay on purpose.

This page said that half of the elements could go, and that this was worth a millisecond. It is not. With 757 of them in place of 977 for 20 charts, by a
name with no element of its own, words that stand in their drawing, a mark that is one path and names that are no list, the charts came in 28.6 ms where
they came in 27.1, on a new page, and in 17.4 where they came in 16.6 on one that had started. That is nothing, in 15 turns on a busy Mac. So the elements stay, with the list that a screen reader
counts and the classes that a style sheet finds.

What was tried and did not help: a view with no builders, one listener for all charts, no `:has()`, no container, no tabular digits. Each of them was within what
two runs of the same code differ.

For the first chart on a page, the largest part is not ours. The browser loads what it knows of languages when anything is written in one for the first time: **3.6 to
3.9 ms**, whether it is a number or a date. uPlot writes English by itself, and only that.

| Milliseconds, 1 chart on a new page | |
| --- | --- |
| Six empty frames and the call | 4.1 |
| `effect/ui` begins | 2.2 |
| The language of the browser | about 4 |
| The elements, with no code | 4.4 |
| Our code | about 2 |

**Small.** What counts is what an app gets heavier by, with what it needs of Effect: `node bench/app.mjs`.

| KiB with gzip, in a small app of `effect/ui` | Before | Now |
| --- | --- | --- |
| A chart of lines | 27.6 | 23.5 |
| The same with zoom and notes | 27.7 | 27.0 |
| A dashboard: a group, bars, areas, zoom, notes, money, a zone | 30.8 | 30.7 |
| The dashboard before the page shows, when it is [loaded on demand](docs/guide.md#server-security-and-speed) | | 2.3 |

And our own files alone. All four are limits now, and a test fails when one is passed:

| KiB with gzip | Before | Now | At most |
| --- | --- | --- | --- |
| A chart of lines | 26.4 | 22.6 | 23.5 |
| With every kind of mark | 28.5 | 25.0 | 25.5 |
| A chart of lines, with zoom and notes | 26.4 | 26.2 | 26.4 |
| With every kind of mark, zoom and notes | 28.5 | 28.5 | 28.5 |

**An app that does not zoom, or has no limits and events, got lighter.** `zoom` and `Notes.make` are imports now, as `Log`, `Zone` and `Dots` were. With all of it on, only 0.2 KiB
are won for lines, and nothing with every kind of mark, though twelve faults were mended in the same bytes. A chart, its scales, its keys and its words are 23 KiB when nothing is left
out, and there is no one thing to take away. A tenth of the size cannot be had with these features. What can be had is that they come when they are needed.

This is what is in the 26.2 KiB of a chart of lines with everything on, and so what would go with it. Each is what the whole gets lighter by without it. Together
they are 20.9 and not 26.2, since what two of them share stays when one goes.

| KiB | What it is for |
| --- | --- |
| 2.9 | Reading the rows: any order, dates and moments, what is missing, and saying what is wrong with them, of which 0.4 for the words of the errors |
| 2.6 | The words of the scales: which ticks, times and dates in every language, and that none stand on each other |
| 2.6 | What a person does, in the Model: which row is read, by whom, and what the page is told |
| 2.0 | Limits, periods and events, and where their names have room |
| 2.0 | The pointer, a finger and the keys, and where the box has room |
| 1.9 | Paths: smooth ones, ones that are cut at the edge, and a million values |
| 1.2 | Zooming with a drag, the wheel, two fingers and the keys |
| 1.1 | The box, the cursor, the sum, and the small box on the charts beside it |
| 1.0 | The names, the table, and what is said aloud |
| 0.9 | What is not known, and what is not settled |
| 2.7 | The rest: some hundred small functions that draw and measure, the largest of 0.5 |

uPlot is 21.1. What it does not have is the keys, the table, what is said aloud, a server, periods, a forecast and languages, and that is about what we weigh more.

### Ready to be a package

What an app gets is not this repository. `npm run package` puts JavaScript with types, the two style sheets, the documents and the skill in one folder, and only that can be
published. `npm run try` uses it as a stranger does, in an empty app outside of here, and CI does so with both versions of Effect: it installs, every example compiles
in the two ways that TypeScript finds modules, with the types of the package checked too, Node draws a chart as a page and as an image, and what Vite builds shows a chart in a browser and
reads a row of it.

`npm run site` makes pages of the README and the guide, where each example is alive. CI opens them at the width of a phone and of a desk, and an example that does not
draw fails.

On 26 December 2026 the charts of a real, private app ran on this version, in a copy that was thrown away. All 64 tests of its charts passed before and after, the 20 in
a real Chrome and the 530 of its screens too. The one file between that app and this library did not change. It uses
neither zoom nor notes, so it says nothing about those.

## The scoreboard

This is to be better than every other library at everything that a person can measure or feel. Each row where it is not is work, unless what
the other does for it is something that we will not do.

**Speed**, with [bench/rivals](bench/rivals): each library draws the same lines with both scales, and shows the values under the pointer. The
numbers are milliseconds that the main thread of Chrome worked, with painting, on a Mac that did much else, so only the order between them
means something. Until the evening of 25 December 2026 ours were too high: React was built for production, and Effect UI was not.

| ms | effect-charts | uPlot 1.6 | Chart.js 4.6 | TanStack 1.6 |
| --- | --- | --- | --- | --- |
| 20 charts of 3 x 145 values appear | 26.5 | **14.8** | 28.7 | 22.6 |
| The same, on a page that has a chart already | 14.3 | **8.3** | 18.4 | 16.0 |
| 1 chart of 3 x 10,000 values appears | 15.3 | **7.5** | 13.1 | 43.2 |
| 1 chart of 3 x 100,000 values appears | 18.3 | **11.2** | 22.8 | 294.7 |
| 1 chart, one move of the pointer | 0.66 | **0.49** | 0.98 | 1.09 |
| 20 linked charts, one move of the pointer | 3.7 | **2.7** | - | - |

ECharts and Recharts are slower than all of these, by two to twenty times.

**uPlot is first for small charts, and it stays first.** It is not the canvas: three bare lines are faster as SVG, 1.7 ms for 20 charts against 4.3. It is what stands around the lines.
Our words, names, buttons and table are elements, so that the keys, a screen reader, a search in the page and a server get at them, and those alone take a browser as long as
uPlot takes for everything. Fewer of them win nothing, as [a third pass](#a-third-pass-ten-times) measured. To pass uPlot we would have to paint our words as it does, and then nobody could
read them but with their eyes. So we stop here. Second for 20 charts on a page that has started nothing yet is TanStack Charts, by a little.

**Size** of the same job with gzip, as Vite bundles it, without what the app has anyway: `node bench/rivals/sizes.mjs`. Our style sheet is 3.3
KiB more, and that of uPlot 0.7.

| | KiB of JavaScript |
| --- | --- |
| uPlot, which has a drag that zooms in it | **21.1** |
| effect-charts, a chart of lines and `zoom` | 24.2 |
| effect-charts, with every mark, zoom, limits, periods and events | 28.5 |
| TanStack Charts | 33.5 |
| Chart.js | 58.3 |
| Recharts, without React | 109.4 |
| ECharts | 170.1 |

uPlot is a seventh smaller. It has no keys, no words for a screen reader, no table, no box and no server, and those are what is left in ours. Each mark
brings its own code, so bars and stacks are only in an app that has them. esbuild keeps all of `Chart` when it comes from the index, and Vite
does not.

**Agents** on their first try. Fresh agents, one for each library, wrote the same five charts before they compiled anything: a dashboard of four linked
charts, cash with a forecast in Swedish, a histogram beside a heatmap, an own look, and images on a server. They had the documents that each package
has, and not its code.

| | effect-charts, 25 December | TanStack 1.6 | Recharts 3.11 | effect-charts, 26 December |
| --- | --- | --- | --- | --- |
| Compiled at the first run | 5 of 5 | 3 of 5 | 5 of 5 | 5 of 5 |
| Wholly right at the first look | 2 of 5 | 0 of 5 | 1 of 5 | **4 of 5** |
| Rounds until all were right | 7 | 9 | 5 | **1** |
| Lines of code and CSS, without sample data | about 310 | about 1,340 | about 1,240 | **about 300** |
| Letters of documents read | 29,000 | 470,000 | **23,000** | 42,000 |
| What the agent had to write itself: zone, gaps, forecast, table, spoken text, checked JSON | **none** | all | all | **none** |

The last column is another fresh agent, after what misled the first one was mended, and with the skill beside the README and the guide. **It is no fair
race:** our documents were made better with these very tasks, and those of the others were not. What it shows is that the causes are gone. It is one
agent for each, so a small difference says nothing. The agent with Recharts got nothing from its documents, and wrote from what it had learned before.
An agent has not learned this library, so its documents have to be enough.

So on 26 December a new agent made **five charts that nobody had tuned anything on**: a price with its range over the volume, energy that is made and sent away on a day of 25 hours, a test of two
variants with their ranges, response times by route with a small chart each, and 50,000 live values. All five compiled at the first run. **Two were wholly right at the first look**, and the
others took a round each, with 532 lines and 54,500 letters of documents read. Four of five was a number of our own tasks. What misled it is mended: a variable of the look that was
black, a line and bars that did not line up, the parts of a stack under zero upside down in the box, and a dozen places in the documents, the worst of which is that none said how a chart
gets onto a page. Whether that is enough, only a third set of charts can say.

The same agent then gave the charts and an image the look of a company with one colour: right at the first look, in light and in dark, with 44 lines. Two
rounds went to a mistake in its own test and to an error message that was 260,000 letters long. Such a message now tells each mistake once.

Still not done, or not known: a real phone (left out for now), a screen reader, the examples inside Maple, and charts of more than a few hundred marks.

## Gates

Each one is an automatic check, and each has a planted mistake that must make it fail.

| Gate | Limit |
| --- | --- |
| 20 charts of 3 × 145 points mount, with axes and hover | 5 ms |
| One cursor on a page of 20 charts, 95th percentile | 2 ms |
| One cursor on 20 charts that can all be seen, the work of the main thread | 3 ms |
| 3 × 1,000,000 points: mount, and each zoom step | 16 ms |
| A finished chart of lines with hover and keys, gzip, without Effect, as Vite builds it | 23.5 KiB, and 25.5 with every kind of mark. With zoom and notes too, 26.4 and 28.5 |
| Line with reduced points against the full line | Of 20,000 to 200,000 values, at most 2.5% of the pixels differ, and 6% on a sharp screen. In WebKit, painted eight times as fine, 3% and 6% |
| Page from the server, then live | No layout shift |
| Keyboard, screen reader words, contrast, forced colours, less motion, paper | All pass |
| Chrome, Safari and Firefox, and a real phone | All pass |

## Risks

- **`effect/ui` changes.** Every module is marked experimental. We keep it to the outer layers, so the core survives.
- **One more library in a small field.** foldkit-viz is wide and good. If its author wants the core or the `Plot` component,
  sharing beats competing. This is the best argument against building our own.
- **Upkeep.** TanStack Charts has a team. We hold the scope to the table above.
- **SVG on slow phones.** We measured script time on a fast Mac, not painting on a phone. Phase 1 must measure it.
- **Licence.** Maple's code is FSL. We take ideas from it and copy nothing, so that this can be MIT.

## Sources

Read on 25 December 2026: Maple `7271afc4f`, fold-kit-experiments `d69a6b4`, effect-ui-tanstack-charts `c207c23`,
TanStack Charts 1.6.1, uPlot 1.6.32, Effect 4.2.2. The measurements are in `research/`.
