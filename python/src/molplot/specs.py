"""Vega-Lite spec builders — the Python side of the portable intermediate
language. Structurally identical to ``core/src/specs.ts`` but self-contained
(inline ``data.values``), so a spec built here renders in the browser
(vega-embed / RawChart), through vl-convert, *or* to matplotlib via
:func:`molplot.render.render`. That equivalence is the whole point of routing
through Vega-Lite: one spec, three renderers.
"""

from __future__ import annotations

from typing import Any, Sequence

from .preset import DEFAULT_PRESET, Mode, resolve
from .vega_config import vega_config

__all__ = [
    "interval_spec",
    "annotate_spec",
    "panels_spec",
    "line_spec",
    "scatter_spec",
    "bar_spec",
    "gantt_spec",
    "zoom_params_of",
    "VL_SCHEMA",
    "ZOOM_PARAM",
    "ZOOM_EVENT_FLAG",
]

VL_SCHEMA = "https://vega.github.io/schema/vega-lite/v6.json"
_FALLBACK_STATUS = "#a3a3a3"

#: One scale-bound interval selection per zoomable axis.
ZOOM_PARAM = {"x": "zoomX", "y": "zoomY"}

#: Flags the TS ``VegaChart`` stamps on a wheel event to name the axis gutter
#: the pointer is over. A Vega event filter is compiled without the signal scope
#: object, so it may call ``x()`` / ``y()`` but throws on any signal read — which
#: rules out the ``y() > height`` the region test would otherwise want.
ZOOM_EVENT_FLAG = {"x": "molplotZoomX", "y": "molplotZoomY"}


def zoom_params_of(spec: dict[str, Any]) -> list[dict[str, Any]]:
    """The zoom params a builder attached, wherever it legally placed them: top
    level for a unit spec, on one layer for a layered one. Mirrors
    ``zoomParamsOf`` in ``core/src/specs.ts``."""
    return spec.get("params") or next(
        (l["params"] for l in spec.get("layer", []) if "params" in l), []
    )


def _interaction_params(channels: Sequence[str]) -> list[dict[str, Any]]:
    """Pan/zoom, one param per continuous axis. Mirrors ``interactionParams``
    in ``core/src/specs.ts``: drag pans, a wheel over one axis gutter zooms that
    axis, Shift+wheel zooms every bound axis, double click resets.

    Web-only: :func:`molplot.render.render` and ``vl-convert`` both ignore
    ``params`` and draw the initial view. ``channels`` must name only continuous
    channels — a band scale cannot take a scale binding.
    """
    return [
        {
            "name": ZOOM_PARAM[channel],
            "select": {
                "type": "interval",
                "encodings": [channel],
                "zoom": f"view:wheel![event.{ZOOM_EVENT_FLAG[channel]} || event.shiftKey]",
            },
            "bind": "scales",
        }
        for channel in channels
    ]


def _clean(d: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in d.items() if v is not None}


def _axis(label: str | None) -> dict[str, Any]:
    return {"title": label, "grid": True}


def _scale(log: bool, domain: Sequence[float] | None) -> dict[str, Any]:
    return _clean(
        {
            "type": "log" if log else "linear",
            "domain": list(domain) if domain else None,
            "zero": False,
            "nice": domain is None,
        }
    )


def _base(name: str, mode: Mode, width: Any, height: int) -> dict[str, Any]:
    return {
        "$schema": VL_SCHEMA,
        "config": vega_config(name, mode),
        "width": width,
        "height": height,
        "autosize": {"type": "fit", "contains": "padding"},
    }


