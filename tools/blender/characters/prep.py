"""Imports a Tripo rigged GLB and turns it into the contract skeleton.

Blender axes while authoring: the character faces -Y, +X is its left, +Z is up.
The glTF exporter turns that into three.js axes (faces +Z, +X left, +Y up).
"""

import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

SIDES = (("L", ".L"), ("R", ".R"))

CORE = {
    "Hip": "Hips",
    "Pelvis": "Pelvis",
    "Waist": "Spine",
    "Spine01": "Spine1",
    "Spine02": "Chest",
    "NeckTwist01": "Neck",
    "Head": "Head",
}
LIMB = {
    "Clavicle": "Shoulder",
    "Upperarm": "UpperArm",
    "Forearm": "LowerArm",
    "Hand": "Hand",
    "Thigh": "UpperLeg",
    "Calf": "LowerLeg",
    "Foot": "Foot",
    "ToeBase": "Toe",
}
FINGERS = ("Thumb", "Index", "Mid", "Ring", "Pinky")


def bone_map():
    names = dict(CORE)
    for src, dst in SIDES:
        for a, b in LIMB.items():
            names[f"{src}_{a}"] = b + dst
        for finger in FINGERS:
            for i in (1, 2, 3):
                names[f"{src}_{finger}{i}"] = f"{finger}{i}{dst}"
    return names


def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == "ARMATURE")
    body = next(o for o in new if o.type == "MESH" and o.parent == arm)
    for o in new:
        if o not in (arm, body):
            bpy.data.objects.remove(o, do_unlink=True)
    return arm, body


def vertex_array(body):
    co = np.empty(len(body.data.vertices) * 3, dtype=np.float32)
    body.data.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def normalise(arm, body, height):
    """Faces -Y, stands `height` tall, origin between the feet on the ground."""
    bones = arm.data.bones
    forward = Vector((0, 0, 0))
    for side in ("L", "R"):
        forward += bones[f"{side}_ToeBase"].head_local - bones[f"{side}_Foot"].head_local
    forward.z = 0
    forward.normalize()
    turn = Matrix.Rotation(-math.pi / 2 - math.atan2(forward.y, forward.x), 4, "Z")
    co = vertex_array(body)
    low, high = float(co[:, 2].min()), float(co[:, 2].max())
    scale = Matrix.Scale(height / (high - low), 4)
    first = scale @ turn @ Matrix.Translation((0, 0, -low))
    body.data.transform(first)
    arm.data.transform(first)
    co = vertex_array(body)
    soles = co[co[:, 2] < 0.05]
    centre = (soles.min(0) + soles.max(0)) / 2
    shift = Matrix.Translation((-centre[0], -centre[1], 0))
    body.data.transform(shift)
    arm.data.transform(shift)
    body.data.update()
    left = arm.data.bones["L_Thigh"].head_local.x
    if left < 0:
        raise RuntimeError("left thigh ended up on -X, the source faces the wrong way")


def merge_group(body, src, dst):
    groups = body.vertex_groups
    if src not in groups:
        return
    source = groups[src]
    target = groups.get(dst) or groups.new(name=dst)
    index = source.index
    for v in body.data.vertices:
        for g in v.groups:
            if g.group == index and g.weight > 0:
                target.add([v.index], g.weight, "ADD")
    groups.remove(source)


def retarget_names(arm, body):
    """Renames to the contract, drops helper bones, returns the eye positions."""
    names = bone_map()
    eyes = {}
    for side in ("L", "R"):
        bone = arm.data.bones.get(f"{side}_Eye")
        if bone:
            eyes[side] = bone.head_local.copy()

    kept = set(names)
    for bone in arm.data.bones:
        if bone.name in kept:
            continue
        ancestor = bone.parent
        while ancestor and ancestor.name not in kept:
            ancestor = ancestor.parent
        if ancestor:
            merge_group(body, bone.name, ancestor.name)
        elif bone.name in body.vertex_groups:
            merge_group(body, bone.name, "Hip")

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    edit = arm.data.edit_bones
    edit["Head"].parent = edit["NeckTwist01"]
    for bone in list(edit):
        if bone.name not in kept:
            edit.remove(bone)
    for bone in edit:
        bone.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")

    for old, new in names.items():
        arm.data.bones[old].name = new
    for group in body.vertex_groups:
        if group.name in names:
            group.name = names[group.name]
    for pose_bone in arm.pose.bones:
        pose_bone.rotation_mode = "QUATERNION"
    return eyes


