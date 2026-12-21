# Python — `molcrafts-molplot`

```sh
pip install molcrafts-molplot
pip install "molcrafts-molplot[convert]"
```

Import: `molplot`. Names: `molplot.__all__`, then every `matplotlib.pyplot`
name.

## pyplot

`import molplot as plt` is `matplotlib.pyplot`. A name molplot does not define
is pyplot's, then matplotlib's (`plt.rcParams`, `plt.style`, `plt.colors`).
`use(backend)` is `matplotlib.use`. Three names keep pyplot's arguments and
return values with journal defaults; an explicit `figsize` or `dpi` wins:

| Symbol | Default |
|--------|---------|
| `subplots(nrows, ncols, **kw)` | one column (3.3 in) up to two panel columns, else the page (7 in); square panels; 300 dpi |
| `figure(num, figsize, dpi, **kw)` | one column, square, 300 dpi |
| `subplot_mosaic(mosaic, **kw)` | sized from the mosaic grid, as `subplots` |

## Style

Importing molplot registers each preset as a matplotlib style: `molplot`,
`molplot-paper`, `molplot-dark`, `molplot-paper-dark`. Each is the scienceplots
base the preset names, then the token overlay.

| Symbol | Role |
|--------|------|
| `style.use(name)` / `style.context(name)` | matplotlib's; apply a preset |
| `style_name(name, mode)` | style name of a preset in a mode |
| `preset_rc(name, mode)` | the whole preset as one rc dict |
| `preset_context(name, mode)` | `style.context` for a preset name and mode |
| `available()` | preset names (`molplot`, `molplot-paper`) |
| `register()` | register the styles (called on import) |
| `science_base(name)` | scienceplots style names under a preset |

`molplot.use("molplot-paper")`, the older call, still applies the style with a
DeprecationWarning.

## Preset / tokens

`get_preset(name)`, `resolve(name, mode)`, `vega_config(name, mode)`,
`PRESET_NAMES`, `DEFAULT_PRESET`. `molplot.preset.rc_params(name, mode)` is the
token overlay alone (`molplot.rc_params` is matplotlib's).

`mode` is `"light"` or `"dark"`.

## Palette

`palette(name)`, `cycle(name)` (alias of `palette`), `color(i, name)`,
`default_color(name)`, `sequential(name)`, `diverging(name)`.

`palette()[0]` is `#0c5da5`. Sequential / diverging names (`viridis`, `RdBu`)
are valid for both matplotlib and Vega-Lite.

## Spec builders

`line_spec`, `scatter_spec`, `bar_spec`, `gantt_spec`, `VL_SCHEMA`.

`line_spec` series items are `{id, label?, color?, x, y, width?, opacity?, mode?}`;
`x` and `y` must have the same length.
`bar_spec(categories, series, *, mode_="group", ...)` — grouping is `mode_`
because `mode` is light/dark. A bar series is `{id, label?, color?, type?,
values, text?, customdata?}`: `values` follow `categories` and may stop early,
and `type="line"` draws a line over the bars (the running total in stack mode).
`gantt_spec` tasks use `status` (not the TypeScript `statusGroup`); `start` and
`end` take epoch milliseconds, ISO strings, `datetime` (naive is UTC), `date`
or `numpy.datetime64`.

Axis keywords mirror the TypeScript `AxisConfig`, per axis (`x_…`, `y_…`):

| Python | TypeScript | Spec |
|---|---|---|
| `x_label` | `label` | `axis.title` |
| `x_log` | `type: "log"` | `scale.type` |
| `x_domain` | `range` | `scale.domain` |
| `x_format` | `tickformat` | `axis.format` (d3-format, or d3-time-format on a time axis) |
| `x_ticks` | `nticks` | `axis.tickCount` |
| `x_zero` | `rangemode: "tozero"` | `scale.zero` |

`line_spec`, `scatter_spec` and `bar_spec` take all of them; `interval_spec`
the x ones and `y_label`/`y_format`/`y_ticks`; `gantt_spec` `x_label`,
`x_format` and `x_ticks`. A bar value axis gets a scale only when it is log or
has a domain. `vega_config(name, mode, font_scale=1)` scales type and spacing
like the TypeScript `vegaConfig(theme, fontScale)`.

`tests/fixtures/specs.json` holds the specs both languages must build for the
same input; `core/tests/spec-parity.test.ts` and
`python/tests/test_spec_parity.py` check each side against it.

### Research figures

`line_spec` accepts a per-series `band={"sd": [...]}` or
`band={"lower": [...], "upper": [...]}`. Each line series and the
`scatter_spec` keyword arguments accept `xerr` and `yerr`. Pass nonnegative
magnitudes, `{"sd": [...]}`, or a dictionary of absolute `lower` and `upper`
endpoints.

| Builder | Arguments |
|---|---|
| `interval_spec(categories, series, labels=True)` | Each series has `id`, `values`, optional `xerr`, `label` and `color`. Groups share a category and have separate vertical positions. |
| `annotate_spec(spec, marks)` | A list of marks in data coordinates. A `rule` takes `axis`, `at` and optional `label`, `width` and `dash`. A `span` takes `axis`, `at`, `end` and optional `opacity`. A `text` takes `x`, `y`, `label` and optional `dx`, `dy`. A `bracket` also takes `x2` and `y2`; between categories its label sits at the first end. Each mark accepts `color`. Another `type` raises. |
| `panels_spec(panels, layout="row", columns=2, width=320)` | Each panel has `spec`, `title` and optional width `ratio`. The layout can be `row`, `column` or `grid`. Set `title`, `subtitle` and `caption` on the figure. Use the same preset across panels. |

Run `molplot serve examples/figures/locality.py` from the repository root.
Use `python examples/figures/locality.py --spec` to print the portable spec. The example
uses the full values once per pair and frame, since they repeat at every cutoff.
Install Noto Sans CJK SC or Droid Sans Fallback for Chinese labels.

## Render

`render(spec, preset=..., mode=..., ax=...)` → `(figure, axes)`. Without
`preset` and `mode` it uses the ones the spec was built with, read from its
`config`. It draws as Vega-Lite does: categories and task rows from the top,
stacks growing both ways from zero in series order, nice and zero-based value
axes, d3 axis and text formats, local-time date ticks, points at opacity 0.7,
Vega colour schemes as matplotlib colormaps, and the legend outside the plot in
domain order with circle symbols. A figure it creates uses the constrained
layout, so a later `savefig` keeps the legend and titles, and has a
transparent background like the web chart.

One-call wrappers in `molplot.charts` forward kwargs to the spec builder then
`render` (`molplot.scatter` and `molplot.bar` are pyplot's):

- `charts.line(series, *, preset, mode, ax, **kwargs)`
- `charts.scatter(x, y, *, preset, mode, ax, **kwargs)`
- `charts.bar(categories, series, *, preset, mode, ax, **kwargs)`
- `charts.gantt(tasks, status_colors, *, preset, mode, ax, **kwargs)`

## Exact web-parity export

Requires `vl-convert-python` (`[convert]` extra):

- `to_png(spec, path=None, *, scale=2.0) -> bytes`
- `to_svg(spec, path=None) -> str`

`render()` is matplotlib. `to_png` / `to_svg` are Vega.

CLI: `molplot serve script.py` — [workbench](../getting-started/workbench.md).
