"""Facade elements and street furniture. Every function draws into the builder's current
frame: +U to the viewer's right, +Y up, +W out of the wall toward the viewer."""
import math

from mathutils import Vector

from kit import frame, text, tip
from tex import window_rect

M = {}
DRIPS = []
LIGHTS = []
GLOWS = []
COLS = []
# 射的: for the festival the tin workshop (bldg_R3 of alley/build.py) has its shutter rolled up, and the
# cork-gun stall of festival.glb stands in the bay behind it. alley/build.py opens the facade, the kerb
# and the right wall's collider for it; festival/build.py fills it and writes world.festival.shooting.
# World metres: the facade's x, the back of the bay, its z extent and the top of the opening.
SHOOTING_BAY = {"front": 3.2, "back": 7.0, "z": (16.75, 19.6), "top": 2.6}
TILE = {"ground": 4.0, "plaster": 2.5, "wood": 2.0, "concrete": 3.0, "blocks": 3.2, "roof": 2.0,
        "walltile": 0.8, "metal": 2.6, "paint": 1.0}

WARM = (1.0, 0.62, 0.3)
PAPER = (1.0, 0.7, 0.38)
RED = (1.0, 0.26, 0.1)
TV = (0.4, 0.56, 1.0)


def world(mb, p):
    v = mb.m @ Vector(p)
    return (v.x, v.y, v.z)


def drip(mb, p):
    DRIPS.append(world(mb, p))


def light(mb, name, p, colour=WARM, intensity=2.0, reach=5.0, flicker=0.0, shadow=0):
    LIGHTS.append((name, world(mb, p), colour, intensity, reach, flicker, shadow))


def glow(mb, p, colour=PAPER, intensity=1.0, reach=4.0):
    """Light that only the vertex-colour bake sees: lit panes, signs, the cart."""
    GLOWS.append((world(mb, p), colour, intensity, reach))


def solid(mb, name, lo, hi):
    a, b = world(mb, lo), world(mb, hi)
    COLS.append((name, tuple(min(a[i], b[i]) for i in range(3)), tuple(max(a[i], b[i]) for i in range(3)), 0.0))


FACE_ROWS = {"sign_lit": 0, "box_lit": 0, "box_cool": 1, "sign_pink": 2}


def face_quad(mb, p0, p1, p2, p3, face):
    """A sign face. Lit faces share one emissive atlas, picked by row."""
    row = FACE_ROWS.get(face)
    if row is None:
        mb.quad(p0, p1, p2, p3, M[face])
    else:
        mb.quad(p0, p1, p2, p3, M["sign_face"], rect=(0.02, row / 3 + 0.012, 0.98, (row + 1) / 3 - 0.012))


def tile_of(material):
    name = material.name
    for key, word in (("ground", "asphalt"), ("blocks", "blocks"), ("concrete", "concrete"), ("walltile", "tile__wall"),
                      ("roof", "M_tile"), ("metal", "metal_roof"), ("wood", "wood"), ("plaster", "plaster"),
                      ("paint", "metal_dark")):
        if word in name:
            return TILE[key]
    return 1.0


def wall(mb, u0, u1, y0, y1, material, openings=(), w=0.0, cell=0.5, off=(0, 0), grain=False):
    t = tile_of(material)
    cur = u0

    def piece(a, b, c, d):
        if b - a > 1e-4 and d - c > 1e-4:
            mb.grid((a, c, w), (b - a, 0, 0), (0, d - c, 0), material, cell=cell, tile=t, off=off, grain=grain)

    for (a, b, c, d) in sorted(openings):
        piece(cur, a, y0, y1)
        piece(a, b, y0, c)
        piece(a, b, d, y1)
        cur = b
    piece(cur, u1, y0, y1)


def reveal(mb, material, u0, u1, y0, y1, d):
    t = tile_of(material)
    mb.quad((u0, y0, 0), (u0, y0, -d), (u0, y1, -d), (u0, y1, 0), material, tile=t)
    mb.quad((u1, y0, -d), (u1, y0, 0), (u1, y1, 0), (u1, y1, -d), material, tile=t)
    mb.quad((u0, y0, 0), (u1, y0, 0), (u1, y0, -d), (u0, y0, -d), material, tile=t)
    mb.quad((u0, y1, -d), (u1, y1, -d), (u1, y1, 0), (u0, y1, 0), material, tile=t)


def pane(mb, u0, u1, y0, y1, w, cell, flip=False):
    a, b, c, d = window_rect(cell)
    if flip:
        a, c = c, a
    mb.quad((u0, y0, w), (u1, y0, w), (u1, y1, w), (u0, y1, w), M["win"], rect=(a, b, c, d))
    if cell != 6:
        glow(mb, ((u0 + u1) / 2, (y0 + y1) / 2, w + 0.45), TV if cell == 7 else PAPER, 0.55 * (u1 - u0) * (y1 - y0) + 0.25, 3.6)


