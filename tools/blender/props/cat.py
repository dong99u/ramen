"""The alley cat: the tabby-and-white cat of the lost-cat flyer on the alley wall, sitting.

The body is a Tripo sculpt (src/cat, see src/sources.json). The sculpt came with its head turned,
a second tail and one eye half drawn, and nothing in it could move, so this file straightens the
head, cuts both tails off and lays one new tail where the real one lay (painted from it), copies
the good eye onto the other, adds eyelids and skins it all to a small skeleton.

Every bone rests with the model's own axes (+Y up, +Z out of the face, +X the cat's left), so the
game can turn `Head` about its local Y and nod it about X without knowing anything else. The eyes
close with the morph `blink` on the mesh `cat_lids`."""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

import kit
from kit import smooth

FPS = 30
TEX = 1024
STRIP = 128          # rows at the bottom of the texture for what this file adds: the tail and the eyelids
SRC = os.path.join(kit.HERE, "src", "cat", "tripo-out", "props-cat-b5412d0b", "model.glb")

# Everything below is measured on the sculpt stood 0.40 m tall; SCALE then makes it a small cat.
SCULPT_HEIGHT = 0.40
SCALE = 0.9
SHIFT_X = 0.019
INSIDE = np.array([0.0, 0.10, 0.03])
# The sculpt looks 24 degrees to its right; the rest pose looks straight ahead.
HEAD_YAW = math.radians(24)
NECK_PIVOT = (-0.011, 0.275, 0.14)
# The fat second tail leaves the rump beyond this plane (a point on it, its normal).
LUMP_PLANE = ((-0.0004, 0.0, -0.0706), (0.62, 0.0, -0.78))
# The middle of the sculpt's own tail, from its root behind the right haunch to its tip by the paw.
OLD_TAIL = [(-0.052, 0.021, -0.050), (-0.085, 0.021, -0.045), (-0.116, 0.021, -0.016), (-0.133, 0.021, 0.040),
            (-0.138, 0.021, 0.075), (-0.133, 0.021, 0.1055), (-0.1165, 0.021, 0.130), (-0.088, 0.021, 0.1454),
            (-0.069, 0.019, 0.156)]
OLD_TAIL_R = 0.020
# The new tail starts at the middle of the rump, where a tail grows, and then follows the old one.
TAIL_PATH = [(0.034, 0.034, -0.012), (0.006, 0.027, -0.044), (-0.024, 0.023, -0.066)] + OLD_TAIL
TAIL_R = 0.0215
TAIL_JOINTS = (0.22, 0.46, 0.65, 0.83)
TAIL_BONES = ["Tail.%d" % (i + 1) for i in range(len(TAIL_JOINTS))]
EYE = (0.030, 0.311)
EYE_HALF = (0.0142, 0.0118)
LID_REST = 0.12      # how much of the eye the upper lid covers while the eye is open

BONES = [
    ("Hips", (0.0, 0.07, 0.0), None),
    ("Spine", (0.0, 0.13, 0.03), "Hips"),
    ("Chest", (0.0, 0.19, 0.07), "Spine"),
    ("Neck", (0.0, 0.245, 0.12), "Chest"),
    ("Head", (0.0, 0.28, 0.14), "Neck"),
    ("Ear.L", (0.045, 0.35, 0.155), "Head"),
    ("Ear.R", (-0.045, 0.35, 0.155), "Head"),
]


# ---------------------------------------------------------------- the sculpt

def load_source():
    """The sculpt as arrays in game axes: points, triangles, corner UVs and its colour texture
    (rows from the bottom, sRGB). Tripo's file imports facing Blender's +X."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=SRC)
    made = set(bpy.data.objects) - before
    obj = next(o for o in made if o.type == "MESH")
    nodes = [next(n for n in obj.data.materials[0].node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"]]
    image = None
    while nodes and image is None:
        socket = nodes.pop()
        for link in socket.links:
            if link.from_node.type == "TEX_IMAGE":
                image = link.from_node.image
            else:
                nodes.extend(link.from_node.inputs)
    w, h = image.size
    pixels = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(h, w, 4)[..., :3].astype(np.float64)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.transform(obj.matrix_world)
    # The file splits every vertex along its UV seams; welded, the surface is one skin again.
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    uv = bm.loops.layers.uv.active
    pts = np.array([v.co[:] for v in bm.verts])
    pts = np.stack([pts[:, 1], pts[:, 2], pts[:, 0]], 1)
    tris = np.array([[loop.vert.index for loop in f.loops] for f in bm.faces])
    uvs = np.array([[loop[uv].uv[:] for loop in f.loops] for f in bm.faces])
    bm.free()
    for o in made:
        bpy.data.objects.remove(o)
    pts[:, 1] -= pts[:, 1].min()
    pts *= SCULPT_HEIGHT / pts[:, 1].max()
    return pts, tris, uvs, pixels


def compact(pts, tris, uvs, keep):
    tris, uvs = tris[keep], uvs[keep]
    used = np.zeros(len(pts), bool)
    used[tris] = True
    return pts[used], (np.cumsum(used) - 1)[tris], uvs, used


def largest(pts, tris, uvs):
    """Drops the loose bits: the sculpt's whiskers are stray shards floating off the face."""
    parent = np.arange(len(pts))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for a, b, c in tris:
        root = find(a)
        parent[find(b)] = root
        parent[find(c)] = root
    comp = np.array([find(i) for i in range(len(pts))])
    ids, counts = np.unique(comp, return_counts=True)
    return compact(pts, tris, uvs, comp[tris[:, 0]] == ids[counts.argmax()])[:3]


