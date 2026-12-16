"""Vega-Lite ``config`` builder — the Python mirror of the TypeScript
``vegaConfig``. Injecting this into a spec makes it render (via vl-convert or
the browser) with the same palette, type scale, and grid as the matplotlib
``rcParams`` overlay — two encodings of one preset."""

from __future__ import annotations

from typing import Any

from .preset import DEFAULT_PRESET, Mode, resolve

__all__ = ["vega_config"]


def vega_config(name: str = DEFAULT_PRESET, mode: Mode = "light") -> dict[str, Any]:
    t = resolve(name, mode)
    sizes = t["font_size"]
    return {
        "background": "transparent",
        "font": t["font_family"],
        "padding": dict.fromkeys(("left", "right", "top", "bottom"), 7),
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
            "tickSize": 4,
            "titleFontStyle": "normal",
            "labelFontStyle": "normal",
            "titlePadding": 7,
            "labelPadding": 4,
            "labelLimit": 200,
            "titleLimit": 240,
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
            "titleLimit": 160,
            "labelLimit": 140,
            "padding": 3,
            "offset": 4,
            "rowPadding": 2,
            "columnPadding": 6,
            "symbolSize": 40,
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
