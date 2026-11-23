"""Lived-in dressing along the walking line: signs, pots, crates, banners, the market arch.
Wall helpers draw in a facade frame (+U to the viewer's right, +Y up, +W out of the wall);
free-standing props draw in a yaw frame whose +W is the prop's front."""
import math
import random

from mathutils import Matrix, Vector

import kit
import parts as P
from kit import frame, text, tip
from parts import M

KERB = 0.1


def left(mb, z, x=-3.0):
    mb.push(frame((x, 0, z), (1, 0, 0)))


def right(mb, z, x=3.0):
    mb.push(frame((x, 0, z), (-1, 0, 0)))


def at(mb, x, z, yaw=0.0, y=0.0):
    mb.push(kit.yaw_frame((x, y, z), yaw))


def flat(mb, x0, z0, x1, z1, y, material):
    mb.quad((x0, y, z1), (x1, y, z1), (x1, y, z0), (x0, y, z0), material)


# ---------------------------------------------------------------- small props

def onggi(mb, o, s=1.0, lid=True):
    prof = [(0.0, 0.0), (0.11, 0.0), (0.175, 0.1), (0.21, 0.26), (0.2, 0.38), (0.15, 0.47), (0.13, 0.5), (0.15, 0.52)]
    mb.lathe([(r * s, y * s) for r, y in prof], M["onggi"], seg=14, origin=o)
    if lid:
        cap = [(0.165, 0.52), (0.17, 0.535), (0.1, 0.575), (0.035, 0.585), (0.035, 0.61), (0.0, 0.615)]
        mb.lathe([(r * s, y * s) for r, y in cap], M["onggi"], seg=14, origin=o)
    else:
        mb.lathe([(0.13 * s, 0.44 * s), (0.0, 0.44 * s)], M["dark"], seg=14, origin=o)


def basin(mb, o, r=0.3, h=0.2, material=None):
    material = material or M["p_red"]
    mb.lathe([(0, 0), (r * 0.72, 0), (r, h), (r + 0.018, h + 0.004), (r + 0.018, h + 0.014), (r, h + 0.014),
              (r * 0.985, h), (r * 0.72, 0.014), (0, 0.014)], material, seg=18, origin=o)


def leafball(mb, o, r, h, material):
    mb.lathe([(0, 0), (r * 0.7, h * 0.15), (r, h * 0.5), (r * 0.75, h * 0.85), (0, h)], material, seg=7, origin=o)


def foliage(mb, o, r, h, rnd, blades=9):
    """A clump: a few leaf masses for body and loose leaves for the outline."""
    x, y, z = o
    for k in range(5):
        a, d = rnd.uniform(0, 6.28), r * 0.55 * rnd.random()
        leafball(mb, (x + math.cos(a) * d, y + rnd.uniform(0, h * 0.35), z + math.sin(a) * d), r * rnd.uniform(0.45, 0.78), h * rnd.uniform(0.5, 0.85),
                 M["leaf"] if k % 2 else M["leaf2"])
    for k in range(blades):
        a = rnd.uniform(0, 6.28)
        lean, hh, wd = r * rnd.uniform(0.6, 1.35), h * rnd.uniform(0.55, 1.15), r * rnd.uniform(0.2, 0.32)
        base = Vector((x + math.cos(a) * r * 0.25, y + h * 0.12, z + math.sin(a) * r * 0.25))
        end = base + Vector((math.cos(a) * lean, hh, math.sin(a) * lean))
        side = Vector((-math.sin(a), 0, math.cos(a))) * wd
        mid = base.lerp(end, 0.5) + Vector((0, hh * 0.12, 0))
        mb.poly([base - side * 0.3, base + side * 0.3, mid + side, end, mid - side], M["leaf2"] if k % 3 else M["leaf"],
                uvs=[(0.4, 0), (0.6, 0), (1, 0.5), (0.5, 1), (0, 0.5)])


def pot(mb, o, r=0.11, h=0.2, material=None, plant="bush", seed=0, s=1.0):
    material = material or M["terracotta"]
    mb.lathe([(0, 0), (r * 0.68, 0), (r, h), (r + 0.012, h), (r + 0.012, h + 0.022), (r - 0.008, h + 0.022),
              (r - 0.01, h - 0.02), (0, h - 0.02)], material, seg=10, origin=o)
    x, y, z = o
    top = y + h
    rnd = random.Random(seed)
    if plant in ("bush", "flowers"):
        foliage(mb, (x, top - 0.03, z), r * 1.15 * s, 0.3 * s, rnd)
        if plant == "flowers":
            tone = M[rnd.choice(["p_red", "p_white", "p_yellow"])]
            for k in range(6):
                a, d = rnd.uniform(0, 6.28), r * rnd.uniform(0.3, 0.9)
                leafball(mb, (x + math.cos(a) * d, top + rnd.uniform(0.1, 0.22) * s, z + math.sin(a) * d), 0.026, 0.04, tone)
    elif plant == "blade":
        for k in range(8):
            a = rnd.uniform(0, 6.28)
            lean, hh, wd = rnd.uniform(0.04, 0.2), rnd.uniform(0.3, 0.56) * s, 0.03 * s
            base = Vector((x + math.cos(a) * r * 0.3, top - 0.02, z + math.sin(a) * r * 0.3))
            end = base + Vector((math.cos(a) * lean, hh, math.sin(a) * lean))
            side = Vector((-math.sin(a), 0, math.cos(a))) * wd
            mid = base.lerp(end, 0.55)
            mb.poly([base - side * 0.6, base + side * 0.6, mid + side, end, mid - side], M["leaf2"],
                    uvs=[(0.3, 0), (0.7, 0), (1, 0.55), (0.5, 1), (0, 0.55)])
    elif plant == "tree":
        mb.tube([(x, top - 0.02, z), (x + 0.02, top + 0.3 * s, z + 0.01), (x - 0.01, top + 0.55 * s, z)], [0.016, 0.012, 0.008], M["bark"], seg=5)
        foliage(mb, (x, top + 0.34 * s, z), 0.2 * s, 0.34 * s, rnd, blades=10)


