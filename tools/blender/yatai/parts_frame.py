"""Cart structure: chassis, posts and beams, roof, counter, walls, stools, wheels, drawbar, noren."""
import math
import random

import numpy as np

import meshkit as mk
from meshkit import beam, board, grid, lathe, quad, tube

WC, WD, WK, WP = "M_wood_cart", "M_wood_dark", "M_wood_counter", "M_wood_plaque"
IRON, STEEL, BRASS, ROOF = "M_metal_dark", "M_metal_steel", "M_metal_brass", "M_metal_roof"
NOREN, TOWEL, SIGN, STONE = "M_cloth_noren", "M_cloth_towel", "M_paper_sign", "M_concrete"
CORR = 0.022
PI = math.pi
AX = {"+y": None, "-y": mk.pitch(PI), "+z": mk.pitch(PI / 2), "-z": mk.pitch(-PI / 2), "+x": mk.roll(-PI / 2), "-x": mk.roll(PI / 2)}


def B(m, lo, hi, mat, sheet, **kw):
    c = [(a + b) / 2 for a, b in zip(lo, hi)]
    s = [abs(b - a) for a, b in zip(lo, hi)]
    board(m, c, s, mat, sheet, **kw)


def roof_y(k, z):
    c = k.c["canopy"]
    zr = (c["minZ"] + c["maxZ"]) / 2
    half = (c["maxZ"] - c["minZ"]) / 2
    return c["ridgeY"] - (c["ridgeY"] - c["eaveY"]) * abs(z - zr) / half


def under(k, z):
    return roof_y(k, z) - 0.132


def tile(k, sheet, name, i=0):
    return k.S[sheet]["tiles"][name][i]


def strip(k, sheet, name, i=0):
    rects = k.S[sheet]["strips"][name]
    return rects[i % len(rects)]


def peg(k, m, p, axis, r=0.011, out=0.006, mat=WD, sheet="dark"):
    rect = random.Random(int(abs(p[0] * 977 + p[1] * 131 + p[2] * 71) * 100)).choice(k.S[sheet]["tiles"]["end"])
    u0, v0, u1, v1 = rect
    rect = (u0 + (u1 - u0) * 0.3, v0 + (v1 - v0) * 0.3, u0 + (u1 - u0) * 0.7, v0 + (v1 - v0) * 0.7)
    lathe(m, [(r, -0.004), (r, out - 0.002), (r - 0.002, out), (0, out)], mat, rect, segs=8, c=p, rot=AX[axis])


def bolt(k, m, p, axis, r=0.009, out=0.006):
    lathe(m, [(r, -0.002), (r, out * 0.6), (r * 0.6, out), (0, out)], IRON, tile(k, "iron", "all"), segs=6, c=p, rot=AX[axis])


def strap(k, m, lo, hi, axis):
    """Flat iron strap with bolt heads, lying on a face whose normal is `axis`."""
    B(m, lo, hi, IRON, k.S["iron"], bevel=0.0012, cls="all")
    c = [(a + b) / 2 for a, b in zip(lo, hi)]
    s = [b - a for a, b in zip(lo, hi)]
    long_axis = int(np.argmax(np.abs(s)))
    n = "xyz".index(axis[1])
    for f in (-0.36, 0.36):
        p = list(c)
        p[long_axis] += s[long_axis] * f
        p[n] = hi[n] if axis[0] == "+" else lo[n]
        bolt(k, m, p, axis, r=0.007, out=0.005)


def chassis(k):
    m = k.mesh("cart_frame")
    S = k.S["dark"]
    B(m, (-2.60, 0.20, 0.315), (2.60, 0.31, 0.405), WD, S, bevel=0.006)
    B(m, (-2.60, 0.20, -1.665), (2.60, 0.31, -1.575), WD, S, bevel=0.006)
    B(m, (-2.52, 0.205, -1.045), (2.52, 0.305, -0.955), WD, S, bevel=0.006)
    for x in (-2.5, 2.5):
        B(m, (x - 0.045, 0.21, -1.70), (x + 0.045, 0.30, 0.44), WD, S, bevel=0.006)
    for x in (-0.75, 0.75):
        B(m, (x - 0.045, 0.21, -1.70), (x + 0.045, 0.30, -0.93), WD, S, bevel=0.006)
    for z in (0.36, -1.62):
        B(m, (-2.545, 0.035, z - 0.04), (-2.455, 0.20, z + 0.04), WD, S, bevel=0.005)
        B(m, (-2.60, 0.0, z - 0.08), (-2.40, 0.035, z + 0.08), WC, k.S["cart"], bevel=0.005)
        beam(m, (-2.50, 0.06, z), (-2.18, 0.21, z), 0.04, 0.05, WD, S, bevel=0.004)
    for x in (-1.2, 0.0, 1.2):
        B(m, (x - 0.04, 0.035, 0.32), (x + 0.04, 0.20, 0.40), WD, S, bevel=0.005)
        B(m, (x - 0.09, 0.0, 0.27), (x + 0.09, 0.035, 0.45), WC, k.S["cart"], bevel=0.005)
    for x in (-1.2, 0.0, 1.2, 2.5):
        B(m, (x - 0.04, 0.035, -1.66), (x + 0.04, 0.20, -1.58), WD, S, bevel=0.005)
        B(m, (x - 0.09, 0.0, -1.71), (x + 0.09, 0.035, -1.53), WC, k.S["cart"], bevel=0.005)


