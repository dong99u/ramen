"""Face landmarks and the blink, smile and mouth_open morph targets for a fused generated head."""

import math

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


class Surface:
    def __init__(self, body):
        mesh = body.data
        self.mesh = mesh
        self.tree = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
        image = None
        for node in mesh.materials[0].node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                link = node.inputs["Base Color"].links
                if link and link[0].from_node.type == "TEX_IMAGE":
                    image = link[0].from_node.image
        self.image = image
        if image:
            w, h = image.size
            pixels = np.empty(w * h * 4, dtype=np.float32)
            image.pixels.foreach_get(pixels)
            self.pixels = pixels.reshape(h, w, 4)
        self.uv = mesh.uv_layers.active.data

    def front_hit(self, x, z, y_from=-1.0):
        hit, normal, index, _ = self.tree.ray_cast(Vector((x, y_from, z)), Vector((0, 1, 0)))
        return hit, index

    def colour(self, hit, index):
        poly = self.mesh.polygons[index]
        verts = [self.mesh.vertices[i].co for i in poly.vertices]
        loops = list(poly.loop_indices)
        a, b, c = verts[0], verts[1], verts[2]
        v0, v1, v2 = b - a, c - a, hit - a
        d00, d01, d11, d20, d21 = v0.dot(v0), v0.dot(v1), v1.dot(v1), v2.dot(v0), v2.dot(v1)
        den = d00 * d11 - d01 * d01 or 1e-12
        v = (d11 * d20 - d01 * d21) / den
        w = (d00 * d21 - d01 * d20) / den
        u = 1 - v - w
        uv = self.uv[loops[0]].uv * u + self.uv[loops[1]].uv * v + self.uv[loops[2]].uv * w
        h, wd, _ = self.pixels.shape
        px = self.pixels[int(uv.y % 1.0 * (h - 1)), int(uv.x % 1.0 * (wd - 1))]
        return px[:3]


def find_eye(surface, seed):
    """The eye bone of a generated rig sits up to 3 cm high, so look for the eye itself: the lowest
    dark band in the painted face below the bone, which is the lash line and iris under the brow."""
    xs = seed.x + np.linspace(-0.028, 0.028, 29)
    zs = seed.z + np.linspace(-0.045, 0.008, 54)
    lum = np.full((len(zs), len(xs)), np.nan)
    depth = np.full((len(zs), len(xs)), np.nan)
    for i, z in enumerate(zs):
        for j, x in enumerate(xs):
            hit, index = surface.front_hit(float(x), float(z))
            if hit is None:
                continue
            r, g, b = surface.colour(hit, index)
            lum[i, j] = 0.3 * r + 0.5 * g + 0.2 * b
            depth[i, j] = hit.y
    if np.isnan(lum).all():
        return None
    centre = np.abs(xs - seed.x) < 0.013
    face_depth = np.nanmedian(depth[:, centre])
    on_face = np.abs(depth - face_depth) < 0.013
    skin = np.nanmedian(lum[on_face]) if on_face.any() else np.nanmedian(lum)
    dark = np.where(on_face, np.nan_to_num(np.maximum(0.0, skin - lum)), 0.0)
    rows = np.sort(dark, axis=1)[:, -8:].mean(axis=1)
    rows = np.convolve(rows, np.ones(3) / 3, mode="same")
    strong = rows.max() * 0.55
    best = None
    for i in range(1, len(rows) - 1):
        if rows[i] >= strong and rows[i] >= rows[i - 1] and rows[i] >= rows[i + 1]:
            best = i
            break
    if best is None:
        return None
    box = np.zeros_like(dark)
    for di in range(-4, 5):
        for dj in range(-2, 3):
            box += np.roll(np.roll(dark, di, axis=0), dj, axis=1)
    lo, hi = max(4, best - 6), min(len(zs) - 4, best + 7)
    window = box[lo:hi, 2:-2]
    i, j = np.unravel_index(int(window.argmax()), window.shape)
    hit, _ = surface.front_hit(float(xs[j + 2]), float(zs[i + lo]))
    return hit