def line_spec(
    series: Sequence[dict[str, Any]],
    *,
    x_label: str | None = None,
    y_label: str | None = None,
    x_log: bool = False,
    y_log: bool = False,
    x_domain: Sequence[float] | None = None,
    y_domain: Sequence[float] | None = None,
    show_legend: bool = False,
    preset: str = DEFAULT_PRESET,
    mode: Mode = "light",
    width: Any = "container",
    height: int = 300,
) -> dict[str, Any]:
    """Line spec. ``series`` = ``[{id, label?, color?, x:[...], y:[...],
    width?, opacity?, mode?, band?, xerr?, yerr?}]``. A band has sd or lower/upper
    arrays. Errors take magnitudes or lower/upper arrays."""
    theme = resolve(preset, mode)
    keys: list[str] = []
    colors: list[str] = []
    widths: list[float] = []
    opacities: list[float] = []
    marker_keys: list[str] = []
    rows: list[dict[str, Any]] = []
    extras = {}
    for i, s in enumerate(series):
        key = s.get("label", s["id"])
        if key not in keys:
            keys.append(key)
            colors.append(s.get("color", theme["palette"][i % len(theme["palette"])]))
            widths.append(s.get("width", theme["geometry"]["lineWidth"]))
            opacities.append(s.get("opacity", 1))
            if s.get("mode", "lines") == "lines+markers":
                marker_keys.append(key)
        start = len(rows)
        for j, (xv, yv) in enumerate(zip(s["x"], s["y"])):
            rows.append({"s": s["id"], "key": key, "i": j, "x": xv, "y": yv})

        for layer in _uncertainty(rows[start:], s, None):
            extras[layer["transform"][0]["filter"]["field"]] = layer

    color_enc = {
        "field": "key",
        "type": "nominal",
        "scale": {"domain": keys, "range": colors},
        "legend": {"title": None} if show_legend else None,
    }
    # Every layer reuses the *same* colour encoding: Vega-Lite merges same-field
    # colour legends into one, so the legend setting must match across layers.

    # Encode width / opacity per series only when they differ; else set them as
    # constant mark props (a size/opacity channel on the same field as `color`
    # makes Vega-Lite merge legends and warn).
    uniform_width = all(w == widths[0] for w in widths) if widths else True
    uniform_opacity = all(o == opacities[0] for o in opacities) if opacities else True
    line_mark: dict[str, Any] = {"type": "line", "interpolate": "linear", "clip": True}
    if uniform_width:
        line_mark["strokeWidth"] = (
            widths[0] if widths else theme["geometry"]["lineWidth"]
        )
    if uniform_opacity:
        line_mark["opacity"] = opacities[0] if opacities else 1
    line_encoding: dict[str, Any] = {
        "color": color_enc,
        "detail": {"field": "s", "type": "nominal"},
    }
    if not uniform_width:
        # Ordinal: the domain fixes the order (nominal makes Vega-Lite warn).
        line_encoding["strokeWidth"] = {
            "field": "key",
            "type": "ordinal",
            "scale": {"domain": keys, "range": widths},
            "legend": None,
        }
    if not uniform_opacity:
        line_encoding["opacity"] = {
            "field": "key",
            "type": "ordinal",
            "scale": {"domain": keys, "range": opacities},
            "legend": None,
        }

    spec = _base(preset, mode, width, height)
    spec.update(
        {
            "data": {"values": rows},
            "encoding": {
                "x": {
                    "field": "x",
                    "type": "quantitative",
                    "axis": _axis(x_label),
                    "scale": _scale(x_log, x_domain),
                },
                "y": {
                    "field": "y",
                    "type": "quantitative",
                    "axis": _axis(y_label),
                    "scale": _scale(y_log, y_domain),
                },
            },
            "layer": [
                # Params belong to exactly one unit layer: at the top level of a
                # layered spec Vega-Lite copies them into every layer and Vega
                # then throws "Duplicate signal name" at parse time.
                {
                    "params": _interaction_params(["x", "y"]),
                    "mark": line_mark,
                    "encoding": line_encoding,
                },
                {
                    "transform": [{"filter": {"field": "key", "oneOf": marker_keys}}],
                    "mark": {
                        "type": "point",
                        "filled": True,
                        "size": theme["geometry"]["markerSize"] ** 2,
                        "clip": True,
                    },
                    "encoding": {"color": color_enc},
                },
            ],
        }
    )
    if extras:
        for layer in extras.values():
            layer["encoding"]["color"] = color_enc
        spec["layer"] = [extras[k] for k in sorted(extras)] + spec["layer"]
    spec["data"] = {"name": "table", **({"values": rows} if rows else {})}
    spec["layer"].append(
        {
            "mark": {"type": "point", "opacity": 0, "size": 160, "clip": True},
            "encoding": {
                "color": color_enc,
                "tooltip": [
                    {"field": "key", "type": "nominal", "title": "series"},
                    *[
                        {"field": a, "type": "quantitative", "format": ".4g"}
                        for a in ("x", "y")
                    ],
                ],
            },
        }
    )
    return spec


