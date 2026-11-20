"""Render stage used to look at characters: cart-like light, furniture proxies, contact sheets."""

import math
import os

import bpy
import numpy as np
from mathutils import Vector

SEAT_TOP = 0.68
BENCH_TOP = 0.42
HEAD_RADIUS = 0.11
COUNTER_TOP = 0.98
COUNTER_EDGE = 0.40
BOWL_AHEAD = 0.65
BOWL_RIM = 0.092
OWNER_COUNTER_EDGE = 0.55
OWNER_BOWL_AHEAD = 0.80
COUNTER_UNDER = 0.908
COUNTER_OVERHANG = 0.282
RUNG_FRONT = 0.20
BOWL_RADIUS = 0.109
STOVE_TOP = 0.80
STOVE_EDGE = 0.42
STOCK_POT = (0.0, 0.765)
STOCK_RIM = 1.258
NOODLE_POT = (-0.60, 0.44)
NOODLE_RIM = 1.138


def reset(resolution=(420, 560), samples=24):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = samples
    scene.render.resolution_x, scene.render.resolution_y = resolution
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    world = bpy.data.worlds.new("StageWorld")
    world.use_nodes = True
    background = world.node_tree.nodes["Background"]
    background.inputs[0].default_value = (0.11, 0.115, 0.15, 1)
    background.inputs[1].default_value = 1.0
    scene.world = world
    return scene


def material(name, colour, roughness=0.7):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*colour, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def box(name, lo, hi, mat):
    bpy.ops.mesh.primitive_cube_add(size=1)
    obj = bpy.context.object
    obj.name = name
    obj.scale = [hi[i] - lo[i] for i in range(3)]
    obj.location = [(hi[i] + lo[i]) / 2 for i in range(3)]
    obj.data.materials.append(mat)
    return obj


def cylinder(name, radius, z0, z1, centre, mat):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=z1 - z0, vertices=32)
    obj = bpy.context.object
    obj.name = name
    obj.location = (centre[0], centre[1], (z0 + z1) / 2)
    obj.data.materials.append(mat)
    return obj


def ground():
    return box("ground", (-4, -4, -0.02), (4, 4, 0), material("P_ground", (0.16, 0.16, 0.18), 0.5))


def rod(name, start, end, radius, mat):
    start, end = Vector(start), Vector(end)
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=(end - start).length, vertices=10)
    obj = bpy.context.object
    obj.name = name
    obj.location = (start + end) / 2
    obj.rotation_euler = (end - start).to_track_quat("Z", "Y").to_euler()
    obj.data.materials.append(mat)
    return obj


def bowl(name, centre, z=COUNTER_TOP):
    bpy.ops.mesh.primitive_cone_add(radius1=0.05, radius2=BOWL_RADIUS, depth=BOWL_RIM, vertices=32)
    obj = bpy.context.object
    obj.name = name
    obj.location = (centre[0], centre[1], z + BOWL_RIM / 2)
    obj.data.materials.append(material("P_bowl_" + name, (0.85, 0.83, 0.78), 0.3))
    return obj


def guest_furniture():
    """The yatai as a seated guest meets it (the character faces -Y): a four-legged stool with rungs,
    the counter slab overhanging the cart front by 0.28 m, and a bowl."""
    wood = material("P_wood", (0.30, 0.19, 0.11), 0.5)
    dark = material("P_dark", (0.12, 0.08, 0.06), 0.6)
    items = [
        cylinder("stool_seat", 0.168, SEAT_TOP - 0.042, SEAT_TOP, (0, 0), dark),
        box("counter", (-0.42, -(COUNTER_EDGE + 0.5), COUNTER_UNDER), (0.42, -COUNTER_EDGE, COUNTER_TOP), wood),
        box("cart_front", (-0.42, -(COUNTER_EDGE + 0.5), 0), (0.42, -(COUNTER_EDGE + COUNTER_OVERHANG), COUNTER_UNDER), dark),
        bowl("bowl", (0, -BOWL_AHEAD)),
    ]
    for sx in (-1, 1):
        for sy in (-1, 1):
            items.append(rod("stool_leg", (sx * 0.158, sy * 0.158, 0), (sx * 0.092, sy * 0.092, SEAT_TOP - 0.04), 0.02, dark))
    for sy in (-1, 1):
        items.append(rod("stool_rung", (-0.137, sy * 0.137, RUNG_FRONT), (0.137, sy * 0.137, RUNG_FRONT), 0.014, dark))
    for sx in (-1, 1):
        items.append(rod("stool_rung", (sx * 0.128, -0.128, 0.29), (sx * 0.128, 0.128, 0.29), 0.014, dark))
    return items