def open_edges(tris):
    """Directed edges with no triangle on their other side: {(a, b): triangle index}."""
    edges = {}
    for i, (a, b, c) in enumerate(tris):
        for e in ((a, b), (b, c), (c, a)):
            edges[e] = i
    return {e: i for e, i in edges.items() if (e[1], e[0]) not in edges}


def cut(pts, tris, uvs, doomed, sink=0.02):
    """Removes the triangles that touch `doomed` vertices and closes each hole with a fan, set a
    little into the body, whose triangles take the colour of the rim they hang from."""
    was_open = set(open_edges(tris))
    pts, tris, uvs, used = compact(pts, tris, uvs, ~doomed[tris].any(1))
    remap = np.cumsum(used) - 1
    was_open = {(remap[a], remap[b]) for a, b in was_open if used[a] and used[b]}
    rim = {e: i for e, i in open_edges(tris).items() if e not in was_open}
    after = {a: b for a, b in rim}
    new_pts, new_tris, new_uvs = [pts], [tris], [uvs]
    seen = set()
    for start in list(after):
        loop, a = [], start
        while a not in seen and a in after:
            seen.add(a)
            loop.append(a)
            a = after[a]
        if len(loop) < 3:
            continue
        centre = pts[loop].mean(0)
        inward = INSIDE - centre
        centre = centre + inward / np.linalg.norm(inward) * sink
        index = sum(len(p) for p in new_pts)
        new_pts.append(centre[None])
        for a in loop:
            b = after[a]
            tri = rim[(a, b)]
            colour = uvs[tri][list(tris[tri]).index(a)]
            new_tris.append(np.array([[b, a, index]]))
            new_uvs.append(np.array([[colour, colour, colour]]))
    return np.concatenate(new_pts), np.concatenate(new_tris), np.concatenate(new_uvs)


def flood(count, tris, seeds, allowed):
    """Vertices reachable from `seeds` over triangle edges without leaving `allowed`."""
    near = [[] for _ in range(count)]
    for a, b, c in tris:
        near[a] += [b, c]
        near[b] += [a, c]
        near[c] += [a, b]
    out = np.zeros(count, bool)
    stack = [int(s) for s in seeds if allowed[s]]
    out[stack] = True
    while stack:
        for b in near[stack.pop()]:
            if allowed[b] and not out[b]:
                out[b] = True
                stack.append(b)
    return out


