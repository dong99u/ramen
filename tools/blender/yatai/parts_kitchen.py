"""The working kitchen behind the counter and everything set out on the counter."""
import math
import random

import numpy as np

import meshkit as mk
from meshkit import beam, board, grid, lathe, quad, tube
from parts_frame import AX, B, BRASS, IRON, SIGN, STEEL, TOWEL, WC, WD, bolt, peg, strap, strip, tile

PORC, GLASS, FOOD, FLAME = "M_porcelain_bowl", "M_glass", "M_food_toppings", "M_emit_flame"
PI = math.pi
PZ = -1.22
# Where the boxes, cups and trays on the counter stand. The owner rests 0.1 m behind owner_idle
# (OWNER_REST_BACK in src/actors/owner.js) and his resting and wiping fingertips reach z 0.31, so
# nothing starts before 0.34. Nothing stands further out either: from the next stool a box on the
# bowl line (bowlZ) hides the neighbour's bowl.
COUNTER_PROP_Z = 0.40
TV_BLACK, TV_GLASS = "M_porcelain_tv_black", "M_emit_screen"
# Middle of the TV's front face at the shelf top. The back left corner stops 8 mm off the wall, and
# the shelf front (z -1.21) clears the tongs standing in the prep pans below it.
TV_AT = (1.55, 1.03, -1.202)
TV_TURN = -0.14
TV_SCREEN = (0.44, 0.33)


def xf(p, rot, pts):
    p = np.array(p, float)
    return [p + rot @ np.array(q, float) for q in pts]


def bench(k):
    f = k.mesh("cart_frame")
    S, C = k.S["dark"], k.S["cart"]
    rng = random.Random(101)
    for a, b in ((-2.45, -1.76), (-0.20, 2.45)):
        for j in range(4):
            z0 = -1.57 + j * 0.157
            B(f, (a, 0.828, z0 + 0.002), (b, 0.86, z0 + 0.155), WC, C, bevel=0.004, rng=rng)
        B(f, (a, 0.775, -0.99), (b, 0.83, -0.965), WD, S, bevel=0.004)
        B(f, (a, 0.31, -0.99), (b, 0.36, -0.965), WD, S, bevel=0.004)
        n = max(1, round((b - a) / 0.66))
        w = (b - a) / n
        for i in range(n + 1):
            x = a + i * w
            B(f, (x - 0.025, 0.31, -1.0), (x + 0.025, 0.83, -0.95), WD, S, bevel=0.004, axis=1)
        for i in range(n):
            x0 = a + i * w + 0.035
            pw = (w - 0.07) / 4
            for j in range(4):
                board(f, (x0 + (j + 0.5) * pw, 0.568, -0.972 + rng.uniform(-0.002, 0.002)), (pw - 0.003, 0.40, 0.014), WC, C, bevel=0.003, axis=1, rng=rng)
            for y in (0.43, 0.70):
                B(f, (x0 + 0.01, y - 0.025, -0.964), (x0 + 4 * pw - 0.01, y + 0.025, -0.952), WD, S, bevel=0.003)
            lathe(f, [(0.006, 0.0), (0.006, 0.012), (0.014, 0.016), (0.014, 0.024), (0.0, 0.028)], BRASS, tile(k, "brass", "all"), segs=10,
                  c=(x0 + 4 * pw - 0.05, 0.57, -0.95), rot=AX["+z"])


def flame_ring(k, m, c, r):
    lathe(m, [(r - 0.03, 0.0), (r, 0.03)], FLAME, tile(k, "food", "flame"), segs=20, c=c, urep=3.0)
    lathe(m, [(r - 0.015, 0.03), (r + 0.012, 0.0)], FLAME, tile(k, "food", "flame"), segs=20, c=c, urep=3.0)


def grate(k, m, c, r):
    it = tile(k, "iron", "all")
    lathe(m, [(r - 0.012, 0.0), (r + 0.012, 0.0), (r + 0.012, 0.018), (r - 0.012, 0.018), (r - 0.012, 0.0)], IRON, it, segs=24, c=c)
    for i in range(6):
        a = 2 * PI * i / 6
        d = np.array((math.cos(a), 0, math.sin(a)))
        beam(m, np.array(c) + d * 0.05 + np.array((0, 0.02, 0)), np.array(c) + d * (r + 0.01) + np.array((0, 0.02, 0)), 0.014, 0.022, IRON, k.S["iron"], bevel=0.003, cls="all")


def pot(k, m, c, r, h, liquid=None, liquid_tile="broth", segs=32, wall=0.007):
    rect = strip(k, "steel", "pot")
    prof = [(0, 0), (r - 0.014, 0), (r, 0.014), (r, h - 0.012), (r + 0.008, h - 0.006), (r + 0.008, h), (r - wall, h)]
    prof.append((r - wall, liquid if liquid is not None else 0.02))
    if liquid is None:
        prof.append((0, 0.02))
    lathe(m, prof, STEEL, rect, segs=segs, c=c, urep=2.0)
    if liquid is not None:
        lathe(m, [(r - wall, liquid), (0.0, liquid)], FOOD, tile(k, "food", liquid_tile), segs=segs, c=c, vmode="len")
    plate = strip(k, "steel", "plate")
    for sx in (-1, 1):
        yh = h * 0.74
        pts = [(sx * (r - 0.004), yh + 0.05, 0.0), (sx * (r + 0.03), yh + 0.046, 0.0), (sx * (r + 0.05), yh + 0.02, 0.0), (sx * (r + 0.05), yh - 0.02, 0.0), (sx * (r + 0.03), yh - 0.046, 0.0), (sx * (r - 0.004), yh - 0.05, 0.0)]
        tube(m, xf(c, np.eye(3), pts), 0.007, STEEL, plate, segs=6, ulen=0.3)
        for dy in (0.05, -0.05):
            lathe(m, [(0.012, 0.0), (0.012, 0.004), (0.006, 0.007), (0, 0.007)], STEEL, plate, segs=8, c=(c[0] + sx * r, c[1] + yh + dy, c[2]), rot=AX["+x" if sx > 0 else "-x"])


