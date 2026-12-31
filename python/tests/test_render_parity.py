"""The paper renderer draws a spec the way Vega-Lite draws it on the web."""

import matplotlib.dates as mdates
import matplotlib.pyplot as plt
import pytest
from matplotlib.colors import to_hex
from matplotlib.lines import Line2D

from molplot import specs as S
from molplot.render import render
from molplot.vlmpl.formats import colormap, number_format

CATS = ["Cu", "Ag", "Au"]
DAY = 86_400_000


@pytest.fixture(autouse=True)
def _close():
    yield
    plt.close("all")


def _tasks(span=3_600_000):
    return [
        dict(id=1, label="first", start=0, end=span, status="run"),
        dict(id=2, label="second", start=span, end=2 * span, status="done"),
        dict(id=3, label="third", start=0, end=span, status="queued"),
    ]


def _tick_labels(ax, axis="y"):
    return [t.get_text() for t in getattr(ax, f"get_{axis}ticklabels")()]


def _bars(ax):
    return [p for p in ax.patches if p.get_visible()]


def test_gantt_lists_the_first_task_on_top_with_bars_as_tall_as_the_band():
    spec = S.gantt_spec(_tasks(), {"run": "#1f77b4"}, row_height=28, bar_width=18)
    fig, ax = render(spec)
    assert _tick_labels(ax)[:3] == ["first", "second", "third"]
    low, high = ax.get_ylim()
    assert low > high  # inverted: position 0 is at the top
    padding = spec["encoding"]["y"]["scale"]["paddingInner"]
    assert _bars(ax)[0].get_height() == pytest.approx(1 - padding)


def test_gantt_time_axis_reads_at_any_span_and_honours_a_format():
    for span in (3_600_000, 3 * DAY):
        fig, ax = render(S.gantt_spec(_tasks(span), {"run": "#000"}))
        assert isinstance(ax.xaxis.get_major_formatter(), mdates.ConciseDateFormatter)
        fig.canvas.draw()
        labels = [t for t in _tick_labels(ax, "x") if t]
        assert len(set(labels)) == len(labels) >= 2
    fig, ax = render(S.gantt_spec(_tasks(), {"run": "#000"}, x_format="%H:%M"))
    formatter = ax.xaxis.get_major_formatter()
    assert isinstance(formatter, mdates.DateFormatter) and formatter.fmt == "%H:%M"


def test_gantt_legend_follows_the_status_order():
    spec = S.gantt_spec(
        _tasks(), {"run": "#00f", "done": "#0f0", "queued": "#999"}, status_order=["queued", "done"]
    )
    fig, ax = render(spec)
    assert [t.get_text() for t in ax.get_legend().get_texts()] == ["queued", "done", "run"]


def test_horizontal_bars_list_categories_and_series_from_the_top():
    spec = S.bar_spec(CATS, [dict(id="a", values=[1, 2, 3]), dict(id="b", values=[3, 2, 1])], orientation="h")
    fig, ax = render(spec)
    assert ax.yaxis_inverted()
    assert _tick_labels(ax) == CATS
    a, b = _bars(ax)[0], _bars(ax)[3]  # Cu of series a, then of series b
    assert a.get_y() < b.get_y()  # a nearer position 0, the top


def test_stacks_grow_both_ways_from_zero_in_series_order():
    spec = S.bar_spec(
        ["x"], [dict(id="a", values=[2]), dict(id="b", values=[-1]), dict(id="c", values=[3])], mode_="stack"
    )
    fig, ax = render(spec)
    a, b, c = _bars(ax)
    assert (a.get_y(), a.get_height()) == (0, 2)
    assert (b.get_y(), b.get_height()) == (0, -1)
    assert (c.get_y(), c.get_height()) == (2, 3)


def test_stack_order_channel_puts_its_first_series_on_the_axis():
    spec = S.bar_spec(["x"], [dict(id="a", values=[2]), dict(id="b", values=[1])], mode_="stack")
    layer = spec["layer"][0]
    for row in layer["data"]["values"]:
        row["o"] = {"a": 1, "b": 0}[row["key"]]
    fig, ax = render(spec)
    first = ax.containers[0]
    assert first.get_label() == "b" and first.patches[0].get_y() == 0


def test_bar_band_width_follows_the_inner_padding():
    fig, ax = render(S.bar_spec(CATS, [dict(id="a", values=[1, 2, 3])], mode_="overlay", bargap=0.4))
    assert _bars(ax)[0].get_width() == pytest.approx(0.6)


def test_line_over_bars_is_drawn_on_the_categories_with_points():
    spec = S.bar_spec(
        CATS, [dict(id="a", values=[1, 2, 3]), dict(id="t", type="line", values=[0, 0, 0])], mode_="stack"
    )
    fig, ax = render(spec)
    (line,) = [l for l in ax.lines if l.get_label() == "t"]
    assert list(line.get_xdata()) == [0, 1, 2]
    assert list(line.get_ydata()) == [1, 2, 3]  # the running total of the bars
    assert line.get_marker() == "o"


def test_bar_value_axis_can_be_log():
    fig, ax = render(S.bar_spec(CATS, [dict(id="a", values=[1, 10, 100])], y_log=True))
    assert ax.get_yscale() == "log"
    assert _tick_labels(ax) != []


