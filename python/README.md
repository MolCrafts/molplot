# molcrafts-molplot

[![PyPI](https://img.shields.io/pypi/v/molcrafts-molplot?label=PyPI)](https://pypi.org/project/molcrafts-molplot/)
[![License](https://img.shields.io/badge/license-BSD--3--Clause-blue)](https://github.com/MolCrafts/molplot/blob/master/python/LICENSE)

`molcrafts-molplot` is the Python package of
[MolPlot](https://github.com/MolCrafts/molplot#readme), imported as `molplot`.
It contains the print renderer, which draws a Vega-Lite specification with
Matplotlib on top of SciencePlots, the Python spec builders, the MolPlot preset
as Matplotlib style, and the `molplot` command, which serves the figure
workbench.

The npm package `@molcrafts/molplot` is the other renderer of MolPlot and
draws the same specifications in the browser with Vega. The spec builders of
the two packages emit the same Vega-Lite shapes and both renderers read one
preset, so a specification built here is drawn unchanged on a web page, and a
Matplotlib figure carries the palette and type scale of the web chart. The
[MolPlot README](https://github.com/MolCrafts/molplot#readme) describes the
project, the web package and how the repository is built.

## Installing molcrafts-molplot

```bash
pip install molcrafts-molplot
```

Python 3.10 or later is required, with Matplotlib ≥ 3.6 and SciencePlots ≥ 2.1.
Drawing a specification with the Vega engine instead of Matplotlib, through
`to_png` and `to_svg`, needs the optional extra:

```bash
pip install "molcrafts-molplot[convert]"
```

## Example

`import molplot as plt` works as `matplotlib.pyplot`. The presets are matplotlib
styles (`molplot`, `molplot-paper`, and `-dark` variants), and
`subplots` / `figure` / `subplot_mosaic` default to journal sizes. Each one-call
chart in `molplot.charts` returns the Matplotlib figure and axes. A specification can also be built on its own, drawn
with `render`, and serialized for the web renderer:

```python
import json

import numpy as np
import molplot

molplot.style.use("molplot-paper")

steps = np.arange(0, 1000, 10)
fig, ax = molplot.charts.line(
    [
        {"id": "E_total", "x": steps, "y": -120 + 0.01 * steps},
        {"id": "E_kin", "x": steps, "y": 40 + 5 * np.sin(steps / 80)},
    ],
    x_label="step",
    y_label="energy (kcal/mol)",
    show_legend=True,
    preset="molplot-paper",
)
fig.savefig("energy.pdf")

rng = np.random.default_rng(0)
pc1, pc2 = rng.normal(size=(2, 50))
spec = molplot.scatter_spec(
    pc1, pc2, color=np.hypot(pc1, pc2), colorscale="viridis"
)
fig, ax = molplot.render(spec)
payload = json.dumps(spec)
```

An existing Matplotlib script is opened in the workbench for inspection,
editing and export:

```bash
molplot serve script.py
```

## Capabilities

- Style
  - `use` and the context manager `style`: a preset layered on the SciencePlots
    base it names, in light or dark mode
  - Presets `molplot` and `molplot-paper`, also registered as `.mplstyle`
    files for `matplotlib.pyplot.style.use`
  - Preset access: `get_preset`, `resolve`, `rc_params`, `available`,
    `science_base`
  - Palette: `palette`, `cycle`, `color`, `default_color`, `sequential`,
    `diverging`
- Specifications
  - Builders: `line_spec`, `scatter_spec`, `bar_spec`, `gantt_spec`
  - `vega_config`: the preset as a Vega-Lite `config`
- Matplotlib renderer
  - `render`: Vega-Lite marks line, point, circle, square, bar, rule and text;
    linear and logarithmic scales; layered specifications
  - One-call charts: `line`, `scatter`, `bar`, `gantt`
  - Export through the Vega engine: `to_png`, `to_svg`
- Figures
  - Journal-sized figures with the `matplotlib.pyplot` signatures: `figure`,
    `subplots`, `subplot_mosaic`, `figsize`, `SINGLE_COLUMN`, `DOUBLE_COLUMN`,
    `DPI`
  - `overlaps`: a check for labels that overlap data or each other
- Workbench
  - `molplot serve`: Python scripts and saved `.molplot.json` documents as
    live figures in one browser workbench
  - Options: `--host`, `--port`, `--readonly`, `--no-open`
  - Export of the edited figure as PDF, SVG or PNG

## Documentation

- [MolPlot README](https://github.com/MolCrafts/molplot#readme): the project,
  both packages and the build from source
- [Python guide](https://docs.molcrafts.org/molplot/getting-started/python/)
  and [workbench guide](https://docs.molcrafts.org/molplot/getting-started/workbench/)
  in the manual
- [Python API](https://docs.molcrafts.org/molplot/api/python/): style, preset,
  palette, builders and renderer
- [Issue tracker](https://github.com/MolCrafts/molplot/issues)

## License

This package is distributed under the
[BSD 3-Clause License](https://github.com/MolCrafts/molplot/blob/master/python/LICENSE).
