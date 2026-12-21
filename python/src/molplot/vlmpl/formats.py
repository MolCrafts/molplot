"""Vega formats and schemes in matplotlib terms.

Vega-Lite writes number formats in d3-format (``".2f"``, ``"~s"``, ``".0%"``),
time formats in d3-time-format (strftime codes) and colour ramps as Vega scheme
names (``"blues"``, ``"tealblues"``). These translate them, and fall back to
matplotlib's own default when a format or scheme has no counterpart.
"""

from __future__ import annotations

import math
import re
from typing import Any, Callable

_D3 = re.compile(
    r"^(?P<fill>.?[<>=^])?(?P<sign>[-+( ])?(?P<symbol>[$#])?(?P<zero>0)?"
    r"(?P<width>\d+)?(?P<comma>,)?(?:\.(?P<precision>\d+))?(?P<trim>~)?"
    r"(?P<type>[eEfgGrs%dpoxXbc])?$"
)
_SI = {
    -24: "y", -21: "z", -18: "a", -15: "f", -12: "p", -9: "n", -6: "µ", -3: "m",
    0: "", 3: "k", 6: "M", 9: "G", 12: "T", 15: "P", 18: "E", 21: "Z", 24: "Y",
}


def _trim(text: str) -> str:
    """d3's ``~``: drop insignificant trailing zeros."""
    if "e" in text:
        mantissa, exponent = text.split("e", 1)
        return _trim(mantissa) + "e" + exponent
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text


def _exp(text: str) -> str:
    """d3 writes ``1.0e+3``, not Python's ``1.0e+03``."""
    return re.sub(r"e([+-])0*(\d)", r"e\1\2", text)


def number_format(spec: str | None) -> Callable[[float], str] | None:
    """A function formatting one number as d3-format ``spec`` would, or None."""
    if not spec:
        return None
    m = _D3.match(spec)
    if m is None:
        return None
    kind = m["type"] or ""
    precision = int(m["precision"]) if m["precision"] is not None else None
    comma = "," if m["comma"] else ""
    trim = bool(m["trim"])

    def fmt(value: float) -> str:
        if kind == "s":
            if value == 0:
                return "0"
            p = precision if precision is not None else 6
            power = max(-24, min(24, int(math.floor(math.log10(abs(value)) / 3) * 3)))
            scaled = format(value / 10**power, f".{p}g")
            # Rounding may carry into the next prefix (999.9k → 1000k).
            if abs(float(scaled)) >= 1000 and power < 24:
                power += 3
                scaled = format(value / 10**power, f".{p}g")
            return (_trim(scaled) if trim else scaled) + _SI[power]
        if kind == "%":
            p = 6 if precision is None else precision
            text = format(value * 100, f"{comma}.{p}f")
            return (_trim(text) if trim else text) + "%"
        if kind == "r":
            p = precision if precision is not None else 6
            text = format(float(f"{value:.{p}g}"), comma + "f") if value else "0"
            return _trim(text)
        if kind in ("d",):
            return format(int(round(value)), comma + "d")
        if kind in ("e", "E", "f", "g", "G"):
            p = "" if precision is None else f".{precision}"
            text = _exp(format(value, f"{comma}{p}{kind}"))
            return _trim(text) if trim else text
        # No type: d3's default is like ~g with 12 significant digits.
        text = format(value, f"{comma}.{precision if precision is not None else 12}g")
        return _exp(_trim(text))

    return fmt


def apply_number_format(axis: Any, spec: str | None) -> bool:
    fmt = number_format(spec)
    if fmt is None:
        return False
    from matplotlib.ticker import FuncFormatter

    axis.set_major_formatter(FuncFormatter(lambda v, _pos: fmt(v)))
    return True


#: Vega scheme name → matplotlib colormap name.
_SCHEMES = {
    "blues": "Blues", "greens": "Greens", "greys": "Greys", "oranges": "Oranges",
    "purples": "Purples", "reds": "Reds", "bluegreen": "BuGn", "bluepurple": "BuPu",
    "greenblue": "GnBu", "orangered": "OrRd", "purplebluegreen": "PuBuGn",
    "purpleblue": "PuBu", "purplered": "PuRd", "redpurple": "RdPu",
    "yellowgreenblue": "YlGnBu", "yellowgreen": "YlGn", "yelloworangebrown": "YlOrBr",
    "yelloworangered": "YlOrRd", "blueorange": "PuOr_r", "brownbluegreen": "BrBG",
    "purplegreen": "PRGn", "pinkyellowgreen": "PiYG", "purpleorange": "PuOr",
    "redblue": "RdBu", "redgrey": "RdGy", "redyellowblue": "RdYlBu",
    "redyellowgreen": "RdYlGn", "spectral": "Spectral", "tealblues": "GnBu",
    "teals": "BuGn", "warmgreys": "Greys", "goldgreen": "YlGn", "goldorange": "YlOrBr",
    "goldred": "YlOrRd", "lightgreyred": "Reds", "lightgreyteal": "GnBu",
    "lightmulti": "YlGnBu", "lightorange": "Oranges", "lighttealblue": "GnBu",
    "darkblue": "Blues_r", "darkgold": "YlOrBr_r", "darkgreen": "Greens_r",
    "darkmulti": "viridis", "darkred": "Reds_r", "rainbow": "rainbow",
    "sinebow": "hsv", "turbo": "turbo", "viridis": "viridis", "magma": "magma",
    "inferno": "inferno", "plasma": "plasma", "cividis": "cividis",
    "cubehelixdefault": "cubehelix",
}


def colormap(scheme: Any, default: str = "viridis") -> Any:
    """The matplotlib colormap for a Vega ``scale.scheme`` (a name or ``{name}``).

    An unknown name falls back to ``default`` instead of raising.
    """
    from matplotlib import colormaps

    name = scheme.get("name") if isinstance(scheme, dict) else scheme
    if not isinstance(name, str) or not name:
        return colormaps[default]
    for candidate in (name, _SCHEMES.get(name.lower()), name.capitalize()):
        if candidate and candidate in colormaps:
            return colormaps[candidate]
    return colormaps[default]


_D3_TIME = {"%L": "%f", "%e": "%d", "%-d": "%d", "%Q": "%s", "%q": "%m"}


def time_format(spec: str | None) -> str | None:
    """A strftime string for a d3-time-format string (they share most codes)."""
    if not spec:
        return None
    for d3, py in _D3_TIME.items():
        spec = spec.replace(d3, py)
    return spec