def scatter_spec(
    x: Sequence[float],
    y: Sequence[float],
    *,
    color: Sequence[Any] | str | None = None,
    colorscale: str | None = None,
    show_scale: bool = False,
    xerr=None,
    yerr=None,
    size: float | None = None,
    x_label: str | None = None,
    y_label: str | None = None,
    customdata: Sequence[Any] | None = None,
    preset: str = DEFAULT_PRESET,
    mode: Mode = "light",
    width: Any = "container",
    height: int = 300,
) -> dict[str, Any]:
    """Scatter spec. ``color`` may be a single hex, a per-point list of hexes,
    or a per-point list of numbers (mapped through ``colorscale``).
    ``xerr`` and ``yerr`` accept magnitudes or lower/upper arrays."""
    theme = resolve(preset, mode)
    per_point = isinstance(color, (list, tuple))
    numeric = per_point and len(color) > 0 and isinstance(color[0], (int, float))
    rows: list[dict[str, Any]] = []
    for i, (xv, yv) in enumerate(zip(x, y)):
        row: dict[str, Any] = {"i": i, "x": xv, "y": yv}
        if per_point:
            row["c"] = color[i]
        if customdata is not None:
            row["customdata"] = customdata[i]
        rows.append(row)

    color_enc: dict[str, Any] | None = None
    if numeric:
        color_enc = {
            "field": "c",
            "type": "quantitative",
            "scale": {"scheme": colorscale or theme["sequential"]},
            "legend": {} if show_scale else None,
        }
    elif per_point:
        color_enc = {"field": "c", "type": "nominal", "scale": None, "legend": None}

    mark_size = (size or theme["geometry"]["markerSize"]) ** 2
    mark = _clean(
        {
            "type": "point",
            "filled": True,
            "size": mark_size,
            "clip": True,
            "color": None
            if color_enc
            else (color if isinstance(color, str) else theme["palette"][0]),
        }
    )
    spec = _base(preset, mode, width, height)
    spec.update(
        {
            "data": {"values": rows},
            "params": _interaction_params(["x", "y"]),
            "mark": mark,
            "encoding": _clean(
                {
                    "x": {
                        "field": "x",
                        "type": "quantitative",
                        "axis": _axis(x_label),
                        "scale": _scale(False, None),
                    },
                    "y": {
                        "field": "y",
                        "type": "quantitative",
                        "axis": _axis(y_label),
                        "scale": _scale(False, None),
                    },
                    "color": color_enc,
                }
            ),
        }
    )
    extras = _uncertainty(
        rows, dict(xerr=xerr, yerr=yerr), color_enc, mark.get("color")
    )
    spec["data"] = {"name": "table", **({"values": rows} if rows else {})}
    spec["encoding"]["tooltip"] = [
        {"field": a, "type": "quantitative", "format": ".4g"} for a in ("x", "y")
    ]
    point = {"params": spec.pop("params"), "mark": spec.pop("mark")}
    if not extras:
        point.update(data=spec.pop("data"), encoding=spec.pop("encoding"))
    spec["layer"] = [
        *extras,
        point,
        {
            "data": {"name": "highlight"},
            "mark": {
                "type": "point",
                "filled": False,
                "size": mark_size * 4,
                "stroke": theme["highlight_ring"],
                "strokeWidth": 2,
                "clip": True,
            },
            "encoding": {a: {"field": a, "type": "quantitative"} for a in ("x", "y")},
        },
    ]
    return spec


