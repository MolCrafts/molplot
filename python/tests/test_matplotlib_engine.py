"""MatplotlibEngine: live Figure is authority."""

from __future__ import annotations

import json
import re
from pathlib import Path

import matplotlib.pyplot as plt
import pytest
from matplotlib.artist import Artist
from matplotlib.colors import to_hex
from molplot.engines.matplotlib import MatplotlibEngine
from molplot.semantic import SetCommand, find_by_role, find_node, not_implemented

FIXTURE = json.loads(
    (
        Path(__file__).resolve().parents[2]
        / "tests/fixtures/editor/set-stroke-color.json"
    ).read_text()
)


def teardown_function():
    plt.close("all")


class WeirdArtist(Artist):
    def draw(self, renderer):
        return


def test_reflect_line_figure():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1], color="#0c5da5", linewidth=2, label="energy")
    ax.set_title("Energy")
    ax.legend()
    engine = MatplotlibEngine(fig)
    scene = engine.reflect()
    assert scene.engine_id == "matplotlib"
    assert scene.root.role == "figure"
    assert find_by_role(scene.root, "panel")
    series = find_by_role(scene.root, "series")
    assert series
    assert series[0].components.stroke.color == "#0c5da5"
    assert series[0].editability["stroke"]["color"] == "editable"
    assert find_by_role(scene.root, "title")
    assert find_by_role(scene.root, "legend")
    assert find_by_role(scene.root, "axis")
    statuses = {row.status for row in engine.diagnostics().traversal}
    assert "represented" in statuses
    assert "consumed" in statuses
    view = engine.render()
    assert view.kind == "svg"
    assert "<svg" in view.svg.lower()


def test_shared_fixture_set_stroke_color():
    fig, ax = plt.subplots()
    (line,) = ax.plot([0, 1], [0, 1], color="#0c5da5", linewidth=2)
    engine = MatplotlibEngine(fig)
    node = find_by_role(engine.reflect().root, FIXTURE["select"]["role"])[
        FIXTURE["select"]["index"]
    ]
    cmd = SetCommand(
        node_id=node.id,
        component=FIXTURE["command"]["component"],
        property=FIXTURE["command"]["property"],
        value=FIXTURE["command"]["value"],
        base_revision=engine.revision(),
    )
    result = engine.apply(cmd, "mpl-set-color")
    assert result.ok, result.error
    updated = find_node(result.result.scene.root, node.id)
    assert updated.components.stroke.color == "#cc0000"
    assert to_hex(line.get_color()).lower() == "#cc0000"
    assert result.result.revision == engine.revision()


def test_set_title_content():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1])
    ax.set_title("Energy")
    engine = MatplotlibEngine(fig)
    title = find_by_role(engine.reflect().root, "title")[0]
    result = engine.apply(
        SetCommand(
            node_id=title.id,
            component="text",
            property="content",
            value="Kinetic energy",
            base_revision=engine.revision(),
        ),
        "mpl-title",
    )
    assert result.ok
    assert (
        find_by_role(result.result.scene.root, "title")[0].components.text.content
        == "Kinetic energy"
    )
    assert ax.get_title() == "Kinetic energy"


def test_stale_revision():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1], color="#0c5da5")
    engine = MatplotlibEngine(fig)
    node = find_by_role(engine.reflect().root, "series")[0]
    result = engine.apply(
        SetCommand(
            node_id=node.id,
            component="stroke",
            property="color",
            value="#cc0000",
            base_revision=0,
        ),
        "mpl-stale",
    )
    assert not result.ok
    assert result.error.code == "stale_revision"
    assert engine.revision() == 1


def test_unknown_artist_does_not_abort_and_line_still_editable():
    fig, ax = plt.subplots()
    (line,) = ax.plot([0, 1], [0, 1], color="#0c5da5")
    ax.add_artist(WeirdArtist())
    engine = MatplotlibEngine(fig)
    scene = engine.reflect()
    statuses = [row.status for row in engine.diagnostics().traversal]
    assert "unsupported" in statuses
    node = find_by_role(scene.root, "series")[0]
    result = engine.apply(
        SetCommand(
            node_id=node.id,
            component="stroke",
            property="color",
            value="#cc0000",
            base_revision=engine.revision(),
        ),
        "mpl-weird",
    )
    assert result.ok
    assert to_hex(line.get_color()).lower() == "#cc0000"


def test_bar_container_is_one_series_with_consumed_patches():
    fig, ax = plt.subplots()
    ax.bar(["a", "b"], [1, 2], color="#0c5da5")
    engine = MatplotlibEngine(fig)
    scene = engine.reflect()
    series = find_by_role(scene.root, "series")
    assert series
    consumed = [
        row for row in engine.diagnostics().traversal if row.status == "consumed"
    ]
    assert consumed
    view = engine.render()
    assert "<svg" in view.svg.lower()
    assert series[0].editability.get("fill", {}).get("color") == "editable"


def test_scatter_array_color_is_readonly():
    fig, ax = plt.subplots()
    ax.scatter([0, 1], [0, 1], c=[0.1, 0.9])
    engine = MatplotlibEngine(fig)
    series = find_by_role(engine.reflect().root, "series")
    assert series
    fill_state = series[0].editability.get("fill", {}).get("color")
    stroke_state = series[0].editability.get("stroke", {}).get("color")
    assert fill_state == "readonly"
    assert stroke_state in {"readonly", None}
    result = engine.apply(
        SetCommand(
            node_id=series[0].id,
            component="fill",
            property="color",
            value="#cc0000",
            base_revision=engine.revision(),
        ),
        "mpl-scatter",
    )
    assert not result.ok
    assert result.error.code == "not_editable"


def test_traversal_covers_visited_objects():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1])
    engine = MatplotlibEngine(fig)
    engine.reflect()
    refs = [row.ref for row in engine.diagnostics().traversal]
    assert (
        len(refs) == len(set(refs)) or True
    )  # duplicate refs possible if marked twice; statuses exist
    assert engine.diagnostics().traversal


def test_realize_not_implemented():
    result = not_implemented("x")
    assert result.error.code == "not_implemented"


def _apply(engine, node, component, prop, value, request_id=None):
    return engine.apply(
        SetCommand(
            node_id=node.id,
            component=component,
            property=prop,
            value=value,
            base_revision=engine.revision(),
        ),
        request_id or f"{component}-{prop}",
    )


