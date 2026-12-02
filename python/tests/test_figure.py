import inspect

import matplotlib.pyplot as plt
import pytest

import molplot as mpl


def teardown_function():
    plt.close("all")


@pytest.mark.parametrize(
    ("nrows", "ncols", "size"),
    [
        (1, 1, (3.3, 3.3)),
        (1, 2, (3.3, 1.65)),
        (2, 2, (3.3, 3.3)),
        (1, 3, (7.0, 7.0 / 3)),
        (2, 4, (7.0, 3.5)),
    ],
)
def test_figsize_picks_column_width_and_square_panels(nrows, ncols, size):
    assert mpl.figsize(nrows, ncols) == pytest.approx(size)


def test_figsize_rejects_empty_grid():
    with pytest.raises(ValueError):
        mpl.figsize(0, 1)


def test_subplots_sets_size_and_dpi():
    fig, axs = mpl.subplots(1, 3)
    assert tuple(fig.get_size_inches()) == pytest.approx((7.0, 7.0 / 3))
    assert fig.dpi == 300
    assert len(axs) == 3


def test_subplots_passes_pyplot_arguments_through():
    fig, axs = mpl.subplots(2, 2, sharex=True, squeeze=False, width_ratios=[2, 1])
    assert axs.shape == (2, 2)
    assert axs[0, 0].get_shared_x_axes().joined(axs[0, 0], axs[1, 0])


def test_explicit_figsize_and_dpi_win():
    fig, _ax = mpl.subplots(figsize=(4, 2), dpi=150)
    assert tuple(fig.get_size_inches()) == pytest.approx((4, 2))
    assert fig.dpi == 150
    fig = mpl.figure(figsize=(5, 4))
    assert tuple(fig.get_size_inches()) == pytest.approx((5, 4))


def test_positional_arguments_match_pyplot():
    for ours, theirs in (
        (mpl.subplots, plt.subplots),
        (mpl.figure, plt.figure),
        (mpl.subplot_mosaic, plt.subplot_mosaic),
    ):
        ours_pos = [
            p.name
            for p in inspect.signature(ours).parameters.values()
            if p.kind is p.POSITIONAL_OR_KEYWORD
        ]
        theirs_pos = [
            p.name
            for p in inspect.signature(theirs).parameters.values()
            if p.kind is p.POSITIONAL_OR_KEYWORD
        ]
        assert ours_pos == theirs_pos


def test_figure_defaults_to_single_column_square():
    fig = mpl.figure()
    assert tuple(fig.get_size_inches()) == pytest.approx((3.3, 3.3))
    assert fig.dpi == 300


def test_figure_returns_existing_figure_unchanged():
    first = plt.figure(figsize=(2, 1))
    again = mpl.figure(first.number)
    assert again is first
    assert tuple(again.get_size_inches()) == pytest.approx((2, 1))


@pytest.mark.parametrize(
    ("mosaic", "size"),
    [
        ("AB", (3.3, 1.65)),
        ("AAB;CDB", (7.0, 7.0 / 3 * 2)),
        ("""
         AB
         CC
         """, (3.3, 3.3)),
        ([["a", "b", "c"]], (7.0, 7.0 / 3)),
    ],
)
def test_subplot_mosaic_sizes_from_grid(mosaic, size):
    fig, axd = mpl.subplot_mosaic(mosaic)
    assert tuple(fig.get_size_inches()) == pytest.approx(size)
    assert fig.dpi == 300
    assert axd


@pytest.mark.parametrize(("nrows", "ncols"), [(1, 1), (1, 2), (2, 3)])
def test_subplots_axes_boxes_are_square(nrows, ncols):
    fig, axs = mpl.subplots(nrows, ncols, squeeze=False)
    for ax in axs.ravel():
        ax.set_ylabel("a long label")
        ax.set_title("title")
    fig.canvas.draw()
    for ax in axs.ravel():
        box = ax.get_window_extent()
        assert box.width == pytest.approx(box.height, rel=1e-3)


def test_mosaic_spanning_panel_keeps_cell_shape():
    fig, axd = mpl.subplot_mosaic("AAB;CDB")
    fig.canvas.draw()
    assert axd["A"].get_box_aspect() == pytest.approx(0.5)
    assert axd["B"].get_box_aspect() == pytest.approx(2.0)
    assert axd["C"].get_box_aspect() == pytest.approx(1.0)


def test_explicit_figsize_or_ratios_leave_box_shape_free():
    _fig, ax = mpl.subplots(figsize=(4, 2))
    assert ax.get_box_aspect() is None
    _fig, axs = mpl.subplots(1, 2, width_ratios=[2, 1])
    assert all(ax.get_box_aspect() is None for ax in axs)
