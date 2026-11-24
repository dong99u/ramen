"""Holds shared/contract.json world.festival against festival.glb, alley.glb and yatai.glb, then renders
the four corners. Every vendor, customer, use and pray spot must clear the col_ boxes of all three models
by the avatar radius and be walkable from the spawn, face what it is for, and every surface must be where
the contract says: the griddle wells and their balls, the tub's water, the ema hooks, the omikuji box,
the tray stack and the review board's cork. No festival collider may reach the waiting line's strip on
the right of the alley run or the cart's front.

Usage: tools/blender/run.sh tools/blender/festival/verify.py [-- check] [--out DIR]
Writes festival.txt and a JPEG sheet to assets-src/renders/festival/ (check: the report only)."""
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
OUT = ARGS[ARGS.index("--out") + 1] if "--out" in ARGS else os.path.join(ROOT, "assets-src", "renders", "festival")
CONTRACT = json.load(open(os.path.join(ROOT, "shared", "contract.json")))
AVATAR_RADIUS = 0.27      # src/config.js AVATAR.radius
GAIN = 2.6 * 4 * math.pi
# Strips other work keeps for itself: the waiting line on the right of the run, and the cart's front.
KEEP_CLEAR = {"waiting line": ((1.6, 2.3), (3.0, 16.0)), "cart front": ((-2.6, 2.6), (0.75, 3.0))}


def bl(p):
    return Vector((p[0], -p[2], p[1]))


def game(v):
    return Vector((v.x, v.z, -v.y))


def facing(yaw):
    return Vector((math.sin(yaw), 0.0, math.cos(yaw)))


def load(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, name + ".glb"))
    return {o.name: o for o in set(bpy.data.objects) - before}


class Street:
    """The walk colliders of the three models and rays against everything drawn."""

    def __init__(self, objs):
        bpy.context.view_layer.update()
        self.boxes, verts, polys, self.festival_boxes = [], [], [], []
        self.parts = {}
        for obj in objs.values():
            if obj.type != "MESH":
                continue
            if obj.name.startswith("col_"):
                pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
                lo = (min(p.x for p in pts), min(p.z for p in pts), min(-p.y for p in pts))
                hi = (max(p.x for p in pts), max(p.z for p in pts), max(-p.y for p in pts))
                if lo[1] <= 1.7 and hi[1] >= 0.12:
                    self.boxes.append((obj.name, lo, hi))
                    if obj.get("festival"):
                        self.festival_boxes.append((obj.name, lo, hi))
            elif obj.name not in ("backdrop", "wires", "dress_overhead"):
                base = len(verts)
                verts.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
                polys.extend([base + i for i in p.vertices] for p in obj.data.polygons)
        self.tree = BVHTree.FromPolygons(verts, polys)
        spec = CONTRACT["world"]
        self.pocket, self.run, self.bay = spec["pocket"], spec["alleyRun"], spec["festival"]["shooting"]["walk"]
        self.step = 0.05
        self.reached = self.flood((0.0, sum(spec["spawnZ"]) / 2))

    def clearance(self, x, z):
        best = (9.0, "")
        for name, lo, hi in self.boxes:
            d = math.hypot(max(lo[0] - x, 0, x - hi[0]), max(lo[2] - z, 0, z - hi[2]))
            if d < best[0]:
                best = (d, name)
        return best

    def open(self, x, z, radius=AVATAR_RADIUS):
        p, a = self.pocket, self.run
        in_run = a["minX"] + radius <= x <= a["maxX"] - radius and p["maxZ"] - radius < z <= a["maxZ"] - radius
        in_pocket = p["minX"] + radius <= x <= p["maxX"] - radius and p["minZ"] + radius <= z <= p["maxZ"] - radius
        b = self.bay
        in_bay = b["minX"] + radius <= x <= b["maxX"] - radius and b["minZ"] + radius <= z <= b["maxZ"] - radius
        return (in_run or in_pocket or in_bay) and self.clearance(x, z)[0] >= radius - 1e-6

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
        return self.open(x, z) and (round(x / self.step), round(z / self.step)) in self.reached

    def ray(self, origin, direction):
        hit = self.tree.ray_cast(bl(origin), bl(direction).normalized())
        return game(hit[0]) if hit[0] is not None else None

    def below(self, x, y, z):
        hit = self.ray((x, y, z), (0, -1, 0))
        return hit.y if hit is not None else None

    def nearest(self, p):
        hit = self.tree.find_nearest(bl(p))
        return hit[3] if hit[0] is not None else 9.0


