"""Renders the exported alley.glb in a fresh scene, lit only by its own light_ empties and a dim
blue ambient. Usage: tools/blender/run.sh tools/blender/alley/verify.py [-- views or groups (main walk side stool)] [--small]"""
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
GLB = os.path.join(ROOT, "public", "models", "alley.glb")
OUT = os.path.join(ROOT, "assets-src", "renders", "alley")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
GAIN = 2.6 * 4 * math.pi

FOLLOW = 20


def follow(x, z, back=False):
    """The client's follow camera: 3.5 m behind a guest at (x, z), pitched down 0.2 rad, 54 degree fov."""
    s = -1 if back else 1
    return ((x, 1.42 + math.sin(0.2) * 3.5, z + s * math.cos(0.2) * 3.5), (x, 1.5, z), FOLLOW)


VIEWS = {
    "01_spawn": ((0.3, 1.6, 22.6), (0.0, 1.5, 6.0), 26),
    "02_mid_alley": ((-0.2, 1.6, 14.2), (0.0, 1.4, 0.0), 26),
    "03_pocket_entrance": ((0.0, 1.6, 6.2), (0.0, 1.5, -3.0), 20),
    "04_back_from_cart": ((0.0, 1.5, 0.9), (0.0, 2.0, 22.0), 24),
    "06_left_facades": ((2.0, 1.6, 15.2), (-3.0, 1.9, 11.6), 22),
    "07_right_facades": ((-2.0, 1.6, 9.6), (3.0, 1.8, 13.4), 22),
    "08_pocket_left": ((2.6, 1.6, 3.6), (-5.0, 1.8, -0.6), 20),
    "09_pocket_right": ((-2.6, 1.6, 3.6), (5.0, 1.8, -0.4), 20),
    "10_third_person": ((0.6, 2.4, 25.0), (0.0, 1.0, 16.0), 30),
    "11_look_up": ((0.0, 1.6, 11.0), (0.0, 6.5, 2.0), 20),
    "12_spawn_sides": ((1.6, 1.6, 20.2), (-3.0, 1.9, 23.5), 20),
    "13_far_end": ((0.0, 1.6, 21.0), (0.0, 1.9, 29.4), 26),
    "14_ground": ((0.4, 1.6, 12.0), (-0.6, 0.0, 9.0), 26),
    "15_tavern": ((1.2, 1.6, 9.6), (-3.0, 1.5, 7.2), 24),
    "16_salon_cafe": ((1.4, 1.6, 23.6), (-3.0, 1.4, 20.6), 22),
    "17_workshop": ((-1.6, 1.6, 20.4), (3.1, 1.2, 17.6), 22),
    "18_hardware": ((-1.4, 1.6, 9.6), (3.0, 1.3, 6.6), 22),
    "19_arch": ((0.0, 1.6, 9.0), (0.0, 3.2, 4.3), 22),
    "20_gutter": ((-1.2, 1.5, 21.0), (-2.5, 0.0, 17.6), 28),
    "21_villa": ((-1.2, 1.6, 22.0), (3.0, 1.2, 24.2), 22),
    "22_pocket_back": ((0.0, 1.6, 3.4), (-4.4, 0.8, -1.4), 24),
    "23_gutter_left": ((-1.2, 1.3, 10.6), (-2.7, 0.0, 7.4), 26),
    "24_mouth_ground": ((0.6, 1.6, 7.4), (0.0, 0.0, 4.4), 24),
    "25_lane": ((-2.0, 1.6, 27.9), (9.0, 1.5, 27.9), 20),
    "26_lane_back": ((9.4, 1.6, 28.3), (-2.0, 1.5, 27.6), 20),
    "27_passage": ((8.8, 1.6, 27.0), (8.8, 1.6, 35.0), 20),
    "28_from_park": ((8.8, 1.6, 38.0), (8.8, 1.8, 29.0), 20),
}
for i, z in enumerate((22.3, 19.5, 16.5, 13.5, 10.5, 7.5, 4.6)):
    VIEWS["walk_%d_z%04.1f" % (i, z)] = follow((-0.6, 0.0, 0.6)[i % 3], z)
for i, z in enumerate((6.0, 13.0, 20.0)):
    VIEWS["back_%d_z%04.1f" % (i, z)] = follow(0.0, z, back=True)
for i, z in enumerate((24.0, 18.5, 15.7, 12.0, 8.0)):
    VIEWS["side_%d_left_z%04.1f" % (i, z)] = ((0.8, 1.6, z), (-4.0, 1.7, z - 0.2), 20)
    VIEWS["side_%d_right_z%04.1f" % (i, z)] = ((-0.8, 1.6, z), (4.0, 1.7, z - 0.2), 20)
for i, x in enumerate((-1.75, -1.05, -0.35, 0.35, 1.05, 1.75)):
    VIEWS["stool_%d_out" % i] = ((x, 1.5, 1.15), (x * 0.4, 1.7, 12.0), 20)
    yaw = (-1.2, -0.6, 0.0, 0.0, 0.6, 1.2)[i]
    VIEWS["stool_%d_seated" % i] = ((x, 1.45, 1.1), (x + math.sin(yaw) * 5, 1.2, 1.1 - math.cos(yaw) * 5), 18)
