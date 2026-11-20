"""The noodle nest of each bowl and the clump the chopsticks lift.

A nest is plated the way a ramen cook does it: one bundle laid across the bowl
and folded over once, so its wavy strands run roughly side by side over the
top, roll under at the fold and dive into the broth at the tail. Around and
under it lie looser bundles that mostly stay below the surface, plus a few
strays. Every strand is a 2.2 to 3.3 mm tube and is kept down to CUT below the
surface: the client draws the sunken part through the broth, fading with depth."""
import functools
import math

import numpy as np

from . import geo, tex
from .bowl import BROTH

MM = geo.MM
ROWS = ["shoyu", "miso", "tantan", "tonkotsu", "kimchi"]

KIND = {
    "shoyu": dict(color="#f0d089", radius=1.4, wave=1.9, wave_len=25.0, loose=1.0, stain=0.3, cut=4.6),
    "miso": dict(color="#f1d286", radius=1.65, wave=2.3, wave_len=28.0, loose=1.1, stain=0.34, cut=2.2),
    "tantan": dict(color="#efd08c", radius=1.5, wave=1.9, wave_len=27.0, loose=1.0, stain=0.4, cut=1.6),
    "tonkotsu": dict(color="#f2e2b8", radius=1.1, wave=0.55, wave_len=30.0, loose=0.8, stain=0.3, cut=1.6),
    "kimchi": dict(color="#f0cc84", radius=1.55, wave=2.1, wave_len=26.0, loose=1.1, stain=0.5, cut=3.4),
}
ROW_PAD = 0.1
Z_LOW = -5.0
Z_HIGH = 12.0
DEPTH = 7.0
CUT = 4.6
INNER = (None, -3.9, -4.8)
WIDE = 1.1
TALL = 0.92
TWO_PI = 2 * math.pi


@functools.lru_cache(maxsize=None)
def noodle_material():
    rows = len(ROWS)
    rh = 64
    size = (rows * rh, 512)
    out = np.zeros((*size, 3), dtype=np.float32)
    for k, dish in enumerate(ROWS):
        top = tex.hexc(KIND[dish]["color"])
        broth = tex.hexc(BROTH[dish])
        wet = tex.mix(top, broth, KIND[dish]["stain"])
        t = np.clip(np.linspace(-ROW_PAD, 1 + ROW_PAD, rh, dtype=np.float32), 0, 1)[:, None]
        z = Z_LOW + t * (Z_HIGH - Z_LOW)
        streak = tex.fbm((rh, 512), (2, 40), 70 + k, octaves=3)
        fine = tex.fbm((rh, 512), (8, 128), 90 + k, octaves=2)
        shadow = tex.mix(top, broth, 0.4)
        col = tex.mix(shadow * 0.46, shadow * 0.7, tex.smooth(-4.5, -4.1, z))
        col = tex.mix(col, wet, tex.smooth(-3.6, -3.1, z))
        col = tex.mix(col, top, tex.smooth(0.2, 5.0, z))
        col = tex.mix(col, np.minimum(top * 1.03 + 0.02, 1.0), tex.smooth(6.0, 11.0, z) * 0.6)
        col = col * (0.9 + 0.12 * streak + 0.05 * fine)[..., None]
        out[k * rh : (k + 1) * rh] = col
    image = tex.save("noodle", out)
    mat = tex.material("M_noodle", image=image, rough=0.3)
    mat.use_backface_culling = False
    return mat


def row_v(dish, z_mm):
    k = ROWS.index(dish)
    span = 1.0 / len(ROWS)
    local = (np.asarray(z_mm, dtype=np.float64) - Z_LOW) / (Z_HIGH - Z_LOW)
    inner = (ROW_PAD + np.clip(local, 0, 1)) / (1 + 2 * ROW_PAD)
    return (k + 0.04 + 0.92 * inner) * span


