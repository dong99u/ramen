"""Shared helpers of the props build: paths, numpy painting, mesh and material makers, GLB names.

Everything is authored in the game's axes (+Y up, +Z front, metres) and turned into Blender's
(+Z up, -Y front) where a mesh is made, so a prop's front faces the viewer who stands at +Z."""
import json
import math
import os
import struct

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
BUILD = os.path.join(HERE, "build")
OUT = os.path.join(ROOT, "public", "models", "props.glb")
FONT = "/System/Library/Fonts/AppleSDGothicNeo.ttc"
FONT_FALLBACK = "/System/Library/Fonts/Supplemental/AppleGothic.ttf"


def to_bl(p):
    return (p[0], -p[2], p[1])


def rng(seed):
    return np.random.default_rng(seed)


# ---------------------------------------------------------------- painting

def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t, dtype=np.float64)
    if t.ndim == 2:
        t = t[..., None]
    return np.asarray(a) * (1 - t) + np.asarray(b) * t


def rgb(hex_colour):
    """An sRGB hex colour as floats 0..1 (the painting happens in sRGB)."""
    h = hex_colour.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])


def fbm(w, h, seed=0, beta=2.0, lo=1.0, hi=None, aniso=(1.0, 1.0)):
    """Periodic spectral noise in 0..1, shape (h, w)."""
    white = rng(seed).standard_normal((h, w))
    fy = np.fft.fftfreq(h)[:, None] * h * aniso[1]
    fx = np.fft.fftfreq(w)[None, :] * w * aniso[0]
    f = np.sqrt(fx * fx + fy * fy)
    amp = np.where(f > 0, 1.0 / np.maximum(f, 1e-6) ** (beta / 2 + 0.5), 0.0)
    amp[f < lo] = 0
    if hi:
        amp[f > hi] = 0
    out = np.fft.ifft2(np.fft.fft2(white) * amp).real
    out -= out.min()
    return out / max(out.max(), 1e-9)


def blur(a, radius):
    h, w = a.shape[:2]
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.fftfreq(w)[None, :]
    g = np.exp(-2 * (np.pi * radius) ** 2 * (fx * fx + fy * fy))
    if a.ndim == 3:
        g = g[..., None]
    return np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * g, axes=(0, 1)).real


def grid(w, h):
    """Pixel-centre coordinates: x 0..w/h (aspect kept), y 0..1, row 0 at the bottom."""
    y, x = np.mgrid[0:h, 0:w]
    return (x + 0.5) / h, (y + 0.5) / h


def sd_circle(x, y, cx, cy, r):
    return np.hypot(x - cx, y - cy) - r


def sd_capsule(x, y, ax, ay, bx, by, r):
    px, py = x - ax, y - ay
    dx, dy = bx - ax, by - ay
    t = np.clip((px * dx + py * dy) / max(dx * dx + dy * dy, 1e-12), 0, 1)
    return np.hypot(px - dx * t, py - dy * t) - r


def sd_box(x, y, cx, cy, hx, hy, r=0.0):
    qx, qy = np.abs(x - cx) - (hx - r), np.abs(y - cy) - (hy - r)
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def sd_union(*ds):
    out = ds[0]
    for d in ds[1:]:
        out = np.minimum(out, d)
    return out


