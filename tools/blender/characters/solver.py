"""Turns authored poses into bone rotations.

Poses are written in character space (left, up, forward) in metres and degrees,
limb data in (out, up, forward) so one entry serves both sides. The solver works
on rest matrices only, so the same pose table drives every body.
"""

import math

from mathutils import Matrix, Vector

SIDE = {"L": 1.0, "R": -1.0}
FINGERS = ("Index", "Mid", "Ring", "Pinky")
ARM_BONES = ("Shoulder", "UpperArm", "UpperArmTwist", "LowerArm", "LowerArmTwist", "Hand")
LEG_BONES = ("UpperLeg", "LowerLeg", "Foot", "Toe")
TORSO_BONES = ("Hips", "Pelvis", "Spine", "Spine1", "Chest", "Neck", "Head")
HANG = {"upper": (0.12, -1, 0.02), "fore": (0.05, -1, 0.2)}
TOOL = (0.92, 0.12, -0.3)
POWER = (0.77, 0.64)
OFFSETS = {"grip": "grip", "palm": "palm_centre", "power": "power_at"}
BOWL_RADIUS = 0.109
BOWL_RIM = 0.092


def to_blender(v):
    return Vector((v[0], -v[2], v[1]))


def sided(v, side):
    return Vector((v[0] * side, -v[2], v[1]))


def euler(angles):
    pitch, yaw, roll = (math.radians(a) for a in angles)
    return Matrix.Rotation(yaw, 3, "Z") @ Matrix.Rotation(pitch, 3, "X") @ Matrix.Rotation(roll, 3, "Y")


def perp(v, axis, fallback):
    w = v - axis * v.dot(axis)
    if w.length < 1e-4:
        w = fallback - axis * fallback.dot(axis)
    if w.length < 1e-4:
        w = axis.orthogonal()
    return w.normalized()


def frame(x, y):
    x = x.normalized()
    y = perp(y, x, Vector((0, 1, 0)))
    z = x.cross(y)
    return Matrix((x, y, z)).transposed()


def axis_angle(axis, degrees):
    return Matrix.Rotation(math.radians(degrees), 3, axis)


def slerp(a, b, t):
    return a.to_quaternion().slerp(b.to_quaternion(), t).to_matrix()


def lerp(a, b, t):
    return a + (b - a) * t


def two_bone(start, target, l1, l2, pole):
    reach = target - start
    distance = reach.length
    n = reach / distance if distance > 1e-6 else Vector((0, 0, -1))
    d = min(max(distance, abs(l1 - l2) + 1e-3), (l1 + l2) * 0.9992)
    a = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
    r = math.sqrt(max(l1 * l1 - a * a, 0.0))
    p = perp(pole, n, Vector((0, 1, 0)))
    return start + n * a + p * r, start + n * d


def limb_frames(start, middle, end, pole):
    u = (middle - start).normalized()
    f = (end - middle).normalized()
    bend = -(f - u * f.dot(u))
    if bend.length < 0.12:
        bend = perp(pole, u, Vector((0, 1, 0)))
    upper = frame(u, bend)
    z = upper.col[2]
    lower = frame(f, z.cross(f))
    return upper, lower


def twist_about(rotation, axis):
    """The part of `rotation` that turns around `axis`."""
    q = rotation.to_quaternion()
    v = Vector((q.x, q.y, q.z))
    along = axis * v.dot(axis)
    w = q.w
    length = math.sqrt(w * w + along.length_squared)
    if length < 1e-6:
        return Matrix.Identity(3)
    angle = 2 * math.atan2(along.dot(axis), w)
    if angle > math.pi:
        angle -= 2 * math.pi
    if angle < -math.pi:
        angle += 2 * math.pi
    return Matrix.Rotation(angle, 3, axis)


