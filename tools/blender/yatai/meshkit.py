"""Mesh helpers for the yatai build.

All geometry is authored in the contract's three.js axes (+Y up, cart faces +Z)
and converted to Blender axes when a mesh object is created.
"""
import math
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix

RNG = random.Random(7)
SEGMENT = 0.3


def to_bl(p):
    return (p[0], -p[2], p[1])


def yaw(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=float)


def pitch(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], dtype=float)


def roll(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], dtype=float)


def frame(direction, up=(0, 1, 0)):
    x = np.array(direction, float)
    x /= np.linalg.norm(x)
    u = np.array(up, float)
    if abs(np.dot(x, u)) > 0.985:
        u = np.array((0.0, 0.0, 1.0)) if abs(x[2]) < 0.9 else np.array((1.0, 0.0, 0.0))
    y = u - x * np.dot(u, x)
    y /= np.linalg.norm(y)
    z = np.cross(x, y)
    return np.stack([x, y, z], 1)


T_BL = np.array([[1.0, 0.0, 0.0], [0.0, 0.0, -1.0], [0.0, 1.0, 0.0]])


def is_wood(mat):
    return mat.startswith("M_wood")


class Mesh:
    """`split` meshes hand their wooden parts to child meshes, one per grain direction, so the
    client's object-space wood shader can run its grain along each member."""

    def __init__(self, name, split=False, grain=None, basis=None):
        self.name = name
        self.v, self.f, self.uv, self.mi, self.mats = [], [], [], [], []
        self.colors = None
        self.split, self.grain, self.basis = split, grain, basis
        self.kids, self.opts = {}, {}
        self._dirs = []
        self.ao = None

    def route(self, direction, snap=False):
        if not self.split:
            return self
        g = np.array(direction, float)
        g /= np.linalg.norm(g) + 1e-12
        a = int(np.argmax(np.abs(g)))
        if snap or abs(g[a]) > 0.93:
            key, basis = "xyz"[a], None
        else:
            if g[a] < 0:
                g = -g
            index = next((i for i, d in enumerate(self._dirs) if float(np.dot(d, g)) > 0.995), None)
            if index is None:
                index = len(self._dirs)
                self._dirs.append(g)
            key, basis = "d%d" % index, frame(self._dirs[index])
        if key not in self.kids:
            self.kids[key] = Mesh("%s_%s" % (self.name, key), grain="x" if basis is not None else key, basis=basis)
        return self.kids[key]

    def parts(self):
        return [self] + list(self.kids.values())

    def mat_index(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def add(self, verts, faces, uvs, mat, colors=None):
        base = len(self.v)
        self.v.extend(tuple(float(c) for c in p) for p in verts)
        index = self.mat_index(mat)
        for face, uv in zip(faces, uvs):
            self.f.append(tuple(base + i for i in face))
            self.uv.append(uv)
            self.mi.append(index)
        if colors is not None:
            if self.colors is None:
                self.colors = [0.0] * base
            self.colors.extend(colors)
        elif self.colors is not None:
            self.colors.extend([0.0] * len(verts))

    @property
    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    def build(self, collection, angle=50.0, weighted=True, origin=(0.0, 0.0, 0.0), parent=None):
        me = bpy.data.meshes.new(self.name)
        local = np.array(self.v, float).reshape(-1, 3) - np.array(origin, float)
        if self.basis is not None:
            local = local @ self.basis
        me.from_pydata([to_bl(p) for p in local], [], self.f)
        layer = me.uv_layers.new(name="UVMap")
        layer.data.foreach_set("uv", [c for face in self.uv for p in face for c in p])
        for name in self.mats:
            me.materials.append(bpy.data.materials[name])
        me.polygons.foreach_set("material_index", self.mi)
        me.polygons.foreach_set("use_smooth", [True] * len(self.f))
        me.set_sharp_from_angle(angle=math.radians(angle))
        if self.colors is not None:
            attr = me.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
            attr.data.foreach_set("color", [c for r in self.colors for c in (r, 1.0, 1.0, 1.0)])
        elif self.ao is not None:
            attr = me.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="CORNER")
            attr.data.foreach_set("color", [c for a in self.ao for c in (a, a, a, 1.0)])
        me.update()
        ob = bpy.data.objects.new(self.name, me)
        collection.objects.link(ob)
        if parent is not None:
            ob.parent = parent
            pl = parent.location
            ob.location = (to_bl(origin)[0] - pl[0], to_bl(origin)[1] - pl[1], to_bl(origin)[2] - pl[2])
        else:
            ob.location = to_bl(origin)
        if self.basis is not None:
            turn = Matrix((T_BL @ self.basis @ T_BL.T).tolist()).to_4x4()
            ob.matrix_world = Matrix.Translation(to_bl(origin)) @ turn
        if self.grain:
            ob["grain"] = self.grain
            me["grain"] = self.grain
        if weighted:
            mod = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
            mod.mode = "FACE_AREA"
            mod.weight = 100
            mod.keep_sharp = True
        return ob


