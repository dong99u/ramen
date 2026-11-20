"""Sockets, the guest scarf and the owner's hand props, all built around the prepared rig."""

import math
import random

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from solver import frame, perp


def material(name, colour, roughness, metallic=0.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*colour, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def skinned(name, arm, verts, faces, uvs, groups, mat):
    """groups: {bone: [(vertex index, weight)]}. uvs: one (u, v) per vertex."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    layer = mesh.uv_layers.new(name="UVMap")
    for loop in mesh.loops:
        layer.data[loop.index].uv = uvs[loop.vertex_index]
    for poly in mesh.polygons:
        poly.use_smooth = True
    mats = mat if isinstance(mat, (list, tuple)) else [mat]
    for m in mats:
        mesh.materials.append(m)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for bone, pairs in groups.items():
        group = obj.vertex_groups.new(name=bone)
        for index, weight in pairs:
            if weight > 1e-4:
                group.add([index], weight, "REPLACE")
    modifier = obj.modifiers.new("Armature", "ARMATURE")
    modifier.object = arm
    obj.parent = arm
    return obj


def tidy_normals(obj):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    obj.select_set(False)


def bone_child(name, arm, bone, world):
    obj = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(obj)
    obj.empty_display_size = 0.03
    obj.parent = arm
    obj.parent_type = "BONE"
    obj.parent_bone = bone
    bpy.context.view_layer.update()
    obj.matrix_world = world
    return obj


def tool_matrix(origin, along, up):
    """Blender +Y runs down the tool and +Z is its up, so glTF -Z is the tool and +Y its up."""
    y = along.normalized()
    z = perp(up, y, Vector((0, 0, 1)))
    x = y.cross(z)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = origin
    return m


def add_sockets(arm, skeleton, mouth, crown):
    bones = arm.data.bones
    made = {}
    for key, offset in (("R", "grip"), ("L", "palm_centre")):
        limb = skeleton.limbs["arm_" + key]
        hand = bones["Hand." + key].head_local
        made["socket_hand_" + key] = bone_child(
            "socket_hand_" + key, arm, "Hand." + key,
            tool_matrix(hand + limb[offset], limb["tool"], -limb["palm"]),
        )
    limb = skeleton.limbs["arm_R"]
    made["socket_grip_R"] = bone_child(
        "socket_grip_R", arm, "Hand.R",
        tool_matrix(bones["Hand.R"].head_local + limb["power_at"], -limb["palm"], limb["power"]),
    )
    made["socket_mouth"] = bone_child("socket_mouth", arm, "Head", Matrix.Translation(mouth))
    head = bones["Head"].head_local
    made["socket_head_top"] = bone_child("socket_head_top", arm, "Head", Matrix.Translation((head.x, head.y, crown + 0.12)))
    return made


# ------------------------------------------------------------------ scarf

def smooth_ring(values, passes=3):
    values = np.array(values, dtype=np.float64)
    for _ in range(passes):
        values = (np.roll(values, 1) + values * 2 + np.roll(values, -1)) / 4
    return values


def resample(points, spacing):
    out = [points[0]]
    carried = 0.0
    for a, b in zip(points, points[1:]):
        length = (b - a).length
        if length < 1e-9:
            continue
        position = spacing - carried
        while position <= length:
            out.append(a.lerp(b, position / length))
            position += spacing
        carried = (carried + length) % spacing
    if (out[-1] - points[-1]).length > spacing * 0.3:
        out.append(points[-1])
    return out


def relax(points, passes, pinned=()):
    points = [p.copy() for p in points]
    for _ in range(passes):
        nxt = [p.copy() for p in points]
        for i in range(1, len(points) - 1):
            if i in pinned:
                continue
            nxt[i] = (points[i - 1] + points[i] * 2 + points[i + 1]) / 4
        points = nxt
    return points


def add_scarf(arm, body, marks, options=None):
    """A wrapped scarf: two turns around the neck fitted to the collar by ray casts, two short ends that stay
    on the upper chest, above where a seated guest's arms cross the body."""
    options = options or {}
    rng = random.Random(7)
    bones = arm.data.bones
    neck, head = bones["Neck"].head_local, bones["Head"].head_local
    tree = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    chin = marks["chin"]
    thick, tall = options.get("thick", 0.017), options.get("tall", 0.027)
    tail_thick = options.get("tail_thick", 0.011)
    rise, tip = 0.026, options.get("tip", 0.016)
    top_front = chin.z - options.get("under_chin", 0.03)
    centre_z = top_front - tall - rise / 2 + tip + options.get("lift", 0.0)

    def axis(z):
        t = min(1.2, max(-0.6, (z - neck.z) / (head.z - neck.z)))
        return Vector((neck.x + (head.x - neck.x) * t, neck.y + (head.y - neck.y) * t * 0.6 + options.get("back", 0.004), z))

    def surface(theta, z):
        c = axis(z)
        d = Vector((math.sin(theta), -math.cos(theta), 0))
        best = 0.0
        for dz in (0.0, 0.014):
            origin = Vector((c.x, c.y, z + dz)) + d * 0.4
            hit, *_ = tree.ray_cast(origin, -d)
            if hit is not None:
                best = max(best, (hit - Vector((c.x, c.y, z + dz))).length)
        return best

    count = 48
    angles = [2 * math.pi * i / count for i in range(count)]
    height = lambda theta: centre_z - tip * math.cos(theta)
    radii = np.array([surface(a, height(a)) for a in angles])
    throat = np.array([surface(a, chin.z - 0.012) for a in angles])
    known = throat[throat > 0]
    neck_radius = float(np.percentile(known, 30)) if len(known) else 0.055
    limit = neck_radius * options.get("max_spread", 1.22) + 0.004
    if options.get("over_collar"):
        limit = max(limit, float(np.percentile(radii[radii > 0], 60)) * 1.08)
    radii = np.clip(np.where(radii > 0, radii, neck_radius), neck_radius * 0.95, limit)
    radii = smooth_ring(radii, 5)

    def loop_point(theta, u):
        z = height(theta) + rise * (u - 0.5)
        i = theta / (2 * math.pi) * count
        r0, r1 = radii[int(i) % count], radii[(int(i) + 1) % count]
        r = r0 + (r1 - r0) * (i - int(i)) + thick * 0.72 + 0.006 * math.sin(u * math.pi) - 0.007 * (u - 0.5)
        c = axis(z)
        return Vector((c.x + math.sin(theta) * r, c.y - math.cos(theta) * r, z))

    start, turns = math.radians(24), 1.86
    steps = 110
    loop = [loop_point(start + 2 * math.pi * turns * i / steps, i / steps) for i in range(steps + 1)]

    def tail(top, x, length, lean):
        points = []
        forward = top.y
        segments = 12
        for i in range(1, segments + 1):
            t = i / segments
            z = top.z - length * t
            px = x + lean * t
            hit, *_ = tree.ray_cast(Vector((px, -0.6, z)), Vector((0, 1, 0)))
            y = hit.y - (tail_thick + 0.006) if hit is not None else forward
            forward = min(forward, y) if t > 0.12 else y
            points.append(Vector((px, forward, z)))
        return points

    side = options.get("tail_x", 0.05)
    len_a = options.get("long", 0.2)
    len_b = options.get("short", 0.14)
    tail_a = tail(loop[0], side, len_a, 0.012)
    tail_b = tail(loop[-1], -side * 0.75, len_b, -0.008)
    path = list(reversed(tail_a)) + loop + tail_b
    n_a, n_loop = len(tail_a), len(loop)
    path = relax(path, 6, pinned=set(range(n_a + 12, n_a + n_loop - 12)))
    path = resample(path, options.get("spacing", 0.0125))

    total = sum((b - a).length for a, b in zip(path, path[1:]))
    verts, uvs, faces, weights = [], [], [], {"Neck": [], "Chest": []}
    around = options.get("around", 10)
    travelled = 0.0
    previous_normal = None
    for i, p in enumerate(path):
        if i:
            travelled += (p - path[i - 1]).length
        tangent = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        c = axis(p.z)
        outward = Vector((p.x - c.x, p.y - c.y, 0))
        in_tail = min(1.0, max(0.0, (len_a * 0.82 - travelled) / 0.05)) + min(1.0, max(0.0, (travelled - (total - len_b * 0.82)) / 0.05))
        in_tail = min(1.0, in_tail)
        outward = outward.normalized().lerp(Vector((0, -1, 0)), in_tail)
        normal = perp(outward, tangent, Vector((0, -1, 0)))
        if previous_normal is not None and normal.dot(previous_normal) < 0:
            normal = -normal
        previous_normal = normal
        binormal = tangent.cross(normal)
        wobble = 1 + 0.07 * math.sin(travelled * 53.0) + 0.05 * math.sin(travelled * 21.0 + 1.3)
        a = (thick * (1 - in_tail) + tail_thick * in_tail) * wobble
        b = (tall * (1 - in_tail) + 0.047 * in_tail) * (2 - wobble)
        end = min(travelled, total - travelled)
        taper = 0.82 + 0.18 * min(1.0, end / 0.03)
        b *= taper
        k_neck = min(1.0, max(0.0, (p.z - (neck.z - 0.005)) / 0.05)) * (1 - in_tail)
        for j in range(around):
            phi = 2 * math.pi * j / around
            shape = abs(math.cos(phi)) ** 0.8 * (1 if math.cos(phi) > 0 else -1), abs(math.sin(phi)) ** 0.8 * (1 if math.sin(phi) > 0 else -1)
            index = len(verts)
            verts.append(p + normal * (shape[0] * a) + binormal * (shape[1] * b))
            uvs.append((travelled / 0.16, j / around))
            weights["Neck"].append((index, k_neck * 0.85))
            weights["Chest"].append((index, 1 - k_neck * 0.85))
        if i:
            base, prev = i * around, (i - 1) * around
            for j in range(around):
                k = (j + 1) % around
                faces.append((prev + j, base + j, base + k, prev + k))

    def cap(ring_start, centre, flip):
        index = len(verts)
        verts.append(centre)
        uvs.append((0.5, 0.5))
        for name in weights:
            source = dict(weights[name])
            weights[name].append((index, source.get(ring_start, 0.0)))
        for j in range(around):
            k = (j + 1) % around
            faces.append((index, ring_start + k, ring_start + j) if flip else (index, ring_start + j, ring_start + k))

    def fringe(ring_start, p, tangent_down, binormal, normal):
        """Short blunt tassels: a knitted end, not a point."""
        strands = 5
        for f in range(strands):
            offset = (f - (strands - 1) / 2) / ((strands - 1) / 2) * 0.034
            root = p + binormal * offset
            length = 0.016 + rng.random() * 0.006
            drift = binormal * (rng.random() - 0.5) * 0.004
            index = len(verts)
            for along, half, depth, v in ((0.0, 0.0062, tail_thick * 0.8, 0.0), (length, 0.0052, tail_thick * 0.62, 0.4)):
                for corner in ((-half, -depth), (half, -depth), (half, depth), (-half, depth)):
                    verts.append(root + tangent_down * along + drift * (along / length) + binormal * corner[0] + normal * corner[1])
                    uvs.append((0.02 * f + 0.01 * (corner[0] > 0), v))
            for name in weights:
                source = dict(weights[name])
                for extra in range(8):
                    weights[name].append((index + extra, source.get(ring_start, 0.0)))
            for c in range(4):
                d = (c + 1) % 4
                faces.append((index + c, index + d, index + 4 + d, index + 4 + c))
            faces.append((index + 4, index + 5, index + 6, index + 7))

    first, last = 0, (len(path) - 1) * around
    cap(first, path[0], True)
    cap(last, path[-1], False)
    for ring_start, p, q in ((first, path[0], path[1]), (last, path[-1], path[-2])):
        down = (p - q).normalized()
        normal = perp(Vector((0, -1, 0)), down, Vector((0, -1, 0)))
        fringe(ring_start, p, down, down.cross(normal), normal)

    mat = material("M_cloth_scarf", (0.93, 0.91, 0.86), 0.95)
    obj = skinned("Acc_scarf", arm, verts, faces, uvs, weights, mat)
    tidy_normals(obj)
    return obj


# ------------------------------------------------------------------ owner props

def tube(verts, faces, uvs, a, b, ra, rb, sides=8, cap_a=True, cap_b=True):
    axis = (b - a).normalized()
    x = axis.orthogonal().normalized()
    y = axis.cross(x)
    start = len(verts)
    for end, radius in ((a, ra), (b, rb)):
        for j in range(sides):
            phi = 2 * math.pi * j / sides
            verts.append(end + (x * math.cos(phi) + y * math.sin(phi)) * radius)
            uvs.append((j / sides, 0.0 if end is a else 1.0))
    for j in range(sides):
        k = (j + 1) % sides
        faces.append((start + j, start + k, start + sides + k, start + sides + j))
    for flag, ring, centre in ((cap_a, start, a), (cap_b, start + sides, b)):
        if not flag:
            continue
        index = len(verts)
        verts.append(centre)
        uvs.append((0.5, 0.5))
        for j in range(sides):
            k = (j + 1) % sides
            faces.append((index, ring + k, ring + j) if ring == start else (index, ring + j, ring + k))


def lathe(verts, faces, uvs, origin, axis, profile, sides=16):
    """profile: [(distance along axis, radius)], open surface."""
    x = axis.orthogonal().normalized()
    y = axis.cross(x)
    start = len(verts)
    for i, (d, r) in enumerate(profile):
        for j in range(sides):
            phi = 2 * math.pi * j / sides
            verts.append(origin + axis * d + (x * math.cos(phi) + y * math.sin(phi)) * r)
            uvs.append((j / sides, i / max(1, len(profile) - 1)))
    for i in range(len(profile) - 1):
        for j in range(sides):
            k = (j + 1) % sides
            a, b = start + i * sides, start + (i + 1) * sides
            faces.append((a + j, a + k, b + k, b + j))


def add_prop_bones(arm, skeleton_limbs_of):
    """Prop bones sit at the grip so a 0.001 scale folds the prop into the hand."""
    spots = skeleton_limbs_of
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    edit = arm.data.edit_bones
    for name, (parent, head, along) in spots.items():
        bone = edit.new("Prop." + name)
        bone.head = head
        bone.tail = head + along.normalized() * 0.05
        bone.parent = edit[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    for name in spots:
        arm.pose.bones["Prop." + name].rotation_mode = "QUATERNION"


def prop_spots(arm, measure):
    """measure: a solver.Skeleton built before the prop bones exist."""
    bones = arm.data.bones
    right, left = measure.limbs["arm_R"], measure.limbs["arm_L"]
    hand_r, hand_l = bones["Hand.R"].head_local, bones["Hand.L"].head_local
    return {
        "tebo": ("Hand.R", hand_r + right["power_at"], right["power"]),
        "sticks": ("Hand.R", hand_r + right["grip"], right["tool"]),
        "cloth": ("Hand.R", hand_r + right["palm_centre"], right["fingers"]),
        "ladle": ("Hand.L", hand_l + left["power_at"], left["power"]),
    }


def add_owner_props(arm, measure):
    bones = arm.data.bones
    right, left = measure.limbs["arm_R"], measure.limbs["arm_L"]
    hand_r, hand_l = bones["Hand.R"].head_local, bones["Hand.L"].head_local
    steel = material("M_metal_steel", (0.62, 0.63, 0.64), 0.32, 1.0)
    wood = material("M_wood_dark", (0.2, 0.12, 0.07), 0.6)
    towel = material("M_cloth_towel", (0.9, 0.88, 0.82), 0.95)
    made = []

    def build(name, parts):
        verts, faces, uvs, slots = [], [], [], []
        for mat_index, fn in parts:
            before = len(faces)
            fn(verts, faces, uvs)
            slots.extend([mat_index] * (len(faces) - before))
        obj = skinned("Prop_" + name, arm, verts, faces, uvs, {"Prop." + name: [(i, 1.0) for i in range(len(verts))]}, [steel, wood, towel])
        for poly, slot in zip(obj.data.polygons, slots):
            poly.material_index = slot
        used = sorted(set(slots))
        for index in reversed(range(3)):
            if index not in used:
                obj.data.materials.pop(index=index)
        remap = {old: new for new, old in enumerate(used)}
        for poly, slot in zip(obj.data.polygons, slots):
            poly.material_index = remap[slot]
        made.append(obj)

    o = hand_r + right["power_at"]
    g, h = right["power"], right["power_down"]
    ring = o + g * 0.34
    build("tebo", [
        (1, lambda v, f, u: tube(v, f, u, o - g * 0.075, o + g * 0.13, 0.014, 0.012, 10)),
        (0, lambda v, f, u: tube(v, f, u, o + g * 0.125, o + g * 0.275, 0.0048, 0.0048, 6)),
        (0, lambda v, f, u: lathe(v, f, u, ring, h, [(0.0, 0.07), (0.007, 0.073), (0.014, 0.07), (0.08, 0.062), (0.14, 0.048), (0.16, 0.026), (0.164, 0.0)], 18)),
        (0, lambda v, f, u: lathe(v, f, u, ring, h, [(0.16, 0.0), (0.156, 0.024), (0.136, 0.045), (0.08, 0.059), (0.014, 0.067), (0.0, 0.07)], 18)),
    ])

    o = hand_l + left["power_at"]
    g, h = left["power"], left["power_down"]
    cup = o + g * 0.38
    opening = (-h - g * 0.9).normalized()
    build("ladle", [
        (1, lambda v, f, u: tube(v, f, u, o - g * 0.07, o + g * 0.11, 0.013, 0.0115, 10)),
        (0, lambda v, f, u: tube(v, f, u, o + g * 0.105, cup + opening * 0.034, 0.005, 0.005, 6)),
        (0, lambda v, f, u: lathe(v, f, u, cup + opening * 0.034, -opening, [(0.0, 0.058), (0.014, 0.056), (0.035, 0.044), (0.05, 0.023), (0.054, 0.0)], 16)),
        (0, lambda v, f, u: lathe(v, f, u, cup + opening * 0.034, -opening, [(0.051, 0.0), (0.047, 0.022), (0.033, 0.042), (0.014, 0.054), (0.0, 0.058)], 16)),
    ])

    o = hand_r + right["grip"]
    d, p = right["tool"], right["palm"]
    side = d.cross(p).normalized()
    build("sticks", [
        (1, lambda v, f, u: tube(v, f, u, o - d * 0.1 + side * 0.006, o + d * 0.22 + side * 0.0025, 0.0036, 0.0022, 6)),
        (1, lambda v, f, u: tube(v, f, u, o - d * 0.1 - side * 0.006, o + d * 0.22 - side * 0.0025, 0.0036, 0.0022, 6)),
    ])

    o = hand_r + right["palm_centre"]
    fingers, palm, thumb = right["fingers"], right["palm"], right["thumb"]

    def cloth(v, f, u):
        rng = random.Random(3)
        nx, ny = 7, 6
        start = len(v)
        for layer, sign in ((0, -1), (1, 1)):
            for i in range(nx):
                for j in range(ny):
                    a, b = i / (nx - 1) * 2 - 1, j / (ny - 1) * 2 - 1
                    edge = max(abs(a), abs(b))
                    bulge = (1 - edge ** 4) * 0.008
                    round_ = 1 - 0.1 * (abs(a) * abs(b)) ** 2
                    wrinkle = 0.0018 * math.sin(a * 5.1 + b * 2.3) + (rng.random() - 0.5) * 0.0012
                    v.append(o + fingers * (0.02 + a * 0.085 * round_) + thumb * (b * 0.065 * round_) + palm * (0.012 + sign * (0.003 + bulge) + wrinkle))
                    u.append((i / (nx - 1), j / (ny - 1)))
        top = start + nx * ny
        for i in range(nx - 1):
            for j in range(ny - 1):
                a, b, c, d2 = i * ny + j, (i + 1) * ny + j, (i + 1) * ny + j + 1, i * ny + j + 1
                f.append((start + a, start + d2, start + c, start + b))
                f.append((top + a, top + b, top + c, top + d2))
        border = [(i, 0) for i in range(nx)] + [(nx - 1, j) for j in range(1, ny)] + [(i, ny - 1) for i in range(nx - 2, -1, -1)] + [(0, j) for j in range(ny - 2, 0, -1)]
        for (i0, j0), (i1, j1) in zip(border, border[1:] + border[:1]):
            a, b = i0 * ny + j0, i1 * ny + j1
            f.append((start + a, start + b, top + b, top + a))

    build("cloth", [(2, cloth)])
    for obj in made:
        tidy_normals(obj)
    return made
