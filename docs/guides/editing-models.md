# Editing and replacing models

The catalog and original GLBs live in `assets/models/`. A request restricted to adding or editing assets permits changes only there; see [adding assets](adding-assets.md) for naming, registration, dimensions and validation. Keep permanent IDs and existing catalog semantics so saved projects continue to load. A catalog change can intentionally alter procedural selections.

## Editable originals and attribution

When available, preserve the editable Blender `.blend`, source textures, source URL, author, license and any required attribution with the original asset in `assets/models/`. Verify that the license permits redistribution and modification; record `fonte` and `licenca` in the catalog for external models. Do not claim an asset is original or licensed without evidence. Keep the editable source as well as the exported GLB; an optimized GLB is not a substitute for an editable master. Follow any license requirements for notices and derivatives.

In Blender, inspect scale, orientation, materials and textures before exporting a glTF 2.0 binary GLB with embedded PNG or JPEG textures. Originals must be uncompressed and self-contained; see [adding assets](adding-assets.md) for limits and orientation guidance. Avoid exporting scene lights, cameras, floors or unrelated objects. Keep the original source and its export synchronized.

## Replace and check

1. Locate the catalog entry by stable `id` and inspect its current `arquivo`, dimensions, orientation and use. Preserve the ID and update the path only when necessary; physical names may change without changing saved-project IDs. For replacement of code-built furniture, follow `substitui` in the asset guide and check fit and openings.
2. Export the revised original into the catalog's category. Run `npm run assets` on Node 24; review catalog changes and warnings and correct errors. If changing one dimension for scale, set the others to `null` and rerun registration as described in the asset guide.
3. Start `npm start` and inspect the original in the editor or run `npm run test:models -- model-id` after installing browser-test dependencies. Review the generated images from all sides, including the front, and compare against the previous model in the same view and scale. Check size, placement, materials, missing faces and textures. Inspect relevant generated rooms when generation roles change.
4. Generate and compare optimized output when the task includes pipeline integration; see [optimizing models](optimizing-models.md). An asset-only task must not modify files outside `assets/models/` and should hand off any needed integration. Report provenance, validation, visual evidence and limitations.

A cached older model may appear after replacement. Follow the cache guidance in the optimization guide before concluding the export failed. Preserve original GLBs and editable sources; never commit generated optimized GLBs.