_RBOX = {}


def rbox_raw(size, bevel, segs, cuts=0, axis=0):
    key = (round(size[0], 4), round(size[1], 4), round(size[2], 4), round(bevel, 4), segs, cuts, axis)
    if key not in _RBOX:
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=size, verts=bm.verts)
        if bevel > 1e-5:
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segs, profile=0.5, affect="EDGES", clamp_overlap=True)
        for i in range(cuts):
            co, no = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
            co[axis] = size[axis] * ((i + 1) / (cuts + 1) - 0.5)
            no[axis] = 1.0
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6, plane_co=co, plane_no=no)
        bm.normal_update()
        verts = np.array([v.co[:] for v in bm.verts], float)
        faces = [(tuple(v.index for v in f.verts), np.array(f.normal[:])) for f in bm.faces]
        bm.free()
        _RBOX[key] = (verts, faces)
    return _RBOX[key]


def pick_strip(sheet, width, cls=None, rng=RNG):
    strips = sheet["strips"] or sheet["tiles"]
    if cls is None:
        cls = "wide" if width >= 0.13 else ("narrow" if width >= 0.045 else "thin")
    if cls not in strips:
        if cls in sheet["tiles"]:
            return rng.choice(sheet["tiles"][cls])
        cls = next(iter(strips))
    return rng.choice(strips[cls])


