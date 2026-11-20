"""Samples the clip tables in clips.py through the solver and writes Blender actions."""

import copy
import math

import bpy
from mathutils import Vector

import clips
from solver import ARM_BONES, FINGERS, LEG_BONES, SIDE, TORSO_BONES, to_blender

FPS = 30
TORSO_FIELDS = ("pelvis", "spine", "chest", "neck", "head")


def hand_kind(hand):
    return next((k for k in ("grip", "tool", "fingers") if k in hand), None)


def merge(base, over):
    out = copy.deepcopy(base)
    if "at" in over and "upper" in out:
        for key in ("upper", "fore", "lower"):
            out.pop(key, None)
    if "upper" in over and "at" in out:
        for key in ("at", "space", "effector"):
            out.pop(key, None)
    for key, value in over.items():
        if key == "hand" and isinstance(value, dict) and hand_kind(value) not in (None, hand_kind(out.get(key) or {})):
            out[key] = copy.deepcopy(value)
        elif isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = merge(out[key], value)
        else:
            out[key] = copy.deepcopy(value)
    return out


def split_sides(pose):
    pose = copy.deepcopy(pose)
    for both, sides in (("arms", ("arm_L", "arm_R")), ("legs", ("leg_L", "leg_R"))):
        if both in pose:
            shared = pose.pop(both)
            for side in sides:
                pose[side] = merge(shared, pose.get(side, {}))
    return pose


def expand(pose):
    """Resolves `base` chains and the `arms` / `legs` shorthands into per-side entries."""
    if isinstance(pose, str):
        pose = clips.POSES[pose]
    own = split_sides({k: v for k, v in pose.items() if k != "base"})
    if "base" in pose:
        own = merge(expand(pose["base"]), own)
    for side in ("arm_L", "arm_R", "leg_L", "leg_R"):
        own.setdefault(side, {})
    return own


def ease(kind, s):
    if kind == "linear":
        return s
    if kind == "in":
        return s * s
    if kind == "out":
        return 1 - (1 - s) * (1 - s)
    if kind == "snap":
        return 1 - (1 - s) ** 3
    if kind == "soft":
        return s * s * s * (s * (s * 6 - 15) + 10)
    return s * s * (3 - 2 * s)


LEAN_FIELDS = ("hips_rot", "spine", "chest")
HANGING = {side: [(1.0, {})] for side in ("arm_L", "arm_R", "leg_L", "leg_R")}


def torso_of(pose, skeleton):
    hips = pose.get("hips", {})
    rest = skeleton.pelvis_centre
    if "at" in hips:
        centre = to_blender(hips["at"])
    else:
        shift = hips.get("shift", (0, 0, 0))
        centre = rest + to_blender((shift[0], shift[1] - hips.get("drop", 0.0), shift[2]))
        if "height" in hips:
            centre.z = rest.z * hips["height"]
    out = {"pelvis_at": centre, "hips_rot": tuple(hips.get("rot", (0, 0, 0)))}
    for field in TORSO_FIELDS:
        out[field] = tuple(pose.get(field, (0, 0, 0)))
    if "mouth_height" in pose:
        out = lean_to(out, pose["mouth_height"], skeleton)
    return out


def lean_to(torso, height, skeleton):
    """Scales the forward lean until the mouth sits at `height`, so one pose fits every body."""
    _leans = skeleton.__dict__.setdefault("leans", {})
    key = (height, repr(sorted((k, tuple(v)) for k, v in torso.items())))
    if key not in _leans:
        def leaned(factor):
            out = dict(torso)
            for field in LEAN_FIELDS:
                out[field] = (torso[field][0] * factor,) + tuple(torso[field][1:])
            return out

        def mouth(factor):
            skeleton.evaluate(leaned(factor), HANGING)
            return skeleton.last_anchors["mouth"][0].z

        low, high = 0.2, 1.9
        for _ in range(14):
            middle = (low + high) / 2
            if mouth(middle) > height:
                low = middle
            else:
                high = middle
        _leans[key] = leaned((low + high) / 2)
    return dict(_leans[key])


def blend_torso(a, b, s):
    out = {"pelvis_at": a["pelvis_at"].lerp(b["pelvis_at"], s)}
    for field in ("hips_rot",) + TORSO_FIELDS:
        out[field] = tuple(a[field][i] + (b[field][i] - a[field][i]) * s for i in range(3))
    return out


def add(torso, field, delta):
    torso[field] = tuple(torso[field][i] + delta[i] for i in range(3))