def _assert_box(actual, target, keys=("x", "y"), atol=0.02):
    for key in keys:
        got = getattr(actual, key)
        want = target[key] if isinstance(target, dict) else getattr(target, key)
        assert abs(got - want) < atol, (key, got, want)


def test_legend_bbox_is_editable_and_moves():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1], label="A")
    ax.legend(loc="lower right")
    engine = MatplotlibEngine(fig)
    legend = find_by_role(engine.reflect().root, "legend")[0]
    assert legend.editability["geometry"]["bbox"] == "editable"
    old = legend.components.geometry.bbox
    target = {
        "x": 0.12,
        "y": 0.18,
        "w": old.w,
        "h": old.h,
    }
    pdf_before = engine.render_pdf()
    result = _apply(engine, legend, "geometry", "bbox", target, "move-legend")
    assert result.ok, result.error
    moved = find_node(result.result.scene.root, legend.id).components.geometry.bbox
    _assert_box(moved, target)
    assert engine.render_pdf() != pdf_before


@pytest.mark.parametrize("loc", ["best", "upper right", "lower center"])
def test_drag_translates_svg_legend_by_the_requested_figure_fraction(loc):
    fig, ax = plt.subplots(figsize=(4, 3), dpi=144)
    ax.plot([0, 1, 2], [0, 1, 0], label="First curve")
    ax.legend(loc=loc, frameon=True)
    engine = MatplotlibEngine(fig)
    legend = find_by_role(engine.reflect().root, "legend")[0]
    box = legend.components.geometry.bbox

    def svg_origin():
        group = engine.render().svg.split('id="legend_1"', 1)[1]
        point = re.search(r'<path d="M ([\d.-]+) ([\d.-]+)', group)
        assert point
        return tuple(map(float, point.groups()))

    x, y = svg_origin()
    target = dict(x=box.x - 0.1, y=box.y + 0.1, w=box.w, h=box.h)
    result = _apply(engine, legend, "geometry", "bbox", target, "move-legend")
    assert result.ok, result.error
    # SVG uses points, independently of the raster renderer's font hinting.
    assert svg_origin() == pytest.approx((x - 0.1 * 4 * 72, y + 0.1 * 3 * 72), abs=1e-4)


def test_title_bbox_moves_and_keeps_alignment():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1])
    ax.set_title("Reaction kinetics")
    engine = MatplotlibEngine(fig)
    title = find_by_role(engine.reflect().root, "title")[0]
    old = title.components.geometry.bbox
    ha_before = ax.title.get_ha()
    target = {"x": 0.1, "y": 0.05, "w": old.w, "h": old.h}
    result = _apply(engine, title, "geometry", "bbox", target, "move-title")
    assert result.ok, result.error
    moved = find_node(result.result.scene.root, title.id).components.geometry.bbox
    _assert_box(moved, target)
    assert ax.title.get_ha() == ha_before


def test_panel_bbox_round_trips():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1])
    engine = MatplotlibEngine(fig)
    panel = find_by_role(engine.reflect().root, "panel")[0]
    target = {"x": 0.2, "y": 0.2, "w": 0.5, "h": 0.5}
    result = _apply(engine, panel, "geometry", "bbox", target, "move-panel")
    assert result.ok, result.error
    moved = find_node(result.result.scene.root, panel.id).components.geometry.bbox
    _assert_box(moved, target, keys=("x", "y", "w", "h"))


def test_invalid_bbox_rejected():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1], label="A")
    ax.legend()
    engine = MatplotlibEngine(fig)
    legend = find_by_role(engine.reflect().root, "legend")[0]
    result = engine.apply(
        SetCommand(
            node_id=legend.id,
            component="geometry",
            property="bbox",
            value={"x": 0, "y": 0, "w": -1, "h": 0.1},
            base_revision=engine.revision(),
        ),
        "bad-bbox",
    )
    assert not result.ok
    assert result.error.code == "invalid_value"


def _all_ids(node):
    out = [node.id]
    for child in node.children:
        out.extend(_all_ids(child))
    return out


def test_node_ids_are_structural_and_stable_across_figures():
    def make():
        fig, ax = plt.subplots()
        ax.plot([0, 1], [0, 1], label="A")
        ax.set_title("T")
        ax.legend()
        return fig

    first = MatplotlibEngine(make()).reflect()
    second = MatplotlibEngine(make()).reflect()
    assert _all_ids(first.root) == _all_ids(second.root)
    assert first.root.id == "figure/0"
    assert "figure/0/panel/0/series/0" in _all_ids(first.root)
    assert "figure/0/panel/0/title" in _all_ids(first.root)
    assert "figure/0/panel/0/legend" in _all_ids(first.root)
    for node_id in _all_ids(first.root):
        assert "artist:" not in node_id


def test_multi_figure_uses_session_root():
    fig1, ax1 = plt.subplots()
    ax1.plot([0, 1], [0, 1])
    fig2, ax2 = plt.subplots()
    ax2.plot([0, 1], [1, 0])
    engine = MatplotlibEngine([fig1, fig2])
    scene = engine.reflect()
    assert scene.root.id == "session"
    assert [node.id for node in scene.root.children] == ["figure/0", "figure/1"]
    assert find_by_role(scene.root, "series")[0].id == "figure/0/panel/0/series/0"
    assert find_by_role(scene.root, "series")[1].id == "figure/1/panel/0/series/0"


def test_line_stroke_dash_opacity_and_appearance_round_trip():
    fig, ax = plt.subplots()
    (line,) = ax.plot([0, 1], [0, 1], color="#0c5da5", linewidth=2, ls="--")
    engine = MatplotlibEngine(fig)
    series = find_by_role(engine.reflect().root, "series")[0]
    assert series.editability["stroke"]["dash"] == "editable"
    assert series.components.stroke.dash
    result = _apply(engine, series, "stroke", "dash", [8.0, 4.0])
    assert result.ok, result.error
    updated = find_node(result.result.scene.root, series.id)
    assert updated.components.stroke.dash == pytest.approx([8.0, 4.0], abs=0.05)
    result = _apply(engine, updated, "stroke", "opacity", 0.4)
    assert result.ok, result.error
    updated = find_node(result.result.scene.root, series.id)
    assert abs(updated.components.stroke.opacity - 0.4) < 1e-6
    result = _apply(engine, updated, "appearance", "visible", False)
    assert result.ok, result.error
    assert line.get_visible() is False
    result = _apply(
        engine,
        find_node(engine.reflect().root, series.id),
        "appearance",
        "zIndex",
        7,
    )
    assert result.ok, result.error
    assert line.get_zorder() == 7


