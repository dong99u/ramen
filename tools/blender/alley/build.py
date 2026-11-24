"""Builds public/models/alley.glb. Rerun with `npm run assets:alley` (add `-- --fresh` to rebake textures)."""
import json
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import clutter  # noqa: E402
import kit  # noqa: E402
import parts as P  # noqa: E402
import tex  # noqa: E402
from kit import MB, ROOT, Tint, collider, empty, frame, material, text, to_blender  # noqa: E402
from parts import M  # noqa: E402

kit.FONTS["jp"] = kit.system_font("ヒラギノ角ゴシック W7.ttc")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.join(ROOT, "public", "models", "alley.glb")
SRC = os.path.join(ROOT, "assets-src", "higgsfield", "textures")
H1, H2 = 2.85, 2.55
PUDDLES = [(-1.25, 22.7, 1.0, 0.7, 0.3), (0.95, 19.5, 0.8, 1.2, -0.2), (-0.35, 17.1, 0.6, 0.5, 0.0),
           (1.3, 13.2, 0.7, 1.0, 0.4), (-1.5, 9.4, 0.9, 0.6, 0.1), (0.5, 7.9, 1.1, 0.7, -0.5),
           (-0.9, 5.6, 0.7, 0.9, 0.2), (-4.0, 3.1, 0.7, 0.55, 0.5), (3.4, 3.2, 0.7, 0.5, -0.3),
           (-1.1, 3.7, 1.0, 0.5, 0.0), (4.15, -0.6, 0.5, 0.8, 0.1), (-4.1, -1.2, 0.55, 0.8, -0.2),
           (5.3, 28.3, 1.1, 0.6, 0.15)]
# Past the alley's far end the way turns right into a side lane, then left through a passage between
# two houses to the park (tools/blender/park/build.py). `z` is the lane's width, `x` its length; the
# passage leaves its north side between `passage` and runs to `park`, the park's south edge.
LANE = {"x": (-2.95, 10.1), "z": (26.4, 29.4), "passage": (7.5, 10.1), "park": 35.0}


def make_materials():
    def pbr(name, colour, key, **kw):
        return material(name, colour, tex=key + "_c", normal=key + "_n", orm=key + "_orm", **kw)

    wood = pbr("M_wood_dark", (1, 1, 1), "wood")
    plaster = pbr("M_plaster", (1, 1, 1), "plaster")
    concrete = pbr("M_concrete", (1, 1, 1), "concrete")
    roofmetal = pbr("M_metal_roof", (1, 1, 1), "corrugated")
    painted = pbr("M_metal_dark", (1, 1, 1), "paint", metal=0.65)
    asphalt = pbr("M_wet_asphalt__plain", (1, 1, 1), "concrete")
    tile = material("M_tile__flat", (1, 1, 1), rough=0.4)
    paper = material("M_paper_sign__flat", (1, 1, 1), rough=0.85)
    wall = material("M_plaster__flat", (1, 1, 1), rough=0.7)
    earth = material("M_concrete__flat", (1, 1, 1), rough=0.95)
    cloth = material("M_cloth_coat_flat", (1, 1, 1), rough=0.85, double=True)
    plant = material("M_plant__flat", (1, 1, 1), rough=0.6, double=True)

    M.update(
        ground=pbr("M_wet_asphalt", (1, 1, 1), "paving"),
        setts=pbr("M_wet_asphalt__band", (1, 1, 1), "setts"),
        tar=Tint(asphalt, (0.4, 0.4, 0.43), "tar"),
        road_paint=Tint(asphalt, (1.0, 0.75, 0.2), "paint"),
        puddle=material("M_puddle", (0.02, 0.028, 0.045), rough=0.03, alpha=0.86),
        concrete=concrete,
        stone=Tint(concrete, (0.86, 0.86, 0.92), "stone"),
        blocks=pbr("M_concrete__blocks", (1, 1, 1), "blocks"),
        far=Tint(earth, (0.045, 0.05, 0.075), "far"),
        roof_matte=Tint(earth, (0.03, 0.034, 0.05), "roof"),
        soil=Tint(earth, (0.05, 0.04, 0.03), "soil"),
        terracotta=Tint(earth, (0.5, 0.24, 0.14), "terracotta"),
        far_roof=material("M_tile__far", (0.02, 0.024, 0.04), rough=0.6),
        plaster_a=Tint(plaster, (0.95, 0.9, 0.8), "a"),
        plaster_b=Tint(plaster, (0.6, 0.68, 0.72), "b"),
        plaster_c=Tint(plaster, (0.82, 0.6, 0.52), "c"),
        plaster_d=Tint(plaster, (0.5, 0.5, 0.54), "d"),
        box=pbr("M_plaster__paint", (0.95, 0.95, 0.9), "paint"),
        yellow=Tint(wall, (0.75, 0.55, 0.08), "yellow"),
        sign_dim=Tint(wall, (0.78, 0.76, 0.68), "sign"),
        foam=Tint(wall, (0.86, 0.86, 0.83), "foam"),
        wood=Tint(wood, (0.5, 0.44, 0.42), "wall"),
        wood_mid=Tint(wood, (0.95, 0.85, 0.75), "mid"),
        wood_trim=Tint(wood, (0.33, 0.28, 0.26), "trim"),
        bark=Tint(wood, (0.3, 0.27, 0.27), "bark"),
        cart_wood=pbr("M_wood_cart", (1, 0.95, 0.85), "wood"),
        tile_roof=pbr("M_tile", (1, 1, 1), "rooftile"),
        tile_wall=pbr("M_tile__wall", (1, 1, 1), "walltile"),
        red_paint=Tint(tile, (0.55, 0.06, 0.05), "red"),
        onggi=Tint(tile, (0.13, 0.06, 0.035), "onggi"),
        p_yellow=Tint(tile, (0.8, 0.55, 0.05), "p_yellow"),
        p_blue=Tint(tile, (0.07, 0.2, 0.55), "p_blue"),
        p_red=Tint(tile, (0.58, 0.07, 0.05), "p_red"),
        p_green=Tint(tile, (0.07, 0.33, 0.2), "p_green"),
        p_white=Tint(tile, (0.84, 0.85, 0.83), "p_white"),
        p_orange=Tint(tile, (0.88, 0.27, 0.04), "p_orange"),
        bag_blue=Tint(tile, (0.4, 0.55, 0.72), "bag"),
        roofmetal=roofmetal,
        shutter=Tint(roofmetal, (0.72, 0.84, 0.86), "shutter"),
        iron=Tint(painted, (0.3, 0.31, 0.33), "iron"),
        grey_paint=Tint(painted, (0.62, 0.64, 0.62), "tank"),
        drum=Tint(tile, (0.07, 0.15, 0.24), "drum"),
        arch_paint=Tint(tile, (0.1, 0.22, 0.19), "arch"),
        arch_board=Tint(tile, (0.035, 0.09, 0.075), "arch_board"),
        dark=material("M_metal_dark__flat", (0.02, 0.02, 0.024), rough=0.6, metal=0.6),
        steel=material("M_metal_steel", (0.72, 0.73, 0.75), rough=0.38, metal=1.0),
        brass=material("M_metal_brass", (0.8, 0.58, 0.2), rough=0.36, metal=1.0),
        glass=material("M_glass", (0.55, 0.68, 0.75), rough=0.04, alpha=0.22),
        glass_solid=material("M_glass__dial", (0.5, 0.6, 0.62), rough=0.05, alpha=0.5),
        bottle=material("M_glass__bottle", (0.22, 0.1, 0.03), rough=0.08, alpha=0.75),
        win=material("M_emit_window", (0.3, 0.26, 0.22), rough=0.6, tex="windows_e", emit_tex="windows_e", emit_strength=1.0),
        far_win=material("M_emit_window_far", (0.1, 0.07, 0.04), emit=(1.0, 0.6, 0.28), emit_strength=1.4),
        far_win_b=material("M_emit_window_far_cool", (0.05, 0.07, 0.1), emit=(0.5, 0.68, 1.0), emit_strength=0.8),
        lamp=material("M_emit_lamp", (0.9, 0.85, 0.7), emit=(1.0, 0.84, 0.6), emit_strength=6.0),
        bulb=material("M_emit_bulb", (0.9, 0.7, 0.4), emit=(1.0, 0.7, 0.36), emit_strength=6.0),
        amber=material("M_emit_lamp_amber", (0.9, 0.5, 0.05), emit=(1.0, 0.55, 0.08), emit_strength=3.0),
        lamp_red=material("M_emit_panel_red", (0.8, 0.06, 0.04), emit=(1.0, 0.1, 0.06), emit_strength=1.4),
        neon_pink=material("M_emit_neon_pink", (0.5, 0.08, 0.2), emit=(1.0, 0.16, 0.42), emit_strength=5.0),
        neon_cyan=material("M_emit_neon_cyan", (0.05, 0.3, 0.4), emit=(0.15, 0.85, 1.0), emit_strength=4.0),
        sign_face=material("M_emit_sign", (0.8, 0.76, 0.66), rough=0.5, tex="signs_e", emit_tex="signs_e", emit_strength=1.0),
        arch_text=material("M_emit_sign_arch", (0.9, 0.8, 0.55), emit=(1.0, 0.8, 0.45), emit_strength=1.6),
        pole_red=material("M_emit_sign_stripe_red", (0.7, 0.05, 0.05), emit=(1.0, 0.1, 0.08), emit_strength=1.8),
        pole_blue=material("M_emit_sign_stripe_blue", (0.05, 0.1, 0.6), emit=(0.1, 0.25, 1.0), emit_strength=1.8),
        pole_white=material("M_emit_sign_stripe_white", (0.9, 0.9, 0.9), emit=(1.0, 0.97, 0.9), emit_strength=1.6),
        lantern=material("M_paper_lantern", (0.75, 0.1, 0.06), rough=0.8, emit=(1.0, 0.16, 0.05), emit_strength=2.6),
        lantern_w=material("M_paper_lantern__white", (0.9, 0.8, 0.62), rough=0.8, emit=(1.0, 0.72, 0.4), emit_strength=2.4),
        poster=material("M_paper_sign", (1, 1, 1), rough=0.9, tex=os.path.join(SRC, "posters.png")),
        bambi=material("M_paper_sign__bambi", (1, 1, 1), rough=0.8, tex=os.path.join(SRC, "sign_bambi.png")),
        ink=Tint(paper, (0.03, 0.028, 0.03), "ink"),
        red_ink=Tint(paper, (0.6, 0.05, 0.04), "red"),
        blue_ink=Tint(paper, (0.05, 0.14, 0.45), "blue"),
        white_ink=Tint(paper, (0.9, 0.9, 0.86), "white"),
        cardboard=Tint(paper, (0.42, 0.3, 0.17), "cardboard"),
        note=Tint(paper, (0.85, 0.82, 0.72), "note"),
        note_yellow=Tint(paper, (0.88, 0.76, 0.3), "note_y"),
        note_pink=Tint(paper, (0.85, 0.55, 0.55), "note_p"),
        chalk=Tint(paper, (0.035, 0.05, 0.045), "chalk"),
        leaf=Tint(plant, (0.07, 0.17, 0.07), "leaf"),
        leaf2=Tint(plant, (0.1, 0.25, 0.08), "blade"),
        weed=Tint(plant, (0.11, 0.19, 0.07), "weed"),
        straw=Tint(plant, (0.5, 0.4, 0.22), "straw"),
        umb_a=Tint(cloth, (0.05, 0.07, 0.2), "umbrella_navy"),
        umb_b=Tint(cloth, (0.45, 0.05, 0.07), "umbrella_red"),
        umb_c=Tint(cloth, (0.8, 0.78, 0.7), "umbrella_cream"),
        cloth_red=Tint(cloth, (0.4, 0.045, 0.035), "banner_red"),
        cloth_cream=Tint(cloth, (0.82, 0.78, 0.68), "banner_cream"),
        cloth_indigo=Tint(cloth, (0.02, 0.035, 0.12), "curtain_indigo"),
        cloth_green=Tint(cloth, (0.07, 0.24, 0.15), "pouch_green"),
        cloth_sack=Tint(cloth, (0.56, 0.47, 0.33), "sack"),
    )
    M["paper_glow"] = M["lantern_w"]
    for key in ("posters.png", "sign_bambi.png"):
        img = kit.image(os.path.join(SRC, key))
        img.scale(1024, 1024)
        img.pack()


