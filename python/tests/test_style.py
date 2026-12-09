import matplotlib.pyplot as plt

import molplot


def test_available_lists_presets():
    assert set(molplot.available()) >= {"molplot", "molplot-paper"}


def test_register_adds_mplstyle_to_library():
    import matplotlib.style as mstyle

    molplot.register()
    assert "molplot" in mstyle.library


def test_style_context_applies_and_restores():
    before = plt.rcParams["axes.prop_cycle"].by_key()["color"]
    with molplot.style("molplot"):
        inside = plt.rcParams["axes.prop_cycle"].by_key()["color"]
        assert inside[0] == "#0c5da5"
    after = plt.rcParams["axes.prop_cycle"].by_key()["color"]
    assert after == before


def test_use_applies_persistently():
    molplot.use("molplot")
    assert plt.rcParams["axes.prop_cycle"].by_key()["color"][0] == "#0c5da5"
    assert plt.rcParams["font.size"] == 10


def test_science_base_present_when_scienceplots_installed():
    # scienceplots is a hard dependency, so the base must resolve non-empty.
    assert molplot.science_base("molplot") == ["science", "no-latex"]


def test_scienceplots_styles_register_from_their_files_without_deprecated_matplotlib(monkeypatch):
    import importlib
    import warnings

    import matplotlib.style as mstyle

    # `molplot.style` the attribute is the context manager; this is the module.
    style = importlib.import_module("molplot.style")
    monkeypatch.setattr(style, "_scienceplots", None)
    monkeypatch.setattr(mstyle, "library", {name: rc for name, rc in mstyle.library.items() if name not in {"science", "no-latex", "ieee"}})
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        assert style.register_scienceplots()
    # Top-level and nested style files, with their own keys.
    assert mstyle.library["science"]["axes.prop_cycle"] is not None
    assert mstyle.library["no-latex"]["text.usetex"] is False
    assert "ieee" in mstyle.available
