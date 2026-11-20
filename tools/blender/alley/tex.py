"""Procedural PBR texture sets baked to PNG with numpy. Row 0 is the bottom of the image.
Every tiling set is periodic by construction. Heights are in metres."""
import os

import bpy
import numpy as np

from kit import TEX_DIR


def rng(seed):
    return np.random.default_rng(seed)


def fbm(n, beta=2.0, seed=0, lo=1.0, hi=None, aniso=(1.0, 1.0), m=None):
    """Periodic spectral noise in 0..1. aniso stretches features along (u, v)."""
    m = m or n
    r = rng(seed)
    white = r.standard_normal((m, n))
    fy = np.fft.fftfreq(m)[:, None] * m * aniso[1]
    fx = np.fft.fftfreq(n)[None, :] * n * aniso[0]
    f = np.sqrt(fx * fx + fy * fy)
    amp = np.where(f > 0, 1.0 / np.maximum(f, 1e-6) ** (beta / 2 + 0.5), 0.0)
    amp[f < lo] = 0
    if hi:
        amp[f > hi] = 0
    out = np.fft.ifft2(np.fft.fft2(white) * amp).real
    out -= out.min()
    return out / max(out.max(), 1e-9)


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blur(a, radius):
    m, n = a.shape[:2]
    fy = np.fft.fftfreq(m)[:, None]
    fx = np.fft.fftfreq(n)[None, :]
    g = np.exp(-2 * (np.pi * radius) ** 2 * (fx * fx + fy * fy))
    if a.ndim == 3:
        g = g[..., None]
    return np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * g, axes=(0, 1)).real


def normal_map(h, metres_per_px, strength=1.0):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * metres_per_px)
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * metres_per_px)
    nx, ny = -dx * strength, -dy * strength
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1)
    return np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, inv * 0.5 + 0.5], -1)


def colour(*rgb):
    return np.array(rgb, dtype=np.float64)


def mix(a, b, t):
    t = t[..., None] if np.ndim(t) == 2 and np.ndim(a) != 2 else t
    return a * (1 - t) + b * t


def save(name, arr, colour_space=True, size=None):
    arr = np.clip(np.asarray(arr, dtype=np.float32), 0, 1)
    if arr.ndim == 2:
        arr = np.stack([arr] * 3, -1)
    if size and (arr.shape[0] != size or arr.shape[1] != size):
        k = arr.shape[0] // size
        arr = arr.reshape(size, k, size, k, arr.shape[2]).mean((1, 3))
    h, w = arr.shape[:2]
    if arr.shape[2] == 3:
        arr = np.concatenate([arr, np.ones((h, w, 1), np.float32)], -1)
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.colorspace_settings.name = "sRGB" if colour_space else "Non-Color"
    img.pixels.foreach_set(arr.ravel())
    img.filepath_raw = os.path.join(TEX_DIR, name + ".png")
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def orm(rough, metal=None):
    metal = np.zeros_like(rough) if metal is None else metal
    return np.stack([np.ones_like(rough), rough, metal], -1)


def crack_mask(n, count, seed, length=0.5, width=1.2):
    r = rng(seed)
    mask = np.zeros((n, n))
    for _ in range(count):
        x, y = r.uniform(0, n, 2)
        ang = r.uniform(0, 2 * np.pi)
        for _ in range(int(n * length * r.uniform(0.4, 1.0))):
            ang += r.normal(0, 0.18)
            x += np.cos(ang)
            y += np.sin(ang)
            mask[int(y) % n, int(x) % n] = 1
            if r.random() < 0.004:
                ang += r.choice([-1, 1]) * 1.2
    return np.clip(blur(mask, width) * width * 2.2, 0, 1)


# ---------------------------------------------------------------- paving