def wave(t, period, phase=0.0):
    return math.sin(2 * math.pi * (t / period + phase))


def layer_breath(t, duration, torso, limbs, p, skeleton):
    k = wave(t, p.get("period", duration), p.get("phase", 0.0)) * p.get("amp", 1.0)
    add(torso, "chest", (-1.3 * k, 0, 0))
    add(torso, "spine", (0.5 * k, 0, 0))
    add(torso, "neck", (0.5 * k, 0, 0))
    add(torso, "head", (0.35 * k, 0, 0))
    for side in ("arm_L", "arm_R"):
        limbs[side] = [(w, {**spec, "shrug": spec.get("shrug", 0.0) + 1.1 * k}) for w, spec in limbs[side]]


def layer_sway(t, duration, torso, limbs, p, skeleton):
    k = wave(t, p.get("period", duration), p.get("phase", 0.0))
    k2 = wave(t, p.get("period", duration) / 2, p.get("phase", 0.0) + 0.13)
    x = p.get("x", 0.012)
    torso["pelvis_at"] = torso["pelvis_at"] + Vector((x * k, 0, -abs(x) * 0.12 * k2))
    add(torso, "hips_rot", (0, p.get("yaw", 0.0) * k, -p.get("roll", 1.0) * k))
    add(torso, "spine", (0, -p.get("yaw", 0.0) * 0.5 * k, p.get("roll", 1.0) * 0.9 * k))
    add(torso, "head", (0.4 * k2, 0, -p.get("roll", 1.0) * 0.25 * k))


def layer_tremble(t, duration, torso, limbs, p, skeleton):
    amp = p.get("amp", 1.0)
    fast = wave(t, duration / p.get("cycles", 17)) * 0.6 + wave(t, duration / (p.get("cycles", 17) + 6), 0.3) * 0.4
    slow = 0.55 + 0.45 * wave(t, duration / 2, 0.1)
    k = fast * slow * amp
    add(torso, "chest", (0, 0.9 * k, 0.35 * k))
    add(torso, "head", (0.5 * k, -0.6 * k, 0))
    torso["pelvis_at"] = torso["pelvis_at"] + Vector((0.0012 * k, 0, 0))


def layer_bounce(t, duration, torso, limbs, p, skeleton):
    k = wave(t, p.get("period", 0.6), p.get("phase", 0.0))
    torso["pelvis_at"] = torso["pelvis_at"] + Vector((0, 0, p.get("amp", 0.01) * k))
    add(torso, "spine", (0.6 * k, 0, 0))


def foot_path(phase, g, skeleton, limb):
    """Ankle offset from rest (up, forward), foot pitch and toe flatness for one gait phase."""
    duty = g["duty"]
    e = g["reach"]
    ankle = limb["ankle_height"]
    ball = limb["ball"]
    rise = ankle - limb["toe_height"]
    heel = 0.055
    strike, lift = g["strike"], g["lift"]

    def stance(s):
        ground = e * (1 - 2 * s)
        if s < 0.16:
            pitch = strike * (1 - s / 0.16)
            a = math.radians(pitch)
            forward = ground - heel + heel * math.cos(a) - ankle * math.sin(a)
            up = heel * math.sin(a) + ankle * (math.cos(a) - 1)
            return up, forward, pitch, 0.0
        if s > 0.6:
            k = (s - 0.6) / 0.4
            pitch = -lift * k * k * (3 - 2 * k)
            a = math.radians(-pitch)
            forward = ground + ball - ball * math.cos(a) + rise * math.sin(a)
            up = ball * math.sin(a) + rise * (math.cos(a) - 1)
            return up, forward, pitch, 1.0
        return 0.0, ground, 0.0, 0.0

    if phase < duty:
        return stance(phase / duty)
    s = (phase - duty) / (1 - duty)
    up0, f0, p0, _ = stance(1.0)
    up1, f1, p1, _ = stance(0.0)
    k = s * s * (3 - 2 * s)
    forward = f0 + (f1 - f0) * (k * 0.75 + s * 0.25)
    up = up0 + (up1 - up0) * k + g["clear"] * math.sin(math.pi * min(1.0, s * 1.08)) ** 1.4
    pitch = p0 + (p1 - p0) * (s * s * (3 - 2 * s)) + 6 * math.sin(math.pi * s)
    return up, forward, pitch, max(0.0, 1.0 - s * 4)


