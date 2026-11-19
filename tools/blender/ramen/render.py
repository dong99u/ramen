"""Verification renders of the exported public/models/ramen.glb. Imports the GLB
into a fresh scene, so what is judged is what the game loads.

tools/blender/run.sh tools/blender/ramen/render.py [--dishes shoyu,miso] [--views eat,top,hero] [--samples 96]
    [--preview DIR] [--out DIR] [--bare] [--raw]

--bare hides the toppings so the noodle nest is judged alone. --raw renders the
food materials exactly as exported, without the game's per-material dressing.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
GLB = os.path.join(ROOT, "public", "models", "ramen.glb")
OUT = os.path.join(ROOT, "assets-src", "renders", "ramen")
DISHES = ["shoyu", "miso", "tantan", "tonkotsu", "kimchi"]


def option(name, default):
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if name in argv:
        return argv[argv.index(name) + 1]
    return default


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GLB)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = int(option("--samples", "96"))
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for device in prefs.devices:
            device.use = True
        scene.cycles.device = "GPU"
    except Exception as error:
        print("GPU unavailable, rendering on CPU:", error)
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 960
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 90
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Punchy"
    world = bpy.data.worlds.new("night")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.05, 0.055, 0.08, 1)
    bg.inputs[1].default_value = 0.35
    scene.world = world
    return scene


def light(name, kind, location, target, color, power, size):
    data = bpy.data.lights.new(name, kind)
    data.color = color
    data.energy = power
    if kind == "AREA":
        data.shape = "DISK"
        data.size = size
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    direction = Vector(target) - Vector(location)
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return obj


def counter():
    bpy.ops.mesh.primitive_plane_add(size=2.4, location=(0, 0, 0))
    plane = bpy.context.active_object
    mat = bpy.data.materials.new("counter_standin")
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = next(n for n in tree.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled")
    noise = tree.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3.0
    noise.inputs["Detail"].default_value = 8.0
    stretch = tree.nodes.new("ShaderNodeMapping")
    stretch.inputs["Scale"].default_value = (1.0, 18.0, 1.0)
    coord = tree.nodes.new("ShaderNodeTexCoord")
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.035, 0.016, 0.008, 1)
    ramp.color_ramp.elements[1].color = (0.12, 0.055, 0.025, 1)
    tree.links.new(coord.outputs["Object"], stretch.inputs["Vector"])
    tree.links.new(stretch.outputs["Vector"], noise.inputs["Vector"])
    tree.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    tree.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.22
    bsdf.inputs["Coat Weight"].default_value = 0.6
    bsdf.inputs["Coat Roughness"].default_value = 0.12
    plane.data.materials.append(mat)
    return plane


BROTH_LOOK = {
    "shoyu": dict(deep=0.3, light=0.72, oil=(1.25, 1.1, 0.7), plus=(0.03, 0.015, 0.0), eyes=(120.0, 330.0), cover=(0.5, 0.64)),
    "miso": dict(deep=0.45, light=0.86, oil=(1.2, 1.12, 0.8), plus=(0.03, 0.02, 0.0), eyes=(110.0, 300.0), cover=(0.5, 0.64)),
    "tantan": dict(deep=0.6, light=0.95, oil=(0.0, 0.0, 0.0), plus=(0.55, 0.075, 0.01), eyes=(90.0, 260.0), cover=(0.46, 0.6),
                   slick=(0.54, 0.62), tint=(1.0, 1.08, 1.3)),
    "tonkotsu": dict(deep=0.62, light=0.98, oil=(1.03, 1.0, 0.9), plus=(0.0, 0.0, 0.0), eyes=(100.0, 280.0), cover=(0.52, 0.66)),
    "kimchi": dict(deep=0.3, light=0.62, oil=(0.0, 0.0, 0.0), plus=(0.7, 0.1, 0.012), eyes=(80.0, 240.0), cover=(0.44, 0.58),
                   slick=(0.6, 0.7)),
}


def broth_standin(material):
    """A glossy soup with drifting colour and oil eyes that catch the lamps. The
    game swaps in its own animated shader; this only stands in for the renders."""
    look = BROTH_LOOK[material.name.split("_")[-1]]
    tree = material.node_tree
    bsdf = next(n for n in tree.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled")
    base = tuple(bsdf.inputs["Base Color"].default_value)
    coord = tree.nodes.new("ShaderNodeTexCoord")
    noise = tree.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 9.0
    noise.inputs["Detail"].default_value = 6.0
    tree.links.new(coord.outputs["Object"], noise.inputs["Vector"])
    deep = tree.nodes.new("ShaderNodeMix")
    deep.data_type = "RGBA"
    tint = look.get("tint", (1.0, 1.0, 1.0))
    deep.inputs[6].default_value = tuple(min(1.0, c * look["deep"] * k) for c, k in zip(base[:3], tint)) + (1,)
    deep.inputs[7].default_value = tuple(min(1.0, c * look["light"] * k) for c, k in zip(base[:3], tint)) + (1,)
    tree.links.new(noise.outputs["Fac"], deep.inputs[0])

    def eyes(scale, lo, hi):
        voro = tree.nodes.new("ShaderNodeTexVoronoi")
        voro.inputs["Scale"].default_value = scale
        voro.inputs["Randomness"].default_value = 1.0
        tree.links.new(coord.outputs["Object"], voro.inputs["Vector"])
        ramp = tree.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = lo
        ramp.color_ramp.elements[0].color = (1, 1, 1, 1)
        ramp.color_ramp.elements[1].position = hi
        ramp.color_ramp.elements[1].color = (0, 0, 0, 1)
        tree.links.new(voro.outputs["Distance"], ramp.inputs["Fac"])
        return ramp.outputs["Color"]

    big = eyes(look["eyes"][0], 0.26, 0.33)
    small = eyes(look["eyes"][1], 0.22, 0.3)
    both = tree.nodes.new("ShaderNodeMath")
    both.operation = "MAXIMUM"
    tree.links.new(big, both.inputs[0])
    tree.links.new(small, both.inputs[1])
    patch = tree.nodes.new("ShaderNodeTexNoise")
    patch.inputs["Scale"].default_value = 16.0
    tree.links.new(coord.outputs["Object"], patch.inputs["Vector"])
    thresh = tree.nodes.new("ShaderNodeValToRGB")
    thresh.color_ramp.elements[0].position = look["cover"][0]
    thresh.color_ramp.elements[1].position = look["cover"][1]
    tree.links.new(patch.outputs["Fac"], thresh.inputs["Fac"])
    gate = tree.nodes.new("ShaderNodeMath")
    gate.operation = "MULTIPLY"
    tree.links.new(both.outputs[0], gate.inputs[0])
    tree.links.new(thresh.outputs["Color"], gate.inputs[1])
    mask = gate.outputs[0]
    if "slick" in look:
        marble = tree.nodes.new("ShaderNodeTexNoise")
        marble.inputs["Scale"].default_value = 26.0
        marble.inputs["Detail"].default_value = 3.0
        marble.inputs["Distortion"].default_value = 2.2
        tree.links.new(coord.outputs["Object"], marble.inputs["Vector"])
        band = tree.nodes.new("ShaderNodeValToRGB")
        band.color_ramp.elements[0].position = look["slick"][0]
        band.color_ramp.elements[1].position = look["slick"][1]
        tree.links.new(marble.outputs["Fac"], band.inputs["Fac"])
        join = tree.nodes.new("ShaderNodeMath")
        join.operation = "MAXIMUM"
        tree.links.new(gate.outputs[0], join.inputs[0])
        tree.links.new(band.outputs["Color"], join.inputs[1])
        mask = join.outputs[0]
    oil = tree.nodes.new("ShaderNodeMix")
    oil.data_type = "RGBA"
    oil.inputs[7].default_value = tuple(min(1.0, c * look["light"] * k + add)
                                        for c, k, add in zip(base[:3], look["oil"], look["plus"])) + (1,)
    tree.links.new(mask, oil.inputs[0])
    tree.links.new(deep.outputs[2], oil.inputs[6])
    tree.links.new(oil.outputs[2], bsdf.inputs["Base Color"])
    bump = tree.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    bump.inputs["Distance"].default_value = 0.0004
    tree.links.new(mask, bump.inputs["Height"])
    tree.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.035
    bsdf.inputs["IOR"].default_value = 1.36
    bsdf.inputs["Coat Weight"].default_value = 1.0
    bsdf.inputs["Coat Roughness"].default_value = 0.015


def dress(material, rough, coat, sss=None):
    """What the game adds to food by material name. The roughness range and
    clearcoat are the high-quality values in src/materials/food.js; its wrap and
    through-light have no Cycles equal, so subsurface scattering stands in."""
    bsdf = next((n for n in material.node_tree.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled"), None)
    if bsdf is None:
        return
    value = bsdf.inputs["Roughness"].default_value
    bsdf.inputs["Roughness"].default_value = min(max(value, rough[0]), rough[1])
    bsdf.inputs["Coat Weight"].default_value = coat[0]
    bsdf.inputs["Coat Roughness"].default_value = coat[1]
    if sss:
        bsdf.inputs["Subsurface Weight"].default_value = sss[0]
        bsdf.inputs["Subsurface Radius"].default_value = sss[1]
        bsdf.inputs["Subsurface Scale"].default_value = sss[2]


MEAT = dict(rough=(0.36, 0.58), coat=(0.6, 0.18), sss=(0.2, (1.0, 0.6, 0.4), 0.003))
LEAF = dict(rough=(0.3, 0.5), coat=(0.5, 0.15), sss=(0.35, (0.6, 1.0, 0.4), 0.002))
CRISP = dict(rough=(0.26, 0.42), coat=(0.6, 0.12))
PICKLE = dict(rough=(0.25, 0.45), coat=(0.7, 0.12))
WEED = dict(rough=(0.5, 0.78), coat=(0.2, 0.35))
DRESS = {
    "M_noodle": dict(rough=(0.3, 0.42), coat=(0.75, 0.14), sss=(0.4, (1.0, 0.75, 0.4), 0.003)),
    "M_food_chashu": MEAT,
    "M_food_pork": MEAT,
    "M_food_mince": dict(MEAT, sss=None),
    "M_food_yolk": dict(rough=(0.12, 0.24), coat=(1.0, 0.06), sss=(0.6, (1.0, 0.6, 0.15), 0.006)),
    "M_food_ajitama": dict(rough=(0.28, 0.48), coat=(0.5, 0.12), sss=(0.35, (1.0, 0.8, 0.5), 0.005)),
    "M_food_nori": WEED,
    "M_food_gim": WEED,
    "M_food_scallion": LEAF,
    "M_food_bokchoy": dict(LEAF, sss=(0.3, (0.6, 1.0, 0.4), 0.003)),
    "M_food_butter": dict(rough=(0.2, 0.34), coat=(0.6, 0.1), sss=(0.7, (1.0, 0.85, 0.4), 0.006)),
    "M_food_corn": dict(CRISP, sss=(0.45, (1.0, 0.8, 0.3), 0.003)),
    "M_food_peanut": CRISP,
    "M_food_menma": dict(CRISP, sss=(0.25, (1.0, 0.7, 0.4), 0.003)),
    "M_food_sprouts": dict(CRISP, sss=(0.5, (1.0, 0.9, 0.7), 0.002)),
    "M_food_kimchi": dict(PICKLE, sss=(0.3, (1.0, 0.35, 0.2), 0.004)),
    "M_food_benishoga": dict(PICKLE, sss=(0.4, (1.0, 0.3, 0.3), 0.002)),
    "M_food_chilithread": PICKLE,
    "M_food_kikurage": dict(rough=(0.2, 0.35), coat=(0.8, 0.1)),
    "M_food_naruto": dict(rough=(0.4, 0.55), coat=(0.35, 0.2), sss=(0.4, (1.0, 0.8, 0.75), 0.004)),
}


def camera(name, location, target, lens, fstop=None):
    data = bpy.data.cameras.new(name)
    data.lens = lens
    data.sensor_width = 36
    data.clip_start = 0.01
    data.clip_end = 20
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    direction = Vector(target) - Vector(location)
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    if fstop:
        data.dof.use_dof = True
        data.dof.focus_distance = direction.length
        data.dof.aperture_fstop = fstop
    return obj


def descendants(obj):
    out = [obj]
    for child in obj.children:
        out += descendants(child)
    return out


def show_only(roots):
    keep = set()
    for root in roots:
        keep.update(descendants(root))
    for obj in bpy.context.scene.objects:
        if obj.type in ("MESH", "EMPTY") and obj.name != "Plane":
            obj.hide_render = obj not in keep


def save_preview(path, target, width):
    image = bpy.data.images.load(path)
    w, h = image.size
    image.scale(width, int(h * width / w))
    image.file_format = "JPEG"
    image.save(filepath=target, quality=72)
    bpy.data.images.remove(image)


def main():
    scene = setup()
    os.makedirs(OUT, exist_ok=True)
    preview = option("--preview", "")
    if preview:
        os.makedirs(preview, exist_ok=True)
    dishes = option("--dishes", ",".join(DISHES + ["utensils"])).split(",")
    views = option("--views", "eat,top,hero").split(",")
    counter()
    light("lantern_key", "AREA", (-0.34, 0.46, 0.44), (0, 0, 0.07), (1.0, 0.68, 0.38), 5.0, 0.2)
    light("bulb", "AREA", (0.16, 0.30, 0.58), (0, 0, 0.07), (1.0, 0.86, 0.66), 3.6, 0.05)
    light("bulb_far", "AREA", (-0.55, -0.10, 0.60), (0, 0, 0.07), (1.0, 0.84, 0.62), 1.6, 0.05)
    light("lantern_right", "AREA", (0.60, 0.36, 0.30), (0, 0, 0.07), (1.0, 0.6, 0.34), 1.5, 0.3)
    light("counter_lamp", "AREA", (0.04, -0.46, 0.62), (0, 0, 0.07), (1.0, 0.82, 0.58), 4.4, 0.4)
    light("night_fill", "AREA", (0.10, -0.80, 0.34), (0, 0, 0.07), (0.6, 0.72, 1.0), 0.7, 0.9)
    raw = "--raw" in sys.argv
    for material in bpy.data.materials:
        if material.name.startswith("M_broth_"):
            broth_standin(material)
        elif material.name in DRESS and not raw:
            dress(material, **DRESS[material.name])
    bare = "--bare" in sys.argv

    written = []
    for dish in dishes:
        if dish == "utensils":
            continue
        root = bpy.data.objects.get(f"dish_{dish}")
        if root is None:
            raise SystemExit(f"ramen.glb has no node dish_{dish}")
        root.location = (0, 0, 0)
        show_only([root])
        if bare:
            for child in root.children:
                if child.name.startswith("top_"):
                    child.hide_render = True
        surface = float(root.get("surface", 0.076))
        target = Vector((0, 0, surface))
        down = math.radians(40)
        rigs = {
            "eat": camera("eat", target + Vector((0, -math.cos(down), math.sin(down))) * 0.35, target, 46),
            "top": camera("top", target + Vector((0, -0.002, 0.44)), target, 50),
            "hero": camera(
                "hero",
                target + Vector((math.sin(math.radians(-28)) * math.cos(math.radians(17)),
                                 -math.cos(math.radians(-28)) * math.cos(math.radians(17)),
                                 math.sin(math.radians(17)))) * 0.44,
                target + Vector((0, 0, -0.012)),
                70,
                fstop=5.6,
            ),
        }
        for view in views:
            scene.camera = rigs[view]
            path = os.path.join(option("--out", OUT), f"{dish}_{view}.jpg")
            scene.render.filepath = path
            bpy.ops.render.render(write_still=True)
            written.append(path)
            if preview:
                save_preview(path, os.path.join(preview, f"{dish}_{view}.jpg"), 1000 if view == "eat" else 800)
        root.location = (10, 10, 0)

    if "utensils" in dishes:
        from mathutils import Euler

        sticks = bpy.data.objects["chopsticks"]
        spoon = bpy.data.objects["renge"]
        clump = bpy.data.objects["noodle_clump"]
        show_only([sticks, spoon, clump])
        for obj in (sticks, spoon, clump):
            obj.rotation_mode = "XYZ"

        def shot(name, location, target, lens, fstop=None):
            scene.camera = camera(name, Vector(location), Vector(target), lens, fstop)
            path = os.path.join(option("--out", OUT), f"{name}.jpg")
            scene.render.filepath = path
            bpy.ops.render.render(write_still=True)
            written.append(path)
            if preview:
                save_preview(path, os.path.join(preview, f"{name}.jpg"), 1000)

        tilt = Euler((math.radians(-32), 0, math.radians(24)), "XYZ")
        sticks.rotation_euler = tilt
        sticks.location = (0.03, -0.09, 0.2)
        tip = Vector(sticks.location) + tilt.to_matrix() @ Vector((0, 0.146, 0))
        clump.location = tip
        clump.rotation_euler = (0, 0, math.radians(24))
        spoon.location = (10, 10, 0)
        shot("clump", tip + Vector((-0.03, -0.21, 0.06)), tip + Vector((0, 0, -0.008)), 60, fstop=8)
        shot("clump_side", tip + Vector((0.19, -0.08, 0.03)), tip + Vector((0, 0, -0.008)), 60, fstop=8)

        sticks.rotation_euler = (0, 0, math.radians(-78))
        sticks.location = (-0.03, -0.045, 0.006)
        spoon.location = (0.0, 0.04, 0.0405)
        spoon.rotation_euler = (0, 0, math.radians(-70))
        clump.location = (10, 10, 0)
        shot("utensils", (0.0, -0.3, 0.26), (0.0, 0.0, 0.01), 50)
    for path in written:
        print("RENDER", path)


if __name__ == "__main__":
    main()