BASE_TINT = np.array([0.6, 0.63, 0.7])


def baked(p, n):
    """Practical lights folded into vertex colour, so pools of warm light read far beyond the
    handful of dynamic lights the client runs at once."""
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


BAKE = []


def noise3(p):
    return 0.5 + 0.25 * np.sin(p[:, 0] * 1.7 + p[:, 2] * 2.3 + p[:, 1] * 0.9) + 0.25 * np.sin(p[:, 2] * 3.1 - p[:, 0] * 2.2 + p[:, 1] * 1.3 + 1.7)


def wall_colour(p, n):
    c = (0.56 + 0.44 * np.clip(p[:, 1] / 1.4, 0, 1) ** 0.7) * (0.86 + 0.14 * noise3(p))
    return np.stack([c * 0.97, c * 0.98, c], 1) * baked(p, n)


def dip_weight(p):
    w = np.zeros(len(p))
    for (cx, cz, rx, rz, yaw) in PUDDLES:
        dx, dz = p[:, 0] - cx, p[:, 2] - cz
        lx = dx * math.cos(yaw) - dz * math.sin(yaw)
        lz = dx * math.sin(yaw) + dz * math.cos(yaw)
        w = np.maximum(w, np.clip(1.3 - (lx / rx) ** 2 - (lz / rz) ** 2, 0, 1))
    return w


def ground_colour(p, n):
    alley = p[:, 2] > 4.5
    edge = np.where(alley, np.clip((np.abs(p[:, 0]) - 1.7) / 1.0, 0, 1), np.clip((np.maximum(np.abs(p[:, 0]) - 4.0, -p[:, 2] - 2.2)) / 1.0, 0, 1))
    stain = np.clip((noise3(p * 0.31 + 4.0) - 0.62) / 0.2, 0, 1)
    tread = np.where(alley, np.exp(-(p[:, 0] / 0.9) ** 2), np.exp(-((p[:, 0] / 1.6) ** 2 + ((p[:, 2] - 2.6) / 1.5) ** 2)))
    # The side lane is trodden along its middle and the passage along its own.
    (z0, z1), (a0, a1) = LANE["z"], LANE["passage"]
    lane = (p[:, 2] > z0 + 0.25) | ((p[:, 2] > z0 - 0.01) & (p[:, 0] > 3.0))
    off = np.where(p[:, 2] > z1, np.abs(p[:, 0] - (a0 + a1) / 2), np.abs(p[:, 2] - (z0 + z1) / 2))
    half = np.where(p[:, 2] > z1, (a1 - a0) / 2, (z1 - z0) / 2)
    edge = np.where(lane, np.clip((off - half + 0.9) / 0.9, 0, 1), edge)
    tread = np.where(lane, np.exp(-(off / 0.7) ** 2), tread)
    c = 0.93 - 0.24 * edge - 0.22 * dip_weight(p) + 0.06 * (noise3(p * 0.6) - 0.5) - 0.13 * stain + 0.06 * tread
    warm = 0.03 * (noise3(p * 0.17 + 9.0) - 0.5)
    return np.stack([c + warm, c, c - warm], 1) * baked(p, n)


def begin(name, origin, facing):
    mb = MB(name)
    mb.push(frame(origin, facing))
    return mb


def done(mb, coll, colour=wall_colour):
    return mb.build(coll, colour)


# ---------------------------------------------------------------- ground

GUTTER_WATER = [(24.9, 21.4), (19.9, 16.7), (14.6, 11.3), (9.7, 5.7)]
BANDS = [(26.6, 25.6, "setts"), (25.6, 16.25, "ground"), (16.25, 15.15, "setts"), (15.15, 5.05, "ground"), (5.05, 4.5, "setts")]
TAR = [(0.95, 21.6, 1.05, 0.62, 0.3, 3), (1.65, 10.7, 0.6, 0.95, -0.2, 5), (-1.35, 6.9, 0.75, 0.5, 0.5, 8)]


def blob(mb, cx, cz, rx, rz, yaw, seed, y, material, n=22, uv_tile=None):
    rnd = random.Random(seed)
    ph = [rnd.uniform(0, 6.28) for _ in range(3)]
    ring, uvs = [], []
    for k in range(n):
        a = 2 * math.pi * k / n
        r = 0.86 + 0.09 * math.sin(2 * a + ph[0]) + 0.06 * math.sin(3 * a + ph[1]) + 0.04 * math.sin(5 * a + ph[2])
        lx, lz = math.cos(a) * rx * r, math.sin(a) * rz * r
        ring.append((cx + lx * math.cos(yaw) + lz * math.sin(yaw), y, cz - lx * math.sin(yaw) + lz * math.cos(yaw)))
        uvs.append((0.5 + 0.5 * math.cos(a), 0.5 + 0.5 * math.sin(a)))
    for k in range(n):
        k2 = (k + 1) % n
        tri = [(cx, y, cz), ring[k2], ring[k]]
        if uv_tile:
            mb.poly(tri, material, uvs=[(q[0] / uv_tile, q[2] / uv_tile) for q in tri])
        else:
            mb.poly(tri, material, uvs=[(0.5, 0.5), uvs[k2], uvs[k]])


def kerb_pieces(side, z0, z1):
    """The kerb from z0 to z1 on one side, less the mouth of the 射的 bay on the right (P.SHOOTING_BAY),
    which is walked into at street level."""
    if side < 0:
        return [(z0, z1)]
    b0, b1 = P.SHOOTING_BAY["z"]
    return [(a, b) for (a, b) in ((z0, min(z1, b0)), (max(z0, b1), z1)) if b - a > 0.05]