class Strand:
    """`inner` is how many layers of a folded bundle lie over the strand: where
    it stands out of the broth it takes the shaded tones kept at the bottom of
    its dish's texture row, so the gaps between the top strands read as depth."""

    def __init__(self, pts, radius, sides=5, tol=15.0, reach=6.5, shade=0.0, u0=0.0, inner=0):
        self.inner = min(inner, 2)
        self.pts = pts
        self.radius = radius
        self.sides = sides
        self.tol = tol
        self.reach = reach
        self.shade = shade
        self.u0 = u0


class Frame:
    """Plan-view placement of a bundle: `a` runs along it, `lat` across it."""

    def __init__(self, at, angle, length, bend=0.0, fan=0.0, tail=0.0):
        rad = math.radians(angle)
        self.at = np.array(at, dtype=np.float64)
        self.d = np.array([math.cos(rad), math.sin(rad)])
        self.n = np.array([-math.sin(rad), math.cos(rad)])
        self.length = length
        self.bend = bend
        self.spread = fan
        self.tail = tail

    def fan(self, a):
        t = np.clip((-a - self.length / 6) / (self.length / 3 + self.tail + 1e-6), 0, 1)
        return 1 + self.spread * t * t

    def local(self, x, y):
        rel = np.stack([np.asarray(x) - self.at[0], np.asarray(y) - self.at[1]], axis=-1)
        a = rel @ self.d
        return a, rel @ self.n - self.bend * (1 - (2 * a / self.length) ** 2)

    def place(self, a, lat, z):
        arc = self.bend * (1 - (2 * a / self.length) ** 2)
        xy = self.at[None, :] + self.d[None, :] * a[:, None] + self.n[None, :] * (lat + arc)[:, None]
        return np.column_stack([xy, z])


class HeightMap:
    """Top of the noodle mass in millimetres above the broth, on a coarse grid."""

    CELL = 1.5
    HALF = 105.0

    def __init__(self):
        n = int(2 * self.HALF / self.CELL) + 1
        self.z = np.full((n, n), -99.0)

    def _index(self, v):
        n = self.z.shape[0]
        return np.clip(np.rint((np.asarray(v) + self.HALF) / self.CELL).astype(int), 0, n - 1)

    def stamp(self, strand):
        p = strand.pts
        np.maximum.at(self.z, (self._index(p[:, 1]), self._index(p[:, 0])), p[:, 2] + strand.radius * TALL)

    def close(self):
        z = self.z
        grown = z.copy()
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                grown = np.maximum(grown, np.roll(np.roll(z, dy, axis=0), dx, axis=1))
        self.z = grown
        return self

    def sample(self, x, y):
        return self.z[self._index(y), self._index(x)]

    def top(self, x, y, reach):
        k = int(math.ceil(reach / self.CELL))
        iy = int(self._index(y))
        ix = int(self._index(x))
        patch = self.z[max(0, iy - k) : iy + k + 1, max(0, ix - k) : ix + k + 1]
        return float(patch.max())


def _relax(p, passes=3):
    p = p.copy()
    for _ in range(passes):
        p[1:-1] = 0.25 * p[:-2] + 0.5 * p[1:-1] + 0.25 * p[2:]
    return p


def _fold_profile(a0, a1, h, rho, rise, turn=1.0, back=6.0, sag=0.2):
    """(a, z) of a strand that climbs out of the broth, runs over the top and
    rolls over at a1. `turn` is how much of the half turn is kept, `back` how
    far it then runs underneath."""
    span = max(a1 - a0, 1.0)
    a = np.arange(a0, a1 + 1e-6, 1.0)
    t = (a - a0) / span
    z = -DEPTH + (h + DEPTH) * geo.smoothstep(0.0, rise / span, t) * (1 - sag * geo.smoothstep(0.68, 1.0, t))
    parts = [np.column_stack([a, z])]
    phi = np.linspace(math.pi / 2, math.pi / 2 - math.pi * turn, max(5, int(math.pi * turn * rho / 0.8)))[1:]
    parts.append(np.column_stack([a1 + 1.25 * rho * np.cos(phi), z[-1] - rho + rho * np.sin(phi)]))
    if turn >= 1.0 and back > 0:
        d = np.arange(1.0, back + 1e-6, 1.0)
        low = z[-1] - 2 * rho
        parts.append(np.column_stack([a1 - d, low - 0.25 * d]))
    return geo.resample(_relax(np.concatenate(parts)), 1.0)