def casing(mb, u0, u1, y0, y1, material, width=0.07, depth=0.035, w0=0.0, grain=True):
    t = tile_of(material)
    mb.box((u0 - width, y0 - width, w0), (u0, y1 + width, w0 + depth), material, tile=t, grain="y", bevel=0.006)
    mb.box((u1, y0 - width, w0), (u1 + width, y1 + width, w0 + depth), material, tile=t, grain="y", bevel=0.006)
    mb.box((u0, y1, w0), (u1, y1 + width, w0 + depth), material, tile=t, grain="x", bevel=0.006)
    mb.box((u0, y0 - width, w0), (u1, y0, w0 + depth), material, tile=t, grain="x", bevel=0.006)


def window(mb, u0, u1, y0, y1, cells, style="shoji", wall_mat=None, bars=False, rail=False, box=False, hood=False):
    """cells: one atlas index or a list laid side by side."""
    cells = cells if isinstance(cells, (list, tuple)) else [cells]
    d = 0.11
    reveal(mb, wall_mat or M["wood_trim"], u0, u1, y0, y1, d)
    step = (u1 - u0) / len(cells)
    for i, c in enumerate(cells):
        pane(mb, u0 + i * step, u0 + (i + 1) * step, y0, y1, -d, c, flip=i % 2 == 1)
    if style == "shoji":
        casing(mb, u0, u1, y0, y1, M["wood_trim"])
        mb.box((u0 - 0.1, y0 - 0.11, 0), (u1 + 0.1, y0 - 0.07, 0.09), M["wood_trim"], tile=2.0, grain="x", bevel=0.008)
        for i in range(1, len(cells)):
            mb.box((u0 + i * step - 0.03, y0, -d), (u0 + i * step + 0.03, y1, -d + 0.05), M["wood_trim"], tile=2.0, grain="y")
    else:
        f = 0.035
        for (a, b, c, e) in ((u0, u0 + f, y0, y1), (u1 - f, u1, y0, y1), (u0, u1, y0, y0 + f), (u0, u1, y1 - f, y1)):
            mb.box((a, c, -d), (b, e, -d + 0.06), M["steel"], bevel=0.004)
        mb.quad((u0, y0, -d + 0.035), (u1, y0, -d + 0.035), (u1, y1, -d + 0.035), (u0, y1, -d + 0.035), M["glass"])
        mb.box((u0 - 0.04, y0 - 0.05, -0.02), (u1 + 0.04, y0, 0.07), M["concrete"], tile=3.0, bevel=0.008)
    if bars:
        n = max(2, round((u1 - u0) / 0.095))
        for i in range(n + 1):
            u = u0 + (u1 - u0) * i / n
            mb.box((u - 0.014, y0, 0.012), (u + 0.014, y1, 0.04), M["wood_trim"], tile=2.0, grain="y")
        for y in (y0 + (y1 - y0) * 0.33, y0 + (y1 - y0) * 0.66):
            mb.box((u0, y - 0.02, 0.0), (u1, y + 0.02, 0.014), M["wood_trim"], tile=2.0, grain="x")
    if rail:
        mb.box((u0 - 0.12, y0 - 0.1, 0.0), (u1 + 0.12, y0 - 0.05, 0.34), M["wood_trim"], tile=2.0, grain="x", bevel=0.006)
        mb.box((u0 - 0.12, y0 + 0.5, 0.3), (u1 + 0.12, y0 + 0.56, 0.35), M["wood_trim"], tile=2.0, grain="x", bevel=0.006)
        n = max(3, round((u1 - u0 + 0.24) / 0.14))
        for i in range(n + 1):
            u = u0 - 0.12 + (u1 - u0 + 0.24) * i / n
            mb.box((u - 0.014, y0 - 0.05, 0.31), (u + 0.014, y0 + 0.5, 0.34), M["wood_trim"], tile=2.0, grain="y")
    if box:
        mb.box((u0, y0 - 0.3, 0.02), (u1, y0 - 0.06, 0.24), M["iron"], bevel=0.008)
        for i in range(5):
            u = u0 + (u1 - u0) * (i + 0.5) / 5
            mb.lathe([(0.0, 0.0), (0.09, 0.02), (0.11, 0.1), (0.07, 0.18), (0.0, 0.2)], M["leaf"], seg=7, origin=(u, y0 - 0.08, 0.13))
    if hood:
        pent_roof(mb, u0 - 0.2, u1 + 0.2, y1 + 0.42, 0.45, 0.2, "metal", brackets=False)


def sliding_door(mb, u0, u1, h, cell=0, y0=0.12):
    d = 0.14
    reveal(mb, M["wood_trim"], u0, u1, y0, h, d)
    pane(mb, u0, u1, y0, h, -d, cell)
    casing(mb, u0, u1, y0, h, M["wood_trim"], width=0.1, depth=0.05)
    mid = (u0 + u1) / 2
    for k, (a, b) in enumerate(((u0, mid + 0.03), (mid - 0.03, u1))):
        w0 = -0.1 + k * 0.035
        s = 0.055
        wd = M["wood_mid"]
        mb.box((a, y0, w0), (a + s, h, w0 + 0.03), wd, tile=2.0, grain="y", bevel=0.004)
        mb.box((b - s, y0, w0), (b, h, w0 + 0.03), wd, tile=2.0, grain="y", bevel=0.004)
        for (c, e) in ((y0, y0 + 0.09), (y0 + 0.62, y0 + 0.7), (h - 0.07, h)):
            mb.box((a + s, c, w0), (b - s, e, w0 + 0.03), wd, tile=2.0, grain="x")
        mb.box((a + s, y0 + 0.09, w0 + 0.006), (b - s, y0 + 0.62, w0 + 0.02), wd, tile=2.0, grain="y")
        n = max(3, round((b - a - 2 * s) / 0.085))
        for i in range(1, n):
            u = a + s + (b - a - 2 * s) * i / n
            mb.box((u - 0.011, y0 + 0.7, w0 + 0.004), (u + 0.011, h - 0.07, w0 + 0.026), wd, tile=2.0, grain="y")
    mb.box((u0 - 0.15, 0.0, 0.0), (u1 + 0.15, y0 + 0.02, 0.42), M["stone"], tile=3.0, bevel=0.015)