def ladle(k, m, p, rot, length=0.32):
    plate = strip(k, "steel", "plate")
    lathe(m, [(0, -0.042), (0.03, -0.034), (0.044, -0.014), (0.047, 0.0), (0.043, 0.0), (0.040, -0.013), (0.027, -0.03), (0, -0.037)], STEEL, plate, segs=16, c=p, rot=rot)
    pts = [(0.044, -0.002, 0), (0.052, 0.03, 0), (0.054, length, 0), (0.05, length + 0.03, 0), (0.035, length + 0.045, 0), (0.018, length + 0.03, 0)]
    tube(m, xf(p, rot, pts), 0.0045, STEEL, plate, segs=6, ulen=0.3)


def tebo(k, m, p, rot):
    mesh = tile(k, "steel", "mesh")
    plate = strip(k, "steel", "plate")
    lathe(m, [(0, -0.145), (0.03, -0.135), (0.056, -0.06), (0.063, 0.0), (0.058, 0.0), (0.051, -0.06), (0.027, -0.128), (0, -0.137)], STEEL, mesh, segs=16, c=p, rot=rot, urep=3.0)
    ring = [(0.063 * math.cos(a), 0.0, 0.063 * math.sin(a)) for a in [2 * PI * j / 16 for j in range(16)]]
    tube(m, xf(p, rot, ring), 0.004, STEEL, plate, segs=6, ulen=0.3, closed=True)
    tube(m, xf(p, rot, [(0.06, 0.0, 0), (0.10, 0.018, 0), (0.22, 0.05, 0)]), 0.004, STEEL, plate, segs=6, ulen=0.3)
    tube(m, xf(p, rot, [(0.20, 0.045, 0), (0.25, 0.058, 0), (0.345, 0.082, 0)]), [0.010, 0.0125, 0.011], WD, strip(k, "dark", "thin"), segs=8, ulen=0.3)
    tube(m, xf(p, rot, [(-0.062, 0.0, 0), (-0.085, 0.004, 0), (-0.09, -0.02, 0)]), 0.0035, STEEL, plate, segs=5, ulen=0.3)


def skimmer(k, m, p, rot):
    mesh = tile(k, "steel", "mesh")
    plate = strip(k, "steel", "plate")
    lathe(m, [(0, -0.004), (0.04, -0.003), (0.062, 0.0), (0.06, 0.004), (0.04, 0.003), (0, 0.003)], STEEL, mesh, segs=16, c=p, rot=rot @ AX["+z"], urep=3.0)
    ring = [(0.062 * math.cos(a), 0.062 * math.sin(a), 0.0) for a in [2 * PI * j / 16 for j in range(16)]]
    tube(m, xf(p, rot, ring), 0.0035, STEEL, plate, segs=5, ulen=0.3, closed=True)
    tube(m, xf(p, rot, [(0, 0.06, 0), (0, 0.10, 0.005), (0, 0.34, 0.005), (0, 0.37, 0.0), (0, 0.385, -0.015), (0, 0.37, -0.03)]), 0.004, STEEL, plate, segs=6, ulen=0.3)


def s_hook(k, m, p):
    x, y, z = p
    pts = [(x, y + 0.012, z - 0.012), (x, y + 0.03, z), (x, y + 0.02, z + 0.014), (x, y - 0.02, z + 0.014), (x, y - 0.034, z + 0.004), (x, y - 0.026, z - 0.008)]
    tube(m, pts, 0.003, IRON, tile(k, "iron", "all"), segs=5, ulen=0.2)


def wood_disc(m, c, r, th, rot, mat, sheet, rng, segs=28):
    """A round lid cut from boards whose grain runs along local x."""
    part = m.route((1, 0, 0))
    lathe(part, [(r - 0.005, 0.0), (r, 0.005), (r, th - 0.005), (r - 0.005, th)], mat, mk.pick_strip(sheet, 0.03, "thin", rng), segs=segs, c=c, rot=rot, urep=3.0)
    u0, v0, u1, v1 = mk.pick_strip(sheet, 0.3, "wide", rng)
    dens = ((v1 - v0) * sheet["h"] / (2 * r)) / sheet["w"]
    uo = rng.random()
    for yy, flip in ((th, False), (0.0, True)):
        ring, uv = [], []
        for j in range(segs):
            a = 2 * PI * j / segs
            p = np.array(((r - 0.005) * math.cos(a), yy, (r - 0.005) * math.sin(a)))
            ring.append(np.array(c) + rot @ p)
            uv.append((uo + p[0] * dens, v0 + (p[2] / (2 * r) + 0.5) * (v1 - v0)))
        if not flip:
            ring.reverse()
            uv.reverse()
        part.add(ring, [tuple(range(segs))], [uv], mat)


