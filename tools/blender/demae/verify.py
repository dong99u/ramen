"""Holds public/models/demae.glb against what the page expects of it, and renders it.

The okamochi: its node, its size, where its handle is (the origin: the page hangs it from a fist), its
one material and its lettering on the front and the back. The lantern: its node, its height, where the
paper hangs, its two materials and its lettering on both sides. And the two together against the
triangle budget.

Usage: tools/blender/run.sh tools/blender/demae/verify.py [-- check] [--out DIR]
Writes demae.txt and a sheet of close-ups to assets-src/renders/demae/ (check: the report only)."""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
MODELS = os.path.join(ROOT, "public", "models")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = ARGS[ARGS.index("--out") + 1] if "--out" in ARGS else os.path.join(ROOT, "assets-src", "renders", "demae")
CONTRACT = json.load(open(os.path.join(ROOT, "shared", "contract.json")))
TRIANGLE_BUDGET = 1_500


def bl(p):
    return Vector((p[0], -p[2], p[1]))


def game(v):
    return Vector((v.x, v.z, -v.y))


def load(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, name + ".glb"))
    return {o.name: o for o in set(bpy.data.objects) - before}


def tris(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def bounds(obj):
    pts = [game(obj.matrix_world @ v.co) for v in obj.data.vertices]
    return [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]


def tree_of(obj, material=None):
    verts = [obj.matrix_world @ v.co for v in obj.data.vertices]
    polys = [list(p.vertices) for p in obj.data.polygons if material is None or obj.material_slots[p.material_index].material.name.startswith(material)]
    return BVHTree.FromPolygons(verts, polys)


def ray(tree, origin, direction):
    hit = tree.ray_cast(bl(origin), bl(direction).normalized())
    return game(hit[0]) if hit[0] is not None else None


def names(obj):
    return sorted({slot.material.name.split(".")[0] for slot in obj.material_slots})


class Report:
    def __init__(self):
        self.lines, self.wrong = [], []

    def say(self, ok, text):
        self.lines.append(("ok   " if ok else "FAIL ") + text)
        if not ok:
            self.wrong.append(text)


def check(report, nodes):
    say = report.say
    for name in CONTRACT["nodes"]["demae"]["required"]:
        say(name in nodes and nodes[name].type == "MESH", "demae.glb has mesh %s" % name)
    box, lantern = nodes["okamochi"], nodes["demae_lantern"]
    count = tris(box) + tris(lantern)
    say(count <= TRIANGLE_BUDGET, "%d triangles (okamochi %d, lantern %d), budget %d" % (count, tris(box), tris(lantern), TRIANGLE_BUDGET))
    say(not [o for o in nodes.values() if o.name.startswith(("col_", "light_"))], "no collider and no light anchor")

    lo, hi = bounds(box)
    say(names(box) == ["M_tile"], "okamochi: one material (%s), one draw call" % ", ".join(names(box)))
    say(0.01 <= hi[1] <= 0.02 and abs(lo[1] + 0.385) < 0.003, "okamochi: hangs from its handle at the origin, %.3f m up to %.3f m down" % (hi[1], -lo[1]))
    say(0.25 <= hi[0] - lo[0] <= 0.28 and 0.18 <= hi[2] - lo[2] <= 0.22, "okamochi: %.2f m wide and %.2f m deep" % (hi[0] - lo[0], hi[2] - lo[2]))
    say(abs(lo[0] + hi[0]) < 0.004 and abs(lo[2] + hi[2]) < 0.012, "okamochi: centred under the handle")
    tree = tree_of(box)
    grip = ray(tree, (0, 0.2, 0), (0, -1, 0))
    say(grip is not None and 0.008 < grip.y < 0.02, "okamochi: the grip runs through the origin (its top at %.3f m)" % (grip.y if grip else -1))
    clear = ray(tree, (0, -0.04, 0.5), (0, 0, -1))
    say(clear is None, "okamochi: a fist's room between the grip and the lid")
    for side, label in ((1, "front"), (-1, "back")):
        # The red disc lies on the lid; the letters stand a little proud of the disc.
        disc = ray(tree, (0.078, -0.249, side), (0, 0, -side))
        hits = [ray(tree, (-0.07 + 0.004 * i, -0.249, side), (0, 0, -side)) for i in range(36)]
        proud = sum(1 for h in hits if h is not None and disc is not None and abs(h.z) > abs(disc.z) + 0.001)
        say(6 <= proud <= 32, "okamochi: 出前 stands on the %s (%d of %d rays across it meet a letter)" % (label, proud, len(hits)))

    lo, hi = bounds(lantern)
    say(names(lantern) == ["M_paper_lantern", "M_tile"], "lantern: materials %s, two draw calls" % ", ".join(names(lantern)))
    say(abs(lo[1]) < 0.002 and 2.45 <= hi[1] <= 2.55, "lantern: stands on the ground, %.2f m tall: over a guest's head and over the stamp stands" % hi[1])
    say(hi[0] - lo[0] <= 0.42 and hi[2] - lo[2] <= 0.7, "lantern: %.2f m wide and %.2f m deep" % (hi[0] - lo[0], hi[2] - lo[2]))
    paper = tree_of(lantern, "M_paper_lantern")
    front = ray(paper, (0, 1.96, 2), (0, 0, -1))
    back = ray(paper, (0, 1.96, -2), (0, 0, 1))
    say(front is not None and back is not None and abs((front.z + back.z) / 2 - 0.3) < 0.01 and 0.3 <= front.z - back.z <= 0.36, "lantern: the paper hangs 0.3 m out, %.2f m across" % ((front.z - back.z) if front and back else -1))
    ink = tree_of(lantern, "M_tile")
    under = ray(ink, (0, 0.2, 0.3), (0, 1, 0))
    say(under is not None and under.y >= 1.7, "lantern: a guest walks under it (its lower hoop is %.2f m up)" % (under.y if under else -1))
    for side, label in ((1, "front"), (-1, "back")):
        hits = [ray(ink, (-0.07 + 0.004 * i, 2.03, 0.3 + side), (0, 0, -side)) for i in range(36)]
        met = sum(1 for h in hits if h is not None and abs(h.z - 0.3) > 0.15)
        say(4 <= met <= 34, "lantern: 出前 is brushed on the %s (%d of %d rays meet a letter)" % (label, met, len(hits)))


def setup_render(width, height):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 24
    scene.view_settings.view_transform = "AgX"
    scene.render.resolution_x, scene.render.resolution_y = width, height
    world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.045, 0.06, 0.14, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.3
    scene.world = world
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.sensor_fit = "VERTICAL"
    cam.data.angle_y = math.radians(40)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam


def shot(scene, cam, eye, target, path, energy=40):
    cam.location = bl(eye)
    cam.rotation_euler = (bl(target) - bl(eye)).to_track_quat("-Z", "Y").to_euler()
    data = bpy.data.lights.new("fill", "AREA")
    data.energy, data.size, data.color = energy, 1.2, (1.0, 0.9, 0.78)
    fill = bpy.data.objects.new("fill", data)
    scene.collection.objects.link(fill)
    fill.location = bl(eye) + Vector((0, 0, 0.4))
    fill.rotation_euler = cam.rotation_euler
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(fill)
    return path


def sheet(paths, cols, name):
    tiles = []
    for p in paths:
        image = bpy.data.images.load(p)
        data = np.empty(image.size[0] * image.size[1] * 4, np.float32)
        image.pixels.foreach_get(data)
        tiles.append(data.reshape(image.size[1], image.size[0], 4))
        bpy.data.images.remove(image)
        os.remove(p)
    h, w = tiles[0].shape[:2]
    rows = math.ceil(len(tiles) / cols)
    canvas = np.full((rows * (h + 4), cols * (w + 4), 4), 0.03, np.float32)
    canvas[..., 3] = 1
    for i, tile in enumerate(tiles):
        row, col = divmod(i, cols)
        y = (rows - 1 - row) * (h + 4)
        canvas[y:y + h, col * (w + 4):col * (w + 4) + w] = tile
    image = bpy.data.images.new("sheet", canvas.shape[1], canvas.shape[0])
    image.pixels.foreach_set(canvas.ravel())
    image.filepath_raw = os.path.join(OUT, name)
    image.file_format = "JPEG"
    image.save()
    print("wrote", image.filepath_raw, flush=True)


def render(nodes):
    scene, cam = setup_render(640, 640)
    os.makedirs(OUT, exist_ok=True)
    box, lantern = nodes["okamochi"], nodes["demae_lantern"]
    lantern.hide_render = True
    paths = [
        shot(scene, cam, (0.45, 0.1, 0.75), (0, -0.2, 0), os.path.join(OUT, "_a.png"), 12),
        shot(scene, cam, (-0.7, 0.05, -0.45), (0, -0.2, 0), os.path.join(OUT, "_b.png"), 12),
        shot(scene, cam, (0.0, 0.5, 0.5), (0, -0.1, 0), os.path.join(OUT, "_c.png"), 12),
    ]
    lantern.hide_render = False
    box.hide_render = True
    paths += [
        shot(scene, cam, (1.2, 1.9, 1.9), (0, 1.9, 0.25), os.path.join(OUT, "_d.png"), 30),
        shot(scene, cam, (3.4, 1.6, 3.2), (0, 1.25, 0.1), os.path.join(OUT, "_e.png"), 60),
        shot(scene, cam, (-1.0, 1.7, -1.6), (0, 1.95, 0.3), os.path.join(OUT, "_f.png"), 30),
    ]
    sheet(paths, 3, "demae.jpg")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    report = Report()
    nodes = load("demae")
    check(report, nodes)
    print("\n".join(report.lines), flush=True)
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "demae.txt"), "w") as fh:
        fh.write("\n".join(report.lines) + "\n")
    if "check" not in ARGS:
        render(nodes)
    if report.wrong:
        raise SystemExit("demae.glb does not hold: " + "; ".join(report.wrong))


main()
