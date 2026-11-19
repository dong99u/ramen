"""Looks at the exported GLBs: imports each into an empty scene with proxy furniture, renders
contact sheets of every clip plus stills and morph close-ups, and measures the contract numbers.

Usage: tools/blender/run.sh tools/blender/characters/verify.py [names...] [--dir DIR] [--out DIR]
       [--clips a,b] [--no-stills] [--side] [--numbers]
Names are owner, guest_a to guest_d and their <name>_low files.
"""

import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)

import bpy
import numpy as np
from mathutils import Matrix, Vector

import stage

FPS = 30
CONTRACT = json.load(open(os.path.join(ROOT, "shared", "contract.json")))
SEATED = ("sit_idle", "eat", "sip", "satisfied", "sit_down", "stand_up")
OWNER_COUNTER = ("idle", "wipe", "greet", "serve", "bow")
OWNER_STOVE = ("cook", "plate")
OWNER_CARRY = ("plate", "serve", "walk", "sidestep_L", "sidestep_R")
STRIDE = {
    "guest": {"walk": (1.25, 1)},
    "owner": {"walk": (1.0, 1), "walk_free": (1.0, 1), "sidestep_L": (0.6, 0), "sidestep_R": (0.6, 0),
              "sidestep_free_L": (0.6, 0), "sidestep_free_R": (0.6, 0)},
}
TIMES = {
    "eat": [0, 0.3, 0.5, 0.8, 1.2, 1.6, 2.0, 2.6],
    "sip": [0, 0.35, 0.7, 0.95, 1.5, 2.1, 2.6, 3.0],
    "serve": [0, 0.4, 0.75, 1.0, 1.2, 1.45, 1.7, 2.0],
}
BOWL_RADIUS, BOWL_RIM = 0.109, 0.092


def step(a, b, x):
    s = min(1.0, max(0.0, (x - a) / (b - a)))
    return s * s * (3 - 2 * s)


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=path)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    sockets = {o.name: o for o in bpy.data.objects if o.name.startswith("socket_")}
    actions = {}
    for action in bpy.data.actions:
        name = action.name.split("_Rig")[0]
        actions[name] = action
    return arm, meshes, sockets, actions


def play(arm, action):
    data = arm.animation_data or arm.animation_data_create()
    for track in list(data.nla_tracks):
        data.nla_tracks.remove(track)
    data.action = action
    if action is not None:
        slot = next((s for s in action.slots if s.target_id_type in ("OBJECT", "UNSPECIFIED")), None)
        if slot is not None:
            data.action_slot = slot


def set_time(t):
    frame = t * FPS
    bpy.context.scene.frame_set(int(math.floor(frame)), subframe=frame - math.floor(frame))
    bpy.context.view_layer.update()


def bowl_proxy(name="proxy_bowl"):
    bpy.ops.mesh.primitive_cone_add(radius1=0.05, radius2=BOWL_RADIUS, depth=BOWL_RIM, vertices=32)
    obj = bpy.context.object
    obj.name = name
    obj.data.transform(Matrix.Translation((0, 0, BOWL_RIM / 2)))
    obj.data.materials.append(stage.material("P_bowl_" + name, (0.86, 0.84, 0.8), 0.3))
    return obj


def sticks_proxy(socket):
    made = []
    mat = stage.material("P_sticks", (0.75, 0.2, 0.12), 0.5)
    for side in (-0.004, 0.004):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.0036, depth=0.225, vertices=8)
        obj = bpy.context.object
        obj.data.transform(Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Translation((0, 0, -0.0375)))
        obj.data.transform(Matrix.Translation((side, 0, 0)))
        obj.data.materials.append(mat)
        obj.parent = socket
        made.append(obj)
    return made


def sip_bowl(t, mouth):
    """The client's bowl path for a sip, in Blender axes with the guest facing -Y."""
    lift = min(step(0, 0.95, t), 1 - step(2.1, 2.9, t))
    drink = step(0.475, 1.3, t) * (1 - step(1.9, 2.75, t))
    rest = Vector((0, -stage.BOWL_AHEAD, stage.COUNTER_TOP))
    up = Vector((0, 0, 1))
    toward = mouth - rest
    toward.z = 0
    toward.normalize()
    rot = Matrix.Rotation((0.2 + 0.36 * drink) * lift, 3, up.cross(toward))
    rim = rot @ (toward * BOWL_RADIUS * 0.96 + up * BOWL_RIM)
    m = rot.to_4x4()
    m.translation = rest.lerp(mouth - rim, lift)
    return m