def shape_bones(arm):
    """Points every bone at its main child so the rig reads cleanly in Blender."""
    chain = {
        "Hips": "Spine", "Spine": "Spine1", "Spine1": "Chest", "Chest": "Neck", "Neck": "Head",
    }
    for _, s in SIDES:
        chain.update({
            "Shoulder" + s: "UpperArm" + s, "UpperArm" + s: "LowerArm" + s,
            "LowerArm" + s: "Hand" + s, "Hand" + s: "Mid1" + s,
            "UpperLeg" + s: "LowerLeg" + s, "LowerLeg" + s: "Foot" + s, "Foot" + s: "Toe" + s,
        })
        for finger in FINGERS:
            chain[f"{finger}1{s}"] = f"{finger}2{s}"
            chain[f"{finger}2{s}"] = f"{finger}3{s}"
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    edit = arm.data.edit_bones
    for name, child in chain.items():
        bone, target = edit[name], edit[child]
        if (target.head - bone.head).length > 1e-4:
            bone.tail = target.head
    for bone in edit:
        if bone.name not in chain and bone.parent:
            direction = (bone.head - bone.parent.head).normalized()
            if bone.name == "Head":
                direction = Vector((0, 0, 1))
            if bone.name.startswith("Toe"):
                direction = Vector((0, -1, 0))
            length = 0.16 if bone.name == "Head" else max(0.02, (bone.head - bone.parent.head).length * 0.8)
            if bone.name.startswith("Toe"):
                length = 0.07
            bone.tail = bone.head + direction * length
    bpy.ops.object.mode_set(mode="OBJECT")


def add_twist_bones(arm, body):
    """One twist bone per arm segment, with the segment's weights ramped onto it."""
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    edit = arm.data.edit_bones
    spans = {}
    for _, s in SIDES:
        for seg, child in (("UpperArm", "LowerArm"), ("LowerArm", "Hand")):
            parent = edit[seg + s]
            end = edit[child + s].head.copy()
            start = parent.head.copy()
            twist = edit.new(seg + "Twist" + s)
            twist.head = start.lerp(end, 0.5)
            twist.tail = end
            twist.roll = parent.roll
            twist.parent = parent
            spans[seg + s] = (start, end)
    bpy.ops.object.mode_set(mode="OBJECT")

    co = vertex_array(body)
    for name, (start, end) in spans.items():
        group = body.vertex_groups.get(name)
        if group is None:
            continue
        twist = body.vertex_groups.new(name=name.replace(".", "Twist."))
        axis = np.array(end - start)
        length = float(np.linalg.norm(axis))
        axis /= length
        base = np.array(start)
        index = group.index
        for v in body.data.vertices:
            for g in v.groups:
                if g.group != index or g.weight <= 0:
                    continue
                t = float(np.dot(co[v.index] - base, axis)) / length
                k = min(1.0, max(0.0, (t - 0.12) / 0.76))
                k = k * k * (3 - 2 * k)
                if k > 0.004:
                    weight = g.weight
                    group.add([v.index], weight * (1 - k), "REPLACE")
                    twist.add([v.index], weight * k, "REPLACE")
                break


def clean_weights(body):
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    body.select_set(False)


def prepare(path, height):
    arm, body = load(path)
    normalise(arm, body, height)
    eyes = retarget_names(arm, body)
    shape_bones(arm)
    add_twist_bones(arm, body)
    clean_weights(body)
    return arm, body, eyes


def crown_height(body):
    return float(vertex_array(body)[:, 2].max())


def triangle_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def detail_weights(body, seam=1.0):
    """0..1 per vertex: the face, the hands and the UV island borders, where a collapse shows first."""
    mesh = body.data
    n = len(mesh.vertices)
    keep = np.zeros(n)
    wanted = {}
    for group in body.vertex_groups:
        stem = group.name.split(".")[0]
        if stem == "Head":
            wanted[group.index] = 0.7
        elif stem == "Hand" or stem.rstrip("123") in FINGERS:
            wanted[group.index] = 1.0
    for v in mesh.vertices:
        keep[v.index] = min(1.0, sum(g.weight * wanted[g.group] for g in v.groups if g.group in wanted))
    if seam > 0:
        loops = len(mesh.loops)
        uv = np.empty(loops * 2, dtype=np.float32)
        mesh.uv_layers.active.data.foreach_get("uv", uv)
        owner = np.empty(loops, dtype=np.int32)
        mesh.loops.foreach_get("vertex_index", owner)
        uv = uv.reshape(-1, 2)
        low = np.full((n, 2), np.inf)
        high = np.full((n, 2), -np.inf)
        np.minimum.at(low, owner, uv)
        np.maximum.at(high, owner, uv)
        split = ((high - low).max(axis=1) > 1e-5)
        keep = np.maximum(keep, split * seam)
    return keep


