"""Mesh builder, materials and glTF helpers for the alley. All geometry is authored in
three.js axes (x right, y up, z toward the arriving guest) and converted on mesh creation."""
import glob
import json
import math
import os
import struct
import unicodedata

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
TEX_DIR = os.path.join(HERE, "tex")
UP = Vector((0, 1, 0))


def to_blender(p):
    return (p[0], -p[2], p[1])


def frame(origin, facing):
    """Local frame of a facade: +U to the viewer's right, +Y up, +W out of the wall."""
    w = Vector(facing).normalized()
    u = UP.cross(w)
    m = Matrix.Identity(4)
    for i in range(3):
        m[i][0], m[i][1], m[i][2], m[i][3] = u[i], UP[i], w[i], origin[i]
    return m


def tip(origin):
    """A frame whose +Y points out of the wall, for lathes that face the viewer."""
    return Matrix.Translation(Vector(origin)) @ Matrix.Rotation(math.pi / 2, 4, "X")


def yaw_frame(origin, yaw):
    return frame(origin, (math.sin(yaw), 0, math.cos(yaw)))


class Tint:
    """A colour variant of a shared material. The colour goes into vertex colour, so every
    variant in a mesh draws in one call."""

    def __init__(self, material, rgb, label):
        self.material = material
        self.rgb = tuple(rgb)
        self.name = "%s__%s" % (material.name, label)


def real(material):
    return material.material if isinstance(material, Tint) else material


