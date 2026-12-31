"""Portable research figures. Both suites compare the complete serialized specs."""

import json
from pathlib import Path

import matplotlib.pyplot as plt
import pytest
from matplotlib.collections import PolyCollection, PathCollection
from matplotlib.container import ErrorbarContainer
from matplotlib.text import Annotation

import molplot as mp

FIXTURE = Path(__file__).parents[2] / "tests/fixtures/research.json"


def figures():
    line = mp.line_spec(
        [
            dict(id="A", x=[1, 2], y=[3, 5], band={"sd": [1, 2]}, xerr=[1, 1]),
            dict(
                id="B",
                x=[1, 2],
                y=[2, 4],
                band={"lower": [0, 1], "upper": [3, 6]},
                yerr=[1, 2],
            ),
        ]
    )
    scatter = mp.scatter_spec(
        [1, 2], [3, 5], xerr={"lower": [0, 1], "upper": [3, 4]}, yerr=[1, 2]
    )
    dots = mp.interval_spec(
        ["C", "A"],
        [
            dict(id="A", values=[1, 2], xerr=[1, 2]),
            dict(id="B", values=[-3, 4], xerr=[1, 1]),
        ],
        labels=True,
    )
    marked = mp.annotate_spec(
        line,
        [
            dict(type="span", axis="x", at=1, end=2),
            dict(type="rule", axis="y", at=0, label="zero"),
            dict(type="text", x=1, y=3, label="here"),
            dict(type="bracket", x=2, y=3, x2=2, y2=5, label="two"),
        ],
    )
    panels = mp.panels_spec(
        [dict(spec=marked, title="Left", ratio=2), dict(spec=dots, title="Right")],
        title="Test",
        subtitle="Both",
        caption="Units",
    )
    return dict(line=line, scatter=scatter, dots=dots, marked=marked, panels=panels)


def test_portable_specs():
    assert figures() == json.loads(FIXTURE.read_text())


def test_artists():
    specs = figures()
    fig, ax = mp.render(specs["marked"])
    assert len([c for c in ax.collections if isinstance(c, PolyCollection)]) == 2
    assert len([c for c in ax.containers if isinstance(c, ErrorbarContainer)]) == 4
    assert len(ax.patches) == 1 and any(l.is_dashed() for l in ax.lines)
    assert any(isinstance(t, Annotation) and t.arrow_patch for t in ax.texts)
    assert {"two", "here", "zero"} <= {t.get_text() for t in ax.texts}
    plt.close(fig)
    fig, ax = mp.render(specs["scatter"])
    assert sum(c.has_xerr for c in ax.containers) == 2
    assert sum(c.has_yerr for c in ax.containers) == 2
    plt.close(fig)
    dots = mp.annotate_spec(
        specs["dots"],
        [
            dict(type="span", axis="y", at="C", end="C"),
            dict(type="rule", axis="x", at=0),
            dict(type="text", x=1, y="C", label="category"),
        ],
    )
    fig, ax = mp.render(dots)
    assert len(ax.patches) == 1 and ax.lines[0].is_dashed()
    points = [c for c in ax.collections if isinstance(c, PathCollection)]
    assert (
        len(points) == 2
        and points[0].get_offsets()[0, 1] < points[1].get_offsets()[0, 1]
    )
    assert len(ax.texts) == 5 and [t.get_text() for t in ax.get_legend().texts] == [
        "A",
        "B",
    ]
    plt.close(fig)


@pytest.mark.parametrize("layout", ["row", "column", "grid"])
def test_layout(layout):
    charts = figures()
    spec = mp.panels_spec(
        [
            dict(spec=charts["line"], title="One", ratio=2),
            dict(spec=charts["dots"], title="Two"),
        ],
        layout=layout,
        caption="Caption",
    )
    fig, axes = mp.render(spec)
    assert len(axes) == 2 and axes[0].get_title(loc="left") == "a   One"
    if layout != "column":
        assert axes[0].get_position().width == pytest.approx(
            2 * axes[1].get_position().width
        )
    assert any(t.get_text() == "Caption" for t in fig.texts)
    plt.close(fig)


def test_point_and_legend_collisions():
    spec = mp.annotate_spec(
        mp.scatter_spec([0, 1, 2], [0, 1, 2]),
        [dict(type="text", x=1, y=1, label="center")],
    )
    fig, ax = mp.render(spec)
    ax.legend([ax.collections[0]], ["data"], loc="center")
    hits = mp.overlaps(fig)
    for name in ("center", "legend"):
        assert any(o.kind == "label-data" and name in o.first for o in hits)
    plt.close(fig)