def swing_arm(limbs, key, phase, p):
    """The arm on side `key` swung against its own leg, which strikes at phase 0."""
    swing = -math.cos(2 * math.pi * phase) * p.get("arm", 20.0)
    a = math.radians(swing)
    bend = math.radians(p.get("elbow", 18.0) + max(0.0, swing) * p.get("elbow_gain", 0.9) + min(0.0, swing) * -0.15)
    out = p.get("arm_out", 0.1)
    upper = (out, -math.cos(a), math.sin(a))
    fore = (out * 0.2, -math.cos(a + bend), math.sin(a + bend))
    weight = p.get("arm_weight", 1.0)
    spec = {**limbs["arm_" + key][0][1]}
    if weight >= 1.0:
        for field in ("at", "space", "effector", "hand", "pole"):
            spec.pop(field, None)
        spec.update({"upper": upper, "fore": fore, "pole": (0.5, 0.0, -1.0)})
        limbs["arm_" + key] = [(1.0, spec)]


def layer_gait(t, duration, torso, limbs, p, skeleton):
    phase = (t / duration) % 1.0
    reach = min(p["speed"] * duration * p["duty"] / 2, p.get("max_reach", 0.46) * skeleton.leg_length)
    g = {"duty": p["duty"], "reach": reach, "strike": p.get("strike", 16), "lift": p.get("lift", 50), "clear": p.get("clear", 0.07)}
    two = 2 * math.pi
    stance_mid = p["duty"] / 2
    ankle = skeleton.limbs["leg_L"]["ankle_height"]
    hip_height = skeleton.pelvis_centre.z
    strike = math.radians(g["strike"])
    front = reach - ankle * math.sin(strike) - 0.055 * (1 - math.cos(strike)) - 0.085 * math.sin(math.radians(p.get("twist", 6.0)))
    allowed = ankle + 0.055 * math.sin(strike) + math.sqrt(max(0.01, (0.995 * skeleton.leg_length) ** 2 - front * front))
    low = min(hip_height - p.get("drop", 0.02), allowed)
    bob = p.get("bob", 0.022)
    height = low + bob * (0.5 - 0.5 * math.cos(2 * two * (phase - 0.04)))
    lateral = p.get("sway", 0.018) * math.cos(two * (phase - stance_mid))
    rest = skeleton.pelvis_centre
    torso["pelvis_at"] = Vector((rest.x + lateral, rest.y - p.get("lead", 0.0), height))
    yaw = -p.get("twist", 6.0) * math.cos(two * phase)
    roll = -p.get("tilt", 2.5) * math.cos(two * (phase - stance_mid))
    add(torso, "hips_rot", (0, yaw, roll))
    add(torso, "spine", (0, -yaw * 0.9, -roll * 0.9))
    add(torso, "chest", (0, -yaw * 0.75, -roll * 0.3))
    add(torso, "neck", (0, yaw * 0.35, 0))
    add(torso, "head", (0.6 * math.cos(2 * two * phase), yaw * 0.3, roll * 0.2))
    width = p.get("width", -0.035)
    for key, offset in (("L", 0.0), ("R", 0.5)):
        limb = skeleton.limbs["leg_" + key]
        up, forward, pitch, toe = foot_path((phase + offset) % 1.0, g, skeleton, limb)
        base = {k: v for k, v in limbs["leg_" + key][0][1].items() if k not in ("upper", "lower")}
        limbs["leg_" + key] = [(1.0, {**base, "at": (width, up, forward + p.get("lead", 0.0)), "space": "rest", "foot": (pitch, p.get("toe_out", 6), 0), "toe": toe})]
        swing_arm(limbs, key, phase + offset, p)


def run_foot(phase, g, limb):
    """Ankle offset from rest (up, forward), foot pitch and toe flatness through one running stride: the foot
    lands a little ahead of the hip, leaves far behind it, then the heel kicks up and the knee drives through."""
    duty = g["duty"]
    ankle = limb["ankle_height"]
    ball = limb["ball"]
    rise = ankle - limb["toe_height"]
    heel = 0.055

    def stance(s):
        ground = g["front"] - (g["front"] + g["back"]) * s
        if s < 0.15:
            pitch = g["strike"] * (1 - s / 0.15)
            a = math.radians(pitch)
            return heel * math.sin(a) + ankle * (math.cos(a) - 1), ground - heel + heel * math.cos(a) - ankle * math.sin(a), pitch, 0.0
        if s > 0.5:
            k = (s - 0.5) / 0.5
            pitch = -g["lift"] * k * k * (3 - 2 * k)
            a = math.radians(-pitch)
            return ball * math.sin(a) + rise * (math.cos(a) - 1), ground + ball - ball * math.cos(a) + rise * math.sin(a), pitch, 1.0
        return 0.0, ground, 0.0, 0.0

    if phase < duty:
        return stance(phase / duty)
    s = (phase - duty) / (1 - duty)
    up0, f0, p0, _ = stance(1.0)
    up1, f1, p1, _ = stance(0.0)
    k = s * s * (3 - 2 * s)
    forward = f0 + (f1 - f0) * (k * 0.8 + s * 0.2)
    up = up0 + (up1 - up0) * k + g["kick"] * math.sin(math.pi * s ** 0.7) ** 1.2
    level = step(0.25, 0.9, s)
    return up, forward, p0 + (p1 - p0) * level, max(0.0, 1.0 - s * 4)


