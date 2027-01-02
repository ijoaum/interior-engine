# Architecture

Interior Engine stages `site/` and its model assets in `dist/` as a static application: native ES modules, Three.js, workers and a site-root service worker, with no application build. Technical documentation uses English; player-facing text and accessibility remain in Brazilian Portuguese.

## Entry points and ownership

- `site/index.html` defines the Three.js import map before loading `src/editor/editor.js` and `src/app/install.js`. Installation imports `src/app/bootstrap.js`, registers `sw.js` outside localhost, and handles installation prompts. Bootstrap schedules optional module preloads.
- `site/celular.html` is the standalone portrait game entry point, loading `site/src/mobile/main.js` without the editor. `site/src/mobile/` owns the mobile interface, gestures and floor integration; the game and world remain shared. `site/data/mobile-floors/` holds its generated raw layouts, with ground floors in `terreos.json` and upper floors in `{id}-{k}.json`.
- `site/src/editor/` owns editing, placement, history and floor mesh assembly. `editor/editor.js` remains a large coordinator for UI, project operations, previews and export; trace callers before changing extracted modules. `persistence/project-codec.js`, `project-storage.js` and `zip.js` own serialization and storage helpers.
- `site/src/generation/index.js` coordinates furnishing and lighting; `layout.js`, `procedural.js`, `templates/` and other generation modules implement layouts and placement. Keep seeded random consumption and object ordering stable, including generated IDs and references.
- `site/src/world/` owns neighborhood and block data, coordinates, floor loading, visibility and floor sessions. `world/city-block.js` remains a large coordinator with state, interface and export responsibilities. Precomputed floors and neighborhood data live in `site/data/`.
- `site/src/game/session.js` coordinates game state, input, navigation, interactions, lighting and UI; `game/character.js` and its subdirectory handle character behavior. Session and character still coordinate several concerns.
- `site/src/assets/` maps catalog IDs to model files and owns furniture definitions and loading. Original assets and catalog are in `assets/models/`; ignored `site/optimized-models/` contains generated variants and their index. The development server maps `/models/` to the originals; the publication is staged in `dist/`. `site/src/rendering/` owns geometry, materials, lighting and effects; `effects/registry.js` registers effects and exposes their runtime interface. Large effects and rendering modules still combine lifecycle, GPU resources and presentation.
- `site/src/workers/` contains worker entry points, pool and tasks. `site/data/` holds published floors, rooms, atlas, neighborhood and character data; `site/vendor/` holds third-party dependencies. `tools/` is development tooling, `tests/` is verification, and `output/` is local evidence, not published source.

The mobile entry supplies `celular`, `andar`, `preparaPiso`, `desenhaPiso`, `lePiso` and `adiantaPiso` to `city-block.mostra(true, api, true)`; `andar(id, k)` returns the raw layout. The shared session reads `c.api.celular` and exposes `window.jogo` for existing consumers. This adapts Jo?o?s [PR #6](https://github.com/ijoaum/interior-engine/pull/6) at `5f7959976386dc4ee2dfb21c255d7806cc53aa63` to the current module layout.

## Renderer lifecycle

The editor, neighborhood and standalone mobile game use Three.js r188 `WebGLRenderer` with WebGL 2. The production renderer decision and the scope of the comparison with WebGPU are recorded in [Performance](performance.md#renderer-decision).

The static editor renders on demand and coalesces pending redraws into one animation frame. The city and game use `renderer.setAnimationLoop()` while active and clear the callback when they close. Drawing buffer sizing uses the public `renderer.setDrawingBufferSize()` API.

Shader warm-up uses `renderer.compileAsync()` with the WebGL context methods intact. The effects registry warms the main scene and awaits the post-processing module's `prepara()` for its own passes. The existing post-processing pipeline remains in use.

## Visual rendering controls

Particles, cast shadows, and exterior light entering rooms are temporarily disabled. Set the corresponding flags in `site/src/rendering/feature-flags.js` to `true` to restore them.

The editor and standalone mobile game share the Visual effects system, while their saved preferences remain independent. Advanced quality values are numeric levels in `F.q`; `F.poeQualidade(partial)` updates them and calls the effects' `nivel()` handlers. Existing master effect settings still gate the advanced controls. Levels generally mean off, baseline and strong; distance, color and algorithm choices instead select alternatives. Keep the legacy defaults and saved keys stable.

Interior direct sunlight is evaluated per fragment by analytically intersecting a ray toward the sun with the exterior wall at window height; only sun-facing exterior windows admit it. Camera cutaways do not change the physical wall used for this calculation. Glass doors do not transmit sunlight. A constant dim readability floor is independent of the sun, while optional shadow settings provide additional shade. The result is an approximation rather than global illumination; environment effects and sun shafts are not applied uniformly indoors. Baked room ambient occlusion adds static corner shading in interiors only; it is not a screen vignette and does not follow moving objects. The city environment cubemap provides an approximate reflection, separate from planar reflections; both the city cubemap and water reflections require active post-processing. Wet streets use a separate render target and can coexist with water; their updates alternate within a shared reflection budget. Visible river and pool surfaces share one projection texture. Glossy interior floors also participate in the planar reflection budget. The river edge is decorative and does not change navigation or gameplay.

The existing screen-space ambient occlusion is an approximation; the GTAO level selects a distinct ground-truth ambient occlusion technique, still screen-space and therefore limited by visible depth. Anti-aliasing choices are off, FXAA, and MSAA plus FXAA; MSAA respects the mobile optimization path. These are project rendering choices, not claims that the Three.js addons are used. For background, see the Three.js [GTAONode](https://threejs.org/docs/pages/GTAONode.html), [SSRNode](https://threejs.org/docs/pages/SSRNode.html), [god rays example](https://threejs.org/examples/webgl_postprocessing_godrays.html), and [water reflection discussion](https://discourse.threejs.org/t/water-js-low-fps-with-object/42234).

## Boundaries

Saved projects use Portuguese keys and stable IDs; preserve their adapters and the existing `window.editor`, `window.jogo` and `window.fx` consumers. Project dimensions are in centimeters; world coordinates use meters. Keep resource ownership and disposal explicit for geometry, textures, render targets, listeners and workers. The directory layout does not imply all simulation, UI and rendering concerns are isolated.

The service worker's shell, lazy imports, worker URLs and public asset paths must move together. Cache Storage and the IndexedDB effects cache have different invalidation mechanisms; see [compatibility contracts](contracts/README.md) before changing either. Follow [testing guidance](testing.md) with at most one active test page on the shared computer.

The linked node examples are background and are not imported by this WebGL implementation. Archived WebGL examples: [GTAOPass r180](https://raw.githubusercontent.com/mrdoob/three.js/r180/examples/jsm/postprocessing/GTAOPass.js) and [SSRPass r180](https://raw.githubusercontent.com/mrdoob/three.js/r180/examples/jsm/postprocessing/SSRPass.js). The renderer queries supported color and depth sample counts with WebGL2 `getInternalformatParameter` and falls back when MSAA is unavailable. Contact-shadow and sun-ray sampling guards viewport boundaries.