def build_ground(coll):
    mb = MB("ground_alley")
    for (za, zb, key) in BANDS:
        mb.grid((-3.0, 0, za), (6.0, 0, 0), (0, 0, zb - za), M[key], cell=0.22, tile=4.0 if key == "ground" else 1.6)
    mb.grid((-5.15, 0, 4.5), (10.3, 0, 0), (0, 0, -7.9), M["ground"], cell=0.22, tile=5.2, off=(1.3, 0.7), grain=True)
    (x0, x1), (z0, z1), (a0, a1), park = LANE["x"], LANE["z"], LANE["passage"], LANE["park"]
    mb.grid((-3.0, 0, z1), (6.0, 0, 0), (0, 0, 26.6 - z1), M["ground"], cell=0.3, tile=4.0, off=(0.9, 0.4))
    mb.grid((3.0, 0, z1), (x1 - 3.0, 0, 0), (0, 0, z0 - z1), M["ground"], cell=0.3, tile=4.0, off=(0.9, 0.4))
    mb.grid((a0, 0, park), (a1 - a0, 0, 0), (0, 0, z1 - park), M["ground"], cell=0.3, tile=4.0, off=(2.1, 1.7))
    pts = np.asarray(mb.v)
    w = dip_weight(pts)
    mb.v = [(p[0], p[1] - 0.008 * (wi * wi * (3 - 2 * wi)), p[2]) for p, wi in zip(mb.v, np.clip(w, 0, 1))]
    done(mb, coll, ground_colour)

    mb = MB("ground_details")
    rnd = random.Random(5)
    for s in (-1, 1):
        z = 4.5
        while z < 26.4:
            ln = min(rnd.choice([1.2, 1.5, 1.8]), 26.4 - z)
            h = 0.1 + rnd.uniform(-0.006, 0.006)
            painted = 14.7 < z + ln / 2 < 16.7 or z < 5.6
            for (a, b) in kerb_pieces(s, z, z + ln):
                mb.box((s * 2.68, -0.02, a + 0.006), (s * 3.25, h, b - 0.006), M["yellow" if painted else "concrete"], tile=3.0, bevel=0.016, skip="y", off=(z, 0))
            z += ln
    for (a, b, zz) in ((-5.15, -4.98, None), (4.98, 5.15, None)):
        mb.box((a, -0.02, -3.4), (b, 0.09, 4.5), M["concrete"], tile=3.0, bevel=0.014, skip="y")
    mb.box((-5.15, -0.02, -3.4), (5.15, 0.09, -3.24), M["concrete"], tile=3.0, bevel=0.014, skip="y")
    z, i = 4.7, 0
    while z < 26.2:
        if i % 7 == 3:
            mb.quad((2.2, 0.0015, z + 0.5), (2.5, 0.0015, z + 0.5), (2.5, 0.0015, z), (2.2, 0.0015, z), M["dark"])
            for k in range(9):
                zz = z + 0.03 + k * 0.055
                mb.box((2.21, -0.02, zz), (2.49, 0.005, zz + 0.022), M["iron"], skip="y")
            for a in (2.2, 2.485):
                mb.box((a, -0.02, z), (a + 0.015, 0.005, z + 0.5), M["iron"], skip="y")
        else:
            mb.box((2.2, -0.03, z + 0.004), (2.5, 0.004 + rnd.uniform(0, 0.003), z + 0.496), M["concrete"], tile=3.0, bevel=0.005, skip="y", off=(z * 1.3, 0.2))
            for zz in (z + 0.06, z + 0.41):
                mb.quad((2.3, 0.0078, zz + 0.03), (2.4, 0.0078, zz + 0.03), (2.4, 0.0078, zz), (2.3, 0.0078, zz), M["dark"])
        z += 0.5
        i += 1
    # left side: precast dish gutter
    z = 5.08
    while z < 25.55:
        ln = min(1.0, 25.55 - z)
        za, zb = z + 0.004, z + ln - 0.004
        cross = [(-2.66, 0.0), (-2.645, 0.013), (-2.54, 0.005), (-2.42, 0.005), (-2.315, 0.013), (-2.30, 0.0)]
        for (xa, ya), (xb, yb) in zip(cross[:-1], cross[1:]):
            mb.poly([(xa, ya, zb), (xb, yb, zb), (xb, yb, za), (xa, ya, za)], M["concrete"], tile=3.0, off=(z * 0.7, 0.3))
        z += ln
    # granite edging between paving zones and a slot drain across the pocket mouth
    for zc in (25.6, 16.25, 15.15, 5.05):
        mb.box((-2.3, -0.02, zc - 0.06), (2.2, 0.004, zc + 0.06), M["stone"], tile=3.0, bevel=0.004, skip="y", off=(zc, 0))
    mb.quad((-2.6, 0.0015, 4.72), (2.6, 0.0015, 4.72), (2.6, 0.0015, 4.52), (-2.6, 0.0015, 4.52), M["dark"])
    for zz in (4.52, 4.575, 4.63, 4.685):
        mb.box((-2.6, -0.02, zz), (2.6, 0.006, zz + 0.03), M["iron"], skip="y")
    for k in range(14):
        xx = -2.6 + k * 0.4
        mb.box((xx - 0.012, -0.02, 4.52), (xx + 0.012, 0.0065, 4.715), M["iron"], skip="y")
    # manhole, telecom lid
    o = (-0.55, 0, 13.6)
    mb.box((o[0] - 0.46, -0.02, o[2] - 0.46), (o[0] + 0.46, 0.0025, o[2] + 0.46), M["concrete"], tile=3.0, skip="y", bevel=0.002)
    mb.lathe([(0.36, 0.0025), (0.345, 0.003), (0.31, 0.003), (0.3, 0.0045), (0.0, 0.0045)], M["iron"], seg=28, origin=o)
    for r in (0.09, 0.17, 0.25):
        mb.lathe([(r + 0.024, 0.0045), (r + 0.018, 0.0075), (r + 0.006, 0.0075), (r, 0.0045)], M["iron"], seg=24, origin=o)
    for k in range(12):
        a = k * math.pi / 6
        mb.push(kit.yaw_frame(o, a))
        mb.box((-0.012, 0.004, 0.11), (0.012, 0.0075, 0.165), M["iron"], skip="y")
        mb.box((-0.012, 0.004, 0.195), (0.012, 0.0075, 0.245), M["iron"], skip="y")
        mb.pop()
    lx, lz = -1.45, 18.4
    mb.box((lx - 0.3, -0.02, lz - 0.24), (lx + 0.3, 0.004, lz + 0.24), M["iron"], skip="y", bevel=0.003)
    for i in range(6):
        for j in range(5):
            cx, cz = lx - 0.25 + i * 0.1, lz - 0.2 + j * 0.1
            mb.box((cx - 0.03, 0.003, cz - 0.03), (cx + 0.03, 0.0065, cz + 0.03), M["iron"], skip="y", bevel=0.002)
    # tar repairs and a trench scar
    for (cx, cz, rx, rz, yaw, seed) in TAR:
        blob(mb, cx, cz, rx, rz, yaw, seed, 0.003, M["tar"], uv_tile=3.0)
    mb.grid((-2.25, 0.003, 24.32), (4.4, 0, 0), (0, 0, -0.52), M["tar"], cell=0.5, tile=3.0, off=(0.4, 0.1))
    # faded no-parking lettering in front of the workshop shutter
    mb.push(Matrix(((0, 1, 0, 1.5), (0, 0, 1, 0.0035), (1, 0, 0, 18.3), (0, 0, 0, 1))))
    text(mb, "주차금지", M["road_paint"], (0, 0, 0), 0.46, font="bold")
    mb.pop()
    for (za, zb) in ((17.35, 17.47), (19.13, 19.25)):
        mb.quad((0.75, 0.0035, zb), (2.15, 0.0035, zb), (2.15, 0.0035, za), (0.75, 0.0035, za), M["road_paint"])
    # checker-plate ramp over the kerb at the workshop
    mb.poly([(2.42, 0.004, 17.5), (2.42, 0.004, 19.1), (2.72, 0.108, 19.1), (2.72, 0.108, 17.5)], M["iron"])
    for zz, flip in ((17.5, False), (19.1, True)):
        tri = [(2.42, 0.004, zz), (2.72, 0.108, zz), (2.72, 0.004, zz)]
        mb.poly(tri[::-1] if flip else tri, M["iron"])
    for k in range(9):
        zz = 17.6 + k * 0.175
        mb.push(Matrix.Translation((2.57, 0.056, zz)) @ Matrix.Rotation(math.atan2(0.104, 0.3), 4, "Z"))
        mb.box((-0.13, 0.0, -0.01), (0.13, 0.004, 0.01), M["iron"], skip="y")
        mb.pop()
    # weeds along the kerb foot
    wr = random.Random(77)
    for i in range(46):
        s = wr.choice((-1, 1))
        z = wr.uniform(5.2, 26.0)
        x = s * (2.67 - wr.uniform(0.0, 0.02)) if wr.random() < 0.8 else s * wr.uniform(2.75, 2.95)
        y = 0.0 if abs(x) < 2.68 else 0.1
        for k in range(wr.randint(4, 7)):
            a = wr.uniform(0, 6.28)
            hgt = wr.uniform(0.05, 0.15)
            dx, dz = math.cos(a) * 0.012, math.sin(a) * 0.012
            lean = (math.cos(a + 1.3) * hgt * 0.4, math.sin(a + 1.3) * hgt * 0.4)
            bx, bz = x + wr.uniform(-0.03, 0.03), z + wr.uniform(-0.04, 0.04)
            mb.poly([(bx - dx, y, bz - dz), (bx + dx, y, bz + dz), (bx + lean[0], y + hgt, bz + lean[1])], M["weed"], uvs=[(0, 0), (1, 0), (0.5, 1)])
    mb.build(coll, wall_colour)

    for i, (cx, cz, rx, rz, yaw) in enumerate(PUDDLES):
        pm = MB("puddle_%d" % i)
        blob(pm, cx, cz, rx, rz, yaw, 40 + i, 0.002, M["puddle"], n=28)
        pm.build(coll)
    for i, (za, zb) in enumerate(GUTTER_WATER):
        pm = MB("puddle_gutter_%d" % i)
        n, cx, cz, hl = 20, -2.48, (za + zb) / 2, abs(za - zb) / 2
        ring = []
        for k in range(n):
            a = 2 * math.pi * k / n
            sx = math.copysign(abs(math.cos(a)) ** 0.5, math.cos(a))
            sz = math.copysign(abs(math.sin(a)) ** 0.35, math.sin(a))
            ring.append((cx + sx * 0.058, 0.0068, cz + sz * hl))
        for k in range(n):
            a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
            pm.poly([(cx, 0.0068, cz), ring[(k + 1) % n], ring[k]], M["puddle"], uvs=[(0.5, 0.5), (0.5 + 0.5 * math.cos(a1), 0.5 + 0.5 * math.sin(a1)), (0.5 + 0.5 * math.cos(a0), 0.5 + 0.5 * math.sin(a0))])
        pm.build(coll)


# ---------------------------------------------------------------- buildings

def upper(*wins, y=3.78, h=1.1):
    return [(a, b, y, y + h) for (a, b) in wins]


def neon_sign(mb, u0, u1, y0, y1, body, name):
    mb.box((u0, y0, 0.02), (u1, y1, 0.07), M["dark"], bevel=0.008)
    text(mb, body, M["neon_pink"], ((u0 + u1) / 2, (y0 + y1) / 2, 0.075), (y1 - y0) * 0.62, font="bold", maxw=(u1 - u0) * 0.8, depth=0.012)
    a, b, c, d = u0 + 0.05, u1 - 0.05, y0 + 0.05, y1 - 0.05
    mb.tube([(a, c, 0.085), (b, c, 0.085), (b, d, 0.085), (a, d, 0.085), (a, c, 0.085)], 0.011, M["neon_cyan"], seg=5, caps=False)
    P.light(mb, name, ((u0 + u1) / 2, (y0 + y1) / 2 - 0.2, 0.7), (1.0, 0.25, 0.5), 2.4, 5.5, 0.15)


