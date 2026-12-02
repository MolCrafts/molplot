"""Find text that collides with data or with other text in a drawn figure.

A label is a legend, an ``ax.text`` / annotation, a title, an axis label, or a
tick label. Data is what an axes plots: lines, markers, and collections.
Background patches (``axvspan``, bars) are not data — text over a shaded band
is legible. Coordinates are display pixels after a draw, so the answer holds
for the size and dpi the figure has now.

>>> import molplot as mpl
>>> for o in mpl.overlaps(fig):
...     print(o)
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

__all__ = ["Overlap", "overlaps"]

_PAD_PX = 1.0


@dataclass(frozen=True)
class Overlap:
    kind: str  # "label-data" or "label-label"
    first: str
    second: str

    def __str__(self) -> str:
        return f"{self.first} overlaps {self.second}"


def _axes_name(ax: Any, index: int) -> str:
    title = ax.get_title() or ax.get_title(loc="left") or ax.get_title(loc="right")
    return f"axes {index} ({title!r})" if title else f"axes {index}"


def _short(text: str, n: int = 24) -> str:
    text = " ".join(text.split())
    return text if len(text) <= n else text[: n - 1] + "…"


def _visible_text(artist: Any) -> bool:
    return artist.get_visible() and bool(artist.get_text().strip())


def _drawn_ticks(axis: Any) -> list[Any]:
    """Ticks inside the view interval; the rest keep labels that are never drawn."""
    lo, hi = sorted(axis.get_view_interval())
    eps = (hi - lo) * 1e-9
    ticks = [*axis.get_major_ticks(), *axis.get_minor_ticks()]
    return [t for t in ticks if lo - eps <= t.get_loc() <= hi + eps]


def _tick_text(label: Any) -> str:
    return re.sub(r"\$\\mathdefault\{(.*)\}\$", r"\1", label.get_text())


def _labels(fig: Any, renderer: Any) -> list[tuple[str, Any, Any, Any]]:
    """(name, bbox, owning axes or None, artist) for every visible label."""
    from matplotlib.legend import Legend

    out: list[tuple[str, Any, Any, Any]] = []

    def add(name: str, artist: Any, ax: Any) -> None:
        try:
            bbox = artist.get_window_extent(renderer)
        except Exception:
            return
        if bbox.width > 0 and bbox.height > 0:
            out.append((name, bbox, ax, artist))

    for i, ax in enumerate(fig.axes):
        if not ax.get_visible():
            continue
        where = _axes_name(ax, i)
        legends = [c for c in ax.get_children() if isinstance(c, Legend) and c.get_visible()]
        for n, legend in enumerate(legends):
            suffix = f" {n + 1}" if len(legends) > 1 else ""
            add(f"legend{suffix} of {where}", legend, ax)
        for text in ax.texts:
            if _visible_text(text):
                add(f"text {_short(text.get_text())!r} in {where}", text, ax)
        titles = (ax.title, getattr(ax, "_left_title", None), getattr(ax, "_right_title", None))
        for title in (t for t in titles if t is not None):
            if _visible_text(title):
                add(f"title of {where}", title, None)
        for axis, letter in ((ax.xaxis, "x"), (ax.yaxis, "y")):
            if _visible_text(axis.label):
                add(f"{letter} label of {where}", axis.label, None)
            for tick in _drawn_ticks(axis):
                for label in (tick.label1, tick.label2):
                    if _visible_text(label):
                        add(f"{letter} tick {_tick_text(label)!r} of {where}", label, None)
    for legend in fig.legends:
        if legend.get_visible():
            add("figure legend", legend, None)
    for text in fig.texts:
        if _visible_text(text):
            add(f"figure text {_short(text.get_text())!r}", text, None)
    return out


def _data(ax: Any, index: int) -> list[tuple[str, Any, float]]:
    """(name, display-space Path, marker radius px) for every plotted series."""
    from matplotlib.collections import LineCollection, PathCollection
    from matplotlib.path import Path

    px_per_pt = ax.figure.dpi / 72.0
    where = _axes_name(ax, index)
    out: list[tuple[str, Any, float]] = []
    for n, line in enumerate(ax.lines):
        if not line.get_visible():
            continue
        label = line.get_label()
        name = f"line {label!r}" if label and not label.startswith("_") else f"line {n}"
        xy = line.get_transform().transform(line.get_xydata())
        if len(xy) == 0:
            continue
        drawn = line.get_linestyle() not in ("None", "none", "", " ")
        marker = line.get_marker() not in ("None", "none", "", " ", None)
        radius = line.get_markersize() * px_per_pt / 2 if marker else 0.0
        out.append((f"{name} in {where}", (Path(xy), drawn), radius))
    for n, coll in enumerate(ax.collections):
        if not coll.get_visible():
            continue
        name = f"collection {n} in {where}"
        if isinstance(coll, LineCollection):
            transform = coll.get_transform()
            for path in coll.get_paths():
                out.append((name, (transform.transform_path(path), True), 0.0))
        elif isinstance(coll, PathCollection):
            offsets = coll.get_offsets()
            if len(offsets):
                xy = coll.get_offset_transform().transform(offsets)
                sizes = coll.get_sizes()
                radius = (max(sizes) ** 0.5) * px_per_pt / 2 if len(sizes) else 0.0
                out.append((name, (Path(xy), False), radius))
    return out


def _hits(path_and_drawn: tuple[Any, bool], radius: float, box: Any) -> bool:
    import numpy as np

    path, drawn = path_and_drawn
    if drawn and len(path.vertices) >= 2 and path.intersects_bbox(box, filled=False):
        return True
    if radius > 0 or not drawn:
        v = path.vertices
        inside = (
            (v[:, 0] >= box.x0 - radius)
            & (v[:, 0] <= box.x1 + radius)
            & (v[:, 1] >= box.y0 - radius)
            & (v[:, 1] <= box.y1 + radius)
        )
        return bool(np.any(inside))
    return False


def overlaps(fig: Any) -> list[Overlap]:
    """Every label that touches plotted data or another label in ``fig``.

    Draws the figure once. Data is clipped to its axes, so a line that leaves
    the axes cannot collide with a label outside it.
    """
    from matplotlib.transforms import Bbox

    fig.canvas.draw()
    renderer = fig.canvas.get_renderer()
    labels = _labels(fig, renderer)
    found: list[Overlap] = []

    data_by_axes = {
        id(ax): (ax, _data(ax, i)) for i, ax in enumerate(fig.axes) if ax.get_visible()
    }
    for name, bbox, owner, _artist in labels:
        targets = [data_by_axes[id(owner)]] if owner is not None and id(owner) in data_by_axes else []
        if name.startswith("figure"):
            targets = list(data_by_axes.values())
        for ax, series in targets:
            box = Bbox.intersection(bbox.padded(-_PAD_PX), ax.bbox)
            if box is None:
                continue
            hit: list[str] = []
            for series_name, path, radius in series:
                if series_name not in hit and _hits(path, radius, box):
                    hit.append(series_name)
            found.extend(Overlap("label-data", name, series_name) for series_name in hit)

    for i, (name_a, box_a, _oa, _a) in enumerate(labels):
        for name_b, box_b, _ob, _b in labels[i + 1 :]:
            inner = Bbox.intersection(box_a.padded(-_PAD_PX), box_b.padded(-_PAD_PX))
            if inner is not None and inner.width > 0 and inner.height > 0:
                found.append(Overlap("label-label", name_a, name_b))
    return found