def bar_spec(
    categories: Sequence[Any],
    series: Sequence[dict[str, Any]],
    *,
    mode_: str = "group",
    orientation: str = "v",
    show_legend: bool = False,
    bargap: float | None = None,
    x_label: str | None = None,
    y_label: str | None = None,
    preset: str = DEFAULT_PRESET,
    mode: Mode = "light",
    width: Any = "container",
    height: int = 300,
) -> dict[str, Any]:
    """Bar spec. ``series`` = ``[{id, label?, color?, values:[...]}]`` aligned
    to ``categories``. ``mode_`` in {group, stack, overlay}."""
    theme = resolve(preset, mode)
    horizontal = orientation == "h"
    keys: list[str] = []
    colors: list[str] = []
    rows: list[dict[str, Any]] = []
    for i, s in enumerate(series):
        key = s.get("label", s["id"])
        if key not in keys:
            keys.append(key)
            colors.append(s.get("color", theme["palette"][i % len(theme["palette"])]))
        for j, cat in enumerate(categories):
            rows.append(
                {"s": s["id"], "key": key, "i": j, "cat": cat, "val": s["values"][j]}
            )

    cat_channel = "y" if horizontal else "x"
    val_channel = "x" if horizontal else "y"
    offset_channel = "yOffset" if horizontal else "xOffset"
    color_enc = {
        "field": "key",
        "type": "nominal",
        "scale": {"domain": keys, "range": colors},
        "legend": {"title": None} if show_legend else None,
    }

    encoding = _clean(
        {
            # sort None: categories stay in the order given, not alphabetical.
            cat_channel: {
                "field": "cat",
                "type": "nominal",
                "sort": None,
                "axis": _axis(y_label if horizontal else x_label),
                "scale": {
                    "paddingInner": bargap
                    if bargap is not None
                    else theme["geometry"]["barGap"]
                },
            },
            val_channel: {
                "field": "val",
                "type": "quantitative",
                "axis": _axis(x_label if horizontal else y_label),
                "stack": True if mode_ == "stack" else None,
            },
            "color": color_enc,
            offset_channel: {"field": "key"} if mode_ == "group" else None,
            "opacity": {"value": 0.65} if mode_ == "overlay" else None,
        }
    )
    spec = _base(preset, mode, width, height)
    # Only the value axis is continuous; the category axis is a band scale.
    encoding["tooltip"] = [
        {"field": "cat", "type": "nominal"},
        {"field": "val", "type": "quantitative", "format": ".4g"},
        {"field": "key", "type": "nominal", "title": "series"},
    ]
    spec["layer"] = [
        {
            "data": {"name": "table", "values": rows},
            "params": _interaction_params([val_channel]),
            "mark": {"type": "bar", "clip": True},
            "encoding": encoding,
        }
    ]
    return spec


