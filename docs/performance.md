# Performance

Measure before and after on the same device, browser, viewport, quality preset, scene, camera and warm-up. Record commit, resolution, device pixel ratio, mobile optimization, automatic resolution, elapsed time, FPS, frame intervals and 1% low. Capture CPU and asynchronous GPU timings separately; they may overlap, and GPU timing may be unavailable. Compare visual output as well as timing.

Use the fixed-scene measurement tool with the site served locally; run `node tools/measure.cjs maxima`, at 1920×1080. The screenshot tool accepts an output path, query string and scene, for example `node tools/capture-effects.cjs output/photo.png "hora=17" jogo`. `PORTA` changes the default port 8123.

Measure startup, floor transitions, a stationary and moving character, dense furnished interiors and the neighborhood separately. Track draw calls, geometry, texture and render-target memory, shadows, worker latency and cache behavior as appropriate. Do not force GPU synchronization to collect timings.

Current design includes incremental floor assembly, worker-generated LOD indices, conservative furniture occlusion and a bounded recent-floor geometry cache. The documented limits are up to two floors/128 MiB, or one floor/64 MiB on touch or low-memory devices; they exclude textures and the open floor. IndexedDB also holds optimized furniture within a shared 96 MiB effects cache, with worker fallback if unavailable. Verify actual implementation and device conditions before comparing results.

The standalone `celular.html` route uses generated mobile layouts and mobile-specific startup and rendering choices. Measure it separately from the editor and its **Otimizar para celular** option: record startup and first building entry as well as floor transitions and sustained interaction. Test on representative physical devices and browsers, including memory pressure and WebGL context recovery. No mobile timing or performance improvement is verified by this document; automation and desktop emulation do not replace device measurements.

The standalone **Visual** menu offers the full presets and individual effects. Heavy modes are opt-in: an unsaved standalone session starts at **Desligada** and does not load the visual registry until requested. Its `bairro-visual-v1` preference is independent of the editor; saved settings and valid URL overrides restore after the game is ready. Record the chosen preset and effects when comparing runs.

**Otimizar para celular** and automatic resolution are independent: the former changes antialiasing, effect resolution and reflection update frequency, while the latter adapts resolution up to the selected setting. Do not assume an automatic renderer cap; record the effective resolution and device pixel ratio actually used. Compare FPS and frame intervals after warm-up and over sustained play, noting thermal conditions and any throttling on physical devices.

The global room-light mode is available from the street and indoors. It stores one choice in `localStorage` under `interior-light-mode-v1`, with `manual` as the fallback. `auto` lights only the occupied room, and `always` lights all rooms on the active floor. Returning to `manual` restores the prior circuit levels for the session. The floor light map and existing pool of nearby point lights provide room lighting, including on the standalone mobile fallback with **Visual** set to **Desligada**.

Shadow culling considers where a caster's projected shadow can land. An off-camera caster can still affect a visible receiver. Reflection captures can sample receivers beyond the main camera, so the shadow pass keeps broader coverage when those captures need it. Compare the same scene with reflections enabled and disabled and inspect direct and reflected shadows while panning the camera.

## Advanced Visual comparisons

See the [visual effects evidence matrix](guides/visual-effects.md) for each control, its implementation, limitations and visual checks.

Record each advanced level and its master effect setting in both desktop and mobile Visual. Compare one change at a time: city cubemap and planar reflections; water, wet road and interior floor sharing the planar budget; shadow distance and interior baked corners; current AO and GTAO; sun rays, clouds and daylight; view distance, detail, color and anti-aliasing. A reflection or shadow level can have no visible effect when its master effect is disabled or its surface is absent. FXAA and MSAA plus FXAA have different costs and edge quality; the mobile optimization path affects MSAA availability.

