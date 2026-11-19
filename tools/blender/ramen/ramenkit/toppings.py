import functools
import math

import numpy as np

from . import geo, tex
from .bowl import worley

MM = geo.MM


def _mat(name, image, rough, normal=None, strength=1.0, two_sided=False):
    mat = tex.material(f"M_food_{name}", image=image, rough=rough, normal=normal, normal_strength=strength)
    mat.use_backface_culling = not two_sided
    return mat


def _pile_height(x, y, radius, height):
    d = np.hypot(x, y) / radius
    return height * np.clip(1 - d * d, 0, 1)


# ---------------------------------------------------------------- scallion


@functools.lru_cache(maxsize=None)
def scallion_material():
    size = (64, 128)
    v, u = tex.grid(size)
    pale = tex.mix(tex.hexc("#f4f5e2"), tex.hexc("#dfeab4"), tex.smooth(0.0, 0.5, u))
    skin = tex.mix(tex.hexc("#dfeab0"), tex.hexc("#7fb83e"), tex.smooth(0.0, 0.4, u))
    skin = tex.mix(skin, tex.hexc("#3f8a26"), tex.smooth(0.45, 1.0, u))
    rgb = tex.mix(pale, skin, tex.smooth(0.25, 0.7, v))
    rgb = rgb * (0.94 + 0.12 * tex.fbm(size, (8, 16), 101))[..., None]
    return _mat("scallion", tex.save("food_scallion", rgb), 0.34)


def scallion(seed, count=26, radius=20.0, height=5.0, green=0.5, size=1.0, squash=(1.0, 1.0), afloat=()):
    """A fluffy mound of finely sliced rings plus `afloat` loose ones at (x, y, z).
    Rings are cut 1 to 2 mm thick from stalks 4 to 7 mm across, white near the root and green toward the leaf."""
    rng = np.random.default_rng(seed)
    b = geo.Builder()

    def ring(seg=7):
        ang = np.linspace(0, 2 * math.pi, seg, endpoint=False)
        ro = rng.uniform(1.9, 3.5) * size
        wall = rng.uniform(0.34, 0.6) * size * (0.75 + 0.1 * ro)
        tall = rng.uniform(0.9, 1.9) * size
        ri = ro - wall
        ell = rng.uniform(0.72, 1.0)
        hue = np.clip(rng.normal(green, 0.27), 0.02, 0.98)
        prof = [(ri, -tall / 2, 0.12), (ri, tall / 2, 0.12), (ro, tall / 2, 0.92), (ro, -tall / 2, 0.92)]
        verts = []
        uvs = []
        for r, z, vv in prof:
            for a in ang:
                verts.append((r * math.cos(a), r * ell * math.sin(a), z))
                uvs.append((hue + rng.uniform(-0.02, 0.02), vv))
        faces = []
        for p in range(3):
            for s in range(seg):
                s2 = (s + 1) % seg
                faces.append((p * seg + s, (p + 1) * seg + s, (p + 1) * seg + s2, p * seg + s2))
        return np.array(verts) * MM, faces, uvs, ro, tall

    for _ in range(count):
        verts, faces, uvs, ro, tall = ring()
        t = rng.uniform(0, 1) ** 0.62
        a0 = rng.uniform(0, 2 * math.pi)
        x = math.cos(a0) * t * radius * squash[0]
        y = math.sin(a0) * t * radius * squash[1]
        z = _pile_height(x, y, radius * 1.12, height) * rng.uniform(0.25, 1.0) + ro * 0.2
        m = geo.rot(rng.normal(0, 30), rng.normal(0, 30), rng.uniform(0, 360))
        b.add(verts, faces, uvs=uvs, matrix=m, offset=np.array([x, y, z]) * MM)
    for x, y, z in afloat:
        verts, faces, uvs, ro, tall = ring(8)
        m = geo.rot(rng.normal(0, 8), rng.normal(0, 8), rng.uniform(0, 360))
        b.add(verts, faces, uvs=uvs, matrix=m, offset=np.array([x, y, z + tall * 0.3]) * MM)
    return b, [scallion_material()]


# -------------------------------------------------------------------- nori