def gantt_spec(
    tasks: Sequence[dict[str, Any]],
    status_colors: dict[str, str],
    *,
    status_labels: dict[str, str] | None = None,
    status_opacity: dict[str, float] | None = None,
    status_order: Sequence[str] | None = None,
    row_height: int = 28,
    bar_width: int = 18,
    show_legend: bool = True,
    x_label: str | None = None,
    preset: str = DEFAULT_PRESET,
    mode: Mode = "light",
    width: Any = "container",
    height: int | None = None,
) -> dict[str, Any]:
    """Gantt spec. ``tasks`` = ``[{id, label, start, end, status, customdata?}]``."""
    status_labels = status_labels or {}
    status_opacity = status_opacity or {}
    present = list(dict.fromkeys(t["status"] for t in tasks))
    order = list(status_order or [])
    groups = [g for g in order if g in present] + [g for g in present if g not in order]
    group_labels = [status_labels.get(g, g) for g in groups]
    colors = [status_colors.get(g, _FALLBACK_STATUS) for g in groups]
    opacities = [status_opacity.get(g, 1) for g in groups]
    label_order = list(dict.fromkeys(t["label"] for t in tasks))
    padding = max(0.05, min(0.7, 1 - bar_width / row_height))
    h = height if height is not None else max(160, row_height * len(label_order) + 40)

    def iso(value):
        from datetime import datetime, timezone

        if isinstance(value, (int, float)):
            return (
                datetime.fromtimestamp(value / 1000, timezone.utc)
                .isoformat(timespec="milliseconds")
                .replace("+00:00", "Z")
            )
        return value

    rows = [
        {
            "id": t["id"],
            "label": t["label"],
            "start": iso(t["start"]),
            "end": iso(t["end"]),
            "group": t["status"],
            "groupLabel": status_labels.get(t["status"], t["status"]),
            "customdata": t.get("customdata"),
        }
        for t in tasks
    ]
    spec = _base(preset, mode, width, h)
    spec.update(
        {
            "data": {"values": rows},
            # Only the temporal axis is continuous; the task-label axis is a band scale.
            "params": _interaction_params(["x"]),
            "mark": {"type": "bar", "cornerRadius": 2, "clip": True},
            "encoding": {
                "x": {
                    "field": "start",
                    "type": "temporal",
                    "axis": _axis(x_label),
                    "title": None,
                },
                "x2": {"field": "end"},
                "y": {
                    "field": "label",
                    "type": "nominal",
                    "sort": label_order,
                    "scale": {"paddingInner": padding},
                    "axis": {"title": None},
                },
                "color": {
                    "field": "groupLabel",
                    "type": "nominal",
                    "scale": {"domain": group_labels, "range": colors},
                    "legend": {"title": None, "orient": "bottom"}
                    if show_legend
                    else None,
                },
                "opacity": {
                    "field": "group",
                    "type": "nominal",
                    "scale": {"domain": groups, "range": opacities},
                    "legend": None,
                },
            },
        }
    )
    spec["data"]["name"] = "table"
    spec["encoding"]["tooltip"] = [
        {"field": "label", "type": "nominal"},
        {"field": "start", "type": "temporal"},
        {"field": "end", "type": "temporal"},
        {"field": "groupLabel", "type": "nominal", "title": "status"},
    ]
    return spec


def _bounds(values, error):
    """Expand a symmetric error vector or explicit limits once, in data space."""
    if isinstance(error, dict):
        lo, hi = error["lower"], error["upper"]
    else:
        if len(error) != len(values) or any(e < 0 for e in error):
            raise ValueError("Expected one nonnegative error per value")
        lo = [v - e for v, e in zip(values, error)]
        hi = [v + e for v, e in zip(values, error)]
    if (
        len(lo) != len(values)
        or len(hi) != len(values)
        or any(a > b for a, b in zip(lo, hi))
    ):
        raise ValueError("Expected ordered bounds for each value")
    return lo, hi


def _uncertainty(rows, series, color, solid=None):
    if not rows:
        return []
    layers = []
    for kind in ("band", "xerr", "yerr"):
        error = series.get(kind)
        if error is None:
            continue
        band = kind == "band"
        axis = "y" if band else kind[0]
        lo, hi = _bounds(
            [r[axis] for r in rows], error.get("sd", error) if band else error
        )
        low, high = kind + "Low", kind + "High"
        for r, a, b in zip(rows, lo, hi):
            r[low], r[high] = a, b
        layer = {
            "transform": [{"filter": {"field": low, "valid": True}}],
            "mark": _clean(
                {
                    "type": "area" if band else "rule",
                    "clip": True,
                    "opacity": 0.2 if band else None,
                    "color": solid,
                }
            ),
            "encoding": _clean(
                {
                    axis: {"field": low, "type": "quantitative", "stack": None},
                    axis + "2": {"field": high},
                    "color": color,
                    "detail": {"field": "s", "type": "nominal"} if band else None,
                }
            ),
        }
        layers.append(layer)
    return layers


