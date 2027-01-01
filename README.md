# Interior Engine

A browser-based isometric interior editor with procedural room, house and building generation, a playable neighborhood and GLB export. The player interface is in Brazilian Portuguese. The site uses native JavaScript modules and Three.js r188; there is no JavaScript compilation step. Publication stages the site and models in `dist/`.

## Start

Use Node 24 and run the development server from the repository root; it needs no dependency installation. Opening `index.html` directly does not work.

```sh
npm start
```

Open http://127.0.0.1:8123. The server maps `/models/` to `assets/models/` and supplies an empty `{}` index when optimized models have not been generated. The former `python3 -m http.server 8123 -d site` does not provide this mapping and is unsuitable for development. For browser tests install Node dependencies and Chromium first: `npm install` and `npx playwright install chromium`.

## Project map

- `site/`: static application and service worker; `site/src/` contains application code, `site/data/` generated data and `site/vendor/` third-party code. `assets/models/` holds original GLBs and `catalog.json`; ignored `site/optimized-models/` holds generated compact variants and their index. `dist/` is the staged publication.
- `tools/`: generation, asset, screenshot and measurement scripts. `tests/`: Node and Playwright tests. `output/`: local generated evidence.
- `exports/`: exported furniture GLBs; this is not the catalog read by the editor. `atlas/source/` and `atlas/extraction/`: Atlas originals and extraction scripts.

See [architecture](docs/architecture.md), [testing](docs/testing.md), [performance](docs/performance.md), [glossary](docs/glossary.md), [contracts](docs/contracts/README.md), the [asset guide](docs/guides/adding-assets.md), [editing models](docs/guides/editing-models.md), and [optimizing models](docs/guides/optimizing-models.md).

## Commands

| Command                                                            | Purpose                                                                     |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `npm run lint`, `npm run typecheck`, `npm run format:check`        | Check module boundaries, typed JavaScript and formatting                    |
| `npm run test:contracts`                                           | Check persistent IDs, asset paths, offline coverage and module dependencies |
| `npm run test:models`                                              | Check models and produce visual evidence                                    |
| `npm run test:screens`                                             | Serial browser and GLB validation suite, including window lighting          |
| `npm run test:window-lighting`                                     | Check directional sunlight through exterior windows                         |
| `npm run test:random`                                              | Exercise randomized generation                                              |
| `npm run test:mobile`                                              | Exercise the standalone mobile route                                        |
| `npm run generate:mobile-floors`                                   | Rebuild standalone mobile floor data                                        |
| `npm run generate:houses`, `generate:buildings`, `generate:floors` | Rebuild generated houses, buildings or floors                               |
| `npm run generate:assets`                                          | Export code-built furniture; requires the running site                      |
| `npm run models:optimize`                                          | Generate ignored optimized models and their index                           |
| `npm run models:optimize -- --check`                               | Validate generated optimized models and index                               |
| `npm run build:site`                                               | Optimize, validate and stage the publication in `dist/`                     |
| `npm run preview`                                                  | Serve the staged `dist/` publication                                        |
| `npm start -- --originals`                                         | Serve original models only for comparison                                   |
| `npm run assets`                                                   | Register and validate input models                                          |

Floor generation also needs the site on port 8123. Generated files are overwritten; inspect changes before committing. The same generator code and parameters must produce the same result; changing the model catalog can change selection.

The mobile floor generator also requires the site on port 8123 and overwrites `site/data/mobile-floors/`; review generated changes.

## Playing and visuals

Open **Quarteirão** or **Bairro**, then **Jogar**. Move with WASD or arrows (Shift runs), click to move or interact, and use Space for the nearest interaction. Q/E rotate the camera, the wheel zooms, C changes camera, N/L/M control night, lights and sound, P changes wall mode, B opens the neighborhood map, and Esc closes panels or leaves play.

The standalone portrait route at http://127.0.0.1:8123/celular.html opens directly into the neighborhood game, without the editor. Tap to walk, use furniture or enter a building; hold and drag to follow a finger; pinch or rotate with two fingers to change the view. The action button offers nearby interactions, and the map allows travel. Options include night, sound and room light. A short first-use tutorial introduces tap and hold; its completion is stored locally when storage is available.

The standalone menu includes **Visual**, with the same quality presets and individual effects as the editor, including heavy modes that players can opt into. Its first unsaved setting is **Desligada**; the visual system loads when requested, or after the game is ready when a saved setting or valid URL override needs restoring. Standalone preferences use `bairro-visual-v1` independently of the editor. Opening **Visual** closes the mobile menu.