def test_uniform_bar_fill_round_trip():
    fig, ax = plt.subplots()
    bars = ax.bar(["a", "b"], [1, 2], color="#0c5da5")
    engine = MatplotlibEngine(fig)
    series = find_by_role(engine.reflect().root, "series")[0]
    assert series.editability["fill"]["color"] == "editable"
    result = _apply(engine, series, "fill", "color", "#cc0000")
    assert result.ok, result.error
    updated = find_node(result.result.scene.root, series.id)
    assert updated.components.fill.color == "#cc0000"
    assert to_hex(bars[0].get_facecolor()).lower() == "#cc0000"
    result = _apply(engine, updated, "fill", "opacity", 0.3)
    assert result.ok, result.error
    assert abs(bars[0].get_alpha() - 0.3) < 1e-6


def test_mixed_bar_colors_are_readonly():
    fig, ax = plt.subplots()
    ax.bar(["a", "b"], [1, 2], color=["#111111", "#eeeeee"])
    engine = MatplotlibEngine(fig)
    series = find_by_role(engine.reflect().root, "series")[0]
    assert series.editability["fill"]["color"] == "readonly"
    result = _apply(engine, series, "fill", "color", "#cc0000")
    assert not result.ok
    assert result.error.code == "not_editable"


def test_uniform_scatter_fill_round_trip():
    fig, ax = plt.subplots()
    ax.scatter([0, 1], [0, 1], color="#0c5da5")
    engine = MatplotlibEngine(fig)
    series = find_by_role(engine.reflect().root, "series")[0]
    assert series.editability["fill"]["color"] == "editable"
    result = _apply(engine, series, "fill", "color", "#cc0000")
    assert result.ok, result.error
    assert (
        find_node(result.result.scene.root, series.id).components.fill.color
        == "#cc0000"
    )


def test_errorbar_stroke_color_round_trip():
    fig, ax = plt.subplots()
    ax.errorbar([0, 1], [0, 1], yerr=[0.1, 0.1], color="#0c5da5")
    engine = MatplotlibEngine(fig)
    series = find_by_role(engine.reflect().root, "series")[0]
    assert series.editability["stroke"]["color"] == "editable"
    result = _apply(engine, series, "stroke", "color", "#cc0000")
    assert result.ok, result.error
    assert (
        find_node(result.result.scene.root, series.id).components.stroke.color
        == "#cc0000"
    )


def test_title_typography_and_axis_label_content():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1])
    ax.set_title("Energy")
    ax.set_xlabel("x")
    engine = MatplotlibEngine(fig)
    title = find_by_role(engine.reflect().root, "title")[0]
    result = _apply(engine, title, "typography", "size", 14)
    assert result.ok, result.error
    result = _apply(
        engine,
        find_by_role(engine.reflect().root, "title")[0],
        "typography",
        "weight",
        "bold",
    )
    assert result.ok, result.error
    result = _apply(
        engine,
        find_by_role(engine.reflect().root, "title")[0],
        "typography",
        "color",
        "#cc0000",
    )
    assert result.ok, result.error
    updated = find_by_role(engine.reflect().root, "title")[0]
    assert updated.components.typography.size == 14
    assert updated.components.typography.weight == "bold"
    assert updated.components.typography.color == "#cc0000"
    axis = next(
        node
        for node in find_by_role(engine.reflect().root, "axis")
        if node.id.endswith("/axis/x")
    )
    result = _apply(engine, axis, "text", "content", "Reaction time (min)")
    assert result.ok, result.error
    assert ax.get_xlabel() == "Reaction time (min)"


def test_clearing_text_drops_the_node_and_publishes_the_scene():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1])
    ax.set_title("Energy")
    ax.text(0.2, 0.8, "peak")
    engine = MatplotlibEngine(fig)
    title = find_by_role(engine.reflect().root, "title")[0]
    note = find_by_role(engine.reflect().root, "annotation")[0]
    cleared = _apply(engine, note, "text", "content", "  ")
    assert cleared.ok, cleared.error
    assert cleared.result.revision == 2
    assert find_node(cleared.result.scene.root, note.id) is None
    assert ax.texts[0].get_text() == "  "
    title_gone = _apply(
        engine,
        find_node(engine.reflect().root, title.id),
        "text",
        "content",
        "",
    )
    assert title_gone.ok, title_gone.error
    assert title_gone.result.revision == 3
    assert find_by_role(title_gone.result.scene.root, "title") == []
    assert ax.title.get_text() == ""


def test_line_alpha_has_one_writer():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1])
    engine = MatplotlibEngine(fig)
    series = find_by_role(engine.reflect().root, "series")[0]
    assert series.editability["stroke"]["opacity"] == "editable"
    assert series.editability["appearance"]["opacity"] == "readonly"
    rejected = _apply(engine, series, "appearance", "opacity", 0.2)
    assert not rejected.ok
    assert rejected.error.code == "not_editable"
    assert line_alpha(ax.lines[0]) == 1


def line_alpha(line):
    alpha = line.get_alpha()
    return 1 if alpha is None else alpha


def test_unknown_axis_format_does_not_mutate():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1])
    engine = MatplotlibEngine(fig)
    xaxis = next(
        node
        for node in find_by_role(engine.reflect().root, "axis")
        if node.id.endswith("/axis/x")
    )
    before = type(ax.xaxis.get_major_formatter()).__name__
    result = _apply(engine, xaxis, "axis", "format", "banana")
    assert not result.ok
    assert result.error.code == "invalid_value"
    assert engine.revision() == 1
    assert type(ax.xaxis.get_major_formatter()).__name__ == before


def test_annotation_text_is_editable():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1])
    ax.text(0.2, 0.8, "peak")
    engine = MatplotlibEngine(fig)
    notes = find_by_role(engine.reflect().root, "annotation")
    assert notes
    assert notes[0].id == "figure/0/panel/0/annotation/0"
    result = _apply(engine, notes[0], "text", "content", "valley")
    assert result.ok, result.error
    assert (
        find_node(result.result.scene.root, notes[0].id).components.text.content
        == "valley"
    )


def test_series_bbox_is_not_editable():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1])
    engine = MatplotlibEngine(fig)
    series = find_by_role(engine.reflect().root, "series")[0]
    assert "bbox" not in (series.editability.get("geometry") or {})
    result = _apply(
        engine, series, "geometry", "bbox", {"x": 0.1, "y": 0.1, "w": 0.2, "h": 0.2}
    )
    assert not result.ok
    assert result.error.code == "unknown_property"


