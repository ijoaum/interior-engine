# Optimizing models and publishing

Original GLBs and `catalog.json` are authored in `assets/models/`. Optimization produces ignored files in `site/optimized-models/`, including `index.json` and shared textures. Treat these as reproducible outputs: do not edit or commit generated optimized GLBs. The index format and public `/models/` and `/optimized-models/` URLs are compatibility contracts.

## Develop and compare

Use Node 24. `npm start` serves `site/` and maps `/models/` to `assets/models/` without installing dependencies. When no optimized index exists it returns `{}` for `/optimized-models/index.json`, so development can use originals. The former `python3 -m http.server -d site` lacks this mapping and is unsuitable for development. If optimized output is present, regenerate it after changing an original; stale output can conceal the change.

To work with optimized models, install the project dependencies (`npm ci` for a locked checkout), then run:

```sh
npm run models:optimize
npm run models:optimize -- --check
npm run build:site
npm run preview
```

The optimizer writes `site/optimized-models/` and its existing-format index; `--check` validates the generated output. The site build runs optimization and validation, then stages `dist/`: `models/catalog.json`, only the unoptimized GLBs under `models/`, optimized GLBs, textures and index under `optimized-models/`, and the static site. `npm run preview` serves `dist/`. Source Blender files, attribution materials and other non-public originals remain outside the published model directory. Keep license notices required for distribution available in the appropriate published location.

Compare original and optimized versions using the same model, camera, scale, lighting and browser. Inspect all sides, silhouette, thin details, seams, normals, colors, transparency and texture sharpness; also verify placement in the editor. Capture evidence in `output/` when useful. Compare transferred sizes and device performance as well as appearance, and record the environment rather than assuming a fixed speedup. Mesh compression and quantization can reduce transfer size but require decoding and can affect geometry or UV precision; texture sharing reduces duplication but changes the files that must be served. Measure and inspect representative assets before changing settings.

For a source-only comparison, start `npm start -- --originals`; it serves originals even when optimized output exists. Stop that server, then use `npm start` or `npm run preview` for the optimized comparison after generating the output or building the distribution. Reload and account for browser or service worker caches. A model with no optimized variant must still resolve to its original. Check the browser network and console for which URL actually loaded.

## Cache and troubleshooting

After replacing a model or regenerating optimization, an existing service worker can return a cached model first and refresh in the background. Reload after the refresh or use a fresh browser profile for comparison; do not clear a user's site data without permission. For a release requiring a fresh cache, update the service worker cache version and test an existing controlled installation, an update and offline startup. The IndexedDB LOD cache is separate; its key includes geometry and simplifier configuration.

A blue placeholder, missing texture or 404 warrants checking the console and network paths, catalog `arquivo`, the generated index and texture files. Run optimization followed by `--check`, then rebuild `dist/`; previewing an older `dist/` will not show source edits. If a GLB is a Git LFS pointer, obtain the real source. Verify that embedded original textures and optimized external texture paths resolve, including under the Pages subpath. For visual discrepancies compare the original export before modifying optimization settings.

## Release and Pages

The Pages workflow publishes on a push to `main` or a manual run on `main`; the release workflow attaches `interior-engine.zip` containing the staged site when a release is published. Both workflows call the shared test workflow and publish its tested artifact. Verify the workflow result and the deployed subpath, catalog, originals, optimized index and textures, then test an existing installation and offline update. CI uses `SITE_DIR=dist` for staged-site checks. Record the deployed version and rollback target.

A fork still using the legacy `gh-pages` branch must switch **Settings > Pages > Source** to **GitHub Actions** only after the workflow has landed on the default branch. Do not switch this setting while the workflow exists only on a feature branch. Confirm the repository's Pages permissions and workflow run if deployment fails.

For Pages and release builds, CI restores `site/optimized-models/` from an Actions cache keyed by operating system, architecture, Node 24, model-tool and lockfile hashes, and the hash of `assets/models/**`. A prefix restore can reuse an earlier asset cache when the tool and lockfile hashes match; the optimizer checks restored models against their sources. After a successful build and validation, CI saves a new cache when there was no exact hit. The job summary reports whether the build was cold, an exact hit or an incremental restore.
