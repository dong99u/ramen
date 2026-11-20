import functools
import math

import bpy
import numpy as np

from . import geo, tex

MM = geo.MM
STICK_LENGTH = 225.0
GRIP_FROM_TOP = 75.0


@functools.lru_cache(maxsize=None)
def chopstick_material():
    size = (512, 64)
    v, u = tex.grid(size)
    grain = tex.fbm(size, (3, 14), 401, octaves=4)
    rgb = tex.mix(tex.hexc("#4a2415"), tex.hexc("#6a361d"), grain)
    rgb = tex.mix(rgb, tex.hexc("#2f150c"), tex.smooth(0.6, 0.85, tex.fbm(size, (2, 30), 402)) * 0.6)
    mm = v * STICK_LENGTH
    tip = tex.smooth(STICK_LENGTH - 38, STICK_LENGTH - 30, mm)
    groove = 0.5 + 0.5 * np.cos(mm * 2 * math.pi / 1.6)
    worn = tex.mix(tex.hexc("#8a5a34"), tex.hexc("#5d371f"), groove**3)
    rgb = tex.mix(rgb, worn, tip)
    for lo, hi in ((9.0, 10.2), (12.0, 13.2), (16.0, 20.5)):
        rgb = tex.mix(rgb, tex.hexc("#c9a25a"), tex.smooth(lo - 0.2, lo + 0.2, mm) * (1 - tex.smooth(hi - 0.2, hi + 0.2, mm)))
    mat = tex.material("M_wood_dark", image=tex.save("wood_chopstick", rgb), rough=0.32)
    mat.use_backface_culling = True
    return mat


