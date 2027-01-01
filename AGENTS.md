# AGENTS.md — molplot

The single instruction file for every coding agent in this repository (Claude
Code reads it natively; Codex and others read it by name). The repository
carries no `.claude/` tree: stable decisions live here, and step-by-step
procedures live as standard Agent Skills in `.agents/skills/`.

## What this is

MolPlot is unified scientific charting for the MolCrafts stack: a mixed
TypeScript/Python monorepo at the experimental stage. It was split out of
`molvis` (where it was a plotly sub-package) into a standalone repo. Two jobs
share one preset and must not be confused:

- **Construction** — describe a chart once as a Vega-Lite spec
  (`core/src/specs.ts` / `python/src/molplot/specs.py`) and render it on the
  web (`vega-embed`) or on paper (matplotlib + scienceplots).
- **Editing** — reflect a live backend into a backend-neutral Scene, apply
  Commands, re-render. MatplotlibEngine is Python; VegaEngine is TypeScript.
  Vega is one Engine, not the Scene.

| What | Where |
|------|-------|
| Canonical preset tokens (single source of truth) | `presets/*.json` + `presets/preset.schema.json` |
| Preset compiler | `scripts/build-presets.mjs` |
| Editor contract (single source of truth) | `schema/editor/model.json` |
| Editor schema compiler | `scripts/build-schema.mjs` |
| TS chart engine | `core/src/` |
| TS editor types / VegaEngine | `core/src/semantic/`, `core/src/engines/vega/` |
| TS tests | `core/tests/` |
| Workbench tests | `page/tests/` |
| Figure workbench | `page/` (served by `molplot serve`) |
| Examples | `examples/web/` (playground) and `examples/figures/` (`molplot serve`) |
| Python package | `python/src/molplot/` |
| Python editor types / MatplotlibEngine | `python/src/molplot/semantic/`, `python/src/molplot/engines/matplotlib/` |
| Python tests | `python/tests/` |
| Shared editor fixtures | `tests/fixtures/editor/` |
| Docs | `docs/` (live `<molplot-chart>` is compiled from `core/`, not CDN) |

## Design preferences

These are the critical invariants of the repository.

- **The preset is a single source of truth.** `presets/*.json` is the ONLY
  hand-edited copy. `scripts/build-presets.mjs` compiles it to
  `core/src/presets/generated.ts` (typed const),
  `python/src/molplot/presets/_generated.py` (dict), and
  `python/src/molplot/presets/*.mplstyle`. Never hand-edit a generated file.
  CI runs `npm run check:presets` (a drift guard) — after editing a preset,
  run `npm run build:presets` and commit the output.
- **Vega-Lite is the construction intermediate language.** Chart definitions
  live in pure spec builders — `core/src/specs.ts` (TS) and
  `python/src/molplot/specs.py` (Python) — which MUST produce structurally
  identical specs (same field names `s`/`key`/`cat`/`val`/…, same encoding
  shape). Keep the two in lockstep; a spec change on one side needs the
  mirror on the other. This is how a chart is *built* for web and paper. It
  is not the editor Scene.
- **The editor contract is backend-neutral.** Vocabulary is Scene / Node /
  Component / Role / Command / Engine / RenderResult.
  `schema/editor/model.json` is the only hand-edited copy;
  `scripts/build-schema.mjs` emits `core/src/semantic/generated.ts` and
  `python/src/molplot/semantic/_generated.py`. Never hand-edit those. CI runs
  `npm run check:schema`. Vega is one Engine; Scene ≠ Vega-Lite spec ≠ Vega
  scenegraph ≠ Matplotlib artist tree ≠ SVG DOM. Editability is reported by
  the Engine from runtime truth, never inferred by Core. Adding an Engine
  must not change semantic types. Do not export Engine from
  `@molcrafts/molplot` or `molplot.__all__`.
- **The unified preset is injected as the renderer's native theme, never
  hardcoded.** TS: `vegaConfig(theme)` → Vega-Lite `config`. Python:
  `preset.rc_params()` layered on the scienceplots base named by
  `preset.sciencePlotsBase`. Both read from the same tokens.
- **Preserve the npm public API.** `@molcrafts/molplot` is consumed
  downstream (e.g. molexp's UI): the chart classes (`LineChart` /
  `ScatterChart` / `BarChart` / `GanttChart` / `RawChart`), their
  `ready`/`resize`/`dispose`/`on*Click` surface, `LineChart`'s streaming
  methods, and every exported config/event type name are a contract — do not
  rename or remove them. The one intentional break vs the plotly build:
  `RawChart` takes a Vega-Lite `{ spec }`.
- **The Vega runtime is lazy + externalized.** `core/src/vega_loader.ts` is
  the only `import("vega-embed")`; `core/rslib.config.ts` externalizes vega
  so a consumer that never draws a chart never bundles it.

## Testing

TS tests live in `core/tests/` (core) and `page/tests/` (workbench), run by
rstest; Python tests live in `python/tests/` (pytest); shared editor
fixtures sit in `tests/fixtures/editor/`.

- **Headless.** TS tests inject a fake Vega runtime via
  `__setVegaEmbedForTesting` and stay headless (node, no browser).
- `npm test` runs core + page (rstest) + python (pytest). Run one Python
  test file with `pytest <path> -v`; Python coverage is
  `cd python && pytest --cov=molplot tests`.

## Build and gates

