"""
Skins the "Free Medieval 3D People Low Poly Pack" characters onto the shared Vocations rig, so that every existing animation, pose and held
item works on them unchanged. Each mesh (T-pose, ~1.76 m) is turned to face -Y (= +Z in glTF), scaled and placed to match the male base
character, parented to the male rig with automatic weights and exported as med_<name>.glb. Writes characters_med.json (merge it into characters.json).

    python tools/build_medieval.py <Vocations-and-Uniforms.blend> <medieval fbx folder (unral_better_export)> <out_dir>
"""
import bpy, sys, os, json, math
from mathutils import Vector, Quaternion

blend, med_dir, out_dir = sys.argv[-3], sys.argv[-2], sys.argv[-1]
os.makedirs(out_dir, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=blend)

male = bpy.data.objects["BaseMaleMesh"]
rig = male.parent
rig.rotation_euler = (0, 0, 0)
rig.data.pose_position = "REST"
for pb in rig.pose.bones:
    for c in list(pb.constraints): pb.constraints.remove(c)
    pb.rotation_mode = "QUATERNION"; pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.scale = (1, 1, 1)
bpy.ops.object.select_all(action="DESELECT")
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for bn in ["IKPole.L", "IkTarget.L", "IKPole.R", "IkTarget.R"]:
    eb = rig.data.edit_bones.get(bn)
    if eb: rig.data.edit_bones.remove(eb)
bpy.ops.object.mode_set(mode="OBJECT")

def world_bbox(o):
    vs = [o.matrix_world @ v.co for v in o.data.vertices]
    return Vector([min(v[i] for v in vs) for i in range(3)]), Vector([max(v[i] for v in vs) for i in range(3)])
mlo, mhi = world_bbox(male)
H = mhi.z - mlo.z
mc = (mlo + mhi) / 2
print("male mesh height", round(H, 3), "span", round(mhi.x - mlo.x, 3))

NAMES = ["king", "queen", "peasant_1", "peasant_2", "peasant_3", "peasant_4", "peasant_5", "peasant_6", "city_dwellers_1", "city_dwellers_2", "rich_citizens_1", "rich_citizens_2", "rich_citizens_3", "rich_citizens_4"]
manifest = {}
for name in NAMES:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=os.path.join(med_dir, name + ".fbx"))
    new = [o for o in bpy.data.objects if o not in before]
    arm = [o for o in new if o.type == "ARMATURE"][0]
    mesh = [o for o in new if o.type == "MESH"][0]
    # which way is up, and which way does it face? (from its own rig: pelvis -> head, and heel -> ball of the left foot)
    names = {b.name.lower(): b for b in arm.data.bones}
    wp = lambda bone: arm.matrix_world @ bone.head_local
    up = wp(names["head"]) - wp(names["pelvis"])
    foot = names.get("foot_l"); ball = names.get("ball_l") or names.get("toe_l")
    fwd = wp(ball) - wp(foot)
    # detach from its own rig; bake its placement so the vertices are in world space
    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True); bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    for m in list(mesh.modifiers): mesh.modifiers.remove(m)
    bpy.data.objects.remove(arm)
    for o in list(mesh.children): bpy.data.objects.remove(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    q1 = up.rotation_difference(Vector((0, 0, 1)))                 # stand it up
    f1 = q1 @ fwd
    cur = math.atan2(f1.y, f1.x)
    q2 = Quaternion((0, 0, 1), -math.pi / 2 - cur)                 # turn it to face -Y
    mesh.rotation_mode = "QUATERNION"
    mesh.rotation_quaternion = q2 @ q1
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    lo, hi = world_bbox(mesh)
    s = H / (hi.z - lo.z)
    mesh.scale = (s, s, s)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    lo, hi = world_bbox(mesh)
    mesh.location = (mc.x - (lo.x + hi.x) / 2, mc.y - (lo.y + hi.y) / 2, mlo.z - lo.z)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    mesh.name = "med_" + name
    # skin it to the shared rig
    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True); rig.select_set(True); bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    unweighted = sum(1 for v in mesh.data.vertices if not any(g.weight > 0.001 for g in v.groups))
    print(name, "verts", len(mesh.data.vertices), "unweighted", unweighted, "span", round(world_bbox(mesh)[1].x - world_bbox(mesh)[0].x, 3))
    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True); rig.select_set(True); bpy.context.view_layer.objects.active = rig
    slug = "med_" + name
    path = os.path.join(out_dir, slug + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_animations=False, export_skins=True, export_yup=True,
                              export_image_format="AUTO", export_materials="EXPORT", export_apply=False)
    manifest[slug] = {"gender": "f" if name == "queen" else "m", "height": round(mesh.dimensions.z, 3), "file": slug + ".glb", "rig": rig.name}
    bpy.data.objects.remove(mesh)
    print("exported", slug, os.path.getsize(path) // 1024, "KB")
with open(os.path.join(out_dir, "characters_med.json"), "w") as f:
    json.dump(manifest, f, indent=2)