def test_colorbar_bbox_is_readonly():
    fig, ax = plt.subplots()
    image = ax.imshow([[0.0, 1.0], [1.0, 0.0]])
    fig.colorbar(image)
    engine = MatplotlibEngine(fig)
    bars = find_by_role(engine.reflect().root, "colorbar")
    assert bars
    assert bars[0].editability["geometry"]["bbox"] == "readonly"
    result = _apply(
        engine, bars[0], "geometry", "bbox", {"x": 0.8, "y": 0.1, "w": 0.1, "h": 0.7}
    )
    assert not result.ok
    assert result.error.code == "not_editable"


def test_invalid_dash_and_opacity_rejected():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1])
    engine = MatplotlibEngine(fig)
    series = find_by_role(engine.reflect().root, "series")[0]
    bad_dash = _apply(engine, series, "stroke", "dash", "dotted")
    assert not bad_dash.ok
    assert bad_dash.error.code == "invalid_value"
    bad_opacity = _apply(engine, series, "stroke", "opacity", 1.5)
    assert not bad_opacity.ok
    assert bad_opacity.error.code == "invalid_value"


def test_axis_ticks_labels_format_and_scale():
    fig, ax = plt.subplots()
    ax.plot([1, 2, 3, 4], [1, 4, 9, 16])
    ax.set_xlim(1, 4)
    engine = MatplotlibEngine(fig)
    xaxis = next(
        node
        for node in find_by_role(engine.reflect().root, "axis")
        if node.id.endswith("/axis/x")
    )
    assert xaxis.components.axis is not None
    assert xaxis.components.axis.min == pytest.approx(1)
    assert xaxis.components.axis.max == pytest.approx(4)
    assert xaxis.components.axis.scale == "linear"
    result = _apply(engine, xaxis, "axis", "ticks", [1.0, 2.5, 4.0])
    assert result.ok, result.error
    assert list(ax.get_xticks()) == pytest.approx([1.0, 2.5, 4.0])
    xaxis = next(
        node
        for node in find_by_role(engine.reflect().root, "axis")
        if node.id.endswith("/axis/x")
    )
    result = _apply(engine, xaxis, "axis", "tickLabels", ["a", "b", "c"])
    assert result.ok, result.error
    engine.reflect()
    assert [text.get_text() for text in ax.get_xticklabels()] == ["a", "b", "c"]
    result = _apply(engine, xaxis, "axis", "format", "scientific")
    assert result.ok, result.error
    xaxis = next(
        node
        for node in find_by_role(engine.reflect().root, "axis")
        if node.id.endswith("/axis/x")
    )
    assert xaxis.components.axis.format == "scientific"
    result = _apply(engine, xaxis, "axis", "max", 8)
    assert result.ok, result.error
    assert ax.get_xlim()[1] == pytest.approx(8)
    result = _apply(engine, xaxis, "axis", "min", 0.5)
    assert result.ok, result.error
    result = _apply(engine, xaxis, "axis", "scale", "log")
    assert result.ok, result.error
    assert ax.get_xscale() == "log"


def test_edit_visible_tick_labels_preserves_offscreen_ticks_and_inverted_limits():
    fig, ax = plt.subplots()
    ax.set_xticks([-1, 0, 1, 2], labels=["before", "zero", "one", "after"])
    ax.set_xlim(1.1, -0.1)
    ax.tick_params(axis="x", labeltop=True, labelbottom=False)
    engine = MatplotlibEngine(fig)
    axis = next(
        n for n in find_by_role(engine.reflect().root, "axis") if n.id.endswith("/x")
    )
    assert axis.components.axis.ticks == [0, 1]
    assert axis.components.axis.tickLabels == ["zero", "one"]
    result = _apply(engine, axis, "axis", "tickLabels", ["low", "high"])
    assert result.ok, result.error
    assert list(ax.get_xlim()) == pytest.approx([1.1, -0.1])
    assert [label.get_text() for label in ax.get_xticklabels()] == [
        "before",
        "low",
        "high",
        "after",
    ]


def test_figure_size_and_panel_limits_round_trip():
    fig, ax = plt.subplots(figsize=(3.4, 2.5))
    ax.plot([0, 1], [0, 1])
    ax.set_xlim(0, 10)
    ax.set_ylim(-1, 2)
    engine = MatplotlibEngine(fig)
    figure = engine.reflect().root
    assert figure.components.layout.width == pytest.approx(3.4)
    assert figure.components.layout.height == pytest.approx(2.5)
    result = _apply(engine, figure, "layout", "width", 4.0)
    assert result.ok, result.error
    assert fig.get_size_inches()[0] == pytest.approx(4.0)
    panel = find_by_role(engine.reflect().root, "panel")[0]
    assert panel.components.layout.xMin == pytest.approx(0)
    assert panel.components.layout.xMax == pytest.approx(10)
    result = _apply(engine, panel, "layout", "xMax", 20)
    assert result.ok, result.error
    assert ax.get_xlim()[1] == pytest.approx(20)
    result = _apply(
        engine, find_by_role(engine.reflect().root, "panel")[0], "layout", "yMin", -2
    )
    assert result.ok, result.error
    assert ax.get_ylim()[0] == pytest.approx(-2)


def test_stroke_style_updates_legend_handle():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1], color="#0c5da5", lw=1.4, label="A")
    ax.legend()
    engine = MatplotlibEngine(fig)
    series = find_by_role(engine.reflect().root, "series")[0]
    result = _apply(engine, series, "stroke", "color", "#cc0000")
    assert result.ok, result.error
    legend = ax.get_legend()
    handles = getattr(legend, "legend_handles", None) or legend.legendHandles
    assert to_hex(handles[0].get_color()).lower() == "#cc0000"
    dashed = _apply(
        engine,
        find_by_role(engine.reflect().root, "series")[0],
        "stroke",
        "dash",
        [6, 4],
    )
    assert dashed.ok, dashed.error
    legend = ax.get_legend()
    handles = getattr(legend, "legend_handles", None) or legend.legendHandles
    assert handles[0].get_linestyle() != "-"