def stove(k):
    m = k.mesh("kitchen")
    it = k.S["iron"]
    plate = strip(k, "steel", "plate")
    x0, x1, z0, z1 = -1.72, -0.24, -1.53, -0.92
    B(m, (x0, 0.34, z0), (x1, 0.78, z1), IRON, it, bevel=0.008, cls="all")
    board(m, ((x0 + x1) / 2, 0.79, (z0 + z1) / 2), (x1 - x0 + 0.03, 0.022, z1 - z0 + 0.03), STEEL, k.S["steel"], bevel=0.006, segs=2, cls="plate")
    for x in (x0 + 0.05, x1 - 0.05):
        for z in (z0 + 0.05, z1 - 0.05):
            B(m, (x - 0.02, 0.305, z - 0.02), (x + 0.02, 0.34, z + 0.02), IRON, it, bevel=0.003, cls="all")
    for i, x in enumerate((-1.32, -0.64)):
        lathe(m, [(0.045, 0.0), (0.045, 0.03), (0.028, 0.034), (0.008, 0.034), (0.008, 0.062)], BRASS, tile(k, "brass", "all"), segs=14, c=(x, 0.66, z1), rot=AX["+z"])
        B(m, (x - 0.004, 0.66 - 0.004, z1 + 0.06), (x + 0.004, 0.66 + 0.03, z1 + 0.068), BRASS, k.S["brass"], bevel=0.001, cls="all")
        for j in range(7):
            B(m, (x - 0.21 + j * 0.06, 0.42, z1 - 0.001), (x - 0.17 + j * 0.06, 0.435, z1 + 0.004), IRON, it, bevel=0.001, cls="all")
        c = (x, 0.80, PZ)
        grate(k, m, c, 0.15)
        flame_ring(k, m, (x, 0.802, PZ), 0.115)
        lathe(m, [(0.17, 0.801), (0.0, 0.801)], IRON, tile(k, "iron", "all"), segs=20, c=(x, 0, PZ))
    pot(k, m, (-1.32, 0.838, PZ), 0.215, 0.42, liquid=0.352)
    pot(k, m, (-0.64, 0.838, PZ), 0.225, 0.30, liquid=0.232, liquid_tile="water")
    mk.empty(k.col, "pot_steam_0", (-1.32, 0.838 + 0.352, PZ), size=0.05)
    mk.empty(k.col, "pot_steam_1", (-0.64, 0.838 + 0.232, PZ), size=0.05)
    k.light("light_stove", (-0.98, 0.86, -1.02), (1.0, 0.42, 0.12), 1.4, 2.2, flicker=0.6)
    ladle(k, m, (-1.25, 1.19, PZ + 0.05), mk.yaw(-0.9) @ mk.roll(-0.62), length=0.36)
    for i, a in enumerate((0.55, 1.35, 2.25, 3.6)):
        px, pz = -0.64 + 0.135 * math.cos(a), PZ + 0.135 * math.sin(a)
        tebo(k, m, (px, 1.118, pz), mk.yaw(-a) @ mk.roll(0.10))
    panel = tile(k, "steel", "panel")
    board(m, (-0.98, 1.115, -1.566), (1.52, 0.63, 0.006), STEEL, k.S["steel"], bevel=0.002, cls="panel", ucover=1.0)
    for x in (-1.70, -1.2, -0.76, -0.26):
        for y in (0.84, 1.39):
            bolt(k, m, (x, y, -1.563), "+z", r=0.006, out=0.004)
    bar_y, bar_z = 1.41, -1.515
    tube(m, [(-1.73, bar_y, bar_z), (-0.25, bar_y, bar_z)], 0.007, IRON, tile(k, "iron", "all"), segs=8, ulen=0.3)
    for x in (-1.71, -1.12, -0.27):
        tube(m, [(x, bar_y, bar_z), (x, bar_y + 0.012, bar_z - 0.03), (x, bar_y + 0.02, -1.636)], 0.006, IRON, tile(k, "iron", "all"), segs=6, ulen=0.3)
        bolt(k, m, (x, bar_y + 0.02, -1.636), "+z", r=0.012, out=0.004)
    for x in (-1.43, -1.21, -0.74, -0.50):
        ladle(k, m, (x, bar_y - 0.345, bar_z + 0.036), mk.yaw(PI / 2), length=0.32)
    skimmer(k, m, (-1.63, bar_y - 0.37, bar_z + 0.015), np.eye(3))
    tebo(k, m, (-0.985, 1.045, -1.42), mk.yaw(PI / 2) @ mk.roll(PI / 2 - 0.23))
    lid_rot = mk.pitch(1.25)
    lid_c = np.array((-1.93, 1.085, -1.605))
    rng = random.Random(151)
    wood_disc(m, lid_c, 0.215, 0.02, lid_rot, WC, k.S["cart"], rng)
    for sx in (-1, 1):
        board(m, lid_c + lid_rot @ np.array((sx * 0.105, 0.031, 0.0)), (0.036, 0.022, 0.38), WD, k.S["dark"], bevel=0.004, rot=lid_rot, axis=2, rng=rng)
    board(m, lid_c + lid_rot @ np.array((0.0, 0.054, 0.0)), (0.30, 0.024, 0.034), WD, k.S["dark"], bevel=0.006, segs=2, rot=lid_rot, axis=0, rng=rng)