def build_alley(coll):
    # L1: wooden tavern by the pocket mouth
    L, D = 5.7, 6.0
    mb = begin("bldg_L1", (-3.0, 0, 10.2), (1, 0, 0))
    g = [(0.7, 2.7, 0.95, 2.05), (3.4, 4.9, 0.12, 2.1)]
    u = upper((0.8, 2.2), (3.3, 4.7), y=3.75)
    ye = P.shell(mb, L, D, [(H1, M["wood"], g), (H2, M["wood"], u)], M["wood"], belt=M["wood_trim"], posts=M["wood_trim"])
    P.window(mb, 0.7, 2.7, 0.95, 2.05, [2, 0], bars=True)
    P.sliding_door(mb, 3.4, 4.9, 2.1, cell=0)
    P.window(mb, 0.8, 2.2, 3.75, 4.85, 1, rail=True)
    P.window(mb, 3.3, 4.7, 3.75, 4.85, 0, rail=True)
    P.pent_roof(mb, -0.08, L + 0.08, 2.97, 0.85, 0.32, "tile")
    P.gable_roof(mb, L, D, ye, "tile", gable=M["wood"])
    P.lantern(mb, 3.05, 2.72, 0.55, "lantern_tavern", "red", size=1.15, glow=2.8, hang=0.14)
    P.proj_sign(mb, 5.35, 3.2, 4.6, "선술집", face="cart_wood", ink="ink", reach=0.5, font="myungjo")
    P.light(mb, "door_tavern", (4.15, 1.4, 0.7), P.PAPER, 1.8, 4.5, 0.05)
    P.umbrella_stand(mb, (5.25, 0.1, 0.2))
    P.crate(mb, (0.42, 0.1, 0.22), material=M["cart_wood"])
    P.crate(mb, (0.44, 0.4, 0.22), material=M["cart_wood"], yaw=0.12, bottles=True)
    P.poster(mb, 3.05, 1.5, 0.5, 0, w=0.058, tilt=0.03)
    done(mb, coll)
    # its end wall faces the pocket
    mb = begin("mouth_details", (-3.0, 0, 4.5), (0, 0, -1))
    P.poster(mb, 0.9, 1.55, 0.55, 3, tilt=-0.04)
    P.poster(mb, 1.5, 1.45, 0.5, 1, tilt=0.05)
    P.meter_box(mb, 0.25, 1.25)
    P.conduit(mb, [(1.95, 0.1, 0.05), (1.95, 5.2, 0.05)], 0.03)
    mb.pop()
    mb.push(frame((5.15, 0, 4.5), (0, 0, -1)))
    P.ac_unit(mb, 0.25, 0.1, pipe_to=3.4)
    P.poster(mb, 1.5, 1.5, 0.5, 2, tilt=0.03)
    P.conduit(mb, [(1.2, 0.1, 0.04), (1.2, 5.2, 0.04)], 0.024)
    mb.build(coll, wall_colour)

    # L2: laundry with a rolled-down shutter and the vending machine
    L = 5.0
    mb = begin("bldg_L2", (-3.1, 0, 15.2), (1, 0, 0))
    g = [(0.5, 3.0, 0.1, 2.3)]
    u = upper((0.6, 2.0), (2.95, 4.35))
    ye = P.shell(mb, L, D, [(H1, M["plaster_b"], g), (H2, M["plaster_b"], u)], M["plaster_b"], off=(3, 1), belt=M["concrete"])
    P.shutter(mb, 0.5, 3.0, 2.3, posters=[(1.2, 1.5, 0.5, 1), (2.25, 1.35, 0.45, 3)])
    P.window(mb, 0.6, 2.0, 3.78, 4.88, 3, style="alu", wall_mat=M["plaster_b"])
    P.window(mb, 2.95, 4.35, 3.78, 4.88, 6, style="alu", wall_mat=M["plaster_b"], box=True)
    P.sign_board(mb, 0.5, 3.0, 2.95, 3.4, "백조세탁", ink="blue_ink")
    P.light(mb, "sign_laundry", (1.75, 3.1, 0.6), (0.95, 0.85, 0.7), 1.3, 4.0, 0.05)
    P.pent_roof(mb, 0.25, 4.8, 2.72, 0.8, 0.26, "metal")
    P.ac_unit(mb, 2.08, 3.35 - 0.0, pipe_to=5.0)
    P.conduit(mb, [(4.7, 0.1, 0.04), (4.7, 2.3, 0.04)], 0.02)
    P.gable_roof(mb, L, D, ye, "tile", gable=M["plaster_b"])
    done(mb, coll)

    # L3: a coffee room with neon
    L = 5.2
    mb = begin("bldg_L3", (-3.0, 0, 21.2), (1, 0, 0))
    g = [(0.6, 1.5, 0.12, 2.1), (2.0, 4.6, 1.0, 2.3)]
    u = upper((0.7, 2.1), (3.1, 4.5))
    ye = P.shell(mb, L, D, [(H1, M["tile_wall"], g), (H2, M["plaster_a"], u)], M["plaster_a"], off=(7, 2), belt=M["concrete"])
    P.glass_door(mb, 0.6, 1.5, 2.1)
    P.window(mb, 2.0, 4.6, 1.0, 2.3, [4, 3], style="alu", wall_mat=M["tile_wall"])
    P.window(mb, 0.7, 2.1, 3.78, 4.88, 3, style="alu", wall_mat=M["plaster_a"])
    P.window(mb, 3.1, 4.5, 3.78, 4.88, 6, style="alu", wall_mat=M["plaster_a"])
    neon_sign(mb, 2.1, 4.5, 2.42, 2.8, "달빛다방", "neon_cafe")
    P.proj_sign(mb, 0.25, 2.95, 4.35, "커피", ink="red_ink", name="sign_cafe")
    P.pent_roof(mb, 0.35, 1.75, 2.55, 0.6, 0.2, "metal", brackets=False)
    P.ac_unit(mb, 3.4, 3.0, pipe_to=5.0)
    P.conduit(mb, [(1.85, 0.1, 0.04), (1.85, 5.3, 0.04)], 0.022)
    P.light(mb, "window_cafe", (3.3, 1.6, 0.7), P.WARM, 1.8, 4.5, 0.03)
    P.gable_roof(mb, L, D, ye, "tile", gable=M["plaster_a"])
    done(mb, coll)

    # L4: a pink house by the spawn
    mb = begin("bldg_L4", (-3.0, 0, 26.4), (1, 0, 0))
    g = [(0.7, 1.6, 0.12, 2.05), (2.3, 4.3, 1.0, 2.1)]
    u = upper((0.8, 2.0), (3.0, 4.4))
    ye = P.shell(mb, L, D, [(H1, M["plaster_c"], g), (H2, M["plaster_c"], u)], M["plaster_c"], off=(11, 4), belt=M["concrete"])
    P.glass_door(mb, 0.7, 1.6, 2.05)
    P.window(mb, 2.3, 4.3, 1.0, 2.1, [3], style="alu", wall_mat=M["plaster_c"], box=True)
    P.window(mb, 0.8, 2.0, 3.78, 4.88, 6, style="alu", wall_mat=M["plaster_c"])
    P.window(mb, 3.0, 4.4, 3.78, 4.88, 7, style="alu", wall_mat=M["plaster_c"])
    P.light(mb, "tv_window", (3.7, 4.3, 0.7), (0.4, 0.56, 1.0), 1.3, 4.5, 0.6)
    P.pent_roof(mb, 0.35, 1.95, 2.5, 0.7, 0.22, "metal", brackets=False)
    P.wall_lamp(mb, 2.0, 1.95, "door_L4", intensity=1.8)
    P.mailbox(mb, 1.72, 1.2)
    P.gas_cylinder(mb, 0.28, 0.2)
    P.ac_unit(mb, 4.38, 0.1, pipe_to=3.3)
    P.gable_roof(mb, L, D, ye, "tile", gable=M["plaster_c"], pipe_u=0.2)
    done(mb, coll)

    # R1: hardware store, carries the 밤비 라멘 sign
    L = 5.3
    mb = begin("bldg_R1", (3.0, 0, 4.5), (-1, 0, 0))
    g = [(1.2, 2.1, 0.12, 2.05), (2.6, 4.9, 0.1, 2.3)]
    u = upper((0.8, 2.2), (3.2, 4.6))
    ye = P.shell(mb, L, D, [(H1, M["plaster_a"], g), (H2, M["plaster_a"], u)], M["plaster_a"], off=(2, 5), belt=M["concrete"])
    P.glass_door(mb, 1.2, 2.1, 2.05)
    P.shutter(mb, 2.6, 4.9, 2.3, posters=[(3.3, 1.4, 0.5, 0), (4.2, 1.5, 0.42, 2)])
    P.window(mb, 0.8, 2.2, 3.78, 4.88, 4, style="alu", wall_mat=M["plaster_a"])
    P.window(mb, 3.2, 4.6, 3.78, 4.88, 6, style="alu", wall_mat=M["plaster_a"])
    P.sign_board(mb, 1.1, 4.9, 2.95, 3.4, "대성철물", ink="red_ink")
    P.pent_roof(mb, 1.0, 5.05, 2.72, 0.75, 0.24, "metal")
    P.meter_box(mb, 0.2, 1.3)
    P.meter_box(mb, 0.58, 1.3)
    P.meter_box(mb, 0.3, 0.45, kind="gas")
    P.ac_unit(mb, 2.3, 3.32, pipe_to=5.0)
    P.bracket_arm(mb, 0.55, 3.5, 0.8)
    mb.box((0.535, 2.6, 0.12), (0.565, 3.4, 0.72), M["wood_trim"], tile=2.0, grain="y", bevel=0.006, skip="xX")
    for s in (-1, 1):
        mb.push(frame((0.55 + s * 0.016, 0, 0.42), (s, 0, 0)))
        mb.quad((-0.3, 2.6, 0), (0.3, 2.6, 0), (0.3, 3.4, 0), (-0.3, 3.4, 0), M["bambi"], rect=(0, 0, 1, 1))
        mb.pop()
    for wv in (0.2, 0.64):
        mb.tube([(0.55, 3.5, wv), (0.55, 3.4, wv)], 0.006, M["dark"], seg=4)
    P.light(mb, "sign_bambi", (1.0, 3.15, 0.5), P.WARM, 1.8, 4.0, 0.05)
    P.light(mb, "door_hardware", (1.65, 1.5, 0.6), P.WARM, 1.4, 4.0, 0.03)
    P.gable_roof(mb, L, D, ye, "tile", gable=M["plaster_a"], pipe_u=0.9)
    done(mb, coll)

    # R2: wooden house with lattice windows
    L = 5.6
    mb = begin("bldg_R2", (3.0, 0, 9.8), (-1, 0, 0))
    g = [(0.7, 2.2, 0.12, 2.1), (2.9, 5.0, 0.95, 2.05)]
    u = upper((0.7, 2.1), (3.3, 4.7), y=3.75)
    ye = P.shell(mb, L, D, [(H1, M["wood"], g), (H2, M["wood"], u)], M["wood"], off=(5, 3), belt=M["wood_trim"], posts=M["wood_trim"])
    P.sliding_door(mb, 0.7, 2.2, 2.1, cell=0)
    P.window(mb, 2.9, 5.0, 0.95, 2.05, [1, 0], bars=True)
    P.window(mb, 0.7, 2.1, 3.75, 4.85, 2, rail=True)
    P.window(mb, 3.3, 4.7, 3.75, 4.85, 0, rail=True)
    P.pent_roof(mb, -0.08, L + 0.08, 2.97, 0.85, 0.32, "tile")
    P.lantern(mb, 2.52, 2.72, 0.5, "lantern_house", "white", hang=0.14)
    mb.box((2.36, 1.25, 0.05), (2.62, 1.95, 0.075), M["cart_wood"], tile=2.0, grain="y", bevel=0.006)
    text(mb, "하숙", M["ink"], (2.49, 1.6, 0.08), 0.5, font="myungjo", vertical=True)
    P.light(mb, "window_house", (3.95, 1.5, 0.7), P.PAPER, 1.6, 4.5, 0.03)
    P.gable_roof(mb, L, D, ye, "tile", gable=M["wood"])
    done(mb, coll)

    # R3: tin workshop
    L = 5.2
    # Its shutter is rolled up for the festival: the 射的 stall of festival.glb stands in the bay (P.SHOOTING_BAY).
    mb = begin("bldg_R3", (3.2, 0, 16.2), (-1, 0, 0))
    bay = P.SHOOTING_BAY
    bu0, bu1 = bay["z"][0] - 16.2, bay["z"][1] - 16.2
    g = [(bu0, bu1, 0.0, bay["top"]), (4.1, 4.9, 0.12, 2.0)]
    u = upper((1.0, 2.4), y=3.9, h=0.9)
    ye = P.shell(mb, L, D, [(H1, M["roofmetal"], g), (H2, M["roofmetal"], u)], M["roofmetal"], off=(1, 0), belt=M["iron"])
    P.shutter_up(mb, bu0, bu1, bay["top"])
    P.reveal(mb, M["iron"], 4.1, 4.9, 0.12, 2.0, 0.06)
    mb.box((4.1, 0.12, -0.06), (4.9, 2.0, -0.03), M["iron"], bevel=0.01)
    mb.box((4.78, 1.0, -0.03), (4.84, 1.12, 0.0), M["steel"], bevel=0.005)
    mb.box((4.0, 0.0, 0.0), (5.0, 0.13, 0.36), M["concrete"], tile=3.0, bevel=0.012)
    P.window(mb, 1.0, 2.4, 3.9, 4.8, 6, style="alu", wall_mat=M["iron"])
    P.sign_board(mb, 0.9, 3.3, 2.95, 3.35, "삼화공업사", face="sign_dim", ink="blue_ink")
    P.wall_lamp(mb, 4.5, 2.3, "door_workshop", colour=(1.0, 0.8, 0.55), intensity=2.2)
    mb.tube([(3.9, 4.35, -0.05), (3.9, 4.35, 0.32), (3.9, 4.5, 0.45), (3.9, 5.75, 0.45)], 0.11, M["steel"], seg=10)
    mb.lathe([(0.11, 0.0), (0.2, 0.06), (0.0, 0.16)], M["steel"], seg=10, origin=(3.9, 5.75, 0.45))
    for i, (du, yy, yw) in enumerate(((3.72, 0.1, 0.0), (3.74, 0.4, 0.2), (3.7, 0.7, -0.1))):
        P.crate(mb, (du, yy, 0.26), yaw=yw, bottles=i == 2, material=M["cart_wood"])
    P.gas_cylinder(mb, 5.05, 0.2)
    P.bucket(mb, (0.3, 0.1, 0.25))
    P.gable_roof(mb, L, D, ye, "metal", gable=M["roofmetal"])
    done(mb, coll)

    # R4: grey flats by the spawn
    L = 5.0
    mb = begin("bldg_R4", (3.0, 0, 21.4), (-1, 0, 0))
    g = [(0.9, 2.8, 1.0, 2.1), (3.6, 4.5, 0.12, 2.05)]
    u = upper((0.7, 2.1), (3.0, 4.4))
    ye = P.shell(mb, L, D, [(H1, M["plaster_d"], g), (H2, M["plaster_d"], u)], M["plaster_d"], off=(9, 6), belt=M["concrete"])
    P.window(mb, 0.9, 2.8, 1.0, 2.1, [3], style="alu", wall_mat=M["plaster_d"])
    P.glass_door(mb, 3.6, 4.5, 2.05)
    P.window(mb, 0.7, 2.1, 3.78, 4.88, 4, style="alu", wall_mat=M["plaster_d"], box=True)
    P.window(mb, 3.0, 4.4, 3.78, 4.88, 3, style="alu", wall_mat=M["plaster_d"])
    P.ac_unit(mb, 0.05, 0.1, pipe_to=3.2)
    P.ac_unit(mb, 2.15, 3.05, pipe_to=5.0)
    P.mailbox(mb, 3.05, 1.15)
    P.mailbox(mb, 3.05, 1.42)
    P.wall_lamp(mb, 3.3, 2.15, "door_R4", intensity=1.8)
    P.pent_roof(mb, 3.3, 4.8, 2.5, 0.7, 0.22, "metal", brackets=False)
    P.sign_board(mb, 1.1, 2.6, 2.4, 2.72, "장미빌라", face="sign_dim", ink="ink", depth=0.03)
    P.gable_roof(mb, L, D, ye, "tile", gable=M["plaster_d"], pipe_u=4.8)
    done(mb, coll)

    # the two gaps between houses, closed a couple of metres in
    mb = MB("gaps")
    for s, z0, z1 in ((-1, 15.2, 16.0), (1, 15.4, 16.2)):
        xa, xb = s * 3.0, s * 5.3
        mb.quad((min(xa, xb), 0.02, z1), (max(xa, xb), 0.02, z1), (max(xa, xb), 0.02, z0), (min(xa, xb), 0.02, z0), M["concrete"], tile=3.0)
        mb.push(frame((xb, 0, z1 if s < 0 else z0), (-s, 0, 0)))
        mb.box((-0.2, 0, -0.2), (1.0, 3.3, 0.0), M["blocks"], tile=3.2)
        mb.box((-0.2, 3.3, -0.26), (1.0, 3.42, 0.06), M["concrete"], tile=3.0, bevel=0.01)
        mb.box((-0.6, 0, -1.6), (1.4, 8.0, -1.2), M["far"])
        P.pane(mb, 0.05, 0.75, 4.2, 5.2, -1.19, 3 if s < 0 else 7)
        P.conduit(mb, [(0.12, 0.1, 0.9), (0.12, 3.0, 0.9)], 0.03, clips=False)
        P.bucket(mb, (0.45, 0.02, 0.5))
        mb.pop()
    mb.build(coll, wall_colour)


