# Research figures and run storage

## Review

- Web screenshot of the live `<molplot-chart>` in Chromium at `/tmp/locality-web.png`
- Paper PDF rendered by vlmpl at `/tmp/locality-paper.pdf`

Both use `examples/figures/locality.py` and the unmodified copy of `locality.csv`.
The left plot uses LI–TFS in the PEO frame. The bracket measures the difference
between bin 9 and the full mean. The right plot uses the full mean and SD once
per pair and frame. These values repeat across cutoffs. The review files stay
in `/tmp`. The repositories contain no exported images of this example.

Open the example with `molplot serve examples/figures/locality.py`. To keep
it in an existing molab run, pipe the output of
`python examples/figures/locality.py --spec` to `molab runs figure RUN locality -`
with the workspace selected by `-ws`.

## Molplot

Branch `feat/research-figures` starts at `origin/dev` commit `12d5c51`.

| TypeScript | Python | Purpose |
|---|---|---|
| `lineSpec` | `line_spec` | `band` with `sd` or `lower` and `upper`, plus `xerr` and `yerr` |
| `scatterSpec` | `scatter_spec` | Symmetric errors or explicit bounds on either axis |
| `intervalSpec` | `interval_spec` | Grouped horizontal intervals, value labels and a bottom legend |
| `annotateSpec` | `annotate_spec` | Styled rules, spans, text and two-ended brackets |
| `panelsSpec` | `panels_spec` | Lettered rows, columns and grids with width ratios, title, subtitle and caption |

The TypeScript package also exports `Bounds`, `Uncertainty`, `IntervalConfig`,
`Annotation` and `Panel`. The builders carry the rows needed by RawChart.
The Python bar and scatter builders now use layers like their TypeScript
counterparts. Callers inspecting those dictionaries directly should read the
unit encoding from the layer for a plain bar or scatter chart.

The web component fits the canvas as a whole. Matplotlib uses installed
font families from the preset, including Droid Sans Fallback here. The
machine has only the regular weight of that font. CJK labels were visible
in both renders. The existing `molplot.overlaps(fig)` reported no collisions
on the example. This checkout has no `molplot check` CLI verb.

Preset and schema drift checks, Biome, typechecks and `npm test` passed
with 130 core, 74 page and 161 Python tests. The core and page builds
passed. The live workbench returned the example through its figure and
result endpoints. The shared fixture compares serialized specs in both
languages. The artist tests cover bands, error bars, rules, spans,
brackets, text, groups, layouts and overlap detection.

## Molab

Branch `feat/run-figures` starts at `origin/dev` commit `7bef6aa`.
`Run.figure(name, spec)` writes one atomic `<name>.mlp.vl.json` at the run
root. `ExecutionContext.figure` writes during an open execution.
`TaskContext.figure` snapshots the spec and the owning process writes it
when the task returns. The CLI is `molab runs figure RUN NAME SOURCE`,
where SOURCE is a JSON file or `-` for stdin. Reusing the name replaces
the figure. Validation checks the view structure, mark types and JSON
serialization. It does not implement full Vega-Lite schema validation.

The MolPlot panel discovers run files alongside attempt files and keeps
the authored composition and preset. The agent guides direct authors to
molplot builders and live figures. Verified the CLI with the example,
ran `molab workspace agents sync` and confirmed `molab check tree` passed.
The example compiled in the panel tests and rendered to SVG with molab's
Vega adapter. The screenshot above is from molplot's own component. I did
not exercise a full interactive molab browser session or the Tack plugin.

Ruff format, Ruff lint, ty, 53 targeted Python tests, web typecheck and
133 web tests passed. The single full `pytest tests/ -q` invocation stopped
at 70% with a sandbox mount cleanup error. Running the remaining files
separately passed 1,025 tests. The guide contract test was updated for
the new context method and passed on rerun. The three sharing test files
still have 6 failures and 15 setup errors. The sharing store rejects the
ownership of a temporary directory ancestor in this sandbox, including
with a private temporary subdirectory. Its ownership checks were left intact.

## Delivery

The self-contained bundles are in
`/home/jicli594/.cache/molcrafts/tack-plugin-style/out/figures/` as
`molplot.bundle` and `molab.bundle`. The writable clones are under
`/tmp/research-work/`. The original checkouts retain their read-only Git
metadata. Their tracked file contents and new branch files match the bundle
trees. The original molab checkout was on `perf/context-no-rehash`, so four
files also differ from that checkout's HEAD solely because the requested
base is `origin/dev`. Unrelated untracked files were left in place.
