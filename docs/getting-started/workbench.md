# Workbench

The Fluent UI editor follows your system appearance. Use **Theme** in the figure toolbar to choose light or dark. Drag a divider or focus it and press an arrow key to resize the navigation or inspector. The editor restores the split when you reload. At narrow widths, the two panel buttons open drawers.

Use **Undo last edit** to take back the latest change to the selected figure, including a preset change. Use **Redo** to reapply an undone change. A new edit starts a new history branch. **Restore script style** reruns that figure’s script after confirmation. Figure sizes are edited in millimeters, with the Matplotlib dimensions shown in inches. In an empty workbench, **Open** loads an editable kinetics plot from the Python host. In the browser-only editor it opens a Vega-Lite file. The copy button copies the command for serving a Python script.

Click a curve for quick line adjustments. Right-click the canvas or press Shift+F10 with the canvas focused to open its navigation commands.

Most analysis scripts already end in `plt.savefig`. The workbench is for the
case where you want to inspect the live figure — move a legend, check a limit —
and export from the window instead of from the script.

```sh
molplot serve examples/figures/kinetics.py
```

The file should assign `fig` (or `figure` / `figs`, or just call `subplots`).
Do not `savefig`; PDF, SVG, and PNG are chosen in the UI. It opens at
`http://127.0.0.1:8765`.

```python
import numpy as np
import matplotlib.pyplot as plt

t = np.linspace(0, 60, 200)
fig, ax = plt.subplots(figsize=(3.4, 2.5))
ax.plot(t, 1 - np.exp(-t / 8), label="A")
ax.plot(t, 1 - np.exp(-t / 24), ls="--", label="B")
ax.set_xlabel("x")
ax.set_ylabel("y")
ax.legend(loc="lower right")
```

One running workbench holds any number of figures. Keep the first command running;
from another terminal, add more scripts using the same host and port:

```sh
molplot serve another.py
molplot serve comparison.py summary.py
```

These commands append to the existing server and return immediately. New figures
appear automatically in **Figures**, without changing the active selection. A
script that creates several figures adds each one separately. You can also start
an empty workbench with `molplot serve`, then add scripts later. Use the same
`--port` on subsequent commands if you started on a custom port.

Switch between **Figures** thumbnails and the collapsible **Elements** tree on
the left. Selecting text or a curve shows its common formatting controls above
the canvas. The right inspector shows only the selected element's properties;
all groups start collapsed. **Advanced settings** contains **Data** and
**Presets and global style**. Exports always use the selected figure. Figures and
edits remain in memory while the server runs, including across browser reloads;
restart the server to start a fresh workbench.

Line widths are edited in points. The inspector, toolbar and quick line controls use the selected artist’s figure DPI. Edits keep their submission order for each figure, including when you switch figures. A rejected edit appears in the workbench error bar. A revision conflict refreshes the figure so you can review it before applying another edit.

The **Presets and global style** group restyles the selected live figure. MolPlot presets are always
available. scienceplots and seaborn are optional — install them in the same
Python environment as the host, or the source stays disabled with an install
hint. scienceplots' `science` style turns on matplotlib TeX; TeX Live basic is
missing `type1cm.sty`, so the workbench applies `no-latex` unless you
`tlmgr install type1cm`. Custom TeX is disabled with the same hint. Custom
also exposes the main matplotlib rc groups (figure, font, axes, lines, ticks,
grid, legend, colormap, save). The script is re-run after a style change, so
explicit kwargs in the file still win over rc defaults.

In this repo: `npm run example:kinetics`.

For repository browser checks, install Chromium once with
`npm exec -w page playwright install chromium`, then run `npm run test:e2e`.
The browser tests use port `18877` by default. Set `MOLPLOT_PORT` to use another port.
Set `MOLPLOT_PYTHON` to choose a Python interpreter with MolPlot installed. The default search order is `python/.venv/bin/python`, `.venv/bin/python`, then `python3`.

### Open a Vega-Lite figure

Choose **Open Vega-Lite file** in the toolbar and select a JSON spec. Open
**Elements**, select a line layer, and use **Line color** to change its stroke.
The SVG export includes edits to that figure. A color mapped to a data field
is read-only in the line controls.

For a browser-only workbench in this repo, run `npm run dev` and open
`http://localhost:3001/?local`. Local figures live in the current tab.

### Save and reopen an editable figure

Use **Undo** and **Redo** to move through the active figure’s edits. Each
successful change publishes a revision. Use **Save editable figure** to keep
working after the tab or host closes.

- A browser figure saves as Vega-Lite JSON. Open that file with **Open Vega-Lite
  file**. The workbench embeds rows from URL datasets when opening the source,
  so later edits and the saved figure use the same data.
- A Python script figure saves as `*.molplot.json`. Open it with
  `molplot serve example.molplot.json`. The document records the original
  script, working directory, script digest, figure identity, and edits. Reopening
  runs the referenced script and restores edits into a new figure. Keep the
  script and its input files available at the recorded paths. A changed script,
  a mismatched figure, or an ambiguous edit target produces a conflict before
  the figure is added to the workspace.

### Share a selection with an agent

The workbench exposes its current observer as `window.molplot`. Read
`getSelection()` to get the selected figure ID, revision, engine, and object
path. The selected node includes its properties and their editability. Listen
for `molplot:selection` on the workbench window to follow selections and new
versions. Each open workbench window has its own selection.

For example, a host can recolour the line the user selected:

```js
const observer = window.molplot;
const selected = observer.getSelection();
if (selected?.node?.editability.stroke?.color === "editable" && !selected.readonly) {
  const reply = await observer.apply({
    figureId: selected.figureId,
    requestId: crypto.randomUUID(),
    command: {
      type: "set", nodeId: selected.node.id, component: "stroke", property: "color",
      value: "#cc3344", baseRevision: selected.revision,
    },
  });
  if (!reply.ok) console.info(reply.error);
}
```

Open a workbench URL with `?mode=readonly` to give that observer selection
and export access. Start `molplot serve --readonly plot.py` to enforce
read-only access at the Python host for every client, including direct API calls.

### Edit a chart inside a report

Set `mode="edit"` on a `<molplot-chart>` to show **Edit figure**. The
workbench opens on the mounted chart. Changes appear in the report, and
closing and reopening the editor retains its undo history. The default
mode is read-only. Serve the bundled `workbench/` directory alongside
`elements.js` and its chunks. Set `editor-src` on the element when serving
the workbench from a different location.

Hosts can call `await element.figureSession()` in either mode. The handle
provides `read()`, `subscribe(listener)`, revision-checked `apply(command,
requestId)`, `save(revision)` and `download(format, revision)`. To use a
custom editor, handle the cancelable `molplot:edit` event and retain
`event.detail.session`. For a chart created with the TypeScript chart API,
call `chart.figureSession("edit")` to edit its live data. Disposing the
chart closes its handles.