def bench_furniture():
    """The pocket park's bench under a guest sat at its middle: a 0.42 m seat, 0.4 m deep, no back."""
    wood = material("P_wood", (0.30, 0.19, 0.11), 0.5)
    dark = material("P_dark", (0.12, 0.08, 0.06), 0.6)
    items = [box("bench_seat", (-0.75, -0.2, BENCH_TOP - 0.035), (0.75, 0.2, BENCH_TOP), wood)]
    for sx in (-1, 1):
        for y in (-0.16, 0.11):
            items.append(box("bench_leg", (sx * 0.65 - 0.025, y, 0), (sx * 0.65 + 0.025, y + 0.05, BENCH_TOP - 0.035), dark))
    return items


def head_proxy(name, crown):
    """A ball for a head whose top is at `crown`, given like the clip tables give points: (left, up, ahead)."""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=HEAD_RADIUS, segments=24, ring_count=12)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(material("P_head", (0.75, 0.6, 0.5), 0.6))
    move_head(obj, crown)
    return obj


def move_head(obj, crown):
    obj.location = (crown[0], -crown[2], crown[1] - HEAD_RADIUS)


def owner_furniture(stove=True):
    """The counter as the owner meets it from his lane: solid cart below, the guest's bowl spot beyond."""
    wood = material("P_wood", (0.30, 0.19, 0.11), 0.5)
    dark = material("P_dark", (0.12, 0.08, 0.06), 0.6)
    spot = material("P_spot", (0.85, 0.83, 0.78), 0.3)
    return [
        box("counter", (-0.7, -(OWNER_COUNTER_EDGE + 0.5), COUNTER_UNDER), (0.7, -OWNER_COUNTER_EDGE, COUNTER_TOP), wood),
        box("cart_front", (-0.7, -(OWNER_COUNTER_EDGE + 0.22), 0), (0.7, -OWNER_COUNTER_EDGE - 0.012, COUNTER_UNDER), dark),
        cylinder("bowl_spot", 0.11, COUNTER_TOP, COUNTER_TOP + 0.003, (0, -OWNER_BOWL_AHEAD), spot),
    ]


def stove_furniture():
    """The stove as the owner meets it at the cook spot, facing the stock pot; the noodle pot is to his right."""
    dark = material("P_dark2", (0.12, 0.08, 0.06), 0.6)
    steel = material("P_steel", (0.55, 0.56, 0.58), 0.35)
    return [
        box("stove", (-1.0, -1.05, 0.3), (0.6, -STOVE_EDGE, STOVE_TOP), dark),
        cylinder("pot_stock", 0.215, 0.838, STOCK_RIM, (STOCK_POT[0], -STOCK_POT[1]), steel),
        cylinder("pot_noodle", 0.225, 0.838, NOODLE_RIM, (NOODLE_POT[0], -NOODLE_POT[1]), steel),
    ]


def lights():
    made = []

    def area(name, location, energy, colour, size, target=(0, 0, 1.0)):
        data = bpy.data.lights.new(name, "AREA")
        data.energy = energy
        data.color = colour
        data.size = size
        obj = bpy.data.objects.new(name, data)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = location
        direction = Vector(target) - Vector(location)
        obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        made.append(obj)

    area("key_warm", (-1.3, -1.9, 2.3), 300, (1.0, 0.74, 0.46), 1.2)
    area("fill", (1.8, -2.2, 1.2), 110, (0.9, 0.88, 1.0), 2.0)
    area("rim_cool", (1.5, 2.2, 2.2), 380, (0.45, 0.62, 1.0), 1.0)
    return made


def make_camera():
    data = bpy.data.cameras.new("StageCam")
    data.lens = 60
    obj = bpy.data.objects.new("StageCam", data)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.scene.camera = obj
    return obj


def aim(camera, azimuth, elevation, distance, target, lens=60):
    """Azimuth 0 looks at the character's front, positive turns toward its left side."""
    target = Vector(target)
    a, e = math.radians(azimuth), math.radians(elevation)
    offset = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * distance
    camera.location = target + offset
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.lens = lens


def render(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def read_pixels(path):
    image = bpy.data.images.load(path)
    w, h = image.size
    data = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    return data.reshape(h, w, 4)


def sheet(paths, columns, out, gap=4):
    tiles = [read_pixels(p) for p in paths]
    h, w, _ = tiles[0].shape
    rows = math.ceil(len(tiles) / columns)
    canvas = np.zeros((rows * h + (rows - 1) * gap, columns * w + (columns - 1) * gap, 4), dtype=np.float32)
    canvas[..., 3] = 1
    canvas[..., :3] = 0.03
    for i, tile in enumerate(tiles):
        row, col = divmod(i, columns)
        y = (rows - 1 - row) * (h + gap)
        x = col * (w + gap)
        canvas[y:y + h, x:x + w] = tile
    image = bpy.data.images.new("sheet", canvas.shape[1], canvas.shape[0], alpha=False)
    image.pixels.foreach_set(canvas.ravel())
    image.filepath_raw = out
    image.file_format = "JPEG" if out.lower().endswith((".jpg", ".jpeg")) else "PNG"
    bpy.context.scene.render.image_settings.quality = 88
    image.save()
    bpy.data.images.remove(image)
    for p in paths:
        os.remove(p)