def board(m, c, size, mat, sheet, bevel=0.004, segs=1, rot=None, axis=None, rng=RNG, cls=None,
          end_mat=None, end_sheet=None, face_mat=None, ucover=None, face_cls=None, cuts=None):
    """Chamfered box mapped onto a trim sheet. `axis` is the grain direction."""
    size = np.array(size, float)
    L = int(np.argmax(size)) if axis is None else axis
    if m.split and is_wood(mat):
        m = m.route(rot[:, L] if rot is not None else np.eye(3)[L])
    bevel = min(bevel, 0.45 * float(size.min()))
    if cuts is None:
        cuts = min(int(size[L] / SEGMENT), 22) if size[L] > 0.5 else 0
    verts, faces = rbox_raw(size, bevel, segs, cuts, L)
    sides = [a for a in range(3) if a != L]
    picks = {}
    c = np.array(c, float)
    world = verts @ rot.T + c if rot is not None else verts + c
    groups = {}
    end_sheet = end_sheet or sheet
    for idx, n in faces:
        an = np.abs(n)
        if an[L] > 0.9:
            k = L
        else:
            k = sides[0] if an[sides[0]] >= an[sides[1]] else sides[1]
        sign = n[k] >= 0
        key = (k, sign)
        if k == L:
            if key not in picks:
                picks[key] = rng.choice(end_sheet["tiles"].get("end") or [pick_strip(end_sheet, 0.1, cls, rng)])
            u0, v0, u1, v1 = picks[key]
            a, b = sides
            half = max(size[a], size[b]) * 0.5
            su, sv = (u1 - u0) * 0.46 / half, (v1 - v0) * 0.46 / half
            uv = [((u0 + u1) * 0.5 + verts[i][a] * su, (v0 + v1) * 0.5 + verts[i][b] * sv) for i in idx]
            mname = end_mat or mat
        else:
            mo = sides[1] if k == sides[0] else sides[0]
            width = size[mo]
            if key not in picks:
                if face_cls and key in face_cls:
                    cname, flip = face_cls[key]
                    picks[key] = (pick_strip(sheet, width, cname, rng), rng.random(), flip)
                else:
                    picks[key] = (pick_strip(sheet, width, cls, rng), rng.random(), rng.random() < 0.5)
            (u0, v0, u1, v1), off, flip = picks[key]
            dv = v1 - v0
            dens = (dv * sheet["h"] / width) / sheet["w"]
            if ucover is not None:
                dens = ucover / size[L]
            pad = 0.6 / sheet["h"]
            uv = []
            for i in idx:
                t = verts[i][mo] / width + 0.5
                if flip:
                    t = 1.0 - t
                uv.append((off + verts[i][L] * dens, v0 + pad + t * (dv - 2 * pad)))
            mname = (face_mat or {}).get(key, mat)
        groups.setdefault(mname, ([], []))
        groups[mname][0].append(idx)
        groups[mname][1].append(uv)
    first = True
    for mname, (fs, uvs) in groups.items():
        if first:
            m.add(world, fs, uvs, mname)
            base = len(m.v) - len(world)
            first = False
        else:
            index = m.mat_index(mname)
            for face, uv in zip(fs, uvs):
                m.f.append(tuple(base + i for i in face))
                m.uv.append(uv)
                m.mi.append(index)


def beam(m, p0, p1, w, h, mat, sheet, up=(0, 1, 0), extend=0.0, **kw):
    p0, p1 = np.array(p0, float), np.array(p1, float)
    d = p1 - p0
    length = float(np.linalg.norm(d))
    rot = frame(d, up)
    board(m, (p0 + p1) * 0.5, (length + 2 * extend, h, w), mat, sheet, rot=rot, axis=0, **kw)


def lathe(m, profile, mat, rect=(0, 0, 1, 1), segs=24, c=(0, 0, 0), rot=None, urep=1.0, vmode="len", uoff=0.0, vt=None, grain=None):
    """Revolve (radius, y) points round the local Y axis. Normals face right of travel."""
    c = np.array(c, float)
    if m.split and is_wood(mat):
        m = m.route(grain if grain is not None else (rot[:, 1] if rot is not None else (0, 1, 0)), snap=True)
    pts = [(float(r), float(y)) for r, y in profile]
    if vt is None:
        if vmode == "len":
            acc = [0.0]
            for (r0, y0), (r1, y1) in zip(pts, pts[1:]):
                acc.append(acc[-1] + math.hypot(r1 - r0, y1 - y0))
            total = acc[-1] or 1.0
            vt = [a / total for a in acc]
        else:
            ys = [y for _, y in pts]
            lo, hi = min(ys), max(ys)
            vt = [(y - lo) / ((hi - lo) or 1.0) for y in ys]
    u0, v0, u1, v1 = rect
    verts, rings = [], []
    for r, y in pts:
        if r < 1e-6:
            rings.append([len(verts)])
            verts.append((0.0, y, 0.0))
        else:
            ring = []
            for j in range(segs):
                a = 2 * math.pi * j / segs
                ring.append(len(verts))
                verts.append((r * math.cos(a), y, r * math.sin(a)))
            rings.append(ring)
    faces, uvs = [], []
    for i in range(len(pts) - 1):
        a, b = rings[i], rings[i + 1]
        if len(a) == 1 and len(b) == 1:
            continue
        va, vb = v0 + vt[i] * (v1 - v0), v0 + vt[i + 1] * (v1 - v0)
        for j in range(segs):
            j2 = (j + 1) % segs
            ua = u0 + uoff + (j / segs) * urep * (u1 - u0)
            ub = u0 + uoff + ((j + 1) / segs) * urep * (u1 - u0)
            if len(a) == 1:
                faces.append((a[0], b[j], b[j2]))
                uvs.append([((ua + ub) / 2, va), (ua, vb), (ub, vb)])
            elif len(b) == 1:
                faces.append((a[j], b[0], a[j2]))
                uvs.append([(ua, va), ((ua + ub) / 2, vb), (ub, va)])
            else:
                faces.append((a[j], b[j], b[j2], a[j2]))
                uvs.append([(ua, va), (ua, vb), (ub, vb), (ub, va)])
    arr = np.array(verts, float)
    world = arr @ rot.T + c if rot is not None else arr + c
    m.add(world, faces, uvs, mat)


