"""Lived-in touches: bamboo blind, umbrella stand, wind chime, wall clock, spoon cups, vegetable crate, mascot."""
import math
import random

import numpy as np

import meshkit as mk
from meshkit import beam, board, lathe, quad, tube
from parts_frame import AX, B, BRASS, IRON, SIGN, STEEL, TOWEL, WC, WD, bolt, peg, strip, tile
from parts_kitchen import COUNTER_PROP_Z
from parts_props import import_prop

PORC, GLASS, UMBRELLA = "M_porcelain_bowl", "M_glass", "M_cloth_coat_umbrella"
PI = math.pi


def blind(k):
    """Half-rolled bamboo blind closing the top of the drawbar side."""
    m = k.mesh("dressing")
    rng = random.Random(611)
    x = -2.566
    top = k.plate_b - 0.115
    z0, z1 = -1.50, 0.22
    C = k.S["cart"]
    pitch_y, n = 0.0085, 74
    for i in range(n):
        y = top - 0.03 - i * pitch_y
        bow = 0.004 * math.sin(i * 0.21) + rng.uniform(-0.0012, 0.0012)
        board(m, (x + bow, y, (z0 + z1) / 2 + rng.uniform(-0.004, 0.004)), (0.0042, 0.0058, z1 - z0), WC, C, bevel=0.0, axis=2, rng=rng, cls="thin", cuts=0)
    bottom = top - 0.03 - n * pitch_y
    roll = strip(k, "cart", "thin", 1)
    lathe(m, [(0.0, -0.87), (0.034, -0.87), (0.038, -0.86), (0.038, 0.86), (0.034, 0.87), (0.0, 0.87)], WC, roll, segs=12,
          c=(x + 0.012, bottom - 0.03, (z0 + z1) / 2), rot=AX["+z"], urep=6.0)
    B(m, (x - 0.008, top - 0.03, z0 - 0.02), (x + 0.008, top + 0.004, z1 + 0.02), WD, k.S["dark"], bevel=0.003)
    rope = tile(k, "cloth", "rope")
    for z in (z0 + 0.18, (z0 + z1) / 2, z1 - 0.18):
        tube(m, [(x + 0.004, top - 0.02, z), (x + 0.006, bottom, z)], 0.0016, TOWEL, rope, segs=4, ulen=0.05, caps=False)
        loop = [(x + 0.012 + 0.043 * math.cos(a), bottom - 0.03 + 0.043 * math.sin(a), z) for a in [2 * PI * j / 10 for j in range(10)]]
        tube(m, loop, 0.0022, TOWEL, rope, segs=4, ulen=0.05, closed=True)
        tube(m, [(x - 0.03, bottom + 0.012, z), (x - 0.012, top - 0.01, z + 0.004)], 0.0016, TOWEL, rope, segs=4, ulen=0.05, caps=False)
    for z in (z0 + 0.05, z1 - 0.05):
        bolt(k, m, (x - 0.008, top - 0.012, z), "-x", r=0.006, out=0.005)


def umbrella(k, m, base, lean, turn, tint, rng):
    rot = mk.yaw(turn) @ mk.roll(lean)
    rect = (tint / 4.0 + 0.03, 0.2, (tint + 1) / 4.0 - 0.03, 0.8)
    it = tile(k, "iron", "all")
    prof = [(0.0, 0.06), (0.013, 0.07), (0.024, 0.16), (0.036, 0.40), (0.042, 0.56), (0.032, 0.615), (0.014, 0.63), (0.0, 0.632)]
    pts = []
    for r, y in prof:
        ring = []
        for j in range(16):
            a = 2 * PI * j / 16 + y * 1.6
            fold = 1.0 + (0.22 if j % 2 else -0.10) * min(1.0, r / 0.02)
            ring.append(np.array(base) + rot @ np.array((r * fold * math.cos(a), y, r * fold * math.sin(a))))
        pts.append(ring + [ring[0]])
    uvs = [[(rect[0] + (rect[2] - rect[0]) * j / 16, rect[1] + (rect[3] - rect[1]) * i / (len(prof) - 1)) for j in range(17)] for i in range(len(prof))]
    mk.grid(m, pts, uvs, UMBRELLA)
    tube(m, [np.array(base) + rot @ np.array(p) for p in ((0, 0.0, 0), (0, 0.07, 0))], 0.004, IRON, it, segs=5, ulen=0.2)
    band = [np.array(base) + rot @ np.array((0.041 * math.cos(a), 0.47, 0.041 * math.sin(a))) for a in [2 * PI * j / 10 for j in range(10)]]
    tube(m, band, 0.003, UMBRELLA, rect, segs=4, ulen=0.2, closed=True)
    hook = [(0, 0.63, 0), (0, 0.74, 0), (0.004, 0.775, 0), (0.02, 0.80, 0), (0.042, 0.80, 0), (0.058, 0.78, 0), (0.06, 0.755, 0)]
    wood = strip(k, "dark", "thin", rng.randrange(4))
    tube(m, [np.array(base) + rot @ np.array(p) for p in hook], [0.0085, 0.0095, 0.0095, 0.0095, 0.0095, 0.009, 0.008], WD, wood, segs=8, ulen=0.2)