def structure(k):
    m = k.mesh("cart_frame")
    S = k.S["dark"]
    un = lambda z: under(k, z)
    plate_f, plate_b, plate_n = un(0.36), un(-1.62), un(1.93)
    k.plate_b, k.plate_f, k.plate_n = plate_b, plate_f, plate_n
    for x in (-2.5, 2.5):
        B(m, (x - 0.05, 0.31, 0.31), (x + 0.05, plate_f - 0.12, 0.41), WD, S, bevel=0.007, axis=1)
    for x in (-2.5, -0.75, 0.75, 2.5):
        B(m, (x - 0.05, 0.31, -1.67), (x + 0.05, plate_b - 0.12, -1.57), WD, S, bevel=0.007, axis=1)
    B(m, (-2.72, plate_f - 0.12, 0.31), (2.72, plate_f, 0.41), WD, S, bevel=0.008)
    B(m, (-2.72, plate_b - 0.12, -1.67), (2.72, plate_b, -1.57), WD, S, bevel=0.008)
    for x in (-2.5, -0.75, 0.75, 2.5):
        B(m, (x - 0.042, plate_b - 0.10, -1.80), (x + 0.042, plate_b - 0.004, 0.335), WD, S, bevel=0.007)
        if abs(x) > 2:
            B(m, (x - 0.022, plate_b - 0.085, 0.40), (x + 0.022, plate_b - 0.02, 0.475), WD, S, bevel=0.004, axis=2)
            B(m, (x - 0.007, plate_b - 0.115, 0.425), (x + 0.007, plate_b + 0.02, 0.452), WC, k.S["cart"], bevel=0.002, axis=1)
        else:
            B(m, (x - 0.04, plate_b - 0.004, 0.32), (x + 0.04, plate_f - 0.12, 0.40), WD, S, bevel=0.006, axis=1)
            for dy in (0.05, 0.16):
                peg(k, m, (x, plate_b + dy, 0.40), "+z")
        for dy in (-0.075, -0.03):
            peg(k, m, (x - 0.05 if x > 0 else x + 0.05, plate_b + dy, -1.62), "-x" if x > 0 else "+x")
    for x in (-2.85, 2.85):
        B(m, (x - 0.04, 0.06, 1.89), (x + 0.04, plate_n - 0.09, 1.97), WD, S, bevel=0.006, axis=1)
        B(m, (x - 0.10, 0.0, 1.83), (x + 0.10, 0.06, 2.03), STONE, k.S["iron"], bevel=0.012, segs=2, cls="all")
        sx = -1 if x > 0 else 1
        beam(m, (x + sx * 0.03, plate_n - 0.50, 1.93), (x + sx * 0.44, plate_n - 0.085, 1.93), 0.045, 0.06, WD, S, bevel=0.005)
        peg(k, m, (x + sx * 0.07, plate_n - 0.455, 1.953), "+z", r=0.009)
        peg(k, m, (x + sx * 0.40, plate_n - 0.12, 1.953), "+z", r=0.009)
        for dy in (-0.03, -0.065):
            peg(k, m, (x, plate_n + dy, 1.97), "+z")
        strap(k, m, (x - 0.045, 0.10, 1.969), (x + 0.045, 0.135, 1.973), "+z")
    B(m, (-3.0, plate_n - 0.09, 1.895), (3.0, plate_n, 1.965), WD, S, bevel=0.007)
    for x in (-2.5, 2.5):
        sx = -1 if x > 0 else 1
        beam(m, (x + sx * 0.04, plate_f - 0.58, 0.36), (x + sx * 0.50, plate_f - 0.115, 0.36), 0.05, 0.07, WD, S, bevel=0.005)
        peg(k, m, (x + sx * 0.085, plate_f - 0.53, 0.386), "+z")
        peg(k, m, (x + sx * 0.455, plate_f - 0.16, 0.386), "+z")
        beam(m, (x + sx * 0.04, plate_b - 0.52, -1.62), (x + sx * 0.44, plate_b - 0.115, -1.62), 0.05, 0.07, WD, S, bevel=0.005)
        for dy in (-0.04, -0.085):
            peg(k, m, (x, plate_f + dy, 0.41), "+z")
        strap(k, m, (x - 0.055, 0.36, 0.409), (x + 0.055, 0.40, 0.413), "+z")
    xs = [-2.9 + i * 0.58 for i in range(11)]
    k.rafters = xs
    zr = 0.25
    for x in xs:
        for z_end in (-1.84, 2.30):
            y0, y1 = roof_y(k, zr) - CORR - 0.035 - 0.0375, roof_y(k, z_end) - CORR - 0.035 - 0.0375
            beam(m, (x, y0, zr), (x, y1, z_end), 0.045, 0.075, WD, S, bevel=0.004, extend=0.012)
    for z in (0.42, 0.98, 1.54, 2.10, 2.34, 0.08, -0.48, -1.04, -1.60, -1.84):
        y = roof_y(k, z) - CORR - 0.0175
        beam(m, (-3.0, y, z), (3.0, y, z), 0.045, 0.034, WD, S, bevel=0.003, up=(0, 1, 0.23 if z > zr else -0.23))
    B(m, (-3.0, roof_y(k, zr) - CORR - 0.10, zr - 0.012), (3.0, roof_y(k, zr) - CORR - 0.012, zr + 0.012), WD, S, bevel=0.003)
    for z, sgn in ((2.31, 1), (-1.86, -1)):
        y = roof_y(k, z) - CORR - 0.02
        B(m, (-3.0, y - 0.115, z - 0.011), (3.0, y, z + 0.011), WD, S, bevel=0.003)
    for x in (-2.995, 2.995):
        for z_end in (-1.88, 2.33):
            y0, y1 = roof_y(k, zr) - 0.085, roof_y(k, z_end) - 0.085
            beam(m, (x, y0, zr), (x, y1, z_end), 0.02, 0.12, WD, S, bevel=0.003, extend=0.02)