def check(street, nodes):
    spec = CONTRACT["world"]["festival"]
    lines, wrong = [], []

    def say(ok, text):
        lines.append(("ok   " if ok else "FAIL ") + text)
        if not ok:
            wrong.append(text)

    for name in CONTRACT["nodes"]["festival"]["required"]:
        say(name in nodes, "festival.glb has node %s" % name)

    def stand(label, s, target):
        x, z = s["at"][0], s["at"][2]
        gap, box = street.clearance(x, z)
        say(street.reachable(x, z), "%s (%.2f, %.2f) can be walked to from the spawn; nearest box %s at %.2f m" % (label, x, z, box, gap))
        to = Vector((target[0] - x, 0, target[2] - z))
        say(facing(s["yaw"]).dot(to.normalized()) > 0.9, "%s faces its target %.2f m away" % (label, to.length))

    tako, gold, shrine, ema, board, shoot = spec["takoyaki"], spec["goldfish"], spec["shrine"], spec["ema"], spec["reviewBoard"], spec["shooting"]
    g = tako["griddle"]
    stand("takoyaki vendor", tako["vendor"], g["at"])
    stand("takoyaki customer", tako["customer"], g["at"])
    eye = Vector((-0.6, 1.65, 3.65))
    vendor_x, _, vendor_z = tako["vendor"]["at"]
    head = Vector((vendor_x, 1.62, vendor_z))
    sight = street.ray(eye, head - eye)
    say(sight is None or (sight - eye).length >= (head - eye).length, "the vendor's face is visible from the road below the noren")
    tub = gold["tub"]
    tub_mid = ((tub["minX"] + tub["maxX"]) / 2, tub["y"], (tub["minZ"] + tub["maxZ"]) / 2)
    stand("goldfish use", gold["use"], tub_mid)
    stand("shrine pray", shrine["pray"], shrine["omikuji"])
    rack = nodes["ema_rack"].matrix_world.translation
    stand("ema use", ema["use"], (rack.x, 0, -rack.y))
    stand("review board use", board["use"], board["rect"]["centre"])
    shelf_mid = (shoot["shelves"][0]["minX"], 1.2, (shoot["walk"]["minZ"] + shoot["walk"]["maxZ"]) / 2)
    stand("shooting use", shoot["use"], shelf_mid)

    for key, place in (("takoyaki", tako), ("goldfish", gold), ("shrine", shrine), ("ema", ema), ("reviewBoard", board), ("shooting", shoot)):
        node = nodes.get(place["node"])
        say(node is not None and len(node.children) >= 2, "%s: node %s parents its meshes" % (key, place["node"]))
        say(place["collider"] in [b[0] for b in street.boxes], "%s: %s is a walk collider" % (key, place["collider"]))

    top = g["at"][1]
    plate = street.below(g["at"][0], top + 0.3, g["at"][2])
    say(plate is not None and abs(plate - top) < 0.01, "griddle top is at %.3f m between the wells, contract says %.3f" % (plate or -1, top))
    empty = set(g["empty"])
    balls, holes = 0, 0
    for i, (x, y, z) in enumerate(g["wells"]):
        h = street.below(x, top + 0.3, z)
        if i in empty:
            holes += h is not None and h < top - 0.005
        else:
            balls += h is not None and abs(h - (top + 0.003 + g["wellRadius"] * 1.02)) < 0.006
    say(balls == len(g["wells"]) - len(empty) and holes == len(empty) and len(g["wells"]) == g["rows"] * g["cols"],
        "griddle: %d of %d wells hold a ball where the contract says, %d of %d listed empty are empty" % (balls, len(g["wells"]) - len(empty), holes, len(empty)))
    t = street.below(tako["trays"][0], tako["trays"][1] + 0.2, tako["trays"][2])
    say(t is not None and abs(t - tako["trays"][1]) < 0.012, "takoyaki trays top at %.3f m, contract says %.3f" % (t or -1, tako["trays"][1]))

    inside = [street.below(x, 1.2, z) for x in (tub["minX"] + 0.03, tub["maxX"] - 0.03) for z in (tub["minZ"] + 0.03, (tub["minZ"] + tub["maxZ"]) / 2, tub["maxZ"] - 0.03)]
    say(all(h is not None and abs(h - tub["y"]) < 0.005 for h in inside), "tub water lies at %.2f m over the whole rectangle" % tub["y"])
    rim = street.below(tub["maxX"] + 0.02, 1.2, (tub["minZ"] + tub["maxZ"]) / 2)
    say(rim is not None and rim > tub["y"] + 0.02, "the rectangle ends at the tub's rim (%.2f m just outside)" % (rim or -1))

    o = shrine["omikuji"]
    h = street.below(o[0], o[1] + 0.08, o[2])
    say(h is not None and abs(h - o[1]) < 0.02, "omikuji box top at %.3f m, contract says %.3f" % (h or -1, o[1]))
    reach = Vector((o[0] - shrine["pray"]["at"][0], 0, o[2] - shrine["pray"]["at"][2])).length
    say(reach < 0.75, "omikuji box is %.2f m from the pray spot, in reach" % reach)

    pl = ema["plaque"]
    far = max(street.nearest(p) for p in ema["hooks"] + ema["hung"])
    say(far < 0.008, "every ema hook point is on a hook (farthest %.4f m off)" % far)
    plaques = [street.nearest((x, y - pl["drop"], z + pl["out"] + pl["thickness"] / 2)) for x, y, z in ema["hung"]]
    say(max(plaques) < 0.004, "hung plaques sit at hook + (0, -drop, out) (worst %.4f m)" % max(plaques))
    bare = [street.nearest((x, y - pl["drop"], z + pl["out"])) for x, y, z in ema["hooks"]]
    say(min(bare) > 0.02, "empty hooks have room for a plaque (nearest geometry %.3f m from where one would hang)" % min(bare))

    r = board["rect"]
    cx, cy, cz = r["centre"]
    hits = []
    for du in (-0.5, 0, 0.5):
        for dv in (-0.5, 0, 0.5):
            p = street.ray((cx + du * (r["width"] - 0.02), cy + dv * (r["height"] - 0.02), cz + 0.5), (0, 0, -1))
            hits.append(p.z if p is not None else -9)
    say(all(abs(z - cz) < 0.002 for z in hits), "review board cork lies in z = %.4f across the rectangle" % cz)
    edge = street.ray((cx - r["width"] / 2 - 0.015, cy, cz + 0.5), (0, 0, -1))
    say(edge is not None and edge.z > cz + 0.002, "the rectangle ends at the frame (%.4f m proud just outside)" % ((edge.z - cz) if edge else -1))

    use = shoot["use"]["at"]
    say(street.reachable(shoot["walk"]["maxX"] - AVATAR_RADIUS - 0.02, use[2]), "the bay's floor reaches the counter")
    say(abs(shoot["walk"]["maxX"] - shoot["counter"]["x"]) < 1e-6 and use[0] < shoot["counter"]["x"] - AVATAR_RADIUS,
        "the shooter stands %.2f m short of the counter" % (shoot["counter"]["x"] - use[0]))
    top = street.below(shoot["counter"]["x"] + 0.1, 1.5, use[2])
    say(top is not None and abs(top - shoot["counter"]["top"]) < 0.01, "counter top at %.3f m, contract says %.2f" % (top or -1, shoot["counter"]["top"]))
    for k, shelf in enumerate(shoot["shelves"]):
        z = (shelf["minZ"] + shelf["maxZ"]) / 2 + 0.13
        h = street.below((shelf["minX"] + shelf["maxX"]) / 2, shelf["y"] + 0.02, z)
        say(h is not None and abs(h - shelf["y"]) < 0.004, "shelf %d top at %.3f m between the prizes, contract says %.2f" % (k, h or -1, shelf["y"]))
    seen = 0
    for p in shoot["prizes"]:
        node = nodes.get(p["node"])
        x, y, z = p["at"]
        d, h, w = p["size"]
        at = game(node.matrix_world.translation) if node else None
        say(node is not None and len(node.children) == 1 and (at - Vector(p["at"])).length < 0.002,
            "%s (%s) is an empty at its base with one mesh" % (p["node"], p["kind"]))
        shelf = shoot["shelves"][p["shelf"]]
        say(abs(y - shelf["y"]) < 1e-6 and shelf["minX"] < x - d / 2 and x + d / 2 <= shelf["maxX"] - 0.009 and shelf["minZ"] < z - w / 2 and z + w / 2 < shelf["maxZ"],
            "%s stands on shelf %d, its back %.3f m short of the edge" % (p["node"], p["shelf"], shelf["maxX"] - x - d / 2))
        tip = street.below(x, y + h + 0.1, z)
        say(tip is not None and abs(tip - (y + h)) < 0.012, "%s is %.3f m tall where the contract says %.3f" % (p["node"], (tip or y) - y, h))
        eye = Vector((use[0], 1.55, use[2]))
        aim_at = Vector((x - d / 2, y + h * 0.6, z))
        seen += street.ray(eye, (aim_at - eye).normalized()) is not None and (street.ray(eye, (aim_at - eye).normalized()) - aim_at).length < 0.03
    say(seen == len(shoot["prizes"]), "the shooter sees %d of %d prizes with nothing in the way" % (seen, len(shoot["prizes"])))
    behind = street.ray((shoot["shelves"][0]["maxX"] + 0.05, 1.4, use[2]), (1, 0, 0))
    say(behind is not None and abs(behind.x - shoot["curtain"]) < 0.02, "the curtain hangs at x %.3f behind the shelves, contract says %.3f" % (behind.x if behind else -1, shoot["curtain"]))

    for label, ((x0, x1), (z0, z1)) in KEEP_CLEAR.items():
        hit = [n for n, lo, hi in street.festival_boxes if lo[0] < x1 and hi[0] > x0 and lo[2] < z1 and hi[2] > z0]
        say(not hit, "%s strip (x %.1f..%.1f, z %.1f..%.1f) is free of festival colliders%s" % (label, x0, x1, z0, z1, (": " + ", ".join(hit)) if hit else ""))

    print("\n".join(lines), flush=True)
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "festival.txt"), "w") as fh:
        fh.write("\n".join(lines) + "\n")
    if wrong:
        raise SystemExit("world.festival does not hold: " + "; ".join(wrong))