def interval_spec(
    categories,
    series,
    *,
    labels=False,
    x_label=None,
    y_label=None,
    x_domain=None,
    preset=DEFAULT_PRESET,
    mode="light",
    width="container",
    height=300,
):
    """Horizontal intervals. Each series has id, values and optional label, color
    and xerr (magnitudes or lower/upper arrays). Labels sit outside the interval, away from zero."""
    theme = resolve(preset, mode)
    keys = [s.get("label", s["id"]) for s in series]
    colors = [
        s.get("color", theme["palette"][i % len(theme["palette"])])
        for i, s in enumerate(series)
    ]
    rows = []
    for key, s in zip(keys, series):
        values = s["values"]
        if len(values) != len(categories):
            raise ValueError("Expected one value per category")
        lo, hi = _bounds(values, s.get("xerr", [0] * len(values)))
        rows.extend(
            {"cat": cat, "key": key, "val": v, "low": a, "high": b, "left": b < 0}
            for cat, v, a, b in zip(categories, values, lo, hi)
        )
    x = {
        "type": "quantitative",
        "axis": _axis(x_label),
        "scale": _scale(False, x_domain),
    }
    enc = {
        "y": {
            "field": "cat",
            "type": "nominal",
            "sort": list(categories),
            "axis": _axis(y_label),
            "scale": {"paddingInner": 0.3, "domain": list(categories)},
        },
        "yOffset": {"field": "key", "type": "nominal", "sort": keys},
        "color": {
            "field": "key",
            "type": "nominal",
            "scale": {"domain": keys, "range": colors},
            "legend": {"title": None, "orient": "bottom"} if len(keys) > 1 else None,
        },
    }
    layers = [
        {
            "mark": {"type": "rule"},
            "encoding": {"x": {**x, "field": "low"}, "x2": {"field": "high"}},
        },
        {
            "mark": {
                "type": "point",
                "filled": True,
                "size": theme["geometry"]["markerSize"] ** 2,
            },
            "encoding": {"x": {**x, "field": "val"}},
        },
    ]
    if labels:
        for left in (False, True):
            layers.append(
                {
                    "transform": [{"filter": {"field": "left", "equal": left}}],
                    "mark": {
                        "type": "text",
                        "align": "right" if left else "left",
                        "dx": -7 if left else 7,
                    },
                    "encoding": {
                        "x": {**x, "field": "low" if left else "high"},
                        "text": {
                            "field": "val",
                            "type": "quantitative",
                            "format": ".2f",
                        },
                    },
                }
            )
    return {
        **_base(preset, mode, width, height),
        "data": {"values": rows},
        "encoding": enc,
        "layer": layers,
    }