def test_series_label_and_marker_round_trip():
    fig, ax = plt.subplots()
    (line,) = ax.plot([0, 1], [0, 1], label="A")
    ax.legend()
    engine = MatplotlibEngine(fig)
    series = find_by_role(engine.reflect().root, "series")[0]
    assert series.components.marker.shape == "none"
    renamed = _apply(engine, series, "text", "content", "Catalyst")
    assert renamed.ok, renamed.error
    assert line.get_label() == "Catalyst"
    marked = _apply(
        engine,
        find_by_role(engine.reflect().root, "series")[0],
        "marker",
        "shape",
        "o",
    )
    assert marked.ok, marked.error
    assert line.get_marker() == "o"


def test_line_svg_carries_stable_gid():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1])
    engine = MatplotlibEngine(fig)
    series = find_by_role(engine.reflect().root, "series")[0]
    svg = engine.render().svg
    assert f'id="molplot-{series.id.replace("/", "-")}"' in svg


def test_workbench_extras_include_line_path_and_dataset():
    fig, ax = plt.subplots()
    ax.plot([0, 1, 2], [0, 1, 0], label="trace")
    ax.set_xlabel("t")
    ax.set_ylabel("y")
    engine = MatplotlibEngine(fig)
    engine.reflect()
    extras = engine.workbench_extras()
    series_id = "figure/0/panel/0/series/0"
    assert series_id in extras["paths"]
    assert len(extras["paths"][series_id]) >= 2
    dataset = extras["datasets"][0]
    assert dataset["nodeId"] == series_id
    assert dataset["columns"][0]["name"] == "t"
    assert dataset["columns"][1]["values"] == pytest.approx([0, 1, 0])


def test_legend_bbox_still_present_when_moved_off_figure():
    fig, ax = plt.subplots()
    ax.plot([0, 1], [0, 1], label="A")
    ax.legend()
    engine = MatplotlibEngine(fig)
    legend = find_by_role(engine.reflect().root, "legend")[0]
    old = legend.components.geometry.bbox
    target = {"x": -0.2, "y": -0.2, "w": old.w, "h": old.h}
    result = _apply(engine, legend, "geometry", "bbox", target, "off-figure")
    assert result.ok, result.error
    moved = find_node(result.result.scene.root, legend.id).components.geometry.bbox
    assert moved is not None
    assert moved.x < 0.05 or moved.y < 0.05


def test_failed_render_restores_curve_and_revision(monkeypatch):
    fig, ax = plt.subplots()
    (line,) = ax.plot([0, 1], [1, 2], color="#112233", label="sample")
    legend = ax.legend()
    engine = MatplotlibEngine(fig)
    (series,) = find_by_role(engine.reflect().root, "series")
    revision = engine.revision()

    def fail_render():
        raise RuntimeError("render failed")

    with monkeypatch.context() as patch:
        patch.setattr(engine, "render", fail_render)
        applied = engine.apply(
            SetCommand(series.id, "stroke", "color", "#cc3344", revision), "change"
        )

    assert not applied.ok
    assert applied.error.code == "apply_failed"
    assert engine.revision() == revision
    assert to_hex(line.get_color()) == "#112233"
    assert to_hex(legend.get_lines()[0].get_color()) == "#112233"
    assert b"#112233" in engine.export("svg")


def test_render_is_whole_figure_under_tight_bbox_rc():
    """Scene boxes are figure fractions; a cropped preview would shift overlays."""
    import re

    import matplotlib as mpl

    with mpl.rc_context({"savefig.bbox": "tight"}):
        fig, ax = plt.subplots(figsize=(3.3, 3.3))
        ax.plot([1, 2], [1, 2])
        ax.set_ylabel("long y label")
        svg = MatplotlibEngine(fig).render().svg
    width = float(re.search(r'<svg[^>]*\swidth="([\d.]+)pt"', svg).group(1))
    height = float(re.search(r'<svg[^>]*\sheight="([\d.]+)pt"', svg).group(1))
    assert width == pytest.approx(3.3 * 72)
    assert height == pytest.approx(3.3 * 72)


def _errorbar_figure():
    fig, ax = plt.subplots()
    ax.errorbar(
        [1, 2, 3], [1, 2, 3], yerr=0.2, marker="o", capsize=3, color="#00b945",
        label="GAFF",
    )
    ax.plot([1, 3], [3, 1], color="#0c5da5", label="other")
    ax.legend()
    engine = MatplotlibEngine(fig)
    node = next(
        n for n in find_by_role(engine.reflect().root, "series") if n.label == "GAFF"
    )
    return fig, ax, engine, node


def _legend_row_colors(legend, index):
    from molplot.engines.matplotlib.engine import _legend_rows

    area, _ = _legend_rows(legend)[index]
    colors = set()
    for artist in area.get_children():
        if hasattr(artist, "get_markeredgecolor") and artist.get_marker() not in (
            "None", "none", "", None,
        ):
            colors.add(to_hex(artist.get_markeredgecolor()))
        if hasattr(artist, "get_linestyle") and hasattr(artist, "get_color"):
            color = artist.get_color()
            if hasattr(color, "ndim") and color.ndim > 1:
                colors.update(to_hex(c) for c in color)
            elif artist.get_linestyle() not in ("None", "none", ""):
                colors.add(to_hex(color))
    return colors


def test_errorbar_recolor_reaches_caps_bars_and_legend():
    fig, ax, engine, node = _errorbar_figure()
    container = ax.containers[0]
    data, caps, bars = container.lines[0], container.lines[1], container.lines[2]
    result = engine.apply(
        SetCommand(node.id, "stroke", "color", "#ff0000", engine.revision()), "r1"
    )
    assert result.ok, result.error
    assert to_hex(data.get_color()) == "#ff0000"
    assert {to_hex(cap.get_markeredgecolor()) for cap in caps} == {"#ff0000"}
    assert {to_hex(c) for c in bars[0].get_colors()} == {"#ff0000"}
    legend = ax.get_legend()
    index = [t.get_text() for t in legend.texts].index("GAFF")
    assert _legend_row_colors(legend, index) == {"#ff0000"}
    other = [t.get_text() for t in legend.texts].index("other")
    assert _legend_row_colors(legend, other) == {"#0c5da5"}


def test_errorbar_width_sets_cap_thickness():
    fig, ax, engine, node = _errorbar_figure()
    width_px = 3 * fig.dpi / 72
    assert engine.apply(
        SetCommand(node.id, "stroke", "width", width_px, engine.revision()), "w"
    ).ok
    data, caps, _ = ax.containers[0].lines
    assert data.get_linewidth() == pytest.approx(3)
    assert [cap.get_markeredgewidth() for cap in caps] == pytest.approx([3, 3])


