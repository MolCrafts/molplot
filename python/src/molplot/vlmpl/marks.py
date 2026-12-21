"""Mark encoders — the interpreter's emit pass.

One encoder per Vega-Lite mark type, registered in :data:`MARK_ENCODERS`. Each
reads *typed channels* off the unit (``enc["x"].field``) rather than hardcoded
field names, so the same encoder serves any spec that uses the mark. Every
encoder returns whether it drew legend-eligible (labelled) artists.

Adding a mark = write an encoder and register it here.
"""

from __future__ import annotations

from typing import Any

from .data import apply_transforms, as_number
from .formats import colormap, number_format
from .model import Unit
from .scales import color_map, numeric_map

#: Vega-Lite's default opacity for point marks.
POINT_OPACITY = 0.7
#: A Vega size is an area in px²; matplotlib's is in pt² (1 px = 0.75 pt).
PX2_TO_PT2 = 0.75**2


def _xy(ax: Any, r: dict, enc: dict, a: str) -> Any:
    """A row's position on axis ``a``: data, a date number or a category index."""
    ch = enc[a]
    if ch.type in ("nominal", "ordinal", "temporal"):
        return _position(ax, r, enc, a)
    return r[ch.field]


def _draw_line(ax: Any, rows: list[dict], enc: dict, mark: dict) -> bool:
    color = enc.get("color")
    cf = color.field if color else None
    cmap = color_map(color)
    detail = enc.get("detail")
    df = detail.field if detail else None
    width_map = numeric_map(enc.get("strokeWidth"))
    op_map = numeric_map(enc.get("opacity"))
    uniform_width = mark.get("strokeWidth")
    uniform_opacity = mark.get("opacity")

    # A polyline per (colour, detail) pair: detail splits series that share a
    # legend colour (e.g. repeated runs) without merging their points.
    groups: dict[Any, list[dict]] = {}
    order: list[Any] = []
    for r in rows:
        key = (r.get(cf) if cf else None, r.get(df) if df else None)
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(r)

    point = bool(mark.get("point"))
    labelled = False
    seen_labels: set = set()
    for cval, _dval in order:
        grp = sorted(groups[(cval, _dval)], key=lambda r: _xy(ax, r, enc, "x"))
        color_v = cmap.mapping.get(cval) if cmap.kind == "nominal" else None
        lw = width_map.get(cval) if width_map else uniform_width
        alpha = op_map.get(cval) if op_map else uniform_opacity
        # Same colour → one merged legend entry (mirrors Vega legend merging).
        label = str(cval) if cval is not None and cval not in seen_labels else None
        if label is not None:
            seen_labels.add(cval)
        ax.plot(
            [_xy(ax, r, enc, "x") for r in grp],
            [_xy(ax, r, enc, "y") for r in grp],
            label=label,
            color=color_v,
            linewidth=lw,
            alpha=alpha,
            marker="o" if point else None,
        )
        labelled = labelled or cval is not None
    return labelled


def _draw_point(ax: Any, rows: list[dict], enc: dict, mark: dict) -> bool:
    if not rows:
        return False
    xf = enc["x"].field
    color = enc.get("color")
    cf = color.field if color else None
    cmap = color_map(color)
    if mark.get("opacity") == 0:
        return False
    size = mark.get("size", 30) * PX2_TO_PT2
    alpha = mark.get("opacity", POINT_OPACITY)
    if "yOffset" in enc:
        for key in enc["yOffset"].sort:
            group = [r for r in rows if r[cf] == key]
            ax.scatter(
                [r[xf] for r in group],
                [_position(ax, r, enc, "y") for r in group],
                s=size,
                alpha=alpha,
                color=cmap.mapping[key],
                label=key,
                zorder=3,
            )
        return True
    xs = [_xy(ax, r, enc, "x") for r in rows]
    ys = [_xy(ax, r, enc, "y") for r in rows]
    if cmap.kind == "quantitative" and cf:
        sc = ax.scatter(
            xs, ys, c=[r[cf] for r in rows], cmap=colormap(cmap.mapping), s=size, alpha=alpha
        )
        if color.wants_legend:
            bar = ax.figure.colorbar(sc, ax=ax)
            title = color.legend.get("title", cf) if isinstance(color.legend, dict) else cf
            if title:
                bar.set_label(str(title))
    elif cmap.kind == "nominal" and cf:
        ax.scatter(
            xs, ys, c=[cmap.mapping.get(r[cf]) for r in rows], s=size, alpha=alpha
        )
    elif cmap.kind == "literal" and cf:
        ax.scatter(xs, ys, c=[r[cf] for r in rows], s=size, alpha=alpha)
    else:
        ax.scatter(xs, ys, color=mark.get("color"), s=size, alpha=alpha)
    return False


