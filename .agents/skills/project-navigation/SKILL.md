---
name: project-navigation
description: Navigate a change across project areas and identify its owners and contracts.
---

# Project Navigation

1. Read `AGENTS.md`, `README.md`, `docs/architecture.md` and the relevant part of `docs/contracts/README.md`. Respect the user's scope; for asset-only requests follow `docs/guides/adding-assets.md` and edit only `assets/models/`.
2. Start from `site/index.html` and its `src/editor/editor.js` and `src/app/install.js` entry points. Trace actual imports and callers: `src/generation/` for deterministic layouts, `src/world/` for blocks and floors, `src/game/` for simulation, `src/rendering/` for visuals, `src/assets/` for catalogs and loading, `src/persistence/` for saved projects, and `src/workers/` for background work. Large coordinators such as `editor/editor.js`, `world/city-block.js` and `game/session.js` still span concerns.
3. Before moving or renaming anything, trace serialized IDs and references, physical URLs, dynamic imports, worker entry points, the service-worker shell and offline consumers. Preserve the documented legacy texture URIs, room preview slugs, floor IDs and export filenames. Check both service-worker and effects-cache invalidation when their inputs change.
4. Distinguish published `site/` content from authored tooling in `tools/`, tests and local evidence in `output/`. Consult `docs/testing.md` for the smallest relevant checks; use at most one active test page and close temporary pages, browsers and servers even on failure.
5. Report the affected owners, compatibility implications and unresolved dependencies. Do not assume a proposed split or destination exists merely because it appears in a plan.
