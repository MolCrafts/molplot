---
name: molplot-presets
description: Changes molplot's preset tokens or editor schema at their single source and regenerates every derived TypeScript and Python file. Use when editing presets/*.json, presets/preset.schema.json or schema/editor/model.json, or when check:presets or check:schema reports drift.
---

# molplot-presets

The preset and the editor contract are single sources of truth; the rules
are owned by AGENTS.md `## Design preferences`. Generated files are never
hand-edited.

## Steps

1. **Edit only the source.** Preset tokens: `presets/*.json` (validated by
   `presets/preset.schema.json`). Editor contract:
   `schema/editor/model.json`.
2. **Regenerate.** `npm run build:presets` rewrites
   `core/src/presets/generated.ts`, `python/src/molplot/presets/_generated.py`
   and `python/src/molplot/presets/*.mplstyle`; `npm run build:schema`
   rewrites `core/src/semantic/generated.ts` and
   `python/src/molplot/semantic/_generated.py`.
3. **Confirm no drift.** `npm run check:presets && npm run check:schema`.
4. **Run the consumers' tests.** `npm run test:core`, then
   `cd python && pytest tests/test_preset.py tests/test_style.py
   tests/test_semantic.py -v`.
5. **Commit source and output together.** The JSON edit and every
   regenerated file go in the same commit.

## Done when

- `git diff` shows changes only in sources and their generated outputs.
- Both drift checks and the tests above pass.
