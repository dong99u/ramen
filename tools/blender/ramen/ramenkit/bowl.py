import math

import numpy as np

from . import geo, tex

SEGMENTS = 64

SPECS = {
    "shoyu": dict(R=0.110, H=0.0895, round=0.30, flare=0.0030, foot_r=0.047, foot_h=0.011, fill=0.0135, glaze="raimon"),
    "miso": dict(R=0.108, H=0.0915, round=0.50, flare=0.0015, foot_r=0.046, foot_h=0.012, fill=0.0140, glaze="celadon"),
    "tantan": dict(R=0.1135, H=0.0865, round=0.22, flare=0.0040, foot_r=0.050, foot_h=0.010, fill=0.0130, glaze="black"),
    "tonkotsu": dict(R=0.1065, H=0.0925, round=0.62, flare=0.0005, foot_r=0.045, foot_h=0.012, fill=0.0145, glaze="oxblood"),
    "kimchi": dict(R=0.109, H=0.0900, round=0.42, flare=0.0020, foot_r=0.048, foot_h=0.011, fill=0.0135, glaze="speckle"),
}

BROTH = {
    "shoyu": "#7a4014",
    "miso": "#b57a34",
    "tantan": "#cf9a62",
    "tonkotsu": "#d9c49c",
    "kimchi": "#a02a12",
}


class Shape:
    """The revolved bowl profile plus the lookups other parts need."""

    def __init__(self, spec):
        self.spec = spec
        R, H = spec["R"], spec["H"]
        foot_r, foot_h = spec["foot_r"], spec["foot_h"]
        k = spec["round"]
        n = 19
        phi = np.linspace(0, math.pi / 2, n)
        u = phi / (math.pi / 2)
        r0 = foot_r + 0.0045
        flare = spec["flare"] * geo.smoothstep(0.72, 1.0, u) ** 2
        span = R - spec["flare"] - r0
        ro = r0 + span * (k * np.sin(phi) + (1 - k) * u) + flare
        zo = foot_h + (H - foot_h) * (k * (1 - np.cos(phi)) + (1 - k) * u)
        tan = geo.normalize(np.stack([np.gradient(ro), np.gradient(zo)], axis=1))
        thick = 0.0056 + (0.0023 - 0.0056) * u**0.7
        ri = ro - tan[:, 1] * thick
        zi = zo + tan[:, 0] * thick

        outer_top = np.array([ro[-1], zo[-1]])
        inner_top = np.array([ri[-1], zi[-1]])
        centre = (outer_top + inner_top) / 2
        rad = np.linalg.norm(outer_top - inner_top) / 2
        e1 = (outer_top - centre) / rad
        e2 = tan[-1]
        lip = [centre + rad * (math.cos(a) * e1 + math.sin(a) * e2) for a in np.linspace(0, math.pi, 8)[1:-1]]

        floor_r = ri[0] * np.array([0.84, 0.66, 0.46, 0.24, 0.0])
        floor_z = zi[0] - 0.0016 * (1 - (floor_r / ri[0]) ** 2)

        under = foot_h - 0.0038
        foot = [
            (0.0, under),
            (foot_r * 0.45, under),
            (foot_r - 0.0075, under),
            (foot_r - 0.0062, under - 0.0012),
            (foot_r - 0.0054, 0.0014),
            (foot_r - 0.0046, 0.0004),
            (foot_r - 0.0034, 0.0),
            (foot_r - 0.0016, 0.0),
            (foot_r - 0.0004, 0.0005),
            (foot_r + 0.0002, 0.0016),
            (foot_r + 0.0008, foot_h - 0.0030),
            (foot_r + 0.0020, foot_h - 0.0009),
        ]
        pts = list(foot)
        self.i_outer0 = len(pts)
        pts += list(zip(ro, zo))
        pts += [tuple(p) for p in lip]
        self.i_inner_top = len(pts)
        pts += list(zip(ri[::-1], zi[::-1]))
        pts += list(zip(floor_r, floor_z))
        self.profile = np.array(pts)
        seg = np.linalg.norm(np.diff(self.profile, axis=0), axis=1)
        self.arc = np.concatenate([[0], np.cumsum(seg)])
        self.length = self.arc[-1]
        self.v = self.arc / self.length
        lip_index = self.i_outer0 + n + len(lip) // 2
        self.lip_arc = self.arc[lip_index]
        self.rim_z = float(self.profile[:, 1].max())
        self.inner_r = ri
        self.inner_z = zi
        self.floor_z = float(floor_z[-1])
        self.surface_z = self.rim_z - spec["fill"]
        self.surface_r = float(self.radius_at(self.surface_z))
        self.outer_r = float(self.profile[:, 0].max())

    def radius_at(self, z):
        return np.interp(z, self.inner_z, self.inner_r)

    def rows(self, height):
        """Per texture row: signed distance from the lip along the profile (inside
        positive), height z and radius r."""
        v = (np.arange(height) + 0.5) / height
        arc = v * self.length
        return arc - self.lip_arc, np.interp(arc, self.arc, self.profile[:, 1]), np.interp(arc, self.arc, self.profile[:, 0])