def _sheet(width, height, nx, ny, curve, crinkle, seed, wilt=0.0, lean=0.0, ragged=0.0, droop=0.0, corner=0.0):
    """A standing seaweed sheet. x runs across, z up, y is the bulge. The foot
    clings and wilts where it is wet, the top droops back and its corners curl."""
    rng = np.random.default_rng(seed)
    us = np.linspace(0, 1, nx)
    vs = np.linspace(0, 1, ny)
    n1 = tex.value_noise((ny, nx), (3, 3), seed)
    n2 = tex.value_noise((ny, nx), (6, 5), seed + 1)
    verts = []
    uvs = []
    for i, u in enumerate(us):
        for j, v in enumerate(vs):
            side = 2 * (u - 0.5)
            x = (u - 0.5) * width
            z = v * height
            if ragged and j == ny - 1:
                z += rng.normal(0, ragged)
            if ragged and (i == 0 or i == nx - 1):
                x += rng.normal(0, ragged)
            y = curve * side**2 * width * 0.5
            y += crinkle * ((n1[j, i] - 0.5) * 2 + (n2[j, i] - 0.5))
            y += lean * v * height
            y -= wilt * (1 - v) ** 2 * height * (0.6 + 0.8 * n1[0, i])
            y += droop * height * max(0.0, v - 0.45) ** 2
            y += corner * height * abs(side) ** 3 * max(0.0, v - 0.5) ** 2
            verts.append((x, y, z))
            uvs.append((u, v))
    faces = geo.grid_quads(nx, ny)
    return np.array(verts), faces, np.array(uvs)


@functools.lru_cache(maxsize=None)
def nori_material():
    size = (256, 256)
    v, u = tex.grid(size)
    fibre = tex.fbm(size, (40, 10), 201, octaves=3)
    mott = tex.fbm(size, (7, 7), 202)
    rgb = tex.mix(tex.hexc("#0b160f"), tex.hexc("#1c3222"), mott)
    rgb = tex.mix(rgb, tex.hexc("#35562c"), tex.smooth(0.56, 0.9, fibre) * 0.6)
    rgb = tex.mix(rgb, tex.hexc("#070d09"), tex.smooth(0.55, 0.8, tex.fbm(size, (18, 18), 203)) * 0.45)
    thin = tex.speckle(size, 420, 205, 0.5, 1.6)
    rgb = tex.mix(rgb, tex.hexc("#55783a"), thin * 0.55)
    wet = 1 - tex.smooth(0.2, 0.42, v + 0.08 * (mott - 0.5))
    rgb = tex.mix(rgb, tex.hexc("#060b08"), wet * 0.7)
    height = fibre * 0.5 + tex.fbm(size, (30, 30), 204) * 0.3 + tex.fbm(size, (5, 5), 206) * 0.5
    normal = tex.save("food_nori_n", tex.normal_from_height(height, 4.0), data=True)
    return _mat("nori", tex.save("food_nori", rgb), 0.5, normal=normal, strength=1.0, two_sided=True)


def nori(seed, width=50.0, height=60.0):
    verts, faces, uvs = _sheet(width, height, 11, 15, curve=0.26, crinkle=2.0, seed=seed, wilt=0.12, droop=0.16,
                               corner=0.2, ragged=0.5)
    b = geo.Builder().add(verts * MM, faces, uvs=uvs)
    return b, [nori_material()]


@functools.lru_cache(maxsize=None)
def gim_material():
    size = (256, 256)
    v, u = tex.grid(size)
    f1, f2, ident = worley(size, (22, 22), 211)
    thin = tex.smooth(0.25, 0.75, tex.fbm(size, (9, 9), 212))
    rgb = tex.mix(tex.hexc("#0f2013"), tex.hexc("#24461f"), thin)
    rgb = tex.mix(rgb, tex.hexc("#4a7230"), tex.smooth(0.74, 0.96, tex.fbm(size, (26, 26), 213)) * 0.6)
    rgb = tex.mix(rgb, tex.hexc("#0b160d"), (1 - tex.smooth(0.0, 0.12, f2 - f1)) * 0.45)
    rgb = rgb * 0.7
    salt = tex.speckle(size, 60, 214, 0.4, 0.9)
    rgb = tex.mix(rgb, tex.hexc("#aeb89c"), salt * 0.3)
    rgb = tex.mix(rgb, tex.hexc("#e9d9a8") * (0.9 + 0.2 * thin[..., None]), (u > 0.95)[..., None] * 1.0)
    height = thin * 0.5 + (f2 - f1) * 0.5 + salt * 0.4
    normal = tex.save("food_gim_n", tex.normal_from_height(height, 2.0), data=True)
    return _mat("gim", tex.save("food_gim", rgb), 0.3, normal=normal, strength=0.9, two_sided=True)