def landmarks(body, eyes, overrides=None):
    """Eye, mouth and chin points on the face surface, in armature space."""
    overrides = overrides or {}
    surface = Surface(body)
    out = {}
    for side in ("L", "R"):
        found = find_eye(surface, eyes[side]) if overrides.get("find_eyes", True) else None
        hit, _ = surface.front_hit(eyes[side].x, eyes[side].z)
        out["eye_" + side] = found or hit or eyes[side].copy()
    ipd = (out["eye_L"] - out["eye_R"]).length
    mid_x = (out["eye_L"].x + out["eye_R"].x) / 2 + overrides.get("mid_dx", 0.0)
    eye_z = (out["eye_L"].z + out["eye_R"].z) / 2
    out["ipd"] = ipd

    best, best_z = None, eye_z - ipd
    rows = []
    for i in range(90):
        z = eye_z - ipd * 0.72 - i * ipd * 0.0085
        values = []
        for dx in (-0.14, -0.07, 0.0, 0.07, 0.14):
            hit, index = surface.front_hit(mid_x + dx * ipd, z)
            if hit is None:
                continue
            r, g, b = surface.colour(hit, index)
            values.append(0.3 * r + 0.5 * g + 0.2 * b)
        if not values:
            continue
        rows.append((z, sum(values) / len(values)))
    if rows:
        zs = np.array([r[0] for r in rows])
        lum = np.array([r[1] for r in rows])
        kernel = np.ones(5) / 5
        smoothed = np.convolve(lum, kernel, mode="same")
        local = smoothed - np.convolve(lum, np.ones(31) / 31, mode="same")
        window = (zs < eye_z - ipd * 0.85) & (zs > eye_z - ipd * 1.35)
        if window.any():
            index = int(np.argmin(np.where(window, local, 1e9)))
            best_z = float(zs[index])
    mouth_z = overrides.get("mouth_z", best_z)
    if "mouth_dz" in overrides:
        mouth_z = best_z + overrides["mouth_dz"]
    hit, _ = surface.front_hit(mid_x, mouth_z)
    out["mouth"] = hit
    half = ipd * overrides.get("mouth_half", 0.4)
    for side, sign in (("L", 1), ("R", -1)):
        hit, _ = surface.front_hit(mid_x + sign * half, mouth_z + overrides.get("corner_dz", 0.0))
        out["corner_" + side] = hit
    chin_z = mouth_z - ipd * overrides.get("chin", 0.62)
    hit, _ = surface.front_hit(mid_x, chin_z)
    out["chin"] = hit if hit else Vector((mid_x, out["mouth"].y, chin_z))
    out["mid_x"] = mid_x
    out["eye_half_h"] = ipd * overrides.get("eye_half_h", 0.085)
    out["eye_half_w"] = ipd * overrides.get("eye_half_w", 0.25)
    out["eye_dz"] = overrides.get("eye_dz", 0.0)
    return out


