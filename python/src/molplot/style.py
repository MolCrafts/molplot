"""scienceplots wrapper + unified-preset injection.

``molplot.use()`` / ``molplot.style()`` apply the scienceplots base styles named
by the preset (``science``, ``nature``, …) and then overlay the MolPlot tokens
(:func:`molplot.preset.rc_params`). The overlay is what makes a scienceplots
figure share its palette, type scale, and grid with the Vega-Lite web renderer.

The generated ``*.mplstyle`` files are also registered with matplotlib's style
library, so ``plt.style.use("molplot")`` works directly (without the
scienceplots base) for users who want just the tokens.
"""

from __future__ import annotations

import contextlib
import importlib.util
from pathlib import Path
from typing import Any, Iterator

from .preset import DEFAULT_PRESET, Mode, get_preset, rc_params

__all__ = ["use", "style", "available", "register", "science_base"]

_PRESETS_DIR = Path(__file__).parent / "presets"
_registered = False


def _register_styles(paths: list[Path]) -> None:
    """Add style files to matplotlib's library, keyed by file stem.

    Each file is read with the stable public ``matplotlib.rc_params_from_file``
    (``use_default_template=False`` keeps only the file's own keys), not with
    ``matplotlib.style``'s directory readers: those are private, were moved in
    3.11 and are deprecated for removal in 3.13.
    """
    import matplotlib as mpl
    import matplotlib.style as mstyle

    for path in paths:
        mstyle.library.setdefault(path.stem, {}).update(
            mpl.rc_params_from_file(path, use_default_template=False)
        )
    mstyle.available[:] = sorted(mstyle.library.keys())


_scienceplots: bool | None = None


def register_scienceplots() -> bool:
    """Register the scienceplots style sheets. Returns False if it is absent.

    The files under its ``styles/`` are read directly. ``import scienceplots``
    would register them through the matplotlib functions deprecated in 3.11.
    """
    global _scienceplots
    if _scienceplots is None:
        spec = importlib.util.find_spec("scienceplots")
        locations = list(spec.submodule_search_locations or []) if spec else []
        if locations:
            _register_styles(
                sorted((Path(locations[0]) / "styles").rglob("*.mplstyle"))
            )
        _scienceplots = bool(locations)
    return _scienceplots


def register() -> None:
    """Register the generated ``*.mplstyle`` files with matplotlib (idempotent)."""
    global _registered
    if _registered:
        return
    _register_styles(sorted(_PRESETS_DIR.glob("*.mplstyle")))
    _registered = True


def science_base(name: str = DEFAULT_PRESET) -> list[str]:
    """The scienceplots base style names layered under a preset's overlay."""
    base = list(get_preset(name)["sciencePlotsBase"])
    return base if register_scienceplots() else []


def _style_stack(name: str, mode: Mode) -> list[Any]:
    """[*scienceplots base names, molplot rc overlay dict] for plt.style APIs."""
    register()
    from matplotlib.font_manager import fontManager

    rc = rc_params(name, mode)
    # A generic family resolves to one face. Additional named faces let
    # matplotlib select a glyph from another font within the same string.
    installed = {font.name for font in fontManager.ttflist}
    family = rc["font.family"]
    rc["font.family"] = [family, *(f for f in rc["font." + family] if f in installed)]
    return [*science_base(name), rc]


def use(name: str = DEFAULT_PRESET, mode: Mode = "light") -> None:
    """Apply a preset persistently (scienceplots base + MolPlot overlay).

    >>> import molplot
    >>> molplot.use("molplot")          # default
    >>> molplot.use("molplot-paper")    # serif, high-DPI, nature base
    >>> molplot.use("molplot", mode="dark")
    """
    import matplotlib.pyplot as plt

    plt.style.use(_style_stack(name, mode))


@contextlib.contextmanager
def style(name: str = DEFAULT_PRESET, mode: Mode = "light") -> Iterator[None]:
    """Scoped preset — restores the previous rcParams on exit.

    >>> with molplot.style("molplot-paper"):
    ...     ax.plot(x, y)
    """
    import matplotlib.pyplot as plt

    with plt.style.context(_style_stack(name, mode)):
        yield


def available() -> list[str]:
    """Preset names usable with :func:`use` / :func:`style`."""
    from .preset import PRESET_NAMES

    return list(PRESET_NAMES)
