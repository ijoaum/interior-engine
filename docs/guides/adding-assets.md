# Adding 3D assets

An asset is a GLB and an entry in the model catalog. Asset-only work is restricted to `assets/models/`; do not change other `site/` files, tools, tests, Atlas sources or exported furniture. If an asset requires an engine change, stop and explain why.

1. Copy the model into the appropriate room category under `assets/models/`. Use lowercase, hyphenated, unaccented file names and the existing category directories: `living-room`, `dining-room`, `kitchen`, `bedroom`, `kids-room`, `bathroom`, `laundry`, `office`, `balcony-and-garden`, `recreation`, `lighting` and `decor`.
2. Run `npm run assets` (Node 24; registration itself does not require `npm install`). Edit the new catalog entry, then rerun until it reports zero errors and review warnings.
3. Inspect the model visually with `npm run test:models` or `npm run test:models -- sofa-italiano,outro-id`. This requires dependencies, Playwright Chromium and the site running with `npm start`. Inspect the generated `output/modelos-*.png` images: the object should be upright, complete, correctly textured and proportioned; the bottom row must show its front. Alternatively place it in the editor manually.
4. Keep the original GLB and catalog together in the contribution; do not commit generated optimized GLBs. Confirm the asset-only diff stays within the permitted directory. If generation roles changed, tell the integrator to run `npm run generate:floors`; otherwise existing floors are generated on demand.

For editable sources, replacement and provenance see [editing models](editing-models.md). For generated variants and release checks see [optimizing models](optimizing-models.md).

## Catalog fields

The serialized field names and values below are compatibility data and must not be translated without an adapter:

```json
{"id":"sofa-italiano","arquivo":"living-room/sofa-italiano.glb","nome":"Sofá italiano","ambiente":"Sala de estar","apoio":"piso","medidas_cm":[220,95,82],"giro":0}
```

- `id`: unique and permanent; saved projects depend on it. `arquivo`: path relative to the model directory. `nome` and `ambiente`: player-visible Portuguese name and catalog tab.
- `apoio`: `piso`, `superficie`, `parede` or `teto`. `medidas_cm`: real width, depth and height in centimeters. `giro`: 0, 90, 180 or 270 degrees; optional `tomba` of 90 or 270 rights a model lying down.
- Optional `apoia_objetos` permits objects on its top; `altura_do_chao_cm` sets initial base height for wall pieces. `topo_cm` is calculated by the registration tool; do not fill it manually.
- Optional `papel` assigns generation roles, such as `["sofa"]`; use only roles listed with examples in `tools/roles.json`. `estilo` helps match furniture to a house style. Leave roles off pieces unsuitable against a straight wall, such as corner furniture. A new role-bearing model changes random selection; saved projects do not change.
- Optional `substitui` replaces a code-built furniture ID throughout the project, including presets. Use only when requested: the model stretches to the old dimensions, hides the old catalog item and removes color options. Remove the field to undo. New models cannot themselves cut door or window openings; replace an existing door or window instead.
- Record `fonte` and `licenca` for externally sourced models and use only assets the project can distribute.

The tool assumes meters and attempts to detect centimeter or millimeter exports. To correct scale without distortion, set one dimension and leave the others `null`, e.g. `[220,null,null]`; rerun registration. Repeat after changing `giro` or `tomba`.

## File requirements and troubleshooting

Use binary glTF 2.0 with embedded PNG or JPEG textures, no Draco, Meshopt or KTX2 compression. Prefer at most 20,000 triangles, 5 MB and 1024 px textures; the hard size limit is 25 MB. Include one object, no ground, walls, lights or cameras. Convert FBX, OBJ and Blend files first; Blender exports via File > Export > glTF 2.0 > glTF Binary. Animations are ignored. The engine centers the model and places its base on the floor, so source origin and position do not matter.

For external dependencies or compression errors, export a single uncompressed GLB with embedded textures. A Git LFS pointer must be replaced with the actual file. Correct size with one dimension and two `null`s, a lying model with `tomba`, and a backwards model with `giro`. A transparent blue box indicates a load failure; check the browser console. Inspect warnings and all photos before calling the asset complete.

## Selection and compatibility details

The registration tool derives an initial ID from the file name, adding the category if necessary to avoid a collision. Check the proposed ID before using it. Once published, preserve it even if the physical file name or category changes: IDs and Portuguese serialized field values are public contracts, and existing file names that encode stable identifiers are exceptions to English naming. Set `arquivo` to the actual relative path. Use Portuguese, including accents, for `nome` and the existing UI tab name in `ambiente`.

A role-bearing model participates in random selection among models with that role, with a preference for the house style; it keeps its original size and the generator tries another when it does not fit. A model can have multiple roles. Styles include `Contemporâneo`, `Moderno`, `Moderno brasileiro`, `Urbano compacto`, `Industrial`, `Retrô`, `Art déco`, `Clássico`, `Provençal`, `Escandinavo`, `Japandi`, `Minimalista`, `Orgânico`, `Boho`, `Rústico` and `Praiano`. Inspect generated examples with `node tools/capture-generator.cjs casa teste1,teste2`; use `comodo` or `predio` for other types. Images go to `output/`.

For a replacement, inspect existing IDs and dimensions in `site/src/assets/furniture/` and choose similar proportions; the registration tool warns about excessive stretching. A new model cannot create a wall opening, so use `substitui` with an existing door or window ID when requested. On completion, report zero registration errors, review warnings and visual evidence, and check that the asset-only changes are confined to `assets/models/`. If roles changed, floor regeneration is a separate integration task outside that scope.