def roof(k):
    m = k.mesh("cart_roof")
    rect = tile(k, "roof", "roof")
    pitch_w, waves, segs = 0.09, 9, 6
    rng = random.Random(3)
    c = k.c["canopy"]
    zr = (c["minZ"] + c["maxZ"]) / 2
    step = (6.0 - waves * pitch_w) / 7.0
    for side, z_eave in ((1, c["maxZ"]), (-1, c["minZ"])):
        run = abs(z_eave - zr)
        for row in range(2):
            t0, t1 = (0.0, 0.56) if row == 0 else (0.50, 1.0)
            for i in range(8):
                x0 = -3.0 + i * step
                lift = (0.007 if row == 0 else 0.0) + (i % 2) * 0.004 + rng.uniform(0, 0.002)
                over = rng.uniform(-0.012, 0.018) if row == 1 else 0.0
                skew = rng.uniform(-0.006, 0.006)
                uo = rng.randrange(8) / 8.0
                ncol = waves * segs
                pts, uvs = [], []
                for r, t in enumerate((t0, (t0 + t1) / 2, t1)):
                    rowp, rowuv = [], []
                    for j in range(ncol + 1):
                        x = x0 + j * pitch_w / segs
                        zz = zr + side * (t * run + (over if r == 2 else 0.0) + skew * (j / ncol - 0.5) * (r / 2.0))
                        wave = math.cos(2 * PI * (x + 3.0) / pitch_w)
                        y = roof_y(k, zz) - CORR / 2 + CORR / 2 * wave + lift + (0.004 * math.sin(i * 1.7 + j * 0.05) if r == 1 else 0.0)
                        rowp.append((x, y, zz))
                        rowuv.append((uo + (j / segs) / 8.0, rect[3] - (r / 2.0) * (rect[3] - rect[1])))
                    pts.append(rowp)
                    uvs.append(rowuv)
                grid(m, pts, uvs, ROOF, flip=(side < 0))
    yr = roof_y(k, zr) + 0.016
    for side in (1, -1):
        pts = [[(-3.03, yr, zr), (3.03, yr, zr)], [(-3.03, yr - 0.036, zr + side * 0.15), (3.03, yr - 0.036, zr + side * 0.15)]]
        uvs = [[(0.0, rect[3]), (8.4, rect[3])], [(0.0, rect[3] - 0.13), (8.4, rect[3] - 0.13)]]
        grid(m, pts, uvs, ROOF, flip=(side < 0))
    tube(m, [(-3.04, yr + 0.004, zr), (3.04, yr + 0.004, zr)], 0.016, IRON, tile(k, "iron", "all"), segs=8, ulen=0.3)
    m.opts = {"angle": 80.0, "weighted": False}


