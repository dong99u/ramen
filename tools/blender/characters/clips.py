"""Poses and clips as data.

Torso entries are (pitch, yaw, roll) in degrees: pitch leans forward, yaw turns
left, roll tips left. Limb entries are (out, up, forward): metres for IK targets
(`at`), plain directions for FK (`upper`, `fore`, `lower`) and hand axes.
`space` says what an IK target is measured from: `world` is the character root
(the stool centre on the ground for seated guests), `rest` the rest ankle,
`chest`, `head`, `hips`, `mouth` and `crown` (the top of the head) follow the posed body.

A clip with `only` is exported with just those bones, to be layered over whatever the body is doing.
Its poses may only measure from the body (`chest`, `hips`, `head`, `mouth`, `crown`), never from `world`.
The <clip>_seated layers are the exception: they are baked on the `sit` body and only play over sit_idle,
so they may reach for the counter and keep a can upright against the seated lean.
`marks` are the moments inside a clip the game times something against, and `aim` the points a clip is
built to reach, one per hit, from the character's root; shared/contract.json repeats both and build.py
refuses to build when the two differ. A mark sits on a whole frame at 30 fps, because
the pose between two frames is a straight blend and a fast hit that peaks there never arrives.
"""

import math

SEAT = 0.68
COUNTER = 0.98
EDGE = 0.40
BOWL = 0.65
RIM = 0.092
RUNG = 0.20
O_EDGE = 0.55
O_BOWL = 0.80
O_STEP = 0.26
O_REST = COUNTER + 0.028, O_EDGE - 0.045
COOK_STEP = 0.1
STOCK_POT = (0.0, 1.258, 0.765)
NOODLE_POT = (0.60, 1.138, 0.44)

PALM_DOWN = {"fingers": (-0.36, 0.2, 0.91), "palm": (0, -1, 0)}
SIT_HIPS = (0, SEAT + 0.095, 0.07)
ON_RUNG = {"at": (0.058, RUNG + 0.15, 0.085), "space": "world", "pole": (0.5, 0.1, 1.0), "foot": (-24, 10, 0)}
STICKS = {"curl": 0.62, "index": 0.5, "thumb": 0.7}
BOWL_SIDE = {"fingers": (-0.28, -0.35, 0.89), "palm": (-0.93, 0.36, 0.0)}
FIST = {"curl": 0.85, "index": 0.8, "thumb": 0.8}
CRADLE = {"fingers": (-0.2, -0.05, 0.98), "palm": (-0.45, 0.89, 0.05)}
REST_FLAT = {"fingers": (-0.14, 0.1, 0.98), "palm": (0, -1, 0.1)}
BENCH = 0.42
# A can stood upright in the right fist, the palm turned in: socket_grip_R is its centre.
CAN = {"effector": "power", "hand": {"grip": (0, 1, 0), "down": (-0.707, 0, 0.707), "space": "chest"}, "curl": 0.6, "index": 0.55, "thumb": 0.5}
CAN_HALF = 0.0525
# The same can for a seated guest, upright in the world: the seated chest leans 33 degrees over the counter.
# It is held 7 cm over the counter, not stood on it: the sleeve is too thick for the fist to come down that far.
CAN_SEATED = {**CAN, "hand": {"grip": (0, 1, 0), "down": (-0.707, 0, 0.707)}}
ON_CROWN = {"space": "crown", "effector": "palm", "pole": (0.9, 0.35, -0.2), "curl": 0.22, "thumb": 0.2, "shrug": 12,
            "hand": {"fingers": (-0.92, 0.05, -0.38), "palm": (0.1, -1, 0.05), "space": "head"}}
# Where the owner's ladle lands, from his root on the owner lane: the crown of a guest on the stool in front of
# him, and the same head 0.4 s into flinch_seated. The four bodies' crowns sit between 1.48 and 1.59 m, and
# 1.43 to 1.53 m ducked; the points lie a little under the middle, since a ladle that stops short of the hair
# reads as a miss and one that sinks into it as a hit.
RAP_HEADS = ((0.0, 1.51, 1.125), (0.0, 1.45, 1.0))


def ladle(cup, grip, down):
    """The left-arm entries that land the back of the ladle's cup on `cup` with the handle along `grip`.
    extras.add_owner_props has the ladle: the cup hangs 0.38 m down the handle from the fist."""
    length = math.sqrt(sum(x * x for x in grip))
    g = [x / length for x in grip]
    along = sum(a * b for a, b in zip(down, g))
    h = [a - b * along for a, b in zip(down, g)]
    length = math.sqrt(sum(x * x for x in h))
    h = [x / length for x in h]
    opening = [-a - 0.9 * b for a, b in zip(h, g)]
    length = math.sqrt(sum(x * x for x in opening))
    at = tuple(c - 0.38 * b + 0.02 * o / length for c, b, o in zip(cup, g, opening))
    return {"at": at, "space": "world", "effector": "power", "hand": {"grip": tuple(g), "down": tuple(h)}}


