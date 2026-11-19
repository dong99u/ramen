"""Turns the raw Tripo downloads under src/tripo/ into clean, scaled, low-poly
food meshes. Each asset is built once and shared between the dishes that use it."""
import glob
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix

from . import tex

MM = 0.001
SRC = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "tripo")
_cache = {}


def _import(name):
    paths = sorted(glob.glob(os.path.join(SRC, name, "tripo-out", "*", "model.glb")))
    if not paths:
        raise RuntimeError(f"Tripo download for '{name}' is missing under {SRC}/{name}")
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=paths[0])
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH"]
    obj = meshes[0]
    world = obj.matrix_world.copy()
    obj.parent = None
    obj.matrix_world = Matrix.Identity(4)
    obj.data.transform(world)
    for other in new:
        if other is not obj:
            bpy.data.objects.remove(other)
    _weld(obj.data)
    return obj


def _weld(mesh):
    """Tripo splits vertices along every UV seam, which shades as facets. Welding
    them keeps the UVs (they live on face corners) and lets the surface smooth."""
    co = _coords(mesh)
    span = float((co.max(axis=0) - co.min(axis=0)).max())
    bm = bmesh.new()
    bm.from_mesh(mesh)
    before = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=span * 2e-5)
    after = len(bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    print(f"RAMEN weld {mesh.name}: {before} -> {after} vertices")


def _coords(mesh):
    a = np.empty(len(mesh.vertices) * 3, dtype=np.float64)
    mesh.vertices.foreach_get("co", a)
    return a.reshape(-1, 3)


def _set_coords(mesh, co):
    mesh.vertices.foreach_set("co", np.asarray(co, dtype=np.float64).ravel())
    mesh.update()


def _tris(mesh):
    return sum(len(p.vertices) - 2 for p in mesh.polygons)


def _decimate(obj, target):
    count = _tris(obj.data)
    if count <= target:
        return
    mod = obj.modifiers.new("decimate", "DECIMATE")
    mod.ratio = target / count
    mod.use_collapse_triangulate = True
    graph = bpy.context.evaluated_depsgraph_get()
    baked = bpy.data.meshes.new_from_object(obj.evaluated_get(graph), preserve_all_data_layers=True, depsgraph=graph)
    obj.modifiers.clear()
    old = obj.data
    obj.data = baked
    bpy.data.meshes.remove(old)


def _images(mat):
    bsdf = next(n for n in mat.node_tree.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled")
    base = bsdf.inputs["Base Color"].links[0].from_node.image
    normal = None
    if bsdf.inputs["Normal"].links:
        node = bsdf.inputs["Normal"].links[0].from_node
        if node.inputs["Color"].links:
            normal = node.inputs["Color"].links[0].from_node.image
    return base, normal


def _pixels(image):
    w, h = image.size
    a = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[..., :3]


def _down(a, size):
    f = a.shape[0] // size
    if f <= 1:
        return a
    h, w, c = a.shape
    return a.reshape(h // f, f, w // f, f, c).mean(axis=(1, 3))


def _grade(rgb, sat=1.0, gain=1.0, gamma=1.0, tint=(1.0, 1.0, 1.0), custom=None):
    lum = (rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32))[..., None]
    out = lum + (rgb - lum) * sat
    out = np.clip(out * gain * np.array(tint, dtype=np.float32), 0, 1) ** gamma
    if custom:
        out = custom(out)
    return np.clip(out, 0, 1)


def _material(name, source, size, rough, grade, normal_size=512, normal_strength=1.0):
    base, normal = _images(source)
    rgb = _grade(_down(_pixels(base), size), **grade)
    image = tex.save(f"food_{name}", rgb)
    nimg = None
    if normal is not None and normal_size:
        nimg = tex.save(f"food_{name}_n", _down(_pixels(normal), normal_size), data=True)
    mat = tex.material(f"M_food_{name}", image=image, rough=rough, normal=nimg, normal_strength=normal_strength)
    mat.use_backface_culling = True
    return mat


def _finish(obj, name, material, target, rest_z):
    """Decimates, smooths, moves the origin to the bounding box centre and
    records where the resting plane is relative to that origin."""
    _decimate(obj, target)
    mesh = obj.data
    co = _coords(mesh)
    co[:, 2] -= rest_z
    pivot = (co.min(axis=0) + co.max(axis=0)) / 2
    _set_coords(mesh, co - pivot)
    mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), dtype=bool))
    for attr in list(mesh.attributes):
        if attr.name in ("sharp_face", "sharp_edge", "custom_normal"):
            mesh.attributes.remove(attr)
    old = [m for m in mesh.materials]
    mesh.materials.clear()
    mesh.materials.append(material)
    mesh.name = f"food_{name}"
    mesh.update()
    bpy.data.objects.remove(obj)
    for m in old:
        if m and m.users == 0:
            bpy.data.materials.remove(m)
    return mesh, np.array([0.0, 0.0, pivot[2]])


