"""Lanterns, bulbs, sign, menu plaques, yard props, the Tripo props and the practical lights."""
import glob
import math
import os
import random

import bpy
import numpy as np
from mathutils import Matrix

import meshkit as mk
from meshkit import beam, board, grid, lathe, quad, tube
from parts_frame import AX, B, BRASS, IRON, SIGN, STEEL, TOWEL, WC, WD, WP, bolt, peg, strap, strip, tile, under

LANT, BULB, GLASS, PUDDLE = "M_paper_lantern", "M_emit_bulb", "M_glass", "M_puddle"
PI = math.pi


def lantern_profile(r, h, ribs, sag, pinch=0.36, power=2.2):
    prof = []
    n = ribs * 2
    for i in range(n + 1):
        t = i / n
        rr = r * (1.0 - pinch * abs(2 * t - 1) ** power)
        if i % 2 == 1:
            rr -= sag
        prof.append((rr, -h * (1 - t)))
    return prof


def big_lantern(k):
    x, z = 2.35, k.c["norenZ"]
    hook_y = k.plate_n - 0.09
    top = hook_y - 0.075
    h, r = 0.52, 0.215
    m = mk.Mesh("lantern_big")
    lathe(m, lantern_profile(r, h, 20, 0.0045), LANT, tile(k, "lantern", "big"), segs=32, c=(x, top, z), urep=-1.0, uoff=0.75, vmode="y")
    ob = m.build(k.col, angle=70.0, weighted=False, origin=(x, hook_y, z))
    k.count += m.tris
    cap = mk.Mesh("cap_big", grain="x")
    S = k.S["dark"]
    rect = strip(k, "dark", "narrow", 0)
    rc = r * (1 - 0.36)
    lathe(cap, [(0.0, 0.036), (rc - 0.02, 0.036), (rc + 0.008, 0.03), (rc + 0.012, 0.004), (rc + 0.004, -0.004), (rc - 0.004, 0.0)], WD, rect, segs=24, c=(x, top, z))
    lathe(cap, [(rc - 0.004, 0.0), (rc + 0.004, 0.004), (rc + 0.012, -0.004), (rc + 0.008, -0.03), (rc - 0.02, -0.036), (0.0, -0.036)], WD, rect, segs=24, c=(x, top - h, z))
    it = tile(k, "iron", "all")
    arc = [(x + 0.07 * math.cos(a), top + 0.036 + 0.05 * math.sin(a), z) for a in [PI * j / 8 for j in range(9)]]
    tube(cap, arc, 0.004, IRON, it, segs=6, ulen=0.2)
    tube(cap, [(x, top + 0.086, z), (x, hook_y - 0.006, z)], 0.003, IRON, it, segs=5, ulen=0.2)
    rope = tile(k, "cloth", "rope")
    tube(cap, [(x, top - h - 0.036, z), (x, top - h - 0.075, z)], 0.003, WD, rect, segs=5, ulen=0.08)
    lathe(cap, [(0.0, 0.0), (0.011, -0.004), (0.013, -0.014), (0.009, -0.022), (0.0, -0.024)], WD, rect, segs=10, c=(x, top - h - 0.073, z))
    cap.build(k.col, angle=50.0, parent=ob, origin=(x, hook_y, z))
    k.count += cap.tris
    f = k.mesh("cart_frame")
    tube(f, [(x, hook_y + 0.004, z - 0.035), (x, hook_y - 0.012, z - 0.03), (x, hook_y - 0.02, z - 0.012), (x, hook_y - 0.012, z + 0.004), (x, hook_y - 0.002, z)], 0.004, IRON, it, segs=6, ulen=0.2)
    k.light("light_lantern_big", (x, top - h / 2, z), (1.0, 0.36, 0.16), 5.0, 8.0, flicker=0.12, shadow=1)


