"""Procedural texture sheets for the yatai, generated with numpy and saved as PNG.

Every sheet is a trim sheet: horizontal strips that tile along U, so one board
maps to one strip and the worn edges painted into a strip land on the board's
real arrises. Rows are listed top-down in pixels; UVs use Blender's bottom-up V.
"""
import os
import numpy as np


def ss(a, b, x):
    t = np.clip((x - a) / (b - a + 1e-12), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def mix(a, b, t):
    return a * (1.0 - t) + b * t


def rgb(*c):
    return np.array(c, dtype=np.float32)


def hx(s):
    s = s.lstrip("#")
    return np.array([int(s[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=np.float32)


def noise(h, w, lx, ly, seed):
    r = np.random.default_rng(seed).standard_normal((h, w))
    f = np.fft.rfft2(r)
    ky = np.fft.fftfreq(h)[:, None]
    kx = np.fft.rfftfreq(w)[None, :]
    env = np.exp(-2.0 * np.pi ** 2 * ((kx * lx / 2.5) ** 2 + (ky * ly / 2.5) ** 2))
    n = np.fft.irfft2(f * env, s=(h, w))
    n = (n - n.mean()) / (n.std() + 1e-9)
    return np.clip(0.5 + n * 0.2, 0.0, 1.0).astype(np.float32)


def fbm(h, w, lx, ly, seed, octaves=3):
    total = np.zeros((h, w), np.float32)
    amp, norm = 1.0, 0.0
    for i in range(octaves):
        total += amp * noise(h, w, max(lx / 2 ** i, 1.0), max(ly / 2 ** i, 1.0), seed + 31 * i)
        norm += amp
        amp *= 0.5
    return total / norm


def hash01(x, seed):
    v = np.sin(x * 12.9898 + seed * 78.233) * 43758.5453
    return (v - np.floor(v)).astype(np.float32)


def normal_from_height(height, strength, wrap_y=False):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * 0.5
    if wrap_y:
        dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * 0.5
    else:
        dy = np.gradient(height, axis=0)
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height)
    length = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / length, ny / length, nz / length], -1) * 0.5 + 0.5


def wood_strip(h, w, seed, width_m, tile_m, pale, dark, rings=110.0, sawn="flat",
               wear=0.6, edge=None, grime=0.25, knots=0, checks=0.25, rough=0.62,
               nails=False, contrast=1.0, age=0.0, wobble=3.0, meander=1.0):
    rng = np.random.default_rng(seed)
    if age > 0:
        gain = 1.0 + rng.uniform(-0.20, 0.10) * age
        grey = rng.uniform(0.0, 0.30) * age
        warm = rgb(1.0 + rng.uniform(-0.05, 0.06) * age, 1.0, 1.0 - rng.uniform(-0.04, 0.08) * age)
        pale = np.clip((pale * (1 - grey) + pale.mean() * grey) * gain * warm, 0, 1)
        dark = np.clip((dark * (1 - grey) + dark.mean() * grey) * gain * warm, 0, 1)
    yy = (((np.arange(h) + 0.5) / h) - 0.5)[:, None] * width_m
    n1 = noise(1, w, w / 2.5, 1, seed + 1)
    n2 = noise(1, w, w / 1.5, 1, seed + 2)
    if sawn == "flat":
        c0 = (rng.uniform(-0.25, 0.25) + (n1 - 0.5) * 1.1) * width_m
        depth = 0.010 + 0.022 * n2
    else:
        c0 = (rng.choice([-1.0, 1.0]) * rng.uniform(1.4, 2.6) + (n1 - 0.5) * 0.6 * meander) * width_m
        depth = 0.05
    radius = np.sqrt((yy - c0) ** 2 + depth ** 2)
    growth = radius * rings + (fbm(h, w, 520, max(h * 0.2, 6), seed + 3) - 0.5) * wobble
    xs = np.arange(w)[None, :]
    ys = np.arange(h)[:, None]
    core = np.zeros((h, w), np.float32)
    for _ in range(knots):
        kx, ky = rng.uniform(0, w), rng.uniform(0.25, 0.75) * h
        dx = np.abs(xs - kx)
        dx = np.minimum(dx, w - dx)
        e = np.sqrt((dx / (h * 0.11)) ** 2 + ((ys - ky) / (h * 0.075)) ** 2)
        growth = growth + 5.0 * np.exp(-(e * 0.55) ** 2)
        core = np.maximum(core, ss(1.2, 0.35, e))
    ring = np.floor(growth)
    phase = growth - ring
    annual = hash01(ring, seed)
    lw = 0.10 + annual * 0.22
    late = ss(0.84 - lw, 0.95 - lw, phase) * (1.0 - ss(0.93, 1.0, phase))
    fib = noise(h, w, 170, 1.7, seed + 4)
    fine = noise(h, w, 46, 1.15, seed + 5)
    pores = ss(0.62, 0.78, noise(h, w, 30, 1.3, seed + 6))
    broad = noise(h, w, 700, max(h * 0.4, 8), seed + 7)
    tone = 0.12 + (late * 0.44 + pores * 0.16 + (0.5 - fib) * 0.36 + (fine - 0.5) * 0.14) * contrast
    tone += (broad - 0.5) * 0.36 + core * 0.5
    crack = ss(0.80, 0.87, noise(h, w, 340, 1.05, seed + 8)) * checks
    tone = np.clip(tone + crack * 0.6, 0.03, 0.95)[..., None]
    col = mix(pale, dark, tone) * (0.93 + annual * 0.11)[..., None]
    height = late * 0.45 + (fib - 0.5) * 0.55 - pores * 0.35 + (fine - 0.5) * 0.28 - crack * 1.2 - core * 0.3
    r = rough + late * 0.07 + pores * 0.12 + (broad - 0.5) * 0.18 + crack * 0.15
    g = ss(0.48, 0.80, noise(h, w, 230, max(h * 0.6, 10), seed + 9)) * grime
    col = col * (1.0 - 0.45 * g[..., None])
    r = r + 0.10 * g
    if age > 0:
        dist = np.minimum(ys, h - 1 - ys).astype(np.float32)
        silver = ss(0.50, 0.82, noise(h, w, 520, max(h * 0.10, 2.5), seed + 13)) * age
        col = mix(col, (col.mean(-1, keepdims=True) * 0.9 + 0.03) * rgb(1.0, 0.97, 0.93), silver[..., None] * 0.42)
        stain = ss(0.56, 0.84, fbm(h, w, 170, max(h * 0.45, 8), seed + 14)) * age
        col = col * (1.0 - 0.34 * stain[..., None])
        r = r + 0.08 * stain - 0.03 * silver
        seam = ss(h * 0.20, 0.0, dist) * (0.35 + 0.9 * noise(h, w, 140, 4, seed + 15)) * age
        col = col * (1.0 - 0.38 * np.clip(seam, 0, 1)[..., None])
        r = r + 0.08 * np.clip(seam, 0, 1)
    if wear > 0:
        dist = np.minimum(ys, h - 1 - ys).astype(np.float32)
        band = h * 0.075 * (0.35 + 1.6 * noise(1, w, 90, 1, seed + 10)) + 1.0
        worn = ss(1.0, 0.15, dist / band) * (0.45 + 0.8 * noise(h, w, 34, 3, seed + 11))
        worn = np.clip(worn * wear, 0, 1)
        scuff = ss(0.74, 0.86, noise(h, w, 120, max(h * 0.12, 3), seed + 12)) * wear * 0.5
        worn = np.clip(worn + scuff, 0, 1)[..., None]
        target = (edge if edge is not None else pale) * (0.88 + 0.24 * fine[..., None])
        col = mix(col, target, worn * 0.85)
        r = r + worn[..., 0] * 0.10
        height = height - worn[..., 0] * 0.15
    if nails:
        period = w // 4
        for row in (int(h * 0.16), int(h * 0.84)):
            for k in range(4):
                cx = k * period + int(rng.uniform(0.35, 0.65) * period)
                d = np.sqrt((np.minimum(np.abs(xs - cx), w - np.abs(xs - cx))) ** 2 + (ys - row) ** 2)
                head = ss(4.2, 3.0, d)[..., None]
                halo = ss(13.0, 4.0, d)[..., None] * 0.35
                col = mix(col, col * rgb(0.55, 0.42, 0.36), halo)
                col = mix(col, rgb(0.13, 0.10, 0.09), head)
                height = height - head[..., 0] * 0.9
    return np.clip(col, 0, 1), height.astype(np.float32), np.clip(r, 0.05, 1.0)


def end_grain(size, seed, pale, dark, rings=9.0):
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size - 0.5
    cx, cy = rng.uniform(-0.2, 0.2, 2)
    rad = np.sqrt((x - cx) ** 2 + (y - cy) ** 2) + (noise(size, size, 40, 40, seed) - 0.5) * 0.06
    ang = np.arctan2(y - cy, x - cx)
    phase = (rad * rings * 2) % 1.0
    late = ss(0.55, 0.9, phase) * (1 - ss(0.92, 1.0, phase))
    speck = noise(size, size, 2.2, 2.2, seed + 1)
    ray = ss(0.86, 0.95, np.abs(np.sin(ang * 4 + rng.uniform(0, 6)))) * ss(0.02, 0.2, rad) * ss(0.3, 0.6, noise(size, size, 25, 25, seed + 3))
    tone = np.clip(0.35 + late * 0.35 + (speck - 0.5) * 0.3 + ray * 0.5, 0, 1)[..., None]
    col = mix(pale, dark, tone) * 0.82
    height = late * 0.3 - ray * 1.0 + (speck - 0.5) * 0.4
    return np.clip(col, 0, 1), height, np.clip(0.86 + (speck - 0.5) * 0.1, 0, 1)


class Sheet:
    """Pixel layout of a trim sheet and the UV lookups the mesh code uses."""

    def __init__(self, w, h):
        self.w, self.h = w, h
        self.strips = {}
        self.tiles = {}
        self.color = np.zeros((h, w, 3), np.float32)
        self.normal = np.zeros((h, w, 3), np.float32)
        self.normal[..., :] = (0.5, 0.5, 1.0)
        self.orm = np.zeros((h, w, 3), np.float32)
        self.orm[..., 0] = 1.0
        self.orm[..., 1] = 0.7
        self.emit = None

    def put(self, cls, y0, x0, col, height=None, rough=None, metal=None, nstrength=1.6, tile=False):
        h, w = col.shape[:2]
        self.color[y0:y0 + h, x0:x0 + w] = col
        if height is not None:
            self.normal[y0:y0 + h, x0:x0 + w] = normal_from_height(height, nstrength)
        if rough is not None:
            self.orm[y0:y0 + h, x0:x0 + w, 1] = rough
        if metal is not None:
            self.orm[y0:y0 + h, x0:x0 + w, 2] = metal
        rect = (x0 / self.w, 1.0 - (y0 + h) / self.h, (x0 + w) / self.w, 1.0 - y0 / self.h)
        (self.tiles if tile else self.strips).setdefault(cls, []).append(rect)
        return rect

    def layout(self):
        return {"w": self.w, "h": self.h, "strips": self.strips, "tiles": self.tiles}


def wood_sheet(seed, pale, dark, edge, rough, wear, grime, nails, contrast=1.0, size=2048, age=0.0):
    s = Sheet(size, size)
    k = size / 2048.0
    y = 0
    for i in range(5):
        hh = int(256 * k)
        c, hgt, r = wood_strip(hh, size, seed + i * 17, 0.20, 1.6, pale, dark, rings=95 + 12 * i,
                               sawn="flat" if i % 3 != 2 else "quarter", wear=wear, edge=edge,
                               grime=grime, knots=(2 if i in (0, 3) else 0), checks=0.3,
                               rough=rough, nails=nails and i in (1, 4), contrast=contrast, age=age)
        s.put("wide", y, 0, c, hgt, r, 0.0, nstrength=2.0 * k)
        y += hh
    for i in range(4):
        hh = int(128 * k)
        c, hgt, r = wood_strip(hh, size, seed + 200 + i * 13, 0.10, 1.6, pale, dark, rings=120 + 15 * i,
                               sawn="quarter" if i % 2 else "flat", wear=wear * 1.15, edge=edge,
                               grime=grime, knots=(1 if i == 2 else 0), checks=0.35, rough=rough,
                               contrast=contrast, age=age)
        s.put("narrow", y, 0, c, hgt, r, 0.0, nstrength=2.0 * k)
        y += hh
    for i in range(4):
        hh = int(32 * k)
        c, hgt, r = wood_strip(hh, size, seed + 400 + i * 11, 0.03, 1.92, pale, dark, rings=160,
                               sawn="quarter", wear=wear * 1.2, edge=edge, grime=grime, checks=0.15,
                               rough=rough, contrast=contrast, age=age * 0.7)
        s.put("thin", y, 0, c, hgt, r, 0.0, nstrength=1.6 * k)
        y += hh
    t = int(128 * k)
    for i in range(size // t):
        c, hgt, r = end_grain(t, seed + 600 + i, pale, dark, rings=5 + (i % 4) * 2)
        s.put("end", y, i * t, c, hgt, r, 0.0, nstrength=1.5 * k, tile=True)
    return s


def counter_sheet(seed, w=4096, h=1024):
    s = Sheet(w, h)
    pale, dark = hx("#431b0d"), hx("#120605")
    c, hgt, r = wood_strip(512, w, seed, 0.50, 4.0, pale, dark, rings=150, sawn="quarter", wear=0,
                           grime=0.16, knots=0, checks=0.08, rough=0.24, contrast=0.55)
    ys = np.arange(512)[:, None]
    rub = ss(150.0, 10.0, 511 - ys) * (0.4 + 0.7 * noise(512, w, 260, 40, seed + 50))
    c = mix(c, c * 1.35 + 0.025, (rub * 0.5)[..., None])
    scratch = ss(0.80, 0.9, noise(512, w, 90, 0.9, seed + 51)) * 0.5 + ss(0.84, 0.92, noise(512, w, 1.0, 60, seed + 52)) * 0.25
    r = r * 0.55 + 0.10 + scratch * 0.18 + rub * 0.10
    smear = noise(512, w, 190, 120, seed + 53)
    r = r + (smear - 0.5) * 0.16
    rng = np.random.default_rng(seed + 54)
    xs = np.arange(w)[None, :]
    for _ in range(9):
        cx, cy, rad = rng.uniform(0, w), rng.uniform(150, 420), rng.uniform(52, 62)
        d = np.sqrt(np.minimum(np.abs(xs - cx), w - np.abs(xs - cx)) ** 2 + (ys - cy) ** 2)
        ringm = ss(3.5, 0.5, np.abs(d - rad)) * rng.uniform(0.25, 0.6) * ss(0.25, 0.7, noise(512, w, 30, 30, seed + 55))
        r = r + ringm * 0.22
        c = c * (1.0 + 0.10 * ringm[..., None])
    s.put("top", 0, 0, np.clip(c, 0, 1), hgt * 0.5, np.clip(r, 0.08, 0.6), 0.0, nstrength=1.2)
    y = 512
    for i in range(2):
        c, hgt, r = wood_strip(96, w, seed + 70 + i, 0.07, 3.0, pale, dark, rings=80, sawn="quarter",
                               wear=0.45, edge=hx("#8a4a26"), grime=0.1, checks=0.1, rough=0.26, contrast=0.6)
        s.put("edge", y, 0, c, hgt * 0.5, r * 0.6 + 0.08, 0.0, nstrength=1.2)
        y += 96
    c, hgt, r = wood_strip(128, w, seed + 80, 0.5, 8.0, pale * 0.8, dark, rings=40, wear=0, rough=0.55)
    s.put("under", y, 0, c, hgt, r, 0.0)
    y += 128
    for i in range(w // 192):
        c, hgt, r = end_grain(192, seed + 90 + i, pale, dark, rings=6)
        s.put("end", y, i * 192, c, hgt, r * 0.6, 0.0, tile=True)
    return s


def plaque_image(seed, w=256, h=768):
    c, hgt, r = wood_strip(w, h, seed, 0.17, 0.5, hx("#dcc096"), hx("#a98658"), rings=70, sawn="quarter",
                           wear=0.3, edge=hx("#b89464"), grime=0.2, checks=0.06, rough=0.6, contrast=0.32, wobble=0.3, meander=0.12)
    return np.rot90(c).copy(), np.rot90(normal_from_height(hgt, 1.5)).copy(), np.rot90(r).copy()


def steel_sheet(seed, size=1024):
    s = Sheet(size, size)
    base = rgb(0.80, 0.81, 0.82)
    h = 512
    brush = noise(h, size, 420, 1.1, seed) - 0.5
    smear = noise(h, size, 160, 110, seed + 1)
    ys = (np.arange(h) / h)[:, None]
    soot = ss(0.80, 1.0, ys + (noise(h, size, 90, 24, seed + 2) - 0.5) * 0.22)
    drips = ss(0.74, 0.90, noise(h, size, 4, 220, seed + 3)) * ss(0.42, 0.0, ys + (noise(1, size, 30, 1, seed + 4) - 0.5) * 0.4)
    col = base * (1.0 + brush[..., None] * 0.07) * (0.95 + 0.10 * smear[..., None])
    heat = ss(0.55, 0.9, ys + (noise(h, size, 150, 40, seed + 5) - 0.5) * 0.25)[..., None]
    col = mix(col, col * rgb(0.96, 0.84, 0.66), heat * 0.6)
    col = mix(col, rgb(0.12, 0.10, 0.09), soot[..., None] * 0.8)
    col = mix(col, col * rgb(0.80, 0.70, 0.58), drips[..., None] * 0.5)
    rough = 0.265 + brush * 0.05 + (smear - 0.5) * 0.09 + soot * 0.2 + drips * 0.05
    metal = 1.0 - soot * 0.6
    s.put("pot", 0, 0, np.clip(col, 0, 1), brush * 0.5, np.clip(rough, 0.12, 0.95), np.clip(metal, 0, 1), nstrength=0.5)
    h2 = 256
    brush = noise(h2, size, 300, 1.1, seed + 10) - 0.5
    smear = noise(h2, size, 90, 70, seed + 11)
    spots = ss(0.80, 0.92, noise(h2, size, 9, 9, seed + 12)) * ss(0.4, 0.7, noise(h2, size, 80, 80, seed + 13))
    col = base * (1.0 + brush[..., None] * 0.07) * (0.92 + 0.14 * smear[..., None])
    col = mix(col, col * rgb(0.78, 0.68, 0.56), spots[..., None] * 0.5)
    s.put("plate", 512, 0, np.clip(col, 0, 1), brush * 0.5, np.clip(0.27 + brush * 0.05 + (smear - 0.5) * 0.10 + spots * 0.1, 0.12, 0.9), 1.0 - spots * 0.25, nstrength=0.5)
    t = 256
    y, x = np.mgrid[0:t, 0:t].astype(np.float32)
    period = t / 16.0
    a = np.abs(((x + y) / period) % 1.0 - 0.5)
    b = np.abs(((x - y) / period) % 1.0 - 0.5)
    wire = np.clip(ss(0.30, 0.42, a) + ss(0.30, 0.42, b), 0, 1)
    colm = mix(rgb(0.07, 0.065, 0.06), base * 0.95, wire[..., None])
    for i in range(2):
        s.put("mesh", 768, i * t, colm, wire, mix(0.9, 0.35, wire), mix(0.1, 1.0, wire), nstrength=2.5, tile=True)
    hh = 256
    dent = fbm(hh, 512, 60, 60, seed + 20)
    grimy = ss(0.45, 0.8, noise(hh, 512, 60, 120, seed + 21))
    ysp = (np.arange(hh) / hh)[:, None]
    splash = ss(0.25, 1.0, ysp) * ss(0.5, 0.78, noise(hh, 512, 9, 30, seed + 22))
    brush = noise(hh, 512, 1.2, 200, seed + 23) - 0.5
    col = base * 0.86 * (1.0 + brush[..., None] * 0.18)
    col = mix(col, rgb(0.33, 0.25, 0.17), np.clip(grimy * 0.45 + splash * 0.5, 0, 1)[..., None])
    s.put("panel", 768, 512, np.clip(col, 0, 1), dent * 3.0, np.clip(0.38 + grimy * 0.3 + splash * 0.3, 0, 1), 1.0 - grimy * 0.4 - splash * 0.3, nstrength=1.5, tile=True)
    return s


def roof_sheet(seed, size=1024, waves=8):
    s = Sheet(size, size)
    xs = (np.arange(size) / size)[None, :]
    ys = (np.arange(size) / size)[:, None]
    crest = 0.5 + 0.5 * np.cos(xs * waves * 2 * np.pi)
    spangle = noise(size, size, 9, 9, seed)
    blot = fbm(size, size, 240, 300, seed + 1)
    zinc = mix(rgb(0.36, 0.40, 0.47), rgb(0.60, 0.64, 0.70), (0.25 + 0.5 * spangle + 0.25 * crest)[..., None])
    streak = ss(0.56, 0.80, noise(size, size, 7, 420, seed + 2))
    edge = ss(0.60, 1.0, ys + (noise(size, size, 40, 60, seed + 3) - 0.5) * 0.5)
    top = ss(0.10, 0.0, ys + (noise(1, size, 30, 1, seed + 6) - 0.5) * 0.08)
    patch = ss(0.56, 0.74, blot + (noise(size, size, 22, 30, seed + 4) - 0.5) * 0.25)
    rust = np.clip(patch * 0.9 + edge * 0.85 + streak * (1 - crest) * 0.7 + top * 0.6, 0, 1)
    rustc = mix(rgb(0.50, 0.24, 0.10), rgb(0.24, 0.10, 0.06), noise(size, size, 16, 16, seed + 5)[..., None])
    col = mix(zinc, rustc, rust[..., None] * 0.92)
    dirt = (1 - crest) * 0.28 + ss(0.5, 0.9, noise(size, size, 150, 200, seed + 7)) * 0.2
    col = col * (1.0 - dirt[..., None])
    rough = 0.42 + rust * 0.45 + dirt * 0.2 + (spangle - 0.5) * 0.15
    metal = 0.55 * (1.0 - rust)
    height = (noise(size, size, 5, 5, seed + 8) - 0.5) * rust
    s.put("roof", 0, 0, np.clip(col, 0, 1), height, np.clip(rough, 0.2, 1), np.clip(metal, 0, 1), nstrength=2.0, tile=True)
    return s


def dark_metal_sheet(seed, size=512):
    s = Sheet(size, size)
    pit = noise(size, size, 3, 3, seed)
    blot = fbm(size, size, 90, 90, seed + 1)
    fine = fbm(size, size, 14, 14, seed + 3)
    rust = ss(0.60, 0.82, blot * 0.55 + fine * 0.45 + (pit - 0.5) * 0.25) * 0.55
    worn = ss(0.66, 0.84, noise(size, size, 60, 8, seed + 2))
    col = mix(rgb(0.060, 0.058, 0.060), rgb(0.105, 0.10, 0.10), pit[..., None])
    col = mix(col, rgb(0.20, 0.105, 0.06), rust[..., None] * 0.7)
    col = mix(col, rgb(0.30, 0.29, 0.28), worn[..., None] * 0.25)
    s.put("all", 0, 0, col, (pit - 0.5) * 1.5 - rust, np.clip(0.55 + rust * 0.35 - worn * 0.2 + (pit - 0.5) * 0.2, 0, 1), np.clip(0.75 - rust * 0.6, 0, 1), nstrength=1.2, tile=True)
    return s


def brass_sheet(seed, size=512):
    s = Sheet(size, size)
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    height = np.zeros((size, size), np.float32)
    for _ in range(700):
        cx, cy, rad = rng.uniform(0, size), rng.uniform(0, size), rng.uniform(9, 17)
        dx = np.minimum(np.abs(x - cx), size - np.abs(x - cx))
        dy = np.minimum(np.abs(y - cy), size - np.abs(y - cy))
        height = np.maximum(height, 1.0 - (dx * dx + dy * dy) / (rad * rad))
    height = np.clip(height, 0, 1)
    tarn = fbm(size, size, 110, 110, seed + 1)
    smear = noise(size, size, 40, 40, seed + 2)
    col = mix(rgb(0.90, 0.70, 0.36), rgb(0.74, 0.52, 0.24), (1 - height)[..., None] * 0.45)
    dk = ss(0.5, 0.74, tarn)
    col = mix(col, rgb(0.30, 0.19, 0.09), dk[..., None] * 0.55)
    s.put("all", 0, 0, col, height * 0.5, np.clip(0.24 + dk * 0.35 + (smear - 0.5) * 0.22 + (1 - height) * 0.08, 0.1, 1), np.clip(1.0 - dk * 0.45, 0, 1), nstrength=0.7, tile=True)
    return s


def cloth_sheet(seed, size=512):
    s = Sheet(size, size)
    h = 256
    y, x = np.mgrid[0:h, 0:size].astype(np.float32)
    warp = 0.5 + 0.5 * np.sin(x * 2 * np.pi / 4.0)
    weft = 0.5 + 0.5 * np.sin(y * 2 * np.pi / 4.0)
    over = ((np.floor(x / 4.0) + np.floor(y / 4.0)) % 2).astype(np.float32)
    weave = mix(warp, weft, over)
    blot = noise(h, size, 80, 80, seed)
    col = rgb(0.90, 0.88, 0.83) * (0.86 + 0.14 * weave[..., None]) * (0.9 + 0.2 * blot[..., None])
    stripe = ss(0.035, 0.025, np.abs(y / h - 0.18)) + ss(0.012, 0.006, np.abs(y / h - 0.26))
    col = mix(col, rgb(0.20, 0.32, 0.52) * (0.8 + 0.3 * weave[..., None]), np.clip(stripe, 0, 1)[..., None] * 0.9)
    stain = ss(0.62, 0.8, noise(h, size, 50, 50, seed + 1))
    col = mix(col, col * rgb(0.80, 0.68, 0.52), stain[..., None] * 0.5)
    s.put("towel", 0, 0, np.clip(col, 0, 1), weave, 0.92, 0.0, nstrength=1.6, tile=True)
    hr = 128
    yr, xr = np.mgrid[0:hr, 0:size].astype(np.float32)
    tw = 0.5 + 0.5 * np.sin((xr / 16.0 + yr / hr * 3.0) * 2 * np.pi)
    fibre = noise(hr, size, 9, 2, seed + 2)
    colr = mix(rgb(0.42, 0.31, 0.18), rgb(0.80, 0.66, 0.42), (tw * 0.7 + fibre * 0.3)[..., None])
    s.put("rope", 256, 0, colr, tw + fibre * 0.3, 0.9, 0.0, nstrength=3.0, tile=True)
    wf = 0.5 + 0.5 * np.sin(yr * 2 * np.pi / 8.0) * np.sin(xr * 2 * np.pi / 16.0 + np.floor(yr / 8.0) * np.pi)
    colb = mix(rgb(0.40, 0.29, 0.16), rgb(0.76, 0.61, 0.38), (wf * 0.7 + fibre * 0.3)[..., None])
    s.put("wicker", 384, 0, colb, wf, 0.85, 0.0, nstrength=3.0, tile=True)
    return s


def resize(img, w, h):
    sh, sw = img.shape[:2]
    ys = (np.arange(h) + 0.5) * sh / h - 0.5
    xs = (np.arange(w) + 0.5) * sw / w - 0.5
    if sh > h * 1.5 or sw > w * 1.5:
        fy, fx = max(int(round(sh / h)), 1), max(int(round(sw / w)), 1)
        hh, ww = (sh // fy) * fy, (sw // fx) * fx
        img = img[:hh, :ww].reshape(hh // fy, fy, ww // fx, fx, -1).mean((1, 3))
        return resize(img, w, h)
    y0 = np.clip(np.floor(ys).astype(int), 0, sh - 1)
    x0 = np.clip(np.floor(xs).astype(int), 0, sw - 1)
    y1 = np.clip(y0 + 1, 0, sh - 1)
    x1 = np.clip(x0 + 1, 0, sw - 1)
    wy = np.clip(ys - y0, 0, 1)[:, None, None]
    wx = np.clip(xs - x0, 0, 1)[None, :, None]
    a = img[y0][:, x0] * (1 - wx) + img[y0][:, x1] * wx
    b = img[y1][:, x0] * (1 - wx) + img[y1][:, x1] * wx
    return (a * (1 - wy) + b * wy).astype(np.float32)


def noren_images(src, seed, w=2048, h=512):
    sh = src.shape[0]
    crop = src[int(sh * 0.035):int(sh * 0.965), :, :3]
    col = resize(crop, w, h)
    ys = (np.arange(h) / h)[:, None]
    fade = noise(h, w, 300, 200, seed)
    col = col * (0.84 + 0.22 * fade[..., None])
    damp = ss(0.80, 1.0, ys + (noise(h, w, 60, 40, seed + 1) - 0.5) * 0.16)
    col = col * (1.0 - 0.30 * damp[..., None])
    sun = ss(0.14, 0.0, ys + (noise(1, w, 80, 1, seed + 2) - 0.5) * 0.08)
    col = mix(col, col * rgb(1.0, 0.86, 0.80) + 0.03, sun[..., None] * 0.35)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    weave = mix(0.5 + 0.5 * np.sin(x * np.pi / 1.5), 0.5 + 0.5 * np.sin(y * np.pi / 1.5), ((np.floor(x / 3) + np.floor(y / 3)) % 2))
    crease = fbm(h, w, 40, 160, seed + 3)
    normal = normal_from_height(weave * 0.35 + crease * 5.0, 1.4)
    rough = np.clip(0.88 - damp * 0.25, 0, 1)
    return np.clip(col, 0, 1), normal, rough


def lantern_sheet(src, seed, size=1024):
    s = Sheet(size, size)
    big = resize(src[..., :3], size, 512)
    form = fbm(512, size, 26, 20, seed)
    fibre = noise(512, size, 22, 1.4, seed + 1)
    big = big * (0.9 + 0.2 * form[..., None])
    s.put("big", 0, 0, np.clip(big, 0, 1), fibre, 0.9, 0.0, nstrength=0.6, tile=True)
    ys = (np.arange(512) / 512)[:, None]
    lum = big.max(-1)
    ink = ss(0.30, 0.12, lum)
    hot = np.exp(-((ys - 0.52) / 0.33) ** 2)
    trans = (0.34 + 0.9 * hot) * (0.82 + (0.5 - form) * 0.7) * (1.0 - 0.22 * fibre) * (1.0 - ink * 0.96)
    warm = mix(rgb(1.0, 0.22, 0.07), rgb(1.0, 0.62, 0.24), (hot * hot)[..., None])
    emit = np.zeros((size, size, 3), np.float32)
    emit[0:512] = warm * trans[..., None]
    h2, w2 = 256, 512
    y2 = (np.arange(h2) / h2)[:, None]
    for i, (paper, glow_a, glow_b, banded) in enumerate([
        (rgb(0.78, 0.10, 0.07), rgb(1.0, 0.20, 0.06), rgb(1.0, 0.58, 0.22), False),
        (rgb(0.90, 0.84, 0.70), rgb(1.0, 0.62, 0.30), rgb(1.0, 0.86, 0.60), True),
    ]):
        f2 = fbm(h2, w2, 20, 16, seed + 10 + i)
        fb = noise(h2, w2, 18, 1.3, seed + 20 + i)
        ribs = ss(0.10, 0.02, np.abs(((y2 * 11.0) % 1.0) - 0.5) - 0.38)
        c = np.broadcast_to(paper, (h2, w2, 3)) * (0.86 + 0.26 * f2[..., None])
        inkm = np.zeros((h2, w2), np.float32)
        if banded:
            band = ss(0.02, 0.0, np.abs(y2 - 0.22) - 0.035) + ss(0.02, 0.0, np.abs(y2 - 0.80) - 0.035)
            band = np.clip(np.broadcast_to(band, (h2, w2)), 0, 1)
            c = mix(c, rgb(0.70, 0.10, 0.07), band[..., None])
            inkm = band * 0.55
        c = c * (1.0 - 0.18 * ribs[..., None])
        s.put("small%d" % i, 512, i * w2, np.clip(c, 0, 1), fb, 0.9, 0.0, nstrength=0.5, tile=True)
        hot2 = np.exp(-((y2 - 0.5) / 0.36) ** 2)
        tr = (0.38 + 0.85 * hot2) * (0.84 + (0.5 - f2) * 0.6) * (1 - 0.2 * fb) * (1 - 0.25 * ribs) * (1 - inkm)
        emit[512:768, i * w2:(i + 1) * w2] = mix(glow_a, glow_b, (hot2 * hot2)[..., None]) * tr[..., None]
    capc, caph, capr = wood_strip(256, size, seed + 40, 0.2, 1.0, hx("#3a2a1e"), hx("#0e0a08"), wear=0.3, edge=hx("#6a4a30"), rough=0.5)
    s.put("cap", 768, 0, capc, caph, capr, 0.0, tile=True)
    s.emit = np.clip(emit, 0, 1)
    return s


def sign_sheet(sign, posters, seed, size=2048):
    s = Sheet(size, size)
    s.color[:] = rgb(0.80, 0.73, 0.58)
    s.orm[..., 1] = 0.86
    sg = resize(sign[..., :3], 768, 1024)
    s.put("sign", 0, 0, sg, sg.mean(-1) * 2.0, 0.72, 0.0, nstrength=1.5, tile=True)
    ph, pw = posters.shape[:2]
    names = ["fire", "open", "beer", "cat"]
    for i in range(4):
        r, c = divmod(i, 2)
        cell = posters[r * ph // 2 + 6:(r + 1) * ph // 2 - 6, c * pw // 2 + 6:(c + 1) * pw // 2 - 6, :3]
        img = resize(cell, 512, 680)
        x0 = 768 + (i % 2) * 512
        y0 = (i // 2) * 680
        s.put(names[i], y0, x0, img, img.mean(-1), 0.88, 0.0, nstrength=0.8, tile=True)
    labels = [
        (hx("#f1ead6"), hx("#b3261e"), "band"), (hx("#e9c46a"), hx("#2b2b2b"), "band"),
        (hx("#2c5a3f"), hx("#e8dcb8"), "dot"), (hx("#f1ead6"), hx("#1f3d6b"), "dot"),
        (hx("#c8442f"), hx("#f1ead6"), "band"), (hx("#f5f0e2"), hx("#222222"), "lines"),
    ]
    for i, (bg, fg, kind) in enumerate(labels):
        hh, ww = 256, 256
        y, x = np.mgrid[0:hh, 0:ww].astype(np.float32) / 256.0
        paper = noise(hh, ww, 20, 20, seed + i)
        c = np.broadcast_to(bg, (hh, ww, 3)) * (0.9 + 0.2 * paper[..., None])
        if kind == "band":
            m = ss(0.02, 0.0, np.abs(y - 0.5) - 0.2)
            c = mix(c, fg, m[..., None])
            m2 = ss(0.012, 0.0, np.abs(y - 0.5) - 0.06) * ss(0.01, 0.0, np.abs(x - 0.5) - 0.28)
            c = mix(c, bg, m2[..., None])
        elif kind == "dot":
            m = ss(0.02, 0.0, np.sqrt((x - 0.5) ** 2 + (y - 0.45) ** 2) - 0.22)
            c = mix(c, fg, m[..., None])
            m2 = ss(0.01, 0.0, np.abs(y - 0.84) - 0.03) * ss(0.01, 0.0, np.abs(x - 0.5) - 0.3)
            c = mix(c, fg, m2[..., None])
        else:
            m = np.zeros((hh, ww), np.float32)
            for k in range(5):
                m = np.maximum(m, ss(0.008, 0.0, np.abs(x - (0.2 + 0.15 * k)) - 0.022) * ss(0.02, 0.0, np.abs(y - 0.5) - (0.22 + 0.06 * hash01(np.float32(k), seed))))
            c = mix(c, fg, m[..., None])
            c = mix(c, hx("#b3261e"), (ss(0.01, 0, np.abs(x - 0.9) - 0.03) * ss(0.01, 0, np.abs(y - 0.85) - 0.03))[..., None])
        s.put("label%d" % i, 1360 + (i // 3) * 256, 768 + (i % 3) * 256, np.clip(c, 0, 1), None, 0.8, 0.0, tile=True)
    t = 512
    y, x = (np.mgrid[0:t, 0:t].astype(np.float32) + 0.5) / t - 0.5
    rad, ang = np.sqrt(x * x + y * y), np.arctan2(x, -y)
    face = rgb(0.90, 0.86, 0.74) * (0.86 + 0.2 * fbm(t, t, 40, 40, seed + 40)[..., None])
    face = face * (1.0 - 0.35 * ss(0.30, 0.5, rad)[..., None])
    ink = rgb(0.10, 0.08, 0.07)
    turn = (ang / (2 * np.pi)) % 1.0
    hour = np.abs(((turn * 12.0 + 0.5) % 1.0) - 0.5) / 12.0 * 2 * np.pi * rad
    minute = np.abs(((turn * 60.0 + 0.5) % 1.0) - 0.5) / 60.0 * 2 * np.pi * rad
    marks = ss(0.012, 0.007, hour) * ss(0.33, 0.35, rad) * ss(0.435, 0.415, rad)
    marks = np.maximum(marks, ss(0.004, 0.002, minute) * ss(0.395, 0.405, rad) * ss(0.435, 0.425, rad))
    marks = np.maximum(marks, ss(0.006, 0.002, np.abs(rad - 0.455)))

    def hand(angle, length, width):
        dx, dy = np.sin(angle), -np.cos(angle)
        along = x * dx + y * dy
        across = np.abs(x * dy - y * dx)
        return ss(width, width * 0.6, across) * ss(-0.05, -0.03, along) * ss(length, length - 0.02, along)

    hands = np.maximum(hand(2 * np.pi * (11.0 + 40.0 / 60.0) / 12.0, 0.24, 0.016), hand(2 * np.pi * 40.0 / 60.0, 0.36, 0.010))
    face = mix(face, ink, np.clip(marks + hands, 0, 1)[..., None] * 0.92)
    s.put("clock", 1300, 20, np.clip(face, 0, 1), None, 0.6, 0.0, tile=True)
    pp = 256
    paper = fbm(pp, 768, 30, 30, seed + 30)
    fib = noise(pp, 768, 30, 1.5, seed + 31)
    c = rgb(0.88, 0.82, 0.68) * (0.85 + 0.25 * paper[..., None]) * (0.95 + 0.1 * fib[..., None])
    s.put("paper", 1024, 0, np.clip(c, 0, 1), fib, 0.9, 0.0, tile=True)
    return s


def porcelain_image(seed, size=512):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    col = np.broadcast_to(rgb(0.93, 0.92, 0.88), (size, size, 3)).copy()
    col *= (0.96 + 0.06 * noise(size, size, 60, 60, seed)[..., None])
    red = rgb(0.66, 0.13, 0.10)
    band = ss(0.004, 0.0, np.abs(y - 0.06) - 0.012) + ss(0.004, 0.0, np.abs(y - 0.24) - 0.008)
    cell = (x * 16.0) % 1.0
    cy = (y - 0.15) / 0.07
    key = np.zeros_like(x)
    for (a, b, c0, d) in [(0.1, 0.9, -0.9, -0.6), (0.1, 0.25, -0.9, 0.9), (0.1, 0.72, 0.6, 0.9), (0.57, 0.72, -0.2, 0.9), (0.3, 0.72, -0.2, 0.1), (0.3, 0.45, -0.2, 0.45)]:
        key = np.maximum(key, ((cell > a) & (cell < b) & (cy > c0) & (cy < d)).astype(np.float32))
    col = mix(col, red, np.clip(band + key, 0, 1)[..., None] * 0.92)
    blue = rgb(0.16, 0.26, 0.50)
    wave = ss(0.006, 0.0, np.abs(y - 0.62 - 0.02 * np.sin(x * 2 * np.pi * 12)) - 0.006) + ss(0.004, 0, np.abs(y - 0.52) - 0.006)
    col = mix(col, blue, np.clip(wave, 0, 1)[..., None] * 0.85)
    return np.clip(col, 0, 1)


def food_sheet(seed, size=1024):
    s = Sheet(size, size)
    t = 256
    rng = np.random.default_rng(seed)

    def scatter(base, cols, n, rad, elong=1.0, seed2=0):
        c = np.broadcast_to(base, (t, t, 3)).copy() * (0.85 + 0.3 * noise(t, t, 30, 30, seed + seed2)[..., None])
        hgt = np.zeros((t, t), np.float32)
        y, x = np.mgrid[0:t, 0:t].astype(np.float32)
        for i in range(n):
            cx, cy = rng.uniform(0, t, 2)
            ang = rng.uniform(0, np.pi)
            r0 = rad * rng.uniform(0.7, 1.3)
            dx = np.minimum(np.abs(x - cx), t - np.abs(x - cx)) * np.sign(x - cx)
            dy = np.minimum(np.abs(y - cy), t - np.abs(y - cy)) * np.sign(y - cy)
            u = dx * np.cos(ang) + dy * np.sin(ang)
            v = -dx * np.sin(ang) + dy * np.cos(ang)
            d = np.sqrt((u / elong) ** 2 + v ** 2) / r0
            m = ss(1.0, 0.75, d)
            shade = rng.uniform(0.8, 1.15)
            cc = cols[rng.integers(len(cols))] * shade
            c = mix(c, cc * (1.0 - 0.25 * d[..., None].clip(0, 1)), m[..., None])
            hgt = np.maximum(hgt, m * (1.0 - 0.5 * d.clip(0, 1)) + i * 1e-4)
        return np.clip(c, 0, 1), hgt

    items = {
        "scallion": scatter(rgb(0.20, 0.36, 0.12), [rgb(0.36, 0.62, 0.20), rgb(0.62, 0.78, 0.36), rgb(0.86, 0.90, 0.70)], 520, 7, 1.0, 1),
        "menma": scatter(rgb(0.45, 0.30, 0.14), [rgb(0.72, 0.52, 0.26), rgb(0.62, 0.42, 0.20)], 110, 9, 3.6, 2),
        "corn": scatter(rgb(0.70, 0.48, 0.10), [rgb(0.98, 0.80, 0.22), rgb(0.95, 0.70, 0.16)], 420, 7.5, 1.1, 3),
        "sprouts": scatter(rgb(0.62, 0.58, 0.42), [rgb(0.93, 0.90, 0.78), rgb(0.86, 0.82, 0.64)], 200, 4.2, 6.5, 4),
        "kimchi": scatter(rgb(0.50, 0.10, 0.05), [rgb(0.80, 0.20, 0.10), rgb(0.90, 0.42, 0.20), rgb(0.93, 0.80, 0.62)], 150, 13, 1.8, 5),
        "egg": scatter(rgb(0.30, 0.17, 0.08), [rgb(0.62, 0.40, 0.20), rgb(0.54, 0.33, 0.16)], 14, 46, 1.25, 6),
        "naruto": scatter(rgb(0.75, 0.70, 0.62), [rgb(0.96, 0.94, 0.90), rgb(0.95, 0.72, 0.76)], 60, 20, 1.0, 7),
    }
    for i, (name, (c, hgt)) in enumerate(items.items()):
        s.put(name, (i // 4) * t, (i % 4) * t, c, hgt * 6.0, np.clip(0.42 + (1 - hgt) * 0.25, 0, 1), 0.0, nstrength=1.6, tile=True)
    swirl = fbm(t, t, 60, 60, seed + 50)
    oil = ss(0.60, 0.72, noise(t, t, 12, 12, seed + 51))
    broth = mix(rgb(0.50, 0.33, 0.14), rgb(0.80, 0.62, 0.34), swirl[..., None])
    broth = mix(broth, rgb(0.95, 0.80, 0.45), oil[..., None] * 0.5)
    s.put("broth", t, 3 * t, broth, oil, np.clip(0.10 + swirl * 0.1, 0, 1), 0.0, nstrength=0.8, tile=True)
    foam = ss(0.52, 0.70, fbm(t, t, 26, 26, seed + 60))
    water = mix(rgb(0.48, 0.46, 0.36), rgb(0.86, 0.84, 0.74), foam[..., None])
    s.put("water", 2 * t, 0, water, foam, np.clip(0.12 + foam * 0.4, 0, 1), 0.0, nstrength=1.5, tile=True)
    soy = np.broadcast_to(rgb(0.07, 0.03, 0.02), (t, t, 3)).copy()
    s.put("soy", 2 * t, t, soy, None, 0.12, 0.0, tile=True)
    chili = mix(rgb(0.55, 0.07, 0.02), rgb(0.85, 0.25, 0.05), noise(t, t, 8, 8, seed + 70)[..., None])
    s.put("chili", 2 * t, 2 * t, chili, None, 0.2, 0.0, tile=True)
    pick = mix(rgb(0.72, 0.30, 0.34), rgb(0.93, 0.62, 0.62), noise(t, t, 6, 12, seed + 71)[..., None])
    s.put("ginger", 2 * t, 3 * t, pick, noise(t, t, 6, 12, seed + 72), 0.4, 0.0, tile=True)
    flame = np.zeros((t, t, 3), np.float32)
    yy = (np.arange(t) / t)[:, None]
    fl = ss(1.0, 0.2, yy) * (0.5 + 0.5 * noise(t, t, 10, 40, seed + 73))
    flame[:] = mix(rgb(1.0, 0.45, 0.10), rgb(0.25, 0.45, 1.0), np.broadcast_to(ss(0.3, 0.9, yy), (t, t))[..., None]) * fl[..., None]
    s.put("flame", 3 * t, 0, flame, None, 0.5, 0.0, tile=True)
    ember = ss(0.45, 0.75, fbm(t, t, 18, 18, seed + 74))
    coal = mix(rgb(0.05, 0.045, 0.04), rgb(1.0, 0.36, 0.06), ember[..., None])
    s.put("coal", 3 * t, t, coal, ember, 0.9, 0.0, tile=True)
    return s


def glass_image(size=64):
    img = np.zeros((size, size * 4, 4), np.float32)
    tints = [(0.80, 0.90, 0.88, 0.30), (0.16, 0.36, 0.16, 0.72), (0.34, 0.18, 0.06, 0.78), (0.92, 0.95, 0.96, 0.20)]
    for i, t in enumerate(tints):
        img[:, i * size:(i + 1) * size] = t
    return img


def to_u8(img):
    return (np.clip(img, 0, 1) * 255.0 + 0.5).astype(np.uint8)


def swatch_image(colors, size=16):
    img = np.zeros((size, size * len(colors), 3), np.float32)
    for i, c in enumerate(colors):
        img[:, i * size:(i + 1) * size] = c
    return img