def glass_door(mb, u0, u1, h, cell=5, y0=0.12):
    d = 0.1
    reveal(mb, M["steel"], u0, u1, y0, h, d)
    pane(mb, u0, u1, y0 + 0.25, h, -d, cell)
    f = 0.045
    for (a, b, c, e) in ((u0, u0 + f, y0, h), (u1 - f, u1, y0, h), (u0, u1, y0, y0 + 0.25), (u0, u1, h - f, h)):
        mb.box((a, c, -d), (b, e, -d + 0.05), M["steel"], bevel=0.004)
    mb.quad((u0, y0 + 0.25, -d + 0.03), (u1, y0 + 0.25, -d + 0.03), (u1, h, -d + 0.03), (u0, h, -d + 0.03), M["glass"])
    mb.tube([(u1 - 0.12, y0 + 0.85, -d + 0.05), (u1 - 0.12, y0 + 0.85, -d + 0.1), (u1 - 0.12, y0 + 1.2, -d + 0.1), (u1 - 0.12, y0 + 1.2, -d + 0.05)], 0.012, M["steel"], seg=6)
    mb.box((u0 - 0.1, 0.0, 0.0), (u1 + 0.1, y0 + 0.01, 0.36), M["concrete"], tile=3.0, bevel=0.012)


def shutter(mb, u0, u1, h, y0=0.1, posters=()):
    d = 0.08
    reveal(mb, M["concrete"], u0, u1, y0, h, d)
    mb.grid((u0, y0, -d), (u1 - u0, 0, 0), (0, h - y0, 0), M["shutter"], cell=0.6, tile=1.6, grain=True)
    mb.box((u0 - 0.06, h - 0.02, -0.03), (u1 + 0.06, h + 0.3, 0.15), M["box"], tile=1.0, bevel=0.012)
    for a in (u0, u1 - 0.05):
        mb.box((a, y0, -d), (a + 0.05, h, 0.02), M["steel"], bevel=0.004)
    mb.box((u0 + 0.05, y0, -d), (u1 - 0.05, y0 + 0.07, -d + 0.035), M["steel"], bevel=0.006)
    mid = (u0 + u1) / 2
    mb.box((mid - 0.06, y0 + 0.08, -d), (mid + 0.06, y0 + 0.16, -d + 0.03), M["iron"], bevel=0.006)
    for (pu, py, size, idx) in posters:
        poster(mb, pu, py, size, idx, w=-d + 0.014)


def shutter_up(mb, u0, u1, h):
    """A shutter rolled up into its box over an opening the street walks into: the box, the guide
    rails down the jambs and the bottom slat showing under the box."""
    mb.box((u0 - 0.06, h - 0.02, -0.03), (u1 + 0.06, h + 0.3, 0.15), M["box"], tile=1.0, bevel=0.012)
    for a in (u0, u1 - 0.05):
        mb.box((a, 0.0, -0.06), (a + 0.05, h, 0.02), M["steel"], bevel=0.004)
    mb.box((u0 + 0.05, h - 0.08, -0.05), (u1 - 0.05, h - 0.02, -0.015), M["shutter"], tile=1.6, bevel=0.006)
    mid = (u0 + u1) / 2
    mb.box((mid - 0.06, h - 0.13, -0.05), (mid + 0.06, h - 0.08, -0.02), M["iron"], bevel=0.006)


def poster(mb, u, y, size, idx, w=0.006, tilt=0.0):
    col, row = idx % 2, 1 - idx // 2
    r = (col / 2 + 0.01, row / 2 + 0.01, col / 2 + 0.49, row / 2 + 0.49)
    wd, ht = size * 0.75, size
    c, s = math.cos(tilt), math.sin(tilt)
    pts = [(u + (a * c - b * s), y + (a * s + b * c), w) for (a, b) in ((-wd / 2, -ht / 2), (wd / 2, -ht / 2), (wd / 2, ht / 2), (-wd / 2, ht / 2))]
    mb.quad(*pts, M["poster"], rect=r)


