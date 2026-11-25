"""Holds shared/contract.json world.park and the park's entry of world.districts against park.glb,
alley.glb, yatai.glb and festival.glb, then renders a plan of the park with its colliders.

Every col_ box of park.glb must be where world.park.boxes says and every box there must be in the file.
The field must be clear: no collider of any model reaches into it and nothing hangs over it below 2.5 m.
The chalk circle of 깡통차기 must be drawn round the middle of the field with its pen beside it, both on the field.
The start line of だるまさんが転んだ must be chalked across the field 10 to 12 m short of where the 술래 stands at the
north lamp, with the box of the caught beside the post.
Every spot and every hiding place must clear every collider by the avatar radius and be walkable from the
spawn, through the side lane and the passage; a guest at a hiding place must be out of sight from the
middle of the field; every large thing must have open ground all the way round it. The lamps must stand
in visible lamps, and from the alley run nothing of the park may show.

Usage: tools/blender/run.sh tools/blender/park/verify.py [-- check] [--out DIR]
Writes park.txt and plan.png to assets-src/renders/park/ (check: the report only)."""
import json
import math
import os
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
MODELS = os.path.join(ROOT, "public", "models")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = ARGS[ARGS.index("--out") + 1] if "--out" in ARGS else os.path.join(ROOT, "assets-src", "renders", "park")
CONTRACT = json.load(open(os.path.join(ROOT, "shared", "contract.json")))
AVATAR_RADIUS = 0.27      # src/config.js AVATAR.radius
REACH = 0.53              # shared/jump.js JUMP.reach
EYE = 1.6


def bl(p):
    return Vector((p[0], -p[2], p[1]))


def game(v):
    return Vector((v.x, v.z, -v.y))


def load(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, name + ".glb"))
    return {o.name: o for o in set(bpy.data.objects) - before}


def inside(rect, x, z, shrink=0.0):
    return rect["minX"] + shrink <= x <= rect["maxX"] - shrink and rect["minZ"] + shrink <= z <= rect["maxZ"] - shrink


class Map:
    """The walk colliders of every model, the walkable outline as shared/street.js builds it, and rays
    against everything drawn."""

    def __init__(self, objs, park):
        bpy.context.view_layer.update()
        self.boxes, self.found = [], {}
        verts, polys = [], []
        for obj in objs.values():
            if obj.type != "MESH":
                continue
            if obj.name.startswith("col_"):
                pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
                lo = (min(p.x for p in pts), min(p.z for p in pts), min(-p.y for p in pts))
                hi = (max(p.x for p in pts), max(p.z for p in pts), max(-p.y for p in pts))
                if obj.name in park:
                    self.found[obj.name] = (lo, hi)
                self.boxes.append((obj.name, lo, hi))
            elif obj.name not in ("wires", "dress_overhead"):
                base = len(verts)
                verts.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
                polys.extend([base + i for i in p.vertices] for p in obj.data.polygons)
        self.tree = BVHTree.FromPolygons(verts, polys)
        world = CONTRACT["world"]
        run = dict(world["alleyRun"], minZ=world["pocket"]["minZ"])
        self.street = [world["pocket"], run, world["festival"]["shooting"]["walk"]] + world["sideLane"]["walk"]
        for district in world["districts"]:
            self.street += district["walk"]
        self.step = 0.05
        self.spawn = (0.0, sum(world["spawnZ"]) / 2)
        self.reached = self.flood(self.spawn)

    def walls(self):
        """The boxes a guest on the ground walks into: not what is stepped over or walked under (src/world/physics.js)."""
        return [(n, lo, hi) for n, lo, hi in self.boxes if lo[1] <= 1.7 and hi[1] >= 0.12 and hi[1] > 0.02]

    def clearance(self, x, z):
        best = (9.0, "")
        for name, lo, hi in self.walls():
            d = math.hypot(max(lo[0] - x, 0, x - hi[0]), max(lo[2] - z, 0, z - hi[2]))
            if d < best[0]:
                best = (d, name)
        return best

    def open(self, x, z, radius=AVATAR_RADIUS):
        return any(inside(rect, x, z, radius) for rect in self.street) and self.clearance(x, z)[0] >= radius - 1e-6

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

    def sees(self, a, b):
        """Whether nothing drawn stands between two points."""
        a, b = Vector(a), Vector(b)
        hit = self.tree.ray_cast(bl(a), bl(b - a).normalized(), (b - a).length)
        return hit[0] is None

    def nearest(self, p):
        hit = self.tree.find_nearest(bl(p))
        return hit[3] if hit[0] is not None else 9.0


