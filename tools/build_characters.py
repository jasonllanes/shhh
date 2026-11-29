"""
Exports every character from "Vocations-and-Uniforms.blend" as its own GLB
(mesh + 49-bone armature, T-pose rest, facing +Z in glTF space).

Run with Blender's python module (see tools/README.md):
    python tools/build_characters.py <blend> <out_dir>
"""
import bpy, sys, os, json

blend, out_dir = sys.argv[-2], sys.argv[-1]
os.makedirs(out_dir, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=blend)

# mesh object name -> (output slug, gender)
CHARS = {
    "BaseMaleMesh":        ("male_base", "m"),
    "BaseFemaleMesh.001":  ("female_base", "f"),
    "BoyMesh":             ("boy", "m"),
    "BusinessmanMesh":     ("businessman", "m"),
    "BusinesswomanMesh":   ("businesswoman", "f"),
    "DocMaleMesh":         ("doctor", "m"),
    "DocNurseMesh":        ("nurse", "f"),
    "EngineerMaleMesh":    ("engineer", "m"),
    "FemaleStudent":       ("student_f", "f"),
    "FiremanMesh":         ("fireman", "m"),
    "GarbagemanBaseMesh":  ("garbageman", "m"),
    "GirlMesh":            ("girl", "f"),
    "MaleStudent":         ("student_m", "m"),
    "MehchanicBaseMesh":   ("mechanic", "m"),
    "PoliceMaleMesh":      ("police", "m"),
    "ScientistMaleMesh":   ("scientist", "m"),
    "SoldierMaleMesh":     ("soldier", "m"),
    "TeacherFemale":       ("teacher", "f"),
    "TrafficPoliceMaleMesh": ("trafficpolice", "m"),
}
DROP_BONES = ["IKPole.L", "IkTarget.L", "IKPole.R", "IkTarget.R"]

manifest = {}
for mesh_name, (slug, gender) in CHARS.items():
    mesh = bpy.data.objects[mesh_name]
    rig = mesh.parent
    # --- normalise the rig -------------------------------------------------
    rig.rotation_euler = (0, 0, 0)            # faces -Y in Blender == +Z in glTF
    rig.data.pose_position = "REST"
    for pb in rig.pose.bones:
        for c in list(pb.constraints):
            pb.constraints.remove(c)
        pb.rotation_mode = "QUATERNION"
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    for bn in DROP_BONES:
        eb = rig.data.edit_bones.get(bn)
        if eb:
            rig.data.edit_bones.remove(eb)
    bpy.ops.object.mode_set(mode="OBJECT")

    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(out_dir, slug + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True,
        export_animations=False, export_skins=True, export_yup=True,
        export_image_format="AUTO", export_materials="EXPORT",
        export_apply=False,
    )
    h = mesh.dimensions.z
    manifest[slug] = {"gender": gender, "height": round(h, 3), "file": slug + ".glb", "rig": rig.name}
    print("exported", slug, round(h, 3), os.path.getsize(path) // 1024, "KB")

with open(os.path.join(out_dir, "characters.json"), "w") as f:
    json.dump(manifest, f, indent=2)
