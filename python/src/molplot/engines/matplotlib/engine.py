"""MatplotlibEngine: live Figure is execution authority."""

from __future__ import annotations

import functools
import itertools
import math
import re
from typing import Any

from matplotlib import ticker as mticker
from matplotlib.axes import Axes
from matplotlib.axis import Axis as MplAxis
from matplotlib.colorbar import Colorbar
from matplotlib.collections import Collection
from matplotlib.container import BarContainer
from matplotlib.figure import Figure
from matplotlib.image import AxesImage
from matplotlib.legend import Legend
from matplotlib.lines import Line2D
from matplotlib.offsetbox import DrawingArea, TextArea
from matplotlib.patches import FancyArrowPatch, Patch
from matplotlib.text import Annotation
from matplotlib.text import Text as MplText

from molplot.semantic import (
    Appearance,
    ApplyResult,
    Axis,
    BBox,
    Command,
    Components,
    Diagnostics,
    Fill,
    Geometry,
    Layout,
    Marker,
    Node,
    Scene,
    Stroke,
    Text,
    TraversalEntry,
    Typography,
    View,
    check_set_command,
    fail,
    find_node,
    not_implemented,
    ok,
    render_result,
)
from molplot.semantic.bbox import parse_bbox
from molplot.semantic.hex import is_finite_number, normalize_hex
from molplot.semantic.values import (
    AXIS_FORMATS,
    AXIS_SCALES,
    parse_bool,
    parse_dash,
    parse_name,
    parse_opacity,
    parse_size,
    parse_tick_labels,
    parse_ticks,
)

try:
    from matplotlib.container import ErrorbarContainer, StemContainer
except ImportError:  # pragma: no cover

    class ErrorbarContainer:  # type: ignore[no-redef]
        pass

    class StemContainer:  # type: ignore[no-redef]
        pass


def _previous_value(node: Node, component: str, prop: str) -> Any:
    """Value to feed back into ``_apply_set`` if a later step fails."""
    comp = getattr(node.components, component, None)
    if comp is None:
        return None
    value = getattr(comp, prop, None)
    if isinstance(value, BBox):
        return {"x": value.x, "y": value.y, "w": value.w, "h": value.h}
    if isinstance(value, list):
        return list(value)
    return value


def _collapse_opacity(node: Node) -> None:
    """One alpha writer per node. Stroke and fill already call ``set_alpha``."""
    editability = node.editability
    fill = (editability.get("fill") or {}).get("opacity")
    stroke = (editability.get("stroke") or {}).get("opacity")
    appearance = editability.get("appearance")
    if fill == "editable":
        stroke_map = editability.get("stroke")
        if stroke_map and stroke_map.get("opacity") == "editable":
            stroke_map["opacity"] = "readonly"
        if appearance and appearance.get("opacity") == "editable":
            appearance["opacity"] = "readonly"
    elif (
        stroke == "editable" and appearance and appearance.get("opacity") == "editable"
    ):
        appearance["opacity"] = "readonly"
    for child in node.children:
        _collapse_opacity(child)


def _axis_name(axis: Any, ax: Any) -> str:
    name = getattr(axis, "axis_name", None)
    if name in {"x", "y"}:
        return name
    if axis is getattr(ax, "xaxis", None):
        return "x"
    return "y"


def _axis_format(axis: Any) -> str:
    fmt = axis.get_major_formatter()
    if isinstance(fmt, mticker.PercentFormatter):
        return "percent"
    if isinstance(fmt, mticker.LogFormatter):
        # A log axis' own formatter is what "auto" installs there.
        return "auto" if axis.get_scale() == "log" else "scientific"
    if isinstance(fmt, mticker.ScalarFormatter):
        scientific = True
        if hasattr(fmt, "get_scientific"):
            scientific = bool(fmt.get_scientific())
        limits = getattr(fmt, "_powerlimits", None)
        if scientific and limits == (0, 0):
            return "scientific"
        if not scientific:
            return "plain"
    return "auto"


_MATHDEFAULT = re.compile(r"^\$\\mathdefault\{(.*)\}\$$")
_PLAIN_NUMBER = re.compile(r"^[\s\d.,+\-\u2212eE%]*$")
# A log formatter's power: 10^{2}, 10^{-3}, 2\times10^{1}.
_POWER = re.compile(r"^(?:([\d.]+)\\times\s*)?(\d+)\^\{([\-\u2212]?\d+)\}$")
_SUPERSCRIPT = str.maketrans("0123456789-\u2212", "⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁻")


def _plain_tick_label(label: str) -> str:
    """``$\\mathdefault{50}$`` reads as ``50`` and ``10^{2}`` as ``10²``.

    Other TeX stays as written. A label shown this way and committed unchanged
    keeps the formatter's own mathtext.
    """
    match = _MATHDEFAULT.match(label)
    if not match:
        return label
    inner = match.group(1)
    if _PLAIN_NUMBER.match(inner):
        return inner
    power = _POWER.match(inner)
    if power:
        mantissa, base, exponent = power.groups()
        shown = base + exponent.translate(_SUPERSCRIPT)
        return f"{mantissa}×{shown}" if mantissa else shown
    return label


def _axis_ticks(axis: MplAxis) -> list[tuple[float, str, bool]]:
    """Major tick locations and their own labels, in locator order."""
    locations = axis.get_majorticklocs()
    # A FixedFormatter hands back whatever set_ticks(labels=...) was given,
    # numbers included (boxplot positions, labels=[10, 20]).
    labels = [str(label) for label in axis.get_major_formatter().format_ticks(locations)]
    transform = axis.get_transform()
    lo, hi = sorted(transform.transform(axis.get_view_interval()))
    # Matplotlib includes ticks at a view limit to within 1e-10 of the span.
    margin = (hi - lo) * 1e-10
    return [
        (
            float(loc),
            label if tick.label1.get_visible() or tick.label2.get_visible() else "",
            bool(lo - margin <= pos <= hi + margin),
        )
        for loc, label, tick, pos in zip(
            locations,
            labels,
            axis.get_major_ticks(len(locations)),
            transform.transform(locations),
            strict=True,
        )
    ]


def _shown_ticks(axis: MplAxis) -> list[tuple[float, str, bool]]:
    """``_axis_ticks`` with formatter mathtext read as the plain number it shows."""
    return [
        (loc, _plain_tick_label(label), in_view)
        for loc, label, in_view in _axis_ticks(axis)
    ]


def _set_axis_formatter(axis: Any, kind: str) -> None:
    if kind in {"auto", "scientific"} and axis.get_scale() == "log":
        axis.set_major_formatter(mticker.LogFormatterSciNotation())
        return
    if kind == "scientific":
        fmt = mticker.ScalarFormatter(useOffset=False)
        fmt.set_scientific(True)
        fmt.set_powerlimits((0, 0))
        axis.set_major_formatter(fmt)
        return
    if kind == "plain":
        fmt = mticker.ScalarFormatter(useOffset=False)
        fmt.set_scientific(False)
        axis.set_major_formatter(fmt)
        return
    if kind == "percent":
        axis.set_major_formatter(mticker.PercentFormatter(xmax=1.0))
        return
    axis.set_major_formatter(mticker.ScalarFormatter())


# Components whose change shows in a legend row.
_LEGEND_COMPONENTS = frozenset({"stroke", "marker", "text", "fill", "appearance"})


def _set_limits(ax: Axes, name: str, lo: float, hi: float) -> None:
    """Set view limits, refusing what matplotlib would silently ignore."""
    scale = ax.get_xscale() if name == "x" else ax.get_yscale()
    if scale == "log" and (lo <= 0 or hi <= 0):
        raise ValueError(f"A log {name} axis needs positive limits.")
    if name == "x":
        ax.set_xlim(lo, hi)
        actual = ax.get_xlim()
    else:
        ax.set_ylim(lo, hi)
        actual = ax.get_ylim()
    if not all(
        math.isclose(float(have), want, rel_tol=1e-9, abs_tol=1e-12)
        for have, want in zip(actual, (lo, hi), strict=True)
    ):
        raise ValueError(f"Matplotlib kept the {name} limits at {tuple(actual)}.")


def artist_gid(node_id: str) -> str:
    """Stable SVG id for a Scene node. Must match page `artistGid`."""
    return "molplot-" + node_id.replace("/", "-")


def _pt_to_px(pt: float, dpi: float) -> float:
    return float(pt) * float(dpi) / 72.0


def _px_to_pt(px: float, dpi: float) -> float:
    return float(px) * 72.0 / float(dpi)


def _scalar_hex(color: Any) -> str | None:
    from matplotlib.colors import to_hex

    try:
        if hasattr(color, "ndim") and getattr(color, "ndim", 0) > 1:
            return None
        if hasattr(color, "__len__") and not isinstance(color, (str, bytes)):
            try:
                length = len(color)
            except TypeError:
                length = 0
            if length > 4:
                return None
        return to_hex(color).lower()
    except (ValueError, TypeError):
        return None


def _uniform_hex(colors: Any) -> str | None:
    found: list[str] = []
    if colors is None:
        return None
    try:
        seq = list(colors)
    except TypeError:
        hex_ = _scalar_hex(colors)
        return hex_
    if seq and not hasattr(seq[0], "__len__"):
        hex_ = _scalar_hex(seq)
        return hex_
    for item in seq:
        hex_ = _scalar_hex(item)
        if hex_ is None:
            return None
        found.append(hex_)
    if not found:
        return None
    if len(set(found)) != 1:
        return None
    return found[0]


def _as_figs(fig_or_figs: Any) -> list[Any]:
    if isinstance(fig_or_figs, (list, tuple)):
        figs = [item for item in fig_or_figs if item is not None]
        if not figs:
            raise ValueError("MatplotlibEngine needs at least one Figure")
        return list(figs)
    if fig_or_figs is None:
        raise ValueError("MatplotlibEngine needs at least one Figure")
    return [fig_or_figs]


def _iter_artists(obj: Any) -> list[Any]:
    out: list[Any] = []

    def walk(item: Any) -> None:
        if item is None:
            return
        if isinstance(item, (list, tuple)):
            for child in item:
                walk(child)
            return
        out.append(item)

    walk(obj)
    return out