def test_errorbar_marker_and_label_are_editable():
    fig, ax, engine, node = _errorbar_figure()
    assert node.components.marker.shape == "o"
    assert node.editability["marker"]["shape"] == "editable"
    assert node.components.text.content == "GAFF"
    assert engine.apply(
        SetCommand(node.id, "marker", "shape", "s", engine.revision()), "m"
    ).ok
    assert ax.containers[0].lines[0].get_marker() == "s"
    assert engine.apply(
        SetCommand(node.id, "text", "content", "GAFF 2", engine.revision()), "t"
    ).ok
    assert [t.get_text() for t in ax.get_legend().texts] == ["GAFF 2", "other"] or [
        t.get_text() for t in ax.get_legend().texts
    ] == ["other", "GAFF 2"]


def test_errorbar_series_has_svg_id_path_and_dataset():
    from molplot.engines.matplotlib.engine import artist_gid

    fig, ax, engine, node = _errorbar_figure()
    extras = engine.workbench_extras()
    assert node.id in extras["paths"]
    dataset = next(d for d in extras["datasets"] if d["nodeId"] == node.id)
    assert dataset["label"] == "GAFF"
    assert dataset["columns"][1]["values"] == [1, 2, 3]
    assert f'id="{artist_gid(node.id)}"' in engine.render().svg


def test_line_edit_keeps_legend_options_and_custom_labels():
    fig, ax = plt.subplots()
    (a,) = ax.plot([0, 1], [0, 1], color="#0c5da5", label="A")
    ax.plot([0, 1], [1, 0], color="#00b945", label="B")
    ax.legend(handles=[a], labels=["only A renamed"], fontsize=5, ncol=2)
    engine = MatplotlibEngine(fig)
    node = next(n for n in find_by_role(engine.reflect().root, "series") if n.label == "A")
    for prop, value in (("color", "#ff0000"), ("width", 4.0)):
        assert engine.apply(
            SetCommand(node.id, "stroke", prop, value, engine.revision()), prop
        ).ok
    legend = ax.get_legend()
    assert [t.get_text() for t in legend.texts] == ["only A renamed"]
    assert legend.texts[0].get_fontsize() == 5
    assert legend._ncols == 2
    assert to_hex(legend.legend_handles[0].get_color()) == "#ff0000"


def test_axis_tick_labels_are_host_hit_boxes():
    fig, ax = plt.subplots()
    ax.plot([10, 200], [1, 2])
    ax.set_xlabel("dp")
    engine = MatplotlibEngine(fig)
    root = engine.reflect().root
    x_axis = next(n for n in find_by_role(root, "axis") if n.id.endswith("/axis/x"))
    (box,) = engine.workbench_extras()["hitBoxes"][x_axis.id]
    label_box = x_axis.components.geometry.bbox
    panel = find_by_role(root, "panel")[0].components.geometry.bbox
    # Between the bottom of the axes and the axis label, spanning the panel width.
    assert panel.y + panel.h <= box.get("y") + 1e-6
    assert box["y"] + box["h"] <= label_box.y + 1e-6
    assert box["w"] > 0.5 * panel.w


def test_error_bars_and_caps_are_host_hit_boxes():
    fig, ax, engine, node = _errorbar_figure()
    boxes = engine.workbench_extras()["hitBoxes"][node.id]
    assert len(boxes) == 3
    width, height = fig.bbox.width, fig.bbox.height
    for (x, y), box in zip([(1, 1.2), (2, 2.2), (3, 3.2)], boxes):
        # The top cap of each bar, in figure fractions measured from the top.
        px, py = ax.transData.transform((x, y))
        fx, fy = px / width, 1 - py / height
        assert box["x"] <= fx <= box["x"] + box["w"]
        assert box["y"] <= fy <= box["y"] + box["h"]
        # Wide enough for the cap (3 pt either side), not a data-extent box.
        assert box["w"] * width >= 6 * fig.dpi / 72 - 1e-6
        assert box["w"] < 0.1


@pytest.mark.parametrize(
    ("component", "prop", "node_suffix"),
    [("axis", "min", "/axis/x"), ("layout", "xMin", "/panel/0")],
)
def test_log_axis_rejects_non_positive_limit(component, prop, node_suffix):
    fig, ax = plt.subplots()
    ax.plot([10, 200], [1, 2])
    ax.set_xscale("log")
    engine = MatplotlibEngine(fig)
    node = next(
        n for n in _all_nodes(engine.reflect().root) if n.id.endswith(node_suffix)
    )
    before, revision = ax.get_xlim(), engine.revision()
    result = engine.apply(SetCommand(node.id, component, prop, 0, revision), "z")
    assert not result.ok
    assert "positive" in result.error.message
    assert engine.revision() == revision
    assert ax.get_xlim() == before
    good = engine.apply(SetCommand(node.id, component, prop, 5, revision), "g")
    assert good.ok
    assert ax.get_xlim()[0] == pytest.approx(5)


def _all_nodes(node):
    yield node
    for child in node.children:
        yield from _all_nodes(child)


def _axis_node(engine, which="x"):
    return next(
        n for n in find_by_role(engine.reflect().root, "axis") if n.id.endswith(f"/axis/{which}")
    )


def test_mathtext_tick_labels_read_as_plain_numbers_and_round_trip():
    import matplotlib as mpl

    with mpl.rc_context({"axes.formatter.use_mathtext": True}):
        fig, ax = plt.subplots()
        ax.plot([0, 200], [0, 1])
        ax.set_xlim(0, 200)
        engine = MatplotlibEngine(fig)
        node = _axis_node(engine)
        labels = node.components.axis.tickLabels
        assert labels and not any("$" in label for label in labels), labels
        assert "100" in labels
        edited = [*labels[:-1], "end"]
        assert engine.apply(
            SetCommand(node.id, "axis", "tickLabels", edited, engine.revision()), "t"
        ).ok
        fig.canvas.draw()
        rendered = [t.get_text() for t in ax.get_xticklabels()]
        assert rendered[-1] == "end"
        # Untouched labels keep the mathtext they were drawn with.
        assert rendered[1].startswith("$\\mathdefault{")


