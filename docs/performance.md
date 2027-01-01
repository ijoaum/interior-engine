# Performance

Measure before and after on the same device, browser, viewport, quality preset, scene, camera and warm-up. Record commit, resolution, device pixel ratio, mobile optimization, automatic resolution, elapsed time, FPS, frame intervals and 1% low. Capture CPU and asynchronous GPU timings separately; they may overlap, and GPU timing may be unavailable. Compare visual output as well as timing.

Use the fixed-scene measurement tool with the site served locally; run `node tools/measure.cjs maxima`, at 1920×1080. The screenshot tool accepts an output path, query string and scene, for example `node tools/capture-effects.cjs output/photo.png "hora=17" jogo`. `PORTA` changes the default port 8123.

Measure startup, floor transitions, a stationary and moving character, dense furnished interiors and the neighborhood separately. Track draw calls, geometry, texture and render-target memory, shadows, worker latency and cache behavior as appropriate. Do not force GPU synchronization to collect timings.

Current design includes incremental floor assembly, worker-generated LOD indices, conservative furniture occlusion and a bounded recent-floor geometry cache. The documented limits are up to two floors/128 MiB, or one floor/64 MiB on touch or low-memory devices; they exclude textures and the open floor. IndexedDB also holds optimized furniture within a shared 96 MiB effects cache, with worker fallback if unavailable. Verify actual implementation and device conditions before comparing results.

The standalone `celular.html` route uses generated mobile layouts and mobile-specific startup and rendering choices. Measure it separately from the editor and its **Otimizar para celular** option: record startup and first building entry as well as floor transitions and sustained interaction. Test on representative physical devices and browsers, including memory pressure and WebGL context recovery. No mobile timing or performance improvement is verified by this document; automation and desktop emulation do not replace device measurements.

The standalone **Visual** menu offers the full presets and individual effects. Heavy modes are opt-in: an unsaved standalone session starts at **Desligada** and does not load the visual registry until requested. Its `bairro-visual-v1` preference is independent of the editor; saved settings and valid URL overrides restore after the game is ready. Record the chosen preset and effects when comparing runs.

**Otimizar para celular** and automatic resolution are independent: the former changes antialiasing, effect resolution and reflection update frequency, while the latter adapts resolution up to the selected setting. Do not assume an automatic renderer cap; record the effective resolution and device pixel ratio actually used. Compare FPS and frame intervals after warm-up and over sustained play, noting thermal conditions and any throttling on physical devices.

## Advanced Visual comparisons

See the [visual effects evidence matrix](guides/visual-effects.md) for each control, its implementation, limitations and visual checks.

Record each advanced level and its master effect setting in both desktop and mobile Visual. Compare one change at a time: city cubemap and planar reflections; water, wet road and interior floor sharing the planar budget; shadow distance and interior baked corners; current AO and GTAO; sun rays, clouds and daylight; view distance, detail, color and anti-aliasing. A reflection or shadow level can have no visible effect when its master effect is disabled or its surface is absent. FXAA and MSAA plus FXAA have different costs and edge quality; the mobile optimization path affects MSAA availability.

For manual QA, inspect an interior corner and a moving character, then water, a wet road and a glossy floor, including transitions and alternating water and wet-road updates within the shared reflection budget. Check visible river and pool surfaces sharing a projection texture. Compare direct sunlight and sky lighting at different times, the decorative river edge, moving camera edges, and AO around contact points and screen boundaries. Check controls, presets and restored settings in both entry points, including master effects switched off. Record artifacts and visual differences alongside timings; do not infer measured gains from a setting alone.

On physical mobile devices, record model, browser, battery or charging state, ambient conditions and device temperature where available. Compare cold and sustained sessions, allow comparable warm-up, and note thermal throttling or resolution changes. Desktop emulation cannot establish mobile thermal behavior.
