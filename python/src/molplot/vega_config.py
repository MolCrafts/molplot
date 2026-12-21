"""Vega-Lite ``config`` builder — the Python mirror of the TypeScript
``vegaConfig``. Injecting this into a spec makes it render (via vl-convert or
the browser) with the same palette, type scale, and grid as the matplotlib
``rcParams`` overlay — two encodings of one preset."""

from __future__ import annotations

import math
from typing import Any

from .preset import DEFAULT_PRESET, Mode, resolve

__all__ = ["vega_config"]


def _round(value: float) -> int:
    """JavaScript ``Math.round``: halves go up, not to even."""
    return math.floor(value + 0.5)


def vega_config(
    name: str = DEFAULT_PRESET, mode: Mode = "light", font_scale: float = 1
) -> dict[str, Any]:
    """``font_scale`` multiplies every type size and spacing (1 = the preset),
    as the TypeScript ``vegaConfig(theme, fontScale)`` does."""
    t = resolve(name, mode)
    scale = font_scale if math.isfinite(font_scale) and font_scale > 0 else 1

    def px(n: float) -> float:
        v = _round(n * scale * 10) / 10
        return int(v) if v == int(v) else v

    sizes = {k: px(v) for k, v in t["font_size"].items()}
    pad = max(6, _round(4 * scale + 3))
    return {
        "background": "transparent",
        "font": t["font_family"],
        "padding": dict.fromkeys(("left", "right", "top", "bottom"), pad),
        "axis": {
            "labelColor": t["foreground"],
            "titleColor": t["foreground"],
            "tickColor": t["tick_color"],
            "domainColor": t["tick_color"],
            "gridColor": t["grid_color"],
            "gridWidth": 0.5,
            "labelFontSize": sizes["tick"],
            "titleFontSize": sizes["label"],
            "labelFont": t["font_family"],
            "titleFont": t["font_family"],
            "grid": True,
            "tickSize": max(4, _round(3 * scale)),
            "titleFontStyle": "normal",
            "labelFontStyle": "normal",
            "titlePadding": _round(5 * scale + 2),
            "labelPadding": _round(3 * scale + 1),
            "labelLimit": _round(200 * scale),
            "titleLimit": _round(240 * scale),
            "labelOverlap": True,
            "labelFlush": True,
            "labelAngle": 0,
        },
        "legend": {
            "labelColor": t["foreground"],
            "titleColor": t["foreground"],
            "labelFontSize": sizes["legend"],
            "titleFontSize": sizes["legend"],
            "labelFont": t["font_family"],
            "titleFont": t["font_family"],
            "symbolType": "circle",
            "titleLimit": _round(160 * scale),
            "labelLimit": _round(140 * scale),
            "padding": _round(3 * scale),
            "offset": _round(4 * scale),
            "rowPadding": _round(2 * scale),
            "columnPadding": _round(6 * scale),
            "symbolSize": _round(40 * scale),
        },
        "title": {
            "color": t["foreground"],
            "fontSize": sizes["title"],
            "font": t["font_family"],
            "fontWeight": 600,
            "fontStyle": "normal",
        },
        "text": {
            "font": t["font_family"],
            "fontSize": sizes["label"],
            "color": t["foreground"],
            "fontStyle": "normal",
        },
        "bar": {},
        "view": {"stroke": None, "continuousWidth": 320, "continuousHeight": 200},
        "line": {"strokeWidth": t["geometry"]["lineWidth"]},
        "point": {"size": t["geometry"]["markerSize"] ** 2},
        "range": {
            "category": list(t["palette"]),
            "ramp": {"scheme": t["sequential"]},
            "diverging": {"scheme": t["diverging"]},
        },
    }