def gim(seed, count=18, radius=20.0, height=9.0, sesame=22):
    """Roasted gim crumbled into small flakes that lie in a loose low heap, with sesame."""
    rng = np.random.default_rng(seed)
    b = geo.Builder()
    for k in range(count):
        w = rng.uniform(8, 17)
        h = rng.uniform(7, 15)
        verts, faces, uvs = _sheet(w, h, 4, 4, curve=rng.uniform(-0.7, 0.7), crinkle=rng.uniform(0.7, 1.5),
                                   seed=seed + k * 7, ragged=1.1, droop=rng.uniform(-0.4, 0.4), corner=0.4)
        verts[:, 2] -= h / 2
        uv = uvs * 0.3 + np.array([rng.uniform(0, 0.62), rng.uniform(0, 0.68)])
        t = rng.uniform(0, 1) ** 0.6
        a0 = rng.uniform(0, 2 * math.pi)
        x = math.cos(a0) * t * radius
        y = math.sin(a0) * t * radius * 0.8
        z = _pile_height(x, y, radius * 1.2, height) * rng.uniform(0.3, 1.0) + 1.2
        m = geo.rot(rng.normal(0, 38), rng.normal(0, 30), rng.uniform(0, 360))
        b.add(verts * MM, faces, uvs=uv, matrix=m, offset=np.array([x, y, z]) * MM)
    sv, sf, suv = geo.uv_sphere(3, 5)
    for _ in range(sesame):
        v = sv * np.array([1.5, 0.95, 0.6])
        t = rng.uniform(0, 1) ** 0.7
        a0 = rng.uniform(0, 2 * math.pi)
        x = math.cos(a0) * t * radius * 0.85
        y = math.sin(a0) * t * radius * 0.7
        z = _pile_height(x, y, radius * 1.2, height) + rng.uniform(1.6, 3.0)
        m = geo.rot(rng.normal(0, 25), rng.normal(0, 25), rng.uniform(0, 360))
        b.add(v * MM, sf, uvs=np.full((len(v), 2), 0.5) * [0.03, 1.0] + [0.97, 0.0], matrix=m, offset=np.array([x, y, z]) * MM)
    return b, [gim_material()]


# ------------------------------------------------------------------ naruto


@functools.lru_cache(maxsize=None)
def naruto_material():
    size = (256, 256)
    v, u = tex.grid(size)
    x = (u - 0.5) * 2
    y = (v - 0.5) * 2
    r = np.hypot(x, y)
    th = np.arctan2(y, x)
    white = tex.mix(tex.hexc("#f8f3ea"), tex.hexc("#ece4d6"), tex.fbm(size, (10, 10), 221))
    s = r / 0.66 * 2.35 - th / (2 * math.pi)
    f = np.abs(s - np.floor(s) - 0.5)
    spiral = (1 - tex.smooth(0.15, 0.21, f)) * (1 - tex.smooth(0.6, 0.66, r)) * tex.smooth(0.03, 0.08, r)
    pink = tex.mix(tex.hexc("#ee6c92"), tex.hexc("#f58fae"), tex.fbm(size, (14, 14), 222))
    rgb = tex.mix(white, pink, spiral)
    rgb = tex.mix(rgb, tex.hexc("#e6dccb"), tex.smooth(0.86, 1.0, r) * 0.5)
    return _mat("naruto", tex.save("food_naruto", rgb), 0.38)


def naruto(seed, radius=17.0, thick=4.2):
    seg = 48
    lobes = 16
    ang = np.linspace(0, 2 * math.pi, seg, endpoint=False)
    edge = radius * (1 + 0.05 * np.cos(lobes * ang))
    verts = []
    uvs = []

    def ring(scale, z, uv_scale):
        for a, e in zip(ang, edge):
            verts.append((e * scale * math.cos(a), e * scale * math.sin(a), z))
            uvs.append((0.5 + 0.5 * uv_scale * e / radius / 1.05 * math.cos(a), 0.5 + 0.5 * uv_scale * e / radius / 1.05 * math.sin(a)))

    h = thick / 2
    ring(0.45, h, 0.45)
    ring(0.93, h, 0.93)
    ring(1.0, h * 0.72, 0.985)
    ring(1.0, -h * 0.72, 0.99)
    ring(0.93, -h, 0.93)
    centre_top = len(verts)
    verts.append((0, 0, h))
    uvs.append((0.5, 0.5))
    centre_bot = len(verts)
    verts.append((0, 0, -h))
    uvs.append((0.5, 0.5))
    faces = []
    for s in range(seg):
        s2 = (s + 1) % seg
        faces.append((centre_top, s, s2))
        for k in range(4):
            faces.append((k * seg + s, (k + 1) * seg + s, (k + 1) * seg + s2, k * seg + s2))
        faces.append((centre_bot, 4 * seg + s2, 4 * seg + s))
    b = geo.Builder().add(np.array(verts) * MM, faces, uvs=uvs)
    return b, [naruto_material()]


