"""Property edits survive style reloads and saved documents name their nodes."""

from __future__ import annotations

import matplotlib as mpl
import matplotlib.pyplot as plt
import pytest
from matplotlib.colors import to_hex
from molplot.host.figures import load_script
from molplot.host.session import Session
from molplot.semantic import find_by_role


def teardown_function():
    plt.close("all")
    mpl.rc_file_defaults()


SCRIPT = """\
import matplotlib.pyplot as plt
{prelude}
fig, axes = plt.subplots(1, 2)
for i, ax in enumerate(axes):
    ax.plot([0, 1], [0, 1], label="A")
    ax.plot([0, 1], [1, 0], label="B")
    ax.set_xlabel(f"x{{i}}")
    ax.legend()
"""


def _session(tmp_path, prelude: str = "") -> Session:
    path = tmp_path / "fig.py"
    path.write_text(SCRIPT.format(prelude=prelude))
    return Session(load_script(str(path)), script=str(path), source_hash="h")


def _node(session: Session, role: str, label: str, panel: int = 0):
    panels = find_by_role(session.engine.reflect().root, "panel")
    return next(n for n in find_by_role(panels[panel], role) if n.label == label)


def _set(session: Session, node, component, prop, value, rid="r"):
    result = session.apply(
        {
            "type": "set",
            "nodeId": node.id,
            "component": component,
            "property": prop,
            "value": value,
            "baseRevision": session.engine.revision(),
        },
        rid,
    )
    assert result["ok"], result
    return result


def _style(session: Session, source: str, name: str, rc=None):
    return session.apply(
        {
            "type": "style",
            "source": source,
            "name": name,
            "rc": rc,
            "baseRevision": session.engine.revision(),
        },
        f"style-{source}-{name}",
    )


def _axes(session: Session):
    return session.engine.figures[0].axes


def test_style_reload_keeps_property_edits_and_undo_redo(tmp_path):
    session = _session(tmp_path)
    _set(session, _node(session, "series", "A"), "stroke", "color", "#ff0000")
    _set(session, _node(session, "axis", "x axis", panel=1), "text", "content", "Time")
    styled = _style(session, "molplot", "molplot")
    assert styled["ok"], styled
    ax0, ax1 = _axes(session)
    assert to_hex(ax0.lines[0].get_color()) == "#ff0000"
    assert ax1.get_xlabel() == "Time"
    # The style still reached what was not edited.
    assert to_hex(ax0.lines[1].get_color()) == to_hex(
        mpl.rcParams["axes.prop_cycle"].by_key()["color"][1]
    )
    undone = session.apply({"type": "undo", "baseRevision": session.engine.revision()}, "u")
    assert undone["ok"], undone
    assert _axes(session)[1].get_xlabel() == "Time"
    redone = session.apply({"type": "redo", "baseRevision": session.engine.revision()}, "d")
    assert redone["ok"], redone
    assert to_hex(_axes(session)[0].lines[0].get_color()) == "#ff0000"


def test_workbench_style_overrides_the_scripts_own_preset(tmp_path):
    session = _session(tmp_path, prelude='import molplot\nmolplot.style.use("molplot-paper")')
    styled = _style(session, "custom", "custom", rc={"lineWidth": 3, "labelSize": 20})
    assert styled["ok"], styled
    ax = _axes(session)[0]
    assert ax.lines[1].get_linewidth() == pytest.approx(3)
    assert ax.xaxis.label.get_fontsize() == pytest.approx(20)


def test_script_style_keeps_the_scripts_own_preset(tmp_path):
    session = _session(tmp_path, prelude='import molplot\nmolplot.style.use("molplot-paper")')
    paper_width = _axes(session)[0].lines[1].get_linewidth()
    _style(session, "custom", "custom", rc={"lineWidth": 3})
    restored = _style(session, "script", "script")
    assert restored["ok"], restored
    assert _axes(session)[0].lines[1].get_linewidth() == pytest.approx(paper_width)


def test_style_reload_that_cannot_replay_an_edit_changes_nothing(tmp_path):
    session = _session(tmp_path)
    node = _node(session, "series", "A")
    _set(session, node, "stroke", "color", "#ff0000")
    session.edits[0]["target"] = [["figure", "Figure", 0], ["panel", "Gone", 0]]
    revision = session.engine.revision()
    figure = session.engine.figures[0]
    failed = _style(session, "molplot", "molplot")
    assert not failed["ok"]
    assert "Edit 1" in failed["error"]["message"]
    assert session.engine.revision() == revision
    assert session.engine.figures[0] is figure
    assert session.style_source == "script"


def test_style_reloads_close_the_replaced_figures(tmp_path):
    session = _session(tmp_path)
    open_before = len(plt.get_fignums())
    for name in ("molplot", "molplot-paper", "molplot"):
        assert _style(session, "molplot", name)["ok"]
    assert len(plt.get_fignums()) == open_before


def test_saved_edits_reopen_on_the_second_of_two_panels(tmp_path):
    session = _session(tmp_path)
    _set(session, _node(session, "axis", "x axis", panel=1), "text", "content", "Time")
    _set(session, _node(session, "series", "B", panel=1), "stroke", "color", "#ff0000")
    edits = session.document()["edits"]

    reopened = _session(tmp_path)
    reopened.replay(edits)
    ax0, ax1 = _axes(reopened)
    assert (ax0.get_xlabel(), ax1.get_xlabel()) == ("x0", "Time")
    assert to_hex(ax1.lines[1].get_color()) == "#ff0000"
    assert to_hex(ax0.lines[1].get_color()) != "#ff0000"


def test_documents_saved_without_ordinals_still_reopen(tmp_path):
    session = _session(tmp_path)
    node = _node(session, "axis", "x axis", panel=1)
    _set(session, node, "text", "content", "Time")
    legacy = [
        {**edit, "target": [list(part[:2]) for part in edit["target"]]}
        for edit in session.document()["edits"]
    ]
    reopened = _session(tmp_path)
    reopened.replay(legacy)
    assert _axes(reopened)[1].get_xlabel() == "Time"


def test_restore_discards_edits_and_undo_brings_them_back(tmp_path):
    session = _session(tmp_path)
    _set(session, _node(session, "series", "A"), "stroke", "color", "#ff0000")
    restored = session.apply(
        {
            "type": "style",
            "source": "script",
            "name": "script",
            "keepEdits": False,
            "baseRevision": session.engine.revision(),
        },
        "restore",
    )
    assert restored["ok"], restored
    assert to_hex(_axes(session)[0].lines[0].get_color()) != "#ff0000"
    undone = session.apply({"type": "undo", "baseRevision": session.engine.revision()}, "u")
    assert undone["ok"], undone
    assert to_hex(_axes(session)[0].lines[0].get_color()) == "#ff0000"


def test_documents_that_named_a_series_generically_still_reopen(tmp_path):
    session = _session(tmp_path)
    node = _node(session, "series", "A")
    _set(session, node, "stroke", "color", "#ff0000")
    # Before series kept their own names, unlabelled ones were "Series" or "_child0".
    for old in ("Series", "_child0"):
        legacy = []
        for edit in session.document()["edits"]:
            target = [list(part) for part in edit["target"]]
            target[-1][1] = old
            legacy.append({**edit, "target": target})
        reopened = _session(tmp_path)
        reopened.replay(legacy)
        assert to_hex(_axes(reopened)[0].lines[0].get_color()) == "#ff0000"