def layer_run(t, duration, torso, limbs, p, skeleton):
    """A run at p["speed"]: one foot down for p["duty"] of the cycle, both in the air between the two stances.
    The hips are lowest in the middle of a stance and highest in the middle of a flight."""
    phase = (t / duration) % 1.0
    duty = p["duty"]
    legs = skeleton.leg_length
    reach = min(p["speed"] * duration * duty / 2, p["max_reach"] * legs)
    front = 2 * reach * p.get("front", 0.36)
    g = {"duty": duty, "front": front, "back": 2 * reach - front, "strike": p.get("strike", 6), "lift": p.get("lift", 58),
         "kick": p.get("kick", 0.3) * legs}
    two = 2 * math.pi
    limb = skeleton.limbs["leg_L"]
    ankle = limb["ankle_height"]
    span = (0.985 * legs) ** 2
    up_off, forward_off, _, _ = run_foot(duty - 1e-9, g, limb)
    highest = min(ankle + math.sqrt(max(0.01, span - front * front)), ankle + up_off + math.sqrt(max(0.01, span - forward_off ** 2)))
    bob = p.get("bob", 0.045)
    low = min(skeleton.pelvis_centre.z - p.get("drop", 0.03), highest - bob * (0.5 - 0.5 * math.cos(two * duty)))
    height = low + bob * (0.5 - 0.5 * math.cos(2 * two * (phase - duty / 2)))
    rest = skeleton.pelvis_centre
    lateral = p.get("sway", 0.008) * math.cos(two * (phase - duty / 2))
    torso["pelvis_at"] = Vector((rest.x + lateral, rest.y - p.get("lead", 0.0), height))
    yaw = -p.get("twist", 9.0) * math.cos(two * phase)
    roll = -p.get("tilt", 2.0) * math.cos(two * (phase - duty / 2))
    press = math.cos(2 * two * (phase - duty / 2))
    add(torso, "hips_rot", (0, yaw, roll))
    add(torso, "spine", (1.2 * press, -yaw * 1.1, -roll * 0.9))
    add(torso, "chest", (0, -yaw * 0.9, -roll * 0.3))
    add(torso, "neck", (0, yaw * 0.6, 0))
    add(torso, "head", (-1.0 * press, yaw * 0.4, roll * 0.2))
    for key, offset in (("L", 0.0), ("R", 0.5)):
        limb = skeleton.limbs["leg_" + key]
        up, forward, pitch, toe = run_foot((phase + offset) % 1.0, g, limb)
        base = {k: v for k, v in limbs["leg_" + key][0][1].items() if k not in ("upper", "lower")}
        limbs["leg_" + key] = [(1.0, {**base, "at": (p.get("width", -0.05), up, forward + p.get("lead", 0.0)), "space": "rest",
                                      "foot": (pitch, p.get("toe_out", 4), 0), "toe": toe})]
        swing_arm(limbs, key, phase + offset + p.get("arm_lag", 0.0), p)


def layer_shake(t, duration, torso, limbs, p, skeleton):
    """A small oscillation on the torso and the shoulders inside p["window"]: the shoulders of a laugh, a shake of the head."""
    a, b = p.get("window", (0.0, duration))
    fade = p.get("fade", 0.15)
    k = wave(t - a, p["period"], p.get("phase", 0.0)) * step(a, a + fade, t) * (1 - step(b - fade, b, t))
    for field in ("hips_rot", "spine", "chest", "neck", "head"):
        if field in p:
            add(torso, field, tuple(v * k for v in p[field]))
    if "shift" in p:
        torso["pelvis_at"] = torso["pelvis_at"] + to_blender(p["shift"]) * k
    if "shrug" in p:
        for side in ("arm_L", "arm_R"):
            limbs[side] = [(w, {**spec, "shrug": spec.get("shrug", 0.0) + p["shrug"] * k}) for w, spec in limbs[side]]