def add_morphs(arm, body, marks, overrides=None):
    overrides = overrides or {}
    mesh = body.data
    n = len(mesh.vertices)
    co = np.empty(n * 3, dtype=np.float64)
    mesh.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    head_group = body.vertex_groups["Head"].index
    head_w = np.zeros(n)
    for v in mesh.vertices:
        for g in v.groups:
            if g.group == head_group:
                head_w[v.index] = g.weight
    head = arm.data.bones["Head"].head_local
    ipd = marks["ipd"]
    front = smooth(head.y + 0.035, head.y - 0.01, co[:, 1]) * smooth(0.3, 0.8, head_w)
    x, y, z = co[:, 0], co[:, 1], co[:, 2]

    if mesh.shape_keys is None:
        body.shape_key_add(name="Basis")

    def key(name, delta):
        shape = body.shape_key_add(name=name)
        shape.data.foreach_set("co", (co + delta).ravel())
        shape.value = 0.0
        return shape

    blink = np.zeros_like(co)
    squint = np.zeros_like(co)
    for side in ("L", "R"):
        c = marks["eye_" + side]
        a, b = marks["eye_half_w"], marks["eye_half_h"]
        cz = c.z + marks["eye_dz"]
        lateral = 1 - smooth(0.75, 1.5, np.abs(x - c.x) / a)
        line = cz - 0.5 * b
        zs = np.array([cz - 3.0 * b, cz - b, cz + b, cz + 4.2 * b])
        fz = np.array([cz - 3.0 * b, line - 0.12 * b, line + 0.12 * b, cz + 4.2 * b])
        w = lateral * front
        blink[:, 2] += (np.interp(z, zs, fz) - z) * w * ((z > zs[0]) & (z < zs[-1]))
        inside = np.clip(1 - np.abs(z - cz) / (1.6 * b), 0, 1) * w
        blink[:, 1] += -0.0012 * inside * (ipd / 0.063)
        zs2 = np.array([cz - 3.4 * b, cz - b, cz + 0.2 * b, cz + 2.0 * b])
        fz2 = np.array([cz - 3.4 * b, cz - 0.45 * b, cz + 0.35 * b, cz + 2.0 * b])
        squint[:, 2] += (np.interp(z, zs2, fz2) - z) * w * ((z > zs2[0]) & (z < zs2[-1]))
    key("blink", blink)

    k = ipd / 0.063
    smile = squint * 0.55
    mouth = marks["mouth"]
    for side, sign in (("L", 1), ("R", -1)):
        c = marks["corner_" + side]
        d = np.sqrt((x - c.x) ** 2 + ((z - c.z) * 1.15) ** 2 + ((y - c.y) * 0.6) ** 2)
        w = (1 - smooth(0.0, 0.034 * k, d)) * front
        smile[:, 0] += sign * 0.0052 * k * w
        smile[:, 2] += 0.0078 * k * w
        smile[:, 1] += 0.0026 * k * w
        cheek = Vector((c.x + sign * 0.012 * k, c.y, c.z + 0.027 * k))
        d2 = np.sqrt((x - cheek.x) ** 2 + (z - cheek.z) ** 2)
        w2 = (1 - smooth(0.0, 0.034 * k, d2)) * front
        smile[:, 2] += 0.0032 * k * w2
        smile[:, 1] += -0.0022 * k * w2
    centre = (1 - smooth(0.0, 0.016 * k, np.sqrt((x - mouth.x) ** 2 + (z - mouth.z + 0.004 * k) ** 2))) * front
    smile[:, 2] += -0.0012 * k * centre
    key("smile", smile)

    chin = marks["chin"]
    half = (marks["corner_L"].x - marks["corner_R"].x) / 2
    below = mouth.z - z
    lower = smooth(-0.0012 * k, 0.0035 * k, below)
    depth = smooth(0.0, 0.05 * k, below)
    lateral = 1 - smooth(half * 0.95, half * (1.25 + 1.6 * depth), np.abs(x - mouth.x)) * (1 - 0.55 * depth)
    under = 1 - smooth(0.012 * k, 0.05 * k, (chin.z - 0.012 * k) - z)
    back = smooth(mouth.y + 0.085 * k, mouth.y + 0.03 * k, y)
    w = lower * lateral * under * back * smooth(0.25, 0.75, head_w)
    hinge = np.array([mouth.x, mouth.y + 0.075 * k, mouth.z + 0.03 * k])
    angle = math.radians(11.5)
    ry, rz = y - hinge[1], z - hinge[2]
    cos_a, sin_a = math.cos(angle), math.sin(angle)
    ny = ry * cos_a - rz * sin_a
    nz = ry * sin_a + rz * cos_a
    jaw = np.zeros_like(co)
    jaw[:, 1] = (ny - ry) * w
    jaw[:, 2] = (nz - rz) * w
    upper = smooth(0.0002, 0.004 * k, -below) * (1 - smooth(0.004 * k, 0.012 * k, -below))
    upper *= (1 - smooth(half * 0.6, half * 1.1, np.abs(x - mouth.x))) * front
    jaw[:, 2] += 0.0012 * k * upper
    key("mouth_open", jaw)
    mesh.update()


def mouth_patch(arm, marks, overrides=None, name="Face_mouth"):
    """A dark inner-mouth disc that only exists while mouth_open is on."""
    overrides = overrides or {}
    mouth = marks["mouth"]
    k = marks["ipd"] / 0.063
    half = (marks["corner_L"].x - marks["corner_R"].x) / 2
    ring = 14
    verts = [(mouth.x, mouth.y - 0.0006, mouth.z)]
    opened = [(mouth.x, mouth.y - 0.0012 * k, mouth.z - 0.0052 * k)]
    for i in range(ring):
        a = 2 * math.pi * i / ring
        verts.append((mouth.x + math.cos(a) * half * 0.5, mouth.y - 0.0006, mouth.z))
        bulge = 1 - abs(math.cos(a)) ** 2.2
        opened.append((
            mouth.x + math.cos(a) * half * 0.62,
            mouth.y - 0.0012 * k + 0.004 * k * abs(math.cos(a)) ** 2,
            mouth.z - 0.0052 * k + math.sin(a) * 0.0056 * k * bulge,
        ))
    faces = [(0, 1 + i, 1 + (i + 1) % ring) for i in range(ring)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.shape_key_add(name="Basis", from_mix=False)
    for extra in ("blink", "smile", "mouth_open"):
        shape = obj.shape_key_add(name=extra, from_mix=False)
        shape.value = 0.0
    shape.data.foreach_set("co", np.array(opened, dtype=np.float64).ravel())
    mat = bpy.data.materials.new("M_character_mouth")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.02, 0.004, 0.004, 1)
    bsdf.inputs["Roughness"].default_value = 1.0
    bsdf.inputs["Specular IOR Level"].default_value = 0.0
    mesh.materials.append(mat)
    group = obj.vertex_groups.new(name="Head")
    group.add(list(range(len(verts))), 1.0, "REPLACE")
    modifier = obj.modifiers.new("Armature", "ARMATURE")
    modifier.object = arm
    obj.parent = arm
    return obj