def pent_roof(mb, u0, u1, y, proj, drop, kind="tile", brackets=True, drips=True):
    top = M["tile_roof"] if kind == "tile" else M["roofmetal"]
    t = 2.0 if kind == "tile" else 1.6
    L = u1 - u0
    mb.grid((u0, y - drop, proj), (L, 0, 0), (0, drop, -proj), top, cell=0.8, tile=t, par=True)
    mb.quad((u0, y - 0.05, 0), (u1, y - 0.05, 0), (u1, y - drop - 0.05, proj), (u0, y - drop - 0.05, proj), M["wood_trim"], tile=2.0)
    mb.box((u0, y - drop - 0.09, proj - 0.03), (u1, y - drop + 0.0, proj + 0.005), M["wood_trim"], tile=2.0, grain="x", bevel=0.006)
    for a in (u0, u1):
        mb.poly([(a, y - 0.05, 0), (a, y - drop - 0.05, proj), (a, y - drop, proj), (a, y, 0)][:: (1 if a == u1 else -1)], M["wood_trim"], tile=2.0)
    if kind == "tile":
        n = max(2, round(L / 0.25))
        for i in range(n):
            u = u0 + (i + 0.5) * L / n
            mb.cyl((u, y - drop + 0.012, proj + 0.012), (u, y - drop + 0.03, proj - 0.07), 0.048, top, seg=6)
    if brackets:
        n = max(2, round(L / 1.3) + 1)
        for i in range(n):
            u = u0 + 0.12 + (L - 0.24) * i / (n - 1)
            mb.tube([(u, y - 0.12, 0.0), (u, y - drop - 0.1, proj - 0.06)], 0.03, M["wood_trim"], seg=4)
            mb.tube([(u, y - 0.72, 0.0), (u, y - drop * 0.75 - 0.12, proj * 0.72)], 0.025, M["wood_trim"], seg=4)
    if drips:
        n = max(2, round(L / 0.8))
        for i in range(n):
            drip(mb, (u0 + (i + 0.5) * L / n, y - drop - 0.09, proj))


def gable_roof(mb, L, D, ye, kind="tile", ov=0.55, slope=0.42, gable=None, gutter=True, pipe_u=None, side=0.3, top=None):
    top = top or (M["tile_roof"] if kind == "tile" else M["roofmetal"])
    t = 2.0 if kind == "tile" else 1.6
    run = D / 2 + ov
    yr = ye + run * slope
    mb.grid((-side, ye, ov), (L + 2 * side, 0, 0), (0, yr - ye, -run), top, cell=1.2, tile=t, par=True)
    mb.grid((L + side, ye, -D - ov), (-(L + 2 * side), 0, 0), (0, yr - ye, run), top, cell=1.2, tile=t, par=True)
    mb.quad((-side, ye - 0.07, ov), (-side, ye - 0.07, 0), (L + side, ye - 0.07, 0), (L + side, ye - 0.07, ov), M["wood_trim"], tile=2.0)
    mb.box((-side, ye - 0.14, ov - 0.03), (L + side, ye + 0.0, ov + 0.004), M["wood_trim"], tile=2.0, grain="x", bevel=0.006)
    n = max(3, round(L / 0.5))
    for i in range(n + 1):
        u = L * i / n
        mb.box((u - 0.027, ye - 0.16, 0.0), (u + 0.027, ye - 0.07, ov - 0.04), M["wood_trim"], tile=2.0, grain="z")
    g = gable or M["wood"]
    tg = tile_of(g)
    mb.poly([(0, ye, -D), (0, ye, 0), (0, yr - ov * slope, -D / 2)], g, tile=tg)
    mb.poly([(L, ye, 0), (L, ye, -D), (L, yr - ov * slope, -D / 2)], g, tile=tg)
    for a, s in ((-side, -1), (L + side, 1)):
        mb.poly([(a, ye - 0.1, ov), (a, ye, ov), (a, yr, -D / 2), (a, yr - 0.1, -D / 2)][::s], M["wood_trim"], tile=2.0)
        mb.poly([(a, yr - 0.1, -D / 2), (a, yr, -D / 2), (a, ye, -D - ov), (a, ye - 0.1, -D - ov)][::s], M["wood_trim"], tile=2.0)
    mb.cyl((-side - 0.02, yr + 0.03, -D / 2), (L + side + 0.02, yr + 0.03, -D / 2), 0.1, top if kind == "tile" else M["iron"], seg=6)
    if kind == "tile":
        n = max(2, round((L + 2 * side) / 0.25))
        for i in range(n):
            u = -side + (i + 0.5) * (L + 2 * side) / n
            mb.cyl((u, ye + 0.012, ov + 0.014), (u, ye + 0.012 + 0.07 * slope, ov - 0.07), 0.05, top, seg=6)
    if gutter:
        gy, gw = ye - 0.1, ov + 0.06
        mb.cyl((-side, gy, gw), (L + side, gy, gw), 0.055, M["iron"], seg=6)
        pu = L - 0.25 if pipe_u is None else pipe_u
        mb.tube([(pu, gy, gw), (pu, gy - 0.25, gw), (pu, gy - 0.6, 0.09), (pu, 0.5, 0.09), (pu, 0.2, 0.16), (pu, 0.14, 0.3)], 0.038, M["iron"], seg=6)
        for y in (1.2, 2.6, 4.0):
            if y < gy - 0.7:
                mb.box((pu - 0.06, y, 0.0), (pu + 0.06, y + 0.035, 0.14), M["iron"])
        drip(mb, (pu, 0.14, 0.3))
        n = max(2, round(L / 1.1))
        for i in range(n):
            drip(mb, (L * (i + 0.5) / n, gy - 0.06, gw))
    return yr


