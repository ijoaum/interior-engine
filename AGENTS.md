# Agent instructions

Interior Engine is a static HTML and native JavaScript application authored in `site/` and staged for publication in `dist/`; its JavaScript has no compilation step. See `README.md` and `docs/testing.md` for navigation and area-specific checks.

## Invariants

- Preserve furniture and model IDs, saved-project formats and other public contracts. Keep existing installations and offline updates working when paths change.
- The same generator code and parameters must produce the same result. Preserve random consumption order. A deliberately changed catalog can change generated selections.
- Use English for technical code and documentation; player-facing text, including accessibility and catalog labels, stays in Brazilian Portuguese.
- For a request limited to adding 3D models or assets, follow `docs/guides/adding-assets.md` and change only `assets/models/`. Do not change the engine or another directory to make an asset work; explain any blocker.
- Keep authored source separate from generated artifacts and local evidence. Publish only the intended staged contents of `dist/`; do not commit generated optimized GLBs.
- Run the smallest relevant checks listed in `README.md` and `docs/testing.md`. On this shared computer use at most one active test page, including pages created inside scripts; close pages, browsers and temporary servers in `finally`, including on failure.

## Map

`site/` contains the static app and data; `assets/models/` contains original models and their catalog; ignored `site/optimized-models/` contains generated variants, and `dist/` is the publication staging directory. `tests/` contains checks, `tools/` contains development tools, `docs/` contains technical documentation, and `output/` is for local generated evidence. Consult the relevant `.agents/skills/` procedure when applicable.