def kettle(k):
    m = k.mesh("kitchen")
    br = tile(k, "brass", "all")
    c = (0.18, 0.86, -1.27)
    it = tile(k, "iron", "all")
    lathe(m, [(0, 0.012), (0.085, 0.012), (0.10, 0.03), (0.118, 0.105), (0.106, 0.112), (0.098, 0.105), (0.088, 0.05), (0, 0.05)], IRON, it, segs=20, c=c)
    lathe(m, [(0.09, 0.078), (0.0, 0.078)], FLAME, tile(k, "food", "coal"), segs=16, c=c)
    for i in range(3):
        a = 2 * PI * i / 3 + 0.4
        B(m, (c[0] + 0.085 * math.cos(a) - 0.014, c[1], c[2] + 0.085 * math.sin(a) - 0.014), (c[0] + 0.085 * math.cos(a) + 0.014, c[1] + 0.016, c[2] + 0.085 * math.sin(a) + 0.014), IRON, k.S["iron"], bevel=0.003, cls="all")
        d = np.array((math.cos(a + 1.0), 0, math.sin(a + 1.0)))
        beam(m, np.array(c) + d * 0.03 + np.array((0, 0.114, 0)), np.array(c) + d * 0.115 + np.array((0, 0.114, 0)), 0.012, 0.012, IRON, k.S["iron"], bevel=0.002, cls="all")
    kb = (c[0], c[1] + 0.121, c[2])
    lathe(m, [(0, 0), (0.072, 0), (0.098, 0.018), (0.110, 0.06), (0.102, 0.105), (0.072, 0.132), (0.048, 0.138)], BRASS, br, segs=24, c=kb, urep=2.0)
    lathe(m, [(0.05, 0.136), (0.047, 0.146), (0.022, 0.154), (0.012, 0.156), (0.012, 0.168), (0.019, 0.176), (0.013, 0.185), (0, 0.186)], BRASS, br, segs=16, c=kb, urep=1.0)
    rot = mk.yaw(-0.75)
    spout = [(0.092, 0.05, 0), (0.135, 0.07, 0), (0.168, 0.105, 0), (0.185, 0.14, 0), (0.198, 0.158, 0)]
    tube(m, xf(kb, rot, spout), [0.022, 0.018, 0.014, 0.011, 0.010], BRASS, br, segs=10, ulen=0.3, caps=True)
    handle = [(0.085 * math.cos(a), 0.118 + 0.125 * math.sin(a), 0) for a in [PI * j / 12 for j in range(13)]]
    tube(m, xf(kb, rot, handle), 0.0055, BRASS, br, segs=6, ulen=0.3)
    wrap = [(0.085 * math.cos(a), 0.118 + 0.125 * math.sin(a), 0) for a in [PI * (0.3 + 0.4 * j / 6) for j in range(7)]]
    tube(m, xf(kb, rot, wrap), 0.0095, TOWEL, tile(k, "cloth", "wicker"), segs=8, ulen=0.08, caps=True)
    tip = xf(kb, rot, [(0.205, 0.168, 0)])[0]
    mk.empty(k.col, "kettle_steam", tuple(tip), size=0.04)


def knife(k, m, p, rot):
    plate = strip(k, "steel", "plate")
    pts = xf(p, rot, [(0, 0, -0.022), (0.19, 0, -0.022), (0.205, 0, -0.012), (0.19, 0, 0.012), (0, 0, 0.022)])
    up = rot @ np.array((0, 0.0012, 0))
    top = [q + up for q in pts]
    bot = [q - up for q in pts]
    uv = [(0.1 + q[0], 0.3 + q[2] * 2) for q in [(0, 0, -0.022), (0.19, 0, -0.022), (0.205, 0, -0.012), (0.19, 0, 0.012), (0, 0, 0.022)]]
    uv = [(plate[0] + a * 0.5, plate[1] + (plate[3] - plate[1]) * (0.5 + b)) for a, b in [(q[0], q[2] * 8) for q in [(0, 0, -0.022), (0.19, 0, -0.022), (0.205, 0, -0.012), (0.19, 0, 0.012), (0, 0, 0.022)]]]
    m.add(top + bot, [(4, 3, 2, 1, 0), (5, 6, 7, 8, 9)] + [(i, (i + 1) % 5, 5 + (i + 1) % 5, 5 + i) for i in range(5)], [uv[::-1], uv] + [[uv[i], uv[(i + 1) % 5], uv[(i + 1) % 5], uv[i]] for i in range(5)], STEEL)
    board(m, np.array(p) + rot @ np.array((-0.06, 0.0, 0.004)), (0.115, 0.018, 0.026), WD, k.S["dark"], bevel=0.005, segs=2, rot=rot)
    board(m, np.array(p) + rot @ np.array((0.002, 0.0, 0.002)), (0.012, 0.02, 0.03), BRASS, k.S["brass"], bevel=0.003, rot=rot, cls="all")


def food_mound(k, m, lo, hi, name, rng, lift=0.012, n=6):
    rect = tile(k, "food", name)
    pts, uvs = [], []
    for i in range(n + 1):
        rp, ru = [], []
        for j in range(n + 1):
            s, t = i / n, j / n
            edge = min(s, 1 - s, t, 1 - t)
            y = lo[1] + lift * (1 - (1 - min(edge * 3, 1)) ** 2) + (rng.uniform(-0.004, 0.004) if edge > 0 else -0.002)
            rp.append((lo[0] + (hi[0] - lo[0]) * s, y, lo[2] + (hi[2] - lo[2]) * t))
            ru.append((rect[0] + (rect[2] - rect[0]) * s, rect[1] + (rect[3] - rect[1]) * t))
        pts.append(rp)
        uvs.append(ru)
    grid(m, pts, uvs, FOOD, flip=True)


def pan(k, m, lo, hi, name, rng):
    S = k.S["steel"]
    t = 0.003
    x0, y0, z0 = lo
    x1, y1, z1 = hi
    B(m, (x0, y0, z0), (x1, y0 + t, z1), STEEL, S, bevel=0.001, cls="plate")
    for a, b in (((x0, y0, z0), (x0 + t, y1, z1)), ((x1 - t, y0, z0), (x1, y1, z1)), ((x0, y0, z0), (x1, y1, z0 + t)), ((x0, y0, z1 - t), (x1, y1, z1))):
        B(m, a, b, STEEL, S, bevel=0.001, cls="plate")
    for a, b in (((x0 - 0.008, y1 - 0.002, z0 - 0.008), (x0 + t, y1 + 0.002, z1 + 0.008)), ((x1 - t, y1 - 0.002, z0 - 0.008), (x1 + 0.008, y1 + 0.002, z1 + 0.008)),
                 ((x0, y1 - 0.002, z0 - 0.008), (x1, y1 + 0.002, z0 + t)), ((x0, y1 - 0.002, z1 - t), (x1, y1 + 0.002, z1 + 0.008))):
        B(m, a, b, STEEL, S, bevel=0.001, cls="plate")
    food_mound(k, m, (x0 + t, y1 - 0.022, z0 + t), (x1 - t, y1, z1 - t), name, rng)