def _scale_to(mesh, length_mm, axes=(0, 1)):
    co = _coords(mesh)
    extent = max(co[:, a].max() - co[:, a].min() for a in axes)
    co *= length_mm * MM / extent
    _set_coords(mesh, co)
    return co


def _chashu():
    obj = _import("chashu")
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    xmax = max(v.co.x for v in bm.verts)
    cut = xmax - 0.105
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    res = bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=(cut, 0, 0), plane_no=(1, 0, 0), clear_inner=True)
    edges = [g for g in res["geom_cut"] if isinstance(g, bmesh.types.BMEdge)]
    fill = bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=edges)
    new_faces = {g for g in fill["geom"] if isinstance(g, bmesh.types.BMFace)}
    uv = bm.loops.layers.uv.active
    for face in new_faces:
        for loop in face.loops:
            for other in loop.vert.link_loops:
                if other.face not in new_faces:
                    loop[uv].uv = other[uv].uv
                    break
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    co = _coords(mesh)
    if co[:, 0].min() < cut - 1e-3:
        raise RuntimeError("chashu slice kept the wrong side of the cut")
    _set_coords(mesh, np.stack([co[:, 1], co[:, 2], co[:, 0] - cut], axis=1))
    co = _scale_to(mesh, 76.0)
    centre = (co[:, :2].min(axis=0) + co[:, :2].max(axis=0)) / 2
    r = np.hypot(co[:, 0] - centre[0], co[:, 1] - centre[1]) / (38 * MM)
    co[:, 2] *= 0.72
    co[:, 2] -= 0.0026 * r * r
    co[:, 2] += 0.0012 * np.sin((co[:, 0] - centre[0]) / (38 * MM) * 2.2)
    _set_coords(mesh, co)
    mat = _material("chashu", mesh.materials[0], 1024, 0.4, dict(sat=1.0, gain=0.92, gamma=1.12, custom=_braise),
                    normal_strength=0.8)
    return _finish(obj, "chashu", mat, 1900, rest_z=float(co[:, 2].min()))


def _braise(rgb):
    """Soy-braised pork: the fat goes from chalk white to a warm cream, the lean
    keeps its pink-brown, and the seared rind stays a caramel brown instead of
    sinking to black."""
    lum = (rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32))[..., None]
    warm = rgb * 0.62 + lum * np.array([1.12, 0.9, 0.68], dtype=np.float32) * 0.38
    fat = np.clip((lum - 0.62) / 0.25, 0, 1)
    warm = warm * (1 - fat) + np.minimum(warm, np.array([0.9, 0.8, 0.64], dtype=np.float32)) * fat
    dark = np.clip((0.3 - lum) / 0.3, 0, 1)
    return warm + dark * np.array([0.12, 0.055, 0.02], dtype=np.float32)


def _egg_grade(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(axis=-1)
    mn = rgb.min(axis=-1)
    sat = (mx - mn) / np.maximum(mx, 1e-4)
    yolk = np.clip((sat - 0.34) / 0.22, 0, 1) * np.clip((r - b - 0.2) / 0.2, 0, 1)
    deep = np.stack([r * 0.97, g * 0.9 + 0.02, b * 0.3], axis=-1)
    out = rgb * (1 - yolk[..., None]) + deep * yolk[..., None]
    white = np.clip((0.2 - sat) / 0.12, 0, 1) * np.clip((mx - 0.55) / 0.2, 0, 1)
    warm = np.stack([np.minimum(r * 1.05 + 0.03, 1), np.minimum(g * 1.04 + 0.02, 1), b * 1.0], axis=-1)
    return out * (1 - white[..., None]) + warm * white[..., None]


def _ajitama():
    obj = _import("ajitama")
    mesh = obj.data
    co = _scale_to(mesh, 49.0)
    mat = _material("ajitama", mesh.materials[0], 1024, 0.22, dict(sat=1.0, gain=1.0, custom=_egg_grade), normal_strength=0.8)
    return _finish(obj, "ajitama", mat, 3000, rest_z=float(co[:, 2].min()))


def _pork():
    obj = _import("pork")
    mesh = obj.data
    co = _scale_to(mesh, 66.0)
    co[:, 2] *= 0.6
    _set_coords(mesh, co)
    mat = _material("pork", mesh.materials[0], 1024, 0.34, dict(sat=1.0, gain=0.96, gamma=1.05, tint=(1.0, 0.95, 0.88)))
    return _finish(obj, "pork", mat, 2000, rest_z=float(co[:, 2].min()))


def _blanch(rgb):
    """Blanched bok choy: the stems go pale jade and nearly white, the leaves a deep wet green."""
    lum = (rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32))[..., None]
    stem = np.clip((lum - 0.2) / 0.3, 0, 1)
    stem = stem * stem * (3 - 2 * stem)
    pale = np.array([0.86, 0.95, 0.7], dtype=np.float32) * np.clip(0.5 + 0.5 * lum, 0, 1.0)
    leaf = rgb * np.array([0.5, 0.9, 0.36], dtype=np.float32)
    return leaf * (1 - stem) + (rgb * 0.3 + pale * 0.7) * stem