POSES = {
    # ---------------------------------------------------------------- guests
    "stand": {
        "hips": {"drop": 0.012},
        "spine": (2, 0, 0), "chest": (2, 0, 0), "neck": (3, 0, 0), "head": (-4, 0, 0),
        "arms": {"upper": (0.12, -1, 0.02), "fore": (0.05, -1, 0.2), "curl": 0.4, "thumb": 0.25},
        "legs": {"at": (-0.02, 0, 0), "space": "rest"},
    },
    "idle_shift": {
        "base": "stand",
        "hips": {"drop": 0.016, "shift": (0.024, 0, 0), "rot": (0, 2.5, -1.6)},
        "spine": (2, -2, 1.4), "chest": (2, -1, 0.6), "neck": (3, 2, 0), "head": (-4, 5, -1),
        "arm_L": {"upper": (0.13, -1, 0.0), "fore": (0.05, -1, 0.16)},
        "arm_R": {"upper": (0.11, -1, 0.05), "fore": (0.05, -1, 0.26)},
    },
    "idle_look": {
        "base": "stand",
        "hips": {"drop": 0.012, "shift": (-0.012, 0, 0), "rot": (0, -2, 0.8)},
        "spine": (3, 2, -0.8), "neck": (2, -6, 0), "head": (-2, -10, 1),
    },
    "shiver": {
        "hips": {"drop": 0.04},
        "spine": (9, 0, 0), "chest": (8, 0, 0), "neck": (9, 0, 0), "head": (-12, 0, 0),
        "arms": {
            "at": (0.034, 0.1, 0.2), "space": "chest", "pole": (0.5, -0.85, -0.1),
            "shrug": 13, "protract": 9,
            "hand": {"fingers": (-0.28, 0.72, 0.62), "palm": (-1, 0.05, 0.05), "space": "chest"},
            "curl": 0.32, "thumb": 0.3,
        },
        "legs": {"at": (-0.035, 0, 0), "space": "rest"},
    },
    "shiver_a": {"base": "shiver", "arm_L": {"at": (0.034, 0.128, 0.205)}, "arm_R": {"at": (0.034, 0.072, 0.195)}},
    "shiver_b": {"base": "shiver", "arm_L": {"at": (0.034, 0.072, 0.195)}, "arm_R": {"at": (0.034, 0.128, 0.205)},
                 "head": (-11, 3, 0)},
    "walk": {
        "spine": (5, 0, 0), "chest": (3, 0, 0), "neck": (3, 0, 0), "head": (-7, 0, 0),
        "arms": {"upper": (0.12, -1, 0.0), "fore": (0.05, -1, 0.2), "curl": 0.45, "thumb": 0.3, "shrug": 4},
        "legs": {"at": (0, 0, 0), "space": "rest"},
    },
    "sit": {
        "hips": {"at": SIT_HIPS, "rot": (14, 0, 0)},
        "spine": (14, 0, 0), "chest": (5, 0, 0), "neck": (-12, 0, 0), "head": (-16, 0, 0),
        "legs": ON_RUNG,
        "arms": {
            "at": (0.14, COUNTER + 0.032, EDGE + 0.1), "space": "world", "pole": (0.9, -0.5, -0.25),
            "hand": PALM_DOWN, "curl": 0.3, "thumb": 0.12,
        },
    },
    "sit_look": {
        "base": "sit",
        "hips": {"at": SIT_HIPS, "rot": (13, 2, 0)},
        "spine": (13, 3, 0.8), "neck": (-11, 5, 0), "head": (-14, 10, 0),
        "arm_R": {"at": (0.125, COUNTER + 0.032, EDGE + 0.115)},
    },
    "sit_crouch": {
        "base": "stand",
        "hips": {"at": (0, SEAT + 0.2, 0.0), "rot": (12, 0, 0)},
        "spine": (18, 0, 0), "chest": (7, 0, 0), "neck": (-4, 0, 0), "head": (-8, 0, 0),
        "legs": {"at": (0.0, 0, 0.0), "space": "rest"},
        "arms": {"at": (0.2, COUNTER + 0.07, EDGE + 0.03), "space": "world", "pole": (1.0, -0.2, -0.3),
                 "hand": PALM_DOWN, "curl": 0.26, "thumb": 0.12},
    },
    "sit_settle": {
        "base": "sit",
        "hips": {"at": (0, SEAT + 0.092, 0.05), "rot": (17, 0, 0)},
        "spine": (17, 0, 0), "chest": (6, 0, 0), "neck": (-8, 0, 0), "head": (-12, 0, 0),
    },
    "rise_ready": {
        "base": "sit",
        "hips": {"at": (0, SEAT + 0.105, 0.05), "rot": (20, 0, 0)},
        "spine": (16, 0, 0), "chest": (6, 0, 0), "neck": (-4, 0, 0), "head": (-8, 0, 0),
        "legs": {"at": (0.0, 0, 0.0), "space": "rest", "pole": (0.18, 0.1, 1.0), "foot": (0, 0, 0)},
        "arms": {"at": (0.2, COUNTER + 0.045, EDGE + 0.04), "pole": (1.0, -0.1, -0.4)},
    },
    "rise_up": {
        "base": "stand",
        "hips": {"drop": 0.05, "shift": (0, 0, 0.02), "rot": (8, 0, 0)},
        "spine": (12, 0, 0), "chest": (5, 0, 0), "head": (-8, 0, 0),
        "arms": {"upper": (0.2, -0.9, 0.3), "fore": (0.02, -0.75, 0.65), "curl": 0.3},
    },
    "eat_dip": {
        "base": "sit",
        "hips": {"at": SIT_HIPS, "rot": (16, 0, 0)},
        "spine": (16, -2, 0), "chest": (7, -2, 0), "neck": (4, 0, 0), "head": (0, 2, 0), "mouth_height": 1.29,
        "arm_R": {
            "at": (0.05, COUNTER + 0.185, BOWL - 0.075), "effector": "grip", "pole": (0.6, -0.7, -0.3),
            "hand": {"tool": (-0.34, -0.79, 0.51), "palm": (-0.8, -0.2, -0.55)}, **STICKS,
        },
        "arm_L": {
            "at": (0.092, COUNTER + 0.04, BOWL - 0.03), "effector": "palm", "pole": (0.9, -0.5, -0.2),
            "hand": {"fingers": (-0.3, -0.3, 0.9), "palm": (-0.95, 0.3, 0.0)}, "curl": 0.35, "thumb": 0.12,
        },
    },
    "eat_lift": {
        "base": "eat_dip",
        "arm_R": {"at": (0.05, COUNTER + 0.25, BOWL - 0.1),
                  "hand": {"tool": (-0.34, -0.72, 0.6), "palm": (-0.8, -0.3, -0.5)}},
    },
    "eat_mouth": {
        "base": "eat_dip",
        "hips": {"at": SIT_HIPS, "rot": (17, 0, 0)},
        "spine": (20, -2, 0), "chest": (9, -2, 0), "neck": (8, 0, 0), "head": (6, 3, 0), "mouth_height": 1.225,
        "arm_R": {
            "at": (0.062, -0.07, 0.11), "space": "mouth", "effector": "grip", "pole": (0.8, -0.5, -0.3),
            "hand": {"tool": (-0.43, 0.48, -0.76), "palm": (-0.6, -0.35, -0.7), "space": "head"}, **STICKS,
        },
    },
    "eat_slurp": {
        "base": "eat_mouth",
        "spine": (21, -2, 0), "neck": (9, 0, 0), "head": (9, 3, 0), "mouth_height": 1.205,
        "arm_R": {"at": (0.066, -0.09, 0.105)},
    },
    "eat_slurp_end": {
        "base": "eat_mouth",
        "spine": (18, -1, 0), "neck": (6, 0, 0), "head": (0, 2, 0), "mouth_height": 1.25,
        "arm_R": {"at": (0.08, -0.14, 0.13)},
    },
    "sip_hold": {
        "base": "sit",
        "hips": {"at": SIT_HIPS, "rot": (14, 0, 0)},
        "spine": (13, 0, 0), "chest": (5, 0, 0), "neck": (0, 0, 0), "head": (-6, 0, 0),
        "arms": {"at": (0.09, 0.035, 0.0), "space": "bowl", "effector": "palm", "pole": (0.9, -0.5, -0.15),
                 "hand": {**BOWL_SIDE, "space": "bowl"}, "curl": 0.38, "thumb": 0.1},
    },
    "sip_up": {"base": "sip_hold", "hips": {"at": SIT_HIPS, "rot": (8, 0, 0)},
               "spine": (6, 0, 0), "chest": (2, 0, 0), "neck": (-4, 0, 0), "head": (-8, 0, 0)},
    "sip_drink": {"base": "sip_hold", "hips": {"at": SIT_HIPS, "rot": (6, 0, 0)},
                  "spine": (3, 0, 0), "chest": (1, 0, 0), "neck": (-8, 0, 0), "head": (-14, 0, 0)},
    "wave_ready": {
        "arm_R": {"upper": (0.35, -0.75, 0.4), "fore": (0.1, 0.55, 0.8), "pole": (0.8, -0.3, -0.5), "curl": 0.1, "thumb": 0.0, "spread": 0.5,
                  "hand": {"fingers": (0.1, 0.8, 0.6), "palm": (-0.2, -0.5, 0.85), "space": "chest"}},
    },
    "wave_in": {
        "arm_R": {"upper": (0.62, 0.0, 0.5), "fore": (-0.22, 0.95, 0.2), "pole": (0.8, -0.5, -0.3), "curl": 0.04, "thumb": 0.0, "spread": 1.0,
                  "hand": {"fingers": (-0.28, 0.95, 0.05), "palm": (0.05, -0.05, 1), "space": "chest"}},
    },
    "wave_out": {
        "arm_R": {"upper": (0.66, 0.02, 0.48), "fore": (0.42, 0.9, 0.15), "pole": (0.8, -0.5, -0.3), "curl": 0.04, "thumb": 0.0, "spread": 1.0,
                  "hand": {"fingers": (0.5, 0.86, 0.05), "palm": (-0.05, -0.05, 1), "space": "chest"}},
    },
    "satisfied_lift": {
        "base": "sit",
        "hips": {"at": SIT_HIPS, "rot": (8, 0, 0)},
        "spine": (6, 0, 0), "chest": (2, 0, 0), "neck": (-8, 0, 0), "head": (-12, 0, 0),
        "arm_L": {"at": (0.17, COUNTER + 0.06, EDGE + 0.05), "pole": (1.0, -0.2, -0.3)},
        "arm_R": {"at": (0.14, COUNTER + 0.13, EDGE + 0.0), "pole": (1.0, -0.3, -0.3),
                  "hand": {"fingers": (-0.8, -0.2, 0.5), "palm": (-0.3, -0.6, -0.75)}, "curl": 0.25},
    },
    "satisfied": {
        "base": "sit",
        "hips": {"at": (0, SEAT + 0.095, 0.055), "rot": (-2, 0, 0)},
        "spine": (2, 0, 0), "chest": (-3, 0, 0), "neck": (-4, 0, 0), "head": (-10, 0, 0),
        "arm_L": {"at": (0.1, -0.035, 0.22), "space": "hips", "effector": "palm", "pole": (1.0, -0.4, -0.3),
                  "hand": {"fingers": (-0.1, -0.5, 0.86), "palm": (0, -0.87, -0.5), "space": "hips"}, "curl": 0.3},
        "arm_R": {"at": (0.04, -0.27, 0.19), "space": "chest", "effector": "palm", "pole": (0.9, -0.5, -0.3),
                  "hand": {"fingers": (-0.9, -0.1, 0.3), "palm": (-0.2, -0.1, -1), "space": "chest"}, "curl": 0.25},
    },
    "satisfied_out": {
        "base": "satisfied",
        "spine": (6, 0, 0), "chest": (0, 0, 0), "neck": (-2, 0, 0), "head": (-5, 0, 0),
        "arms": {"shrug": -3},
    },

    # ---------------------------------------- guests: layered over a standing or seated body
    "emote": {
        "spine": (3, 0, 0), "chest": (1, 0, 0), "neck": (1, 0, 0), "head": (-3, 0, 0),
        "arms": {"at": (0.13, 0.05, 0.15), "space": "hips", "pole": (0.9, -0.5, -0.3), "curl": 0.3},
    },
    "clap_open": {
        "base": "emote", "spine": (2, 0, 0), "chest": (0, 0, 0), "neck": (0, 0, 0), "head": (-6, 0, 0),
        "arms": {"at": (0.1, 0.1, 0.25), "space": "chest", "effector": "palm", "pole": (0.6, -0.75, -0.2),
                 "hand": {"fingers": (-0.2, 0.75, 0.62), "palm": (-1, 0, 0.05), "space": "chest"}, "curl": 0.08, "thumb": 0.1, "spread": 0.3},
    },
    "clap_shut": {"base": "clap_open", "head": (-4, 0, 0), "arms": {"at": (0.008, 0.1, 0.26)}},
    "clap_near": {"base": "clap_open", "head": (-4, 0, 0), "arms": {"at": (0.1, -0.12, 0.14)}},
    "bow_ready": {
        "base": "emote",
        "arms": {"at": (0.075, 0.09, 0.2), "effector": "palm", "pole": (0.9, -0.3, -0.3),
                 "hand": {"fingers": (-0.7, -0.68, 0.2), "palm": (-0.1, 0.2, -0.97), "space": "hips"}, "curl": 0.22, "thumb": 0.15},
    },
    "bow_low": {"base": "bow_ready", "spine": (20, 0, 0), "chest": (9, 0, 0), "neck": (8, 0, 0), "head": (10, 0, 0)},
    "laugh": {
        "base": "emote", "spine": (-5, 0, 0), "chest": (-6, 0, 0), "neck": (-3, 0, 0), "head": (-12, 0, 0),
        "arms": {"at": (0.08, 0.2, 0.18), "effector": "palm", "pole": (0.9, -0.4, -0.3), "shrug": 6,
                 "hand": {"fingers": (-0.9, 0.1, 0.4), "palm": (0.05, 0.1, -1), "space": "hips"}, "curl": 0.25},
    },
    "laugh_fold": {"base": "laugh", "spine": (7, 0, 0), "chest": (4, 0, 0), "neck": (2, 0, 0), "head": (3, 0, 0), "arms": {"shrug": 10}},
    "rub": {"base": "shiver", "spine": (5, 0, 0), "chest": (4, 0, 0), "neck": (4, 0, 0), "head": (-5, 0, 0)},
    "rub_near": {"base": "rub", "arms": {"at": (0.07, -0.1, 0.13)}},
    "rub_a": {"base": "rub", "arm_L": {"at": (0.034, 0.122, 0.205)}, "arm_R": {"at": (0.034, 0.078, 0.195)}},
    "rub_b": {"base": "rub", "arm_L": {"at": (0.034, 0.078, 0.195)}, "arm_R": {"at": (0.034, 0.122, 0.205)}},
    "slump_ready": {"spine": (3, 0, 0), "chest": (1, 0, 0), "neck": (1, 0, 0), "head": (-3, 0, 0)},
    "slump": {
        "spine": (12, 0, 0), "chest": (9, 0, 0), "neck": (12, 0, 0), "head": (16, 0, 0),
        "arms": {"upper": (0.1, -1, 0.06), "fore": (0.02, -1, 0.12), "curl": 0.35, "shrug": -5, "protract": 8},
    },
    "slump_drop": {"base": "slump", "spine": (16, 0, 0), "head": (21, 0, 0)},
    "can_hold": {"arm_R": {"at": (0.18, -0.16, 0.2), "space": "chest", "pole": (0.5, -0.8, -0.3), **CAN}},
    "can_ready": {"arm_R": {"at": (0.17, 0.08, 0.27), "space": "chest", "pole": (0.6, -0.8, -0.2), **CAN}},
    "cheers_up": {"base": "can_ready", "arm_R": {"at": (0.06, 0.32, 0.3), "hand": {"grip": (0, 0.97, 0.26)}}},
    "cheers_clink": {"base": "can_ready", "arm_R": {"at": (0.0, 0.34, 0.38), "hand": {"grip": (-0.1, 0.9, 0.42)}}},
    "drink_lift": {
        "base": "can_ready", "neck": (-2, 0, 0), "head": (-3, 0, 0),
        "arm_R": {"at": (0.0, -0.035, 0.125), "space": "mouth", "pole": (0.9, -0.45, -0.2),
                  "hand": {"grip": (0, 0.9, -0.44), "space": "head"}},
    },
    "drink_sip": {
        "base": "drink_lift", "neck": (-6, 0, 0), "head": (-12, 0, 0),
        "arm_R": {"at": (0.0, -0.012, 0.08), "hand": {"grip": (0, 0.5, -0.87)}},
    },
    "five_ready": {
        "arm_R": {"upper": (0.3, -0.8, 0.3), "fore": (0.05, 0.8, 0.55), "curl": 0.05, "thumb": 0.0, "spread": 0.6,
                  "hand": {"fingers": (0.0, 0.9, 0.45), "palm": (-0.1, -0.45, 0.9), "space": "chest"}},
    },
    "five_back": {
        "arm_R": {"at": (0.2, 0.34, 0.1), "space": "chest", "effector": "palm", "pole": (0.9, -0.3, -0.4),
                  "hand": {"fingers": (0.1, 0.97, -0.2), "palm": (-0.15, 0.2, 0.97), "space": "chest"}, "curl": 0.03, "thumb": 0.0, "spread": 0.8},
    },
    "five_hit": {"base": "five_back", "arm_R": {"at": (0.0, 0.36, 0.38), "hand": {"fingers": (-0.25, 0.95, 0.2), "palm": (0.0, -0.1, 1.0)}}},
    "five_recoil": {"base": "five_back", "arm_R": {"at": (0.12, 0.38, 0.22)}},
    "fist_ready": {"arm_R": {"upper": (0.3, -0.8, 0.3), "fore": (0.05, 0.8, 0.55), **FIST}},
    "fist_up": {
        "arm_R": {"at": (0.24, 0.36, 0.12), "space": "chest", "pole": (0.9, -0.4, -0.3),
                  "hand": {"fingers": (-0.1, 0.9, 0.4), "palm": (-1, 0, 0), "space": "chest"}, **FIST},
    },
    "fist_down": {"base": "fist_up", "arm_R": {"at": (0.24, 0.1, 0.22), "hand": {"fingers": (-0.1, 0.35, 0.93)}}},

    # ------------------------------------------------- guests: the whole body, standing
    "run": {
        "hips": {"rot": (8, 0, 0)},
        "spine": (9, 0, 0), "chest": (5, 0, 0), "neck": (-4, 0, 0), "head": (-8, 0, 0),
        "arms": {"upper": (0.12, -1, 0.0), "fore": (0.05, -1, 0.2), "curl": 0.7, "thumb": 0.5, "shrug": 5},
        "legs": {"at": (0, 0, 0), "space": "rest"},
    },
    "throw_wind": {
        "base": "stand",
        "hips": {"drop": 0.03, "shift": (-0.03, 0, -0.07), "rot": (-4, -28, 0)},
        "spine": (-4, -16, 0), "chest": (-4, -12, 0), "neck": (2, 22, 0), "head": (0, 26, 0),
        "arm_R": {"at": (0.26, 0.3, -0.22), "space": "chest", "pole": (0.9, -0.3, -0.5), "curl": 0.5, "thumb": 0.4,
                  "hand": {"fingers": (0.2, 0.8, -0.55), "palm": (0.2, 0.5, 0.85), "space": "chest"}},
        "arm_L": {"upper": (0.35, -0.2, 0.9), "fore": (0.0, 0.1, 1.0), "curl": 0.2},
        "leg_L": {"at": (0.0, 0.07, 0.16), "space": "rest", "foot": (-12, 0, 0)},
    },
    "throw_cock": {
        "base": "throw_wind",
        "hips": {"drop": 0.035, "shift": (0.0, 0, 0.02), "rot": (0, -12, 0)},
        "spine": (0, -8, 0), "chest": (-2, -8, 0), "neck": (0, 10, 0), "head": (-2, 12, 0),
        "arm_R": {"at": (0.27, 0.4, -0.12)},
        "leg_L": {"at": (0.0, 0.0, 0.22), "foot": (0, 0, 0)},
    },
    "throw_release": {
        "base": "stand",
        "hips": {"drop": 0.05, "shift": (0.03, 0, 0.1), "rot": (8, 6, 0)},
        "spine": (12, 4, 0), "chest": (8, 4, 0), "neck": (-6, -4, 0), "head": (-8, -6, 0),
        "arm_R": {"at": (0.16, 0.42, 0.42), "space": "chest", "pole": (0.9, -0.3, -0.3), "curl": 0.05, "thumb": 0.0, "spread": 0.5,
                  "hand": {"fingers": (-0.1, 0.55, 0.83), "palm": (0, -0.83, 0.55), "space": "chest"}},
        "arm_L": {"upper": (0.3, -0.9, -0.2), "fore": (0.1, -0.3, 0.9), "curl": 0.5},
        "leg_L": {"at": (0.0, 0.0, 0.22), "space": "rest"},
        "leg_R": {"heel": 30},
    },
    "throw_follow": {
        "base": "throw_release",
        "hips": {"drop": 0.07, "shift": (0.04, 0, 0.13), "rot": (14, 22, 0)},
        "spine": (18, 12, 0), "chest": (10, 10, 0), "neck": (-10, -14, 0), "head": (-12, -18, 0),
        "arm_R": {"at": (-0.12, -0.12, 0.34), "hand": {"fingers": (-0.5, -0.6, 0.62), "palm": (-0.3, -0.6, -0.74)}, "curl": 0.3},
        "leg_R": {"heel": 45},
    },
    "throw_recover": {
        "base": "stand",
        "hips": {"drop": 0.03, "shift": (0.015, 0, 0.05), "rot": (4, 8, 0)},
        "spine": (6, 4, 0), "chest": (3, 3, 0),
        "leg_L": {"at": (0.0, 0.05, 0.1), "space": "rest"},
    },
    "flinch_duck": {
        "base": "stand",
        "hips": {"drop": 0.07, "shift": (0, 0, -0.02), "rot": (6, 0, 0)},
        "spine": (14, 0, 0), "chest": (8, 0, 0), "neck": (8, 0, 0), "head": (14, 0, 0),
        "arms": {"upper": (0.3, -0.85, 0.25), "fore": (-0.1, 0.2, 0.95), "curl": 0.6, "shrug": 18},
    },
    "flinch_rub": {
        "base": "stand",
        "hips": {"drop": 0.035, "rot": (3, 0, 2)},
        "spine": (8, 0, -2), "chest": (4, 0, -2), "neck": (6, -4, 6), "head": (8, -6, 8),
        "arm_R": {"at": (0.03, 0.0, 0.02), **ON_CROWN},
        "arm_L": {"shrug": 8},
    },
    "flinch_rub_a": {"base": "flinch_rub", "arm_R": {"at": (0.03, 0.0, 0.055)}},
    "flinch_rub_b": {"base": "flinch_rub", "arm_R": {"at": (0.03, 0.0, -0.025)}},
    "crouch_half": {
        "hips": {"height": 0.78, "shift": (0, 0, -0.05), "rot": (14, 0, 0)},
        "spine": (16, 0, 0), "chest": (6, 0, 0), "neck": (-4, 0, 0), "head": (-8, 0, 0),
        "legs": {"at": (0.02, 0, 0), "space": "rest", "pole": (0.35, 0.1, 1.0), "heel": 12},
        "arms": {"upper": (0.15, -0.8, 0.55), "fore": (0.0, -0.6, 0.8), "curl": 0.3},
    },
    "crouch": {
        "hips": {"height": 0.5, "shift": (0, 0, -0.07), "rot": (16, 0, 0)},
        "spine": (24, 0, 0), "chest": (9, 0, 0), "neck": (-10, 0, 0), "head": (-14, 0, 0),
        "legs": {"at": (0.03, 0, 0), "space": "rest", "pole": (0.45, 0.1, 1.0), "heel": 36},
        "arm_L": {"upper": (0.2, -0.45, 0.85), "fore": (-0.35, -0.5, 0.75), "curl": 0.3},
        "arm_R": {"at": (0.06, 0.31, 0.36), "space": "world", "effector": "palm", "pole": (0.9, -0.4, -0.3),
                  "hand": {"fingers": (-0.1, -0.35, 0.93), "palm": (0, -0.93, -0.35)}, "curl": 0.15, "thumb": 0.1},
    },
    "crouch_far": {"base": "crouch", "arm_R": {"at": (0.06, 0.29, 0.42)}, "spine": (25, 0, 0)},
    "crouch_near": {"base": "crouch", "arm_R": {"at": (0.06, 0.33, 0.33)}, "head": (-12, 0, 0)},
    # 점프: the game lifts the root along the arc of shared/jump.js; these only pose the body on it.
    # Off the ground on the balls of the feet, legs straight and both arms swung up and forward.
    "jump_push": {
        "base": "stand",
        "hips": {"drop": -0.02, "rot": (-4, 0, 0)},
        "spine": (-4, 0, 0), "chest": (-3, 0, 0), "neck": (2, 0, 0), "head": (-8, 0, 0),
        "legs": {"at": (0, 0, 0), "space": "rest", "heel": 40},
        "arms": {"upper": (0.2, 0.55, 0.8), "fore": (0.05, 0.9, 0.45), "curl": 0.3, "thumb": 0.2, "shrug": 10},
    },
    # In the air: knees drawn up, the left one higher, the toes hanging and the arms out to the sides for balance.
    "jump_tuck": {
        "base": "stand",
        "hips": {"rot": (8, 0, 0)},
        "spine": (8, 0, 0), "chest": (4, 0, 0), "neck": (-2, 0, 0), "head": (-6, 0, 0),
        "arms": {"upper": (0.7, -0.45, 0.2), "fore": (0.45, -0.05, 0.85), "curl": 0.5, "thumb": 0.35, "shrug": 6},
        "leg_L": {"at": (0.0, 0.24, 0.1), "space": "rest", "pole": (0.15, 0.1, 1.0), "foot": (14, 0, 0)},
        "leg_R": {"at": (0.0, 0.16, -0.06), "space": "rest", "pole": (0.15, 0.1, 1.0), "foot": (20, 0, 0)},
    },
    "jump_tuck_b": {
        "base": "jump_tuck",
        "arms": {"upper": (0.75, -0.3, 0.15), "fore": (0.5, 0.1, 0.8), "curl": 0.5, "thumb": 0.35, "shrug": 8},
        "leg_L": {"at": (0.0, 0.2, 0.06)},
        "leg_R": {"at": (0.0, 0.19, -0.02)},
    },
    # Landed: the knees give, the hips sink and lean in, and the arms come forward to catch the weight.
    "jump_land": {
        "base": "stand",
        "hips": {"drop": 0.14, "shift": (0, 0, -0.04), "rot": (18, 0, 0)},
        "spine": (16, 0, 0), "chest": (6, 0, 0), "neck": (-8, 0, 0), "head": (-12, 0, 0),
        "legs": {"at": (0.03, 0, 0.02), "space": "rest", "pole": (0.35, 0.1, 1.0)},
        "arms": {"upper": (0.45, -0.55, 0.55), "fore": (0.1, -0.1, 0.99), "curl": 0.45, "thumb": 0.3},
    },

    # --------------------------------------------------- guests: the whole body, seated
    "sflinch_duck": {
        "base": "sit",
        "hips": {"at": SIT_HIPS, "rot": (15, 0, 0)},
        "spine": (18, 0, 0), "chest": (8, 0, 0), "neck": (-6, 0, 0), "head": (-8, 0, 0),
        "arms": {"at": (0.15, COUNTER + 0.032, EDGE + 0.08), "shrug": 18},
    },
    "sflinch_rub": {
        "base": "sit",
        "hips": {"at": SIT_HIPS, "rot": (15, 0, 1)},
        "spine": (15, 0, -2), "chest": (6, 0, -2), "neck": (-4, -4, 6), "head": (-6, -6, 8),
        "arm_R": {"at": (0.03, 0.0, 0.02), **ON_CROWN},
        "arm_L": {"shrug": 8},
    },
    "sflinch_rub_a": {"base": "sflinch_rub", "arm_R": {"at": (0.03, 0.0, 0.055)}},
    "sflinch_rub_b": {"base": "sflinch_rub", "arm_R": {"at": (0.03, 0.0, -0.025)}},
    "wobble_L": {
        "base": "sit",
        "hips": {"at": (0.035, SEAT + 0.095, 0.06), "rot": (10, 0, 9)},
        "spine": (10, 0, -7), "chest": (4, 0, -5), "neck": (-8, 0, -6), "head": (-10, 0, -8),
        "arm_L": {"upper": (0.85, -0.35, 0.3), "fore": (0.8, 0.1, 0.5), "curl": 0.1, "thumb": 0.0, "spread": 0.8},
        "arm_R": {"upper": (0.8, 0.35, 0.2), "fore": (0.6, 0.7, 0.3), "curl": 0.1, "thumb": 0.0, "spread": 0.8},
    },
    "wobble_R": {
        "base": "sit",
        "hips": {"at": (-0.035, SEAT + 0.095, 0.06), "rot": (10, 0, -9)},
        "spine": (10, 0, 7), "chest": (4, 0, 5), "neck": (-8, 0, 6), "head": (-10, 0, 8),
        "arm_R": {"upper": (0.85, -0.35, 0.3), "fore": (0.8, 0.1, 0.5), "curl": 0.1, "thumb": 0.0, "spread": 0.8},
        "arm_L": {"upper": (0.8, 0.35, 0.2), "fore": (0.6, 0.7, 0.3), "curl": 0.1, "thumb": 0.0, "spread": 0.8},
    },
    "wobble_l": {
        "base": "wobble_L",
        "hips": {"at": (0.018, SEAT + 0.095, 0.065), "rot": (12, 0, 4.5)},
        "spine": (12, 0, -3.5), "chest": (4, 0, -2.5), "neck": (-9, 0, -3), "head": (-12, 0, -4),
        "arm_L": {"upper": (0.8, -0.5, 0.35), "fore": (0.7, -0.1, 0.7)},
        "arm_R": {"upper": (0.8, -0.1, 0.3), "fore": (0.65, 0.4, 0.6)},
    },
    "wobble_r": {
        "base": "wobble_R",
        "hips": {"at": (-0.018, SEAT + 0.095, 0.065), "rot": (12, 0, -4.5)},
        "spine": (12, 0, 3.5), "chest": (4, 0, 2.5), "neck": (-9, 0, 3), "head": (-12, 0, 4),
        "arm_R": {"upper": (0.8, -0.5, 0.35), "fore": (0.7, -0.1, 0.7)},
        "arm_L": {"upper": (0.8, -0.1, 0.3), "fore": (0.65, 0.4, 0.6)},
    },
    "wobble_catch": {
        "base": "sit",
        "hips": {"at": SIT_HIPS, "rot": (17, 0, 0)},
        "spine": (18, 0, 0), "chest": (7, 0, 0), "neck": (-6, 0, 0), "head": (-8, 0, 0),
        "arms": {"at": (0.19, COUNTER + 0.032, EDGE + 0.06), "curl": 0.5, "shrug": 9},
    },
    "scan_hold": {
        "base": "sit",
        "arm_R": {"at": (0.21, COUNTER + CAN_HALF + 0.07, EDGE + 0.13), "space": "world", "pole": (0.9, -0.5, -0.25), **CAN_SEATED},
    },
    "scan_up": {
        "base": "sit",
        "arm_R": {"at": (0.17, 0.04, 0.2), "space": "mouth", "pole": (0.8, -0.6, -0.2), **CAN_SEATED,
                  "hand": {"grip": (0, 0.97, 0.26), "down": (-0.707, 0, 0.707)}},
    },
    "sdrink_lift": {
        "base": "sit", "neck": (-14, 0, 0), "head": (-19, 0, 0),
        "arm_R": {"at": (0.0, -0.035, 0.125), "space": "mouth", "pole": (0.9, -0.45, -0.2), **CAN,
                  "hand": {"grip": (0, 0.9, -0.44), "down": (-0.707, 0, 0.707), "space": "head"}},
    },
    "sdrink_sip": {
        "base": "sdrink_lift", "neck": (-18, 0, 0), "head": (-28, 0, 0),
        "arm_R": {"at": (0.0, -0.012, 0.08), "hand": {"grip": (0, 0.5, -0.87)}},
    },
    "scan_clink": {"base": "scan_up", "arm_R": {"at": (0.1, 0.07, 0.3), "hand": {"grip": (-0.1, 0.9, 0.42)}}},
    "bench": {
        "hips": {"at": (0, BENCH + 0.095, 0.0), "rot": (-6, 0, 0)},
        "spine": (10, 0, 0), "chest": (4, 0, 0), "neck": (-2, 0, 0), "head": (-6, 0, 0),
        "legs": {"at": (0.03, 0, 0.36), "space": "rest", "pole": (0.25, 0.1, 1.0), "foot": (0, 8, 0)},
        "arms": {"at": (0.1, 0.105, 0.24), "space": "hips", "effector": "palm", "pole": (1.0, -0.4, -0.3),
                 "hand": {"fingers": (-0.15, -0.12, 0.98), "palm": (0, -1, -0.12), "space": "hips"}, "curl": 0.3, "thumb": 0.15},
    },
    "bench_look": {
        "base": "bench",
        "hips": {"at": (0, BENCH + 0.095, 0.0), "rot": (-7, 3, 0)},
        "spine": (9, 4, 1), "neck": (-2, 8, 0), "head": (-8, 14, 0),
        "arm_L": {"at": (0.11, 0.105, 0.22)},
    },

    # ----------------------------------------------------------------- owner
    "o_stand": {
        "hips": {"drop": 0.012},
        "spine": (3, 0, 0), "chest": (2, 0, 0), "neck": (2, 0, 0), "head": (-5, 0, 0),
        "arms": {"upper": (0.12, -1, 0.04), "fore": (0.02, -0.95, 0.32), "curl": 0.4, "thumb": 0.25},
        "legs": {"at": (0, 0, 0), "space": "rest"},
    },
    "o_idle": {
        "base": "o_stand",
        "hips": {"drop": 0.012, "shift": (0, 0, O_STEP)},
        "legs": {"at": (0, 0, O_STEP), "space": "rest"},
        "spine": (9, 0, 0), "chest": (4, 0, 0), "neck": (-2, 0, 0), "head": (-8, 0, 0),
        "arms": {
            "at": (0.21, *O_REST), "space": "world", "pole": (1.0, -0.2, -0.4), "shrug": 4,
            "hand": REST_FLAT, "curl": 0.17, "thumb": 0.1, "spread": 0.3,
        },
    },
    "o_idle_shift": {
        "base": "o_idle",
        "hips": {"drop": 0.016, "shift": (0.035, 0, O_STEP), "rot": (0, 3, -2)},
        "spine": (9, -3, 2), "neck": (-2, 3, 0), "head": (-8, 8, -2),
    },
    "o_wipe": {
        "base": "o_idle",
        "hips": {"drop": 0.02, "shift": (-0.02, 0, O_STEP + 0.02), "rot": (4, 0, 0)},
        "spine": (20, -4, 0), "chest": (8, -4, 0), "neck": (2, 2, 0), "head": (0, 2, 0),
        "arm_R": {"at": (0.1, COUNTER + 0.028, O_EDGE + 0.03), "effector": "palm", "pole": (1.0, 0.0, -0.4),
                  "hand": {"fingers": (-0.3, 0.06, 0.95), "palm": (0, -1, 0.06)}, "curl": 0.14},
        "props": {"cloth": 1},
    },
    "o_wipe_a": {"base": "o_wipe", "arm_R": {"at": (0.3, COUNTER + 0.028, O_EDGE + 0.03)}, "spine": (19, -8, 0), "head": (0, -3, 0)},
    "o_wipe_b": {"base": "o_wipe", "arm_R": {"at": (0.14, COUNTER + 0.028, O_EDGE + 0.045)}, "spine": (21, -3, 0)},
    "o_wipe_c": {"base": "o_wipe", "arm_R": {"at": (-0.04, COUNTER + 0.028, O_EDGE + 0.03)}, "spine": (20, 3, 0), "head": (0, 6, 0)},
    "o_wipe_d": {"base": "o_wipe", "arm_R": {"at": (0.12, COUNTER + 0.028, O_EDGE + 0.005)}, "spine": (18, -3, 0)},
    "o_greet_up": {
        "base": "o_idle",
        "hips": {"drop": 0.004, "shift": (0, 0, O_STEP - 0.04)},
        "spine": (-2, 0, 0), "chest": (-4, 0, 0), "neck": (-2, 0, 0), "head": (-4, 0, 0),
        "arm_L": {"at": (0.23, *O_REST)},
        "arm_R": {"upper": (0.6, 0.3, 0.45), "fore": (-0.1, 1, 0.12), "pole": (0.8, -0.5, -0.3), "curl": 0.03, "thumb": 0.0, "spread": 1.0,
                  "hand": {"fingers": (-0.15, 0.98, 0.05), "palm": (0.05, -0.05, 1), "space": "chest"}},
    },
    "o_greet_out": {
        "base": "o_greet_up",
        "spine": (-2, 0, -3), "head": (-4, 0, -5),
        "arm_R": {"upper": (0.66, 0.32, 0.42), "fore": (0.5, 0.86, 0.1),
                  "hand": {"fingers": (0.55, 0.83, 0.05), "palm": (-0.05, -0.05, 1), "space": "chest"}},
    },
    "o_greet_bow": {
        "base": "o_idle",
        "hips": {"drop": 0.02, "shift": (0, 0, O_STEP - 0.08), "rot": (5, 0, 0)},
        "spine": (18, 0, 0), "chest": (8, 0, 0), "neck": (4, 0, 0), "head": (2, 0, 0),
        "arms": {"at": (0.2, *O_REST)},
    },
    "o_bow_ready": {
        "base": "o_stand",
        "hips": {"drop": 0.012, "shift": (0, 0, 0.1)},
        "legs": {"at": (0, 0, 0.1), "space": "rest"},
        "spine": (2, 0, 0), "chest": (0, 0, 0), "head": (-4, 0, 0),
        "arms": {"at": (0.075, -0.075, 0.2), "space": "hips", "effector": "palm", "pole": (0.9, -0.3, -0.3),
                 "hand": {"fingers": (-0.7, -0.68, 0.2), "palm": (-0.1, 0.2, -0.97), "space": "hips"}, "curl": 0.22, "thumb": 0.15},
    },
    "o_bow_low": {
        "base": "o_bow_ready",
        "hips": {"drop": 0.03, "shift": (0, 0, -0.04), "rot": (16, 0, 0)},
        "spine": (22, 0, 0), "chest": (8, 0, 0), "neck": (6, 0, 0), "head": (6, 0, 0),
        "arms": {"at": (0.075, -0.1, 0.19)},
    },
    "o_cook": {
        "base": "o_stand",
        "hips": {"drop": 0.016, "shift": (0, 0, COOK_STEP)},
        "legs": {"at": (0, 0, COOK_STEP), "space": "rest"},
        "spine": (8, 0, 0), "chest": (4, 0, 0), "neck": (6, 0, 0), "head": (4, 0, 0),
        "arm_R": {"at": (0.28, 1.15, 0.24), "space": "world", "effector": "power", "pole": (0.5, -0.8, -0.4),
                  "hand": {"grip": (0.84, 0.03, 0.54), "down": (0, -1, 0)}, **FIST},
        "arm_L": {"at": (0.14, 1.38, 0.38), "space": "world", "effector": "power", "pole": (0.4, -1.0, -0.3),
                  "hand": {"grip": (-0.3, -0.42, 0.86), "down": (0, -0.9, -0.44)}, **FIST},
        "props": {"tebo": 1, "ladle": 1},
    },
    "o_strain": {"base": "o_cook", "spine": (9, -18, 0), "chest": (5, -9, 0), "head": (5, -16, 0)},
    "o_shake_up": {"base": "o_strain", "spine": (6, -20, 0), "head": (2, -16, 0),
                   "arm_R": {"at": (0.27, 1.34, 0.22), "hand": {"grip": (0.82, 0.12, 0.55), "down": (0, -1, 0)}}},
    "o_shake_down": {"base": "o_strain", "spine": (10, -20, 0), "head": (6, -16, 0),
                     "arm_R": {"at": (0.27, 1.25, 0.23), "hand": {"grip": (0.82, -0.1, 0.55), "down": (0, -1, 0)}}},
    "o_ladle_dip": {"base": "o_cook", "spine": (11, 5, 0), "chest": (5, 3, 0), "head": (6, 4, 0),
                    "arm_L": {"at": (0.14, 1.36, 0.42), "hand": {"grip": (-0.3, -0.55, 0.78), "down": (0, -0.82, -0.57)}}},
    "o_ladle_lift": {"base": "o_cook", "spine": (7, 4, 0), "head": (2, 3, 0),
                     "arm_L": {"at": (0.15, 1.46, 0.36), "hand": {"grip": (-0.3, -0.35, 0.89), "down": (0, -0.93, -0.37)}}},
    "o_ladle_pour": {"base": "o_cook", "spine": (8, 3, 0), "head": (4, 2, 0),
                     "arm_L": {"at": (0.16, 1.45, 0.36), "hand": {"grip": (-0.3, -0.35, 0.89), "down": (-0.8, -0.5, -0.33)}}},
    "o_plate": {
        "base": "o_stand",
        "hips": {"drop": 0.014, "shift": (0, 0, COOK_STEP)},
        "legs": {"at": (0, 0, COOK_STEP), "space": "rest"},
        "spine": (9, 0, 0), "chest": (5, 0, 0), "neck": (10, 0, 0), "head": (12, 0, 0),
        "arm_L": {"at": (0.09, 1.06, 0.3 + COOK_STEP), "space": "world", "effector": "palm", "pole": (0.9, -0.6, -0.2),
                  "hand": {"fingers": (-0.55, 0.0, 0.83), "palm": (-0.35, 0.93, 0.1)}, "curl": 0.32, "thumb": 0.1},
        "arm_R": {"at": (0.09, 1.2, 0.29 + COOK_STEP), "space": "world", "effector": "grip", "pole": (0.95, -0.2, -0.35),
                  "hand": {"tool": (-0.45, -0.8, 0.4), "palm": (-0.75, -0.2, -0.6)}, **STICKS},
        "props": {"sticks": 1},
    },
    "o_plate_pick": {"base": "o_plate", "head": (11, -4, 0),
                     "arm_R": {"at": (0.1, 1.215, 0.285 + COOK_STEP), "hand": {"tool": (-0.15, -0.85, 0.5), "palm": (-0.8, -0.1, -0.55)}}},
    "o_plate_place": {"base": "o_plate", "head": (13, 2, 0),
                      "arm_R": {"at": (0.085, 1.19, 0.295 + COOK_STEP), "hand": {"tool": (-0.62, -0.74, 0.26), "palm": (-0.65, -0.2, -0.7)}}},
    "o_carry": {
        "base": "o_stand",
        "hips": {"drop": 0.014},
        "spine": (4, 0, 0), "chest": (2, 0, 0), "neck": (4, 0, 0), "head": (0, 0, 0),
        "arms": {"at": (0.094, -0.085, 0.3), "space": "chest", "effector": "palm", "pole": (0.8, -0.6, -0.2),
                 "hand": {**CRADLE, "space": "chest"}, "curl": 0.24, "thumb": 0.05, "spread": 0.2},
    },
    "o_serve_reach": {
        "base": "o_carry",
        "hips": {"drop": 0.02, "shift": (0, 0, O_STEP + 0.04), "rot": (6, 0, 0)},
        "legs": {"at": (0, 0, O_STEP + 0.04), "space": "rest"},
        "spine": (14, 0, 0), "chest": (6, 0, 0), "neck": (2, 0, 0), "head": (2, 0, 0),
        "arms": {"at": (0.094, COUNTER + 0.14, O_BOWL - 0.1), "space": "world", "hand": {**CRADLE, "space": "world"}},
    },
    "o_serve_touch": {
        "base": "o_serve_reach",
        "hips": {"drop": 0.03, "shift": (0, 0, O_STEP + 0.05), "rot": (10, 0, 0)},
        "spine": (22, 0, 0), "chest": (9, 0, 0), "neck": (0, 0, 0), "head": (-2, 0, 0),
        "arms": {"at": (0.094, COUNTER + 0.03, O_BOWL), "pole": (0.95, -0.3, -0.25),
                 "hand": {"fingers": (-0.2, -0.2, 0.96), "palm": (-0.45, 0.85, 0.2), "space": "world"}, "curl": 0.5, "sink": 0.022},
    },
    "o_serve_release": {
        "base": "o_serve_touch",
        "hips": {"drop": 0.02, "shift": (0, 0, O_STEP + 0.03), "rot": (6, 0, 0)},
        "spine": (15, 0, 0), "chest": (6, 0, 0), "neck": (-4, 0, 0), "head": (-10, 0, 0),
        "arms": {"at": (0.21, COUNTER + 0.09, O_BOWL - 0.16), "curl": 0.1, "spread": 0.6, "effector": "palm",
                 "hand": {"fingers": (-0.15, 0.15, 0.97), "palm": (-0.75, -0.65, 0.05), "space": "world"}},
    },
    "o_walk": {
        "spine": (4, 0, 0), "chest": (2, 0, 0), "neck": (2, 0, 0), "head": (-4, 0, 0),
        "arms": {"at": (0.094, -0.085, 0.3), "space": "chest", "effector": "palm", "pole": (0.8, -0.6, -0.2),
                 "hand": {**CRADLE, "space": "chest"}, "curl": 0.24, "thumb": 0.05, "spread": 0.2},
        "legs": {"at": (0, 0, 0), "space": "rest"},
    },
    "o_walk_free": {
        "spine": (4, 0, 0), "chest": (2, 0, 0), "neck": (2, 0, 0), "head": (-4, 0, 0),
        "arms": {"upper": (0.12, -1, 0.04), "fore": (0.02, -0.95, 0.32), "curl": 0.4, "thumb": 0.25},
        "legs": {"at": (0, 0, 0), "space": "rest"},
    },
    "o_rap_draw": {
        "base": "o_idle",
        "arm_L": {"at": (0.27, COUNTER + 0.17, O_EDGE - 0.13), "effector": "power", "pole": (0.9, -0.4, -0.4),
                  "hand": {"grip": (-0.2, 0.5, 0.84), "down": (0, -0.86, 0.5)}, **FIST},
        "props": {"ladle": 1},
    },
    "o_rap_wind": {
        "base": "o_idle",
        "hips": {"drop": -0.035, "shift": (0, 0, O_STEP + 0.02), "rot": (-3, 0, 0)},
        "legs": {"at": (0, 0, O_STEP + 0.02), "space": "rest", "heel": 26},
        "spine": (0, 5, 0), "chest": (-5, 5, 0), "neck": (6, -5, 0), "head": (8, -5, 0),
        "arm_L": {"at": (0.2, 1.74, 0.24), "effector": "power", "pole": (0.9, 0.2, -0.4), "shrug": 6,
                  "hand": {"grip": (0.1, 0.85, -0.5), "down": (0, 0.5, 0.85)}, **FIST},
        "props": {"ladle": 1},
    },
    "o_rap_high": {"base": "o_rap_wind", "spine": (-2, 6, 0), "arm_L": {"at": (0.2, 1.78, 0.2), "hand": {"grip": (0.1, 0.78, -0.62), "down": (0, 0.62, 0.78)}}},
    "o_rap_hit": {
        "base": "o_rap_wind",
        "hips": {"drop": -0.03, "shift": (0, 0, O_STEP + 0.05), "rot": (10, 0, 0)},
        "legs": {"at": (0, 0, O_STEP + 0.04), "space": "rest", "heel": 34},
        "spine": (25, -4, 0), "chest": (10, -4, 0), "neck": (-9, 2, 0), "head": (-13, 2, 0),
        "arm_L": {**ladle(RAP_HEADS[0], (-0.42, -0.2, 0.885), (0, -0.98, -0.2)), "pole": (0.9, 0.25, -0.3), "shrug": 8, **FIST},
    },
    "o_rap_lift": {
        "base": "o_rap_hit",
        "hips": {"drop": -0.035, "shift": (0, 0, O_STEP + 0.04), "rot": (7, 0, 0)},
        "spine": (17, -2, 0), "chest": (6, -2, 0),
        "arm_L": {"at": (0.14, 1.76, 0.56), "hand": {"grip": (-0.12, 0.62, 0.77), "down": (0, -0.77, 0.62)}},
    },
    "o_rap_hit2": {
        "base": "o_rap_hit",
        "hips": {"drop": -0.02, "shift": (0, 0, O_STEP + 0.05), "rot": (11, 0, 0)},
        "spine": (27, -4, 0),
        "arm_L": ladle(RAP_HEADS[1], (-0.42, -0.3, 0.855), (0, -0.95, -0.3)),
    },
    "o_rap_away": {
        "base": "o_idle",
        "hips": {"drop": 0.0, "shift": (0, 0, O_STEP + 0.02)},
        "legs": {"at": (0, 0, O_STEP + 0.02), "space": "rest"},
        "spine": (4, 0, 0), "chest": (0, 0, 0), "neck": (4, 0, 0), "head": (6, 0, 0),
        "arm_L": {"at": (0.26, 1.34, 0.36), "effector": "power", "pole": (0.9, -0.5, -0.3),
                  "hand": {"grip": (0.1, 0.9, 0.42), "down": (0, -0.42, 0.9)}, **FIST},
        "props": {"ladle": 1},
    },
    "o_glare": {
        "base": "o_idle",
        "hips": {"drop": 0.0, "shift": (0, 0, O_STEP + 0.03), "rot": (4, 0, 0)},
        "spine": (10, 0, 0), "chest": (4, 0, 0), "neck": (-3, 0, 0), "head": (-4, 0, 0),
        "arm_L": {"at": (0.12, 1.36, 0.66), "effector": "power", "pole": (0.9, -0.5, -0.2), "shrug": 5,
                  "hand": {"grip": (-0.08, 0.06, 1.0), "down": (0, -1, 0.06)}, **FIST},
        "props": {"ladle": 1},
    },
    "o_glare_jab": {
        "base": "o_glare", "spine": (13, 0, 0), "head": (-2, 0, 0),
        "arm_L": {"at": (0.1, 1.38, 0.84), "hand": {"grip": (-0.08, -0.05, 1.0), "down": (0, -1, -0.05)}},
    },
}

