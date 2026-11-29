"""
Retargets the "Human Basic Motions" FBX clips (T-pose, B-* skeleton) onto the
shared 49-bone Vocations rig and exports them as GLB clip libraries
(anims_m.glb / anims_f.glb). Every character shares the bone names, so the
clips drive any of them in three.js.

    python tools/build_animations.py <vocations.blend> <animations_root> <out_dir>
"""
import bpy, sys, os
from mathutils import Matrix, Quaternion, Vector

blend, anim_root, out_dir = sys.argv[-3], sys.argv[-2], sys.argv[-1]
os.makedirs(out_dir, exist_ok=True)

# source bone  ->  target bone
MAP = {
    "B-hips": "pelvis", "B-spine": "spine1", "B-chest": "spine3", "B-neck": "spine5", "B-head": "head",
    "B-shoulder.L": "shoulder.L", "B-upperArm.L": "upper_arm.L", "B-forearm.L": "forearm.L", "B-hand.L": "hand.L",
    "B-shoulder.R": "shoulder.R", "B-upperArm.R": "upper_arm.R", "B-forearm.R": "forearm.R", "B-hand.R": "hand.R",
    "B-thigh.L": "thigh.L", "B-shin.L": "shin.L", "B-foot.L": "foot.L", "B-toe.L": "toe.L",
    "B-thigh.R": "thigh.R", "B-shin.R": "shin.R", "B-foot.R": "foot.R", "B-toe.R": "toe.R",
}
for side in ("L", "R"):
    for i in (1, 2, 3):
        MAP[f"B-indexFinger0{i}.{side}"] = f"f_index.0{i}.{side}"
        MAP[f"B-pinky0{i}.{side}"] = f"f_pinky.0{i}.{side}"
        MAP[f"B-thumb0{i}.{side}"] = f"thumb.0{i}.{side}"
INV = {v: k for k, v in MAP.items()}

# clip name -> path inside <anim_root>/Animations/<Male|Female>/
CLIPS = {
    "Idle":   "Idles/Human{G}@Idle01.fbx",
    "Idle2":  "Idles/Human{G}@Idle02.fbx",
    "Walk":   "Movement/Walk/Human{G}@Walk01_Forward.fbx",
    "Run":    "Movement/Run/Human{G}@Run01_Forward.fbx",
    "Sprint": "Movement/Sprint/Human{G}@Sprint01_Forward.fbx",
    "Jump":   "Movement/Jump/Human{G}@Jump01.fbx",
    "Talk":   "Social/Conversation/Human{G}@Talk01.fbx",
}


def rot3(m):
    return m.to_3x3().normalized()


def prep_target(rig):
    rig.rotation_euler = (0, 0, 0)
    rig.data.pose_position = "POSE"
    for pb in rig.pose.bones:
        for c in list(pb.constraints):
            pb.constraints.remove(c)
        pb.rotation_mode = "QUATERNION"
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.scale = (1, 1, 1)


def bones_in_order(rig):
    def depth(b):
        d = 0
        while b.parent:
            b = b.parent
            d += 1
        return d
    return sorted(rig.data.bones, key=depth)