def counter(k):
    m = k.meshes["counter"] = mk.Mesh("counter", grain="x")
    c = k.c["counter"]
    top = k.c["counterTop"]
    board(m, (0, top - 0.035, (c["minZ"] + c["maxZ"]) / 2), (4.90, 0.07, c["maxZ"] - c["minZ"]), WK, k.S["counter"],
          bevel=0.014, segs=3, axis=0, cls="edge", face_cls={(1, True): ("top", True), (1, False): ("under", False)})
    f = k.mesh("cart_frame")
    S, C = k.S["dark"], k.S["cart"]
    rng = random.Random(21)
    n = 36
    w = 4.88 / n
    for i in range(n):
        x = -2.44 + (i + 0.5) * w
        if abs(abs(x) - 2.5) < 0.06:
            continue
        dz = rng.uniform(-0.003, 0.003)
        board(f, (x, 0.6075 + rng.uniform(-0.004, 0.0), 0.455 + dz), (w - 0.004, 0.595, 0.018), WC, C, bevel=0.003, axis=1, rng=rng)
    B(f, (-2.44, 0.31, 0.464), (2.44, 0.385, 0.482), WC, C, bevel=0.003)
    B(f, (-2.44, 0.855, 0.464), (2.44, 0.908, 0.484), WD, S, bevel=0.003)
    for i in range(13):
        x = -2.2 + i * 0.3667
        for y in (0.348, 0.882):
            bolt(k, f, (x, y, 0.482 if y < 0.5 else 0.484), "+z", r=0.006, out=0.004)
    for x in (-1.4, -0.7, 0.0, 0.7, 1.4):
        beam(f, (x, 0.70, 0.468), (x, 0.905, 0.705), 0.034, 0.05, WD, S, bevel=0.004)
        B(f, (x - 0.017, 0.862, 0.48), (x + 0.017, 0.908, 0.72), WD, S, bevel=0.004)
        peg(k, f, (x + 0.017, 0.885, 0.69), "+x", r=0.007)
    for x in k.c["stoolX"]:
        hx = x + 0.2
        pts = [(hx, 0.908, 0.69), (hx, 0.875, 0.69), (hx, 0.855, 0.70), (hx, 0.848, 0.72), (hx, 0.86, 0.735), (hx, 0.875, 0.732)]
        tube(f, pts, 0.004, IRON, tile(k, "iron", "all"), segs=6, ulen=0.2)
    for x in (-2.4, -1.2, 0.0, 1.2, 2.4):
        if abs(x) < 2.3:
            B(f, (x - 0.025, 0.31, 0.255), (x + 0.025, 0.908, 0.305), WD, S, bevel=0.004, axis=1)
    for y in (0.31, 0.60):
        for j in range(2):
            z0 = 0.262 + j * 0.092
            B(f, (-2.44, y, z0), (2.44, y + 0.02, z0 + 0.088), WC, C, bevel=0.003, rng=rng)
    B(f, (-2.44, 0.845, 0.262), (2.44, 0.908, 0.282), WD, S, bevel=0.003)