def render(objs):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 24
    scene.view_settings.view_transform = "AgX"
    scene.render.resolution_x, scene.render.resolution_y = 960, 600
    world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.045, 0.06, 0.14, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.3
    scene.world = world
    for obj in list(objs.values()):
        if obj.name.startswith("col_"):
            obj.hide_render = True
        if obj.name.startswith("light_") and "color" in obj:
            data = bpy.data.lights.new(obj.name, "POINT")
            data.color = tuple(obj["color"])
            data.energy = float(obj["intensity"]) * GAIN
            data.shadow_soft_size = 0.06
            lamp = bpy.data.objects.new("L_" + obj.name, data)
            lamp.matrix_world = obj.matrix_world
            scene.collection.objects.link(lamp)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.sensor_fit = "VERTICAL"
    cam.data.angle_y = math.radians(54)
    scene.collection.objects.link(cam)
    scene.camera = cam
    spec = CONTRACT["world"]["festival"]
    views = [
        ("takoyaki", (-1.4, 1.6, 4.6), spec["takoyaki"]["griddle"]["at"]),
        ("goldfish", (-0.3, 1.6, 19.2), (-2.2, 0.9, 16.9)),
        ("shrine", (2.0, 1.6, 0.9), (4.2, 1.1, 2.6)),
        ("ema", (2.6, 1.6, 4.3), (3.6, 1.3, 2.85)),
        ("review", (-1.9, 1.5, 3.4), spec["reviewBoard"]["rect"]["centre"]),
        ("shooting", (-0.6, 1.7, 20.6), (5.2, 1.2, 18.2)),
        ("mouth", (0.0, 1.65, 7.5), (0.0, 1.0, 2.0)),
        ("aim", (3.55, 1.62, 18.4), (6.6, 1.22, 18.17)),
    ]
    paths = []
    for tag, eye, target in views:
        cam.location = bl(eye)
        cam.rotation_euler = (bl(target) - bl(eye)).to_track_quat("-Z", "Y").to_euler()
        data = bpy.data.lights.new("fill_" + tag, "AREA")
        data.energy, data.size, data.color = 60, 1.2, (1.0, 0.82, 0.62)
        fill = bpy.data.objects.new("fill_" + tag, data)
        scene.collection.objects.link(fill)
        fill.location = bl(eye) + Vector((0, 0, 0.5))
        fill.rotation_euler = cam.rotation_euler
        path = os.path.join(OUT, "_%s.png" % tag)
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        fill.hide_render = True
        paths.append(path)
    tiles = []
    for p in paths:
        image = bpy.data.images.load(p)
        data = np.empty(image.size[0] * image.size[1] * 4, np.float32)
        image.pixels.foreach_get(data)
        tiles.append(data.reshape(image.size[1], image.size[0], 4))
        bpy.data.images.remove(image)
        os.remove(p)
    h, w = tiles[0].shape[:2]
    canvas = np.full((3 * h + 8, 3 * w + 8, 4), 0.03, np.float32)
    canvas[..., 3] = 1
    for i, tile in enumerate(tiles):
        row, col = divmod(i, 3)
        y = (2 - row) * (h + 4)
        canvas[y:y + h, col * (w + 4):col * (w + 4) + w] = tile
    image = bpy.data.images.new("sheet", canvas.shape[1], canvas.shape[0])
    image.pixels.foreach_set(canvas.ravel())
    image.filepath_raw = os.path.join(OUT, "festival.jpg")
    image.file_format = "JPEG"
    image.save()
    print("wrote", image.filepath_raw, flush=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    objs = {}
    for name in ("alley", "yatai"):
        objs.update(load(name))
    festival = load("festival")
    for obj in festival.values():
        obj["festival"] = 1
    objs.update(festival)
    street = Street(objs)
    check(street, {o.name: o for o in festival.values()})
    if "check" not in ARGS:
        render(objs)


main()