def _pass_profile(a0, a1, peak, rise, fall):
    span = max(a1 - a0, 1.0)
    a = np.arange(a0, a1 + 1e-6, 1.0)
    t = (a - a0) / span
    z = -DEPTH + (peak + DEPTH) * geo.smoothstep(0.0, rise / span, t) * (1 - geo.smoothstep(1 - fall / span, 1.0, t))
    return np.column_stack([a, z])


def _wobble(rng, s, spans):
    out = np.zeros_like(s)
    for weight, lo, hi in spans:
        out += weight * np.sin(TWO_PI * s / rng.uniform(lo, hi) + rng.uniform(0, TWO_PI))
    return out


def _sweep(rng, prof, frame, kind, u0, w=0.0, wander=1.0, crimp=1.0, relief=None, drift=None):
    """Turns a profile into a 3D strand: `u0` across the bundle, `w` outward
    from the profile, plus the strand's own drift and crimp."""
    a, z = prof[:, 0], prof[:, 1]
    da, dz = np.gradient(a), np.gradient(z)
    norm = np.hypot(da, dz) + 1e-9
    ta, tz = da / norm, dz / norm
    s = np.concatenate([[0.0], np.cumsum(np.hypot(np.diff(a), np.diff(z)))])
    lat = u0 * frame.fan(a) + wander * _wobble(rng, s, [(0.65, 46, 82), (0.35, 17, 29)])
    if drift is not None:
        lat = lat + drift(a)
    out = w + 0.22 * kind["radius"] * _wobble(rng, s, [(1.0, 22, 40)])
    if kind["wave"] > 0 and crimp > 0:
        length = kind["wave_len"] * rng.uniform(0.85, 1.18) * (1 + 0.2 * _wobble(rng, s, [(1.0, 38, 70)]))
        theta = np.cumsum(TWO_PI / length * np.gradient(s))
        amp = kind["wave"] * crimp * rng.uniform(0.75, 1.2)
        lat = lat + amp * np.sin(theta + rng.uniform(0, TWO_PI))
        out = out + 0.5 * amp * np.sin(0.93 * theta + rng.uniform(0, TWO_PI))
    if relief is not None:
        z = np.where(z > 0, z * relief(lat / frame.fan(a)), z)
    return frame.place(a - tz * out, lat, z + ta * out)


def _locks(rng, count, lo=3, hi=7):
    """Combed noodles cling in small locks. Each lock leans, lifts and folds a
    little differently from its neighbours, which is what keeps a bundle from
    reading as a woven mat."""
    out = []
    while len(out) < count:
        yaw = math.tan(math.radians(rng.normal(0, 6.0)))
        amp = rng.uniform(1.6, 4.2)
        l1, p1 = rng.uniform(55, 95), rng.uniform(0, TWO_PI)
        l2, p2 = rng.uniform(24, 40), rng.uniform(0, TWO_PI)
        lock = dict(
            lift=rng.uniform(-1.4, 1.5),
            shift=rng.normal(0, 4.5),
            drift=lambda a, yaw=yaw, amp=amp, l1=l1, p1=p1, l2=l2, p2=p2: yaw * a
            + amp * (0.7 * np.sin(TWO_PI * a / l1 + p1) + 0.3 * np.sin(TWO_PI * a / l2 + p2)),
        )
        out += [lock] * int(rng.integers(lo, hi + 1))
    return out[:count]


