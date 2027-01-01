---
name: molplot-release
description: Releases molplot to npm, PyPI and GitHub by bumping both package versions, tagging vX.Y.Z on master and following release.yml to completion. Use when the user asks to cut, tag or publish a molplot release.
---

# molplot-release

The procedure is owned by AGENTS.md `## Release`; branch conventions are in
`## Workflow` (integrate on `dev`, release from `master`).

## Steps

1. **Bump both versions.** Set the same X.Y.Z in `core/package.json` and
   `python/pyproject.toml`; `release.yml` rejects a tag that differs
   from either.
2. **Run the gates.** `molci check`, then
   `npm run release:core:check`.
3. **Land on master.** Merge `dev` into `master` through a pull request;
   `test / result` must be green.
4. **Dry-run if unsure.** `gh workflow run release.yml` builds everything
   without uploading.
5. **Tag upstream only on the user's instruction.** Tag the master commit
   `vX.Y.Z` and push it to `upstream` (`MolCrafts/molplot`).
6. **Watch release.yml.** Every job must succeed;
   fix and re-tag only with the user's consent.

## Done when

- `@molcrafts/molplot` and `molcrafts-molplot` X.Y.Z are published.
- The GitHub release for `vX.Y.Z` exists.