def build_pocket(coll):
    D = 6.0
    h2 = 2.45
    # PL: corner shop on the left of the cart
    L = 7.9
    mb = begin("bldg_PL", (-5.15, 0, 4.5), (1, 0, 0))
    g = [(1.0, 3.8, 0.1, 2.3), (4.6, 6.6, 1.0, 2.1)]
    u = upper((0.9, 2.3), (3.2, 4.6), (5.5, 6.9), y=3.72, h=1.05)
    ye = P.shell(mb, L, D, [(H1, M["plaster_a"], g), (h2, M["plaster_a"], u)], M["plaster_a"], off=(4, 7), belt=M["concrete"])
    P.shutter(mb, 1.0, 3.8, 2.3, posters=[(1.7, 1.4, 0.5, 2), (3.0, 1.5, 0.45, 1)])
    P.window(mb, 4.6, 6.6, 1.0, 2.1, [4, 3], style="alu", wall_mat=M["plaster_a"])
    P.window(mb, 0.9, 2.3, 3.72, 4.77, 3, style="alu", wall_mat=M["plaster_a"])
    P.window(mb, 3.2, 4.6, 3.72, 4.77, 6, style="alu", wall_mat=M["plaster_a"])
    P.window(mb, 5.5, 6.9, 3.72, 4.77, 4, style="alu", wall_mat=M["plaster_a"], box=True)
    P.sign_board(mb, 1.0, 3.8, 2.95, 3.42, "골목슈퍼", ink="red_ink")
    P.pent_roof(mb, 0.3, 7.6, 2.72, 0.8, 0.28, "tile")
    P.ac_unit(mb, 4.7, 3.3, pipe_to=5.0)
    P.light(mb, "window_shop", (5.6, 1.6, 0.7), P.WARM, 1.8, 4.5, 0.03)
    P.crate(mb, (0.45, 0.1, 0.3), material=M["cart_wood"])
    P.crate(mb, (0.47, 0.4, 0.3), material=M["cart_wood"], yaw=-0.1, bottles=True)
    P.bucket(mb, (0.95, 0.0, 0.35))
    P.broom(mb, (0.82, 0.02, 0.5), (0.86, 1.3, 0.04))
    P.solid(mb, "shop_crates", (0.15, 0, 0), (1.1, 0.8, 0.5))
    P.gable_roof(mb, L, D, ye, "tile", gable=M["plaster_a"], pipe_u=7.7)
    done(mb, coll)

    # PR: lattice-fronted house on the right
    mb = begin("bldg_PR", (5.15, 0, -3.4), (-1, 0, 0))
    g = [(1.0, 3.9, 0.95, 2.05), (4.9, 6.4, 0.12, 2.1)]
    u = upper((0.9, 2.3), (3.2, 4.6), (5.5, 6.9), y=3.7, h=1.05)
    ye = P.shell(mb, L, D, [(H1, M["wood"], g), (h2, M["wood"], u)], M["wood"], off=(6, 1), belt=M["wood_trim"], posts=M["wood_trim"])
    P.window(mb, 1.0, 3.9, 0.95, 2.05, [0, 2, 1], bars=True)
    P.sliding_door(mb, 4.9, 6.4, 2.1, cell=0)
    P.window(mb, 0.9, 2.3, 3.7, 4.75, 0, rail=True)
    P.window(mb, 3.2, 4.6, 3.7, 4.75, 1, rail=True)
    P.window(mb, 5.5, 6.9, 3.7, 4.75, 2, rail=True)
    P.pent_roof(mb, 0.05, L - 0.05, 2.97, 0.85, 0.32, "tile")
    P.lantern(mb, 4.5, 2.72, 0.5, "lantern_pocket", "white", hang=0.14)
    P.light(mb, "window_pocket", (2.45, 1.5, 0.8), P.PAPER, 2.0, 5.0, 0.03)
    P.gable_roof(mb, L, D, ye, "tile", gable=M["wood"], pipe_u=0.3)
    done(mb, coll)

    # PB: the three-storey inn behind the cart
    L, D = 10.3, 6.5
    mb = begin("bldg_PB", (-5.15, 0, -3.4), (0, 0, 1))
    g = [(1.1, 2.7, 1.05, 2.1), (7.3, 8.8, 0.12, 2.1)]
    f2 = upper((0.9, 2.5), (3.3, 4.9), (5.6, 7.2), (7.9, 9.5), y=3.85, h=1.15)
    f3 = upper((1.4, 2.9), (4.4, 5.9), (7.4, 8.9), y=6.5, h=1.0)
    ye = P.shell(mb, L, D, [(2.9, M["wood"], g), (2.6, M["plaster_a"], f2), (2.6, M["plaster_a"], f3)], M["wood"], off=(8, 2), belt=M["wood_trim"], posts=M["wood_trim"])
    P.window(mb, 1.1, 2.7, 1.05, 2.1, [0, 0], bars=True)
    P.sliding_door(mb, 7.3, 8.8, 2.1, cell=0)
    for (a, b, c, e), cell in zip(f2, (0, 1, 2, 0)):
        P.window(mb, a, b, c, e, cell, rail=True)
    for (a, b, c, e), cell in zip(f3, (0, 6, 2)):
        P.window(mb, a, b, c, e, cell)
    P.pent_roof(mb, 0.05, L - 0.05, 3.02, 0.9, 0.34, "tile")
    P.pent_roof(mb, 0.05, L - 0.05, 5.62, 0.6, 0.22, "tile", brackets=False)
    P.proj_sign(mb, 9.85, 3.55, 5.35, "여관", ink="red_ink", name="sign_inn", reach=0.6)
    P.ac_unit(mb, 9.2, 0.1, pipe_to=3.6)
    P.light(mb, "inn_windows", (5.15, 4.3, 1.7), P.PAPER, 1.7, 7.0, 0.03)
    P.gable_roof(mb, L, D, ye, "tile", gable=M["plaster_a"], pipe_u=0.3, top=M["roof_matte"])
    done(mb, coll)

    mb = MB("pocket_props")
    mb.lathe([(0.56, 0.0), (0.56, 0.3), (0.5, 0.34), (0.42, 0.34), (0.42, 0.26)], M["stone"], seg=14, origin=(-4.35, 0, -2.55), tile=3.0)
    mb.lathe([(0.42, 0.27), (0.0, 0.27)], M["soil"], seg=14, origin=(-4.35, 0, -2.55))
    P.tree(mb, (-4.35, 0.25, -2.55), seed=7)
    P.solid(mb, "tree", (-4.95, 0, -3.15), (-3.75, 2.0, -1.95))
    P.stone_lantern(mb, (4.2, 0, 3.85), "lantern_stone")
    mb.build(coll, wall_colour)