def _line_dash_pts(line: Line2D) -> list[float]:
    seq = None
    unscaled = getattr(line, "_unscaled_dash_pattern", None)
    if isinstance(unscaled, tuple) and len(unscaled) == 2:
        seq = unscaled[1]
    elif hasattr(line, "get_dashes"):
        dashes = line.get_dashes()
        if dashes:
            seq = dashes[1]
    if not seq:
        return []
    return [float(x) for x in seq]


def _line_dash(line: Line2D, dpi: float) -> list[float]:
    return [_pt_to_px(pt, dpi) for pt in _line_dash_pts(line)]


def _set_line_dash(line: Line2D, dash_px: list[float], dpi: float) -> None:
    if not dash_px:
        line.set_linestyle("-")
        return
    line.set_dashes([_px_to_pt(x, dpi) for x in dash_px])


def _alpha(artist: Any) -> float:
    value = artist.get_alpha()
    if value is None:
        return 1.0
    return float(value)


def _uniform_width_px(artists: list[Any], dpi: float) -> float | None:
    widths: list[float] = []
    for artist in artists:
        if isinstance(artist, Line2D):
            widths.append(float(artist.get_linewidth()))
        elif isinstance(artist, Collection):
            try:
                values = [float(w) for w in artist.get_linewidths()]
            except Exception:
                continue
            if not values:
                continue
            if len({round(v, 6) for v in values}) != 1:
                return None
            widths.append(values[0])
        elif hasattr(artist, "get_linewidth"):
            try:
                widths.append(float(artist.get_linewidth()))
            except Exception:
                continue
    if not widths:
        return None
    if len({round(v, 6) for v in widths}) != 1:
        return None
    return _pt_to_px(widths[0], dpi)


_BOX_TAG = "_molplot_box"
_box_calls = itertools.count()


def tag_boxplots() -> None:
    """Mark what each ``boxplot``/``bxp`` call draws with its box (idempotent).

    Matplotlib keeps no record of which lines and patches make one box; the
    returned dict does. The wrapper returns it unchanged.
    """
    original = Axes.bxp
    if getattr(original, "_molplot_tagged", False):
        return

    @functools.wraps(original)
    def bxp(self: Axes, *args: Any, **kwargs: Any) -> Any:
        drawn = original(self, *args, **kwargs)
        call = next(_box_calls)
        count = len(drawn.get("boxes", []) or drawn.get("medians", []))
        for part, artists in drawn.items():
            per_box = 2 if part in ("whiskers", "caps") else 1
            for i, artist in enumerate(artists):
                index = i // per_box if count else i
                setattr(artist, _BOX_TAG, (call, index, part))
        return drawn

    bxp._molplot_tagged = True  # type: ignore[attr-defined]
    Axes.bxp = bxp  # type: ignore[method-assign]


tag_boxplots()


class _BoxGroup(list):
    """The artists of one box of a boxplot: box, median, whiskers, caps, fliers."""

    def __init__(self, parts: dict[str, list[Any]]) -> None:
        super().__init__(a for artists in parts.values() for a in artists)
        self.parts = parts

    def part(self, name: str) -> list[Any]:
        return self.parts.get(name, [])

    @property
    def box(self) -> Any:
        boxes = self.part("boxes")
        return boxes[0] if boxes else None

    def outline(self) -> list[Any]:
        """What the box's stroke colours: the box, whiskers and caps (not the median)."""
        return [*self.part("boxes"), *self.part("whiskers"), *self.part("caps")]

    def owner(self) -> Any:
        """The artist carrying the box's legend label.

        ``boxplot(label=...)`` labels the box patch with ``patch_artist=True``
        and another of its lines without it.
        """
        boxes = self.part("boxes")
        for artist in [*boxes, *self]:
            if not str(artist.get_label()).startswith("_"):
                return artist
        return boxes[0] if boxes else self[0]

    def get_label(self) -> str:
        return self.owner().get_label()

    def set_label(self, label: str) -> None:
        self.owner().set_label(label)


def _box_groups(ax: Axes) -> list[_BoxGroup]:
    """The boxes drawn on ``ax`` by ``boxplot``, in drawing order."""
    groups: dict[tuple[int, int], dict[str, list[Any]]] = {}
    for artist in [*ax.lines, *ax.patches]:
        tag = getattr(artist, _BOX_TAG, None)
        if tag is None:
            continue
        call, index, part = tag
        groups.setdefault((call, index), {}).setdefault(part, []).append(artist)
    return [_BoxGroup(groups[key]) for key in sorted(groups)]


def group_index(node_id: str) -> int:
    """The trailing index of a node id (``…/series/3`` → 3)."""
    tail = node_id.rsplit("/", 1)[-1]
    return int(tail) if tail.isdigit() else 0


def _is_secondary(ax: Any) -> bool:
    try:
        from matplotlib.axes._secondary_axes import SecondaryAxis
    except ImportError:  # pragma: no cover - layout of matplotlib internals
        return False
    return isinstance(ax, SecondaryAxis)


def _is_scatter(coll: Any) -> bool:
    from matplotlib.collections import PathCollection

    if not isinstance(coll, PathCollection):
        return False
    offsets = coll.get_offsets()
    return offsets is not None and len(offsets) > 0


def _uniform_sizes(coll: Collection) -> float | None:
    """The one marker area (pt²) of a scatter, or None if sizes vary."""
    if not _is_scatter(coll):
        return None
    sizes = coll.get_sizes()
    if sizes is None or len(sizes) == 0:
        return None
    if len({round(float(v), 6) for v in sizes}) != 1:
        return None
    return float(sizes[0])


def _errorbar_parts(container: Any) -> tuple[Line2D | None, list[Line2D]]:
    """The data line and the cap markers of an ErrorbarContainer."""
    lines = getattr(container, "lines", None) or ()
    data = lines[0] if lines and isinstance(lines[0], Line2D) else None
    caps = (
        [cap for cap in lines[1] if isinstance(cap, Line2D)] if len(lines) > 1 else []
    )
    return data, caps


def _data_line(handle: Any) -> Line2D | None:
    """The Line2D that draws a series' data, if it has one."""
    if isinstance(handle, Line2D):
        return handle
    if isinstance(handle, ErrorbarContainer):
        return _errorbar_parts(handle)[0]
    return None


def _public(label: Any) -> str:
    """A label matplotlib would show in a legend, or ``""``."""
    text = "" if label is None else str(label)
    return "" if text.startswith("_") else text


def _label_owner(handle: Any) -> Any:
    """The artist whose label a series shows and a legend reads.

    ``hist`` labels its first patch, not the container; a box labels its box.
    """
    if isinstance(handle, _BoxGroup):
        return handle.owner()
    if isinstance(handle, BarContainer) and not _public(handle.get_label()):
        patches = list(getattr(handle, "patches", []) or [])
        if patches and _public(patches[0].get_label()):
            return patches[0]
    return handle


def _series_label(handle: Any) -> str:
    owner = _label_owner(handle)
    return _public(owner.get_label()) if hasattr(owner, "get_label") else ""


def _primary_hex(artist: Any) -> str | None:
    if isinstance(artist, _BoxGroup):
        return _primary_hex(artist.box) if artist.box is not None else None
    if isinstance(artist, Line2D):
        return _scalar_hex(artist.get_color())
    if isinstance(artist, ErrorbarContainer):
        line = _errorbar_parts(artist)[0]
        return _scalar_hex(line.get_color()) if line is not None else None
    if isinstance(artist, Collection):
        return _uniform_hex(artist.get_edgecolor()) or _uniform_hex(
            artist.get_facecolor()
        )
    if isinstance(artist, Patch):
        return _scalar_hex(artist.get_facecolor()) or _scalar_hex(artist.get_edgecolor())
    members = [m for m in _iter_artists(artist) if m is not artist]
    if members and isinstance(artist, (BarContainer, StemContainer)):
        return _primary_hex(members[0])
    return None


def _legend_rows(legend: Legend) -> list[tuple[DrawingArea, MplText]]:
    """Each legend entry's handle area and label, in ``legend.texts`` order."""
    rows: list[tuple[DrawingArea, MplText]] = []
    box = getattr(legend, "_legend_handle_box", None)
    if box is None:
        return rows
    for column in box.get_children():
        for row in column.get_children():
            parts = row.get_children()
            area = next((c for c in parts if isinstance(c, DrawingArea)), None)
            text = next((c for c in parts if isinstance(c, TextArea)), None)
            label = text.get_children()[0] if text is not None else None
            if area is not None and isinstance(label, MplText):
                rows.append((area, label))
    return rows