def shell(mb, L, D, floors, side_mat, off=(0, 0), belt=None, posts=None, back=True):
    """floors: list of (height, wall material, openings). Returns the eave height."""
    y = 0.0
    for (h, mat, openings) in floors:
        wall(mb, 0, L, y, y + h, mat, openings, off=off)
        y += h
    ts = tile_of(side_mat)
    mb.grid((0, 0, -D), (0, 0, D), (0, y, 0), side_mat, cell=1.3, tile=ts, off=off)
    mb.grid((L, 0, 0), (0, 0, -D), (0, y, 0), side_mat, cell=1.3, tile=ts, off=off)
    if back:
        mb.grid((L, 0, -D), (-L, 0, 0), (0, y, 0), side_mat, cell=1.6, tile=ts, off=off)
    yy = 0.0
    for (h, mat, openings) in floors[:-1]:
        yy += h
        if belt:
            mb.box((-0.03, yy - 0.08, 0.0), (L + 0.03, yy + 0.08, 0.045), belt, tile=tile_of(belt), grain="x", bevel=0.008)
    if posts:
        n = max(2, round(L / 1.9) + 1)
        for i in range(n):
            u = L * i / (n - 1)
            mb.box((u - 0.07, 0, 0.0), (u + 0.07, y, 0.05), posts, tile=2.0, grain="y", bevel=0.008)
    return y


def ac_unit(mb, u, y, w=0.02, pipe_to=None, name="ac"):
    wd, ht, dp = 0.78, 0.56, 0.3
    if y > 0.3:
        for a in (u + 0.1, u + wd - 0.1):
            mb.box((a - 0.02, y - 0.04, 0), (a + 0.02, y, w + dp), M["iron"])
            mb.tube([(a, y - 0.35, 0.0), (a, y - 0.04, w + dp - 0.03)], 0.014, M["iron"], seg=4)
    else:
        for a in (u + 0.08, u + wd - 0.2):
            mb.box((a, y, w), (a + 0.12, y + 0.06, w + dp), M["concrete"], tile=3.0)
        y += 0.06
    mb.box((u, y, w), (u + wd, y + ht, w + dp), M["box"], tile=1.0, bevel=0.018)
    cx, cy = u + wd * 0.38, y + ht * 0.5
    mb.push(tip((cx, cy, w + dp)))
    mb.lathe([(0.215, 0.0), (0.2, 0.004), (0.0, 0.004)], M["dark"], seg=20)
    mb.lathe([(0.24, 0.0), (0.22, 0.016), (0.2, 0.0)], M["box"], seg=20)
    mb.lathe([(0.05, 0.004), (0.05, 0.02), (0.0, 0.022)], M["box"], seg=10)
    mb.pop()
    mb.push(frame((cx, cy, w + dp), (0, 0, 1)))
    for i in range(8):
        a = i * math.pi / 8
        mb.tube([(math.cos(a) * 0.2, math.sin(a) * 0.2, 0.016), (-math.cos(a) * 0.2, -math.sin(a) * 0.2, 0.016)], 0.005, M["box"], seg=4, caps=False)
    mb.pop()
    for i in range(7):
        yy = y + 0.08 + i * 0.06
        mb.box((u + wd * 0.74, yy, w + dp - 0.004), (u + wd - 0.04, yy + 0.025, w + dp + 0.004), M["dark"])
    if pipe_to:
        px = u + wd - 0.03
        mb.tube([(px, y + ht * 0.6, w + dp * 0.5), (px + 0.12, y + ht * 0.6, w + 0.05), (px + 0.12, pipe_to, 0.05), (px + 0.12, pipe_to + 0.02, -0.02)], 0.028, M["box"], seg=6)
    drip(mb, (u + wd * 0.5, y - 0.02, w + dp * 0.6))
    if y < 0.3 and (mb.m @ Vector((u, 0, w + dp))).x ** 2 < 2.6 ** 2:
        solid(mb, name, (u, 0, 0), (u + wd, 0.7, w + dp))


def conduit(mb, pts, r=0.022, material=None, clips=True):
    material = material or M["iron"]
    mb.tube(pts, r, material, seg=6)
    if clips:
        for a, b in zip(pts[:-1], pts[1:]):
            mid = (Vector(a) + Vector(b)) / 2
            mb.box((mid.x - r * 1.8, mid.y - 0.02, 0.0), (mid.x + r * 1.8, mid.y + 0.02, mid.z + r * 1.2), M["steel"])


