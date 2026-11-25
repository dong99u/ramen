"""Holds public/models/rally.glb against what the page and the table expect of it, stands it at every
place of shared/rally.js among alley.glb, yatai.glb, festival.glb and park.glb, and renders it.

The stand itself: its nodes, its size, its triangle count, its three materials, its walk collider and
the desk top, the signboard and the lettering where the contract's notes say. Every place of the
table: the stand's collider touches no col_ box, nothing drawn runs through the stand, the spot in
front of it clears every col_ box by the avatar radius and can be walked to from the spawn, and from
that spot the signboard is in plain sight.

Usage: tools/blender/run.sh tools/blender/rally/verify.py [-- check] [--out DIR]
Writes rally.txt, a close-up and a sheet of the places to assets-src/renders/rally/ (check: the report only)."""
import json
import math
import os
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
MODELS = os.path.join(ROOT, "public", "models")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = ARGS[ARGS.index("--out") + 1] if "--out" in ARGS else os.path.join(ROOT, "assets-src", "renders", "rally")
CONTRACT = json.load(open(os.path.join(ROOT, "shared", "contract.json")))
AVATAR_RADIUS = 0.27
TRIANGLE_BUDGET = 1_500
GAIN = 2.6 * 4 * math.pi
# The table is JavaScript, read by the page, the room and the tests: node prints it for this script.
TABLE = json.loads(subprocess.run(
    ["node", "--input-type=module", "-e",
     "import { RALLY, STANDS, useSpot, standBox } from './shared/rally.js'; import { STREET } from './shared/street.js';"
     "console.log(JSON.stringify({ box: RALLY.box, street: STREET, stands: STANDS.map((s) => ({ ...s, use: useSpot(s), col: standBox(s) })) }))"],
    cwd=ROOT, check=True, capture_output=True, text=True).stdout)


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


def bounds(objs):
    pts = [game(o.matrix_world @ v.co) for o in objs for v in o.data.vertices]
    return [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]


def tree_of(objs, material=None):
    """A ray tree of the meshes, or of only their faces of the material whose name starts with `material`."""
    verts, polys = [], []
    for obj in objs:
        base = len(verts)
        verts.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
        for p in obj.data.polygons:
            if material is None or obj.material_slots[p.material_index].material.name.startswith(material):
                polys.append([base + i for i in p.vertices])
    return BVHTree.FromPolygons(verts, polys)


def ray(tree, origin, direction):
    hit = tree.ray_cast(bl(origin), bl(direction).normalized())
    return game(hit[0]) if hit[0] is not None else None


class Report:
    def __init__(self):
        self.lines, self.wrong = [], []

    def say(self, ok, text):
        self.lines.append(("ok   " if ok else "FAIL ") + text)
        if not ok:
            self.wrong.append(text)