def sd_smooth_union(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def cover(d, px):
    """Antialiased coverage of the inside (d < 0) of a distance field, px = one pixel in field units."""
    return np.clip(0.5 - d / px, 0, 1)


def raster_triangles(mask, tris):
    """Fills triangles given in pixel coordinates (x right, y up, row 0 at the bottom) into a 0/1 mask."""
    h, w = mask.shape
    for (x0, y0), (x1, y1), (x2, y2) in tris:
        lo_x, hi_x = max(int(math.floor(min(x0, x1, x2))), 0), min(int(math.ceil(max(x0, x1, x2))), w - 1)
        lo_y, hi_y = max(int(math.floor(min(y0, y1, y2))), 0), min(int(math.ceil(max(y0, y1, y2))), h - 1)
        if hi_x < lo_x or hi_y < lo_y:
            continue
        area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(area) < 1e-9:
            continue
        yy, xx = np.mgrid[lo_y:hi_y + 1, lo_x:hi_x + 1]
        px, py = xx + 0.5, yy + 0.5
        a = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / area
        b = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / area
        inside = (a >= 0) & (b >= 0) & (a + b <= 1)
        mask[lo_y:hi_y + 1, lo_x:hi_x + 1][inside] = 1.0


_fonts = {}


def text_mask(w, h, body, box, vertical=False, gap=1.0, ss=3):
    """Coverage 0..1, shape (h, w), of `body` set in the system Korean gothic and fitted inside
    box = (x0, y0, x1, y1) in 0..1 of the image (y up). The text keeps its proportions."""
    if FONT not in _fonts:
        try:
            _fonts[FONT] = bpy.data.fonts.load(FONT)
        except RuntimeError:
            _fonts[FONT] = bpy.data.fonts.load(FONT_FALLBACK)
    curve = bpy.data.curves.new("txt", "FONT")
    curve.font = _fonts[FONT]
    curve.body = "\n".join(body) if vertical else body
    curve.align_x = "CENTER"
    curve.space_line = gap
    curve.resolution_u = 4
    obj = bpy.data.objects.new("txt", curve)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    pts = np.array([v.co[:2] for v in mesh.vertices], dtype=np.float64)
    tris = []
    for poly in mesh.polygons:
        ids = list(poly.vertices)
        for i in range(1, len(ids) - 1):
            tris.append((ids[0], ids[i], ids[i + 1]))
    bpy.data.objects.remove(obj)
    bpy.data.curves.remove(curve)
    big = np.zeros((h * ss, w * ss))
    if len(pts):
        lo, hi = pts.min(0), pts.max(0)
        bw, bh = (box[2] - box[0]) * w * ss, (box[3] - box[1]) * h * ss
        scale = min(bw / max(hi[0] - lo[0], 1e-9), bh / max(hi[1] - lo[1], 1e-9))
        centre = np.array([(box[0] + box[2]) / 2 * w * ss, (box[1] + box[3]) / 2 * h * ss])
        pts = (pts - (lo + hi) / 2) * scale + centre
        raster_triangles(big, [(pts[a], pts[b], pts[c]) for a, b, c in tris])
    return big.reshape(h, ss, w, ss).mean((1, 3))


def save_image(name, arr, colour=True):
    """Writes an (h, w, 3|4) float array, row 0 at the bottom, to build/<name>.png and loads it."""
    os.makedirs(BUILD, exist_ok=True)
    arr = np.clip(np.asarray(arr, dtype=np.float32), 0, 1)
    h, w = arr.shape[:2]
    if arr.shape[2] == 3:
        arr = np.concatenate([arr, np.ones((h, w, 1), np.float32)], -1)
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    img.pixels.foreach_set(arr.ravel())
    img.filepath_raw = os.path.join(BUILD, name + ".png")
    img.file_format = "PNG"
    img.save()
    img.source = "FILE"
    img.reload()
    return img


# ---------------------------------------------------------------- materials

def material(name, colour=(0.8, 0.8, 0.8), rough=0.8, metal=0.0, image=None, emit=None, emit_image=None,
             emit_strength=1.0, double=False):
    """A Principled material under a contract name. `colour` is linear."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Base Color"].default_value = (*colour, 1.0)
    mat.diffuse_color = (*colour, 1.0)
    if image:
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = image
        nt.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    if emit is not None or emit_image:
        bsdf.inputs["Emission Strength"].default_value = emit_strength
        if emit_image:
            node = nt.nodes.new("ShaderNodeTexImage")
            node.image = emit_image
            nt.links.new(node.outputs["Color"], bsdf.inputs["Emission Color"])
        else:
            bsdf.inputs["Emission Color"].default_value = (*emit, 1.0)
    mat.use_backface_culling = not double
    return mat


def linear(hex_colour):
    c = rgb(hex_colour)
    return tuple(np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4))


# ---------------------------------------------------------------- meshes

class Mesh:
    """Collects triangles and quads with per-corner UVs and a material per face."""

    def __init__(self):
        self.verts, self.faces, self.uvs, self.mats, self.slots = [], [], [], [], []

    def slot(self, mat):
        if mat not in self.slots:
            self.slots.append(mat)
        return self.slots.index(mat)

    def face(self, pts, mat, uvs=None):
        base = len(self.verts)
        self.verts.extend(pts)
        self.faces.append(tuple(range(base, base + len(pts))))
        self.uvs.append(list(uvs) if uvs else [(0.5, 0.5)] * len(pts))
        self.mats.append(self.slot(mat))

    def lathe(self, profile, mat, seg=24, uv=None, centre=(0.0, 0.0, 0.0), cap=False):
        """Revolves (radius, y) pairs about +Y. The profile runs so the surface faces outward when
        it goes up on the outside. uv = (u0, u1, v0, v1) maps u around and v along the profile."""
        u0, u1, v0, v1 = uv or (0, 1, 0, 1)
        lengths = [0.0]
        for (ra, ya), (rb, yb) in zip(profile, profile[1:]):
            lengths.append(lengths[-1] + math.hypot(rb - ra, yb - ya))
        total = max(lengths[-1], 1e-9)

        def point(i, k):
            r, y = profile[i]
            a = 2 * math.pi * k / seg
            # u = 0.5 lands on +Z so a label's centre faces the front.
            return (centre[0] + r * math.sin(a + math.pi), centre[1] + y, centre[2] + r * math.cos(a + math.pi))

        for i in range(len(profile) - 1):
            va, vb = v0 + (v1 - v0) * lengths[i] / total, v0 + (v1 - v0) * lengths[i + 1] / total
            for k in range(seg):
                ua, ub = u0 + (u1 - u0) * k / seg, u0 + (u1 - u0) * (k + 1) / seg
                a, b, c, d = point(i, k), point(i, k + 1), point(i + 1, k + 1), point(i + 1, k)
                ra, rb = profile[i][0], profile[i + 1][0]
                if ra < 1e-9:
                    self.face([a, c, d], mat, [((ua + ub) / 2, va), (ub, vb), (ua, vb)])
                elif rb < 1e-9:
                    self.face([a, b, c], mat, [(ua, va), (ub, va), ((ua + ub) / 2, vb)])
                else:
                    self.face([a, b, c, d], mat, [(ua, va), (ub, va), (ub, vb), (ua, vb)])

    def build(self, name, smooth_angle=None, merge=1e-5, extras=None):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([to_bl(v) for v in self.verts], [], self.faces)
        layer = mesh.uv_layers.new(name="UVMap")
        flat = [c for face in self.uvs for uv in face for c in uv]
        layer.data.foreach_set("uv", flat)
        for mat in self.slots:
            mesh.materials.append(mat)
        mesh.polygons.foreach_set("material_index", self.mats)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        weld(obj, merge)
        shade(obj, smooth_angle)
        for key, value in (extras or {}).items():
            obj[key] = value
            mesh[key] = value
        return obj


def weld(obj, distance=1e-5):
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=distance)
    bm.to_mesh(obj.data)
    bm.free()


def shade(obj, angle=None):
    """Smooth shading; with an angle (degrees), edges sharper than it stay hard."""
    mesh = obj.data
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    if angle is not None:
        mesh.set_sharp_from_angle(angle=math.radians(angle))
    mesh.update()


def icosphere(subdivisions):
    """Unit icosphere as (verts ndarray, faces list)."""
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=1.0)
    verts = np.array([v.co[:] for v in bm.verts])
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    # bmesh builds in Blender axes; the unit sphere is the same in either, so reuse it as game axes.
    return verts, faces


def group(name, children, extras=None):
    """An empty at the origin that parents `children`."""
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_size = 0.05
    bpy.context.scene.collection.objects.link(obj)
    for child in children:
        child.parent = obj
    for key, value in (extras or {}).items():
        obj[key] = value
    return obj


def triangles(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons) if obj.type == "MESH" else 0


# ---------------------------------------------------------------- glb

def read_glb(path):
    with open(path, "rb") as fh:
        data = fh.read()
    length = struct.unpack_from("<I", data, 12)[0]
    return json.loads(data[20:20 + length].decode("utf8")), data[20 + length:]


def write_glb(path, doc, rest):
    body = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf8")
    body += b" " * ((4 - len(body) % 4) % 4)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(body) + len(rest)))
        fh.write(struct.pack("<II", len(body), 0x4E4F534A))
        fh.write(body)
        fh.write(rest)


def contract_names(path):
    """Blender suffixes duplicate material names (.001). The contract wants the bare names."""
    doc, rest = read_glb(path)
    for mat in doc.get("materials", []):
        mat["name"] = mat["name"].split(".")[0]
    write_glb(path, doc, rest)
    return doc