For manual QA, compare sun-facing and shaded exterior windows at multiple sun angles, including full-height and camera-lowered walls, with shadows enabled and disabled. Check the constant dim readability floor, glass doors and interior environment effects and shafts; the direct-light calculation is per fragment and is not global illumination. Record the same settings and scene when measuring its cost. Inspect an interior corner and a moving character, then water, a wet road and a glossy floor, including transitions and alternating water and wet-road updates within the shared reflection budget. Check visible river and pool surfaces sharing a projection texture. Compare direct sunlight and sky lighting at different times, the decorative river edge, moving camera edges, and AO around contact points and screen boundaries. Check controls, presets and restored settings in both entry points, including master effects switched off. Record artifacts and visual differences alongside timings; do not infer measured gains from a setting alone.

On physical mobile devices, record model, browser, battery or charging state, ambient conditions and device temperature where available. Compare cold and sustained sessions, allow comparable warm-up, and note thermal throttling or resolution changes. Desktop emulation cannot establish mobile thermal behavior.

## Standalone render budget

With the site served on port 8123, run `npm run test:render-budget`. CI runs it in Chromium with WebGL2 on SwiftShader at 390 × 844, with one page open at a time. It reports draw calls and triangles per main, planar reflection and cubemap face pass while walking on `celular.html?qualidade=alta&hora=16&chuva=1`, with automatic resolution disabled. A fresh `celular.html` session reports the default effects-off frame counts. Both sessions report compiled program counts. The budgets allow up to 120% of the same frame's main-pass triangles in a planar reflection, fewer than 450,000 triangles per cube face and fewer than 200 calls per effects-off frame.

Before this work, an RTX 5090 desktop measured about 329,000 triangles and 135 draw calls per main frame, 659,000 triangles per planar reflection pass, 650,000 per cube face and about 140 compiled programs with effects on at the same URL and viewport. These are historical counts. The CI suite measures submissions and compiled variants and makes no timing measurements.

## Renderer decision

Keep WebGL2 as the production renderer. It had lower median elapsed time per scene render in all three configurations of this neighborhood benchmark. Consider a separate Three.js Shading Language (TSL) prototype for GPU compute if profiling identifies a workload worth testing. The [WebGPU renderer guide](https://threejs.org/manual/pages/webgpurenderer) describes the migration path. Check custom materials against the [`onBeforeCompile` reference](https://threejs.org/docs/pages/Material.html#onBeforeCompile) and the [`ShaderMaterial` reference](https://threejs.org/docs/pages/ShaderMaterial.html) before planning a migration.

The benchmark ran on Windows with an NVIDIA GeForce RTX 5090, one Chromium page at a time, and the official npm release of Three.js 0.188.0 installed in an isolated ignored location. It compared `WebGLRenderer` over ANGLE D3D11 with `WebGPURenderer` using the verified NVIDIA `WebGPUBackend`. Both rendered the same `buildStaticBlock` geometry, towers and low-rise buildings with seed `benchmark-42`, totaling 399 meshes and about 195,000 triangles. Both used standard materials, antialiasing and an orthographic camera rotating 0.0015 radians per scene render.

| Viewport and shadow settings | WebGL2 (ms per scene render) | WebGPU (ms per scene render) |
| --- | ---: | ---: |
| 1280 × 720, shadows off | 0.678 | 1.024 |
| 1280 × 720, cached 2048 directional PCF shadows | 0.793 | 1.193 |
| 390 × 844, cached 2048 directional PCF shadows | 0.813 | 1.231 |

After 12 warm-up scene renders, the benchmark took the median elapsed time of five batches of 45 scene renders and divided it by 45. Each batch waited for completion once, using a one-pixel WebGL readback or WebGPU `queue.onSubmittedWorkDone()`. The numbers measure batch wall time per scene render. Display FPS and isolated GPU time require separate measurements. The narrow viewport ran on the same desktop, and the benchmark excluded the full game and its effects. Renderer internals differ, so the comparison is specific to this scene and setup.

Community examples provide additional context for different workloads. See the [many-mesh renderer comparison](https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904) and [Highvale, a browser voxel game built with WebGPU](https://discourse.threejs.org/t/highvale-a-voxel-survival-game-on-three-js-webgpu-playable-in-the-browser/95701).
