# Asset pipeline

`public/models/*.glb` is generated from the raw files in `Assets/`:

1. `build_characters.py` – opens `Vocations-and-Uniforms.blend`, puts every character in T-pose rest facing +Z, drops the IK helper bones and exports one `.glb` per character (+ `characters.json`).
2. `build_animations.py` – imports the *Human Basic Motions* FBX clips (Male + Female), retargets them onto the shared 49-bone rig by world-space rotation deltas, and exports `anims_m.glb` / `anims_f.glb`.
   All 19 characters share the bone names, so the clips drive every one of them at runtime.

Run them with Blender's Python module (`bpy` needs Python 3.11):

```bash
uv venv --python 3.11 .bpyenv && uv pip install --python .bpyenv/Scripts/python.exe bpy
.bpyenv/Scripts/python.exe tools/build_characters.py "Assets/Characters/Vocations-and-Uniforms-Free/Vocations-and-Uniforms.blend" public/models
.bpyenv/Scripts/python.exe tools/build_animations.py "Assets/Characters/Vocations-and-Uniforms-Free/Vocations-and-Uniforms.blend" Assets/Animations public/models
```

`public/models/guns/pistol.glb` is `Assets/Gun/Flat Guns West/GLB/Pistol_Full_West.glb` copied as-is.

`npm run assets` copies the used UI images from the UI pack into `public/ui`.

`node tools/gen-sizes.mjs` re-measures every prop model into `src/game/maps/propSizes.js` (run it after `copy-props`).

`node tools/copy-props.mjs` copies the KayKit forest and "Map Objects" glTFs into `public/models/props` (+ manifest); `tools/convert_forest.py` converts the chosen Quaternius FBX trees/rocks to GLB in `public/models/forest/q` (same `bpy` setup as above).

`node tools/copy-dungeon.mjs` copies the KayKit dungeon pieces the generator uses into `public/models/dungeon` (glTF + shared texture).

`tools/convert_office.py <Office Set - VNB.fbx> public/models/office` splits the office set into per-piece GLBs (textures are applied at runtime so each room can use a different palette; copy `Assets/Map/Office/Textures/*.png` to `public/models/office/tex`), then `node tools/gen-office-meta.mjs` writes piece sizes and collision footprints.