def test_bracket_between_categories_renders():
    spec = S.annotate_spec(
        S.bar_spec(CATS, [dict(id="a", values=[1, 2, 3])]),
        [dict(type="bracket", x="Cu", y=3.5, x2="Au", y2=3.5, label="pair")],
    )
    fig, ax = render(spec)
    assert "pair" in [t.get_text() for t in ax.texts]
    arrow = next(t for t in ax.texts if t.get_text() == "")
    assert arrow.xy[0] == 0 and arrow.xyann[0] == 2


def test_legend_sits_outside_on_the_right_with_circles_inside_the_saved_figure(tmp_path):
    spec = S.line_spec(
        [dict(id="a", x=[0, 1], y=[0, 1], band={"sd": [0.1, 0.1]}), dict(id="b", x=[0, 1], y=[1, 0])],
        show_legend=True,
    )
    fig, ax = render(spec)
    fig.canvas.draw()
    legend = ax.get_legend()
    assert legend.get_window_extent().x0 >= ax.get_window_extent().x1
    assert fig.bbox.contains(*legend.get_window_extent().p1)
    handles = legend.legend_handles
    assert all(isinstance(h, Line2D) and h.get_marker() == "o" for h in handles)
    # Not the pale band: the series colour at full strength.
    assert handles[0].get_alpha() is None
    assert to_hex(handles[0].get_markerfacecolor()) == spec["layer"][0]["encoding"]["color"]["scale"]["range"][0]


def test_points_take_vega_opacity_and_size():
    spec = S.scatter_spec([0, 1], [0, 1], size=6)
    fig, ax = render(spec)
    (points,) = [c for c in ax.collections if len(c.get_offsets()) == 2]
    assert points.get_alpha() == pytest.approx(0.7)
    assert points.get_sizes()[0] == pytest.approx(36 * 0.75**2)


@pytest.mark.parametrize(
    ("scheme", "name"),
    [("tealblues", "GnBu"), ("blues", "Blues"), ("viridis", "viridis"), ("nonsense", "viridis"), ({"name": "greys"}, "Greys")],
)
def test_vega_schemes_map_to_matplotlib(scheme, name):
    assert colormap(scheme).name == name


def test_numeric_colour_gets_a_labelled_colorbar_from_any_scheme():
    fig, ax = render(S.scatter_spec([0, 1, 2], [0, 1, 2], color=[1, 2, 3], colorscale="tealblues", show_scale=True))
    colorbar = fig.axes[-1]
    assert colorbar.get_ylabel() == "c"


def test_panels_title_is_bold_and_subtitle_is_not():
    child = S.line_spec([dict(id="a", x=[0, 1], y=[0, 1])])
    fig, axes = render(S.panels_spec([dict(spec=child, title="A")], title="Figure", subtitle="what it shows"))
    assert fig._suptitle.get_fontweight() == "bold"
    (subtitle,) = [t for t in fig.texts if t.get_text() == "what it shows"]
    assert subtitle.get_fontweight() == "normal"


def test_nice_zero_format_and_tick_count():
    spec = S.line_spec([dict(id="a", x=[0.3, 9.6], y=[2.2, 7.1])], y_zero=True, y_format=".1f", x_ticks=3)
    fig, ax = render(spec)
    assert ax.get_ylim() == (0, 8)  # zero, then nice
    assert ax.get_xlim() == (0, 10)  # nice
    fig.canvas.draw()
    assert all(t.endswith(".0") for t in _tick_labels(ax) if t)
    assert len(ax.get_xticks()) <= 5


def test_log_axis_labels_are_plain_numbers():
    fig, ax = render(S.line_spec([dict(id="a", x=[1, 100], y=[1, 2])], x_log=True))
    fig.canvas.draw()
    assert {"1", "10", "100"} <= set(_tick_labels(ax, "x"))


def test_text_follows_its_format():
    spec = S.interval_spec(["c"], [dict(id="a", values=[1.23456], xerr=[0.1])], labels=True)
    for layer in spec["layer"]:
        if layer["mark"].get("type") == "text":
            layer["encoding"]["text"]["format"] = ".3f"
    fig, ax = render(spec)
    assert "1.235" in [t.get_text() for t in ax.texts]


def test_render_reads_the_preset_and_mode_from_the_spec():
    spec = S.line_spec([dict(id="a", x=[0, 1], y=[0, 1])], preset="molplot-paper", mode="dark")
    fig, ax = render(spec)
    dark = S.vega_config("molplot-paper", "dark")["axis"]["labelColor"]
    assert to_hex(ax.xaxis.label.get_color()) == to_hex(dark) or to_hex(
        ax.get_xticklabels()[0].get_color()
    ) == to_hex(dark)
    assert fig.patch.get_alpha() == 0  # transparent, like the web


def test_number_formats_follow_d3():
    assert number_format(".2f")(3.14159) == "3.14"
    assert number_format("~s")(1500) == "1.5k"
    assert number_format(".0%")(0.25) == "25%"
    assert number_format(",d")(12345) == "12,345"
    assert number_format(".1e")(1234) == "1.2e+3"
    assert number_format("~g")(2.50) == "2.5"
    assert number_format("not a format") is None
    assert number_format("") is None
