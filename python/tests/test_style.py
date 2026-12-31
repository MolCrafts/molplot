import matplotlib
import matplotlib.pyplot as plt
import matplotlib.style as mstyle
import pytest

import molplot


def test_available_lists_presets():
    assert set(molplot.available()) >= {"molplot", "molplot-paper"}


def test_presets_are_matplotlib_styles_in_both_modes():
    molplot.register()
    for name in ("molplot", "molplot-paper"):
        assert name in mstyle.library and f"{name}-dark" in mstyle.available
    assert molplot.style_name("molplot-paper", "dark") == "molplot-paper-dark"


def test_style_context_applies_and_restores():
    before = plt.rcParams["axes.prop_cycle"].by_key()["color"]
    with molplot.style.context("molplot"):
        inside = plt.rcParams["axes.prop_cycle"].by_key()["color"]
        assert inside[0] == "#0c5da5"
    after = plt.rcParams["axes.prop_cycle"].by_key()["color"]
    assert after == before


def test_style_use_applies_the_scienceplots_base_and_overlay():
    with plt.rc_context():
        molplot.style.use("molplot")
        assert plt.rcParams["axes.prop_cycle"].by_key()["color"][0] == "#0c5da5"
        assert plt.rcParams["font.size"] == 10
        # From the scienceplots "science" base, which the overlay leaves alone.
        assert plt.rcParams["xtick.direction"] == "in"


def test_style_use_dark_variant():
    with plt.rc_context():
        molplot.style.use("molplot-dark")
        assert plt.rcParams["axes.facecolor"] != "white"


def test_preset_context_is_the_style_context():
    with molplot.preset_context("molplot-paper", "dark"):
        assert plt.rcParams["axes.prop_cycle"].by_key()["color"][0] == molplot.preset_rc(
            "molplot-paper", "dark"
        )["axes.prop_cycle"].by_key()["color"][0]


def test_use_is_the_backend_switch_and_keeps_the_old_preset_call():
    backend = matplotlib.get_backend()
    molplot.use("agg")
    assert matplotlib.get_backend().lower() == "agg"
    with plt.rc_context(), pytest.warns(DeprecationWarning, match="style.use"):
        molplot.use("molplot")
        assert plt.rcParams["axes.prop_cycle"].by_key()["color"][0] == "#0c5da5"
    molplot.use(backend)


def test_science_base_present_when_scienceplots_installed():
    # scienceplots is a hard dependency, so the base must resolve non-empty.
    assert molplot.science_base("molplot") == ["science", "no-latex"]


def test_scienceplots_styles_register_from_their_files_without_deprecated_matplotlib(monkeypatch):
    import warnings

    from molplot import styles

    monkeypatch.setattr(styles, "_scienceplots", None)
    monkeypatch.setattr(mstyle, "library", {name: rc for name, rc in mstyle.library.items() if name not in {"science", "no-latex", "ieee"}})
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        assert styles.register_scienceplots()
    # Top-level and nested style files, with their own keys.
    assert mstyle.library["science"]["axes.prop_cycle"] is not None
    assert mstyle.library["no-latex"]["text.usetex"] is False
    assert "ieee" in mstyle.available