def check_model(report, nodes):
    say = report.say
    for name in CONTRACT["nodes"]["rally"]["required"]:
        say(name in nodes, "rally.glb has node %s" % name)
    meshes = [o for o in nodes.values() if o.type == "MESH" and not o.name.startswith("col_")]
    count = sum(tris(o) for o in meshes)
    say(count <= TRIANGLE_BUDGET, "%d triangles drawn, budget %d" % (count, TRIANGLE_BUDGET))
    names = sorted({slot.material.name.split(".")[0] for o in meshes for slot in o.material_slots})
    say(names == ["M_paper_lantern", "M_tile", "M_wood_dark"], "materials: %s" % ", ".join(names))
    prims = sum(len(o.material_slots) for o in meshes)
    say(prims == 3, "%d primitives: a stand in view is %d draw calls" % (prims, prims))
    say(all(o.parent is not None and o.parent.name == "stamp_stand" for o in meshes), "every mesh hangs under stamp_stand")
    lo, hi = bounds(meshes)
    say(abs(lo[1]) < 0.002, "it stands on the ground (lowest point %.3f m)" % lo[1])
    say(1.5 <= hi[1] <= 1.62, "it is %.2f m tall, under a guest's eyes" % hi[1])
    say(hi[0] - lo[0] <= 0.67 and hi[2] - lo[2] <= 0.45, "it is %.2f m wide and %.2f m deep" % (hi[0] - lo[0], hi[2] - lo[2]))
    say(abs(lo[0] + hi[0]) < 0.01, "it is centred on its origin across (%.3f)" % ((lo[0] + hi[0]) / 2))
    box = TABLE["box"]
    clo, chi = bounds([nodes["col_stamp_stand"]])
    want = ([-box["width"] / 2, 0, -box["depth"] / 2], [box["width"] / 2, box["height"], box["depth"] / 2])
    say(all(abs(a - b) < 0.002 for a, b in zip(clo + chi, want[0] + want[1])), "col_stamp_stand is RALLY.box: %.2f x %.2f x %.2f m" % (chi[0] - clo[0], chi[2] - clo[2], chi[1] - clo[1]))
    say(box["height"] > 0.53, "the collider is taller than a guest can jump onto (%.2f m)" % box["height"])
    below = [o for o in meshes]
    low = [game(o.matrix_world @ v.co) for o in below for v in o.data.vertices]
    wide = [p for p in low if p[1] <= box["height"] and (abs(p[0]) > box["width"] / 2 + 0.005 or abs(p[2]) > box["depth"] / 2 + 0.005)]
    say(not wide, "nothing under %.2f m reaches outside the collider (%d vertices do)" % (box["height"], len(wide)))
    tree = tree_of(meshes)
    top = ray(tree, (0.2, 1.0, -0.1), (0, -1, 0))
    say(top is not None and abs(top.y - 0.8) < 0.005, "the desk top is %.3f m up" % (top.y if top else -1))
    pad = ray(tree, (-0.145, 1.0, 0.08), (0, -1, 0))
    say(pad is not None and 0.815 < pad.y < 0.83, "the ink pad lies on it at %.3f m" % (pad.y if pad else -1))
    sign = ray(tree, (0.2, 1.23, 1.0), (0, 0, -1))
    say(sign is not None and -0.17 < sign.z < -0.15, "the signboard faces +Z at z %.3f" % (sign.z if sign else 9))
    # The lettering stands proud of the board, toward the guest: some of a row of rays across the board stop short of it.
    hits = [ray(tree, (-0.08 + 0.004 * i, 1.23, 1.0), (0, 0, -1)) for i in range(70)]
    proud = sum(1 for h in hits if h is not None and h.z > sign.z + 0.0005)
    say(8 <= proud <= 62, "the lettering stands on the board (%d of %d rays across it meet a letter)" % (proud, len(hits)))
    lamp = ray(tree_of(meshes, "M_paper_lantern"), (0.2, 1.23, 1.0), (0, 0, -1))
    say(lamp is not None and sign is not None and abs(lamp.z - sign.z) < 0.001, "the signboard is the lit paper (M_paper_lantern), with nothing before it but its lettering")
    return meshes


