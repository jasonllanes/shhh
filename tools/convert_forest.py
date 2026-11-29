"""
Converts a hand-picked set of Quaternius "Ultimate Nature Pack" FBX models to GLB (flat-coloured materials kept).
    python tools/convert_forest.py <FBX dir> <out dir>
"""
import bpy, sys, os

fbx_dir, out_dir = sys.argv[-2], sys.argv[-1]
os.makedirs(out_dir, exist_ok=True)

NAMES = []
for base, nums in [
    ("CommonTree", range(1, 6)), ("CommonTree_Autumn", range(1, 4)), ("BirchTree", range(1, 6)), ("BirchTree_Autumn", range(1, 4)),
    ("PineTree", range(1, 6)), ("PineTree_Autumn", range(1, 3)), ("Willow", range(1, 4)), ("Willow_Autumn", range(1, 3)),
    ("Bush", range(1, 3)), ("BushBerries", range(1, 3)), ("Rock", range(1, 8)), ("Rock_Moss", range(1, 8)),
    ("Plant", range(1, 6)), ("PalmTree", range(1, 3)),
]:
    for n in nums:
        NAMES.append(f"{base}_{n}")
NAMES += ["TreeStump", "TreeStump_Moss", "WoodLog", "WoodLog_Moss", "Flowers", "Grass", "Grass_Short", "Lilypad", "Wheat", "Corn_1", "Corn_2"]

ok = 0
for name in NAMES:
    path = os.path.join(fbx_dir, name + ".fbx")
    if not os.path.exists(path):
        print("missing", name)
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=path)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(out_dir, name + ".glb"), export_format="GLB", use_selection=True,
        export_apply=True, export_materials="EXPORT", export_yup=True, export_animations=False,
    )
    ok += 1
print("converted", ok, "of", len(NAMES))