def prep(k):
    m = k.mesh("kitchen")
    rng = random.Random(202)
    rot = mk.yaw(0.07)
    board(m, (0.82, 0.875, -1.22), (0.50, 0.03, 0.29), WC, k.S["cart"], bevel=0.005, segs=2, rot=rot, rng=rng)
    k.chashu_at = ((0.76, 0.89, -1.24), 0.25)
    knife(k, m, (0.86, 0.892, -1.115), mk.yaw(0.2))
    B(m, (1.19, 0.86, -1.375), (2.05, 0.90, -1.355), WD, k.S["dark"], bevel=0.003)
    B(m, (1.19, 0.86, -1.085), (2.05, 0.90, -1.065), WD, k.S["dark"], bevel=0.003)
    for x in (1.19, 2.03):
        B(m, (x, 0.86, -1.355), (x + 0.02, 0.90, -1.085), WD, k.S["dark"], bevel=0.003)
    names = ["scallion", "menma", "egg", "corn", "kimchi"]
    for i, name in enumerate(names):
        x0 = 1.215 + i * 0.163
        pan(k, m, (x0, 0.862, -1.35), (x0 + 0.155, 0.972, -1.09), name, rng)
    plate = strip(k, "steel", "plate")
    tube(m, [(1.30, 0.965, -1.20), (1.33, 1.03, -1.13), (1.345, 1.085, -1.07)], 0.004, STEEL, plate, segs=6, ulen=0.3)
    tube(m, [(1.80, 0.965, -1.22), (1.77, 1.04, -1.14), (1.755, 1.09, -1.08)], 0.004, STEEL, plate, segs=6, ulen=0.3)
    crock = strip(k, "dark", "narrow", 1)
    for cx, cz, r, h in ((-2.28, -1.36, 0.105, 0.20), (-2.03, -1.40, 0.085, 0.16)):
        lathe(m, [(0, 0), (r * 0.72, 0), (r, 0.03), (r * 1.04, h * 0.6), (r * 0.86, h), (r * 0.78, h), (r * 0.80, h - 0.012)], PORC, (0.0, 0.0, 1.0, 0.36), segs=20, c=(cx, 0.86, cz), urep=1.0)
        lathe(m, [(r * 0.90, h - 0.002), (r * 0.92, h + 0.016), (r * 0.5, h + 0.02), (0, h + 0.02)], WD, crock, segs=16, c=(cx, 0.86, cz))
        lathe(m, [(0.014, h + 0.02), (0.018, h + 0.04), (0, h + 0.044)], WD, crock, segs=8, c=(cx, 0.86, cz))
    bowl_stack(k, m, (-2.22, 0.86, -1.10), 6, rng)
    bowl_stack(k, m, (-1.95, 0.86, -1.12), 4, rng)
    bowl_stack(k, m, (2.26, 0.86, -1.30), 7, rng)
    bowl_stack(k, m, (2.27, 0.86, -1.06), 5, rng)
    towel(k, m, (0.30, 0.86, -1.02), mk.yaw(0.3), rng)


BOWL_OUT = [(0.0, 0.006), (0.036, 0.006), (0.040, 0.0), (0.050, 0.0), (0.054, 0.012), (0.085, 0.045), (0.104, 0.078), (0.111, 0.092), (0.108, 0.0945)]
BOWL_OUT_VT = [0.55, 0.57, 0.58, 0.60, 0.62, 0.74, 0.88, 0.97, 0.995]
BOWL_IN = [(0.108, 0.0945), (0.100, 0.080), (0.080, 0.048), (0.048, 0.022), (0.0, 0.018)]
BOWL_IN_VT = [0.50, 0.47, 0.42, 0.34, 0.26]


def bowl(k, m, c, segs=24, full=True, rot=None, turn=0.0):
    if full:
        lathe(m, BOWL_OUT, PORC, (0, 0, 1, 1), segs=segs, c=c, rot=rot, urep=2.0, vt=BOWL_OUT_VT, uoff=turn)
        lathe(m, BOWL_IN, PORC, (0, 0, 1, 1), segs=segs, c=c, rot=rot, urep=2.0, vt=BOWL_IN_VT, uoff=turn)
    else:
        lathe(m, BOWL_OUT[4:], PORC, (0, 0, 1, 1), segs=segs, c=c, rot=rot, urep=2.0, vt=BOWL_OUT_VT[4:], uoff=turn)


def bowl_stack(k, m, c, n, rng):
    for i in range(n):
        off = (rng.uniform(-0.003, 0.003), i * 0.031, rng.uniform(-0.003, 0.003))
        bowl(k, m, (c[0] + off[0], c[1] + off[1], c[2] + off[2]), full=(i == n - 1), turn=rng.random())


def towel(k, m, c, rot, rng, layers=3):
    S = k.S["cloth"]
    for i in range(layers):
        board(m, np.array(c) + np.array((rng.uniform(-0.004, 0.004), 0.011 + i * 0.021, rng.uniform(-0.004, 0.004))), (0.17, 0.021, 0.115), TOWEL, S, bevel=0.009, segs=3,
              rot=rot @ mk.yaw(rng.uniform(-0.05, 0.05)), cls="towel", ucover=0.33, axis=0)