def meter_box(mb, u, y, kind="electric"):
    if kind == "electric":
        mb.box((u, y, 0), (u + 0.3, y + 0.42, 0.13), M["box"], tile=1.0, bevel=0.012)
        mb.push(tip((u + 0.15, y + 0.27, 0.13)))
        mb.lathe([(0.09, 0.0), (0.07, 0.028), (0.0, 0.03)], M["glass_solid"], seg=14)
        mb.pop()
        mb.box((u + 0.05, y + 0.04, 0.13), (u + 0.25, y + 0.12, 0.136), M["dark"])
        conduit(mb, [(u + 0.15, y, 0.05), (u + 0.15, y - 0.7, 0.05)], 0.018, clips=False)
        conduit(mb, [(u + 0.15, y + 0.42, 0.05), (u + 0.15, y + 1.6, 0.05)], 0.018, clips=False)
    else:
        mb.box((u, y, 0.03), (u + 0.26, y + 0.3, 0.2), M["box"], tile=1.0, bevel=0.03)
        mb.box((u + 0.05, y + 0.17, 0.2), (u + 0.21, y + 0.25, 0.206), M["dark"])
        mb.tube([(u + 0.06, y + 0.3, 0.1), (u + 0.06, y + 0.42, 0.1), (u - 0.2, y + 0.42, 0.06), (u - 0.2, y + 1.5, 0.06)], 0.018, M["yellow"], seg=6)
        mb.tube([(u + 0.2, y + 0.3, 0.1), (u + 0.2, y + 0.42, 0.1), (u + 0.45, y + 0.42, 0.06), (u + 0.45, 0.15, 0.06)], 0.018, M["yellow"], seg=6)


def wall_lamp(mb, u, y, name, colour=WARM, intensity=2.2, reach=5.5, flicker=0.1, arm=0.28):
    mb.box((u - 0.06, y - 0.06, 0), (u + 0.06, y + 0.06, 0.03), M["iron"], bevel=0.006)
    mb.tube([(u, y, 0.02), (u, y + 0.14, 0.1), (u, y + 0.16, arm)], 0.014, M["iron"], seg=6)
    mb.lathe([(0.0, 0.0), (0.035, -0.01), (0.16, -0.07), (0.165, -0.085), (0.0, -0.06)], M["iron"], seg=14, origin=(u, y + 0.16, arm))
    mb.lathe([(0.168, -0.085), (0.163, -0.068), (0.036, -0.007), (0.0, 0.003)], M["iron"], seg=14, origin=(u, y + 0.16, arm))
    mb.lathe([(0.0, -0.16), (0.04, -0.15), (0.055, -0.11), (0.03, -0.065)], M["bulb"], seg=10, origin=(u, y + 0.16, arm))
    light(mb, name, (u, y + 0.02, arm + 0.02), colour, intensity, reach, flicker)
    drip(mb, (u, y + 0.075, arm + 0.16))


def lantern(mb, u, y, w, name, kind="red", size=1.0, glow=2.4, hang=0.25):
    """Paper chochin hanging with its top at y."""
    r, h = 0.17 * size, 0.42 * size
    mat = M["lantern"] if kind == "red" else M["lantern_w"]
    prof = []
    for i in range(11):
        t = i / 10
        prof.append((r * (0.5 + 0.5 * math.sin(math.pi * t) ** 0.7) * (1 + 0.035 * (i % 2)), -h * t))
    mb.lathe(prof[::-1], mat, seg=16, origin=(u, y - hang, w))
    mb.lathe([(r * 0.5, -0.02), (r * 0.56, 0.0), (r * 0.52, 0.03), (0.0, 0.03)], M["dark"], seg=12, origin=(u, y - hang, w))
    mb.lathe([(0.0, -0.035), (r * 0.52, -0.035), (r * 0.56, 0.0), (r * 0.5, 0.02)], M["dark"], seg=12, origin=(u, y - hang - h, w))
    mb.tube([(u, y, w), (u, y - hang + 0.03, w)], 0.006, M["dark"], seg=4)
    light(mb, name, (u, y - hang - h * 0.5, w + 0.02), RED if kind == "red" else PAPER, glow, 5.0, 0.3)
    drip(mb, (u, y - hang - h - 0.035, w))


def bracket_arm(mb, u, y, reach, material=None):
    material = material or M["iron"]
    mb.tube([(u, y, 0.0), (u, y, reach)], 0.016, material, seg=6)
    mb.tube([(u, y - 0.3, 0.0), (u, y - 0.02, reach * 0.7)], 0.011, material, seg=4)


def sign_board(mb, u0, u1, y0, y1, body, face="sign_lit", ink="ink", font="bold", w=0.02, depth=0.09, frame_mat=None):
    mb.box((u0, y0, w), (u1, y1, w + depth), frame_mat or M["iron"], bevel=0.01, skip="Z")
    face_quad(mb, (u0 + 0.03, y0 + 0.03, w + depth), (u1 - 0.03, y0 + 0.03, w + depth), (u1 - 0.03, y1 - 0.03, w + depth), (u0 + 0.03, y1 - 0.03, w + depth), face)
    for a in (u0 + 0.12, u1 - 0.12):
        drip(mb, (a, y0, w + depth))
    for a, b, c, d in ((u0, u0 + 0.03, y0, y1), (u1 - 0.03, u1, y0, y1), (u0, u1, y0, y0 + 0.03), (u0, u1, y1 - 0.03, y1)):
        mb.quad((a, c, w + depth), (b, c, w + depth), (b, d, w + depth), (a, d, w + depth), frame_mat or M["iron"])
    text(mb, body, M[ink], ((u0 + u1) / 2, (y0 + y1) / 2, w + depth + 0.004), (y1 - y0) * 0.6, font=font, maxw=(u1 - u0) * 0.84)