def _draw_bar(ax: Any, rows: list[dict], enc: dict, mark: dict) -> bool:
    import numpy as np

    x, y = enc.get("x"), enc.get("y")
    horizontal = y is not None and y.type == "nominal"
    cat_ch = y if horizontal else x
    val_ch = x if horizontal else y
    cat_f, val_f = cat_ch.field, val_ch.field
    color = enc.get("color")
    color_field = color.field if color else None
    cmap = color_map(color)
    stacked = bool(val_ch.stack)
    grouped = "xOffset" in enc or "yOffset" in enc
    opacity = enc.get("opacity")
    overlay_alpha = (
        opacity.value if (opacity is not None and opacity.is_value) else None
    )

    cats = list(cat_ch.sort) if cat_ch.sort else list(dict.fromkeys(r[cat_f] for r in rows))
    keys = list(dict.fromkeys(r[color_field] for r in rows)) if color_field else [None]
    order = enc.get("order")
    if order is not None and order.field and color_field:
        # Stack in the order channel's order: the first series sits on the axis.
        rank = {}
        for r in rows:
            rank.setdefault(r[color_field], r.get(order.field, 0))
        keys.sort(key=lambda k: rank.get(k, 0))
    cat_idx = {c: i for i, c in enumerate(cats)}
    pos = np.arange(len(cats), dtype=float)
    # Vega's band: the category step minus its inner padding.
    padding = cat_ch.scale.padding_inner if cat_ch.scale else None
    band = 1 - padding if padding is not None else 0.8
    bar_w = band / max(1, len(keys)) if grouped else band
    above = np.zeros(len(cats))
    below = np.zeros(len(cats))

    for gi, key in enumerate(keys):
        vals = np.zeros(len(cats))
        present = np.zeros(len(cats), dtype=bool)
        for r in rows:
            if color_field and r[color_field] != key:
                continue
            j = cat_idx[r[cat_f]]
            vals[j] = r[val_f] if r[val_f] is not None else 0
            present[j] = True
        color_v = cmap.mapping.get(key) if cmap.kind == "nominal" else None
        label = None if key is None else str(key)
        offs = pos - band / 2 + bar_w * (gi + 0.5) if grouped else pos
        # Vega-Lite stacks positive values up and negative values down from zero.
        base = np.where(vals >= 0, above, below) if stacked else None
        draw = ax.barh if horizontal else ax.bar
        extent = {"height" if horizontal else "width": bar_w}
        start = {"left" if horizontal else "bottom": base}
        draw(
            offs[present],
            vals[present],
            **{k: v for k, v in extent.items()},
            **{k: (v[present] if v is not None else None) for k, v in start.items()},
            color=color_v,
            label=label,
            alpha=overlay_alpha,
        )
        if stacked:
            above += np.where(vals > 0, vals, 0)
            below += np.where(vals < 0, vals, 0)

    if horizontal:
        ax.set_yticks(pos)
        ax.set_yticklabels([str(c) for c in cats])
        # Vega lists categories from the top.
        if not ax.yaxis_inverted():
            ax.invert_yaxis()
    else:
        ax.set_xticks(pos)
        ax.set_xticklabels([str(c) for c in cats])
    return bool(color_field)