# ------------------------------------------------------------------- menma


@functools.lru_cache(maxsize=None)
def menma_material():
    size = (128, 256)
    v, u = tex.grid(size)
    fibre = tex.fbm(size, (36, 3), 231, octaves=3)
    rgb = tex.mix(tex.hexc("#a8742c"), tex.hexc("#cf9f54"), fibre)
    rgb = tex.mix(rgb, tex.hexc("#96652a"), tex.smooth(0.55, 0.85, tex.fbm(size, (60, 2), 232)) * 0.4)
    edge = 1 - tex.smooth(0.0, 0.14, np.minimum(v, 1 - v))
    rgb = tex.mix(rgb, tex.hexc("#a9772c"), edge * 0.4)
    height = fibre
    normal = tex.save("food_menma_n", tex.normal_from_height(height, 3.0), data=True)
    return _mat("menma", tex.save("food_menma", rgb), 0.26, normal=normal, strength=0.8)


def menma(seed, count=7):
    """Braised bamboo strips: soft, a little bowed, lying across each other."""
    rng = np.random.default_rng(seed)
    b = geo.Builder()
    for k in range(count):
        length = rng.uniform(42, 56)
        width = rng.uniform(9.0, 12.5)
        thick = rng.uniform(2.6, 3.4)
        verts, faces, uvs = geo.rounded_box((length, width, thick), 1.0, steps=1, grid=(6, 1, 1))
        x = verts[:, 0] / (length / 2)
        verts[:, 2] += rng.uniform(-3.4, 0.6) * x * x + rng.uniform(-0.9, 0.9) * x
        verts[:, 1] += rng.uniform(-2.2, 2.2) * x * x
        verts[:, 1] *= 1 - 0.2 * np.clip(x, 0, 1)
        tw = math.radians(rng.uniform(-16, 16))
        y0 = verts[:, 1].copy()
        z0 = verts[:, 2].copy()
        verts[:, 1] = y0 * np.cos(tw * x) - z0 * np.sin(tw * x)
        verts[:, 2] = y0 * np.sin(tw * x) + z0 * np.cos(tw * x)
        row = k % 4
        layer = k // 4
        m = geo.rot(rng.uniform(-10, 10), rng.uniform(-6, 6) - layer * 5, rng.uniform(-16, 16) + (row - 1.5) * 5)
        off = np.array([rng.uniform(-5, 5) + layer * 4, (row - 1.5) * 8.6 + layer * 4.0, layer * 3.0 + rng.uniform(0, 0.9)])
        uv = uvs.copy()
        uv[:, 0] = uv[:, 0] * 0.9 + rng.uniform(0, 0.1)
        b.add(verts * MM, faces, uvs=uv, matrix=m, offset=off * MM)
    return b, [menma_material()]


# ------------------------------------------------------------------ butter


@functools.lru_cache(maxsize=None)
def butter_material():
    size = (128, 128)
    v, u = tex.grid(size)
    n = tex.fbm(size, (6, 6), 241)
    block = tex.mix(tex.hexc("#fbe9a2"), tex.hexc("#f6dc7c"), n)
    melt = tex.mix(tex.hexc("#f6cf52"), tex.hexc("#eebb38"), tex.fbm(size, (5, 5), 242))
    rgb = tex.mix(melt, block, tex.smooth(0.1, 0.34, v))
    return _mat("butter", tex.save("food_butter", rgb), 0.18)


