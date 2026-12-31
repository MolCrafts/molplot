"""MolPlot presets as matplotlib styles.

``molplot.style`` is matplotlib's own style module. Importing molplot registers
each preset in its library under the preset name (``molplot``,
``molplot-paper``, and a ``-dark`` variant of each) as the full stack: the
scienceplots base styles the preset names, then the MolPlot token overlay
(:func:`molplot.preset.rc_params`). So the matplotlib call is the whole preset::

    import molplot as plt
    plt.style.use("molplot-paper")
    with plt.style.context("molplot-dark"):
        ...

The overlay is what makes a scienceplots figure share its palette, type scale
and grid with the Vega-Lite web renderer.
"""

from __future__ import annotations

import contextlib
import importlib.util
from pathlib import Path
from typing import Any, Iterator

from .preset import DEFAULT_PRESET, Mode, get_preset, rc_params

__all__ = ["available", "register", "science_base", "style_name"]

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
    """Register the presets with matplotlib's style library (idempotent).

    The generated ``*.mplstyle`` overlays are read first; each preset name is then
    replaced by its full stack, so ``style.use(name)`` applies the whole preset.
    """
    global _registered
    if _registered:
        return
    _registered = True
    _register_styles(sorted(_PRESETS_DIR.glob("*.mplstyle")))
    _register_presets()


def science_base(name: str = DEFAULT_PRESET) -> list[str]:
    """The scienceplots base style names layered under a preset's overlay."""
    base = list(get_preset(name)["sciencePlotsBase"])
    return base if register_scienceplots() else []


def _style_stack(name: str, mode: Mode) -> list[Any]:
    """[*scienceplots base names, molplot rc overlay dict]."""
    from matplotlib.font_manager import fontManager

    rc = rc_params(name, mode)
    # A generic family resolves to one face. Additional named faces let
    # matplotlib select a glyph from another font within the same string.
    installed = {font.name for font in fontManager.ttflist}
    family = rc["font.family"]
    rc["font.family"] = [family, *(f for f in rc["font." + family] if f in installed)]
    return [*science_base(name), rc]


def style_name(name: str = DEFAULT_PRESET, mode: Mode = "light") -> str:
    """The matplotlib style name of a preset in a mode (``molplot-paper-dark``)."""
    get_preset(name)
    return name if mode == "light" else f"{name}-{mode}"


def preset_rc(name: str = DEFAULT_PRESET, mode: Mode = "light") -> dict[str, Any]:
    """The full preset as one rc dict: scienceplots base, then the overlay."""
    import matplotlib.style as mstyle

    register_scienceplots()
    rc: dict[str, Any] = {}
    stack = _style_stack(name, mode)
    for item in stack:
        rc.update(mstyle.library[item] if isinstance(item, str) else item)
    return rc


def _register_presets() -> None:
    import matplotlib.style as mstyle

    from .preset import PRESET_NAMES

    for name in PRESET_NAMES:
        for mode in ("light", "dark"):
            mstyle.library[style_name(name, mode)] = preset_rc(name, mode)  # type: ignore[assignment]
    mstyle.available[:] = sorted(mstyle.library.keys())


@contextlib.contextmanager
def preset_context(name: str = DEFAULT_PRESET, mode: Mode = "light") -> Iterator[None]:
    """``matplotlib.style.context`` for a preset; restores rcParams on exit."""
    import matplotlib.style as mstyle

    register()
    with mstyle.context(style_name(name, mode)):
        yield


def available() -> list[str]:
    """Preset names usable with ``molplot.style.use``."""
    from .preset import PRESET_NAMES

    return list(PRESET_NAMES)