def walls(k):
    f = k.mesh("cart_frame")
    S, C = k.S["dark"], k.S["cart"]
    rng = random.Random(33)
    top = k.plate_b - 0.12
    n = 38
    w = 5.16 / n
    for i in range(n):
        x = -2.58 + (i + 0.5) * w
        board(f, (x, (0.31 + top) / 2 + rng.uniform(-0.005, 0.005), -1.681 + rng.uniform(-0.002, 0.002)), (w - 0.0015, top - 0.31 + 0.02, 0.018),
              WC, C, bevel=0.003, axis=1, rng=rng)
    for a, b in ((-2.45, -0.80), (-0.70, 0.70), (0.80, 2.45)):
        B(f, (a - 0.07, 1.395, -1.668), (b + 0.07, 1.485, -1.636), WD, S, bevel=0.004)
    for x in (-0.75, 0.75):
        for sx in (-1, 1):
            B(f, (x + sx * 0.056, 1.40, -1.63), (x + sx * 0.070, 1.48, -1.60), WC, C, bevel=0.002, axis=1)
    for a, b in ((-2.45, -0.80), (-0.70, 0.70), (0.80, 2.45)):
        B(f, (a, 0.845, -1.668), (b, 0.905, -1.642), WD, S, bevel=0.003)
    for x in (-2.57, 2.57):
        nz = 14
        wz = 1.92 / nz
        for i in range(nz):
            z = -1.67 + (i + 0.5) * wz
            board(f, (x + rng.uniform(-0.002, 0.002), 0.645 + rng.uniform(-0.004, 0.004), z), (0.018, 0.69, wz - 0.004), WC, C, bevel=0.003, axis=1, rng=rng)
        sx = 1 if x > 0 else -1
        B(f, (x - 0.03, 0.985, -1.60), (x + 0.03, 1.025, 0.32), WD, S, bevel=0.006)
        B(f, (x - sx * 0.03 - 0.012, 0.36, -1.58), (x - sx * 0.03 + 0.012, 0.42, 0.30), WD, S, bevel=0.003)
        for z in (-1.1, -0.55, 0.0):
            bolt(k, f, (x - sx * 0.042, 0.39, z), "-x" if sx > 0 else "+x", r=0.006)
    B(f, (0.80, 1.268, -1.67), (2.45, 1.30, -1.50), WC, C, bevel=0.004)
    B(f, (-0.16, 1.268, -1.67), (0.70, 1.30, -1.50), WC, C, bevel=0.004)
    for x in (-0.05, 0.60, 0.92, 1.65, 2.36):
        beam(f, (x, 1.13, -1.668), (x, 1.262, -1.53), 0.022, 0.03, WD, S, bevel=0.003)
        B(f, (x - 0.011, 1.238, -1.668), (x + 0.011, 1.266, -1.515), WD, S, bevel=0.003)
    p = tile(k, "sign", "fire")
    quad(k.mesh("dressing"), [(-1.73, 1.52, -1.668), (-1.39, 1.52, -1.667), (-1.385, 1.98, -1.668), (-1.725, 1.975, -1.669)], SIGN, p)
    p = tile(k, "sign", "open")
    quad(k.mesh("dressing"), [(1.24, 1.53, -1.668), (1.58, 1.535, -1.667), (1.575, 1.985, -1.668), (1.235, 1.98, -1.669)], SIGN, p)
    p = tile(k, "sign", "beer")
    quad(k.mesh("dressing"), [(1.80, 1.535, -1.667), (2.15, 1.53, -1.668), (2.155, 1.995, -1.669), (1.805, 2.0, -1.668)], SIGN, p)
    p = tile(k, "sign", "cat")
    quad(k.mesh("dressing"), [(-2.34, 0.40, 0.4655), (-2.03, 0.405, 0.4655), (-2.035, 0.82, 0.4655), (-2.345, 0.815, 0.4655)], SIGN, p)


def stools(k):
    m = k.mesh("stools")
    S = k.S["dark"]
    rng = random.Random(55)
    top = k.c["seatHeight"]
    for i, x in enumerate(k.c["stoolX"]):
        z = k.c["stoolZ"]
        a = rng.uniform(-0.12, 0.12)
        rot = mk.yaw(a)
        r, th = 0.168, 0.042
        rect = mk.pick_strip(S, 0.03, "thin", rng)
        lathe(m, [(r - 0.012, top - th), (r, top - th + 0.012), (r, top - 0.012), (r - 0.012, top)], WD, rect, segs=28, c=(x, 0, z), urep=3.0, grain=(1, 0, 0))
        wide = mk.pick_strip(S, 0.3, "wide", rng)
        u0, v0, u1, v1 = wide
        dens = ((v1 - v0) * S["h"] / 0.34) / S["w"]
        uo = rng.random()
        for yy, flip in ((top, False), (top - th, True)):
            ring, uv = [], []
            for j in range(28):
                ang = 2 * PI * j / 28
                px, pz = (r - 0.012) * math.cos(ang), (r - 0.012) * math.sin(ang)
                ring.append((x + px, yy, z + pz))
                q = rot @ np.array((px, 0, pz))
                uv.append((uo + q[0] * dens, v0 + (q[2] / 0.34 + 0.5) * (v1 - v0)))
            if not flip:
                ring.reverse()
                uv.reverse()
            m.route((1, 0, 0)).add(ring, [tuple(range(28))], [uv], WD)
        for sx, sz in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
            p_top = np.array((x, 0, z)) + rot @ np.array((sx * 0.092, top - th + 0.004, sz * 0.092))
            p_bot = np.array((x, 0, z)) + rot @ np.array((sx * 0.158, 0.0, sz * 0.158))
            beam(m, p_bot, p_top, 0.04, 0.04, WD, S, bevel=0.005, up=(sx * 0.7, 0, sz * 0.7), rng=rng, extend=0.004)
            q = np.array((x, 0, z)) + rot @ np.array((sx * 0.092, top + 0.0006, sz * 0.092))
            board(m, q, (0.03, 0.0022, 0.03), WC, k.S["cart"], bevel=0.0008, axis=1, rot=rot, rng=rng)
            board(m.route((1, 0, 0)), q + np.array((0, 0.0009, 0)), (0.031, 0.0012, 0.005), WD, S, bevel=0.0004, axis=0, rot=rot @ mk.yaw(PI / 4 * sx * sz), rng=rng)
        for (ax, az), (bx, bz), hy in (((1, 1), (-1, 1), 0.20), ((1, -1), (-1, -1), 0.20), ((1, 1), (1, -1), 0.29), ((-1, 1), (-1, -1), 0.29)):
            t = hy / (top - th)
            off = 0.158 + (0.092 - 0.158) * t
            p0 = np.array((x, 0, z)) + rot @ np.array((ax * off, hy, az * off))
            p1 = np.array((x, 0, z)) + rot @ np.array((bx * off, hy, bz * off))
            beam(m, p0, p1, 0.022, 0.032, WD, S, bevel=0.004, rng=rng)
        mk.empty(k.col, "seat_%d" % i, (x, top, z))
        mk.empty(k.col, "bowl_%d" % i, (x, k.c["counterTop"], k.c["bowlZ"]))