def lantern_string(k):
    z = 2.378
    xs = [-2.75 + i * 0.55 for i in range(11)]
    f = k.mesh("cart_frame")
    it = tile(k, "iron", "all")
    base = 2.218
    pts = []
    n = 110
    for i in range(n + 1):
        x = -2.95 + 5.9 * i / n
        ph = (x - xs[0]) / 0.55
        pts.append((x, base - 0.016 * (0.5 + 0.5 * math.cos(2 * PI * ph)), z))
    tube(f, pts, 0.003, IRON, it, segs=5, ulen=0.3)
    for i in range(12):
        x = -3.025 + i * 0.55
        if abs(x) < 2.98:
            bolt(k, f, (x, base + 0.002, z - 0.008), "+z", r=0.005, out=0.01)
    S = k.S["dark"]
    rect = strip(k, "dark", "thin", 0)
    rng = random.Random(9)
    for i, x in enumerate(xs):
        hang = base - 0.016
        top = hang - 0.03 - rng.uniform(0, 0.012)
        h, r = 0.135, 0.057
        m = mk.Mesh("lantern_s%d" % i)
        lathe(m, lantern_profile(r, h, 8, 0.002, pinch=0.42, power=2.0), LANT, tile(k, "lantern", "small%d" % (i % 2)), segs=14, c=(x, top, z), urep=1.0, uoff=rng.random(), vmode="y")
        ob = m.build(k.col, angle=70.0, weighted=False, origin=(x, hang, z))
        k.count += m.tris
        cap = mk.Mesh("cap_s%d" % i, grain="x")
        rc = r * (1 - 0.42)
        lathe(cap, [(0.0, 0.012), (rc, 0.012), (rc + 0.004, 0.0), (rc - 0.002, -0.002)], WD, rect, segs=10, c=(x, top, z))
        lathe(cap, [(rc - 0.002, 0.002), (rc + 0.004, 0.0), (rc, -0.012), (0.0, -0.012)], WD, rect, segs=10, c=(x, top - h, z))
        tube(cap, [(x, top + 0.012, z), (x, hang, z)], 0.0018, WD, rect, segs=4, ulen=0.2, caps=False)
        cap.build(k.col, angle=50.0, parent=ob, origin=(x, hang, z))
        k.count += cap.tris
    for i, x in enumerate((-2.2, -0.75, 0.75, 2.2)):
        k.light("light_string_%d" % i, (x, 2.09, z + 0.02), (1.0, 0.44, 0.2), 1.3, 3.5, flicker=0.1)


def bulbs(k):
    m = k.mesh("dressing")
    it = tile(k, "iron", "all")
    br = tile(k, "brass", "all")
    spots = [("light_bulb_counter_0", -1.4, 1.94, 0.56, 3.2, 0), ("light_bulb_counter_1", 0.0, 1.90, 0.56, 3.4, 1), ("light_bulb_counter_2", 1.4, 1.95, 0.56, 3.2, 0),
             ("light_bulb_kitchen_0", -0.95, 2.02, -0.86, 2.8, 0), ("light_bulb_kitchen_1", 1.2, 2.0, -0.86, 2.8, 0)]
    tops = []
    for name, x, y, z, power, shadow in spots:
        ceil = under(k, z) + 0.02
        tops.append((x, ceil, z))
        tube(m, [(x, ceil, z), (x + 0.004, (ceil + y) / 2 + 0.05, z), (x, y + 0.085, z)], 0.0035, IRON, it, segs=5, ulen=0.3, caps=False)
        lathe(m, [(0.0, 0.088), (0.012, 0.088), (0.018, 0.078), (0.018, 0.045), (0.015, 0.04), (0.0, 0.04)], BRASS, br, segs=12, c=(x, y, z))
        lathe(m, [(0.013, 0.042), (0.016, 0.03), (0.03, 0.006), (0.034, -0.012), (0.03, -0.03), (0.018, -0.042), (0.0, -0.046)], BULB, (0, 0, 1, 1), segs=14, c=(x, y, z))
        k.light(name, (x, y - 0.085, z), (1.0, 0.70, 0.40), power, 6.0, flicker=0.04, shadow=shadow)
    for a, b in ((0, 1), (1, 2), (3, 4), (1, 3)):
        pa, pb = np.array(tops[a]), np.array(tops[b])
        pts = []
        for i in range(13):
            t = i / 12
            p = pa + (pb - pa) * t
            p[1] -= 0.05 * math.sin(PI * t)
            pts.append(tuple(p))
        tube(m, pts, 0.003, IRON, it, segs=4, ulen=0.3, caps=False)
    for (x, y, z) in tops:
        lathe(m, [(0.0, 0.0), (0.022, 0.0), (0.022, -0.014), (0.006, -0.02), (0.0, -0.02)], PORC_WHITE[0], PORC_WHITE[1], segs=10, c=(x, y + 0.004, z))


