# TypeScript

```sh
npm install @molcrafts/molplot
```

| Import | |
|--------|--|
| `@molcrafts/molplot` | classes, builders, theme, `defineMolplotChart` |
| `@molcrafts/molplot/elements` | registers `<molplot-chart>` |

## Classes

`(container, config)`. Shared: `ready()`, `resize()`, `dispose()`.

| | Config | Click |
|--|--------|-------|
| `LineChart` | `LineChartConfig` | `onPointClick` |
| `ScatterChart` | `ScatterChartConfig` | `onPointClick` |
| `BarChart` | `BarChartConfig` | `onBarClick` |
| `GanttChart` | `GanttChartConfig` | `onTaskClick` |
| `RawChart` | `{ spec }` | — |

`LineChart`: `setSeries`, `appendPoint(s)`, `clear`, `setWindow`, `setAxisRange`. `ScatterChart.setHighlight`. Bar `mode`: `group` / `stack` / `overlay`. Gantt field: `statusGroup`.

## Builders and theme

`lineSpec(config, theme, size?)`, `scatterSpec`, `barSpec`, `ganttSpec`. `VL_SCHEMA`. `getPreset`, `presetNames`, `PRESETS`, `DEFAULT_PRESET`, `resolveTheme`, `vegaConfig`, `CHART_PALETTE`.

### Research figures

Supply `band: {sd}` or `band: {lower, upper}` alongside a line series'
`initialPoints`. Line series and scatter configs take `xerr` and `yerr` as
nonnegative magnitudes or absolute `{lower, upper}` arrays.

```ts
import { annotateSpec, intervalSpec, panelsSpec, RawChart, resolveTheme } from "@molcrafts/molplot";

const dots = intervalSpec({
  categories: ["A", "B"],
  series: [{ id: "sample", values: [2, 4], xerr: [0.2, 0.4] }],
  labels: true,
}, resolveTheme("light"));
const marked = annotateSpec(dots, [
  { type: "rule", axis: "x", at: 0, dash: [5, 3], label: "Baseline" },
  { type: "span", axis: "y", at: "A", end: "A" },
]);
const spec = panelsSpec([
  { spec: dots, title: "Observations" },
  { spec: marked, title: "Reference", ratio: 1.2 },
], { layout: "row", title: "Comparison", subtitle: "Two categories", caption: "Bars show ±1 SD." });
new RawChart(container, { spec });
```

`annotateSpec` also accepts `text` marks with `x`, `y`, `label` and optional
`dx`, `dy`, and `bracket` marks with `x`, `y`, `x2`, `y2`, `label` (numbers or
categories; between categories the label sits at the first end). Another mark
type throws. `xerr`, `yerr` and interval `xerr` also accept `{ sd: [...] }`.
A bar value axis with `type: "log"` or a `range` gets that scale; stacked bars
carry an `order` channel so they stack in series order.
`panelsSpec` supports `row`, `column` and `grid` with `columns`.
The base plot `width` is in pixels. All panels use the first panel's preset.

## Element

`defineMolplotChart()` registers the element. Use `parseSpec` to read its specification. Attributes include `preset`, `theme`, `interactive`, `width`, `aspect`, `spec`, and `mode` (`readonly` by default or `edit`). The chart fills its host. It emits `molplot:ready` and `molplot:error`.

Report plots use publication paper in both themes. The MolCrafts preview header from `@molcrafts/ui/preview` includes view controls and an export action. Export image provides manual and automatic cropping, output dimensions and a choice of PNG, SVG, JPEG or WebP. PNG and JPEG support export DPI. The MolPlot workbench downloads Matplotlib figures in the formats supplied by its Python backend, including PDF.