GUEST_GAIT = {"speed": 1.25, "duty": 0.56, "arm": 19, "twist": 6, "tilt": 2.5, "bob": 0.024, "sway": 0.016, "clear": 0.065, "lift": 48, "strike": 15}
OWNER_GAIT = {"speed": 1.0, "duty": 0.62, "twist": 5, "tilt": 2.0, "bob": 0.018, "sway": 0.02, "clear": 0.05, "lift": 40, "strike": 12, "arm_weight": 0.0}
OWNER_SHUFFLE = {"speed": 0.6, "duty": 0.6, "clear": 0.045, "bob": 0.012, "tilt": 1.5}
# 1.8 times the 1.9 m/s the game walks a guest at.
RUN_GAIT = {"speed": 3.4, "duty": 0.3, "max_reach": 0.42, "front": 0.36, "kick": 0.3, "lift": 58, "strike": 6, "bob": 0.045,
            "sway": 0.008, "twist": 9, "tilt": 2.0, "width": -0.05, "arm": 36, "elbow": 80, "elbow_gain": 0.35, "arm_out": 0.16}
UPPER = ["spine", "arm_L", "arm_R"]
CLAPS = (0.3, 0.6, 0.9, 1.2, 1.5)
FIST_BEATS = (0.4, 0.8, 1.2)
RUBS = (0.9, 1.1, 1.3, 1.5, 1.7)
RAP_HITS = (1.0, 1.4)

