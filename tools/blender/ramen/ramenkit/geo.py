import math

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

MM = 0.001


def rot(rx=0.0, ry=0.0, rz=0.0):
    e = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ")
    return np.array(e.to_matrix())


def normalize(v):
    v = np.asarray(v, dtype=np.float64)
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.maximum(n, 1e-12)


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, dtype=np.float64) - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


class Builder:
    """Accumulates vertices, faces and per-corner UVs, then makes one mesh object."""

    def __init__(self):
        self.verts = []
        self.faces = []
        self.uvs = []
        self.mats = []
        self.count = 0

    def add(self, verts, faces, uvs=None, loop_uvs=None, mat=0, matrix=None, offset=None):
        verts = np.asarray(verts, dtype=np.float64).reshape(-1, 3)
        if matrix is not None:
            verts = verts @ np.asarray(matrix).T
        if offset is not None:
            verts = verts + np.asarray(offset, dtype=np.float64)
        base = self.count
        self.verts.append(verts)
        self.count += len(verts)
        if uvs is not None:
            uvs = np.asarray(uvs, dtype=np.float64)
        for k, face in enumerate(faces):
            self.faces.append(tuple(int(i) + base for i in face))
            if loop_uvs is not None:
                self.uvs.append([tuple(c) for c in loop_uvs[k]])
            elif uvs is not None:
                self.uvs.append([tuple(uvs[int(i)]) for i in face])
            else:
                self.uvs.append([(0.5, 0.5)] * len(face))
            self.mats.append(mat)
        return self

    def merge(self, other, matrix=None, offset=None, mat_shift=0):
        base = self.count
        for verts in other.verts:
            v = verts
            if matrix is not None:
                v = v @ np.asarray(matrix).T
            if offset is not None:
                v = v + np.asarray(offset, dtype=np.float64)
            self.verts.append(v)
        self.count += other.count
        for face, uv, mat in zip(other.faces, other.uvs, other.mats):
            self.faces.append(tuple(i + base for i in face))
            self.uvs.append(uv)
            self.mats.append(mat + mat_shift)
        return self

    def all_verts(self):
        return np.concatenate(self.verts) if self.verts else np.zeros((0, 3))

    def triangles(self):
        return sum(len(f) - 2 for f in self.faces)

    def recenter(self, pivot=None):
        v = self.all_verts()
        if pivot is None:
            pivot = (v.min(axis=0) + v.max(axis=0)) * 0.5
        pivot = np.asarray(pivot, dtype=np.float64)
        self.verts = [v - pivot]
        return pivot

    def build(self, name, materials, sharp_angle=None, collection=None, weld=None, recalc=False):
        mesh = self.mesh(name, materials, sharp_angle, weld, recalc)
        obj = bpy.data.objects.new(name, mesh)
        (collection or bpy.context.scene.collection).objects.link(obj)
        return obj

    def mesh(self, name, materials, sharp_angle=None, weld=None, recalc=False):
        mesh = bpy.data.meshes.new(name)
        verts = self.all_verts()
        mesh.from_pydata(verts.tolist(), [], self.faces)
        if len(mesh.polygons) != len(self.faces):
            raise RuntimeError(f"{name}: polygon count changed while building")
        layer = mesh.uv_layers.new(name="UVMap")
        flat = np.array([c for face in self.uvs for uv in face for c in uv], dtype=np.float32)
        layer.data.foreach_set("uv", flat)
        mesh.polygons.foreach_set("material_index", np.array(self.mats, dtype=np.int32))
        mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), dtype=bool))
        for material in materials:
            mesh.materials.append(material)
        mesh.update()
        if weld is not None or recalc:
            bm = bmesh.new()
            bm.from_mesh(mesh)
            if weld is not None:
                bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld)
            if recalc:
                bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
            bm.to_mesh(mesh)
            bm.free()
            mesh.update()
        if sharp_angle is not None:
            mesh.set_sharp_from_angle(angle=math.radians(sharp_angle))
        return mesh


def grid_quads(nu, nv, wrap_u=False, wrap_v=False, flip=False):
    """Quads for vertices laid out as index = i * nv + j."""
    faces = []
    iu = nu if wrap_u else nu - 1
    iv = nv if wrap_v else nv - 1
    for i in range(iu):
        i2 = (i + 1) % nu
        for j in range(iv):
            j2 = (j + 1) % nv
            quad = (i * nv + j, i2 * nv + j, i2 * nv + j2, i * nv + j2)
            faces.append(quad[::-1] if flip else quad)
    return faces


