"""The Python half of the spec parity check.

core/tests/spec-parity.test.ts builds the same cases in TypeScript and both
compare against tests/fixtures/specs.json.
"""

import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pytest

from molplot.specs import (
    annotate_spec,
    bar_spec,
    gantt_spec,
    interval_spec,
    line_spec,
    panels_spec,
    scatter_spec,
)
from molplot.vega_config import vega_config

FIXTURE = Path(__file__).parents[2] / "tests/fixtures/specs.json"
PAPER = "molplot-paper"
CATS = ["Cu", "Ag", "Au"]


def cases():
    out = {}
    out["line_axes_options"] = line_spec(
        [
            dict(id="A", width=3, opacity=0.5, mode="lines+markers", x=[1, 10, 100], y=[2, 3, 5]),
            dict(id="B", color="#ff0000", x=[1, 10], y=[1, 2]),
        ],
        x_label="t",
        x_log=True,
        x_format=".1e",
        x_ticks=4,
        y_label="E",
        y_domain=[0, 6],
        y_zero=True,
        show_legend=True,
        preset=PAPER,
        mode="dark",
        width=360,
        height=240,
    )
    out["line_band_legend"] = line_spec(
        [
            dict(id="A", x=[1, 2, 3], y=[3, 5, 4], band={"sd": [1, 1, 2]}, xerr={"sd": [0.1, 0.2, 0.1]}),
            dict(id="B", x=[1, 2, 3], y=[1, 2, 2], yerr=[0.5, 0.5, 1]),
        ],
        show_legend=True,
    )
    out["scatter_axes_options"] = scatter_spec(
        [1, 10, 100],
        [3, 1, 2],
        x_label="x",
        x_log=True,
        x_format="~s",
        x_ticks=3,
        y_label="y",
        y_domain=[0, 4],
        y_zero=True,
        size=0,
        color="#123456",
        preset=PAPER,
    )
    out["scatter_colorscale_err"] = scatter_spec(
        [1, 2, 3],
        [3, 1, 2],
        # A numpy array of numpy ints is a numeric colour, like a list of numbers.
        color=np.array([1, 2, 3]),
        colorscale="viridis",
        show_scale=True,
        xerr={"sd": [0.1, 0.1, 0.2]},
        yerr={"lower": [2, 0, 1], "upper": [4, 2, 3]},
        mode="dark",
    )
    ab = [dict(id="A", values=[1, 2, 3]), dict(id="B", label="bee", color="#00ff00", values=[3, -1, 1])]
    out["bar_group"] = bar_spec(CATS, ab, show_legend=True)
    out["bar_stack_line"] = bar_spec(
        CATS,
        [*ab, dict(id="T", type="line", values=[0, 0, 0])],
        mode_="stack",
        x_label="metal",
        y_label="E",
        y_format=".2f",
        y_ticks=5,
        preset=PAPER,
        mode="dark",
    )
    out["bar_overlay_h_log"] = bar_spec(
        CATS,
        ab[:1],
        mode_="overlay",
        orientation="h",
        bargap=0.4,
        x_label="E",
        x_log=True,
        y_label="metal",
    )
    out["bar_ragged_text"] = bar_spec(
        CATS,
        [
            dict(id="A", values=[1, 2], text=["one"], customdata=[{"k": 1}]),
            dict(id="B", values=[1, 1, 1]),
            dict(id="L", type="line", values=[2], customdata=["c"]),
        ],
        y_domain=[0, 5],
    )
    tasks = [
        dict(id="t1", label="job1", start="2024-01-01T00:00:00Z", end="2024-01-02T00:00:00Z", status="done"),
        dict(id="t2", label="job2", start=1704067200000, end=1704153600000, status="run", customdata={"a": 1}),
        dict(
            id="t3",
            label="job1",
            # Naive is UTC; an aware time converts to UTC.
            start=datetime(2024, 1, 3, 6, 30),
            end=datetime(2024, 1, 4, 13, 0, 0, 250000, tzinfo=timezone(timedelta(hours=1))),
            status="queued",
        ),
    ]
    out["gantt_times"] = gantt_spec(
        tasks,
        {"done": "#00aa00", "run": "#0000aa"},
        status_labels={"done": "Done"},
        status_opacity={"queued": 0.4},
        status_order=["run", "done"],
        x_label="time",
        x_format="%b %d",
        x_ticks=4,
        preset=PAPER,
        mode="dark",
    )
    out["interval_log"] = interval_spec(
        ["C", "A"],
        [
            dict(id="A", values=[1, 20], xerr=[0.5, 5]),
            dict(id="B", values=[3, 40], xerr={"sd": [1, 1]}),
        ],
        labels=True,
        x_label="k",
        x_log=True,
        x_format="~g",
        x_ticks=3,
        y_label="case",
        preset=PAPER,
    )
    out["ann_bar"] = annotate_spec(
        out["bar_group"],
        [
            dict(type="span", axis="x", at="Ag", end="Au"),
            dict(type="rule", axis="y", at=2, label="two"),
            dict(type="bracket", x="Cu", y=3, x2="Au", y2=3, label="pair"),
        ],
    )
    out["ann_gantt"] = annotate_spec(
        out["gantt_times"],
        [
            dict(type="rule", axis="x", at="2024-01-02T00:00:00.000Z", label="now"),
            dict(type="span", axis="y", at="job1", end="job1"),
        ],
    )
    out["ann_interval"] = annotate_spec(
        out["interval_log"],
        [dict(type="rule", axis="x", at=10), dict(type="text", x=2, y="C", label="here")],
    )
    panels = [
        dict(spec=out["line_band_legend"], title="L", ratio=1.5),
        dict(spec=out["bar_stack_line"], title="B"),
        dict(spec=out["gantt_times"], title="G"),
    ]
    out["panels_column"] = panels_spec(panels, layout="column", title="T", width=200)
    out["panels_grid"] = panels_spec(panels, layout="grid", columns=2, subtitle="sub", caption="cap")
    for preset in ("molplot", PAPER):
        for mode in ("light", "dark"):
            out[f"config_{preset}_{mode}"] = vega_config(preset, mode)
    out["config_scaled"] = vega_config("molplot", "light", font_scale=1.35)
    return json.loads(json.dumps(out))


BUILT = cases()
FIXED = json.loads(FIXTURE.read_text())


def test_covers_the_same_cases_as_the_fixture():
    assert sorted(BUILT) == sorted(FIXED)


@pytest.mark.parametrize("name", sorted(FIXED))
def test_matches_typescript(name):
    assert BUILT[name] == FIXED[name]


def test_dates_convert_like_javascript():
    from molplot.specs import _iso

    assert _iso(date(2024, 1, 3)) == "2024-01-03T00:00:00.000Z"
    assert _iso(np.datetime64("2024-01-03T06:30:00.125")) == "2024-01-03T06:30:00.125Z"
    assert _iso(0) == "1970-01-01T00:00:00.000Z"


def test_x_and_y_of_different_lengths_are_refused():
    with pytest.raises(ValueError, match="x has 3 values and y has 2"):
        line_spec([dict(id="A", x=[1, 2, 3], y=[1, 2])])
    with pytest.raises(ValueError, match="x has 2 values and y has 1"):
        scatter_spec([1, 2], [1])


def test_more_bar_values_than_categories_are_refused():
    with pytest.raises(ValueError, match="4 values for 3 categories"):
        bar_spec(CATS, [dict(id="A", values=[1, 2, 3, 4])])


def test_unknown_annotation_is_refused():
    with pytest.raises(ValueError, match="Unknown annotation"):
        annotate_spec(BUILT["bar_group"], [dict(type="arrow")])