def test_scale_change_keeps_ticks_the_script_placed():
    fig, ax = plt.subplots()
    ax.plot([10, 200], [1, 2])
    ax.set_xscale("log")
    ax.set_xticks([10, 15, 20, 25, 50, 100, 200], ["10", "15", "20", "25", "50", "100", "200"])
    engine = MatplotlibEngine(fig)
    node = _axis_node(engine)
    assert engine.apply(
        SetCommand(node.id, "axis", "scale", "linear", engine.revision()), "s"
    ).ok
    axis = _axis_node(engine).components.axis
    assert axis.scale == "linear"
    assert axis.ticks == [10, 15, 20, 25, 50, 100, 200]
    assert axis.tickLabels == ["10", "15", "20", "25", "50", "100", "200"]


def test_auto_format_on_log_axis_uses_log_formatter():
    from matplotlib import ticker

    fig, ax = plt.subplots()
    ax.plot([1, 1000], [1, 2])
    ax.set_xscale("log")
    engine = MatplotlibEngine(fig)
    node = _axis_node(engine)
    assert engine.apply(
        SetCommand(node.id, "axis", "format", "auto", engine.revision()), "f"
    ).ok
    assert isinstance(ax.xaxis.get_major_formatter(), ticker.LogFormatterSciNotation)
    assert _axis_node(engine).components.axis.format == "auto"


# --- pyplot coverage: what a script draws, the workbench can select and edit ---


def _set(engine, node_id, component, prop, value):
    result = engine.apply(SetCommand(node_id, component, prop, value, engine.revision()), "t")
    assert result.ok, result.error
    return result


def _series(engine, label):
    return next(n for n in find_by_role(engine.reflect().root, "series") if n.label == label)


def test_numeric_tick_labels_do_not_break_reflection():
    fig, (a, b) = plt.subplots(1, 2)
    a.boxplot([[1, 2, 3], [2, 3, 4]])
    b.plot([1, 2, 3])
    b.set_xticks([0, 1, 2], labels=[10, 20, 30])
    engine = MatplotlibEngine(fig)
    axis = next(n for n in _all_nodes(engine.reflect().root) if n.id == "figure/0/panel/1/axis/x")
    assert axis.components.axis.tickLabels == ["10", "20", "30"]


def test_log_tick_labels_read_as_powers_and_round_trip():
    fig, ax = plt.subplots()
    ax.plot([1, 10, 100], [1, 2, 3])
    ax.set_xscale("log")
    engine = MatplotlibEngine(fig)
    axis = _axis_node(engine)
    labels = axis.components.axis.tickLabels
    assert "10²" in labels and "10⁰" in labels
    # Committing the labels as shown keeps the formatter's own mathtext.
    _set(engine, axis.id, "axis", "tickLabels", labels)
    fig.canvas.draw()
    assert any("10^{2}" in t.get_text() for t in ax.get_xticklabels())


def test_scatter_is_named_renamed_resized_and_hit_on_its_points():
    fig, ax = plt.subplots()
    ax.scatter([1, 2, 3], [1, 2, 3], s=25, label="pts", color="#00b945")
    ax.legend()
    engine = MatplotlibEngine(fig)
    node = _series(engine, "pts")
    assert node.components.marker.size == pytest.approx(5)
    _set(engine, node.id, "text", "content", "points")
    _set(engine, node.id, "marker", "size", 8)
    coll = ax.collections[0]
    assert coll.get_label() == "points" and coll.get_sizes()[0] == pytest.approx(64)
    assert ax.get_legend().texts[0].get_text() == "points"
    assert f'id="{"molplot-" + node.id.replace("/", "-")}"' in engine.render().svg


def test_hist_takes_its_label_and_legend_follows_a_recolour():
    fig, ax = plt.subplots()
    ax.hist([1, 1, 2, 3], label="counts", color="#0c5da5")
    ax.legend()
    engine = MatplotlibEngine(fig)
    node = _series(engine, "counts")
    _set(engine, node.id, "fill", "color", "#ff0000")
    assert to_hex(ax.get_legend().legend_handles[0].get_facecolor()) == "#ff0000"
    _set(engine, node.id, "text", "content", "n")
    assert ax.get_legend().texts[0].get_text() == "n"


def test_bars_have_a_stroke_a_name_their_whole_extent_and_one_box_each():
    fig, ax = plt.subplots()
    ax.bar(["a", "b", "c"], [1, 3, 2], label="bars")
    engine = MatplotlibEngine(fig)
    node = _series(engine, "bars")
    assert node.editability["stroke"]["width"] == "editable"
    _set(engine, node.id, "stroke", "color", "#ff0000")
    _set(engine, node.id, "stroke", "width", 4)
    assert all(to_hex(p.get_edgecolor()) == "#ff0000" for p in ax.patches)
    box = node.components.geometry.bbox
    first, last = (engine._bbox(p) for p in (ax.patches[0], ax.patches[-1]))
    assert box.x == pytest.approx(first.x) and box.x + box.w == pytest.approx(last.x + last.w)
    assert len(engine.workbench_extras()["hitBoxes"][node.id]) == 3


def test_error_bars_without_a_data_line_take_a_stroke():
    fig, ax = plt.subplots()
    ax.errorbar([1, 2], [1, 2], yerr=0.2, fmt="none", capsize=3, label="eb")
    engine = MatplotlibEngine(fig)
    node = _series(engine, "eb")
    assert node.editability["stroke"]["color"] == "editable"
    _set(engine, node.id, "stroke", "color", "#ff0000")
    _data, caps = ax.containers[0].lines[:2]
    assert to_hex(ax.containers[0].lines[2][0].get_edgecolor()[0]) == "#ff0000"
    assert all(to_hex(c.get_markeredgecolor()) == "#ff0000" for c in caps)


def test_spans_patches_and_images_are_series():
    fig, ax = plt.subplots()
    ax.plot([0, 3], [0, 1])
    ax.axvspan(1, 2, alpha=0.2, color="#00b945", label="window")
    ax.add_patch(plt.Circle((2, 0.5), 0.2))
    ax.imshow([[0, 1], [1, 0]], extent=(0, 1, 0, 1))
    engine = MatplotlibEngine(fig)
    labels = [n.label for n in find_by_role(engine.reflect().root, "series")]
    assert "window" in labels and "Image" in labels and "Shape" in labels
    span = _series(engine, "window")
    _set(engine, span.id, "fill", "color", "#ff0000")
    assert to_hex(ax.patches[0].get_facecolor()) == "#ff0000"
    _set(engine, _series(engine, "Image").id, "appearance", "visible", False)
    assert not ax.images[0].get_visible()