def paving(n=2048, size=4.0):
    px = size / n
    r = rng(11)
    rows = 8
    row_h = n // rows
    v, u = np.mgrid[0:n, 0:n]
    stone = np.zeros((n, n), np.int32)
    edge = np.full((n, n), 1e9)
    loc = np.zeros((n, n))
    sid = 0
    for j in range(rows):
        widths = []
        total = 0
        while total < n:
            w = int(r.choice([0.5, 0.62, 0.75, 1.0, 1.25], p=[0.2, 0.2, 0.3, 0.2, 0.1]) / px)
            if n - total - w < 0.4 / px:
                w = n - total
            widths.append(w)
            total += w
        shift = int(r.uniform(0, n))
        x0 = 0
        band = slice(j * row_h, (j + 1) * row_h)
        dv = np.minimum(v[band] - j * row_h, (j + 1) * row_h - 1 - v[band])
        for w in widths:
            cols = (np.arange(x0, x0 + w) + shift) % n
            du = np.minimum(np.arange(w), w - 1 - np.arange(w))[None, :]
            stone[band, cols] = sid
            edge[band, cols] = np.minimum(dv[:, :1], du)
            loc[band, cols] = (np.arange(w) - w / 2)[None, :]
            x0 += w
            sid += 1
    wobble = (fbm(n, 2.4, 3, lo=6) - 0.5) * 9
    edge = edge + wobble
    tone = r.uniform(0.78, 1.14, sid)
    hue = r.normal(0, 1, (sid, 3)) * 0.012
    warm = r.random(sid) < 0.16
    hue[warm] += np.array([0.05, 0.015, -0.03])
    lift = r.normal(0, 0.0016, sid)
    tilt = r.normal(0, 0.006, (sid, 2))
    joint = 1 - smooth(edge, 1.5, 6.0)
    lip = np.exp(-np.maximum(edge - 5, 0) / 9.0)
    broad = fbm(n, 2.8, 5, lo=1, hi=6)
    pits = fbm(n, 1.2, 6, lo=40)
    grain = fbm(n, 0.6, 7, lo=120)
    dips = smooth(fbm(n, 3.0, 8, lo=1, hi=7), 0.5, 0.8)
    h = lift[stone] + tilt[stone, 0] * loc * px + tilt[stone, 1] * ((v % row_h) - row_h / 2) * px
    h += (broad - 0.5) * 0.004 + (pits - 0.5) * 0.0016 + (grain - 0.5) * 0.0006
    h -= lip * 0.0022
    cracks = crack_mask(n, 7, 21, length=0.22) * (1 - joint)
    h -= cracks * 0.003
    chips = smooth(fbm(n, 1.6, 9, lo=20), 0.7, 0.8) * lip
    h -= chips * 0.004
    h = h * (1 - joint) + (-0.008 + (pits - 0.5) * 0.003) * joint
    base = colour(0.34, 0.345, 0.375)
    col = base[None, None, :] * tone[stone][..., None] + hue[stone]
    col *= (0.9 + 0.2 * broad)[..., None]
    col += ((grain - 0.5) * 0.09 + (pits - 0.5) * 0.07)[..., None]
    wear = smooth(edge, 20, 90) * 0.035
    col += wear[..., None]
    col = mix(col, col * colour(0.72, 0.72, 0.76), dips)
    moss = smooth(fbm(n, 2.2, 10, lo=2, hi=24), 0.5, 0.7)
    dirt = colour(0.085, 0.082, 0.075)
    mossy = colour(0.13, 0.17, 0.09)
    jcol = mix(np.broadcast_to(dirt, col.shape), np.broadcast_to(mossy, col.shape), moss)
    col = mix(col, jcol, np.clip(joint + lip * 0.35 * moss, 0, 1))
    col = mix(col, col * 0.55, np.clip(cracks + chips * 0.6, 0, 1))
    rough = 0.62 + (pits - 0.5) * 0.3 - wear * 2.0
    rough = rough * (1 - dips) + 0.2 * dips
    rough = rough * (1 - joint) + 0.92 * joint
    save("paving_c", col)
    save("paving_n", normal_map(h, px, 1.0), False)
    save("paving_orm", orm(np.clip(rough, 0.08, 1)), False, size=1024)


