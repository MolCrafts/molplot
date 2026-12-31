"""Finalize an Axes after all marks are drawn: axis titles, positional scales
(log / explicit domain / nice / zero, formats, tick counts), and the legend.
Runs once per render so cross-layer axis state is resolved in one place.
"""

from __future__ import annotations

import math
from typing import Any

from .model import Unit
from .scales import apply_positional


def apply_axes(ax: Any, units: list[Unit], labelled: bool, config: dict | None = None) -> None:
    enc = _merged_encoding(units)
    x, y = enc.get("x"), enc.get("y")
    if x is not None and x.axis_title:
        ax.set_xlabel(x.axis_title)
    if y is not None and y.axis_title:
        ax.set_ylabel(y.axis_title)
    # A bar's value axis takes Vega-Lite's zero-based nice scale by default.
    bar_values = {
        name
        for u in units
        if u.mark == "bar" and "x2" not in u.encoding and "y2" not in u.encoding
        for name in ("x", "y")
        if u.encoding.get(name) is not None and u.encoding[name].type == "quantitative"
    }
    apply_positional(ax, "x", x, "x" in bar_values)
    apply_positional(ax, "y", y, "y" in bar_values)
    _apply_legend(ax, units, labelled, config or {})


def _merged_encoding(units: list[Unit]) -> dict:
    """First-seen channel across layers (shared x/y live at the spec root and
    appear identically in every unit after normalization)."""
    merged: dict = {}
    for unit in units:
        for name, channel in unit.encoding.items():
            if (
                name not in merged
                or channel.axis_title
                or (channel.scale and not merged[name].scale)
            ):
                merged[name] = channel
    return merged


def _handle_color(handle: Any) -> Any:
    for part in (handle, *getattr(handle, "patches", ()), *getattr(handle, "lines", ())):
        if isinstance(part, (list, tuple)):
            continue
        for getter in ("get_color", "get_facecolor"):
            get = getattr(part, getter, None)
            if get is None:
                continue
            value = get()
            if hasattr(value, "ndim") and value.ndim == 2:
                value = value[0] if len(value) else None
            if value is not None:
                return value
    return None


def _columns(ax: Any, labels: list[str]) -> int:
    """As many legend columns as fit across the axes, as Vega wraps its entries."""
    from matplotlib import rcParams
    from matplotlib.font_manager import FontProperties

    size = FontProperties(size=rcParams["legend.fontsize"]).get_size_in_points()
    room = ax.get_position().width * ax.figure.get_figwidth() * 72
    used, columns = 0.0, 0
    # Each entry: its text (about half an em a character), the symbol and gaps.
    for label in labels:
        used += (0.55 * len(label) + 3.5) * size
        if used > room and columns:
            break
        columns += 1
    return max(1, columns)


def _apply_legend(ax: Any, units: list[Unit], labelled: bool, config: dict) -> None:
    """Show a categorical legend only when a colour channel asked for one and
    labelled artists exist. Quantitative colour uses a colourbar, added when the
    point mark is drawn, so it is skipped here.

    Like Vega-Lite the legend sits outside the plot, on the right (or below with
    ``orient: "bottom"``), lists entries in the colour scale's domain order and
    draws the ``config.legend.symbolType`` symbol.
    """
    color = next(
        (
            u.encoding["color"]
            for u in units
            if u.encoding.get("color") and u.encoding["color"].wants_legend
        ),
        None,
    )
    if color is None or color.type == "quantitative" or not labelled:
        return
    handles, labels = ax.get_legend_handles_labels()
    if not handles:
        return
    domain = [str(v) for v in (color.scale.domain if color.scale and color.scale.domain else [])]
    order = sorted(
        range(len(labels)),
        key=lambda i: domain.index(labels[i]) if labels[i] in domain else len(domain) + i,
    )
    handles = [handles[i] for i in order]
    labels = [labels[i] for i in order]
    legend_config = config.get("legend") or {}
    if legend_config.get("symbolType") == "circle":
        from matplotlib.lines import Line2D

        size = math.sqrt(legend_config.get("symbolSize", 40)) * 0.75
        handles = [
            Line2D(
                [], [], marker="o", linestyle="none", markersize=size,
                markerfacecolor=_handle_color(h), markeredgecolor=_handle_color(h),
            )
            for h in handles
        ]
    if isinstance(color.legend, dict) and color.legend.get("orient") == "bottom":
        # Below the tick labels and the axis title (pads are in font sizes).
        pad = 1.8 + (1.6 if ax.get_xlabel() else 0)
        columns = _columns(ax, labels)
        rows = -(-len(labels) // columns)
        if rows > 1:
            # Matplotlib fills a column at a time and Vega a row at a time:
            # lay the entries out row by row, padding the last row with blanks.
            from matplotlib.patches import Rectangle

            blank = Rectangle((0, 0), 0, 0, visible=False)
            grid = [(handles[i], labels[i]) if i < len(labels) else (blank, "") for i in range(rows * columns)]
            grid = [grid[r * columns + c] for c in range(columns) for r in range(rows)]
            handles, labels = [h for h, _ in grid], [t for _, t in grid]
        ax.legend(
            handles, labels, loc="upper center", bbox_to_anchor=(0.5, 0),
            borderaxespad=pad, ncols=columns,
        )
    else:
        ax.legend(
            handles, labels, loc="upper left", bbox_to_anchor=(1, 1), borderaxespad=0.5
        )