RAIMON = np.array(
    [
        [1, 1, 1, 1, 1, 1, 1, 0],
        [1, 0, 0, 0, 0, 0, 1, 0],
        [1, 0, 1, 1, 1, 0, 1, 0],
        [1, 0, 1, 0, 1, 0, 1, 0],
        [1, 0, 1, 0, 0, 0, 1, 0],
        [1, 0, 1, 1, 1, 1, 1, 0],
        [1, 0, 0, 0, 0, 0, 0, 0],
    ],
    dtype=np.float32,
)


def worley(size, cells, seed):
    """Tiling cellular noise. Returns F1, F2 in cell units and a per-cell random."""
    h, w = size
    cy, cx = cells
    r = np.random.default_rng(seed)
    px = r.random((cy, cx)).astype(np.float32)
    py = r.random((cy, cx)).astype(np.float32)
    rnd = r.random((cy, cx)).astype(np.float32)
    ys = (np.arange(h, dtype=np.float32) + 0.5) * cy / h
    xs = (np.arange(w, dtype=np.float32) + 0.5) * cx / w
    iy = np.floor(ys).astype(int)[:, None]
    ix = np.floor(xs).astype(int)[None, :]
    f1 = np.full(size, 9.0, dtype=np.float32)
    f2 = np.full(size, 9.0, dtype=np.float32)
    ident = np.zeros(size, dtype=np.float32)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            gy = iy + oy
            gx = ix + ox
            jy = np.broadcast_to(gy % cy, size)
            jx = np.broadcast_to(gx % cx, size)
            dy = gy + py[jy, jx] - ys[:, None]
            dx = gx + px[jy, jx] - xs[None, :]
            d = np.sqrt(dx * dx + dy * dy)
            closer = d < f1
            f2 = np.where(closer, f1, np.minimum(f2, d))
            ident = np.where(closer, rnd[jy, jx], ident)
            f1 = np.where(closer, d, f1)
    return f1, f2, ident


def band(d, lo, hi, soft=0.00025):
    return tex.smooth(lo - soft, lo + soft, d) * (1 - tex.smooth(hi - soft, hi + soft, d))


def raimon_mask(dist, u, start, tall, cells):
    """Key-pattern coverage. dist: distance from the lip (m, positive)."""
    up = 12
    cell = np.kron(RAIMON[::-1], np.ones((up, up), dtype=np.float32))
    cell = tex.blur(np.pad(cell, up, mode="constant"), 2)[up:-up, up:-up]
    rows, cols = cell.shape
    t = (dist - start) / tall
    inside = (t >= 0) & (t < 1)
    cu = u * cells
    index = np.floor(cu).astype(int)
    frac = cu - index
    frac = np.where(index % 2 == 1, 1 - frac, frac)
    yy = np.clip((1 - t) * rows, 0, rows - 1).astype(int)
    xx = np.clip(frac * cols, 0, cols - 1).astype(int)
    return np.where(inside, cell[yy, xx], 0.0)