def wheel(k, m, cx, cy, cz, R=0.44, seed=0):
    S, C = k.S["dark"], k.S["cart"]
    rng = random.Random(seed)
    rot = mk.pitch(PI / 2)
    c = (cx, cy, cz)
    rect = mk.pick_strip(C, 0.07, "narrow", rng)
    ri, ro, hw = R - 0.075, R - 0.014, 0.036
    lathe(m, [(ri + 0.006, -hw), (ro - 0.004, -hw), (ro, -hw + 0.005), (ro, hw - 0.005), (ro - 0.004, hw), (ri + 0.006, hw), (ri, hw - 0.006), (ri, -hw + 0.006), (ri + 0.006, -hw)],
          WC, rect, segs=48, c=c, rot=rot, urep=2.0, vt=[0.0, 0.42, 0.46, 0.54, 0.58, 1.0, 0.95, 0.05, 0.0], grain=(1, 0, 0))
    it = tile(k, "iron", "all")
    lathe(m, [(ro - 0.002, -0.03), (R, -0.03), (R, 0.03), (ro - 0.002, 0.03)], IRON, it, segs=48, c=c, rot=rot, urep=6.0)
    for i in range(12):
        a = 2 * PI * i / 12 + 0.13
        d = np.array((math.cos(a), math.sin(a), 0.0))
        p0 = np.array(c) + d * 0.075
        p1 = np.array(c) + d * (ri + 0.008)
        beam(m, p0, p1, 0.03, 0.04, WC, C, bevel=0.007, segs=2, up=(0, 0, 1), rng=rng)
        for sz in (-1, 1):
            bolt(k, m, np.array(c) + d * (ro - 0.03) + np.array((0, 0, sz * hw)), "+z" if sz > 0 else "-z", r=0.008)
    for i in range(6):
        a = 2 * PI * (i + 0.5) / 6 + 0.13
        d = np.array((math.cos(a), math.sin(a), 0.0))
        t = np.array((-math.sin(a), math.cos(a), 0.0))
        mid = np.array(c) + d * (ri + ro) / 2
        for sz in (-1, 1):
            board(m, mid + np.array((0, 0, sz * (hw + 0.0015))), (0.07, 0.05, 0.003), IRON, k.S["iron"], bevel=0.001, rot=np.stack([t, d, np.array((0, 0, 1.0))], 1), cls="all")
            for q in (-0.022, 0.022):
                bolt(k, m, mid + t * q + np.array((0, 0, sz * (hw + 0.003))), "+z" if sz > 0 else "-z", r=0.005, out=0.004)
    hub = mk.pick_strip(S, 0.1, "narrow", rng)
    lathe(m, [(0.0, -0.10), (0.05, -0.10), (0.062, -0.085), (0.09, -0.045), (0.094, 0.0), (0.09, 0.045), (0.062, 0.085), (0.05, 0.10), (0.0, 0.10)],
          WD, hub, segs=20, c=c, rot=rot, urep=1.0)
    for y in (-0.088, 0.088):
        lathe(m, [(0.059, y - 0.012), (0.066, y - 0.012), (0.066, y + 0.012), (0.059, y + 0.012)], IRON, it, segs=20, c=c, rot=rot)
    lathe(m, [(0.03, 0.095), (0.03, 0.125), (0.022, 0.135), (0.0, 0.135)], IRON, it, segs=12, c=c, rot=rot)
    tube(m, [(cx - 0.04, cy, cz + 0.118), (cx + 0.04, cy, cz + 0.118)], 0.005, IRON, it, segs=6, ulen=0.2)