This route adapts Jo?o?s [PR #6](https://github.com/ijoaum/interior-engine/pull/6), commit `5f7959976386dc4ee2dfb21c255d7806cc53aa63`, to the current application. Mobile performance and loading times depend on device and browser and have not been established by this documentation.

**Paredes** selects a persistent wall mode across the editor and game without changing GLB exports:

| Mode           | Behavior                                                                                                                           |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Inteiras**   | Full-height walls and wall decorations.                                                                                            |
| **Automático** | The default: walls blocking the focused room or character lower to the baseboard. Without a focused room, obstructing walls lower. |
| **Cortadas**   | Front walls are lowered or cut in the editor and disappear in play.                                                                |
| **Baixas**     | All walls lower to the baseboard to reveal the floor plan.                                                                         |

Wall decorations disappear while their wall is lowered and return when it rises; floor furniture remains in place. Standing walls block clicks on objects behind them. `?paredes=cortadas` overrides the saved choice without saving; `inteiras`, `automatico` and `baixas` are also accepted. **Visual** controls time, rain and quality; settings persist. `?qualidade=alta&hora=17&chuva=1` overrides them, while `?so=ceu,pos` limits loaded effects. FPS includes frame intervals, CPU time and asynchronous GPU samples where supported. Automatic resolution and mobile optimization are separate options.

Quality presets are **Desligada**, **Baixa**, **Média**, **Alta** and **Máxima**, with individual settings for resolution, shadows, vegetation, post-processing, particles and life. Automatic resolution adapts up to the selected resolution. Mobile optimization is independent: it changes antialiasing, effect resolution and reflection update frequency. FPS reports frame intervals and a five-second 1% low; GPU timing may be unavailable and CPU/GPU timings can overlap.

Advanced **Visual** controls are shared by desktop and mobile and remain subject to their master effects. They cover lighting and interior corner shading, city and planar reflections, AO and GTAO, anti-aliasing and other image adjustments. Water, wet roads and glossy interior floors share the planar reflection budget; the river edge is decorative. See [architecture](docs/architecture.md#visual-rendering-controls) for the rendering model and [performance](docs/performance.md#advanced-visual-comparisons) for comparison and manual QA guidance.

Direct sunlight enters interiors only through sun-facing exterior windows. The per-fragment calculation intersects a ray with the wall at window height and is independent of camera cutaways. A constant dim readability floor remains independent of the sun; optional shadows add shade. This is an approximation, not global illumination, and glass doors do not transmit sunlight. Environment effects and sun shafts are not applied uniformly indoors.

Room lighting uses ceiling fixtures, switches and a panel; the game remembers circuit choices for the session. Common areas start at 50% and apartments with ceiling lights off; lamps have independent controls. Floors are assembled incrementally, with LOD work delegated to a Worker. Recent floor geometry is cached within device-dependent limits. See [performance](docs/performance.md) before changing rendering or caches.

## Character and exports

Run `blender -b -P tools/character.py` with Blender 5.2 to regenerate the character and animations. It overwrites `site/data/character.glb` and the editable `exports/character/character.blend`; manual exports must retain the bone, material and animation names. Clothing choices and pose names are defined in `site/src/game/character.js`. Exported furniture uses meters, with its origin at the base center and its front toward +z.

See the [character guide](docs/guides/character.md) for the workflow and motion references.

## Offline and third-party data

The app can be installed over HTTPS or localhost and opens offline with previously cached resources. `site/sw.js` must remain at the site root; include dynamically loaded modules in its shell cache list. Localhost disables the app behavior unless `?app` is supplied. Preserve old public URLs and test upgrade and offline behavior when moving resources.

City-block outlines are © OpenStreetMap contributors (ODbL); keep the on-screen attribution. Neighborhood outlines come from Overture Maps (OpenStreetMap, Google Open Buildings and Microsoft, ODbL), with heights from Google Open Buildings 2.5D Temporal (CC BY 4.0). Building appearances and interiors are fictional; houses do not open. Three.js and its loaders are distributed in `site/vendor/` under MIT; see its license. Preserve original source files and licenses.

## Regenerating data and tools

```sh
npm run generate:houses
npm run generate:buildings
npm run generate:floors   # requires the site on port 8123
npm run generate:mobile-floors # requires the site on port 8123
npm run generate:assets   # requires the site on port 8123
npm run models:optimize
node tools/icons.cjs
node tools/capture-effects.cjs output/photo.png "hora=17" jogo
node tools/measure.cjs maxima
```

The capture and measurement tools use Chrome and the GPU; `PORTA` changes the default port 8123. The measurement uses fixed scenes at 1920×1080. Atlas extraction requires Python dependencies `numpy scipy shapely pillow meshoptimizer`; from `atlas/extraction/`, run `python components.py` followed by `python pack.py`. Generation overwrites its outputs; review the changes.

Three.js r188 and the loaders are in `site/vendor/`. When updating Three.js, retain the MIT license and check shader patches with `?depura=1`. The npm package's minified module can be generated from its package directory with:

```sh
npx esbuild@0.25 build/three.module.js --bundle --format=esm --minify --legal-comments=inline --outfile=three.module.min.js
```
