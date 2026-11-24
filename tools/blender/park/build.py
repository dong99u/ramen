"""Builds public/models/park.glb: ばんび児童公園, the neighbourhood children's park the side lane past the
alley's far end comes out at (tools/blender/alley/build.py LANE). A packed-earth field for playground
games with the play things, the benches and the trees round its edge, closed by a hedge on every side.

Usage: npm run assets:park   (this script, then gltfpack; npm run assets:low -- park for the phone file).
tools/blender/park/verify.py checks the result against the alley and renders a plan of it.

The park is authored in world coordinates (three.js axes, metres) with the alley's mesh kit, so it shares
its look: flat materials tinted per vertex, the practical lights baked into vertex colour. No textures.
The script also writes shared/contract.json: the park's entry of world.districts, world.park, the model's
two files and nodes.park, from the same numbers it builds with."""
import json
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "alley"))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import kit  # noqa: E402
import parts as P  # noqa: E402
from kit import MB, ROOT, Tint, collider, empty, frame, material, text  # noqa: E402
from parts import M  # noqa: E402

OUT = os.path.join(ROOT, "public", "models", "park.glb")
CONTRACT = os.path.join(ROOT, "shared", "contract.json")
TRIANGLE_BUDGET = 80_000
kit.FONTS["jp"] = kit.system_font("ヒラギノ角ゴシック W7.ttc")

# ---------------------------------------------------------------- layout (world metres, +Z away from the cart)

NAME = "ばんび児童公園"
PARK = {"minX": -6.6, "maxX": 24.4, "minZ": 35.0, "maxZ": 66.0}   # the hedge's outer face
EDGE = 0.8                                                           # hedge and low fence
WALK = {"minX": round(PARK["minX"] + EDGE, 3), "maxX": round(PARK["maxX"] - EDGE, 3), "minZ": round(PARK["minZ"] + EDGE, 3), "maxZ": round(PARK["maxZ"] - EDGE, 3)}
GATE = (7.5, 10.1)                                                   # the passage's mouth in the south hedge
FIELD = {"minX": 1.4, "maxX": 16.4, "minZ": 42.0, "maxZ": 57.0}      # kept clear for the playground games
# The district is seen from the side lane and the passage, so they are inside what it is read around:
# a guest in the alley run is `near` of it 3 m short of the run's far end, past every place a guest first stands.
BOUNDS = {"minX": PARK["minX"], "maxX": PARK["maxX"], "minZ": 26.5, "maxZ": PARK["maxZ"]}
NEAR = 3
LAMP = (1.0, 0.9, 0.74)
COOL = (0.74, 0.9, 1.0)

LAMPS = {"gate": (11.4, 38.6), "south": (3.2, 41.4), "west": (0.9, 49.5), "east": (16.9, 49.5), "north": (8.9, 57.6)}
TREES = [(-4.6, 37.2, 6.2), (1.0, 36.9, 5.4), (17.5, 37.0, 5.8), (22.3, 37.4, 6.4), (-4.9, 42.5, 5.6), (-4.8, 51.5, 6.6),
         (-4.7, 58.4, 5.8), (2.2, 64.3, 6.0), (10.5, 64.4, 6.6), (16.6, 64.2, 5.6), (22.6, 63.8, 6.2), (22.4, 42.0, 6.0),
         (22.6, 48.6, 5.4), (22.6, 56.2, 6.4)]
# name: (x, z, yaw the sitter faces, with a back)
BENCHES = {"south_w": (1.2, 40.9, 0.0, True), "south_e": (15.6, 40.9, 0.0, True), "west": (0.75, 44.5, math.pi / 2, False),
           "east": (17.0, 44.5, -math.pi / 2, False), "north": (11.8, 57.75, math.pi, True)}
SHRUBS = {"south": [(18.6, 39.4, 0.78, 1.95), (19.9, 39.6, 0.9, 2.1), (21.2, 39.3, 0.75, 1.9)],
          "west": [(-3.4, 55.6, 0.8, 1.95), (-2.2, 55.9, 0.78, 2.0)],
          "north": [(21.0, 58.3, 0.8, 2.0), (21.6, 59.3, 0.82, 2.05)]}
SWINGS = (-2.6, 47.0)
SLIDE = (7.05, 61.0)
SANDBOX = (11.2, 14.8, 59.6, 62.4)
GYM = (17.8, 61.4)
PIPES = (20.22, 45.2)
MOUND = (20.2, 52.6)
TOILET = (-4.0, -0.4, 60.6, 63.6)
SCREEN = (-3.5, -0.9, 59.3, 59.45)
VENDING = [(12.7, 37.12, "p_white", "p_blue"), (13.8, 37.12, "p_red", "p_white")]
PILLAR = (10.75, 36.5)
NOTICE = (5.9, 37.4)
CLOCK = (4.6, 40.4)
FOUNTAIN = (-1.4, 39.6)
BOLLARD = (8.8, 35.5)

COLS = {}


def solid(name, x0, x1, z0, z1, top, bottom=0.0):
    """A walk collider col_park_<name>, kept for the contract."""
    COLS["col_park_" + name] = {"minX": round(min(x0, x1), 3), "maxX": round(max(x0, x1), 3), "minZ": round(min(z0, z1), 3),
                                "maxZ": round(max(z0, z1), 3), "minY": round(bottom, 3), "maxY": round(top, 3)}


def turned(x, z, yaw, u0, u1, w0, w1):
    """The world extent (x0, x1, z0, z1) of a rect given in a frame at (x, z) that faces yaw."""
    pts = [(x + u * math.cos(yaw) + w * math.sin(yaw), z - u * math.sin(yaw) + w * math.cos(yaw)) for u in (u0, u1) for w in (w0, w1)]
    return (min(p[0] for p in pts), max(p[0] for p in pts), min(p[1] for p in pts), max(p[1] for p in pts))


