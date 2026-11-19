"""Poses and clips as data.

Torso entries are (pitch, yaw, roll) in degrees: pitch leans forward, yaw turns
left, roll tips left. Limb entries are (out, up, forward): metres for IK targets
(`at`), plain directions for FK (`upper`, `fore`, `lower`) and hand axes.
`space` says what an IK target is measured from: `world` is the character root
(the stool centre on the ground for seated guests), `rest` the rest ankle,
`chest`, `head`, `hips` and `mouth` follow the posed body.
"""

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
}

GUEST_GAIT = {"speed": 1.25, "duty": 0.56, "arm": 19, "twist": 6, "tilt": 2.5, "bob": 0.024, "sway": 0.016, "clear": 0.065, "lift": 48, "strike": 15}
OWNER_GAIT = {"speed": 1.0, "duty": 0.62, "twist": 5, "tilt": 2.0, "bob": 0.018, "sway": 0.02, "clear": 0.05, "lift": 40, "strike": 12, "arm_weight": 0.0}
OWNER_SHUFFLE = {"speed": 0.6, "duty": 0.6, "clear": 0.045, "bob": 0.012, "tilt": 1.5}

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