def proj_sign(mb, u, y0, y1, body, face="sign_lit", ink="ink", reach=0.62, font="bold", name=None, colour=PAPER):
    """A vertical sign standing out from the wall, lettered on both faces."""
    th = 0.11
    mb.box((u - th / 2, y0, 0.1), (u + th / 2, y1, 0.1 + reach), M["iron"], bevel=0.01, skip="xX")
    for a in (y0 + 0.2, y1 - 0.2):
        mb.tube([(u, a, 0.0), (u, a, 0.12)], 0.015, M["iron"], seg=6)
    cw = 0.1 + reach / 2
    for s in (-1, 1):
        mb.push(frame((u + s * th / 2, 0, cw), (s, 0, 0)))
        hw = reach / 2
        face_quad(mb, (-hw, y0, 0), (hw, y0, 0), (hw, y1, 0), (-hw, y1, 0), face)
        text(mb, body, M[ink], (0, (y0 + y1) / 2, 0.004), (y1 - y0) * 0.86, font=font, vertical=True, maxw=reach * 0.72)
        mb.pop()
    drip(mb, (u, y0, 0.1 + reach - 0.02))
    if name:
        light(mb, name, (u, (y0 + y1) / 2, 0.1 + reach + 0.15), colour, 1.6, 4.5, 0.05)


def mailbox(mb, u, y):
    mb.box((u, y, 0.0), (u + 0.3, y + 0.22, 0.13), M["red_paint"], bevel=0.014)
    mb.box((u + 0.04, y + 0.15, 0.13), (u + 0.26, y + 0.17, 0.135), M["dark"])


def gas_cylinder(mb, u, w, h=1.1, r=0.16):
    mb.lathe([(0.0, 0.0), (r * 0.9, 0.0), (r, 0.04), (r, h * 0.78), (r * 0.8, h * 0.9), (r * 0.3, h * 0.95), (r * 0.3, h), (0.0, h)], M["grey_paint"], seg=14, origin=(u, 0.1, w))
    mb.lathe([(r * 0.62, h * 0.93), (r * 0.7, h * 0.93), (r * 0.7, h * 1.06), (r * 0.62, h * 1.06)], M["grey_paint"], seg=12, origin=(u, 0.1, w))
    mb.tube([(u, h + 0.1, w), (u, h + 0.2, w), (u, h + 0.3, 0.05), (u, h + 0.9, 0.05)], 0.012, M["yellow"], seg=5)


def crate(mb, o, size=(0.52, 0.3, 0.36), material=None, yaw=0.0, bottles=False):
    material = material or M["cart_wood"]
    mb.push(frame(o, (math.sin(yaw), 0, math.cos(yaw))))
    a, h, b = size[0] / 2, size[1], size[2] / 2
    t = 0.018
    for sx in (-1, 1):
        for sz in (-1, 1):
            mb.box((sx * a - (t if sx > 0 else 0), 0, sz * b - (t if sz > 0 else 0)), (sx * a + (t if sx < 0 else 0), h, sz * b + (t if sz < 0 else 0)), material, tile=2.0, grain="y")
    for y0 in (0.02, h * 0.42, h - 0.09):
        mb.box((-a, y0, b - t), (a, y0 + 0.07, b), material, tile=2.0, grain="x", bevel=0.004)
        mb.box((-a, y0, -b), (a, y0 + 0.07, -b + t), material, tile=2.0, grain="x", bevel=0.004)
        mb.box((-a, y0, -b), (-a + t, y0 + 0.07, b), material, tile=2.0, grain="z", bevel=0.004)
        mb.box((a - t, y0, -b), (a, y0 + 0.07, b), material, tile=2.0, grain="z", bevel=0.004)
    mb.box((-a + t, 0.0, -b + t), (a - t, 0.02, b - t), material, tile=2.0, grain="x")
    if bottles:
        for i in range(4):
            for j in range(3):
                x, z = -a + 0.075 + i * (2 * a - 0.15) / 3, -b + 0.07 + j * (2 * b - 0.14) / 2
                mb.lathe([(0.0, 0.02), (0.033, 0.02), (0.033, 0.2), (0.013, 0.27), (0.013, 0.31), (0.0, 0.31)], M["bottle"], seg=7, origin=(x, 0, z))
    mb.pop()


def bucket(mb, o, material=None):
    mb.lathe([(0.0, 0.0), (0.11, 0.0), (0.145, 0.27), (0.15, 0.27), (0.135, 0.26), (0.105, 0.012), (0.0, 0.012)], material or M["steel"], seg=14, origin=o)


def broom(mb, a, b):
    a, b = Vector(a), Vector(b)
    mb.tube([a, b], 0.013, M["cart_wood"], seg=6)
    d = (a - b).normalized()
    mb.tube([a, a - d * 0.02, a + d * 0.28], [0.02, 0.05, 0.085], M["straw"], seg=8)