def check(street, nodes, tris):
    world = CONTRACT["world"]
    park = world["park"]
    district = next(d for d in world["districts"] if d["name"] == "park")
    lines, wrong = [], []

    def say(ok, text):
        lines.append(("ok   " if ok else "FAIL ") + text)
        if not ok:
            wrong.append(text)

    for name in CONTRACT["nodes"]["park"]["required"]:
        say(name in nodes, "park.glb has node %s" % name)

    # Every collider is where the contract says, and the file has no other.
    off = []
    for name, box in park["boxes"].items():
        got = street.found.get(name)
        want = ((box["minX"], box["minY"], box["minZ"]), (box["maxX"], box["maxY"], box["maxZ"]))
        if got is None or max(abs(got[k][i] - want[k][i]) for k in (0, 1) for i in range(3)) > 0.002:
            off.append(name)
    say(not off, "all %d boxes of world.park.boxes are in park.glb where the contract says%s" % (len(park["boxes"]), (": not " + ", ".join(off)) if off else ""))
    extra = [o for o in nodes if o.startswith("col_") and o not in park["boxes"]]
    say(not extra, "park.glb has no collider the contract does not name%s" % ((": " + ", ".join(extra)) if extra else ""))
    rect = park["rect"]
    out = [n for n, (lo, hi) in street.found.items() if lo[0] < rect["minX"] - 1e-3 or hi[0] > rect["maxX"] + 1e-3 or lo[2] < rect["minZ"] - 1e-3 or hi[2] > rect["maxZ"] + 1e-3]
    say(not out, "every box stands inside the park's rect%s" % ((": not " + ", ".join(out)) if out else ""))
    tops = sorted(n for n, (lo, hi) in street.found.items() if 0.12 <= hi[1] <= REACH and lo[1] < 0.02)
    say(len(tops) >= 4, "%d things are low enough to stand on (top at or under %.2f m): %s" % (len(tops), REACH, ", ".join(tops)))

    # The district: its walk lies inside its bounds, a rect of the side lane reaches it, and it is read
    # before a guest in the lane can be nearer than the alley's own model reaches.
    walk = district["walk"][0]
    say(all(inside(district["bounds"], x, z) for x in (walk["minX"], walk["maxX"]) for z in (walk["minZ"], walk["maxZ"])), "the district's walk lies inside its bounds")
    say(abs(walk["minX"] - rect["minX"] - 0.8) < 1e-6 and abs(rect["maxZ"] - walk["maxZ"] - 0.8) < 1e-6, "the walk ends at the hedge's inner face, 0.8 m in from the rect")
    lane = world["sideLane"]["walk"]
    say(all(inside(district["bounds"], (r["minX"] + r["maxX"]) / 2, r["maxZ"] - 0.1) for r in lane), "the side lane and the passage are inside what the district is read around")
    far_spawn = district["bounds"]["minZ"] - max(world["spawnZ"])
    say(far_spawn > district["near"], "no guest first stands within near of it: the last spawn row is %.2f m off, near is %.1f" % (far_spawn, district["near"]))

    # The field.
    field = park["field"]
    say(field["maxX"] - field["minX"] >= 14 and field["maxZ"] - field["minZ"] >= 14, "the field is %.1f m by %.1f m" % (field["maxX"] - field["minX"], field["maxZ"] - field["minZ"]))
    hit = [n for n, lo, hi in street.boxes if lo[0] < field["maxX"] and hi[0] > field["minX"] and lo[2] < field["maxZ"] and hi[2] > field["minZ"] and hi[1] > 0.02]
    say(not hit, "no collider reaches into the field%s" % ((": " + ", ".join(hit)) if hit else ""))
    high, cells, x = 0.0, 0, field["minX"] + 0.1
    while x < field["maxX"]:
        z = field["minZ"] + 0.1
        while z < field["maxZ"]:
            got = street.tree.ray_cast(bl((x, 2.5, z)), bl((0, -1, 0)))
            high = max(high, 2.5 - got[3]) if got[0] is not None else high
            cells += street.reachable(x, z)
            z += 0.4
        x += 0.4
    say(high < 0.02, "nothing stands on the field or hangs over it below 2.5 m (the highest thing under that height is %.3f m up)" % high)
    say(cells == round((field["maxX"] - field["minX"]) / 0.4 + 0.49) * round((field["maxZ"] - field["minZ"]) / 0.4 + 0.49), "every point of the field can be walked to from the spawn (%d sampled)" % cells)

    # 깡통차기: the circle round the middle of the field, the pen beside it, and the chalk of both on the ground.
    circle, pen = park["kankeri"]["circle"], park["kankeri"]["pen"]
    cx, cz, cr = circle["x"], circle["z"], circle["radius"]
    say(abs(cx - park["spots"]["field"][0]) < 0.011 and abs(cz - park["spots"]["field"][2]) < 0.011, "the can's circle is round the middle of the field")
    say(inside(field, cx, cz, cr + 1.0), "the circle lies on the field with a metre of field round it (radius %.1f m)" % cr)
    say(all(inside(field, x, z, 0.5) for x in (pen["minX"], pen["maxX"]) for z in (pen["minZ"], pen["maxZ"])), "the pen lies on the field")
    gap = math.hypot(max(pen["minX"] - cx, 0, cx - pen["maxX"]), max(pen["minZ"] - cz, 0, cz - pen["maxZ"])) - cr
    say(0.3 <= gap <= 1.5, "the pen is beside the circle and not on it: %.2f m from its line" % gap)
    say(pen["maxX"] - pen["minX"] >= 2.2 and pen["maxZ"] - pen["minZ"] >= 1.8, "the pen holds nine caught guests: %.1f m by %.1f m" % (pen["maxX"] - pen["minX"], pen["maxZ"] - pen["minZ"]))

    def chalk(x, z):
        got = street.tree.ray_cast(bl((x, 1.0, z)), bl((0, -1, 0)))
        return got[0] is not None and 1.0 - got[3] > 0.003

    ring = [(cx + cr * math.cos(2 * math.pi * (i + 0.5) / 40), cz + cr * math.sin(2 * math.pi * (i + 0.5) / 40)) for i in range(40)]
    edge = [(pen["minX"] + (pen["maxX"] - pen["minX"]) * t, z) for t in (0.2, 0.5, 0.8) for z in (pen["minZ"], pen["maxZ"])] + [(x, pen["minZ"] + (pen["maxZ"] - pen["minZ"]) * t) for t in (0.2, 0.5, 0.8) for x in (pen["minX"], pen["maxX"])]
    say(all(chalk(x, z) for x, z in ring), "the circle is drawn in chalk all the way round")
    say(all(chalk(x, z) for x, z in edge), "the pen is drawn in chalk on its four sides")
    # The dodgeball court's middle line runs through the circle; either side of it the earth is bare.
    say(not chalk(cx + cr / 2, cz + 0.4) and not chalk(cx - cr / 2, cz - 0.4), "inside the circle the earth is bare but for the court's middle line")

    # ベーゴマ: a chalk ring west of the can, opened at a stand just west of it, on the same ground.
    dohyo, place = park["beigoma"]["dohyo"], park["beigoma"]["stand"]
    bx, bz, br = dohyo["x"], dohyo["z"], dohyo["radius"]
    say(bx + br < cx - cr, "the dohyo sits west of the can's circle, clear of it")
    say(abs(bz - cz) < 1e-6 and abs(br - 2.0) < 1e-6, "the dohyo is the ring west of the can")
    say(math.hypot(place["x"] - bx, place["z"] - bz) > br and math.hypot(place["x"] - bx, place["z"] - bz) - br <= 1.2, "the stand is outside the dohyo and within a throw of its line")
    say(park["beigoma"]["ground"] == park["kankeri"]["ground"], "ベーゴマ is played on the same ground")
    hoop = [(bx + br * math.cos(2 * math.pi * (i + 0.5) / 24), bz + br * math.sin(2 * math.pi * (i + 0.5) / 24)) for i in range(24)]
    say(all(chalk(x, z) for x, z in hoop), "the dohyo is drawn in chalk all the way round")
    say(not chalk(bx, bz), "inside the dohyo the earth is bare")

    # ケイドロ: nothing of its own is drawn. Its jail is the pen, its gate is on the pen's far side from the can, its ground is the walk.
    jail, door, ground = park["keidoro"]["jail"], park["keidoro"]["gate"], park["keidoro"]["ground"]
    say(jail == pen, "the jail of ケイドロ is the pen of 깡통차기")
    say(jail["minX"] < door["x"] < jail["maxX"] and abs(door["z"] - jail["maxZ"]) < 1e-6 and inside(field, door["x"], door["z"], 1.0), "the gate is on the jail's north side, on the field")
    say(math.hypot(door["x"] - cx, door["z"] - cz) >= 3.8, "the gate is %.1f m from the can, so the two games' keys keep apart" % math.hypot(door["x"] - cx, door["z"] - cz))
    say(ground == district["walk"][0], "the ground of ケイドロ is the park inside its fence, the district's walk")
    say(park["kankeri"]["ground"] == ground and park["daruma"]["ground"] == ground, "깡통차기 and だるまさんが転んだ are played on the same ground")

    # だるまさんが転んだ: the post is the north lamp, the line is chalked across the field, the box is beside the post.
    post, start, box = park["daruma"]["post"], park["daruma"]["line"], park["daruma"]["box"]
    lamp = park["boxes"]["col_park_lamp_north"]
    say(lamp["minX"] < post["x"] < lamp["maxX"] and lamp["minZ"] < post["z"] < lamp["maxZ"], "the post of だるまさんが転んだ is the north lamp")
    stand = (park["daruma"]["stand"]["x"], park["daruma"]["stand"]["z"])
    say(math.hypot(stand[0] - post["x"], stand[1] - post["z"]) <= 1.3 and abs(stand[0] - post["x"]) >= 0.8, "the 술래 stands within two steps of the post and to its side, so the pole is not behind them when they turn")
    say(inside(field, stand[0], stand[1]) and street.clearance(*stand)[0] >= AVATAR_RADIUS, "the 술래 stands on the field at the post, clear of it by %.2f m" % street.clearance(*stand)[0])
    run = stand[1] - start["z"]
    say(10 <= run <= 12, "the start line is %.1f m from where the 술래 stands" % run)
    say(abs(start["minX"] - field["minX"]) < 1e-6 and abs(start["maxX"] - field["maxX"]) < 1e-6 and field["minZ"] < start["z"] < field["maxZ"], "the start line runs across the whole field")
    say(all(chalk(start["minX"] + (start["maxX"] - start["minX"]) * (i + 0.5) / 20, start["z"]) for i in range(20)), "the start line is drawn in chalk all the way across")
    say(all(inside(field, x, z, 0.05) for x in (box["minX"], box["maxX"]) for z in (box["minZ"], box["maxZ"])), "the box of the caught lies on the field")
    say(box["maxX"] - box["minX"] >= 2.4 - 1e-6 and box["maxZ"] - box["minZ"] >= 1.2, "the box holds nine caught guests: %.1f m by %.1f m" % (box["maxX"] - box["minX"], box["maxZ"] - box["minZ"]))
    beside = math.hypot(max(box["minX"] - stand[0], 0, stand[0] - box["maxX"]), max(box["minZ"] - stand[1], 0, stand[1] - box["maxZ"]))
    say(0.5 <= beside <= 2.0, "the box is beside the post and not under the 술래: %.2f m from where they stand" % beside)
    sides = [(box["minX"] + (box["maxX"] - box["minX"]) * t, z) for t in (0.2, 0.5, 0.8) for z in (box["minZ"], box["maxZ"])] + [(x, box["minZ"] + (box["maxZ"] - box["minZ"]) * t) for t in (0.2, 0.5, 0.8) for x in (box["minX"], box["maxX"])]
    say(all(chalk(x, z) for x, z in sides), "the box is drawn in chalk on its four sides")

    # The spots and the hiding places.
    middle = Vector((park["spots"]["field"][0], EYE, park["spots"]["field"][2]))
    for group in ("spots", "hides"):
        for name, (x, _, z) in park[group].items():
            gap, box = street.clearance(x, z)
            say(street.reachable(x, z), "%s.%s (%.2f, %.2f) can be walked to from the spawn; nearest box %s at %.2f m" % (group, name, x, z, box, gap))
            say(inside(walk, x, z, AVATAR_RADIUS), "%s.%s is on the park's own ground" % (group, name))
    for name, (x, _, z) in park["hides"].items():
        seen = [y for y in (0.3, 0.9, 1.5, 1.7) if street.sees(middle, (x, y, z))]
        say(not seen, "hides.%s is out of sight from the middle of the field%s" % (name, (" (seen at %s m)" % ", ".join("%.1f" % y for y in seen)) if seen else ""))
    say(len(park["hides"]) >= 5, "%d hiding places" % len(park["hides"]))

    # Two ways round every large thing: a ring of open ground right round its boxes.
    for name, cols in park["large"].items():
        los = [street.found[c][0] for c in cols if c in street.found]
        his = [street.found[c][1] for c in cols if c in street.found]
        if len(los) != len(cols):
            say(False, "large.%s names boxes the file has" % name)
            continue
        m = AVATAR_RADIUS + 0.12
        x0, x1 = min(p[0] for p in los) - m, max(p[0] for p in his) + m
        z0, z1 = min(p[2] for p in los) - m, max(p[2] for p in his) + m
        ring, blocked = [], 0
        n = 0
        t = 0.0
        while t <= 1.0:
            ring += [(x0 + (x1 - x0) * t, z0), (x0 + (x1 - x0) * t, z1), (x0, z0 + (z1 - z0) * t), (x1, z0 + (z1 - z0) * t)]
            t += 0.02
        for (x, z) in ring:
            n += 1
            blocked += not street.reachable(x, z)
        say(blocked == 0, "large.%s has open ground all the way round it (%d of %d ring points blocked)" % (name, blocked, n))

    # The lamps.
    for name in park["lights"]:
        node = nodes.get(name)
        at = game(node.matrix_world.translation) if node else None
        say(node is not None and "color" in node and street.nearest(at) < 0.3, "%s sits in a visible lamp" % name)
    say(len([n for n in nodes if n.startswith("light_")]) == len(park["lights"]), "park.glb has no lamp the contract does not name")

    # Out of sight from the alley run: no straight line from where a guest or their camera can be in the
    # run, at head height or from the top of the camera's reach, gets to anything of the park.
    run = world["alleyRun"]
    targets = [(x, y, z) for x in (rect["minX"] + 1, (rect["minX"] + rect["maxX"]) / 2, park["gate"]["minX"] + 1.3, rect["maxX"] - 1) for z in (rect["minZ"] + 1, rect["minZ"] + 8, (rect["minZ"] + rect["maxZ"]) / 2, rect["maxZ"] - 1) for y in (0.3, 2.0, 4.3, 6.6)]
    leaks, rays = [], 0
    for ex in (run["minX"] + 0.1, -1.2, 0.0, 1.2, run["maxX"] - 0.1):
        for ez in (2.0, 12.0, 19.0, 22.0, 23.5, 24.5, 25.4, run["maxZ"] - 0.02):
            for ey in (EYE, 4.3):
                for target in targets:
                    rays += 1
                    if street.sees((ex, ey, ez), target):
                        leaks.append("(%.1f, %.1f, %.1f) to (%.1f, %.1f, %.1f)" % (ex, ey, ez, *target))
    say(not leaks, "nothing of the park shows from the alley run (%d of %d sight lines get through%s)" % (len(leaks), rays, (": " + "; ".join(leaks[:6])) if leaks else ""))
    budget = 80_000
    say(tris <= budget, "park.glb draws %d triangles, budget %d" % (tris, budget))

    print("\n".join(lines), flush=True)
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "park.txt"), "w") as fh:
        fh.write("\n".join(lines) + "\n")
    if wrong:
        raise SystemExit("world.park does not hold: " + "; ".join(wrong))