def layer_sidestep(t, duration, torso, limbs, p, skeleton):
    """A lateral shuffle at p["speed"]: the foot on the travel side steps out, the other closes, they never
    cross. `direction` is +1 toward the character's left. Each planted foot moves back at exactly the speed."""
    phase = (t / duration) % 1.0
    direction = p["direction"]
    duty = p["duty"]
    reach = p["speed"] * duration * duty / 2
    lead = p.get("lead", 0.0)
    two = 2 * math.pi
    feet = {}
    for key, side in SIDE.items():
        local = (phase + (0.0 if side == direction else 0.5)) % 1.0
        if local < duty:
            feet[key] = (reach * (1 - 2 * local / duty), 0.0)
        else:
            s = (local - duty) / (1 - duty)
            k = s * s * (3 - 2 * s)
            feet[key] = (reach * (2 * (k * 0.7 + s * 0.3) - 1), p.get("clear", 0.045) * math.sin(math.pi * s) ** 1.2)
    rest = skeleton.pelvis_centre
    limb = skeleton.limbs["leg_L"]
    spread = abs(limb["ankle"].x) + reach - abs(skeleton.head["UpperLeg.L"].x)
    allowed = limb["ankle_height"] + math.sqrt(max(0.01, (0.992 * skeleton.leg_length) ** 2 - spread * spread))
    low = min(rest.z - p.get("drop", 0.015), allowed)
    height = low + p.get("bob", 0.012) * (0.5 - 0.5 * math.cos(two * (phase - 0.05)))
    lateral = direction * (feet["L"][0] + feet["R"][0]) / 2 * p.get("follow", 0.55)
    torso["pelvis_at"] = Vector((rest.x + lateral, rest.y - lead, height))
    roll = direction * p.get("tilt", 1.5) * math.cos(two * (phase - 0.05))
    add(torso, "hips_rot", (0, 0, roll))
    add(torso, "spine", (0, 0, -roll * 0.9))
    add(torso, "head", (0, 0, -roll * 0.2))
    for key, side in SIDE.items():
        x, up = feet[key]
        base = {k: v for k, v in limbs["leg_" + key][0][1].items() if k not in ("upper", "lower")}
        limbs["leg_" + key] = [(1.0, {**base, "at": (direction * x * side, up, lead), "space": "rest", "foot": (0, p.get("toe_out", 6), 0), "toe": 0.0})]


def step(a, b, x):
    s = min(1.0, max(0.0, (x - a) / (b - a)))
    return s * s * (3 - 2 * s)


def layer_sip(t, duration, torso, limbs, p, skeleton):
    """The bowl path the client plays for a sip (src/ramen/eating.js), so the hands stay on the bowl."""
    lift = min(step(0, 0.95, t), 1 - step(2.1, 2.9, t))
    drink = step(0.475, 1.3, t) * (1 - step(1.9, 2.75, t))
    torso["bowl"] = (to_blender((0, clips.COUNTER, clips.BOWL)), lift, 0.2 + 0.36 * drink)


LAYERS = {
    "sip": layer_sip,
    "breath": layer_breath,
    "sway": layer_sway,
    "tremble": layer_tremble,
    "bounce": layer_bounce,
    "gait": layer_gait,
    "run": layer_run,
    "shake": layer_shake,
    "sidestep": layer_sidestep,
}


def sample(clip, skeleton, t):
    keys = clip["keys"]
    index = 0
    while index < len(keys) - 2 and t >= keys[index + 1][0]:
        index += 1
    t0, pose0 = keys[index][0], keys[index][1]
    t1, pose1 = keys[index + 1][0], keys[index + 1][1]
    options = keys[index + 1][2] if len(keys[index + 1]) > 2 else {}
    s = 0.0 if t1 <= t0 else min(1.0, max(0.0, (t - t0) / (t1 - t0)))
    a, b = expand(pose0), expand(pose1)
    limbs = {}
    for side in ("arm_L", "arm_R", "leg_L", "leg_R"):
        kind = options.get(side, options.get("ease", "inout"))
        delay = options.get("lag", {}).get(side, 0.0)
        local = min(1.0, max(0.0, (s - delay) / (1 - delay))) if delay else s
        k = ease(kind, local)
        limbs[side] = [(1.0, a[side])] if k <= 1e-6 else [(1.0, b[side])] if k >= 1 - 1e-6 else [(1 - k, a[side]), (k, b[side])]
    k = ease(options.get("torso", options.get("ease", "inout")), s)
    torso = blend_torso(torso_of(a, skeleton), torso_of(b, skeleton), k)
    props = {}
    for name in skeleton.props:
        short = name.split(".", 1)[1]
        va, vb = a.get("props", {}).get(short, 0.0), b.get("props", {}).get(short, 0.0)
        v = va + (vb - va) * k
        props[name] = max(0.001, v)
    for name, params in clip.get("layers", ()):
        LAYERS[name](t, clip["duration"], torso, limbs, params, skeleton)
    if clip.get("floor"):
        torso["floor"] = clip["floor"]
    return torso, limbs, props