def bottle(k, m, c, kind, rng, label=None):
    tints = {"clear": 0.5 / 4, "green": 1.5 / 4, "brown": 2.5 / 4, "cup": 3.5 / 4}
    u = tints[kind if kind in tints else "clear"]
    rect = (u - 0.05, 0.2, u + 0.05, 0.8)
    profs = {
        "green": [(0, 0), (0.036, 0), (0.04, 0.006), (0.04, 0.15), (0.03, 0.19), (0.014, 0.225), (0.013, 0.27), (0.016, 0.272), (0.016, 0.285), (0, 0.285)],
        "brown": [(0, 0), (0.03, 0), (0.033, 0.005), (0.033, 0.12), (0.022, 0.165), (0.012, 0.19), (0.012, 0.225), (0.0145, 0.227), (0.0145, 0.236), (0, 0.236)],
        "clear": [(0, 0), (0.03, 0), (0.034, 0.006), (0.034, 0.11), (0.03, 0.14), (0.016, 0.165), (0.014, 0.205), (0.017, 0.207), (0.017, 0.22), (0, 0.22)],
    }
    prof = profs[kind]
    lathe(m, prof, GLASS, rect, segs=14, c=c)
    if label is not None:
        lr = tile(k, "sign", "label%d" % label)
        r = prof[2][0] + 0.0008
        y0, y1 = prof[3][1] * 0.25, prof[3][1] * 0.82
        lathe(m, [(r, y0), (r, y1)], SIGN, lr, segs=14, c=c, urep=2.0, uoff=rng.random())
    cap = BRASS if kind != "clear" else STEEL
    cr = tile(k, "brass", "all") if kind != "clear" else strip(k, "steel", "plate")
    top = prof[-2][1]
    lathe(m, [(prof[-2][0] + 0.001, top - 0.012), (prof[-2][0] + 0.001, top + 0.002), (0, top + 0.003)], cap, cr, segs=10, c=c)


def jar(k, m, c, r, h, food, rng):
    lathe(m, [(0, 0), (r - 0.004, 0), (r, 0.006), (r, h - 0.02), (r - 0.008, h - 0.006), (r - 0.008, h)], GLASS, (0.08, 0.2, 0.17, 0.8), segs=16, c=c)
    lathe(m, [(0, 0.004), (r - 0.006, 0.004), (r - 0.003, 0.01), (r - 0.003, h * 0.72), (0, h * 0.72)], FOOD, tile(k, "food", food), segs=14, c=c, urep=1.0)
    lathe(m, [(r - 0.004, h - 0.004), (r - 0.002, h + 0.012), (r - 0.008, h + 0.016), (0, h + 0.016)], BRASS, tile(k, "brass", "all"), segs=16, c=c)


def chopstick_box(k, m, c, rng):
    S = k.S["cart"]
    x, y, z = c
    w, h, t = 0.085, 0.105, 0.008
    for a, b in (((-w / 2, 0, -w / 2), (-w / 2 + t, h, w / 2)), ((w / 2 - t, 0, -w / 2), (w / 2, h, w / 2)), ((-w / 2, 0, -w / 2), (w / 2, h, -w / 2 + t)), ((-w / 2, 0, w / 2 - t), (w / 2, h, w / 2))):
        B(m, (x + a[0], y + a[1], z + a[2]), (x + b[0], y + b[1], z + b[2]), WC, S, bevel=0.002, axis=1, rng=rng)
    B(m, (x - w / 2, y, z - w / 2), (x + w / 2, y + t, z + w / 2), WC, S, bevel=0.002)
    for sx in (-1, 1):
        for sy in (0.03, 0.08):
            peg(k, m, (x + sx * 0.02, y + sy, z + w / 2), "+z", r=0.004, out=0.002)
    wood = k.S["dark"]
    for i in range(16):
        bx, bz = rng.uniform(-0.024, 0.024), rng.uniform(-0.024, 0.024)
        lean = (rng.uniform(-0.035, 0.035), rng.uniform(-0.035, 0.035))
        hh = rng.uniform(0.215, 0.235)
        beam(m, (x + bx, y + t, z + bz), (x + bx + lean[0], y + hh, z + bz + lean[1]), 0.0058, 0.0058, WC if i % 3 else WD, S if i % 3 else wood, bevel=0.0, rng=rng)