VIEWS["stool_out_left"] = ((-1.75, 1.5, 1.15), (-4.5, 1.8, 6.0), 20)
VIEWS["stool_out_right"] = ((1.75, 1.5, 1.15), (4.5, 1.8, 6.0), 20)
VIEWS["pocket_up_left"] = ((2.0, 1.6, 0.5), (-5.0, 5.0, 2.5), 18)
VIEWS["pocket_up_right"] = ((-2.0, 1.6, 0.5), (5.0, 5.0, 2.5), 18)
VIEWS["pocket_up_back"] = ((0.0, 1.6, 3.5), (0.0, 6.0, -3.4), 18)
GROUPS = {
    "main": [k for k in VIEWS if k[:2].isdigit()],
    "walk": [k for k in VIEWS if k.startswith(("walk_", "back_"))],
    "side": [k for k in VIEWS if k.startswith("side_")],
    "stool": [k for k in VIEWS if k.startswith(("stool_", "pocket_up"))],
}


def blender(p):
    return Vector((p[0], -p[2], p[1]))


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GLB)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = (960, 540) if "--small" in ARGS else (1280, 720)
    scene.eevee.taa_render_samples = 12 if "--small" in ARGS else 24
    scene.eevee.use_raytracing = True
    scene.view_settings.view_transform = "AgX"
    world = bpy.data.worlds.new("ambient")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.045, 0.06, 0.14, 1)
    bg.inputs[1].default_value = 0.22
    scene.world = world
    for mat in bpy.data.materials:
        if mat.name.startswith("M_puddle"):
            mat.surface_render_method = "DITHERED"
        if not mat.name.startswith(("M_cloth", "M_plant", "M_paper_lantern")):
            mat.use_backface_culling = True
    count = 0
    for ob in list(bpy.data.objects):
        if ob.name.startswith("col_"):
            ob.hide_render = True
        if ob.name.startswith("light_"):
            data = bpy.data.lights.new(ob.name, "POINT")
            data.color = tuple(ob["color"])
            data.energy = float(ob["intensity"]) * GAIN
            data.shadow_soft_size = 0.06
            data.use_custom_distance = True
            data.cutoff_distance = float(ob["range"]) * 1.3
            lamp = bpy.data.objects.new("L_" + ob.name, data)
            lamp.matrix_world = ob.matrix_world
            scene.collection.objects.link(lamp)
            count += 1
    print("lights from empties:", count, flush=True)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.clip_start = 0.05
    cam.data.clip_end = 300
    return scene, cam, world


def aim(cam, pos, target):
    cam.location = blender(pos)
    cam.rotation_euler = (blender(target) - blender(pos)).to_track_quat("-Z", "Y").to_euler()


def main():
    os.makedirs(OUT, exist_ok=True)
    scene, cam, world = setup()
    wanted = [a for a in ARGS if not a.startswith("--")]
    names = []
    for item in wanted:
        names.extend(GROUPS.get(item, [item]))
    names = names or list(VIEWS) + ["05_plan_colliders"]
    for name in names:
        if name not in VIEWS:
            continue
        pos, target, lens = VIEWS[name]
        cam.data.type = "PERSP"
        cam.data.lens = lens
        aim(cam, pos, target)
        scene.render.filepath = os.path.join(OUT, name + ".png")
        bpy.ops.render.render(write_still=True)
        print("rendered", name, flush=True)
    if "05_plan_colliders" in names:
        red = bpy.data.materials.new("col_show")
        red.use_nodes = True
        bsdf = next(n for n in red.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Base Color"].default_value = (1, 0.05, 0.05, 1)
        bsdf.inputs["Emission Color"].default_value = (1, 0.05, 0.05, 1)
        bsdf.inputs["Emission Strength"].default_value = 2.0
        bsdf.inputs["Alpha"].default_value = 0.55
        red.surface_render_method = "BLENDED"
        for ob in bpy.data.objects:
            if ob.name.startswith("col_"):
                ob.hide_render = False
                ob.data.materials.clear()
                ob.data.materials.append(red)
            if ob.name.startswith("spawn_"):
                mesh = bpy.data.meshes.new("s")
                mesh.from_pydata([(-0.2, -0.2, 0.03), (0.2, -0.2, 0.03), (0, 0.35, 0.03)], [], [(0, 1, 2)])
                mark = bpy.data.objects.new("mark_" + ob.name, mesh)
                green = bpy.data.materials.new("g")
                green.use_nodes = True
                gb = next(n for n in green.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
                gb.inputs["Emission Color"].default_value = (0.1, 1, 0.2, 1)
                gb.inputs["Emission Strength"].default_value = 3.0
                mesh.materials.append(green)
                mark.matrix_world = ob.matrix_world
                scene.collection.objects.link(mark)
        world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
        world.node_tree.nodes["Background"].inputs[1].default_value = 1.4
        scene.view_settings.view_transform = "Standard"
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = 34
        cam.location = blender((0.0, 40.0, 12.0))
        cam.rotation_euler = (0, 0, math.pi / 2)
        cam.data.clip_start = 40 - 3.2
        scene.render.resolution_x, scene.render.resolution_y = 1600, 620
        scene.render.filepath = os.path.join(OUT, "05_plan_colliders.png")
        bpy.ops.render.render(write_still=True)
        print("rendered plan", flush=True)


main()
