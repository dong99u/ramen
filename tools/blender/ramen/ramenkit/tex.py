import os

import bpy
import numpy as np

OUT = None


def set_output(path):
    global OUT
    OUT = path
    os.makedirs(path, exist_ok=True)


def hexc(code):
    code = code.lstrip("#")
    return np.array([int(code[i : i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=np.float32)


def mix(a, b, t):
    a = np.asarray(a, dtype=np.float32)
    b = np.asarray(b, dtype=np.float32)
    t = np.asarray(t, dtype=np.float32)
    colour = (a.ndim and a.shape[-1] == 3) or (b.ndim and b.shape[-1] == 3)
    if colour and t.ndim and not (t.ndim == max(a.ndim, b.ndim) and t.shape[-1] in (1, 3)):
        t = t[..., None]
    return a * (1 - t) + b * t


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def value_noise(size, cells, seed):
    h, w = size
    cy, cx = cells if isinstance(cells, tuple) else (cells, cells)
    cy = max(1, int(cy))
    cx = max(1, int(cx))
    grid = np.random.default_rng(seed).random((cy, cx)).astype(np.float32)
    ys = np.arange(h, dtype=np.float32) * cy / h
    xs = np.arange(w, dtype=np.float32) * cx / w
    y0 = np.floor(ys).astype(int)
    x0 = np.floor(xs).astype(int)
    fy = ys - y0
    fx = xs - x0
    fy = (fy * fy * (3 - 2 * fy))[:, None]
    fx = (fx * fx * (3 - 2 * fx))[None, :]
    y1 = (y0 + 1) % cy
    x1 = (x0 + 1) % cx
    y0 %= cy
    x0 %= cx
    a = grid[np.ix_(y0, x0)]
    b = grid[np.ix_(y0, x1)]
    c = grid[np.ix_(y1, x0)]
    d = grid[np.ix_(y1, x1)]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def fbm(size, cells, seed, octaves=4, gain=0.5):
    total = np.zeros(size, dtype=np.float32)
    amp = 1.0
    norm = 0.0
    cy, cx = cells if isinstance(cells, tuple) else (cells, cells)
    for o in range(octaves):
        total += amp * value_noise(size, (cy * 2**o, cx * 2**o), seed + o * 31)
        norm += amp
        amp *= gain
    return total / norm


def grid(size):
    """Returns v (rows, bottom = 0) and u (columns) coordinate arrays in 0..1."""
    h, w = size
    v = (np.arange(h, dtype=np.float32) + 0.5) / h
    u = (np.arange(w, dtype=np.float32) + 0.5) / w
    return np.broadcast_to(v[:, None], size), np.broadcast_to(u[None, :], size)


def speckle(size, count, seed, rmin=0.6, rmax=2.2):
    """Soft dots at random positions, tiling. Returns coverage 0..1."""
    h, w = size
    r = np.random.default_rng(seed)
    out = np.zeros(size, dtype=np.float32)
    ys = r.integers(0, h, count)
    xs = r.integers(0, w, count)
    rad = r.uniform(rmin, rmax, count)
    for y, x, rr in zip(ys, xs, rad):
        k = int(np.ceil(rr)) + 1
        yy = np.arange(y - k, y + k + 1)
        xx = np.arange(x - k, x + k + 1)
        d = np.sqrt((yy[:, None] - y) ** 2 + (xx[None, :] - x) ** 2)
        a = np.clip(rr - d + 0.5, 0, 1).astype(np.float32)
        iy = np.ix_(yy % h, xx % w)
        out[iy] = np.maximum(out[iy], a)
    return out


def blur(a, radius):
    """Separable box blur repeated three times, wrapping."""
    if radius < 1:
        return a
    out = a.astype(np.float32)
    for _ in range(3):
        for axis in (0, 1):
            acc = np.zeros_like(out)
            for k in range(-radius, radius + 1):
                acc += np.roll(out, k, axis=axis)
            out = acc / (2 * radius + 1)
    return out


def normal_from_height(height, strength):
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * strength
    n = np.stack([-dx, -dy, np.ones_like(height)], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def save(name, rgb, data=False):
    rgb = np.clip(np.asarray(rgb, dtype=np.float32), 0, 1)
    h, w = rgb.shape[:2]
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    image = bpy.data.images.new(name, w, h, alpha=False)
    px = np.ones((h, w, 4), dtype=np.float32)
    px[..., :3] = rgb
    image.pixels.foreach_set(px.ravel())
    image.filepath_raw = os.path.join(OUT, name + ".png")
    image.file_format = "PNG"
    image.save()
    if data:
        image.colorspace_settings.name = "Non-Color"
    return image


def material(name, image=None, color=(0.8, 0.8, 0.8), rough=0.5, normal=None, normal_strength=1.0,
             metallic=0.0, coat=0.0, coat_rough=0.1, emission=None):
    old = bpy.data.materials.get(name)
    if old:
        return old
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = next(n for n in tree.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    if coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
    if image is not None:
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        node.location = (-420, 240)
        tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    if normal is not None:
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = normal
        node.location = (-640, -200)
        nm = tree.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_strength
        nm.location = (-240, -200)
        tree.links.new(node.outputs["Color"], nm.inputs["Color"])
        tree.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 1.0
    return mat


def srgb_to_linear(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
