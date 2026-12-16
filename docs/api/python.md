# Python — `molcrafts-molplot`

```sh
pip install molcrafts-molplot
pip install "molcrafts-molplot[convert]"
```

Import: `molplot`. Names: `molplot.__all__`.

## Style

| Symbol | Role |
|--------|------|
| `use(name="molplot", mode="light")` | persistent scienceplots base + token overlay |
| `style(name, mode)` | context manager; restores `rcParams` on exit |
| `available()` | preset names (`molplot`, `molplot-paper`) |
| `register()` | register generated `.mplstyle` files (called on import) |
| `science_base(name)` | scienceplots style names under a preset |

`plt.style.use("molplot")` uses the overlay only. `molplot.use()` also layers
`sciencePlotsBase`.

## Preset / tokens

`get_preset(name)`, `resolve(name, mode)`, `rc_params(name, mode)`,
`vega_config(name, mode)`, `PRESET_NAMES`, `DEFAULT_PRESET`.

`mode` is `"light"` or `"dark"`.

## Palette

`palette(name)`, `cycle(name)` (alias of `palette`), `color(i, name)`,
`default_color(name)`, `sequential(name)`, `diverging(name)`.

`palette()[0]` is `#0c5da5`. Sequential / diverging names (`viridis`, `RdBu`)
are valid for both matplotlib and Vega-Lite.

## Spec builders

`line_spec`, `scatter_spec`, `bar_spec`, `gantt_spec`, `VL_SCHEMA`.

`line_spec` series items are `{id, label?, color?, x, y, width?, opacity?, mode?}`.
`bar_spec(categories, series, *, mode_="group", ...)` — grouping is `mode_`
because `mode` is light/dark. `gantt_spec` tasks use `status` (not the
TypeScript `statusGroup`).

### Research figures

`line_spec` accepts a per-series `band={"sd": [...]}` or
`band={"lower": [...], "upper": [...]}`. Each line series and the
`scatter_spec` keyword arguments accept `xerr` and `yerr`. Pass nonnegative
magnitudes or a dictionary of absolute `lower` and `upper` endpoints.

| Builder | Arguments |
|---|---|
| `interval_spec(categories, series, labels=True)` | Each series has `id`, `values`, optional `xerr`, `label` and `color`. Groups share a category and have separate vertical positions. |
| `annotate_spec(spec, marks)` | A list of marks in data coordinates. A `rule` takes `axis`, `at` and optional `label`, `width` and `dash`. A `span` takes `axis`, `at`, `end` and optional `opacity`. A `text` takes `x`, `y`, `label` and optional `dx`, `dy`. A `bracket` also takes `x2` and `y2`. Each mark accepts `color`. |
| `panels_spec(panels, layout="row", columns=2, width=320)` | Each panel has `spec`, `title` and optional width `ratio`. The layout can be `row`, `column` or `grid`. Set `title`, `subtitle` and `caption` on the figure. Use the same preset across panels. |

Run `molplot serve examples/figures/locality.py` from the repository root.
Use `python examples/figures/locality.py --spec` to print the portable spec. The example
uses the full values once per pair and frame, since they repeat at every cutoff.
Install Noto Sans CJK SC or Droid Sans Fallback for Chinese labels.

## Render

`render(spec, preset=..., mode=..., ax=...)` → `(figure, axes)`.

One-call wrappers forward kwargs to the spec builder then `render`:

- `line(series, *, preset, mode, ax, **kwargs)`
- `scatter(x, y, *, preset, mode, ax, **kwargs)`
- `bar(categories, series, *, preset, mode, ax, **kwargs)`
- `gantt(tasks, status_colors, *, preset, mode, ax, **kwargs)`

## Exact web-parity export

Requires `vl-convert-python` (`[convert]` extra):

- `to_png(spec, path=None, *, scale=2.0) -> bytes`
- `to_svg(spec, path=None) -> str`

`render()` is matplotlib. `to_png` / `to_svg` are Vega.

CLI: `molplot serve script.py` — [workbench](../getting-started/workbench.md).