def styro(mb, o, size=(0.5, 0.26, 0.34), yaw=0.0, crop="onion", seed=0):
    mb.push(kit.yaw_frame(o, yaw))
    a, h, b, t = size[0] / 2, size[1], size[2] / 2, 0.03
    mb.box((-a, 0, -b), (a, h, b), M["foam"], bevel=0.012, skip="Y")
    for (x0, z0, x1, z1) in ((-a, -b, a, -b + t), (-a, b - t, a, b), (-a, -b + t, -a + t, b - t), (a - t, -b + t, a, b - t)):
        flat(mb, x0, z0, x1, z1, h, M["foam"])
    flat(mb, -a + t, -b + t, a - t, b - t, h - 0.035, M["soil"])
    rnd = random.Random(seed)
    if crop == "onion":
        for k in range(12):
            x, z = rnd.uniform(-a + 0.06, a - 0.06), rnd.uniform(-b + 0.06, b - 0.06)
            hh = rnd.uniform(0.16, 0.32)
            mb.tube([(x, h - 0.035, z), (x + rnd.uniform(-0.03, 0.03), h + hh * 0.6, z + rnd.uniform(-0.03, 0.03)),
                     (x + rnd.uniform(-0.07, 0.07), h + hh, z + rnd.uniform(-0.07, 0.07))], [0.007, 0.006, 0.002], M["leaf2"], seg=4)
    else:
        for k in range(3):
            foliage(mb, (-a + 0.1 + k * (a - 0.1), h - 0.05, rnd.uniform(-0.04, 0.04)), 0.11, 0.16, rnd, blades=7)
    mb.pop()


def bag(mb, o, r=0.22, h=0.34, material=None, seed=0):
    rnd = random.Random(seed)
    prof = [(0, 0), (r * 0.8, 0.02), (r * rnd.uniform(0.95, 1.05), h * 0.3), (r * rnd.uniform(0.85, 1.0), h * 0.62),
            (r * 0.45, h * 0.9), (0.035, h), (0.05, h + 0.05), (0.0, h + 0.06)]
    mb.push(Matrix.Translation(Vector(o)) @ Matrix.Rotation(rnd.uniform(0, 3.1), 4, "Y") @ Matrix.Diagonal((1.0, 1.0, rnd.uniform(0.78, 1.0), 1.0)))
    mb.lathe(prof, material or M["p_white"], seg=9)
    mb.pop()


def sack(mb, o, yaw=0.0, material=None):
    mb.push(kit.yaw_frame(o, yaw) @ Matrix.Diagonal((1.0, 0.42, 0.62, 1.0)))
    mb.lathe([(0, 0), (0.2, 0.02), (0.3, 0.16), (0.3, 0.3), (0.2, 0.44), (0, 0.46)], material or M["cloth_sack"], seg=10)
    mb.pop()


def cartons(mb, o, n=5, size=(0.62, 0.036, 0.44), seed=0):
    rnd = random.Random(seed)
    x, y, z = o
    a, t, b = size[0] / 2, size[1], size[2] / 2
    for k in range(n):
        mb.push(kit.yaw_frame((x + rnd.uniform(-0.02, 0.02), y + k * t, z + rnd.uniform(-0.02, 0.02)), rnd.uniform(-0.07, 0.07)))
        mb.box((-a, 0, -b), (a, t - 0.005, b), M["cardboard"], bevel=0.004)
        mb.pop()
    mb.box((x - 0.008, y, z - b - 0.006), (x + 0.008, y + n * t + 0.004, z + b + 0.006), M["note"])
    mb.box((x - a - 0.006, y, z - 0.008), (x + a + 0.006, y + n * t + 0.004, z + 0.008), M["note"])


def cone(mb, o):
    x, y, z = o
    mb.box((x - 0.17, y, z - 0.17), (x + 0.17, y + 0.03, z + 0.17), M["p_orange"], bevel=0.008)
    mb.lathe([(0.12, 0.03), (0.095, 0.2)], M["p_orange"], seg=10, origin=o)
    mb.lathe([(0.095, 0.2), (0.075, 0.36)], M["p_white"], seg=10, origin=o)
    mb.lathe([(0.075, 0.36), (0.035, 0.66), (0.0, 0.665)], M["p_orange"], seg=10, origin=o)


def kettle(mb, o, s=1.0, yaw=0.0):
    mb.push(kit.yaw_frame(o, yaw) @ Matrix.Scale(s, 4))
    mb.lathe([(0, 0), (0.085, 0), (0.115, 0.035), (0.12, 0.1), (0.095, 0.155), (0.05, 0.175), (0.045, 0.185), (0.0, 0.19)], M["brass"], seg=12)
    mb.lathe([(0.012, 0.19), (0.02, 0.2), (0.012, 0.215), (0.0, 0.217)], M["dark"], seg=6)
    mb.tube([(0.1, 0.06, 0), (0.17, 0.1, 0), (0.2, 0.17, 0)], [0.022, 0.016, 0.011], M["brass"], seg=6)
    mb.tube([(math.cos(a) * 0.085, 0.165 + math.sin(a) * 0.1, 0) for a in [i * math.pi / 8 for i in range(9)]], 0.007, M["dark"], seg=4)
    mb.pop()


def drum(mb, o, material=None):
    mb.lathe([(0.0, 0), (0.28, 0), (0.29, 0.02), (0.29, 0.28), (0.3, 0.3), (0.29, 0.32), (0.29, 0.58), (0.3, 0.6), (0.29, 0.62),
              (0.29, 0.86), (0.3, 0.88), (0.28, 0.88), (0.27, 0.86), (0, 0.86)], material or M["drum"], seg=18, origin=o, tile=1.0)


def tyre(mb, o, R=0.24, r=0.085):
    prof = [(R + r * math.cos(t), r + r * math.sin(t)) for t in [-math.pi / 2 + i * math.pi / 5 for i in range(11)]]
    mb.lathe(prof, M["dark"], seg=16, origin=o)