def umbrella_stand(k):
    m = k.mesh("dressing")
    rng = random.Random(733)
    cx, cz = -2.52, 2.02
    r, h = 0.125, 0.44
    lathe(m, [(0, 0), (r * 0.80, 0), (r * 0.9, 0.02), (r, 0.12), (r, h - 0.05), (r * 0.94, h - 0.012), (r * 0.98, h), (r * 0.86, h), (r * 0.84, h - 0.03), (r * 0.9, 0.12), (r * 0.74, 0.03), (0, 0.03)],
          PORC, (0.0, 0.30, 1.0, 0.60), segs=24, c=(cx, 0, cz), urep=1.0, vmode="y")
    lathe(m, [(r * 0.78, 0.05), (0.0, 0.05)], "M_puddle", (0, 0, 1, 1), segs=16, c=(cx, 0, cz))
    spots = [((0.035, 0.05, 0.02), 0.13, 0.4, 0), ((-0.04, 0.05, 0.03), -0.16, 2.2, 1), ((0.0, 0.05, -0.045), 0.10, 4.1, 2)]
    for (dx, dy, dz), lean, turn, tint in spots:
        umbrella(k, m, (cx + dx, dy, cz + dz), lean, turn, tint, rng)


def chime(k):
    m = k.mesh("dressing")
    x, z = -2.02, 2.30
    hang = 2.112
    it = tile(k, "iron", "all")
    y = hang - 0.10
    tube(m, [(x, hang + 0.012, z - 0.004), (x, y + 0.036, z)], 0.0009, IRON, it, segs=4, ulen=0.1, caps=False)
    lathe(m, [(0.0, 0.036), (0.006, 0.036), (0.02, 0.03), (0.032, 0.014), (0.036, -0.004), (0.034, -0.018), (0.0325, -0.018), (0.0345, -0.004), (0.0305, 0.013), (0.019, 0.0285), (0.0, 0.034)],
          GLASS, (0.02, 0.2, 0.2, 0.8), segs=18, c=(x, y, z))
    lathe(m, [(0.034, -0.019), (0.0365, -0.017), (0.034, -0.015)], "M_porcelain_bowl", (0.02, 0.905, 0.98, 0.93), segs=18, c=(x, y, z))
    tube(m, [(x, y + 0.034, z), (x, y - 0.06, z)], 0.0008, IRON, it, segs=4, ulen=0.1, caps=False)
    lathe(m, [(0.0, 0.004), (0.004, 0.0), (0.0, -0.004)], BRASS, tile(k, "brass", "all"), segs=6, c=(x, y - 0.012, z))
    rect = mk.sub(tile(k, "sign", "paper"), 0.05, 0.1, 0.2, 0.9)
    pts = [(x - 0.016, y - 0.20, z + 0.004), (x + 0.016, y - 0.20, z - 0.004), (x + 0.017, y - 0.06, z - 0.002), (x - 0.015, y - 0.06, z + 0.002)]
    quad(m, pts, SIGN, rect)
    bolt(k, m, (x, hang + 0.012, z - 0.004), "+z", r=0.004, out=0.006)