def _fold_bundle(rng, kind, spec, out):
    r = kind["radius"]
    length, width, h = spec["length"], spec["width"], spec["h"]
    tail = spec.get("tail", 24.0)
    rho = spec.get("rho", 4.2 + 1.2 * r)
    frame = Frame(spec["at"], spec["angle"], length, spec.get("bend", 0.0), spec.get("fan", 0.3), tail)
    pitch = 2 * r * WIDE * 1.0 + 0.7 * kind["wave"]
    stack = 2 * r * TALL * 0.88
    layers = spec.get("layers", 3)
    skew = spec.get("skew", 0.0)
    edge = spec.get("edge", 0.82)

    def dome(u):
        return np.clip(1 - edge * (2 * np.asarray(u) / width) ** 2, 0.06, 1.0)

    def one(u0, j, lock, wander, lift=0.0, hero=True, folds=True):
        e = 2 * u0 / width
        d0 = float(dome(u0))
        a1 = length / 2 + skew * u0 - spec.get("round", 13.0) * e * e + lock["shift"] + rng.normal(0, 1.2)
        a0 = -length / 2 - tail * rng.uniform(0.3, 1.0)
        top = max(h * d0, 0.5 * r)
        if folds:
            turn = max(2.4 + 0.5 * r, rho * math.sqrt(d0)) * rng.uniform(0.92, 1.1)
            prof = _fold_profile(a0, a1, top, turn, rng.uniform(0.44, 0.6) * (a1 - a0), (1.0, 0.85, 0.45)[min(j, 2)],
                                 rng.uniform(4, 8), spec.get("sag", 0.2))
        else:
            prof = _pass_profile(a0, a1 + rng.uniform(4, 20), top, rng.uniform(0.44, 0.6) * (a1 - a0), rng.uniform(12, 22))
        pts = _sweep(rng, prof, frame, kind, u0, w=lift + lock["lift"] * d0 - j * stack, wander=wander,
                     relief=lambda u: np.clip(dome(u) / d0, 0.3, 2.0), drift=lock["drift"])
        out.append(Strand(pts, r * rng.uniform(0.96, 1.05), sides=6 if hero else 4, tol=8.0 if hero else 15.0,
                          reach=3.2 if hero else 6.0, shade=1.2 * j, u0=rng.uniform(0, 1), inner=j))

    slots = np.arange(-width / 2, width / 2 + 1e-6, pitch)
    slots = slots + (width / 2 - slots[-1]) / 2
    for j in range(layers):
        locks = _locks(rng, len(slots))
        for u0, lock in zip(slots, locks):
            e = 2 * u0 / width
            if j >= 2 and abs(e) > 0.62:
                continue
            u = u0 + (0.5 * pitch if j % 2 else 0.0) + rng.normal(0, 0.06 * pitch)
            one(u, j, lock, wander=r * kind["loose"] * (rng.uniform(0.7, 1.7) if j == 0 else 1.3), hero=j == 0,
                folds=rng.uniform() < spec.get("fold", 0.84))
    free = dict(lift=0.0, shift=0.0, drift=lambda a: 0.0 * a)
    for _ in range(spec.get("loose", max(4, len(slots) // 4))):
        one(rng.uniform(-0.36, 0.36) * width, 0, free, wander=rng.uniform(2.6, 5.2), lift=stack * 1.05,
            folds=rng.uniform() < 0.6)

    na, nu = 18, 11
    a0 = -length / 2 - 0.3 * tail
    us = np.linspace(-0.5, 0.5, nu) * (width - 12.0)
    grid = np.zeros((na, nu, 3))
    for k, u in enumerate(us):
        e = 2 * u / width
        a1 = length / 2 - spec.get("round", 13.0) * e * e - 9.0
        a = np.linspace(a0, a1, na)
        t = (a - a0) / (a1 - a0)
        top = h * float(dome(u)) * geo.smoothstep(0.0, 0.6, t) * (1 - spec.get("sag", 0.2) * geo.smoothstep(0.68, 1.0, t))
        deep = (layers if abs(e) <= 0.62 else min(layers, 2)) - 1
        grid[:, k] = frame.place(a, np.full(na, u), top - deep * stack - r - 1.4)
    return frame, grid


def _pass_bundle(rng, kind, spec, out, cover=None):
    """A loose bundle that surfaces, runs a while and goes under again. Points
    lying under `cover` (the folded bundle) are never seen and are dropped."""
    r = kind["radius"]
    length, width, peak = spec["length"], spec["width"], spec["peak"]
    frame = Frame(spec["at"], spec["angle"], length, spec.get("bend", 0.0), spec.get("fan", 0.25), 0.0)
    pitch = (2 * r * WIDE + 0.7 * kind["wave"]) * spec.get("gap", 1.3)
    slots = np.arange(-width / 2, width / 2 + 1e-6, pitch) if width > pitch else np.array([0.0])
    if width > pitch:
        slots = slots + (width / 2 - slots[-1]) / 2
    locks = _locks(rng, len(slots), 2, 5)
    for u0, lock in zip(slots, locks):
        e = 2 * u0 / max(width, 1.0)
        top = peak - (peak + 1.0) * spec.get("edge", 0.6) * e * e + lock["lift"] * 0.6
        a0 = -length / 2 + rng.uniform(-12, 12)
        a1 = length / 2 + rng.uniform(-12, 12)
        prof = _pass_profile(a0, a1, top, rng.uniform(14, 30), rng.uniform(14, 30))
        pts = _sweep(rng, prof, frame, kind, u0 + rng.normal(0, 0.1 * pitch), wander=r * rng.uniform(0.8, 2.0),
                     drift=lock["drift"])
        if cover is not None:
            a, u = cover["frame"].local(pts[:, 0], pts[:, 1])
            hidden = (a > -cover["length"] / 2 + 12) & (a < cover["length"] / 2 - 9) & (np.abs(u) < cover["width"] / 2 - 8)
            pts[hidden, 2] = -50.0
        out.append(Strand(pts, r * rng.uniform(0.95, 1.05), sides=spec.get("sides", 5), tol=9.0, reach=3.6,
                          shade=spec.get("shade", 1.2), u0=rng.uniform(0, 1)))


def _bed_specs(rng, rs, count, peak=(-2.5, 1.0)):
    specs = []
    for i in range(count):
        th = TWO_PI * (i + rng.uniform(-0.3, 0.3)) / count
        ring = rng.uniform(22.0, 0.6 * rs)
        length = rng.uniform(72, 124)
        specs.append(dict(
            at=(ring * math.cos(th), ring * math.sin(th)),
            angle=math.degrees(th) + 90 + rng.uniform(-36, 36),
            length=length,
            width=rng.uniform(8, 20),
            peak=rng.uniform(*peak),
            bend=-length * length / (8 * rng.uniform(55, 115)) * rng.uniform(0.4, 1.0),
        ))
    return specs


def _split(rng, spec):
    """Breaks one broad under-layer into a few hanks that head slightly
    different ways and stop at different places."""
    parts = spec.get("split", 4)
    rad = math.radians(spec["angle"])
    n = np.array([-math.sin(rad), math.cos(rad)])
    d = np.array([math.cos(rad), math.sin(rad)])
    share = spec["width"] / parts
    out = []
    for k in range(parts):
        across = (k - (parts - 1) / 2) * share + rng.normal(0, 0.12 * share)
        along = rng.normal(0, 0.1 * spec["length"])
        at = np.array(spec["at"]) + n * across + d * along
        out.append(dict(spec, at=(float(at[0]), float(at[1])), angle=spec["angle"] + rng.normal(0, 9.0),
                        length=spec["length"] * rng.uniform(0.62, 1.0), width=share * rng.uniform(0.9, 1.25),
                        peak=spec["peak"] * rng.uniform(0.45, 1.15), bend=spec.get("bend", 0.0) * rng.uniform(0.3, 1.6),
                        edge=0.35))
    return out


def _drape(z, ground, window=5, passes=4):
    """Lets a strand lie on whatever is under it without following every bump."""
    kernel = np.ones(window) / window
    for _ in range(passes):
        pad = np.pad(z, window // 2, mode="edge")
        z = np.maximum(np.convolve(pad, kernel, mode="valid"), ground)
    return z


def _stray(rng, kind, spec, hm, out, over=True):
    r = kind["radius"]
    side = rng.choice([-1.0, 1.0])
    rad = math.radians(spec["angle"])
    d = np.array([math.cos(rad), math.sin(rad)])
    n = np.array([-math.sin(rad), math.cos(rad)])
    if over:
        centre = np.array(spec["at"]) + d * rng.uniform(-0.28, 0.28) * spec["length"] + n * rng.uniform(-0.2, 0.2) * spec["width"]
        angle = spec["angle"] + side * rng.uniform(14, 40)
        length = rng.uniform(62, 98)
        peak = rng.uniform(0.2, 1.2)
    else:
        centre = np.array(spec["at"]) + d * rng.uniform(-0.5, 0.45) * spec["length"] + n * side * (spec["width"] * 0.5 + rng.uniform(4, 20))
        angle = spec["angle"] + side * rng.uniform(-25, 50)
        length = rng.uniform(46, 84)
        peak = r * rng.uniform(0.0, 0.9)
    frame = Frame(centre, angle, length, rng.uniform(-12, 12), 0.0, 0.0)
    prof = _pass_profile(-length / 2, length / 2, peak, rng.uniform(10, 18), rng.uniform(10, 18))
    pts = _sweep(rng, prof, frame, kind, 0.0, wander=rng.uniform(1.8, 4.0))
    ground = hm.sample(pts[:, 0], pts[:, 1]) + r * TALL
    pts[:, 2] = _drape(pts[:, 2], np.maximum(pts[:, 2], ground))
    out.append(Strand(pts, r * rng.uniform(0.96, 1.05), sides=6, tol=8.0, reach=3.0, shade=0.0, u0=rng.uniform(0, 1)))


def _adaptive(points, tol_deg, lo, hi):
    """Keeps dense samples where a strand turns and long ones where it runs
    straight. `tol_deg` and `hi` may be one value or one per point, so a strand
    can be fine where it shows and coarse where it is under the broth."""
    p = np.asarray(points, dtype=np.float64)
    tol = np.broadcast_to(np.asarray(tol_deg, dtype=np.float64), (len(p),))
    far = np.broadcast_to(np.asarray(hi, dtype=np.float64), (len(p),))
    seg = np.diff(p, axis=0)
    length = np.linalg.norm(seg, axis=1)
    unit = seg / np.maximum(length, 1e-9)[:, None]
    turn = np.degrees(np.arccos(np.clip(np.sum(unit[1:] * unit[:-1], axis=1), -1.0, 1.0)))
    keep = [0]
    angle = 0.0
    run = 0.0
    for i in range(1, len(p) - 1):
        run += length[i - 1]
        angle += turn[i - 1]
        if (angle >= tol[i] and run >= lo) or run >= far[i]:
            keep.append(i)
            angle = 0.0
            run = 0.0
    keep.append(len(p) - 1)
    return p[keep]


def _fine(z, strand, detail):
    """Sampling of a strand by height: every bend is kept where it stands out
    of the broth, less just under the surface and little further down, where
    it is only a shape seen through the liquid."""
    shown = geo.smoothstep(-2.4, -0.6, z)
    tol = (26.0 + (strand.tol - 26.0) * shown) / detail
    hi = (9.5 + (strand.reach - 9.5) * shown) / detail
    return tol, hi


def _emit(builder, strand, dish, shape, detail):
    pts = strand.pts
    r = strand.radius
    rad = np.hypot(pts[:, 0], pts[:, 1])
    limit = shape.radius_at(shape.surface_z + pts[:, 2] * MM) / MM - r * WIDE - 0.6
    keep = (pts[:, 2] > -(r + KIND[dish]["cut"])) & (rad < limit)
    start = None
    for i in range(len(pts) + 1):
        ok = i < len(pts) and keep[i]
        if ok and start is None:
            start = i
        if not ok and start is not None:
            if i - start >= 6:
                piece = _relax(pts[start:i], 2)
                tol, hi = _fine(piece[:, 2], strand, detail)
                run = _adaptive(piece, tol, 0.9 / detail, hi)
                if len(run) >= 3:
                    sides = strand.sides if piece[:, 2].max() > -0.8 else 3
                    verts, faces, ring, _ = geo.tube(run * MM, r * MM, sides=sides, wide=WIDE, tall=TALL, caps=True)
                    along = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(run, axis=0), axis=1))])
                    height = verts[:, 2] / MM
                    tone = height - strand.shade
                    if strand.inner:
                        tone = np.where(height > 0.2, INNER[strand.inner], np.minimum(tone, -1.0))
                    uv = np.stack([strand.u0 + along[ring] / 95.0, row_v(dish, tone)], axis=1)
                    builder.add(verts, faces, uvs=uv)
            start = None


