"""Renders the exported yatai.glb in a fresh scene, lit only by its own light_ empties and a dim
blue ambient. Usage: tools/blender/run.sh tools/blender/yatai/verify.py [view names...]

The ground plane and the sample bowl are render aids that live only in this scene.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
GLB = os.path.join(ROOT, "public", "models", "yatai.glb")
RAMEN = os.path.join(ROOT, "public", "models", "ramen.glb")
OUT = os.path.join(ROOT, "assets-src", "renders", "yatai")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
GAIN = 2.6 * 4 * math.pi

VIEWS = {
    "01_approach_6m": ((0.5, 1.6, 8.0), (0.0, 1.25, 0.4), 30),
    "02_through_noren": ((0.0, 1.5, 3.1), (0.0, 1.2, -1.2), 20),
    "03_seat_0": ((-1.75, 1.15, 1.02), (-0.9, 1.1, -1.6), 18),
    "04_seat_2": ((-0.35, 1.15, 1.02), (-0.2, 1.1, -1.6), 18),
    "05_seat_5": ((1.75, 1.15, 1.02), (0.9, 1.1, -1.6), 18),
    "06_owner_side": ((0.3, 1.6, -0.25), (-1.0, 0.85, -1.35), 20),
    "07_owner_to_guests": ((0.0, 1.6, -0.75), (0.0, 0.9, 1.6), 18),
    "08_counter_closeup": ((-0.2, 1.24, 0.98), (-0.38, 0.99, 0.46), 32),
    "09_three_quarter": ((5.4, 2.0, 5.6), (0.2, 1.1, 0.0), 30),
    "10_kitchen_right": ((1.6, 1.55, -0.15), (1.5, 0.95, -1.5), 20),
    "11_plaques": ((-0.35, 1.15, 1.02), (0.0, 1.62, -1.65), 40),
    "12_drawbar_side": ((-6.2, 1.7, 2.6), (-1.0, 1.0, -0.4), 30),
    "13_wheel": ((3.6, 0.9, 2.4), (2.1, 0.5, 0.5), 35),
    "14_seat_look_left": ((1.05, 1.15, 1.02), (-2.0, 1.0, 0.0), 18),
    "15_mascot": ((1.78, 1.16, 0.98), (2.2, 1.03, 0.38), 35),
    "16_entry_left": ((-3.7, 1.5, 4.4), (-2.3, 1.1, 1.0), 28),
    "17_right_side": ((5.6, 1.5, 0.6), (2.5, 0.9, -0.3), 28),
    "18_back": ((2.6, 1.7, -5.2), (0.0, 1.0, -1.7), 24),
    "19_shelf": ((0.75, 1.5, -0.55), (0.75, 1.36, -1.6), 22),
    "22_tv": ((0.7, 1.3, 0.2), (1.55, 1.3, -1.45), 30),
}
MARK = {
    "seat_": (0.2, 0.9, 1.0), "bowl_": (1.0, 0.9, 0.1), "owner_": (0.2, 1.0, 0.3), "pot_steam": (1.0, 1.0, 1.0),
    "kettle_steam": (1.0, 1.0, 1.0), "entry": (1.0, 0.3, 1.0), "drip_": (0.2, 0.4, 1.0), "light_": (1.0, 0.55, 0.1),
}


def blender(p):
    return Vector((p[0], -p[2], p[1]))


def flat(name, color, strength=2.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Emission Color"].default_value = (*color, 1)
    bsdf.inputs["Emission Strength"].default_value = strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "BLENDED"
    return mat


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GLB)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.eevee.taa_render_samples = 32
    scene.eevee.use_raytracing = True
    scene.eevee.shadow_pool_size = "1024"
    scene.view_settings.view_transform = "AgX"
    world = bpy.data.worlds.new("ambient")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.045, 0.06, 0.14, 1)
    bg.inputs[1].default_value = 0.22
    scene.world = world
    for mat in bpy.data.materials:
        if mat.name.startswith("M_cloth_noren") and mat.use_nodes:
            nt = mat.node_tree
            bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
            image = next((n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image and "noren_bc" in n.image.name), None)
            if image is not None:
                nt.links.new(image.outputs["Color"], bsdf.inputs["Base Color"])
    count = 0
    for ob in list(bpy.data.objects):
        if ob.name.startswith("col_"):
            ob.hide_render = True
        if ob.name.startswith("lantern_"):
            ob.visible_shadow = False
        if ob.name.startswith("light_"):
            data = bpy.data.lights.new(ob.name, "POINT")
            data.color = tuple(ob["color"])
            data.energy = float(ob["intensity"]) * GAIN
            data.shadow_soft_size = 0.05
            data.use_custom_distance = True
            data.cutoff_distance = float(ob["range"]) * 1.3
            lamp = bpy.data.objects.new("L_" + ob.name, data)
            lamp.matrix_world = ob.matrix_world
            scene.collection.objects.link(lamp)
            count += 1
    print("lights from empties:", count, flush=True)
    me = bpy.data.meshes.new("aid_ground")
    me.from_pydata([(-14, -14, 0), (14, -14, 0), (14, 14, 0), (-14, 14, 0)], [], [(0, 1, 2, 3)])
    wet = bpy.data.materials.new("aid_wet")
    wet.use_nodes = True
    bsdf = next(n for n in wet.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (0.05, 0.05, 0.06, 1)
    bsdf.inputs["Roughness"].default_value = 0.22
    me.materials.append(wet)
    ground = bpy.data.objects.new("aid_ground", me)
    scene.collection.objects.link(ground)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.clip_start = 0.03
    cam.data.clip_end = 300
    return scene, cam, world, ground


def sample_bowl(scene):
    if not os.path.exists(RAMEN) or "bowl_2" not in bpy.data.objects:
        return
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=RAMEN)
    new = [o for o in bpy.data.objects if o not in before]
    dish = next((o for o in new if o.name.startswith("dish_shoyu")), None)
    keep = set()
    if dish is not None:
        keep.add(dish)
        keep.update(dish.children_recursive)
        dish.parent = None
        dish.matrix_world = bpy.data.objects["bowl_2"].matrix_world.copy()
    for o in new:
        if o not in keep:
            bpy.data.objects.remove(o)


def aim(cam, pos, target):
    cam.location = blender(pos)
    cam.rotation_euler = (blender(target) - blender(pos)).to_track_quat("-Z", "Y").to_euler()


def label(scene, text, pos, size, mat, rot):
    curve = bpy.data.curves.new("t", "FONT")
    curve.body = text
    curve.size = size
    curve.align_x = "CENTER"
    ob = bpy.data.objects.new("lbl_" + text, curve)
    ob.location = pos
    ob.rotation_euler = rot
    ob.data.materials.append(mat)
    scene.collection.objects.link(ob)
    return ob


def markers(scene):
    made = []
    mats = {key: flat("mk_" + key, color, 3.0) for key, color in MARK.items()}
    ink = flat("mk_ink", (0.02, 0.02, 0.02), 0.0)
    red = flat("mk_col", (1.0, 0.05, 0.05), 2.0, 0.42)
    bpy.ops.mesh.primitive_ico_sphere_add(radius=1.0, subdivisions=2)
    ball = bpy.context.active_object.data
    bpy.data.objects.remove(bpy.context.active_object)
    for ob in list(bpy.data.objects):
        if ob.name.startswith("col_"):
            ob.hide_render = False
            ob.data.materials.clear()
            ob.data.materials.append(red)
            continue
        if ob.type != "EMPTY":
            continue
        key = next((k for k in MARK if ob.name.startswith(k)), None)
        if key is None:
            continue
        mark = bpy.data.objects.new("mark_" + ob.name, ball.copy())
        mark.data.materials.append(mats[key])
        mark.matrix_world = ob.matrix_world.copy()
        r = 0.03 if key == "drip_" else 0.05
        mark.scale = (r, r, r)
        scene.collection.objects.link(mark)
        made.append((ob, key, mark))
    return made, ink


def main():
    os.makedirs(OUT, exist_ok=True)
    scene, cam, world, ground = setup()
    sample_bowl(scene)
    names = [a for a in ARGS if not a.startswith("--")] or list(VIEWS) + ["20_plan", "21_front_elevation"]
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
    ortho = [n for n in names if n in ("20_plan", "21_front_elevation")]
    if not ortho:
        return
    made, ink = markers(scene)
    world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.2
    scene.view_settings.view_transform = "Standard"
    ground.hide_render = True
    cam.data.type = "ORTHO"
    if "20_plan" in ortho:
        labels = []
        for ob, key, mark in made:
            if key in ("drip_",):
                continue
            p = ob.matrix_world.translation
            labels.append(label(scene, ob.name, (p.x, p.y - 0.13, 1.84), 0.07, ink, (0, 0, 0)))
        cam.data.ortho_scale = 8.4
        cam.location = blender((-0.4, 40.0, 0.4))
        cam.rotation_euler = (0, 0, 0)
        cam.data.clip_start = 40 - 1.85
        scene.render.resolution_x, scene.render.resolution_y = 1800, 1100
        scene.render.filepath = os.path.join(OUT, "20_plan.png")
        bpy.ops.render.render(write_still=True)
        print("rendered plan", flush=True)
        for ob in labels:
            bpy.data.objects.remove(ob)
    if "21_front_elevation" in ortho:
        for ob, key, mark in made:
            if key in ("drip_", "light_"):
                continue
            p = ob.matrix_world.translation
            if key in ("seat_", "bowl_", "owner_", "entry", "pot_steam", "kettle_steam"):
                label(scene, ob.name, (p.x, -3.2, p.z + 0.07), 0.06, ink, (math.pi / 2, 0, 0))
        cam.data.ortho_scale = 8.4
        cam.location = blender((-0.4, 1.45, 40.0))
        cam.rotation_euler = (math.pi / 2, 0, 0)
        cam.data.clip_start = 1.0
        scene.render.resolution_x, scene.render.resolution_y = 1800, 760
        scene.render.filepath = os.path.join(OUT, "21_front_elevation.png")
        bpy.ops.render.render(write_still=True)
        print("rendered elevation", flush=True)


main()