class Map:
    """The walk colliders of the four models, the walkable outline and rays against everything drawn."""

    def __init__(self, objs, stands):
        bpy.context.view_layer.update()
        self.boxes = []
        drawn = []
        for obj in objs.values():
            if obj.type != "MESH":
                continue
            if obj.name.startswith("col_"):
                pts = [game(obj.matrix_world @ Vector(c)) for c in obj.bound_box]
                lo = [min(p[i] for p in pts) for i in range(3)]
                hi = [max(p[i] for p in pts) for i in range(3)]
                if lo[1] <= 1.7 and hi[1] >= 0.12:
                    self.boxes.append((obj.name, lo, hi))
            elif obj.name not in ("backdrop", "wires", "dress_overhead"):
                drawn.append(obj)
        self.tree = tree_of(drawn)
        self.stand_boxes = [(s["id"], [s["col"]["minX"], 0, s["col"]["minZ"]], [s["col"]["maxX"], s["col"]["maxY"], s["col"]["maxZ"]]) for s in stands]
        self.step = 0.05
        spawn = CONTRACT["world"]["spawnZ"]
        self.reached = self.flood((0.0, sum(spawn) / 2))

    def clearance(self, x, z, boxes=None):
        best = (9.0, "")
        for name, lo, hi in (self.boxes + self.stand_boxes if boxes is None else boxes):
            d = math.hypot(max(lo[0] - x, 0, x - hi[0]), max(lo[2] - z, 0, z - hi[2]))
            if d < best[0]:
                best = (d, name)
        return best

    def open(self, x, z, radius=AVATAR_RADIUS):
        on = any(r["minX"] + radius <= x <= r["maxX"] - radius and r["minZ"] + radius <= z <= r["maxZ"] - radius for r in TABLE["street"])
        return on and self.clearance(x, z)[0] >= radius - 1e-6

    def flood(self, start):
        key = lambda x, z: (round(x / self.step), round(z / self.step))
        seen = {key(*start)}
        stack = [key(*start)]
        while stack:
            i, j = stack.pop()
            for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                cell = (i + di, j + dj)
                if cell not in seen and self.open(cell[0] * self.step, cell[1] * self.step):
                    seen.add(cell)
                    stack.append(cell)
        return seen

    def reachable(self, x, z):
        return (round(x / self.step), round(z / self.step)) in self.reached


def check_places(report, world):
    say = report.say
    box = TABLE["box"]
    for s in TABLE["stands"]:
        x, z = s["at"][0], s["at"][2]
        use, col = s["use"], s["col"]
        hit = [n for n, lo, hi in world.boxes if lo[0] < col["maxX"] + 0.02 and hi[0] > col["minX"] - 0.02 and lo[2] < col["maxZ"] + 0.02 and hi[2] > col["minZ"] - 0.02]
        say(not hit, "%s (%.2f, %.2f): the stand's collider touches no col_ box%s" % (s["id"], x, z, (": " + ", ".join(hit)) if hit else ""))
        # Nothing drawn runs through the stand: points all through its box, from a hand's breadth over the ground up, are clear of every mesh.
        near = 9.0
        for fx in (-0.42, 0, 0.42):
            for fz in (-0.42, 0, 0.42):
                for y in (0.15, 0.45, 0.75, 0.95, 1.25, 1.5):
                    px = x + fx * (col["maxX"] - col["minX"])
                    pz = z + fz * (col["maxZ"] - col["minZ"])
                    found = world.tree.find_nearest(bl((px, y, pz)))
                    near = min(near, found[3] if found[0] is not None else 9.0)
        say(near > 0.03, "%s: nothing drawn runs through the stand (nearest surface %.2f m from its inside)" % (s["id"], near))
        gap, name = world.clearance(use["x"], use["z"], world.boxes)
        say(gap >= AVATAR_RADIUS, "%s: the spot in front (%.2f, %.2f) clears %s by %.2f m" % (s["id"], use["x"], use["z"], name, gap))
        say(world.reachable(use["x"], use["z"]), "%s: that spot can be walked to from the spawn" % s["id"])
        eye = Vector((use["x"], 1.5, use["z"]))
        sign = Vector((x - math.sin(s["facing"]) * 0.17, 1.23, z - math.cos(s["facing"]) * 0.17))
        seen = ray(world.tree, eye, sign - eye)
        say(seen is None or (seen - eye).length >= (sign - eye).length - 0.02, "%s: the signboard is in plain sight from that spot" % s["id"])
        say(abs(math.sin(use["yaw"]) * (x - use["x"]) + math.cos(use["yaw"]) * (z - use["z"]) - math.hypot(x - use["x"], z - use["z"])) < 1e-6, "%s: a guest at that spot faces the stand" % s["id"])
    say(len(TABLE["stands"]) >= 7, "the table was read from shared/rally.js: %d stands, collider %.2f x %.2f x %.2f m" % (len(TABLE["stands"]), box["width"], box["depth"], box["height"]))