def retarget(rig, gender_dir, G, out_name):
    scene = bpy.context.scene
    rig.animation_data_create()
    ordered = bones_in_order(rig)
    # world rest rotations of the target
    t_rest = {b.name: rot3(rig.matrix_world @ b.matrix_local) for b in ordered}
    t_pelvis_h = (rig.matrix_world @ rig.data.bones["pelvis"].head_local).z
    for clip, rel in CLIPS.items():
        path = os.path.join(anim_root, "Animations", gender_dir, rel.format(G=G))
        if not os.path.exists(path):
            print("missing", path)
            continue
        before = set(bpy.data.objects)
        bpy.ops.import_scene.fbx(filepath=path)
        new = set(bpy.data.objects) - before
        src = [o for o in new if o.type == "ARMATURE"][0]
        act = src.animation_data.action
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        s_rest = {b.name: rot3(src.matrix_world @ b.matrix_local) for b in src.data.bones}
        s_hips_rest = (src.matrix_world @ src.data.bones["B-hips"].head_local)
        scale = t_pelvis_h / s_hips_rest.z

        tact = bpy.data.actions.new(clip)
        tact.use_fake_user = True
        rig.animation_data.action = tact
        for pb in rig.pose.bones:
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.location = (0, 0, 0)

        frames = list(range(f0, f1 + 1))
        for f in frames:
            scene.frame_set(f)
            posed = {}  # target bone -> world rotation (3x3)
            for b in ordered:
                pb = rig.pose.bones[b.name]
                parent_posed = posed[b.parent.name] if b.parent else Matrix.Identity(3)
                parent_rest = t_rest[b.parent.name] if b.parent else Matrix.Identity(3)
                rest_rel = parent_rest.inverted() @ t_rest[b.name]
                sname = INV.get(b.name)
                if sname and sname in src.pose.bones:
                    sp = rot3(src.matrix_world @ src.pose.bones[sname].matrix)
                    delta = sp @ s_rest[sname].inverted()
                    desired = delta @ t_rest[b.name]
                else:
                    desired = parent_posed @ rest_rel
                basis = rest_rel.inverted() @ parent_posed.inverted() @ desired
                q = basis.to_quaternion()
                pb.rotation_quaternion = q
                posed[b.name] = desired
                pb.keyframe_insert("rotation_quaternion", frame=f)
            # hips translation (world delta scaled to the target's size)
            sh = src.matrix_world @ src.pose.bones["B-hips"].head
            d_world = (sh - s_hips_rest) * scale
            d_world.y *= 0.0  # in-place: ignore any drift in forward/back
            d_world.x *= 0.0
            pel = rig.pose.bones["pelvis"]
            loc = t_rest["pelvis"].inverted() @ d_world
            pel.location = loc
            pel.keyframe_insert("location", frame=f)

        # sanity metric: hand/foot positions relative to pelvis, normalised by height
        scene.frame_set((f0 + f1) // 2)
        def rel(o, bn, root):
            return ((o.matrix_world @ o.pose.bones[bn].tail) - (o.matrix_world @ o.pose.bones[root].head))
        for sb, tb in (("B-hand.L", "hand.L"), ("B-foot.R", "foot.R")):
            vs = rel(src, sb, "B-hips") / s_hips_rest.z
            vt = rel(rig, tb, "pelvis") / t_pelvis_h
            print(f"   {clip:7s} {tb:8s} src={tuple(round(x,2) for x in vs)} tgt={tuple(round(x,2) for x in vt)}")

        # remove imported objects
        for o in new:
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.actions.remove(act)  # keep only retargeted actions for export
        tact.frame_range = (f0, f1)
        print(f"retargeted {out_name}:{clip} frames {f0}-{f1} ({len(frames)})")

    rig.animation_data.action = None
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(out_dir, out_name + ".glb"), export_format="GLB", use_selection=True,
        export_animations=True, export_animation_mode="ACTIONS", export_skins=True,
        export_yup=True, export_frame_range=False, export_force_sampling=True,
        export_optimize_animation_size=True, export_materials="NONE",
    )


for gender_dir, G, rig_name, out_name in (("Male", "M", "MaleRig", "anims_m"), ("Female", "F", "FemaleRig", "anims_f")):
    bpy.ops.wm.open_mainfile(filepath=blend)
    bpy.context.scene.render.fps = 30
    rig = bpy.data.objects[rig_name]
    prep_target(rig)
    # drop the IK helper bones so they don't pollute the clip
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    for bn in ("IKPole.L", "IkTarget.L", "IKPole.R", "IkTarget.R"):
        eb = rig.data.edit_bones.get(bn)
        if eb:
            rig.data.edit_bones.remove(eb)
    bpy.ops.object.mode_set(mode="OBJECT")
    # rest pose first, so matrix_local reflects T-pose
    rig.data.pose_position = "REST"
    bpy.context.view_layer.update()
    rig.data.pose_position = "POSE"
    retarget(rig, gender_dir, G, out_name)