def tube(m, pts, radius, mat, rect=(0, 0, 1, 1), segs=8, caps=True, ulen=None, uoff=None, closed=False):
    """Sweep a circle along a polyline. Length maps to U, circumference to V."""
    pts = [np.array(p, float) for p in pts]
    n = len(pts)
    if m.split and is_wood(mat):
        chord = pts[-1] - pts[0]
        m = m.route(chord if np.linalg.norm(chord) > 1e-4 else (0, 1, 0), snap=True)
    radii = radius if isinstance(radius, (list, tuple)) else [radius] * n
    u0, v0, u1, v1 = rect
    if uoff is None:
        uoff = RNG.random()
    tangents = []
    for i in range(n):
        if closed:
            t = pts[(i + 1) % n] - pts[(i - 1) % n]
        else:
            t = pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]
        tangents.append(t / (np.linalg.norm(t) + 1e-12))
    ref = np.array((0.0, 1.0, 0.0))
    if abs(np.dot(ref, tangents[0])) > 0.9:
        ref = np.array((1.0, 0.0, 0.0))
    nrm = np.cross(tangents[0], ref)
    nrm /= np.linalg.norm(nrm)
    verts, rings, lens = [], [], [0.0]
    for i in range(n):
        if i > 0:
            lens.append(lens[-1] + float(np.linalg.norm(pts[i] - pts[i - 1])))
            nrm = nrm - tangents[i] * np.dot(nrm, tangents[i])
            nrm /= np.linalg.norm(nrm) + 1e-12
        bi = np.cross(tangents[i], nrm)
        ring = []
        for j in range(segs):
            a = 2 * math.pi * j / segs
            ring.append(len(verts))
            verts.append(pts[i] + radii[i] * (math.cos(a) * nrm + math.sin(a) * bi))
        rings.append(ring)
    if ulen is None:
        ulen = max(lens[-1], 1e-6)
    faces, uvs = [], []
    last = n if closed else n - 1
    total = lens[-1] + (float(np.linalg.norm(pts[0] - pts[-1])) if closed else 0.0)
    for i in range(last):
        a, b = rings[i], rings[(i + 1) % n]
        ua = uoff + lens[i] / ulen
        ub = uoff + (lens[i + 1] if i + 1 < n else total) / ulen
        for j in range(segs):
            j2 = (j + 1) % segs
            va, vb = v0 + (j / segs) * (v1 - v0), v0 + ((j + 1) / segs) * (v1 - v0)
            faces.append((a[j], a[j2], b[j2], b[j]))
            uvs.append([(ua, va), (ua, vb), (ub, vb), (ub, va)])
    if caps and not closed:
        mid = (v0 + v1) / 2
        faces.append(tuple(reversed(rings[0])))
        uvs.append([(uoff, mid)] * segs)
        faces.append(tuple(rings[-1]))
        uvs.append([(uoff, mid)] * segs)
    m.add(verts, faces, uvs, mat)


