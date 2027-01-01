---
name: molplot-docs
description: Updates molplot's Zensical documentation site, including live charts built from core/, and its JSDoc comments. Use when a change alters the preset, a chart API, the workbench or a page under docs/.
---

# molplot-docs

Documentation rules are owned by AGENTS.md `## Documentation`: the site is
`docs/` (Zensical), its live `<molplot-chart>` is compiled from `core/`
rather than a CDN, and doc comments follow a tiered JSDoc style.

## Steps

1. **Find the page.** Guides are under `docs/getting-started/` (preset,
   web, python, markdown, gallery, workbench); API pages are
   `docs/api/typescript.md` and `docs/api/python.md`.
2. **Update docs with the code.** Keep TS and Python examples matching the
   mirrored spec builders, and update JSDoc on any exported TS symbol you
   changed.
3. **Register new pages.** Add them to `nav` in `zensical.toml`.
4. **Preview with the source-built element.** `npm run docs` stages
   `docs/assets/molplot` (gitignored) and serves; never point a page at a
   CDN copy.
5. **Build strictly as CI does.** `npm run build:docs-assets` then
   `uv run --project python --only-group doc zensical build --strict`.

## Done when

- Pages, examples and JSDoc describe the current behavior.
- The strict docs build passes and live charts render from the local
  bundle.