def linear(hex_colour):
    """An sRGB hex colour as a linear tuple."""
    c = [int(hex_colour.lstrip("#")[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def make_materials():
    wood = material("M_wood_dark", linear("#8a6d55"), rough=0.75)
    tile = material("M_tile__flat", (1, 1, 1), rough=0.45)
    paper = material("M_paper_sign__flat", (1, 1, 1), rough=0.85)
    metal = material("M_metal_dark__flat", (0.3, 0.31, 0.33), rough=0.6, metal=0.6)
    stone = material("M_concrete__flat", (1, 1, 1), rough=0.9)
    earth = material("M_wet_asphalt__tar_earth", (1, 1, 1), rough=0.92)
    M.update(
        earth=Tint(earth, (0.62, 0.51, 0.39), "earth"),
        sand=Tint(earth, (0.82, 0.74, 0.58), "sand"),
        paving=material("M_wet_asphalt__paving", (0.62, 0.62, 0.66), rough=0.85),
        skirt=Tint(stone, (0.035, 0.04, 0.05), "skirt"),
        concrete=Tint(stone, (0.6, 0.6, 0.58), "concrete"),
        concrete_dark=Tint(stone, (0.36, 0.36, 0.37), "dark"),
        granite=Tint(stone, (0.42, 0.42, 0.45), "granite"),
        faded=Tint(stone, (0.56, 0.5, 0.4), "faded"),
        bark=Tint(wood, (0.5, 0.46, 0.44), "bark"),
        wood_bench=Tint(wood, (0.9, 0.8, 0.66), "bench"),
        wood_trim=Tint(wood, (0.32, 0.27, 0.24), "trim"),
        # Clipped leaves are tinted over the matte wall material: on M_plant a hedge's flat top is wet and
        # glossy enough to mirror the cart's lanterns.
        hedge=Tint(stone, (0.07, 0.19, 0.09), "hedge"),
        hedge2=Tint(stone, (0.1, 0.22, 0.09), "hedge2"),
        shrub=Tint(stone, (0.06, 0.17, 0.08), "shrub"),
        shrub2=Tint(stone, (0.09, 0.2, 0.07), "shrub2"),
        p_red=Tint(tile, (0.5, 0.1, 0.07), "p_red"),
        p_blue=Tint(tile, (0.1, 0.22, 0.46), "p_blue"),
        p_yellow=Tint(tile, (0.7, 0.52, 0.1), "p_yellow"),
        p_green=Tint(tile, (0.1, 0.3, 0.2), "p_green"),
        p_white=Tint(tile, (0.8, 0.8, 0.77), "p_white"),
        p_pole=Tint(tile, (0.13, 0.19, 0.17), "p_pole"),
        tile_ink=Tint(tile, (0.04, 0.035, 0.035), "ink"),
        ink=Tint(paper, (0.04, 0.035, 0.04), "ink"),
        white_ink=Tint(paper, (0.9, 0.9, 0.86), "white"),
        note=Tint(paper, (0.82, 0.8, 0.7), "note"),
        note_blue=Tint(paper, (0.5, 0.62, 0.78), "note_b"),
        iron=metal,
        dark=Tint(metal, (0.1, 0.1, 0.11), "dark"),
        steel=Tint(metal, (1.0, 1.0, 1.0), "steel"),
        lamp=material("M_emit_lamp", (0.9, 0.85, 0.7), emit=(1.0, 0.88, 0.68), emit_strength=2.2),
        tube=material("M_emit_lamp_tube", (0.8, 0.9, 0.95), emit=(0.78, 0.92, 1.0), emit_strength=4.0),
        panel=material("M_emit_vending", (0.6, 0.75, 0.85), emit=(0.72, 0.9, 1.0), emit_strength=1.8),
        dial=material("M_emit_panel_clock", (0.85, 0.85, 0.78), emit=(1.0, 0.95, 0.8), emit_strength=1.1),
        slit=material("M_emit_window_far_cool", (0.05, 0.07, 0.1), emit=(0.5, 0.68, 1.0), emit_strength=0.8),
    )


# ---------------------------------------------------------------- the light the alley already has

BASE_TINT = np.array([0.6, 0.63, 0.7])
BAKE = []


def baked(p, n):
    """The alley's bake (tools/blender/alley/build.py): practical lights folded into vertex colour."""
    acc = np.zeros((len(p), 3))
    for (pos, colour_, intensity, reach) in BAKE:
        d = np.asarray(pos)[None, :] - p
        d2 = (d * d).sum(1)
        near = d2 < (reach * 1.3) ** 2
        if not near.any():
            continue
        dn, dd = d[near], d2[near]
        dist = np.sqrt(dd) + 1e-6
        facing = np.clip((n[near] * dn).sum(1) / dist * 0.65 + 0.35, 0, 1)
        fall = intensity / (0.5 + dd) * np.clip(1 - dd / (reach * 1.3) ** 2, 0, 1) ** 2
        acc[near] += np.asarray(colour_)[None, :] * (facing * fall)[:, None]
    return BASE_TINT + (1 - BASE_TINT) * (1 - np.exp(-acc * 1.5))


def noise3(p):
    return 0.5 + 0.25 * np.sin(p[:, 0] * 1.7 + p[:, 2] * 2.3 + p[:, 1] * 0.9) + 0.25 * np.sin(p[:, 2] * 3.1 - p[:, 0] * 2.2 + p[:, 1] * 1.3 + 1.7)


def colour(p, n):
    c = (0.62 + 0.38 * np.clip(p[:, 1] / 1.4, 0, 1) ** 0.7) * (0.88 + 0.12 * noise3(p))
    return np.stack([c * 0.97, c * 0.98, c], 1) * baked(p, n)


def ground_colour(p, n):
    """Packed earth: paler where the field is trodden and along the way in, darker and damper under the hedge."""
    x, z = p[:, 0], p[:, 2]
    fx, fz = (FIELD["minX"] + FIELD["maxX"]) / 2, (FIELD["minZ"] + FIELD["maxZ"]) / 2
    trodden = np.exp(-(((x - fx) / 6.5) ** 2 + ((z - fz) / 6.5) ** 2))
    way = np.exp(-((x - sum(GATE) / 2) / 1.6) ** 2) * np.clip((fz - z) / 8.0, 0, 1)
    rim = np.minimum.reduce([x - WALK["minX"], WALK["maxX"] - x, z - WALK["minZ"], WALK["maxZ"] - z])
    edge = np.clip(1 - rim / 2.2, 0, 1)
    stain = np.clip((noise3(p * 0.31 + 4.0) - 0.6) / 0.2, 0, 1)
    c = 0.7 + 0.12 * np.maximum(trodden, way) - 0.2 * edge - 0.1 * stain + 0.08 * (noise3(p * 0.6) - 0.5)
    warm = 0.03 * (noise3(p * 0.17 + 9.0) - 0.5)
    return np.stack([c + warm, c, c - warm], 1) * baked(p, n)


# ---------------------------------------------------------------- ground and edge

def build_ground(coll):
    mb = MB("park_ground")
    x0, x1, z0, z1 = PARK["minX"], PARK["maxX"], PARK["minZ"], PARK["maxZ"]
    mb.grid((x0, 0, z1), (x1 - x0, 0, 0), (0, 0, z0 - z1), M["earth"], cell=0.62, tile=4.0)
    # Paving at the gate and in front of the toilets, and the sand of the sandbox.
    mb.grid((GATE[0] - 0.9, 0.004, 38.4), (GATE[1] - GATE[0] + 1.8, 0, 0), (0, 0, z0 - 38.4), M["paving"], cell=0.6, tile=4.0)
    mb.grid((TOILET[0] - 0.3, 0.004, TOILET[2]), (TOILET[1] - TOILET[0] + 0.6, 0, 0), (0, 0, SCREEN[2] - 0.4 - TOILET[2]), M["paving"], cell=0.6, tile=4.0)
    sx0, sx1, sz0, sz1 = SANDBOX
    mb.grid((sx0 + 0.14, 0.05, sz1 - 0.14), (sx1 - sx0 - 0.28, 0, 0), (0, 0, sz0 - sz1 + 0.28), M["sand"], cell=0.5, tile=4.0)
    mb.build(coll, ground_colour)
    # Dark ground past the hedge, for a camera that looks over it.
    mb = MB("park_skirt")
    out = 9.0
    for (a0, a1, b0, b1) in ((x0 - out, x0, z0 - 6, z1 + out), (x1, x1 + out, z0 - 6, z1 + out), (x0, x1, z1, z1 + out), (x0, x1, z0 - 6, z0)):
        mb.quad((a0, -0.02, b1), (a1, -0.02, b1), (a1, -0.02, b0), (a0, -0.02, b0), M["skirt"])
    mb.build(coll)


def hedge(mb, x0, x1, z0, z1, h, seed):
    """A clipped hedge filling a strip, in sections whose tops and faces are a little uneven."""
    rnd = random.Random(seed)
    along_x = (x1 - x0) > (z1 - z0)
    length = (x1 - x0) if along_x else (z1 - z0)
    n = max(1, round(length / 1.3))
    step = length / n
    for i in range(n):
        a = (x0 if along_x else z0) + i * step
        dh, dw = rnd.uniform(-0.07, 0.07), rnd.uniform(0.0, 0.05)
        key = "hedge" if rnd.random() < 0.6 else "hedge2"
        if along_x:
            mb.box((a - 0.02, 0.04, z0 + dw), (a + step + 0.02, h + dh, z1 - dw), M[key], bevel=0.09)
        else:
            mb.box((x0 + dw, 0.04, a - 0.02), (x1 - dw, h + dh, a + step + 0.02), M[key], bevel=0.09)


def lump(mb, x, z, r, h, seed, material, seg=9):
    """One clipped mass of a bush, standing on the ground: a squat ball whose surface wanders."""
    rnd = random.Random(seed)
    profile = [(0.62, 0.03), (0.95, 0.27), (1.0, 0.54), (0.86, 0.8), (0.5, 0.96), (0.12, 1.02)]
    turn = rnd.uniform(0, 6.28)
    verts, faces = [], []
    for (pr, py) in profile:
        for k in range(seg):
            a = turn + 2 * math.pi * k / seg
            rr = r * pr * rnd.uniform(0.86, 1.1)
            verts.append((x + math.cos(a) * rr, h * py * rnd.uniform(0.97, 1.03), z + math.sin(a) * rr))
    for i in range(len(profile) - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            faces.append((i * seg + k2, i * seg + k, (i + 1) * seg + k, (i + 1) * seg + k2))
    faces.append(tuple((len(profile) - 1) * seg + k for k in range(seg))[::-1])
    mb.mesh_data(verts, faces, material)


def shrub(mb, x, z, r, h, seed):
    """A camellia taller than a guest: one mass with two smaller ones against it."""
    rnd = random.Random(seed)
    lump(mb, x, z, r * 0.86, h, seed, M["shrub"])
    for k in range(2):
        a = rnd.uniform(0, 6.28)
        lump(mb, x + math.cos(a) * r * 0.45, z + math.sin(a) * r * 0.45, r * rnd.uniform(0.5, 0.62), h * rnd.uniform(0.6, 0.8), seed * 7 + k, M["shrub2" if k else "hedge2"])


def rail(mb, a, b, height=0.55, pitch=1.55):
    """A low pipe fence from a to b (x, z), a post every `pitch`."""
    (ax, az), (bx, bz) = a, b
    length = math.hypot(bx - ax, bz - az)
    n = max(1, round(length / pitch))
    for i in range(n + 1):
        t = i / n
        x, z = ax + (bx - ax) * t, az + (bz - az) * t
        mb.box((x - 0.025, 0, z - 0.025), (x + 0.025, height, z + 0.025), M["p_pole"])
    for y in (height - 0.03, height * 0.5):
        mb.tube([(ax, y, az), (bx, y, bz)], 0.018, M["p_pole"], seg=4, caps=False)


def build_edge(coll):
    mb = MB("park_edge")
    x0, x1, z0, z1 = PARK["minX"], PARK["maxX"], PARK["minZ"], PARK["maxZ"]
    w0, w1 = 0.15, 0.72       # the hedge within the edge strip, from its outer face
    tall, low = 1.95, 1.55    # lower along the houses the park backs on to
    hedge(mb, x0 + w0, x0 + w1, z0, z1, tall, 1)
    hedge(mb, x1 - w1, x1 - w0, z0, z1, tall, 2)
    hedge(mb, x0 + w1, x1 - w1, z1 - w1, z1 - w0, tall, 3)
    hedge(mb, x0 + w1, GATE[0] - 0.42, z0 + w0, z0 + w1, low, 4)
    hedge(mb, GATE[1] + 0.42, x1 - w1, z0 + w0, z0 + w1, low, 5)
    inner = EDGE - 0.03
    rail(mb, (x0 + inner, z0 + inner), (x0 + inner, z1 - inner))
    rail(mb, (x1 - inner, z0 + inner), (x1 - inner, z1 - inner))
    rail(mb, (x0 + inner, z1 - inner), (x1 - inner, z1 - inner))
    rail(mb, (x0 + inner, z0 + inner), (GATE[0] - 0.42, z0 + inner))
    rail(mb, (GATE[1] + 0.42, z0 + inner), (x1 - inner, z0 + inner))
    solid("hedge_west", x0, x0 + EDGE, z0, z1, 2.2)
    solid("hedge_east", x1 - EDGE, x1, z0, z1, 2.2)
    solid("hedge_north", x0, x1, z1 - EDGE, z1, 2.2)
    solid("hedge_south_w", x0, GATE[0], z0, z0 + EDGE, 2.2)
    solid("hedge_south_e", GATE[1], x1, z0, z0 + EDGE, 2.2)
    # The gate: a concrete post at each hedge end and one car stop in the middle of the way.
    for x in (GATE[0] - 0.2, GATE[1] + 0.2):
        mb.box((x - 0.16, 0, z0 + 0.24), (x + 0.16, 1.25, z0 + 0.56), M["concrete"], bevel=0.02)
        mb.box((x - 0.19, 1.25, z0 + 0.21), (x + 0.19, 1.33, z0 + 0.59), M["concrete_dark"], bevel=0.02)
    bx, bz = BOLLARD
    mb.tube([(bx - 0.3, 0, bz), (bx - 0.3, 0.62, bz), (bx - 0.22, 0.72, bz), (bx + 0.22, 0.72, bz), (bx + 0.3, 0.62, bz), (bx + 0.3, 0, bz)], 0.032, M["p_yellow"], seg=6, caps=False)
    solid("car_stop", bx - 0.33, bx + 0.33, bz - 0.06, bz + 0.06, 0.75)
    # Camellia clumps a guest can stand behind.
    for name, clump in SHRUBS.items():
        for i, (x, z, r, h) in enumerate(clump):
            shrub(mb, x, z, r, h, 50 + len(name) * 9 + i)
        solid("shrubs_" + name, min(c[0] - c[2] for c in clump) + 0.1, max(c[0] + c[2] for c in clump) - 0.1,
              min(c[1] - c[2] for c in clump) + 0.1, max(c[1] + c[2] for c in clump) - 0.1, min(c[3] for c in clump))
    mb.build(coll, colour)


# ---------------------------------------------------------------- trees and lamps

def bare_tree(mb, o, seed, height):
    """A winter tree: the alley's (parts.tree) with fewer, coarser twigs, so fourteen of them fit a phone."""
    rnd = random.Random(seed)

    def branch(p, d, length, r, depth):
        pts, radii = [p], [r]
        n = 3
        for i in range(n):
            d = (d + Vector((rnd.uniform(-0.22, 0.22), rnd.uniform(-0.05, 0.2), rnd.uniform(-0.22, 0.22)))).normalized()
            p = p + d * (length / n)
            pts.append(p)
            radii.append(r * (1 - 0.32 * (i + 1) / n))
        mb.tube(pts, radii, M["bark"], seg=(7, 5, 4, 3, 3)[depth], caps=False, tile=1.0)
        if depth >= 4 or r < 0.014:
            return
        for k in range(3 if depth == 0 else 2):
            t = rnd.uniform(0.55, 1.0) if k else 1.0
            idx = min(n, max(1, round(t * n)))
            side = Vector((rnd.uniform(-1, 1), rnd.uniform(0.15, 0.9), rnd.uniform(-1, 1))).normalized()
            branch(pts[idx], (d * 0.55 + side * 0.75).normalized(), length * rnd.uniform(0.6, 0.78), radii[idx] * rnd.uniform(0.55, 0.72), depth + 1)

    mb.lathe([(0.24, 0.0), (0.17, 0.08), (0.14, 0.3)], M["bark"], seg=8, origin=o)
    branch(Vector(o) + Vector((0, 0.25, 0)), Vector((0.06, 1, 0.04)).normalized(), height * 0.42, 0.135, 0)


def build_trees(coll):
    mb = MB("park_trees")
    for i, (x, z, height) in enumerate(TREES):
        bare_tree(mb, (x, 0, z), 11 + i * 7, height)
        solid("tree_%d" % i, x - 0.22, x + 0.22, z - 0.22, z + 0.22, 2.6)
    mb.build(coll, colour)


def build_lamps(coll):
    mb = MB("park_lamps")
    for name, (x, z) in LAMPS.items():
        o = (x, 0, z)
        mb.lathe([(0.11, 0.0), (0.1, 0.12), (0.06, 0.2)], M["p_pole"], seg=8, origin=o)
        mb.tube([(x, 0.2, z), (x, 3.76, z)], [0.055, 0.04], M["p_pole"], seg=8, caps=False)
        mb.lathe([(0.04, 3.74), (0.1, 3.8), (0.12, 3.86)], M["p_pole"], seg=8, origin=o)
        mb.lathe([(0.12, 3.86), (0.2, 4.0), (0.2, 4.12), (0.13, 4.26)], M["lamp"], seg=10, origin=o)
        mb.lathe([(0.25, 4.23), (0.13, 4.3), (0.0, 4.36)], M["p_pole"], seg=10, origin=o)
        P.light(mb, "park_" + name, (x, 4.06, z), LAMP, 4.0, 11.0, 0.03)
        P.drip(mb, (x + 0.23, 4.23, z))
        solid("lamp_" + name, x - 0.12, x + 0.12, z - 0.12, z + 0.12, 3.4)
    mb.build(coll, colour)


# ---------------------------------------------------------------- benches, the clock, the fountain, the gate's things

def bench(mb, name, x, z, yaw, back):
    """A slatted bench; the sitter faces yaw."""
    L, D, H = 1.5, 0.42, 0.42
    mb.push(kit.yaw_frame((x, 0, z), yaw))
    for s in (-1, 1):
        mb.box((s * 0.55 - 0.05, 0, -D / 2 + 0.03), (s * 0.55 + 0.05, H - 0.04, D / 2 - 0.03), M["concrete"], bevel=0.01)
    for k in range(4):
        mb.box((-L / 2, H - 0.04, -D / 2 + k * D / 4 + 0.006), (L / 2, H, -D / 2 + (k + 1) * D / 4 - 0.006), M["wood_bench"], grain="x", bevel=0.006)
    if back:
        for s in (-1, 1):
            mb.box((s * 0.55 - 0.025, H - 0.04, -D / 2 - 0.05), (s * 0.55 + 0.025, 0.86, -D / 2 - 0.01), M["dark"])
        for y in (0.62, 0.78):
            mb.box((-L / 2, y - 0.055, -D / 2 - 0.012), (L / 2, y + 0.055, -D / 2 + 0.02), M["wood_bench"], grain="x", bevel=0.006)
    mb.pop()
    solid("bench_" + name, *turned(x, z, yaw, -L / 2, L / 2, -D / 2, D / 2), H)
    if back:
        solid("bench_" + name + "_back", *turned(x, z, yaw, -L / 2, L / 2, -D / 2 - 0.05, -D / 2 + 0.02), 0.84)


def vending(mb, name, x, z, body, accent):
    """A drinks machine facing +Z: a lit window of cans over a hatch. Nothing in it is for sale."""
    W_, D_, H_ = 1.0, 0.72, 1.83
    f = D_ / 2
    mb.push(Matrix.Translation(Vector((x, 0, z))))
    mb.box((-W_ / 2 + 0.03, 0, -f + 0.03), (W_ / 2 - 0.03, 0.05, f - 0.03), M["dark"])
    mb.box((-W_ / 2, 0.05, -f), (W_ / 2, H_, f), M[body], bevel=0.02)
    y0, y1 = 0.78, 1.64
    mb.quad((-0.43, y0, f + 0.002), (0.29, y0, f + 0.002), (0.29, y1, f + 0.002), (-0.43, y1, f + 0.002), M["panel"])
    cans = ("p_red", "p_blue", "p_yellow", "p_green", "p_white")
    for row in range(3):
        yy = y0 + 0.07 + row * 0.285
        mb.box((-0.43, yy - 0.022, f + 0.002), (0.29, yy, f + 0.016), M["p_white"])
        for k in range(8):
            u = -0.386 + k * 0.09
            mb.box((u - 0.03, yy, f + 0.004), (u + 0.03, yy + 0.17, f + 0.014), M[cans[(k * 3 + row * 2) % 5]])
    mb.box((0.33, 0.92, f), (0.46, 1.5, f + 0.012), M["dark"], bevel=0.006)
    mb.box((-0.38, 0.2, f), (0.24, 0.44, f + 0.014), M["dark"], bevel=0.01)
    mb.box((-W_ / 2 + 0.02, 1.68, f), (W_ / 2 - 0.02, 1.8, f + 0.008), M[accent])
    P.drip(mb, (0.0, H_, f))
    mb.pop()
    solid("vending_" + name, x - W_ / 2, x + W_ / 2, z - f, z + f, H_)


def build_furniture(coll):
    mb = MB("park_furniture")
    for name, (x, z, yaw, back) in BENCHES.items():
        bench(mb, name, x, z, yaw, back)
    for i, (x, z, body, accent) in enumerate(VENDING):
        vending(mb, "ab"[i], x, z, body, accent)
    vx, vz = (VENDING[0][0] + VENDING[1][0]) / 2, VENDING[0][1] + 0.36
    P.light(mb, "park_vending", (vx, 1.25, vz + 0.07), COOL, 2.2, 6.0, 0.08)
    # The name on a granite pillar by the gate, read coming in and from the park.
    px, pz = PILLAR
    mb.box((px - 0.18, 0, pz - 0.18), (px + 0.18, 1.3, pz + 0.18), M["granite"], bevel=0.03)
    mb.box((px - 0.24, 0, pz - 0.24), (px + 0.24, 0.12, pz + 0.24), M["concrete_dark"], bevel=0.02)
    for facing in ((0, 0, -1), (-1, 0, 0), (0, 0, 1)):
        mb.push(frame((px + facing[0] * 0.182, 0, pz + facing[2] * 0.182), facing))
        text(mb, NAME, M["white_ink"], (0, 0.7, 0.001), 1.02, font="jp", vertical=True, maxw=0.22, gap=0.95)
        mb.pop()
    solid("pillar", px - 0.18, px + 0.18, pz - 0.18, pz + 0.18, 1.3)
    # The notice board, facing the way in.
    nx, nz = NOTICE
    mb.push(kit.yaw_frame((nx, 0, nz), math.pi / 2))
    for s in (-1, 1):
        mb.box((s * 0.78 - 0.04, 0, -0.04), (s * 0.78 + 0.04, 2.05, 0.04), M["wood_trim"], grain="y", bevel=0.006)
    mb.box((-0.74, 0.85, -0.025), (0.74, 1.9, 0.025), M["p_green"], bevel=0.006)
    mb.box((-0.92, 2.05, -0.2), (0.92, 2.11, 0.22), M["wood_trim"], grain="x", bevel=0.008)
    mb.box((-0.74, 1.68, 0.025), (0.74, 1.9, 0.032), M["p_white"])
    text(mb, NAME, M["tile_ink"], (0, 1.79, 0.034), 0.13, font="jp", maxw=1.3)
    text(mb, "おしらせ", M["white_ink"], (-0.42, 1.56, 0.027), 0.09, font="jp", maxw=0.5)
    rnd = random.Random(6)
    for (u, y, w, h, key) in ((-0.42, 1.2, 0.5, 0.54, "note"), (0.14, 1.3, 0.34, 0.46, "note_blue"), (0.5, 1.22, 0.3, 0.42, "note"), (0.2, 0.98, 0.42, 0.16, "note")):
        mb.box((u - w / 2, y - h / 2, 0.025), (u + w / 2, y + h / 2, 0.029), M[key])
        for k in range(max(2, int(h / 0.07))):
            yy = y + h / 2 - 0.06 - k * 0.065
            if yy > y - h / 2 + 0.03:
                mb.box((u - w / 2 + 0.03, yy - 0.006, 0.029), (u + w / 2 - 0.03 - rnd.uniform(0, w * 0.4), yy + 0.006, 0.0305), M["ink"])
    P.drip(mb, (0.0, 2.05, 0.22))
    mb.pop()
    solid("notice", *turned(nx, nz, math.pi / 2, -0.82, 0.82, -0.06, 0.06), 2.1)
    # The clock on its pole, a face to the field and a face to the gate.
    cx, cz = CLOCK
    mb.lathe([(0.1, 0.0), (0.09, 0.1), (0.05, 0.18)], M["p_pole"], seg=8, origin=(cx, 0, cz))
    mb.tube([(cx, 0.18, cz), (cx, 3.3, cz)], [0.05, 0.04], M["p_pole"], seg=8, caps=False)
    mb.box((cx - 0.3, 3.3, cz - 0.09), (cx + 0.3, 3.9, cz + 0.09), M["p_pole"], bevel=0.03)
    for s in (-1, 1):
        mb.push(frame((cx, 3.6, cz + s * 0.092), (0, 0, s)))
        ring = [(0.25 * math.cos(2 * math.pi * k / 16), 0.25 * math.sin(2 * math.pi * k / 16), 0.0) for k in range(16)]
        mb.poly(ring, M["dial"], uvs=[(0.5, 0.5)] * 16)
        for k in range(12):
            a = 2 * math.pi * k / 12
            r0, r1 = (0.19, 0.235) if k % 3 == 0 else (0.215, 0.235)
            mb.push(Matrix.Rotation(-a, 4, "Z"))
            mb.box((-0.008, r0, 0.001), (0.008, r1, 0.004), M["tile_ink"])
            mb.pop()
        for (angle, length, width) in ((2 * math.pi * (9 + 42 / 60) / 12, 0.13, 0.014), (2 * math.pi * 42 / 60, 0.2, 0.01)):   # 9:42
            mb.push(Matrix.Rotation(-angle, 4, "Z"))
            mb.box((-width, -0.02, 0.004), (width, length, 0.008), M["tile_ink"])
            mb.pop()
        mb.pop()
    P.drip(mb, (cx + 0.3, 3.3, cz))
    solid("clock", cx - 0.11, cx + 0.11, cz - 0.11, cz + 0.11, 3.3)
    # The drinking fountain.
    fx, fz = FOUNTAIN
    mb.box((fx - 0.2, 0, fz - 0.2), (fx + 0.2, 0.78, fz + 0.2), M["concrete"], bevel=0.03)
    mb.lathe([(0.12, 0.78), (0.19, 0.86), (0.17, 0.87), (0.06, 0.815), (0.0, 0.81)], M["steel"], seg=12, origin=(fx, 0, fz))
    mb.tube([(fx, 0.81, fz), (fx, 0.9, fz), (fx + 0.045, 0.925, fz)], 0.011, M["steel"], seg=5)
    mb.tube([(fx + 0.2, 0.5, fz), (fx + 0.27, 0.5, fz), (fx + 0.27, 0.44, fz)], 0.012, M["steel"], seg=5)
    mb.box((fx + 0.2, 0.0, fz - 0.16), (fx + 0.5, 0.05, fz + 0.16), M["concrete_dark"], bevel=0.01)
    solid("fountain", fx - 0.2, fx + 0.2, fz - 0.2, fz + 0.2, 0.86)
    mb.build(coll, colour)


# ---------------------------------------------------------------- the play things

def build_play(coll):
    # Swings: two seats under a blue frame, one hanging as if someone just got off.
    mb = MB("park_play_west")
    sx, sz = SWINGS
    L, H, spread = 3.4, 2.25, 0.85
    mb.push(kit.yaw_frame((sx, 0, sz), math.pi / 2))
    for s in (-1, 1):
        for t in (-1, 1):
            mb.tube([(s * (L / 2 + 0.12), 0, t * spread), (s * L / 2, H, 0)], 0.04, M["p_blue"], seg=6, caps=False)
        mb.tube([(s * (L / 2 + 0.07), 0.95, -spread * 0.58), (s * (L / 2 + 0.07), 0.95, spread * 0.58)], 0.025, M["p_blue"], seg=5, caps=False)
    mb.tube([(-L / 2 - 0.06, H, 0), (L / 2 + 0.06, H, 0)], 0.045, M["p_blue"], seg=6)
    for i, u in enumerate((-0.8, 0.8)):
        sway = (0.1, -0.22)[i]
        for du in (-0.22, 0.22):
            mb.tube([(u + du, H - 0.04, 0), (u + du, 0.5, sway)], 0.009, M["steel"], seg=3, caps=False)
        mb.box((u - 0.25, 0.46, sway - 0.09), (u + 0.25, 0.5, sway + 0.09), M["p_red" if i == 0 else "p_yellow"], bevel=0.008)
    mb.pop()
    solid("swings", *turned(sx, sz, math.pi / 2, -L / 2 - 0.16, L / 2 + 0.16, -spread - 0.05, spread + 0.05), H + 0.05)
    mb.build(coll, colour)

    mb = MB("park_play_north")
    # Slide: a ladder at the west end, a deck, and a steel chute down toward +X.
    lx, lz = SLIDE
    deck = 1.5
    mb.push(Matrix.Translation(Vector((lx, 0, lz))))
    for u in (-2.25, -1.25):
        for w in (-0.42, 0.42):
            mb.tube([(u, 0, w), (u, deck + 0.78, w)], 0.03, M["p_yellow"], seg=6)
    mb.box((-2.3, deck - 0.05, -0.45), (-1.2, deck, 0.45), M["p_green"], bevel=0.01)
    for w in (-0.42, 0.42):
        mb.tube([(-2.25, deck + 0.75, w), (-1.25, deck + 0.75, w)], 0.025, M["p_yellow"], seg=5, caps=False)
        mb.tube([(-2.25, deck + 0.4, w), (-1.25, deck + 0.4, w)], 0.02, M["p_yellow"], seg=5, caps=False)
        mb.tube([(-2.95, 0, w * 0.72), (-2.3, deck, w * 0.72), (-2.28, deck + 0.75, w)], 0.025, M["p_red"], seg=5, caps=False)
    for k in range(6):
        t = (k + 0.7) / 6.7
        mb.tube([(-2.95 + 0.65 * t, deck * t, -0.3), (-2.95 + 0.65 * t, deck * t, 0.3)], 0.02, M["p_red"], seg=5, caps=False)
    run = [(-1.2, deck), (-0.6, deck - 0.34), (1.6, 0.42), (2.0, 0.31), (2.4, 0.29)]
    for (ax, ay), (bx, by) in zip(run[:-1], run[1:]):
        top = [(ax, ay, 0.33), (bx, by, 0.33), (bx, by, -0.33), (ax, ay, -0.33)]
        mb.poly(top, M["steel"])
        mb.poly([(p[0], p[1] - 0.03, p[2]) for p in top[::-1]], M["p_green"])
        for w in (-0.33, 0.33):
            side = [(ax, ay - 0.03, w), (bx, by - 0.03, w), (bx, by + 0.16, w), (ax, ay + 0.16, w)]
            mb.poly(side if w > 0 else side[::-1], M["p_green"])
            mb.poly(side[::-1] if w > 0 else side, M["p_green"])
    for u, y in ((0.5, 0.82), (2.0, 0.28)):
        for w in (-0.3, 0.3):
            mb.tube([(u, 0, w), (u, y, w)], 0.028, M["p_yellow"], seg=5, caps=False)
    mb.pop()
    solid("slide_ladder", lx - 3.0, lx - 1.2, lz - 0.47, lz + 0.47, deck + 0.8)
    solid("slide_chute", lx - 1.2, lx + 0.9, lz - 0.36, lz + 0.36, deck + 0.16)
    solid("slide_foot", lx + 0.9, lx + 2.4, lz - 0.36, lz + 0.36, 0.86)
    # Sandbox: a low concrete rim a guest steps over, a pail and a spade left in the sand.
    bx0, bx1, bz0, bz1 = SANDBOX
    for (a0, a1, c0, c1) in ((bx0, bx1, bz0, bz0 + 0.14), (bx0, bx1, bz1 - 0.14, bz1), (bx0, bx0 + 0.14, bz0 + 0.14, bz1 - 0.14), (bx1 - 0.14, bx1, bz0 + 0.14, bz1 - 0.14)):
        mb.box((a0, 0, c0), (a1, 0.1, c1), M["concrete"], bevel=0.015)
    mb.lathe([(0.0, 0.05), (0.07, 0.05), (0.095, 0.2), (0.1, 0.2), (0.085, 0.07), (0.0, 0.07)], M["p_red"], seg=8, origin=(bx0 + 1.0, 0, bz0 + 0.9))
    mb.push(kit.yaw_frame((bx0 + 1.5, 0.055, bz0 + 1.25), 0.7) @ Matrix.Rotation(-1.35, 4, "X"))
    mb.box((-0.045, 0.0, -0.004), (0.045, 0.11, 0.004), M["p_yellow"])
    mb.tube([(0, 0.1, 0), (0, 0.3, 0)], 0.009, M["p_yellow"], seg=4)
    mb.pop()
    # Jungle gym: a cube of bars three cells a side.
    gx, gz = GYM
    cell, levels = 0.8, (0.72, 1.46, 2.2)
    marks = [-1.2 + i * cell for i in range(4)]
    for u in marks:
        for w in marks:
            mb.tube([(gx + u, 0, gz + w), (gx + u, levels[-1], gz + w)], 0.028, M["p_blue"], seg=5, caps=False)
    for k, y in enumerate(levels):
        for w in marks:
            mb.tube([(gx - 1.2, y, gz + w), (gx + 1.2, y, gz + w)], 0.025, M["p_yellow" if k != 1 else "p_red"], seg=5)
        for u in marks:
            mb.tube([(gx + u, y, gz - 1.2), (gx + u, y, gz + 1.2)], 0.025, M["p_yellow" if k != 1 else "p_red"], seg=5)
    solid("jungle_gym", gx - 1.23, gx + 1.23, gz - 1.23, gz + 1.23, levels[-1] + 0.03)
    mb.build(coll, colour)

    mb = MB("park_play_east")
    # Three concrete pipes, two on the ground and one on top, lying along Z.
    px, pz = PIPES
    for dx, y in ((-0.52, 0.5), (0.52, 0.5), (0.0, 0.5 + math.sqrt(1 - 0.52 ** 2))):
        mb.push(kit.tip((px + dx, y, pz)))
        mb.lathe([(0.41, -1.1), (0.5, -1.1), (0.5, 1.1), (0.41, 1.1), (0.41, -1.1)], M["concrete"], seg=14)
        mb.pop()
    for dx in (-1.06, 1.06):
        for dz in (-0.7, 0.7):
            mb.box((px + dx - 0.07, 0, pz + dz - 0.12), (px + dx + 0.07, 0.12, pz + dz + 0.12), M["concrete_dark"], bevel=0.01)
    solid("pipes", px - 1.02, px + 1.02, pz - 1.1, pz + 1.1, 1.85)
    # The play mound: three concrete steps, the lowest one low enough to hop on to.
    mx, mz = MOUND
    for i, (half, y0, y1, key) in enumerate(((1.5, 0.0, 0.5, "concrete"), (1.0, 0.5, 1.1, "faded"), (0.5, 1.1, 1.8, "concrete"))):
        mb.box((mx - half, y0, mz - half), (mx + half, y1, mz + half), M[key], bevel=0.035, skip="y")
        solid("mound_%d" % i, mx - half, mx + half, mz - half, mz + half, y1, y0)
    for (u, y, w) in ((-0.4, 0.74, 1.0), (0.35, 0.86, 1.0), (1.0, 0.8, -0.3), (-1.0, 0.82, 0.4), (0.1, 1.42, 0.5), (-0.5, 1.46, -0.1)):
        if abs(w) >= abs(u):
            mb.box((mx + u - 0.09, y - 0.05, mz + w - 0.012 * (1 if w > 0 else -1)), (mx + u + 0.09, y + 0.05, mz + w + 0.004 * (1 if w > 0 else -1)), M["concrete_dark"])
        else:
            mb.box((mx + u - 0.012 * (1 if u > 0 else -1), y - 0.05, mz + w - 0.09), (mx + u + 0.004 * (1 if u > 0 else -1), y + 0.05, mz + w + 0.09), M["concrete_dark"])
    mb.build(coll, colour)


# ---------------------------------------------------------------- the toilet block

def build_toilet(coll):
    mb = MB("park_toilet")
    x0, x1, z0, z1 = TOILET
    h = 2.6
    mb.box((x0, 0, z0), (x1, h, z1), M["concrete"], bevel=0.02, skip="y")
    mb.box((x0 - 0.3, h, z0 - 0.55), (x1 + 0.3, h + 0.14, z1 + 0.3), M["concrete_dark"], bevel=0.02)
    mb.box((x0 - 0.02, 0, z0 - 0.02), (x1 + 0.02, 0.5, z1 + 0.02), M["concrete_dark"], bevel=0.01, skip="y")
    mb.push(frame((x1, 0, z0), (0, 0, -1)))     # the front, u from the east corner
    for i, (u, key) in enumerate(((0.45, "p_red"), (2.25, "p_blue"))):
        mb.quad((u, 0.02, 0.022), (u + 0.9, 0.02, 0.022), (u + 0.9, 2.0, 0.022), (u, 2.0, 0.022), M["dark"])
        for (a, b, c, d) in ((u - 0.06, u, 0.0, 2.06), (u + 0.9, u + 0.96, 0.0, 2.06), (u - 0.06, u + 0.96, 2.0, 2.06)):
            mb.box((a, c, 0.02), (b, d, 0.05), M[key], bevel=0.004)
        mb.box((u + 0.3, 2.14, 0.02), (u + 0.6, 2.44, 0.03), M[key], bevel=0.004)
        mb.push(kit.tip((u + 0.45, 2.36, 0.031)))
        mb.lathe([(0.0, 0.0), (0.035, 0.0)], M["p_white"], seg=10)
        mb.pop()
        skirt = 0.075 if i == 0 else 0.04
        mb.poly([(u + 0.45 - skirt, 2.17, 0.031), (u + 0.45 + skirt, 2.17, 0.031), (u + 0.49, 2.31, 0.031), (u + 0.41, 2.31, 0.031)], M["p_white"])
    mb.quad((1.5, 2.16, 0.022), (2.1, 2.16, 0.022), (2.1, 2.4, 0.022), (1.5, 2.4, 0.022), M["slit"])
    mb.box((1.45, 2.47, 0.02), (2.15, 2.53, 0.16), M["dark"], bevel=0.006)
    mb.box((1.5, 2.44, 0.05), (2.1, 2.47, 0.13), M["tube"])
    P.light(mb, "park_toilet", (1.8, 2.42, 0.1), COOL, 2.4, 6.5, 0.2)
    P.glow(mb, (1.8, 2.28, 0.4), COOL, 0.6, 3.0)
    for u in (0.3, 1.8, 3.3):
        P.drip(mb, (u, h, 0.55))
    mb.pop()
    for (zz) in (z0 + 0.7, z0 + 1.9):
        mb.quad((x1 + 0.022, 2.16, zz + 0.5), (x1 + 0.022, 2.16, zz), (x1 + 0.022, 2.4, zz), (x1 + 0.022, 2.4, zz + 0.5), M["slit"])
    solid("toilet", x0, x1, z0, z1, h)
    a0, a1, c0, c1 = SCREEN
    mb.box((a0, 0, c0), (a1, 1.9, c1), M["concrete"], bevel=0.02, skip="y")
    mb.box((a0 - 0.03, 1.9, c0 - 0.03), (a1 + 0.03, 1.96, c1 + 0.03), M["concrete_dark"], bevel=0.01)
    solid("toilet_screen", a0, a1, c0, c1, 1.96)
    mb.build(coll, colour)


# ---------------------------------------------------------------- the contract

def spot(x, z):
    return [round(x, 2), 0, round(z, 2)]


def behind(box, by):
    """The point `by` metres past a collider's far side, on the line from the middle of the field through its middle."""
    fx, fz = (FIELD["minX"] + FIELD["maxX"]) / 2, (FIELD["minZ"] + FIELD["maxZ"]) / 2
    cx, cz = (box["minX"] + box["maxX"]) / 2, (box["minZ"] + box["maxZ"]) / 2
    dx, dz = cx - fx, cz - fz
    length = math.hypot(dx, dz)
    dx, dz = dx / length, dz / length
    # How far along that line the box's own far face is.
    reach = min((box["maxX"] - box["minX"]) / 2 / max(abs(dx), 1e-6), (box["maxZ"] - box["minZ"]) / 2 / max(abs(dz), 1e-6))
    return spot(cx + dx * (reach + by), cz + dz * (reach + by))


def park_contract():
    tx0, tx1, tz0, tz1 = TOILET
    vx = (VENDING[0][0] + VENDING[1][0]) / 2
    mx, mz = MOUND
    fx, fz = (FIELD["minX"] + FIELD["maxX"]) / 2, (FIELD["minZ"] + FIELD["maxZ"]) / 2
    return {
        "note": "The neighbourhood park of park.glb, in world coordinates (metres). tools/blender/park/build.py writes this section, the park's entry of world.districts and nodes.park from the numbers it builds with, and tools/blender/park/verify.py checks them against the exported models. The ground is flat at the alley's height. `rect` is the outer face of the hedge that closes it on all four sides; a low fence runs along the hedge's inner face, 0.8 m in, which is where the district's `walk` ends. The way in is the gap in the south hedge between x `gate.minX` and `gate.maxX`, where the alley's passage ends, with one car stop in its middle. `field` is the packed earth kept clear for playground games: no collider reaches into it and nothing hangs over it below 2.5 m. `boxes` are the walk colliders, each an upright box from `minY` to `maxY`: a top at or under 0.53 m (the benches' seats, the mound's first step) can be stood on, anything taller is a wall. `large` names the things a guest can walk all the way round, by their colliders. Every spot of `spots` and `hides` clears every collider by the avatar radius (0.27 m) and can be walked to from the spawn; a guest standing at a spot of `hides` is out of sight from the middle of the field. The vending machines are models: nothing is bought from them.",
        "name": NAME,
        "rect": PARK,
        "gate": {"minX": GATE[0], "maxX": GATE[1], "z": PARK["minZ"]},
        "field": FIELD,
        "lights": ["light_park_" + name for name in LAMPS] + ["light_park_vending", "light_park_toilet"],
        "boxes": COLS,
        "large": {
            "swings": ["col_park_swings"],
            "slide": ["col_park_slide_ladder", "col_park_slide_chute", "col_park_slide_foot"],
            "jungleGym": ["col_park_jungle_gym"],
            "pipes": ["col_park_pipes"],
            "mound": ["col_park_mound_0"],
            "toilet": ["col_park_toilet"],
            "vending": ["col_park_vending_a", "col_park_vending_b"],
            "notice": ["col_park_notice"],
            "shrubsSouth": ["col_park_shrubs_south"],
            "shrubsWest": ["col_park_shrubs_west"],
            "shrubsNorth": ["col_park_shrubs_north"],
        },
        "spots": {
            "gate": spot(sum(GATE) / 2, PARK["minZ"] + 1.9),
            "field": spot(fx, fz),
            "swings": spot(SWINGS[0] + 1.9, SWINGS[1]),
            "slide": spot(SLIDE[0] + 3.0, SLIDE[1]),
            "sandbox": spot((SANDBOX[0] + SANDBOX[1]) / 2, (SANDBOX[2] + SANDBOX[3]) / 2),
            "jungleGym": spot(GYM[0], GYM[1] - 1.9),
            "pipes": spot(PIPES[0] - 1.7, PIPES[1]),
            "mound": spot(mx, mz - 2.1),
            "toilet": spot((SCREEN[0] + SCREEN[1]) / 2, (SCREEN[3] + tz0) / 2),
            "fountain": spot(FOUNTAIN[0], FOUNTAIN[1] + 0.7),
            "clock": spot(CLOCK[0] + 0.7, CLOCK[1]),
            "vending": spot(vx, VENDING[0][1] + 1.1),
            "notice": spot(NOTICE[0] + 0.9, NOTICE[1]),
            "pillar": spot(PILLAR[0], PILLAR[1] + 0.8),
        },
        "hides": {
            "behindToilet": spot((tx0 + tx1) / 2, tz1 + 0.8),
            "toiletScreen": spot((SCREEN[0] + SCREEN[1]) / 2, (SCREEN[3] + tz0) / 2),
            "behindPipes": spot(PIPES[0] + 1.75, PIPES[1]),
            "behindVending": spot(vx, (PARK["minZ"] + EDGE + VENDING[0][1] - 0.36) / 2),
            "behindMound": behind(COLS["col_park_mound_0"], 0.6),
            "behindShrubsSouth": behind(COLS["col_park_shrubs_south"], 0.55),
            "behindShrubsWest": behind(COLS["col_park_shrubs_west"], 0.55),
            "behindShrubsNorth": behind(COLS["col_park_shrubs_north"], 0.55),
        },
    }


def write_contract():
    with open(CONTRACT) as fh:
        doc = json.load(fh)
    doc["models"]["park"] = "/models/park.glb"
    doc["modelsLow"]["park"] = "/models/park_low.glb"
    district = {"name": "park", "model": "park", "bounds": BOUNDS, "walk": [WALK], "near": NEAR}
    doc["world"]["districts"] = [district if d["name"] == "park" else d for d in doc["world"]["districts"]]
    park = park_contract()
    doc["world"]["park"] = park
    doc["nodes"]["park"] = {
        "required": ["park_ground", "park_trees"] + sorted(COLS) + park["lights"],
        "notes": {
            "meshes": "One mesh per part of the park and material: park_ground (earth, paving, sand), park_skirt (dark ground past the hedge), park_edge (hedge, low fence, gate, shrubs), park_trees, park_lamps, park_furniture (benches, vending machines, name pillar, notice board, clock, fountain), park_play_west|north|east and park_toilet, with wood split by grain as in the alley. Nothing in the file is nested or animated.",
            "materials": "The alley's palette with no textures: M_wet_asphalt__tar_earth (plain wet ground, tinted earth and sand per vertex), M_wet_asphalt__paving, M_concrete (the hedge and the shrubs too, tinted green), M_tile, M_wood_dark, M_metal_dark, M_paper_sign and the lamps, each colour a vertex-colour tint over one material, with the practical lights baked into vertex colour the same way. The lettering (" + NAME + ", おしらせ) is geometry.",
        },
        "prefixes": {
            "col_": "Same as alley: every box of world.park.boxes, each an axis-aligned upright box. They stand in the page's physics only while the district is in.",
            "light_": "Same as alley: the five park lamps (light_park_gate, _south, _west, _east, _north), the glow of the vending machines and the tube over the toilet doors. They join the light rig with the district and leave with it.",
            "drip_": "Same as alley, under the lamps' caps, the clock, the notice board's roof and the toilet's eaves.",
        },
    }
    with open(CONTRACT, "w") as fh:
        fh.write(json.dumps(doc, indent=2, ensure_ascii=False) + "\n")
    return doc


def fold_grain(coll):
    """Joins each part's wood running along z into its wood along x (festival/build.py): a draw call
    saved matters more on a phone than which way a bench's grain runs."""
    for z in [o for o in coll.objects if o.name.endswith("_grain_z")]:
        x = coll.objects.get(z.name[:-1] + "x")
        if x is None:
            continue
        with bpy.context.temp_override(active_object=x, object=x, selected_objects=[x, z], selected_editable_objects=[x, z]):
            bpy.ops.object.join()


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    coll = bpy.context.scene.collection
    make_materials()
    build_ground(coll)
    build_edge(coll)
    build_trees(coll)
    build_lamps(coll)
    build_furniture(coll)
    build_play(coll)
    build_toilet(coll)
    BAKE.extend(kit.glb_lights(os.path.join(ROOT, "public", "models", "alley.glb")))
    BAKE.extend((pos, colour_, intensity, reach) for (_, pos, colour_, intensity, reach, _, _) in P.LIGHTS)
    BAKE.extend(P.GLOWS)
    made = kit.flush()
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in made)
    fold_grain(coll)
    for name, box in COLS.items():
        collider(coll, name[len("col_"):], (box["minX"], box["minY"], box["minZ"]), (box["maxX"], box["maxY"], box["maxZ"]))
    for (name, pos, colour_, intensity, reach, flicker, shadow) in P.LIGHTS:
        empty(coll, "light_" + name, pos, extras={"color": [float(c) for c in colour_], "intensity": float(intensity), "range": float(reach), "flicker": float(flicker), "shadow": int(shadow)})
    for i, pos in enumerate(sorted(P.DRIPS, key=lambda p: (-p[2], p[0]))):
        empty(coll, "drip_park_%02d" % i, pos, size=0.05)
    if tris > TRIANGLE_BUDGET:
        raise SystemExit("park: %d triangles, over the budget of %d" % (tris, TRIANGLE_BUDGET))
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format="GLB", export_extras=True, export_yup=True, export_apply=False,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
        export_cameras=False, export_lights=False, export_tangents=False,
    )
    doc = write_contract()
    kit.contract_names(OUT, list(doc["materials"]["names"].keys()))
    out = kit.pack_glb(OUT)
    print("PARK %s  %.2f MB  %d tris  %d meshes  %d primitives  %d materials  %d colliders  %d lights  %d drips" % (
        OUT, os.path.getsize(OUT) / 1e6, tris, len(out["meshes"]), sum(len(m["primitives"]) for m in out["meshes"]),
        len(out["materials"]), len(COLS), len(P.LIGHTS), len(P.DRIPS)), flush=True)


main()