def render(objs, park_objs):
    """The park from straight above under a flat white sky, its colliders in red."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 16
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.6
    scene.world = world
    red = bpy.data.materials.new("col_show")
    red.use_nodes = True
    bsdf = next(n for n in red.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (1, 0.05, 0.05, 1)
    bsdf.inputs["Emission Color"].default_value = (1, 0.05, 0.05, 1)
    bsdf.inputs["Emission Strength"].default_value = 2.0
    bsdf.inputs["Alpha"].default_value = 0.5
    red.surface_render_method = "BLENDED"
    for obj in objs.values():
        if obj.name.startswith("col_"):
            if obj.name in park_objs:
                obj.data = obj.data.copy()
                obj.data.materials.clear()
                obj.data.materials.append(red)
            else:
                obj.hide_render = True
        if obj.name in ("backdrop", "wires", "dress_overhead", "far_flank"):
            obj.hide_render = True
    rect = CONTRACT["world"]["park"]["rect"]
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 44
    cx, cz = (rect["minX"] + rect["maxX"]) / 2, (rect["minZ"] + rect["maxZ"]) / 2 - 4
    cam.location = bl((cx, 60.0, cz))
    cam.rotation_euler = (0, 0, 0)
    cam.data.clip_start = 60 - 5.5
    cam.data.clip_end = 80
    scene.render.resolution_x, scene.render.resolution_y = 1400, 1400
    scene.render.filepath = os.path.join(OUT, "plan.png")
    bpy.ops.render.render(write_still=True)
    print("wrote", scene.render.filepath, flush=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    objs = {}
    for name in ("alley", "yatai", "festival"):
        objs.update(load(name))
    park = load("park")
    objs.update(park)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in park.values() if o.type == "MESH" and not o.name.startswith("col_"))
    street = Map(objs, park)
    check(street, park, tris)
    if "check" not in ARGS:
        render(objs, park)


main()