def butter(seed, pool=17.0):
    """A small pat going soft: its corners rounded off, its foot slumped, and a
    thin pool of melted butter running out over whatever it sits on."""
    rng = np.random.default_rng(seed)
    size = (19.0, 16.0, 7.5)
    verts, faces, uvs = geo.rounded_box(size, 2.2, steps=3, grid=(3, 3, 2))
    t = (verts[:, 2] + size[2] / 2) / size[2]
    spread = 1 + 0.2 * (1 - t) ** 2.5
    verts[:, 0] *= spread
    verts[:, 1] *= spread
    verts[:, 2] += size[2] / 2
    verts[:, 2] -= 0.5 * (np.abs(verts[:, 0]) / size[0] + np.abs(verts[:, 1]) / size[1]) * t
    uv = np.stack([uvs[:, 0], 0.3 + 0.66 * t], axis=1)
    b = geo.Builder().add(verts * MM, faces, uvs=uv)
    seg, rings = 22, 4
    lobes = rng.uniform(0, 2 * math.pi, 3)
    pv = [(0.0, 0.0, 1.3)]
    for i in range(1, rings + 1):
        f = i / rings
        for j in range(seg):
            a = 2 * math.pi * j / seg
            edge = pool * (1 + 0.2 * math.sin(2 * a + lobes[0]) + 0.13 * math.sin(3 * a + lobes[1]) + 0.08 * math.sin(5 * a + lobes[2]))
            d = edge * f
            pv.append((d * math.cos(a), d * math.sin(a), 1.3 * (1 - f * f) - 0.011 * d * d))
    pf = [(0, 1 + j, 1 + (j + 1) % seg) for j in range(seg)]
    for i in range(1, rings):
        a0, b0 = 1 + (i - 1) * seg, 1 + i * seg
        for j in range(seg):
            j2 = (j + 1) % seg
            pf.append((a0 + j, b0 + j, b0 + j2, a0 + j2))
    pv = np.array(pv)
    puv = np.stack([0.5 + 0.4 * pv[:, 0] / pool, np.full(len(pv), 0.04)], axis=1)
    b.add(pv * MM, pf, uvs=puv)
    return b, [butter_material()]


# -------------------------------------------------------------------- corn


@functools.lru_cache(maxsize=None)
def corn_material():
    size = (64, 64)
    v, u = tex.grid(size)
    rgb = tex.mix(tex.hexc("#eeab16"), tex.hexc("#f8cc34"), tex.smooth(0.0, 0.45, v))
    rgb = tex.mix(rgb, tex.hexc("#fde58a"), tex.smooth(0.72, 1.0, v))
    rgb = rgb * (0.93 + 0.14 * tex.fbm(size, (6, 6), 251))[..., None]
    return _mat("corn", tex.save("food_corn", rgb), 0.2)


def corn(seed, count=44, radius=24.0, height=9.0):
    """Sweetcorn kernels cut off the cob: plump, a little flattened, wider at the crown than at the cut."""
    rng = np.random.default_rng(seed)
    b = geo.Builder()
    sv, sf, suv = geo.uv_sphere(4, 7)
    for _ in range(count):
        v = sv.copy()
        up = (v[:, 2] + 1) / 2
        swell = 0.74 + 0.26 * np.sin(np.clip(up * 1.25, 0, 1) * math.pi / 2)
        v[:, 0] *= rng.uniform(3.5, 4.3) * swell
        v[:, 1] *= rng.uniform(2.5, 3.1) * swell
        v[:, 2] = np.sign(v[:, 2]) * np.abs(v[:, 2]) ** 0.8 * rng.uniform(3.3, 4.0)
        t = rng.uniform(0, 1) ** 0.55
        a0 = rng.uniform(0, 2 * math.pi)
        x = math.cos(a0) * t * radius
        y = math.sin(a0) * t * radius * 0.82
        z = _pile_height(x, y, radius * 1.1, height) * rng.uniform(0.35, 1.0) + 1.6
        m = geo.rot(rng.uniform(20, 160), rng.uniform(-50, 50), rng.uniform(0, 360))
        uv = np.stack([rng.uniform(0.1, 0.9) + (suv[:, 0] - 0.5) * 0.15, suv[:, 1]], axis=1)
        b.add(v * MM, sf, uvs=uv, matrix=m, offset=np.array([x, y, z]) * MM)
    return b, [corn_material()]


# ----------------------------------------------------------------- sprouts


@functools.lru_cache(maxsize=None)
def sprout_material():
    size = (16, 128)
    v, u = tex.grid(size)
    rgb = tex.mix(tex.hexc("#e2c35c"), tex.hexc("#ece3c4"), tex.smooth(0.03, 0.12, u))
    rgb = tex.mix(rgb, tex.hexc("#f0e8cf"), tex.smooth(0.2, 0.6, u) * 0.6)
    rgb = tex.mix(rgb, tex.hexc("#c0a06a"), tex.smooth(0.9, 1.0, u))
    rgb = rgb * (0.95 + 0.1 * tex.fbm(size, (2, 24), 261))[..., None]
    return _mat("sprouts", tex.save("food_sprouts", rgb), 0.3)


