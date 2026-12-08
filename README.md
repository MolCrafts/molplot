# MolPlot

[![CI](https://img.shields.io/github/actions/workflow/status/MolCrafts/molplot/test.yml?label=CI)](https://github.com/MolCrafts/molplot/actions/workflows/test.yml)
[![npm](https://img.shields.io/npm/v/@molcrafts/molplot?label=npm)](https://www.npmjs.com/package/@molcrafts/molplot)
[![PyPI](https://img.shields.io/pypi/v/molcrafts-molplot?label=PyPI)](https://pypi.org/project/molcrafts-molplot/)
[![License](https://img.shields.io/badge/license-BSD--3--Clause-blue)](LICENSE)

MolPlot is a charting library for scientific figures. A chart is described once
as a Vega-Lite specification and drawn by either of two renderers: Vega in the
browser, or Matplotlib on top of SciencePlots for print. The web renderer is
written in TypeScript and published as the npm package `@molcrafts/molplot`;
the print renderer is written in Python and published as `molcrafts-molplot`.
MolPlot is used as a set of chart classes, as the custom element
`<molplot-chart>`, as a Python package, and through `molplot serve`, a browser
workbench that edits live Matplotlib figures.

A chart in a dashboard and the same chart in a paper should be the same
drawing. In practice they are two: the web stack picks one palette and type
scale, Matplotlib another, and the figure is restyled by hand before
submission. MolPlot is built to make them one. The Vega-Lite specification is
the single description of a chart, and one preset holds the palette, type
scale, grid and the light and dark variants; the preset is compiled to a
Vega-Lite `config` for the web and to Matplotlib `rcParams` for print, so both
renderers read the same tokens. Editing follows the same rule: a figure is
reflected into a renderer-neutral scene of nodes and properties, and an edit is
a command applied to that scene, whether the figure behind it is a Vega view or
a Matplotlib figure.

MolPlot is at version 0.1 and its interfaces may change between releases.

## Installing MolPlot

| Interface | Package | Install |
| --- | --- | --- |
| Web, TypeScript | npm `@molcrafts/molplot` | `npm install @molcrafts/molplot` |
| Python ≥ 3.10 | PyPI `molcrafts-molplot` | `pip install molcrafts-molplot` |

The npm package is an ES module. Vega, Vega-Lite and vega-embed are
dependencies of it and are loaded on the first draw. Importing
`@molcrafts/molplot/elements` registers the `<molplot-chart>` element.

The Python package requires Matplotlib ≥ 3.6 and SciencePlots ≥ 2.1 and
installs the `molplot` command. Rendering a specification with the Vega engine
from Python, instead of Matplotlib, needs the optional extra
`pip install "molcrafts-molplot[convert]"`.

See [Getting started](https://docs.molcrafts.org/molplot/getting-started/) in
the manual for both interfaces.

## Building from source

Node.js 22 with npm and Python 3.10 or later are required. `npm install` also
installs the repository's Git hooks, so `pre-commit` must be on the `PATH`.

```bash
git clone https://github.com/MolCrafts/molplot.git
cd molplot
npm install
pip install -e './python[dev]'
npm run build:all
npm run typecheck
npm test
```

`npm test` runs the TypeScript suites of `core` and `page` and the Python
suite; `npm run lint` runs Biome. The preset artifacts and the editor types are
generated from `presets/*.json` and `schema/editor/model.json` by
`npm run build:presets` and `npm run build:schema`; the generated files are
committed, and CI fails if they differ from their sources. `npm run dev` serves
the workbench on port 3001 and `npm run example:web` a playground for the
custom element on port 3000.

## Example

In the browser a chart is an object bound to a container element. A line chart
is created with one series, receives a streamed point, and reports clicks:

```typescript
import { LineChart } from "@molcrafts/molplot";

const chart = new LineChart(container, {
  preset: "molplot",
  theme: "auto",
  xAxis: { label: "step" },
  yAxis: { label: "energy (kcal/mol)" },
  series: [{ id: "e", label: "Energy", initialPoints: [{ x: 0, y: 1 }] }],
});
await chart.ready();
await chart.appendPoint("e", { x: 1, y: 2 });
chart.onPointClick((event) => console.log(event.seriesId, event.index));
```

In Python the specification is built first and then rendered. The dictionary
returned by `line_spec` is plain Vega-Lite JSON and can be sent to the browser
unchanged; `render` draws it with Matplotlib and returns the figure and axes:

```python
import numpy as np
import molplot

molplot.use("molplot-paper")

t = np.linspace(0, 60, 200)
spec = molplot.line_spec(
    [
        {"id": "A", "x": t, "y": 1 - np.exp(-t / 8)},
        {"id": "B", "x": t, "y": 1 - np.exp(-t / 24)},
    ],
    x_label="time (min)",
    y_label="conversion",
    show_legend=True,
    preset="molplot-paper",
)
fig, ax = molplot.render(spec, preset="molplot-paper")
fig.savefig("kinetics.pdf")
```

An existing Matplotlib script is opened in the workbench without changes:

```bash
molplot serve examples/figures/kinetics.py
```

## Capabilities

- Chart construction
  - Chart types: line, scatter, bar (grouped, stacked, overlaid), Gantt
  - Vega-Lite spec builders with the same output in both languages: `lineSpec`,
    `scatterSpec`, `barSpec`, `ganttSpec` in TypeScript; `line_spec`,
    `scatter_spec`, `bar_spec`, `gantt_spec` in Python
  - Arbitrary Vega-Lite specifications through `RawChart` and `render`
- Web renderer
  - Chart classes: `LineChart`, `ScatterChart`, `BarChart`, `GanttChart`,
    `RawChart`
  - Streaming updates to line series, with a sliding window
  - Pan, per-axis zoom, and click events on points, bars and tasks
  - Light and dark themes that follow the host page
  - Image export from a chart object: PNG, SVG
  - Custom element `<molplot-chart>`: reset, zoom, fullscreen, data table,
    and an export dialog for PNG, SVG, JPEG and WebP
- Matplotlib renderer
  - Vega-Lite marks: line, point, circle, square, bar, rule, text
  - Linear and logarithmic scales; layered specifications
  - One-call charts: `line`, `scatter`, `bar`, `gantt`
  - Journal-sized figures: `figure`, `subplots`, `subplot_mosaic`,
    `SINGLE_COLUMN`, `DOUBLE_COLUMN`
  - Layout check for overlapping labels and data: `overlaps`
  - Export through the Vega engine: `to_png`, `to_svg`
- Presets and style
  - Presets: `molplot` for screens, `molplot-paper` for a single journal
    column; each in a light and a dark variant
  - Compiled to a Vega-Lite `config`, to Matplotlib `rcParams` and to
    `.mplstyle` files registered with Matplotlib
  - Style application: `use`, `style`, layered on the SciencePlots base named
    by the preset
  - Palettes: categorical cycle, sequential and diverging schemes
- Figure workbench
  - `molplot serve`: one server holding any number of figures from Python
    scripts and saved `.molplot.json` documents
  - Editing of line, marker, fill, text, typography, axis and geometry
    properties, with undo and redo
  - Restyling of a live figure from MolPlot presets, SciencePlots or seaborn
    styles, or Matplotlib rc groups
  - Engines: `MatplotlibEngine` in Python, `VegaEngine` in TypeScript
  - Export: PDF, SVG and PNG from Matplotlib figures; SVG from Vega figures
  - Read-only serving (`--readonly`) and a selection interface for scripts,
    `window.molplot`

## Documentation

- [The manual](https://docs.molcrafts.org/molplot/) opens with a gallery of
  live charts.
- [Getting started](https://docs.molcrafts.org/molplot/getting-started/):
  the [preset](https://docs.molcrafts.org/molplot/getting-started/preset/),
  the [web](https://docs.molcrafts.org/molplot/getting-started/web/) and
  [Python](https://docs.molcrafts.org/molplot/getting-started/python/)
  interfaces, charts in
  [Markdown](https://docs.molcrafts.org/molplot/getting-started/markdown/)
  and the
  [workbench](https://docs.molcrafts.org/molplot/getting-started/workbench/)
- [Gallery](https://docs.molcrafts.org/molplot/getting-started/gallery/):
  lines, scatter plots, bars, statistics, images and fields
- [API reference](https://docs.molcrafts.org/molplot/api/) for TypeScript and
  Python
- [Issue tracker](https://github.com/MolCrafts/molplot/issues)

## Directory organization

- [`core`](core): The npm package `@molcrafts/molplot`: chart classes, spec
  builders, theme, the custom element and `VegaEngine`
- [`python`](python): The Python package `molcrafts-molplot`: style, spec
  builders, the Vega-Lite to Matplotlib renderer, `MatplotlibEngine` and the
  workbench server
- [`page`](page): The figure workbench, a React application served by
  `molplot serve`
- [`presets`](presets): The preset tokens and their JSON schema, the source of
  every generated style file
- [`schema`](schema): The editor contract: scene, node, component and command
  types
- [`scripts`](scripts): Generators for the preset and schema artifacts and for
  the documentation assets
- [`examples`](examples): A web playground and Matplotlib scripts for the
  workbench
- [`tests`](tests): Editor fixtures shared by the TypeScript and Python suites
- [`docs`](docs): Sources of the manual

Both packages are released together under one version number.

## Contributing

Changes are submitted as pull requests against the `dev` branch of
<https://github.com/MolCrafts/molplot>. The required check is the `test`
workflow, which runs the drift guards for generated files, Biome, the type
check, the test suites and a strict build of the manual.

## License

MolPlot is distributed under the [BSD 3-Clause License](LICENSE).