def glaze_raimon(shape):
    size = (1024, 2048)
    d, z, r = shape.rows(size[0])
    d2 = np.broadcast_to(d[:, None], size)
    z2 = np.broadcast_to(z[:, None], size)
    _, u = tex.grid(size)
    white = tex.mix(tex.hexc("#f3efe6"), tex.hexc("#e7e6e2"), tex.fbm(size, (6, 12), 11))
    white = white * (0.985 + 0.03 * tex.fbm(size, (40, 80), 12)[..., None])
    red = tex.mix(tex.hexc("#b8241a"), tex.hexc("#d23a24"), tex.fbm(size, (24, 96), 13))
    a = np.abs(d2)
    ink = band(a, 0.0022, 0.0034)
    ink = np.maximum(ink, raimon_mask(a, u, 0.0050, 0.0105, 54))
    ink = np.maximum(ink, band(a, 0.0171, 0.0183))
    outside = d2 < 0
    low = band(z2, shape.spec["foot_h"] + 0.0060, shape.spec["foot_h"] + 0.0071) + band(
        z2, shape.spec["foot_h"] + 0.0088, shape.spec["foot_h"] + 0.0094
    )
    ink = np.maximum(ink, np.where(outside, low, 0.0))
    ink = ink * (0.82 + 0.18 * tex.fbm(size, (64, 256), 14))
    rgb = tex.mix(white, red, np.clip(ink, 0, 1))
    return unglazed(shape, rgb, d2, z2, "#d6c8ae", 21)


def unglazed(shape, rgb, d2, z2, clay, seed):
    size = rgb.shape[:2]
    _, _, r = shape.rows(size[0])
    r2 = np.broadcast_to(r[:, None], size)
    foot_r = shape.spec["foot_r"]
    raw = (z2 < 0.0011) & (d2 < 0) & (r2 > foot_r - 0.0065)
    tone = tex.hexc(clay) * (0.9 + 0.2 * tex.fbm(size, (20, 80), seed))[..., None]
    return np.where(raw[..., None], tone, rgb)


def glaze_celadon(shape):
    size = (512, 1024)
    d, z, _ = shape.rows(size[0])
    d2 = np.broadcast_to(d[:, None], size)
    z2 = np.broadcast_to(z[:, None], size)
    _, u = tex.grid(size)
    base = tex.mix(tex.hexc("#a9c9b4"), tex.hexc("#8fb8a2"), tex.fbm(size, (4, 8), 31))
    flute = 0.5 + 0.5 * np.cos(u * 2 * math.pi * 44)
    fluted = (d2 < -0.009) & (z2 > shape.spec["foot_h"] + 0.004)
    groove = np.where(fluted, (1 - flute) ** 2.2, 0.0) * tex.smooth(-0.009, -0.016, d2)
    base = tex.mix(base, tex.hexc("#6fa38b"), groove * 0.75)
    base = tex.mix(base, tex.hexc("#d3e3d0"), np.where(fluted, flute**6, 0.0) * 0.5)
    pool = tex.smooth(0.045, 0.11, d2)
    base = tex.mix(base, tex.hexc("#7fb09a"), pool * 0.6)
    thin = 1 - tex.smooth(0.0006, 0.0034, np.abs(d2))
    base = tex.mix(base, tex.hexc("#d9d6bd"), thin * 0.85)
    f1, f2, _ = worley(size, (26, 52), 33)
    crackle = 1 - tex.smooth(0.0, 0.05, f2 - f1)
    base = tex.mix(base, tex.hexc("#7d9c88"), crackle * 0.32)
    return unglazed(shape, base, d2, z2, "#b9a183", 34)


def glaze_black(shape):
    size = (512, 1024)
    d, z, _ = shape.rows(size[0])
    d2 = np.broadcast_to(d[:, None], size)
    z2 = np.broadcast_to(z[:, None], size)
    base = tex.mix(tex.hexc("#1a1816"), tex.hexc("#2a2420"), tex.fbm(size, (6, 14), 41))
    rings = tex.fbm(size, (96, 1), 42, octaves=3)
    base = base * (0.9 + 0.25 * rings[..., None])
    dots = tex.speckle(size, 2600, 43, 0.4, 1.3)
    base = tex.mix(base, tex.hexc("#5a4a3c"), dots * 0.55)
    edge = 1 - tex.smooth(0.0008, 0.0046, np.abs(d2) + 0.0012 * (tex.fbm(size, (2, 40), 44) - 0.5))
    base = tex.mix(base, tex.hexc("#8a4f24"), edge * 0.9)
    return unglazed(shape, base, d2, z2, "#5e4a3b", 45)