def annotate_spec(spec, marks):
    """Add rule/span (axis, at, end), text (x, y, label) or a two-ended
    bracket (x, y, x2, y2, label). Spans draw behind the data."""
    result = dict(spec)
    shared = result.pop("encoding", {})
    layers = result.pop("layer", None) or [
        {k: result.pop(k) for k in ("mark", "params", "transform") if k in result}
    ]
    layers = [{**l, "encoding": {**shared, **l.get("encoding", {})}} for l in layers]
    axes = {
        a: next((l["encoding"][a] for l in layers if a in l["encoding"]), {})
        for a in ("x", "y")
    }
    for m in marks:
        kind = m["type"]
        color = m.get("color", spec["config"]["axis"]["labelColor"])

        def add(t, row, **props):
            enc = {
                k: (
                    {"field": k}
                    if k.endswith("2")
                    else {"field": k, "type": axes[k].get("type", "quantitative")}
                )
                for k in row
            }
            for a in ("x", "y"):
                if a in enc and "sort" in axes[a]:
                    enc[a]["sort"] = axes[a]["sort"]
            if t == "text":
                row["label"] = m["label"]
                enc["text"] = {"field": "label", "type": "nominal"}
            unit = {
                "data": {"values": [row]},
                "mark": {"type": t, "color": color, **props},
                "encoding": enc,
            }
            if t == "rect":
                layers.insert(0, unit)
            else:
                layers.append(unit)

        if kind in ("span", "rule"):
            a = m["axis"]
            if kind == "span":
                add(
                    "rect",
                    {a: m["at"]}
                    if m["at"] == m["end"]
                    else {a: m["at"], a + "2": m["end"]},
                    opacity=m.get("opacity", 0.1),
                )
            else:
                add(
                    "rule",
                    {a: m["at"]},
                    strokeDash=m.get("dash", [5, 3]),
                    strokeWidth=m.get("width", 1),
                )
                if m.get("label"):
                    add(
                        "text",
                        {a: m["at"]},
                        align="right" if a == "y" else "left",
                        dx=-5 if a == "y" else 5,
                        dy=-12,
                    )
        elif kind == "text":
            add(
                "text", {"x": m["x"], "y": m["y"]}, dx=m.get("dx", 0), dy=m.get("dy", 0)
            )
        elif kind == "bracket":
            x, y, x2, y2 = (m[k] for k in ("x", "y", "x2", "y2"))
            add("rule", dict(x=x, y=y, x2=x2, y2=y2), strokeWidth=1)
            for u, v in ((x, y), (x2, y2)):
                add(
                    "tick",
                    dict(x=u, y=v),
                    orient="horizontal" if x == x2 else "vertical",
                    size=10,
                    opacity=1,
                )
            add(
                "text",
                dict(x=(x + x2) / 2, y=(y + y2) / 2),
                align="left",
                dx=7,
                dy=0 if x == x2 else -9,
            )
        else:
            raise ValueError("Unknown annotation")
    return {**result, "layer": layers}


def panels_spec(
    panels, *, layout="row", columns=2, title="", subtitle="", caption="", width=320
):
    """Compose [{spec, title, ratio?}] in a row, column or grid. Width is
    the plot width in pixels for a panel of ratio one."""
    key = {"row": "hconcat", "column": "vconcat", "grid": "concat"}[layout]
    if not panels or width <= 0 or any(p.get("ratio", 1) <= 0 for p in panels):
        raise ValueError("Expected panels with positive widths")
    if layout == "grid" and (not isinstance(columns, int) or columns < 1):
        raise ValueError("Expected a positive column count")
    children = []
    for i, p in enumerate(panels):
        child = {
            k: v
            for k, v in p["spec"].items()
            if k not in ("config", "$schema", "autosize", "params")
        }
        if "values" in child.get("data", {}):
            child["data"] = {"values": child["data"]["values"]}
        if "layer" in child:
            child["layer"] = [
                {k: v for k, v in l.items() if k != "params"} for l in child["layer"]
            ]
            for layer in child["layer"]:
                source = layer.get("data", {})
                if "values" in source:
                    layer["data"] = {"values": source["values"]}
                elif source.get("name") == "highlight":
                    layer["data"] = {"values": []}
        child.update(
            width=width * p.get("ratio", 1),
            title={"text": f"{chr(97 + i)}   {p['title']}", "anchor": "start"},
        )
        children.append(child)
    body = {key: children, "resolve": {"scale": {"color": "independent"}}}
    if layout == "grid":
        body["columns"] = columns
    if caption:
        body = {
            "vconcat": [
                body,
                {
                    "width": width,
                    "height": 14,
                    "data": {"values": [{}]},
                    "mark": {"type": "text", "align": "left", "x": 0, "text": caption},
                },
            ]
        }
    return {
        "$schema": VL_SCHEMA,
        "config": panels[0]["spec"]["config"],
        "title": {"text": title, "subtitle": subtitle, "anchor": "start"},
        **body,
    }
