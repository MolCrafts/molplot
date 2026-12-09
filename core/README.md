# @molcrafts/molplot

[![npm](https://img.shields.io/npm/v/@molcrafts/molplot?label=npm)](https://www.npmjs.com/package/@molcrafts/molplot)
[![License](https://img.shields.io/badge/license-BSD--3--Clause-blue)](https://github.com/MolCrafts/molplot/blob/master/core/LICENSE)

`@molcrafts/molplot` is the web renderer of
[MolPlot](https://github.com/MolCrafts/molplot#readme). It contains the chart
classes, the Vega-Lite spec builders, the theme that carries the MolPlot preset
into Vega, the custom element `<molplot-chart>` and the Vega engine of the
figure editor. The package is written in TypeScript; its chart classes are
imperative and independent of any user-interface framework.

Every chart in this package builds a Vega-Lite specification and draws it with
vega-embed on a canvas. The Python package `molcrafts-molplot`, the other
renderer of MolPlot, builds specifications of the same shape and draws them
with Matplotlib, and both read one preset, so a chart made here and a figure
made there share a description and a style. The
[MolPlot README](https://github.com/MolCrafts/molplot#readme) describes the
project, the Python package, the workbench and how the repository is built.

## Installing @molcrafts/molplot

```bash
npm install @molcrafts/molplot
```

The package is an ES module with TypeScript declarations. Vega, Vega-Lite and
vega-embed are dependencies of it and are imported on the first draw, so a
consumer that never draws a chart does not load them.

## Example

A chart is constructed on a container element and resolves `ready()` after its
first render. A scatter plot coloured by a numeric column reports clicks with
the index of the point and is exported as SVG markup:

```typescript
import { ScatterChart } from "@molcrafts/molplot";

const chart = new ScatterChart(container, {
  points: [
    { x: -2.1, y: 1.3, customdata: "frame 0" },
    { x: 0.1, y: -0.5, customdata: "frame 1" },
  ],
  xAxis: { label: "PC1" },
  yAxis: { label: "PC2" },
  marker: { color: [1.1, 2.8], colorscale: "viridis", showscale: true },
  preset: "molplot",
  theme: "auto",
});
await chart.ready();

chart.onPointClick((event) => chart.setHighlight(event.index));
const svg = await chart.exportImage("svg");
```

Without a bundler-side object, the same renderer is a custom element whose
content is a Vega-Lite specification:

```html
<script type="module">
  import "@molcrafts/molplot/elements";
</script>

<molplot-chart preset="molplot" theme="auto">
  <script type="application/json">
    {
      "mark": "line",
      "data": { "values": [{ "x": 0, "y": 1 }, { "x": 1, "y": 2 }] },
      "encoding": {
        "x": { "field": "x", "type": "quantitative" },
        "y": { "field": "y", "type": "quantitative" }
      }
    }
  </script>
</molplot-chart>
```

## Capabilities

- Chart classes
  - `LineChart`: streaming with `appendPoint`, `appendPoints`, `setSeries`,
    `clear`, `setWindow` and `setAxisRange`
  - `ScatterChart`: per-point colour through a named colour scheme,
    `setHighlight`
  - `BarChart`: grouped, stacked or overlaid series
  - `GanttChart`: tasks coloured by status
  - `RawChart`: any Vega-Lite specification
  - Common interface: `ready`, `resize`, `dispose`, `exportImage`, and the
    click handlers `onPointClick`, `onBarClick` and `onTaskClick`
- Specification builders
  - `lineSpec`, `scatterSpec`, `barSpec`, `ganttSpec`: pure functions that
    return Vega-Lite JSON, mirrored by `line_spec`, `scatter_spec`, `bar_spec`
    and `gantt_spec` in the Python package
- Rendering
  - Canvas rendering through vega-embed
  - Pan and per-axis zoom
  - Image export from a chart: PNG data URL or SVG markup
- Preset and theme
  - Presets `molplot` and `molplot-paper`: `getPreset`, `presetNames`,
    `PRESETS`, `DEFAULT_PRESET`
  - `resolveTheme` and `vegaConfig`: the preset as a Vega-Lite `config`
  - Light, dark and `auto` modes; `auto` follows the `dark` class of the
    document element
  - Palette constants: `CHART_PALETTE`, `CHART_DEFAULT_COLOR`
- Custom element
  - `<molplot-chart>`, registered by `@molcrafts/molplot/elements` or by
    `defineMolplotChart`
  - Attributes: `spec`, `preset`, `theme`, `interactive`, `width`, `aspect`,
    `label`, `mode`
  - Header with reset, zoom, fullscreen, a data table and an export dialog
    for PNG, SVG, JPEG and WebP
  - `mode="edit"` opens the figure in the MolPlot workbench

## Documentation

- [MolPlot README](https://github.com/MolCrafts/molplot#readme): the project,
  both packages and the build from source
- [Web guide](https://docs.molcrafts.org/molplot/getting-started/web/) in the
  manual
- [TypeScript API](https://docs.molcrafts.org/molplot/api/typescript/):
  classes, builders, theme and the element
- [Issue tracker](https://github.com/MolCrafts/molplot/issues)

## License

This package is distributed under the
[BSD 3-Clause License](https://github.com/MolCrafts/molplot/blob/master/core/LICENSE).