def clock(k):
    m = k.mesh("dressing")
    c = (-2.10, 1.80, -1.668)
    r = 0.125
    rim = strip(k, "dark", "narrow", 2)
    lathe(m, [(r - 0.004, 0.0), (r + 0.018, 0.0), (r + 0.02, 0.006), (r + 0.02, 0.034), (r + 0.012, 0.044), (r + 0.002, 0.044), (r - 0.004, 0.036), (r - 0.004, 0.012)], WD, rim, segs=32, c=c, rot=AX["+z"], urep=2.0,
          grain=(1, 0, 0))
    u0, v0, u1, v1 = tile(k, "sign", "clock")
    ring, uv = [], []
    for j in range(32):
        a = 2 * PI * j / 32
        ring.append((c[0] + (r - 0.003) * math.cos(a), c[1] + (r - 0.003) * math.sin(a), c[2] + 0.013))
        uv.append(((u0 + u1) / 2 + 0.5 * (u1 - u0) * math.cos(a), (v0 + v1) / 2 + 0.5 * (v1 - v0) * math.sin(a)))
    m.add(ring, [tuple(range(32))], [uv], SIGN)
    lathe(m, [(0.0, 0.021), (0.006, 0.02), (0.007, 0.012)], BRASS, tile(k, "brass", "all"), segs=8, c=c, rot=AX["+z"])
    peg(k, m, (c[0], c[1] + r + 0.03, c[2] + 0.004), "+z", r=0.005, out=0.02)


def spoon_cups(k):
    """Renge standing handle-up in a cup, just past the owner's resting fingertips."""
    m = k.mesh("dressing")
    rng = random.Random(877)
    top = k.c["counterTop"]
    for cx in (-0.585, 0.815):
        c = (cx, top, COUNTER_PROP_Z)
        lathe(m, [(0, 0), (0.03, 0), (0.034, 0.006), (0.038, 0.085), (0.0355, 0.085), (0.031, 0.008), (0, 0.008)], PORC, (0.0, 0.46, 1.0, 0.72), segs=24, c=c, urep=1.0, vmode="y")
        for i in range(5):
            a = 2 * PI * i / 5 + rng.uniform(-0.25, 0.25)
            lean = rng.uniform(0.010, 0.022)
            out = np.array((math.cos(a), 0.0, math.sin(a)))
            p0 = np.array((c[0], top + 0.012, c[2])) + 0.012 * out
            reach = 0.118 + rng.uniform(-0.006, 0.006)
            pts = [p0, p0 + lean * out + (0, 0.085, 0), p0 + 1.5 * lean * out + (0, reach - 0.012, 0),
                   p0 + 1.62 * lean * out + (0, reach - 0.003, 0), p0 + 1.66 * lean * out + (0, reach, 0)]
            tube(m, pts, [0.0058, 0.0062, 0.0078, 0.0062, 0.0026], PORC, (0.3, 0.50, 0.7, 0.58), segs=12, ulen=1.0, uoff=0.3)


