# Performance

Measure before and after on the same device, browser, viewport, quality preset, scene, camera and warm-up. Record commit, resolution, device pixel ratio, mobile optimization, automatic resolution, elapsed time, FPS, frame intervals and 1% low. Capture CPU and asynchronous GPU timings separately; they may overlap, and GPU timing may be unavailable. Compare visual output as well as timing.

Use the fixed-scene measurement tool with the site served locally; run `node tools/measure.cjs maxima`, at 1920×1080. The screenshot tool accepts an output path, query string and scene, for example `node tools/capture-effects.cjs output/photo.png "hora=17" jogo`. `PORTA` changes the default port 8123.

Measure startup, floor transitions, a stationary and moving character, dense furnished interiors and the neighborhood separately. Track draw calls, geometry, texture and render-target memory, shadows, worker latency and cache behavior as appropriate. Do not force GPU synchronization to collect timings.

Current design includes incremental floor assembly, worker-generated LOD indices, conservative furniture occlusion and a bounded recent-floor geometry cache. The documented limits are up to two floors/128 MiB, or one floor/64 MiB on touch or low-memory devices; they exclude textures and the open floor. IndexedDB also holds optimized furniture within a shared 96 MiB effects cache, with worker fallback if unavailable. Verify actual implementation and device conditions before comparing results.

The standalone `celular.html` route uses generated mobile layouts and mobile-specific startup and rendering choices. Measure it separately from the editor and its **Otimizar para celular** option: record startup and first building entry as well as floor transitions and sustained interaction. Test on representative physical devices and browsers, including memory pressure and WebGL context recovery. No mobile timing or performance improvement is verified by this document; automation and desktop emulation do not replace device measurements.