def _stick(name, material):
    stations = [0.0, 0.8, 2.5, 20, 45, 75, 105, 135, 165, 195, 215, 222.5, 224.4, 225.0]
    sides = 12
    verts = []
    uvs = []
    for y in stations:
        t = y / STICK_LENGTH
        half = 3.3 + (1.2 - 3.3) * t**0.85
        if y < 2.5:
            half *= 0.86 + 0.14 * (y / 2.5) ** 0.5
        if y > 215:
            half *= max(0.05, math.sqrt(max(0.0, 1 - ((y - 215) / 10.05) ** 2)))
        power = 4.5 + (2.0 - 4.5) * geo.smoothstep(0.1, 0.6, t)
        for k in range(sides):
            a = 2 * math.pi * k / sides + math.pi / 4
            c, s = math.cos(a), math.sin(a)
            x = half * math.copysign(abs(c) ** (2 / power), c) * 1.189
            z = half * math.copysign(abs(s) ** (2 / power), s) * 1.189
            verts.append((x, y - GRIP_FROM_TOP, z))
            uvs.append((k / sides, t))
    faces = []
    n = len(stations)
    for i in range(n - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            faces.append((i * sides + k, i * sides + k2, (i + 1) * sides + k2, (i + 1) * sides + k))
    faces.append(tuple(range(sides - 1, -1, -1)))
    faces.append(tuple((n - 1) * sides + k for k in range(sides)))
    b = geo.Builder().add(np.array(verts) * MM, faces, uvs=uvs)
    return b.build(name, [material], sharp_angle=50, recalc=True)


def build_chopsticks():
    root = bpy.data.objects.new("chopsticks", None)
    bpy.context.scene.collection.objects.link(root)
    root.empty_display_size = 0.02
    mat = chopstick_material()
    for name, side in (("stick_a", 1), ("stick_b", -1)):
        stick = _stick(name, mat)
        geo.set_parent(stick, root)
        stick.location = (side * 6.2 * MM, 0, 0)
        stick.rotation_euler = (0.0, math.radians(side * 3.0), math.radians(-side * 0.55))
    return root


@functools.lru_cache(maxsize=None)
def renge_material():
    size = (256, 256)
    v, u = tex.grid(size)
    white = tex.mix(tex.hexc("#f3efe6"), tex.hexc("#e6e4df"), tex.fbm(size, (6, 6), 411))
    edge = np.minimum(v, 1 - v)
    line = tex.smooth(0.035, 0.045, edge) * (1 - tex.smooth(0.07, 0.08, edge))
    rgb = tex.mix(white, tex.hexc("#c22a1e"), line * 0.95)
    mat = tex.material("M_porcelain_renge", image=tex.save("porcelain_renge", rgb), rough=0.1)
    mat.use_backface_culling = True
    return mat


def build_renge():
    nt, ns = 34, 17
    ts = np.linspace(0, 1, nt)
    ss = np.linspace(-1, 1, ns)
    length = 150.0
    outer = np.zeros((nt, ns, 3))
    for i, t in enumerate(ts):
        y = 62.0 - t * length
        scoop = 1 - geo.smoothstep(0.34, 0.5, t)
        front = geo.smoothstep(0.0, 0.2, t) ** 0.55
        width = (22.5 * front + 1.2) * scoop + (1 - scoop) * (9.0 - 1.5 * geo.smoothstep(0.5, 1.0, t))
        depth = (14.5 * front**0.8 + 0.6) * scoop + (1 - scoop) * 4.2
        rise = 44.0 * geo.smoothstep(0.3, 0.98, t) ** 1.15 - 5.0 * geo.smoothstep(0.92, 1.0, t)
        power = 2.6 * scoop + 2.0 * (1 - scoop)
        for j, s in enumerate(ss):
            x = width * math.copysign(abs(s) ** 0.85, s)
            z = rise + depth * abs(s) ** power
            outer[i, j] = (x, y, z)
    du = np.gradient(outer, axis=0)
    dv = np.gradient(outer, axis=1)
    normal = geo.normalize(np.cross(dv, du))
    inner = outer + normal * 2.3
    grip = np.array([0.0, 62.0 - 0.78 * length, 44.0 * geo.smoothstep(0.3, 0.98, 0.78) ** 1.15 + 3.0])
    verts = np.concatenate([outer.reshape(-1, 3), inner.reshape(-1, 3)]) - grip
    uv_o = np.array([(t, 0.5 + 0.5 * s) for t in ts for s in ss])
    uvs = np.concatenate([uv_o, uv_o])
    faces = []
    off = nt * ns
    for i in range(nt - 1):
        for j in range(ns - 1):
            a, b, c, d = i * ns + j, (i + 1) * ns + j, (i + 1) * ns + j + 1, i * ns + j + 1
            faces.append((a, b, c, d))
            faces.append((off + a, off + d, off + c, off + b))
    for i in range(nt - 1):
        a, b = i * ns, (i + 1) * ns
        faces.append((a, off + a, off + b, b))
        a, b = i * ns + ns - 1, (i + 1) * ns + ns - 1
        faces.append((a, b, off + b, off + a))
    for j in range(ns - 1):
        a, b = j, j + 1
        faces.append((a, b, off + b, off + a))
        a, b = (nt - 1) * ns + j, (nt - 1) * ns + j + 1
        faces.append((a, off + a, off + b, b))
    builder = geo.Builder().add(verts * MM, faces, uvs=uvs)
    obj = builder.build("renge", [renge_material()], recalc=True)
    return obj


SKIN = "#e2b193"
SLEEVE = "#3a4150"

# Millimetres in the chopsticks' own frame: +Y toward the tips, +Z out of the
# back of the hand, the thumb on -X. Each finger is knuckle, two joints, tip.
HANDS = {
    "hand_chopsticks": dict(
        palm=dict(at=(31, -62, 1), half=(29, 31, 13)),
        thenar=dict(at=(-4, -62, -2), half=(15, 25, 13)),
        fingers=[
            dict(r=7.1, pts=[(10, -36, 9), (0, -12, 15), (-6, 6, 12), (-8, 20, 6)]),
            dict(r=7.3, pts=[(24, -36, 10), (15, -8, 13), (6, 9, 4), (1, 19, -5)]),
            dict(r=6.9, pts=[(38, -39, 7), (30, -14, 6), (18, 0, -5), (9, 6, -11)]),
            dict(r=6.0, pts=[(50, -45, 2), (44, -24, -2), (33, -12, -11), (24, -8, -16)]),
        ],
        thumb=dict(r=8.2, pts=[(-6, -62, -4), (-17, -38, 2), (-17, -14, 5), (-11, 3, 4)]),
        wrist=[(31, -84, -2), (38, -112, -8), (52, -150, -22)],
        sleeve=[(42, -126, -12), (56, -165, -27), (86, -250, -62), (120, -340, -100)],
    ),
    "hand_bowl": dict(
        palm=dict(at=(0, -30, -2), half=(38, 34, 12)),
        thenar=dict(at=(-30, -30, -9), half=(13, 22, 10)),
        fingers=[
            dict(r=7.1, pts=[(-26, 0, 2), (-27, 30, -2), (-25, 52, -12), (-22, 66, -24)]),
            dict(r=7.3, pts=[(-9, 3, 3), (-9, 36, -1), (-8, 60, -12), (-7, 75, -26)]),
            dict(r=6.9, pts=[(8, 2, 3), (9, 33, -1), (10, 55, -12), (10, 69, -25)]),
            dict(r=6.0, pts=[(24, -3, 1), (27, 22, -3), (29, 40, -12), (29, 51, -23)]),
        ],
        thumb=dict(r=8.2, pts=[(-34, -42, -6), (-48, -18, -10), (-52, 6, -18), (-50, 24, -27)]),
        wrist=[(0, -56, -2), (2, -84, 0), (6, -120, 6)],
        sleeve=[(3, -98, 2), (8, -135, 9), (20, -220, 30), (34, -310, 52)],
    ),
}


def _skin(name, code, rough):
    mat = tex.material(name, color=tuple(tex.srgb_to_linear(tex.hexc(code))), rough=rough)
    mat.use_backface_culling = True
    return mat


def _limb(builder, ctrl, radius, mat, taper=0.8, sides=12, wide=1.0, tall=1.0, round_tip=True, samples=18):
    path = geo.smooth_path(np.array(ctrl, dtype=np.float64), samples)
    t = np.linspace(0, 1, len(path))
    r = radius * (1 - (1 - taper) * t)
    r = r * (1 + 0.07 * np.exp(-((t - 0.36) / 0.06) ** 2) + 0.06 * np.exp(-((t - 0.68) / 0.06) ** 2))
    if round_tip:
        tip = np.linspace(0.25, 1.0, 5)[:, None]
        ahead = geo.normalize(path[-1] - path[-2])
        path = np.concatenate([path, path[-1] + ahead * r[-1] * tip])
        r = np.concatenate([r, r[-1] * np.sqrt(np.clip(1 - tip[:, 0] ** 2, 0.02, 1))])
    verts, faces, _, _ = geo.tube(path * MM, r * MM, sides=sides, wide=wide, tall=tall, caps=True)
    builder.add(verts, faces, uvs=np.full((len(verts), 2), 0.5), mat=mat)


def _blob(builder, at, half, mat):
    verts, faces, _ = geo.uv_sphere(10, 16)
    builder.add(verts * np.array(half) * MM, faces, uvs=np.full((len(verts), 2), 0.5), mat=mat, offset=np.array(at) * MM)


def build_hand(name):
    """A right hand in the pose `name`, with the cuff of a winter coat. The
    client mirrors it for the left hand."""
    pose = HANDS[name]
    b = geo.Builder()
    _blob(b, pose["palm"]["at"], pose["palm"]["half"], 0)
    _blob(b, pose["thenar"]["at"], pose["thenar"]["half"], 0)
    for finger in pose["fingers"]:
        _limb(b, finger["pts"], finger["r"], 0)
    _limb(b, pose["thumb"]["pts"], pose["thumb"]["r"], 0, taper=0.84)
    _limb(b, pose["wrist"], 25.0, 0, taper=1.04, sides=14, wide=1.12, tall=0.74, round_tip=False, samples=8)
    _limb(b, pose["sleeve"], 35.0, 1, taper=1.3, sides=16, wide=1.1, tall=0.86, round_tip=False, samples=10)
    cuff = np.array(pose["sleeve"][:2], dtype=np.float64)
    _limb(b, [cuff[0], cuff[0] + (cuff[1] - cuff[0]) * 0.3], 38.0, 1, taper=1.0, sides=16, wide=1.1, tall=0.86,
          round_tip=False, samples=3)
    return b.build(name, [_skin("M_skin", SKIN, 0.55), _skin("M_cloth_coat_sleeve", SLEEVE, 0.9)], recalc=True)