def weld(body):
    """The source mesh is cut open along every UV island border. Joins it back into one surface (the UVs
    stay per face corner), so a collapse cannot pull the islands apart."""
    mesh = body.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    before = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(mesh)
    after = len(bm.verts)
    bm.free()
    mesh.update()
    return before - after


def reduce(body, triangles, guard=4.0):
    """Collapses the body to `triangles`, taking them from cloth before the face, hands and UV borders."""
    count = triangle_count(body)
    if count <= triangles:
        return count
    print("WELD", weld(body), "vertices joined")
    keep = detail_weights(body)
    loose = "_loose"
    group = body.vertex_groups.new(name=loose)
    for index in np.nonzero(keep < 0.999)[0]:
        group.add([int(index)], float(1.0 - keep[index]), "REPLACE")
    modifier = body.modifiers.new("Reduce", "DECIMATE")
    modifier.decimate_type = "COLLAPSE"
    modifier.ratio = triangles / count
    modifier.use_collapse_triangulate = True
    modifier.vertex_group = loose
    modifier.vertex_group_factor = guard
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    bpy.ops.object.modifier_move_to_index(modifier="Reduce", index=0)
    bpy.ops.object.modifier_apply(modifier="Reduce")
    body.select_set(False)
    body.vertex_groups.remove(body.vertex_groups[loose])
    clean_weights(body)
    return triangle_count(body)


def clearances(arm, body, limbs):
    """How far the sleeve, palm and finger pads stand off their bones, so hands can rest on a surface."""
    co = vertex_array(body).astype(np.float64)
    names = [g.name for g in body.vertex_groups]
    n = len(co)
    weights = {}

    def weight(name):
        if name not in weights:
            w = np.zeros(n)
            if name in names:
                index = names.index(name)
                for v in body.data.vertices:
                    for g in v.groups:
                        if g.group == index:
                            w[v.index] = g.weight
            weights[name] = w
        return weights[name]

    bones = arm.data.bones
    cuffs, wrists, flats, backs, palms, pads = [], [], [], [], [], []
    for key in ("L", "R"):
        s = "." + key
        a, b = np.array(bones["LowerArm" + s].head_local), np.array(bones["Hand" + s].head_local)
        axis = (b - a) / np.linalg.norm(b - a)
        fore = (weight("LowerArm" + s) + weight("LowerArmTwist" + s)) > 0.5
        t = (co - a) @ axis / np.linalg.norm(b - a)
        radial = np.linalg.norm((co - a) - np.outer((co - a) @ axis, axis), axis=1)
        pick = fore & (t > 0.3) & (t < 0.75)
        if pick.any():
            cuffs.append(float(np.percentile(radial[pick], 92)))
        normal = np.array(limbs["arm_" + key]["palm"])
        pick = ((weight("LowerArm" + s) + weight("LowerArmTwist" + s) + weight("Hand" + s)) > 0.5) & (t > 0.85) & (t < 1.02)
        if pick.any():
            wrists.append(float(np.percentile(radial[pick], 92)))
            flats.append(float(np.percentile((co[pick] - b) @ normal, 92)))
            backs.append(float(np.percentile(-((co[pick] - b) @ normal), 92)))
        hand = weight("Hand" + s) > 0.5
        if hand.any():
            palms.append(float(np.percentile((co[hand] - b) @ normal, 95)))
        for finger in ("Index", "Mid", "Ring"):
            for i in (2, 3):
                bone = bones[f"{finger}{i}{s}"]
                p, q = np.array(bone.head_local), np.array(bone.tail_local)
                d = (q - p) / np.linalg.norm(q - p)
                own = weight(bone.name) > 0.5
                if own.any():
                    rel = co[own] - p
                    pads.append(float(np.percentile(np.linalg.norm(rel - np.outer(rel @ d, d), axis=1), 85)))
    return {
        "cuff": max(cuffs) if cuffs else 0.04,
        "wrist": max(wrists) if wrists else 0.035,
        "wrist_flat": max(flats) if flats else 0.025,
        "wrist_back": max(backs) if backs else 0.025,
        "palm": max(palms) if palms else 0.02,
        "pad": max(0.007, float(np.median(pads))) if pads else 0.011,
    }