def hands_bowl(sockets):
    a = sockets["socket_hand_L"].matrix_world.translation
    b = sockets["socket_hand_R"].matrix_world.translation
    p = (a + b) / 2 if (a - b).length < 0.36 else a.copy()
    p.z -= 0.03
    return Matrix.Translation(p)


def skinned_points(meshes, with_owner=False):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    out, owners = [], []
    for obj in meshes:
        if obj.name.startswith("proxy") or obj.parent is None:
            continue
        evaluated = obj.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        co = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
        mesh.vertices.foreach_get("co", co)
        world = np.array(evaluated.matrix_world, dtype=np.float32)
        co = co.reshape(-1, 3) @ world[:3, :3].T + world[:3, 3]
        out.append(co)
        if with_owner:
            names = [g.name for g in obj.vertex_groups]
            for v in obj.data.vertices:
                best = max(v.groups, key=lambda g: g.weight, default=None)
                owners.append(f"{obj.name}:{names[best.group]}" if best else obj.name)
        evaluated.to_mesh_clear()
    points = np.concatenate(out)
    return (points, owners) if with_owner else points


def bone_point(arm, name, tail=False):
    bone = arm.pose.bones[name]
    return arm.matrix_world @ (bone.tail if tail else bone.head)


def measure(name, role, arm, meshes, sockets, actions):
    numbers = {}
    play(arm, None)
    for bone in arm.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    body = next(o for o in meshes if o.name == "Body")
    co = skinned_points([body])
    numbers["height"] = round(float(co[:, 2].max() - co[:, 2].min()), 4)
    numbers["ground"] = round(float(co[:, 2].min()), 4)
    mouth = sockets["socket_mouth"].matrix_world
    head = bone_point(arm, "Head")
    numbers["faces_minus_y_blender"] = round(float((mouth.translation - head).normalized().y), 3)
    numbers["mouth_plus_z_gltf_out_of_face"] = round(float((mouth.to_3x3() @ Vector((0, 1, 0))).y), 3)
    ankles = (bone_point(arm, "Foot.L") + bone_point(arm, "Foot.R")) / 2
    numbers["origin_between_feet"] = [round(ankles.x, 3), round(ankles.y, 3)]
    crown = float(co[:, 2].max())
    numbers["head_top_above_crown"] = round(sockets["socket_head_top"].matrix_world.translation.z - crown, 3)
    limits = stage.COUNTER_TOP, stage.COUNTER_EDGE if role == "guest" else stage.OWNER_COUNTER_EDGE

    _, owners = skinned_points(meshes, with_owner=True)

    def through_counter(clip, samples=16):
        action = actions[clip]
        play(arm, action)
        start, end = action.frame_range
        worst, who = 0.0, ""
        behind = limits[1] + (stage.COUNTER_OVERHANG if role == "guest" else 0.012)
        for i in range(samples + 1):
            set_time((start + (end - start) * i / samples) / FPS)
            p = skinned_points(meshes)
            in_slab = (p[:, 1] < -limits[1]) & (p[:, 2] < limits[0]) & (p[:, 2] > limits[0] - 0.15)
            depth = np.where(in_slab, np.minimum(limits[0] - p[:, 2], -limits[1] - p[:, 1]), 0.0)
            in_panel = (p[:, 1] < -behind) & (p[:, 2] <= stage.COUNTER_UNDER)
            depth = np.maximum(depth, np.where(in_panel, -behind - p[:, 1], 0.0))
            index = int(depth.argmax())
            if depth[index] > worst:
                worst, who = float(depth[index]), owners[index]
        return [round(worst * 1000, 1), who]

    for clip in (SEATED[:4] if role == "guest" else OWNER_COUNTER):
        numbers[f"{clip}_into_counter_mm"] = through_counter(clip)

    def slide(clip):
        action = actions[clip]
        play(arm, action)
        start, end = action.frame_range
        seen = {n: [] for n in ("Foot.L", "Foot.R", "Toe.L", "Toe.R")}
        for frame in range(int(start), int(end) + 1, 3):
            set_time(frame / FPS)
            for n in seen:
                seen[n].append(np.array(bone_point(arm, n)))
        return round(max(float(np.ptp(np.array(v), axis=0).max()) for v in seen.values()) * 1000, 2)

    numbers["idle_foot_slide_mm"] = slide("idle")

    def planted(clip, axis):
        """Speed of the sole vertices while they are on the ground, and how far they drift from it."""
        action = actions[clip]
        play(arm, action)
        start, end = action.frame_range
        names = [g.name for g in body.vertex_groups]
        feet = {i for i, n in enumerate(names) if n.split(".")[0] in ("Foot", "Toe")}
        sole = np.array([bool(v.groups) and max(v.groups, key=lambda g: g.weight).group in feet for v in body.data.vertices])
        sub = 4
        dt = 1 / (FPS * sub)
        frames = []
        for i in range(int(round((end - start) * sub)) + 1):
            set_time(start / FPS + i * dt)
            frames.append(skinned_points([body])[sole])
        floor = min(float(f[:, 2].min()) for f in frames) + 0.008
        speeds = []
        for a, b in zip(frames, frames[1:]):
            down = (a[:, 2] < floor) & (b[:, 2] < floor)
            still = np.abs(b[:, 2] - a[:, 2]) < 0.0004
            for side in (a[:, 0] > 0, a[:, 0] < 0):
                pick = down & still & side
                if pick.sum() >= 3:
                    speeds.append(abs(float(np.median(b[pick, axis] - a[pick, axis]))) / dt)
        if not speeds:
            raise RuntimeError(f"{name}: no sole vertex stays on the ground in {clip}")
        speeds = np.array(speeds)
        return [round(float(np.median(speeds)), 3), round(float(np.percentile(speeds, 10)), 3), round(float(np.percentile(speeds, 90)), 3)]

    for clip, (speed, axis) in STRIDE[role].items():
        numbers[f"{clip}_planted_sole_speed_median_p10_p90"] = planted(clip, axis)
        numbers[f"{clip}_stride_speed"] = speed
    if role == "guest":
        numbers["shiver_foot_slide_mm"] = slide("shiver")
        play(arm, actions["eat"])
        noodles = Vector((0, -stage.BOWL_AHEAD, stage.COUNTER_TOP + 0.07))
        set_time(0.5)
        grip = sockets["socket_hand_R"].matrix_world.translation
        numbers["eat_0.5s_grip_to_noodles"] = round((grip - noodles).length, 3)
        numbers["eat_0.5s_grip_above_rim"] = round(grip.z - (stage.COUNTER_TOP + BOWL_RIM), 3)
        set_time(1.2)
        grip = sockets["socket_hand_R"].matrix_world.translation
        lips = sockets["socket_mouth"].matrix_world.translation
        numbers["eat_1.2s_grip_to_mouth"] = round((grip - lips).length, 3)
        numbers["eat_1.2s_mouth_ahead_up"] = [round(-lips.y, 3), round(lips.z, 3)]
        play(arm, actions["sip"])
        worst = 0.0
        for t in (0.5, 0.95, 1.3, 1.7, 2.1, 2.5):
            set_time(t)
            bowl = sip_bowl(t, sockets["socket_mouth"].matrix_world.translation.copy())
            for key in ("socket_hand_L", "socket_hand_R"):
                local = bowl.inverted() @ sockets[key].matrix_world.translation
                radius = 0.048 + (BOWL_RADIUS - 0.048) * min(1, max(0, local.z / BOWL_RIM)) ** 0.75
                worst = max(worst, abs(math.hypot(local.x, local.y) - radius - 0.0))
        numbers["sip_palm_off_bowl_side_max"] = round(worst, 3)
        set_time(1.5)
        numbers["sip_1.5s_mouth_height"] = round(sockets["socket_mouth"].matrix_world.translation.z, 3)
    else:
        names = [g.name for g in body.vertex_groups]
        hands = {i for i, n in enumerate(names) if n.split(".")[0] == "Hand" or n.split(".")[0].rstrip("123") in ("Thumb", "Index", "Mid", "Ring", "Pinky")}
        hand = np.array([bool(v.groups) and max(v.groups, key=lambda g: g.weight).group in hands for v in body.data.vertices])
        for clip in ("idle", "wipe"):
            action = actions[clip]
            play(arm, action)
            start, end = action.frame_range
            low, far = [], []
            for i in range(13):
                set_time((start + (end - start) * i / 12) / FPS)
                p = skinned_points([body])[hand]
                low.append(float(p[:, 2].min()))
                far.append(float((-p[:, 1]).max()))
            numbers[f"{clip}_hands_above_counter_mm"] = [round((min(low) - limits[0]) * 1000, 1), round((max(low) - limits[0]) * 1000, 1)]
            numbers[f"{clip}_fingertips_ahead_max"] = round(max(far), 3)
        numbers["bowl_rim_ahead_min"] = round(stage.OWNER_BOWL_AHEAD - BOWL_RADIUS, 3)
        play(arm, actions["serve"])
        set_time(1.0)
        bowl = hands_bowl(sockets).translation
        numbers["serve_1.0s_bowl_base_height"] = round(bowl.z, 3)
        numbers["serve_1.0s_bowl_ahead"] = round(-bowl.y, 3)
        hands = (sockets["socket_hand_L"].matrix_world.translation - sockets["socket_hand_R"].matrix_world.translation).length
        numbers["serve_1.0s_hands_apart"] = round(hands, 3)
    play(arm, None)
    return numbers