def _bokchoy():
    obj = _import("bokchoy")
    mesh = obj.data
    co = _coords(mesh)
    co -= co.mean(axis=0)
    vals, vecs = np.linalg.eigh(np.cov(co.T))
    order = np.argsort(vals)[::-1]
    long_axis, mid_axis, thin_axis = (vecs[:, i] for i in order)
    if np.dot(np.cross(mid_axis, long_axis), thin_axis) < 0:
        thin_axis = -thin_axis
    co = np.stack([co @ mid_axis, co @ long_axis, co @ thin_axis], axis=1)
    reach = co[:, 1].max() - co[:, 1].min()
    tip = np.abs(co[co[:, 1] > co[:, 1].max() - 0.3 * reach, 0]).mean()
    root = np.abs(co[co[:, 1] < co[:, 1].min() + 0.3 * reach, 0]).mean()
    if root > tip:
        co[:, 0] *= -1
        co[:, 1] *= -1
    _set_coords(mesh, co)
    co = _scale_to(mesh, 62.0)
    co[:, 2] *= 0.62
    _set_coords(mesh, co)
    mat = _material("bokchoy", mesh.materials[0], 1024, 0.26, dict(sat=1.15, gain=1.0, gamma=1.0, custom=_blanch),
                    normal_strength=0.7)
    return _finish(obj, "bokchoy", mat, 2400, rest_z=float(co[:, 2].min()))


def _ferment(rgb):
    """Kimchi: chilli paste the orange red of gochugaru instead of a ketchup red, and ribs that stay pale under it."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    red = np.clip((r - g - 0.15) / 0.3, 0, 1)
    out = np.stack([r * 0.96, g + 0.06 * red, b * 0.78], axis=-1)
    pale = np.clip((np.minimum(g, b) - 0.5) / 0.3, 0, 1)[..., None]
    return out * (1 - 0.35 * pale) + rgb * np.array([1.0, 0.98, 0.86], dtype=np.float32) * 0.35 * pale


def _kimchi():
    obj = _import("kimchi")
    mesh = obj.data
    co = _scale_to(mesh, 76.0)
    co[:, 2] *= 0.74
    _set_coords(mesh, co)
    mat = _material("kimchi", mesh.materials[0], 1024, 0.36, dict(sat=1.12, gain=0.9, gamma=1.12, custom=_ferment),
                    normal_strength=1.6)
    tall = float(co[:, 2].max() - co[:, 2].min())
    return _finish(obj, "kimchi", mat, 5200, rest_z=float(co[:, 2].min()) + 0.14 * tall)


def _fry(rgb):
    """Dry-fried mince: a lighter, browner crumb than the dark glazed one Tripo returns."""
    lum = (rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32))[..., None]
    crumb = lum * np.array([1.5, 1.02, 0.6], dtype=np.float32)
    return rgb * 0.45 + crumb * 0.55


def _mince():
    obj = _import("mince")
    mesh = obj.data
    co = _scale_to(mesh, 98.0)
    co[:, 2] *= 0.8
    _set_coords(mesh, co)
    mat = _material("mince", mesh.materials[0], 1024, 0.56, dict(sat=0.85, gain=1.5, gamma=0.86, custom=_fry),
                    normal_strength=1.0)
    tall = float(co[:, 2].max() - co[:, 2].min())
    return _finish(obj, "mince", mat, 5200, rest_z=float(co[:, 2].min()) + 0.1 * tall)


MAKERS = {
    "kimchi": _kimchi,
    "mince": _mince,
    "chashu": _chashu,
    "ajitama": _ajitama,
    "pork": _pork,
    "bokchoy": _bokchoy,
}


def asset(name):
    """Returns (mesh, pivot). pivot is the vector from the resting-plane origin
    to the mesh origin (bounding box centre)."""
    if name not in _cache:
        _cache[name] = MAKERS[name]()
    return _cache[name]