def sprouts(seed, count=24, radius=22.0, height=9.0):
    """Blanched bean sprouts: limp, curved, lying across each other."""
    rng = np.random.default_rng(seed)
    b = geo.Builder()
    for _ in range(count):
        length = rng.uniform(36, 58)
        s = np.linspace(0, 1, 10)
        swing = rng.uniform(0, 2 * math.pi)
        bow = rng.uniform(0.16, 0.42) * length
        kink = rng.uniform(-0.1, 0.1) * length
        side = bow * np.sin(s * math.pi) + kink * np.sin(s * 2 * math.pi + rng.uniform(0, 6.28))
        px = (s - 0.5) * length * (1 - 0.25 * (bow / length))
        py = side * math.cos(swing)
        pz = side * math.sin(swing) * 0.35
        hook = geo.smoothstep(0.78, 1.0, s) * rng.uniform(-5, 5)
        py = py + hook
        rad = 1.95 * (1 - 0.55 * s**1.4)
        verts, faces, ring, _ = geo.tube(np.column_stack([px, py, pz]) * MM, rad * MM, sides=5, caps=True)
        uv = np.stack([0.14 + 0.86 * ring / 9.0, np.full(len(verts), 0.5)], axis=1)
        t = rng.uniform(0, 1) ** 0.6
        a0 = rng.uniform(0, 2 * math.pi)
        x = math.cos(a0) * t * radius * 0.7
        y = math.sin(a0) * t * radius * 0.7
        z = _pile_height(x, y, radius, height) * rng.uniform(0.2, 1.0) + 1.3
        m = geo.rot(rng.normal(0, 13), rng.normal(0, 13), rng.uniform(0, 360))
        off = np.array([x, y, z]) * MM
        b.add(verts, faces, uvs=uv, matrix=m, offset=off)
        if rng.uniform() < 0.7:
            hv, hf, huv = geo.uv_sphere(4, 6)
            hv = hv * np.array([3.2, 2.2, 2.2])
            hv[:, 0] += px[0] - 1.2
            hv[:, 1] += py[0]
            hv[:, 2] += pz[0]
            huv2 = np.stack([np.full(len(hv), 0.03), np.full(len(hv), 0.5)], axis=1)
            b.add(hv * MM, hf, uvs=huv2, matrix=m, offset=off)
    return b, [sprout_material()]


# ------------------------------------------------------------------ peanut


@functools.lru_cache(maxsize=None)
def peanut_material():
    size = (64, 64)
    n = tex.fbm(size, (6, 6), 271)
    rgb = tex.mix(tex.hexc("#d49a4c"), tex.hexc("#a86e2c"), n)
    rgb = tex.mix(rgb, tex.hexc("#8f4f24"), tex.smooth(0.72, 0.88, tex.fbm(size, (5, 5), 272)) * 0.6)
    return _mat("peanut", tex.save("food_peanut", rgb), 0.42)


def peanut(seed, count=30, radius=24.0, lift=None, crumbs=0, size=1.0):
    """Roasted halves, and `crumbs` crushed bits scattered between them."""
    rng = np.random.default_rng(seed)
    b = geo.Builder()
    cv, cf, cuv = geo.uv_sphere(2, 4)
    for _ in range(crumbs):
        v = cv * rng.uniform(0.8, 1.4, 3)
        t = rng.uniform(0, 1) ** 0.8
        a0 = rng.uniform(0, 2 * math.pi)
        x = math.cos(a0) * t * radius * 1.12
        y = math.sin(a0) * t * radius * 0.9
        z = (lift(x, y) if lift else 0.0) + rng.uniform(0.5, 1.4)
        m = geo.rot(rng.uniform(0, 360), rng.uniform(0, 360), rng.uniform(0, 360))
        tone = np.array([rng.uniform(0.1, 0.5), rng.uniform(0.1, 0.5)])
        b.add(v * MM, cf, uvs=tone + (cuv - 0.5) * 0.06, matrix=m, offset=np.array([x, y, z]) * MM)
    sv, sf, suv = geo.uv_sphere(4, 6)
    for _ in range(count):
        v = sv.copy() * np.array([rng.uniform(3.9, 5.0), rng.uniform(2.5, 3.1), rng.uniform(1.5, 2.0)]) * size
        v[:, 2] = np.maximum(v[:, 2], -rng.uniform(0.2, 0.9))
        v += rng.normal(0, 0.18, v.shape)
        t = rng.uniform(0.15, 1) ** 0.6
        a0 = rng.uniform(0, 2 * math.pi)
        x = math.cos(a0) * t * radius
        y = math.sin(a0) * t * radius * 0.8
        z = (lift(x, y) if lift else 0.0) + rng.uniform(1.6, 3.0)
        m = geo.rot(rng.uniform(-35, 35), rng.uniform(-35, 35), rng.uniform(0, 360))
        uv = np.stack([rng.uniform(0.1, 0.9) + (suv[:, 0] - 0.5) * 0.2, rng.uniform(0.1, 0.9) + (suv[:, 1] - 0.5) * 0.2], axis=1)
        b.add(v * MM, sf, uvs=uv, matrix=m, offset=np.array([x, y, z]) * MM)
    return b, [peanut_material()]


