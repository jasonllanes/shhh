"""
Converts the bow and an arrow from the "Low Poly Weapon Pack" (Kickin It Studios) to GLB in the same canonical frame the pistol uses:
+Y up (the bow's limbs), -Z the shooting direction, origin at the grip (the arrow: at its middle).

    python tools/build_weapons.py <Assets/Weapons folder> <out_dir>
"""
import bpy, sys, os
from mathutils import Vector

src, out = sys.argv[-2], sys.argv[-1]
os.makedirs(out, exist_ok=True)

def export(name, fbx, rot_y, scale, grip_slice):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(src, fbx))
    mesh = [o for o in bpy.data.objects if o.type == "MESH"][0]
    for o in list(bpy.data.objects):
        if o is not mesh and o.type != "MESH": bpy.data.objects.remove(o)
    mesh.parent = None
    bpy.ops.object.select_all(action="DESELECT"); mesh.select_set(True); bpy.context.view_layer.objects.active = mesh
    mesh.rotation_euler = (0, rot_y, 0); mesh.scale = (scale, scale, scale)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    vs = [v.co.copy() for v in mesh.data.vertices]
    pick = [v for v in vs if grip_slice(v)] or vs
    c = sum(pick, Vector()) / len(pick)
    mesh.location = (-c.x, -c.y, -c.z)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, name + ".glb"), export_format="GLB", use_selection=True, export_animations=False,
                              export_yup=True, export_image_format="AUTO", export_materials="EXPORT", export_apply=True)
    print("exported", name, [round(x, 3) for x in mesh.dimensions])

# the bow: limbs along model X -> Blender Z (up), shooting direction +Y stays; the grip is the middle of the limbs
export("bow", "Weapons for Itch with image texture.fbx_Bow.fbx", -1.5707963, 0.5, lambda v: abs(v.z) < 0.05)
# the arrow already points along +Y
export("arrow", "Weapons for Itch with image texture.fbx_Broadhead_Arrow.fbx", 0.0, 0.8, lambda v: abs(v.y) < 0.05)
