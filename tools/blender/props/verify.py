"""Looks at the exported props.glb: every prop from two sides, the signs from 5 m, the cat's clips
and its blink, and the cat, the snowman and the can where shared/contract.json world.play puts them
in the alley, beside a guest for scale. Writes JPEG sheets to assets-src/renders/props/.

Usage: tools/blender/run.sh tools/blender/props/verify.py [-- props signs cat alley] [--out DIR]"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
MODELS = os.path.join(ROOT, "public", "models")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = ARGS[ARGS.index("--out") + 1] if "--out" in ARGS else os.path.join(ROOT, "assets-src", "renders", "props")
WANT = [a for a in ARGS if not a.startswith("--") and a != OUT] or ["props", "signs", "cat", "alley"]
CONTRACT = json.load(open(os.path.join(ROOT, "shared", "contract.json")))
FPS = 30
# The client's follow camera: 54 degrees of vertical view.
GAME_FOV = math.radians(54)
GAIN = 2.6 * 4 * math.pi


def bl(p):
    """Game axes (+Y up, +Z front) to Blender's."""
    return Vector((p[0], -p[2], p[1]))


def fresh(resolution, samples=32, transform="Standard", sky=((0.11, 0.115, 0.15), 1.0)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = samples
    scene.render.resolution_x, scene.render.resolution_y = resolution
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = transform
    world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (*sky[0], 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = sky[1]
    scene.world = world
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.clip_start = 0.01
    cam.data.clip_end = 300
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam


def load(name):
    """Imports a model and returns its new objects by name."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, name + ".glb"))
    return {o.name: o for o in set(bpy.data.objects) - before}


def area(name, location, energy, colour, size, target):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.color, data.size = energy, colour, size
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = bl(location)
    obj.rotation_euler = (bl(target) - bl(location)).to_track_quat("-Z", "Y").to_euler()
    return obj


def studio(scale=1.0):
    """The cart's light in small: a warm key, a soft fill, a cool rim from behind."""
    s = scale
    area("key_warm", (-1.3 * s, 2.0 * s, 1.9 * s), 300 * s * s, (1.0, 0.76, 0.5), 1.2 * s, (0, 0, 0))
    area("fill", (1.8 * s, 0.9 * s, 2.2 * s), 120 * s * s, (0.9, 0.88, 1.0), 2.0 * s, (0, 0, 0))
    area("rim_cool", (1.5 * s, 1.8 * s, -2.2 * s), 380 * s * s, (0.45, 0.62, 1.0), 1.0 * s, (0, 0, 0))


def aim(cam, pos, target, lens=None, fov=None):
    cam.location = bl(pos)
    cam.rotation_euler = (bl(target) - bl(pos)).to_track_quat("-Z", "Y").to_euler()
    if fov:
        cam.data.sensor_fit = "VERTICAL"
        cam.data.angle_y = fov
    elif lens:
        cam.data.lens = lens


def orbit(cam, centre, azimuth, elevation, distance, lens=70):
    """Azimuth 0 looks at the front (+Z side), positive goes round to the model's left (+X)."""
    a, e = math.radians(azimuth), math.radians(elevation)
    pos = Vector(centre) + Vector((math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))) * distance
    aim(cam, pos, centre, lens=lens)


def render(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


def pixels(path):
    image = bpy.data.images.load(path)
    w, h = image.size
    data = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    return data.reshape(h, w, 4)


def sheet(paths, columns, out, gap=4):
    tiles = [pixels(p) for p in paths]
    h, w, _ = tiles[0].shape
    rows = math.ceil(len(tiles) / columns)
    canvas = np.full((rows * h + (rows - 1) * gap, columns * w + (columns - 1) * gap, 4), 0.03, np.float32)
    canvas[..., 3] = 1
    for i, tile in enumerate(tiles):
        row, col = divmod(i, columns)
        y = (rows - 1 - row) * (h + gap)
        canvas[y:y + h, col * (w + gap):col * (w + gap) + w] = tile
    image = bpy.data.images.new("sheet", canvas.shape[1], canvas.shape[0], alpha=False)
    image.pixels.foreach_set(canvas.ravel())
    image.filepath_raw = out
    image.file_format = "JPEG"
    bpy.context.scene.render.image_settings.quality = 80
    image.save()
    bpy.data.images.remove(image)
    for p in paths:
        os.remove(p)
    print("wrote", out, flush=True)


def family(obj):
    return [obj] + list(obj.children_recursive)


def world_box(objs):
    """(lo, hi) in game axes of the meshes among `objs`, as they are posed now."""
    deps = bpy.context.evaluated_depsgraph_get()
    pts = []
    for obj in objs:
        if obj.type != "MESH":
            continue
        ev = obj.evaluated_get(deps)
        mesh = ev.to_mesh()
        co = np.empty(len(mesh.vertices) * 3, np.float64)
        mesh.vertices.foreach_get("co", co)
        ev.to_mesh_clear()
        m = np.array(obj.matrix_world)
        p = co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
        pts.append(np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1))
    pts = np.concatenate(pts)
    return pts.min(0), pts.max(0)


def show_only(tops, keep):
    for top in tops.values():
        for obj in family(top):
            obj.hide_render = top.name not in keep


def tops_of(objs):
    """The props by name. The importer adds an `Icosphere` to draw bones with; it is not in the file."""
    return {name: o for name, o in objs.items() if o.parent is None and not name.startswith("Icosphere")}


def play(arm, name):
    data = arm.animation_data or arm.animation_data_create()
    for track in list(data.nla_tracks):
        data.nla_tracks.remove(track)
    action = next((a for a in bpy.data.actions if a.name == name or a.name.startswith(name + "_")), None) if name else None
    data.action = action
    if action is not None:
        slot = next((s for s in action.slots if s.target_id_type in ("OBJECT", "UNSPECIFIED")), None)
        if slot is not None:
            data.action_slot = slot
    return action


def set_time(t):
    frame = t * FPS
    bpy.context.scene.frame_set(int(math.floor(frame)), subframe=frame - math.floor(frame))
    bpy.context.view_layer.update()


def blink(objs, value):
    """Sets the cat's `blink` morph, 0 open to 1 shut."""
    for obj in objs.values():
        if obj.type == "MESH" and obj.data.shape_keys and "blink" in obj.data.shape_keys.key_blocks:
            obj.data.shape_keys.key_blocks["blink"].value = value


def ground(size=3.0, colour=(0.05, 0.05, 0.06)):
    mesh = bpy.data.meshes.new("ground")
    s = size
    mesh.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    mat = bpy.data.materials.new("ground")
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*colour, 1)
    bsdf.inputs["Roughness"].default_value = 0.6
    mesh.materials.append(mat)
    obj = bpy.data.objects.new("ground", mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


# ---------------------------------------------------------------- every prop, two sides

def shoot_props():
    scene, cam = fresh((360, 360))
    objs = load("props")
    tops = tops_of(objs)
    studio(0.5)
    floor = ground()
    paths, report = [], []
    for name in sorted(tops):
        show_only(tops, {name})
        set_time(0)
        lo, hi = world_box(family(tops[name]))
        centre, size = (lo + hi) / 2, hi - lo
        report.append("%-14s size %.3f x %.3f x %.3f m, box y %.3f..%.3f, z %.3f..%.3f" % (
            name, size[0], size[1], size[2], lo[1], hi[1], lo[2], hi[2]))
        floor.location = (0, 0, min(lo[1], 0.0) - 0.0005)
        floor.hide_render = bool(lo[1] < -0.01)
        distance = max(size) * 3.6 + 0.06
        for k, azimuth in enumerate((28, 208)):
            orbit(cam, centre, azimuth, 16, distance)
            paths.append(render(os.path.join(OUT, "_%s_%d.png" % (name, k))))
    for n in range(0, len(paths), 12):
        sheet(paths[n:n + 12], 6, os.path.join(OUT, "props_%d.jpg" % (n // 12 + 1)))
    print("\n".join(report), flush=True)
    return report


def shoot_snowman_stages():
    scene, cam = fresh((360, 480))
    objs = load("props")
    tops = tops_of(objs)
    show_only(tops, {"snowman"})
    studio(1.0)
    ground()
    paths = []
    for stage in (1, 2, 3):
        for part in (1, 2, 3):
            objs["snowman_%d" % part].hide_render = part > stage
        for k, azimuth in enumerate((20, 200)):
            orbit(cam, (0, 0.45, 0), azimuth, 12, 3.4, lens=70)
            paths.append(render(os.path.join(OUT, "_snowman_%d_%d.png" % (stage, k))))
    sheet(paths, 6, os.path.join(OUT, "snowman_stages.jpg"))


# ---------------------------------------------------------------- the signs from 5 m

def shoot_signs():
    """The three signs over a fist 5 m from the game's camera on a 1280 x 720 screen: the frame is
    the middle 320 x 180 of that screen, enlarged three times."""
    scene, cam = fresh((1280, 720), samples=16)
    objs = load("props")
    tops = tops_of(objs)
    signs = ("sign_rock", "sign_scissors", "sign_paper")
    show_only(tops, set(signs))
    for i, name in enumerate(signs):
        tops[name].location = bl(((i - 1) * 0.5, 1.5, 0))
    area("lantern", (0.5, 2.4, 2.5), 60, (1.0, 0.7, 0.4), 0.6, (0, 1.5, 0))
    aim(cam, (0, 1.5, 5.0), (0, 1.5, 0), fov=GAME_FOV)
    scene.render.use_border = True
    scene.render.use_crop_to_border = True
    scene.render.border_min_x, scene.render.border_max_x = 0.375, 0.625
    scene.render.border_min_y, scene.render.border_max_y = 0.375, 0.625
    scene.render.resolution_percentage = 300
    path = render(os.path.join(OUT, "_signs.png"))
    sheet([path], 1, os.path.join(OUT, "signs_5m.jpg"))


# ---------------------------------------------------------------- the cat

CAT_TIMES = {
    "sit_idle": [0.0, 0.75, 1.45, 2.25, 3.0, 4.3],
    "look": [0.0, 0.8, 1.3, 2.3, 2.9, 3.6],
    "purr": [0.0, 0.4, 0.8, 1.2, 1.6, 2.0],
    "stretch": [0.0, 0.7, 1.3, 1.8, 2.6, 3.3],
}


def shoot_cat():
    scene, cam = fresh((330, 330))
    objs = load("props")
    tops = tops_of(objs)
    show_only(tops, {"cat"})
    studio(0.6)
    ground()
    arm = tops["cat"]
    centre = (-0.01, 0.17, 0.04)
    face = (0.0, 0.275, 0.17)

    play(arm, None)
    set_time(0)
    paths = []
    for azimuth, elevation in ((0, 8), (40, 14), (90, 8), (180, 12), (-50, 30), (0, 55)):
        orbit(cam, centre, azimuth, elevation, 1.15)
        paths.append(render(os.path.join(OUT, "_cat_turn_%d_%d.png" % (azimuth, elevation))))
    sheet(paths, 6, os.path.join(OUT, "cat_turnaround.jpg"))

    paths = []
    for value in (0.0, 0.5, 1.0):
        blink(objs, value)
        orbit(cam, face, 12, 4, 0.36)
        paths.append(render(os.path.join(OUT, "_cat_face_%d.png" % round(value * 10))))
    blink(objs, 0.0)
    orbit(cam, face, 62, 6, 0.36)
    paths.append(render(os.path.join(OUT, "_cat_face_side.png")))
    sheet(paths, 4, os.path.join(OUT, "cat_face.jpg"))

    for clip, times in CAT_TIMES.items():
        if play(arm, clip) is None:
            raise SystemExit("props.glb has no clip " + clip)
        blink(objs, 1.0 if clip == "purr" else 0.0)
        paths = []
        for azimuth in (-35, -115) if clip != "look" else (0, -150):
            for t in times:
                set_time(t)
                orbit(cam, centre, azimuth, 14, 1.15)
                paths.append(render(os.path.join(OUT, "_cat_%s_%d_%d.png" % (clip, azimuth, round(t * 100)))))
        sheet(paths, 6, os.path.join(OUT, "cat_%s.jpg" % clip))
    blink(objs, 0.0)

    # How far the game may turn the head on its own bone: the face must stay whole at the limit.
    play(arm, None)
    set_time(0)
    head, neck = arm.pose.bones["Head"], arm.pose.bones["Neck"]
    paths = []
    for yaw, pitch in ((-60, 0), (-30, 0), (0, 0), (30, 0), (60, 0), (0, -25), (0, 20), (60, -20)):
        for bone, share in ((neck, 0.4), (head, 0.6)):
            bone.rotation_mode = "XYZ"
            bone.rotation_euler = (math.radians(pitch) * share, math.radians(yaw) * share, 0)
        bpy.context.view_layer.update()
        orbit(cam, centre, 0, 10, 1.15)
        paths.append(render(os.path.join(OUT, "_cat_head_%d_%d.png" % (yaw, pitch))))
    sheet(paths, 4, os.path.join(OUT, "cat_head_range.jpg"))


# ---------------------------------------------------------------- in the alley

AVATAR_RADIUS = 0.27      # src/config.js AVATAR.radius
# The cat as cat.py builds it, in its own axes: the middle of its seat, the top of its head, its half sizes.
CAT_SEAT = (-0.013, 0.068)
CAT_HEAD_TOP = (0.0, 0.31, 0.12)
CAT_HALF = (0.125, 0.15)
# Where crouch_idle carries the stroking hand, from the guest's root: (left, up, ahead from..to).
PET_HAND = (0.06, 0.32, 0.33, 0.42)


def alley_scene(resolution=(900, 560)):
    scene, cam = fresh(resolution, samples=24, transform="AgX", sky=((0.045, 0.06, 0.14), 0.22))
    scene.eevee.use_raytracing = True
    world = {}
    for name in ("alley", "yatai", "festival"):
        world.update(load(name))
    for mat in bpy.data.materials:
        if mat.name.startswith("M_puddle"):
            mat.surface_render_method = "DITHERED"
    for obj in list(world.values()):
        if obj.name.startswith("col_"):
            obj.hide_render = True
        if obj.name.startswith("light_"):
            data = bpy.data.lights.new(obj.name, "POINT")
            data.color = tuple(obj["color"])
            data.energy = float(obj["intensity"]) * GAIN
            data.shadow_soft_size = 0.06
            data.use_custom_distance = True
            data.cutoff_distance = float(obj["range"]) * 1.3
            lamp = bpy.data.objects.new("L_" + obj.name, data)
            lamp.matrix_world = obj.matrix_world
            scene.collection.objects.link(lamp)
    return scene, cam, world


def turned(yaw, x, z):
    """A point of a model's own ground plane, turned by the model's yaw."""
    return Vector((x * math.cos(yaw) + z * math.sin(yaw), 0.0, -x * math.sin(yaw) + z * math.cos(yaw)))


def facing(yaw):
    return turned(yaw, 0.0, 1.0)


class Street:
    """What the game's walking code knows of the place, plus rays against what is drawn."""

    def __init__(self, world):
        from mathutils.bvhtree import BVHTree
        bpy.context.view_layer.update()
        self.boxes = []
        verts, polys = [], []
        for obj in world.values():
            if obj.type != "MESH":
                continue
            if obj.name.startswith("col_"):
                pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
                lo = (min(p.x for p in pts), min(p.z for p in pts), min(-p.y for p in pts))
                hi = (max(p.x for p in pts), max(p.z for p in pts), max(-p.y for p in pts))
                # A walk (src/world/physics.js slide) passes boxes that do not reach walking height.
                if lo[1] <= 1.7 and hi[1] >= 0.12:
                    self.boxes.append((obj.name, lo, hi))
            elif obj.name not in ("backdrop", "wires", "dress_overhead"):
                base = len(verts)
                verts.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
                polys.extend([base + i for i in p.vertices] for p in obj.data.polygons)
        self.tree = BVHTree.FromPolygons(verts, polys)
        spec = CONTRACT["world"]
        self.pocket, self.run = spec["pocket"], spec["alleyRun"]
        self.reached = self.flood((0.0, sum(spec["spawnZ"]) / 2))

    def clearance(self, x, z):
        best = (9.0, "")
        for name, lo, hi in self.boxes:
            d = math.hypot(max(lo[0] - x, 0, x - hi[0]), max(lo[2] - z, 0, z - hi[2]))
            if d < best[0]:
                best = (d, name)
        return best

    def open(self, x, z, radius=AVATAR_RADIUS):
        """Whether an avatar may stand at (x, z): inside the pocket or the alley run (clampToStreet) and out of every box."""
        p, a = self.pocket, self.run
        in_run = a["minX"] + radius <= x <= a["maxX"] - radius and p["maxZ"] - radius < z <= a["maxZ"] - radius
        in_pocket = p["minX"] + radius <= x <= p["maxX"] - radius and p["minZ"] + radius <= z <= p["maxZ"] - radius
        return (in_run or in_pocket) and self.clearance(x, z)[0] >= radius - 1e-6

    def flood(self, start, step=0.05):
        """The cells an avatar can walk to from `start`."""
        key = lambda x, z: (round(x / step), round(z / step))
        seen = {key(*start)}
        stack = [key(*start)]
        while stack:
            i, j = stack.pop()
            for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                cell = (i + di, j + dj)
                if cell not in seen and self.open(cell[0] * step, cell[1] * step):
                    seen.add(cell)
                    stack.append(cell)
        self.step = step
        return seen

    def reachable(self, x, z):
        return self.open(x, z) and (round(x / self.step), round(z / self.step)) in self.reached

    def below(self, x, y, z):
        """Height of the first surface under (x, y, z)."""
        hit = self.tree.ray_cast(bl((x, y, z)), Vector((0, 0, -1)))
        return hit[0].z if hit[0] is not None else None

    def above(self, x, y, z, reach=8.0):
        hit = self.tree.ray_cast(bl((x, y, z)), Vector((0, 0, 1)), reach)
        return hit[0].z if hit[0] is not None else None

    def along(self, origin, direction, reach=3.0):
        hit = self.tree.ray_cast(bl(origin), bl(direction), reach)
        return Vector((hit[0].x, hit[0].z, -hit[0].y)) if hit[0] is not None else None

    def sees(self, eye, point):
        """Whether nothing drawn stands between two points."""
        gap = Vector(point) - Vector(eye)
        return self.along(eye, gap.normalized(), gap.length - 0.06) is None

    def eye(self, centre, subject, other, distance, heights, bearings):
        """A camera place `distance` from `centre` on one of `bearings` (yaw as seen from the centre) that
        stands in the open, sees `subject`, and does not have `other` (a guest's root) in the way."""
        for reach in (distance, distance * 0.8, distance * 1.25):
            for height in heights:
                for bearing in bearings:
                    eye = Vector((centre.x + math.sin(bearing) * reach, height, centre.z + math.cos(bearing) * reach))
                    line = Vector((subject.x - eye.x, 0, subject.z - eye.z))
                    to_other = Vector((other.x - eye.x, 0, other.z - eye.z))
                    t = min(max(to_other.dot(line) / line.length_squared, 0.0), 1.0)
                    if self.open(eye.x, eye.z, 0.15) and self.sees(eye, subject) and (to_other - line * t).length > 0.3:
                        return eye
        raise SystemExit("no camera place sees (%.2f, %.2f, %.2f)" % tuple(subject))


def check_play(street):
    """Holds world.play against the models. Returns the lines of a report; raises on a broken promise."""
    spec = CONTRACT["world"]["play"]
    lines, wrong = [], []

    def say(ok, text):
        lines.append(("ok   " if ok else "FAIL ") + text)
        if not ok:
            wrong.append(text)

    def walk_to(label, at):
        gap, box = street.clearance(at[0], at[2])
        say(street.reachable(at[0], at[2]), "%s (%.2f, %.2f) can be walked to; nearest box %s at %.2f m" % (label, at[0], at[2], box, gap))

    vend = spec["vending"]
    walk_to("vending stand", vend["stand"]["at"])
    stand = Vector(vend["stand"]["at"])
    for key in ("press", "port"):
        point = Vector(vend[key])
        hit = street.along((stand.x, point.y, point.z), facing(vend["stand"]["yaw"]))
        say(hit is not None and abs(hit.x - point.x) < 0.04, "vending %s is on the machine's front: ray lands at x %.3f, contract says %.3f" % (
            key, hit.x if hit else float("nan"), point.x))
    to_machine = Vector(vend["press"]) - stand
    say(facing(vend["stand"]["yaw"]).dot(Vector((to_machine.x, 0, to_machine.z)).normalized()) > 0.9, "vending stand faces the machine")

    bench = spec["bench"]
    for i, seat in enumerate(bench["seats"]):
        top = street.below(seat["at"][0], 1.0, seat["at"][2])
        say(top is not None and abs(top - bench["seatHeight"]) < 0.015, "bench seat %d top is at %.3f m, contract says %.2f" % (i, top or -1, bench["seatHeight"]))
        walk_to("bench seat %d approach" % i, seat["approach"])
        ahead = Vector(seat["at"]) + facing(seat["yaw"]) * 0.36
        say(abs(street.below(ahead.x, 0.3, ahead.z) or 9) < 0.02, "bench seat %d has ground for the feet at (%.2f, %.2f)" % (i, ahead.x, ahead.z))

    for perch in spec["catPerches"]:
        at, yaw = Vector(perch["at"]), perch["yaw"]
        name = "perch " + perch["id"]
        seat = at + turned(yaw, *CAT_SEAT)
        top = street.below(seat.x, at.y + 0.25, seat.z)
        say(top is not None and abs(top - perch["height"]) < 0.015 and abs(at.y - perch["height"]) < 1e-6,
            "%s surface is at %.3f m, contract says %.2f" % (name, top if top is not None else -1, perch["height"]))
        held = 0
        for sx, sz in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            corner = seat + turned(yaw, sx * CAT_HALF[0] * 0.7, sz * CAT_HALF[1] * 0.7)
            under = street.below(corner.x, at.y + 0.25, corner.z)
            held += under is not None and abs(under - perch["height"]) < 0.03
        say(held == 4, "%s holds the cat's seat (%d of 4 corners on the surface)" % (name, held))
        roof = street.above(seat.x, at.y + 0.45, seat.z)
        say(roof is not None, "%s is out of the weather: %s" % (name, "open sky above" if roof is None else "cover at %.2f m" % roof))
        say(math.hypot(at.x, at.z - 0.5) < 8.0, "%s is %.1f m from the cart" % (name, math.hypot(at.x, at.z - 0.5)))
        if perch["pet"]:
            walk_to(name + " pet spot", perch["pet"]["at"])
            root, g = Vector(perch["pet"]["at"]), perch["pet"]["yaw"]
            head = at + turned(yaw, CAT_HEAD_TOP[0], CAT_HEAD_TOP[2])
            left = turned(g, 1.0, 0.0)
            near, far = (root + left * PET_HAND[0] + facing(g) * d for d in PET_HAND[2:])
            mid = (near + far) / 2
            off = min((Vector((p.x - head.x, 0, p.z - head.z))).length for p in (near, mid, far))
            lift = at.y + CAT_HEAD_TOP[1] - PET_HAND[1]
            say(off < 0.05 and abs(lift) < 0.06, "%s: the stroking hand passes %.3f m from the top of the head, which is %.3f m %s the hand" % (
                name, off, abs(lift), "above" if lift > 0 else "below"))
        else:
            say(perch["height"] > 0.6, "%s has no pet spot and is out of a crouching guest's reach at %.2f m" % (name, perch["height"]))

    snow = spec["snowman"]
    at = Vector(snow["at"])
    gap, box = street.clearance(at.x, at.z)
    say(gap >= snow["radius"] + 0.25, "snowman is %.2f m from %s" % (gap, box))
    say(abs(street.below(at.x, 0.5, at.z) or 9) < 0.01 and street.above(at.x, 1.0, at.z) is None, "snowman stands on open ground under open sky")
    canopy = CONTRACT["world"]["canopy"]
    outside = max(canopy["minX"] - at.x, at.x - canopy["maxX"], canopy["minZ"] - at.z, at.z - canopy["maxZ"])
    say(outside >= snow["radius"], "snowman is %.2f m outside the canopy" % outside)
    entry = Vector((0.0, 0.0, CONTRACT["world"]["norenZ"] + 0.55))
    mouth = Vector((0.0, 0.0, CONTRACT["world"]["pocket"]["maxZ"]))
    line = (mouth - entry).normalized()
    off_line = ((at - entry) - line * (at - entry).dot(line)).length
    say(off_line > 1.5, "snowman is %.2f m off the walking line from the mouth to the noren" % off_line)
    walk_to("snowman build spot", snow["build"]["at"])
    to_snow = at - Vector(snow["build"]["at"])
    say(abs(to_snow.length - 0.75) < 0.1 and facing(snow["build"]["yaw"]).dot(to_snow.normalized()) > 0.95,
        "snowman build spot is %.2f m away and faces it" % to_snow.length)

    print("\n".join(lines), flush=True)
    with open(os.path.join(OUT, "world_play.txt"), "w") as fh:
        fh.write("\n".join(lines) + "\n")
    if wrong:
        raise SystemExit("world.play does not hold: " + "; ".join(wrong))


def place(obj, pos, yaw):
    """Puts a model's root at a game position, turned `yaw` radians about +Y (0 faces +Z)."""
    obj.rotation_mode = "XYZ"
    obj.location = bl(pos)
    obj.rotation_euler = (obj.rotation_euler.x, obj.rotation_euler.y, yaw)


def has_clip(name):
    return any(a.name == name or a.name.startswith(name + "_") for a in bpy.data.actions)


def copy_of(top, pos, yaw):
    """A linked copy of a prop and its children at a game position."""
    made = {}
    for obj in family(top):
        made[obj] = obj.copy()
        bpy.context.scene.collection.objects.link(made[obj])
        made[obj].hide_render = False
    for obj, dup in made.items():
        if obj.parent in made:
            dup.parent = made[obj.parent]
    place(made[top], pos, yaw)
    return made[top]


def shoot_alley():
    spec = CONTRACT["world"]["play"]
    scene, cam, world = alley_scene()
    street = Street(world)
    check_play(street)

    props = load("props")
    tops = tops_of(props)
    show_only(tops, {"cat"})
    cat = tops["cat"]
    guest = load("guest_a")
    guest_arm = next(o for o in guest.values() if o.type == "ARMATURE")
    guest_root = guest_arm
    while guest_root.parent is not None:
        guest_root = guest_root.parent

    def fill(name, eye, target, energy=45):
        """A lamp by the camera, so a frame shows the models where the alley's own lamps leave them dark."""
        return area(name, Vector(eye) + Vector((0, 0.5, 0)), energy, (1.0, 0.82, 0.62), 1.2, target)

    paths = []
    for perch in spec["catPerches"]:
        pos, yaw = Vector(perch["at"]), perch["yaw"]
        place(cat, pos, yaw)
        if perch["pet"]:
            stand, turn = Vector(perch["pet"]["at"]), perch["pet"]["yaw"]
            play(cat, "purr")
            blink(props, 1.0)
            play(guest_arm, "crouch_idle" if has_clip("crouch_idle") else "idle")
        else:
            stand = pos + facing(yaw) * 1.3 + turned(yaw, 0.5, 0.0)
            stand.y = 0
            turn = math.atan2(pos.x - stand.x, pos.z - stand.z)
            play(cat, "sit_idle")
            blink(props, 0.0)
            play(guest_arm, "idle")
        place(guest_root, stand, turn)
        set_time(0.6)
        head = pos + turned(yaw, CAT_HEAD_TOP[0], CAT_HEAD_TOP[2]) + Vector((0, CAT_HEAD_TOP[1], 0))
        middle = (pos + stand) / 2 + Vector((0, 0.45 + pos.y * 0.5, 0))
        along = math.atan2(pos.x - stand.x, pos.z - stand.z)
        close = street.eye(middle, head, stand, 2.3, (1.0 + pos.y * 0.5, 1.5 + pos.y * 0.5), [along + math.radians(a) for a in (90, -90, 60, -60, 120, -120, 35, -35)])
        wide = street.eye(pos + Vector((0, 0.5, 0)), head, stand, 4.0, (1.5, 1.9), [yaw + math.radians(a) for a in (20, -20, 50, -50, 0, 80, -80, 120, -120)])
        for k, (eye, lens) in enumerate(((close, 35), (wide, 24))):
            aim(cam, eye, middle if k == 0 else pos + Vector((0, 0.5, 0)), lens=lens)
            lamp = fill("fill_%s_%d" % (perch["id"], k), eye, pos)
            lamp.hide_render = k == 1
            paths.append(render(os.path.join(OUT, "_alley_%s_%d.png" % (perch["id"], k))))
            lamp.hide_render = True
    sheet(paths, 4, os.path.join(OUT, "alley_cat.jpg"))

    # The snowman from a stool and from the alley mouth, the can at the machine, a guest on the bench.
    for obj in family(cat):
        obj.hide_render = True
    paths = []
    snow = spec["snowman"]
    spot = Vector(snow["at"])
    copy_of(tops["snowman"], spot, snow["yaw"])
    place(guest_root, snow["build"]["at"], snow["build"]["yaw"])
    play(guest_arm, "crouch_idle" if has_clip("crouch_idle") else "idle")
    set_time(0.6)
    stool = Vector((CONTRACT["world"]["stoolX"][1], 1.45, CONTRACT["world"]["stoolZ"]))
    for k, (eye, lens) in enumerate(((stool, 26), (Vector((-1.2, 1.5, 4.6)), 30))):
        aim(cam, eye, spot + Vector((0, 0.5, 0)), lens=lens)
        lamp = fill("fill_snow_%d" % k, eye, spot, 70)
        lamp.hide_render = k == 0
        paths.append(render(os.path.join(OUT, "_alley_snowman_%d.png" % k)))
        lamp.hide_render = True

    vend = spec["vending"]
    stand = Vector(vend["stand"]["at"])
    place(guest_root, stand, vend["stand"]["yaw"])
    # hold_can keys the right arm alone: the rest of the body keeps the idle pose it is given first.
    for clip in ("idle", "hold_can"):
        if has_clip(clip):
            play(guest_arm, clip)
            set_time(0.5)
    grip = guest.get("socket_grip_R")
    if grip is not None:
        can = copy_of(tops["can_hot"], (0, 0, 0), 0.0)
        can.parent = grip
        can.matrix_parent_inverse = Matrix.Identity(4)
        # The importer turns both the socket and the can the same way, so the can hangs on it as it is.
        can.location, can.rotation_euler = (0, 0, 0), (0, 0, 0)
    eye = stand + Vector((0.25, 1.4, -1.9))
    aim(cam, eye, stand + Vector((-0.2, 1.0, 0.0)), lens=32)
    fill("fill_vend", eye, stand + Vector((0, 1.1, 0)), 35)
    paths.append(render(os.path.join(OUT, "_alley_vending.png")))

    seat = spec["bench"]["seats"][0]
    place(guest_root, seat["at"], seat["yaw"])
    play(guest_arm, "sit_bench" if has_clip("sit_bench") else "idle")
    set_time(0.5)
    eye = Vector(seat["at"]) + Vector((-2.4, 1.2, 1.5))
    aim(cam, eye, Vector(seat["at"]) + Vector((0, 0.6, -0.2)), lens=30)
    fill("fill_bench", eye, Vector(seat["at"]) + Vector((0, 0.6, 0)), 60)
    paths.append(render(os.path.join(OUT, "_alley_bench.png")))
    sheet(paths, 2, os.path.join(OUT, "alley_spots.jpg"))


def main():
    os.makedirs(OUT, exist_ok=True)
    if "props" in WANT:
        shoot_props()
        shoot_snowman_stages()
    if "signs" in WANT:
        shoot_signs()
    if "cat" in WANT:
        shoot_cat()
    if "alley" in WANT:
        shoot_alley()


main()
