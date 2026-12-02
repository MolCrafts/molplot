"""Journal-sized figures with the pyplot call signatures.

``subplots`` / ``figure`` / ``subplot_mosaic`` take the same arguments as their
``matplotlib.pyplot`` namesakes and return the same objects. Only the defaults
differ: a paper figure is one of two widths, a single column (3.3 in) for up to
two panel columns or the full page (7 in) above that, with square panels, at
300 dpi. ``figsize`` / ``dpi`` passed explicitly win.

>>> import molplot as mpl
>>> mpl.style.use("molplot-paper")
>>> fig, ax = mpl.subplots()                 # 3.3 x 3.3 in
>>> fig, axs = mpl.subplots(1, 3)            # 7.0 x 2.33 in
>>> fig, axd = mpl.subplot_mosaic("AAB;CDB") # 7.0 x 4.67 in
"""

from __future__ import annotations

from typing import Any

__all__ = [
    "SINGLE_COLUMN",
    "DOUBLE_COLUMN",
    "DPI",
    "figsize",
    "figure",
    "subplots",
    "subplot_mosaic",
]

SINGLE_COLUMN = 3.3
DOUBLE_COLUMN = 7.0
DPI = 300


def figsize(nrows: int = 1, ncols: int = 1) -> tuple[float, float]:
    """Figure size in inches for an ``nrows`` x ``ncols`` grid of square panels.

    Width is :data:`SINGLE_COLUMN` for ``ncols <= 2`` and :data:`DOUBLE_COLUMN`
    above that.
    """
    if nrows < 1 or ncols < 1:
        raise ValueError(f"nrows and ncols must be >= 1, got {nrows} x {ncols}")
    width = SINGLE_COLUMN if ncols <= 2 else DOUBLE_COLUMN
    return width, width / ncols * nrows


def _defaults(kwargs: dict[str, Any], nrows: int, ncols: int) -> dict[str, Any]:
    if kwargs.get("figsize") is None:
        kwargs["figsize"] = figsize(nrows, ncols)
    if kwargs.get("dpi") is None:
        kwargs["dpi"] = DPI
    return kwargs


def _square(axes: Any) -> None:
    """Make each axes box as tall as its grid cells are wide.

    The figure size alone only makes the grid cells square; tick labels, axis
    labels and titles then take their room out of the cell and leave a
    rectangular plot area. A box aspect pins the plot area itself. A panel that
    spans cells keeps their shape (two columns wide, one row tall is 1:2).
    Width or height ratios mean the user chose the shapes, so they are left alone.
    """
    import numpy as np

    for ax in np.ravel(axes):
        spec = ax.get_subplotspec()
        if spec is None:
            continue
        rows, cols = spec.rowspan, spec.colspan
        ax.set_box_aspect(len(rows) / len(cols))


def _ratios_given(kwargs: dict[str, Any]) -> bool:
    gridspec_kw = kwargs.get("gridspec_kw") or {}
    return any(
        kwargs.get(key) is not None or gridspec_kw.get(key) is not None
        for key in ("width_ratios", "height_ratios")
    )


def subplots(nrows: int = 1, ncols: int = 1, **kwargs: Any) -> tuple[Any, Any]:
    """:func:`matplotlib.pyplot.subplots` at journal width, square panels, 300 dpi."""
    import matplotlib.pyplot as plt

    square = kwargs.get("figsize") is None and not _ratios_given(kwargs)
    fig, axes = plt.subplots(nrows, ncols, **_defaults(kwargs, nrows, ncols))
    if square:
        _square(axes)
    return fig, axes


def figure(num: Any = None, figsize: Any = None, dpi: float | None = None, **kwargs: Any) -> Any:
    """:func:`matplotlib.pyplot.figure`, single column and square by default.

    An existing figure (``num`` naming one, or a ``Figure``) is returned as is.
    """
    import matplotlib.pyplot as plt
    from matplotlib.figure import FigureBase

    if isinstance(num, FigureBase) or (num is not None and plt.fignum_exists(num)):
        return plt.figure(num, figsize=figsize, dpi=dpi, **kwargs)
    kwargs = _defaults({"figsize": figsize, "dpi": dpi, **kwargs}, 1, 1)
    return plt.figure(num, **kwargs)


def _mosaic_shape(mosaic: Any) -> tuple[int, int]:
    if isinstance(mosaic, str):
        sep = ";" if ";" in mosaic else "\n"
        rows = [row.strip() for row in mosaic.split(sep) if row.strip()]
    else:
        rows = list(mosaic)
    if not rows:
        raise ValueError("mosaic is empty")
    return len(rows), len(rows[0])


def subplot_mosaic(mosaic: Any, **kwargs: Any) -> tuple[Any, Any]:
    """:func:`matplotlib.pyplot.subplot_mosaic`, sized from the mosaic's grid."""
    import matplotlib.pyplot as plt

    nrows, ncols = _mosaic_shape(mosaic)
    square = kwargs.get("figsize") is None and not _ratios_given(kwargs)
    fig, axd = plt.subplot_mosaic(mosaic, **_defaults(kwargs, nrows, ncols))
    if square:
        _square(list(axd.values()))
    return fig, axd