def to_polyline(path, pts):
    """Distance from each point to a polyline."""
    path = np.asarray(path, float)
    best = np.full(len(pts), np.inf)
    for a, b in zip(path, path[1:]):
        u = np.clip(((pts - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
        best = np.minimum(best, np.linalg.norm(pts - (a + u[:, None] * (b - a)), axis=1))
    return best


def head_height(pts):
    """Rises through the neck: the chin and the nape lie on one level of it."""
    return pts[:, 1] + 0.375 * (pts[:, 2] - 0.16)


def straighten(pts):
    """Turns the head to face +Z, the turn fading out down the neck."""
    angle = HEAD_YAW * smooth(head_height(pts), 0.232, 0.29)
    c, s = np.cos(angle), np.sin(angle)
    x, z = pts[:, 0] - NECK_PIVOT[0], pts[:, 2] - NECK_PIVOT[2]
    out = pts.copy()
    out[:, 0] = NECK_PIVOT[0] + x * c + z * s
    out[:, 2] = NECK_PIVOT[2] - x * s + z * c
    return out


# ---------------------------------------------------------------- colour

def sample(image, uv):
    """Bilinear colour of an (h, w, 3) image at uv."""
    h, w = image.shape[:2]
    x = min(max(uv[0] * w - 0.5, 0.0), w - 1.001)
    y = min(max(uv[1] * h - 0.5, 0.0), h - 1.001)
    i, j = int(x), int(y)
    fx, fy = x - i, y - j
    return ((image[j, i] * (1 - fx) + image[j, i + 1] * fx) * (1 - fy)
            + (image[j + 1, i] * (1 - fx) + image[j + 1, i + 1] * fx) * fy)


class Surface:
    """A textured triangle mesh that can be asked for the colour nearest a point."""

    def __init__(self, pts, tris, uvs, image):
        self.pts, self.tris, self.uvs, self.image = pts, tris, uvs, image
        self.tree = BVHTree.FromPolygons([Vector(p) for p in pts], [tuple(int(i) for i in t) for t in tris])

    def uv(self, where, index):
        a, b, c = self.pts[self.tris[index]]
        v0, v1, v2 = b - a, c - a, np.array(where) - a
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01 or 1e-12
        v, w = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
        weights = np.clip([1 - v - w, v, w], 0, 1)
        return (weights / weights.sum()) @ self.uvs[index]

    def colour(self, point):
        where, _, index, _ = self.tree.find_nearest(Vector(point))
        return sample(self.image, self.uv(where, index))

    def from_front(self, x, y):
        """Where a ray from in front of the face at (x, y) lands, and the surface normal there."""
        where, normal, _, _ = self.tree.ray_cast(Vector((x, y, 1.0)), Vector((0.0, 0.0, -1.0)))
        return np.array(where), np.array(normal)


def texel_map(uvs, size, margin=2.0):
    """The triangle under each texel of a size x size texture (-1 for none) and its barycentric
    weights there. Texels up to `margin` px outside an island go to the triangle beside them."""
    face = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 3), np.float32)
    for f, ((x0, y0), (x1, y1), (x2, y2)) in enumerate(uvs * size):
        area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(area) < 1e-9:
            continue
        lo_x, hi_x = max(int(min(x0, x1, x2) - margin), 0), min(int(max(x0, x1, x2) + margin) + 1, size - 1)
        lo_y, hi_y = max(int(min(y0, y1, y2) - margin), 0), min(int(max(y0, y1, y2) + margin) + 1, size - 1)
        if hi_x < lo_x or hi_y < lo_y:
            continue
        yy, xx = np.mgrid[lo_y:hi_y + 1, lo_x:hi_x + 1]
        px, py = xx + 0.5, yy + 0.5
        b = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / area
        a = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / area
        c = 1 - a - b
        edge = max(math.hypot(x1 - x0, y1 - y0), math.hypot(x2 - x1, y2 - y1), math.hypot(x0 - x2, y0 - y2))
        slack = min(margin * edge / abs(area), 1.0)
        strict = (a >= 0) & (b >= 0) & (c >= 0)
        view = face[lo_y:hi_y + 1, lo_x:hi_x + 1]
        fresh = ((a >= -slack) & (b >= -slack) & (c >= -slack) & (view < 0)) | strict
        view[fresh] = f
        bary[lo_y:hi_y + 1, lo_x:hi_x + 1][fresh] = np.stack([c, a, b], -1)[fresh]
    return face, bary


def eye_blend(pts):
    """1 over the sculpt's right eye, falling to 0 just outside its rim, for points of the face."""
    reach = np.hypot((pts[:, 0] + EYE[0]) / 1.25, pts[:, 1] - EYE[1])
    return (1 - smooth(reach, 0.0135, 0.0185)) * (pts[:, 2] > 0.17)


def fill_socket(pts, tris):
    """The sculpt's right eye is a hollow (it was turned away in the picture Tripo worked from).
    Brings it out to the depth of the left eye, mirrored."""
    front = BVHTree.FromPolygons([Vector(p) for p in pts], [tuple(int(i) for i in t) for t in tris])
    blend = eye_blend(pts)
    out = pts.copy()
    for i in np.nonzero(blend > 0)[0]:
        where = front.ray_cast(Vector((-pts[i, 0], pts[i, 1], 1.0)), Vector((0.0, 0.0, -1.0)))[0]
        out[i, 2] += (where[2] - pts[i, 2]) * blend[i]
    return out


def mirror_eye(body):
    """Paints the right eye, which the sculpt left a plain brown, as the mirror image of the left
    one seen from the front. Returns the new texture."""
    image = body.image
    face, bary = texel_map(body.uvs, image.shape[0])
    corners = body.pts[body.tris]
    close = eye_blend(corners.reshape(-1, 3)).reshape(-1, 3).max(1) > 0
    ys, xs = np.nonzero((face >= 0) & close[np.maximum(face, 0)])
    weights = np.clip(bary[ys, xs], 0, 1).astype(np.float64)
    weights /= weights.sum(1, keepdims=True)
    where = (corners[face[ys, xs]] * weights[..., None]).sum(1)
    blend = eye_blend(where)
    out = image.copy()
    for i in np.nonzero(blend > 0)[0]:
        source, _ = body.from_front(-where[i, 0], where[i, 1])
        out[ys[i], xs[i]] = image[ys[i], xs[i]] * (1 - blend[i]) + body.colour(source) * blend[i]
    return out


def shrink(image, width, height):
    """Resamples an (h, w, 3) image to (height, width, 3): box in x, linear in y."""
    h, w = image.shape[:2]
    step = w // width
    image = image.reshape(h, width, step, 3).mean(2)
    image = image.reshape(h // step, step, width, 3).mean(1)
    rows = (np.arange(height) + 0.5) * (image.shape[0] / height) - 0.5
    lo = np.clip(np.floor(rows).astype(int), 0, image.shape[0] - 2)
    f = np.clip(rows - lo, 0, 1)[:, None, None]
    return image[lo] * (1 - f) + image[lo + 1] * f


# ---------------------------------------------------------------- the new tail

def spline(points, t):
    """Catmull-Rom through `points`, t in 0..1 over the whole path."""
    pts = [np.array(p, dtype=float) for p in points]
    pts = [2 * pts[0] - pts[1]] + pts + [2 * pts[-1] - pts[-2]]
    n = len(points) - 1
    f = min(max(t, 0.0), 1.0) * n
    i = min(int(f), n - 1)
    u = f - i
    p0, p1, p2, p3 = pts[i], pts[i + 1], pts[i + 2], pts[i + 3]
    return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3)


def tail_frame(t):
    """Centre, outward side, up and radius of the tail's cross-section at t."""
    centre = spline(TAIL_PATH, t)
    along = spline(TAIL_PATH, min(t + 0.01, 1.0)) - spline(TAIL_PATH, max(t - 0.01, 0.0))
    along /= np.linalg.norm(along)
    side = np.cross(along, (0.0, 1.0, 0.0))
    side /= np.linalg.norm(side)
    # Thick where it leaves the rump, a little thinner toward the tip.
    radius = TAIL_R * (1.24 - 0.24 * float(smooth(np.float64(t), 0.12, 0.45)) - 0.1 * float(smooth(np.float64(t), 0.5, 0.92)))
    if t > 0.93:
        radius *= math.sqrt(max(1 - ((t - 0.93) / 0.07) ** 2, 0.0)) * 0.9 + 0.1
    # It lies on the ground once it is clear of the rump.
    centre[1] += (radius + 0.0005 - centre[1]) * float(smooth(np.float64(t), 0.1, 0.25))
    return centre, side, np.cross(side, along), radius


def tail_point(t, turn):
    """A point of the tail's skin: `turn` 0..1 goes round from underneath, outward side first."""
    centre, side, up, radius = tail_frame(t)
    angle = 2 * math.pi * turn - math.pi / 2
    return centre + radius * (math.cos(angle) * side + math.sin(angle) * up)


TAIL_BOX = (4, 4, 760, 120)      # x, y, width, height of the tail's unwrap in the texture, in pixels


def tail_uv(t, turn):
    x, y, w, h = TAIL_BOX
    return ((x + t * w) / TEX, (y + turn * h) / TEX)


def tail_tube(seg=10):
    """Points, triangles, corner UVs and each point's place along the tail."""
    pts, place, uv, tris = [], [], [], []
    # Rings crowd toward the tip so it ends round.
    stations = list(np.linspace(0.0, 0.92, 27)) + [0.94, 0.957, 0.972, 0.984, 0.993]
    rings = len(stations)
    for t in stations:
        for k in range(seg + 1):
            pts.append(tail_point(t, k / seg))
            place.append(t)
            uv.append(tail_uv(t, k / seg))
    for i in range(rings - 1):
        for k in range(seg):
            a, b = i * (seg + 1) + k, (i + 1) * (seg + 1) + k
            tris += [(a, b, b + 1), (a, b + 1, a + 1)]
    last = (rings - 1) * (seg + 1)
    for k in range(seg):
        pts.append(tail_frame(1.0)[0])
        place.append(1.0)
        uv.append(tail_uv(1.0, (k + 0.5) / seg))
        tris.append((last + k, len(pts) - 1, last + k + 1))
    pts, tris = np.array(pts), np.array(tris)
    # Face every triangle away from the middle of the tail.
    for n, (a, b, c) in enumerate(tris):
        middle = tail_frame(float(np.mean([place[a], place[b], place[c]])))[0]
        if np.cross(pts[b] - pts[a], pts[c] - pts[a]) @ (pts[[a, b, c]].mean(0) - middle) < 0:
            tris[n] = (a, c, b)
    return pts, tris, np.array(uv)[tris], np.array(place)


def paint_tail(strip, old):
    """Fills the tail's unwrap with the colours of the sculpt's own tail, which lay in its place.
    Where the new tail has no old one beside it (its root, across the rump) it gets fur in the same
    two tones, with the rings carried on."""
    x0, y0, w, h = TAIL_BOX
    colour = np.zeros((h + 2 * y0, w + 2 * x0, 3))
    far = np.zeros(colour.shape[:2])
    place = np.zeros(colour.shape[1])
    for i in range(colour.shape[1]):
        place[i] = min(max((i - x0 + 0.5) / w, 0.0), 1.0)
        for j in range(colour.shape[0]):
            where, _, index, far[j, i] = old.tree.find_nearest(Vector(tail_point(place[i], ((j - y0 + 0.5) / h) % 1.0)))
            colour[j, i] = sample(old.image, old.uv(where, index))
    known = colour[far < 0.006]
    bright = known.sum(1)
    light, dark = known[bright > np.median(bright)].mean(0), known[bright <= np.median(bright)].mean(0)
    grain = kit.fbm(colour.shape[1], colour.shape[0], seed=5, lo=3, hi=70, aniso=(0.22, 1.0)) - 0.5
    rings = smooth(np.sin(2 * np.pi * (place * 15.5 + 0.1))[None, :] + grain * 1.2, 0.25, 0.85)
    fur = (light + (dark - light) * (rings * 0.55)[..., None]) * (1 + grain * 0.3)[..., None]
    lost = np.maximum(smooth(far, 0.005, 0.016), 1 - smooth(place, 0.42, 0.54)[None, :])[..., None]
    tip = (1 - 0.22 * smooth(place, 0.84, 0.98))[None, :, None]
    strip[:colour.shape[0], :colour.shape[1]] = (colour * (1 - lost) + fur * lost) * tip


def tail_weights(t):
    past = [float(smooth(np.float64(t), joint - 0.05, joint + 0.05)) for joint in TAIL_JOINTS]
    out = {"Hips": 1 - past[0]}
    for i, name in enumerate(TAIL_BONES):
        out[name] = past[i] - (past[i + 1] if i + 1 < len(past) else 0.0)
    return {name: value for name, value in out.items() if value > 1e-4}


# ---------------------------------------------------------------- eyelids

LID_BOX = (800, 8, 96, 56)       # the first eyelid's paint in the texture; the second sits beside it


def eyelids(body, strip, cols=8, rows=3):
    """An upper lid over each eye that lies on the face: open, it is a rim along the top of the
    eye; `shut` holds where its points go to cover the eye. Paints the lids from the brow above."""
    half_w, half_h = EYE_HALF
    lash = np.array([0.13, 0.085, 0.06])
    pts, shut, uv, tris = [], [], [], []
    for n, s in enumerate((1, -1)):
        cx, cy = s * EYE[0], EYE[1]
        tilt = s * math.radians(9)

        def on_face(x, y):
            x, y = x * math.cos(tilt) - y * math.sin(tilt), x * math.sin(tilt) + y * math.cos(tilt)
            where, normal = body.from_front(cx + x, cy + y)
            return where + normal * 0.0016

        def outline(theta):
            lemon = 0.74 + 0.26 * math.sin(theta) ** 2
            return half_w * 1.07 * math.cos(theta), half_h * 1.1 * math.sin(theta) * lemon

        bx, by, bw, bh = LID_BOX[0] + n * (LID_BOX[2] + 12), LID_BOX[1], LID_BOX[2], LID_BOX[3]
        base = len(pts)
        for j in range(cols + 1):
            theta = math.pi * (1 - j / cols)
            (tx, ty), (ex, ey) = outline(theta), outline(-theta)
            for i in range(rows + 1):
                g = i / rows
                pts.append(on_face(tx + (ex - tx) * g * LID_REST, ty + (ey - ty) * g * LID_REST))
                shut.append(on_face(tx + (ex - tx) * g, ty + (ey - ty) * g))
                uv.append(((bx + j / cols * bw) / TEX, (by + (1 - g) * bh) / TEX))
        for j in range(cols):
            for i in range(rows):
                a, b = base + j * (rows + 1) + i, base + (j + 1) * (rows + 1) + i
                tris += [(a + 1, b + 1, b), (a + 1, b, a)]
        # The paint: the brow's fur drawn down over the eye, ending in a dark lash line.
        brows = np.array([body.colour(on_face(*np.multiply(outline(math.pi * (1 - j / 16)), (1.02, 1.0)) + (0.0, 0.0035)))
                          for j in range(17)])
        pad = 6
        for x in range(-pad, bw + pad):
            j = min(max(x / bw, 0.0), 1.0) * 16
            local = brows[int(min(j, 15))] * (1 - j % 1) + brows[int(min(j, 15)) + 1] * (j % 1) if j < 16 else brows[16]
            brow = brows.mean(0) * 0.6 + local * 0.4
            for y in range(-pad, bh + pad):
                g = 1 - min(max(y / bh, 0.0), 1.0)
                colour = brow * (1 - 0.18 * g)
                strip[by + y, bx + x] = colour + (lash - colour) * float(smooth(np.float64(g), 0.7, 0.86))
    pts, shut, tris = np.array(pts), np.array(shut), np.array(tris)
    # Wind every lid to face out of the head.
    for n, (a, b, c) in enumerate(tris):
        if np.cross(shut[b] - shut[a], shut[c] - shut[a])[2] < 0:
            tris[n] = (a, c, b)
    return pts, shut, tris, np.array(uv)[tris]


# ---------------------------------------------------------------- skin

def body_weights(pts):
    """Bone name -> weight per point of the sculpt. The seat, the haunches and the paws stay put."""
    y, ax = pts[:, 1], np.abs(pts[:, 0])
    level = head_height(pts)
    head = smooth(level, 0.262, 0.292)
    ear = smooth(y, 0.342, 0.366) * smooth(ax, 0.018, 0.036)
    neck = smooth(level, 0.222, 0.262) * (1 - head)
    rest = 1 - head - neck
    chest = smooth(y, 0.15, 0.20) * rest
    spine = smooth(y, 0.085, 0.14) * (rest - chest)
    left = pts[:, 0] > 0
    return {"Head": head * (1 - ear), "Ear.L": head * ear * left, "Ear.R": head * ear * ~left, "Neck": neck,
            "Chest": chest, "Spine": spine, "Hips": rest - chest - spine}


def make_mesh(name, pts, tris, uvs, mat):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([kit.to_bl(p * SCALE) for p in pts], [], [tuple(int(i) for i in t) for t in tris])
    mesh.uv_layers.new(name="UVMap").data.foreach_set("uv", np.asarray(uvs, np.float32).ravel())
    mesh.materials.append(mat)
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def bind(obj, arm, weights):
    """`weights` maps a bone name to an array of weights, one per vertex."""
    for name, values in weights.items():
        group = obj.vertex_groups.new(name=name)
        for i in np.nonzero(np.asarray(values) > 1e-4)[0]:
            group.add([int(i)], float(values[i]), "REPLACE")
    obj.parent = arm
    obj.modifiers.new("Armature", "ARMATURE").object = arm


def make_armature():
    arm = bpy.data.armatures.new("cat")
    obj = bpy.data.objects.new("cat", arm)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    joints = list(BONES)
    for i, t in enumerate(TAIL_JOINTS):
        joints.append((TAIL_BONES[i], tuple(tail_frame(t)[0]), "Hips" if i == 0 else TAIL_BONES[i - 1]))
    for name, head, parent in joints:
        bone = arm.edit_bones.new(name)
        bone.head = kit.to_bl(np.array(head) * SCALE)
        bone.tail = Vector(bone.head) + Vector((0.0, 0.0, 0.03))
        bone.align_roll(Vector((0.0, -1.0, 0.0)))
        if parent:
            bone.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    want = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
    for bone in arm.bones:
        got = bone.matrix_local.to_3x3()
        if max(abs(got[i][j] - want[i][j]) for i in range(3) for j in range(3)) > 1e-5:
            raise RuntimeError("bone %s does not rest with the model's axes" % bone.name)
    for pose in obj.pose.bones:
        pose.rotation_mode = "QUATERNION"
    return obj


def build(mats):
    """Returns the armature object `cat`, with the skinned meshes `cat_body` and `cat_lids` under it."""
    pts, tris, uvs, image = load_source()
    pts, tris, uvs = largest(pts, tris, uvs)
    pts[:, 0] += SHIFT_X

    point, normal = np.array(LUMP_PLANE[0]), np.array(LUMP_PLANE[1])
    beyond = ((pts - point) @ normal > 0) & (pts[:, 1] < 0.1)
    pts, tris, uvs = cut(pts, tris, uvs, flood(len(pts), tris, [pts[:, 2].argmin()], beyond))

    distance = to_polyline(OLD_TAIL, pts)
    near = (distance < OLD_TAIL_R + 0.0065) & (pts[:, 1] < 0.05)
    old = flood(len(pts), tris, np.nonzero(near & (np.abs(distance - OLD_TAIL_R) < 0.006))[0], near)
    whole = old[tris].all(1)
    old_tail = Surface(pts, tris[whole], uvs[whole], image)
    pts, tris, uvs = cut(pts, tris, uvs, old)

    pts = fill_socket(straighten(pts), tris)
    body = Surface(pts, tris, uvs, image)
    body.image = mirror_eye(body)

    strip = np.empty((STRIP, TEX, 3))
    strip[:] = body.colour((0.0, 0.2, -0.2))
    tail_pts, tail_tris, tail_uvs, tail_place = tail_tube()
    paint_tail(strip, old_tail)
    lid_pts, lid_shut, lid_tris, lid_uvs = eyelids(body, strip)
    texture = kit.save_image("cat", np.concatenate([strip, shrink(body.image, TEX, TEX - STRIP)], 0))
    node = mats["cat"].node_tree.nodes.new("ShaderNodeTexImage")
    node.image = texture
    bsdf = next(n for n in mats["cat"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    mats["cat"].node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])

    uvs = uvs.copy()
    uvs[..., 1] = (STRIP + uvs[..., 1] * (TEX - STRIP)) / TEX
    arm = make_armature()
    obj = make_mesh("cat_body", np.concatenate([pts, tail_pts]), np.concatenate([tris, tail_tris + len(pts)]),
                    np.concatenate([uvs, tail_uvs]), mats["cat"])
    weights = {name: np.concatenate([values, np.zeros(len(tail_pts))]) for name, values in body_weights(pts).items()}
    for name in TAIL_BONES:
        weights[name] = np.zeros(len(pts) + len(tail_pts))
    for i, t in enumerate(tail_place):
        for name, value in tail_weights(t).items():
            weights[name][len(pts) + i] = value
    bind(obj, arm, weights)

    lids = make_mesh("cat_lids", lid_pts, lid_tris, lid_uvs, mats["cat"])
    bind(lids, arm, {"Head": np.ones(len(lid_pts))})
    lids.shape_key_add(name="Basis")
    key = lids.shape_key_add(name="blink")
    key.value = 0.0
    for i, p in enumerate(lid_shut):
        key.data[i].co = kit.to_bl(p * SCALE)
    return arm


# ---------------------------------------------------------------- clips

def rot(x=0.0, y=0.0, z=0.0):
    """Pitch about X (nose down is positive), yaw about Y (to the cat's left), roll about Z."""
    return Quaternion((0, 1, 0), y) @ Quaternion((1, 0, 0), x) @ Quaternion((0, 0, 1), z)


def tail_lift(index, angle):
    """Raises the tail beyond joint `index` off the ground."""
    t = TAIL_JOINTS[index]
    along = spline(TAIL_PATH, min(t + 0.08, 1.0)) - spline(TAIL_PATH, t)
    return Quaternion(Vector(np.cross(along, (0.0, 1.0, 0.0))).normalized(), angle)


def tail_out(angle):
    """Swings the tail beyond a joint away from the body it lies against."""
    return rot(y=-angle)


def pulse(t, start, length):
    """0..1..0 over `length` seconds from `start`."""
    u = (t - start) / length
    return math.sin(math.pi * u) ** 2 if 0 < u < 1 else 0.0


def ease(t, a, b):
    u = min(max((t - a) / (b - a), 0.0), 1.0)
    return u * u * (3 - 2 * u)


def swell(t, period, shift=0.0):
    """0..1..0 once per `period` seconds, smooth, never negative."""
    return 0.5 - 0.5 * math.cos(2 * math.pi * (t - shift) / period)


def breathe(pose, t, period=3.0, depth=1.0):
    b = math.sin(2 * math.pi * t / period)
    pose["Chest"] = rot(x=-0.022 * depth * b)
    pose["Spine"] = rot(x=0.012 * depth * b)


def clip_sit_idle(t):
    """Sitting, breathing, the tail sliding out and back with its tip tapping, an ear flicking."""
    pose = {}
    breathe(pose, t)
    pose["Neck"] = rot(y=0.05 * math.sin(2 * math.pi * t / 6.0))
    pose["Head"] = rot(x=0.03 * math.sin(2 * math.pi * t / 6.0 + 1.0), y=0.07 * math.sin(2 * math.pi * t / 6.0),
                       z=0.025 * math.sin(2 * math.pi * t / 3.0))
    pose["Tail.2"] = tail_out(0.10 * swell(t, 3.0, 0.25))
    pose["Tail.3"] = tail_out(0.22 * swell(t, 3.0)) @ tail_lift(2, 0.10 * swell(t, 3.0, -0.3))
    tap = pulse(t, 0.9, 0.5) + pulse(t, 1.5, 0.45) + pulse(t, 4.0, 0.6)
    pose["Tail.4"] = tail_out(0.30 * swell(t, 3.0, -0.28)) @ tail_lift(3, 0.14 + 0.55 * tap)
    pose["Ear.L"] = rot(y=-0.5 * pulse(t, 1.35, 0.2), z=0.25 * pulse(t, 1.35, 0.2))
    pose["Ear.R"] = rot(y=0.5 * (pulse(t, 4.2, 0.2) + pulse(t, 4.5, 0.18)), z=-0.25 * pulse(t, 4.2, 0.2))
    return pose


def clip_look(t):
    """A slow look round the alley: to its right, then to its left, and back."""
    pose = {}
    breathe(pose, t)
    yaw = -0.85 * (ease(t, 0.2, 0.8) - ease(t, 1.5, 2.1)) + 0.7 * (ease(t, 2.0, 2.6) - ease(t, 3.3, 3.9))
    nod = 0.10 * (pulse(t, 0.2, 0.7) + pulse(t, 2.0, 0.7)) - 0.08 * (ease(t, 0.8, 1.2) - ease(t, 3.2, 3.8))
    pose["Neck"] = rot(x=nod * 0.4, y=yaw * 0.42)
    pose["Head"] = rot(x=nod * 0.6, y=yaw * 0.58, z=-0.12 * yaw)
    pose["Ear.L"] = rot(y=-0.3 * pulse(t, 0.9, 0.25))
    pose["Ear.R"] = rot(y=0.3 * pulse(t, 2.7, 0.25))
    pose["Tail.3"] = tail_out(0.16 * swell(t, 4.0))
    pose["Tail.4"] = tail_out(0.2 * swell(t, 4.0, -0.3)) @ tail_lift(3, 0.3 * swell(t, 2.0))
    return pose


def clip_purr(t):
    """Being stroked: the head pushes up into the hand and rocks, the tail tip curls. The game shuts the eyes."""
    pose = {}
    a = 2 * math.pi * t / 2.4
    shiver = 0.005 * math.sin(2 * math.pi * t * 5.0)
    pose["Spine"] = rot(x=-0.02 + shiver, z=0.02 * math.sin(a))
    pose["Chest"] = rot(x=-0.04 - 0.02 * math.sin(a * 2), z=0.03 * math.sin(a))
    pose["Neck"] = rot(x=-0.12, z=0.06 * math.sin(a))
    pose["Head"] = rot(x=-0.20 - 0.05 * math.sin(a * 2 + 0.5), y=0.08 * math.sin(a), z=0.16 * math.sin(a))
    pose["Ear.L"] = rot(z=0.22, x=0.12)
    pose["Ear.R"] = rot(z=-0.22, x=0.12)
    pose["Tail.2"] = tail_out(0.06)
    pose["Tail.3"] = tail_out(0.14 + 0.06 * math.sin(a)) @ tail_lift(2, 0.16)
    pose["Tail.4"] = tail_out(0.2 * math.sin(a - 0.6) ** 2) @ tail_lift(3, 0.5 + 0.2 * math.sin(a))
    return pose


def clip_stretch(t):
    """A sitting cat's stretch: it draws itself up tall, nose high and ears back, the tail rising
    off the ground, then settles with a shake of the head."""
    k = ease(t, 0.3, 1.2) - ease(t, 2.0, 2.8)
    shake = math.sin(2 * math.pi * (t - 2.75) * 5.0) * pulse(t, 2.75, 0.7)
    pose = {}
    pose["Spine"] = rot(x=-0.07 * k)
    pose["Chest"] = rot(x=-0.13 * k)
    pose["Neck"] = rot(x=-0.26 * k, z=0.10 * shake)
    pose["Head"] = rot(x=-0.36 * k + 0.12 * pulse(t, 2.1, 0.8), y=0.16 * shake, z=0.34 * shake)
    pose["Ear.L"] = rot(z=0.32 * k, x=0.25 * k, y=-0.4 * abs(shake))
    pose["Ear.R"] = rot(z=-0.32 * k, x=0.25 * k, y=0.4 * abs(shake))
    pose["Tail.1"] = tail_out(0.10 * k)
    pose["Tail.2"] = tail_out(0.20 * k) @ tail_lift(1, 0.30 * k)
    pose["Tail.3"] = tail_out(0.22 * k) @ tail_lift(2, 0.45 * k)
    pose["Tail.4"] = tail_out(0.2 * k) @ tail_lift(3, 0.55 * k + 0.3 * pulse(t, 2.9, 0.5))
    return pose


CLIPS = {
    "sit_idle": (clip_sit_idle, 6.0, True),
    "look": (clip_look, 4.0, False),
    "purr": (clip_purr, 2.4, True),
    "stretch": (clip_stretch, 3.6, False),
}


def bake_clips(arm):
    for name, (fn, duration, loop) in CLIPS.items():
        frames = round(duration * FPS)
        tracks = {}
        for frame in range(frames + 1):
            t = 0.0 if loop and frame == frames else frame / FPS
            for bone, quat in fn(t).items():
                track = tracks.setdefault(bone, [])
                track.append(-quat if track and track[-1].dot(quat) < 0 else quat)
        action = bpy.data.actions.new(name)
        slot = action.slots.new(id_type="OBJECT", name=arm.name)
        bag = action.layers.new("base").strips.new(type="KEYFRAME").channelbag(slot, ensure=True)
        for bone, quats in tracks.items():
            for i in range(4):
                fcurve = bag.fcurves.new('pose.bones["%s"].rotation_quaternion' % bone, index=i, group_name=bone)
                fcurve.keyframe_points.add(len(quats))
                fcurve.keyframe_points.foreach_set("co", [x for f, q in enumerate(quats) for x in (float(f), q[i])])
                fcurve.keyframe_points.foreach_set("interpolation", [1] * len(quats))
                fcurve.update()
        if arm.animation_data is None:
            arm.animation_data_create()
        track = arm.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 0, action).action_slot = slot