def condiment_tray(k, m, c, rng):
    x, y, z = c
    S = k.S["dark"]
    B(m, (x - 0.125, y, z - 0.055), (x + 0.125, y + 0.008, z + 0.055), WD, S, bevel=0.002)
    for a, b in (((-0.125, 0.008, -0.055), (0.125, 0.022, -0.047)), ((-0.125, 0.008, 0.047), (0.125, 0.022, 0.055)), ((-0.125, 0.008, -0.047), (-0.117, 0.022, 0.047)), ((0.117, 0.008, -0.047), (0.125, 0.022, 0.047))):
        B(m, (x + a[0], y + a[1], z + a[2]), (x + b[0], y + b[1], z + b[2]), WD, S, bevel=0.002)
    b0 = (x - 0.075, y + 0.008, z)
    lathe(m, [(0, 0), (0.026, 0), (0.03, 0.006), (0.03, 0.05), (0.022, 0.075), (0.014, 0.088), (0.014, 0.094)], GLASS, (0.08, 0.2, 0.17, 0.8), segs=16, c=b0)
    lathe(m, [(0, 0.003), (0.024, 0.003), (0.027, 0.008), (0.027, 0.048), (0.02, 0.07), (0, 0.07)], FOOD, tile(k, "food", "soy"), segs=14, c=b0)
    red = (0.02, 0.905, 0.98, 0.93)
    lathe(m, [(0.018, 0.09), (0.02, 0.094), (0.02, 0.108), (0.012, 0.116), (0, 0.117)], PORC, red, segs=14, c=b0)
    tube(m, [(b0[0] + 0.012, b0[1] + 0.104, b0[2]), (b0[0] + 0.03, b0[1] + 0.108, b0[2])], 0.004, PORC, red, segs=6, ulen=1.0)
    j0 = (x + 0.005, y + 0.008, z + 0.004)
    lathe(m, [(0, 0), (0.028, 0), (0.031, 0.005), (0.031, 0.05), (0.027, 0.056), (0.027, 0.06)], GLASS, (0.08, 0.2, 0.17, 0.8), segs=16, c=j0)
    lathe(m, [(0, 0.003), (0.027, 0.003), (0.029, 0.008), (0.029, 0.04), (0, 0.04)], FOOD, tile(k, "food", "chili"), segs=14, c=j0)
    lathe(m, [(0.029, 0.058), (0.031, 0.062), (0.031, 0.07), (0.01, 0.074), (0.01, 0.082), (0, 0.083)], STEEL, strip(k, "steel", "plate"), segs=14, c=j0)
    tube(m, [(j0[0] + 0.012, j0[1] + 0.068, j0[2] + 0.008), (j0[0] + 0.04, j0[1] + 0.10, j0[2] + 0.02)], 0.002, STEEL, strip(k, "steel", "plate"), segs=5, ulen=0.3)
    p0 = (x + 0.078, y + 0.008, z - 0.004)
    lathe(m, [(0, 0), (0.021, 0), (0.021, 0.07)], SIGN, tile(k, "sign", "label%d" % rng.choice([0, 1, 4])), segs=14, c=p0, urep=2.0, uoff=rng.random())
    lathe(m, [(0.022, 0.068), (0.022, 0.078), (0.014, 0.086), (0, 0.087)], STEEL, strip(k, "steel", "plate"), segs=14, c=p0)
    t0 = (x + 0.078, y + 0.008, z + 0.038)
    lathe(m, [(0, 0), (0.011, 0), (0.012, 0.03), (0.01, 0.03), (0.009, 0.004), (0, 0.004)], PORC, (0.02, 0.37, 0.98, 0.44), segs=10, c=t0)
    for i in range(7):
        a = rng.uniform(0, 6.28)
        beam(m, (t0[0] + 0.004 * math.cos(a), t0[1] + 0.004, t0[2] + 0.004 * math.sin(a)), (t0[0] + 0.009 * math.cos(a), t0[1] + 0.058, t0[2] + 0.009 * math.sin(a)), 0.0016, 0.0016, WC, k.S["cart"], bevel=0.0, rng=rng)


def counter_dressing(k):
    m = k.mesh("dressing")
    rng = random.Random(303)
    top = k.c["counterTop"]
    for x in (-1.4, 0.0, 1.4):
        condiment_tray(k, m, (x, top, COUNTER_PROP_Z), rng)
    for x in (-0.7, 0.7):
        chopstick_box(k, m, (x, top, COUNTER_PROP_Z), rng)
    towel(k, m, (2.02, top, 0.365), mk.yaw(-0.12), rng, layers=4)
    plate = strip(k, "steel", "plate")
    c = (-2.18, top, 0.40)
    lathe(m, [(0, 0), (0.055, 0), (0.062, 0.008), (0.066, 0.15), (0.058, 0.185), (0.06, 0.20), (0.055, 0.20), (0.053, 0.185), (0.06, 0.15), (0.057, 0.012), (0, 0.012)], STEEL, strip(k, "steel", "pot"), segs=20, c=c, urep=1.0)
    tube(m, [(c[0] - 0.06, c[1] + 0.17, c[2]), (c[0] - 0.10, c[1] + 0.16, c[2]), (c[0] - 0.108, c[1] + 0.10, c[2]), (c[0] - 0.085, c[1] + 0.045, c[2]), (c[0] - 0.064, c[1] + 0.04, c[2])], 0.006, STEEL, plate, segs=6, ulen=0.3)
    B(m, (-2.40, top, 0.50), (-2.19, top + 0.008, 0.66), WD, k.S["dark"], bevel=0.002)
    for i, (dx, dz) in enumerate(((0.05, 0.04), (0.13, 0.05), (0.09, 0.115), (0.16, 0.12))):
        g = (-2.40 + dx, top + 0.008, 0.50 + dz)
        lathe(m, [(0.028, 0.0), (0.033, 0.085), (0.031, 0.085), (0.0265, 0.006), (0, 0.006)] if i % 2 else [(0, 0.085), (0.026, 0.085), (0.033, 0.0), (0.031, 0.0), (0.0245, 0.079), (0, 0.079)],
              GLASS, (0.83, 0.2, 0.92, 0.8), segs=14, c=g)
    f = k.mesh("cart_frame")
    rng2 = random.Random(404)
    under = [(-2.0, 0.335, 5), (-1.72, 0.335, 6), (-0.6, 0.335, 4), (0.55, 0.335, 6), (0.85, 0.335, 3), (1.9, 0.335, 5), (-1.0, 0.622, 3), (0.2, 0.622, 3)]
    for x, y, n in under:
        bowl_stack(k, m, (x, y, 0.328), n, rng2)
    towel(k, m, (1.5, 0.622, 0.355), mk.yaw(PI / 2), rng2, layers=5)
    towel(k, m, (-0.25, 0.335, 0.355), mk.yaw(PI / 2), rng2, layers=4)
    lathe(m, [(0, 0), (0.07, 0), (0.08, 0.01), (0.08, 0.13), (0.086, 0.136), (0.086, 0.14), (0.074, 0.14), (0.074, 0.02), (0, 0.02)], STEEL, strip(k, "steel", "pot"), segs=20, c=(1.15, 0.622, 0.355), urep=1.0)


def shelf_dressing(k):
    m = k.mesh("dressing")
    rng = random.Random(505)
    y = 1.30
    jar(k, m, (0.40, y, -1.585), 0.05, 0.13, "ginger", rng)
    jar(k, m, (0.535, y, -1.59), 0.045, 0.11, "menma", rng)
    k.radio_at = ((0.10, y, -1.585), 0.22)