# ------------------------------------------------------------ chilli thread


@functools.lru_cache(maxsize=None)
def chilithread_material():
    size = (16, 64)
    n = tex.fbm(size, (2, 12), 281)
    rgb = tex.mix(tex.hexc("#b3170c"), tex.hexc("#ea4a1c"), n)
    return _mat("chilithread", tex.save("food_chilithread", rgb), 0.4)


def _curl(rng, length, turn, points):
    """A hair-thin dried thread: it keeps bending the way it was already bending, so it reads as curls, not kinks."""
    step = length / (points * 4)
    heading = rng.normal(size=3)
    heading /= np.linalg.norm(heading)
    bend = rng.normal(size=3)
    pos = np.zeros(3)
    out = [pos.copy()]
    for _ in range(points * 4):
        bend = 0.9 * bend + 0.45 * rng.normal(size=3)
        heading = heading + np.cross(heading, bend) * turn * step
        heading /= np.linalg.norm(heading)
        pos = pos + heading * step
        out.append(pos.copy())
    out = np.array(out)
    return geo.resample(out, length / points) - out.mean(axis=0)


def chilithread(seed, count=26, radius=17.0, height=15.0):
    """Ito togarashi: a light, airy tuft of fine red curls resting on the heap."""
    rng = np.random.default_rng(seed)
    b = geo.Builder()
    for _ in range(count):
        pts = _curl(rng, rng.uniform(34, 60), rng.uniform(0.05, 0.12), 21)
        reach = np.abs(pts).max()
        pts *= min(1.0, 15.0 / reach)
        verts, faces, ring, _ = geo.tube(pts * MM, 0.3 * MM, sides=3, caps=False)
        uv = np.stack([rng.uniform(0, 1) + ring / len(pts) * 0.3, np.full(len(verts), rng.uniform(0.1, 0.9))], axis=1)
        tt = rng.uniform(0, 1) ** 0.7
        a0 = rng.uniform(0, 2 * math.pi)
        x = math.cos(a0) * tt * radius * 0.6
        y = math.sin(a0) * tt * radius * 0.6
        z = rng.uniform(0.3, 1.0) * height * (1 - 0.55 * tt * tt) + 2.0
        b.add(verts, faces, uvs=uv, offset=np.array([x, y, z]) * MM)
    return b, [chilithread_material()]


# ---------------------------------------------------------------- kikurage


@functools.lru_cache(maxsize=None)
def kikurage_material():
    size = (32, 128)
    v, u = tex.grid(size)
    n = tex.fbm(size, (4, 20), 291)
    rgb = tex.mix(tex.hexc("#1d120e"), tex.hexc("#3a251b"), n)
    edge = 1 - tex.smooth(0.0, 0.3, np.minimum(v, 1 - v))
    rgb = tex.mix(rgb, tex.hexc("#6a4630"), edge * 0.6)
    return _mat("kikurage", tex.save("food_kikurage", rgb), 0.22)


def kikurage(seed, count=18, radius=17.0, height=7.0):
    """Shredded wood-ear mushroom: thin, limp, glossy ribbons in a tangle."""
    rng = np.random.default_rng(seed)
    b = geo.Builder()
    for _ in range(count):
        n = 13
        step = rng.uniform(28, 46) / (n - 1)
        heading = rng.uniform(0, 2 * math.pi)
        turn = rng.normal(0, 0.16)
        pts = [np.zeros(3)]
        for i in range(n - 1):
            turn = 0.7 * turn + rng.normal(0, 0.22)
            heading += turn
            rise = 0.9 * math.sin(i * rng.uniform(0.7, 1.3) + heading)
            pts.append(pts[-1] + np.array([math.cos(heading) * step, math.sin(heading) * step, rise * 0.5]))
        pts = np.array(pts)
        pts -= pts.mean(axis=0)
        width = rng.uniform(3.4, 5.0)
        verts, faces, ring, side = geo.tube(pts * MM, width * MM, sides=4, wide=1.0, tall=0.2, caps=True)
        uv = np.stack([rng.uniform(0, 1) + ring / n, np.where(side % 2 == 0, 0.5, 0.05)], axis=1)
        tt = rng.uniform(0, 1) ** 0.6
        a0 = rng.uniform(0, 2 * math.pi)
        x = math.cos(a0) * tt * radius * 0.5
        y = math.sin(a0) * tt * radius * 0.5
        z = _pile_height(x, y, radius, height) * rng.uniform(0.3, 1.0) + 1.0
        m = geo.rot(rng.normal(0, 14), rng.normal(0, 14), rng.uniform(0, 360))
        b.add(verts, faces, uvs=uv, matrix=m, offset=np.array([x, y, z]) * MM)
    return b, [kikurage_material()]