def furniture_for(role, clip):
    if role == "guest":
        return stage.guest_furniture() if clip in SEATED else []
    if clip in OWNER_COUNTER:
        return stage.owner_furniture()
    if clip in OWNER_STOVE:
        return stage.stove_furniture()
    return []


def view_for(role, clip, side=False):
    if role == "guest":
        if clip in SEATED:
            return (88, 6, 3.4, (0, -0.25, 0.95), 70) if side else (-52, 18, 3.3, (0, -0.3, 1.05), 70)
        return (-35, 8, 4.0, (0, 0, 0.88), 70)
    if side:
        return (88, 6, 3.8, (0, -0.35, 0.95), 70)
    if clip.startswith("sidestep"):
        return (-8, 8, 4.1, (0, 0, 0.9), 70)
    return (-38, 14, 3.9, (0, -0.35, 1.05), 70) if clip in OWNER_COUNTER + OWNER_STOVE else (-35, 8, 4.1, (0, 0, 0.9), 70)


def render_clip(name, role, clip, arm, sockets, action, out, side=False, under=None):
    """`under` is the clip a layered clip plays on top of, with the name its furniture comes from."""
    items = furniture_for(role, under[0] if under else clip)
    if under:
        play(arm, under[1])
        set_time(0)
    extra = []
    if role == "guest" and clip in ("eat", "sit_idle"):
        extra += sticks_proxy(sockets["socket_hand_R"])
    bowl = None
    if (role == "guest" and clip == "sip") or (role == "owner" and clip in OWNER_CARRY):
        bowl = bowl_proxy("proxy_carried")
        extra.append(bowl)
        for item in items:
            if item.name == "bowl":
                item.hide_render = True
    if role == "owner" and clip in ("plate", "serve"):
        for item in items:
            if item.name == "bowl_spot":
                item.hide_render = clip == "plate"
    play(arm, action)
    start, end = action.frame_range
    loop = CONTRACT["clips"][role].get(clip, {}).get("loop", False)
    count = 4 if side else 8
    times = TIMES.get(clip)
    if times is None or side:
        span = (end - start) / FPS
        times = [span * i / (count if loop else count - 1) for i in range(count)]
        if side and clip in TIMES:
            times = TIMES[clip][1:8:2]
    camera = bpy.context.scene.camera
    stage.aim(camera, *view_for(role, under[0] if under else clip, side))
    paths = []
    for i, t in enumerate(times):
        set_time(t)
        if bowl is not None:
            if role == "guest":
                bowl.matrix_world = sip_bowl(t, sockets["socket_mouth"].matrix_world.translation.copy())
            else:
                held = clip != "serve" or t <= 1.0
                bowl.matrix_world = hands_bowl(sockets) if held else Matrix.Translation((0, -stage.OWNER_BOWL_AHEAD, stage.COUNTER_TOP))
        path = f"{out}.{i:02d}.png"
        stage.render(path)
        paths.append(path)
    stage.sheet(paths, 4, out)
    for obj in items + extra:
        bpy.data.objects.remove(obj, do_unlink=True)