def grid(m, pts, uvs, mat, flip=False, colors=None):
    rows, cols = len(pts), len(pts[0])
    verts = [p for row in pts for p in row]
    faces, fuv = [], []
    for i in range(rows - 1):
        for j in range(cols - 1):
            ids = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            if flip:
                ids.reverse()
            faces.append(tuple(a * cols + b for a, b in ids))
            fuv.append([uvs[a][b] for a, b in ids])
    m.add(verts, faces, fuv, mat, colors=[c for row in colors for c in row] if colors else None)


def quad(m, pts, mat, rect=(0, 0, 1, 1), uvs=None):
    u0, v0, u1, v1 = rect
    uvs = uvs or [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    m.add(pts, [tuple(range(len(pts)))], [uvs], mat)


def arc(c, r, a0, a1, n, plane="xy"):
    out = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        ca, sa = r * math.cos(a), r * math.sin(a)
        if plane == "xy":
            out.append((c[0] + ca, c[1] + sa, c[2]))
        elif plane == "zy":
            out.append((c[0], c[1] + sa, c[2] + ca))
        else:
            out.append((c[0] + ca, c[1], c[2] + sa))
    return out


def sub(rect, a, b, c, d):
    """Sub-rectangle of a UV rect, fractions from the left and from the top."""
    u0, v0, u1, v1 = rect
    return (u0 + (u1 - u0) * a, v1 - (v1 - v0) * d, u0 + (u1 - u0) * c, v1 - (v1 - v0) * b)


def save_image(name, arr, path, data=False):
    h, w = arr.shape[:2]
    alpha = arr.shape[2] == 4
    img = bpy.data.images.new(name, w, h, alpha=alpha)
    px = np.ones((h, w, 4), np.float32)
    px[..., :arr.shape[2]] = arr
    img.pixels.foreach_set(np.flipud(px).ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def load_image(path, data=False):
    img = bpy.data.images.load(path, check_existing=True)
    if data:
        img.colorspace_settings.name = "Non-Color"
    return img


def read_pixels(path):
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return np.flipud(px.reshape(h, w, 4))


def material(name, color=(0.8, 0.8, 0.8), rough=0.6, metal=0.0, bc=None, normal=None, orm=None,
             emit=None, emit_color=None, emit_strength=0.0, alpha=None, double=False, nscale=1.0, rough_scale=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    mat.use_backface_culling = not double

    def tex(image, x, y):
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = image
        node.location = (x, y)
        return node

    if bc is not None:
        node = tex(bc, -700, 300)
        nt.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha == "texture":
            nt.links.new(node.outputs["Alpha"], bsdf.inputs["Alpha"])
    if orm is not None:
        node = tex(orm, -900, 0)
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        sep.location = (-500, 0)
        nt.links.new(node.outputs["Color"], sep.inputs["Color"])
        if rough_scale < 1.0:
            mul = nt.nodes.new("ShaderNodeMath")
            mul.operation = "MULTIPLY"
            mul.location = (-300, 0)
            mul.inputs[1].default_value = rough_scale
            nt.links.new(sep.outputs["Green"], mul.inputs[0])
            nt.links.new(mul.outputs[0], bsdf.inputs["Roughness"])
        else:
            nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    if normal is not None:
        node = tex(normal, -900, -300)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.location = (-500, -300)
        nm.inputs["Strength"].default_value = nscale
        nt.links.new(node.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    if emit is not None:
        node = tex(emit, -700, -600)
        nt.links.new(node.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    elif emit_color is not None:
        bsdf.inputs["Emission Color"].default_value = (*emit_color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    if alpha is not None:
        mat.surface_render_method = "BLENDED"
        if alpha != "texture":
            bsdf.inputs["Alpha"].default_value = alpha
    return mat


def empty(collection, name, pos, yaw_angle=0.0, size=0.1, props=None):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_size = size
    ob.location = to_bl(pos)
    ob.rotation_euler = (0.0, 0.0, yaw_angle)
    for key, value in (props or {}).items():
        ob[key] = value
    collection.objects.link(ob)
    return ob


_COL_MESH = {}


def collider(collection, name, lo, hi):
    if "m" not in _COL_MESH:
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        me = bpy.data.meshes.new("col_unit")
        bm.to_mesh(me)
        bm.free()
        _COL_MESH["m"] = me
    ob = bpy.data.objects.new(name, _COL_MESH["m"])
    c = [(a + b) / 2 for a, b in zip(lo, hi)]
    s = [abs(b - a) for a, b in zip(lo, hi)]
    ob.location = to_bl(c)
    ob.scale = (s[0], s[2], s[1])
    ob.display_type = "WIRE"
    collection.objects.link(ob)
    return ob


def hemisphere(n):
    out = []
    for i in range(n):
        u, v = (i + 0.5) / n, (i * 0.61803398875) % 1.0
        r, a = math.sqrt(u), 2 * math.pi * v
        out.append((r * math.cos(a), r * math.sin(a), math.sqrt(1.0 - u)))
    return np.array(out)


def bake_ao(parts, reach=0.36, rays=14, strength=0.82, floor=0.2, flip=()):
    """Per-corner ambient occlusion in the colour attribute, which glTF multiplies into base colour.
    Rays leave each face corner into the face's hemisphere; the ground plane counts as an occluder."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    verts, polys = [(-30.0, 0.0, -30.0), (30.0, 0.0, -30.0), (30.0, 0.0, 30.0), (-30.0, 0.0, 30.0)], [(0, 1, 2, 3)]
    for m in parts:
        base = len(verts)
        verts.extend(m.v)
        polys.extend(tuple(base + i for i in f) for f in m.f)
    tree = BVHTree.FromPolygons(verts, polys, all_triangles=False, epsilon=0.0)
    dome = hemisphere(rays)
    rng = random.Random(5)
    total = 0
    for m in parts:
        sign = -1.0 if m.name in flip else 1.0
        pos = np.array(m.v, float)
        ao, shared = [], {}
        for f in m.f:
            p = pos[list(f)]
            centre = p.mean(0)
            n = np.zeros(3)
            for i in range(len(f)):
                a, b = p[i], p[(i + 1) % len(f)]
                n += np.array(((a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])))
            ln = np.linalg.norm(n)
            if ln < 1e-12:
                ao.extend([1.0] * len(f))
                continue
            for j, index in enumerate(f):
                shared.setdefault(index, []).append((len(ao) + j, n / ln, ln))
            n = n / ln * sign
            turn = rng.uniform(0, 2 * math.pi)
            basis = frame(n, (0.31, 0.89, 0.33)) @ pitch(turn)
            dirs = dome @ np.array([basis[:, 1], basis[:, 2], basis[:, 0]])
            for q in p:
                o = Vector(q + (centre - q) * 0.1 + n * 0.003)
                occ = 0.0
                for d in dirs:
                    hit = tree.ray_cast(o, Vector(d), reach)
                    if hit[0] is not None:
                        occ += (1.0 - hit[3] / reach) ** 1.5
                ao.append(max(floor, 1.0 - strength * min(1.0, 1.6 * occ / rays)))
            total += len(f)
        for corners in shared.values():
            left = corners
            while left:
                seed = left[0][1]
                group = [c for c in left if float(np.dot(c[1], seed)) > 0.62]
                left = [c for c in left if float(np.dot(c[1], seed)) <= 0.62]
                weight = sum(c[2] for c in group)
                value = sum(ao[c[0]] * c[2] for c in group) / weight
                for c in group:
                    ao[c[0]] = value
        m.ao = [round(a * 32.0) / 32.0 for a in ao]
    return total