def glaze_oxblood(shape):
    size = (512, 1024)
    d, z, _ = shape.rows(size[0])
    d2 = np.broadcast_to(d[:, None], size)
    z2 = np.broadcast_to(z[:, None], size)
    streak = tex.fbm(size, (3, 56), 51, octaves=4)
    base = tex.mix(tex.hexc("#7d1410"), tex.hexc("#b02a1c"), streak)
    base = tex.mix(base, tex.hexc("#3c0b0a"), tex.smooth(0.55, 0.9, tex.fbm(size, (5, 30), 52)) * 0.5)
    low = np.where(d2 < 0, 1 - tex.smooth(shape.spec["foot_h"], shape.spec["foot_h"] + 0.022, z2), 0.0)
    base = tex.mix(base, tex.hexc("#2c0808"), low * 0.8)
    pool = tex.smooth(0.05, 0.12, d2)
    base = tex.mix(base, tex.hexc("#4a0d0b"), pool * 0.6)
    thin = 1 - tex.smooth(0.0005, 0.0040, np.abs(d2) + 0.0016 * (streak - 0.5))
    base = tex.mix(base, tex.hexc("#d8caa6"), thin * 0.9)
    return unglazed(shape, base, d2, z2, "#b49c80", 53)


def glaze_speckle(shape):
    size = (512, 1024)
    d, z, _ = shape.rows(size[0])
    d2 = np.broadcast_to(d[:, None], size)
    z2 = np.broadcast_to(z[:, None], size)
    base = tex.mix(tex.hexc("#ece2c9"), tex.hexc("#ddd0b2"), tex.fbm(size, (5, 10), 61))
    base = tex.mix(base, tex.hexc("#3f2a1b"), tex.speckle(size, 1500, 62, 0.4, 1.5) * 0.85)
    base = tex.mix(base, tex.hexc("#8a633c"), tex.speckle(size, 700, 63, 0.8, 2.6) * 0.5)
    edge = 1 - tex.smooth(0.0010, 0.0052, np.abs(d2) + 0.0018 * (tex.fbm(size, (2, 36), 64) - 0.5))
    base = tex.mix(base, tex.hexc("#8f5c30"), edge * 0.92)
    return unglazed(shape, base, d2, z2, "#b89b78", 65)


GLAZES = {
    "raimon": (glaze_raimon, 0.10),
    "celadon": (glaze_celadon, 0.12),
    "black": (glaze_black, 0.36),
    "oxblood": (glaze_oxblood, 0.09),
    "speckle": (glaze_speckle, 0.24),
}


def build_bowl(dish):
    spec = SPECS[dish]
    shape = Shape(spec)
    paint, rough = GLAZES[spec["glaze"]]
    image = tex.save(f"porcelain_{spec['glaze']}", paint(shape))
    mat = tex.material(f"M_porcelain_{spec['glaze']}", image=image, rough=rough)
    verts, faces, loops = geo.lathe(shape.profile, SEGMENTS, shape.v)
    b = geo.Builder().add(verts, faces, loop_uvs=loops)
    obj = b.build("bowl", [mat])
    return obj, shape


def build_broth(dish, shape):
    rings = 7
    seg = 56
    radius = shape.surface_r + 0.0006
    verts = [(0.0, 0.0, 0.0)]
    uvs = [(0.5, 0.5)]
    for i in range(1, rings + 1):
        rr = radius * (i / rings) ** 0.85
        for j in range(seg):
            a = 2 * math.pi * j / seg
            verts.append((rr * math.cos(a), rr * math.sin(a), 0.0))
            uvs.append((0.5 + 0.5 * rr / radius * math.cos(a), 0.5 + 0.5 * rr / radius * math.sin(a)))
    faces = []
    for j in range(seg):
        faces.append((0, 1 + j, 1 + (j + 1) % seg))
    for i in range(1, rings):
        a0 = 1 + (i - 1) * seg
        b0 = 1 + i * seg
        for j in range(seg):
            j2 = (j + 1) % seg
            faces.append((a0 + j, b0 + j, b0 + j2, a0 + j2))
    color = tex.srgb_to_linear(tex.hexc(BROTH[dish]))
    mat = tex.material(f"M_broth_{dish}", color=tuple(color), rough=0.08)
    obj = geo.Builder().add(verts, faces, uvs=uvs).build("broth", [mat])
    obj.location = (0, 0, shape.surface_z)
    return obj
