"""
Splits the VNB "Low Poly Office Set" scene into one GLB per object (origin = the object's own origin, Y-up), and builds a
few assemblies (office chairs with their wheels, desks with their drawers/doors, filing cabinets...) from the set's own
layout. Textures are NOT embedded: the game assigns the palette / screen / painting / rug textures at runtime, which lets
every room use a different colour palette.

    python tools/convert_office.py <Office Set - VNB.fbx> <out dir>
"""
import bpy, sys, os, json
from mathutils import Vector

fbx, out_dir = sys.argv[-2], sys.argv[-1]
os.makedirs(out_dir, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=fbx)

objs = {o.name.replace(" ", "_").replace(".", "_"): o for o in bpy.data.objects if o.type == "MESH"}
loc0 = {n: o.matrix_world.translation.copy() for n, o in objs.items()}
for o in objs.values():
    o.parent = None

# assemblies: output name -> (anchor object, [parts])
ASSEMBLY = {
    "Chair_Swivel_A": ("Chair_Office_Base_A", ["Chair_Office_Base_A", "Chair_Office_Bottom", "Chair_Office_Wheel", "Chair_Office_Wheel_Copy", "Chair_Office_Wheel_Copy_001", "Chair_Office_Wheel_Copy_002", "Chair_Office_Wheel_Copy_003"]),
    "Chair_Swivel_B": ("Chair_Office_Base_B", ["Chair_Office_Base_B", "Chair_Office_Bottom", "Chair_Office_Wheel", "Chair_Office_Wheel_Copy", "Chair_Office_Wheel_Copy_001", "Chair_Office_Wheel_Copy_002", "Chair_Office_Wheel_Copy_003"]),
    "Desk_Drawers": ("Office_Desk_3", ["Office_Desk_3", "Office_Desk_drawer", "Office_Desk_drawer2"]),
    "Desk_Cabinet": ("Office_Desk_1", ["Office_Desk_1", "Office_Desk_1_Sep", "Office_Desk_Door"]),
    "Desk_Side_Drawer": ("Office_Desk_2", ["Office_Desk_2", "Office_Desk_2_drawer"]),
    "Shelf_Unit": ("Shelf_Base", ["Shelf_Base", "Shelf_Door_A", "Shelf_Door_B", "Shelf_Drawer"]),
    "FileCabinet_Tall": ("FileCabinet_Standard", ["FileCabinet_Standard", "FileCabinet_Standard_Drawer"]),
    "FileCabinet_Low": ("FileCabinet_Small", ["FileCabinet_Small", "FileCabinet_Small_Drawer_A", "FileCabinet_Small_Drawer_B"]),
    "Counter_Unit_A": ("Office_CounterA1", ["Office_CounterA1", "Office_Counter_Door", "Office_Counter_Drawer"]),
    "Microwave_A": ("Microwave_New", ["Microwave_New", "Microwave_New_B"]),
    "Microwave_B": ("Microwave_Old", ["Microwave_Old", "Microwave_Old_B"]),
    "Computer_Modern": ("Computer_Monitor", ["Computer_Monitor", "Computer_Keyboard", "Computer_Mouse"]),
    "Computer_Retro": ("Computer_Old", ["Computer_Old", "Computer_Old_Keyboard", "Computer_old_mouse"]),
    "Ceiling_Fan": ("RFan_Base", ["RFan_Base", "RFan_A"]),
    "Alcohol_Dispenser": ("AlcoholDisp_1", ["AlcoholDisp_1", "AlcoholDisp_1B"]),
    "Clock_Wall": ("Clock", ["Clock", "Clock_A"]),
    "Fan_Small": ("Small_Fan", ["Small_Fan", "Small_Fan_Acc"]),
    "Fruit_Bowl": ("Fruit_Plate", ["Fruit_Plate", "Fruit_Apple"]),
    "Door_Leaf_A": ("Door_A", ["Door_A", "Door_Handle2"]),
}
used = set(p for _, (_, parts) in ASSEMBLY.items() for p in parts)

def export(name, parts, anchor):
    base = loc0[anchor]
    copies = []
    for p in parts:
        o = objs.get(p)
        if o is None:
            continue
        c = o.copy()
        c.data = o.data.copy()
        bpy.context.scene.collection.objects.link(c)
        c.parent = None
        c.location = loc0[p] - base                    # relative to the anchor
        copies.append(c)
    bpy.ops.object.select_all(action="DESELECT")
    for c in copies:
        c.select_set(True)
    bpy.context.view_layer.objects.active = copies[0]
    if len(copies) > 1:
        bpy.ops.object.join()
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(out_dir, name + ".glb"), export_format="GLB", use_selection=True,
        export_apply=True, export_materials="EXPORT", export_image_format="NONE", export_yup=True, export_animations=False,
    )
    for o in list(bpy.context.selected_objects):
        bpy.data.objects.remove(o, do_unlink=True)

n = 0
for name, (anchor, parts) in ASSEMBLY.items():
    if anchor in objs:
        export(name, parts, anchor)
        n += 1
for key in list(objs.keys()):
    if key in used:
        continue
    export(key, [key], key)
    n += 1
print("exported", n)