def rounded_rect(hw, hh, r, n=4):
    """Closed loop round a rounded rectangle, counter-clockwise from its right edge."""
    pts = []
    for cx, cy, a0 in ((hw - r, hh - r, 0.0), (r - hw, hh - r, PI / 2), (r - hw, r - hh, PI), (hw - r, r - hh, 1.5 * PI)):
        pts += [(cx + r * math.cos(a0 + PI / 2 * i / n), cy + r * math.sin(a0 + PI / 2 * i / n)) for i in range(n + 1)]
    return pts + pts[:1]


def television(k):
    """A fat wood-cabinet CRT set on its own shelf in the right bay, turned a little toward the cart
    centre. Its picture is the separate tv_screen mesh, where the client paints the ads."""
    m = k.mesh("dressing")
    f = k.mesh("cart_frame")
    rng = random.Random(1201)
    o = np.array(TV_AT, float)
    rot = mk.yaw(TV_TURN)
    P = lambda q: o + rot @ np.array(q, float)
    C, S, steel = k.S["cart"], k.S["dark"], k.S["steel"]

    B(f, (1.17, 0.995, -1.668), (1.95, 1.03, -1.21), WC, C, bevel=0.005, rng=rng)
    for x in (1.27, 1.85):
        B(f, (x - 0.02, 0.905, -1.668), (x + 0.02, 0.995, -1.63), WD, S, bevel=0.004, axis=1)
        B(f, (x - 0.02, 0.955, -1.63), (x + 0.02, 0.995, -1.40), WD, S, bevel=0.004)
        beam(f, (x, 0.915, -1.635), (x, 0.97, -1.44), 0.03, 0.03, WD, S, bevel=0.003)

    board(m, P((0.0, 0.265, -0.21)), (0.66, 0.47, 0.42), WD, S, bevel=0.025, segs=3, rot=rot, axis=2, rng=rng)
    for x in (-0.26, 0.26):
        for z in (-0.06, -0.36):
            lathe(m, [(0.0, 0.0), (0.018, 0.0), (0.022, 0.012), (0.024, 0.03), (0.0, 0.03)], TV_BLACK, (0, 0, 1, 1), segs=12, c=P((x, 0.0, z)), rot=rot)

    sw, sh = TV_SCREEN
    sx, sy = -0.065, 0.265
    rings = [(0.235, 0.205, 0.03, -0.002), (0.235, 0.205, 0.03, 0.008), (0.229, 0.199, 0.026, 0.014),
             (sw / 2 + 0.002, sh / 2 + 0.003, 0.014, 0.010), (sw / 2 - 0.001, sh / 2 - 0.001, 0.010, 0.002)]
    loops = [[P((sx + x, sy + y, z)) for x, y in rounded_rect(hw, hh, r)] for hw, hh, r, z in rings]
    n = len(loops[0])
    grid(m, loops, [[(j / (n - 1), i / (len(loops) - 1)) for j in range(n)] for i in range(len(loops))], TV_BLACK, flip=True)

    screen = mk.Mesh("tv_screen")
    nu, nv = 13, 10
    pts, uvs = [], []
    for i in range(nv):
        v = i / (nv - 1)
        row, rowuv = [], []
        for j in range(nu):
            u = j / (nu - 1)
            bulge = 0.016 * (1 - (2 * u - 1) ** 2) * (1 - (2 * v - 1) ** 2)
            row.append(P((sx + (u - 0.5) * sw, sy + (v - 0.5) * sh, 0.006 + bulge)))
            rowuv.append((u, v))
        pts.append(row)
        uvs.append(rowuv)
    grid(screen, pts, uvs, TV_GLASS, flip=True)
    screen.build(k.col, angle=50.0, origin=tuple(P((sx, sy, 0.0))))
    k.count += screen.tris

    px = 0.2425
    board(m, P((px, 0.265, 0.004)), (0.105, 0.40, 0.008), STEEL, steel, bevel=0.002, rot=rot, cls="plate", rng=rng)
    for y in (0.405, 0.315):
        lathe(m, [(0.031, 0.0), (0.031, 0.008), (0.027, 0.011), (0.025, 0.028), (0.021, 0.032), (0.0, 0.032)], TV_BLACK, (0, 0, 1, 1), segs=14,
              c=P((px, y, 0.008)), rot=rot @ AX["+z"])
        board(m, P((px, y + 0.014, 0.0405)), (0.004, 0.02, 0.002), STEEL, steel, bevel=0.0, rot=rot, cls="plate", rng=rng)
    quad(m, [P((px - 0.042, 0.085, 0.0085)), P((px + 0.042, 0.085, 0.0085)), P((px + 0.042, 0.245, 0.0085)), P((px - 0.042, 0.245, 0.0085))],
         STEEL, tile(k, "steel", "mesh"))

    ax, az = -0.06, -0.27
    lathe(m, [(0.0, 0.0), (0.045, 0.0), (0.045, 0.008), (0.032, 0.022), (0.012, 0.03), (0.0, 0.032)], TV_BLACK, (0, 0, 1, 1), segs=16, c=P((ax, 0.50, az)), rot=rot)
    plate = strip(k, "steel", "plate")
    for dx, tip in ((-0.01, (-0.25, 0.84, -0.33)), (0.01, (0.17, 0.86, -0.32))):
        tube(m, [P((ax + dx, 0.522, az)), P(tip)], 0.0025, STEEL, plate, segs=6, ulen=0.3)
        lathe(m, [(0.0, -0.006), (0.005, -0.004), (0.006, 0.0), (0.005, 0.004), (0.0, 0.006)], STEEL, plate, segs=8, c=P(tip))
    k.cat_at = (tuple(P((0.20, 0.50, -0.14))), 0.19)


def build(k):
    bench(k)
    stove(k)
    kettle(k)
    prep(k)
    counter_dressing(k)
    shelf_dressing(k)
    television(k)