PORC_WHITE = ("M_porcelain_bowl", (0.3, 0.02, 0.7, 0.1))


def sign(k):
    m = k.mesh("dressing")
    x, z = -2.35, k.c["norenZ"]
    hook_y = k.plate_n - 0.09
    w, h = 0.42, 0.557
    cy = hook_y - 0.15 - h / 2
    rot = mk.roll(0.012)
    board(m, (x, cy, z), (w, h, 0.024), WD, k.S["dark"], bevel=0.005, rot=rot, axis=1)
    hw, hh = w / 2 - 0.008, h / 2 - 0.008
    pts = [np.array((x, cy, z)) + rot @ np.array(q) for q in ((-hw, -hh, 0.0128), (hw, -hh, 0.0128), (hw, hh, 0.0128), (-hw, hh, 0.0128))]
    quad(m, pts, SIGN, tile(k, "sign", "sign"))
    rope = tile(k, "cloth", "rope")
    it = tile(k, "iron", "all")
    for sx in (-1, 1):
        p = np.array((x, cy, z)) + rot @ np.array((sx * (w / 2 - 0.05), h / 2, 0.0))
        tube(m, [tuple(p), (p[0], hook_y - 0.004, z - 0.02)], 0.005, TOWEL, rope, segs=6, ulen=0.08)
        lathe(m, [(0.0, 0.0), (0.011, 0.0), (0.011, 0.008), (0.0, 0.01)], IRON, it, segs=8, c=(p[0], p[1] - 0.012, z + 0.0125), rot=AX["+z"])
    lx, lz = x, z + 0.24
    arm = [(lx, hook_y + 0.05, z - 0.035), (lx, hook_y + 0.085, z + 0.04), (lx, hook_y + 0.085, z + 0.18), (lx, hook_y + 0.045, lz), (lx, hook_y + 0.0, lz)]
    tube(m, arm, 0.006, IRON, it, segs=6, ulen=0.3)
    lathe(m, [(0.012, 0.0), (0.02, -0.01), (0.075, -0.05), (0.078, -0.056), (0.07, -0.05), (0.016, -0.012), (0.0, -0.012)], IRON, it, segs=18, c=(lx, hook_y + 0.004, lz))
    lathe(m, [(0.012, -0.012), (0.024, -0.03), (0.026, -0.045), (0.018, -0.058), (0.0, -0.062)], BULB, (0, 0, 1, 1), segs=12, c=(lx, hook_y + 0.004, lz))
    k.light("light_sign", (lx, hook_y - 0.11, lz + 0.03), (1.0, 0.8, 0.55), 1.0, 3.0, flicker=0.03)


def plaques(k):
    m = k.mesh("dressing")
    f = k.mesh("cart_frame")
    rng = random.Random(13)
    w, h, t = 0.17, 0.48, 0.018
    zc = -1.648
    rail_y = k.plate_b - 0.12 - 0.03
    B(f, (-1.20, rail_y - 0.014, -1.668), (1.20, rail_y + 0.014, -1.64), WD, k.S["dark"], bevel=0.003)
    rope = tile(k, "cloth", "rope")
    k.plaque_x = []
    for i, dish in enumerate(k.dishes):
        x = -1.0 + i * 0.5
        cy = rail_y - 0.055 - h / 2 + rng.uniform(-0.006, 0.006)
        ang = rng.uniform(-0.02, 0.02)
        rot = mk.roll(ang)
        c = np.array((x, cy, zc))
        p = mk.Mesh("menu_" + dish, grain="y")
        board(p, c, (w, h, t), WD, k.S["dark"], bevel=0.004, rot=rot, axis=1, rng=rng)
        hw, hh = w / 2 - 0.007, h / 2 - 0.007
        pts = [c + rot @ np.array(q) for q in ((-hw, -hh, t / 2 + 0.0007), (hw, -hh, t / 2 + 0.0007), (hw, hh, t / 2 + 0.0007), (-hw, hh, t / 2 + 0.0007))]
        quad(p, pts, WP, (0.0, 0.0, 1.0, 1.0))
        p.build(k.col, angle=50.0, origin=tuple(c))
        k.count += p.tris
        nail = (x + rng.uniform(-0.01, 0.01), rail_y, -1.64)
        peg(k, m, nail, "+z", r=0.005, out=0.012)
        for sx in (-1, 1):
            q = c + rot @ np.array((sx * (w / 2 - 0.028), h / 2 - 0.004, 0.0))
            tube(m, [tuple(q), (nail[0], nail[1] + 0.002, nail[2] + 0.008)], 0.0028, TOWEL, rope, segs=5, ulen=0.05, caps=False)
        k.plaque_x.append(x)


