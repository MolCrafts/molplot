import matplotlib.pyplot as plt
import numpy as np

import molplot as mpl


def teardown_function():
    plt.close("all")


def _diagonal():
    fig, ax = mpl.subplots()
    x = np.linspace(0, 1, 50)
    ax.plot(x, x, label="y = x")
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    return fig, ax


def test_legend_on_data_is_reported():
    fig, ax = _diagonal()
    ax.text(0.5, 0.5, "on the line", ha="center", va="center")
    found = mpl.overlaps(fig)
    assert any(o.kind == "label-data" and "on the line" in o.first for o in found)


def test_clear_corner_is_not_reported():
    fig, ax = _diagonal()
    ax.text(0.05, 0.95, "corner", ha="left", va="top")
    ax.legend(loc="lower right")
    assert mpl.overlaps(fig) == []


def test_text_on_text_is_reported():
    fig, ax = _diagonal()
    ax.text(0.1, 0.8, "first label", ha="left")
    ax.text(0.12, 0.8, "second label", ha="left")
    found = mpl.overlaps(fig)
    assert any(o.kind == "label-label" for o in found)


def test_markers_count_but_shaded_bands_do_not():
    fig, ax = mpl.subplots()
    ax.axvspan(0.0, 1.0, color="0.9")
    ax.plot([0.8], [0.2], "o", ms=6)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.text(0.1, 0.9, "over the band", va="top")
    assert mpl.overlaps(fig) == []
    ax.text(0.8, 0.2, "x", ha="center", va="center")
    assert any(o.kind == "label-data" for o in mpl.overlaps(fig))


def test_tick_labels_outside_view_are_ignored():
    fig, axs = mpl.subplots(1, 2)
    for ax in axs:
        ax.plot([150, 400], [0, 1])
        ax.set_xlim(140, 405)
    assert not [o for o in mpl.overlaps(fig) if "tick" in o.first]


def test_every_legend_on_an_axes_is_checked():
    fig, ax = _diagonal()
    first = ax.legend(loc="lower right")
    ax.add_artist(first)
    ax.legend([ax.lines[0]], ["second"], loc="center")
    found = mpl.overlaps(fig)
    assert any(o.first.startswith("legend 2") for o in found)
    assert not any(o.first.startswith("legend 1") for o in found)
