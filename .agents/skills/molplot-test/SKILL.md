---
name: molplot-test
description: Writes or changes molplot tests in the TypeScript core, the workbench or the Python package and runs them the way the repository does. Use when adding a feature or bug fix under core/, page/ or python/, or when a test needs to change.
---

# molplot-test

molplot has three suites: rstest for `core/tests/` and `page/tests/`, pytest
for `python/tests/`, and shared editor fixtures in `tests/fixtures/editor/`.
Rules are owned by AGENTS.md `## Testing`.

## Steps

1. **Install everything.** `npm install && pip install -e './python[dev]'`.
2. **Pick the suite next to the code.** `core/src/` changes go in
   `core/tests/`, workbench changes in `page/tests/`, `python/src/molplot/`
   changes in `python/tests/`; an editor Command shared by both engines gets
   a JSON case in `tests/fixtures/editor/`.
3. **Stay headless.** Inject the fake Vega runtime from
   `core/tests/_fake_vega.ts` through `__setVegaEmbedForTesting`; no browser.
4. **Test both mirrors.** A spec change needs a case in
   `core/tests/specs.test.ts` and in `python/tests/test_specs.py`.
5. **Write the failing test first, then run narrow.** `npm run test:core`,
   `npm run test:page`, or `cd python && pytest tests/test_<name>.py -v`.
6. **Run the whole suite.** `npm test` (core + page + python). Python
   coverage: `cd python && pytest --cov=molplot tests`.

## Done when

- The new test fails without the change and passes with it.
- `npm test` passes with no new skips.