def setts(n=1024, size=1.6, rows=16):
    """Small granite cubes laid in staggered courses, for threshold bands and drain strips."""
    px = size / n
    r = rng(41)
    row_h = n // rows
    v, u = np.mgrid[0:n, 0:n]
    j = v // row_h
    shift = (r.uniform(0, row_h, rows)).astype(int)
    us = (u + shift[j]) % n
    cols = rows
    i = us // (n // cols)
    sid = j * cols + i
    lu = us - i * (n // cols)
    lv = v - j * row_h
    w = n // cols
    edge = np.minimum(np.minimum(lu, w - 1 - lu), np.minimum(lv, row_h - 1 - lv)).astype(float)
    edge += (fbm(n, 2.2, 42, lo=10) - 0.5) * 6
    count = rows * cols
    tone = r.uniform(0.7, 1.18, count)
    hue = r.normal(0, 1, (count, 3)) * 0.014
    hue[r.random(count) < 0.12] += np.array([0.045, 0.01, -0.02])
    lift = r.normal(0, 0.0022, count)
    joint = 1 - smooth(edge, 1.0, 5.0)
    dome = smooth(edge, 2.0, 22.0)
    pits = fbm(n, 1.1, 43, lo=30)
    grain = fbm(n, 0.6, 44, lo=100)
    broad = fbm(n, 2.6, 45, lo=1, hi=6)
    h = lift[sid] + dome * 0.006 + (pits - 0.5) * 0.002 + (grain - 0.5) * 0.0006
    h = h * (1 - joint) + (-0.009 + (pits - 0.5) * 0.003) * joint
    col = colour(0.3, 0.3, 0.325)[None, None, :] * tone[sid][..., None] + hue[sid]
    col *= (0.88 + 0.24 * broad)[..., None]
    col += ((grain - 0.5) * 0.1 + (pits - 0.5) * 0.08 + dome * 0.03)[..., None]
    moss = smooth(fbm(n, 2.2, 46, lo=2, hi=20), 0.48, 0.7)
    jcol = mix(np.broadcast_to(colour(0.07, 0.068, 0.062), col.shape), np.broadcast_to(colour(0.11, 0.15, 0.08), col.shape), moss)
    col = mix(col, jcol, np.clip(joint, 0, 1))
    rough = 0.55 + (pits - 0.5) * 0.3 - dome * 0.12
    rough = rough * (1 - joint) + 0.9 * joint
    save("setts_c", col, size=512)
    save("setts_n", normal_map(h, px, 1.0), False, size=512)
    save("setts_orm", orm(np.clip(rough, 0.08, 1)), False, size=512)


# ---------------------------------------------------------------- walls

def plaster(n=1024, size=2.5):
    px = size / n
    broad = fbm(n, 3.0, 31, lo=1, hi=5)
    mott = fbm(n, 2.0, 32, lo=4, hi=60)
    sand = fbm(n, 0.4, 33, lo=90)
    streak = fbm(n, 2.2, 34, lo=3, aniso=(0.07, 1.0))
    trowel = fbm(n, 2.0, 35, lo=6, aniso=(1.0, 0.25))
    cracks = crack_mask(n, 5, 36, length=0.4, width=0.9)
    patch = smooth(fbm(n, 3.2, 37, lo=1, hi=4), 0.6, 0.8)
    h = (mott - 0.5) * 0.003 + (sand - 0.5) * 0.0009 + (trowel - 0.5) * 0.002 - cracks * 0.0025 - patch * 0.002
    col = np.broadcast_to(colour(0.74, 0.705, 0.635), (n, n, 3)).copy()
    col *= (0.86 + 0.2 * broad + 0.08 * (mott - 0.5))[..., None]
    col = mix(col, col * colour(0.6, 0.6, 0.58), smooth(streak, 0.5, 0.85) * 0.75)
    col = mix(col, colour(0.5, 0.47, 0.43) * np.ones_like(col), patch * 0.22)
    col += ((sand - 0.5) * 0.06)[..., None]
    col = mix(col, col * 0.35, cracks)
    rough = 0.88 + (mott - 0.5) * 0.12 - smooth(streak, 0.6, 0.9) * 0.12
    save("plaster_c", col)
    save("plaster_n", normal_map(h, px, 1.0), False)
    save("plaster_orm", orm(np.clip(rough, 0.3, 1)), False, size=512)


def wood(n=1024, size=2.0, planks=16):
    px = size / n
    r = rng(41)
    v, u = np.mgrid[0:n, 0:n]
    pw = n // planks
    pid = u // pw
    du = np.minimum(u % pw, pw - 1 - (u % pw))
    gap = 1 - smooth(du, 0.6, 3.0)
    shift = r.integers(0, n, planks)
    grain = fbm(n, 1.6, 42, lo=3, aniso=(0.045, 1.0))
    fine = fbm(n, 0.8, 43, lo=30, aniso=(0.1, 1.0))
    rows = (v + shift[pid]) % n
    grain = grain[rows, u]
    fine = fine[rows, u]
    rings = 0.5 + 0.5 * np.sin(grain * 46 + fine * 5)
    tone = r.uniform(0.74, 1.16, planks)[pid]
    weather = fbm(n, 2.6, 44, lo=1, hi=8)
    knots = np.zeros((n, n))
    for _ in range(11):
        cx, cy = r.uniform(0, n, 2)
        rad = r.uniform(7, 15)
        ddx = np.minimum(np.abs(u - cx), n - np.abs(u - cx))
        ddy = np.minimum(np.abs(v - cy), n - np.abs(v - cy)) * 0.55
        knots = np.maximum(knots, np.exp(-(ddx * ddx + ddy * ddy) / (rad * rad)))
    cup = (du / (pw / 2)) ** 0.5
    h = cup * 0.0018 + (rings - 0.5) * 0.0011 + (fine - 0.5) * 0.0006 - knots * 0.0012
    h = h * (1 - gap) - 0.007 * gap
    dark = colour(0.31, 0.215, 0.14)
    light = colour(0.56, 0.42, 0.29)
    col = mix(np.broadcast_to(dark, (n, n, 3)), np.broadcast_to(light, (n, n, 3)), rings * 0.55 + 0.2)
    col = col * tone[..., None]
    grey = colour(0.43, 0.42, 0.41)
    col = mix(col, grey * (0.75 + 0.5 * rings[..., None]), smooth(weather, 0.45, 0.8) * 0.6)
    col = mix(col, col * 0.4, np.clip(knots * 1.3, 0, 1))
    col = mix(col, col * 0.16, gap)
    rough = 0.72 + (fine - 0.5) * 0.2 - knots * 0.15
    save("wood_c", col)
    save("wood_n", normal_map(h, px, 1.0), False)
    save("wood_orm", orm(np.clip(rough, 0.3, 1)), False, size=512)


def concrete(n=1024, size=3.0):
    px = size / n
    v, u = np.mgrid[0:n, 0:n]
    broad = fbm(n, 3.0, 51, lo=1, hi=5)
    mott = fbm(n, 1.8, 52, lo=5, hi=90)
    fine = fbm(n, 0.5, 53, lo=100)
    pit = smooth(fbm(n, 0.9, 54, lo=50), 0.72, 0.8)
    streak = fbm(n, 2.2, 55, lo=2, aniso=(0.06, 1.0))
    seam_d = np.minimum(v % (n // 2), (n // 2) - 1 - (v % (n // 2)))
    seam = 1 - smooth(seam_d, 0.5, 2.5)
    cracks = crack_mask(n, 3, 56, length=0.5, width=0.9)
    h = (mott - 0.5) * 0.002 + (fine - 0.5) * 0.0008 - pit * 0.003 - seam * 0.002 - cracks * 0.003
    col = np.broadcast_to(colour(0.5, 0.495, 0.485), (n, n, 3)).copy()
    col *= (0.8 + 0.3 * broad + 0.16 * (mott - 0.5))[..., None]
    col = mix(col, col * colour(0.56, 0.57, 0.55), smooth(streak, 0.48, 0.85) * 0.8)
    col += ((fine - 0.5) * 0.07)[..., None]
    col = mix(col, col * 0.45, np.clip(pit + seam * 0.6 + cracks, 0, 1))
    rough = 0.86 + (mott - 0.5) * 0.14 - smooth(streak, 0.6, 0.9) * 0.2
    save("concrete_c", col)
    save("concrete_n", normal_map(h, px, 1.0), False)
    save("concrete_orm", orm(np.clip(rough, 0.3, 1)), False, size=512)


def blocks(n=1024, size=3.2):
    px = size / n
    r = rng(61)
    v, u = np.mgrid[0:n, 0:n]
    bw, bh = n // 8, n // 16
    row = v // bh
    uu = (u + (row % 2) * (bw // 2)) % n
    bid = row * 8 + uu // bw
    d = np.minimum(np.minimum(uu % bw, bw - 1 - (uu % bw)), np.minimum(v % bh, bh - 1 - (v % bh)))
    joint = 1 - smooth(d, 1.0, 3.5)
    tone = r.uniform(0.76, 1.12, 128)[bid]
    damp = (r.random(128) < 0.2)[bid]
    pore = fbm(n, 0.7, 62, lo=40)
    mott = fbm(n, 2.0, 63, lo=3, hi=40)
    streak = fbm(n, 2.2, 64, lo=2, aniso=(0.07, 1.0))
    moss = smooth(fbm(n, 2.4, 65, lo=1, hi=40), 0.66, 0.8)
    h = (pore - 0.5) * 0.0028 + (mott - 0.5) * 0.0015 + smooth(d, 0, 5) * 0.0015
    h = h * (1 - joint) - 0.004 * joint
    col = np.broadcast_to(colour(0.47, 0.465, 0.45), (n, n, 3)) * tone[..., None]
    col = col * (0.85 + 0.3 * mott[..., None]) + ((pore - 0.5) * 0.1)[..., None]
    col = mix(col, col * 0.68, damp * 1.0)
    col = mix(col, col * colour(0.58, 0.6, 0.56), smooth(streak, 0.5, 0.85) * 0.7)
    col = mix(col, colour(0.2, 0.26, 0.15) * (0.7 + 0.6 * pore[..., None]), moss * 0.4)
    col = mix(col, colour(0.33, 0.325, 0.31) * np.ones_like(col), joint * 0.85)
    rough = 0.9 + (pore - 0.5) * 0.12 - damp * 0.2
    save("blocks_c", col)
    save("blocks_n", normal_map(h, px, 1.0), False)
    save("blocks_orm", orm(np.clip(rough, 0.3, 1)), False, size=512)


def rooftile(n=1024, size=2.0, cells=8):
    px = size / n
    r = rng(71)
    v, u = np.mgrid[0:n, 0:n]
    cw = n // cells
    t = (u % cw) / cw
    s = (v % cw) / cw
    tid = (v // cw) * cells + u // cw
    roll = np.exp(-(((t - 0.84) / 0.13) ** 2)) + np.exp(-(((t + 0.16) / 0.13) ** 2))
    valley = -np.sin(np.clip(t / 0.7, 0, 1) * np.pi)
    wedge = 1 - s
    lipd = smooth(s, 0.0, 0.05)
    h = roll * 0.03 + valley * 0.009 + wedge * 0.02 * lipd
    fine = fbm(n, 0.8, 72, lo=40)
    mott = fbm(n, 2.2, 73, lo=2, hi=30)
    h += (fine - 0.5) * 0.0008
    tone = r.uniform(0.8, 1.15, cells * cells)[tid]
    col = np.broadcast_to(colour(0.2, 0.225, 0.26), (n, n, 3)) * tone[..., None]
    col = col * (0.82 + 0.36 * mott[..., None])
    col = mix(col, col * 0.5, np.clip(-valley * 0.55 + (1 - lipd) * 0.8, 0, 1))
    col = mix(col, col * 1.35, np.clip(roll * 0.5, 0, 1))
    lichen = smooth(fbm(n, 1.4, 74, lo=8), 0.7, 0.78)
    col = mix(col, colour(0.34, 0.36, 0.3) * np.ones_like(col), lichen * 0.5)
    rough = 0.42 + (mott - 0.5) * 0.2 + lichen * 0.3 - roll * 0.08
    save("rooftile_c", col)
    save("rooftile_n", normal_map(h, px, 1.0), False)
    save("rooftile_orm", orm(np.clip(rough, 0.15, 1)), False, size=512)


def walltile(n=512, size=0.8, cells=8):
    px = size / n
    r = rng(81)
    v, u = np.mgrid[0:n, 0:n]
    cw = n // cells
    d = np.minimum(np.minimum(u % cw, cw - 1 - (u % cw)), np.minimum(v % cw, cw - 1 - (v % cw)))
    tid = (v // cw) * cells + u // cw
    grout = 1 - smooth(d, 1.2, 3.5)
    pillow = smooth(d, 0, cw * 0.22)
    tone = r.uniform(0.86, 1.08, cells * cells)[tid]
    kind = r.random(cells * cells)[tid]
    fine = fbm(n, 1.0, 82, lo=20)
    grime = fbm(n, 2.4, 83, lo=1, hi=8, aniso=(0.3, 1.0))
    col = np.broadcast_to(colour(0.7, 0.68, 0.6), (n, n, 3)) * tone[..., None]
    col = mix(col, colour(0.2, 0.42, 0.42) * tone[..., None], (kind > 0.86) * 1.0)
    col = mix(col, colour(0.5, 0.3, 0.2) * tone[..., None], (kind < 0.07) * 1.0)
    col = mix(col, col * 0.6, smooth(grime, 0.5, 0.85) * 0.6)
    col += ((fine - 0.5) * 0.03)[..., None]
    col = mix(col, colour(0.2, 0.19, 0.17) * np.ones_like(col), grout)
    h = pillow * 0.0015 * (1 - grout) - grout * 0.0015 + (fine - 0.5) * 0.0002
    rough = (0.2 + smooth(grime, 0.5, 0.9) * 0.3) * (1 - grout) + 0.85 * grout
    save("walltile_c", col)
    save("walltile_n", normal_map(h, px, 1.0), False)
    save("walltile_orm", orm(np.clip(rough, 0.1, 1)), False, size=256)


def corrugated(n=1024, size=1.6, ribs=21):
    px = size / n
    r = rng(91)
    v, u = np.mgrid[0:n, 0:n]
    wave = np.sin(u / n * ribs * 2 * np.pi)
    lap_v = v % (n // 2)
    lap = np.exp(-lap_v / 5.0)
    bolt = np.zeros((n, n))
    for by in (10, n // 2 + 10):
        for k in range(0, ribs, 3):
            cx = (k + 0.25) * n / ribs
            dd = np.hypot(np.minimum(np.abs(u - cx), n - np.abs(u - cx)), v - by)
            bolt = np.maximum(bolt, 1 - smooth(dd, 3.5, 6.0))
    blot = fbm(n, 2.4, 92, lo=1, hi=24)
    streak = fbm(n, 2.0, 93, lo=3, aniso=(0.05, 1.0))
    fine = fbm(n, 0.7, 94, lo=60)
    run = np.zeros((n, n))
    acc = blur(bolt, 2.0)
    for k in range(1, 90, 3):
        run += np.roll(acc, -k, 0) * np.exp(-k / 40.0)
    rust = np.clip(smooth(blot + (streak - 0.5) * 0.5, 0.56, 0.76) + run * 0.55 + lap * 0.7 * smooth(blot, 0.3, 0.6), 0, 1)
    h = wave * 0.009 + lap * 0.0015 + bolt * 0.004 + (fine - 0.5) * 0.0006 * (1 + rust * 3)
    galv = colour(0.5, 0.52, 0.55) * (0.82 + 0.32 * fbm(n, 1.6, 95, lo=8, hi=80)[..., None])
    rcol = mix(colour(0.38, 0.17, 0.07) * np.ones((n, n, 3)), colour(0.2, 0.09, 0.05) * np.ones((n, n, 3)), fine)
    col = mix(galv, rcol, rust)
    col = mix(col, col * 0.6, smooth(streak, 0.55, 0.9) * 0.5)
    col = mix(col, col * 0.75, np.clip(-wave, 0, 1) * 0.5)
    rough = 0.46 + rust * 0.42 + (fine - 0.5) * 0.1
    metal = 1 - rust * 0.9
    save("corrugated_c", col)
    save("corrugated_n", normal_map(h, px, 1.0), False)
    save("corrugated_orm", orm(np.clip(rough, 0.2, 1), np.clip(metal, 0, 1)), False, size=512)


def paint(n=512, size=1.0):
    px = size / n
    blot = fbm(n, 2.2, 101, lo=2, hi=30)
    fine = fbm(n, 0.8, 102, lo=40)
    streak = fbm(n, 2.0, 103, lo=3, aniso=(0.08, 1.0))
    chip = smooth(blot + (fine - 0.5) * 0.4, 0.66, 0.72)
    col = np.broadcast_to(colour(0.62, 0.62, 0.6), (n, n, 3)) * (0.85 + 0.25 * fbm(n, 2.6, 104, lo=1, hi=6)[..., None])
    col = mix(col, col * 0.62, smooth(streak, 0.5, 0.9) * 0.7)
    col = mix(col, mix(colour(0.36, 0.17, 0.08) * np.ones((n, n, 3)), colour(0.18, 0.09, 0.05) * np.ones((n, n, 3)), fine), chip)
    h = -chip * 0.0006 + (fine - 0.5) * 0.0003 * (1 + chip * 4)
    rough = 0.5 + chip * 0.38 + (fine - 0.5) * 0.1
    save("paint_c", col)
    save("paint_n", normal_map(h, px, 1.0), False)
    save("paint_orm", orm(np.clip(rough, 0.2, 1), 1 - chip * 0.2), False, size=256)


# ---------------------------------------------------------------- lit windows

def windows(cell=512):
    """A 4 x 2 atlas of window panes seen from the street at night."""
    r = rng(121)
    v, u = np.mgrid[0:cell, 0:cell] / cell
    paper = fbm(cell, 1.4, 122, lo=4)
    fibre = fbm(cell, 1.0, 123, lo=20, aniso=(0.3, 1.0))

    def glow(cx, cy, sx, sy, warm=colour(1.0, 0.66, 0.3), core=colour(1.0, 0.9, 0.66)):
        g = np.exp(-(((u - cx) / sx) ** 2 + ((v - cy) / sy) ** 2))
        base = warm[None, None, :] * (0.42 + 0.14 * paper[..., None])
        return mix(base, np.broadcast_to(core, base.shape), g * 0.85) * (0.93 + 0.14 * fibre[..., None])

    def lattice(img, nx, ny, bar=0.016, frame=0.045, tone=colour(0.07, 0.045, 0.03)):
        m = (u < frame) | (u > 1 - frame) | (v < frame) | (v > 1 - frame)
        for k in range(1, nx):
            m |= np.abs(u - k / nx) < bar / 2
        for k in range(1, ny):
            m |= np.abs(v - k / ny) < bar / 2
        img[m] = tone
        return img

    def blob(cx, cy, rx, ry, rot=0.0):
        c, s = np.cos(rot), np.sin(rot)
        du, dv = u - cx, v - cy
        a = (du * c + dv * s) / rx
        b = (-du * s + dv * c) / ry
        return (a * a + b * b) < 1

    def shade(img, mask, k=0.12):
        soft = np.clip(blur(mask.astype(float), 3.0), 0, 1)
        return img * (1 - soft[..., None] * (1 - k))

    cells = []
    a = lattice(glow(0.5, 0.35, 0.5, 0.45), 4, 5)
    cells.append(a)
    b = glow(0.45, 0.4, 0.55, 0.5)
    cat = blob(0.62, 0.17, 0.11, 0.13) | blob(0.66, 0.36, 0.075, 0.07)
    cat |= (np.abs(u - 0.615 - (v - 0.41) * 0.35) < (0.47 - v) * 0.45) & (v > 0.4) & (v < 0.47)
    cat |= (np.abs(u - 0.705 + (v - 0.41) * 0.35) < (0.47 - v) * 0.45) & (v > 0.4) & (v < 0.47)
    cat |= (np.abs(v - 0.07 - 0.06 * np.sin((u - 0.3) * 9)) < 0.018) & (u > 0.33) & (u < 0.6)
    cells.append(lattice(shade(b, cat), 4, 5))
    c = glow(0.55, 0.45, 0.5, 0.5)
    pot = (np.abs(u - 0.3) < 0.07 + (v - 0.05) * 0.25) & (v > 0.05) & (v < 0.2)
    for k in range(7):
        ang = -1.2 + k * 0.4
        pot |= blob(0.3 + np.sin(ang) * 0.11, 0.3 + np.cos(ang) * 0.1, 0.028, 0.12, -ang)
    bottle = (np.abs(u - 0.7) < 0.035) & (v > 0.05) & (v < 0.27) | (np.abs(u - 0.7) < 0.013) & (v >= 0.27) & (v < 0.36)
    bottle |= (np.abs(u - 0.8) < 0.045) & (v > 0.05) & (v < 0.19)
    cells.append(lattice(shade(c, pot | bottle, 0.2), 4, 5))
    folds = 0.5 + 0.5 * np.sin(u * 38 + np.sin(v * 5) * 0.8)
    d = glow(0.5, 0.45, 0.7, 0.6, colour(0.98, 0.72, 0.42), colour(1.0, 0.88, 0.68)) * (0.62 + 0.38 * folds[..., None])
    cells.append(lattice(d, 2, 1, bar=0.03, frame=0.05, tone=colour(0.16, 0.16, 0.17)))
    e = glow(0.6, 0.55, 0.45, 0.5, colour(0.9, 0.55, 0.26), colour(1.0, 0.92, 0.72))
    shelf = ((np.abs(v - 0.42) < 0.012) | (np.abs(v - 0.68) < 0.012)) & (u > 0.4)
    jars = np.zeros_like(u, bool)
    for k in range(6):
        jars |= (np.abs(u - (0.46 + k * 0.085)) < 0.027) & (v > 0.43) & (v < 0.43 + 0.07 + 0.05 * r.random())
        jars |= (np.abs(u - (0.47 + k * 0.085)) < 0.022) & (v > 0.69) & (v < 0.69 + 0.06 + 0.07 * r.random())
    e = shade(e, shelf | jars, 0.3)
    curtain = u < 0.36 + 0.03 * np.sin(v * 9)
    e = np.where(curtain[..., None], colour(0.5, 0.2, 0.12) * (0.5 + 0.5 * folds[..., None]), e)
    cells.append(lattice(e, 2, 1, bar=0.03, frame=0.05, tone=colour(0.16, 0.16, 0.17)))
    pebble = fbm(cell, 0.6, 124, lo=30)
    f = glow(0.5, 0.55, 0.6, 0.6, colour(0.95, 0.7, 0.4), colour(1.0, 0.9, 0.7)) * (0.72 + 0.5 * pebble[..., None])
    for (x0, y0, w, hh) in ((0.14, 0.55, 0.28, 0.22), (0.58, 0.5, 0.26, 0.32), (0.2, 0.2, 0.2, 0.14)):
        note = (u > x0) & (u < x0 + w) & (v > y0) & (v < y0 + hh)
        f = np.where(note[..., None], f * 0.55 + 0.05, f)
    cells.append(lattice(f, 1, 3, bar=0.02, frame=0.06, tone=colour(0.14, 0.14, 0.15)))
    g = np.broadcast_to(colour(0.012, 0.016, 0.03), (cell, cell, 3)).copy()
    g += (smooth(np.sin((u + v) * 7) * 0.5 + 0.5, 0.8, 1.0) * 0.02)[..., None] * colour(0.5, 0.6, 1.0)
    g += (folds * 0.008)[..., None]
    cells.append(lattice(g, 2, 1, bar=0.03, frame=0.05, tone=colour(0.07, 0.07, 0.08)))
    t = glow(0.4, 0.3, 0.6, 0.5, colour(0.3, 0.46, 0.8), colour(0.72, 0.86, 1.0)) * (0.55 + 0.45 * folds[..., None])
    cells.append(lattice(t, 2, 1, bar=0.03, frame=0.05, tone=colour(0.12, 0.12, 0.14)))
    top = np.concatenate(cells[4:], 1)
    bottom = np.concatenate(cells[:4], 1)
    save("windows_e", np.concatenate([bottom, top], 0))


def window_rect(index):
    col, row = index % 4, index // 4
    return (col / 4, row / 2, (col + 1) / 4, (row + 1) / 2)


def signs(w=256, row=128):
    """Backlit acrylic sign faces, three tints stacked: warm, cool, pink. Tube banding, dim edges, grime."""
    v, u = np.mgrid[0:row, 0:w]
    fu, fv = u / (w - 1), v / (row - 1)
    edge = np.minimum(np.minimum(fu, 1 - fu) * 2.2, np.minimum(fv, 1 - fv))
    glow = 0.7 + 0.3 * smooth(edge, 0.0, 0.3)
    tubes = 0.94 + 0.06 * np.cos(fv * 2 * np.pi * 3)
    streak = fbm(w, 1.6, 141, lo=6, aniso=(1.0, 0.08), m=row)
    grime = 1 - 0.22 * smooth(streak, 0.55, 0.9) * (0.4 + 0.6 * fv)
    spots = 1 - 0.1 * smooth(fbm(w, 1.2, 142, lo=12, m=row), 0.7, 0.9)
    level = glow * tubes * grime * spots * 0.74
    rows = [level[..., None] * colour(*rgb)[None, None, :] for rgb in ((1.0, 0.86, 0.62), (0.75, 0.88, 1.0), (1.0, 0.72, 0.72))]
    save("signs_e", np.concatenate(rows, 0))


ALL = [signs, paving, setts, plaster, wood, concrete, blocks, rooftile, walltile, corrugated, paint, windows]


def bake_all(fresh=False):
    os.makedirs(TEX_DIR, exist_ok=True)
    probes = {"signs": "signs_e", "paving": "paving_c", "setts": "setts_c", "plaster": "plaster_c", "wood": "wood_c", "concrete": "concrete_c",
              "blocks": "blocks_c", "rooftile": "rooftile_c", "walltile": "walltile_c", "corrugated": "corrugated_c",
              "paint": "paint_c", "windows": "windows_e"}
    for fn in ALL:
        if fresh or not os.path.exists(os.path.join(TEX_DIR, probes[fn.__name__] + ".png")):
            fn()
            print("baked", fn.__name__, flush=True)