def bucket(k):
    m = k.mesh("dressing")
    C = k.S["cart"]
    rng = random.Random(17)
    cx, cz = 2.80, 1.05
    n, h = 14, 0.30
    r0, r1 = 0.145, 0.178
    for i in range(n):
        a = 2 * PI * i / n
        d = np.array((math.cos(a), 0.0, math.sin(a)))
        p0 = np.array((cx, 0.012, cz)) + d * r0
        p1 = np.array((cx, h + rng.uniform(-0.004, 0.004), cz)) + d * r1
        beam(m, p0, p1, 2 * PI * (r0 + r1) / 2 / n - 0.002, 0.014, WC, C, bevel=0.003, up=tuple(d), rng=rng)
    lathe(m, [(r0 + 0.004, 0.03), (0.0, 0.03)], WC, C["tiles"]["end"][3], segs=n, c=(cx, 0, cz))
    lathe(m, [(r1 - 0.012, h - 0.05), (0.0, h - 0.05)], PUDDLE, (0, 0, 1, 1), segs=n, c=(cx, 0, cz))
    rope = tile(k, "cloth", "rope")
    for y, rr in ((0.07, r0 + (r1 - r0) * 0.07 / h + 0.014), (0.225, r0 + (r1 - r0) * 0.225 / h + 0.014)):
        for dy in (0.0, 0.016):
            ring = [(cx + rr * math.cos(a), y + dy, cz + rr * math.sin(a)) for a in [2 * PI * j / 20 for j in range(20)]]
            tube(m, ring, 0.0085, TOWEL, rope, segs=6, ulen=0.13, closed=True)
    handle = []
    for j in range(13):
        t = j / 12
        a = PI * t
        handle.append((cx + (r1 + 0.012) * math.cos(a), h - 0.03 + 0.20 * math.sin(a) ** 0.8, cz + 0.07 * math.sin(a)))
    tube(m, handle, 0.008, TOWEL, rope, segs=6, ulen=0.13)


def yard(k):
    m = k.mesh("dressing")
    it = tile(k, "iron", "all")
    cx, cz = -2.86, -1.47
    lathe(m, [(0.0, 0.0), (0.13, 0.0), (0.14, 0.012), (0.14, 0.04), (0.15, 0.05), (0.15, 0.44), (0.13, 0.52), (0.07, 0.56), (0.04, 0.565), (0.04, 0.60), (0.0, 0.60)], STEEL, strip(k, "steel", "plate"), segs=20, c=(cx, 0, cz), urep=2.0)
    lathe(m, [(0.105, 0.54), (0.115, 0.54), (0.115, 0.66), (0.105, 0.66), (0.105, 0.54)], IRON, it, segs=16, c=(cx, 0, cz))
    lathe(m, [(0.022, 0.60), (0.022, 0.64), (0.03, 0.645), (0.03, 0.66), (0.0, 0.662)], BRASS, tile(k, "brass", "all"), segs=10, c=(cx, 0, cz))
    hose = [(cx + 0.03, 0.645, cz), (cx + 0.10, 0.66, cz + 0.02), (cx + 0.18, 0.55, cz + 0.06), (cx + 0.24, 0.42, cz + 0.12), (cx + 0.30, 0.40, cz + 0.20), (cx + 0.42, 0.44, cz + 0.26)]
    tube(m, hose, 0.009, IRON, it, segs=6, ulen=0.2)
    C = k.S["cart"]
    rng = random.Random(23)
    for level in range(2):
        y0 = level * 0.245
        bx, bz = -2.86 + (0.02 if level else 0.0), -0.60 - (0.015 if level else 0.0)
        w, d, h, t = 0.36, 0.28, 0.23, 0.014
        B(m, (bx - w / 2, y0, bz - d / 2), (bx + w / 2, y0 + t, bz + d / 2), WC, C, bevel=0.003, rng=rng)
        for yy in (0.03, 0.14):
            for sz in (-1, 1):
                B(m, (bx - w / 2, y0 + yy, bz + sz * (d / 2) - (t if sz > 0 else 0)), (bx + w / 2, y0 + yy + 0.075, bz + sz * (d / 2) + (t if sz < 0 else 0)), WC, C, bevel=0.003, rng=rng)
            for sx in (-1, 1):
                B(m, (bx + sx * (w / 2) - (t if sx > 0 else 0), y0 + yy, bz - d / 2 + t), (bx + sx * (w / 2) + (t if sx < 0 else 0), y0 + yy + 0.075, bz + d / 2 - t), WC, C, bevel=0.003, rng=rng)
        for sx in (-1, 1):
            for sz in (-1, 1):
                B(m, (bx + sx * (w / 2 - 0.02) - 0.012, y0, bz + sz * (d / 2 - 0.02) - 0.012), (bx + sx * (w / 2 - 0.02) + 0.012, y0 + h, bz + sz * (d / 2 - 0.02) + 0.012), WC, C, bevel=0.003, axis=1, rng=rng)
        if level == 1:
            for i in range(4):
                for j in range(3):
                    if (i + j) % 4 == 3:
                        continue
                    c = (bx - 0.125 + i * 0.083, y0 + t, bz - 0.085 + j * 0.085)
                    lathe(m, [(0, 0), (0.03, 0), (0.033, 0.005), (0.033, 0.12), (0.022, 0.165), (0.012, 0.19), (0.012, 0.225), (0.0145, 0.227), (0.0145, 0.236), (0, 0.236)], GLASS, (0.575, 0.2, 0.675, 0.8), segs=10, c=c)
                    lathe(m, [(0.0155, 0.224), (0.0155, 0.238), (0, 0.239)], BRASS, tile(k, "brass", "all"), segs=8, c=c)


