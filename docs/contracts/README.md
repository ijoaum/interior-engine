# Compatibility contracts

These contracts describe the current implementation. Read the referenced code before changing formats or paths; unknown JSON still requires runtime validation.

## Projects, IDs and generation

`site/src/persistence/project-codec.js` normalizes saved projects to version 3 and handles legacy input. Preserve serialized Portuguese keys, existing storage keys, furniture and model IDs, and references between objects. Exercise an older project through load, edit, save and reload when changing the codec.

`assets/models/catalog.json` maps stable IDs to files and player-facing names; dimensions are `[width, depth, height]` in centimeters. See [adding assets](../guides/adding-assets.md). A physical rename must preserve the logical ID and resolution of original and optimized variants. The same generator code, catalog and parameters must retain random consumption order and output order. In `site/src/generation/index.js`, generated objects use sequential `c` IDs and `sobre` refers to another generated ID; do not replace these with nondeterministic IDs or reorder assignments. Catalog changes may intentionally alter generated selections.

## Paths with legacy names

- `site/src/assets/loading/glb-decoder.js` accepts external GLB image URIs matching `../texturas/<name>.png` or `.jpg` and resolves them under `./optimized-models/texturas/`. Embedded URIs and their assets are a compatibility boundary, even when surrounding directories use English.
- `site/src/editor/editor.js` derives room preview paths under `./data/rooms/` by normalizing the preset name into a slug. The existing names and corresponding `.webp` files must continue to agree.
- `site/src/world/floor-loader.js` fetches `./data/floors/${id}.json`. Floor IDs are keys as well as filenames; preserve them, including Portuguese names. Precomputed data is accepted only when its `codigo`, catalog-size `conjunto`, and floor match; otherwise the floor is generated. Catalog size is not a full catalog-content fingerprint.
- GLB export names are observable output: `editor/editor.js` chooses an atlas-derived name or `predio.glb`, `casa.glb`, and `comodo.glb`; `world/city-block.js` also packages an explicitly named `.glb` in a ZIP. Preserve these names unless consumers are deliberately migrated.

## Runtime, workers and caches

Preserve public URLs, URL parameters, automation selectors and `window.editor`, `window.jogo` and `window.fx` interfaces or provide tested adapters. Keep `site/sw.js` at the site root and the import map before module scripts. Worker request and response fields, correlation, transferable buffer ownership, errors and fallback are existing contracts; do not assume messages already have a schema version.

`site/sw.js` precaches its explicit shell on installation, deletes older `interiores-` caches on activation and claims clients. Shell files and cached models are served from the cache only after the worker confirms on navigation that its `cacheName` matches the published `sw.js`; otherwise requests go to the network first, with the cache as fallback. Fonts are cache-first. `cacheName` carries a content hash: run `npm run stamp` after changing any shell file, the model catalog or the optimizer. Update the shell for new or moved lazy modules and workers, and change the cache name when a release needs a fresh cache. Verify the deployed prefix, an existing controlled tab, updates and offline startup; a previously cached model can be returned before its background refresh completes.

`site/src/rendering/effects/cache.js` stores computed results in IndexedDB `editor-efeitos`. Its key includes the format version, supplied source text and inputs; include all relevant callees and inputs because a function's text does not include its dependencies. Change `FORMAT_VERSION` for storage-layout changes. Old versions of a named computation are evicted on writes; storage failures fall back to recomputation. The LOD worker includes mesh data and simplifier configuration in its key, so replacement geometry under the same model ID invalidates the LOD entry. This cache is independent of the service worker cache.