```bash
npm install && pip install -e './python[dev]'   # install everything
npm run build:presets    # regenerate generated preset artifacts from presets/*.json
npm run build:schema     # regenerate editor types from schema/editor/model.json
npm run dev              # Figure workbench at localhost:3001 (MOLPLOT_PORT overrides the port, /api proxies to :8765); runs dev:page, ready at "Local:"
npm run example:web      # Web Component playground at localhost:3000
npm run build:core       # rslib → core/dist (npm publish artifact)
npm run build:page       # workbench into python/src/molplot/host/dist
npm run build:docs-assets # elements bundle → docs/assets/molplot (gitignored)
npm run docs             # zensical serve with the source-built Web Component
npm run docs:build       # static site/ (same local bundle, no CDN)
npm run typecheck        # core + page + examples/web
npm test                 # core + page (rstest) + python (pytest)
npm run lint             # biome check --write
cd python && pytest      # python only
npm run example:kinetics                      # workbench at http://127.0.0.1:8765
# check; the local CI equivalent is this followed by `npm test`
npm run check:presets && npm run check:schema && npm run check:biome && npm run typecheck
```

Install the hooks once per clone (`npm install` does it when `pre-commit` is on
the `PATH`), and `molci` once per machine:

```bash
uv tool install "molcrafts-ci @ git+https://github.com/MolCrafts/molcrafts-ci@v1"
uvx pre-commit install
```

A commit runs Biome on its own files. A push runs every check of
`.github/ci.toml` that it can break, to the end; `molci check` runs them by
hand. GitHub repeats all of them on Linux, for a pull request into `master` or
from a fork, and on macOS too after the merge into `master`. The scheme is
described in
[molcrafts-ci](https://github.com/MolCrafts/molcrafts-ci/blob/dev/docs/ci.md).

## Architecture

npm workspaces: `["core", "examples/web", "page"]`. `python/` is a separate
hatchling package (not an npm workspace). `examples/web` bundles
`@molcrafts/molplot` from **source** via an rsbuild alias.
`examples/figures` holds matplotlib scripts for `molplot serve`. `page/` is
the figure workbench, using Fluent UI React v9, Griffel and
react-resizable-panels: `npm run conformance -w page` is its static UI check,
`npm run test:e2e` tests the live editor. Each package's `dist/` is for publish
only.

The figure canvas uses the ARIA application role for keyboard pan and zoom.
Biome classifies this role as noninteractive, so its tabindex rule has a
file-scoped exception in `biome.json`.

| Package | Path | Purpose |
|---------|------|---------|
| `@molcrafts/molplot` | `core/` | Vega-Lite chart classes + spec builders + theme |
| `examples-web` | `examples/web/` | React 19 Web Component playground |
| `page` | `page/` | Figure workbench (`molplot serve`) |
| `molcrafts-molplot` (PyPI) | `python/` | scienceplots wrapper + VL→matplotlib renderer |

**TS core (`core/src/`)**

- `preset.ts` / `theme.ts` — resolve tokens → `ChartTheme` + `vegaConfig`.
- `specs.ts` — pure Vega-Lite spec builders (the intermediate language).
- `chart_base.ts` — `VegaChart`: embed lifecycle, streaming `view.data`,
  rAF-debounced re-embed on resize, `<html class="dark">` theme tracking,
  click→datum wiring.
- `line_chart.ts` / `scatter_chart.ts` / `bar_chart.ts` / `gantt_chart.ts` /
  `raw_chart.ts` — thin classes over base + specs, preserving the public
  API.
- `semantic/` — generated editor types + Engine interface (no vega import).
- `engines/vega/` — VegaEngine (Vega-Lite spec is execution authority).

**Python (`python/src/molplot/`)**

- `__init__.py` — `import molplot as plt` is a `matplotlib.pyplot` drop-in: a
  name molplot does not define falls through to pyplot, then matplotlib. A
  molplot name must not shadow a pyplot/matplotlib one with another meaning
  (`tests/test_pyplot_dropin.py`); only `figure`/`subplots`/`subplot_mosaic`
  differ, by journal defaults.
- `preset.py` — tokens → `rcParams`; `styles.py` — registers each preset as a
  matplotlib style (`molplot`, `molplot-paper`, `-dark`), scienceplots base +
  overlay, so `molplot.style.use(name)` is matplotlib's own call.
- `specs.py` — Vega-Lite spec builders (mirror of `specs.ts`,
  self-contained inline data).
- `render.py` — VL→matplotlib translator (line/scatter/bar/gantt).
- `charts.py` — one-call `charts.line`/`scatter`/`bar`/`gantt` (spec + render).
- `convert.py` — optional exact web-parity export via `vl-convert`.
- `semantic/` — generated editor types + Engine protocol (no matplotlib
  import).
- `engines/matplotlib/` — MatplotlibEngine (live Figure is execution
  authority).

## Release

Tag `v*` runs `release.yml`: the tag must be the version in
`core/package.json` and `python/pyproject.toml`, on `master`, with `test.yml`
passed there; then (MolCrafts only)
`release / npm` (OIDC trusted publishing, npm 11,
`npm publish -w core --provenance`, environment `npm`), `release / pypi`
(OIDC, environment `pypi`) and `release / github` (the GitHub release).
`workflow_dispatch` is a dry run that builds without uploading. The npm and
PyPI trusted publishers name the workflow file `release.yml`.

## Documentation

The docs site is `docs/` (Zensical); its live `<molplot-chart>` is compiled
from `core/` via `npm run build:docs-assets`, not loaded from a CDN. CI
builds it with `zensical build --strict`; Cloudflare Pages deploys it
outside Actions. Doc comments follow a tiered JSDoc style.

## Workflow

Fork/upstream convention mirrors the other MolCrafts repos: origin =
`Roy-Kid/molplot`, upstream = `MolCrafts/molplot`; integrate on `dev`,
release from `master`. Branch rules require only `test / result` (the `ci`
ruleset on `dev` and the default branch); `protect-master` requires a pull
request and blocks force pushes and deletion.