# --------------------------------------------------------------- benishoga


@functools.lru_cache(maxsize=None)
def benishoga_material():
    size = (32, 64)
    n = tex.fbm(size, (4, 10), 301)
    rgb = tex.mix(tex.hexc("#d81f3c"), tex.hexc("#f2607c"), n)
    rgb = tex.mix(rgb, tex.hexc("#f9a8b6"), tex.smooth(0.7, 0.95, tex.fbm(size, (6, 14), 302)) * 0.5)
    return _mat("benishoga", tex.save("food_benishoga", rgb), 0.3)


def benishoga(seed, count=36, radius=12.0, height=8.0):
    """Pickled ginger cut into fine matchsticks: soft, bent, heaped in a tangle."""
    rng = np.random.default_rng(seed)
    b = geo.Builder()
    for _ in range(count):
        n = 7
        s = np.linspace(0, 1, n)
        length = rng.uniform(12, 24)
        px = (s - 0.5) * length
        py = rng.uniform(-4.5, 4.5) * np.sin(s * math.pi) + rng.uniform(-1.6, 1.6) * np.sin(s * 2 * math.pi + rng.uniform(0, 6.28))
        pz = rng.uniform(-2.5, 2.5) * np.sin(s * math.pi + rng.uniform(-0.5, 0.5))
        verts, faces, ring, _ = geo.tube(np.column_stack([px, py, pz]) * MM, 0.7 * MM, sides=4, wide=1.25, tall=0.75, caps=True)
        uv = np.stack([rng.uniform(0, 1) + ring / n * 0.2, np.full(len(verts), rng.uniform(0.1, 0.9))], axis=1)
        tt = rng.uniform(0, 1) ** 0.6
        a0 = rng.uniform(0, 2 * math.pi)
        x = math.cos(a0) * tt * radius * 0.65
        y = math.sin(a0) * tt * radius * 0.65
        z = _pile_height(x, y, radius, height) * rng.uniform(0.3, 1.0) + 0.8
        m = geo.rot(rng.normal(0, 28), rng.normal(0, 28), rng.uniform(0, 360))
        b.add(verts, faces, uvs=uv, matrix=m, offset=np.array([x, y, z]) * MM)
    return b, [benishoga_material()]


# -------------------------------------------------------------------- yolk


@functools.lru_cache(maxsize=None)
def yolk_material():
    size = (128, 128)
    v, u = tex.grid(size)
    n = tex.fbm(size, (4, 4), 311)
    rgb = tex.mix(tex.hexc("#d9660a"), tex.hexc("#f08a12"), tex.smooth(0.15, 0.8, v))
    rgb = tex.mix(rgb, tex.hexc("#f7a326"), tex.smooth(0.8, 1.0, v) * 0.6)
    rgb = rgb * (0.96 + 0.08 * n)[..., None]
    return _mat("yolk", tex.save("food_yolk", rgb), 0.1)


def yolk(seed, radius=16.5, height=12.5):
    """A raw yolk resting in the bowl: a full dome above, tucked in underneath."""
    rings = 14
    phi = np.linspace(-math.pi / 2, math.pi / 2, rings + 1)
    belt = 0.27 * height
    r = radius * np.cos(phi) ** 0.82
    z = belt + np.where(phi > 0, (height - belt) * np.sin(np.clip(phi, 0, None)) ** 1.08, belt * np.sin(phi))
    r[0] = r[-1] = 0.0
    profile = np.column_stack([r, z])
    v = np.linspace(0.02, 0.98, rings + 1)
    verts, faces, loops = geo.lathe(profile, 26, v)
    b = geo.Builder().add(verts * MM, faces, loop_uvs=loops)
    return b, [yolk_material()]


BUILDERS = {
    "scallion": scallion,
    "nori": nori,
    "gim": gim,
    "naruto": naruto,
    "menma": menma,
    "butter": butter,
    "corn": corn,
    "sprouts": sprouts,
    "peanut": peanut,
    "chilithread": chilithread,
    "kikurage": kikurage,
    "benishoga": benishoga,
    "yolk": yolk,
}