class MatplotlibEngine:
    engine_id = "matplotlib"

    def __init__(self, fig: Any, *, revision: int = 1) -> None:
        self._figs = _as_figs(fig)
        self._fig = self._figs[0]
        self._rev = revision
        self._handles: dict[str, Any] = {}
        self._diagnostics = Diagnostics()

    def fork(self, revision: int) -> MatplotlibEngine:
        """A private Figure copy for history replay, detached from pyplot's registry."""
        from copy import deepcopy

        from matplotlib import pyplot as plt
        from matplotlib.backends.backend_agg import FigureCanvasAgg

        copies = []
        for figure in self._figs:
            copied = deepcopy(figure)
            plt.close(copied)
            FigureCanvasAgg(copied)
            copies.append(copied)
        return MatplotlibEngine(copies, revision=revision)
    @property
    def figures(self) -> list[Any]:
        return self._figs

    def revision(self) -> int:
        return self._rev

    def _bind(self, node_id: str, obj: Any) -> str:
        self._handles[node_id] = obj
        line = _data_line(obj)
        if line is not None:
            line.set_gid(artist_gid(node_id))
        return node_id

    def _mark(
        self,
        obj: Any,
        status: str,
        node_id: str | None = None,
        detail: str | None = None,
    ) -> None:
        if obj is None:
            return
        self._diagnostics.traversal.append(
            TraversalEntry(
                ref=f"artist:{id(obj)}", status=status, node_id=node_id, detail=detail
            )
        )

    def _fig_of(self, artist: Any) -> Any:
        if isinstance(artist, Colorbar):
            artist = artist.ax
        fig = getattr(artist, "figure", None)
        if fig is not None:
            return fig
        for member in _iter_artists(artist):
            fig = getattr(member, "figure", None)
            if fig is not None:
                return fig
        return self._fig

    def _ensure_drawn(self, fig: Any | None = None) -> None:
        (fig or self._fig).canvas.draw()

    def _bbox(self, artist: Any) -> BBox | None:
        fig = self._fig_of(artist)
        try:
            renderer = fig.canvas.get_renderer()
        except Exception:
            fig.canvas.draw()
            renderer = fig.canvas.get_renderer()
        try:
            bb = artist.get_window_extent(renderer)
        except Exception:
            try:
                bb = artist.get_tightbbox(renderer)
            except Exception:
                return None
        if bb is None:
            return None
        try:
            fig_bb = fig.get_window_extent(renderer)
        except Exception:
            return None
        fw, fh = fig_bb.width, fig_bb.height
        if fw <= 0 or fh <= 0:
            return None
        w, h = bb.width / fw, bb.height / fh
        if w <= 0 and h <= 0:
            return None
        x = (bb.x0 - fig_bb.x0) / fw
        y = (fig_bb.y1 - bb.y1) / fh
        return BBox(x=float(x), y=float(y), w=float(w), h=float(h))

    def reflect(self) -> Scene:
        self._handles = {}
        self._diagnostics = Diagnostics()
        for fig in self._figs:
            self._ensure_drawn(fig)
        if len(self._figs) == 1:
            scene = Scene(
                engine_id="matplotlib",
                root=self._reflect_figure(self._figs[0], "figure/0"),
            )
        else:
            children = [
                self._reflect_figure(fig, f"figure/{i}")
                for i, fig in enumerate(self._figs)
            ]
            root = Node(
                id="session",
                role="figure",
                label="Session",
                children=children,
                components=Components(geometry=Geometry(bbox=BBox(0.0, 0.0, 1.0, 1.0))),
            )
            scene = Scene(engine_id="matplotlib", root=root)
        _collapse_opacity(scene.root)
        return scene

    def _reflect_figure(self, fig: Any, prefix: str) -> Node:
        node_id = self._bind(prefix, fig)
        self._mark(fig, "represented", node_id)
        if getattr(fig, "patch", None) is not None:
            self._mark(fig.patch, "internal", node_id, "figure.patch")
        children: list[Node] = []
        panel_i = 0
        cb_i = 0
        for ax in list(fig.axes):
            cb = getattr(ax, "_colorbar", None)
            if cb is not None:
                children.append(
                    self._reflect_colorbar(ax, cb, f"{prefix}/colorbar/{cb_i}")
                )
                cb_i += 1
                continue
            children.append(self._reflect_panel(ax, f"{prefix}/panel/{panel_i}"))
            panel_i += 1
        # ax.inset_axes and secondary axes live on their parent, not in fig.axes.
        seen = {id(ax) for ax in fig.axes}
        pending = [child for ax in fig.axes for child in getattr(ax, "child_axes", [])]
        while pending:
            child = pending.pop(0)
            if id(child) in seen:
                continue
            seen.add(id(child))
            children.append(self._reflect_panel(child, f"{prefix}/panel/{panel_i}"))
            panel_i += 1
            pending.extend(getattr(child, "child_axes", []))
        if getattr(fig, "_suptitle", None) is not None and fig._suptitle.get_text():
            children.append(
                self._reflect_text(
                    fig._suptitle, f"{prefix}/title", "title", "Suptitle"
                )
            )
        figure_consumed: set[int] = set()
        for i, legend in enumerate(list(getattr(fig, "legends", []) or [])):
            children.append(
                self._reflect_legend(legend, figure_consumed, f"{prefix}/legend/{i}")
            )
        anno_i = 0
        for text in list(getattr(fig, "texts", []) or []):
            if not isinstance(text, MplText) or not (text.get_text() or "").strip():
                continue
            children.append(
                self._reflect_text(
                    text, f"{prefix}/annotation/{anno_i}", "annotation", "Annotation"
                )
            )
            anno_i += 1
        self._census_unknown(fig)
        width, height = (float(v) for v in fig.get_size_inches())
        face = _scalar_hex(fig.get_facecolor())
        return Node(
            id=node_id,
            role="figure",
            label="Figure",
            children=children,
            components=Components(
                geometry=Geometry(bbox=BBox(0.0, 0.0, 1.0, 1.0)),
                layout=Layout(width=width, height=height),
                fill=Fill(color=face),
            ),
            editability={
                "layout": {"width": "editable", "height": "editable"},
                "fill": {"color": "editable" if face else "readonly"},
            },
        )

    def _reflect_colorbar(self, ax: Any, cb: Any, node_id: str) -> Node:
        self._bind(node_id, cb)
        self._mark(ax, "represented", node_id, "colorbar")
        self._mark(cb, "consumed", node_id, "Colorbar")
        if getattr(ax, "patch", None) is not None:
            self._mark(ax.patch, "internal", node_id)
        label = self._label_text(cb)
        content, typography, _geometry, extra = (
            self._text_state(label) if label is not None else (None, None, None, {})
        )
        extra.pop("geometry", None)
        extra.pop("appearance", None)
        editability: dict[str, dict[str, str]] = {
            "geometry": {"bbox": "readonly"},
            **extra,
            "text": {"content": "editable"},
        }
        return Node(
            id=node_id,
            role="colorbar",
            label=(content.content if content is not None else "") or "Colorbar",
            components=Components(
                geometry=Geometry(bbox=self._bbox(ax)),
                text=content,
                typography=typography,
            ),
            editability=editability,
        )

    def _reflect_panel(self, ax: Any, prefix: str) -> Node:
        node_id = self._bind(prefix, ax)
        self._mark(ax, "represented", node_id)
        if getattr(ax, "patch", None) is not None:
            self._mark(ax.patch, "internal", node_id, "axes.patch")
        consumed: set[int] = set()
        kids: list[Node] = []
        for name, axis in (("x", ax.xaxis), ("y", ax.yaxis)):
            kids.append(
                self._reflect_axis(axis, name, ax, consumed, f"{prefix}/axis/{name}")
            )
        title = ax.title
        if title is not None and title.get_text():
            kids.append(self._reflect_text(title, f"{prefix}/title", "title", "Title"))
        series_i = 0
        for container in list(getattr(ax, "containers", []) or []):
            kids.append(
                self._reflect_container(
                    container, consumed, f"{prefix}/series/{series_i}"
                )
            )
            series_i += 1
        ticks = dict(zip(ax.get_xticks(), (t.get_text() for t in ax.get_xticklabels())))
        for group in _box_groups(ax):
            kids.append(self._reflect_box(group, consumed, f"{prefix}/series/{series_i}", ticks))
            series_i += 1
        for line in list(ax.lines):
            if id(line) in consumed:
                continue
            kids.append(self._reflect_line(line, f"{prefix}/series/{series_i}"))
            series_i += 1
        for coll in list(ax.collections):
            if id(coll) in consumed:
                continue
            kids.append(self._reflect_collection(coll, f"{prefix}/series/{series_i}"))
            series_i += 1
        for patch in list(getattr(ax, "patches", []) or []):
            if id(patch) in consumed:
                continue
            kids.append(self._reflect_patch(patch, f"{prefix}/series/{series_i}"))
            consumed.add(id(patch))
            series_i += 1
        for image in list(getattr(ax, "images", []) or []):
            if id(image) in consumed:
                continue
            kids.append(self._reflect_image(image, f"{prefix}/series/{series_i}"))
            consumed.add(id(image))
            series_i += 1
        anno_i = 0
        for text in list(getattr(ax, "texts", []) or []):
            if id(text) in consumed or not isinstance(text, MplText):
                continue
            if not (text.get_text() or "").strip():
                self._mark(text, "internal", prefix, "empty-text")
                consumed.add(id(text))
                continue
            kids.append(
                self._reflect_text(
                    text, f"{prefix}/annotation/{anno_i}", "annotation", "Annotation"
                )
            )
            consumed.add(id(text))
            anno_i += 1
        legend = ax.get_legend()
        if legend is not None:
            kids.append(self._reflect_legend(legend, consumed, f"{prefix}/legend"))
        xmin, xmax = (float(v) for v in ax.get_xlim())
        ymin, ymax = (float(v) for v in ax.get_ylim())
        face = _scalar_hex(ax.get_facecolor())
        if _is_secondary(ax):
            # Its box and limits follow the parent axes; only its axis is its own.
            return Node(
                id=node_id,
                role="panel",
                label="Secondary axis",
                children=kids,
                components=Components(
                    geometry=Geometry(bbox=self._bbox(ax)),
                    layout=Layout(xMin=xmin, xMax=xmax, yMin=ymin, yMax=ymax),
                ),
                editability={
                    "geometry": {"bbox": "readonly"},
                    "layout": {k: "readonly" for k in ("xMin", "xMax", "yMin", "yMax")},
                },
            )
        return Node(
            id=node_id,
            role="panel",
            label="Axes",
            children=kids,
            components=Components(
                geometry=Geometry(bbox=self._bbox(ax)),
                layout=Layout(xMin=xmin, xMax=xmax, yMin=ymin, yMax=ymax),
                fill=Fill(color=face),
            ),
            editability={
                "geometry": {"bbox": "editable"},
                "layout": {
                    "xMin": "editable",
                    "xMax": "editable",
                    "yMin": "editable",
                    "yMax": "editable",
                },
                "fill": {"color": "editable" if face else "readonly"},
            },
        )

    def _reflect_axis(
        self, axis: Any, name: str, ax: Any, consumed: set[int], node_id: str
    ) -> Node:
        self._bind(node_id, axis)
        self._mark(axis, "represented", node_id, f"{name}axis")
        for spine_name, spine in ax.spines.items():
            owned = (spine_name in {"bottom", "top"} and name == "x") or (
                spine_name in {"left", "right"} and name == "y"
            )
            if owned:
                self._mark(spine, "consumed", node_id, f"spine:{spine_name}")
                consumed.add(id(spine))
        for tick in axis.get_major_ticks() + axis.get_minor_ticks():
            for part in (
                tick.tick1line,
                tick.tick2line,
                tick.label1,
                tick.label2,
                tick.gridline,
            ):
                if part is not None:
                    self._mark(part, "consumed", node_id, "tick")
                    consumed.add(id(part))
        label = axis.get_label()
        text = Text(content="")
        typography = None
        geometry = Geometry()
        editability: dict[str, dict[str, str]] = {
            "text": {"content": "editable"},
            "typography": {
                "family": "editable",
                "size": "editable",
                "weight": "editable",
                "style": "editable",
                "color": "editable",
            },
        }
        if label is not None:
            self._mark(label, "consumed", node_id, "axis-label")
            consumed.add(id(label))
            text, typography, geometry, extra = self._text_state(label)
            editability.update(extra)
        vmin, vmax = (float(v) for v in axis.get_view_interval())
        visible = [(loc, label) for loc, label, in_view in _shown_ticks(axis) if in_view]
        scale = ax.get_xscale() if name == "x" else ax.get_yscale()
        axis_state = Axis(
            min=float(vmin),
            max=float(vmax),
            ticks=[loc for loc, _ in visible],
            tickLabels=[label for _, label in visible],
            format=_axis_format(axis),
            scale=str(scale),
            grid=any(
                tick.gridline.get_visible() for tick in axis.get_major_ticks()
            ),
        )
        editability["axis"] = {
            "min": "editable",
            "max": "editable",
            "ticks": "editable",
            "tickLabels": "editable",
            "format": "editable",
            "scale": "editable",
            "grid": "editable",
        }
        return Node(
            id=node_id,
            role="axis",
            label=f"{name} axis",
            components=Components(
                text=text,
                typography=typography,
                geometry=geometry,
                axis=axis_state,
            ),
            editability=editability,
        )

    def _text_state(
        self, text: MplText
    ) -> tuple[Text, Typography, Geometry, dict[str, dict[str, str]]]:
        box = self._bbox(text)
        color = _scalar_hex(text.get_color())
        typography = Typography(
            family=str(text.get_fontname() or "") or None,
            size=float(text.get_fontsize()),
            weight=str(text.get_fontweight()),
            style=str(text.get_fontstyle()),
            color=color,
        )
        extra = {
            "typography": {
                "family": "editable",
                "size": "editable",
                "weight": "editable",
                "style": "editable",
                "color": "editable" if color else "readonly",
            },
            "appearance": {
                "visible": "editable",
                "opacity": "editable",
                "zIndex": "editable",
            },
        }
        if box is not None:
            extra["geometry"] = {"bbox": "editable"}
        return (
            Text(content=text.get_text() or ""),
            typography,
            Geometry(bbox=box),
            extra,
        )

    def _reflect_text(self, text: MplText, node_id: str, role: str, label: str) -> Node:
        self._bind(node_id, text)
        self._mark(text, "represented", node_id, "Text")
        content, typography, geometry, extra = self._text_state(text)
        extra["text"] = {"content": "editable"}
        stroke = None
        arrow = text.arrow_patch if isinstance(text, Annotation) else None
        if arrow is not None:
            # The arrow is part of its annotation: its stroke, and clickable.
            self._mark(arrow, "consumed", node_id, "arrow")
            dpi = float(self._fig_of(text).dpi)
            stroke = Stroke(
                color=_scalar_hex(arrow.get_edgecolor()),
                width=_pt_to_px(float(arrow.get_linewidth()), dpi),
                opacity=_alpha(arrow),
            )
            extra["stroke"] = {
                "color": "editable" if stroke.color else "readonly",
                "width": "editable",
                "opacity": "editable",
            }
        return Node(
            id=node_id,
            role=role,  # type: ignore[arg-type]
            label=label,
            components=Components(
                text=content,
                typography=typography,
                stroke=stroke,
                geometry=geometry,
                appearance=Appearance(
                    visible=bool(text.get_visible()),
                    opacity=_alpha(text),
                    zIndex=float(text.get_zorder()),
                ),
            ),
            editability=extra,
        )

    def _reflect_line(self, line: Line2D, node_id: str) -> Node:
        self._bind(node_id, line)
        self._mark(line, "represented", node_id, "Line2D")
        color = _scalar_hex(line.get_color())
        dpi = float(self._fig_of(line).dpi)
        width = _pt_to_px(float(line.get_linewidth()), dpi)
        dash = _line_dash(line, dpi)
        stroke = Stroke(color=color, width=width, opacity=_alpha(line), dash=dash)
        marker = self._marker_of(line)
        label = _public(line.get_label()) or "Series"
        return Node(
            id=node_id,
            role="series",
            label=label,
            components=Components(
                stroke=stroke,
                marker=marker,
                text=Text(content="" if str(label).startswith("_") else label),
                geometry=Geometry(bbox=self._bbox(line)),
                appearance=Appearance(
                    visible=bool(line.get_visible()),
                    opacity=_alpha(line),
                    zIndex=float(line.get_zorder()),
                ),
            ),
            editability={
                "stroke": {
                    "color": "editable" if color else "readonly",
                    "width": "editable",
                    "opacity": "editable",
                    "dash": "editable",
                },
                "marker": {
                    "shape": "editable",
                    "size": "editable",
                    "color": "editable" if marker.color else "readonly",
                },
                "text": {"content": "editable"},
                "appearance": {
                    "visible": "editable",
                    "opacity": "editable",
                    "zIndex": "editable",
                },
            },
        )

    def _marker_of(self, line: Line2D) -> Marker:
        raw = line.get_marker()
        if raw in (None, "None", "none", ""):
            shape = "none"
        else:
            shape = str(raw)
        face = _scalar_hex(line.get_markerfacecolor())
        return Marker(shape=shape, size=float(line.get_markersize()), color=face)

    def _reflect_collection(self, coll: Collection, node_id: str) -> Node:
        self._bind(node_id, coll)
        self._mark(coll, "represented", node_id, type(coll).__name__)
        dpi = float(self._fig_of(coll).dpi)
        face = _uniform_hex(coll.get_facecolor())
        edge = _uniform_hex(coll.get_edgecolor())
        width = _uniform_width_px([coll], dpi)
        fill_state = "editable" if face else "readonly"
        stroke_state = "editable" if edge else "readonly"
        width_state = "editable" if width is not None else "readonly"
        label = _series_label(coll)
        marker = None
        extra: dict[str, dict[str, str]] = {}
        if _is_scatter(coll):
            # One marker per offset: its points are hit on the SVG.
            coll.set_gid(artist_gid(node_id))
        sizes = _uniform_sizes(coll)
        if sizes is not None:
            marker = Marker(size=math.sqrt(sizes), color=face)
            extra["marker"] = {
                "size": "editable",
                "color": "editable" if face else "readonly",
            }
        return Node(
            id=node_id,
            role="series",
            label=label or "Series",
            components=Components(
                fill=Fill(color=face, opacity=_alpha(coll)),
                stroke=Stroke(color=edge, width=width, opacity=_alpha(coll)),
                marker=marker,
                text=Text(content=label),
                geometry=Geometry(bbox=self._bbox(coll)),
                appearance=Appearance(
                    visible=bool(coll.get_visible()),
                    opacity=_alpha(coll),
                    zIndex=float(coll.get_zorder()),
                ),
            ),
            editability={
                "fill": {
                    "color": fill_state,
                    "opacity": "editable" if face else "readonly",
                },
                "stroke": {
                    "color": stroke_state,
                    "width": width_state,
                    "opacity": "editable",
                },
                "text": {"content": "editable"},
                "appearance": {
                    "visible": "editable",
                    "opacity": "editable",
                    "zIndex": "editable",
                },
                **extra,
            },
        )

    def _reflect_patch(self, patch: Patch, node_id: str, label: str = "Shape") -> Node:
        """A free-standing patch: axvspan/axhspan, hist(histtype='step'), a pie wedge."""
        self._bind(node_id, patch)
        self._mark(patch, "represented", node_id, type(patch).__name__)
        dpi = float(self._fig_of(patch).dpi)
        face = _scalar_hex(patch.get_facecolor()) if patch.get_fill() else None
        edge = _scalar_hex(patch.get_edgecolor())
        width = _pt_to_px(float(patch.get_linewidth()), dpi)
        name = _series_label(patch)
        return Node(
            id=node_id,
            role="series",
            label=name or label,
            components=Components(
                fill=Fill(color=face, opacity=_alpha(patch)),
                stroke=Stroke(color=edge, width=width, opacity=_alpha(patch)),
                text=Text(content=name),
                geometry=Geometry(bbox=self._bbox(patch)),
                appearance=Appearance(
                    visible=bool(patch.get_visible()),
                    opacity=_alpha(patch),
                    zIndex=float(patch.get_zorder()),
                ),
            ),
            editability={
                "fill": {
                    "color": "editable" if face else "readonly",
                    "opacity": "editable" if face else "readonly",
                },
                "stroke": {
                    "color": "editable" if edge else "readonly",
                    "width": "editable",
                    "opacity": "editable",
                },
                "text": {"content": "editable"},
                "appearance": {
                    "visible": "editable",
                    "opacity": "editable",
                    "zIndex": "editable",
                },
            },
        )

    def _reflect_box(
        self, group: _BoxGroup, consumed: set[int], node_id: str, ticks: dict[Any, str]
    ) -> Node:
        """One box of a boxplot: outline, fill, fliers and name edit together."""
        self._bind(node_id, group)
        self._mark(group.box or group[0], "represented", node_id, "boxplot")
        for artist in group:
            consumed.add(id(artist))
            self._mark(artist, "consumed", node_id, type(artist).__name__)
        dpi = float(self._fig_of(group).dpi)
        outline = group.outline()
        edges = [
            a.get_color() if isinstance(a, Line2D) else a.get_edgecolor() for a in outline
        ]
        color = _uniform_hex(edges)
        width = _uniform_width_px(outline, dpi)
        box = group.box
        face = (
            _scalar_hex(box.get_facecolor())
            if isinstance(box, Patch) and box.get_fill()
            else None
        )
        fliers = group.part("fliers")
        marker = self._marker_of(fliers[0]) if fliers else None
        name = _series_label(group)
        median = group.part("medians")
        position = None
        if median:
            xs = median[0].get_xdata()
            position = float(sum(xs) / len(xs)) if len(xs) else None
        tick = next(
            (text for loc, text in ticks.items() if position is not None and abs(loc - position) < 1e-9),
            "",
        )
        label = name or tick or f"Box {group_index(node_id) + 1}"
        editability: dict[str, dict[str, str]] = {
            "stroke": {
                "color": "editable" if color else "readonly",
                "width": "editable" if width is not None else "readonly",
                "opacity": "editable",
                "dash": "editable",
            },
            "text": {"content": "editable"},
            "appearance": {"visible": "editable", "opacity": "editable", "zIndex": "editable"},
        }
        if isinstance(box, Patch):
            editability["fill"] = {
                "color": "editable" if face else "readonly",
                "opacity": "editable" if face else "readonly",
            }
        if marker is not None:
            editability["marker"] = {
                "shape": "editable",
                "size": "editable",
                "color": "editable" if marker.color else "readonly",
            }
        first = box or group[0]
        return Node(
            id=node_id,
            role="series",
            label=label,
            components=Components(
                stroke=Stroke(color=color, width=width, opacity=_alpha(first)),
                fill=Fill(color=face, opacity=_alpha(first)) if isinstance(box, Patch) else None,
                marker=marker,
                text=Text(content=name),
                geometry=Geometry(bbox=self._union_bbox(list(group))),
                appearance=Appearance(
                    visible=all(bool(a.get_visible()) for a in group),
                    opacity=_alpha(first),
                    zIndex=float(first.get_zorder()),
                ),
            ),
            editability=editability,
        )

    def _reflect_image(self, image: AxesImage, node_id: str) -> Node:
        self._bind(node_id, image)
        self._mark(image, "represented", node_id, type(image).__name__)
        return Node(
            id=node_id,
            role="series",
            label=_series_label(image) or "Image",
            components=Components(
                geometry=Geometry(bbox=self._bbox(image)),
                appearance=Appearance(
                    visible=bool(image.get_visible()),
                    opacity=_alpha(image),
                    zIndex=float(image.get_zorder()),
                ),
            ),
            editability={
                "appearance": {
                    "visible": "editable",
                    "opacity": "editable",
                    "zIndex": "editable",
                },
            },
        )

    def _reflect_container(
        self, container: Any, consumed: set[int], node_id: str
    ) -> Node:
        self._bind(node_id, container)
        kind = type(container).__name__
        self._mark(container, "represented", node_id, kind)
        members = _iter_artists(container)
        for member in members:
            consumed.add(id(member))
            self._mark(member, "consumed", node_id, type(member).__name__)
        label = _series_label(container) or "Series"
        box = self._union_bbox(members)
        line = next((m for m in members if isinstance(m, Line2D)), None)
        if line is None and isinstance(container, ErrorbarContainer):
            return self._reflect_bare_errorbar(container, members, node_id, label, box)
        if line is not None:
            dpi = float(self._fig_of(line).dpi)
            color = _scalar_hex(line.get_color())
            width = _uniform_width_px(members, dpi)
            dash = _line_dash(line, dpi)
            extra: dict[str, dict[str, str]] = {}
            marker = None
            text = None
            if isinstance(container, ErrorbarContainer):
                data = _errorbar_parts(container)[0]
                if data is not None:
                    box = self._bbox(data) or box
                    marker = self._marker_of(data)
                    extra["marker"] = {
                        "shape": "editable",
                        "size": "editable",
                        "color": "editable" if marker.color else "readonly",
                    }
                text = Text(content=_series_label(container))
                extra["text"] = {"content": "editable"}
            return Node(
                id=node_id,
                role="series",
                label=label,
                components=Components(
                    stroke=Stroke(
                        color=color, width=width, opacity=_alpha(line), dash=dash
                    ),
                    marker=marker,
                    text=text,
                    geometry=Geometry(bbox=box),
                    appearance=Appearance(
                        visible=bool(line.get_visible()),
                        opacity=_alpha(line),
                        zIndex=float(line.get_zorder()),
                    ),
                ),
                editability={
                    "stroke": {
                        "color": "editable" if color else "readonly",
                        "width": "editable" if width is not None else "readonly",
                        "opacity": "editable",
                        "dash": "editable",
                    },
                    "appearance": {
                        "visible": "editable",
                        "opacity": "editable",
                        "zIndex": "editable",
                    },
                    **extra,
                },
            )
        faces = [m.get_facecolor() for m in members if hasattr(m, "get_facecolor")]
        face = _uniform_hex(faces)
        fill_state = "editable" if face else "readonly"
        opacity = _alpha(members[0]) if members else 1.0
        patches = [m for m in members if isinstance(m, Patch)]
        stroke = None
        bar_extra: dict[str, dict[str, str]] = {}
        if patches:
            dpi = float(self._fig_of(patches[0]).dpi)
            edge = _uniform_hex([p.get_edgecolor() for p in patches])
            width = _uniform_width_px(patches, dpi)
            stroke = Stroke(color=edge, width=width, opacity=opacity)
            bar_extra["stroke"] = {
                "color": "editable" if edge else "readonly",
                "width": "editable" if width is not None else "readonly",
                "opacity": "editable",
            }
        if isinstance(container, BarContainer):
            bar_extra["text"] = {"content": "editable"}
        return Node(
            id=node_id,
            role="series",
            label=label,
            components=Components(
                fill=Fill(color=face, opacity=opacity),
                stroke=stroke,
                text=Text(content=_series_label(container))
                if isinstance(container, BarContainer)
                else None,
                geometry=Geometry(bbox=box),
                appearance=Appearance(
                    visible=all(
                        bool(m.get_visible())
                        for m in members
                        if hasattr(m, "get_visible")
                    ),
                    opacity=opacity,
                    zIndex=float(members[0].get_zorder())
                    if members and hasattr(members[0], "get_zorder")
                    else None,
                ),
            ),
            editability={
                "fill": {"color": fill_state, "opacity": fill_state},
                "appearance": {
                    "visible": "editable",
                    "opacity": "editable",
                    "zIndex": "editable",
                },
                **bar_extra,
            },
        )

    def _union_bbox(self, artists: list[Any]) -> BBox | None:
        boxes = [
            box
            for box in (self._bbox(a) for a in artists if hasattr(a, "get_window_extent"))
            if box is not None and (box.w > 0 or box.h > 0)
        ]
        if not boxes:
            return None
        x0 = min(b.x for b in boxes)
        y0 = min(b.y for b in boxes)
        x1 = max(b.x + b.w for b in boxes)
        y1 = max(b.y + b.h for b in boxes)
        return BBox(x0, y0, x1 - x0, y1 - y0)

    def _reflect_bare_errorbar(
        self, container: Any, members: list[Any], node_id: str, label: str, box: Any
    ) -> Node:
        """``errorbar(fmt="none")``: bars (and caps) with no data line."""
        bars = [m for m in members if isinstance(m, Collection)]
        dpi = float(self._fig_of(bars[0]).dpi) if bars else 72.0
        color = _uniform_hex([c for b in bars for c in b.get_edgecolor()]) if bars else None
        width = _uniform_width_px(bars, dpi)
        opacity = _alpha(bars[0]) if bars else 1.0
        return Node(
            id=node_id,
            role="series",
            label=label,
            components=Components(
                stroke=Stroke(color=color, width=width, opacity=opacity),
                text=Text(content=_series_label(container)),
                geometry=Geometry(bbox=box),
                appearance=Appearance(
                    visible=all(bool(b.get_visible()) for b in bars),
                    opacity=opacity,
                    zIndex=float(bars[0].get_zorder()) if bars else None,
                ),
            ),
            editability={
                "stroke": {
                    "color": "editable" if color else "readonly",
                    "width": "editable" if width is not None else "readonly",
                    "opacity": "editable",
                },
                "text": {"content": "editable"},
                "appearance": {
                    "visible": "editable",
                    "opacity": "editable",
                    "zIndex": "editable",
                },
            },
        )

    def _reflect_legend(self, legend: Legend, consumed: set[int], node_id: str) -> Node:
        self._bind(node_id, legend)
        self._mark(legend, "represented", node_id, "Legend")
        handles = list(getattr(legend, "legend_handles", []) or [])
        texts = list(getattr(legend, "texts", []) or [])
        for item in handles + texts:
            consumed.add(id(item))
            self._mark(item, "consumed", node_id, type(item).__name__)
        if getattr(legend, "legendPatch", None) is not None:
            self._mark(legend.legendPatch, "consumed", node_id, "legendPatch")
        frame = legend.get_frame()
        face = _scalar_hex(frame.get_facecolor()) if frame is not None else None
        return Node(
            id=node_id,
            role="legend",
            label="Legend",
            components=Components(
                geometry=Geometry(bbox=self._bbox(legend)),
                fill=Fill(
                    color=face, opacity=_alpha(frame) if frame is not None else None
                ),
                appearance=Appearance(
                    visible=bool(legend.get_visible()),
                    zIndex=float(legend.get_zorder()),
                ),
            ),
            editability={
                "geometry": {"bbox": "editable"},
                "fill": {"color": "editable" if face else "readonly"},
                "appearance": {"visible": "editable", "zIndex": "editable"},
            },
        )

    def _census_unknown(self, fig: Any) -> None:
        seen = {row.ref for row in self._diagnostics.traversal}

        def walk(obj: Any) -> None:
            if obj is None:
                return
            ref = f"artist:{id(obj)}"
            if ref not in seen:
                self._diagnostics.traversal.append(
                    TraversalEntry(
                        ref=ref, status="unsupported", detail=type(obj).__name__
                    )
                )
                seen.add(ref)
            children = getattr(obj, "get_children", None)
            if not callable(children):
                return
            try:
                items = children()
            except Exception:
                return
            for child in items:
                walk(child)

        walk(fig)

    def diagnostics(self) -> Diagnostics:
        return self._diagnostics

    def workbench_extras(self) -> dict[str, Any]:
        """Host-only path overlays and tabular series data. Not Core Scene."""
        paths: dict[str, list[dict[str, float]]] = {}
        datasets: list[dict[str, Any]] = []
        datum_points: dict[str, list[dict[str, float] | None]] = {}
        for node_id, handle in self._handles.items():
            obj = _data_line(handle)
            if obj is None:
                continue
            path = self._line_path(obj)
            if len(path) >= 2:
                paths[node_id] = path
            dataset = self._line_dataset(node_id, obj, handle.get_label())
            if dataset is not None:
                datasets.append(dataset)
                datum_points[node_id] = self._datum_points(obj)
        return {
            "paths": paths,
            "datasets": datasets,
            # Apart from ``datasets``: a saved document recognises its figure by
            # those values, and a layout change must not break the match.
            "datumPoints": datum_points,
            "hitBoxes": {
                **self._tick_label_boxes(),
                **self._errorbar_boxes(),
                **self._bar_boxes(),
                **self._box_boxes(),
                **self._arrow_boxes(),
            },
            "figureDpi": {
                node_id: float(artist.dpi)
                for node_id, artist in self._handles.items()
                if isinstance(artist, Figure)
            },
        }

    def _tick_label_boxes(self) -> dict[str, list[dict[str, float]]]:
        """Where each axis' tick labels are, so a click on them selects the axis.

        The axis node's own box is its label, which a drag moves; tick labels
        only need to be clickable, so they travel as host-only hit boxes.
        """
        boxes: dict[str, list[dict[str, float]]] = {}
        for node_id, handle in self._handles.items():
            if not isinstance(handle, MplAxis):
                continue
            found = []
            for tick in handle.get_major_ticks():
                for label in (tick.label1, tick.label2):
                    if not (label.get_visible() and label.get_text()):
                        continue
                    box = self._bbox(label)
                    if box is not None and box.w > 0 and box.h > 0:
                        found.append(box)
            if found:
                x0 = min(b.x for b in found)
                y0 = min(b.y for b in found)
                x1 = max(b.x + b.w for b in found)
                y1 = max(b.y + b.h for b in found)
                boxes[node_id] = [{"x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0}]
        return boxes

    def _box_boxes(self) -> dict[str, list[dict[str, float]]]:
        """A box of a boxplot is hit anywhere from whisker to whisker."""
        boxes: dict[str, list[dict[str, float]]] = {}
        for node_id, handle in self._handles.items():
            if isinstance(handle, _BoxGroup):
                box = self._union_bbox([a for a in handle if a.get_visible()])
                if box is not None:
                    boxes[node_id] = [{"x": box.x, "y": box.y, "w": box.w, "h": box.h}]
        return boxes

    def _arrow_boxes(self) -> dict[str, list[dict[str, float]]]:
        """Small boxes along each annotation arrow, so its shaft and head are clickable."""
        boxes: dict[str, list[dict[str, float]]] = {}
        for node_id, handle in self._handles.items():
            arrow = handle.arrow_patch if isinstance(handle, Annotation) else None
            if arrow is None or not (handle.get_visible() and arrow.get_visible()):
                continue
            fig = self._fig_of(handle)
            self._ensure_drawn(fig)
            width, height = fig.bbox.width, fig.bbox.height
            try:
                path = arrow.get_path()
                # FancyArrowPatch keeps its path in display coordinates.
                vertices = arrow.get_transform().transform(path.vertices)
            except Exception:
                continue
            if width <= 0 or height <= 0 or len(vertices) < 2:
                continue
            pad = 4 * fig.dpi / 72
            found = []
            for (x0, y0), (x1, y1) in zip(vertices[:-1], vertices[1:]):
                steps = max(1, int(math.hypot(x1 - x0, y1 - y0) // (2 * pad)))
                for k in range(steps):
                    ax_, ay = x0 + (x1 - x0) * k / steps, y0 + (y1 - y0) * k / steps
                    bx, by = x0 + (x1 - x0) * (k + 1) / steps, y0 + (y1 - y0) * (k + 1) / steps
                    left, right = min(ax_, bx) - pad, max(ax_, bx) + pad
                    low, high = min(ay, by) - pad, max(ay, by) + pad
                    found.append(
                        {
                            "x": left / width,
                            "y": 1 - high / height,
                            "w": (right - left) / width,
                            "h": (high - low) / height,
                        }
                    )
            if found:
                boxes[node_id] = found
        return boxes

    def _bar_boxes(self) -> dict[str, list[dict[str, float]]]:
        """Each bar of a bar or hist series, so the gaps between bars stay empty."""
        boxes: dict[str, list[dict[str, float]]] = {}
        for node_id, handle in self._handles.items():
            if not isinstance(handle, BarContainer):
                continue
            found = [
                {"x": box.x, "y": box.y, "w": box.w, "h": box.h}
                for box in (
                    self._bbox(patch)
                    for patch in handle.patches
                    if patch.get_visible()
                )
                if box is not None and box.w > 0 and box.h > 0
            ]
            if found:
                boxes[node_id] = found
        return boxes

    def _errorbar_boxes(self) -> dict[str, list[dict[str, float]]]:
        """One thin box per error bar, so a click on a bar or cap selects its series."""
        boxes: dict[str, list[dict[str, float]]] = {}
        for node_id, handle in self._handles.items():
            if not isinstance(handle, ErrorbarContainer):
                continue
            data, caps = _errorbar_parts(handle)
            ax = data.axes if data is not None else None
            fig = self._fig_of(data) if data is not None else None
            lines = getattr(handle, "lines", None) or ()
            if ax is None or fig is None or len(lines) < 3:
                continue
            width, height = fig.bbox.width, fig.bbox.height
            if width <= 0 or height <= 0:
                continue
            # Half the cap width (a cap marker is the cap's full width), and at
            # least a few points either side of a bar without caps.
            cap = max((c.get_markersize() for c in caps if c.get_visible()), default=0)
            pad = max(cap / 2, 3.0) * fig.dpi / 72
            found = []
            for collection in lines[2]:
                if not collection.get_visible():
                    continue
                for segment in collection.get_segments():
                    if len(segment) < 2:
                        continue
                    try:
                        xy = ax.transData.transform(segment)
                    except Exception:
                        continue
                    x0, y0 = xy.min(axis=0) - pad
                    x1, y1 = xy.max(axis=0) + pad
                    found.append(
                        {
                            "x": x0 / width,
                            "y": 1 - y1 / height,
                            "w": (x1 - x0) / width,
                            "h": (y1 - y0) / height,
                        }
                    )
            if found:
                boxes[node_id] = found
        return boxes

    def _line_path(self, line: Line2D) -> list[dict[str, float]]:
        ax = line.axes
        fig = self._fig_of(line)
        if ax is None or fig is None:
            return []
        try:
            xy = line.get_xydata()
        except Exception:
            return []
        if xy is None or len(xy) < 2:
            return []
        try:
            display = ax.transData.transform(xy)
            figure_xy = fig.transFigure.inverted().transform(display)
        except Exception:
            return []
        points: list[dict[str, float]] = []
        for x, y in figure_xy:
            xf, yf = float(x), float(y)
            if not (math.isfinite(xf) and math.isfinite(yf)):
                continue
            points.append({"x": xf, "y": 1.0 - yf})
        if len(points) > 400:
            step = len(points) / 400.0
            points = [points[int(i * step)] for i in range(400)]
        return points

    def _line_rows(self, line: Line2D) -> list[tuple[float, float]]:
        """The finite data points of ``line``: the rows of its data table."""
        try:
            xs = [float(v) for v in line.get_xdata()]
            ys = [float(v) for v in line.get_ydata()]
        except Exception:
            return []
        return [
            (x, y)
            for x, y in zip(xs, ys, strict=False)
            if math.isfinite(x) and math.isfinite(y)
        ]

    def _datum_points(self, line: Line2D) -> list[dict[str, float] | None]:
        """Each table row's place on the figure (fractions, y down).

        The SVG path cannot tell: Matplotlib drops vertices of a dense line,
        adds some to a step line and draws none for markers alone. ``None`` is
        a row the axis scale cannot place.
        """
        to_figure = line.get_transform() - self._fig_of(line).transFigure
        return [
            {"x": float(x), "y": 1.0 - float(y)}
            if math.isfinite(x) and math.isfinite(y)
            else None
            for x, y in to_figure.transform(self._line_rows(line))
        ]

    def _line_dataset(
        self, node_id: str, line: Line2D, label: str | None = None
    ) -> dict[str, Any] | None:
        pairs = self._line_rows(line)
        if not pairs:
            return None
        ax = line.axes
        x_name = (ax.get_xlabel() if ax is not None else "") or "x"
        y_name = (ax.get_ylabel() if ax is not None else "") or "y"
        return {
            "nodeId": node_id,
            "label": label or line.get_label() or "Series",
            "columns": [
                {"name": x_name, "values": [p[0] for p in pairs]},
                {"name": y_name, "values": [p[1] for p in pairs]},
            ],
        }

    def render(self) -> View:
        from io import StringIO

        import matplotlib as mpl

        buf = StringIO()
        # Scene boxes are figure fractions, so the preview must be the whole figure.
        # rc ``savefig.bbox: tight`` would crop it and shift every overlay; a
        # ``bbox_inches=None`` argument falls back to that rc, so override the rc.
        with mpl.rc_context({"savefig.bbox": "standard"}):
            self._fig.savefig(buf, format="svg")
        return View(kind="svg", svg=buf.getvalue())

    def export(self, fmt: str) -> bytes:
        from io import BytesIO

        kind = fmt.lower().lstrip(".")
        if kind not in {"svg", "pdf", "png"}:
            raise ValueError(f"unsupported export format {fmt}")
        buf = BytesIO()
        self._fig.savefig(buf, format=kind)
        return buf.getvalue()

    def render_pdf(self) -> bytes:
        return self.export("pdf")

    def _label_text(self, handle: Any) -> MplText | None:
        if isinstance(handle, MplText):
            return handle
        if isinstance(handle, Colorbar):
            long = handle.ax.yaxis if handle.orientation == "vertical" else handle.ax.xaxis
            return long.label
        if isinstance(handle, MplAxis):
            label = handle.get_label()
            return label if isinstance(label, MplText) else None
        return None

    def _apply_bbox(self, handle: Any, box: BBox) -> None:
        if isinstance(handle, Legend):
            self._apply_legend_bbox(handle, box)
            return
        if isinstance(handle, Axes):
            self._apply_panel_bbox(handle, box)
            return
        text = self._label_text(handle)
        if text is not None:
            self._translate_text(text, box)
            return
        raise ValueError(f"no bbox setter for {type(handle).__name__}")

    def _apply_legend_bbox(self, legend: Legend, box: BBox) -> None:
        fig = self._fig_of(legend)
        if hasattr(legend, "set_in_layout"):
            legend.set_in_layout(False)
        # Agg and SVG can measure text differently. Translate the anchor box
        # without changing which edge of the legend is attached to it.
        self._ensure_drawn(fig)
        renderer = fig.canvas.get_renderer()
        extent = legend.get_window_extent(renderer)
        anchor = legend.get_bbox_to_anchor()
        if legend._loc == Legend.codes["best"]:
            # Freeze the candidate chosen by Matplotlib before moving it.
            def distance(code: int) -> float:
                x, y = legend._get_anchored_bbox(code, extent, anchor, renderer)
                return (x - extent.x0) ** 2 + (y - extent.y0) ** 2

            loc = min((c for c in Legend.codes.values() if c), key=distance)
            if hasattr(legend, "set_loc"):
                legend.set_loc(loc)
            else:
                legend._loc = loc
        inverse = fig.transFigure.inverted()
        current = extent.transformed(inverse)
        moved = anchor.transformed(inverse).translated(
            box.x - current.x0, 1.0 - box.y - current.y1
        )
        legend.set_bbox_to_anchor(moved, transform=fig.transFigure)

    def _apply_panel_bbox(self, ax: Axes, box: BBox) -> None:
        if hasattr(ax, "set_in_layout"):
            ax.set_in_layout(False)
        x = box.x
        y_up = 1.0 - box.y - box.h
        w, h = box.w, box.h
        for _ in range(3):
            ax.set_position([x, y_up, w, h])
            self._ensure_drawn(self._fig_of(ax))
            actual = self._bbox(ax)
            if actual is None:
                return
            dx = box.x - actual.x
            dy_down = box.y - actual.y
            dw = box.w - actual.w
            dh = box.h - actual.h
            if max(abs(dx), abs(dy_down), abs(dw), abs(dh)) < 1e-3:
                return
            x += dx
            y_up -= dy_down
            w += dw
            h += dh

    def _freeze_text_pos(self, text: MplText) -> None:
        if hasattr(text, "set_in_layout"):
            text.set_in_layout(False)
        ax = text.axes
        if ax is None:
            return
        if text is getattr(ax, "title", None):
            ax._autotitlepos = False
            return
        if text is ax.xaxis.get_label():
            ax.xaxis._autolabelpos = False
        elif text is ax.yaxis.get_label():
            ax.yaxis._autolabelpos = False

    def _nudge_text(self, text: MplText, new_box: BBox) -> bool:
        old = self._bbox(text)
        fig = self._fig_of(text)
        if old is None:
            text.set_transform(fig.transFigure)
            text.set_position((new_box.x, 1.0 - new_box.y))
            return False
        if abs(old.x - new_box.x) < 1e-3 and abs(old.y - new_box.y) < 1e-3:
            return True
        self._ensure_drawn(fig)
        renderer = fig.canvas.get_renderer()
        fig_bb = fig.get_window_extent(renderer)
        dx_px = (new_box.x - old.x) * fig_bb.width
        dy_px = -((new_box.y - old.y) * fig_bb.height)
        trans = text.get_transform()
        x, y = text.get_position()
        disp = trans.transform((x, y))
        nx, ny = trans.inverted().transform((disp[0] + dx_px, disp[1] + dy_px))
        text.set_position((float(nx), float(ny)))
        return False

    def _translate_text(self, text: MplText, new_box: BBox) -> None:
        self._freeze_text_pos(text)
        self._ensure_drawn(self._fig_of(text))
        for _ in range(3):
            if self._nudge_text(text, new_box):
                return
            self._ensure_drawn(self._fig_of(text))

    def _apply_typography(self, text: MplText, prop: str, value: Any) -> None:
        if prop == "size":
            size = parse_size(value)
            if size is None:
                raise ValueError("size")
            text.set_fontsize(size)
        elif prop == "color":
            hex_ = normalize_hex(value)
            if hex_ is None:
                raise ValueError("color")
            text.set_color(hex_)
        elif prop == "family":
            name = parse_name(value)
            if name is None:
                raise ValueError("family")
            text.set_fontname(name)
        elif prop == "weight":
            name = parse_name(value)
            if name is None:
                raise ValueError("weight")
            text.set_fontweight(name)
        elif prop == "style":
            name = parse_name(value)
            if name is None:
                raise ValueError("style")
            text.set_fontstyle(name)
        else:
            raise ValueError(prop)

    def _appearance_targets(self, handle: Any) -> list[Any]:
        if isinstance(handle, _BoxGroup):
            return list(handle)
        if isinstance(handle, (BarContainer, ErrorbarContainer, StemContainer)):
            return [
                item for item in _iter_artists(handle) if hasattr(item, "set_visible")
            ]
        return [handle]

    def _stroke_targets(self, handle: Any) -> list[Any]:
        if isinstance(handle, _BoxGroup):
            return handle.outline()
        if isinstance(handle, Annotation):
            return [handle.arrow_patch] if handle.arrow_patch is not None else []
        if isinstance(handle, (Line2D, Collection, Patch)):
            return [handle]
        if isinstance(handle, BarContainer):
            return [item for item in _iter_artists(handle) if isinstance(item, Patch)]
        if isinstance(handle, (ErrorbarContainer, StemContainer)):
            return [
                item
                for item in _iter_artists(handle)
                if isinstance(item, (Line2D, Collection))
            ]
        return []

    def _fill_targets(self, handle: Any) -> list[Any]:
        if isinstance(handle, _BoxGroup):
            return [handle.box] if isinstance(handle.box, Patch) else []
        if isinstance(handle, Legend):
            frame = handle.get_frame()
            return [frame] if frame is not None else []
        if isinstance(handle, (Figure, Axes)):
            patch = getattr(handle, "patch", None)
            return [patch] if patch is not None else []
        if isinstance(handle, (Collection, Patch)):
            return [handle]
        if isinstance(handle, (BarContainer, ErrorbarContainer, StemContainer)):
            return [
                item
                for item in _iter_artists(handle)
                if hasattr(item, "set_facecolor") and not isinstance(item, Line2D)
            ]
        return []

    def _apply_appearance(self, handle: Any, prop: str, value: Any) -> None:
        targets = self._appearance_targets(handle)
        if not targets:
            raise ValueError(prop)
        if prop == "visible":
            flag = parse_bool(value)
            if flag is None:
                raise ValueError("visible")
            for artist in targets:
                artist.set_visible(flag)
            return
        if prop == "opacity":
            opacity = parse_opacity(value)
            if opacity is None:
                raise ValueError("opacity")
            for artist in targets:
                if hasattr(artist, "set_alpha"):
                    artist.set_alpha(opacity)
            return
        if prop == "zIndex":
            z_index = float(value)
            for artist in targets:
                if hasattr(artist, "set_zorder"):
                    artist.set_zorder(z_index)
            return
        raise ValueError(prop)

    def _apply_stroke(self, artist: Any, prop: str, value: Any) -> None:
        dpi = float(self._fig_of(artist).dpi)
        if prop == "color":
            hex_ = normalize_hex(value)
            if hex_ is None:
                raise ValueError("color")
            if isinstance(artist, (Line2D, FancyArrowPatch)):
                # An arrow's filled head takes the shaft's colour.
                artist.set_color(hex_)
            elif isinstance(artist, Collection) or hasattr(artist, "set_edgecolor"):
                artist.set_edgecolor(hex_)
            else:
                raise ValueError("color")
            return
        if prop == "width":
            size = parse_size(value)
            if size is None:
                raise ValueError("width")
            points = _px_to_pt(size, dpi)
            if isinstance(artist, Collection) or hasattr(artist, "set_linewidth"):
                artist.set_linewidth(points)
            else:
                raise ValueError("width")
            return
        if prop == "opacity":
            opacity = parse_opacity(value)
            if opacity is None:
                raise ValueError("opacity")
            artist.set_alpha(opacity)
            return
        if prop == "dash":
            dash = parse_dash(value)
            if dash is None:
                raise ValueError("dash")
            if not isinstance(artist, Line2D):
                raise ValueError("dash")
            _set_line_dash(artist, dash, dpi)
            return
        raise ValueError(prop)

    def apply(self, command: Command, request_id: str) -> ApplyResult:
        if command.type != "set":
            return not_implemented(request_id, command.type)
        scene = self.reflect()
        err = check_set_command(scene, command, self._rev)
        if err is not None:
            return fail(request_id, err.code, err.message)
        handle = self._handles.get(command.node_id)
        if handle is None:
            return fail(request_id, "unknown_node", command.node_id)
        node = find_node(scene.root, command.node_id)
        previous = (
            _previous_value(node, command.component, command.property)
            if node is not None
            else None
        )
        entry = (
            self._legend_entry(handle)
            if command.component in _LEGEND_COMPONENTS
            else None
        )
        try:
            self._apply_set(handle, command.component, command.property, command.value)
            self._refresh_legend_entry(entry, handle, command.component == "text")
            self._ensure_drawn(self._fig_of(handle))
            result = render_result(self, request_id)
        except Exception as exc:
            if previous is not None:
                try:
                    self._apply_set(
                        handle, command.component, command.property, previous
                    )
                    self._refresh_legend_entry(
                        entry, handle, command.component == "text"
                    )
                except Exception as rollback_error:
                    return fail(
                        request_id,
                        "apply_failed",
                        f"{exc}; rollback failed: {rollback_error}",
                    )
            return fail(request_id, "apply_failed", str(exc))
        self._rev += 1
        result.revision = self._rev
        return ok(request_id, result)

    def _apply_set(self, handle: Any, component: str, prop: str, value: Any) -> None:
        if component == "stroke":
            targets = self._stroke_targets(handle)
            if not targets:
                raise ValueError(prop)
            applied = 0
            last_error: Exception | None = None
            for artist in targets:
                try:
                    self._apply_stroke(artist, prop, value)
                    applied += 1
                except ValueError as exc:
                    last_error = exc
            if applied == 0:
                raise last_error or ValueError(prop)
            if isinstance(handle, ErrorbarContainer):
                self._apply_caps(handle, prop, value)
            return
        if component == "fill":
            targets = self._fill_targets(handle)
            if not targets:
                raise ValueError(prop)
            if prop == "color":
                hex_ = normalize_hex(value)
                if hex_ is None:
                    raise ValueError("color")
                for artist in targets:
                    artist.set_facecolor(hex_)
                return
            if prop == "opacity":
                opacity = parse_opacity(value)
                if opacity is None:
                    raise ValueError("opacity")
                for artist in targets:
                    artist.set_alpha(opacity)
                return
            raise ValueError(prop)
        if component == "marker":
            self._apply_marker(handle, prop, value)
            return
        if component == "text":
            if prop == "content" and isinstance(
                handle, (Line2D, ErrorbarContainer, BarContainer, Collection, Patch, _BoxGroup)
            ):
                _label_owner(handle).set_label(str(value))
                return
            text = self._label_text(handle)
            if text is None or prop != "content":
                raise ValueError(prop)
            if isinstance(handle, Colorbar):
                handle.set_label(str(value))
                return
            text.set_text(str(value))
            if isinstance(handle, MplAxis):
                handle.set_label_text(str(value))
            return
        if component == "typography":
            text = self._label_text(handle)
            if text is None:
                raise ValueError(prop)
            self._apply_typography(text, prop, value)
            return
        if component == "geometry" and prop == "bbox":
            box = parse_bbox(value)
            if box is None:
                raise ValueError("bbox")
            self._apply_bbox(handle, box)
            return
        if component == "layout":
            self._apply_layout(handle, prop, value)
            return
        if component == "axis":
            self._apply_axis(handle, prop, value)
            return
        if component == "appearance":
            self._apply_appearance(handle, prop, value)
            return
        raise ValueError(f"no setter for {component}.{prop}")

    def _apply_caps(self, container: Any, prop: str, value: Any) -> None:
        """Error-bar caps are markers: their colour and thickness are marker edges."""
        caps = _errorbar_parts(container)[1]
        if not caps:
            return
        dpi = float(self._fig_of(caps[0]).dpi)
        for cap in caps:
            if prop == "color":
                hex_ = normalize_hex(value)
                if hex_ is not None:
                    cap.set_markeredgecolor(hex_)
                    cap.set_markerfacecolor(hex_)
            elif prop == "width":
                size = parse_size(value)
                if size is not None:
                    cap.set_markeredgewidth(_px_to_pt(size, dpi))

    def _apply_marker(self, handle: Any, prop: str, value: Any) -> None:
        if isinstance(handle, _BoxGroup):
            fliers = handle.part("fliers")
            if not fliers:
                raise ValueError(prop)
            for flier in fliers:
                self._apply_marker(flier, prop, value)
            return
        if _is_scatter(handle):
            if prop == "size":
                size = parse_size(value)
                if size is None:
                    raise ValueError("size")
                handle.set_sizes([size * size])
                return
            if prop == "color":
                hex_ = normalize_hex(value)
                if hex_ is None:
                    raise ValueError("color")
                handle.set_facecolor(hex_)
                return
            raise ValueError(prop)
        handle = _data_line(handle)
        if handle is None:
            raise ValueError(prop)
        if prop == "shape":
            name = parse_name(value)
            if name is None:
                raise ValueError("shape")
            handle.set_marker("None" if name.lower() == "none" else name)
            return
        if prop == "size":
            size = parse_size(value)
            if size is None:
                raise ValueError("size")
            handle.set_markersize(size)
            return
        if prop == "color":
            hex_ = normalize_hex(value)
            if hex_ is None:
                raise ValueError("color")
            handle.set_markerfacecolor(hex_)
            handle.set_markeredgecolor(hex_)
            return
        raise ValueError(prop)

    def _legend_entry(self, handle: Any) -> tuple[Legend, int] | None:
        """The legend row that shows ``handle``, matched before an edit changes it.

        A label names the row when exactly one row carries it; otherwise a unique
        colour match covers legends built with ``labels=``.
        """
        probe = _data_line(handle) or next(iter(_iter_artists(handle)), None)
        if isinstance(handle, (BarContainer, StemContainer)):
            probe = next(iter(_iter_artists(handle)), None)
        ax = getattr(probe, "axes", None)
        legend = ax.get_legend() if isinstance(ax, Axes) else None
        if legend is None:
            return None
        texts = [text.get_text() for text in legend.texts]
        label = _series_label(handle) or None
        if label and not str(label).startswith("_") and texts.count(label) == 1:
            return legend, texts.index(label)
        color = _primary_hex(handle)
        proxies = list(getattr(legend, "legend_handles", []) or [])
        matches = [
            i
            for i, proxy in enumerate(proxies)
            if color is not None and _primary_hex(proxy) == color
        ]
        return (legend, matches[0]) if len(matches) == 1 else None

    def _refresh_legend_entry(
        self, entry: tuple[Legend, int] | None, handle: Any, relabel: bool
    ) -> None:
        """Redraw one legend row from its artist; the legend's own options stay.

        The row's text follows the artist's label only when the label was edited,
        so ``legend(labels=...)`` text survives style edits.
        """
        if entry is None:
            return
        legend, index = entry
        rows = _legend_rows(legend)
        if index >= len(rows):
            return
        area, text = rows[index]
        handle = _label_owner(handle)
        handler = legend.get_legend_handler(legend.get_legend_handler_map(), handle)
        if handler is None:
            return
        label = handle.get_label() if hasattr(handle, "get_label") else None
        if relabel and label is not None and not str(label).startswith("_"):
            text.set_text(str(label))
        area.get_children().clear()
        proxy = handler.legend_artist(legend, handle, legend._fontsize, area)
        proxies = getattr(legend, "legend_handles", None)
        if isinstance(proxies, list) and index < len(proxies):
            proxies[index] = proxy

    def _apply_layout(self, handle: Any, prop: str, value: Any) -> None:
        if isinstance(handle, Figure):
            size = parse_size(value)
            if size is None:
                raise ValueError(prop)
            width, height = (float(v) for v in handle.get_size_inches())
            if prop == "width":
                handle.set_size_inches(size, height, forward=True)
                return
            if prop == "height":
                handle.set_size_inches(width, size, forward=True)
                return
            raise ValueError(prop)
        if isinstance(handle, Axes):
            if not is_finite_number(value):
                raise ValueError(prop)
            number = float(value)
            xmin, xmax = (float(v) for v in handle.get_xlim())
            ymin, ymax = (float(v) for v in handle.get_ylim())
            if prop == "xMin":
                _set_limits(handle, "x", number, xmax)
                return
            if prop == "xMax":
                _set_limits(handle, "x", xmin, number)
                return
            if prop == "yMin":
                _set_limits(handle, "y", number, ymax)
                return
            if prop == "yMax":
                _set_limits(handle, "y", ymin, number)
                return
            raise ValueError(prop)
        raise ValueError(prop)

    def _apply_axis(self, handle: Any, prop: str, value: Any) -> None:
        if not isinstance(handle, MplAxis):
            raise ValueError(prop)
        ax = handle.axes
        if ax is None:
            raise ValueError(prop)
        name = _axis_name(handle, ax)
        if prop == "grid":
            flag = parse_bool(value)
            if flag is None:
                raise ValueError("grid")
            ax.grid(flag, which="major", axis=name)
            return
        if prop in {"min", "max"}:
            if not is_finite_number(value):
                raise ValueError(prop)
            number = float(value)
            lo, hi = (float(v) for v in handle.get_view_interval())
            if prop == "min":
                lo = number
            else:
                hi = number
            _set_limits(ax, name, lo, hi)
            return
        if prop == "ticks":
            ticks = parse_ticks(value)
            if ticks is None:
                raise ValueError("ticks")
            handle.set_ticks(ticks)
            return
        if prop == "tickLabels":
            labels = parse_tick_labels(value)
            if labels is None:
                raise ValueError("Tick labels must be a list of text values.")
            if not labels:
                _set_axis_formatter(handle, "auto")
                return
            ticks = _axis_ticks(handle)
            visible_count = sum(in_view for _, _, in_view in ticks)
            if len(labels) != visible_count:
                raise ValueError(
                    f"Expected {visible_count} tick labels, received {len(labels)}."
                )
            # Keep off-screen ticks and the view limits (set_ticks expands the view).
            handle.set_major_locator(mticker.FixedLocator([loc for loc, _, _ in ticks]))
            replacements = iter(labels)
            new_labels = []
            for _, label, in_view in ticks:
                if not in_view:
                    new_labels.append(label)
                    continue
                wanted = next(replacements)
                # An unchanged label keeps its mathtext so it renders the same.
                new_labels.append(
                    label if wanted == _plain_tick_label(label) else wanted
                )
            handle.set_ticklabels(new_labels)
            return
        if prop == "format":
            kind = parse_name(value)
            if kind is None or kind not in AXIS_FORMATS:
                raise ValueError("format")
            _set_axis_formatter(handle, kind)
            return
        if prop == "scale":
            kind = parse_name(value)
            if kind is None or kind not in AXIS_SCALES:
                raise ValueError("scale")
            locator = handle.get_major_locator()
            formatter = handle.get_major_formatter()
            if name == "x":
                ax.set_xscale(kind)
            else:
                ax.set_yscale(kind)
            # Ticks the script placed (set_xticks) are data, not a scale default.
            if isinstance(locator, mticker.FixedLocator):
                if kind == "log" and any(loc <= 0 for loc in locator.locs):
                    return
                handle.set_major_locator(locator)
                if isinstance(formatter, mticker.FixedFormatter):
                    handle.set_major_formatter(formatter)
            return
        raise ValueError(prop)