def bones_for(only, skeleton):
    if not only:
        return None
    names = set()
    for part in only:
        if part.startswith("arm_"):
            s = "." + part[-1]
            names.update(b + s for b in ARM_BONES)
            names.update(f + str(i) + s for f in FINGERS + ("Thumb",) for i in (1, 2, 3))
        elif part.startswith("leg_"):
            names.update(b + "." + part[-1] for b in LEG_BONES)
        elif part == "torso":
            names.update(TORSO_BONES)
        elif part == "spine":
            names.update(b for b in TORSO_BONES if b not in ("Hips", "Pelvis"))
        elif part == "head":
            names.update(("Neck", "Head"))
        else:
            names.add(part)
    return names


def fitted(clip, skeleton):
    """A gait clip cut to the longest whole-frame period whose stride these legs cover at the clip's speed,
    so a shorter body takes quicker steps instead of falling behind the ground."""
    gait = next((p for name, p in clip.get("layers", ()) if name in ("gait", "run")), None)
    if gait is None:
        return clip
    longest = 2 * gait.get("max_reach", 0.46) * skeleton.leg_length / (gait["speed"] * gait["duty"])
    frames = min(round(clip["duration"] * FPS), math.floor(longest * FPS + 1e-6))
    duration = frames / FPS
    scale = duration / clip["duration"]
    return {**clip, "duration": duration, "keys": [(key[0] * scale, *key[1:]) for key in clip["keys"]]}


def bake(arm, skeleton, name, clip, measure=None):
    clip = fitted(clip, skeleton)
    frames = round(clip["duration"] * FPS)
    allowed = bones_for(clip.get("only"), skeleton)
    tracks = {}
    for frame in range(frames + 1):
        t = frame / FPS
        if clip.get("loop") and frame == frames:
            t = 0.0
        torso, limbs, props = sample(clip, skeleton, t)
        result = skeleton.evaluate(torso, limbs, {n: (v, v, v) for n, v in props.items()})
        if measure:
            measure(name, frame / FPS, skeleton)
        for bone, (quat, location, scale) in result.items():
            if allowed is not None and bone not in allowed:
                continue
            track = tracks.setdefault(bone, {"rot": [], "loc": [], "scale": []})
            if track["rot"] and track["rot"][-1].dot(quat) < 0:
                quat.negate()
            track["rot"].append(quat)
            if location is not None:
                track["loc"].append(location)
            if scale is not None:
                track["scale"].append(scale)

    action = bpy.data.actions.new(name)
    slot = action.slots.new(id_type="OBJECT", name=arm.name)
    strip = action.layers.new("base").strips.new(type="KEYFRAME")
    bag = strip.channelbag(slot, ensure=True)

    def curve(path, index, group, values):
        fcurve = bag.fcurves.new(path, index=index, group_name=group)
        fcurve.keyframe_points.add(len(values))
        flat = [x for i, v in enumerate(values) for x in (float(i), v)]
        fcurve.keyframe_points.foreach_set("co", flat)
        fcurve.keyframe_points.foreach_set("interpolation", [1] * len(values))
        fcurve.update()

    for bone, track in tracks.items():
        base = f'pose.bones["{bone}"].'
        for i in range(4):
            curve(base + "rotation_quaternion", i, bone, [q[i] for q in track["rot"]])
        if track["loc"]:
            for i in range(3):
                curve(base + "location", i, bone, [v[i] for v in track["loc"]])
        if track["scale"]:
            for i in range(3):
                curve(base + "scale", i, bone, [v[i] for v in track["scale"]])

    if arm.animation_data is None:
        arm.animation_data_create()
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    nla = track.strips.new(name, 0, action)
    nla.action_slot = slot
    return action