def umbrella_stand(mb, o):
    x, y, z = o
    for yy in (y + 0.05, y + 0.45):
        mb.tube([(x - 0.16, yy, z - 0.12), (x + 0.16, yy, z - 0.12), (x + 0.16, yy, z + 0.12), (x - 0.16, yy, z + 0.12), (x - 0.16, yy, z - 0.12)], 0.009, M["iron"], seg=4, caps=False)
    for sx in (-0.16, 0.16):
        for sz in (-0.12, 0.12):
            mb.tube([(x + sx, y, z + sz), (x + sx, y + 0.45, z + sz)], 0.009, M["iron"], seg=4)
    for i, (dx, dz, col) in enumerate(((-0.08, 0.02, "umb_a"), (0.05, -0.03, "umb_b"), (0.1, 0.06, "umb_c"))):
        base = Vector((x + dx, y + 0.02, z + dz))
        topp = base + Vector((dx * 0.5, 0.82, dz * 0.4))
        mb.tube([base, base + (topp - base) * 0.08, base + (topp - base) * 0.75, topp], [0.004, 0.028, 0.02, 0.006], M[col], seg=8)
        mb.tube([topp, topp + Vector((0, 0.08, 0)), topp + Vector((0.04, 0.12, 0)), topp + Vector((0.07, 0.08, 0))], 0.008, M["dark"], seg=5)


def stone_lantern(mb, o, name):
    x, y, z = o
    st = M["stone"]
    mb.box((x - 0.26, y, z - 0.26), (x + 0.26, y + 0.12, z + 0.26), st, tile=3.0, bevel=0.03)
    mb.lathe([(0.11, 0.12), (0.095, 0.2), (0.095, 0.62), (0.13, 0.7)], st, seg=10, origin=o, tile=3.0)
    mb.box((x - 0.22, y + 0.7, z - 0.22), (x + 0.22, y + 0.8, z + 0.22), st, tile=3.0, bevel=0.025)
    for sx in (-1, 1):
        for sz in (-1, 1):
            mb.box((x + sx * 0.17 - 0.03, y + 0.8, z + sz * 0.17 - 0.03), (x + sx * 0.17 + 0.03, y + 1.08, z + sz * 0.17 + 0.03), st, tile=3.0, bevel=0.006)
    mb.box((x - 0.13, y + 0.82, z - 0.13), (x + 0.13, y + 1.06, z + 0.13), M["paper_glow"])
    mb.push(frame((x, y + 1.08, z), (0, 0, 1)))
    for k in range(4):
        mb.push(frame((0, 0, 0), (math.sin(k * math.pi / 2), 0, math.cos(k * math.pi / 2))))
        mb.poly([(-0.34, 0.0, 0.34), (0.34, 0.0, 0.34), (0.1, 0.2, 0.1), (-0.1, 0.2, 0.1)], st, tile=3.0)
        mb.poly([(0.34, -0.05, 0.34), (-0.34, -0.05, 0.34), (-0.34, 0.0, 0.34), (0.34, 0.0, 0.34)], st, tile=3.0)
        mb.pop()
    mb.quad((-0.34, -0.05, -0.34), (0.34, -0.05, -0.34), (0.34, -0.05, 0.34), (-0.34, -0.05, 0.34), st, tile=3.0)
    mb.pop()
    mb.lathe([(0.1, 1.28), (0.05, 1.33), (0.08, 1.4), (0.0, 1.5)], st, seg=8, origin=o, tile=3.0)
    light(mb, name, (x, y + 0.95, z), PAPER, 2.2, 5.0, 0.35)
    solid(mb, name, (x - 0.3, 0, z - 0.3), (x + 0.3, 1.4, z + 0.3))


def tree(mb, o, seed=3, height=5.2):
    import random
    rnd = random.Random(seed)

    def branch(p, d, length, r, depth):
        pts, radii = [p], [r]
        n = 4
        for i in range(n):
            d = (d + Vector((rnd.uniform(-0.22, 0.22), rnd.uniform(-0.05, 0.2), rnd.uniform(-0.22, 0.22)))).normalized()
            p = p + d * (length / n)
            pts.append(p)
            radii.append(r * (1 - 0.32 * (i + 1) / n))
        mb.tube(pts, radii, M["bark"], seg=8 if depth < 2 else 5, caps=depth > 3, tile=1.0)
        if depth >= 5 or r < 0.012:
            return
        kids = 2 if depth > 0 else 3
        for k in range(kids):
            t = rnd.uniform(0.55, 1.0) if k else 1.0
            idx = min(n, max(1, round(t * n)))
            side = Vector((rnd.uniform(-1, 1), rnd.uniform(0.15, 0.9), rnd.uniform(-1, 1))).normalized()
            nd = (d * 0.55 + side * 0.75).normalized()
            branch(pts[idx], nd, length * rnd.uniform(0.6, 0.78), radii[idx] * rnd.uniform(0.55, 0.72), depth + 1)

    base = Vector(o)
    mb.lathe([(0.3, 0.0), (0.2, 0.08), (0.165, 0.3)], M["bark"], seg=10, origin=o)
    branch(base + Vector((0, 0.25, 0)), Vector((0.08, 1, 0.05)).normalized(), height * 0.42, 0.16, 0)