# ---------------------------------------------------------------- far end and skyline

def far_house(mb, cx, cz, w, d, h, base, yaw, rnd, lit=0.5, near=False, wall=None, ghost=False, matte=False):
    """A house seen from outside only. `ghost` takes its random draws and builds nothing: a house that
    made way for the lane or the park, whose draws the houses after it were laid out with. `matte` is
    for a roof the park looks up at: the glazed tile catches the cart's lanterns from there and glows red."""
    if ghost:
        mb = MB("unbuilt")
    mb.push(kit.yaw_frame((cx, 0, cz), yaw))
    if near:
        mb.box((-w / 2, -0.5, -d / 2), (w / 2, base + h, d / 2), wall or M["plaster_d"], skip="yY", tile=2.5, off=(cx, cz))
    else:
        mb.box((-w / 2, -0.5, -d / 2), (w / 2, base + h, d / 2), M["far"], skip="yY")
    rh = w * 0.3
    y = base + h
    ov = 0.3
    a, b = -w / 2 - ov, w / 2 + ov
    roof = M["roof_matte" if matte else "far_roof"]
    mb.quad((a, y - 0.1, d / 2 + ov), (0, y + rh, d / 2 + ov), (0, y + rh, -d / 2 - ov), (a, y - 0.1, -d / 2 - ov), roof)
    mb.quad((0, y + rh, d / 2 + ov), (b, y - 0.1, d / 2 + ov), (b, y - 0.1, -d / 2 - ov), (0, y + rh, -d / 2 - ov), roof)
    mb.poly([(-w / 2, y, d / 2), (w / 2, y, d / 2), (0, y + rh, d / 2)], M["far"])
    mb.poly([(w / 2, y, -d / 2), (-w / 2, y, -d / 2), (0, y + rh, -d / 2)], M["far"])
    for face in range(4):
        fw = w if face % 2 == 0 else d
        fd = d if face % 2 == 0 else w
        mb.push(kit.yaw_frame((0, 0, 0), face * math.pi / 2))
        n = max(1, int(fw / 1.8))
        for i in range(n):
            for row in range(max(1, int(h / 2.6))):
                if rnd.random() < lit:
                    u = -fw / 2 + (i + 0.5) * fw / n
                    yy = base + 1.0 + row * 2.6
                    mat = M["far_win"] if rnd.random() < 0.8 else M["far_win_b"]
                    if near:
                        cell = rnd.choice([0, 1, 2, 3, 3, 5])
                        if ghost:
                            continue
                        P.pane(mb, u - 0.42, u + 0.42, yy, yy + 1.0, fd / 2 + 0.012, cell)
                        for (a, b, c, e) in ((u - 0.48, u - 0.42, yy - 0.06, yy + 1.06), (u + 0.42, u + 0.48, yy - 0.06, yy + 1.06),
                                             (u - 0.48, u + 0.48, yy + 1.0, yy + 1.06), (u - 0.54, u + 0.54, yy - 0.07, yy)):
                            mb.box((a, c, fd / 2), (b, e, fd / 2 + 0.06), M["concrete"], tile=3.0, skip="z")
                        continue
                    mb.quad((u - 0.38, yy, fd / 2 + 0.02), (u + 0.38, yy, fd / 2 + 0.02), (u + 0.38, yy + 0.95, fd / 2 + 0.02), (u - 0.38, yy + 0.95, fd / 2 + 0.02), mat)
        mb.pop()
    mb.pop()


# The park's outer edge (tools/blender/park/build.py PARK): no house of the town stands on it.
PARK = (-6.6, 24.4, 35.0, 66.0)


def outside(x, z, rect):
    """How far (x, z) is outside a rect (minX, maxX, minZ, maxZ); negative inside it."""
    return max(rect[0] - x, x - rect[1], rect[2] - z, z - rect[3])