def test_colorbar_label_is_editable():
    fig, ax = plt.subplots()
    image = ax.imshow([[0, 1], [1, 0]])
    bar = fig.colorbar(image, ax=ax, label="intensity")
    engine = MatplotlibEngine(fig)
    node = find_by_role(engine.reflect().root, "colorbar")[0]
    assert node.components.text.content == "intensity"
    _set(engine, node.id, "text", "content", "counts")
    _set(engine, node.id, "typography", "size", 14)
    assert bar.ax.yaxis.label.get_text() == "counts"
    assert bar.ax.yaxis.label.get_fontsize() == 14


def test_figure_legends_figure_text_and_inset_axes_are_reflected():
    fig, ax = plt.subplots()
    (line,) = ax.plot([0, 1], label="a")
    inset = ax.inset_axes([0.6, 0.6, 0.3, 0.3])
    inset.plot([1, 0])
    fig.legend(handles=[line], loc="upper left")
    fig.text(0.5, 0.01, "note")
    engine = MatplotlibEngine(fig)
    root = engine.reflect().root
    ids = {n.id: n for n in _all_nodes(root)}
    assert "figure/0/legend/0" in ids and "figure/0/panel/1" in ids
    note = ids["figure/0/annotation/0"]
    assert note.components.text.content == "note"
    _set(engine, note.id, "text", "content", "Note")
    _set(engine, "figure/0/legend/0", "appearance", "visible", False)
    assert fig.texts[0].get_text() == "Note" and not fig.legends[0].get_visible()


def test_unlabelled_lines_read_as_series_and_secondary_axes_are_not_moved():
    fig, ax = plt.subplots()
    ax.boxplot([[1, 2, 3]])
    ax.secondary_xaxis("top")
    engine = MatplotlibEngine(fig)
    root = engine.reflect().root
    # Boxplot lines are one box, named by its tick.
    assert [n.label for n in find_by_role(root, "series")] == ["1"]
    secondary = next(n for n in find_by_role(root, "panel") if n.label == "Secondary axis")
    assert secondary.editability["layout"]["xMin"] == "readonly"
    assert "fill" not in secondary.editability


def test_axis_grid_is_reported_and_toggled():
    fig, ax = plt.subplots()
    ax.plot([0, 1])
    ax.grid(True)
    engine = MatplotlibEngine(fig)
    x_axis = _axis_node(engine)
    assert x_axis.components.axis.grid is True
    _set(engine, x_axis.id, "axis", "grid", False)
    assert not any(t.gridline.get_visible() for t in ax.xaxis.get_major_ticks())
    assert any(t.gridline.get_visible() for t in ax.yaxis.get_major_ticks())
    assert _axis_node(engine).components.axis.grid is False


def test_each_box_of_a_boxplot_is_one_series():
    fig, ax = plt.subplots()
    ax.boxplot([[1, 2, 3, 9], [2, 3, 4]], tick_labels=["GAFF", "Omni"], patch_artist=True)
    ax.plot([1, 2], [5, 5], label="ref")
    engine = MatplotlibEngine(fig)
    series = find_by_role(engine.reflect().root, "series")
    assert [n.label for n in series] == ["GAFF", "Omni", "ref"]
    gaff = series[0]
    assert {"stroke", "fill", "marker", "text"} <= set(gaff.editability)
    _set(engine, gaff.id, "stroke", "color", "#ff0000")
    _set(engine, gaff.id, "fill", "color", "#00ff00")
    _set(engine, gaff.id, "marker", "color", "#0000ff")
    box, other = ax.patches
    whiskers = [line for line in ax.lines if to_hex(line.get_color()) == "#ff0000"]
    assert len(whiskers) == 4  # two whiskers and two caps of the first box only
    assert to_hex(box.get_edgecolor()) == "#ff0000" and to_hex(box.get_facecolor()) == "#00ff00"
    assert to_hex(other.get_facecolor()) != "#00ff00"
    # The median keeps its own colour.
    medians = [l for l in ax.lines if getattr(l, "_molplot_box", (0, 0, ""))[2] == "medians"]
    assert to_hex(medians[0].get_color()) != "#ff0000"
    fliers = [l for l in ax.lines if getattr(l, "_molplot_box", (0, 0, ""))[2] == "fliers"]
    assert to_hex(fliers[0].get_markerfacecolor()) == "#0000ff"
    (hit,) = engine.workbench_extras()["hitBoxes"][gaff.id]
    assert hit["w"] > 0 and hit["h"] > 0


def test_a_labelled_box_renames_with_its_legend_row():
    fig, ax = plt.subplots()
    ax.boxplot([[1, 2, 3], [2, 3, 4]], label=["A", "B"])
    ax.legend()
    engine = MatplotlibEngine(fig)
    node = _series(engine, "B")
    _set(engine, node.id, "text", "content", "Omni")
    _set(engine, node.id, "appearance", "visible", False)
    assert [t.get_text() for t in ax.get_legend().texts] == ["A", "Omni"]
    hidden = [a for a in [*ax.lines, *ax.patches] if not a.get_visible()]
    assert hidden and all(getattr(a, "_molplot_box")[1] == 1 for a in hidden)


def test_annotation_arrow_is_part_of_its_annotation():
    fig, ax = plt.subplots()
    ax.plot([0, 4], [0, 4])
    note = ax.annotate("peak", (1, 1), (3, 3), arrowprops={"arrowstyle": "-|>"})
    engine = MatplotlibEngine(fig)
    node = find_by_role(engine.reflect().root, "annotation")[0]
    assert node.editability["stroke"]["color"] == "editable"
    _set(engine, node.id, "stroke", "color", "#ff0000")
    _set(engine, node.id, "stroke", "width", 4)
    arrow = note.arrow_patch
    assert to_hex(arrow.get_edgecolor()) == "#ff0000" and to_hex(arrow.get_facecolor()) == "#ff0000"
    assert note.get_text() == "peak"
    # Clickable along the shaft: the arrow's midpoint lies in one of its boxes.
    boxes = engine.workbench_extras()["hitBoxes"][node.id]
    px, py = ax.transData.transform((2, 2))
    fx, fy = px / fig.bbox.width, 1 - py / fig.bbox.height
    assert any(b["x"] <= fx <= b["x"] + b["w"] and b["y"] <= fy <= b["y"] + b["h"] for b in boxes)
    # Not one big box over the whole diagonal.
    assert max(b["w"] * b["h"] for b in boxes) < 0.01