def _emit_core(builder, grid, width, dish):
    """The inside of a folded bundle, seen only through the gaps between its
    strands: a sheet under the lowest layer, shaded as noodles in shadow, so a
    gap shows more noodle instead of a hole."""
    na, nu, _ = grid.shape
    verts = grid.reshape(-1, 3)
    faces = [q for q in geo.grid_quads(na, nu) if min(verts[i, 2] for i in q) > 0.4]
    if not faces:
        return
    across = np.tile(np.linspace(0, 1, nu), na)
    uv = np.stack([across * width / 34.0, row_v(dish, verts[:, 2] - 1.0)], axis=1)
    builder.add(verts * MM, faces, uvs=uv)


def build_noodles(dish, shape, layout, seed, budget=22000):
    kind = KIND[dish]
    rng = np.random.default_rng(seed)
    rs = shape.surface_r / MM
    strands = []
    main = layout["folds"][0]
    cover = None
    cores = []
    for spec in layout["folds"]:
        frame, core = _fold_bundle(rng, kind, spec, strands)
        cores.append((core, spec["width"]))
        cover = cover or dict(frame=frame, length=spec["length"], width=spec["width"])
    hanks = [part for spec in layout.get("under", []) for part in _split(rng, spec)]
    bed = _bed_specs(rng, rs, layout.get("bed_count", 5), layout.get("bed_peak", (-2.5, 1.0)))
    for spec in hanks + bed + list(layout.get("bed", [])):
        _pass_bundle(rng, kind, spec, strands, cover)
    under = HeightMap()
    for strand in strands:
        under.stamp(strand)
    under.close()
    for _ in range(layout.get("over", 3)):
        _stray(rng, kind, main, under, strands, over=True)
    for _ in range(layout.get("adrift", 4)):
        _stray(rng, kind, main, under, strands, over=False)
    heights = HeightMap()
    for strand in strands:
        heights.stamp(strand)
    heights.close()

    detail = 1.0
    while True:
        b = geo.Builder()
        for core, width in cores:
            _emit_core(b, core, width, dish)
        for strand in strands:
            _emit(b, strand, dish, shape, detail)
        if b.triangles() <= budget or detail < 0.5:
            break
        detail *= 0.95
    obj = b.build("noodles", [noodle_material()])
    obj.location = (0, 0, shape.surface_z)
    obj["strands"] = len(strands)
    obj["detail"] = round(detail, 3)
    obj["wanted"] = b.triangles()
    return obj, heights