def place(stand_objs, s):
    """Stands a copy of the stand at a place of the table, turned to its facing."""
    turn = Matrix.Translation(bl(s["at"])) @ Matrix.Rotation(s["facing"], 4, "Z")
    copies = []
    for obj in stand_objs:
        copy = obj.copy()
        copy.parent = None
        copy.matrix_world = turn @ obj.matrix_world
        bpy.context.scene.collection.objects.link(copy)
        copies.append(copy)
    return copies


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
    cam.data.angle_y = math.radians(50)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam


def shot(scene, cam, eye, target, path, energy=60):
    cam.location = bl(eye)
    cam.rotation_euler = (bl(target) - bl(eye)).to_track_quat("-Z", "Y").to_euler()
    data = bpy.data.lights.new("fill", "AREA")
    data.energy, data.size, data.color = energy, 1.2, (1.0, 0.82, 0.62)
    fill = bpy.data.objects.new("fill", data)
    scene.collection.objects.link(fill)
    fill.location = bl(eye) + Vector((0, 0, 0.5))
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


def render(objs, stand_objs):
    scene, cam = setup_render(720, 720)
    os.makedirs(OUT, exist_ok=True)
    for obj in list(objs.values()) + [o for o in bpy.data.objects if o.name.startswith("col_")]:
        if obj.name.startswith("col_"):
            obj.hide_render = True
    # The stand alone, from the front, from the side a guest walks up on, and its top.
    hidden = [o for o in objs.values() if not o.hide_render]
    for obj in hidden:
        obj.hide_render = True
    alone = [
        shot(scene, cam, (0.9, 1.45, 1.9), (0, 0.85, 0), os.path.join(OUT, "_a.png"), 40),
        shot(scene, cam, (-1.3, 1.2, 1.4), (0, 0.9, 0), os.path.join(OUT, "_b.png"), 40),
        shot(scene, cam, (0.0, 1.75, 0.75), (0, 0.85, -0.02), os.path.join(OUT, "_c.png"), 30),
    ]
    sheet(alone, 3, "stand.jpg")
    for obj in hidden:
        obj.hide_render = False
    for obj in stand_objs:
        obj.hide_render = True
    for obj in objs.values():
        if obj.name.startswith("light_") and "color" in obj:
            data = bpy.data.lights.new(obj.name, "POINT")
            data.color = tuple(obj["color"])
            data.energy = float(obj["intensity"]) * GAIN
            data.shadow_soft_size = 0.06
            lamp = bpy.data.objects.new("L_" + obj.name, data)
            lamp.matrix_world = obj.matrix_world
            scene.collection.objects.link(lamp)
    scene.render.resolution_x, scene.render.resolution_y = 800, 560
    paths = []
    for s in TABLE["stands"]:
        f = Vector((math.sin(s["facing"]), 0, math.cos(s["facing"])))
        side = Vector((f.z, 0, -f.x))
        at = Vector(s["at"])
        eye = at + f * 2.6 + side * 1.1 + Vector((0, 1.6, 0))
        paths.append(shot(scene, cam, eye, at + Vector((0, 0.9, 0)), os.path.join(OUT, "_%s.png" % s["id"]), 90))
    sheet(paths, 3, "places.jpg")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    report = Report()
    stand = load("rally")
    meshes = check_model(report, stand)
    objs = {}
    for name in ("alley", "yatai", "festival", "park"):
        objs.update(load(name))
    world = Map(objs, TABLE["stands"])
    check_places(report, world)
    print("\n".join(report.lines), flush=True)
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "rally.txt"), "w") as fh:
        fh.write("\n".join(report.lines) + "\n")
    if "check" not in ARGS:
        copies = []
        for s in TABLE["stands"]:
            copies.extend(place(meshes, s))
        render(objs, meshes)
    if report.wrong:
        raise SystemExit("the stamp stand does not hold: " + "; ".join(report.wrong))


main()
