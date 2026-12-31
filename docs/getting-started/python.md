# Python

You already have matplotlib. What is missing is a look that matches the web
pane, and a way to hand the same chart to the browser without redrawing it.

```sh
pip install molcrafts-molplot
```

`import molplot as plt` is `matplotlib.pyplot`: a pyplot script runs unchanged
with that one import. Each preset is a matplotlib style that layers the
scienceplots base it names under the shared palette and type, and `subplots`,
`figure` and `subplot_mosaic` default to journal sizes (one column, square
panels, 300 dpi):

```python
import molplot as plt

plt.style.use("molplot-paper")
fig, ax = plt.subplots()
ax.errorbar(x, y, yerr=sd, capsize=2, label="GAFF")
ax.legend()
plt.savefig("rho.pdf")
```

When the chart should also run on the web, describe it once and draw it with
one call:

```python
import molplot

fig, ax = molplot.charts.line(
    [{"id": "A", "x": t, "y": conv}],
    x_label="x",
    y_label="y",
    show_legend=True,
)
```

`molplot-paper` is the journal variant, and `-dark` names the dark mode of
either. `with plt.style.context(...)` applies a look only inside the block.

Scatter, bar, and Gantt are the same shape of call. When you want a description
you can ship to the browser, build it first and then render:

```python
spec = molplot.scatter_spec(pc1, pc2, color=cluster, colorscale="viridis")
fig, ax = molplot.render(spec)
```

Exact web pixels (optional): `pip install "molcrafts-molplot[convert]"`, then
`molplot.to_png(spec, "fig.png")`.

To inspect an existing matplotlib script instead of rewriting it, open the
[workbench](workbench.md):

```sh
molplot serve script.py
```

Names and options: [API](../api/python.md).