def build_far(coll):
    (x0, x1), (z0, z1), (a0, a1), park = LANE["x"], LANE["z"], LANE["passage"], LANE["park"]
    # The two houses the lane runs along and the passage runs between. They stand whole from the lane to
    # the park's edge, so nothing of the park shows from the alley, over them or between them.
    mb = MB("far_lane")
    own = random.Random(31)
    far_house(mb, (a0 - 3.9) / 2, (z1 + park) / 2, park - z1, a0 + 3.9, 5.4, 0.0, math.pi / 2, own, lit=0.7, near=True, wall=M["plaster_a"], matte=True)
    far_house(mb, a1 + 2.9, (z0 - 0.2 + park) / 2, 5.8, park - z0 + 0.2, 5.9, 0.0, 0.0, own, lit=0.6, near=True, wall=M["plaster_b"], matte=True)
    # The lane's blind west end and the gap behind the flats, closed like the gaps between the houses.
    for lo, hi in (((x0 - 0.2, 0, z0), (x0, 3.3, z1)), ((9.0, 0, z0 - 0.2), (a1, 3.3, z0))):
        mb.box(lo, hi, M["blocks"], tile=3.2)
        mb.box((lo[0] - 0.03, 3.3, lo[2] - 0.03), (hi[0] + 0.03, 3.42, hi[2] + 0.03), M["concrete"], tile=3.0, bevel=0.01)
    mb.box((8.6, 0, z0 - 1.8), (a1 + 0.4, 8.0, z0 - 1.4), M["far"])
    mb.build(coll, wall_colour)

    mb = begin("dress_lane", (a0, 0, z1), (0, 0, -1))
    P.sign_board(mb, 6.0, 9.0, 2.42, 2.96, "← 児童公園", face="sign_lit", ink="ink", font="jp")
    P.wall_lamp(mb, 7.5, 3.12, "lane", intensity=2.6, reach=7.0)
    P.ac_unit(mb, 2.2, 2.75, pipe_to=4.6)
    P.conduit(mb, [(4.9, 0.1, 0.04), (4.9, 5.2, 0.04)], 0.024)
    P.meter_box(mb, 9.9, 1.25)
    for i, (u, r, h, plant) in enumerate(((0.5, 0.13, 0.24, "bush"), (0.86, 0.1, 0.18, "blade"), (5.5, 0.12, 0.22, "bush"), (10.3, 0.14, 0.26, "blade"))):
        clutter.pot(mb, (u, 0.0, 0.17), r, h, plant=plant, seed=40 + i)
    P.bucket(mb, (5.95, 0.0, 0.2))
    mb.pop()
    mb.push(frame((a1, 0, z0), (-1, 0, 0)))
    P.wall_lamp(mb, 5.3, 2.3, "passage", intensity=2.2, reach=6.5)
    P.conduit(mb, [(3.3, 0.1, 0.04), (3.3, 5.6, 0.04)], 0.022)
    mb.pop()
    mb.push(frame((3.0, 0, z0), (0, 0, 1)))
    P.poster(mb, 2.3, 1.5, 0.5, 2, tilt=0.03)
    P.poster(mb, 2.95, 1.42, 0.46, 0, tilt=-0.04)
    P.conduit(mb, [(4.6, 0.1, 0.04), (4.6, 5.2, 0.04)], 0.024)
    mb.build(coll, wall_colour)

    # The houses that flanked the stairs this lane replaced: one still stands, past the lane's west end,
    # wall to wall with the house across the lane so that no gap between them looks through to the park.
    rnd = random.Random(12)
    mb = MB("far_flank")
    for i, (cx, cz, w, d, h, base) in enumerate(((-6.95, 29.6, 6.2, 5.2, 5.0, 1.6), (-6.8, 35.6, 6.5, 5.5, 5.2, 3.9), (6.6, 29.8, 6.0, 5.4, 5.4, 1.9), (6.9, 35.4, 6.4, 5.6, 5.0, 4.1), (-7.5, 41.5, 8, 5, 5, 4.4), (8.0, 41.8, 7, 5, 5.5, 4.6))):
        far_house(mb, cx, cz, w, d, h, base, rnd.uniform(-0.05, 0.05), rnd, lit=0.6, near=True, ghost=i > 0)
    # The neighbours along the park's west side.
    for (cx, cz, w, d, h) in ((-10.7, 39.4, 6.0, 6.2, 5.6), (-10.9, 47.6, 6.4, 5.8, 6.4), (-10.5, 55.4, 5.8, 6.0, 5.2), (-11.0, 63.2, 6.6, 6.0, 6.0)):
        far_house(mb, cx, cz, w, d, h, 0.6, own.uniform(-0.05, 0.05), own, lit=0.4, matte=True)
    mb.build(coll, wall_colour)
    mb = MB("backdrop")
    box = (-12.0, 12.0, -11.0, 46.0)
    for gx in range(-9, 10):
        for gz in range(-9, 13):
            cx = gx * 6.5 + rnd.uniform(-2.2, 2.2)
            cz = gz * 6.5 + 8 + rnd.uniform(-2.2, 2.2)
            dist = max(box[0] - cx, cx - box[1], box[2] - cz, cz - box[3])
            if dist < 1.0 or dist > 40:
                continue
            lift = rnd.uniform(-0.6, 1.2)
            w, d, h = rnd.uniform(5, 8.5), rnd.uniform(4.5, 7), rnd.uniform(4.5, 8.5)
            yaw = rnd.choice([0, math.pi / 2]) + rnd.uniform(-0.25, 0.25)
            gap = outside(cx, cz, PARK) - math.hypot(w, d) / 2
            far_house(mb, cx, cz, w, d, h, min(dist, max(gap, 0.0) + 3.0) * 0.46 + lift, yaw, rnd, lit=0.34, ghost=gap < 1.0, matte=gap < dist)
    mb.build(coll)


# ---------------------------------------------------------------- pole, wires, lights across the alley

def wire(mb, a, b, sag, r=0.011, n=10):
    a, b = Vector(a), Vector(b)
    pts = []
    for i in range(n + 1):
        t = i / n
        p = a.lerp(b, t)
        p.y -= sag * 4 * t * (1 - t)
        pts.append(p)
    mb.tube(pts, r, M["dark"], seg=4, caps=False)
    return pts


def pole(mb, x, z, base=0.0, h=8.6, arm_dir=None, name=None):
    mb.tube([(x, base, z), (x, base + h, z)], [0.15, 0.1], M["concrete"], seg=12, tile=3.0)
    for i in range(8):
        y = base + 1.8 + i * 0.45
        s = 1 if i % 2 else -1
        mb.tube([(x, y, z + s * 0.1), (x, y, z + s * 0.24)], 0.009, M["iron"], seg=4)
    mb.box((x - 0.85, base + h - 0.5, z - 0.05), (x + 0.85, base + h - 0.4, z + 0.05), M["iron"], bevel=0.008)
    mb.box((x - 0.5, base + h - 1.35, z - 0.04), (x + 0.5, base + h - 1.27, z + 0.04), M["iron"], bevel=0.008)
    tops = []
    for dx in (-0.7, 0.0, 0.7):
        mb.lathe([(0.03, 0.0), (0.06, 0.03), (0.04, 0.07), (0.065, 0.11), (0.03, 0.16)], M["sign_dim"], seg=8, origin=(x + dx, base + h - 0.4, z))
        tops.append((x + dx, base + h - 0.24, z))
    mb.lathe([(0.0, 0.0), (0.2, 0.03), (0.21, 0.62), (0.17, 0.7), (0.0, 0.72)], M["grey_paint"], seg=14, origin=(x + 0.02, base + h - 2.45, z - 0.3))
    mb.box((x - 0.06, base + h - 2.2, z - 0.14), (x + 0.06, base + h - 2.1, z), M["iron"])
    if arm_dir:
        y = base + 5.3
        ex = x + arm_dir * 1.25
        mb.tube([(x, y - 0.5, z), (x + arm_dir * 0.3, y - 0.1, z), (x + arm_dir * 0.8, y + 0.06, z), (ex, y, z)], 0.028, M["iron"], seg=7)
        mb.push(Matrix.Translation(Vector((ex, y, z))))
        mb.lathe([(0.25, -0.05), (0.24, -0.02), (0.1, 0.05), (0.0, 0.06)], M["iron"], seg=14)
        mb.lathe([(0.0, -0.115), (0.12, -0.1), (0.21, -0.055), (0.25, -0.05)], M["lamp"], seg=14)
        mb.pop()
        P.light(mb, name, (ex, y - 0.25, z), (1.0, 0.8, 0.56), 6.0, 13.0, 0.04)
        P.drip(mb, (ex + arm_dir * 0.22, y - 0.05, z))
    P.solid(mb, "pole_" + (name or "b"), (x - 0.19, base, z - 0.19), (x + 0.19, base + 3.0, z + 0.19))
    return tops, (x, base + h - 1.31, z)


def build_wires(coll):
    mb = MB("wires")
    ta, la = pole(mb, 2.42, 15.8, arm_dir=-1, name="streetlamp")
    tb, lb = pole(mb, 4.68, -2.8, h=8.9)
    tc, lc = pole(mb, -4.1, 27.9)
    for i in range(3):
        wire(mb, ta[i], tb[i], 0.55)
        wire(mb, ta[i], tc[i], 0.5)
    for dx in (-0.4, 0.4):
        wire(mb, (la[0] + dx, la[1] + 0.05, la[2]), (lb[0] + dx, lb[1] + 0.05, lb[2]), 0.8, r=0.017)
        wire(mb, (la[0] + dx, la[1] + 0.05, la[2]), (lc[0] + dx, lc[1] + 0.05, lc[2]), 0.7, r=0.017)
    for (x, y, z) in ((-2.4, 5.25, 13.4), (-2.4, 5.25, 18.9), (2.5, 5.25, 12.4), (2.6, 5.3, 19.6), (-2.4, 5.25, 8.2), (2.5, 5.25, 7.0), (-2.4, 5.25, 23.8), (2.5, 5.25, 24.0)):
        wire(mb, la, (x, y, z), 0.35, r=0.008, n=7)
    for (x, y, z) in ((4.6, 5.2, 0.5), (-1.0, 8.0, -3.0), (-4.4, 5.2, 1.5)):
        wire(mb, lb, (x, y, z), 0.3, r=0.008, n=7)
    for idx, z in enumerate((7.4, 18.3, 13.3)):
        xl = -3.1 if 10.2 < z < 15.2 else -3.0
        xr = 3.2 if 16.2 < z < 21.4 else 3.0
        pts = wire(mb, (xl, 5.02, z + 0.3), (xr, 4.98, z - 0.3), 1.05, r=0.007, n=14)
        for k in range(1, 14, 1):
            p = pts[k]
            mb.lathe([(0.02, -0.05), (0.02, -0.03), (0.012, 0.0)], M["dark"], seg=6, origin=p)
            mb.lathe([(0.0, -0.145), (0.042, -0.11), (0.042, -0.085), (0.02, -0.05)], M["bulb"], seg=8, origin=p)
        mid = pts[7]
        P.light(mb, "festoon_%d" % idx, (mid.x, mid.y - 0.2, mid.z), (1.0, 0.68, 0.36), 2.4, 6.5, 0.12)
    for (x, z, yy) in ((-4.2, 12.7, 6.9), (5.4, 18.0, 6.6), (-5.0, 23.0, 6.8), (6.0, 8.0, 6.7), (-7.0, 1.0, 6.7), (7.3, 0.2, 6.6)):
        mb.tube([(x, yy - 0.6, z), (x, yy + 1.5, z)], 0.014, M["dark"], seg=4)
        for k, wd in enumerate((0.5, 0.42, 0.34, 0.26)):
            mb.tube([(x - wd, yy + 0.9 + k * 0.14, z), (x + wd, yy + 0.9 + k * 0.14, z)], 0.008, M["dark"], seg=4)
    mb.build(coll, wall_colour)


# ---------------------------------------------------------------- Tripo props