def lathe(profile, segments, v_coords, u_repeat=1.0):
    """Revolve an (r, z) profile around Z. Welded mesh with per-corner UVs so the
    seam has no shading break. Profile points with r == 0 become single poles."""
    profile = np.asarray(profile, dtype=np.float64)
    n = len(profile)
    ang = np.linspace(0, 2 * math.pi, segments, endpoint=False)
    verts = []
    index = []
    for k, (r, z) in enumerate(profile):
        if r < 1e-9:
            index.append([len(verts)] * segments)
            verts.append((0.0, 0.0, z))
        else:
            start = len(verts)
            index.append(list(range(start, start + segments)))
            for a in ang:
                verts.append((r * math.cos(a), r * math.sin(a), z))
    faces = []
    loops = []
    for k in range(n - 1):
        a_pole = profile[k][0] < 1e-9
        b_pole = profile[k + 1][0] < 1e-9
        for s in range(segments):
            s2 = (s + 1) % segments
            u0 = s / segments * u_repeat
            u1 = (s + 1) / segments * u_repeat
            v0 = v_coords[k]
            v1 = v_coords[k + 1]
            if a_pole and b_pole:
                continue
            if a_pole:
                faces.append((index[k][s], index[k + 1][s2], index[k + 1][s]))
                loops.append([((u0 + u1) / 2, v0), (u1, v1), (u0, v1)])
            elif b_pole:
                faces.append((index[k][s], index[k][s2], index[k + 1][s]))
                loops.append([(u0, v0), (u1, v0), ((u0 + u1) / 2, v1)])
            else:
                faces.append((index[k][s], index[k][s2], index[k + 1][s2], index[k + 1][s]))
                loops.append([(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
    return np.array(verts), faces, loops


def frames(points, up=(0.0, 0.0, 1.0)):
    p = np.asarray(points, dtype=np.float64)
    t = np.gradient(p, axis=0)
    t = normalize(t)
    n = np.zeros_like(p)
    upv = np.asarray(up, dtype=np.float64)
    first = upv - np.dot(upv, t[0]) * t[0]
    if np.linalg.norm(first) < 1e-6:
        first = np.array([1.0, 0.0, 0.0]) - t[0][0] * t[0]
    n[0] = normalize(first)
    for i in range(1, len(p)):
        v = n[i - 1] - np.dot(n[i - 1], t[i]) * t[i]
        if np.linalg.norm(v) < 1e-9:
            v = n[i - 1]
        n[i] = normalize(v)
    b = np.cross(t, n)
    return t, n, b


def tube(points, radius, sides=6, wide=1.0, tall=1.0, caps=True, up=(0.0, 0.0, 1.0)):
    """Sweep an ellipse along a polyline. Returns verts, faces and (ring, side) ids
    so the caller can make UVs."""
    p = np.asarray(points, dtype=np.float64)
    n = len(p)
    radius = np.broadcast_to(np.asarray(radius, dtype=np.float64), (n,))
    _, nrm, bin_ = frames(p, up)
    ang = np.linspace(0, 2 * math.pi, sides, endpoint=False) + math.pi / sides
    ca = np.cos(ang)[None, :, None]
    sa = np.sin(ang)[None, :, None]
    ring = p[:, None, :] + radius[:, None, None] * (ca * bin_[:, None, :] * wide + sa * nrm[:, None, :] * tall)
    verts = ring.reshape(-1, 3)
    faces = []
    for i in range(n - 1):
        for s in range(sides):
            s2 = (s + 1) % sides
            faces.append((i * sides + s, (i + 1) * sides + s, (i + 1) * sides + s2, i * sides + s2))
    if caps:
        faces.append(tuple(range(sides)))
        faces.append(tuple((n - 1) * sides + s for s in range(sides - 1, -1, -1)))
    ring_id = np.repeat(np.arange(n), sides)
    side_id = np.tile(np.arange(sides), n)
    return verts, faces, ring_id, side_id


def smooth_path(points, samples, closed=False):
    """Catmull-Rom resample of control points to a fixed number of samples."""
    p = np.asarray(points, dtype=np.float64)
    if closed:
        p = np.concatenate([p[-1:], p, p[:2]])
    else:
        p = np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
    segs = len(p) - 3
    out = []
    ts = np.linspace(0, segs, samples, endpoint=not closed)
    for t in ts:
        i = min(int(t), segs - 1)
        f = t - i
        p0, p1, p2, p3 = p[i], p[i + 1], p[i + 2], p[i + 3]
        out.append(
            0.5
            * (
                2 * p1
                + (-p0 + p2) * f
                + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f
                + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f
            )
        )
    return np.array(out)


def resample(points, step):
    p = np.asarray(points, dtype=np.float64)
    d = np.linalg.norm(np.diff(p, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(d)])
    count = max(2, int(round(s[-1] / step)) + 1)
    target = np.linspace(0, s[-1], count)
    return np.stack([np.interp(target, s, p[:, k]) for k in range(p.shape[1])], axis=1)


def rounded_box(size, bevel, steps=3, grid=4):
    """A box with rounded edges built from a subdivided cube pushed onto a
    rounded-box surface. Returns verts, quads and a planar-per-face UV set."""
    half = np.array([s * 0.5 for s in size], dtype=np.float64)
    inner = np.maximum(half - bevel, 1e-9)
    if np.isscalar(grid):
        grid = (grid, grid, grid)
    lines = []
    for axis in range(3):
        edge = [inner[axis] + bevel * k / steps for k in range(1, steps + 1)]
        mid = np.linspace(-inner[axis], inner[axis], grid[axis] + 1)
        lines.append(np.array([-e for e in edge[::-1]] + list(mid) + edge))
    verts = []
    faces = []
    uvs = []

    def push(q):
        c = np.clip(q, -inner, inner)
        d = q - c
        ln = np.linalg.norm(d)
        if ln < 1e-12:
            return q
        return c + d / ln * bevel

    axes = [
        ((0, 1, 2), 1), ((0, 1, 2), -1),
        ((1, 2, 0), 1), ((1, 2, 0), -1),
        ((2, 0, 1), 1), ((2, 0, 1), -1),
    ]
    for (a, b, c), sign in axes:
        la, lb = lines[a], lines[b]
        na, nb = len(la), len(lb)
        base = len(verts)
        for i in range(na):
            for j in range(nb):
                q = np.zeros(3)
                q[a] = la[i]
                q[b] = lb[j]
                q[c] = sign * half[c]
                verts.append(push(q))
                uvs.append(((la[i] + half[a]) / (2 * half[a]), (lb[j] + half[b]) / (2 * half[b])))
        for i in range(na - 1):
            for j in range(nb - 1):
                quad = (
                    base + i * nb + j,
                    base + (i + 1) * nb + j,
                    base + (i + 1) * nb + j + 1,
                    base + i * nb + j + 1,
                )
                faces.append(quad if sign > 0 else quad[::-1])
    return np.array(verts), faces, np.array(uvs)


def uv_sphere(rings=6, segments=8, radius=1.0):
    verts = []
    uvs = []
    for i in range(rings + 1):
        phi = math.pi * i / rings
        for j in range(segments + 1):
            th = 2 * math.pi * j / segments
            verts.append((radius * math.sin(phi) * math.cos(th), radius * math.sin(phi) * math.sin(th), radius * math.cos(phi)))
            uvs.append((j / segments, 1 - i / rings))
    faces = []
    for i in range(rings):
        for j in range(segments):
            a = i * (segments + 1) + j
            b = a + 1
            c = a + segments + 1
            d = c + 1
            if i == 0:
                faces.append((a, c, d))
            elif i == rings - 1:
                faces.append((a, c, b))
            else:
                faces.append((a, c, d, b))
    return np.array(verts), faces, np.array(uvs)


def set_parent(child, parent):
    child.parent = parent
    child.matrix_parent_inverse = Matrix.Identity(4)


def place(obj, loc, rot_deg=(0, 0, 0), scale=1.0):
    obj.location = Vector(loc)
    obj.rotation_euler = Euler([math.radians(a) for a in rot_deg], "XYZ")
    if np.isscalar(scale):
        obj.scale = (scale, scale, scale)
    else:
        obj.scale = scale
    return obj
