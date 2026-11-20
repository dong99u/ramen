"""The small props: the hot can, the snow things, the 가위바위보 signs and the three little marks."""
import math

import numpy as np

import kit
from kit import Mesh, cover, mix, rgb, smooth

# The scarf palette of shared/contract.json, so the signs sit in the game's colours.
RED, MUSTARD, BLUE = "#c0563f", "#d3a441", "#3f6f8f"
CREAM, INK = "#f3ead6", "#2a2018"

CAN_HEIGHT = 0.104
CAN_RADIUS = 0.0265
SIGN_RADIUS = 0.06
SNOW_BASE_R, SNOW_BASE_Y = 0.30, 0.25
SNOW_HEAD_R, SNOW_HEAD_Y = 0.21, 0.645
SNOW_NECK_Y = 0.52


# ---------------------------------------------------------------- hot can

def can_label():
    """The wrap of a vending-machine coffee can, 166.5 x 89 mm. u = 0.5 is the front."""
    w, h = 512, 256
    mm_x, mm_y = 166.5, 89.0
    yy, xx = np.mgrid[0:h, 0:w]
    x = (xx + 0.5) / w * mm_x
    y = (yy + 0.5) / h * mm_y
    px = mm_y / h
    front = x - mm_x / 2
    back = ((x + mm_x / 2) % mm_x) - mm_x / 2
    wobble = (kit.fbm(w, h, seed=3, lo=2, hi=10) - 0.5) * 1.6
    cream, red, gold, brown, white = rgb("#efe3c6"), rgb("#b5392b"), rgb("#d6a13a"), rgb("#4a2c1c"), rgb("#fbf6ea")
    img = np.empty((h, w, 3))
    img[:] = cream

    wave = 37 + 3.2 * np.sin(2 * np.pi * x / mm_x * 3 + 0.6) + wobble
    img = mix(img, red, cover(y - wave, px))
    img = mix(img, gold, cover(np.abs(y - wave) - 1.0, px))
    img = mix(img, gold, cover(np.abs(y + wobble * 0.3 - 81.9) - 0.6, px))
    img = mix(img, brown, cover(83.6 - y - wobble * 0.3, px))
    img = mix(img, brown, cover(y - 2.2, px))

    # Steam on both sides, so the can is not blank from any angle.
    for centre in (mm_x * 0.25, mm_x * 0.75):
        for k, off in enumerate((-6.0, 0.0, 6.0)):
            t = np.clip((y - 50 - k % 2 * 2) / 24, 0, 1)
            line = np.abs(x - centre - off - 2.2 * np.sin(t * 2 * np.pi)) - 1.15 * np.sin(np.pi * t) ** 0.6
            inside = (t > 0) & (t < 1)
            img = mix(img, brown, cover(line, px) * inside * 0.75)

    # The badge on the front: a roasted bean on a cream disc.
    d = np.hypot(front, y - 40 + wobble * 0.4)
    img = mix(img, cream, cover(d - 16.6, px))
    img = mix(img, brown, cover(np.abs(d - 15.6) - 0.85, px))
    a = math.radians(35)
    bu = front * math.cos(a) + (y - 40) * math.sin(a)
    bv = -front * math.sin(a) + (y - 40) * math.cos(a)
    bean = (np.sqrt((bu / 9.6) ** 2 + (bv / 6.4) ** 2) - 1) * 6.4
    crease = np.abs(bv - 1.7 * np.sin(bu / 9.6 * np.pi)) - 0.75
    img = mix(img, brown, cover(bean, px))
    img = mix(img, cream, cover(crease, px) * cover(bean + 1.2, px))

    img = mix(img, brown, kit.text_mask(w, h, "밤비", (0.37, 0.665, 0.63, 0.895)))
    img = mix(img, white, kit.text_mask(w, h, "커피", (0.405, 0.055, 0.595, 0.225)))

    # The back: the red HOT tab a vending machine shows over its warm row, the small print, a barcode.
    tab = kit.sd_capsule(back, y, -10.0, 68.0, 10.0, 68.0, 6.4)
    img = mix(img, red, cover(tab, px))
    img = mix(img, white, np.roll(kit.text_mask(w, h, "HOT", (0.455, 0.71, 0.545, 0.82)), w // 2, 1))
    img = mix(img, white, np.roll(kit.text_mask(w, h, "따뜻한 커피", (0.40, 0.245, 0.60, 0.33)), w // 2, 1))
    box = kit.sd_box(back, y, 0.0, 11.5, 14.0, 6.5, 1.0)
    img = mix(img, white, cover(box, px))
    bars = (np.sin(np.floor(back / 0.95) * 12.9898) * 43758.5453) % 1.0 > 0.45
    img = mix(img, rgb(INK), cover(kit.sd_box(back, y, 0.0, 12.2, 12.0, 4.6), px) * bars)

    paint = 1 + (kit.fbm(w, h, seed=8, lo=3, hi=40) - 0.5) * 0.10
    strokes = 1 + (kit.fbm(w, h, seed=9, lo=6, hi=90, aniso=(0.18, 1.0)) - 0.5) * 0.06
    return np.clip(img * (paint * strokes)[..., None], 0, 1)


def hot_can(mats):
    """`can_hot`: origin at the middle of the can where a hand grips it, +Y through the lid."""
    r, hh = CAN_RADIUS, CAN_HEIGHT / 2
    wall = (-hh + 0.0065, hh - 0.0085)
    m = Mesh()
    m.lathe([(0.0, -hh + 0.0050), (0.0150, -hh + 0.0038), (0.0205, -hh + 0.0012), (0.0222, -hh), (0.0240, -hh + 0.0006),
             (r, wall[0])], mats["steel"], seg=24)
    m.lathe([(r, wall[0]), (r, wall[1])], mats["can"], seg=24, uv=(0, 1, 0, 1))
    m.lathe([(r, wall[1]), (0.0252, hh - 0.0048), (0.0236, hh - 0.0022), (0.0242, hh - 0.0008), (0.0240, hh),
             (0.0226, hh), (0.0221, hh - 0.0030), (0.0, hh - 0.0030)], mats["steel"], seg=24)
    # The stay-on tab and the scored mouth it opens.
    lid = hh - 0.0030
    tab = [(0.0048 * math.cos(a), 0.0066 * math.sin(a)) for a in np.linspace(0, 2 * np.pi, 10, endpoint=False)]
    top = [(x, lid + 0.0014, z + 0.0015) for x, z in tab]
    low = [(x, lid, z + 0.0015) for x, z in tab]
    m.face(top[::-1], mats["steel"])
    for i in range(len(tab)):
        j = (i + 1) % len(tab)
        m.face([low[i], top[i], top[j], low[j]], mats["steel"])
    mouth = [(0.0058 * math.cos(a), lid + 0.0003, 0.0118 + 0.0052 * math.sin(a)) for a in np.linspace(0, 2 * np.pi, 10, endpoint=False)]
    m.face(mouth[::-1], mats["steel_dark"])
    return m.build("can_hot", smooth_angle=50, extras={"brushAxis": "y"})


# ---------------------------------------------------------------- 가위바위보 signs

def hand_glyph(kind, x, y):
    """Distance fields (fill, lines over it) of a hand seen from its back, in units of the disc radius."""
    wrist = kit.sd_box(x, y, 0.0, -0.66, 0.20, 0.22, 0.06)
    if kind == "rock":
        body = kit.sd_box(x, y, 0.0, -0.06, 0.42, 0.34, 0.17)
        for cx in (-0.285, -0.095, 0.095, 0.285):
            body = kit.sd_smooth_union(body, kit.sd_circle(x, y, cx, 0.25, 0.135), 0.05)
        thumb = kit.sd_capsule(x, y, -0.40, -0.02, 0.10, -0.17, 0.115)
        lines = kit.sd_union(*[kit.sd_capsule(x, y, cx, 0.30, cx, 0.02, 0.012) for cx in (-0.19, 0.0, 0.19)])
        return kit.sd_smooth_union(body, wrist, 0.08), thumb, lines
    if kind == "scissors":
        body = kit.sd_box(x, y, 0.02, -0.25, 0.31, 0.25, 0.15)
        body = kit.sd_smooth_union(body, kit.sd_capsule(x, y, -0.11, -0.10, -0.33, 0.56, 0.108), 0.05)
        body = kit.sd_smooth_union(body, kit.sd_capsule(x, y, 0.07, -0.10, 0.29, 0.56, 0.108), 0.05)
        thumb = kit.sd_capsule(x, y, -0.27, -0.30, 0.10, -0.38, 0.10)
        lines = kit.sd_union(kit.sd_capsule(x, y, 0.22, -0.02, 0.20, -0.22, 0.012),
                             kit.sd_capsule(x, y, 0.04, -0.06, 0.04, -0.20, 0.012))
        return kit.sd_smooth_union(body, wrist, 0.08), thumb, lines
    body = kit.sd_box(x, y, 0.0, -0.25, 0.31, 0.27, 0.15)
    for (bx, tx, ty) in ((-0.225, -0.36, 0.48), (-0.075, -0.12, 0.62), (0.075, 0.13, 0.61), (0.225, 0.37, 0.45)):
        body = kit.sd_smooth_union(body, kit.sd_capsule(x, y, bx, -0.04, tx, ty, 0.088), 0.04)
    body = kit.sd_smooth_union(body, kit.sd_capsule(x, y, -0.26, -0.33, -0.60, -0.04, 0.092), 0.05)
    lines = kit.sd_union(kit.sd_capsule(x, y, -0.12, -0.20, 0.12, -0.16, 0.012),
                         kit.sd_capsule(x, y, -0.10, -0.34, 0.14, -0.31, 0.012))
    return kit.sd_smooth_union(body, wrist, 0.08), None, lines


def sign_atlas():
    """Three 256 px cells side by side: rock, scissors, paper."""
    n = 256
    cells = []
    for index, (kind, colour) in enumerate((("rock", RED), ("scissors", MUSTARD), ("paper", BLUE))):
        yy, xx = np.mgrid[0:n, 0:n]
        x = ((xx + 0.5) / n - 0.5) * 2.1
        y = ((yy + 0.5) / n - 0.5) * 2.1
        px = 2.1 / n
        wob = (kit.fbm(n, n, seed=20 + index, lo=2, hi=9) - 0.5) * 0.05
        x, y = x + wob, y + np.roll(wob, 31, 0)
        base = rgb(colour)
        r = np.hypot(x, y)
        img = np.empty((n, n, 3))
        img[:] = base * (1 + (kit.fbm(n, n, seed=30 + index, lo=2, hi=30) - 0.5)[..., None] * 0.16)
        img = mix(img, base * 0.62, cover(0.88 - r, px))
        img = mix(img, rgb(CREAM), cover(np.abs(r - 0.855) - 0.022, px))
        fill, thumb, lines = hand_glyph(kind, x, y + 0.06)
        ink, paper = rgb(INK), rgb(CREAM)
        img = mix(img, ink, cover(fill - 0.062, px))
        shade = 1 - 0.10 * smooth(y, 0.2, -0.7)
        img = mix(img, paper * shade[..., None], cover(fill, px))
        img = mix(img, ink, cover(lines, px) * cover(fill + 0.03, px))
        if thumb is not None:
            img = mix(img, ink, cover(thumb - 0.05, px) * cover(fill - 0.062, px))
            img = mix(img, paper * 0.97, cover(thumb, px))
        cells.append(img)
    return np.concatenate(cells, 1)


def sign(kind, index, mats):
    """`sign_<kind>`: a painted disc, origin at its centre, both faces showing the hand, front on +Z."""
    r, t, seg = SIGN_RADIUS, 0.004, 28
    m = Mesh()
    ring = [(r * math.sin(2 * math.pi * k / seg), r * math.cos(2 * math.pi * k / seg)) for k in range(seg)]

    def uv(x, y, flip):
        s = -1.0 if flip else 1.0
        return ((index + 0.5 + s * x / r * 0.5 / 1.05) / 3, 0.5 + y / r * 0.5 / 1.05)

    for k in range(seg):
        (xa, ya), (xb, yb) = ring[k], ring[(k + 1) % seg]
        m.face([(0, 0, t), (xb, yb, t), (xa, ya, t)], mats["sign"], [uv(0, 0, False), uv(xb, yb, False), uv(xa, ya, False)])
        m.face([(0, 0, -t), (xa, ya, -t), (xb, yb, -t)], mats["sign"], [uv(0, 0, True), uv(xa, ya, True), uv(xb, yb, True)])
        m.face([(xa, ya, t), (xb, yb, t), (xb, yb, -t), (xa, ya, -t)], mats["sign_rim"])
    return m.build("sign_" + kind, smooth_angle=40)


# ---------------------------------------------------------------- marks over a head

def star(mats):
    """`fx_star`: a faceted five-point star, 7 cm across, origin at its centre, flat face on +Z."""
    outer, inner, depth = 0.035, 0.0155, 0.0085
    rim = []
    for k in range(10):
        a = math.pi / 2 + k * math.pi / 5
        rad = outer if k % 2 == 0 else inner
        rim.append((rad * math.cos(a), rad * math.sin(a), 0.0))
    m = Mesh()
    for k in range(10):
        a, b = rim[k], rim[(k + 1) % 10]
        m.face([(0, 0, depth), a, b], mats["star"])
        m.face([(0, 0, -depth), b, a], mats["star"])
    obj = m.build("fx_star", merge=1e-6)
    obj.data.polygons.foreach_set("use_smooth", [False] * len(obj.data.polygons))
    return obj


def sweat(mats):
    """`fx_sweat`: a teardrop 6 cm tall, origin at the middle of its bulb, point up."""
    profile = [(0.0, -0.0170), (0.0085, -0.0148), (0.0148, -0.0085), (0.0170, 0.0), (0.0150, 0.0085), (0.0100, 0.0200),
               (0.0048, 0.0320), (0.0, 0.0430)]
    m = Mesh()
    m.lathe(profile, mats["sweat"], seg=12)
    return m.build("fx_sweat")


def heart(mats):
    """`fx_heart`: a puffy heart 6 cm wide, origin at its centre, flat face on +Z."""
    n = 24
    rim = []
    for k in range(n):
        t = 2 * math.pi * k / n
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        rim.append((x / 16 * 0.030, (y + 2.5) / 16 * 0.030))
    m = Mesh()
    centre = (0.0, 0.0015)
    for side in (1, -1):
        mid = [(centre[0] + (x - centre[0]) * 0.62, centre[1] + (y - centre[1]) * 0.62, side * 0.0085) for x, y in rim]
        edge = [(x, y, 0.0) for x, y in rim]
        for k in range(n):
            j = (k + 1) % n
            quad = [edge[k], edge[j], mid[j], mid[k]]
            tri = [mid[k], mid[j], (centre[0], centre[1], side * 0.0105)]
            # The rim runs clockwise seen from +Z, so the front faces need the reverse order.
            m.face(quad[::-1] if side > 0 else quad, mats["heart"])
            m.face(tri[::-1] if side > 0 else tri, mats["heart"])
    return m.build("fx_heart")


# ---------------------------------------------------------------- snow

def snow_texture():
    """Hand-packed snow as an equirect: brighter on top, a blue shade under, a little alley grit."""
    w, h = 256, 128
    yy, _ = np.mgrid[0:h, 0:w]
    v = (yy + 0.5) / h
    lit, shade = rgb("#f4f6fa"), rgb("#b9c7de")
    img = mix(shade, lit, smooth(v, 0.08, 0.62))
    img = img * (1 + (kit.fbm(w, h, seed=41, lo=2, hi=24) - 0.5)[..., None] * 0.10)
    dents = kit.fbm(w, h, seed=42, lo=5, hi=40)
    img = mix(img, shade * 0.92, smooth(dents, 0.66, 0.9) * 0.5)
    grit = kit.fbm(w, h, seed=43, lo=30, hi=64)
    img = mix(img, rgb("#6d6258"), smooth(grit, 0.80, 0.88) * smooth(v, 0.55, 0.1) * 0.5)
    return np.clip(img, 0, 1)


def lumps(points, seed, amount, scale):
    """A smooth pseudo-random offset per point (n, 3) -> (n,), in -amount..amount."""
    r = kit.rng(seed)
    out = np.zeros(len(points))
    for octave in range(3):
        k = r.standard_normal((4, 3)) * scale * (1.8 ** octave)
        phase = r.uniform(0, 2 * np.pi, 4)
        out += np.sin(points @ k.T + phase).sum(1) / (4 * (1.7 ** octave))
    return out * amount


def snow_ball(name, mat, radius, centre=(0.0, 0.0, 0.0), squash=1.0, subdivisions=3, seed=1, lump=0.06, floor=None,
              origin=(0.0, 0.0, 0.0)):
    """A hand-rolled ball: an icosphere pushed in and out, pressed flat where it meets the ground."""
    dirs, faces = kit.icosphere(subdivisions)
    rad = radius * (1 + lumps(dirs, seed, lump, 2.2) + lumps(dirs, seed + 7, lump * 0.3, 7.0))
    pts = dirs * rad[:, None]
    pts[:, 1] *= squash
    pts += np.array(centre)
    if floor is not None:
        pts[:, 1] = np.maximum(pts[:, 1], floor)
    m = Mesh()
    u = np.arctan2(dirs[:, 0], dirs[:, 2]) / (2 * np.pi) + 0.5
    v = np.arcsin(np.clip(dirs[:, 1], -1, 1)) / np.pi + 0.5
    for face in faces:
        us = [u[i] for i in face]
        if max(us) - min(us) > 0.5:
            us = [x + 1 if x < 0.5 else x for x in us]
        m.face([tuple(pts[i] - np.array(origin)) for i in face], mat, [(us[k], v[i]) for k, i in enumerate(face)])
    obj = m.build(name, merge=1e-6)
    obj.location = kit.to_bl(origin)
    return obj


def twig(m, mat, path, r0, r1, seg=5):
    """A tapered stick along `path` (a list of points)."""
    path = [np.array(p, dtype=float) for p in path]
    rings = []
    for i, p in enumerate(path):
        a = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        a /= np.linalg.norm(a)
        side = np.cross(a, (0.0, 0.0, 1.0) if abs(a[2]) < 0.9 else (1.0, 0.0, 0.0))
        side /= np.linalg.norm(side)
        up = np.cross(a, side)
        rad = r0 + (r1 - r0) * i / (len(path) - 1)
        rings.append([tuple(p + rad * (math.cos(2 * math.pi * k / seg) * side + math.sin(2 * math.pi * k / seg) * up))
                      for k in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            j = (k + 1) % seg
            m.face([a[k], a[j], b[j], b[k]], mat)
    m.face(rings[-1], mat)


def lump_at(m, mat, centre, radius, seed, flat=0.7, normal=(0, 0, 1)):
    """A pebble or a bit of charcoal pressed into the snow at `centre`."""
    dirs, faces = kit.icosphere(1)
    n = np.array(normal, dtype=float)
    n /= np.linalg.norm(n)
    rad = radius * (1 + lumps(dirs, seed, 0.18, 2.5))
    pts = dirs * rad[:, None]
    pts -= np.outer(pts @ n, n) * (1 - flat)
    pts += np.array(centre)
    for face in faces:
        m.face([tuple(pts[i]) for i in face], mat)


def on_ball(centre, radius, yaw, pitch, lift=0.0):
    """The point of a ball's surface at yaw (toward +X) and pitch (up) from its front, and its normal."""
    n = np.array([math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch)])
    return np.array(centre) + n * (radius + lift), n


def snowman(mats):
    """`snowman` holds `snowman_1` (the base ball), `snowman_2` (the head) and `snowman_3` (face,
    buttons and twig arms). Stage n shows parts 1..n. Each part's origin is where it grows from."""
    base_c, head_c = (0.0, SNOW_BASE_Y, 0.0), (0.0, SNOW_HEAD_Y, 0.0)
    base = snow_ball("snowman_1", mats["snow"], SNOW_BASE_R, base_c, squash=0.9, seed=3, floor=0.0)
    head = snow_ball("snowman_2", mats["snow"], SNOW_HEAD_R, head_c, squash=0.95, seed=5, origin=(0.0, SNOW_NECK_Y, 0.0))
    origin = np.array(head_c)
    m = Mesh()
    hr = SNOW_HEAD_R * 0.97
    for side in (-1, 1):
        p, n = on_ball(head_c, hr, side * math.radians(21), math.radians(13))
        lump_at(m, mats["coal"], p, 0.022, 11 + side, normal=n)
    for k, yaw in enumerate(np.radians([-27, -14, 0, 14, 27])):
        p, n = on_ball(head_c, hr, yaw, math.radians(-24 + 7 * abs(k - 2) ** 1.3))
        lump_at(m, mats["coal"], p, 0.0125, 20 + k, normal=n)
    for k, y in enumerate((0.36, 0.22)):
        pitch = math.asin((y - SNOW_BASE_Y) / (SNOW_BASE_R * 0.9))
        p, n = on_ball(base_c, SNOW_BASE_R * 0.97, 0.0, pitch)
        lump_at(m, mats["coal"], p, 0.021, 30 + k, normal=n)
    # A carrot, the one bright thing on it.
    p, n = on_ball(head_c, hr - 0.01, 0.0, math.radians(-3))
    axis = n + np.array([0.0, 0.12, 0.0])
    axis /= np.linalg.norm(axis)
    side = np.cross(axis, (0.0, 1.0, 0.0))
    side /= np.linalg.norm(side)
    up = np.cross(axis, side)
    seg = 8
    rings = []
    for t, rad in ((0.0, 0.021), (0.35, 0.0165), (0.75, 0.0085)):
        rings.append([tuple(p + axis * (0.115 * t) + rad * (math.cos(2 * math.pi * k / seg) * side + math.sin(2 * math.pi * k / seg) * up))
                      for k in range(seg)])
    tip = tuple(p + axis * 0.115)
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            j = (k + 1) % seg
            m.face([a[k], a[j], b[j], b[k]], mats["carrot"])
    for k in range(seg):
        m.face([rings[-1][k], rings[-1][(k + 1) % seg], tip], mats["carrot"])
    # Twig arms out of the base ball, each with two fingers.
    for side in (-1, 1):
        p, n = on_ball(base_c, SNOW_BASE_R * 0.86, side * math.radians(84), math.radians(38))
        elbow = p + np.array([side * 0.17, 0.10, 0.03])
        hand = elbow + np.array([side * 0.13, 0.11 if side > 0 else 0.03, 0.02])
        twig(m, mats["twig"], [p - n * 0.05, p + (elbow - p) * 0.5 + np.array([0, 0.012, 0]), elbow, hand], 0.0125, 0.0065)
        twig(m, mats["twig"], [elbow, elbow + np.array([side * 0.05, 0.085, -0.02])], 0.007, 0.004)
        twig(m, mats["twig"], [hand, hand + np.array([side * 0.07, -0.035, 0.03])], 0.0055, 0.0035)
        twig(m, mats["twig"], [hand, hand + np.array([side * 0.045, 0.07, 0.0])], 0.0055, 0.0035)
    m.verts = [tuple(np.array(v) - origin) for v in m.verts]
    face = m.build("snowman_3", smooth_angle=50, merge=1e-6, extras={"grain": "x"})
    face.location = kit.to_bl(tuple(origin))
    return kit.group("snowman", [base, head, face])


def snowball(mats):
    """`snowball`: 9 cm across, origin at its centre."""
    return snow_ball("snowball", mats["snow"], 0.045, subdivisions=3, seed=9, lump=0.07)


def snow_splat(mats):
    """`snow_splat`: what a snowball leaves on a coat. Origin at the middle of its back, which lies
    on the cloth; it rises 1.6 cm along +Z and is about 17 cm across."""
    r = kit.rng(4)
    m = Mesh()

    def blob(cx, cy, radius, height, n, spiky):
        ang = np.linspace(0, 2 * np.pi, n, endpoint=False)
        jag = 1 + spiky * (0.5 * np.sin(ang * 5 + r.uniform(0, 6)) + 0.5 * np.sin(ang * 9 + r.uniform(0, 6))) + r.uniform(-0.08, 0.08, n)
        rim = [(cx + radius * j * math.cos(a), cy + radius * j * math.sin(a), 0.0) for a, j in zip(ang, jag)]
        mid = [(cx + radius * j * 0.58 * math.cos(a), cy + radius * j * 0.58 * math.sin(a), height * 0.8) for a, j in zip(ang, jag)]
        top = (cx, cy, height)

        def uv(p):
            return (0.5 + p[0] * 2.0, 0.78 + p[1] * 1.2)

        for k in range(n):
            j = (k + 1) % n
            m.face([rim[k], rim[j], mid[j], mid[k]], mats["snow"], [uv(rim[k]), uv(rim[j]), uv(mid[j]), uv(mid[k])])
            m.face([mid[k], mid[j], top], mats["snow"], [uv(mid[k]), uv(mid[j]), uv(top)])

    blob(0.0, 0.0, 0.058, 0.016, 22, 0.34)
    for a, d, s in ((0.5, 0.082, 0.014), (1.9, 0.076, 0.011), (3.3, 0.085, 0.016), (4.4, 0.074, 0.010), (5.5, 0.08, 0.012)):
        blob(d * math.cos(a), d * math.sin(a), s, s * 0.45, 7, 0.1)
    return m.build("snow_splat")
