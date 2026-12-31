"""``import molplot as plt`` is matplotlib.pyplot."""

import inspect

import matplotlib
import matplotlib.pyplot as pyplot
import pytest

import molplot

JOURNAL = {"figure", "subplots", "subplot_mosaic"}


def _public(module):
    return [n for n in dir(module) if not n.startswith("_")]


def test_every_pyplot_name_is_pyplots():
    differ = [n for n in _public(pyplot) if getattr(molplot, n) is not getattr(pyplot, n)]
    assert sorted(differ) == sorted(JOURNAL)


def test_molplot_names_do_not_shadow_pyplot_or_matplotlib():
    clash = {
        n
        for n in molplot.__all__
        if (hasattr(pyplot, n) or hasattr(matplotlib, n)) and n not in JOURNAL | {"__version__"}
    }
    assert clash == set()


def test_matplotlib_names_fall_through():
    assert molplot.rc_params is matplotlib.rc_params
    assert molplot.colors is matplotlib.colors
    assert molplot.style is matplotlib.style


@pytest.mark.parametrize("name", sorted(JOURNAL))
def test_journal_functions_take_pyplots_arguments(name):
    ours = inspect.signature(getattr(molplot, name)).parameters
    theirs = inspect.signature(getattr(pyplot, name)).parameters
    positional = [p for p, v in theirs.items() if v.kind in (v.POSITIONAL_ONLY, v.POSITIONAL_OR_KEYWORD)]
    assert list(ours)[: len(positional)] == positional


def test_a_pyplot_script_runs_on_molplot_alone(tmp_path):
    plt = molplot
    with plt.rc_context():
        plt.style.use("molplot-paper")
        fig, ax = plt.subplots()
        ax.errorbar([1, 2, 3], [1, 4, 9], yerr=[0.1, 0.2, 0.3], label="a", capsize=2)
        plt.scatter([1, 2], [2, 3])
        plt.bar(["x", "y"], [1, 2])
        plt.xlabel("x")
        plt.legend()
        plt.savefig(tmp_path / "f.png")
        plt.close("all")
    assert (tmp_path / "f.png").stat().st_size > 0


def test_private_names_do_not_fall_through():
    with pytest.raises(AttributeError):
        molplot._get_backend_mod  # noqa: B018