def bench(mb, L=1.2, D=0.36, H=0.42, material=None):
    material = material or M["wood_mid"]
    for k in range(3):
        mb.box((-L / 2, H - 0.035, k * D / 3 + 0.004), (L / 2, H, (k + 1) * D / 3 - 0.004), material, tile=2.0, grain="x", bevel=0.006)
    for su in (-1, 1):
        for w in (0.04, D - 0.09):
            mb.box((su * (L / 2 - 0.1) - 0.025, 0, w), (su * (L / 2 - 0.1) + 0.025, H - 0.035, w + 0.05), M["wood_trim"], tile=2.0, grain="y", bevel=0.004)
        mb.box((su * (L / 2 - 0.1) - 0.02, H - 0.13, 0.09), (su * (L / 2 - 0.1) + 0.02, H - 0.04, D - 0.09), M["wood_trim"], tile=2.0, grain="z")
    for w in (0.05, D - 0.08):
        mb.box((-L / 2 + 0.12, H - 0.12, w), (L / 2 - 0.12, H - 0.04, w + 0.025), M["wood_trim"], tile=2.0, grain="x")


def firewood(mb, u0, u1, y0, rows=4, depth=0.33, seed=3):
    rnd = random.Random(seed)
    r0 = 0.058
    for row in range(rows):
        y = y0 + r0 + row * r0 * 1.74
        n = int((u1 - u0) / (2 * r0)) - (row % 2)
        for i in range(n):
            u = u0 + r0 + (row % 2) * r0 + i * 2 * r0 + rnd.uniform(-0.004, 0.004)
            rr, ln = r0 * rnd.uniform(0.8, 1.0), depth * rnd.uniform(0.85, 1.0)
            mb.tube([(u, y, 0.03), (u, y, 0.03 + ln)], rr, M["bark"], seg=7, caps=False)
            ph = rnd.uniform(0, 1)
            mb.poly([(u + math.cos(ph + k * 2 * math.pi / 7) * rr, y + math.sin(ph + k * 2 * math.pi / 7) * rr, 0.03 + ln) for k in range(7)],
                    M["cart_wood"], tile=0.35, off=(rnd.uniform(0, 1), rnd.uniform(0, 1)))
    top = y0 + rows * r0 * 1.74 + 0.1
    for u in (u0 - 0.04, u1 + 0.005):
        mb.box((u, y0, 0.14), (u + 0.035, top, 0.18), M["wood_trim"], tile=2.0, grain="y", bevel=0.004)


def ladder(mb, u, foot_w=0.52, h=3.0, wd=0.36, y0=0.0):
    rails = []
    for s in (-1, 1):
        a, b = Vector((u + s * wd / 2, y0, foot_w)), Vector((u + s * wd / 2, h, 0.07))
        mb.tube([a, b], 0.017, M["steel"], seg=4)
        rails.append((a, b))
    n = int(h / 0.3)
    for k in range(1, n):
        t = k / n
        mb.tube([rails[0][0].lerp(rails[0][1], t), rails[1][0].lerp(rails[1][1], t)], 0.011, M["steel"], seg=5)


def hose(mb, u, y, r=0.2, material=None):
    material = material or M["p_green"]
    mb.box((u - 0.03, y + r - 0.05, 0), (u + 0.03, y + r + 0.02, 0.14), M["iron"], bevel=0.005)
    for k in range(3):
        rr, w = r - k * 0.012, 0.035 + k * 0.03
        pts = [(u + math.cos(a) * rr, y + math.sin(a) * rr * 1.08 - 0.02 * k, w) for a in [i * 2 * math.pi / 14 for i in range(15)]]
        mb.tube(pts, 0.014, material, seg=5, caps=False)
    mb.tube([(u + r * 0.6, y - r * 0.8, 0.05), (u + r * 0.7, y - r * 1.5, 0.04), (u + r * 0.62, y - r * 2.1, 0.05)], 0.014, material, seg=5)


def pipes(mb, u, y0=0.0, seed=1):
    rnd = random.Random(seed)
    for i in range(6):
        du = i * 0.045
        mb.tube([(u + du, y0, 0.42 + rnd.uniform(-0.06, 0.06)), (u + du + rnd.uniform(-0.05, 0.05), rnd.uniform(2.1, 2.7), 0.05 + 0.03 * (i % 2))],
                rnd.choice([0.016, 0.02, 0.026]), M["steel"] if i % 3 else M["iron"], seg=6)


def hand_truck(mb, u, y0=0.0):
    for s in (-1, 1):
        mb.tube([(u + s * 0.17, y0 + 0.1, 0.26), (u + s * 0.17, y0 + 1.05, 0.07), (u + s * 0.17, y0 + 1.16, 0.12)], 0.014, M["p_red"], seg=5)
        mb.cyl((u + s * 0.2, y0 + 0.1, 0.29), (u + s * 0.25, y0 + 0.1, 0.29), 0.1, M["dark"], seg=12)
    for yy, w in ((0.35, 0.21), (0.68, 0.145), (1.0, 0.08)):
        mb.tube([(u - 0.17, y0 + yy, w), (u + 0.17, y0 + yy, w)], 0.011, M["p_red"], seg=5)
    mb.box((u - 0.18, y0 + 0.02, 0.26), (u + 0.18, y0 + 0.035, 0.52), M["steel"], bevel=0.004)


def brooms(mb, u, y0=KERB):
    P.broom(mb, (u, y0 + 0.02, 0.3), (u + 0.05, y0 + 1.35, 0.04))
    P.broom(mb, (u + 0.16, y0 + 0.02, 0.26), (u + 0.13, y0 + 1.25, 0.04))
    mb.tube([(u + 0.32, y0 + 0.05, 0.28), (u + 0.3, y0 + 1.3, 0.04)], 0.012, M["steel"], seg=5)
    mb.box((u + 0.22, y0, 0.24), (u + 0.42, y0 + 0.06, 0.33), M["p_blue"], bevel=0.01)


def plate(mb, u, y, body, wd=0.24, ht=0.1, face="p_blue", ink="white_ink"):
    mb.box((u - wd / 2, y - ht / 2, 0.0), (u + wd / 2, y + ht / 2, 0.012), M[face], bevel=0.003)
    text(mb, body, M[ink], (u, y, 0.0135), ht * 0.56, font="bold", maxw=wd * 0.84)


