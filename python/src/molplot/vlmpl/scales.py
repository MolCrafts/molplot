"""Scale binding — the interpreter's semantic pass.

Turns typed channels into the things matplotlib needs: colour lookups, numeric
maps for per-series stroke width / opacity, and positional-axis configuration
(log scaling and explicit domain limits). Applying positional scales is exactly
the step the ad-hoc renderer skipped, so log axes and fixed domains were lost.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from .model import Channel


@dataclass(frozen=True)
class ColorMap:
    """Resolved colour encoding.

    ``kind`` is one of ``nominal`` (``mapping`` is a value→hex dict),
    ``quantitative`` (``mapping`` is a colour-scheme name for a cmap),
    ``literal`` (the field value *is* the colour), or ``none``.
    """

    kind: str
    mapping: Any = None


def color_map(channel: Channel | None) -> ColorMap:
    if channel is None:
        return ColorMap("none")
    if channel.type == "quantitative":
        return ColorMap("quantitative", channel.scale.scheme if channel.scale else None)
    scale = channel.scale
    if scale and scale.domain is not None and scale.range is not None:
        return ColorMap("nominal", dict(zip(scale.domain, scale.range)))
    return ColorMap("literal")


def numeric_map(channel: Channel | None) -> dict | None:
    """A value→number map for a per-field ``strokeWidth`` / ``opacity`` channel
    (domain/range scale). Returns None when the channel carries no such scale.
    """
    if channel is None or channel.scale is None:
        return None
    scale = channel.scale
    if scale.domain is not None and scale.range is not None:
        return dict(zip(scale.domain, scale.range))
    return None


def _local_tz():
    """Vega draws time in the viewer's local zone."""
    from datetime import datetime

    return datetime.now().astimezone().tzinfo


def _data_limits(ax: Any, axis: str, log: bool = False) -> tuple[float, float] | None:
    import math

    lim = ax.dataLim.intervalx if axis == "x" else ax.dataLim.intervaly
    lo, hi = float(min(lim)), float(max(lim))
    if log and lo <= 0:
        # A bar starts at zero, which a log axis cannot show.
        lo = float(ax.dataLim.minposx if axis == "x" else ax.dataLim.minposy)
    if not (math.isfinite(lo) and math.isfinite(hi)) or not ax.has_data():
        return None
    return lo, hi


def _nice_limits(lo: float, hi: float, log: bool, ticks: int | None) -> tuple[float, float]:
    """Vega's ``nice``: widen the domain to round tick values."""
    import math

    if log:
        if lo <= 0:
            return lo, hi
        return 10 ** math.floor(math.log10(lo)), 10 ** math.ceil(math.log10(hi))
    if lo == hi:
        return lo, hi
    from matplotlib.ticker import MaxNLocator

    values = MaxNLocator(nbins=ticks or "auto", steps=[1, 2, 2.5, 5, 10]).tick_values(lo, hi)
    eps = (hi - lo) * 1e-9
    below = [t for t in values if t <= lo + eps]
    above = [t for t in values if t >= hi - eps]
    return (max(below) if below else lo), (min(above) if above else hi)


def apply_positional(ax: Any, axis: str, channel: Channel | None, bar_value: bool = False) -> None:
    """Apply a positional channel's scale and axis to ``ax`` (``axis`` is x or y).

    ``log`` scaling, an explicit domain, or Vega's ``nice``/``zero`` widening of
    the data extent; the axis ``format`` and ``tickCount``; local-time ticks on a
    temporal axis. Categorical channels are left to the mark encoder.
    """
    if channel is None:
        return
    from matplotlib.ticker import FuncFormatter, MaxNLocator, NullFormatter

    from .formats import apply_number_format, time_format

    scale = channel.scale
    target = ax.xaxis if axis == "x" else ax.yaxis
    set_scale = ax.set_xscale if axis == "x" else ax.set_yscale
    set_lim = ax.set_xlim if axis == "x" else ax.set_ylim
    log = scale is not None and scale.type == "log"
    if log:
        set_scale("log")
    if channel.type == "temporal":
        import matplotlib.dates as mdates

        tz = _local_tz()
        fmt = time_format(channel.axis_format)
        # About one label per inch of axis, as Vega spaces its time ticks.
        size = ax.get_window_extent().width if axis == "x" else ax.get_window_extent().height
        room = max(3, int(1.8 * size / ax.figure.dpi))
        locator = mdates.AutoDateLocator(
            tz=tz, minticks=2, maxticks=channel.tick_count or room
        )
        target.set_major_locator(locator)
        target.set_major_formatter(
            mdates.DateFormatter(fmt, tz=tz)
            if fmt
            else mdates.ConciseDateFormatter(locator, tz=tz)
        )
        return
    if channel.type not in (None, "quantitative"):
        return
    if scale is not None and scale.domain is not None:
        set_lim(scale.domain[0], scale.domain[-1])
    elif scale is not None or bar_value:
        # Vega-Lite defaults for a quantitative position: nice, and zero unless
        # the spec says otherwise (MolPlot's line and scatter specs do).
        limits = _data_limits(ax, axis, log)
        if limits is not None:
            lo, hi = limits
            zero = scale.zero if scale is not None and scale.zero is not None else True
            if zero and not log:
                lo, hi = min(lo, 0.0), max(hi, 0.0)
            if scale is None or scale.nice is not False:
                lo, hi = _nice_limits(lo, hi, log, channel.tick_count)
            if lo < hi:
                set_lim(lo, hi)
    if channel.tick_count and not log:
        target.set_major_locator(MaxNLocator(nbins=channel.tick_count))
    if not apply_number_format(target, channel.axis_format) and log:
        # Vega labels a log axis 1, 10, 100, not 10⁰, 10¹, 10².
        target.set_major_formatter(FuncFormatter(lambda v, _pos: format(v, "g")))
        target.set_minor_formatter(NullFormatter())