def _draw_interval(ax: Any, rows: list[dict], enc: dict, mark: dict) -> bool:
    """A bar with an ``x2`` (or ``y2``) span — the Gantt case, generalized: a
    bar whose start and end both come from data instead of a baseline."""
    if not rows:
        return False
    color = enc.get("color")
    color_field = color.field if color else None
    cmap = color_map(color)
    opacity = enc.get("opacity")
    op_field = opacity.field if opacity else None
    op_map = numeric_map(opacity)
    y = enc.get("y")
    y_field = y.field if y and y.field else "label"
    labels = (
        list(y.sort)
        if (y and y.sort)
        else list(dict.fromkeys(r[y_field] for r in rows))
    )
    ypos = {lbl: i for i, lbl in enumerate(labels)}
    padding = y.scale.padding_inner if y is not None and y.scale else None
    height = 1 - padding if padding is not None else 0.6
    xf = enc["x"].field if enc.get("x") else "start"
    x2f = enc["x2"].field if enc.get("x2") else "end"

    seen: set = set()
    for r in rows:
        start, end = as_number(r[xf]), as_number(r[x2f])
        color_v = (
            cmap.mapping.get(r.get(color_field)) if cmap.kind == "nominal" else None
        )
        alpha = op_map.get(r.get(op_field)) if op_map else None
        group = r.get(color_field)
        label = None if group in seen or group is None else str(group)
        ax.barh(
            ypos[r[y_field]],
            end - start,
            left=start,
            height=height,
            color=color_v,
            alpha=alpha,
            label=label,
        )
        seen.add(group)

    ax.set_yticks(range(len(labels)))
    ax.set_yticklabels([str(lbl) for lbl in labels])
    # The first task row on top, as Vega draws a band scale.
    ax.set_ylim(len(labels) - 0.5, -0.5)
    return bool(color_field)


def _draw_bar_or_interval(ax: Any, rows: list[dict], enc: dict, mark: dict) -> bool:
    if "x2" in enc or "y2" in enc:
        return _draw_interval(ax, rows, enc, mark)
    return _draw_bar(ax, rows, enc, mark)


def _color(row, enc, mark, rows):
    ch = enc.get("color")
    if not ch:
        return mark.get("color")
    cmap = color_map(ch)
    value = row[ch.field]
    if cmap.kind == "nominal":
        return cmap.mapping[value]
    if cmap.kind == "quantitative":
        from matplotlib import colors

        values = [r[ch.field] for r in rows]
        return colormap(cmap.mapping)(colors.Normalize(min(values), max(values))(value))
    return value


def _position(ax, r, enc, a, field=None):
    ch = enc[a]
    v = r[field or ch.field]
    if ch.type == "temporal":
        return as_number(v)
    if ch.type != "nominal":
        return v
    labels = ch.sort or tuple(
        t.get_text() for t in getattr(ax, "get_" + a + "ticklabels")()
    )
    pos = labels.index(v if ch.sort else str(v))
    offset = enc.get(a + "Offset")
    if offset:
        keys = offset.sort
        pos += ((keys.index(r[offset.field]) + 0.5) / len(keys) - 0.5) * (
            1 - ch.scale.padding_inner
        )
    return pos


def _draw_area(ax, rows, enc, mark):
    groups = {}
    for r in rows:
        groups.setdefault(r[enc["detail"].field], []).append(r)
    for group in groups.values():
        group.sort(key=lambda r: r[enc["x"].field])
        ax.fill_between(
            *([r[enc[a].field] for r in group] for a in ("x", "y", "y2")),
            color=_color(group[0], enc, mark, rows),
            alpha=mark["opacity"],
            linewidth=0,
        )
    return False


def _draw_rect(ax, rows, enc, mark):
    a = "x" if "x" in enc else "y"
    for r in rows:
        start = _position(ax, r, enc, a)
        end = r[enc.get(a + "2", enc[a]).field]
        if enc[a].type == "nominal":
            labels = [t.get_text() for t in getattr(ax, "get_" + a + "ticklabels")()]
            end = labels.index(str(end))
            start, end = min(start, end) - 0.5, max(start, end) + 0.5
        elif enc[a].type == "temporal":
            end = as_number(end)
        (ax.axhspan if a == "y" else ax.axvspan)(
            start, end, color=mark["color"], alpha=mark["opacity"], zorder=0
        )
    return False


