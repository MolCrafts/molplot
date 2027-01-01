---
name: molplot-specs
description: Changes a molplot Vega-Lite chart spec in lockstep across the TypeScript and Python spec builders and the paper renderer. Use when adding or changing a chart type, encoding or spec field in core/src/specs.ts or python/src/molplot/specs.py.
---

# molplot-specs

Vega-Lite is molplot's construction language; the lockstep, theming and
public API rules are owned by AGENTS.md `## Design preferences`, and the
module roles by `## Architecture`.

## Steps

1. **Change the TypeScript builder.** Edit `core/src/specs.ts`; update the
   thin chart class (`line_chart.ts`, `scatter_chart.ts`, …) only if its
   public surface needs it, without renaming exported names.
2. **Mirror it in Python.** Make `python/src/molplot/specs.py` emit the
   structurally identical spec (same field names and encoding shape).
3. **Teach the paper renderer.** If marks or encodings change, update
   `python/src/molplot/render.py` and, for one-call helpers,
   `python/src/molplot/charts.py`.
4. **Take styling from the preset.** Use `vegaConfig(theme)` in TS and
   `rc_params()` in Python; never hardcode colors or fonts.
5. **Test both sides.** Add cases to `core/tests/specs.test.ts`,
   `python/tests/test_specs.py` and `python/tests/test_render.py`, then run
   `npm run test:core` and `cd python && pytest`.

## Done when

- The TS and Python builders produce the same spec for the same input.
- `npm test` passes.
