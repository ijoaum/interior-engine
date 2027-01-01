# Character workflow and references

The game uses the existing stylized character, authored by `tools/character.py` and loaded by `site/src/game/character.js` as `site/data/character.glb`. Its materials, bone names, clothing variants and animation names are runtime contracts. The runtime also blends locomotion and adjusts the feet; assess changes in that context. Keep the native Three.js and offline workflow, and preserve the current visual identity.

## Regeneration

From the repository root, using Blender 5.2:

```sh
blender -b -P tools/character.py
```

This overwrites both `exports/character/character.blend` and `site/data/character.glb`. Keep the editable source, review changes before replacing either output, and retain the names consumed by the game. The script uses game coordinates in meters, with +y up and +z forward, and converts them to Blender coordinates. Reconcile rest poses, bone axes, scale and timing when adapting external motion; a different skeleton cannot be assumed to work by copying animation names alone. Review loops, foot contacts, transitions, seated and interaction poses, clothing, performance and offline loading using the project's testing guidance.

## Motion and anatomical sources

- [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app/tree/d639e788f008256f37dd8f44e8c1b636accf9731), commit `d639e788f008256f37dd8f44e8c1b636accf9731`: the human animation files [walk-relaxed.glb](https://github.com/Mesh2Motion/mesh2motion-app/blob/d639e788f008256f37dd8f44e8c1b636accf9731/static/assets/human/animations/walk-relaxed.glb) (Walk_Relaxed) and [idle-subtle.glb](https://github.com/Mesh2Motion/mesh2motion-app/blob/d639e788f008256f37dd8f44e8c1b636accf9731/static/assets/human/animations/idle-subtle.glb) (Idle_Subtle) are the selected motion sources for `exports/character/motion/`. The upstream [license statement](https://github.com/Mesh2Motion/mesh2motion-app/blob/d639e788f008256f37dd8f44e8c1b636accf9731/README.md#licenses) identifies its art assets, including animations, as CC0; the application code is MIT. Preserve this provenance when distributing the files or adapted motion.
- [MPFB2 game-engine rig](https://github.com/makehumancommunity/mpfb2/blob/3527e72fdb70c4f2669ba8456e906bcc01eea982/src/mpfb/data/rigs/standard/rig.game_engine.json), commit `3527e72fdb70c4f2669ba8456e906bcc01eea982`, is an anatomical reference for joint relationships, not a distributed rig or a replacement for the project's character.
- [Kimodo SOMA RP example](https://github.com/nv-tlabs/kimodo/blob/e1c219c99b4b94ba48be1fb6a1cbc64ecee4c954/assets/demo/examples/kimodo-soma-rp/05_root_path/motion.npz), commit `e1c219c99b4b94ba48be1fb6a1cbc64ecee4c954`, was measured as a locomotion reference: at 30 fps, about 1.19 m/s over 300 frames, a median 37 frames per walking cycle, and about 16–17 frames of contact per foot, using the OR of adjacent `foot_contacts` pairs. These are measurements of this example, not universal targets. The example is not distributed here and no Kimodo model weights are used. Its [control principles](https://research.nvidia.com/labs/sil/projects/kimodo/), such as root paths and sparse pose constraints, inform motion authoring; they do not imply generated motion or runtime inference.

## Optional external generation

External tools are optional research or authoring aids, not dependencies of the game or the Blender command above. Check the license of every input, model, dependency and output before using or distributing it. [Kimodo](https://github.com/nv-tlabs/kimodo#license) licenses its code under Apache-2.0, while checkpoints and data have separate terms. [TripoSG](https://github.com/VAST-AI-Research/TripoSG#-license) lists MIT for its code and released weights, but its demo background remover RMBG-1.4 is non-commercial; its optional FlashVDM decoder and `diso` have additional restrictions. Consult the upstream terms and preprocessing choices before any commercial use. Neither tool is required for the current character workflow.