def notice_board(mb, u0, u1, y0, y1, seed=0):
    rnd = random.Random(seed)
    mb.box((u0, y0, 0.0), (u1, y1, 0.03), M["wood_trim"], tile=2.0, grain="x", bevel=0.006)
    mb.quad((u0 + 0.04, y0 + 0.04, 0.031), (u1 - 0.04, y0 + 0.04, 0.031), (u1 - 0.04, y1 - 0.04, 0.031), (u0 + 0.04, y1 - 0.04, 0.031), M["cardboard"])
    u = u0 + 0.14
    while u < u1 - 0.12:
        wd, ht = rnd.uniform(0.13, 0.2), rnd.uniform(0.16, 0.26)
        cy, tilt = rnd.uniform(y0 + 0.07 + ht / 2, y1 - 0.07 - ht / 2), rnd.uniform(-0.09, 0.09)
        c, s = math.cos(tilt), math.sin(tilt)
        pts = [(u + a * c - b * s, cy + a * s + b * c, 0.033) for (a, b) in ((-wd / 2, -ht / 2), (wd / 2, -ht / 2), (wd / 2, ht / 2), (-wd / 2, ht / 2))]
        mb.quad(*pts, M[rnd.choice(["note", "note", "note_yellow", "note_pink"])])
        u += wd + rnd.uniform(0.03, 0.09)
    P.poster(mb, u1 - 0.2, (y0 + y1) / 2, 0.3, seed % 4, w=0.034, tilt=0.03)


def fire_box(mb, u, y):
    mb.box((u, y, 0.0), (u + 0.46, y + 0.62, 0.15), M["p_red"], bevel=0.012)
    mb.box((u + 0.03, y + 0.03, 0.15), (u + 0.43, y + 0.59, 0.154), M["red_paint"])
    mb.box((u + 0.36, y + 0.26, 0.154), (u + 0.39, y + 0.36, 0.17), M["steel"], bevel=0.004)
    text(mb, "소화전", M["white_ink"], (u + 0.2, y + 0.44, 0.156), 0.085, font="bold", maxw=0.3)
    mb.push(tip((u + 0.23, y + 0.72, 0.0)))
    mb.lathe([(0.05, 0.0), (0.05, 0.03), (0.04, 0.055), (0.0, 0.065)], M["lamp_red"], seg=10)
    mb.pop()
    P.glow(mb, (u + 0.23, y + 0.72, 0.3), (1.0, 0.12, 0.08), 0.5, 2.2)


def milk_bag(mb, u, y):
    mb.box((u - 0.08, y - 0.2, 0.01), (u + 0.08, y, 0.07), M["cloth_green"], bevel=0.012)
    mb.tube([(u - 0.06, y, 0.03), (u - 0.03, y + 0.1, 0.02), (u + 0.03, y + 0.1, 0.02), (u + 0.06, y, 0.03)], 0.005, M["cloth_green"], seg=4)


def small_lantern(mb, u, y, w, kind, size=0.62):
    r, h = 0.17 * size, 0.42 * size
    material = M["lantern"] if kind == "red" else M["lantern_w"]
    prof = [(r * (0.5 + 0.5 * math.sin(math.pi * i / 8) ** 0.7), -h * i / 8) for i in range(9)]
    mb.lathe(prof[::-1], material, seg=10, origin=(u, y, w))
    mb.lathe([(r * 0.5, -0.012), (r * 0.54, 0.0), (r * 0.5, 0.018), (0.0, 0.018)], M["dark"], seg=8, origin=(u, y, w))
    mb.lathe([(0.0, -0.02), (r * 0.5, -0.02), (r * 0.54, 0.0), (r * 0.5, 0.012)], M["dark"], seg=8, origin=(u, y - h, w))
    mb.tube([(u, y + 0.1, w), (u, y + 0.018, w)], 0.005, M["dark"], seg=4)
    P.glow(mb, (u, y - h / 2, w + 0.05), P.RED if kind == "red" else P.PAPER, 0.5, 2.6)
    P.drip(mb, (u, y - h - 0.02, w))


# ---------------------------------------------------------------- signs

def lightbox(mb, name, lines, face="box_lit", h=1.12, wd=0.48, colour=(1.0, 0.86, 0.6), intensity=1.4):
    """A wheeled standing lightbox. lines: (text, glyph height, centre height 0..1, ink key)."""
    mb.box((-0.27, 0, -0.2), (0.27, 0.07, 0.2), M["dark"], bevel=0.015)
    mb.box((-wd / 2 - 0.02, 0.07, -0.085), (wd / 2 + 0.02, 0.09 + h, 0.085), M["iron"], bevel=0.02)
    for s in (1, -1):
        mb.push(frame((0, 0, s * 0.0865), (0, 0, s)))
        P.face_quad(mb, (-wd / 2, 0.11, 0), (wd / 2, 0.11, 0), (wd / 2, 0.05 + h, 0), (-wd / 2, 0.05 + h, 0), face)
        for (body, size, t, ink) in lines:
            text(mb, body, M[ink], (0, 0.11 + (h - 0.06) * t, 0.003), size, font="bold", maxw=wd * 0.86)
        mb.pop()
    P.light(mb, name, (0, 0.72, 0.0), colour, intensity, 4.5, 0.05)
    P.glow(mb, (0, 0.6, 0.5), colour, 0.9, 3.2)
    P.glow(mb, (0, 0.6, -0.5), colour, 0.9, 3.2)


def aframe(mb, lines, board="chalk", wd=0.5, h=0.86, spread=0.24):
    """lines: (text, glyph height, centre height 0..1, ink key)."""
    lean = math.atan2(spread - 0.02, h)
    for s in (1, -1):
        mb.push(kit.yaw_frame((0, 0.02, s * spread), 0.0 if s > 0 else math.pi) @ Matrix.Rotation(-lean, 4, "X"))
        mb.box((-wd / 2, 0, -0.014), (wd / 2, h, 0.01), M[board], bevel=0.003)
        for a in (-wd / 2, wd / 2 - 0.03):
            mb.box((a, -0.02, -0.016), (a + 0.03, h + 0.02, 0.016), M["wood_mid"], tile=2.0, grain="y", bevel=0.004)
        for y in (0.0, h - 0.03):
            mb.box((-wd / 2 + 0.03, y, -0.016), (wd / 2 - 0.03, y + 0.03, 0.016), M["wood_mid"], tile=2.0, grain="x", bevel=0.004)
        for (body, size, t, ink) in lines:
            text(mb, body, M[ink], (0, 0.05 + (h - 0.1) * t, 0.012), size, font="bold", maxw=wd * 0.78)
        mb.pop()


