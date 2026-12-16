"""The interpreter driver.

Walks a Vega-Lite spec end to end: normalize into typed units, apply the unified
preset style, dispatch each unit's mark onto the axes, then finalize the axes
(titles, scales, legend). This is the implementation behind ``molplot.render``.
"""

from __future__ import annotations

from contextlib import nullcontext
from typing import Any

from ..preset import DEFAULT_PRESET, Mode
from ..style import style as _style
from .axes import apply_axes
from .marks import encode
from .model import normalize


def _ensure_ax(ax: Any) -> tuple[Any, Any]:
    import matplotlib.pyplot as plt

    if ax is not None:
        return ax.figure, ax
    return plt.subplots()


def render(
    spec: dict[str, Any],
    *,
    preset: str = DEFAULT_PRESET,
    mode: Mode = "light",
    ax: Any = None,
    apply_style: bool = True,
):
    """Render a Vega-Lite spec to matplotlib. Returns ``(figure, axes)``.

    >>> spec = molplot.line_spec([{"id": "a", "x": [0, 1, 2], "y": [1, 3, 2]}])
    >>> fig, ax = molplot.render(spec)
    """
    ctx = _style(preset, mode) if apply_style else nullcontext()
    with ctx:
        if any(k in spec for k in ("concat", "hconcat", "vconcat")):
            if ax is not None:
                raise ValueError("A panel composition creates its own axes")
            return _panels(spec)
        fig, ax = _ensure_ax(ax)
        _draw(spec, ax)
    return fig, ax


def _draw(spec, ax):
    units = normalize(spec)
    # Bind categories before spans, which paint before the primary marks.
    for unit in units:
        if unit.mark not in ("bar", "point"):
            continue
        for axis in ("x", "y"):
            channel = unit.encoding.get(axis)
            if not channel or channel.type != "nominal":
                continue
            labels = channel.sort or list(
                dict.fromkeys(r[channel.field] for r in unit.rows)
            )
            getattr(ax, "set_" + axis + "ticks")(range(len(labels)), labels)
            if axis == "y" and "yOffset" in unit.encoding and unit.mark == "point":
                ax.set_ylim(len(labels) - 0.5, -0.5)
    labelled = False
    for unit in units:
        labelled = encode(ax, unit) or labelled
    apply_axes(ax, units, labelled)


def _panels(spec):
    import matplotlib.pyplot as plt
    import numpy as np

    body = spec
    caption = None
    vertical = spec.get("vconcat", [])
    if (
        len(vertical) == 2
        and isinstance(vertical[-1].get("mark"), dict)
        and "text" in vertical[-1]["mark"]
    ):
        body, footer = vertical
        caption = footer["mark"]["text"]
    panels = body.get("hconcat") or body.get("vconcat") or body["concat"]
    columns = min(
        len(panels), body.get("columns", 1 if "vconcat" in body else len(panels))
    )
    # Give each row its own column boundaries. A short last row or a
    # narrower panel in a column leaves the unused width on its right.
    rows = [panels[i : i + columns] for i in range(0, len(panels), columns)]
    widths = [[p["width"] for p in row] for row in rows]
    total = max(map(sum, widths))
    heights = [max(p["height"] for p in row) for row in rows]
    fig = plt.figure(
        figsize=(total / 90 + columns, sum(heights) / 100 + 1.4 * len(rows) + 0.9),
        layout="constrained",
    )
    grid = fig.add_gridspec(len(rows), 1, height_ratios=heights)
    axes = []
    for i, (row, ratios) in enumerate(zip(rows, widths)):
        spare = total - sum(ratios)
        if spare > 0:
            ratios.append(spare)
        subgrid = grid[i].subgridspec(1, len(ratios), width_ratios=ratios)
        for j, panel in enumerate(row):
            ax = fig.add_subplot(subgrid[j])
            _draw(panel, ax)
            ax.set_title(panel["title"]["text"], loc="left", fontweight="bold")
            axes.append(ax)
    title = spec.get("title", {})
    if title.get("text") or title.get("subtitle"):
        fig.suptitle(
            "\n".join(filter(None, [title["text"], title["subtitle"]])),
            x=0.01,
            ha="left",
        )
    if caption:
        fig.supxlabel(caption, x=0.01, ha="left", fontsize=plt.rcParams["font.size"])
    return fig, np.asarray(axes)