def build_clump(seed=5):
    """What a pair of chopsticks holds: strands gathered at the pinch and
    hanging off both sides, a few of them doubled back into hanging loops."""
    rng = np.random.default_rng(seed)
    b = geo.Builder()
    r = 1.4

    def leg(side, y, top, layer):
        drop = rng.uniform(20, 46)
        hang = rng.uniform(0.9, 3.2) + layer * 0.5
        sway = rng.normal(0, 2.6)
        pts = [
            (side * (1.5 + layer * 0.85), y + rng.normal(0, 0.3), top - 2.3),
            (side * (hang + 0.9), y + sway * 0.3, -drop * 0.35),
            (side * (hang + rng.normal(0, 0.5)), y + sway * 0.7, -drop * 0.72),
            (side * hang, y + sway, -drop),
        ]
        if rng.uniform() < 0.15:
            hook = rng.uniform(1.8, 3.0)
            turn = rng.choice([-1.0, 1.0]) * rng.uniform(0.3, 1.0)
            pts.append((side * (hang + hook * 0.5), y + sway + turn * hook, -drop - hook * 0.9))
        return pts

    def add(ctrl, samples):
        path = geo.resample(geo.smooth_path(np.array(ctrl), samples), 1.0)
        t = np.linspace(0, 1, len(path))
        path[:, 1] += 0.6 * np.sin(t * TWO_PI * rng.uniform(2.0, 4.5) + rng.uniform(0, TWO_PI))
        path[:, 0] += 0.5 * np.sin(t * TWO_PI * rng.uniform(2.0, 4.5) + rng.uniform(0, TWO_PI))
        run = _adaptive(path, 15.0, 1.3, 6.0)
        verts, faces, ring, _ = geo.tube(run * MM, r * rng.uniform(0.95, 1.05) * MM, sides=6, wide=WIDE, tall=TALL,
                                         caps=True, up=(0, 1, 0))
        along = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(run, axis=0), axis=1))])
        tone = 3.5 + 7.5 * np.clip((verts[:, 2] / MM + 44.0) / 47.0, 0, 1)
        uv = np.stack([rng.uniform(0, 1) + along[ring] / 95.0, row_v("shoyu", tone)], axis=1)
        b.add(verts, faces, uvs=uv)

    for i in range(12):
        y = rng.uniform(-6.0, 6.0)
        layer = i % 3
        top = 0.5 + layer * 1.55 + rng.uniform(-0.2, 0.4)
        add(leg(-1.0, y, top, layer)[::-1] + [(0.0, y, top)] + leg(1.0, y, top, layer), 100)
    for i in range(4):
        side = 1.0 if i % 2 else -1.0
        y0 = rng.uniform(-5.5, 5.5)
        y1 = float(np.clip(y0 + rng.choice([-1.0, 1.0]) * rng.uniform(5.0, 8.5), -7.0, 7.0))
        top0 = 3.6 + rng.uniform(0, 1.2)
        top1 = 3.6 + rng.uniform(0, 1.2)
        depth = rng.uniform(18, 36)
        out = rng.uniform(2.5, 5.0)
        loop = [
            (side * 1.7, y0, top0 - 2.3),
            (side * (out * 0.8), y0 + (y1 - y0) * 0.08, -depth * 0.5),
            (side * out, (y0 + y1) / 2, -depth),
            (side * (out * 0.8), y1 - (y1 - y0) * 0.08, -depth * 0.5),
            (side * 1.7, y1, top1 - 2.3),
        ]
        add(leg(-side, y0, top0, 2)[::-1] + [(0.0, y0, top0)] + loop + [(0.0, y1, top1)] + leg(-side, y1, top1, 2), 190)
    return b.build("noodle_clump", [noodle_material()])