def barber_pole(mb, u, y, name):
    for yy in (y - 0.05, y + 0.62):
        mb.box((u - 0.04, yy, 0.0), (u + 0.04, yy + 0.03, 0.2), M["iron"], bevel=0.004)
        mb.lathe([(0.0, -0.035), (0.075, -0.035), (0.085, 0.0), (0.075, 0.035), (0.0, 0.035)], M["steel"], seg=12, origin=(u, yy + 0.015, 0.14))
    seg, rows, r = 12, 12, 0.062
    verts, faces = [], {0: [], 1: [], 2: []}
    for j in range(rows + 1):
        for k in range(seg):
            a = 2 * math.pi * k / seg
            verts.append((u + math.cos(a) * r, y + 0.6 * j / rows, 0.14 + math.sin(a) * r))
    for j in range(rows):
        for k in range(seg):
            k2 = (k + 1) % seg
            faces[((k + j) // 2) % 3].append((j * seg + k2, j * seg + k, (j + 1) * seg + k, (j + 1) * seg + k2))
    for idx, key in enumerate(("pole_red", "pole_white", "pole_blue")):
        mb.mesh_data(verts, faces[idx], M[key])
    P.light(mb, name, (u, y + 0.3, 0.14), (0.92, 0.9, 1.0), 0.9, 3.2, 0.25)


def nobori(mb, body, cloth="cloth_red", ink="white_ink", h=2.5, wd=0.4, ln=1.3):
    mb.box((-0.15, 0, -0.15), (0.15, 0.13, 0.15), M["concrete"], tile=3.0, bevel=0.02)
    mb.tube([(0, 0.1, 0), (0, h, 0)], 0.014, M["steel"], seg=6)
    mb.tube([(0, h - 0.07, 0), (wd + 0.05, h - 0.07, 0)], 0.008, M["steel"], seg=5)
    nu, nv = 4, 12
    top = h - 0.1
    verts = []
    for j in range(nv + 1):
        for i in range(nu + 1):
            fu, fv = i / nu, j / nv
            verts.append((0.03 + wd * fu, top - ln * fv, 0.012 * math.sin(fv * 7 + fu * 2.5) * fu))
    faces, uvs = [], []
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            faces.append((a, a + nu + 1, a + nu + 2, a + 1))
            uvs.append([(i / nu, 1 - j / nv), (i / nu, 1 - (j + 1) / nv), ((i + 1) / nu, 1 - (j + 1) / nv), ((i + 1) / nu, 1 - j / nv)])
    mb.mesh_data(verts, faces, M[cloth], uvs)
    for k in range(5):
        y = top - 0.06 - k * (ln - 0.12) / 4
        mb.tube([(0.0, y, 0.016), (0.035, y, 0.012), (0.035, y, -0.012), (0.0, y, -0.016)], 0.004, M["white_ink"], seg=4)
    for s in (1, -1):
        mb.push(frame((0.03 + wd / 2, 0, s * 0.018), (0, 0, s)))
        text(mb, body, M[ink], (0, top - ln / 2, 0), ln * 0.84, font="bold", vertical=True, maxw=wd * 0.66)
        mb.pop()
    P.drip(mb, (0.03 + wd * 0.5, top - ln, 0))


def banner(mb, z, body, y=3.3, x0=-2.15, x1=2.15, ht=0.62, sag=0.07):
    nu = 14
    verts, faces, uvs = [], [], []
    for j in range(2):
        for i in range(nu + 1):
            t = i / nu
            verts.append((x0 + (x1 - x0) * t, y + ht * j - sag * 4 * t * (1 - t), z + 0.015 * math.sin(t * 9)))
    for i in range(nu):
        faces.append((i, i + 1, nu + 2 + i, nu + 1 + i))
        uvs.append([(i / nu, 0), ((i + 1) / nu, 0), ((i + 1) / nu, 1), (i / nu, 1)])
    mb.mesh_data(verts, faces, M["cloth_cream"], uvs)
    for s in (1, -1):
        mb.push(frame(((x0 + x1) / 2, 0, z + s * 0.03), (0, 0, s)))
        text(mb, body, M["red_ink"], (0, y + ht / 2 - sag * 0.92, 0), ht * 0.46, font="bold", maxw=(x1 - x0) * 0.86)
        for yy in (y + 0.035 - sag * 0.92, y + ht - 0.065 - sag * 0.92):
            mb.quad((-(x1 - x0) * 0.4, yy, 0), ((x1 - x0) * 0.4, yy, 0), ((x1 - x0) * 0.4, yy + 0.03, 0), (-(x1 - x0) * 0.4, yy + 0.03, 0), M["red_ink"])
        mb.pop()
    for (xa, xb) in ((x0, -3.0), (x1, 3.0)):
        mb.tube([(xa, y + ht, z), (xb * 1.04, y + ht + 0.3, z)], 0.006, M["dark"], seg=4)
        mb.tube([(xa, y, z), (xb * 1.04, y - 0.15, z)], 0.006, M["dark"], seg=4)
    for t in (0.2, 0.5, 0.8):
        P.drip(mb, (x0 + (x1 - x0) * t, y - sag * 4 * t * (1 - t), z))


def arch(mb, z=4.36, half=2.86, y0=3.5, y1=4.24):
    for s in (-1, 1):
        x = s * half
        mb.box((x - 0.07, 0, z - 0.07), (x + 0.07, y1, z + 0.07), M["arch_paint"], tile=1.0, bevel=0.012)
        mb.box((x - 0.13, 0, z - 0.13), (x + 0.13, 0.05, z + 0.13), M["iron"], bevel=0.01)
        mb.tube([(x, y0 - 0.75, z), (x - s * 0.7, y0, z)], 0.022, M["arch_paint"], seg=6)
        P.COLS.append(("arch_%s" % ("l" if s < 0 else "r"), (x - 0.12, 0, z - 0.12), (x + 0.12, 3.4, z + 0.12), 0.0))
    for y in (y0, y1):
        mb.tube([(-half, y, z), (half, y, z)], 0.035, M["arch_paint"], seg=8)
    n = 8
    for i in range(n):
        xa, xb = -half + i * 2 * half / n, -half + (i + 1) * 2 * half / n
        if abs((xa + xb) / 2) < 1.3:
            continue
        a, b = ((xa, y0, z), (xb, y1, z)) if i % 2 == 0 else ((xa, y1, z), (xb, y0, z))
        mb.tube([a, b], 0.018, M["arch_paint"], seg=5)
    mb.box((-1.36, y0 - 0.03, z - 0.075), (1.36, y1 + 0.03, z + 0.075), M["arch_paint"], bevel=0.015)
    for s in (1, -1):
        mb.push(frame((0, 0, z + s * 0.0765), (0, 0, s)))
        mb.quad((-1.3, y0 + 0.03, 0), (1.3, y0 + 0.03, 0), (1.3, y1 - 0.03, 0), (-1.3, y1 - 0.03, 0), M["arch_board"])
        text(mb, "달빛골목", M["arch_text"], (0, (y0 + y1) / 2, 0.004), (y1 - y0) * 0.62, font="bold", maxw=2.2, depth=0.012)
        mb.pop()
        P.glow(mb, (0, (y0 + y1) / 2, z + s * 0.9), P.PAPER, 2.2, 5.5)
    k = 15
    for i in range(k):
        x = -half + 0.2 + i * (2 * half - 0.4) / (k - 1)
        p = (x, y1 + 0.035, z)
        mb.lathe([(0.012, 0.0), (0.02, 0.02), (0.02, 0.035)], M["dark"], seg=6, origin=p)
        mb.lathe([(0.02, 0.035), (0.04, 0.07), (0.04, 0.095), (0.0, 0.13)], M["bulb"], seg=8, origin=p)
    P.light(mb, "arch", (0, y1 + 0.1, z), (1.0, 0.72, 0.4), 2.4, 6.5, 0.1)
    for t in (-0.7, -0.35, 0.0, 0.35, 0.7):
        P.drip(mb, (t * half, y0 - 0.04, z))


def barricade(mb, name):
    for u in (-1.05, 1.05):
        for s in (-1, 1):
            mb.tube([(u, 1.0, 0), (u, 0, s * 0.32)], 0.02, M["yellow"], seg=6)
        mb.tube([(u, 0.3, -0.22), (u, 0.3, 0.22)], 0.012, M["yellow"], seg=5)
    n = 10
    for row, y in enumerate((0.78, 0.44)):
        for i in range(n):
            ua, ub = -1.3 + i * 2.6 / n, -1.3 + (i + 1) * 2.6 / n
            mb.box((ua, y, 0.02), (ub, y + 0.2, 0.05), M["yellow" if (i + row) % 2 == 0 else "dark"], bevel=0.003, skip="xX" if 0 < i < n - 1 else "")
    mb.box((-0.42, 1.02, 0.0), (0.42, 1.44, 0.03), M["p_white"], bevel=0.006)
    text(mb, "계단 보수공사", M["ink"], (0, 1.32, 0.032), 0.1, font="bold", maxw=0.74)
    text(mb, "통행금지", M["red_ink"], (0, 1.15, 0.032), 0.15, font="bold", maxw=0.74)
    mb.lathe([(0.045, 0.0), (0.05, 0.03), (0.035, 0.08), (0.0, 0.09)], M["amber"], seg=10, origin=(1.05, 1.02, 0))
    mb.box((1.0, 0.96, -0.05), (1.1, 1.02, 0.05), M["dark"], bevel=0.006)
    P.light(mb, name, (1.05, 1.07, 0.0), (1.0, 0.5, 0.08), 1.1, 4.0, 0.9)


def noren(mb, u0, u1, y, drop=0.44, body="선술집"):
    mb.tube([(u0 - 0.08, y + 0.02, 0.1), (u1 + 0.08, y + 0.02, 0.1)], 0.012, M["wood_mid"], seg=6)
    n = len(body)
    step = (u1 - u0) / n
    for i, ch in enumerate(body):
        a, b = u0 + i * step + 0.012, u0 + (i + 1) * step - 0.012
        verts, faces, uvs = [], [], []
        for j in range(4):
            for q in range(3):
                fu, fv = q / 2, j / 3
                verts.append((a + (b - a) * fu, y - drop * fv, 0.1 + 0.014 * math.sin(fu * 3.1 + i) * fv))
        for j in range(3):
            for q in range(2):
                c = j * 3 + q
                faces.append((c, c + 3, c + 4, c + 1))
                uvs.append([(q / 2, 1 - j / 3), (q / 2, 1 - (j + 1) / 3), ((q + 1) / 2, 1 - (j + 1) / 3), ((q + 1) / 2, 1 - j / 3)])
        mb.mesh_data(verts, faces, M["cloth_indigo"], uvs)
        text(mb, ch, M["white_ink"], ((a + b) / 2, y - drop * 0.52, 0.118), drop * 0.5, font="myungjo")


# ---------------------------------------------------------------- placement

def build(coll, colour):
    MB = kit.MB

    # ---- left side, far to near
    mb = MB("dress_left")
    left(mb, 26.4)
    P.sign_board(mb, 2.3, 4.3, 2.3, 2.68, "은하미용실", face="sign_pink", ink="red_ink", depth=0.07)
    P.glow(mb, (3.3, 2.3, 0.7), (1.0, 0.6, 0.62), 1.6, 4.0)
    barber_pole(mb, 0.5, 1.32, "barber")
    onggi(mb, (1.82, KERB, 0.2), 0.9)
    onggi(mb, (2.12, KERB, 0.17), 0.66)
    basin(mb, (2.02, 0.0, 0.62), 0.27, 0.19)
    styro(mb, (0.42, 0.0, 0.52), yaw=0.1, seed=4)
    plate(mb, 1.86, 2.2, "달빛길 21")
    milk_bag(mb, 0.62, 1.25)
    pot(mb, (4.14, KERB, 0.2), 0.12, 0.22, plant="blade", seed=3)
    mb.pop()
    P.COLS.append(("salon_pots", (-2.75, 0, 24.1), (-2.1, 0.6, 24.7), 0.0))
    P.COLS.append(("salon_styro", (-2.75, 0, 25.7), (-2.2, 0.5, 26.25), 0.0))

    left(mb, 21.2)
    mb.push(Matrix.Translation((2.3, KERB, 0.02)))
    bench(mb, 1.25, 0.28, 0.4)
    mb.pop()
    pot(mb, (1.95, KERB + 0.4, 0.16), 0.08, 0.13, plant="flowers", seed=5, s=0.7)
    pot(mb, (4.3, KERB, 0.18), 0.13, 0.24, plant="tree", seed=6)
    pot(mb, (4.62, KERB, 0.16), 0.1, 0.17, plant="bush", seed=7)
    plate(mb, 1.72, 2.2, "달빛길 17")
    notice_board(mb, 4.68, 5.14, 1.2, 1.9, seed=2)
    mb.pop()
    at(mb, -2.2, 19.42, 0.28)
    lightbox(mb, "lightbox_cafe", [("달빛다방", 0.085, 0.86, "red_ink"), ("커피", 0.15, 0.6, "ink"), ("쌍화차", 0.11, 0.36, "ink"), ("2,000", 0.1, 0.14, "red_ink")])
    mb.pop()
    P.COLS.append(("lightbox_cafe", (-2.5, 0, 19.15), (-1.9, 1.3, 19.7), 0.0))

    for i, (x, z, r, h, key) in enumerate(((-3.2, 15.42, 0.22, 0.34, "p_white"), (-3.52, 15.62, 0.24, 0.36, "p_white"), (-3.28, 15.82, 0.2, 0.3, "bag_blue"),
                                           (-3.34, 15.58, 0.18, 0.28, "p_white"))):
        bag(mb, (x, 0.02 + (0.3 if i == 3 else 0), z), r, h, M[key], seed=i)
    cone(mb, (-2.86, KERB, 15.95))
    cartons(mb, (-3.75, 0.02, 15.75), 6, seed=2)

    left(mb, 15.2, x=-3.1)
    fire_box(mb, 0.02, 0.95)
    P.proj_sign(mb, 4.86, 3.0, 4.25, "세탁", face="box_cool", ink="blue_ink", reach=0.5, name="sign_wash", colour=(0.75, 0.88, 1.0))
    plate(mb, 0.25, 2.3, "달빛길 13")
    for k, key in enumerate(("p_yellow", "p_yellow", "p_blue")):
        P.crate(mb, (3.2 + (0.03 if k == 1 else 0), KERB + k * 0.31, 0.26), size=(0.44, 0.3, 0.33), material=M[key], yaw=0.05 * k, bottles=k == 2)
    mb.pop()

    left(mb, 10.2)
    for i in range(5):
        small_lantern(mb, 0.45 + i * 0.5, 2.5, 0.8, "red" if i % 2 == 0 else "white")
    mb.tube([(0.3, 2.6, 0.8), (2.6, 2.6, 0.8)], 0.006, M["dark"], seg=4)
    P.light(mb, "lantern_row", (1.45, 2.37, 0.8), (1.0, 0.5, 0.26), 2.0, 5.0, 0.25)
    noren(mb, 3.42, 4.88, 2.08)
    mb.push(Matrix.Translation((1.75, KERB, 0.01)))
    bench(mb, 1.3, 0.3, 0.42)
    mb.pop()
    kettle(mb, (1.35, KERB + 0.42, 0.16), 1.0, yaw=0.6)
    kettle(mb, (1.68, KERB + 0.42, 0.17), 0.86, yaw=-0.3)
    basin(mb, (2.12, KERB + 0.42, 0.16), 0.13, 0.06, M["brass"])
    plate(mb, 5.05, 2.25, "달빛길 9")
    milk_bag(mb, 3.32, 1.3)
    mb.pop()
    at(mb, -2.3, 7.5, 0.2)
    aframe(mb, [("오늘의 안주", 0.07, 0.88, "white_ink"), ("파전", 0.13, 0.64, "note_yellow"), ("어묵탕", 0.11, 0.4, "white_ink"), ("막걸리", 0.11, 0.17, "white_ink")])
    mb.pop()
    P.COLS.append(("tavern_board", (-2.58, 0, 7.2), (-2.02, 0.9, 7.8), 0.0))
    at(mb, -2.84, 4.68, 0.0)
    nobori(mb, "라멘")
    mb.pop()
    mb.build(coll, colour)

    # ---- right side, near to far
    mb = MB("dress_right")
    right(mb, 4.5)
    ladder(mb, 2.36, foot_w=0.3, h=2.55, y0=KERB)
    hose(mb, 5.02, 1.55)
    for k in range(4):
        basin(mb, (4.5, KERB + k * 0.055, 0.2 + 0.004 * k), 0.24 - 0.004 * k, 0.17, M["p_red"] if k < 3 else M["p_blue"])
    for k in range(3):
        P.bucket(mb, (3.95, KERB + k * 0.085, 0.19), M["p_blue"] if k < 2 else M["p_yellow"])
    plate(mb, 2.36, 2.3, "달빛길 8")
    mb.pop()
    at(mb, 2.84, 4.62, 0.0)
    nobori_flip(mb, "라멘")
    mb.pop()

    right(mb, 9.8)
    firewood(mb, 3.0, 4.9, KERB)
    milk_bag(mb, 0.52, 1.2)
    plate(mb, 0.42, 2.2, "달빛길 12")
    brooms(mb, 2.36)
    pot(mb, (5.3, KERB, 0.17), 0.14, 0.22, plant="blade", seed=22)
    mb.pop()

    mb.push(kit.yaw_frame((2.42, 2.55, 15.8), -0.64))
    mb.tube([(0, 0, 0.1), (0, 0.1, 0.42)], 0.012, M["iron"], seg=5)
    mb.push(tip((0, 0.1, 0.43)) @ Matrix.Scale(0.72, 4))
    mb.lathe([(0.0, -0.02), (0.29, -0.012), (0.3, 0.0), (0.31, 0.02), (0.27, 0.035)], M["p_orange"], seg=18)
    mb.lathe([(0.27, 0.03), (0.2, 0.05), (0.1, 0.064), (0.0, 0.07)], M["steel"], seg=18)
    mb.pop()
    mb.pop()
    mb.push(kit.yaw_frame((2.42, 0, 15.8), -0.5))
    mb.box((-0.18, 1.5, 0.15), (0.18, 1.95, 0.165), M["p_white"], bevel=0.004)
    text(mb, "주차금지", M["red_ink"], (0, 1.78, 0.167), 0.085, font="bold", maxw=0.3)
    text(mb, "소방도로", M["ink"], (0, 1.6, 0.167), 0.06, font="bold", maxw=0.3)
    mb.pop()
    bag(mb, (3.2, 0.02, 15.62), 0.22, 0.34, M["p_white"], seed=9)
    bag(mb, (3.5, 0.02, 15.9), 0.2, 0.3, M["bag_blue"], seed=10)
    tyre(mb, (3.25, 0.02, 16.0))

    right(mb, 16.2, x=3.2)
    drum(mb, (0.75, 0.0, 0.85))
    P.COLS.append(("drum", (2.02, 0, 16.62), (2.68, 0.9, 17.28), 0.0))
    pipes(mb, 0.02, KERB)
    hand_truck(mb, 2.2, KERB)
    tyre(mb, (3.1, KERB, 0.3), 0.22, 0.08)
    tyre(mb, (3.1, KERB + 0.16, 0.3), 0.22, 0.08)
    plate(mb, 3.86, 2.2, "달빛길 16")
    mb.pop()

    right(mb, 21.4)
    for i, (du, r, h, plant) in enumerate(((1.05, 0.11, 0.2, "bush"), (1.38, 0.14, 0.25, "blade"), (1.74, 0.1, 0.17, "flowers"), (2.05, 0.12, 0.22, "tree"), (2.42, 0.1, 0.18, "flowers"), (2.7, 0.13, 0.2, "bush"))):
        pot(mb, (du, KERB, 0.17 + 0.03 * (i % 2)), r, h, plant=plant, seed=30 + i)
    styro(mb, (2.3, 0.0, 0.55), yaw=0.06, crop="lettuce", seed=8)
    cartons(mb, (3.2, KERB, 0.19), 5, size=(0.46, 0.036, 0.3), seed=5)
    for k, key in enumerate(("p_blue", "p_yellow")):
        P.crate(mb, (4.82, KERB + k * 0.31, 0.2), size=(0.44, 0.3, 0.33), material=M[key], yaw=-0.04 * k)
    plate(mb, 2.95, 2.2, "달빛길 22")
    milk_bag(mb, 3.52, 1.2)
    mb.pop()
    at(mb, 2.25, 24.5, -0.2)
    aframe(mb, [("주차금지", 0.12, 0.7, "red_ink"), ("장미빌라", 0.07, 0.3, "ink")], board="p_white", wd=0.46, h=0.7, spread=0.2)
    mb.pop()
    P.COLS.append(("villa_board", (1.95, 0, 24.2), (2.55, 0.8, 24.8), 0.0))
    P.COLS.append(("villa_styro", (2.15, 0, 23.4), (2.75, 0.5, 24.0), 0.0))
    mb.build(coll, colour)

    # ---- across the alley
    mb = MB("dress_overhead")
    banner(mb, 11.6, "뜨끈한 라멘 한 그릇 · 밤비 라멘")
    arch(mb)
    at(mb, 0.0, 26.28, math.pi)
    barricade(mb, "barricade")
    mb.pop()
    cone(mb, (-1.75, 0.0, 26.15))
    cone(mb, (1.8, 0.0, 26.2))
    mb.build(coll, colour)

    # ---- the pocket around the cart
    mb = MB("dress_pocket")
    onggi(mb, (-4.62, 0.0, -1.35), 1.15)
    onggi(mb, (-4.2, 0.0, -1.05), 0.82)
    onggi(mb, (-4.7, 0.0, -0.82), 0.68, lid=False)
    P.COLS.append(("onggi", (-4.95, 0, -1.65), (-3.95, 0.8, -0.55), 0.0))
    mb.push(frame((5.15, 0, -3.4), (-1, 0, 0)))
    mb.push(Matrix.Translation((2.4, 0.0, 0.2)))
    bench(mb, 1.5, 0.4, 0.42)
    mb.pop()
    kettle(mb, (1.95, 0.42, 0.42), 0.9, yaw=1.0)
    plate(mb, 6.62, 2.2, "달빛길 3")
    mb.pop()
    # The bench is as high as its seat, so a guest can hop up and stand on it; the kettle on its far end stands up out of it.
    P.COLS.append(("pocket_bench", (4.5, 0, -1.8), (5.15, 0.42, -0.2), 0.0))
    P.COLS.append(("pocket_kettle", (4.6, 0.42, -1.6), (4.88, 0.62, -1.3), 0.0))
    mb.push(frame((-5.15, 0, 4.5), (1, 0, 0)))
    for k, key in enumerate(("p_yellow", "p_yellow", "p_red")):
        P.crate(mb, (3.3, 0.0 + k * 0.31, 0.42), size=(0.44, 0.3, 0.33), material=M[key], yaw=0.04 * k, bottles=k == 2)
    P.crate(mb, (2.8, 0.0, 0.45), size=(0.44, 0.3, 0.33), material=M["p_blue"], yaw=0.4)
    plate(mb, 4.25, 2.3, "달빛길 5")
    notice_board(mb, 6.8, 7.55, 1.15, 1.85, seed=7)
    mb.pop()
    P.COLS.append(("shop_stack", (-5.15, 0, 0.9), (-4.45, 1.1, 2.0), 0.0))
    mb.push(frame((-5.15, 0, -3.4), (0, 0, 1)))
    for i, (du, w, yaw) in enumerate(((5.6, 0.3, 0.0), (5.95, 0.34, 0.3), (5.75, 0.3, 1.2))):
        sack(mb, (du, 0.0 + (0.19 if i == 2 else 0), w + 0.14), yaw)
    plate(mb, 6.95, 2.3, "달빛길 1")
    mb.pop()
    mb.build(coll, colour)


def nobori_flip(mb, body):
    """A nobori whose cloth hangs to the pole's left, for the right-hand kerb."""
    mb.push(kit.yaw_frame((0, 0, 0), math.pi))
    nobori(mb, body)
    mb.pop()