CLIPS = {
    "guest": {
        "idle": {
            "duration": 6.0, "loop": True,
            "keys": [(0, "stand"), (1.6, "idle_shift"), (2.9, "idle_shift"), (4.3, "idle_look"), (5.0, "idle_look"), (6.0, "stand")],
            "layers": [("breath", {"period": 3.0}), ("sway", {"period": 6.0, "x": 0.006, "roll": 0.5})],
        },
        "shiver": {
            "duration": 2.4, "loop": True,
            "keys": [(0, "shiver_a"), (0.3, "shiver_b"), (0.6, "shiver_a"), (0.9, "shiver_b"), (1.2, "shiver_a"),
                     (1.5, "shiver_b"), (1.8, "shiver_a"), (2.1, "shiver_b"), (2.4, "shiver_a")],
            "layers": [("bounce", {"period": 0.6, "amp": 0.007}), ("tremble", {"cycles": 19, "amp": 1.0}), ("breath", {"period": 2.4, "amp": 0.8})],
        },
        "walk": {
            "duration": 1.0, "loop": True,
            "keys": [(0, "walk"), (1.0, "walk")],
            "layers": [("gait", GUEST_GAIT)],
        },
        "sit_down": {
            "floor": (EDGE, COUNTER), "duration": 1.4, "loop": False,
            "keys": [(0, "stand"), (0.45, "sit_crouch"), (0.95, "sit_settle", {"lag": {"leg_R": 0.25}}), (1.4, "sit")],
        },
        "sit_idle": {
            "floor": (EDGE, COUNTER), "duration": 5.0, "loop": True,
            "keys": [(0, "sit"), (1.7, "sit_look"), (3.2, "sit_look"), (5.0, "sit")],
            "layers": [("breath", {"period": 2.5, "amp": 0.9})],
        },
        "eat": {
            "floor": (EDGE, COUNTER), "duration": 2.6, "loop": False,
            "keys": [(0, "sit"), (0.5, "eat_dip"), (0.72, "eat_lift", {"ease": "in"}), (1.2, "eat_mouth", {"ease": "out"}),
                     (1.62, "eat_slurp"), (2.0, "eat_slurp_end"), (2.6, "sit")],
        },
        "sip": {
            "floor": (EDGE, COUNTER), "duration": 3.0, "loop": False,
            "keys": [(0, "sit"), (0.22, "sip_hold", {"ease": "out"}), (0.95, "sip_up"), (1.55, "sip_drink"), (2.1, "sip_up"),
                     (2.82, "sip_hold"), (3.0, "sit")],
            "layers": [("sip", {})],
        },
        "wave": {
            "duration": 1.9, "loop": False, "only": ["arm_R"],
            "keys": [(0, "wave_ready"), (0.36, "wave_out"), (0.62, "wave_in"), (0.88, "wave_out"), (1.14, "wave_in"),
                     (1.4, "wave_out"), (1.9, "wave_ready")],
        },
        "satisfied": {
            "floor": (EDGE, COUNTER), "duration": 2.8, "loop": False,
            "keys": [(0, "sit"), (0.4, "satisfied_lift"), (0.85, "satisfied"), (1.7, "satisfied_out", {"ease": "soft"}),
                     (2.1, "satisfied_out"), (2.45, "satisfied_lift"), (2.8, "sit")],
        },
        "stand_up": {
            "floor": (EDGE, COUNTER), "duration": 1.3, "loop": False,
            "keys": [(0, "sit"), (0.4, "rise_ready", {"lag": {"leg_R": 0.25}}), (0.85, "rise_up"), (1.3, "stand")],
        },
        "run": {
            "duration": 0.7, "loop": True,
            "keys": [(0, "run"), (0.7, "run")],
            "layers": [("run", RUN_GAIT)],
        },
        "clap": {
            "duration": 1.9, "loop": False, "only": UPPER, "marks": {"claps": list(CLAPS)},
            "keys": [(0, "emote"), (0.1, "clap_near"), (0.2, "clap_open"),
                     *(key for t in CLAPS for key in ((t, "clap_shut", {"ease": "in"}), (round(t + 0.15, 2), "clap_open", {"ease": "out"}))),
                     (1.78, "clap_near"), (1.9, "emote")],
        },
        "bow": {
            "duration": 1.6, "loop": False, "only": UPPER,
            "keys": [(0, "emote"), (0.25, "bow_ready"), (0.6, "bow_low", {"ease": "out"}), (0.85, "bow_low"), (1.25, "bow_ready"), (1.6, "emote")],
        },
        "laugh": {
            "duration": 2.4, "loop": False, "only": UPPER,
            "keys": [(0, "emote"), (0.3, "laugh", {"ease": "out"}), (0.9, "laugh"), (1.25, "laugh_fold"), (1.6, "laugh"), (2.0, "laugh"), (2.4, "emote")],
            "layers": [("shake", {"period": 0.19, "window": (0.25, 2.1), "shrug": 7, "chest": (2.2, 0, 0), "head": (2.5, 0, 0)})],
        },
        "rub_hands": {
            "duration": 2.3, "loop": False, "only": UPPER,
            "keys": [(0, "emote"), (0.15, "rub_near"), (0.35, "rub_a"), *((round(0.35 + 0.12 * i, 2), "rub_b" if i % 2 else "rub_a") for i in range(1, 13)),
                     (2.1, "rub_near"), (2.3, "emote")],
        },
        "slump": {
            "duration": 2.4, "loop": False, "only": UPPER,
            "keys": [(0, "slump_ready"), (0.3, "slump_drop", {"ease": "in"}), (0.5, "slump", {"ease": "out"}), (1.8, "slump"), (2.4, "slump_ready")],
            "layers": [("shake", {"period": 0.55, "window": (0.6, 1.7), "head": (0, 9, 0), "neck": (0, 4, 0)})],
        },
        "hold_can": {
            "duration": 2.0, "loop": True, "only": ["arm_R"],
            "keys": [(0, "can_hold"), (2.0, "can_hold")],
            "layers": [("breath", {"period": 2.0, "amp": 0.7})],
        },
        "cheers": {
            "duration": 1.7, "loop": False, "only": ["arm_R"], "marks": {"contact": 0.8},
            "keys": [(0, "can_ready"), (0.4, "cheers_up", {"ease": "out"}), (0.65, "cheers_up"), (0.8, "cheers_clink", {"ease": "in"}),
                     (1.0, "cheers_up", {"ease": "out"}), (1.3, "cheers_up"), (1.7, "can_ready")],
        },
        "hold_can_seated": {
            "floor": (EDGE, COUNTER), "duration": 2.0, "loop": True, "only": ["arm_R"],
            "keys": [(0, "scan_hold"), (2.0, "scan_hold")],
            # A clip that never moves packs down to a single key and no length, which a looping action cannot play.
            "layers": [("breath", {"period": 2.0, "amp": 0.7})],
        },
        "cheers_seated": {
            "floor": (EDGE, COUNTER), "duration": 1.7, "loop": False, "only": ["arm_R"], "marks": {"contact": 0.8},
            "keys": [(0, "scan_hold"), (0.4, "scan_up", {"ease": "out"}), (0.65, "scan_up"), (0.8, "scan_clink", {"ease": "in"}),
                     (1.0, "scan_up", {"ease": "out"}), (1.3, "scan_up"), (1.7, "scan_hold")],
        },
        "drink": {
            "duration": 2.3, "loop": False, "only": ["arm_R", "head"], "marks": {"sip": [0.8, 1.5]},
            "keys": [(0, "can_ready"), (0.5, "drink_lift"), (0.8, "drink_sip"), (1.5, "drink_sip"), (1.8, "drink_lift"), (2.3, "can_ready")],
        },
        "drink_seated": {
            "floor": (EDGE, COUNTER), "duration": 2.3, "loop": False, "only": ["arm_R", "head"], "marks": {"sip": [0.8, 1.5]},
            "keys": [(0, "scan_hold"), (0.5, "sdrink_lift"), (0.8, "sdrink_sip"), (1.5, "sdrink_sip"), (1.8, "sdrink_lift"), (2.3, "scan_hold")],
        },
        "highfive": {
            "duration": 1.3, "loop": False, "only": ["arm_R"], "marks": {"contact": 0.5},
            "keys": [(0, "five_ready"), (0.3, "five_back", {"ease": "out"}), (0.5, "five_hit", {"ease": "in"}), (0.7, "five_recoil", {"ease": "out"}),
                     (0.9, "five_recoil"), (1.3, "five_ready")],
        },
        "fist_shake": {
            "duration": 1.9, "loop": False, "only": ["arm_R"], "marks": {"beats": list(FIST_BEATS)},
            "keys": [(0, "fist_ready"), (0.2, "fist_up", {"ease": "out"}),
                     *(key for i, t in enumerate(FIST_BEATS) for key in ((t, "fist_down", {"ease": "in"}), (round(t + 0.2, 2), "fist_up", {"ease": "out"}))[:2 if i < 2 else 1]),
                     (1.5, "fist_down"), (1.9, "fist_ready")],
        },
        "throw": {
            "duration": 1.6, "loop": False, "marks": {"release": 0.8},
            "keys": [(0, "stand"), (0.4, "throw_wind", {"ease": "out"}), (0.67, "throw_cock", {"ease": "in"}), (0.8, "throw_release", {"ease": "linear"}),
                     (1.0, "throw_follow", {"ease": "out"}), (1.3, "throw_recover"), (1.6, "stand")],
        },
        "flinch": {
            "duration": 2.3, "loop": False, "marks": {"rubs": list(RUBS)},
            "keys": [(0, "stand"), (0.1, "flinch_duck", {"ease": "snap"}), (0.5, "flinch_duck"),
                     *((t, "flinch_rub_b" if i % 2 else "flinch_rub_a") for i, t in enumerate(RUBS)), (2.3, "stand")],
            "layers": [("shake", {"period": 0.09, "window": (0.08, 0.55), "fade": 0.1, "head": (1.6, 0, 1.2), "shrug": 2.5})],
        },
        "flinch_seated": {
            "floor": (EDGE, COUNTER), "duration": 2.3, "loop": False, "marks": {"rubs": list(RUBS)},
            "keys": [(0, "sit"), (0.1, "sflinch_duck", {"ease": "snap"}), (0.5, "sflinch_duck"),
                     *((t, "sflinch_rub_b" if i % 2 else "sflinch_rub_a") for i, t in enumerate(RUBS)), (2.3, "sit")],
            "layers": [("shake", {"period": 0.09, "window": (0.08, 0.55), "fade": 0.1, "head": (1.6, 0, 1.2), "shrug": 2.5})],
        },
        "wobble": {
            "floor": (EDGE, COUNTER), "duration": 2.2, "loop": False, "marks": {"tips": [0.1, 0.3, 0.5, 0.7, 0.9]},
            "keys": [(0, "sit"), (0.1, "wobble_L", {"ease": "out"}), (0.3, "wobble_R"), (0.5, "wobble_L"), (0.7, "wobble_r"), (0.9, "wobble_l"),
                     (1.25, "wobble_catch"), (1.7, "wobble_catch"), (2.2, "sit")],
        },
        "crouch_down": {
            "duration": 0.7, "loop": False,
            "keys": [(0, "stand"), (0.3, "crouch_half", {"ease": "in"}), (0.7, "crouch_near", {"ease": "out"})],
        },
        "crouch_idle": {
            "duration": 2.4, "loop": True,
            "keys": [(0, "crouch_near"), (0.6, "crouch_far"), (1.2, "crouch_near"), (1.8, "crouch_far"), (2.4, "crouch_near")],
            "layers": [("breath", {"period": 2.4, "amp": 0.8})],
        },
        "crouch_up": {
            "duration": 0.8, "loop": False,
            "keys": [(0, "crouch_near"), (0.35, "crouch_half", {"ease": "in"}), (0.8, "stand", {"ease": "out"})],
        },
        "jump": {
            "duration": 0.3, "loop": False,
            "keys": [(0, "jump_push"), (0.1, "jump_push"), (0.3, "jump_tuck", {"ease": "out"})],
        },
        "jump_air": {
            "duration": 0.8, "loop": True,
            "keys": [(0, "jump_tuck"), (0.4, "jump_tuck_b"), (0.8, "jump_tuck")],
        },
        "jump_land": {
            "duration": 0.4, "loop": False,
            "keys": [(0, "jump_tuck"), (0.06, "jump_land", {"ease": "snap"}), (0.14, "jump_land"), (0.4, "stand", {"ease": "out"})],
        },
        "sit_bench": {
            "duration": 5.0, "loop": True,
            "keys": [(0, "bench"), (1.7, "bench_look"), (3.2, "bench_look"), (5.0, "bench")],
            "layers": [("breath", {"period": 2.5, "amp": 0.9})],
        },
    },
    "owner": {
        "idle": {
            "floor": (O_EDGE, COUNTER), "duration": 6.0, "loop": True,
            "keys": [(0, "o_idle"), (2.0, "o_idle_shift"), (3.6, "o_idle_shift"), (6.0, "o_idle")],
            "layers": [("breath", {"period": 3.0})],
        },
        "wipe": {
            "floor": (O_EDGE, COUNTER), "duration": 3.0, "loop": True,
            "keys": [(0, "o_wipe_a"), (0.375, "o_wipe_b", {"ease": "linear"}), (0.75, "o_wipe_c", {"ease": "linear"}),
                     (1.125, "o_wipe_d", {"ease": "linear"}), (1.5, "o_wipe_a", {"ease": "linear"}),
                     (1.875, "o_wipe_b", {"ease": "linear"}), (2.25, "o_wipe_c", {"ease": "linear"}),
                     (2.625, "o_wipe_d", {"ease": "linear"}), (3.0, "o_wipe_a", {"ease": "linear"})],
            "layers": [("breath", {"period": 3.0, "amp": 0.6})],
        },
        "greet": {
            "floor": (O_EDGE, COUNTER), "duration": 2.8, "loop": False,
            "keys": [(0, "o_idle"), (0.45, "o_greet_up", {"ease": "out"}), (0.7, "o_greet_out"), (0.95, "o_greet_up"), (1.2, "o_greet_out"),
                     (1.45, "o_greet_up"), (1.95, "o_greet_bow"), (2.25, "o_greet_bow"), (2.8, "o_idle")],
        },
        "cook": {
            "duration": 4.0, "loop": True,
            "keys": [(0, "o_strain"), (0.3, "o_shake_up"), (0.48, "o_shake_down", {"ease": "in"}), (0.7, "o_shake_up"),
                     (0.88, "o_shake_down", {"ease": "in"}), (1.1, "o_shake_up"), (1.28, "o_shake_down", {"ease": "in"}),
                     (1.75, "o_strain"), (2.3, "o_ladle_dip"), (2.8, "o_ladle_lift"), (3.2, "o_ladle_pour"),
                     (3.5, "o_ladle_pour"), (4.0, "o_strain")],
            "layers": [("breath", {"period": 4.0, "amp": 0.6})],
        },
        "plate": {
            "duration": 1.6, "loop": False,
            "keys": [(0, "o_plate"), (0.22, "o_plate_pick"), (0.45, "o_plate_place"), (0.68, "o_plate_pick"), (0.92, "o_plate_place"),
                     (1.15, "o_plate"), (1.6, "o_carry")],
        },
        "serve": {
            "floor": (O_EDGE, COUNTER), "duration": 2.0, "loop": False,
            "keys": [(0, "o_carry"), (0.55, "o_serve_reach", {"lag": {"leg_R": 0.3}}), (1.0, "o_serve_touch", {"ease": "out"}),
                     (1.12, "o_serve_touch"), (1.45, "o_serve_release"), (2.0, "o_idle")],
        },
        "bow": {
            "floor": (O_EDGE, COUNTER), "duration": 2.4, "loop": False,
            "keys": [(0, "o_idle"), (0.45, "o_bow_ready"), (1.0, "o_bow_low"), (1.45, "o_bow_low"), (1.95, "o_bow_ready"), (2.4, "o_idle")],
        },
        "rap": {
            "floor": (O_EDGE, COUNTER), "duration": 2.5, "loop": False, "marks": {"hits": list(RAP_HITS)}, "aim": [list(head) for head in RAP_HEADS],
            "keys": [(0, "o_idle"), (0.15, "o_rap_draw"), (0.55, "o_rap_wind", {"ease": "out"}), (0.8, "o_rap_high"),
                     (RAP_HITS[0], "o_rap_hit", {"ease": "in"}), (1.05, "o_rap_hit"), (1.22, "o_rap_lift", {"ease": "out"}),
                     (RAP_HITS[1], "o_rap_hit2", {"ease": "in"}), (1.5, "o_rap_hit2"), (1.9, "o_rap_away", {"ease": "out"}), (2.5, "o_idle")],
        },
        "rap_once": {
            "floor": (O_EDGE, COUNTER), "duration": 2.1, "loop": False, "marks": {"hits": [RAP_HITS[0]]}, "aim": [list(RAP_HEADS[0])],
            "keys": [(0, "o_idle"), (0.15, "o_rap_draw"), (0.55, "o_rap_wind", {"ease": "out"}), (0.8, "o_rap_high"),
                     (RAP_HITS[0], "o_rap_hit", {"ease": "in"}), (1.12, "o_rap_hit"), (1.5, "o_rap_away", {"ease": "out"}), (2.1, "o_idle")],
        },
        "glare": {
            "floor": (O_EDGE, COUNTER), "duration": 2.6, "loop": False, "marks": {"point": 0.5},
            "keys": [(0, "o_idle"), (0.15, "o_rap_draw"), (0.5, "o_glare", {"ease": "out"}), (0.88, "o_glare"), (1.0, "o_glare_jab", {"ease": "in"}),
                     (1.15, "o_glare", {"ease": "out"}), (1.3, "o_glare_jab", {"ease": "in"}), (1.5, "o_glare", {"ease": "out"}), (1.95, "o_glare"), (2.6, "o_idle")],
        },
        "walk": {
            "duration": 0.9, "loop": True,
            "keys": [(0, "o_walk"), (0.9, "o_walk")],
            "layers": [("gait", OWNER_GAIT)],
        },
        "walk_free": {
            "duration": 0.9, "loop": True,
            "keys": [(0, "o_walk_free"), (0.9, "o_walk_free")],
            "layers": [("gait", {**OWNER_GAIT, "arm_weight": 1.0, "arm": 14})],
        },
        **{
            f"sidestep{free}_{key}": {
                "duration": 0.7, "loop": True,
                "keys": [(0, pose), (0.7, pose)],
                "layers": [("sidestep", {**OWNER_SHUFFLE, "direction": direction, "lead": lead})],
            }
            for free, pose, lead in (("", "o_walk", 0.0), ("_free", "o_walk_free", O_STEP))
            for key, direction in (("L", 1.0), ("R", -1.0))
        },
    },
}
