---
name: threejs-rendering
description: Change Three.js rendering, lighting, shadows, materials, effects or GPU resources.
---

# Threejs Rendering

Use this procedure when the task matches the description. Inputs are the user request, applicable repository instructions and the relevant source and documentation. Respect narrower user scope and existing contracts.

1. Trace the rendering owner and the lifecycle of geometries, textures, render targets, listeners and workers affected by the change.
2. Preserve rendering contracts and define creation, reuse, invalidation and disposal. Avoid unnecessary per-frame work and GPU synchronization.
3. Use the documented fixed scene and comparable settings to inspect visual differences and CPU/GPU frame costs where available, including cost per pass when meaningful.
4. Report environment, measurements, visual evidence and limitations; dispose of temporary resources and close the test page.