def running_gear(k):
    m = k.mesh("cart_wheels")
    wheel(k, m, 2.12, 0.44, 0.535, seed=1)
    wheel(k, m, 2.12, 0.44, -1.775, seed=2)
    it = tile(k, "iron", "all")
    tube(m, [(2.12, 0.44, -1.86), (2.12, 0.44, 0.62)], 0.026, IRON, it, segs=10, ulen=0.4)
    f = k.mesh("cart_frame")
    S, C = k.S["dark"], k.S["cart"]
    for z in (0.36, -1.62):
        B(f, (2.06, 0.31, z - 0.04), (2.18, 0.50, z + 0.04), WD, S, bevel=0.006, axis=1)
        strap(k, f, (2.07, 0.40, z + 0.04), (2.17, 0.475, z + 0.044), "+z")
    for sx in (-1, 1):
        board(f, (2.12 + sx * 0.36, 0.035, 0.535), (0.16, 0.07, 0.10), WC, C, bevel=0.006, rot=mk.roll(sx * 0.42), axis=0)
    for z in (-1.05, -0.25):
        beam(f, (-2.46, 0.275, z), (-3.78, 0.86, z), 0.055, 0.06, WD, S, bevel=0.012, segs=2)
        strap(k, f, (-2.60, 0.255, z + 0.0275), (-2.44, 0.30, z + 0.0315), "+z")
    rope = tile(k, "cloth", "rope")
    wood = strip(k, "dark", "thin", 1)
    tube(m, [(-3.72, 0.845, -1.20), (-3.72, 0.845, -0.10)], 0.021, WD, wood, segs=10, ulen=0.5)
    for z in (-1.05, -0.25):
        for i in range(5):
            x = -3.745 + i * 0.012
            ring = [(x, 0.845 + 0.045 * math.sin(a), z + 0.045 * math.cos(a)) for a in [2 * PI * j / 10 for j in range(10)]]
            tube(m, ring, 0.0065, TOWEL, rope, segs=5, ulen=0.12, closed=True)
    for z in (-1.02, -0.28):
        beam(f, (-3.40, 0.70, z), (-3.52, 0.0, z + (0.10 if z > -0.6 else -0.10)), 0.04, 0.045, WD, S, bevel=0.005)
    beam(f, (-3.46, 0.33, -1.07), (-3.46, 0.33, -0.23), 0.03, 0.04, WD, S, bevel=0.004)
    coil = []
    for i in range(41):
        a = 2 * PI * i / 13.0
        rr = 0.105 + 0.006 * math.sin(i * 0.9)
        coil.append((-3.05 + 0.012 * (i / 40.0 - 0.5) + 0.01 * math.sin(i * 2.1), 0.38 + rr * math.sin(a) - 0.02, -0.215 + 0.004 * (i % 3) + rr * math.cos(a) * 0.25 + 0.03))
    tube(m, coil, 0.0085, TOWEL, rope, segs=6, ulen=0.14)


