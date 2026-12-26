---
name: effect-charts
description: Draw charts in an effect/ui app, or as SVG images on a server, with effect-charts. Use for lines, areas, bars, histograms, heatmaps, pies, rankings, linked dashboards, live data, forecasts, limits, incidents and charts that a language model describes as JSON.
---

# Charts with effect-charts

Read [the guide](../../docs/guide.md) for the part that you need. This page says which part that is, and what others got wrong.

## Which piece

| You need | Use |
| --- | --- |
| A finished chart: names, scales, a box, keys, a table | `Figure(h, { props: { chart, label } })`, with `effect-charts/charts.css` on the page |
| Charts that are read and zoomed together | `PlotGroup` around them. It has the zoom, so give it `zoom` there and not on each |
| A chart that a person can zoom | `import { zoom } from "effect-charts"`, then `props: { chart, label, zoom }`. It is a value and not `true` |
| Limits, incidents and releases | `notes: Notes.make({ rules, periods, events })` in `Chart.make` |
| Other colours, sizes, or words in the box | `Theme.make({ colors: ["#5b21b6"] })`, the `--chart-` variables, and `tooltip`: see [the look](../../docs/guide.md#the-look) |
| Another legend, scale, grid, cursor, box or table, or something of your own over the marks | A prop of the `Figure`: `false` or a function. See [every part](../../docs/guide.md#every-part-is-yours) |
| A thinner ring, other bars in a ranking, other colours of a heatmap, or parts of your own in them | Props and options of the same kind: see [the other kinds](../../docs/guide.md#the-other-kinds-are-yours-too) |
| A colour for each row, points, values as words, a fade | `color: (row) => …` and `paint: [Paint.labels()]` on the mark |
| A chart put together in another way | `Plot` with the pieces in `Draw`, and `effect-charts/layout.css` for `Draw.beside` and `Draw.centred` |
| Values by row and column | `Grid.make`, then `Heatmap` |
| Named amounts | `Shares.make`, then `Ranking`. A `Pie` is for a few parts of one whole |
| How often values come | `Bins.of`, then bars |
| An image, or a server with no browser | `Svg.chart`, `Svg.heatmap`, `Svg.pie`, `Svg.ranking` |
| A chart from JSON that you do not trust | `Spec.decode`. Its error says where and what, each mistake once, so give the whole message back to the model |

## The shape of it

```ts
// In the place where the rows come, such as the result of a query. Not in a view.
Chart.make(rows, {
  x: Chart.time((row) => row.at, { every: "month" }),
  y: { format: Format.money("sv-SE", "SEK") },
  marks: [Chart.line({ name: "Cash", y: (row) => row.cash, estimate: { name: "Forecast", when: (row) => row.isForecast } })],
  notes: Notes.make({ rules: [{ name: "Least", y: 100_000, color: "critical" }] })
})
```

As a prop, a chart has the schema `Chart.ChartSchema`, a grid `Grid.GridSchema`, and shares `Shares.SharesSchema`.

## What to decide

- **A value that nobody knows is `null`**, and never 0. `undefined` is a mark that has nothing to do with the row.
- **Rows that did not come** are only seen with `every`. With `until`, also the ones after the last.
- **What is not settled** is an `estimate` of the same mark, and no second line.
- **What the others are compared with**, such as a budget, is `Chart.line({ dash: true })`.
- **Dates and moments:** `new Date("2026-12-01")` is a date, the same in every zone. For moments, give a `zone`, the same for all charts of a
  group. What a chart tells is a moment.
- **A goal** is a limit in `Notes`, and no mark. It is dashed by itself, and takes no colour from the marks.
- **Colours:** leave them out, give two marks the same one with `color: "var(--chart-1)"`, or say `"critical"`, `"warning"` or `"good"` for what means that. The rest then keep clear of those.
- **A limit** is always on the scale. It needs no `include`.

## What others got wrong

- `Chart.make` in a view makes a new chart for each render, and everything is drawn again.
- `Format.percent` takes a part of one: 0.25 is 25%. `Format.duration` takes milliseconds, and `Format.bytes` counts in 1,024.
- Do not write colours into marks to have a brand. Set the theme once, and all charts, images and the dark have it. `Theme.check(theme)` says
  what cannot be seen, and the colour to use `instead`. Put `expect(Theme.check(theme)).toEqual([])` in a test.
- A page that is dark by a class, as with Tailwind, needs `.dark { color-scheme: dark }`, or its charts stay light.
- A part such as `tooltip` or `over` is written once, outside of a view. A new function for each render draws it again.
- Do not take `Plot` only to change one part. The `Figure` takes it as a prop.
- `Format.short` is short in the box and the table too. Without a format, numbers are in full there, and short on a scale from 10,000 on.
- The value of a limit is added to its name: `{ name: "Limit", y: 0.01 }` says "Limit 1%".
- Bins that are far apart have names from `Bins.text(bin, format)`: "100–200ms", and not "< 200ms", which says that all under it are there.
- Another range that a person picks needs another `key` on the group, or the zoom of the old one stays.
- In a stack of areas, a part of one percent looks like a line over all of it. Use bars.
- `Pressed` comes with the second tap of a finger, since the first one reads.
- With `edges` of your own in `Bins.of`, divide each count by the width of its bin.
- In a language of your own, give all of the `words`, also `first`, `last`, `lowest` and `highest`.

## Before you say that it is done

Look at a picture of it, at 390 pixels wide too, in light and in dark. Then try a row with `null`, no rows at all, and the keys: Tab, arrows,
Escape. `HtmlPlay` tests all of that without a browser: the plot is `HtmlLocator.role("slider", { name: label })`, and what it says is its
`aria-valuetext`.