def import_prop(k, folder, name, mat_name, pos, height, turn=0.0, ratio=1.0, rough=0.3, tex=512):
    paths = glob.glob(os.path.join(k.src, folder, "tripo-out", "*", "model.glb"))
    if not paths:
        print("yatai: no Tripo source for", name)
        return None
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=sorted(paths)[0])
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH"]
    for o in meshes:
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = Matrix.Identity(4)
        o.data.transform(world)
    ob = meshes[0]
    if len(meshes) > 1:
        with bpy.context.temp_override(active_object=ob, object=ob, selected_objects=meshes, selected_editable_objects=meshes):
            bpy.ops.object.join()
    for o in new:
        if o.type != "MESH" and o.name in bpy.data.objects:
            bpy.data.objects.remove(o)
    me = ob.data
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    lo, hi = co.min(0), co.max(0)
    s = height / (hi[2] - lo[2])
    base = Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))
    me.transform(Matrix.Rotation(turn, 4, "Z") @ Matrix.Scale(s, 4) @ base)
    image = None
    for slot in me.materials:
        if slot and slot.use_nodes:
            for node in slot.node_tree.nodes:
                if node.type == "BSDF_PRINCIPLED" and node.inputs["Base Color"].is_linked:
                    src = node.inputs["Base Color"].links[0].from_node
                    if src.type == "TEX_IMAGE":
                        image = src.image
    if image is not None and max(image.size) > tex:
        image.scale(tex, tex)
    mat = mk.material(mat_name, bc=image, rough=rough)
    me.materials.clear()
    me.materials.append(mat)
    ob.name = name
    me.name = name
    ob.location = mk.to_bl(pos)
    if ratio < 1.0:
        mod = ob.modifiers.new("dec", "DECIMATE")
        mod.ratio = ratio
    k.count += int(sum(len(p.vertices) - 2 for p in me.polygons) * ratio)
    return ob


def tripo(k):
    pos, h = k.cat_at
    import_prop(k, "cat", "lucky_cat", "M_porcelain_cat", pos, h, turn=0.25 + PI, ratio=0.8, rough=0.14)
    pos, h = k.radio_at
    import_prop(k, "radio", "radio", "M_porcelain_radio", pos, h, turn=-0.2 - PI / 2, ratio=0.8, rough=0.32)
    pos, length = k.chashu_at
    ob = import_prop(k, "chashu", "chashu", "M_food_chashu", pos, 0.105, turn=0.0, ratio=0.7, rough=0.32)
    return ob


def build(k):
    big_lantern(k)
    lantern_string(k)
    bulbs(k)
    sign(k)
    plaques(k)
    bucket(k)
    yard(k)
    tripo(k)
