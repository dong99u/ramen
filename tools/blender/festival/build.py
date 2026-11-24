"""Builds public/models/festival.glb: the matsuri corners around the cart. A takoyaki stall in the
left pocket, a goldfish-scooping booth on the left of the alley run, a small shrine with an omikuji box
and an ema rack in the right pocket, and the review board on the cart's left front post.

Usage: npm run assets:festival   (this script, then gltfpack). tools/blender/festival/verify.py checks
the result against alley.glb and yatai.glb and renders it.

The places are authored in world coordinates (three.js axes, metres) with the alley's mesh kit, so
they share its look: flat materials tinted per vertex, the practical lights baked into vertex colour.
The script also writes shared/contract.json world.festival from the same numbers it builds with."""
import glob
import json
import math
import os
import random
import sys
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "alley"))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix  # noqa: E402

import kit  # noqa: E402
import parts as P  # noqa: E402
from kit import MB, ROOT, Tint, collider, empty, frame, material, text  # noqa: E402
from parts import M  # noqa: E402

OUT = os.path.join(ROOT, "public", "models", "festival.glb")
CONTRACT = os.path.join(ROOT, "shared", "contract.json")
TRIANGLE_BUDGET = 60_000


def linear(hex_colour):
    """An sRGB hex colour as a linear tuple."""
    c = [int(hex_colour.lstrip("#")[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def font(name):
    """A system font by its file name, matched whatever Unicode form the file system stores it in."""
    for path in glob.glob("/System/Library/Fonts/*.tt[cf]"):
        if unicodedata.normalize("NFC", os.path.basename(path)) == name:
            return path
    raise SystemExit("missing font " + name)


kit.FONTS["jp"] = font("ヒラギノ角ゴシック W7.ttc")

# ---------------------------------------------------------------- layout (world metres, +Z toward the alley)

TAKO = {"at": (-3.18, 3.65), "half": (0.77, 0.37), "yaw": math.pi / 2}  # facing across the road from the left
GOLD = {"wall": -2.6, "z": 16.95, "depth": 0.78, "half": 0.6}  # booth against the left wall of the run, facing +X
HOKORA = {"wall": 5.0, "z": 2.2, "depth": 0.6, "half": 0.32}   # shrine in front of the right pocket's door, facing -X
EMA = {"at": (3.6, 2.85), "half": (0.55, 0.12)}                # free-standing rack facing +Z
BOARD = {"x": -2.85, "z": 1.972, "half": 0.2, "y": (0.85, 1.6)}  # cork board centred on the cart's left front post

GRIDDLE = {"cols": 8, "rows": 4, "pitch": 0.052, "top": 0.99, "centre": (0.05, 0.12)}  # in the stall's frame
SAUCE = (-0.48, 0.966, -0.14)  # centre of the sauce surface in the stall's frame
EMPTY_WELLS = {(0, 7), (1, 6), (3, 0), (2, 7), (0, 6)}
TUB = {"u": 0.49, "w": (0.17, 0.65), "water": 0.39}             # in the booth's frame
EMA_ROWS = (1.5, 1.2)
EMA_COLS = [-0.42 + i * 0.12 for i in range(8)]
EMA_HUNG = {(0, 1), (0, 4), (0, 6), (1, 2), (1, 5)}
PLAQUE = (0.15, 0.1, 0.008)


def make_materials():
    # The alley's wood takes its brown from a texture. Untextured, the base colour is the brown and the tints shade it.
    wood = material("M_wood_dark", linear("#8a6d55"), rough=0.75)
    tile = material("M_tile__flat", (1, 1, 1), rough=0.4)
    paper = material("M_paper_sign__flat", (1, 1, 1), rough=0.85)
    cloth = material("M_cloth_coat_flat", (1, 1, 1), rough=0.85, double=True)
    metal = material("M_metal_dark__flat", (0.3, 0.31, 0.33), rough=0.6, metal=0.6)
    food = material("M_food_takoyaki", (1, 1, 1), rough=0.45)
    M.update(
        wood_mid=Tint(wood, (0.74, 0.68, 0.62), "mid"),
        wood_trim=Tint(wood, (0.3, 0.25, 0.22), "trim"),
        wood_pale=Tint(wood, (1.0, 0.95, 0.86), "pale"),
        wood_cart=Tint(wood, (0.66, 0.6, 0.53), "cart"),
        concrete=Tint(tile, (0.5, 0.5, 0.48), "concrete"),
        stone=Tint(tile, (0.42, 0.42, 0.45), "stone"),
        tile_ink=Tint(tile, (0.04, 0.035, 0.035), "ink"),
        red_paint=Tint(tile, (0.62, 0.07, 0.05), "red"),
        p_white=Tint(tile, (0.84, 0.85, 0.83), "p_white"),
        p_blue=Tint(tile, (0.07, 0.24, 0.62), "p_blue"),
        p_sky=Tint(tile, (0.36, 0.62, 0.86), "p_sky"),
        p_brown=Tint(tile, (0.28, 0.12, 0.05), "p_brown"),
        p_yellow=Tint(tile, (0.85, 0.66, 0.1), "p_yellow"),
        roof_copper=Tint(tile, (0.16, 0.27, 0.24), "copper"),
        fish_orange=Tint(tile, (0.95, 0.32, 0.03), "fish_orange"),
        fish_red=Tint(tile, (0.78, 0.07, 0.04), "fish_red"),
        fish_white=Tint(tile, (0.92, 0.9, 0.86), "fish_white"),
        fish_black=Tint(tile, (0.05, 0.05, 0.06), "fish_black"),
        white_ink=Tint(paper, (0.92, 0.91, 0.87), "white"),
        cork=Tint(paper, (0.36, 0.2, 0.085), "cork"),
        cloth_ink_white=Tint(cloth, (0.95, 0.94, 0.9), "ink_white"),
        cloth_ink_red=Tint(cloth, (0.62, 0.04, 0.03), "ink_red"),
        cloth_red=Tint(cloth, (0.5, 0.05, 0.04), "red"),
        cloth_white=Tint(cloth, (0.86, 0.85, 0.82), "white"),
        cloth_blue=Tint(cloth, (0.1, 0.25, 0.6), "blue"),
        rope=Tint(cloth, (0.62, 0.52, 0.32), "rope"),
        iron=metal,
        dark=Tint(metal, (0.1, 0.1, 0.11), "dark"),
        steel=Tint(metal, (1.0, 1.0, 1.0), "steel"),
        bulb=material("M_emit_bulb", (0.9, 0.7, 0.4), emit=(1.0, 0.7, 0.36), emit_strength=6.0),
        lantern=material("M_paper_lantern", (0.75, 0.1, 0.06), rough=0.8, emit=(1.0, 0.16, 0.05), emit_strength=2.6),
        lantern_w=material("M_paper_lantern__white", (0.9, 0.8, 0.62), rough=0.8, emit=(1.0, 0.72, 0.4), emit_strength=2.4),
        water=material("M_glass__water", (0.32, 0.5, 0.62), rough=0.04, alpha=0.38),
        ball=Tint(food, (0.78, 0.48, 0.2), "ball"),
        ball_dark=Tint(food, (0.55, 0.3, 0.12), "browned"),
        sauce=Tint(food, (0.25, 0.11, 0.05), "sauce"),
    )


# ---------------------------------------------------------------- the light the alley already has

def glb_lights(path):
    """(position, colour, intensity, range) of every light_ node of a GLB, in world space."""
    doc, _ = kit.read_glb(path)
    nodes = doc["nodes"]
    parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}

    def local(n):
        if "matrix" in n:
            return np.array(n["matrix"]).reshape(4, 4).T
        x, y, z, w = n.get("rotation", (0, 0, 0, 1))
        m = np.eye(4)
        m[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                              [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                              [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * np.array(n.get("scale", (1, 1, 1)))
        m[:3, 3] = n.get("translation", (0, 0, 0))
        return m

    out = []
    for i, n in enumerate(nodes):
        if not n.get("name", "").startswith("light_") or "color" not in n.get("extras", {}):
            continue
        m, at = local(n), i
        while at in parent:
            at = parent[at]
            m = local(nodes[at]) @ m
        e = n["extras"]
        out.append((tuple(m[:3, 3]), tuple(e["color"]), float(e["intensity"]), float(e["range"])))
    return out


BASE_TINT = np.array([0.6, 0.63, 0.7])
BAKE = []


def baked(p, n):
    """The alley's bake (tools/blender/alley/build.py): practical lights folded into vertex colour."""
    acc = np.zeros((len(p), 3))
    for (pos, colour, intensity, reach) in BAKE:
        d = np.asarray(pos)[None, :] - p
        d2 = (d * d).sum(1)
        near = d2 < (reach * 1.3) ** 2
        if not near.any():
            continue
        dn, dd = d[near], d2[near]
        dist = np.sqrt(dd) + 1e-6
        facing = np.clip((n[near] * dn).sum(1) / dist * 0.65 + 0.35, 0, 1)
        fall = intensity / (0.5 + dd) * np.clip(1 - dd / (reach * 1.3) ** 2, 0, 1) ** 2
        acc[near] += np.asarray(colour)[None, :] * (facing * fall)[:, None]
    return BASE_TINT + (1 - BASE_TINT) * (1 - np.exp(-acc * 1.5))


def noise3(p):
    return 0.5 + 0.25 * np.sin(p[:, 0] * 1.7 + p[:, 2] * 2.3 + p[:, 1] * 0.9) + 0.25 * np.sin(p[:, 2] * 3.1 - p[:, 0] * 2.2 + p[:, 1] * 1.3 + 1.7)


def colour(p, n):
    c = (0.62 + 0.38 * np.clip(p[:, 1] / 1.4, 0, 1) ** 0.7) * (0.88 + 0.12 * noise3(p))
    return np.stack([c * 0.97, c * 0.98, c], 1) * baked(p, n)


# ---------------------------------------------------------------- small shapes

def plank_panel(mb, u0, u1, y0, y1, w0, w1, material, width=0.19, gap=0.006):
    """Vertical boards side by side, filling u0..u1."""
    n = max(1, round((u1 - u0) / width))
    step = (u1 - u0) / n
    rnd = random.Random(int((u0 + y1) * 1000))
    for i in range(n):
        mb.box((u0 + i * step + gap / 2, y0, w0), (u0 + (i + 1) * step - gap / 2, y1 + rnd.uniform(-0.004, 0.004), w1), material, grain="y", bevel=0.004)


def sphere(mb, centre, r, material, seg=8, rings=5):
    prof = [(r * math.sin(math.pi * i / rings), -r * math.cos(math.pi * i / rings)) for i in range(rings + 1)]
    prof[0], prof[-1] = (0.0, -r), (0.0, r)
    mb.lathe(prof, material, seg=seg, origin=centre)


def gable(mb, u0, u1, w0, w1, eave, ridge, top, under, gable_mat, axis="u"):
    """A two-slope roof whose ridge runs along local u or w."""
    def pick(u, y, w):
        return (u, y, w) if axis == "u" else (w, y, u)

    a0, a1, b0, b1 = (u0, u1, w0, w1) if axis == "u" else (w0, w1, u0, u1)
    bm = (b0 + b1) / 2
    for b, s in ((b0, -1), (b1, 1)):
        pts = [pick(a0, eave, b), pick(a1, eave, b), pick(a1, ridge, bm), pick(a0, ridge, bm)]
        flip = (s < 0) == (axis == "u")
        mb.poly(pts[::-1] if flip else pts, top)
        mb.poly(pts if flip else pts[::-1], under)
    for a, s in ((a0, -1), (a1, 1)):
        tri = [pick(a, eave - 0.05, b0 + 0.07), pick(a, eave - 0.05, b1 - 0.07), pick(a, ridge - 0.04, bm)]
        mb.poly(tri, gable_mat)
        mb.poly(tri[::-1], gable_mat)
    lo, hi = pick(a0 - 0.02, ridge - 0.015, bm - 0.025), pick(a1 + 0.02, ridge + 0.03, bm + 0.025)
    mb.box(lo, hi, M["wood_trim"], grain="x" if axis == "u" else "z", bevel=0.006)


def cloth_panel(mb, u0, u1, y0, y1, w, material, wave=0.012, seed=0, nu=3, nv=4):
    """A hanging cloth facing +W, rippling a little toward the hem."""
    verts, faces = [], []
    for j in range(nv + 1):
        for i in range(nu + 1):
            fu, fv = i / nu, j / nv
            verts.append((u0 + (u1 - u0) * fu, y1 - (y1 - y0) * fv, w + wave * math.sin(fu * 3.1 + seed) * fv))
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            faces.append((a, a + nu + 1, a + nu + 2, a + 1))
    mb.mesh_data(verts, faces, material, [[(0.5, 0.5)] * 4 for _ in faces])


def striped_slope(mb, u0, u1, back, front, keys, stripes):
    """An awning: a sloped cloth from back=(w, y) to front=(w, y), in stripes across u."""
    step = (u1 - u0) / stripes
    for i in range(stripes):
        a, b = u0 + i * step, u0 + (i + 1) * step
        mb.quad((a, back[1], back[0]), (b, back[1], back[0]), (b, front[1], front[0]), (a, front[1], front[0]), M[keys[i % len(keys)]])


def flag(mb, body, h=2.35, wd=0.38, ln=1.15, cloth="cloth_white", ink="cloth_ink_red"):
    """A nobori whose cloth hangs to the pole's right, lettered on both faces in Japanese."""
    mb.box((-0.14, 0, -0.14), (0.14, 0.12, 0.14), M["concrete"], bevel=0.02)
    mb.tube([(0, 0.1, 0), (0, h, 0)], 0.013, M["steel"], seg=6)
    mb.tube([(0, h - 0.07, 0), (wd + 0.05, h - 0.07, 0)], 0.008, M["steel"], seg=5)
    top = h - 0.1
    nu, nv = 3, 8
    verts = []
    for j in range(nv + 1):
        for i in range(nu + 1):
            fu, fv = i / nu, j / nv
            verts.append((0.03 + wd * fu, top - ln * fv, 0.0))
    faces = []
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            faces.append((a, a + nu + 1, a + nu + 2, a + 1))
    mb.mesh_data(verts, faces, M[cloth], [[(0.5, 0.5)] * 4 for _ in faces])
    mb.box((0.03, top - ln - 0.03, -0.006), (0.03 + wd, top - ln, 0.006), M["cloth_red"])
    for s in (1, -1):
        mb.push(frame((0.03 + wd / 2, 0, s * 0.004), (0, 0, s)))
        text(mb, body, M[ink], (0, top - ln / 2 - 0.02, 0), ln * 0.84, font="jp", vertical=True, maxw=wd * 0.7, gap=0.95)
        mb.pop()
    P.drip(mb, (0.03 + wd * 0.5, top - ln, 0))


# ---------------------------------------------------------------- the takoyaki stall

def tako_at(u, y, w):
    x, z = TAKO["at"]
    yaw = TAKO["yaw"]
    return [round(x + u * math.cos(yaw) + w * math.sin(yaw), 3),
            y, round(z - u * math.sin(yaw) + w * math.cos(yaw), 3)]


def takoyaki(coll):
    mb = MB("takoyaki_stall")
    cx, cz = TAKO["at"]
    mb.push(kit.yaw_frame((cx, 0, cz), TAKO["yaw"]))
    hu, hw = 0.7, 0.3
    # Cabinet: plank sides and front, an open back with a shelf, a dark kick board.
    plank_panel(mb, -hu, hu, 0.06, 0.86, hw - 0.025, hw, M["wood_cart"])
    for s in (-1, 1):
        mb.box((s * hu - 0.025, 0.06, -hw), (s * hu + 0.025, 0.86, hw), M["wood_cart"], grain="z", bevel=0.004)
    mb.box((-hu, 0.0, -hw + 0.02), (hu, 0.06, hw + 0.01), M["wood_trim"], grain="x", bevel=0.006)
    mb.box((-hu + 0.03, 0.06, -hw + 0.01), (hu - 0.03, 0.08, hw - 0.03), M["wood_mid"], grain="x")
    mb.box((-hu + 0.03, 0.42, -hw + 0.03), (hu - 0.03, 0.44, hw - 0.03), M["wood_mid"], grain="x")
    mb.box((-hu + 0.03, 0.08, -hw - 0.005), (hu - 0.03, 0.3, -hw + 0.015), M["wood_cart"], grain="x", bevel=0.004)
    # A red band across the front with the price.
    mb.box((-hu + 0.03, 0.6, hw), (hu - 0.03, 0.8, hw + 0.012), M["red_paint"], bevel=0.004)
    text(mb, "8個 500円", M["p_white"], (0.0, 0.7, hw + 0.0135), 0.1, font="jp", maxw=0.9)
    mb.box((-hu - 0.04, 0.86, -hw - 0.03), (hu + 0.04, 0.9, hw + 0.05), M["wood_trim"], grain="x", bevel=0.008)
    # Posts and the striped awning, high at the back and low at the front.
    back_y, front_y = 2.32, 2.1
    for su in (-1, 1):
        for sw, top in ((-1, back_y), (1, front_y)):
            u, w = su * (hu + 0.02), sw * (hw + 0.02)
            mb.box((u - 0.028, 0.0, w - 0.028), (u + 0.028, top, w + 0.028), M["wood_mid"], grain="y", bevel=0.006)
    for w, top in ((-hw - 0.02, back_y), (hw + 0.02, front_y)):
        mb.box((-hu - 0.06, top - 0.07, w - 0.025), (hu + 0.06, top, w + 0.025), M["wood_mid"], grain="x", bevel=0.006)
    back, front = (-hw - 0.15, back_y + 0.04), (hw + 0.25, front_y - 0.02)
    striped_slope(mb, -hu - 0.12, hu + 0.12, back, front, ("cloth_red", "cloth_white"), 9)
    for i in range(9):
        a = -hu - 0.12 + i * (2 * hu + 0.24) / 9
        b = a + (2 * hu + 0.24) / 9
        cloth_panel(mb, a, b, front[1] - 0.14, front[1], front[0], M["cloth_red" if i % 2 == 0 else "cloth_white"], wave=0.004, seed=i, nu=1, nv=1)
    # Keep the noren above the vendor's face when seen from the street.
    rod_y, rod_w = front_y - 0.12, hw + 0.21
    noren_drop = 0.22
    mb.tube([(-hu - 0.04, rod_y, rod_w), (hu + 0.04, rod_y, rod_w)], 0.01, M["wood_trim"], seg=6)
    body = "たこ焼き"
    step = 2 * hu / len(body)
    for i, ch in enumerate(body):
        a, b = -hu + i * step + 0.012, -hu + (i + 1) * step - 0.012
        cloth_panel(mb, a, b, rod_y - noren_drop, rod_y, rod_w, M["cloth_red"], seed=i)
        text(mb, ch, M["cloth_ink_white"], ((a + b) / 2, rod_y - noren_drop / 2, rod_w + 0.014), 0.14, font="jp", maxw=(b - a) * 0.78)
    for i in range(4):
        P.drip(mb, (-0.6 + i * 0.4, front[1] - 0.14, front[0]))
    # The griddle: a cast-iron plate of round wells on a burner, most of them holding a ball.
    gu, gw = GRIDDLE["centre"]
    pitch, cols, rows, top = GRIDDLE["pitch"], GRIDDLE["cols"], GRIDDLE["rows"], GRIDDLE["top"]
    half_u, half_w = cols * pitch / 2 + 0.02, rows * pitch / 2 + 0.02
    mb.box((gu - half_u - 0.01, 0.9, gw - half_w - 0.01), (gu + half_u + 0.01, top - 0.012, gw + half_w + 0.01), M["dark"], bevel=0.006)
    for (a0, a1, b0, b1) in ((-half_u, half_u, -half_w, -half_w + 0.02), (-half_u, half_u, half_w - 0.02, half_w),
                             (-half_u, -half_u + 0.02, -half_w, half_w), (half_u - 0.02, half_u, -half_w, half_w)):
        mb.box((gu + a0, top - 0.012, gw + b0), (gu + a1, top + 0.008, gw + b1), M["dark"], bevel=0.003)
    rnd = random.Random(8)
    r = pitch * 0.4
    seg = 8
    for row in range(rows):
        for col in range(cols):
            u = gu + (col - (cols - 1) / 2) * pitch
            w = gw + (row - (rows - 1) / 2) * pitch
            inner = [(u + r * math.cos(2 * math.pi * k / seg), top, w + r * math.sin(2 * math.pi * k / seg)) for k in range(seg)]
            outer = []
            for k in range(seg):
                a = 2 * math.pi * k / seg
                c, s = math.cos(a), math.sin(a)
                t = (pitch / 2) / max(abs(c), abs(s))
                outer.append((u + c * t, top - 0.004, w + s * t))
            for k in range(seg):
                k2 = (k + 1) % seg
                mb.poly([inner[k2], outer[k2], outer[k], inner[k]], M["dark"])
            if (row, col) in EMPTY_WELLS:
                mb.lathe([(0.0, -r * 0.8), (r * 0.6, -r * 0.65), (r * 0.92, -r * 0.3), (r, 0.0)], M["dark"], seg=seg, origin=(u, top, w))
            else:
                sphere(mb, (u, top + 0.003, w), r * 1.02, M["ball_dark" if rnd.random() < 0.45 else "ball"], seg=seg, rings=5)
    for k in range(2):
        mb.tube([(gu + half_u + 0.03, 0.905 + k * 0.005, gw - 0.06 + k * 0.03), (gu + half_u + 0.2, 0.905 + k * 0.005, gw - 0.02 + k * 0.035)], 0.003, M["steel"], seg=4)
    # Boat trays stacked beside the griddle, with sauce and mayonnaise bottles and the sauce pot.
    tu, tw = -0.5, 0.12
    for k in range(7):
        mb.push(kit.yaw_frame((tu + random.Random(k).uniform(-0.006, 0.006), 0.9 + k * 0.011, tw), random.Random(k + 9).uniform(-0.05, 0.05)))
        mb.box((-0.085, 0.0, -0.048), (0.085, 0.003, 0.048), M["wood_pale"], grain="x")
        for s in (-1, 1):
            mb.box((-0.085, 0.003, s * 0.048 - (0.003 if s > 0 else 0)), (0.085, 0.01, s * 0.048 + (0.003 if s < 0 else 0)), M["wood_pale"], grain="x")
        mb.pop()
    for (u, w, key) in ((-0.28, 0.0, "p_brown"), (-0.22, 0.06, "p_yellow")):
        mb.lathe([(0.0, 0.9), (0.03, 0.9), (0.03, 1.06), (0.018, 1.1), (0.006, 1.13), (0.0, 1.135)], M[key], seg=10, origin=(u, 0, w))
    su, sy, sw = SAUCE
    mb.lathe([(0.0, 0.9), (0.06, 0.9), (0.06, 0.97), (0.055, 0.975), (0.0, 0.975)], M["steel"], seg=12, origin=(su, 0, sw))
    mb.lathe([(0.052, sy), (0.0, sy)], M["sauce"], seg=12, origin=(su, 0, sw))
    mb.tube([(su, 0.96, sw), (-0.45, 1.06, -0.1)], 0.005, M["wood_pale"], seg=4)
    # A red lantern at the right side of the awning.
    P.lantern(mb, hu + 0.06, front_y - 0.02, 0.18, "takoyaki", "red", size=0.72, glow=2.0, hang=0.1)
    P.light(mb, "takoyaki_counter", (0, 2.1, 0.76), (1.0, 0.78, 0.55), intensity=2.2, reach=3.2)
    mb.pop()
    mb.build(coll, colour)
    hu, hw = TAKO["half"]
    collider(coll, "takoyaki", (cx - hu, 0, cz - hw), (cx + hu, 2.35, cz + hw), yaw=TAKO["yaw"])


def griddle_wells():
    gu, gw = GRIDDLE["centre"]
    p, cols, rows = GRIDDLE["pitch"], GRIDDLE["cols"], GRIDDLE["rows"]
    return [tako_at(gu + (c - (cols - 1) / 2) * p, GRIDDLE["top"], gw + (r - (rows - 1) / 2) * p)
            for r in range(rows) for c in range(cols)]


# ---------------------------------------------------------------- the goldfish booth

def fish(mb, x, y, z, yaw, key, s=1.0):
    mb.push(kit.yaw_frame((x, y, z), yaw) @ Matrix.Diagonal((0.55 * s, 0.45 * s, 1.0 * s, 1.0)))
    sphere(mb, (0, 0, 0), 0.03, M[key], seg=6, rings=4)
    mb.pop()
    mb.push(kit.yaw_frame((x, y, z), yaw))
    tail = [(0, 0, -0.026 * s), (-0.022 * s, 0.006, -0.06 * s), (0.022 * s, 0.006, -0.06 * s)]
    mb.poly(tail, M[key])
    mb.poly(tail[::-1], M[key])
    mb.pop()


def goldfish(coll):
    mb = MB("goldfish_booth")
    x0, zc, depth, half = GOLD["wall"], GOLD["z"], GOLD["depth"], GOLD["half"]
    mb.push(frame((x0, 0, zc), (1, 0, 0)))
    # A low pallet with the tub on it: blue outside, a white rim, pale blue inside, shallow water.
    mb.box((-half + 0.06, 0.0, 0.1), (half - 0.06, 0.1, 0.72), M["wood_cart"], grain="x", bevel=0.006)
    tu, (tw0, tw1), water = TUB["u"], TUB["w"], TUB["water"]
    o_u, o_w0, o_w1, t = tu + 0.03, tw0 - 0.03, tw1 + 0.03, 0.03
    lo, hi = 0.1, 0.43
    for (a0, a1, b0, b1) in ((-o_u, o_u, o_w0, o_w0 + t), (-o_u, o_u, o_w1 - t, o_w1), (-o_u, -o_u + t, o_w0, o_w1), (o_u - t, o_u, o_w0, o_w1)):
        mb.box((a0, lo, b0), (a1, hi, b1), M["p_blue"], bevel=0.008)
        mb.box((a0 - 0.008, hi, b0 - 0.008), (a1 + 0.008, hi + 0.018, b1 + 0.008), M["p_white"], bevel=0.006)
    mb.box((-o_u + t, lo, o_w0 + t), (o_u - t, lo + 0.03, o_w1 - t), M["p_sky"])
    mb.quad((-tu, water, tw0), (-tu, water, tw1), (tu, water, tw1), (tu, water, tw0), M["water"])
    rnd = random.Random(21)
    for key in ("fish_orange", "fish_red", "fish_orange", "fish_white", "fish_red", "fish_orange", "fish_black", "fish_red", "fish_orange"):
        u, w = rnd.uniform(-tu + 0.08, tu - 0.08), rnd.uniform(tw0 + 0.07, tw1 - 0.07)
        fish(mb, u, rnd.uniform(water - 0.08, water - 0.035), w, rnd.uniform(0, 6.28), key, rnd.uniform(1.2, 1.5))
    # Paper scoops and bowls on the near rim.
    for k in range(4):
        mb.push(kit.yaw_frame((-tu + 0.04 + k * 0.05, hi + 0.02 + k * 0.004, o_w1 + 0.03), 0.3 + k * 0.1))
        mb.tube([(0.032 * math.cos(a), 0, 0.032 * math.sin(a)) for a in [i * 2 * math.pi / 10 for i in range(11)]], 0.004, M["p_white"], seg=4, caps=False)
        mb.box((-0.006, -0.003, 0.03), (0.006, 0.003, 0.12), M["p_white"])
        mb.pop()
    for u in (tu - 0.06, tu - 0.15):
        mb.lathe([(0.0, 0.0), (0.035, 0.0), (0.05, 0.035), (0.054, 0.04), (0.046, 0.04), (0.0, 0.012)], M["p_white"], seg=10, origin=(u, hi + 0.018, o_w1 + 0.04))
    # The frame: back posts against the wall, front posts at the walk, a sloped awning.
    back_h, front_h = 2.08, 1.95
    for su in (-1, 1):
        for w, top in ((0.05, back_h), (depth - 0.04, front_h)):
            mb.box((su * (half - 0.03) - 0.025, 0.0, w - 0.025), (su * (half - 0.03) + 0.025, top, w + 0.025), M["wood_mid"], grain="y", bevel=0.005)
        mb.box((su * (half - 0.03) - 0.02, front_h - 0.06, 0.05), (su * (half - 0.03) + 0.02, back_h - 0.04, depth - 0.04), M["wood_mid"], grain="z")
    for w, top in ((0.05, back_h), (depth - 0.04, front_h)):
        mb.box((-half, top - 0.06, w - 0.022), (half, top, w + 0.022), M["wood_mid"], grain="x", bevel=0.005)
    striped_slope(mb, -half - 0.06, half + 0.06, (0.0, back_h + 0.04), (depth + 0.1, front_h - 0.02), ("cloth_blue", "cloth_white"), 8)
    # The banner along the front: white cloth, 金魚すくい in red.
    by0, by1, bw = front_h - 0.3, front_h - 0.02, depth + 0.1
    cloth_panel(mb, -half - 0.04, half + 0.04, by0, by1, bw, M["cloth_white"], wave=0.006, nu=6, nv=2)
    mb.box((-half - 0.04, by0 - 0.025, bw - 0.004), (half + 0.04, by0, bw + 0.004), M["cloth_blue"])
    text(mb, "金魚すくい", M["cloth_ink_red"], (0.0, (by0 + by1) / 2 + 0.008, bw + 0.014), 0.17, font="jp", maxw=2 * half - 0.12)
    for k in range(3):
        P.drip(mb, (-half + 0.2 + k * (half - 0.2), by0 - 0.025, bw))
    # A bare bulb under a tin shade over the tub.
    bu, bw2, by = 0.0, 0.42, 1.62
    mb.tube([(bu, back_h - 0.03, bw2), (bu, by + 0.1, bw2)], 0.004, M["dark"], seg=4)
    mb.lathe([(0.0, 0.1), (0.02, 0.1), (0.11, 0.03), (0.115, 0.02)], M["iron"], seg=12, origin=(bu, by, bw2))
    mb.lathe([(0.112, 0.02), (0.105, 0.03), (0.018, 0.094), (0.0, 0.096)], M["dark"], seg=12, origin=(bu, by, bw2))
    mb.lathe([(0.0, -0.05), (0.03, -0.04), (0.036, -0.01), (0.016, 0.03), (0.012, 0.06), (0.0, 0.06)], M["bulb"], seg=10, origin=(bu, by, bw2))
    P.light(mb, "goldfish", (bu, by, bw2), (1.0, 0.76, 0.45), 1.8, 4.0, 0.06)
    mb.pop()
    # A nobori at the near end, the one seen walking in from the spawn.
    mb.push(kit.yaw_frame((x0 + depth - 0.08, 0, zc + half + 0.08), math.pi))
    flag(mb, "金魚すくい")
    mb.pop()
    mb.build(coll, colour)
    collider(coll, "goldfish", (x0, 0, zc - half - 0.05), (x0 + depth + 0.04, 2.1, zc + half + 0.25))


# ---------------------------------------------------------------- the shrine corner

def hokora(coll):
    mb = MB("shrine_hall")
    x0, zc, half = HOKORA["wall"], HOKORA["z"], HOKORA["half"]
    mb.push(frame((x0, 0, zc), (-1, 0, 0)))
    # Stone footing, a post with braces, the offering ledge and the little hall with a copper roof.
    mb.box((-half + 0.02, 0.0, 0.04), (half - 0.02, 0.18, 0.55), M["stone"], bevel=0.02)
    mb.box((-0.07, 0.18, 0.2), (0.07, 0.86, 0.34), M["wood_mid"], grain="y", bevel=0.006)
    for s in (-1, 1):
        mb.tube([(s * 0.06, 0.6, 0.27), (s * 0.24, 0.86, 0.27)], 0.016, M["wood_mid"], seg=5)
    mb.box((-0.29, 0.86, 0.06), (0.29, 0.92, 0.58), M["wood_trim"], grain="z", bevel=0.006)
    mb.box((-0.2, 0.92, 0.1), (0.2, 1.3, 0.44), M["wood_mid"], grain="y", bevel=0.006)
    mb.box((-0.23, 0.92, 0.42), (0.23, 0.95, 0.48), M["wood_trim"], grain="x", bevel=0.004)
    for s in (-1, 1):
        mb.box((s * 0.19 - 0.018, 0.95, 0.44), (s * 0.19 + 0.018, 1.32, 0.465), M["red_paint"], bevel=0.003)
        mb.box((s * 0.01, 0.98, 0.441), (s * 0.165, 1.26, 0.452), M["wood_trim"], bevel=0.003)
        for k in range(4):
            u = s * (0.035 + k * 0.04)
            mb.box((u - 0.004, 1.0, 0.452), (u + 0.004, 1.24, 0.458), M["wood_pale"])
        for y in (1.06, 1.14, 1.2):
            mb.box((min(s * 0.02, s * 0.155), y - 0.004, 0.452), (max(s * 0.02, s * 0.155), y + 0.004, 0.458), M["wood_pale"])
    mb.box((-0.23, 1.3, 0.08), (0.23, 1.33, 0.48), M["red_paint"], bevel=0.004)
    gable(mb, -0.3, 0.3, 0.02, 0.62, 1.34, 1.52, M["roof_copper"], M["wood_trim"], M["wood_mid"], axis="w")
    # Shimenawa with paper streamers across the doors.
    mb.tube([(u, 1.285 - 0.03 * math.sin(math.pi * (u + 0.2) / 0.4), 0.475) for u in [-0.2 + i * 0.04 for i in range(11)]], 0.011, M["rope"], seg=6)
    for u in (-0.08, 0.08):
        y = 1.255
        pts = [(u, y), (u + 0.02, y - 0.03), (u - 0.005, y - 0.03), (u + 0.018, y - 0.065), (u - 0.008, y - 0.065), (u + 0.012, y - 0.1)]
        for a, b in zip(pts, pts[1:]):
            mb.quad((a[0] - 0.01, a[1], 0.49), (a[0] + 0.01, a[1], 0.49), (b[0] + 0.01, b[1], 0.49), (b[0] - 0.01, b[1], 0.49), M["cloth_white"])
    # The omikuji box on the ledge, red with its name in white, and a placard beside it.
    bu, bw = 0.17, 0.48
    mb.lathe([(0.0, 0.92), (0.058, 0.92), (0.058, 1.12), (0.03, 1.13), (0.0, 1.13)], M["red_paint"], seg=6, origin=(bu, 0, bw))
    mb.lathe([(0.012, 1.13), (0.012, 1.145), (0.0, 1.145)], M["dark"], seg=6, origin=(bu, 0, bw))
    mb.push(frame((bu, 0, bw + 0.0503), (0, 0, 1)))
    text(mb, "おみくじ", M["p_white"], (0, 1.025, 0.001), 0.16, font="jp", vertical=True, maxw=0.036, gap=0.9)
    mb.pop()
    mb.box((-0.25, 0.92, 0.535), (-0.03, 1.03, 0.55), M["p_white"], bevel=0.003)
    text(mb, "おみくじ", M["tile_ink"], (-0.14, 0.975, 0.5515), 0.055, font="jp", maxw=0.19)
    # A white lantern from the roof's near corner.
    P.lantern(mb, -0.24, 1.36, 0.56, "shrine", "white", size=0.42, glow=1.4, hang=0.06)
    P.drip(mb, (0.0, 1.34, 0.62))
    mb.pop()
    mb.build(coll, colour)
    collider(coll, "shrine", (x0 - HOKORA["depth"], 0, zc - half), (x0, 1.6, zc + half))


def hooks():
    """Every hook of the rack: (row, col, world point where a cord loops over it)."""
    ex, ez = EMA["at"]
    return [(r, c, (round(ex + u, 3), round(y + 0.012, 3), round(ez + 0.05, 3))) for r, y in enumerate(EMA_ROWS) for c, u in enumerate(EMA_COLS)]


def plaque(mb, hook, material):
    """A blank pentagonal ema hanging on a hook by a red cord, front on +Z."""
    x, y, z = hook
    w, h, t = PLAQUE
    cy, cz = y - 0.03 - h / 2, z - 0.012
    shape = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 4), (0, h / 2), (-w / 2, h / 4)]
    mb.poly([(x + a, cy + b, cz + t / 2) for a, b in shape], material)
    mb.poly([(x + a, cy + b, cz - t / 2) for a, b in shape][::-1], material)
    for i in range(5):
        a, b = shape[i], shape[(i + 1) % 5]
        mb.quad((x + a[0], cy + a[1], cz - t / 2), (x + b[0], cy + b[1], cz - t / 2), (x + b[0], cy + b[1], cz + t / 2), (x + a[0], cy + a[1], cz + t / 2), material)
    mb.tube([(x - 0.02, cy + h / 2 - 0.012, cz + t / 2 + 0.001), (x, y - 0.004, z + 0.004), (x + 0.02, cy + h / 2 - 0.012, cz + t / 2 + 0.001)], 0.0025, M["red_paint"], seg=4)


def ema_rack(coll):
    mb = MB("ema_frame")
    ex, ez = EMA["at"]
    for u in (-0.5, 0.5):
        mb.box((ex + u - 0.08, 0.0, ez - 0.1), (ex + u + 0.08, 0.1, ez + 0.1), M["stone"], bevel=0.015)
        mb.box((ex + u - 0.035, 0.1, ez - 0.035), (ex + u + 0.035, 1.84, ez + 0.035), M["wood_mid"], grain="y", bevel=0.006)
    for y in EMA_ROWS:
        mb.box((ex - 0.53, y - 0.025, ez - 0.015), (ex + 0.53, y + 0.02, ez + 0.02), M["wood_mid"], grain="x", bevel=0.005)
    mb.box((ex - 0.55, 1.78, ez - 0.05), (ex + 0.55, 1.84, ez + 0.05), M["wood_trim"], grain="x", bevel=0.006)
    mb.push(frame((ex, 0, ez), (0, 0, 1)))
    gable(mb, -0.66, 0.66, -0.24, 0.24, 1.84, 2.0, M["roof_copper"], M["wood_trim"], M["wood_mid"], axis="u")
    mb.pop()
    for (r, c, (x, y, z)) in hooks():
        mb.tube([(x, y - 0.035, ez + 0.02), (x, y - 0.035, z), (x, y + 0.004, z + 0.006)], 0.0028, M["iron"], seg=4)
        if (r, c) in EMA_HUNG:
            plaque(mb, (x, y, z), M["wood_pale"])
    for u in (-0.5, 0.5):
        P.drip(mb, (ex + u, 1.84, ez + 0.24))
    mb.build(coll, colour)
    collider(coll, "ema", (ex - EMA["half"][0], 0, ez - EMA["half"][1]), (ex + EMA["half"][0], 2.0, ez + EMA["half"][1]))


# ---------------------------------------------------------------- the review board

def cork_rect():
    x, z, half = BOARD["x"], BOARD["z"], BOARD["half"]
    y0, y1 = BOARD["y"]
    return (x - half + 0.03, y0 + 0.03, x + half - 0.03, y1 - 0.14, z + 0.0325)


def review_board(coll):
    mb = MB("review_cork")
    x, z, half = BOARD["x"], BOARD["z"], BOARD["half"]
    y0, y1 = BOARD["y"]
    cx0, cy0, cx1, cy1, face = cork_rect()
    mb.box((x - half, y0, z), (x + half, y1, z + 0.016), M["wood_trim"], grain="y", bevel=0.004)
    for (a0, a1, b0, b1) in ((x - half, x + half, y0, y0 + 0.03), (x - half, x + half, cy1, y1), (x - half, cx0, y0, y1), (cx1, x + half, y0, y1)):
        mb.box((a0, b0, z + 0.016), (a1, b1, z + 0.036), M["wood_mid"], grain="x" if a1 - a0 > b1 - b0 else "y", bevel=0.004)
    mb.quad((cx0, cy0, face), (cx1, cy0, face), (cx1, cy1, face), (cx0, cy1, face), M["cork"])
    text(mb, "맛집 후기", M["white_ink"], (x, (cy1 + y1) / 2, z + 0.0375), 0.062, font="bold", maxw=2 * half - 0.12)
    for (a, b) in ((cx0 + 0.02, cy1 - 0.02), (cx1 - 0.02, cy1 - 0.02)):
        mb.push(kit.tip((a, b, face)))
        mb.lathe([(0.0, 0.0), (0.008, 0.0), (0.008, 0.006), (0.0, 0.007)], M["red_paint"], seg=6)
        mb.pop()
    for y in (y0 + 0.12, y1 - 0.12):
        mb.box((x - 0.05, y - 0.012, z - 0.004), (x + 0.05, y + 0.012, z + 0.002), M["iron"], bevel=0.002)
    mb.build(coll, colour)
    collider(coll, "review_board", (x - half - 0.01, y0, z - 0.01), (x + half + 0.01, y1, z + 0.05))


# ---------------------------------------------------------------- the 射的 stall

# The bay of the tin workshop (P.SHOOTING_BAY): the guest steps in off the alley, leans on the counter
# and shoots corks at the prizes on three shelves at the back. x runs from the street into the bay.
BAY = P.SHOOTING_BAY
SHOOT = {
    "stand": 3.92,                   # x where the shooter stands, facing +X
    "counter": (4.32, 4.68, 0.95),   # the counter's near and far x and its top
    "walk": 2.0,                     # the walkable floor starts this far into the alley run, so the two overlap
    "shelf": (6.48, 6.82),           # every shelf's front and back x
    "shelves": (0.9, 1.25, 1.6),     # the top of each shelf, bottom to top
    "flag": (2.4, 19.85),            # the nobori at the alley's edge just past the bay, facing the spawn
}
# What stands on the shelves: kind, shelf, z from the bay's middle. A prize stands 0.01 m short of its
# shelf's back edge, so a cork that tips it far enough sends it off the back.
PRIZES = [
    ("box", 0, -0.92), ("ramune", 0, -0.46), ("box", 0, 0.0), ("ramune", 0, 0.46), ("box", 0, 0.92),
    ("kokeshi", 1, -0.78), ("daruma", 1, -0.26), ("daruma", 1, 0.26), ("kokeshi", 1, 0.78),
    ("neko", 2, -0.56), ("gold", 2, 0.0), ("neko", 2, 0.56),
]
# Each kind's size: depth along x (toward the shooter), height, width along z.
# A little larger than the real thing, so a prize two and a half metres off is still a target on a phone.
PRIZE_SIZE = {
    "box": (0.06, 0.17, 0.12),
    "ramune": (0.075, 0.21, 0.075),
    "kokeshi": (0.08, 0.2, 0.08),
    "daruma": (0.13, 0.13, 0.13),
    "neko": (0.08, 0.13, 0.1),
    "gold": (0.08, 0.085, 0.08),
}
# Light only the vertex-colour bake sees, from the bay's mouth, so the counter and the prizes read warm
# from the street without one more light for the client to run: (position, colour, intensity, reach).
SHOOT_FILL = [((3.6, 2.3, 18.175), (1.0, 0.72, 0.45), 4.5, 5.0), ((5.6, 1.9, 18.175), (1.0, 0.75, 0.5), 3.5, 3.5)]


def bay_mid():
    return (BAY["z"][0] + BAY["z"][1]) / 2


def prize_base(i):
    """The middle of a prize's base on its shelf, in world metres."""
    kind, shelf, dz = PRIZES[i]
    d = PRIZE_SIZE[kind][0]
    return (SHOOT["shelf"][1] - 0.01 - d / 2, SHOOT["shelves"][shelf], bay_mid() + dz)


def prize_mesh(mb, kind):
    """One prize at the origin, its base on y = 0, its front to -X. All of it tile tints, one draw."""
    d, h, w = PRIZE_SIZE[kind]
    if kind == "box":
        mb.box((-d / 2, 0, -w / 2), (d / 2, h, w / 2), M["p_yellow"], bevel=0.003)
        mb.box((-d / 2 - 0.001, h * 0.55, -w / 2 - 0.001), (d / 2 + 0.001, h * 0.75, w / 2 + 0.001), M["red_paint"])
        mb.box((-d / 2 - 0.002, h * 0.2, -w * 0.25), (-d / 2, h * 0.42, w * 0.25), M["p_white"])
    elif kind == "ramune":
        r = d / 2
        mb.lathe([(0.0, 0.0), (r, 0.0), (r, h * 0.55), (r * 0.62, h * 0.66), (r * 0.62, h * 0.72), (r * 0.82, h * 0.78),
                  (r * 0.45, h * 0.95), (r * 0.42, h), (0.0, h)], M["p_sky"], seg=10)
        mb.lathe([(r * 1.01, h * 0.18), (r * 1.01, h * 0.42)], M["p_blue"], seg=10)
        sphere(mb, (0, h * 0.7, 0), r * 0.42, M["p_white"], seg=6, rings=4)
    elif kind == "kokeshi":
        r = d / 2
        mb.lathe([(0.0, 0.0), (r * 0.9, 0.0), (r, h * 0.08), (r * 0.82, h * 0.6), (r * 0.7, h * 0.64), (0.0, h * 0.64)], M["red_paint"], seg=10)
        mb.lathe([(r * 0.92, h * 0.25), (r * 0.95, h * 0.33)], M["p_yellow"], seg=10)
        sphere(mb, (0, h * 0.82, 0), r * 0.95, M["fish_white"], seg=10, rings=6)
        mb.lathe([(0.0, h * 0.8), (r * 0.98, h * 0.84), (r * 0.9, h * 0.93), (0.0, h * 1.0)], M["tile_ink"], seg=10, origin=(0.002, 0, 0))
    elif kind in ("daruma", "gold"):
        r = d / 2
        body = M["red_paint"] if kind == "daruma" else M["p_yellow"]
        mb.lathe([(0.0, 0.0), (r * 0.7, 0.0), (r * 0.98, h * 0.3), (r, h * 0.5), (r * 0.9, h * 0.75), (r * 0.6, h * 0.94), (0.0, h)], body, seg=12)
        face = M["fish_white"] if kind == "daruma" else M["p_white"]
        mb.push(Matrix.Translation((-r * 0.86, h * 0.6, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Z"))
        mb.lathe([(0.0, 0.0), (r * 0.5, 0.0), (r * 0.46, 0.012), (0.0, 0.016)], face, seg=10)
        mb.pop()
        ex = -(r * 0.86 + 0.015)
        for s in (-1, 1):
            mb.box((ex - 0.003, h * 0.64, s * r * 0.2 - 0.005), (ex + 0.002, h * 0.69, s * r * 0.2 + 0.005), M["tile_ink"])
    elif kind == "neko":
        r = w * 0.4
        mb.box((-d / 2, 0, -w / 2), (d / 2, h * 0.55, w / 2), M["fish_white"], bevel=0.008)
        sphere(mb, (0, h * 0.64, 0), r, M["fish_white"], seg=10, rings=6)
        for s in (-1, 1):
            mb.poly([(0, h * 0.8, s * w * 0.1), (0, h * 0.8, s * w * 0.36), (0, h, s * w * 0.27)], M["fish_white"])
            mb.poly([(0, h * 0.8, s * w * 0.36), (0, h * 0.8, s * w * 0.1), (0, h, s * w * 0.27)], M["fish_white"])
        mb.box((-d / 2 - 0.004, h * 0.48, -w * 0.4), (-d / 2 + 0.01, h * 0.54, w * 0.4), M["red_paint"])
        mb.lathe([(0.0, -0.006), (0.009, -0.006), (0.009, 0.006), (0.0, 0.006)], M["p_yellow"], seg=8, origin=(-d / 2 - 0.004, h * 0.44, 0))
        mb.box((-d / 2 - 0.005, h * 0.55, w * 0.22), (-d / 2 + 0.012, h * 0.86, w * 0.4), M["fish_white"], bevel=0.004)
        for s in (-1, 1):
            mb.box((-r * 1.04, h * 0.66, s * w * 0.13 - 0.004), (-r * 0.97, h * 0.7, s * w * 0.13 + 0.004), M["tile_ink"])


def shooting(coll):
    mb = MB("shooting_stall")
    x0, x1 = BAY["front"], BAY["back"]
    z0, z1 = BAY["z"]
    top = BAY["top"]
    zc = bay_mid()
    # The bay: a concrete floor from the kerb line in, plank walls, a dark ceiling.
    mb.box((2.7, -0.02, z0), (x1, 0.012, z1), M["concrete"], bevel=0.006, skip="y")
    for (a, b) in ((z0 - 0.06, z0), (z1, z1 + 0.06)):
        mb.box((x0, 0.0, a), (x1, top, b), M["wood_cart"], grain="y")
    mb.box((x1, 0.0, z0), (x1 + 0.06, top, z1), M["wood_cart"], grain="y")
    mb.box((x0, top, z0), (x1, top + 0.05, z1), M["wood_trim"], grain="x")
    for x in (x0 + 0.9, x0 + 2.0, x0 + 3.1):
        mb.box((x - 0.04, top - 0.12, z0), (x + 0.04, top, z1), M["wood_trim"], grain="z")
    # The kohaku curtain on the back wall: red and white stripes from below the bottom shelf up.
    mb.push(frame((x1 - 0.015, 0, zc), (-1, 0, 0)))
    half = (z1 - z0) / 2
    stripes = 11
    for i in range(stripes):
        a, b = -half + i * 2 * half / stripes, -half + (i + 1) * 2 * half / stripes
        cloth_panel(mb, a, b, 0.55, top - 0.1, 0.0, M["cloth_red" if i % 2 == 0 else "cloth_white"], wave=0.01, seed=i, nu=1, nv=3)
    mb.pop()
    # The same cloth down both side walls behind the counter, so the bay reads red and white from the alley.
    for (wall, facing) in ((z0 + 0.005, (0, 0, 1)), (z1 - 0.005, (0, 0, -1))):
        mb.push(frame((x1 - 1.2, 0, wall), facing))
        side = 6
        for i in range(side):
            a, b = -1.2 + i * 2.4 / side, -1.2 + (i + 1) * 2.4 / side
            cloth_panel(mb, a, b, 0.55, top - 0.1, 0.0, M["cloth_red" if i % 2 == 0 else "cloth_white"], wave=0.008, seed=i + 20, nu=1, nv=3)
        mb.pop()
    # Three bare shelves in red felt on two posts each, one above the other with an open drop behind
    # them, so nothing hides a lower prize and a felled one falls behind the cloth under the bottom shelf.
    sx0, sx1 = SHOOT["shelf"]
    for k, y in enumerate(SHOOT["shelves"]):
        mb.box((sx0, y - 0.03, z0 + 0.08), (sx1, y - 0.008, z1 - 0.08), M["wood_trim"], grain="z")
        mb.box((sx0 - 0.005, y - 0.008, z0 + 0.08), (sx1, y, z1 - 0.08), M["cloth_red"])
    mb.push(frame((sx0 - 0.006, 0, zc), (-1, 0, 0)))
    cloth_panel(mb, -half + 0.08, half - 0.08, 0.0, SHOOT["shelves"][0] - 0.03, 0.0, M["cloth_red"], wave=0.008, nu=6, nv=2)
    mb.pop()
    for z in (z0 + 0.12, z1 - 0.12):
        mb.box((sx1 - 0.05, 0.0, z - 0.03), (sx1, SHOOT["shelves"][-1], z + 0.03), M["wood_mid"], grain="y")
    # The counter across the bay: planks, a red band with the price, and a top the guest leans on.
    cx0, cx1, ct = SHOOT["counter"]
    mb.box((cx0, 0.0, z0 + 0.04), (cx1, ct - 0.04, z1 - 0.04), M["wood_cart"], grain="z", bevel=0.005)
    mb.box((cx0 - 0.06, ct - 0.04, z0 + 0.02), (cx1 + 0.02, ct, z1 - 0.02), M["wood_trim"], grain="z", bevel=0.006)
    mb.push(frame((cx0 - 0.002, 0, zc), (-1, 0, 0)))
    mb.box((-half + 0.1, 0.55, 0.0), (half - 0.1, 0.78, 0.012), M["red_paint"], bevel=0.004)
    text(mb, "コルク 6発", M["p_white"], (0.0, 0.665, 0.0135), 0.12, font="jp", maxw=1.4)
    mb.pop()
    # Two spare cork guns on the counter at its ends, and a tray of corks.
    for gz in (z0 + 0.32, z1 - 0.3):
        mb.push(kit.yaw_frame((cx0 + 0.16, ct, gz), math.pi / 2 + 0.08))
        mb.box((-0.025, 0.0, -0.3), (0.025, 0.05, -0.04), M["wood_mid"], grain="z", bevel=0.006)
        mb.tube([(0, 0.03, -0.05), (0, 0.03, 0.34)], 0.011, M["dark"], seg=6)
        mb.pop()
    for k in range(9):
        cz = zc - 0.55 + (k % 3) * 0.028
        cxk = cx0 + 0.12 + (k // 3) * 0.028
        mb.lathe([(0.0, 0.0), (0.009, 0.0), (0.011, 0.018), (0.0, 0.018)], M["cork"], seg=6, origin=(cxk, ct, cz))
    # Lettering over the opening: a white banner with 射的 in red, and red lanterns at the jambs.
    mb.push(frame((x0 - 0.04, 0, zc), (-1, 0, 0)))
    cloth_panel(mb, -half + 0.05, half - 0.05, top - 0.4, top - 0.06, 0.0, M["cloth_white"], wave=0.008, nu=6, nv=2)
    text(mb, "射的", M["cloth_ink_red"], (0.0, top - 0.225, 0.014), 0.26, font="jp", maxw=0.9)
    mb.pop()
    P.lantern(mb, x0 - 0.12, top + 0.02, z0 + 0.12, "shooting_lantern", "red", size=0.8, glow=1.6, hang=0.06)
    P.lantern(mb, x0 - 0.12, top + 0.02, z1 - 0.12, "shooting_lantern", "red", size=0.8, glow=1.6, hang=0.06)
    P.LIGHTS.pop()  # one lit lantern is enough for the client's few lights; the pair still reads as two

    # Bare bulbs on a wire over the shelves.
    for z in (zc - 0.7, zc, zc + 0.7):
        bx, by = sx0 - 0.5, top - 0.32
        mb.tube([(bx, top, z), (bx, by + 0.08, z)], 0.004, M["dark"], seg=4)
        mb.lathe([(0.0, -0.05), (0.03, -0.04), (0.036, -0.01), (0.016, 0.03), (0.012, 0.06), (0.0, 0.06)], M["bulb"], seg=10, origin=(bx, by, z))
    P.light(mb, "shooting", (sx0 - 0.5, top - 0.36, zc), (1.0, 0.78, 0.5), 2.6, 5.0, 0.04)
    for k in range(3):
        P.drip(mb, (x0 - 0.06, top + 0.28, z0 + 0.6 + k * (z1 - z0 - 1.2) / 2))
    # The nobori out in the alley, where the walk from the spawn sees it before the bay.
    fx, fz = SHOOT["flag"]
    mb.push(kit.yaw_frame((fx, 0, fz), 0.0))
    flag(mb, "射的", cloth="cloth_white", ink="cloth_ink_red")
    mb.pop()
    mb.build(coll, colour)
    for i, (kind, _, _) in enumerate(PRIZES):
        pm = MB("prizemesh_%02d" % i)
        pm.push(Matrix.Translation(prize_base(i)))
        prize_mesh(pm, kind)
        pm.pop()
        pm.build(coll, colour)
    collider(coll, "shooting", (cx0, 0, z0), (x1, 2.0, z1))
    collider(coll, "shooting_wall_near", (x0, 0, z0 - 0.3), (x1, top, z0))
    collider(coll, "shooting_wall_far", (x0, 0, z1), (x1, top, z1 + 0.3))
    collider(coll, "shooting_flag", (fx - 0.15, 0, fz - 0.15), (fx + 0.15, 2.4, fz + 0.15))


# ---------------------------------------------------------------- nodes, anchors, export

def spot(x, z, yaw):
    return {"at": [round(x, 3), 0, round(z, 3)], "yaw": round(yaw, 4)}


def anchors():
    """world.festival as the game reads it, from the same numbers the meshes are built from."""
    vendor_x, _, vendor_z = tako_at(GRIDDLE["centre"][0], 0, -TAKO["half"][1] - 0.33)
    customer_x, _, customer_z = tako_at(0, 0, TAKO["half"][1] + 0.56)
    gu, gw = GRIDDLE["centre"]
    tu, (tw0, tw1), water = TUB["u"], TUB["w"], TUB["water"]
    gx0 = GOLD["wall"]
    cx0, cy0, cx1, cy1, face = cork_rect()
    ex, ez = EMA["at"]
    return {
        "note": "The matsuri corners of festival.glb, in world coordinates (metres), \u0060yaw\u0060 as in play. Every vendor, customer, use and pray spot clears the col_ boxes of alley.glb, yatai.glb and festival.glb by the avatar radius (0.27 m) and can be walked to from the spawn. tools/blender/festival/build.py writes this section from the numbers it builds with, and tools/blender/festival/verify.py checks it against the exported models. Each \u0060node\u0060 is the empty that parents that place's meshes.",
        "takoyaki": {
            "node": "takoyaki",
            "collider": "col_takoyaki",
            "vendor": spot(vendor_x, vendor_z, TAKO["yaw"]),
            "customer": spot(customer_x, customer_z, TAKO["yaw"] - math.pi),
            "griddle": {
                "at": tako_at(gu, GRIDDLE["top"], gw),
                "rows": GRIDDLE["rows"],
                "cols": GRIDDLE["cols"],
                "pitch": GRIDDLE["pitch"],
                "wellRadius": round(GRIDDLE["pitch"] * 0.4, 4),
                "wells": griddle_wells(),
                "empty": sorted(r * GRIDDLE["cols"] + c for r, c in EMPTY_WELLS),
            },
            "trays": tako_at(-0.5, round(0.9 + 7 * 0.011, 3), 0.12),
            "sauce": tako_at(*SAUCE),
            "light": "light_takoyaki",
            "note": "A yatai on the left facing +X directly across the road, at right angles to the ramen cart. \u0060griddle.at\u0060 is the middle of the cast-iron plate's top. \u0060wells\u0060 are the centres of its round wells at the plate's top, row by row from the vendor's side, each row left to right as the vendor sees it; the model sets a ball 0.003 m above each one except the wells listed in \u0060empty\u0060 (indices into \u0060wells\u0060). \u0060trays\u0060 is the top of the stack of boat trays to the vendor's left of the griddle, and \u0060sauce\u0060 is the centre of the surface in the sauce pot. The vendor faces the road from behind the counter and the customer faces the stall from the road.",
        },
        "goldfish": {
            "node": "goldfish",
            "collider": "col_goldfish",
            "use": spot(gx0 + GOLD["depth"] + 0.4, GOLD["z"], -math.pi / 2),
            "tub": {
                "minX": round(gx0 + tw0, 3),
                "maxX": round(gx0 + tw1, 3),
                "minZ": round(GOLD["z"] - tu, 3),
                "maxZ": round(GOLD["z"] + tu, 3),
                "y": water,
            },
            "light": "light_goldfish",
            "note": "A low stall against the left wall of the alley run, facing +X, with a nobori at its near end. \u0060tub\u0060 is the water surface of the shallow blue tub (a M_glass sheet); nine static fish swim 0.035 to 0.08 m under it. \u0060use\u0060 is where a guest crouches at the tub's long side, facing it; the tub's near rim is %.2f m ahead and the water %.2f m." % (GOLD["depth"] + 0.4 - (tw1 + 0.038), GOLD["depth"] + 0.4 - tw1),
        },
        "shrine": {
            "node": "shrine",
            "collider": "col_shrine",
            "pray": spot(HOKORA["wall"] - HOKORA["depth"] - 0.35, HOKORA["z"], math.pi / 2),
            "omikuji": [round(HOKORA["wall"] - 0.48, 3), 1.13, round(HOKORA["z"] + 0.17, 3)],
            "light": "light_shrine",
            "note": "A hokora on a post in front of the right pocket's sliding door, facing -X. \u0060pray\u0060 faces its doors. \u0060omikuji\u0060 is the top of the red hexagonal box on the ledge, to the left of a guest at \u0060pray\u0060 and within reach of it.",
        },
        "ema": {
            "node": "ema_rack",
            "collider": "col_ema",
            "use": spot(ex, ez + EMA["half"][1] + 0.36, math.pi),
            "hooks": [list(p) for (r, c, p) in hooks() if (r, c) not in EMA_HUNG],
            "hung": [list(p) for (r, c, p) in hooks() if (r, c) in EMA_HUNG],
            "plaque": {"width": PLAQUE[0], "height": PLAQUE[1], "thickness": PLAQUE[2], "drop": round(0.03 + PLAQUE[1] / 2, 3), "out": -0.012},
            "note": "A roofed rack in the right pocket beside the shrine, facing +Z (toward the alley mouth). \u0060hooks\u0060 are the empty iron hooks for players' plaques, in two rows on the front of the rails; \u0060hung\u0060 are the hooks the model already hangs a blank plaque on. A plaque on hook h has its middle at h + (0, -drop, out) with its front on +Z, the way the model hangs them.",
        },
        "reviewBoard": {
            "node": "review_board",
            "collider": "col_review_board",
            "use": spot(BOARD["x"], 2.5, math.pi),
            "rect": {
                "centre": [round((cx0 + cx1) / 2, 3), round((cy0 + cy1) / 2, 3), round(face, 4)],
                "width": round(cx1 - cx0, 3),
                "height": round(cy1 - cy0, 3),
                "normal": [0, 0, 1],
                "up": [0, 1, 0],
            },
            "note": "A framed cork board on the front of the cart's left front post, below and left of the 밤비 라멘 sign, readable from the alley mouth. \u0060rect\u0060 is the bare cork for post-its, in the plane z = centre[2] facing +Z; the wooden header with 맛집 후기 sits above it and two red pins mark its top corners.",
        },
        "shooting": {
            "node": "shooting",
            "collider": "col_shooting",
            "light": "light_shooting",
            "use": spot(SHOOT["stand"], bay_mid(), math.pi / 2),
            "walk": {"minX": SHOOT["walk"], "maxX": SHOOT["counter"][0], "minZ": BAY["z"][0], "maxZ": BAY["z"][1]},
            "counter": {"x": SHOOT["counter"][0], "top": SHOOT["counter"][2]},
            "shelves": [{"y": y, "minX": SHOOT["shelf"][0], "maxX": SHOOT["shelf"][1], "minZ": round(BAY["z"][0] + 0.08, 3), "maxZ": round(BAY["z"][1] - 0.08, 3)} for y in SHOOT["shelves"]],
            "curtain": round(BAY["back"] - 0.015, 3),
            "roof": {"minX": BAY["front"], "maxX": BAY["back"], "minZ": BAY["z"][0], "maxZ": BAY["z"][1], "y": BAY["top"]},
            "prizes": [
                {"id": "prize_%02d" % i, "node": "prize_%02d" % i, "kind": kind, "shelf": shelf, "at": [round(v, 3) for v in prize_base(i)], "size": list(PRIZE_SIZE[kind])}
                for i, (kind, shelf, _) in enumerate(PRIZES)
            ],
            "note": "A cork-gun stall (射的) in the bay of the tin workshop on the right of the alley run, its shutter rolled up, facing -X. \u0060walk\u0060 is the floor a guest may stand on, from inside the alley run to the counter: the page and the room add it to the pocket and the run. \u0060use\u0060 is where the shooter stands at the counter facing the shelves. Each shelf's top is at \u0060y\u0060, between \u0060minX\u0060 and \u0060maxX\u0060 deep; \u0060curtain\u0060 is the x of the red and white cloth behind them, where a cork that misses lands. \u0060roof\u0060 is the bay's ceiling, which keeps the rain off. Each prize stands on a shelf with the middle of its base at \u0060at\u0060 and its back 0.01 m short of the shelf's back edge; \u0060size\u0060 is [depth along x, height, width along z]. Its node is an empty at \u0060at\u0060 that parents its mesh.",
        },
    }


def fold_grain(coll):
    """Joins each place's wood running along z into its wood along x: the pieces along z are a few
    small rails, and a draw call saved per place matters more on a phone than their grain direction."""
    for z in [o for o in coll.objects if o.name.endswith("_grain_z")]:
        x = coll.objects.get(z.name[:-1] + "x")
        if x is None:
            continue
        with bpy.context.temp_override(active_object=x, object=x, selected_objects=[x, z], selected_editable_objects=[x, z]):
            bpy.ops.object.join()


def group(coll, name, prefix, origin):
    """An empty on the ground at a place that parents the meshes whose names start with prefix."""
    node = empty(coll, name, origin)
    bpy.context.view_layer.update()
    inverse = node.matrix_world.inverted()
    for obj in list(coll.objects):
        if obj.type == "MESH" and obj.name.startswith(prefix) and obj.parent is None:
            obj.parent = node
            obj.matrix_parent_inverse = inverse
    return node


def write_contract(festival):
    with open(CONTRACT) as fh:
        doc = json.load(fh)
    doc["models"]["festival"] = "/models/festival.glb"
    doc["world"]["festival"] = festival
    places = [festival[k] for k in ("takoyaki", "goldfish", "shrine", "ema", "reviewBoard", "shooting")]
    doc["nodes"]["festival"] = {
        "required": [p["node"] for p in places] + [p["collider"] for p in places] + [p["light"] for p in places if "light" in p]
        + ["light_takoyaki_counter"] + [p["node"] for p in festival["shooting"]["prizes"]],
        "notes": {
            "place": "Each place of world.festival is an empty on the ground at the place, parenting its meshes: one per wood grain (_grain_x, _grain_y) and one for everything else. Hide or highlight a place through it.",
            "prizes": "Each prize of world.festival.shooting is an empty prize_NN at the middle of its base, parenting one mesh. The page tips and drops a prize by moving its empty.",
            "materials": "The alley's palette: M_wood_dark, M_tile, M_cloth_coat_flat, M_paper_sign, M_metal_dark and the lamps, each colour a vertex-colour tint over one material, with the practical lights baked into vertex colour the same way. No textures. The lettering (たこ焼き, 8個 500円, 金魚すくい, おみくじ, 맛집 후기, 射的, コルク 6発) is geometry.",
        },
        "prefixes": {
            "col_": "Same as alley.",
            "light_": "Same as alley: the takoyaki stall's red lantern and counter light, the goldfish booth's bulb, the shrine's white lantern, the 射的 stall's bulbs and one of its red lanterns.",
            "drip_": "Same as alley, along the awnings, the banner, the rack and the shrine roof.",
        },
    }
    with open(CONTRACT, "w") as fh:
        fh.write(json.dumps(doc, indent=2, ensure_ascii=False) + "\n")
    return doc


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    coll = bpy.context.scene.collection
    make_materials()
    takoyaki(coll)
    goldfish(coll)
    hokora(coll)
    ema_rack(coll)
    review_board(coll)
    shooting(coll)
    for name in ("alley.glb", "yatai.glb"):
        BAKE.extend(glb_lights(os.path.join(ROOT, "public", "models", name)))
    BAKE.extend((pos, colour, intensity, reach) for (_, pos, colour, intensity, reach, _, _) in P.LIGHTS)
    BAKE.extend(SHOOT_FILL)
    made = kit.flush()
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in made)
    fold_grain(coll)
    group(coll, "takoyaki", "takoyaki_stall", (TAKO["at"][0], 0, TAKO["at"][1]))
    group(coll, "goldfish", "goldfish_booth", (GOLD["wall"] + GOLD["depth"] / 2, 0, GOLD["z"]))
    group(coll, "shrine", "shrine_hall", (HOKORA["wall"] - HOKORA["depth"] / 2, 0, HOKORA["z"]))
    group(coll, "ema_rack", "ema_frame", (EMA["at"][0], 0, EMA["at"][1]))
    group(coll, "review_board", "review_cork", (BOARD["x"], 0, BOARD["z"]))
    group(coll, "shooting", "shooting_stall", (BAY["front"], 0, bay_mid()))
    for i in range(len(PRIZES)):
        group(coll, "prize_%02d" % i, "prizemesh_%02d" % i, prize_base(i))
    for (name, pos, colour_, intensity, reach, flicker, shadow) in P.LIGHTS:
        empty(coll, "light_" + name, pos, extras={"color": [float(c) for c in colour_], "intensity": float(intensity), "range": float(reach), "flicker": float(flicker), "shadow": int(shadow)})
    for i, pos in enumerate(sorted(P.DRIPS, key=lambda p: (-p[2], p[0]))):
        empty(coll, "drip_festival_%02d" % i, pos, size=0.05)
    if tris > TRIANGLE_BUDGET:
        raise SystemExit("festival: %d triangles, over the budget of %d" % (tris, TRIANGLE_BUDGET))
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format="GLB", export_extras=True, export_yup=True, export_apply=False,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
        export_cameras=False, export_lights=False, export_tangents=False,
    )
    doc = write_contract(anchors())
    kit.contract_names(OUT, list(doc["materials"]["names"].keys()))
    out = kit.pack_glb(OUT)
    print("FESTIVAL %s  %.2f MB  %d tris  %d meshes  %d primitives  %d materials  %d lights  %d drips" % (
        OUT, os.path.getsize(OUT) / 1e6, tris, len(out["meshes"]), sum(len(m["primitives"]) for m in out["meshes"]),
        len(out["materials"]), len(P.LIGHTS), len(P.DRIPS)), flush=True)


main()