def noren(k):
    m = mk.Mesh("noren")
    rng = random.Random(77)
    zc = k.c["norenZ"]
    n_panels, pw, drop = 5, 0.72, 0.53
    top = k.plate_n - 0.09 - 0.052
    k.noren_top, k.noren_hem = top, top - drop
    x0 = -n_panels * pw / 2
    nu, nv = 10, 12
    join = 2
    pts, uvs, cols = [], [], []
    phases = [rng.uniform(0, 6.28) for _ in range(n_panels)]
    amps = [rng.uniform(0.012, 0.022) for _ in range(n_panels)]

    def point(p, s, t):
        open_t = max(0.0, (t - join / nv)) / (1 - join / nv)
        shrink = 1.0 - 0.045 * open_t ** 0.8
        xc = x0 + (p + 0.5) * pw
        x = xc + (s - 0.5) * pw * shrink
        fold = amps[p] * open_t * (math.sin(2 * PI * 1.25 * s + phases[p]) + 0.4 * math.sin(2 * PI * 2.6 * s + phases[p] * 1.7))
        lean = 0.012 * open_t * math.sin(phases[p] * 2.3)
        sag = 0.004 * math.sin(PI * s) * (1 - open_t)
        return (x, top - t * drop - sag * 0 + 0.004 * open_t * math.cos(2 * PI * 1.25 * s + phases[p]), zc + fold + lean)

    for p in range(n_panels):
        prow, puv, pcol = [], [], []
        for iv in range(nv + 1):
            t = iv / nv
            prow.append([point(p, iu / nu, t) for iu in range(nu + 1)])
            puv.append([((p + iu / nu) / n_panels, 1.0 - t) for iu in range(nu + 1)])
            pcol.append([t] * (nu + 1))
        grid(m, prow, puv, NOREN, flip=True, colors=pcol)
        for f in (0.16, 0.5, 0.84):
            xc = x0 + (p + f) * pw
            tw = 0.034
            loop = [(top, zc)] + [(top + 0.036 + 0.021 * math.sin(a), zc - 0.0005 + 0.021 * math.cos(a)) for a in [-0.1 + (PI + 0.2) * j / 6 for j in range(7)]] + [(top + 0.004, zc - 0.042)]
            rows = [[(xc - tw, y, z), (xc + tw, y, z)] for y, z in loop]
            ruv = [[((p + f - 0.04) / n_panels, 0.995), ((p + f + 0.04) / n_panels, 0.995)] for _ in loop]
            grid(m, rows, ruv, NOREN, flip=True, colors=[[0.0, 0.0] for _ in loop])
    ob = m.build(k.col, angle=180.0, weighted=False)
    k.count += m.tris
    rod = k.mesh("cart_frame")
    ry = top + 0.036
    pts, radii = [], []
    xx = -2.02
    i = 0
    while xx <= 2.021:
        pts.append((xx, ry + 0.003 * math.sin(xx * 1.3), zc - 0.021))
        radii.append(0.0185 if i % 4 == 2 else 0.016)
        xx += 0.08
        i += 1
    tube(rod, pts, radii, WC, strip(k, "cart", "thin", 2), segs=10, ulen=0.6)
    it = tile(k, "iron", "all")
    for x in (-1.92, -0.72, 0.0, 0.72, 1.92):
        hook = [(x, k.plate_n - 0.045, 1.965), (x, k.plate_n - 0.05, 1.99), (x, ry + 0.01, 2.004), (x, ry - 0.022, 1.998), (x, ry - 0.03, 1.979), (x, ry - 0.022, 1.958)]
        tube(rod, hook, 0.005, IRON, it, segs=6, ulen=0.2)
        bolt(k, rod, (x, k.plate_n - 0.045, 1.965), "+z", r=0.008)
    return ob


def anchors(k):
    c = k.c
    mk.empty(k.col, "owner_idle", (0.0, 0.0, c["ownerLaneZ"]))
    mk.empty(k.col, "owner_cook", tuple(c["cookSpot"]), yaw_angle=PI)
    mk.empty(k.col, "entry", (0.0, 0.0, c["norenZ"] + 0.55))
    col = mk.collider
    b = c["cartBody"]
    col(k.col, "col_cart", (b["minX"], 0.0, b["minZ"]), (b["maxX"], 1.05, c["counter"]["maxZ"] + 0.02))
    col(k.col, "col_wheel_back", (1.64, 0.0, -1.86), (2.60, 0.92, -1.68))
    col(k.col, "col_drawbar", (-3.82, 0.0, -1.22), (-2.60, 0.95, -0.08))
    col(k.col, "col_post_left", (-2.96, 0.0, 1.82), (-2.10, 2.2, 2.08))
    col(k.col, "col_post_right", (2.10, 0.0, 1.82), (2.96, 2.2, 2.12))
    col(k.col, "col_bucket", (2.62, 0.0, 0.84), (3.02, 0.5, 1.26))
    col(k.col, "col_gas", (-3.10, 0.0, -1.72), (-2.62, 0.9, -1.22))
    for i, x in enumerate(c["stoolX"]):
        col(k.col, "col_stool_%d" % i, (x - 0.17, 0.0, c["stoolZ"] - 0.17), (x + 0.17, c["seatHeight"], c["stoolZ"] + 0.17))
    cn = c["canopy"]
    n = 0
    for x in [-2.85 + i * 0.475 for i in range(13)]:
        mk.empty(k.col, "drip_%d" % n, (x, cn["eaveY"] - 0.015, cn["maxZ"] + 0.012), size=0.04)
        n += 1
    for x in [-2.7 + i * 0.9 for i in range(7)]:
        mk.empty(k.col, "drip_%d" % n, (x, cn["eaveY"] - 0.015, cn["minZ"] - 0.012), size=0.04)
        n += 1
    for x in (cn["minX"] - 0.01, cn["maxX"] + 0.01):
        for z in (cn["maxZ"] - 0.02, cn["minZ"] + 0.02):
            mk.empty(k.col, "drip_%d" % n, (x, cn["eaveY"] - 0.02, z), size=0.04)
            n += 1


def build(k):
    k.count = 0
    chassis(k)
    structure(k)
    roof(k)
    counter(k)
    walls(k)
    stools(k)
    running_gear(k)
    noren(k)
    anchors(k)
