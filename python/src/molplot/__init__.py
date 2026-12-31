"""MolPlot — unified scientific charting for the MolCrafts stack.

``import molplot as plt`` is a drop-in for :mod:`matplotlib.pyplot`. Every
pyplot name means what it means in pyplot; a name molplot does not define is
pyplot's (then matplotlib's), so a script needs no matplotlib import::

    import molplot as plt
    plt.style.use("molplot-paper")          # scienceplots base + MolPlot tokens
    fig, ax = plt.subplots()                # single column, square, 300 dpi
    ax.errorbar(x, y, yerr=sd, label="GAFF")
    plt.savefig("rho.pdf")

The presets are matplotlib styles: ``molplot``, ``molplot-paper`` and a
``-dark`` variant of each. ``subplots`` / ``figure`` / ``subplot_mosaic`` take
pyplot's arguments and return pyplot's objects, with journal sizes by default.

Beyond pyplot, the same chart can be built once as a Vega-Lite spec
(:func:`line_spec`, :func:`scatter_spec`, …) and drawn on the web or on paper
(:func:`render`, or one call with :mod:`molplot.charts`).
"""

from __future__ import annotations

from . import charts
from .convert import to_png, to_svg
from .figure import (
    DOUBLE_COLUMN,
    DPI,
    SINGLE_COLUMN,
    figsize,
    figure,
    subplot_mosaic,
    subplots,
)
from .overlap import Overlap, overlaps
from .palette import color, cycle, default_color, diverging, palette, sequential
from .preset import DEFAULT_PRESET, PRESET_NAMES, get_preset, resolve
from .render import render
from .specs import (
    interval_spec,
    annotate_spec,
    panels_spec,
    VL_SCHEMA,
    bar_spec,
    gantt_spec,
    line_spec,
    scatter_spec,
)
from .styles import available, preset_context, preset_rc, register, science_base, style_name
from .vega_config import vega_config

__version__ = "0.1.7"

# Register the presets as matplotlib styles so `style.use("molplot")` works.
register()

__all__ = [
    "__version__",
    # presets as matplotlib styles
    "available",
    "register",
    "science_base",
    "style_name",
    "preset_context",
    "preset_rc",
    # preset / tokens
    "get_preset",
    "resolve",
    "DEFAULT_PRESET",
    "PRESET_NAMES",
    # palette
    "palette",
    "cycle",
    "color",
    "default_color",
    "sequential",
    "diverging",
    # intermediate language (Vega-Lite spec builders)
    "interval_spec",
    "annotate_spec",
    "panels_spec",
    "line_spec",
    "scatter_spec",
    "bar_spec",
    "gantt_spec",
    "vega_config",
    "VL_SCHEMA",
    # render
    "render",
    "charts",
    # exact web-parity export
    "to_png",
    "to_svg",
    # journal-sized matplotlib figures
    "SINGLE_COLUMN",
    "DOUBLE_COLUMN",
    "DPI",
    "figsize",
    "figure",
    "subplots",
    "subplot_mosaic",
    # layout check
    "Overlap",
    "overlaps",
]


# ----------------------------------------------------------------------------
# pyplot drop-in
# ----------------------------------------------------------------------------

def use(backend: str, *, force: bool = True) -> None:
    """:func:`matplotlib.use`: select the backend.

    A preset name (``molplot.use("molplot-paper")``) is the older molplot call
    for ``style.use``; it still applies the preset, with a DeprecationWarning.
    """
    import warnings

    import matplotlib
    import matplotlib.style as mstyle

    if isinstance(backend, str) and backend in PRESET_NAMES:
        warnings.warn(
            f'molplot.use({backend!r}) applies a style; use molplot.style.use({backend!r}). '
            "molplot.use selects the matplotlib backend, as matplotlib.use does.",
            DeprecationWarning,
            stacklevel=2,
        )
        mstyle.use(backend)
        return
    matplotlib.use(backend, force=force)


def __getattr__(name: str):
    """Names molplot does not define are pyplot's, then matplotlib's."""
    if name.startswith("_"):
        raise AttributeError(f"module 'molplot' has no attribute {name!r}")
    import matplotlib
    import matplotlib.pyplot as pyplot

    for module in (pyplot, matplotlib):
        try:
            value = getattr(module, name)
        except AttributeError:
            continue
        return value
    raise AttributeError(f"module 'molplot' has no attribute {name!r}")


def __dir__() -> list[str]:
    import matplotlib.pyplot as pyplot

    return sorted(set(globals()) | {n for n in dir(pyplot) if not n.startswith("_")})