def render_stills(name, role, arm, meshes, sockets, actions, out):
    play(arm, None)
    for bone in arm.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    set_time(0)
    camera = bpy.context.scene.camera
    paths = []
    for i, azimuth in enumerate((0, 90, 180, -40)):
        stage.aim(camera, azimuth, 6, 4.3, (0, 0, 0.88), 70)
        path = f"{out}_stills.{i}.png"
        stage.render(path)
        paths.append(path)
    stage.sheet(paths, 4, f"{out}_stills.jpg")

    mouth = sockets["socket_mouth"].matrix_world.translation
    target = (mouth.x, mouth.y + 0.06, mouth.z + 0.045)
    keyed = [o for o in meshes if o.data.shape_keys]
    paths = []

    def shots(tag):
        for i, azimuth in enumerate((0, -42)):
            stage.aim(camera, azimuth, 2, 0.82, target, 85)
            path = f"{out}_face.{tag}.{i}.png"
            stage.render(path)
            paths.append(path)

    def set_morph(morph, value):
        for obj in keyed:
            block = obj.data.shape_keys.key_blocks.get(morph)
            if block is not None:
                block.value = value

    scene = bpy.context.scene
    previous = scene.render.resolution_x, scene.render.resolution_y
    scene.render.resolution_x, scene.render.resolution_y = 440, 440
    shots("rest")
    for morph in CONTRACT["nodes"]["character"]["morphs"]:
        set_morph(morph, 1.0)
        shots(morph)
        set_morph(morph, 0.0)
    set_morph("smile", 1.0)
    set_morph("mouth_open", 0.6)
    shots("smile_open")
    set_morph("smile", 0.0)
    set_morph("mouth_open", 0.0)
    stage.sheet(paths, 4, f"{out}_face.jpg")
    scene.render.resolution_x, scene.render.resolution_y = previous


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    option = lambda flag, default: args[args.index(flag) + 1] if flag in args else default
    models = option("--dir", os.path.join(ROOT, "public", "models"))
    out = option("--out", os.path.join(ROOT, "assets-src", "renders", "characters"))
    only = option("--clips", "")
    only = only.split(",") if only else None
    known = [n + s for n in ("owner", "guest_a", "guest_b", "guest_c", "guest_d") for s in ("", "_low")]
    names = [a for a in args if a in known] or known
    os.makedirs(out, exist_ok=True)
    report_path = os.path.join(out, "report.json")
    report = json.load(open(report_path)) if os.path.exists(report_path) else {}
    for name in names:
        role = "owner" if name.startswith("owner") else "guest"
        arm, meshes, sockets, actions = load(os.path.join(models, name + ".glb"))
        missing = [c for c in CONTRACT["clips"][role] if c not in actions]
        if missing:
            raise RuntimeError(f"{name}: clips missing after import: {missing} (have {sorted(actions)})")
        stage.reset((420, 560), 16)
        stage.ground()
        stage.lights()
        stage.make_camera()
        if "--no-numbers" not in args:
            numbers = measure(name, role, arm, meshes, sockets, actions)
            report[name] = numbers
            print("NUMBERS", name, json.dumps(numbers))
        if "--numbers" in args:
            continue
        if "--no-stills" not in args and (not only or "stills" in only):
            render_stills(name, role, arm, meshes, sockets, actions, os.path.join(out, name))
        for clip in CONTRACT["clips"][role]:
            if only and clip not in only:
                continue
            if clip == "wave":
                for base in ("idle", "sit_idle"):
                    tag = "wave" if base == "idle" else "wave_seated"
                    render_clip(name, role, clip, arm, sockets, actions[clip], os.path.join(out, f"{name}_{tag}.jpg"), under=(base, actions[base]))
                continue
            render_clip(name, role, clip, arm, sockets, actions[clip], os.path.join(out, f"{name}_{clip}.jpg"))
            if "--side" in args and (clip in SEATED or (role == "owner" and clip in OWNER_COUNTER + OWNER_STOVE)):
                render_clip(name, role, clip, arm, sockets, actions[clip], os.path.join(out, f"{name}_{clip}_side.jpg"), side=True)
        print("RENDERED", name)
    with open(report_path, "w") as handle:
        json.dump(report, handle, indent=1)
        handle.write("\n")


main()