def _draw_rule(ax, rows, enc, mark):
    for r in rows:
        style = dict(
            color=_color(r, enc, mark, rows), linewidth=mark.get("strokeWidth", 1)
        )
        if mark.get("strokeDash"):
            style["linestyle"] = (0, mark["strokeDash"])
        if "x" not in enc:
            ax.axhline(_position(ax, r, enc, "y"), **style)
        elif "y" not in enc:
            ax.axvline(_position(ax, r, enc, "x"), **style)
        else:
            x, y = (_position(ax, r, enc, a) for a in ("x", "y"))
            if "x2" in enc and "y2" in enc:
                # The far end, placed on the x and y scales (a category or a date).
                end = (
                    _position(ax, r, enc, "x", enc["x2"].field),
                    _position(ax, r, enc, "y", enc["y2"].field),
                )
                ax.annotate(
                    "",
                    xy=(x, y),
                    xytext=end,
                    arrowprops=dict(arrowstyle="-", shrinkA=0, shrinkB=0, **style),
                )
            elif "x2" in enc or "y2" in enc:
                a = "x" if "x2" in enc else "y"
                low = x if a == "x" else y
                high = r[enc[a + "2"].field]
                mid = (low + high) / 2
                ax.errorbar(
                    mid if a == "x" else x,
                    mid if a == "y" else y,
                    fmt="none",
                    **{a + "err": abs(high - low) / 2},
                    **style,
                )
            else:
                ax.plot([x, x], [y, y], **style)
    return False


def _draw_tick(ax, rows, enc, mark):
    for r in rows:
        ax.plot(
            _position(ax, r, enc, "x"),
            _position(ax, r, enc, "y"),
            marker="_" if mark["orient"] == "horizontal" else "|",
            markersize=mark["size"],
            color=mark["color"],
            linestyle="none",
        )
    return False


def _draw_text(ax, rows, enc, mark):
    from matplotlib.transforms import offset_copy

    base = (
        ax.transData
        if "x" in enc and "y" in enc
        else ax.get_yaxis_transform()
        if "y" in enc
        else ax.get_xaxis_transform()
    )
    transform = offset_copy(
        base, fig=ax.figure, x=mark.get("dx", 0), y=-mark.get("dy", 0), units="points"
    )
    for r in rows:
        x, y = (_position(ax, r, enc, a) if a in enc else 0.5 for a in ("x", "y"))
        value = r[enc["text"].field] if "text" in enc else r["label"]
        fmt = number_format(enc["text"].format) if enc.get("text") else None
        quantitative = enc.get("text") is not None and enc["text"].type == "quantitative"
        ax.text(
            x,
            y,
            fmt(value) if fmt and quantitative else str(value),
            transform=transform,
            color=_color(r, enc, mark, rows),
            fontsize=mark.get("fontSize"),
            ha=mark.get("align", "center"),
            va={"top": "top", "bottom": "bottom"}.get(mark.get("baseline"), "center"),
        )
    return False


MARK_ENCODERS = {
    "area": _draw_area,
    "rect": _draw_rect,
    "tick": _draw_tick,
    "line": _draw_line,
    "point": _draw_point,
    "circle": _draw_point,
    "square": _draw_point,
    "bar": _draw_bar_or_interval,
    "rule": _draw_rule,
    "text": _draw_text,
}


def encode(ax: Any, unit: Unit) -> bool:
    """Draw one unit's mark; returns whether it produced labelled artists.
    Unknown marks are skipped (returns False)."""
    encoder = MARK_ENCODERS.get(unit.mark)
    if encoder is None:
        return False
    rows = apply_transforms(unit.rows, unit.transforms)
    return encoder(ax, rows, unit.encoding, unit.mark_props)