class Skeleton:
    def __init__(self, arm, settings=None):
        self.settings = settings or {}
        bones = arm.data.bones
        self.parent = {b.name: (b.parent.name if b.parent else None) for b in bones}
        self.names = []
        pending = [b for b in bones if b.parent is None]
        while pending:
            bone = pending.pop(0)
            self.names.append(bone.name)
            pending.extend(bone.children)
        self.rest = {b.name: b.matrix_local.copy() for b in bones}
        self.rest_rot = {n: m.to_3x3() for n, m in self.rest.items()}
        self.head = {b.name: b.head_local.copy() for b in bones}
        self.tail = {b.name: b.tail_local.copy() for b in bones}
        self.clear = {"cuff": 0.04, "wrist": 0.035, "wrist_flat": 0.025, "wrist_back": 0.025, "palm": 0.02, "pad": 0.011, **self.settings.get("clear", {})}
        self.local = {}
        for n in self.names:
            p = self.parent[n]
            self.local[n] = self.rest[p].inverted() @ self.rest[n] if p else self.rest[n].copy()

        h = self.head
        self.pelvis_centre = (h["UpperLeg.L"] + h["UpperLeg.R"]) / 2
        self.limbs = {}
        for key, side in SIDE.items():
            s = "." + key
            for kind, (a, b, c), hint in (
                ("arm", ("UpperArm", "LowerArm", "Hand"), Vector((0.25 * side, 1, 0))),
                ("leg", ("UpperLeg", "LowerLeg", "Foot"), Vector((0.1 * side, -1, 0))),
            ):
                start, middle, end = h[a + s], h[b + s], h[c + s]
                upper, lower = limb_frames(start, middle, end, hint)
                self.limbs[kind + "_" + key] = {
                    "bones": (a + s, b + s, c + s),
                    "l1": (middle - start).length,
                    "l2": (end - middle).length,
                    "upper": upper,
                    "lower": lower,
                    "hint": hint,
                    "side": side,
                    "end": end.copy(),
                }
            hand = h["Hand" + s]
            fingers = (h["Mid1" + s] - hand).normalized()
            across = h["Index1" + s] - h["Pinky1" + s]
            normal = fingers.cross(across)
            medial = Vector((-side, 0, 0))
            thumb_side = h["Thumb1" + s] - hand
            if normal.dot(medial) < 0:
                normal = -normal
            normal = perp(normal, fingers, medial)
            thumb = perp(perp(thumb_side, fingers, normal), normal, thumb_side)
            tool = (fingers * TOOL[0] + normal * TOOL[1] + thumb * TOOL[2]).normalized()
            self.limbs["arm_" + key].update({
                "hand_frame": frame(fingers, normal),
                "fingers": fingers,
                "palm": normal,
                "thumb_side": thumb_side,
                "thumb": thumb,
                "tool": tool,
                "tool_frame": frame(tool, normal),
                "grip": (h["Index1" + s] - hand) * 0.9 + normal * 0.032,
                "palm_centre": (h["Mid1" + s] - hand) * 0.62 + normal * 0.022,
            })
            power = (fingers * POWER[0] + thumb * POWER[1]).normalized()
            across = (thumb * POWER[0] - fingers * POWER[1]).normalized()
            down = (normal * 0.7 - across * 0.7).normalized()
            self.limbs["arm_" + key].update({
                "power": power,
                "power_down": down,
                "power_frame": frame(power, down),
                "power_at": (h["Mid1" + s] - hand) * 0.7 + normal * 0.03,
            })
            ankle = h["Foot" + s]
            toe = h["Toe" + s]
            self.limbs["leg_" + key].update({
                "ankle": ankle.copy(),
                "ball": Vector((toe.x - ankle.x, toe.y - ankle.y, 0.0)).length,
                "ankle_height": ankle.z,
                "toe_height": toe.z,
            })
        self.leg_length = min(self.limbs["leg_L"]["l1"] + self.limbs["leg_L"]["l2"], self.limbs["leg_R"]["l1"] + self.limbs["leg_R"]["l2"])
        self.arm_length = min(self.limbs["arm_L"]["l1"] + self.limbs["arm_L"]["l2"], self.limbs["arm_R"]["l1"] + self.limbs["arm_R"]["l2"])
        self.mouth = self.settings.get("mouth", h["Head"] + Vector((0, -0.11, 0.03)))
        self.crown = self.settings.get("crown", h["Head"] + Vector((0, 0, 0.21)))
        self.props = [n for n in self.names if n.startswith("Prop.")]

    def socket_offset(self, key, which):
        return self.limbs["arm_" + key][OFFSETS[which]]

    def evaluate(self, torso, limbs, extras=None):
        """Returns {bone: (quaternion, location or None, scale or None)} for one frame.

        `limbs` maps arm_L, arm_R, leg_L, leg_R to a list of (weight, spec).
        """
        D = {}
        P = {}
        placed = set()

        def place(name):
            if name in placed:
                return
            parent = self.parent[name]
            if parent:
                place(parent)
                expected = P[parent] @ self.local[name]
            else:
                expected = self.rest[name].copy()
            if name in D:
                rot = (D[name] @ self.rest_rot[name]).to_4x4()
                position = hips_head if name == "Hips" else expected.translation
                P[name] = Matrix.Translation(position) @ rot
            else:
                P[name] = expected
            placed.add(name)

        hips = euler(torso.get("hips_rot", (0, 0, 0)))
        pelvis = hips @ euler(torso.get("pelvis", (0, 0, 0)))
        spine_step = [a * 0.5 for a in torso.get("spine", (0, 0, 0))]
        spine = hips @ euler(spine_step)
        spine1 = spine @ euler(spine_step)
        chest = spine1 @ euler(torso.get("chest", (0, 0, 0)))
        neck = chest @ euler(torso.get("neck", (0, 0, 0)))
        head = neck @ euler(torso.get("head", (0, 0, 0)))
        D.update({"Hips": hips, "Pelvis": pelvis, "Spine": spine, "Spine1": spine1, "Chest": chest, "Neck": neck, "Head": head})

        centre = torso["pelvis_at"]
        h = self.head
        hips_head = centre - pelvis @ (self.pelvis_centre - h["Pelvis"]) - hips @ (h["Pelvis"] - h["Hips"])
        for name in TORSO_BONES:
            place(name)

        anchors = {
            "world": (Vector((0, 0, 0)), Matrix.Identity(3)),
            "hips": (centre, hips),
            "chest": (P["Chest"].translation, chest),
            "head": (P["Head"].translation, head),
            "mouth": (P["Head"].translation + head @ (self.mouth - h["Head"]), head),
            "crown": (P["Head"].translation + head @ (self.crown - h["Head"]), head),
        }

        if "bowl" in torso:
            anchors["bowl"] = self.bowl_frame(anchors["mouth"][0], *torso["bowl"])
        self.last_anchors = anchors

        def point(spec_point, space, side):
            origin, rot = anchors[space]
            return origin + rot @ sided(spec_point, side)

        def direction(spec_dir, space, side):
            return (anchors[space][1] @ sided(spec_dir, side)).normalized()

        for key, side in SIDE.items():
            s = "." + key
            limb = self.limbs["leg_" + key]
            a, b, c = limb["bones"]
            start = (P["Pelvis"] @ self.local[a]).translation
            resolved = []
            for weight, spec in limbs["leg_" + key]:
                pole = direction(spec.get("pole", (0.18, 0.1, 1.0)), "world", side)
                # `heel` lifts the heel that many degrees with the ball of the foot staying where it is.
                heel = spec.get("heel", 0.0)
                if heel:
                    lifted = math.radians(heel)
                    rise = limb["ankle_height"] - limb["toe_height"]
                    heel_up = limb["ball"] * math.sin(lifted) + rise * (math.cos(lifted) - 1)
                    heel_forward = limb["ball"] * (1 - math.cos(lifted)) + rise * math.sin(lifted)
                if "upper" in spec:
                    middle = start + direction(spec["upper"], "world", side) * limb["l1"]
                    end = middle + direction(spec["lower"], "world", side) * limb["l2"]
                else:
                    offset = spec.get("at", (0, 0, 0))
                    if heel:
                        offset = (offset[0], offset[1] + heel_up, offset[2] + heel_forward)
                    end = limb["ankle"] + sided(offset, side) if spec.get("space", "rest") == "rest" else point(offset, spec["space"], side)
                    middle, end = two_bone(start, end, limb["l1"], limb["l2"], pole)
                bend = perp(middle - start, (end - start).normalized(), pole)
                foot, toe = spec.get("foot", (0, 0, 0)), spec.get("toe", 0.0)
                if heel:
                    foot, toe = (foot[0] - heel, foot[1], foot[2]), 1.0
                resolved.append((weight, end, bend, foot, toe))
            total = sum(w for w, *_ in resolved)
            end = sum((e * (w / total) for w, e, *_ in resolved), Vector())
            pole = sum((p * (w / total) for w, _, p, *_ in resolved), Vector())
            foot = [sum(r[3][i] * r[0] / total for r in resolved) for i in range(3)]
            toe = sum(r[4] * r[0] / total for r in resolved)
            middle, end = two_bone(start, end, limb["l1"], limb["l2"], pole)
            upper, lower = limb_frames(start, middle, end, pole)
            D[a] = upper @ limb["upper"].transposed()
            D[b] = lower @ limb["lower"].transposed()
            D[c] = euler((-foot[0], foot[1] * side, foot[2] * side))
            flat = euler((0, foot[1] * side, 0))
            D["Toe" + s] = slerp(D[c], flat, min(1.0, max(0.0, toe)))
            for name in (a, b, c, "Toe" + s):
                place(name)

        for key, side in SIDE.items():
            s = "." + key
            limb = self.limbs["arm_" + key]
            a, b, c = limb["bones"]
            specs = limbs["arm_" + key]
            total = sum(w for w, _ in specs)
            shrug = sum(w * spec.get("shrug", 0.0) for w, spec in specs) / total
            protract = sum(w * spec.get("protract", 0.0) for w, spec in specs) / total
            out = self.settings.get("arm_out", 0.0)

            def resolve(start):
                found = []
                for weight, spec in specs:
                    if "upper" not in spec and "at" not in spec:
                        spec = {**HANG, **spec}
                    pole = direction(spec.get("pole", (0.7, -0.35, -0.6)), spec.get("pole_space", "chest"), side)
                    explicit = None
                    if "hand" in spec and spec["hand"]:
                        hs = spec["hand"]
                        space = hs.get("space", "world")
                        if "grip" in hs:
                            explicit = frame(direction(hs["grip"], space, side), direction(hs["down"], space, side)) @ limb["power_frame"].transposed()
                        elif "tool" in hs:
                            explicit = frame(direction(hs["tool"], space, side), direction(hs["palm"], space, side)) @ limb["tool_frame"].transposed()
                        else:
                            explicit = frame(direction(hs["fingers"], space, side), direction(hs["palm"], space, side)) @ limb["hand_frame"].transposed()
                    wrist = spec.get("wrist", (0, 0, 0))
                    flex = (axis_angle(limb["fingers"].cross(limb["palm"]), wrist[0])
                            @ axis_angle(limb["palm"], wrist[1] * side) @ axis_angle(limb["fingers"], wrist[2] * side))
                    if "upper" in spec:
                        up, fo = list(spec["upper"]), list(spec["fore"])
                        up[0] += out * max(0.0, -up[1] / max(1e-6, math.sqrt(sum(x * x for x in up))))
                        fo[0] += out * 0.6 * max(0.0, -fo[1] / max(1e-6, math.sqrt(sum(x * x for x in fo))))
                        middle = start + direction(up, "chest", side) * limb["l1"]
                        end = middle + direction(fo, "chest", side) * limb["l2"]
                    else:
                        target = point(spec["at"], spec.get("space", "world"), side)
                        effector = spec.get("effector", "wrist")
                        end = target
                        if effector != "wrist":
                            for _ in range(3):
                                middle, reached = two_bone(start, end, limb["l1"], limb["l2"], pole)
                                hand_rot = explicit
                                if hand_rot is None:
                                    _, lower = limb_frames(start, middle, reached, pole)
                                    hand_rot = lower @ limb["lower"].transposed() @ flex
                                end = target - hand_rot @ self.socket_offset(key, effector)
                        middle, end = two_bone(start, end, limb["l1"], limb["l2"], pole)
                    upper, lower = limb_frames(start, middle, end, pole)
                    relaxed = lower @ limb["lower"].transposed() @ flex
                    found.append({
                        "w": weight / total,
                        "end": end,
                        "bend": perp(middle - start, (end - start).normalized(), pole),
                        "hand": explicit if explicit is not None else relaxed,
                        "curl": spec.get("curl", 0.25),
                        "index": spec.get("index", spec.get("curl", 0.25)),
                        "thumb": spec.get("thumb", spec.get("curl", 0.25) * 0.6),
                        "spread": spec.get("spread", 0.0),
                        "sink": spec.get("sink", 0.0),
                    })
                return found

            def clavicle(extra):
                D["Shoulder" + s] = chest @ axis_angle(Vector((0, 1, 0)), -side * (shrug + extra)) @ axis_angle(Vector((0, 0, 1)), -side * protract)
                placed.discard("Shoulder" + s)
                place("Shoulder" + s)
                return (P["Shoulder" + s] @ self.local[a]).translation

            start = clavicle(0.0)
            found = resolve(start)
            reach = sum((f["end"] * f["w"] for f in found), Vector()) - start
            rise = math.degrees(math.asin(max(-1.0, min(1.0, (chest.transposed() @ reach.normalized()).z))))
            start = clavicle(max(0.0, rise + 25.0) * 0.22)
            found = resolve(start)

            length = sum((f["end"] - start).length * f["w"] for f in found)
            aim = sum(((f["end"] - start).normalized() * f["w"] for f in found), Vector())
            end = start + aim.normalized() * length if aim.length > 1e-4 else found[0]["end"]
            pole = sum((f["bend"] * f["w"] for f in found), Vector())
            hand = found[0]["hand"]
            acc = found[0]["w"]
            for f in found[1:]:
                acc += f["w"]
                hand = slerp(hand, f["hand"], f["w"] / acc)
            blend = lambda field: sum(f[field] * f["w"] for f in found)
            curl, index, thumb, spread = blend("curl"), blend("index"), blend("thumb"), blend("spread")
            palm = limb["palm"]

            def fingers_of(wrist):
                """Finger rotations, and (point, radius) samples down each finger for the surface test."""
                rotations, samples = {}, []
                pad = self.clear["pad"]
                for i, finger in enumerate(FINGERS):
                    amount = index if finger == "Index" else curl * (1.0 + 0.06 * i)
                    base = h[finger + "2" + s] - h[finger + "1" + s]
                    hinge = base.normalized().cross(palm).normalized()
                    fan = axis_angle(palm, side * spread * (1.5 - i) * 6.0)
                    d1 = hand @ fan @ axis_angle(hinge, amount * 62)
                    d2 = d1 @ axis_angle(hinge, amount * 88)
                    d3 = d2 @ axis_angle(hinge, amount * 58)
                    rotations.update({finger + "1" + s: d1, finger + "2" + s: d2, finger + "3" + s: d3})
                    p1 = wrist + hand @ (h[finger + "1" + s] - h[c])
                    p2 = p1 + d1 @ base
                    p3 = p2 + d2 @ (h[finger + "3" + s] - h[finger + "2" + s])
                    p4 = p3 + d3 @ (self.tail[finger + "3" + s] - h[finger + "3" + s])
                    samples += [(p1, self.clear["palm"]), (p2, pad), (p3, pad), (p4, pad)]
                thumb_dir = (h["Thumb2" + s] - h["Thumb1" + s]).normalized()
                toward = (palm * 0.75 + limb["fingers"] * 0.2 - perp(limb["thumb_side"], limb["fingers"], palm) * 0.5).normalized()
                hinge = thumb_dir.cross(toward).normalized()
                t1 = hand @ axis_angle(hinge, thumb * 34) @ axis_angle(palm, -side * spread * 10)
                t2 = t1 @ axis_angle(hinge, thumb * 30)
                t3 = t2 @ axis_angle(hinge, thumb * 42)
                rotations.update({"Thumb1" + s: t1, "Thumb2" + s: t2, "Thumb3" + s: t3})
                p1 = wrist + hand @ (h["Thumb1" + s] - h[c])
                p2 = p1 + t1 @ (h["Thumb2" + s] - h["Thumb1" + s])
                p3 = p2 + t2 @ (h["Thumb3" + s] - h["Thumb2" + s])
                p4 = p3 + t3 @ (self.tail["Thumb3" + s] - h["Thumb3" + s])
                samples += [(p1, pad * 1.3), (p2, pad * 1.2), (p3, pad), (p4, pad)]
                return rotations, samples

            floor = torso.get("floor")
            target = end

            def lift_for(samples, edge, top):
                worst = 0.0
                for spot, radius in samples:
                    ahead = -spot.y + radius
                    k = min(1.0, max(0.0, (ahead - (edge - 0.06)) / 0.065))
                    worst = max(worst, k * k * (3 - 2 * k) * (top + radius - spot.z))
                return worst

            for _ in range(4 if floor else 1):
                middle, end = two_bone(start, target, limb["l1"], limb["l2"], pole)
                rotations, samples = fingers_of(end)
                if not floor:
                    break
                down = max(0.0, -(hand @ palm).z)
                thick = self.clear["pad"] * 1.4
                samples = [(spot, thick + (radius - thick) * down if radius == self.clear["palm"] else radius) for spot, radius in samples]
                facing = (hand @ palm).z
                under = self.clear["wrist_back" if facing > 0 else "wrist_flat"]
                wrist = self.clear["wrist"] + (under - self.clear["wrist"]) * abs(facing)
                samples += [(end, wrist), (middle.lerp(end, 0.8), (wrist + self.clear["cuff"]) / 2)]
                lift = lift_for(samples, floor[0], floor[1] - blend("sink"))
                if lift < 5e-4:
                    break
                target = Vector((target.x, target.y, target.z + lift))
            if floor:
                for _ in range(8):
                    sleeve = [(middle.lerp(end, t), self.clear["cuff"]) for t in (0.0, 0.2, 0.4, 0.6)]
                    if lift_for(sleeve, *floor) < 1e-3:
                        break
                    pole = (pole.normalized() + Vector((0, 0, 0.3))).normalized()
                    middle, end = two_bone(start, target, limb["l1"], limb["l2"], pole)
            upper, lower = limb_frames(start, middle, end, pole)
            full = upper @ limb["upper"].transposed()
            fore = lower @ limb["lower"].transposed()

            parent = D["Shoulder" + s]
            rest_dir = limb["upper"].col[0]
            carried = parent @ rest_dir
            swing = carried.rotation_difference(upper.col[0]).to_matrix()
            D[a] = swing @ parent
            D["UpperArmTwist" + s] = full
            D[b] = fore
            relative = hand @ fore.transposed()
            D["LowerArmTwist" + s] = twist_about(relative, lower.col[0]) @ fore
            D[c] = hand
            D.update(rotations)

        result = {}
        scales = extras or {}
        for name in self.names:
            place(name)
        for name in self.names:
            if name not in D and name not in scales:
                continue
            parent = self.parent[name]
            expected = P[parent] @ self.local[name] if parent else self.rest[name]
            basis = expected.inverted() @ P[name]
            location = basis.translation.copy() if name == "Hips" else None
            scale = scales.get(name)
            result[name] = (basis.to_quaternion(), location, scale)
        self.last_pose = P
        return result

    def bowl_frame(self, mouth, rest, raise_, tilt):
        """Where the client carries the bowl during a sip: near rim to the mouth socket, tipped toward the face."""
        up = Vector((0, 0, 1))
        toward = mouth - rest
        toward.z = 0
        toward = toward.normalized() if toward.length > 1e-6 else Vector((0, 1, 0))
        rot = Matrix.Rotation(tilt * raise_, 3, up.cross(toward))
        rim = rot @ (toward * BOWL_RADIUS * 0.96 + up * BOWL_RIM)
        return rest.lerp(mouth - rim, raise_), rot

    def world_point(self, bone, rest_point):
        return self.last_pose[bone] @ (self.rest[bone].inverted() @ rest_point)