def back_wall(k):
    """The side nobody sits at still belongs to somebody: battens, a ladder on hooks, a broom."""
    f = k.mesh("cart_frame")
    m = k.mesh("dressing")
    rng = random.Random(941)
    S, C = k.S["dark"], k.S["cart"]
    for y in (0.78, 1.58):
        B(f, (-2.59, y, -1.716), (2.59, y + 0.07, -1.692), WD, S, bevel=0.004, rng=rng)
        for i in range(9):
            bolt(k, f, (-2.4 + i * 0.6, y + 0.035, -1.716), "-z", r=0.007, out=0.005)
    z = -1.745
    for y in (1.02, 1.36):
        B(m, (-1.75, y - 0.022, z - 0.016), (0.55, y + 0.022, z + 0.016), WC, C, bevel=0.005, rng=rng)
    wood = strip(k, "cart", "thin", 3)
    for i in range(8):
        x = -1.58 + i * 0.28
        tube(m, [(x, 0.995, z), (x, 1.385, z)], 0.013, WC, wood, segs=8, ulen=0.4)
    it = tile(k, "iron", "all")
    for x in (-1.30, 0.10):
        hook = [(x, 1.44, -1.716), (x, 1.44, z - 0.03), (x, 1.415, z - 0.04), (x, 1.385, z - 0.034)]
        tube(m, hook, 0.006, IRON, it, segs=6, ulen=0.2)
        bolt(k, m, (x, 1.44, -1.716), "-z", r=0.011, out=0.004)
    p0, p1 = np.array((1.95, 0.30, -1.93)), np.array((1.78, 1.42, -1.735))
    tube(m, [p0, p1], 0.012, WD, strip(k, "dark", "thin", 1), segs=8, ulen=0.5)
    d = (p0 - p1) / np.linalg.norm(p0 - p1)
    rot = mk.frame(d, (0, 0, 1))
    rot = np.stack([rot[:, 1], rot[:, 0], rot[:, 2]], 1)
    wick = tile(k, "cloth", "wicker")
    prof = [(0.016, -0.03), (0.024, 0.0), (0.03, 0.03), (0.05, 0.16), (0.075, 0.30), (0.07, 0.315), (0.0, 0.32)]
    pts = []
    for r, y in prof:
        pts.append([p0 + rot @ np.array((r * 1.25 * math.cos(a), y, r * 0.55 * math.sin(a))) for a in [2 * PI * j / 14 for j in range(15)]])
    uvs = [[(wick[0] + (wick[2] - wick[0]) * j / 14 * 0.6, wick[1] + (wick[3] - wick[1]) * i / (len(prof) - 1)) for j in range(15)] for i in range(len(prof))]
    mk.grid(m, pts, uvs, TOWEL)
    band = [p0 + rot @ np.array((0.034 * 1.25 * math.cos(a), 0.035, 0.034 * 0.55 * math.sin(a))) for a in [2 * PI * j / 12 for j in range(12)]]
    tube(m, band, 0.004, TOWEL, tile(k, "cloth", "rope"), segs=5, ulen=0.08, closed=True)
    mk.collider(k.col, "col_back_wall", (-2.6, 0.0, -2.0), (2.6, 1.6, -1.68))
    lx, ly, lz = 0.95, 1.93, -1.80
    tube(m, [(lx, ly + 0.2, -1.70), (lx, ly + 0.19, lz + 0.01), (lx, ly + 0.07, lz)], 0.0035, IRON, it, segs=5, ulen=0.3, caps=False)
    lathe(m, [(0.0, 0.085), (0.012, 0.085), (0.018, 0.075), (0.018, 0.045), (0.015, 0.04), (0.0, 0.04)], BRASS, tile(k, "brass", "all"), segs=12, c=(lx, ly, lz))
    lathe(m, [(0.012, 0.075), (0.03, 0.06), (0.085, 0.03), (0.09, 0.022), (0.082, 0.026), (0.03, 0.052), (0.012, 0.062)], IRON, it, segs=18, c=(lx, ly, lz))
    lathe(m, [(0.013, 0.042), (0.016, 0.03), (0.03, 0.006), (0.034, -0.012), (0.03, -0.03), (0.018, -0.042), (0.0, -0.046)], "M_emit_bulb", (0, 0, 1, 1), segs=14, c=(lx, ly, lz))
    k.light("light_back", (lx, ly - 0.085, lz), (1.0, 0.72, 0.42), 1.5, 4.0, flicker=0.08)


def duckboards(k):
    """Slatted boards the owner walks on, thin enough that shoes planted at y=0 still read as standing on them."""
    f = k.mesh("cart_frame")
    rng = random.Random(1013)
    S = k.S["dark"]
    for x0, x1 in ((-2.40, -0.83), (-0.79, 0.79), (0.83, 2.40)):
        skew = rng.uniform(-0.012, 0.012)
        for j in range(10):
            z = -0.86 + j * 0.107 + skew
            B(f, (x0 + rng.uniform(0, 0.01), 0.0, z), (x1 - rng.uniform(0, 0.01), 0.011 + rng.uniform(0, 0.002), z + 0.094), WD, S, bevel=0.003, rng=rng)


def tripo_extra(k):
    top = k.c["counterTop"]
    import_prop(k, "fawn", "mascot_fawn", "M_porcelain_fawn", (2.26, top, 0.39), 0.135, turn=k.fawn_turn, ratio=0.85, rough=0.22)
    import_prop(k, "veg", "veg_crate", "M_food_vegetables", (2.82, 0.0, -0.42), 0.40, turn=k.veg_turn, ratio=0.9, rough=0.5)
    mk.collider(k.col, "col_veg_crate", (2.60, 0.0, -0.70), (3.08, 0.45, -0.14))


def build(k):
    k.fawn_turn, k.veg_turn = -2.25, PI / 2 + 0.1
    blind(k)
    umbrella_stand(k)
    chime(k)
    clock(k)
    spoon_cups(k)
    back_wall(k)
    duckboards(k)
    tripo_extra(k)