class MB:
    """Accumulates faces for one exported mesh object."""

    def __init__(self, name):
        self.name = name
        self.v = []
        self.f = []
        self.luv = []
        self.mi = []
        self.mats = []
        self.stack = [Matrix.Identity(4)]
        self.shade = None

    @property
    def m(self):
        return self.stack[-1]

    def push(self, matrix):
        self.stack.append(self.m @ matrix)
        return self

    def pop(self):
        self.stack.pop()

    def slot(self, material):
        if material not in self.mats:
            self.mats.append(material)
        return self.mats.index(material)

    def vert(self, p):
        self.v.append(tuple(self.m @ Vector(p)))
        return len(self.v) - 1

    def face(self, idx, uvs, material):
        self.f.append(tuple(idx))
        self.luv.extend(uvs)
        self.mi.append(self.slot(material))

    def poly(self, pts, material, uvs=None, tile=1.0, grain=False, off=(0, 0)):
        pts = [Vector(p) for p in pts]
        if uvs is None:
            n = (pts[1] - pts[0]).cross(pts[2] - pts[0])
            uvs = [box_uv(p, n, tile, grain, off) for p in pts]
        self.face([self.vert(p) for p in pts], uvs, material)

    def quad(self, p0, p1, p2, p3, material, rect=None, **kw):
        uvs = None
        if rect:
            u0, v0, u1, v1 = rect
            uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        self.poly([p0, p1, p2, p3], material, uvs, **kw)

    def grid(self, o, du, dv, material, cell=0.45, tile=1.0, grain=False, off=(0, 0), par=False):
        """A subdivided parallelogram so vertex colour has something to shade.
        par: UVs follow the parallelogram (u along du, v along dv) in metres / tile."""
        o, du, dv = Vector(o), Vector(du), Vector(dv)
        nu = max(1, round(du.length / cell))
        nv = max(1, round(dv.length / cell))
        n = du.cross(dv)
        if par:
            base = len(self.v)
            for j in range(nv + 1):
                for i in range(nu + 1):
                    self.vert(o + du * (i / nu) + dv * (j / nv))
            slot = self.slot(material)
            for j in range(nv):
                for i in range(nu):
                    a = base + j * (nu + 1) + i
                    self.f.append((a, a + 1, a + nu + 2, a + nu + 1))
                    for (ii, jj) in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                        self.luv.append(((ii / nu * du.length + off[0]) / tile, (jj / nv * dv.length + off[1]) / tile))
                    self.mi.append(slot)
            return
        base = len(self.v)
        for j in range(nv + 1):
            for i in range(nu + 1):
                self.vert(o + du * (i / nu) + dv * (j / nv))
        slot = self.slot(material)
        for j in range(nv):
            for i in range(nu):
                a = base + j * (nu + 1) + i
                idx = (a, a + 1, a + nu + 2, a + nu + 1)
                self.f.append(idx)
                for k in idx:
                    q = k - base
                    p = o + du * ((q % (nu + 1)) / nu) + dv * ((q // (nu + 1)) / nv)
                    self.luv.append(box_uv(p, n, tile, grain, off))
                self.mi.append(slot)

    def box(self, lo, hi, material, tile=1.0, grain=None, bevel=0.0, skip="", off=(0, 0)):
        """Axis-aligned box in the current frame. grain: axis the texture V follows.
        skip: faces to leave out, any of x X y Y z Z (lower case = low side)."""
        x0, y0, z0 = lo
        x1, y1, z1 = hi
        if x1 < x0:
            x0, x1 = x1, x0
        if y1 < y0:
            y0, y1 = y1, y0
        if z1 < z0:
            z0, z1 = z1, z0
        b = min(bevel, (x1 - x0) / 2.01, (y1 - y0) / 2.01, (z1 - z0) / 2.01)
        ax = "xyz".index(grain) if grain else None

        def emit(pts, n):
            uvs = []
            for p in pts:
                if abs(n[1]) > 0.5:
                    a, c = (0, 2)
                elif abs(n[0]) > 0.5:
                    a, c = (2, 1)
                else:
                    a, c = (0, 1)
                if ax is not None and ax == a:
                    a, c = c, a
                uvs.append(((p[a] + off[0]) / tile, (p[c] + off[1]) / tile))
            self.face([self.vert(p) for p in pts], uvs, material)

        X, Y, Z = (x0, x1), (y0, y1), (z0, z1)
        faces = {
            "x": ([(x0, y0 + b, z0 + b), (x0, y0 + b, z1 - b), (x0, y1 - b, z1 - b), (x0, y1 - b, z0 + b)], (-1, 0, 0)),
            "X": ([(x1, y0 + b, z1 - b), (x1, y0 + b, z0 + b), (x1, y1 - b, z0 + b), (x1, y1 - b, z1 - b)], (1, 0, 0)),
            "y": ([(x0 + b, y0, z0 + b), (x1 - b, y0, z0 + b), (x1 - b, y0, z1 - b), (x0 + b, y0, z1 - b)], (0, -1, 0)),
            "Y": ([(x0 + b, y1, z1 - b), (x1 - b, y1, z1 - b), (x1 - b, y1, z0 + b), (x0 + b, y1, z0 + b)], (0, 1, 0)),
            "z": ([(x1 - b, y0 + b, z0), (x0 + b, y0 + b, z0), (x0 + b, y1 - b, z0), (x1 - b, y1 - b, z0)], (0, 0, -1)),
            "Z": ([(x0 + b, y0 + b, z1), (x1 - b, y0 + b, z1), (x1 - b, y1 - b, z1), (x0 + b, y1 - b, z1)], (0, 0, 1)),
        }
        for key, (pts, n) in faces.items():
            if key not in skip:
                emit(pts, n)
        if b <= 0:
            return

        def corner(sx, sy, sz):
            return (
                (X[sx], Y[sy] + (b if sy == 0 else -b), Z[sz] + (b if sz == 0 else -b)),
                (X[sx] + (b if sx == 0 else -b), Y[sy], Z[sz] + (b if sz == 0 else -b)),
                (X[sx] + (b if sx == 0 else -b), Y[sy] + (b if sy == 0 else -b), Z[sz]),
            )

        def tri(a, c, d, n):
            if (Vector(c) - Vector(a)).cross(Vector(d) - Vector(a)).dot(Vector(n)) < 0:
                c, d = d, c
            emit([a, c, d], n)

        def strip(a, c, d, e, n):
            if (Vector(c) - Vector(a)).cross(Vector(d) - Vector(a)).dot(Vector(n)) < 0:
                a, c, d, e = e, d, c, a
            emit([a, c, d, e], n)

        for sx in (0, 1):
            for sy in (0, 1):
                for sz in (0, 1):
                    px, py, pz = corner(sx, sy, sz)
                    n = (sx * 2 - 1, sy * 2 - 1, sz * 2 - 1)
                    tri(px, py, pz, n)
        for sy in (0, 1):
            for sz in (0, 1):
                a, c = corner(0, sy, sz), corner(1, sy, sz)
                strip(a[1], c[1], c[2], a[2], (0, sy * 2 - 1, sz * 2 - 1))
        for sx in (0, 1):
            for sz in (0, 1):
                a, c = corner(sx, 0, sz), corner(sx, 1, sz)
                strip(a[0], c[0], c[2], a[2], (sx * 2 - 1, 0, sz * 2 - 1))
        for sx in (0, 1):
            for sy in (0, 1):
                a, c = corner(sx, sy, 0), corner(sx, sy, 1)
                strip(a[0], c[0], c[1], a[1], (sx * 2 - 1, sy * 2 - 1, 0))

    def tube(self, pts, r, material, seg=8, caps=True, tile=1.0, close=False):
        """Sweeps a ring along a polyline. r may be a number or one radius per point."""
        pts = [Vector(p) for p in pts]
        radii = r if isinstance(r, (list, tuple)) else [r] * len(pts)
        rings = []
        length = 0.0
        prev_n = None
        for i, p in enumerate(pts):
            a = pts[i - 1] if i > 0 else p
            c = pts[i + 1] if i < len(pts) - 1 else p
            t = (c - a).normalized() if (c - a).length > 1e-9 else Vector((0, 1, 0))
            if prev_n is None:
                ref = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
                n = t.cross(ref).normalized()
            else:
                n = (prev_n - t * prev_n.dot(t)).normalized()
            prev_n = n
            bn = t.cross(n)
            if i > 0:
                length += (p - pts[i - 1]).length
            ring = []
            for k in range(seg):
                ang = 2 * math.pi * k / seg
                ring.append(self.vert(p + (n * math.cos(ang) + bn * math.sin(ang)) * radii[i]))
            rings.append((ring, length))
        slot = self.slot(material)
        girth = 2 * math.pi * max(radii)
        for i in range(len(rings) - 1):
            (ra, la), (rb, lb) = rings[i], rings[i + 1]
            for k in range(seg):
                k2 = (k + 1) % seg
                self.f.append((ra[k], ra[k2], rb[k2], rb[k]))
                u0, u1 = k / seg * girth / tile, (k + 1) / seg * girth / tile
                self.luv.extend([(u0, la / tile), (u1, la / tile), (u1, lb / tile), (u0, lb / tile)])
                self.mi.append(slot)
        if caps:
            for ring, flip in ((rings[0][0], True), (rings[-1][0], False)):
                idx = list(reversed(ring)) if flip else list(ring)
                cap = [self.v[i] for i in idx]
                self.stack.append(Matrix.Identity(4))
                self.face([self.vert(p) for p in cap], [(0.5, 0.5)] * seg, material)
                self.stack.pop()

    def cyl(self, a, b, r, material, seg=10, r2=None, caps=True, tile=1.0):
        self.tube([a, b], [r, r if r2 is None else r2], material, seg=seg, caps=caps, tile=tile)

    def lathe(self, profile, material, seg=16, origin=(0, 0, 0), tile=1.0):
        """profile: list of (radius, y). Revolves around the local Y axis."""
        o = Vector(origin)
        rings = []
        for rad, y in profile:
            rings.append([
                self.vert(o + Vector((math.cos(2 * math.pi * k / seg) * rad, y, math.sin(2 * math.pi * k / seg) * rad)))
                for k in range(seg)
            ])
        slot = self.slot(material)
        dist = 0.0
        for i in range(len(rings) - 1):
            step = math.hypot(profile[i + 1][0] - profile[i][0], profile[i + 1][1] - profile[i][1])
            for k in range(seg):
                k2 = (k + 1) % seg
                self.f.append((rings[i][k2], rings[i][k], rings[i + 1][k], rings[i + 1][k2]))
                self.luv.extend([((k + 1) / seg, dist / tile), (k / seg, dist / tile), (k / seg, (dist + step) / tile), ((k + 1) / seg, (dist + step) / tile)])
                self.mi.append(slot)
            dist += step

    def mesh_data(self, verts, faces, material, uvs=None):
        base = len(self.v)
        for p in verts:
            self.vert(p)
        slot = self.slot(material)
        for fi, f in enumerate(faces):
            self.f.append(tuple(base + i for i in f))
            self.luv.extend(uvs[fi] if uvs else [(0.5, 0.5)] * len(f))
            self.mi.append(slot)

    def build(self, collection, colour=None):
        """Queues the mesh. kit.flush() creates the objects once every light is known,
        so a colour function can bake the practical lights into vertex colour."""
        PENDING.append((self, collection, colour))

    def grain_key(self, fi, start):
        """World axis the wood grain follows on face fi, read from the direction texture V runs."""
        name = self.mats[self.mi[fi]].name
        if not name.startswith("M_wood"):
            return None
        if "bark" in name:
            return "y"
        f = self.f[fi]
        p0, p1, p2 = (Vector(self.v[i]) for i in f[:3])
        (u0, v0), (u1, v1), (u2, v2) = self.luv[start:start + 3]
        e1, e2 = p1 - p0, p2 - p0
        det = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0)
        if abs(det) < 1e-12:
            d = max((Vector(self.v[f[i]]) - Vector(self.v[f[i - 1]]) for i in range(len(f))), key=lambda e: e.length)
        else:
            d = (e2 * (u1 - u0) - e1 * (u2 - u0)) / det
        return "xyz"[max(range(3), key=lambda i: abs(d[i]))]

    def emit(self, collection, colour):
        groups = {}
        start = 0
        for fi, f in enumerate(self.f):
            groups.setdefault(self.grain_key(fi, start), []).append((fi, start))
            start += len(f)
        plain = groups.pop(None, None)
        out = []
        if plain:
            out.append(self.emit_part(collection, self.name, plain, colour, None))
        for axis in sorted(groups):
            name = self.name if not plain and len(groups) == 1 else "%s_grain_%s" % (self.name, axis)
            out.append(self.emit_part(collection, name, groups[axis], colour, axis))
        return out

    def emit_part(self, collection, name, items, colour, grain):
        remap, verts, faces, luv, mi, mats, tints = {}, [], [], [], [], [], {}
        for fi, start in items:
            f = self.f[fi]
            source = self.mats[self.mi[fi]]
            face = []
            for vi in f:
                if vi not in remap:
                    remap[vi] = len(verts)
                    verts.append(self.v[vi])
                if isinstance(source, Tint):
                    tints[remap[vi]] = source.rgb
                face.append(remap[vi])
            faces.append(face)
            luv.extend(self.luv[start:start + len(f)])
            material = real(source)
            if material not in mats:
                mats.append(material)
            mi.append(mats.index(material))
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([to_blender(p) for p in verts], [], faces)
        uv = mesh.uv_layers.new(name="UVMap")
        uv.data.foreach_set("uv", np.asarray(luv, dtype=np.float32).ravel())
        mesh.polygons.foreach_set("material_index", np.asarray(mi, dtype=np.int32))
        mesh.polygons.foreach_set("use_smooth", np.ones(len(faces), dtype=bool))
        for material in mats:
            mesh.materials.append(material)
        mesh.update()
        if colour is not None or tints:
            attr = mesh.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
            data = np.ones((len(verts), 4), dtype=np.float32)
            tint = np.ones((len(verts), 3), dtype=np.float32)
            if tints:
                idx = np.fromiter(tints.keys(), dtype=np.int64)
                tint[idx] = np.asarray(list(tints.values()), dtype=np.float32)
            if colour is not None:
                pts = np.asarray(verts, dtype=np.float64)
                nb = np.empty(len(verts) * 3, dtype=np.float32)
                mesh.vertices.foreach_get("normal", nb)
                nb = nb.reshape(-1, 3)
                normals = np.stack([nb[:, 0], nb[:, 2], -nb[:, 1]], 1).astype(np.float64)
                if getattr(colour, "tinted", False):
                    # A colour function marked `tinted` is handed each vertex's tint and answers the
                    # finished colour, RGB or RGBA: paint that wears through to another colour, and
                    # what a material reads from vertex alpha.
                    out = np.asarray(colour(pts, normals, tint.astype(np.float64)))
                    data[:, :out.shape[1]] = out
                else:
                    data[:, :3] = colour(pts, normals) * tint
            else:
                data[:, :3] = tint
            data = np.clip(data, 0, 1)
            attr.data.foreach_set("color", data.ravel())
            mesh.color_attributes.active_color = attr
            mesh.color_attributes.render_color_index = 0
        obj = bpy.data.objects.new(name, mesh)
        if grain:
            mesh["grain"] = grain
            obj["grain"] = grain
        collection.objects.link(obj)
        return obj


PENDING = []


def flush():
    made = []
    for mb, collection, colour in PENDING:
        made.extend(mb.emit(collection, colour))
    PENDING.clear()
    return made


def box_uv(p, n, tile=1.0, grain=False, off=(0, 0)):
    ax, ay, az = abs(n[0]), abs(n[1]), abs(n[2])
    if ay >= ax and ay >= az:
        u, v = p[0], p[2]
    elif ax >= az:
        u, v = p[2], p[1]
    else:
        u, v = p[0], p[1]
    if grain:
        u, v = v, u
    return ((u + off[0]) / tile, (v + off[1]) / tile)


# ---------------------------------------------------------------- materials

_images = {}


def image(name, colour=True):
    if name in _images:
        return _images[name]
    path = name if os.path.isabs(name) else os.path.join(TEX_DIR, name + ".png")
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    _images[name] = img
    return img


def material(name, colour=(0.8, 0.8, 0.8), rough=0.8, metal=0.0, tex=None, normal=None, orm=None,
             emit=None, emit_tex=None, emit_strength=1.0, alpha=1.0, alpha_tex=False, double=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    rgba = (*colour, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    mat.diffuse_color = rgba
    if tex:
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = image(tex)
        if tuple(colour) != (1, 1, 1):
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs[0].default_value = 1.0
            nt.links.new(node.outputs["Color"], mix.inputs[6])
            mix.inputs[7].default_value = rgba
            nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        else:
            nt.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha_tex:
            nt.links.new(node.outputs["Alpha"], bsdf.inputs["Alpha"])
    else:
        bsdf.inputs["Base Color"].default_value = rgba
    if normal:
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = image(normal, colour=False)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(node.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    if orm:
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = image(orm, colour=False)
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(node.outputs["Color"], sep.inputs[0])
        nt.links.new(sep.outputs[1], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs[2], bsdf.inputs["Metallic"])
    if emit is not None or emit_tex:
        bsdf.inputs["Emission Strength"].default_value = emit_strength
        if emit_tex:
            node = nt.nodes.new("ShaderNodeTexImage")
            node.image = image(emit_tex)
            nt.links.new(node.outputs["Color"], bsdf.inputs["Emission Color"])
        else:
            bsdf.inputs["Emission Color"].default_value = (*emit, 1.0)
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
    if alpha < 1.0 or alpha_tex:
        mat.surface_render_method = "BLENDED" if alpha < 1.0 else "DITHERED"
    mat.use_backface_culling = not double
    return mat


# ---------------------------------------------------------------- text

_fonts = {}
FONTS = {
    "gothic": "/System/Library/Fonts/Supplemental/AppleGothic.ttf",
    "myungjo": "/System/Library/Fonts/Supplemental/AppleMyungjo.ttf",
    "bold": "/System/Library/Fonts/AppleSDGothicNeo.ttc",
}


def system_font(name):
    """A system font by its file name, matched whatever Unicode form the file system stores it in."""
    for path in glob.glob("/System/Library/Fonts/*.tt[cf]"):
        if unicodedata.normalize("NFC", os.path.basename(path)) == name:
            return path
    raise SystemExit("missing font " + name)


def text(mb, body, material, origin, height, font="gothic", vertical=False, maxw=None, depth=0.0, gap=1.05):
    """Flat lettering on the local UY plane facing +W. origin is the centre of the block."""
    path = FONTS[font]
    if path not in _fonts:
        try:
            _fonts[path] = bpy.data.fonts.load(path)
        except RuntimeError:
            _fonts[path] = bpy.data.fonts.load(FONTS["gothic"])
    curve = bpy.data.curves.new("txt", "FONT")
    curve.font = _fonts[path]
    curve.body = "\n".join(body) if vertical else body
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.size = 1.0
    curve.space_line = gap
    curve.resolution_u = 2
    curve.extrude = depth / height if depth else 0.0
    obj = bpy.data.objects.new("txt", curve)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    verts = [Vector(v.co) for v in mesh.vertices]
    faces = [tuple(p.vertices) for p in mesh.polygons]
    if verts:
        lo = Vector((min(v.x for v in verts), min(v.y for v in verts)))
        hi = Vector((max(v.x for v in verts), max(v.y for v in verts)))
        mid = (lo + hi) / 2
        scale = height / max(hi.y - lo.y, 1e-6)
        if maxw:
            scale = min(scale, maxw / max(hi.x - lo.x, 1e-6))
        o = Vector(origin)
        pts = [(o.x + (v.x - mid.x) * scale, o.y + (v.y - mid.y) * scale, o.z + v.z * scale) for v in verts]
        mb.mesh_data(pts, faces, material)
    bpy.data.objects.remove(obj)
    bpy.data.curves.remove(curve)


# ---------------------------------------------------------------- nodes

def empty(collection, name, pos, yaw=0.0, extras=None, size=0.15):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_size = size
    obj.location = to_blender(pos)
    obj.rotation_euler = (0, 0, yaw)
    for key, value in (extras or {}).items():
        obj[key] = value
    collection.objects.link(obj)
    return obj


_cube = None


def collider(collection, name, lo, hi, yaw=0.0):
    """An upright box given by its extent before the yaw about its own centre."""
    global _cube
    if _cube is None:
        _cube = bpy.data.meshes.new("col_unit")
        s = 0.5
        verts = [(x, y, z) for x in (-s, s) for y in (-s, s) for z in (-s, s)]
        faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        _cube.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new("col_" + name, _cube)
    cx, cy, cz = [(lo[i] + hi[i]) / 2 for i in range(3)]
    obj.location = to_blender((cx, cy, cz))
    obj.scale = (abs(hi[0] - lo[0]), abs(hi[2] - lo[2]), abs(hi[1] - lo[1]))
    obj.rotation_euler = (0, 0, yaw)
    obj.display_type = "WIRE"
    collection.objects.link(obj)
    return obj


# ---------------------------------------------------------------- image-to-3D props

def tripo(path, name, height, tris, mat_name, squash=(1, 1), colour=1024, data=512):
    """The mesh of an image-to-3D model.glb, stood on the ground `height` tall, thinned to `tris`
    triangles, its one material named for the contract and its pictures no larger than `colour`
    (base colour) and `data` (normal, ORM) pixels a side."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    ob = next(o for o in new if o.type == "MESH")
    me = ob.data
    bpy.context.view_layer.update()
    me.transform(ob.matrix_world)
    me.transform(Matrix.Rotation(-math.pi / 2, 4, "Z"))
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    lo, hi = co.min(0), co.max(0)
    s = height / (hi[2] - lo[2])
    me.transform(Matrix.Diagonal((s * squash[0], s * squash[1], s, 1)) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
    ob.parent = None
    ob.matrix_world = Matrix.Identity(4)
    count = sum(len(p.vertices) - 2 for p in me.polygons)
    if count > tris:
        mod = ob.modifiers.new("d", "DECIMATE")
        mod.ratio = tris / count
        bpy.context.view_layer.update()
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    me.name = name
    mat = me.materials[0]
    mat.name = mat_name
    for node in mat.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image:
            size = colour if node.image.colorspace_settings.name == "sRGB" else data
            if node.image.size[0] > size:
                node.image.scale(size, size)
                node.image.pack()
    for o in new:
        bpy.data.objects.remove(o)
    return me


def place(coll, me, name, pos, yaw=0.0, scale=1.0):
    ob = bpy.data.objects.new(name, me)
    ob.location = to_blender(pos)
    ob.rotation_euler = (0, 0, yaw)
    ob.scale = (scale, scale, scale)
    coll.objects.link(ob)
    return ob


# ---------------------------------------------------------------- glb

def read_glb(path):
    with open(path, "rb") as fh:
        data = fh.read()
    length = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + length].decode("utf8"))
    rest = data[20 + length:]
    return doc, rest


def write_glb(path, doc, rest):
    body = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf8")
    body += b" " * ((4 - len(body) % 4) % 4)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(body) + len(rest)))
        fh.write(struct.pack("<II", len(body), 0x4E4F534A))
        fh.write(body)
        fh.write(rest)


def glb_lights(path):
    """(position, colour, intensity, range) of every light_ node of a GLB, in world space."""
    doc, _ = read_glb(path)
    nodes = doc["nodes"]
    parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}

    def local(n):
        if "matrix" in n:
            return np.array(n["matrix"]).reshape(4, 4).T
        x, y, z, w = n.get("rotation", (0, 0, 0, 1))
        m = np.eye(4)
        m[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                              [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                              [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * np.array(n.get("scale", (1, 1, 1)))
        m[:3, 3] = n.get("translation", (0, 0, 0))
        return m

    out = []
    for i, n in enumerate(nodes):
        if not n.get("name", "").startswith("light_") or "color" not in n.get("extras", {}):
            continue
        m, at = local(n), i
        while at in parent:
            at = parent[at]
            m = local(nodes[at]) @ m
        e = n["extras"]
        out.append((tuple(m[:3, 3]), tuple(e["color"]), float(e["intensity"]), float(e["range"])))
    return out


def contract_names(path, known):
    """Blender suffixes duplicate material names (.001). The contract wants exact names."""
    doc, rest = read_glb(path)
    for mat in doc.get("materials", []):
        base = mat["name"].split(".")[0]
        for key in known:
            if key.endswith("*") and base.startswith(key[:-1]):
                mat["name"] = base
            elif base == key or base.startswith(key + "__"):
                mat["name"] = key
    write_glb(path, doc, rest)
    return doc


def drop_unused_uvs(path):
    """Takes TEXCOORD_0 off every primitive whose material shows no picture: the page's surfaces are
    drawn from world position, so on a flat tinted material the UVs are bytes nobody reads."""
    doc, rest = read_glb(path)

    def pictured(material):
        pbr = material.get("pbrMetallicRoughness", {})
        return any(key in pbr for key in ("baseColorTexture", "metallicRoughnessTexture")) or any(key in material for key in ("normalTexture", "emissiveTexture", "occlusionTexture"))

    dropped = 0
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            if "material" in prim and not pictured(doc["materials"][prim["material"]]) and prim["attributes"].pop("TEXCOORD_0", None) is not None:
                dropped += 1
    write_glb(path, doc, rest)
    return dropped


def pack_glb(path):
    """Stores NORMAL as normalised int8 and COLOR_0 as normalised uint8 (KHR_mesh_quantization)."""
    doc, rest = read_glb(path)
    size = struct.unpack_from("<I", rest, 0)[0]
    blob = rest[8:8 + size]
    accessors, views = doc["accessors"], doc["bufferViews"]
    normals, colours = set(), set()
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            attrs = prim["attributes"]
            if "NORMAL" in attrs:
                normals.add(attrs["NORMAL"])
            if "COLOR_0" in attrs:
                colours.add(attrs["COLOR_0"])
    out = bytearray()
    fresh = []

    def add(data, target=None, stride=None):
        out.extend(b"\0" * ((4 - len(out) % 4) % 4))
        view = {"buffer": 0, "byteOffset": len(out), "byteLength": len(data)}
        if target:
            view["target"] = target
        if stride:
            view["byteStride"] = stride
        out.extend(data)
        fresh.append(view)
        return len(fresh) - 1

    widths = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
    counts = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
    kinds = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    used = set()
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            used.update(prim["attributes"].values())
            if "indices" in prim:
                used.add(prim["indices"])
    for index, acc in enumerate(accessors):
        if index not in used and "bufferView" in acc and not doc.get("animations") and not doc.get("skins"):
            # An accessor nothing draws with (drop_unused_uvs): one float stands in for it.
            acc.update(count=1, bufferView=add(np.zeros(counts[acc["type"]], kinds[acc["componentType"]]).tobytes()))
            acc.pop("byteOffset", None)
            acc.pop("min", None)
            acc.pop("max", None)
            continue
        view = views[acc["bufferView"]]
        if view.get("byteStride") not in (None, widths[acc["componentType"]] * counts[acc["type"]]):
            raise RuntimeError("interleaved accessor %d" % index)
        start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        n, k = acc["count"], counts[acc["type"]]
        data = np.frombuffer(blob, kinds[acc["componentType"]], n * k, start).reshape(n, k)
        acc.pop("byteOffset", None)
        if index in normals and acc["componentType"] == 5126:
            packed = np.zeros((n, 4), np.int8)
            packed[:, :3] = np.clip(np.round(data * 127), -127, 127)
            acc.update(componentType=5120, normalized=True, bufferView=add(packed.tobytes(), 34962, 4))
        elif index in colours:
            scale = {5126: 255.0, 5123: 255.0 / 65535.0, 5121: 1.0}[acc["componentType"]]
            packed = np.full((n, 4), 255, np.uint8)
            packed[:, :k] = np.clip(np.round(data.astype(np.float64) * scale), 0, 255)
            acc.update(componentType=5121, normalized=True, type="VEC4", bufferView=add(packed.tobytes(), 34962))
            acc.pop("min", None)
            acc.pop("max", None)
        else:
            acc["bufferView"] = add(data.tobytes(), view.get("target"))
    for image in doc.get("images", []):
        view = views[image["bufferView"]]
        start = view.get("byteOffset", 0)
        image["bufferView"] = add(blob[start:start + view["byteLength"]])
    out.extend(b"\0" * ((4 - len(out) % 4) % 4))
    doc["bufferViews"] = fresh
    doc["buffers"] = [{"byteLength": len(out)}]
    for key in ("extensionsUsed", "extensionsRequired"):
        if "KHR_mesh_quantization" not in doc.setdefault(key, []):
            doc[key].append("KHR_mesh_quantization")
    write_glb(path, doc, struct.pack("<II", len(out), 0x004E4942) + bytes(out))
    return doc
