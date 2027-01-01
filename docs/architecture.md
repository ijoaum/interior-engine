# Architecture

Interior Engine stages `site/` and its model assets in `dist/` as a static application: native ES modules, Three.js, workers and a site-root service worker, with no application build. Technical documentation uses English; player-facing text and accessibility remain in Brazilian Portuguese.

## Entry points and ownership

- `site/index.html` defines the Three.js import map before loading `src/editor/editor.js` and `src/app/install.js`. Installation imports `src/app/bootstrap.js`, registers `sw.js` outside localhost, and handles installation prompts. Bootstrap schedules optional module preloads.
- `site/src/editor/` owns editing, placement, history and floor mesh assembly. `editor/editor.js` remains a large coordinator for UI, project operations, previews and export; trace callers before changing extracted modules. `persistence/project-codec.js`, `project-storage.js` and `zip.js` own serialization and storage helpers.
- `site/src/generation/index.js` coordinates furnishing and lighting; `layout.js`, `procedural.js`, `templates/` and other generation modules implement layouts and placement. Keep seeded random consumption and object ordering stable, including generated IDs and references.
- `site/src/world/` owns neighborhood and block data, coordinates, floor loading, visibility and floor sessions. `world/city-block.js` remains a large coordinator with state, interface and export responsibilities. Precomputed floors and neighborhood data live in `site/data/`.
- `site/src/game/session.js` coordinates game state, input, navigation, interactions, lighting and UI; `game/character.js` and its subdirectory handle character behavior. Session and character still coordinate several concerns.
- `site/src/assets/` maps catalog IDs to model files and owns furniture definitions and loading. Original assets and catalog are in `assets/models/`; ignored `site/optimized-models/` contains generated variants and their index. The development server maps `/models/` to the originals; the publication is staged in `dist/`. `site/src/rendering/` owns geometry, materials, lighting and effects; `effects/registry.js` registers effects and exposes their runtime interface. Large effects and rendering modules still combine lifecycle, GPU resources and presentation.
- `site/src/workers/` contains worker entry points, pool and tasks. `site/data/` holds published floors, rooms, atlas, neighborhood and character data; `site/vendor/` holds third-party dependencies. `tools/` is development tooling, `tests/` is verification, and `output/` is local evidence, not published source.

## Boundaries

Saved projects use Portuguese keys and stable IDs; preserve their adapters and the existing `window.editor`, `window.jogo` and `window.fx` consumers. Project dimensions are in centimeters; world coordinates use meters. Keep resource ownership and disposal explicit for geometry, textures, render targets, listeners and workers. The directory layout does not imply all simulation, UI and rendering concerns are isolated.

The service worker's shell, lazy imports, worker URLs and public asset paths must move together. Cache Storage and the IndexedDB effects cache have different invalidation mechanisms; see [compatibility contracts](contracts/README.md) before changing either. Follow [testing guidance](testing.md) with at most one active test page on the shared computer.