def tripo(name, height, tris, mat_name, squash=(1, 1)):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, "src", "tripo", name, "model.glb"))
    new = [o for o in bpy.data.objects if o not in before]
    ob = next(o for o in new if o.type == "MESH")
    me = ob.data
    bpy.context.view_layer.update()
    me.transform(ob.matrix_world)
    me.transform(Matrix.Rotation(-math.pi / 2, 4, "Z"))
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    lo, hi = co.min(0), co.max(0)
    s = height / (hi[2] - lo[2])
    me.transform(Matrix.Diagonal((s * squash[0], s * squash[1], s, 1)) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
    ob.parent = None
    ob.matrix_world = Matrix.Identity(4)
    count = sum(len(p.vertices) - 2 for p in me.polygons)
    if count > tris:
        mod = ob.modifiers.new("d", "DECIMATE")
        mod.ratio = tris / count
        bpy.context.view_layer.update()
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    me.name = "prop_" + name
    mat = me.materials[0]
    mat.name = mat_name
    for node in mat.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image:
            size = 1024 if node.image.colorspace_settings.name == "sRGB" else 512
            if node.image.size[0] > size:
                node.image.scale(size, size)
                node.image.pack()
    for o in new:
        bpy.data.objects.remove(o)
    return me


def place(coll, me, name, pos, yaw=0.0, scale=1.0):
    ob = bpy.data.objects.new(name, me)
    ob.location = to_blender(pos)
    ob.rotation_euler = (0, 0, yaw)
    ob.scale = (scale, scale, scale)
    coll.objects.link(ob)
    return ob


def build_props(coll):
    bike = tripo("bicycle", 1.12, 18000, "M_metal_dark__bicycle")
    place(coll, bike, "prop_bicycle", (2.08, 0, 13.75), -math.pi / 2 + 0.06)
    P.COLS.append(("bicycle", (1.75, 0, 12.85), (2.42, 1.1, 14.65), 0.0))

    vend = tripo("vending", 1.83, 7000, "M_tile__vending", squash=(1.0, 0.74))
    mat = vend.materials[0]
    lit = mat.copy()
    lit.name = "M_emit_vending"
    nt = lit.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    colour_node = bsdf.inputs["Base Color"].links[0].from_node
    source = colour_node.image
    dim = bpy.data.images.new("vending_glow", source.size[0], source.size[1], alpha=True)
    px = np.empty(source.size[0] * source.size[1] * 4, dtype=np.float32)
    source.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    px[:, :3] *= 0.7
    dim.pixels.foreach_set(px.ravel())
    dim.pack()
    glow_node = nt.nodes.new("ShaderNodeTexImage")
    glow_node.image = dim
    nt.links.new(glow_node.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 1.0
    vend.materials.append(lit)
    co = np.empty(len(vend.vertices) * 3)
    vend.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    lo, hi = co.min(0), co.max(0)
    for poly in vend.polygons:
        c = poly.center
        fx = (c.x - lo[0]) / (hi[0] - lo[0])
        fz = (c.z - lo[2]) / (hi[2] - lo[2])
        fy = (c.y - lo[1]) / (hi[1] - lo[1])
        if 0.1 < fx < 0.8 and 0.5 < fz < 0.94 and fy < 0.2 and poly.normal.y < 0.3:
            poly.material_index = 1
    place(coll, vend, "prop_vending", (-2.69, 0.0, 11.25), math.pi / 2)
    P.COLS.append(("vending", (-3.1, 0, 10.7), (-2.28, 1.9, 11.8), 0.0))
    P.LIGHTS.append(("vending", (-2.2, 1.3, 11.25), (0.72, 0.9, 1.0), 2.4, 6.0, 0.08, 0))

    hyd = tripo("hydrangea", 0.78, 9000, "M_plant__hydrangea")
    for i, (pos, yaw, sc) in enumerate((((2.8, 0.1, 10.25), 0.4, 1.0), ((2.82, 0.1, 12.42), 2.1, 0.86), ((4.72, 0.0, 1.15), 1.0, 1.0), ((4.78, 0.0, 3.3), 3.3, 0.9), ((-2.82, 0.1, 6.95), 5.0, 0.82))):
        place(coll, hyd, "prop_hydrangea_%d" % i, pos, yaw, sc)
    P.COLS.append(("hydrangea_a", (4.4, 0, 0.8), (5.0, 0.8, 1.5), 0.0))
    P.COLS.append(("hydrangea_b", (4.45, 0, 3.0), (5.0, 0.8, 3.6), 0.0))

    scooter = tripo("scooter", 1.1, 15000, "M_tile__scooter")
    place(coll, scooter, "prop_scooter", (-2.12, 0, 13.85), math.pi / 2 - 0.1)
    P.COLS.append(("scooter", (-2.55, 0, 12.9), (-1.72, 1.1, 14.8), 0.0))

    shelf = tripo("planters", 1.02, 12000, "M_plant__planters")
    place(coll, shelf, "prop_planters_0", (-2.52, 0.0, 23.1), math.pi / 2)
    P.COLS.append(("planters_a", (-3.0, 0, 22.5), (-2.05, 1.1, 23.7), 0.0))
    place(coll, shelf, "prop_planters_1", (-4.62, 0.0, 0.3), math.pi / 2, 0.95)
    P.COLS.append(("planters_b", (-5.05, 0, -0.25), (-4.15, 1.1, 0.85), 0.0))


# ---------------------------------------------------------------- nodes and export

def build_nodes(coll):
    for i in range(8):
        x = (-1.8, -0.6, 0.6, 1.8)[i % 4]
        z = 20.3 if i < 4 else 22.3
        empty(coll, "spawn_%d" % i, (x + (0.3 if i >= 4 else 0), 0, z), yaw=math.pi)
    walls = [
        ("wall_left", (-2.95, 0, 4.5), (-2.6, 3.4, 26.4)),
        ("wall_right", (2.6, 0, 4.5), (2.95, 3.4, P.SHOOTING_BAY["z"][0])),
        ("wall_right_far", (2.6, 0, P.SHOOTING_BAY["z"][1]), (2.95, 3.4, 26.4)),
        ("lane_west", (LANE["x"][0] - 0.35, 0, LANE["z"][0]), (LANE["x"][0], 3.4, LANE["z"][1])),
        ("lane_north", (LANE["x"][0] - 0.35, 0, LANE["z"][1]), (LANE["passage"][0], 3.4, LANE["z"][1] + 0.35)),
        ("lane_south", (2.6, 0, LANE["z"][0] - 0.35), (LANE["x"][1], 3.4, LANE["z"][0])),
        ("lane_east", (LANE["x"][1], 0, LANE["z"][0] - 0.35), (LANE["x"][1] + 0.35, 3.4, LANE["park"])),
        ("passage_west", (LANE["passage"][0] - 0.35, 0, LANE["z"][1]), (LANE["passage"][0], 3.4, LANE["park"])),
        ("pocket_left", (-5.35, 0, -3.55), (-5.0, 3.4, 4.85)),
        ("pocket_right", (5.0, 0, -3.55), (5.35, 3.4, 4.85)),
        ("pocket_back", (-5.35, 0, -3.55), (5.35, 3.4, -3.2)),
        ("mouth_left", (-5.35, 0, 4.5), (-2.6, 3.4, 4.85)),
        ("mouth_right", (2.6, 0, 4.5), (5.35, 3.4, 4.85)),
    ]
    for name, lo, hi in walls:
        collider(coll, name, lo, hi)
    for name, lo, hi, yaw in P.COLS:
        collider(coll, name, lo, hi, yaw)
    seen = {}
    for (name, pos, colour, intensity, reach, flicker, shadow) in P.LIGHTS:
        seen[name] = seen.get(name, 0) + 1
        label = name if seen[name] == 1 else "%s_%d" % (name, seen[name])
        empty(coll, "light_" + label, pos, extras={"color": [float(c) for c in colour], "intensity": float(intensity), "range": float(reach), "flicker": float(flicker), "shadow": int(shadow)})
    for i, pos in enumerate(sorted(P.DRIPS, key=lambda p: -p[2])):
        empty(coll, "drip_%03d" % i, pos, size=0.05)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    coll = bpy.context.scene.collection
    tex.bake_all(fresh="--fresh" in ARGS)
    make_materials()
    build_ground(coll)
    build_alley(coll)
    build_pocket(coll)
    build_far(coll)
    build_wires(coll)
    build_props(coll)
    clutter.build(coll, wall_colour)
    for (x, z, power) in ((0.0, 0.9, 5.0), (-2.2, 2.3, 1.8), (2.2, 2.3, 1.8), (0.0, -1.0, 2.0)):
        P.GLOWS.append(((x, 1.9, z), (1.0, 0.66, 0.34), power, 7.0))
    BAKE.extend((pos, colour, intensity, reach) for (_, pos, colour, intensity, reach, _, _) in P.LIGHTS)
    BAKE.extend(P.GLOWS)
    made = kit.flush()
    build_nodes(coll)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format="GLB", export_image_format="WEBP", export_image_quality=84,
        export_extras=True, export_yup=True, export_apply=False, export_vertex_color="ACTIVE",
        export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
        export_cameras=False, export_lights=False, export_tangents=False,
    )
    with open(os.path.join(ROOT, "shared", "contract.json")) as fh:
        known = list(json.load(fh)["materials"]["names"].keys())
    kit.contract_names(OUT, known)
    doc = kit.pack_glb(OUT)
    grains = sum(1 for o in made if "grain" in o)
    tris = 0
    for node in doc["nodes"]:
        if "mesh" in node:
            for prim in doc["meshes"][node["mesh"]]["primitives"]:
                tris += doc["accessors"][prim["indices"]]["count"] // 3
    prims = sum(len(m["primitives"]) for m in doc["meshes"])
    print("ALLEY %s  %.2f MB  %d tris  %d primitives  %d nodes  %d materials  %d textures  %d lights  %d drips  %d colliders  %d grain-tagged wood meshes  %d baked glows" % (
        OUT, os.path.getsize(OUT) / 1e6, tris, prims, len(doc["nodes"]), len(doc["materials"]), len(doc.get("images", [])),
        len(P.LIGHTS), len(P.DRIPS), len(P.COLS) + 8, grains, len(BAKE)), flush=True)


main()
