"""Builds public/models/park.glb: ばんび児童公園, the neighbourhood children's park the side lane past the
alley's far end comes out at (tools/blender/alley/build.py LANE). A packed-earth field for playground
games with the play things, the benches and the trees round its edge, closed by a hedge on every side,
and the town that stands round it: the neighbours' houses, a block of flats, the poles and their wires.

Usage: npm run assets:park   (this script, then gltfpack; npm run assets:low -- park for the phone file).
tools/blender/park/verify.py checks the result against the alley and renders a plan of it.

The park is authored in world coordinates (three.js axes, metres) with the alley's mesh kit, so it shares
its look: flat materials tinted per vertex, the practical lights baked into vertex colour. Its only
pictures are the alley's atlas of lit windows and those of the two image-to-3D play things (src/tripo).
What weather does to it is drawn by the page (src/materials/ground.js): vertex alpha tells the earth
where it lies low and water stands, and tells everything else that it is under the open sky, where snow
settles. The script also writes shared/contract.json: the park's entry of world.districts, world.park,
the model's two files and nodes.park, from the same numbers it builds with."""
import json
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "alley"))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import kit  # noqa: E402
import parts as P  # noqa: E402
import tex  # noqa: E402
from kit import MB, ROOT, Tint, collider, empty, frame, material, text  # noqa: E402
from parts import M  # noqa: E402

OUT = os.path.join(ROOT, "public", "models", "park.glb")
CONTRACT = os.path.join(ROOT, "shared", "contract.json")
TRIPO = os.path.join(HERE, "src", "tripo")
TRIANGLE_BUDGET = 80_000
kit.FONTS["jp"] = kit.system_font("ヒラギノ角ゴシック W7.ttc")

# ---------------------------------------------------------------- layout (world metres, +Z away from the cart)

NAME = "ばんび児童公園"
PARK = {"minX": -6.6, "maxX": 24.4, "minZ": 35.0, "maxZ": 66.0}   # the hedge's outer face
EDGE = 0.8                                                           # hedge and low fence
WALK = {"minX": round(PARK["minX"] + EDGE, 3), "maxX": round(PARK["maxX"] - EDGE, 3), "minZ": round(PARK["minZ"] + EDGE, 3), "maxZ": round(PARK["maxZ"] - EDGE, 3)}
GATE = (7.5, 10.1)                                                   # the passage's mouth in the south hedge
FIELD = {"minX": 1.4, "maxX": 16.4, "minZ": 42.0, "maxZ": 57.0}      # kept clear for the playground games
# The district is seen from the side lane and the passage, so they are inside what it is read around:
# a guest in the alley run is 'near' of it 3 m short of the run's far end, past every place a guest first stands.
BOUNDS = {"minX": PARK["minX"], "maxX": PARK["maxX"], "minZ": 26.5, "maxZ": PARK["maxZ"]}
NEAR = 3
LAMP = (1.0, 0.8, 0.54)
COOL = (0.74, 0.9, 1.0)

LAMPS = {"gate": (11.4, 38.6), "south": (3.2, 41.4), "west": (0.9, 49.5), "east": (16.9, 49.5), "north": (8.9, 57.6)}
TREES = [(-4.6, 37.2, 6.2), (1.0, 36.9, 5.4), (17.5, 37.0, 5.8), (22.3, 37.4, 6.4), (-4.9, 42.5, 5.6), (-4.8, 51.5, 6.6),
         (-4.7, 58.4, 5.8), (2.2, 64.3, 6.0), (10.5, 64.4, 6.6), (16.6, 64.2, 5.6), (22.6, 63.8, 6.2), (22.4, 42.0, 6.0),
         (22.6, 48.6, 5.4), (22.6, 56.2, 6.4)]
# name: (x, z, yaw the sitter faces, with a back)
BENCHES = {"south_w": (1.2, 40.9, 0.0, True), "south_e": (15.6, 40.9, 0.0, True), "west": (0.75, 44.5, math.pi / 2, False),
           "east": (17.0, 44.5, -math.pi / 2, False), "north": (11.8, 57.75, math.pi, True)}
SHRUBS = {"south": [(18.6, 39.4, 0.78, 1.95), (19.9, 39.6, 0.9, 2.1), (21.2, 39.3, 0.75, 1.9)],
          "west": [(-3.4, 55.6, 0.8, 1.95), (-2.2, 55.9, 0.78, 2.0)],
          "north": [(21.0, 58.3, 0.8, 2.0), (21.6, 59.3, 0.82, 2.05)]}
SWINGS = (-2.6, 47.0)
SLIDE = (7.05, 61.0)
SANDBOX = (11.2, 14.8, 59.6, 62.4)
GYM = (17.8, 61.4)
PIPES = (20.22, 45.2)
MOUND = (20.2, 52.6)
TOILET = (-4.0, -0.4, 60.6, 63.6)
SCREEN = (-3.5, -0.9, 59.3, 59.45)
VENDING = [(12.7, 37.12, "p_white", "p_blue"), (13.8, 37.12, "p_red", "p_white")]
PILLAR = (10.75, 36.5)
NOTICE = (5.9, 37.4)
CLOCK = (4.6, 40.4)
FOUNTAIN = (-1.4, 39.6)
BOLLARD = (8.8, 35.5)
# What the park got when it was dressed: none of it reaches into the field or closes a way round a large thing.
BARS = (-3.5, 40.7, 42.1, 43.5)              # x, and the z of its three posts
PANDA = (1.9, 60.6, 2.5)                     # x, z, yaw
ELEPHANT = (20.3, 48.7, -1.25)
TYRES = (18.3, 42.25, 5, 0.68)               # x of the first, z, how many, pitch
PERGOLA = (11.0, 15.0, 61.3, 63.4)           # its four posts, over the sandbox's far half
BIN = (15.5, 37.1)
SIGN = (0.2, 53.2)
COURT = (5.4, 12.4, 43.6, 55.4)              # the lime lines of the dodgeball court
# 깡통차기 (shared/kankeri.js): the chalk circle the can stands in, at the middle of the field, and the pen beside it.
CIRCLE = {"x": round((FIELD["minX"] + FIELD["maxX"]) / 2, 2), "z": round((FIELD["minZ"] + FIELD["maxZ"]) / 2, 2), "radius": 1.5}
PEN = {"minX": 7.7, "maxX": 10.1, "minZ": 51.4, "maxZ": 53.4}
# ケイドロ (shared/keidoro.js): nothing is built for it. The jail is the pen, a game is opened at the middle of the pen's north side
# (the side away from the can, so the two keys keep apart), and it is played on the whole walkable ground.
# No player of a game leaves the walkable ground while it runs: every game has it as its 'ground'.
KEIDORO = {"jail": PEN, "gate": {"x": round((PEN["minX"] + PEN["maxX"]) / 2, 2), "z": PEN["maxZ"]}, "ground": WALK}
# ベーゴマ (shared/beigoma.js): a chalk ring west of the can. A game is opened at 'stand', just west of the ring.
# The west lamp stands against that point, so a body waits a step south of it (still within the join reach).
BEIGOMA = {"dohyo": {"x": 3.2, "z": 49.5, "radius": 2.0}, "stand": {"x": 0.6, "z": 49.5}, "ground": WALK}
# だるまさんが転んだ (shared/daruma.js): the 술래 stands at the north lamp ('stand'), which is the post; the start line is chalked
# across the field to the south of it, and the caught wait in a chalk box beside the post.
DARUMA = {"post": {"x": LAMPS["north"][0], "z": LAMPS["north"][1]},
          # Beside the lamp and not in front of it: a camera behind the 술래 who looks out over the field has the pole off to one side.
          "stand": {"x": round(LAMPS["north"][0] - 0.9, 2), "z": round(LAMPS["north"][1] - 0.7, 2)},
          "line": {"z": 46.0, "minX": FIELD["minX"], "maxX": FIELD["maxX"]},
          "box": {"minX": 9.9, "maxX": 12.3, "minZ": 55.6, "maxZ": 56.9},
          "ground": WALK}

# Where the earth lies low and water stands: (x, z, radius along x, along z, turn, how low 0..1).
HOLLOWS = [
    (SWINGS[0], SWINGS[1] - 0.8, 0.8, 0.3, 0.0, 1.0), (SWINGS[0], SWINGS[1] + 0.8, 0.85, 0.32, 0.05, 1.0),      # scuffed under each swing
    (SLIDE[0] + 2.95, SLIDE[1], 0.6, 0.48, 0.0, 1.0),                                                             # the slide's foot
    (8.5, 39.4, 1.1, 0.55, 0.15, 0.8), (-0.8, 40.2, 0.45, 0.36, 0.4, 0.9),                                        # inside the gate, by the tap
    (1.2, 41.45, 0.62, 0.2, 0.0, 0.7), (15.6, 41.45, 0.6, 0.2, 0.0, 0.7), (11.8, 57.2, 0.6, 0.2, 0.0, 0.7),       # where feet rest at the benches
    (1.3, 44.5, 0.2, 0.55, 0.0, 0.6), (16.45, 44.5, 0.2, 0.55, 0.0, 0.6),
    (BARS[0] + 0.05, 41.4, 0.3, 0.55, 0.0, 0.8), (BARS[0] + 0.05, 42.8, 0.3, 0.55, 0.0, 0.8),                     # under the bars
    (PIPES[0], PIPES[1] - 1.55, 0.55, 0.3, 0.0, 0.7), (PIPES[0], PIPES[1] + 1.6, 0.6, 0.32, 0.1, 0.7),            # the pipes' mouths
    (MOUND[0] - 1.9, MOUND[1] + 0.2, 0.35, 0.8, 0.1, 0.6),
    (GYM[0], GYM[1] - 1.6, 0.9, 0.3, 0.0, 0.6),
    (5.1, 46.4, 1.3, 0.8, 0.5, 0.55), (12.9, 53.0, 1.0, 1.4, -0.3, 0.55), (9.3, 50.0, 0.8, 0.55, 0.2, 0.5),     # the field's own
    (3.2, 53.9, 0.9, 0.6, -0.4, 0.5), (14.3, 44.6, 0.7, 1.0, 0.3, 0.5), (8.0, 44.0, 0.6, 0.4, 0.0, 0.45),
    (17.4, 56.9, 0.8, 0.5, 0.2, 0.7), (-2.0, 51.6, 0.7, 0.45, -0.2, 0.6), (21.0, 62.9, 0.6, 0.4, 0.3, 0.6),
]
# The ways feet have worn pale: (points, half width).
TRACKS = [
    ([(8.8, 35.8), (8.8, 40.5), (8.9, 46.0)], 1.1),
    ([(8.8, 39.6), (12.6, 38.5), (13.3, 38.2)], 0.7),
    ([(8.8, 40.2), (4.0, 41.6), (0.2, 42.6), (-1.6, 45.6)], 0.7),
    ([(1.0, 46.8), (-0.4, 53.0), (-0.6, 58.0), (-2.2, 60.0)], 0.6),
    ([(4.4, 58.6), (9.8, 58.9), (10.2, 61.0), (9.6, 62.9), (4.6, 63.0), (3.6, 61.0), (4.4, 58.6)], 0.5),
    ([(16.2, 46.5), (18.6, 47.4), (18.4, 51.0), (17.4, 57.6), (15.6, 60.4)], 0.6),
    ([(16.6, 43.2), (18.4, 43.3), (20.2, 43.6)], 0.5),
]

COLS = {}
JOINTS = []     # welds, bolts and feet: where paint goes first and rust starts


def solid(name, x0, x1, z0, z1, top, bottom=0.0):
    """A walk collider col_park_<name>, kept for the contract."""
    COLS["col_park_" + name] = {"minX": round(min(x0, x1), 3), "maxX": round(max(x0, x1), 3), "minZ": round(min(z0, z1), 3),
                                "maxZ": round(max(z0, z1), 3), "minY": round(bottom, 3), "maxY": round(top, 3)}


def turned(x, z, yaw, u0, u1, w0, w1):
    """The world extent (x0, x1, z0, z1) of a rect given in a frame at (x, z) that faces yaw."""
    pts = [(x + u * math.cos(yaw) + w * math.sin(yaw), z - u * math.sin(yaw) + w * math.cos(yaw)) for u in (u0, u1) for w in (w0, w1)]
    return (min(p[0] for p in pts), max(p[0] for p in pts), min(p[1] for p in pts), max(p[1] for p in pts))


def linear(hex_colour):
    """An sRGB hex colour as a linear tuple."""
    c = [int(hex_colour.lstrip("#")[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


EARTH = (0.62, 0.51, 0.39)
SAND = (0.82, 0.74, 0.58)
LIME = (0.88, 0.86, 0.8)
CHALK = (0.97, 0.96, 0.9)                    # drawn for tonight's game: fresh, where the court's lime is a season old
TAR = (0.2, 0.2, 0.22)
LOT = (0.11, 0.115, 0.12)


def pale_concrete():
    """The alley's concrete, lighter and with half its streaking: there it is kerbs and steps under shop
    lights, here whole walls and pipes under one lamp, which its own tone leaves near black and its
    streaks turn to planks. Half size, as the park's pictures are."""
    source = kit.image("concrete_c")
    source.scale(512, 512)
    px = np.empty(512 * 512 * 4, dtype=np.float32)
    source.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    lin = px[:, :3] ** 2.2
    mean = lin.mean(0, keepdims=True)
    px[:, :3] = np.clip((mean + (lin - mean) * 0.5) * 2.3, 0, 1) ** (1 / 2.2)
    image = bpy.data.images.new("concrete_pale_c", 512, 512, alpha=False)
    image.pixels.foreach_set(px.ravel())
    image.pack()
    kit._images["concrete_pale_c"] = image
    return "concrete_pale_c"


def make_materials():
    wood = material("M_wood_dark", linear("#8a6d55"), rough=0.75)
    tile = material("M_tile__flat", (1, 1, 1), rough=0.45)
    paper = material("M_paper_sign__flat", (1, 1, 1), rough=0.85)
    metal = material("M_metal_dark__flat", (0.3, 0.31, 0.33), rough=0.6, metal=0.6)
    stone = material("M_concrete__flat", (1, 1, 1), rough=0.9)
    # Cast concrete a guest walks up to wears the alley's own concrete: the toilet block, the pipes, the mound.
    cast = material("M_concrete", (1, 1, 1), tex=pale_concrete(), normal="concrete_n", orm="concrete_orm")
    earth = material("M_wet_asphalt__tar_earth", (1, 1, 1), rough=0.92)
    road = material("M_wet_asphalt__tar", (1, 1, 1), rough=0.85)
    plant = material("M_plant__flat", (1, 1, 1), rough=0.7, double=True)
    M.update(
        earth=Tint(earth, EARTH, "earth"),
        sand=Tint(earth, SAND, "sand"),
        lime=Tint(earth, LIME, "lime"),
        chalk=Tint(earth, CHALK, "chalk"),
        paving=material("M_wet_asphalt__paving", (0.62, 0.62, 0.66), rough=0.85),
        tar=Tint(road, TAR, "tar"),
        lot=Tint(road, LOT, "lot"),
        concrete=Tint(cast, (0.9, 0.92, 0.94), "concrete"),
        concrete_dark=Tint(cast, (0.58, 0.58, 0.6), "dark"),
        granite=Tint(cast, (0.66, 0.66, 0.74), "granite"),
        terrazzo=Tint(cast, (0.82, 0.76, 0.7), "terrazzo"),
        # Paint on concrete, pale enough that what wears through it is the concrete.
        faded=Tint(stone, (0.62, 0.43, 0.36), "faded"),
        faded_blue=Tint(stone, (0.38, 0.52, 0.58), "faded_blue"),
        faded_cream=Tint(stone, (0.68, 0.62, 0.44), "faded_cream"),
        bark=Tint(wood, (0.5, 0.46, 0.44), "bark"),
        vine=Tint(wood, (0.36, 0.31, 0.27), "bark_vine"),
        wood_bench=Tint(wood, (0.9, 0.8, 0.66), "bench"),
        wood_trim=Tint(wood, (0.32, 0.27, 0.24), "trim"),
        wood_beam=Tint(wood, (0.6, 0.52, 0.44), "beam"),
        # Clipped leaves are tinted over the matte wall material: on M_plant a hedge's flat top is wet and
        # glossy enough to mirror the cart's lanterns. Only the loose leaves at its edge are M_plant.
        hedge=Tint(stone, (0.07, 0.19, 0.09), "hedge"),
        hedge2=Tint(stone, (0.1, 0.22, 0.09), "hedge2"),
        shrub=Tint(stone, (0.06, 0.17, 0.08), "shrub"),
        shrub2=Tint(stone, (0.09, 0.2, 0.07), "shrub2"),
        tuft=Tint(plant, (0.045, 0.12, 0.05), "tuft"),
        tuft2=Tint(plant, (0.06, 0.14, 0.045), "tuft2"),
        leaf_a=Tint(plant, (0.42, 0.26, 0.08), "leaf_a"),
        leaf_b=Tint(plant, (0.3, 0.13, 0.06), "leaf_b"),
        leaf_c=Tint(plant, (0.5, 0.38, 0.1), "leaf_c"),
        p_red=Tint(tile, (0.5, 0.1, 0.07), "p_red"),
        p_blue=Tint(tile, (0.1, 0.22, 0.46), "p_blue"),
        p_yellow=Tint(tile, (0.7, 0.52, 0.1), "p_yellow"),
        p_green=Tint(tile, (0.1, 0.3, 0.2), "p_green"),
        p_white=Tint(tile, (0.8, 0.8, 0.77), "p_white"),
        p_cream=Tint(tile, (0.78, 0.7, 0.46), "p_cream"),
        p_pole=Tint(tile, (0.07, 0.2, 0.14), "p_pole"),
        p_orange=Tint(tile, (0.72, 0.3, 0.06), "p_orange"),
        rubber=Tint(tile, (0.035, 0.035, 0.04), "rubber"),
        tile_ink=Tint(tile, (0.04, 0.035, 0.035), "ink"),
        ink=Tint(paper, (0.04, 0.035, 0.04), "ink"),
        red_ink=Tint(paper, (0.6, 0.06, 0.05), "red"),
        white_ink=Tint(paper, (0.9, 0.9, 0.86), "white"),
        note=Tint(paper, (0.82, 0.8, 0.7), "note"),
        note_blue=Tint(paper, (0.5, 0.62, 0.78), "note_b"),
        enamel=Tint(paper, (0.86, 0.84, 0.76), "enamel"),
        iron=metal,
        dark=Tint(metal, (0.1, 0.1, 0.11), "dark"),
        steel=Tint(metal, (1.0, 1.0, 1.0), "steel"),
        chain=Tint(metal, (0.45, 0.42, 0.4), "chain"),
        lamp=material("M_emit_lamp", (0.9, 0.8, 0.6), emit=(1.0, 0.8, 0.52), emit_strength=1.5),
        tube=material("M_emit_lamp_tube", (0.8, 0.9, 0.95), emit=(0.78, 0.92, 1.0), emit_strength=4.0),
        panel=material("M_emit_vending", (0.6, 0.75, 0.85), emit=(0.72, 0.9, 1.0), emit_strength=1.8),
        dial=material("M_emit_panel_clock", (0.85, 0.85, 0.78), emit=(1.0, 0.95, 0.8), emit_strength=1.1),
        slit=material("M_emit_window_far_cool", (0.05, 0.07, 0.1), emit=(0.5, 0.68, 1.0), emit_strength=0.8),
        win=material("M_emit_window", (0.3, 0.26, 0.22), rough=0.6, tex="windows_e", emit_tex="windows_e", emit_strength=1.0),
        # The town: every wall, roof and fence of it is one matte material, tinted.
        w_cream=Tint(stone, (0.58, 0.53, 0.43), "w_cream"),
        w_grey=Tint(stone, (0.4, 0.43, 0.46), "w_grey"),
        w_rose=Tint(stone, (0.5, 0.38, 0.33), "w_rose"),
        w_wood=Tint(stone, (0.2, 0.15, 0.12), "w_wood"),
        w_white=Tint(stone, (0.62, 0.62, 0.6), "w_white"),
        w_green=Tint(stone, (0.33, 0.4, 0.36), "w_green"),
        w_flats=Tint(stone, (0.55, 0.54, 0.5), "w_flats"),
        blockwall=Tint(stone, (0.36, 0.36, 0.36), "blockwall"),
        roof_a=Tint(stone, (0.085, 0.095, 0.13), "roof_a"),
        roof_b=Tint(stone, (0.14, 0.085, 0.07), "roof_b"),
        roof_c=Tint(stone, (0.075, 0.11, 0.1), "roof_c"),
        sash=Tint(stone, (0.3, 0.31, 0.33), "sash"),
        sash_dark=Tint(stone, (0.11, 0.09, 0.08), "sash_dark"),
        t_iron=Tint(stone, (0.07, 0.07, 0.08), "t_iron"),
        t_rust=Tint(stone, (0.24, 0.12, 0.07), "t_rust"),
        tin=Tint(stone, (0.3, 0.33, 0.35), "tin"),
        cloth_w=Tint(stone, (0.68, 0.68, 0.66), "cloth_w"),
        cloth_p=Tint(stone, (0.62, 0.4, 0.42), "cloth_p"),
        cloth_b=Tint(stone, (0.3, 0.4, 0.56), "cloth_b"),
        sand_cast=Tint(stone, (0.7, 0.63, 0.5), "sand_cast"),
        t_red=Tint(stone, (0.5, 0.07, 0.05), "t_red"),
        # Up the hill: walls with enough tone that the night's own light shows where a lit pane sits.
        far=Tint(stone, (0.26, 0.27, 0.31), "far"),
        far_b=Tint(stone, (0.33, 0.3, 0.28), "far_b"),
        far_c=Tint(stone, (0.2, 0.23, 0.25), "far_c"),
        far_roof=Tint(stone, (0.06, 0.07, 0.1), "far_roof"),
    )
    for name, size in (("windows_e", (1024, 512)), ("concrete_n", (512, 512)), ("concrete_orm", (256, 256))):
        image = kit.image(name)
        image.scale(*size)
        image.pack()
    PAINT["steel"] = [M[key].rgb for key in ("p_red", "p_blue", "p_yellow", "p_green", "p_cream", "p_pole", "p_orange")]
    PAINT["stone"] = [M[key].rgb for key in ("faded", "faded_blue", "faded_cream", "wood_bench", "wood_beam")]
    PAINT["leaf"] = [M[key].rgb for key in ("hedge", "hedge2", "shrub", "shrub2", "tuft", "tuft2")]
    PAINT["bright"] = [M["steel"].rgb]


# ---------------------------------------------------------------- the light the alley already has, and wear

BASE_TINT = np.array([0.6, 0.63, 0.7])
BAKE = []


def baked(p, n):
    """The alley's bake (tools/blender/alley/build.py): practical lights folded into vertex colour."""
    acc = np.zeros((len(p), 3))
    for (pos, colour_, intensity, reach) in BAKE:
        d = np.asarray(pos)[None, :] - p
        d2 = (d * d).sum(1)
        near = d2 < (reach * 1.3) ** 2
        if not near.any():
            continue
        dn, dd = d[near], d2[near]
        dist = np.sqrt(dd) + 1e-6
        facing = np.clip((n[near] * dn).sum(1) / dist * 0.65 + 0.35, 0, 1)
        fall = intensity / (0.5 + dd) * np.clip(1 - dd / (reach * 1.3) ** 2, 0, 1) ** 2
        acc[near] += np.asarray(colour_)[None, :] * (facing * fall)[:, None]
    return BASE_TINT + (1 - BASE_TINT) * (1 - np.exp(-acc * 1.5))


def noise3(p):
    return 0.5 + 0.25 * np.sin(p[:, 0] * 1.7 + p[:, 2] * 2.3 + p[:, 1] * 0.9) + 0.25 * np.sin(p[:, 2] * 3.1 - p[:, 0] * 2.2 + p[:, 1] * 1.3 + 1.7)


def vnoise(p, scale, seed=0):
    """Value noise 0..1 on a lattice 'scale' cells to the metre: blotches with edges, which sines do not give."""
    q = np.asarray(p, dtype=np.float64) * scale + seed * 17.31
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)

    def corner(dx, dy, dz):
        h = ((i[:, 0] + dx) * 374761393 + (i[:, 1] + dy) * 668265263 + (i[:, 2] + dz) * 2147483647 + seed * 144665) & 0xFFFFFFFF
        h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
        return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0

    x0 = corner(0, 0, 0) * (1 - f[:, 0]) + corner(1, 0, 0) * f[:, 0]
    x1 = corner(0, 1, 0) * (1 - f[:, 0]) + corner(1, 1, 0) * f[:, 0]
    x2 = corner(0, 0, 1) * (1 - f[:, 0]) + corner(1, 0, 1) * f[:, 0]
    x3 = corner(0, 1, 1) * (1 - f[:, 0]) + corner(1, 1, 1) * f[:, 0]
    return (x0 * (1 - f[:, 1]) + x1 * f[:, 1]) * (1 - f[:, 2]) + (x2 * (1 - f[:, 1]) + x3 * f[:, 1]) * f[:, 2]


def near_joint(p, reach=0.13):
    """0..1 how close each point is to a weld, a bolt or a foot."""
    if not JOINTS:
        return np.zeros(len(p))
    joints = np.asarray(JOINTS)
    best = np.full(len(p), 9.0)
    for start in range(0, len(joints), 64):
        d = p[:, None, :] - joints[None, start:start + 64, :]
        best = np.minimum(best, np.sqrt((d * d).sum(2)).min(1))
    return np.clip(1 - best / reach, 0, 1)


PAINT = {}      # the tints that are paint on steel, paint on concrete or wood, and leaves (make_materials)


def among(tint, colours):
    hit = np.zeros(len(tint), dtype=bool)
    for rgb in colours:
        hit |= np.abs(tint - np.asarray(rgb)[None, :]).sum(1) < 0.02
    return hit


OPEN = 0.5      # vertex alpha of what the sky is over: where the page lets snow settle (src/materials/ground.js WALL)
RUST = np.array([0.3, 0.13, 0.055])
PRIMER = np.array([0.5, 0.36, 0.3])
BARE = np.array([0.5, 0.5, 0.48])
MOSS = np.array([0.5, 0.62, 0.36])


def worn(p, n, tint):
    """Municipal paint thirty winters old. Bright paint on steel chips to red primer and rusts from its
    welds and its feet up; pale paint on concrete wears to the concrete; bare concrete and wood stain,
    streak and grow green low down on the side the sun does not reach."""
    y = p[:, 1]
    shade = (0.62 + 0.38 * np.clip(y / 1.4, 0, 1) ** 0.7) * (0.88 + 0.12 * noise3(p))
    hi, lo = tint.max(1), tint.min(1)
    sat = hi - lo
    steel_paint, stone_paint, leaf = among(tint, PAINT["steel"]), among(tint, PAINT["stone"]), among(tint, PAINT["leaf"])
    blotch = vnoise(p, 7.0, 1) * 0.55 + vnoise(p, 19.0, 2) * 0.45
    broad = vnoise(p, 1.7, 3)
    joint = near_joint(p)
    foot = np.clip(1 - y / 0.3, 0, 1)
    out = tint.copy()
    # Steel: chips where the blotches are, more of them near welds and the ground; rust inside the chips.
    chip = np.clip((blotch + 0.2 * broad + 0.34 * joint + 0.22 * foot - 0.66) / 0.06, 0, 1)
    rust = np.clip((blotch * 0.6 + vnoise(p, 11.0, 4) * 0.4 + 0.42 * joint + 0.3 * foot - 0.7) / 0.1, 0, 1)
    under = PRIMER[None, :] * (1 - rust[:, None]) + RUST[None, :] * rust[:, None]
    w = (chip * steel_paint)[:, None]
    out = out * (1 - w) + under * w
    # Chalky, sun-bleached paint on what faces up.
    bleach = (np.clip(n[:, 1], 0, 1) * 0.22 * steel_paint)[:, None]
    out = out * (1 - bleach) + (out.mean(1, keepdims=True) * 0.6 + 0.25) * bleach
    # Painted concrete: worn through in patches and along what is trodden (tops).
    patch = np.clip((blotch * 0.7 + broad * 0.5 + 0.25 * np.clip(n[:, 1], 0, 1) - 0.7) / 0.1, 0, 1)
    w = (patch * stone_paint)[:, None]
    out = out * (1 - w) + np.where((hi > 0.7)[:, None], BARE[None, :] * 1.6, BARE[None, :]) * w
    # Stone and wood: rain streaks down the faces, damp and moss at the foot.
    bright = among(tint, PAINT["bright"])
    plain = ~(steel_paint | leaf | bright)
    streak = vnoise(p * np.array([1.0, 0.18, 1.0]), 6.0, 5)
    grime = (0.16 * np.clip((streak - 0.45) / 0.3, 0, 1) * (1 - np.clip(n[:, 1], 0, 1)) + 0.14 * (broad - 0.5) + 0.2 * foot * vnoise(p, 3.0, 6)) * plain
    out = out * (1 - grime[:, None])
    moss = (np.clip((vnoise(p, 2.6, 7) + foot * 0.5 - 0.78) / 0.12, 0, 1) * plain * (sat < 0.12) * (hi > 0.2) * 0.5)[:, None]
    out = out * (1 - moss) + out * MOSS[None, :] * moss
    # Leaves: no two clumps the same green, and some of last year's still on.
    lv = vnoise(p, 2.2, 8)[:, None]
    dead = np.clip((vnoise(p, 5.0, 9) - 0.8) / 0.08, 0, 1)[:, None] * 0.6
    leafy = out * (0.72 + 0.6 * lv) * (1 - dead) + np.array([0.16, 0.13, 0.05])[None, :] * dead
    out = np.where(leaf[:, None], leafy, out)
    rgb = out * shade[:, None] * baked(p, n)
    alpha = np.where(n[:, 1] > 0.3, OPEN, 1.0)
    return np.concatenate([rgb, alpha[:, None]], 1)


worn.tinted = True


def bark_colour(p, n, tint):
    c = (0.62 + 0.38 * np.clip(p[:, 1] / 1.4, 0, 1) ** 0.7) * (0.82 + 0.18 * vnoise(p, 3.0, 11))
    rgb = np.stack([c * 0.97, c * 0.98, c], 1) * tint * baked(p, n)
    return np.concatenate([rgb, np.where(n[:, 1] > 0.3, OPEN, 1.0)[:, None]], 1)


bark_colour.tinted = True


def hollow_weight(p):
    w = np.zeros(len(p))
    for (cx, cz, rx, rz, yaw, deep) in HOLLOWS:
        dx, dz = p[:, 0] - cx, p[:, 2] - cz
        lx = dx * math.cos(yaw) - dz * math.sin(yaw)
        lz = dx * math.sin(yaw) + dz * math.cos(yaw)
        w = np.maximum(w, np.clip(1.25 - (lx / rx) ** 2 - (lz / rz) ** 2, 0, 1) * deep)
    return w


def track_weight(p):
    w = np.zeros(len(p))
    x, z = p[:, 0], p[:, 2]
    for pts, half in TRACKS:
        for (ax, az), (bx, bz) in zip(pts[:-1], pts[1:]):
            ex, ez = bx - ax, bz - az
            t = np.clip(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1)
            d = np.hypot(x - ax - ex * t, z - az - ez * t)
            w = np.maximum(w, np.exp(-(d / half) ** 2))
    return w


def close(tint, rgb):
    return np.abs(tint - np.asarray(rgb)[None, :]).sum(1) < 0.02


def ground_colour(p, n, tint):
    """Packed earth in rain. Pale and tight where it is trodden: the field, the ways to it and the ruts
    under the swings and at the slide's foot. Dark and damp under the hedge and the trees, where the
    leaves lie; grey with grit along the kerb. Alpha is how high the earth lies: the page stands water
    where it is low (src/materials/ground.js)."""
    x, z = p[:, 0], p[:, 2]
    earth = close(tint, EARTH)
    lime = close(tint, LIME)
    fx, fz = (FIELD["minX"] + FIELD["maxX"]) / 2, (FIELD["minZ"] + FIELD["maxZ"]) / 2
    trodden = np.exp(-(((x - fx) / 7.0) ** 4 + ((z - fz) / 7.0) ** 4))
    track = track_weight(p)
    rim = np.minimum.reduce([x - WALK["minX"], WALK["maxX"] - x, z - WALK["minZ"], WALK["maxZ"] - z])
    edge = np.clip(1 - rim / 2.6, 0, 1)
    trees = np.zeros(len(p))
    for (tx, tz, _) in TREES:
        trees = np.maximum(trees, np.exp(-(((x - tx) ** 2 + (z - tz) ** 2) / 1.6 ** 2)))
    low = hollow_weight(p)
    big, mid, fine = vnoise(p, 0.21, 21), vnoise(p, 0.8, 22), vnoise(p, 2.3, 23)
    damp = np.clip((big * 0.6 + mid * 0.4 - 0.5) / 0.14, 0, 1)
    tread = np.maximum(trodden * (0.55 + 0.45 * mid), track)
    c = 0.66 + 0.2 * tread - 0.2 * edge - 0.14 * trees - 0.13 * damp * (1 - tread * 0.6) + 0.1 * (fine - 0.5) + 0.07 * (mid - 0.5) - 0.2 * low
    # Trodden earth is paler and greyer; under the hedge it is nearly humus.
    pale = np.array([1.04, 1.02, 1.0])
    humus = np.array([0.86, 0.9, 0.82])
    hue = pale[None, :] * tread[:, None] + (1 - tread[:, None]) * (1 + (humus[None, :] - 1) * np.maximum(edge, trees)[:, None])
    hue = hue * (1 + 0.05 * (big[:, None] - 0.5) * np.array([1.0, 0.0, -1.0])[None, :])
    grit = np.clip(1 - rim / 0.55, 0, 1) * (0.55 + 0.45 * fine)
    body = tint * c[:, None] * hue
    body = body * (1 - grit[:, None]) + np.array([0.3, 0.3, 0.31])[None, :] * (0.75 + 0.5 * fine[:, None]) * grit[:, None]
    # Lime lines: scuffed away in stretches, never bright.
    keep = np.clip((vnoise(p, 0.9, 24) * 0.6 + vnoise(p, 3.1, 25) * 0.4 - 0.36) / 0.2, 0, 1) * (1 - 0.6 * low)
    ground = np.asarray(EARTH)[None, :] * c[:, None] * hue
    limed = ground * (1 - 0.34 * keep[:, None]) + np.asarray(LIME)[None, :] * 0.6 * 0.34 * keep[:, None]
    # Chalk: the circle and the pen of 깡통차기 are fresh, and read from across the field at night.
    chalk = close(tint, CHALK)
    fresh = 0.8 * (0.78 + 0.22 * vnoise(p, 3.1, 26))
    chalked = ground * (1 - fresh[:, None]) + np.asarray(CHALK)[None, :] * fresh[:, None]
    rgb = np.where(earth[:, None], body, np.where(lime[:, None], limed, np.where(chalk[:, None], chalked, tint * (0.86 + 0.2 * mid[:, None]))))
    alpha = np.where(earth | lime | chalk, 1 - low, 1.0)
    return np.concatenate([rgb * baked(p, n), alpha[:, None]], 1)


ground_colour.tinted = True


def town_colour(p, n, tint):
    """The town past the hedge, seen by lamplight and through rain: each wall darker at its foot and
    under its eaves, streaked below its sills, no two walls of a house quite one tone."""
    y = p[:, 1]
    streak = vnoise(p * np.array([1.0, 0.12, 1.0]), 3.0, 31)
    broad = vnoise(p, 0.5, 32)
    upright = 1 - np.clip(np.abs(n[:, 1]), 0, 1)
    c = (0.8 + 0.2 * np.clip(y / 1.6, 0, 1)) * (0.86 + 0.28 * (broad - 0.5)) * (1 - 0.2 * np.clip((streak - 0.5) / 0.3, 0, 1) * upright)
    rgb = tint * c[:, None] * baked(p, n)
    alpha = np.where(n[:, 1] > 0.3, OPEN, 1.0)
    return np.concatenate([rgb, alpha[:, None]], 1)


town_colour.tinted = True


# ---------------------------------------------------------------- builders shared by the parts

def pipe(mb, pts, r, key, seg=6, caps=False, step=0.3):
    """A tube with a ring every 'step' metres, so its paint can wear along its length."""
    out = [Vector(pts[0])]
    for a, b in zip(pts[:-1], pts[1:]):
        a, b = Vector(a), Vector(b)
        count = max(1, math.ceil((b - a).length / step))
        for i in range(1, count + 1):
            out.append(a.lerp(b, i / count))
    mb.tube(out, r, M[key] if isinstance(key, str) else key, seg=seg, caps=caps)


def weld(mb, *pts):
    for p in pts:
        JOINTS.append(P.world(mb, p))


def foot(mb, p, r=0.13, h=0.05, key="concrete"):
    """The concrete a post is set in, proud of the earth."""
    mb.lathe([(r, 0.0), (r * 0.94, h), (0.0, h)], M[key], seg=8, origin=(p[0], 0, p[2]))
    weld(mb, (p[0], h, p[2]))


def patch(mb, a, b, c, d, material, cell=1.4, toward=None):
    """A flat four-cornered sheet a-b-c-d, cut into cells so the baked light has vertices to fall on,
    wound to face 'toward'."""
    a, b, c, d = Vector(a), Vector(b), Vector(c), Vector(d)
    if toward is not None and (b - a).cross(d - a).dot(Vector(toward)) < 0:
        a, b, c, d = b, a, d, c
    nu = max(1, round(max((b - a).length, (c - d).length) / cell))
    nv = max(1, round(max((d - a).length, (c - b).length) / cell))
    base = len(mb.v)
    for j in range(nv + 1):
        for i in range(nu + 1):
            s, t = i / nu, j / nv
            mb.vert(a.lerp(b, s).lerp(d.lerp(c, s), t))
    slot = mb.slot(material)
    normal = (b - a).cross(d - a)
    world = [Vector(mb.v[base + k]) for k in range((nu + 1) * (nv + 1))]
    turn = mb.m.to_3x3()
    for j in range(nv):
        for i in range(nu):
            q = base + j * (nu + 1) + i
            idx = (q, q + 1, q + nu + 2, q + nu + 1)
            mb.f.append(idx)
            mb.luv.extend([kit.box_uv(world[k - base], turn @ normal, 4.0) for k in idx])
            mb.mi.append(slot)


def flat(mb, pts, material, toward):
    pts = [Vector(q) for q in pts]
    if (pts[1] - pts[0]).cross(pts[2] - pts[0]).dot(Vector(toward)) < 0:
        pts = pts[::-1]
    mb.poly(pts, material, uvs=[(0.5, 0.5)] * len(pts))


def pane(mb, u0, u1, y0, y1, w, cell, glow=True):
    """A window of the alley's atlas (tex.windows): 0-2 paper screens, 3 and 4 curtains, 5 frosted glass,
    6 dark, 7 a television."""
    a, b, c, d = tex.window_rect(cell)
    mb.quad((u0, y0, w), (u1, y0, w), (u1, y1, w), (u0, y1, w), M["win"], rect=(a + 0.004, b + 0.006, c - 0.004, d - 0.006))
    if glow and cell != 6:
        P.glow(mb, ((u0 + u1) / 2, (y0 + y1) / 2, w + 0.5), P.TV if cell == 7 else P.PAPER, 0.5 * (u1 - u0) * (y1 - y0) + 0.25, 3.8)


# ---------------------------------------------------------------- ground

def drain(mb, x, z, wx, wz):
    """A cast grate set flush in the earth, its bars across the short way."""
    mb.quad((x - wx / 2, 0.003, z + wz / 2), (x + wx / 2, 0.003, z + wz / 2), (x + wx / 2, 0.003, z - wz / 2), (x - wx / 2, 0.003, z - wz / 2), M["dark"])
    f = 0.03
    for (a0, a1, c0, c1) in ((-wx / 2 - f, wx / 2 + f, -wz / 2 - f, -wz / 2), (-wx / 2 - f, wx / 2 + f, wz / 2, wz / 2 + f), (-wx / 2 - f, -wx / 2, -wz / 2, wz / 2), (wx / 2, wx / 2 + f, -wz / 2, wz / 2)):
        mb.box((x + a0, -0.02, z + c0), (x + a1, 0.008, z + c1), M["concrete_dark"], skip="y")
    count = max(3, round(wx / 0.055))
    for k in range(count):
        u = x - wx / 2 + (k + 0.5) * wx / count
        mb.box((u - 0.012, -0.02, z - wz / 2), (u + 0.012, 0.007, z + wz / 2), M["iron"], skip="y")


def build_ground(coll):
    mb = MB("park_ground")
    x0, x1, z0, z1 = PARK["minX"], PARK["maxX"], PARK["minZ"], PARK["maxZ"]
    mb.grid((x0, 0, z1), (x1 - x0, 0, 0), (0, 0, z0 - z1), M["earth"], cell=0.56, tile=4.0)
    low = hollow_weight(np.asarray(mb.v))
    mb.v = [(q[0], q[1] - 0.012 * (w * w * (3 - 2 * w)), q[2]) for q, w in zip(mb.v, np.clip(low, 0, 1))]
    # Paving at the gate and in front of the toilets, and the sand of the sandbox.
    mb.grid((GATE[0] - 0.9, 0.004, 38.4), (GATE[1] - GATE[0] + 1.8, 0, 0), (0, 0, z0 - 38.4), M["paving"], cell=0.6, tile=4.0)
    mb.grid((TOILET[0] - 0.3, 0.004, TOILET[2]), (TOILET[1] - TOILET[0] + 0.6, 0, 0), (0, 0, SCREEN[2] - 0.4 - TOILET[2]), M["paving"], cell=0.6, tile=4.0)
    sx0, sx1, sz0, sz1 = SANDBOX
    mb.grid((sx0 + 0.14, 0.05, sz1 - 0.14), (sx1 - sx0 - 0.28, 0, 0), (0, 0, sz0 - sz1 + 0.28), M["sand"], cell=0.4, tile=4.0)
    # The sand is not level: heaped where it was dug, a hole by the pail.
    rnd = random.Random(8)
    heaps = [(rnd.uniform(sx0 + 0.5, sx1 - 0.5), rnd.uniform(sz0 + 0.5, sz1 - 0.5), rnd.uniform(0.3, 0.6), rnd.uniform(-0.035, 0.09)) for _ in range(9)]
    out = []
    for q in mb.v:
        if abs(q[1] - 0.05) < 1e-6 and sx0 < q[0] < sx1 and sz0 < q[2] < sz1:
            edge = min(q[0] - sx0 - 0.14, sx1 - 0.14 - q[0], q[2] - sz0 - 0.14, sz1 - 0.14 - q[2])
            lift = sum(h * math.exp(-((q[0] - hx) ** 2 + (q[2] - hz) ** 2) / (r * r)) for hx, hz, r, h in heaps)
            q = (q[0], q[1] + lift * min(1.0, max(0.0, edge / 0.3)), q[2])
        out.append(q)
    mb.v = out
    # The lime of the dodgeball court: two halves, each with its outfield behind it.
    cx0, cx1, cz0, cz1 = COURT
    cz = (cz0 + cz1) / 2

    def line(a, b, width=0.075, material="lime", step=0.4):
        (ax, az), (bx, bz) = a, b
        length = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / length, (bz - az) / length
        count = max(1, round(length / step))
        for k in range(count):
            s0, s1 = k / count * length, (k + 1) / count * length
            wob = [0.012 * math.sin(s * 2.1 + ax + az) for s in (s0, s1)]
            pts = []
            for s, side, w in ((s0, 1, wob[0]), (s1, 1, wob[1]), (s1, -1, wob[1]), (s0, -1, wob[0])):
                pts.append((ax + ux * s - uz * (side * width / 2 + w), 0.005, az + uz * s + ux * (side * width / 2 + w)))
            flat(mb, pts, M[material], (0, 1, 0))

    for a, b in (((cx0, cz0), (cx1, cz0)), ((cx1, cz0), (cx1, cz1)), ((cx1, cz1), (cx0, cz1)), ((cx0, cz1), (cx0, cz0)), ((cx0, cz), (cx1, cz))):
        line(a, b)
    # Hopscotch scratched by the south bench: ケンケンパ rings, one, one, two.
    hx, hz = 4.6, 43.0
    for k, (du, dw) in enumerate(((0, 0), (0, 0.62), (-0.33, 1.24), (0.33, 1.24), (0, 1.86), (-0.33, 2.48), (0.33, 2.48))):
        ring = [(hx + du + 0.27 * math.cos(2 * math.pi * i / 12), hz + dw + 0.27 * math.sin(2 * math.pi * i / 12)) for i in range(13)]
        for a, b in zip(ring[:-1], ring[1:]):
            line(a, b, 0.04)
    # 깡통차기: a chalk circle at the middle of the field with a small ring where the can stands, and the pen north of it.
    for radius, width, count in ((CIRCLE["radius"], 0.1, 40), (0.2, 0.05, 14)):
        ring = [(CIRCLE["x"] + radius * math.cos(2 * math.pi * i / count), CIRCLE["z"] + radius * math.sin(2 * math.pi * i / count)) for i in range(count + 1)]
        for a, b in zip(ring[:-1], ring[1:]):
            line(a, b, width, "chalk")
    px0, px1, pz0, pz1 = PEN["minX"], PEN["maxX"], PEN["minZ"], PEN["maxZ"]
    for a, b in (((px0, pz0), (px1, pz0)), ((px1, pz0), (px1, pz1)), ((px1, pz1), (px0, pz1)), ((px0, pz1), (px0, pz0))):
        line(a, b, 0.08, "chalk")
    # ベーゴマ: a chalk ring west of the can. Coarse on purpose: the park is near its triangle budget.
    ring = [(BEIGOMA["dohyo"]["x"] + BEIGOMA["dohyo"]["radius"] * math.cos(2 * math.pi * i / 24), BEIGOMA["dohyo"]["z"] + BEIGOMA["dohyo"]["radius"] * math.sin(2 * math.pi * i / 24)) for i in range(25)]
    for a, b in zip(ring[:-1], ring[1:]):
        line(a, b, 0.08, "chalk", step=1.2)
    # だるまさんが転んだ: the start line across the field and the box of the caught by the north lamp, in long
    # pieces: the park is near its triangle budget.
    start, (bx0, bx1, bz0, bz1) = DARUMA["line"], (DARUMA["box"][k] for k in ("minX", "maxX", "minZ", "maxZ"))
    line((start["minX"], start["z"]), (start["maxX"], start["z"]), 0.1, "chalk", step=1.5)
    for a, b in (((bx0, bz0), (bx1, bz0)), ((bx1, bz0), (bx1, bz1)), ((bx1, bz1), (bx0, bz1)), ((bx0, bz1), (bx0, bz0))):
        line(a, b, 0.08, "chalk", step=3.0)
    # Past the hedge: the lane on the north and east sides, wet tar under the neighbours' lamps, and the
    # dark of yards and plots, for a camera that looks over the hedge.
    out = 26.0
    for (a0, a1, b0, b1, key, cell) in (
            (x0 - 1.0, x1 + STREET, z1, z1 + STREET, "tar", 1.6), (x1, x1 + STREET, z0 - 1.0, z1, "tar", 1.6),
            (x0 - out, x0, z0 - 9, z1 + out, "lot", 5.0), (x1 + STREET, x1 + out, z0 - 9, z1 + out, "lot", 5.0),
            (x0, x1 + STREET, z1 + STREET, z1 + out, "lot", 5.0), (x0, GATE[0], z0 - 6, z0, "lot", 3.0), (GATE[1], x1, z0 - 9, z0, "lot", 3.0)):
        mb.grid((a0, -0.02, b1), (a1 - a0, 0, 0), (0, 0, b0 - b1), M[key], cell=cell, tile=4.0)
    mb.build(coll, ground_colour)

    mb = MB("park_yard")
    drain(mb, -0.75, 40.2, 0.42, 0.42)
    drain(mb, 16.95, 56.4, 0.5, 0.3)
    drain(mb, 8.8, 38.75, 1.6, 0.22)
    # A manhole in the earth by the clock.
    o = (6.3, 0, 40.9)
    mb.lathe([(0.4, 0.001), (0.39, 0.012), (0.34, 0.012), (0.33, 0.006), (0.0, 0.006)], M["concrete_dark"], seg=20, origin=o)
    mb.lathe([(0.33, 0.006), (0.32, 0.011), (0.0, 0.011)], M["iron"], seg=20, origin=o)
    for r in (0.1, 0.2, 0.28):
        mb.lathe([(r + 0.022, 0.011), (r + 0.016, 0.016), (r + 0.006, 0.016), (r, 0.011)], M["iron"], seg=16, origin=o)
    return mb


STREET = 3.2     # the lane round the park's north and east sides


# ---------------------------------------------------------------- hedge, fence, gate, shrubs

def hedge(mb, x0, x1, z0, z1, h, seed, inner):
    """A clipped hedge filling a strip: a long lumpy body whose top rises and falls where it has grown out
    since the last clipping, with loose shoots along its top and its inner face. 'inner' is the side of the
    strip the park is on: -1 or 1 across the strip's short way."""
    rnd = random.Random(seed)
    along_x = (x1 - x0) > (z1 - z0)
    length = (x1 - x0) if along_x else (z1 - z0)
    c0, c1 = (z0, z1) if along_x else (x0, x1)
    mid, half = (c0 + c1) / 2, (c1 - c0) / 2
    count = max(2, round(length / 0.5))
    # Across: from the foot of the park side, over the top, to the foot of the far side.
    section = [(inner * 1.0, 0.04), (inner * 1.16, 0.5), (inner * 1.1, 0.86), (inner * 0.55, 1.0), (-inner * 0.5, 0.99), (-inner * 1.0, 0.8), (-inner * 0.98, 0.04)]
    grown = [rnd.uniform(-0.1, 0.1)]
    for _ in range(count):
        grown.append(min(0.2, max(-0.12, grown[-1] + rnd.uniform(-0.07, 0.07))))
    rows = []
    for i in range(count + 1):
        a = (x0 if along_x else z0) + i * length / count
        ring = []
        for k, (c, y) in enumerate(section):
            cc = mid + c * half * rnd.uniform(0.9, 1.08)
            yy = y * (h + grown[i]) * (rnd.uniform(0.97, 1.03) if y > 0.1 else 1.0)
            ring.append((a, yy, cc) if along_x else (cc, yy, a))
        rows.append(ring)
    verts = [q for ring in rows for q in ring]
    faces = []
    n = len(section)
    for i in range(count):
        for k in range(n - 1):
            quad = (i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k)
            faces.append(quad)
    # Wind the faces outward: the first face's normal must point to the park side at its foot.
    a, b, c = (Vector(verts[i]) for i in faces[0][:3])
    out = Vector((0, 0, inner)) if along_x else Vector((inner, 0, 0))
    if (b - a).cross(c - a).dot(out) < 0:
        faces = [f[::-1] for f in faces]
    mb.mesh_data(verts, faces, M["hedge" if seed % 2 else "hedge2"])
    for end, ring in ((0, rows[0]), (1, rows[-1])):
        cap = ring if end == 0 else ring[::-1]
        d = Vector((-1, 0, 0)) if along_x else Vector((0, 0, -1))
        flat(mb, cap, M["hedge"], d if end == 0 else -d)
    # Shoots that got away: small leaves standing out of the top and the park side.
    for i in range(count):
        for _ in range(5):
            ring = rows[i]
            k = rnd.choice((1, 2, 2, 3, 3, 3, 4))
            base = Vector(ring[k]).lerp(Vector(rows[i + 1][k]), rnd.random())
            up = Vector((rnd.uniform(-0.5, 0.5), rnd.uniform(0.5, 1.0) if k >= 3 else rnd.uniform(-0.1, 0.5), rnd.uniform(-0.5, 0.5)))
            if k < 3:
                up += (Vector((0, 0, inner)) if along_x else Vector((inner, 0, 0))) * 0.9
            up = up.normalized() * rnd.uniform(0.07, 0.19)
            side = up.cross(Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))).normalized() * rnd.uniform(0.03, 0.06)
            mb.poly([base - side, base + side, base + up], M["tuft" if rnd.random() < 0.6 else "tuft2"], uvs=[(0.5, 0.5)] * 3)


def lump(mb, x, z, r, h, seed, material, seg=9):
    """One clipped mass of a bush, standing on the ground: a squat ball whose surface wanders."""
    rnd = random.Random(seed)
    profile = [(0.62, 0.03), (0.95, 0.27), (1.0, 0.54), (0.86, 0.8), (0.5, 0.96), (0.12, 1.02)]
    turn = rnd.uniform(0, 6.28)
    verts, faces = [], []
    for (pr, py) in profile:
        for k in range(seg):
            a = turn + 2 * math.pi * k / seg
            rr = r * pr * rnd.uniform(0.86, 1.1)
            verts.append((x + math.cos(a) * rr, h * py * rnd.uniform(0.97, 1.03), z + math.sin(a) * rr))
    for i in range(len(profile) - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            faces.append((i * seg + k2, i * seg + k, (i + 1) * seg + k, (i + 1) * seg + k2))
    faces.append(tuple((len(profile) - 1) * seg + k for k in range(seg))[::-1])
    mb.mesh_data(verts, faces, material)
    for _ in range(14):
        a, t = rnd.uniform(0, 6.28), rnd.uniform(0.25, 1.0)
        rr = r * (1.0 if t < 0.6 else 1.0 - (t - 0.6) * 1.6)
        base = Vector((x + math.cos(a) * rr * 0.96, h * t, z + math.sin(a) * rr * 0.96))
        up = (Vector((math.cos(a), rnd.uniform(0.3, 1.2), math.sin(a))).normalized()) * rnd.uniform(0.1, 0.2)
        side = up.cross(Vector((0.3, 1, 0.2))).normalized() * rnd.uniform(0.04, 0.07)
        mb.poly([base - side, base + side, base + up], M["tuft" if rnd.random() < 0.5 else "tuft2"], uvs=[(0.5, 0.5)] * 3)


def shrub(mb, x, z, r, h, seed):
    """A camellia taller than a guest: one mass with two smaller ones against it."""
    rnd = random.Random(seed)
    lump(mb, x, z, r * 0.86, h, seed, M["shrub"])
    for k in range(2):
        a = rnd.uniform(0, 6.28)
        lump(mb, x + math.cos(a) * r * 0.45, z + math.sin(a) * r * 0.45, r * rnd.uniform(0.5, 0.62), h * rnd.uniform(0.6, 0.8), seed * 7 + k, M["shrub2" if k else "hedge2"])


def fence(mb, a, b, seed, height=0.72, pitch=1.55):
    """The low pipe fence in front of the hedge, on a kerb: cream paint over rust, a rail gone slack here and there."""
    rnd = random.Random(seed)
    (ax, az), (bx, bz) = a, b
    length = math.hypot(bx - ax, bz - az)
    ux, uz = (bx - ax) / length, (bz - az) / length
    count = max(1, round(length / pitch))
    # Kerb stones, a joint between each.
    s = 0.0
    while s < length - 0.05:
        ln = min(rnd.choice([0.9, 1.2, 1.2, 1.5]), length - s)
        h = 0.085 + rnd.uniform(-0.008, 0.008)
        p0, p1 = (ax + ux * (s + 0.006), az + uz * (s + 0.006)), (ax + ux * (s + ln - 0.006), az + uz * (s + ln - 0.006))
        lo = (min(p0[0], p1[0]) - 0.06 * abs(uz), -0.02, min(p0[1], p1[1]) - 0.06 * abs(ux))
        hi = (max(p0[0], p1[0]) + 0.06 * abs(uz), h, max(p0[1], p1[1]) + 0.06 * abs(ux))
        mb.box(lo, hi, M["concrete"], skip="y")
        s += ln
    tops = []
    for i in range(count + 1):
        t = i / count
        x, z = ax + (bx - ax) * t, az + (bz - az) * t
        lean = rnd.uniform(-0.012, 0.012)
        pipe(mb, [(x, 0.06, z), (x + lean, height, z + lean)], 0.024, "p_cream", seg=5, step=0.8)
        mb.lathe([(0.03, height - 0.005), (0.0, height + 0.02)], M["p_cream"], seg=5, origin=(x + lean, 0, z + lean))
        weld(mb, (x, 0.09, z), (x + lean, height - 0.06, z + lean), (x + lean, height * 0.48, z + lean))
        tops.append((x + lean, z + lean))
    for y in (height - 0.06, height * 0.48):
        for (p, q) in zip(tops[:-1], tops[1:]):
            sag = rnd.choice([0.0, 0.0, 0.0, 0.012, 0.03])
            mid = ((p[0] + q[0]) / 2, y - sag, (p[1] + q[1]) / 2)
            mb.tube([(p[0], y, p[1]), mid, (q[0], y, q[1])], 0.017, M["p_cream"], seg=4, caps=False)


def leaves(mb, rnd, x, z, spread, count, lift=0.0):
    """Last autumn's leaves, blown to where the wind leaves them."""
    for _ in range(count):
        a, d = rnd.uniform(0, 6.28), abs(rnd.gauss(0, spread))
        px, pz = x + math.cos(a) * d, z + math.sin(a) * d
        if not (WALK["minX"] + 0.12 < px < WALK["maxX"] - 0.12 and WALK["minZ"] + 0.12 < pz < WALK["maxZ"] - 0.12):
            continue
        ln, wd, turn = rnd.uniform(0.07, 0.12), rnd.uniform(0.03, 0.05), rnd.uniform(0, 6.28)
        c, s = math.cos(turn), math.sin(turn)
        y = 0.006 + lift + rnd.uniform(0, 0.004)
        curl = rnd.uniform(0.0, 0.008)
        pts = [(px - c * ln / 2, y, pz - s * ln / 2), (px + s * wd / 2, y + curl, pz - c * wd / 2), (px + c * ln / 2, y, pz + s * ln / 2), (px - s * wd / 2, y + curl * 0.5, pz + c * wd / 2)]
        mb.poly(pts, M[rnd.choice(("leaf_a", "leaf_a", "leaf_b", "leaf_c"))], uvs=[(0.5, 0.5)] * 4)


def build_edge(mb):
    x0, x1, z0, z1 = PARK["minX"], PARK["maxX"], PARK["minZ"], PARK["maxZ"]
    w0, w1 = 0.12, 0.64       # the hedge within the edge strip, from its outer face
    tall, low = 1.95, 1.55    # lower along the houses the park backs on to
    hedge(mb, x0 + w0, x0 + w1, z0 + w0, z1 - w0, tall, 1, 1)
    hedge(mb, x1 - w1, x1 - w0, z0 + w0, z1 - w0, tall, 2, -1)
    hedge(mb, x0 + w1 - 0.1, x1 - w1 + 0.1, z1 - w1, z1 - w0, tall, 3, -1)
    hedge(mb, x0 + w1 - 0.1, GATE[0] - 0.42, z0 + w0, z0 + w1, low, 4, 1)
    hedge(mb, GATE[1] + 0.42, x1 - w1 + 0.1, z0 + w0, z0 + w1, low, 5, 1)
    inner = EDGE - 0.07
    fence(mb, (x0 + inner, z0 + inner), (x0 + inner, z1 - inner), 11)
    fence(mb, (x1 - inner, z0 + inner), (x1 - inner, z1 - inner), 12)
    fence(mb, (x0 + inner, z1 - inner), (x1 - inner, z1 - inner), 13)
    fence(mb, (x0 + inner, z0 + inner), (GATE[0] - 0.42, z0 + inner), 14)
    fence(mb, (GATE[1] + 0.42, z0 + inner), (x1 - inner, z0 + inner), 15)
    solid("hedge_west", x0, x0 + EDGE, z0, z1, 2.2)
    solid("hedge_east", x1 - EDGE, x1, z0, z1, 2.2)
    solid("hedge_north", x0, x1, z1 - EDGE, z1, 2.2)
    solid("hedge_south_w", x0, GATE[0], z0, z0 + EDGE, 2.2)
    solid("hedge_south_e", GATE[1], x1, z0, z0 + EDGE, 2.2)
    # The gate: a concrete post at each hedge end and one car stop in the middle of the way.
    for x in (GATE[0] - 0.2, GATE[1] + 0.2):
        mb.box((x - 0.16, 0, z0 + 0.24), (x + 0.16, 1.25, z0 + 0.56), M["concrete"], bevel=0.02)
        mb.box((x - 0.19, 1.25, z0 + 0.21), (x + 0.19, 1.33, z0 + 0.59), M["concrete_dark"], bevel=0.02)
        mb.box((x - 0.2, 0, z0 + 0.2), (x + 0.2, 0.1, z0 + 0.6), M["concrete_dark"], bevel=0.015)
    bx, bz = BOLLARD
    pipe(mb, [(bx - 0.3, 0, bz), (bx - 0.3, 0.62, bz), (bx - 0.22, 0.72, bz), (bx + 0.22, 0.72, bz), (bx + 0.3, 0.62, bz), (bx + 0.3, 0, bz)], 0.036, "p_yellow", seg=6, step=0.16)
    for s in (-1, 1):
        mb.lathe([(0.075, 0.0), (0.07, 0.03), (0.0, 0.03)], M["concrete_dark"], seg=8, origin=(bx + s * 0.3, 0, bz))
        weld(mb, (bx + s * 0.3, 0.04, bz), (bx + s * 0.26, 0.68, bz))
    solid("car_stop", bx - 0.33, bx + 0.33, bz - 0.06, bz + 0.06, 0.75)
    # Camellia clumps a guest can stand behind.
    for name, clump in SHRUBS.items():
        for i, (x, z, r, h) in enumerate(clump):
            shrub(mb, x, z, r, h, 50 + len(name) * 9 + i)
        solid("shrubs_" + name, min(c[0] - c[2] for c in clump) + 0.1, max(c[0] + c[2] for c in clump) - 0.1,
              min(c[1] - c[2] for c in clump) + 0.1, max(c[1] + c[2] for c in clump) - 0.1, min(c[3] for c in clump))
    # Leaves: deep in the corners and along the kerb, a few out on the field.
    rnd = random.Random(77)
    ix0, ix1, iz0, iz1 = WALK["minX"], WALK["maxX"], WALK["minZ"], WALK["maxZ"]
    for (cx, cz) in ((ix0, iz0), (ix1, iz0), (ix0, iz1), (ix1, iz1)):
        leaves(mb, rnd, cx + (0.5 if cx < 0 else -0.5), cz + (0.5 if cz < 50 else -0.5), 0.9, 70)
    for (tx, tz, _) in TREES:
        leaves(mb, rnd, tx, tz, 0.8, 14)
    for _ in range(46):
        side = rnd.choice("wens")
        t = rnd.random()
        px, pz = {"w": (ix0 + 0.3, iz0 + t * (iz1 - iz0)), "e": (ix1 - 0.3, iz0 + t * (iz1 - iz0)), "n": (ix0 + t * (ix1 - ix0), iz1 - 0.3), "s": (ix0 + t * (ix1 - ix0), iz0 + 0.3)}[side]
        leaves(mb, rnd, px, pz, 0.25, 5)
    for _ in range(26):
        leaves(mb, rnd, rnd.uniform(FIELD["minX"], FIELD["maxX"]), rnd.uniform(FIELD["minZ"], FIELD["maxZ"]), 0.3, rnd.choice((1, 1, 2, 3)))
    leaves(mb, rnd, SANDBOX[0] + 0.6, SANDBOX[3] - 0.5, 0.35, 12, lift=0.05)


# ---------------------------------------------------------------- trees and lamps

def bare_tree(mb, o, seed, height):
    """A winter tree: the alley's (parts.tree) with fewer, coarser twigs, so fourteen of them fit a phone."""
    rnd = random.Random(seed)

    def branch(p, d, length, r, depth):
        pts, radii = [p], [r]
        n = 3
        for i in range(n):
            d = (d + Vector((rnd.uniform(-0.22, 0.22), rnd.uniform(-0.05, 0.2), rnd.uniform(-0.22, 0.22)))).normalized()
            p = p + d * (length / n)
            pts.append(p)
            radii.append(r * (1 - 0.32 * (i + 1) / n))
        mb.tube(pts, radii, M["bark"], seg=(7, 5, 4, 3, 3)[depth], caps=False, tile=1.0)
        if depth >= 4 or r < 0.014:
            return
        for k in range(3 if depth == 0 else 2):
            t = rnd.uniform(0.55, 1.0) if k else 1.0
            idx = min(n, max(1, round(t * n)))
            side = Vector((rnd.uniform(-1, 1), rnd.uniform(0.15, 0.9), rnd.uniform(-1, 1))).normalized()
            branch(pts[idx], (d * 0.55 + side * 0.75).normalized(), length * rnd.uniform(0.6, 0.78), radii[idx] * rnd.uniform(0.55, 0.72), depth + 1)

    mb.lathe([(0.3, 0.0), (0.2, 0.08), (0.155, 0.3)], M["bark"], seg=8, origin=o)
    branch(Vector(o) + Vector((0, 0.25, 0)), Vector((0.06, 1, 0.04)).normalized(), height * 0.42, 0.135, 0)


def build_trees(coll, yard):
    mb = MB("park_trees")
    rnd = random.Random(3)
    for i, (x, z, height) in enumerate(TREES):
        bare_tree(mb, (x, 0, z), 11 + i * 7, height)
        solid("tree_%d" % i, x - 0.22, x + 0.22, z - 0.22, z + 0.22, 2.6)
        # Each stands in a ring of kerb stones, the earth inside it dark.
        for k in range(8):
            a0, a1 = 2 * math.pi * k / 8 + 0.03, 2 * math.pi * (k + 1) / 8 - 0.03
            h = 0.05 + rnd.uniform(-0.01, 0.012)
            pts = [(x + math.cos(a) * r, y, z + math.sin(a) * r) for (a, r, y) in ((a0, 0.52, 0), (a1, 0.52, 0), (a1, 0.5, h), (a0, 0.5, h))]
            flat(yard, pts, M["concrete"], (math.cos((a0 + a1) / 2), 0.2, math.sin((a0 + a1) / 2)))
            pts = [(x + math.cos(a) * r, h, z + math.sin(a) * r) for (a, r) in ((a0, 0.5), (a1, 0.5), (a1, 0.42), (a0, 0.42))]
            flat(yard, pts, M["concrete"], (0, 1, 0))
    mb.build(coll, bark_colour)


def build_lamps(mb):
    """The park lamps: a green pole, an enamel shade white inside, the bulb half hidden under it."""
    for name, (x, z) in LAMPS.items():
        o = (x, 0, z)
        mb.lathe([(0.16, 0.0), (0.15, 0.05), (0.09, 0.07), (0.075, 0.3), (0.06, 0.34)], M["p_pole"], seg=8, origin=o)
        pipe(mb, [(x, 0.34, z), (x, 3.78, z)], 0.052, "p_pole", seg=7, step=0.6)
        weld(mb, (x, 0.1, z), (x, 0.34, z), (x, 3.74, z), (x, 2.2, z))
        mb.lathe([(0.05, 3.72), (0.075, 3.76), (0.075, 3.8), (0.04, 3.84)], M["p_pole"], seg=8, origin=o)
        # A band with the park's lamp number, and the box of its switch.
        mb.lathe([(0.056, 1.5), (0.062, 1.51), (0.062, 1.66), (0.056, 1.67)], M["p_white"], seg=8, origin=o)
        mb.box((x - 0.07, 1.0, z + 0.045), (x + 0.07, 1.3, z + 0.13), M["p_pole"], bevel=0.01)
        # The shade, and under it the white enamel and the bulb.
        mb.lathe([(0.37, 3.93), (0.33, 3.99), (0.14, 4.07), (0.07, 4.16), (0.0, 4.18)], M["p_pole"], seg=12, origin=o)
        mb.lathe([(0.0, 4.035), (0.13, 4.03), (0.32, 3.955), (0.37, 3.93)], M["p_white"], seg=12, origin=o)
        mb.lathe([(0.0, 3.82), (0.06, 3.84), (0.085, 3.9), (0.07, 3.97), (0.03, 4.02)], M["lamp"], seg=10, origin=o)
        P.light(mb, "park_" + name, (x, 3.9, z), LAMP, 4.4, 12.0, 0.03)
        P.drip(mb, (x + 0.36, 3.93, z))
        solid("lamp_" + name, x - 0.12, x + 0.12, z - 0.12, z + 0.12, 3.4)


# ---------------------------------------------------------------- benches, the clock, the fountain, the gate's things

def bench(mb, name, x, z, yaw, back, plate=None):
    """A slatted bench on cast concrete ends; the sitter faces yaw."""
    L, D, H = 1.5, 0.42, 0.42
    rnd = random.Random(len(name) * 13 + int(x * 7))
    mb.push(kit.yaw_frame((x, 0, z), yaw))
    for s in (-1, 1):
        mb.box((s * 0.55 - 0.05, 0, -D / 2 + 0.03), (s * 0.55 + 0.05, H - 0.04, D / 2 - 0.03), M["concrete"], bevel=0.012)
        mb.box((s * 0.55 - 0.07, 0, -D / 2 + 0.01), (s * 0.55 + 0.07, 0.05, D / 2 - 0.01), M["concrete_dark"], bevel=0.01)
    for k in range(4):
        sag = rnd.uniform(-0.004, 0.004)
        mb.box((-L / 2 + rnd.uniform(0, 0.012), H - 0.04 + sag, -D / 2 + k * D / 4 + 0.006), (L / 2 - rnd.uniform(0, 0.012), H + sag, -D / 2 + (k + 1) * D / 4 - 0.006), M["wood_bench"], grain="x", bevel=0.006)
        for s in (-1, 1):
            mb.lathe([(0.012, H + sag), (0.012, H + sag + 0.004), (0.0, H + sag + 0.005)], M["dark"], seg=5, origin=(s * 0.55, 0, -D / 2 + (k + 0.5) * D / 4))
    if back:
        for s in (-1, 1):
            mb.box((s * 0.55 - 0.025, H - 0.04, -D / 2 - 0.05), (s * 0.55 + 0.025, 0.86, -D / 2 - 0.01), M["dark"])
            weld(mb, (s * 0.55, 0.6, -D / 2 - 0.03))
        for y in (0.62, 0.78):
            mb.box((-L / 2, y - 0.055, -D / 2 - 0.012), (L / 2, y + 0.055, -D / 2 + 0.02), M["wood_bench"], grain="x", bevel=0.006)
        if plate:
            # A tin advertisement screwed to the back, the way shops paid for these benches.
            mb.box((-0.46, 0.585, -D / 2 + 0.02), (0.46, 0.815, -D / 2 + 0.026), M["enamel"])
            mb.box((-0.46, 0.585, -D / 2 + 0.026), (-0.2, 0.815, -D / 2 + 0.028), M["red_ink"])
            text(mb, plate[0], M["white_ink"], (-0.33, 0.7, -D / 2 + 0.03), 0.12, font="jp", vertical=True, maxw=0.2, gap=0.95)
            text(mb, plate[1], M["red_ink"], (0.13, 0.7, -D / 2 + 0.028), 0.13, font="jp", maxw=0.58)
    mb.pop()
    solid("bench_" + name, *turned(x, z, yaw, -L / 2, L / 2, -D / 2, D / 2), H)
    if back:
        solid("bench_" + name + "_back", *turned(x, z, yaw, -L / 2, L / 2, -D / 2 - 0.05, -D / 2 + 0.02), 0.84)


def vending(mb, name, x, z, body, accent):
    """A drinks machine facing +Z: a lit window of cans over a hatch. Nothing in it is for sale."""
    W_, D_, H_ = 1.0, 0.72, 1.83
    f = D_ / 2
    mb.push(Matrix.Translation(Vector((x, 0, z))))
    mb.box((-W_ / 2 + 0.03, 0, -f + 0.03), (W_ / 2 - 0.03, 0.05, f - 0.03), M["dark"])
    mb.box((-W_ / 2, 0.05, -f), (W_ / 2, H_, f), M[body], bevel=0.02)
    y0, y1 = 0.78, 1.64
    mb.quad((-0.43, y0, f + 0.002), (0.29, y0, f + 0.002), (0.29, y1, f + 0.002), (-0.43, y1, f + 0.002), M["panel"])
    cans = ("p_red", "p_blue", "p_yellow", "p_green", "p_white")
    for row in range(3):
        yy = y0 + 0.07 + row * 0.285
        mb.box((-0.43, yy - 0.022, f + 0.002), (0.29, yy, f + 0.016), M["p_white"])
        for k in range(8):
            u = -0.386 + k * 0.09
            mb.box((u - 0.03, yy, f + 0.004), (u + 0.03, yy + 0.17, f + 0.014), M[cans[(k * 3 + row * 2) % 5]])
    mb.box((0.33, 0.92, f), (0.46, 1.5, f + 0.012), M["dark"], bevel=0.006)
    mb.box((-0.38, 0.2, f), (0.24, 0.44, f + 0.014), M["dark"], bevel=0.01)
    mb.box((-W_ / 2 + 0.02, 1.68, f), (W_ / 2 - 0.02, 1.8, f + 0.008), M[accent])
    P.drip(mb, (0.0, H_, f))
    mb.pop()
    solid("vending_" + name, x - W_ / 2, x + W_ / 2, z - f, z + f, H_)


def build_furniture(coll):
    mb = MB("park_furniture")
    plates = {"south_e": ("牛乳", "みやこ牧場"), "north": ("米", "ばんび米穀店")}
    for name, (x, z, yaw, back) in BENCHES.items():
        bench(mb, name, x, z, yaw, back, plates.get(name))
    for i, (x, z, body, accent) in enumerate(VENDING):
        vending(mb, "ab"[i], x, z, body, accent)
    vx, vz = (VENDING[0][0] + VENDING[1][0]) / 2, VENDING[0][1] + 0.36
    P.light(mb, "park_vending", (vx, 1.25, vz + 0.07), COOL, 2.2, 6.0, 0.08)
    # The machines stand on a concrete pad, an empties bin between them and the hedge's end.
    mb.box((VENDING[0][0] - 0.62, 0, VENDING[0][1] - 0.44), (VENDING[1][0] + 0.62, 0.035, VENDING[0][1] + 0.5), M["concrete_dark"], bevel=0.01)
    bx, bz = BIN
    for k in range(10):
        a = 2 * math.pi * k / 10
        mb.tube([(bx + math.cos(a) * 0.19, 0.03, bz + math.sin(a) * 0.19), (bx + math.cos(a) * 0.23, 0.7, bz + math.sin(a) * 0.23)], 0.006, M["dark"], seg=3, caps=False)
    for (r, y) in ((0.19, 0.03), (0.205, 0.26), (0.218, 0.49), (0.23, 0.7)):
        mb.tube([(bx + math.cos(2 * math.pi * k / 10) * r, y, bz + math.sin(2 * math.pi * k / 10) * r) for k in range(11)], 0.008, M["dark"], seg=3, caps=False)
    mb.lathe([(0.0, 0.03), (0.19, 0.03)], M["dark"], seg=10, origin=(bx, 0, bz))
    mb.lathe([(0.0, 0.2), (0.15, 0.22), (0.19, 0.3)], M["note"], seg=7, origin=(bx, 0, bz))
    solid("bin", bx - 0.23, bx + 0.23, bz - 0.23, bz + 0.23, 0.72)
    # The name on a granite pillar by the gate, read coming in and from the park.
    px, pz = PILLAR
    mb.box((px - 0.18, 0, pz - 0.18), (px + 0.18, 1.3, pz + 0.18), M["granite"], bevel=0.03)
    mb.box((px - 0.24, 0, pz - 0.24), (px + 0.24, 0.12, pz + 0.24), M["concrete_dark"], bevel=0.02)
    for facing in ((0, 0, -1), (-1, 0, 0), (0, 0, 1)):
        mb.push(frame((px + facing[0] * 0.182, 0, pz + facing[2] * 0.182), facing))
        text(mb, NAME, M["white_ink"], (0, 0.7, 0.001), 1.02, font="jp", vertical=True, maxw=0.22, gap=0.95)
        mb.pop()
    solid("pillar", px - 0.18, px + 0.18, pz - 0.18, pz + 0.18, 1.3)
    # The notice board, facing the way in.
    nx, nz = NOTICE
    mb.push(kit.yaw_frame((nx, 0, nz), math.pi / 2))
    for s in (-1, 1):
        mb.box((s * 0.78 - 0.04, 0, -0.04), (s * 0.78 + 0.04, 2.05, 0.04), M["wood_trim"], grain="y", bevel=0.006)
    mb.box((-0.74, 0.85, -0.025), (0.74, 1.9, 0.025), M["p_green"], bevel=0.006)
    mb.box((-0.92, 2.05, -0.2), (0.92, 2.11, 0.22), M["wood_trim"], grain="x", bevel=0.008)
    mb.box((-0.74, 1.68, 0.025), (0.74, 1.9, 0.032), M["p_white"])
    text(mb, NAME, M["tile_ink"], (0, 1.79, 0.034), 0.13, font="jp", maxw=1.3)
    text(mb, "おしらせ", M["white_ink"], (-0.42, 1.56, 0.027), 0.09, font="jp", maxw=0.5)
    rnd = random.Random(6)
    for (u, y, w, h, key) in ((-0.42, 1.2, 0.5, 0.54, "note"), (0.14, 1.3, 0.34, 0.46, "note_blue"), (0.5, 1.22, 0.3, 0.42, "note"), (0.2, 0.98, 0.42, 0.16, "note")):
        mb.box((u - w / 2, y - h / 2, 0.025), (u + w / 2, y + h / 2, 0.029), M[key])
        for k in range(max(2, int(h / 0.07))):
            yy = y + h / 2 - 0.06 - k * 0.065
            if yy > y - h / 2 + 0.03:
                mb.box((u - w / 2 + 0.03, yy - 0.006, 0.029), (u + w / 2 - 0.03 - rnd.uniform(0, w * 0.4), yy + 0.006, 0.0305), M["ink"])
    P.drip(mb, (0.0, 2.05, 0.22))
    mb.pop()
    solid("notice", *turned(nx, nz, math.pi / 2, -0.82, 0.82, -0.06, 0.06), 2.1)
    # The clock on its pole, a face to the field and a face to the gate.
    cx, cz = CLOCK
    mb.lathe([(0.1, 0.0), (0.09, 0.1), (0.05, 0.18)], M["p_pole"], seg=8, origin=(cx, 0, cz))
    pipe(mb, [(cx, 0.18, cz), (cx, 3.3, cz)], 0.046, "p_pole", seg=8, step=0.45)
    mb.box((cx - 0.3, 3.3, cz - 0.09), (cx + 0.3, 3.9, cz + 0.09), M["p_pole"], bevel=0.03)
    weld(mb, (cx, 0.12, cz), (cx, 3.26, cz))
    for s in (-1, 1):
        mb.push(frame((cx, 3.6, cz + s * 0.097), (0, 0, s)))
        ring = [(0.25 * math.cos(2 * math.pi * k / 16), 0.25 * math.sin(2 * math.pi * k / 16), 0.0) for k in range(16)]
        mb.poly(ring, M["dial"], uvs=[(0.5, 0.5)] * 16)
        for k in range(12):
            a = 2 * math.pi * k / 12
            r0, r1 = (0.19, 0.235) if k % 3 == 0 else (0.215, 0.235)
            mb.push(Matrix.Rotation(-a, 4, "Z"))
            mb.box((-0.008, r0, 0.004), (0.008, r1, 0.008), M["tile_ink"])
            mb.pop()
        for (angle, length, width) in ((2 * math.pi * (9 + 42 / 60) / 12, 0.13, 0.014), (2 * math.pi * 42 / 60, 0.2, 0.01)):   # 9:42
            mb.push(Matrix.Rotation(-angle, 4, "Z"))
            mb.box((-width, -0.02, 0.008), (width, length, 0.013), M["tile_ink"])
            mb.pop()
        mb.pop()
    P.drip(mb, (cx + 0.3, 3.3, cz))
    solid("clock", cx - 0.11, cx + 0.11, cz - 0.11, cz + 0.11, 3.3)
    # The drinking fountain: a terrazzo column on a step, a bubbler on top and a tap low on its side.
    fx, fz = FOUNTAIN
    mb.box((fx - 0.34, 0, fz - 0.34), (fx + 0.34, 0.07, fz + 0.5), M["concrete_dark"], bevel=0.015)
    mb.lathe([(0.2, 0.07), (0.19, 0.12), (0.165, 0.2), (0.155, 0.66), (0.19, 0.74), (0.2, 0.8)], M["terrazzo"], seg=8, origin=(fx, 0, fz))
    mb.lathe([(0.2, 0.8), (0.205, 0.86), (0.185, 0.87), (0.07, 0.815), (0.0, 0.81)], M["steel"], seg=12, origin=(fx, 0, fz))
    mb.tube([(fx, 0.81, fz), (fx, 0.9, fz), (fx + 0.045, 0.925, fz)], 0.011, M["steel"], seg=5)
    mb.lathe([(0.0, 0.0), (0.022, 0.0), (0.022, 0.02), (0.0, 0.025)], M["steel"], seg=6, origin=(fx - 0.11, 0.87, fz))
    mb.tube([(fx, 0.46, fz + 0.15), (fx, 0.46, fz + 0.26), (fx, 0.4, fz + 0.27)], 0.013, M["steel"], seg=5)
    mb.tube([(fx - 0.035, 0.5, fz + 0.2), (fx + 0.035, 0.5, fz + 0.2)], 0.008, M["steel"], seg=4)
    mb.box((fx + 0.42, 0, fz - 0.15), (fx + 0.72, 0.13, fz + 0.15), M["concrete"], bevel=0.015)
    solid("fountain", fx - 0.2, fx + 0.2, fz - 0.2, fz + 0.2, 0.86)
    # What the neighbourhood association asks, on a post at the field's edge.
    sx, sz = SIGN
    pipe(mb, [(sx, 0, sz), (sx, 1.95, sz)], 0.026, "p_white", seg=6, step=0.4)
    weld(mb, (sx, 0.05, sz), (sx, 1.4, sz), (sx, 1.9, sz))
    mb.push(kit.yaw_frame((sx, 0, sz), math.pi / 2))
    mb.box((-0.3, 1.32, 0.02), (0.3, 1.92, 0.035), M["enamel"], bevel=0.004)
    mb.box((-0.3, 1.78, 0.035), (0.3, 1.92, 0.038), M["p_green"])
    text(mb, "おやくそく", M["white_ink"], (0, 1.85, 0.04), 0.085, font="jp", maxw=0.5)
    for k, line in enumerate(("ボールは人のいないほうへ", "くらくなったらかえろう", "ごみはもちかえろう")):
        text(mb, line, M["ink"], (0, 1.68 - k * 0.11, 0.037), 0.05, font="jp", maxw=0.52)
    text(mb, "ばんび町内会", M["red_ink"], (0.1, 1.37, 0.037), 0.04, font="jp", maxw=0.34)
    mb.pop()
    solid("sign", sx - 0.06, sx + 0.06, sz - 0.06, sz + 0.06, 1.95)
    return mb


# ---------------------------------------------------------------- the play things

def build_play(coll, mb, wood):
    # Swings: two seats on chains under a blue frame, one hanging as if someone just got off.
    sx, sz = SWINGS
    L, H, spread = 3.4, 2.25, 0.85
    mb.push(kit.yaw_frame((sx, 0, sz), math.pi / 2))
    for s in (-1, 1):
        for t in (-1, 1):
            pipe(mb, [(s * (L / 2 + 0.12), 0.03, t * spread), (s * L / 2, H, 0)], 0.043, "p_blue", seg=7)
            foot(mb, (s * (L / 2 + 0.12), 0, t * spread), 0.15, 0.045)
        pipe(mb, [(s * (L / 2 + 0.07), 0.95, -spread * 0.58), (s * (L / 2 + 0.07), 0.95, spread * 0.58)], 0.028, "p_blue", seg=6)
        mb.box((s * L / 2 - 0.045, H - 0.11, -0.085), (s * L / 2 + 0.045, H + 0.06, 0.085), M["p_blue"], bevel=0.012)
        weld(mb, (s * L / 2, H, 0), (s * (L / 2 + 0.07), 0.95, -spread * 0.58), (s * (L / 2 + 0.07), 0.95, spread * 0.58))
    pipe(mb, [(-L / 2 - 0.08, H, 0), (L / 2 + 0.08, H, 0)], 0.048, "p_blue", seg=7, caps=True)
    for i, u in enumerate((-0.8, 0.8)):
        sway = (0.1, -0.22)[i]
        for du in (-0.22, 0.22):
            mb.box((u + du - 0.03, H - 0.1, -0.035), (u + du + 0.03, H - 0.04, 0.035), M["dark"], bevel=0.006)
            weld(mb, (u + du, H - 0.05, 0))
            mb.tube([(u + du, H - 0.1, 0), (u + du, 0.52, sway)], 0.011, M["chain"], seg=4, caps=False)
        mb.push(Matrix.Translation(Vector((u, 0.48, sway))) @ Matrix.Rotation((0.05, -0.12)[i], 4, "X"))
        mb.box((-0.27, -0.022, -0.1), (0.27, 0.022, 0.1), M["p_red" if i == 0 else "p_yellow"], bevel=0.012)
        mb.pop()
    mb.pop()
    solid("swings", *turned(sx, sz, math.pi / 2, -L / 2 - 0.16, L / 2 + 0.16, -spread - 0.05, spread + 0.05), H + 0.05)

    # The horizontal bars: three posts stepping up, a low bar and a high one, the bars worn bright.
    bx, b0, b1, b2 = BARS
    for (z, top, key) in ((b0, 1.05, "p_red"), (b1, 1.4, "p_red"), (b2, 1.4, "p_red")):
        pipe(mb, [(bx, 0.03, z), (bx, top, z)], 0.04, key, seg=7, step=0.25)
        mb.lathe([(0.046, top - 0.005), (0.046, top + 0.012), (0.0, top + 0.025)], M[key], seg=7, origin=(bx, 0, z))
        foot(mb, (bx, 0, z), 0.14, 0.04)
    for (za, zb, y) in ((b0, b1, 0.95), (b1, b2, 1.3)):
        mb.tube([(bx, y, za), (bx, y, zb)], 0.017, M["steel"], seg=6, caps=False)
        for z in (za, zb):
            mb.lathe([(0.05, y - 0.03), (0.05, y + 0.03)], M["dark"], seg=6, origin=(bx, 0, z))
            weld(mb, (bx, y, z))
    solid("bars", bx - 0.05, bx + 0.05, b0 - 0.05, b2 + 0.05, 1.4)

    # Slide: a ladder at the west end, a deck with a guard, and a steel chute down toward +X.
    lx, lz = SLIDE
    deck = 1.5
    mb.push(Matrix.Translation(Vector((lx, 0, lz))))
    for u in (-2.25, -1.25):
        for w in (-0.42, 0.42):
            pipe(mb, [(u, 0.03, w), (u, deck + 0.8, w)], 0.034, "p_yellow", seg=6)
            foot(mb, (u, 0, w), 0.13, 0.04)
            weld(mb, (u, deck, w), (u, deck + 0.75, w), (u, deck + 0.4, w))
    mb.box((-2.3, deck - 0.07, -0.46), (-1.2, deck, 0.46), M["p_green"], bevel=0.012)
    for w in (-0.42, 0.42):
        pipe(mb, [(-2.25, deck + 0.75, w), (-1.25, deck + 0.75, w)], 0.027, "p_yellow", seg=5)
        pipe(mb, [(-2.25, deck + 0.4, w), (-1.25, deck + 0.4, w)], 0.02, "p_yellow", seg=5)
        for u in (-2.0, -1.75, -1.5):
            mb.tube([(u, deck, w), (u, deck + 0.75, w)], 0.012, M["p_yellow"], seg=4, caps=False)
        # The guard arches over the top of the chute.
        pipe(mb, [(-1.25, deck + 0.75, w), (-0.95, deck + 0.7, w * 0.9), (-0.6, deck + 0.34, w * 0.8), (-0.45, deck - 0.2, w * 0.8)], 0.022, "p_yellow", seg=5, step=0.2)
        # Stringers and the handrail a child's width above them.
        pipe(mb, [(-2.98, 0.03, w * 0.74), (-2.3, deck - 0.03, w * 0.74)], 0.03, "p_red", seg=6)
        pipe(mb, [(-3.02, 0.03, w * 1.0), (-3.02, 0.7, w * 1.0), (-2.86, 0.98, w * 1.0), (-2.3, deck + 0.74, w)], 0.02, "p_red", seg=5, step=0.25)
        foot(mb, (-2.98, 0, w * 0.74), 0.1, 0.03)
        weld(mb, (-2.3, deck, w * 0.74), (-2.3, deck + 0.74, w))
    for k in range(6):
        t = (k + 0.7) / 6.7
        u, y = -2.98 + 0.68 * t, deck * t
        mb.box((u - 0.075, y - 0.012, -0.31), (u + 0.075, y + 0.012, 0.31), M["p_red"], bevel=0.004)
        weld(mb, (u, y, -0.31), (u, y, 0.31))
    run = [(-1.2, deck), (-0.9, deck - 0.1), (-0.6, deck - 0.34), (-0.05, deck - 0.6), (0.5, deck - 0.86), (1.05, 0.68), (1.6, 0.42), (2.0, 0.31), (2.4, 0.29)]
    for (ax, ay), (bx_, by) in zip(run[:-1], run[1:]):
        top = [(ax, ay, 0.31), (bx_, by, 0.31), (bx_, by, -0.31), (ax, ay, -0.31)]
        mb.poly(top, M["steel"])
        mb.poly([(q[0], q[1] - 0.035, q[2]) for q in top[::-1]], M["p_green"])
        for w in (-0.33, 0.33):
            s = 1 if w > 0 else -1
            inner = [(ax, ay, w - s * 0.02), (bx_, by, w - s * 0.02), (bx_, by + 0.17, w - s * 0.02), (ax, ay + 0.17, w - s * 0.02)]
            outer = [(ax, ay - 0.035, w), (bx_, by - 0.035, w), (bx_, by + 0.17, w), (ax, ay + 0.17, w)]
            mb.poly(inner[::-1] if w > 0 else inner, M["steel"])
            mb.poly(outer if w > 0 else outer[::-1], M["p_green"])
    for w in (-0.32, 0.32):
        mb.tube([(ax, ay + 0.17, w) for (ax, ay) in run], 0.022, M["p_green"], seg=5, caps=True)
    for u, y in ((0.5, deck - 0.9), (2.0, 0.27)):
        for w in (-0.3, 0.3):
            pipe(mb, [(u, 0.03, w), (u, y, w)], 0.03, "p_yellow", seg=5)
            foot(mb, (u, 0, w), 0.11, 0.035)
            weld(mb, (u, y, w))
        pipe(mb, [(u, y * 0.45, -0.3), (u, y * 0.45, 0.3)], 0.018, "p_yellow", seg=4)
    pipe(mb, [(-1.25, 0.25, 0.42), (0.5, 0.5, 0.3)], 0.016, "p_yellow", seg=4)
    pipe(mb, [(-1.25, 0.25, -0.42), (0.5, 0.5, -0.3)], 0.016, "p_yellow", seg=4)
    mb.box((2.3, 0, -0.5), (3.3, 0.03, 0.5), M["concrete"], bevel=0.01)
    mb.pop()
    solid("slide_ladder", lx - 3.0, lx - 1.2, lz - 0.47, lz + 0.47, deck + 0.8)
    solid("slide_chute", lx - 1.2, lx + 0.9, lz - 0.36, lz + 0.36, deck + 0.16)
    solid("slide_foot", lx + 0.9, lx + 2.4, lz - 0.36, lz + 0.36, 0.86)

    # Sandbox: a low concrete rim a guest steps over, a pail and a spade left in the sand, and over its
    # far half a wisteria trellis, bare for the winter.
    bx0, bx1, bz0, bz1 = SANDBOX
    for (a0, a1, c0, c1) in ((bx0, bx1, bz0, bz0 + 0.14), (bx0, bx1, bz1 - 0.14, bz1), (bx0, bx0 + 0.14, bz0 + 0.14, bz1 - 0.14), (bx1 - 0.14, bx1, bz0 + 0.14, bz1 - 0.14)):
        along = (a1 - a0) > (c1 - c0)
        length = (a1 - a0) if along else (c1 - c0)
        n = max(1, round(length / 0.9))
        for k in range(n):
            t0, t1 = k / n, (k + 1) / n
            if along:
                mb.box((a0 + t0 * length + 0.004, 0, c0), (a0 + t1 * length - 0.004, 0.1, c1), M["faded_blue" if k % 2 else "concrete"], bevel=0.018)
            else:
                mb.box((a0, 0, c0 + t0 * length + 0.004), (a1, 0.1, c0 + t1 * length - 0.004), M["faded_blue" if k % 2 else "concrete"], bevel=0.018)
    mb.lathe([(0.0, 0.05), (0.07, 0.05), (0.095, 0.2), (0.1, 0.2), (0.085, 0.07), (0.0, 0.07)], M["p_red"], seg=8, origin=(bx0 + 1.0, 0, bz0 + 0.9))
    mb.tube([(bx0 + 0.905, 0.19, bz0 + 0.9), (bx0 + 0.93, 0.3, bz0 + 0.9), (bx0 + 1.07, 0.3, bz0 + 0.9), (bx0 + 1.095, 0.19, bz0 + 0.9)], 0.006, M["p_white"], seg=3, caps=False)
    mb.push(kit.yaw_frame((bx0 + 1.5, 0.075, bz0 + 1.25), 0.7) @ Matrix.Rotation(-1.35, 4, "X"))
    mb.box((-0.045, 0.0, -0.004), (0.045, 0.11, 0.004), M["p_yellow"])
    mb.tube([(0, 0.1, 0), (0, 0.3, 0)], 0.009, M["p_yellow"], seg=4)
    mb.pop()
    mb.lathe([(0.0, 0.06), (0.13, 0.06), (0.09, 0.15), (0.03, 0.2), (0.0, 0.205)], M["sand_cast"], seg=8, origin=(bx0 + 2.3, 0, bz0 + 0.8))
    px0, px1, pz0, pz1 = PERGOLA
    top = 2.36
    for i, (x, z) in enumerate(((px0, pz0), (px1, pz0), (px0, pz1), (px1, pz1))):
        mb.box((x - 0.09, 0, z - 0.09), (x + 0.09, top, z + 0.09), M["concrete"], bevel=0.02)
        mb.box((x - 0.13, 0, z - 0.13), (x + 0.13, 0.08, z + 0.13), M["concrete_dark"], bevel=0.015)
        solid("pergola_%d" % i, x - 0.09, x + 0.09, z - 0.09, z + 0.09, top)
    for z in (pz0, pz1):
        wood.box((px0 - 0.4, top, z - 0.05), (px1 + 0.4, top + 0.15, z + 0.05), M["wood_beam"], grain="x", bevel=0.01)
    k, x = 0, px0 - 0.25
    while x < px1 + 0.3:
        wood.box((x - 0.03, top + 0.15, pz0 - 0.38), (x + 0.03, top + 0.25, pz1 + 0.38), M["wood_beam"], grain="z", bevel=0.008)
        x += 0.5
        k += 1
    rnd = random.Random(19)
    for (x, z, lean) in ((px0 + 0.14, pz1 + 0.05, 1), (px1 - 0.14, pz1 - 0.02, -1)):
        pts = [Vector((x, 0, z))]
        for i in range(1, 8):
            a = i * 1.1
            pts.append(Vector((x - lean * 0.14 + math.cos(a) * 0.12 * lean, top * i / 7.4, z - 0.05 + math.sin(a) * 0.11)))
        pts.append(Vector((x + lean * 0.5, top + 0.3, z - 0.3)))
        wood.tube(pts, [0.05, 0.045, 0.04, 0.04, 0.036, 0.034, 0.03, 0.028, 0.02], M["vine"], seg=5, caps=False)
        tip_ = pts[-1]
        for _ in range(9):
            q = tip_ + Vector((lean * rnd.uniform(0.2, 2.6), rnd.uniform(-0.02, 0.05), rnd.uniform(-1.6, 0.3)))
            mid_ = tip_.lerp(q, 0.5) + Vector((rnd.uniform(-0.2, 0.2), rnd.uniform(0.0, 0.08), rnd.uniform(-0.2, 0.2)))
            wood.tube([tip_, mid_, q, q + Vector((rnd.uniform(-0.2, 0.2), -rnd.uniform(0.1, 0.4), rnd.uniform(-0.2, 0.2)))], [0.018, 0.014, 0.01, 0.005], M["vine"], seg=3, caps=False)

    # Jungle gym: a cube of bars three cells a side, a collar at every joint.
    gx, gz = GYM
    cell, levels = 0.8, (0.72, 1.46, 2.2)
    marks = [-1.2 + i * cell for i in range(4)]
    for u in marks:
        for w in marks:
            pipe(mb, [(gx + u, 0.02, gz + w), (gx + u, levels[-1], gz + w)], 0.03, "p_blue", seg=5, step=0.55)
            mb.lathe([(0.085, 0.0), (0.08, 0.03), (0.0, 0.03)], M["concrete"], seg=6, origin=(gx + u, 0, gz + w))
            weld(mb, (gx + u, 0.04, gz + w))
            for y in levels:
                weld(mb, (gx + u, y, gz + w))
                mb.box((gx + u - 0.04, y - 0.04, gz + w - 0.04), (gx + u + 0.04, y + 0.04, gz + w + 0.04), M["p_blue"])
    for k, y in enumerate(levels):
        for w in marks:
            pipe(mb, [(gx - 1.2, y, gz + w), (gx + 1.2, y, gz + w)], 0.026, "p_yellow" if k != 1 else "p_red", seg=5, step=0.6)
        for u in marks:
            pipe(mb, [(gx + u, y, gz - 1.2), (gx + u, y, gz + 1.2)], 0.026, "p_yellow" if k != 1 else "p_red", seg=5, step=0.6)
    solid("jungle_gym", gx - 1.23, gx + 1.23, gz - 1.23, gz + 1.23, levels[-1] + 0.03)

    # Three concrete pipes, two on the ground and one on top, lying along Z: socket ends, a seam along
    # each, chocked with blocks.
    px, pz = PIPES
    barrel = [(0.5, -0.93 + i * 0.31) for i in range(7)]
    for dx, y in ((-0.52, 0.5), (0.52, 0.5), (0.0, 0.5 + math.sqrt(1 - 0.52 ** 2))):
        mb.push(kit.tip((px + dx, y, pz)))
        mb.lathe([(0.41, -1.1), (0.53, -1.1), (0.535, -1.08), (0.535, -0.96), (0.5, -0.93)] + barrel[1:-1] + [(0.5, 0.93), (0.5, 1.1), (0.41, 1.1)], M["concrete"], seg=14)
        mb.lathe([(0.41, 1.1), (0.41, 0.3), (0.41, -0.3), (0.41, -1.1)], M["concrete_dark"], seg=14)
        mb.pop()
    for dx in (-1.06, 1.06):
        for dz in (-0.7, 0.7):
            mb.box((px + dx - 0.07, 0, pz + dz - 0.12), (px + dx + 0.07, 0.12, pz + dz + 0.12), M["concrete_dark"], bevel=0.01)
    solid("pipes", px - 1.02, px + 1.02, pz - 1.1, pz + 1.1, 1.85)

    # The play mound: three concrete steps in old paint, the lowest one low enough to hop on to, rungs
    # of bent bar up its sides and a crawl hole through its foot.
    mx, mz = MOUND
    for i, (half, y0, y1, key) in enumerate(((1.5, 0.0, 0.5, "faded_cream"), (1.0, 0.5, 1.1, "faded"), (0.5, 1.1, 1.8, "faded_blue"))):
        n = max(1, round(half * 2 / 0.5))
        for (a, b, c, d, toward) in (((-half, -half), (half, -half), None, None, (0, 0, -1)), ((half, -half), (half, half), None, None, (1, 0, 0)),
                                     ((half, half), (-half, half), None, None, (0, 0, 1)), ((-half, half), (-half, -half), None, None, (-1, 0, 0))):
            patch(mb, (mx + a[0], y0, mz + a[1]), (mx + b[0], y0, mz + b[1]), (mx + b[0], y1, mz + b[1]), (mx + a[0], y1, mz + a[1]), M[key], cell=0.34, toward=toward)
        patch(mb, (mx - half, y1, mz - half), (mx + half, y1, mz - half), (mx + half, y1, mz + half), (mx - half, y1, mz + half), M[key], cell=0.34, toward=(0, 1, 0))
        solid("mound_%d" % i, mx - half, mx + half, mz - half, mz + half, y1, y0)
    for (u, y, w) in ((-0.4, 0.74, 1.0), (0.35, 0.9, 1.0), (1.0, 0.8, -0.3), (-1.0, 0.82, 0.4), (0.1, 1.42, 0.5), (-0.5, 1.46, -0.1), (0.5, 1.4, 0.1), (-0.2, 0.26, -1.5), (1.5, 0.28, 0.6)):
        out = (0, 0, 1 if w > 0 else -1) if abs(w) >= abs(u) else (1 if u > 0 else -1, 0, 0)
        side = (1, 0, 0) if out[0] == 0 else (0, 0, 1)
        o = Vector((mx + u, y, mz + w))
        ov, sv = Vector(out), Vector(side)
        mb.tube([o - sv * 0.09, o - sv * 0.09 + ov * 0.06, o + sv * 0.09 + ov * 0.06, o + sv * 0.09], 0.011, M["dark"], seg=4, caps=False)
        weld(mb, o - sv * 0.09, o + sv * 0.09)
    for s in (-1, 1):
        arch = [(mx - 0.3, 0.0), (mx - 0.3, 0.2), (mx - 0.2, 0.33), (mx, 0.38), (mx + 0.2, 0.33), (mx + 0.3, 0.2), (mx + 0.3, 0.0)]
        flat(mb, [(a, y, mz + s * 1.503) for a, y in arch], M["tile_ink"], (0, 0, s))

    # Tyres half sunk in a row, for hopping along.
    tx, tz, count, pitch = TYRES
    for k in range(count):
        cx_ = tx + k * pitch
        ring = [(cx_ + math.cos(a) * 0.25, max(-0.02, math.sin(a) * 0.25 + 0.085), tz) for a in [math.pi * (i / 10 * 1.3 - 0.15) for i in range(11)]]
        mb.tube(ring, 0.085, M[("rubber", "p_white", "rubber", "p_yellow", "rubber")[k % 5]], seg=7, caps=False)
    solid("tyres", tx - 0.34, tx + (count - 1) * pitch + 0.34, tz - 0.09, tz + 0.09, 0.42)


def build_props(coll):
    """The two play things that are image-to-3D models (src/tripo): a panda on a spring and a concrete
    elephant. Each is lit like the rest, by the bake, and told it stands under the sky."""
    out = []
    for (name, (x, z, yaw), height, tris, mat, half) in (("panda", PANDA, 0.92, 2600, "M_tile__panda", (0.2, 0.42)), ("elephant", ELEPHANT, 1.05, 2800, "M_concrete__elephant", (0.72, 0.36))):
        me = kit.tripo(os.path.join(TRIPO, name, "model.glb"), "prop_" + name, height, tris, mat, colour=512, data=256)
        ob = kit.place(coll, me, "park_" + name, (x, 0, z), yaw)
        bpy.context.view_layer.update()
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        world = np.array([ob.matrix_world @ Vector(c) for c in co])
        rot = ob.matrix_world.to_3x3()
        nb = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("normal", nb)
        nw = np.array([rot @ Vector(c) for c in nb.reshape(-1, 3)])
        out.append((me, np.stack([world[:, 0], world[:, 2], -world[:, 1]], 1), np.stack([nw[:, 0], nw[:, 2], -nw[:, 1]], 1)))
        body = world[world[:, 2] > 0.3]
        solid(name, float(body[:, 0].min()) + 0.04, float(body[:, 0].max()) - 0.04, float(-body[:, 1].max()) + 0.04, float(-body[:, 1].min()) - 0.04, height - 0.08)
    return out


def light_props(props):
    for (me, p, n) in props:
        data = np.ones((len(p), 4), dtype=np.float32)
        lit = baked(p, n)
        data[:, :3] = np.clip(lit / lit.max() * 0.25 + lit * 0.75, 0, 1)
        data[:, 3] = np.where(n[:, 1] > 0.3, OPEN, 1.0)
        attr = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        attr.data.foreach_set("color", data.ravel())
        me.color_attributes.active_color = attr
        me.color_attributes.render_color_index = 0


# ---------------------------------------------------------------- the toilet block

def build_toilet(mb):
    x0, x1, z0, z1 = TOILET
    h = 2.6
    for (a, b, toward) in (((x0, z0), (x1, z0), (0, 0, -1)), ((x1, z0), (x1, z1), (1, 0, 0)), ((x1, z1), (x0, z1), (0, 0, 1)), ((x0, z1), (x0, z0), (-1, 0, 0))):
        patch(mb, (a[0], 0, a[1]), (b[0], 0, b[1]), (b[0], h, b[1]), (a[0], h, a[1]), M["concrete"], cell=0.9, toward=toward)
    mb.box((x0 - 0.3, h, z0 - 0.55), (x1 + 0.3, h + 0.14, z1 + 0.3), M["concrete_dark"], bevel=0.02)
    mb.box((x0 - 0.02, 0, z0 - 0.02), (x1 + 0.02, 0.5, z1 + 0.02), M["concrete_dark"], bevel=0.01, skip="y")
    mb.push(frame((x1, 0, z0), (0, 0, -1)))     # the front, u from the east corner
    for i, (u, key) in enumerate(((0.45, "p_red"), (2.25, "p_blue"))):
        mb.quad((u, 0.02, 0.022), (u + 0.9, 0.02, 0.022), (u + 0.9, 2.0, 0.022), (u, 2.0, 0.022), M["dark"])
        for (a, b, c, d) in ((u - 0.06, u, 0.0, 2.06), (u + 0.9, u + 0.96, 0.0, 2.06), (u - 0.06, u + 0.96, 2.0, 2.06)):
            mb.box((a, c, 0.02), (b, d, 0.05), M[key], bevel=0.004)
        mb.box((u + 0.3, 2.14, 0.02), (u + 0.6, 2.44, 0.03), M[key], bevel=0.004)
        mb.push(kit.tip((u + 0.45, 2.36, 0.031)))
        mb.lathe([(0.0, 0.0), (0.035, 0.0)], M["p_white"], seg=10)
        mb.pop()
        skirt = 0.075 if i == 0 else 0.04
        mb.poly([(u + 0.45 - skirt, 2.17, 0.031), (u + 0.45 + skirt, 2.17, 0.031), (u + 0.49, 2.31, 0.031), (u + 0.41, 2.31, 0.031)], M["p_white"])
    mb.quad((1.5, 2.16, 0.022), (2.1, 2.16, 0.022), (2.1, 2.4, 0.022), (1.5, 2.4, 0.022), M["slit"])
    mb.box((1.45, 2.47, 0.02), (2.15, 2.53, 0.16), M["dark"], bevel=0.006)
    mb.box((1.5, 2.44, 0.05), (2.1, 2.47, 0.13), M["tube"])
    P.light(mb, "park_toilet", (1.8, 2.42, 0.1), COOL, 2.4, 6.5, 0.2)
    P.glow(mb, (1.8, 2.28, 0.4), COOL, 0.6, 3.0)
    # A hand basin on the wall between the doors, and its pipe.
    mb.box((1.52, 0.72, 0.02), (2.08, 0.84, 0.36), M["p_white"], bevel=0.03)
    mb.tube([(1.8, 0.84, 0.08), (1.8, 0.98, 0.08), (1.8, 1.0, 0.2), (1.8, 0.96, 0.21)], 0.012, M["steel"], seg=5)
    mb.tube([(1.8, 0.72, 0.1), (1.8, 0.05, 0.1)], 0.02, M["dark"], seg=5)
    for u in (0.3, 1.8, 3.3):
        P.drip(mb, (u, h, 0.55))
    mb.pop()
    for (zz) in (z0 + 0.7, z0 + 1.9):
        mb.quad((x1 + 0.022, 2.16, zz + 0.5), (x1 + 0.022, 2.16, zz), (x1 + 0.022, 2.4, zz), (x1 + 0.022, 2.4, zz + 0.5), M["slit"])
    # The marks of the boards it was cast in, a slit of light high on the back, and what the caretaker
    # leaves behind it: a tap, a bucket and a deck brush.
    for y in (0.5, 1.2, 1.9):
        for (lo, hi) in (((x0 - 0.006, y, z0), (x0, y + 0.012, z1)), ((x1, y, z0), (x1 + 0.006, y + 0.012, z1)), ((x0, y, z1), (x1, y + 0.012, z1 + 0.006))):
            mb.box(lo, hi, M["concrete_dark"])
    for u in (x0 + 1.2, x0 + 2.4):
        mb.box((u - 0.006, 0.5, z1), (u + 0.006, h, z1 + 0.006), M["concrete_dark"])
    for (u0, u1) in ((x0 + 0.5, x0 + 1.0), (x0 + 2.6, x0 + 3.1)):
        mb.quad((u1, 2.16, z1 + 0.022), (u0, 2.16, z1 + 0.022), (u0, 2.4, z1 + 0.022), (u1, 2.4, z1 + 0.022), M["slit"])
        mb.box((u0 - 0.04, 2.12, z1), (u1 + 0.04, 2.16, z1 + 0.05), M["concrete_dark"])
    P.glow(mb, (x0 + 1.8, 2.3, z1 + 0.5), COOL, 0.5, 3.0)
    mb.tube([(x0 + 1.8, 0.0, z1 + 0.05), (x0 + 1.8, 0.62, z1 + 0.05), (x0 + 1.8, 0.64, z1 + 0.14), (x0 + 1.8, 0.58, z1 + 0.15)], 0.014, M["steel"], seg=5)
    mb.box((x0 + 1.5, 0, z1 + 0.02), (x0 + 2.1, 0.06, z1 + 0.5), M["concrete_dark"], bevel=0.012)
    mb.lathe([(0.0, 0.06), (0.11, 0.06), (0.145, 0.33), (0.15, 0.33), (0.135, 0.32), (0.105, 0.072), (0.0, 0.072)], M["p_blue"], seg=10, origin=(x0 + 1.75, 0, z1 + 0.3))
    mb.tube([(x0 + 2.75, 0.03, z1 + 0.32), (x0 + 2.72, 1.38, z1 + 0.04)], 0.013, M["p_cream"], seg=5)
    mb.box((x0 + 2.62, 0.0, z1 + 0.27), (x0 + 2.88, 0.07, z1 + 0.37), M["p_green"], bevel=0.01)
    # A rain pipe down the back corner and a vent on the roof.
    mb.tube([(x1 + 0.2, h + 0.02, z1 + 0.22), (x1 + 0.06, h - 0.2, z1 + 0.06), (x1 + 0.06, 0.1, z1 + 0.06)], 0.035, M["dark"], seg=6)
    mb.tube([(x0 + 0.8, h + 0.14, z1 - 0.6), (x0 + 0.8, h + 0.7, z1 - 0.6)], 0.05, M["dark"], seg=6)
    mb.lathe([(0.11, h + 0.7), (0.0, h + 0.78)], M["dark"], seg=6, origin=(x0 + 0.8, 0, z1 - 0.6))
    solid("toilet", x0, x1, z0, z1, h)
    a0, a1, c0, c1 = SCREEN
    for (a, b, toward) in (((a0, c0), (a1, c0), (0, 0, -1)), ((a1, c1), (a0, c1), (0, 0, 1))):
        patch(mb, (a[0], 0, a[1]), (b[0], 0, b[1]), (b[0], 1.9, b[1]), (a[0], 1.9, a[1]), M["concrete"], cell=0.5, toward=toward)
    for a in (a0, a1):
        flat(mb, [(a, 0, c0), (a, 0, c1), (a, 1.9, c1), (a, 1.9, c0)], M["concrete"], (-1 if a == a0 else 1, 0, 0))
    mb.box((a0 - 0.03, 1.9, c0 - 0.03), (a1 + 0.03, 1.96, c1 + 0.03), M["concrete_dark"], bevel=0.01)
    solid("toilet_screen", a0, a1, c0, c1, 1.96)


# ---------------------------------------------------------------- the town round the park

def lot(side, a0, a1, front):
    """The frame of a facade that looks at the park from 'side' of it (n, e, w, s), between a0 and a1
    along that side with its face at 'front': (origin, facing, length). +U runs to the viewer's right."""
    if side == "n":
        return (a1, 0, front), (0, 0, -1), a1 - a0
    if side == "e":
        return (front, 0, a0), (-1, 0, 0), a1 - a0
    if side == "w":
        return (front, 0, a1), (1, 0, 0), a1 - a0
    return (a0, 0, front), (0, 0, 1), a1 - a0


def window(mb, rnd, u, y, w, h, lit, sash="sash", box=True, cells=(3, 3, 4, 5, 0, 2, 7)):
    """A sliding sash in its frame, a storm-shutter box beside it; lit or dark."""
    mb.box((u - w / 2 - 0.05, y - 0.05, 0.0), (u + w / 2 + 0.05, y + h + 0.05, 0.05), M[sash], skip="z")
    pane(mb, u - w / 2, u + w / 2, y, y + h, 0.052, rnd.choice(cells) if rnd.random() < lit else 6)
    mb.box((u - w / 2 - 0.1, y - 0.1, 0.0), (u + w / 2 + 0.1, y - 0.05, 0.1), M[sash], skip="z")
    if box:
        s = rnd.choice((-1, 1))
        mb.box((u + s * (w / 2 + 0.07), y - 0.05, 0.0), (u + s * (w / 2 + 0.52), y + h + 0.05, 0.11), M["tin"], skip="z")


def aerial(mb, u, y, w, rnd):
    """A television aerial on the ridge."""
    h = rnd.uniform(1.5, 2.3)
    mb.tube([(u, y, w), (u, y + h, w)], 0.02, M["t_iron"], seg=3, caps=False)
    a = rnd.uniform(0, 3.14)
    dx, dz = math.cos(a), math.sin(a)
    mb.tube([(u - dx * 0.55, y + h - 0.12, w - dz * 0.55), (u + dx * 0.55, y + h - 0.12, w + dz * 0.55)], 0.012, M["t_iron"], seg=3, caps=False)
    for k in range(5):
        t = -0.5 + k * 0.25
        half = 0.3 - abs(t) * 0.2
        mb.tube([(u + dx * t - dz * half, y + h - 0.12, w + dz * t + dx * half), (u + dx * t + dz * half, y + h - 0.12, w + dz * t - dx * half)], 0.008, M["t_iron"], seg=3, caps=False)


def house(mb, signs, side, a0, a1, front, depth, floors=2, wall="w_cream", roof="roof_a", seed=0, lit=0.3, gable=False,
          balcony=False, base=0.0, plain=False, board=None, sash="sash"):
    """A house of the town, built as far as the park can see it: the wall that faces the park, the two
    beside it and the roof. 'plain' is a house too far off for more than a few panes; 'base' lifts it
    up the hill behind."""
    rnd = random.Random(seed)
    origin, facing, L = lot(side, a0, a1, front)
    mb.push(frame((origin[0], base, origin[2]), facing))
    fh = 2.7
    H = fh * floors + rnd.uniform(-0.1, 0.25)
    D = depth
    cell = 2.6 if plain else 1.8
    foot_y = -0.6 - base
    patch(mb, (0, foot_y, 0), (L, foot_y, 0), (L, H, 0), (0, H, 0), M[wall], cell=cell, toward=(0, 0, 1))
    patch(mb, (0, foot_y, 0), (0, foot_y, -D), (0, H, -D), (0, H, 0), M[wall], cell=cell + 0.6, toward=(-1, 0, 0))
    patch(mb, (L, foot_y, 0), (L, foot_y, -D), (L, H, -D), (L, H, 0), M[wall], cell=cell + 0.6, toward=(1, 0, 0))
    ov, s = 0.5, 0.35
    if gable:
        run = L / 2 + ov
        rise = run * 0.46
        top = H + rise
        patch(mb, (-ov, H - 0.1, s), (-ov, H - 0.1, -D - s), (L / 2, top, -D - s), (L / 2, top, s), M[roof], cell=2.0, toward=(-1, 1, 0))
        patch(mb, (L + ov, H - 0.1, s), (L + ov, H - 0.1, -D - s), (L / 2, top, -D - s), (L / 2, top, s), M[roof], cell=2.0, toward=(1, 1, 0))
        peak = H + rise * (L / 2) / run
        flat(mb, [(0, H, 0), (L, H, 0), (L / 2, peak, 0)], M[wall], (0, 0, 1))
        for (ua, ub) in ((-ov, L / 2), (L + ov, L / 2)):
            flat(mb, [(ua, H - 0.1, s), (ub, top, s), (ub, top - 0.16, s), (ua, H - 0.26, s)], M["sash_dark"], (0, 0, 1))
        ridge = ((L / 2, top, s), (L / 2, top, -D - s))
        if not plain:
            mb.box((L / 2 - 0.3, peak - 1.0, 0.0), (L / 2 + 0.3, peak - 0.55, 0.04), M["sash_dark"], skip="z")
    else:
        run = D / 2 + ov
        rise = run * 0.46
        top = H + rise
        patch(mb, (-s, H - 0.1, ov), (L + s, H - 0.1, ov), (L + s, top, -D / 2), (-s, top, -D / 2), M[roof], cell=2.0, toward=(0, 1, 1))
        patch(mb, (-s, H - 0.1, -D - ov), (L + s, H - 0.1, -D - ov), (L + s, top, -D / 2), (-s, top, -D / 2), M[roof], cell=2.4, toward=(0, 1, -1))
        peak = H + rise * (D / 2) / run
        flat(mb, [(0, H, 0), (0, H, -D), (0, peak, -D / 2)], M[wall], (-1, 0, 0))
        flat(mb, [(L, H, 0), (L, H, -D), (L, peak, -D / 2)], M[wall], (1, 0, 0))
        mb.box((-s, H - 0.24, ov - 0.05), (L + s, H - 0.08, ov), M["sash_dark"])
        flat(mb, [(-s, H - 0.11, 0), (L + s, H - 0.11, 0), (L + s, H - 0.11, ov), (-s, H - 0.11, ov)], M["sash_dark"], (0, -1, 0))
        ridge = ((-s, top, -D / 2), (L + s, top, -D / 2))
    (ra, rb) = ridge
    mb.tube([(ra[0], ra[1] + 0.04, ra[2]), (rb[0], rb[1] + 0.04, rb[2])], 0.09, M[roof], seg=4, caps=True)
    if plain:
        for i in range(max(1, int(L / 2.6))):
            for f in range(floors):
                if rnd.random() < lit:
                    u = (i + 0.5) * L / max(1, int(L / 2.6))
                    mb.box((u - 0.5, f * fh + 0.95, 0.0), (u + 0.5, f * fh + 1.95, 0.03), M["sash_dark"], skip="z")
                    pane(mb, u - 0.45, u + 0.45, f * fh + 1.0, f * fh + 1.9, 0.032, rnd.choice((3, 3, 0, 5)), glow=False)
        mb.pop()
        return
    # Windows of the face the park sees, and one or two round each side.
    n = max(1, int((L - 0.8) / 2.5))
    for f in range(floors):
        y = f * fh + 0.95
        for i in range(n):
            u = 0.4 + (i + 0.5) * (L - 0.8) / n
            if balcony and f == floors - 1:
                mb.box((u - 0.95, y - 0.95, 0.0), (u + 0.95, y + 1.1, 0.05), M[sash], skip="z")
                pane(mb, u - 0.9, u + 0.9, y - 0.9, y + 1.05, 0.052, rnd.choice((3, 4, 3, 7)) if rnd.random() < lit else 6)
            else:
                window(mb, rnd, u, y, rnd.choice((1.5, 1.7, 1.7)), 1.15, lit if f else lit * 0.7, sash, box=f > 0 or rnd.random() < 0.4)
    for (u, w_, d_) in ((0, -1, (-1, 0, 0)), (L, 1, (1, 0, 0))):
        mb.push(frame((u, 0, -D * 0.5), d_))
        for f in range(floors):
            if rnd.random() < 0.75:
                window(mb, rnd, rnd.uniform(-0.6, 0.6), f * fh + 1.1, 1.1, 0.95, lit * 0.8, sash, box=False, cells=(5, 5, 3, 0))
        mb.pop()
    if balcony:
        yb = (floors - 1) * fh
        mb.box((0.25, yb - 0.12, 0.0), (L - 0.25, yb, 0.95), M["w_white"], skip="z")
        mb.box((0.25, yb, 0.9), (L - 0.25, yb + 1.0, 0.95), M[rnd.choice(("tin", "w_white", "w_green"))])
        for u in (0.25, L - 0.3):
            mb.box((u, yb, 0.0), (u + 0.05, yb + 1.0, 0.95), M["tin"], skip="z")
        mb.tube([(0.5, yb + 1.95, 0.7), (L - 0.5, yb + 1.95, 0.7)], 0.015, M["tin"], seg=3, caps=False)
        for u in (0.5, L - 0.5):
            mb.tube([(u, yb + 2.3, 0.0), (u, yb + 1.95, 0.7)], 0.012, M["t_iron"], seg=3, caps=False)
        u = 0.9
        while u < L - 1.4 and rnd.random() < 0.7:
            wd = rnd.uniform(0.35, 0.8)
            mb.box((u, yb + 1.95 - rnd.uniform(0.5, 0.85), 0.69), (u + wd, yb + 1.95, 0.71), M[rnd.choice(("cloth_w", "cloth_w", "cloth_p", "cloth_b"))])
            u += wd + rnd.uniform(0.15, 0.7)
    # What hangs on a wall: an air conditioner's box, a rain pipe, the meter.
    if rnd.random() < 0.8:
        u = rnd.uniform(0.6, L - 1.4)
        y = fh + 0.05 if not balcony else fh + 0.12
        mb.box((u, y, 0.0), (u + 0.75, y + 0.55, 0.3), M["w_white"], bevel=0.02, skip="z")
        mb.tube([(u + 0.7, y + 0.3, 0.1), (u + 0.86, y + 0.3, 0.04), (u + 0.86, y + 1.7, 0.04)], 0.025, M["w_white"], seg=4, caps=False)
    mb.tube([(L - 0.12, H - 0.2, ov), (L - 0.12, H - 0.5, 0.07), (L - 0.12, 0.2, 0.07)], 0.04, M["t_iron"], seg=4, caps=False)
    if rnd.random() < 0.7:
        t = rnd.uniform(0.2, 0.8)
        aerial(mb, ra[0] + (rb[0] - ra[0]) * t, ra[1] + 0.1, ra[2] + (rb[2] - ra[2]) * t, rnd)
    if board:
        # A shop's board over its shutter, a lamp on a swan neck above it.
        body, ink = board
        y0 = fh - 0.35
        mb.box((L / 2 - 1.5, y0, 0.0), (L / 2 + 1.5, y0 + 0.8, 0.1), M["w_white"], bevel=0.01, skip="z")
        signs.push(mb.m)
        text(signs, body, M[ink], (L / 2, y0 + 0.4, 0.105), 0.5, font="jp", maxw=2.5)
        signs.pop()
        mb.tube([(L / 2, y0 + 0.8, 0.02), (L / 2, y0 + 1.2, 0.1), (L / 2, y0 + 1.3, 0.5), (L / 2, y0 + 1.22, 0.62)], 0.018, M["t_iron"], seg=4, caps=False)
        mb.lathe([(0.2, y0 + 1.1), (0.06, y0 + 1.24), (0.0, y0 + 1.25)], M["t_iron"], seg=8, origin=(L / 2, 0, 0.62))
        at = P.world(mb, (L / 2, y0 + 1.07, 0.62))
        LENSES.append((at, 0.05))
        P.glow(mb, (L / 2, y0 + 0.9, 0.7), P.WARM, 2.2, 5.5)
    mb.pop()


def flats(mb, signs, a0, a1, front, depth, floors=4, seed=5):
    """The block of flats east of the park: a balcony to every flat, some lit behind their curtains,
    bedding left out on a rail, a stair tower with a light on every landing and a tank on the roof."""
    rnd = random.Random(seed)
    origin, facing, L = lot("e", a0, a1, front)
    mb.push(frame(origin, facing))
    fh, D = 2.75, depth
    H = fh * floors
    patch(mb, (0, -0.6, 0), (L, -0.6, 0), (L, H + 0.5, 0), (0, H + 0.5, 0), M["w_flats"], cell=1.7, toward=(0, 0, 1))
    patch(mb, (0, -0.6, 0), (0, -0.6, -D), (0, H + 0.5, -D), (0, H + 0.5, 0), M["w_flats"], cell=2.2, toward=(-1, 0, 0))
    patch(mb, (L, -0.6, 0), (L, -0.6, -D), (L, H + 0.5, -D), (L, H + 0.5, 0), M["w_flats"], cell=2.2, toward=(1, 0, 0))
    patch(mb, (0, H + 0.2, 0), (L, H + 0.2, 0), (L, H + 0.2, -D), (0, H + 0.2, -D), M["roof_a"], cell=3.0, toward=(0, 1, 0))
    mb.box((-0.08, H + 0.5, -0.1), (L + 0.08, H + 0.6, 0.08), M["w_grey"])
    units = max(2, round(L / 3.4))
    uw = L / units
    for f in range(floors):
        yb = f * fh
        mb.box((0.0, yb - 0.14, 0.0), (L, yb, 1.05), M["w_grey"], skip="z")
        mb.box((0.0, yb, 0.98), (L, yb + 1.05, 1.05), M["w_white" if f % 2 else "w_flats"])
        for k in range(units + 1):
            u = min(L - 0.05, max(0.05, k * uw))
            mb.box((u - 0.05, yb, 0.0), (u + 0.05, yb + fh - 0.14, 1.05), M["w_grey"], skip="z")
        for k in range(units):
            u = (k + 0.5) * uw
            on = rnd.random() < 0.36
            pane(mb, u - 1.0, u + 1.0, yb + 0.06, yb + 2.05, 0.02, rnd.choice((3, 3, 4, 7, 3)) if on else 6)
            if rnd.random() < 0.3:
                wd = rnd.uniform(0.7, 1.1)
                du = rnd.uniform(-0.4, 0.2)
                mb.box((u + du, yb + 0.55, 0.95), (u + du + wd, yb + 1.09, 1.09), M[rnd.choice(("cloth_w", "cloth_p", "cloth_b"))], bevel=0.02)
            if rnd.random() < 0.5:
                mb.box((u + uw * 0.26, yb + 0.02, 0.5), (u + uw * 0.26 + 0.6, yb + 0.55, 0.85), M["w_white"], bevel=0.02)
    # The stair tower at the south end, proud of the face, and what stands on the roof.
    t0, t1 = -2.5, 0.0
    patch(mb, (t0, -0.6, 0.6), (t1, -0.6, 0.6), (t1, H + 1.6, 0.6), (t0, H + 1.6, 0.6), M["w_flats"], cell=1.7, toward=(0, 0, 1))
    patch(mb, (t0, -0.6, 0.6), (t0, -0.6, -D * 0.6), (t0, H + 1.6, -D * 0.6), (t0, H + 1.6, 0.6), M["w_flats"], cell=2.2, toward=(-1, 0, 0))
    patch(mb, (t1, H + 0.2, 0.6), (t1, H + 0.2, -D * 0.6), (t1, H + 1.6, -D * 0.6), (t1, H + 1.6, 0.6), M["w_flats"], cell=2.2, toward=(1, 0, 0))
    patch(mb, (t0, H + 1.6, 0.6), (t1, H + 1.6, 0.6), (t1, H + 1.6, -D * 0.6), (t0, H + 1.6, -D * 0.6), M["roof_a"], cell=2.0, toward=(0, 1, 0))
    for f in range(floors):
        y = f * fh + 1.5
        mb.box((t0 + 0.75, y - 0.05, 0.6), (t1 - 0.75, y + 1.25, 0.64), M["sash"], skip="z")
        pane(mb, t0 + 0.8, t1 - 0.8, y, y + 1.2, 0.645, 5)
    signs.push(mb.m)
    text(signs, "3", M["ink"], ((t0 + t1) / 2, H + 0.75, 0.61), 1.0, font="bold")
    signs.pop()
    tank = (L * 0.62, H + 0.2, -D * 0.45)
    for (du, dw) in ((-0.6, -0.6), (0.6, -0.6), (-0.6, 0.6), (0.6, 0.6)):
        mb.tube([(tank[0] + du, tank[1], tank[2] + dw), (tank[0] + du, tank[1] + 1.1, tank[2] + dw)], 0.05, M["t_iron"], seg=4, caps=False)
    mb.lathe([(0.0, 1.1), (0.95, 1.1), (0.95, 2.7), (0.7, 2.95), (0.0, 3.0)], M["w_white"], seg=10, origin=tank)
    aerial(mb, L * 0.25, H + 0.2, -D * 0.5, rnd)
    mb.pop()


def conifer(mb, x, z, h, seed):
    """A garden tree kept clipped in tiers, dark against a wall."""
    rnd = random.Random(seed)
    mb.tube([(x, 0, z), (x + rnd.uniform(-0.1, 0.1), h * 0.9, z + rnd.uniform(-0.1, 0.1))], [0.11, 0.04], M["w_wood"], seg=4, caps=False)
    y = h * 0.34
    r = h * 0.2
    while y < h:
        dx, dz = rnd.uniform(-0.25, 0.25), rnd.uniform(-0.25, 0.25)
        prof = [(0.0, y - r * 0.2), (r, y), (r * 0.8, y + r * 0.42), (0.0, y + r * 0.62)]
        mb.lathe([(pr * rnd.uniform(0.9, 1.1), py) for pr, py in prof], M["shrub" if rnd.random() < 0.5 else "hedge"], seg=7, origin=(x + dx, 0, z + dz))
        y += r * 0.72
        r *= 0.8


def pole(mb, lamps, x, z, h=8.6, arm=None, can=False, along=(1, 0)):
    """A concrete utility pole, its cross arms along 'along' (dx, dz); 'arm' (dx, dz) hangs a street lamp that way."""
    mb.tube([(x, -0.2, z), (x, h * 0.5, z), (x, h, z)], [0.15, 0.125, 0.1], M["blockwall"], seg=7, caps=True)
    for (y, half) in ((h - 0.45, 0.85), (h - 1.3, 0.5)):
        mb.box((x - along[0] * half - 0.04, y, z - along[1] * half - 0.04), (x + along[0] * half + 0.04, y + 0.09, z + along[1] * half + 0.04), M["t_iron"])
    for d in (-0.7, 0.0, 0.7):
        mb.lathe([(0.03, 0.0), (0.06, 0.04), (0.03, 0.14)], M["w_white"], seg=5, origin=(x + along[0] * d, h - 0.36, z + along[1] * d))
    if can:
        mb.lathe([(0.0, 0.0), (0.22, 0.03), (0.23, 0.62), (0.0, 0.72)], M["tin"], seg=8, origin=(x + along[1] * 0.3, h - 2.5, z + along[0] * 0.3))
    if arm:
        dx, dz = arm
        y = 5.4
        mb.tube([(x, y - 0.5, z), (x + dx * 0.3, y - 0.1, z + dz * 0.3), (x + dx * 0.9, y + 0.06, z + dz * 0.9), (x + dx * 1.3, y, z + dz * 1.3)], 0.03, M["t_iron"], seg=5, caps=False)
        o = (x + dx * 1.3, y, z + dz * 1.3)
        mb.lathe([(0.27, -0.06), (0.25, -0.02), (0.1, 0.05), (0.0, 0.06)], M["t_iron"], seg=10, origin=o)
        lamps.lathe([(0.0, -0.12), (0.12, -0.105), (0.22, -0.06), (0.27, -0.06)], M["lamp"], seg=10, origin=o)
        P.GLOWS.append(((o[0], o[1] - 0.3, o[2]), (1.0, 0.8, 0.56), 5.0, 12.0))
    return [(x + along[0] * d, h - 0.2, z + along[1] * d) for d in (-0.7, 0.0, 0.7)], (x, h - 1.25, z)


def wire(mb, a, b, sag, r=0.012, n=7):
    a, b = Vector(a), Vector(b)
    pts = []
    for i in range(n + 1):
        t = i / n
        q = a.lerp(b, t)
        q.y -= sag * 4 * t * (1 - t)
        pts.append(q)
    mb.tube(pts, r, M["t_iron"], seg=3, caps=False)


LENSES = []     # the bulbs of the town's own lamps, (where, radius): drawn with the park's lamps


def build_town(coll, lamps, signs):
    """Everything past the hedge. Nearest, the houses whose yards and lane the park lies between, built
    to be seen by lamplight; behind them a few roofs up the hill, a bathhouse chimney, and the poles
    that carry the wires round. The two houses on the lane's own side are the alley's."""
    mb = MB("park_town")
    x0, x1, z0, z1 = PARK["minX"], PARK["maxX"], PARK["minZ"], PARK["maxZ"]
    # West: the neighbours back on to the park across their yards, a block wall at the hedge's back.
    wall_x = x0 - 0.35
    wf = x0 - 1.9
    house(mb, signs, "w", 27.2, 33.6, x0 - 3.6, 6.0, 2, "w_grey", "roof_a", 101, lit=0.3)
    house(mb, signs, "w", 35.6, 42.4, wf, 6.2, 2, "w_cream", "roof_b", 102, lit=0.34, balcony=True)
    house(mb, signs, "w", 43.6, 50.4, wf - 0.5, 6.0, 2, "w_wood", "roof_a", 103, lit=0.45, sash="sash_dark")
    house(mb, signs, "w", 51.6, 57.8, wf, 6.4, 1, "w_rose", "roof_c", 104, lit=0.5, gable=True)
    house(mb, signs, "w", 59.0, 65.8, wf - 0.3, 6.0, 2, "w_white", "roof_a", 105, lit=0.3, balcony=True)
    for (z, h, seed) in ((50.9, 4.6, 1), (58.3, 5.4, 2), (42.9, 3.8, 3)):
        conifer(mb, x0 - 1.15, z, h, seed)
    # North: across the lane. A rice and tobacco shop with its shutter down, a two-floor block of rooms.
    nf = z1 + STREET + 1.2
    house(mb, signs, "n", x0 - 8.2, x0 - 1.0, nf, 6.0, 2, "w_cream", "roof_c", 111, lit=0.3, gable=True)
    house(mb, signs, "n", x0 + 0.4, x0 + 7.4, nf + 0.4, 6.4, 2, "w_wood", "roof_a", 112, lit=0.4, sash="sash_dark", balcony=True)
    house(mb, signs, "n", 2.0, 8.6, nf - 0.9, 6.0, 2, "w_white", "roof_b", 113, lit=0.5, board=("たばこ ・ 塩", "red_ink"))
    house(mb, signs, "n", 9.8, 15.6, nf + 0.3, 6.2, 2, "w_rose", "roof_a", 114, lit=0.3)
    house(mb, signs, "n", 16.8, 26.4, nf, 6.6, 2, "w_grey", "roof_c", 115, lit=0.42, balcony=True)
    house(mb, signs, "n", 27.8, 34.0, nf + 0.5, 6.0, 2, "w_cream", "roof_b", 116, lit=0.3, gable=True)
    for (x, h, seed) in ((0.9, 4.2, 4), (16.2, 5.0, 5)):
        conifer(mb, x, nf - 0.5, h, seed)
    # East: across the lane, two houses and the flats between them.
    ef = x1 + STREET + 1.2
    house(mb, signs, "e", 34.4, 41.0, ef, 6.2, 2, "w_cream", "roof_b", 122, lit=0.4, balcony=True)
    house(mb, signs, "e", 42.2, 46.4, ef + 0.4, 6.0, 2, "w_wood", "roof_a", 123, lit=0.5, gable=True, sash="sash_dark")
    flats(mb, signs, 50.2, 60.6, ef + 0.4, 7.5)
    house(mb, signs, "e", 62.0, 68.4, ef, 6.0, 2, "w_rose", "roof_c", 124, lit=0.3)
    conifer(mb, ef - 0.6, 46.9, 4.4, 6)
    # South-east, beside the house the passage runs along.
    house(mb, signs, "s", 16.6, 23.4, z0 - 0.9, 6.0, 2, "w_white", "roof_a", 131, lit=0.4, balcony=True)
    house(mb, signs, "s", 24.6, 31.0, z0 - 1.6, 6.0, 2, "w_grey", "roof_b", 132, lit=0.3)
    # Block walls along the far side of the lane and at the yards' ends.
    for (a, b, toward) in (((x0 - 8.2, nf - 1.1), (ef - 1.1, nf - 1.1), (0, 0, -1)), ((ef - 1.1, z0 - 1.0), (ef - 1.1, nf - 1.1), (-1, 0, 0)),
                           ((wall_x, z0 - 1.5), (wall_x, z1 + 0.2), (1, 0, 0)), ((x0 - 8.2, z1 + 0.2), (wall_x, z1 + 0.2), (0, 0, 1))):
        h = 1.55
        patch(mb, (a[0], -0.05, a[1]), (b[0], -0.05, b[1]), (b[0], h, b[1]), (a[0], h, a[1]), M["blockwall"], cell=1.8, toward=toward)
        tv = Vector(toward) * 0.07
        lo = (min(a[0], b[0]) - abs(tv.x) * 2 - 0.02, h, min(a[1], b[1]) - abs(tv.z) * 2 - 0.02)
        hi = (max(a[0], b[0]) + abs(tv.x) * 0.3 + 0.02, h + 0.07, max(a[1], b[1]) + abs(tv.z) * 0.3 + 0.02)
        mb.box(lo, hi, M["w_grey"])
    # Up the hill behind: roofs and a few lit panes, far enough to be half lost in the rain.
    rnd = random.Random(140)
    for (side, a0, a1, front, base) in (("n", -16.0, -9.2, 81.0, 3.2), ("n", -6.0, 1.5, 83.5, 4.6), ("n", 4.0, 11.5, 80.5, 3.8), ("n", 14.0, 22.0, 84.0, 5.4),
                                        ("n", 24.5, 31.5, 81.5, 4.2), ("e", 30.0, 37.0, 39.0, 3.0), ("e", 39.5, 47.5, 41.5, 4.4), ("e", 50.0, 58.0, 43.0, 5.6),
                                        ("e", 60.5, 68.0, 40.0, 3.6), ("e", 70.0, 78.0, 42.5, 5.0), ("w", 34.0, 42.0, -17.5, 2.6), ("w", 44.5, 52.0, -18.5, 3.6),
                                        ("w", 54.5, 62.5, -17.0, 2.8), ("w", 65.0, 73.0, -18.0, 3.4), ("w", 39.0, 48.0, -27.0, 6.0), ("w", 52.0, 61.0, -27.5, 6.6),
                                        ("n", 33.5, 41.0, 78.0, 3.0), ("n", -2.0, 7.0, 93.0, 8.0), ("n", 12.0, 21.0, 94.0, 8.6), ("e", 44.0, 53.0, 52.0, 8.0)):
        house(mb, signs, side, a0, a1, front, 6.5, rnd.choice((2, 2, 3)), rnd.choice(("far", "far_b", "far_c")), "far_roof", rnd.randrange(999), lit=0.22, gable=rnd.random() < 0.4, base=base, plain=True)
    # The bathhouse chimney.
    cx, cz = 30.5, 77.5
    mb.tube([(cx, 0, cz), (cx, 6, cz), (cx, 12, cz), (cx, 17.5, cz)], [0.62, 0.54, 0.46, 0.4], M["w_grey"], seg=8, caps=True)
    for y in (16.9, 17.3):
        mb.lathe([(0.44, y), (0.47, y + 0.05), (0.44, y + 0.1)], M["t_rust"], seg=8, origin=(cx, 0, cz))
    # Poles along the lane, their wires, and a lamp on two of them.
    px, pz = x1 + 0.5, z1 + 0.5
    tops = [pole(mb, lamps, x0 + 1.1, pz, can=True), pole(mb, lamps, 9.6, pz, arm=(0, 1)), pole(mb, lamps, px, pz, h=9.0, can=True, along=(0.7, 0.7)),
            pole(mb, lamps, px, 51.4, arm=(1, 0), along=(0, 1)), pole(mb, lamps, px, 36.6, can=True, along=(0, 1)), pole(mb, lamps, x0 - 5.5, pz + 0.4)]
    order = (5, 0, 1, 2, 3, 4)
    for i, j in zip(order[:-1], order[1:]):
        (ta, la), (tb, lb) = tops[i], tops[j]
        for k in range(3):
            wire(mb, ta[k], tb[k], 0.5)
        for drop in (0.0, 0.4):
            wire(mb, (la[0], la[1] - drop, la[2]), (lb[0], lb[1] - drop, lb[2]), 0.75, r=0.017)
    for (i, to) in ((0, (x0 - 2.4, 5.6, nf + 0.6)), (1, (5.3, 5.3, nf - 0.9)), (1, (12.4, 5.6, nf + 0.3)), (2, (21.0, 5.6, nf)), (3, (ef + 0.4, 5.5, 44.3)), (3, (ef + 0.4, 10.6, 53.0)), (4, (ef, 5.6, 37.6)), (0, (wf, 5.2, 62.0)), (5, (wf, 5.4, 70.5))):
        wire(mb, tops[i][1], to, 0.3, r=0.009, n=5)
    for (at, r) in LENSES:
        lamps.lathe([(0.0, 0.0), (r, r * 0.6), (r, r * 1.8), (0.0, r * 2.6)], M["lamp"], seg=6, origin=at)
    mb.build(coll, town_colour)


# ---------------------------------------------------------------- the contract

def spot(x, z):
    return [round(x, 2), 0, round(z, 2)]


def behind(box, by):
    """The point 'by' metres past a collider's far side, on the line from the middle of the field through its middle."""
    fx, fz = (FIELD["minX"] + FIELD["maxX"]) / 2, (FIELD["minZ"] + FIELD["maxZ"]) / 2
    cx, cz = (box["minX"] + box["maxX"]) / 2, (box["minZ"] + box["maxZ"]) / 2
    dx, dz = cx - fx, cz - fz
    length = math.hypot(dx, dz)
    dx, dz = dx / length, dz / length
    # How far along that line the box's own far face is.
    reach = min((box["maxX"] - box["minX"]) / 2 / max(abs(dx), 1e-6), (box["maxZ"] - box["minZ"]) / 2 / max(abs(dz), 1e-6))
    return spot(cx + dx * (reach + by), cz + dz * (reach + by))


def park_contract():
    tx0, tx1, tz0, tz1 = TOILET
    vx = (VENDING[0][0] + VENDING[1][0]) / 2
    mx, mz = MOUND
    fx, fz = (FIELD["minX"] + FIELD["maxX"]) / 2, (FIELD["minZ"] + FIELD["maxZ"]) / 2
    return {
        "note": "The neighbourhood park of park.glb, in world coordinates (metres). tools/blender/park/build.py writes this section, the park's entry of world.districts and nodes.park from the numbers it builds with, and tools/blender/park/verify.py checks them against the exported models. The ground is flat at the alley's height. 'rect' is the outer face of the hedge that closes it on all four sides; a low fence runs along the hedge's inner face, 0.8 m in, which is where the district's 'walk' ends. The way in is the gap in the south hedge between x 'gate.minX' and 'gate.maxX', where the alley's passage ends, with one car stop in its middle. 'field' is the packed earth kept clear for playground games: no collider reaches into it and nothing hangs over it below 2.5 m. 'kankeri' is what 깡통차기 is played on (shared/kankeri.js), drawn in chalk on the field: 'circle', its middle and radius, where the can stands, 'pen', where the caught wait, and 'ground', the district's 'walk', which no player leaves while a game runs. 'daruma' is what だるまさんが転んだ is played on (shared/daruma.js): 'post', the north lamp, and 'stand', where the 술래 stands at it, 'line', the chalk start line across the field at 'z' from 'minX' to 'maxX', which the runners start behind (on the side away from the post), 'box', the chalk box beside the post where the caught wait, and 'ground', the same walk. 'keidoro' is what ケイドロ is played on (shared/keidoro.js), with nothing drawn for it: 'jail' is the pen of 깡통차기, 'gate', the middle of the jail's north side, is where a game is opened, and 'ground' is the district's 'walk', which no player leaves while a game runs. 'beigoma' is what ベーゴマ is played on (shared/beigoma.js), a chalk ring west of the can: 'dohyo', its middle and radius, 'stand', where a game is opened, west of the dohyo, and 'ground', the same walk. 'boxes' are the walk colliders, each an upright box from 'minY' to 'maxY': a top at or under 0.53 m (the benches' seats, the mound's first step, the row of tyres) can be stood on, anything taller is a wall. 'large' names the things a guest can walk all the way round, by their colliders. Every spot of 'spots' and 'hides' clears every collider by the avatar radius (0.27 m) and can be walked to from the spawn; a guest standing at a spot of 'hides' is out of sight from the middle of the field. The vending machines are models: nothing is bought from them. The town past the hedge (the houses, the flats, the poles) is drawn only: nobody walks there.".replace("'", chr(96)),
        "name": NAME,
        "rect": PARK,
        "gate": {"minX": GATE[0], "maxX": GATE[1], "z": PARK["minZ"]},
        "field": FIELD,
        "kankeri": {"circle": CIRCLE, "pen": PEN, "ground": WALK},
        "beigoma": BEIGOMA,
        "keidoro": KEIDORO,
        "daruma": DARUMA,
        "lights": ["light_park_" + name for name in LAMPS] + ["light_park_vending", "light_park_toilet"],
        "boxes": COLS,
        "large": {
            "swings": ["col_park_swings"],
            "slide": ["col_park_slide_ladder", "col_park_slide_chute", "col_park_slide_foot"],
            "jungleGym": ["col_park_jungle_gym"],
            "pipes": ["col_park_pipes"],
            "mound": ["col_park_mound_0"],
            "toilet": ["col_park_toilet"],
            "vending": ["col_park_vending_a", "col_park_vending_b"],
            "notice": ["col_park_notice"],
            "shrubsSouth": ["col_park_shrubs_south"],
            "shrubsWest": ["col_park_shrubs_west"],
            "shrubsNorth": ["col_park_shrubs_north"],
            "elephant": ["col_park_elephant"],
            "panda": ["col_park_panda"],
        },
        "spots": {
            "gate": spot(sum(GATE) / 2, PARK["minZ"] + 1.9),
            "field": spot(fx, fz),
            "swings": spot(SWINGS[0] + 1.9, SWINGS[1]),
            "slide": spot(SLIDE[0] + 3.0, SLIDE[1]),
            "sandbox": spot((SANDBOX[0] + SANDBOX[1]) / 2, (SANDBOX[2] + SANDBOX[3]) / 2),
            "jungleGym": spot(GYM[0], GYM[1] - 1.9),
            "pipes": spot(PIPES[0] - 1.7, PIPES[1]),
            "mound": spot(mx, mz - 2.1),
            "toilet": spot((SCREEN[0] + SCREEN[1]) / 2, (SCREEN[3] + tz0) / 2),
            "fountain": spot(FOUNTAIN[0], FOUNTAIN[1] + 0.7),
            "clock": spot(CLOCK[0] + 0.7, CLOCK[1]),
            "vending": spot(vx, VENDING[0][1] + 1.1),
            "notice": spot(NOTICE[0] + 0.9, NOTICE[1]),
            "pillar": spot(PILLAR[0], PILLAR[1] + 0.8),
            "bars": spot(BARS[0] + 0.8, BARS[2]),
            "panda": spot(PANDA[0] + 0.2, PANDA[1] - 1.1),
            "elephant": spot(ELEPHANT[0] - 1.4, ELEPHANT[1]),
            "tyres": spot(TYRES[0] + TYRES[3] * 2, TYRES[1] + 0.75),
        },
        "hides": {
            "behindToilet": spot((tx0 + tx1) / 2, tz1 + 0.8),
            "toiletScreen": spot((SCREEN[0] + SCREEN[1]) / 2, (SCREEN[3] + tz0) / 2),
            "behindPipes": spot(PIPES[0] + 1.75, PIPES[1]),
            "behindVending": spot(vx, (PARK["minZ"] + EDGE + VENDING[0][1] - 0.36) / 2),
            "behindMound": behind(COLS["col_park_mound_0"], 0.6),
            "behindShrubsSouth": behind(COLS["col_park_shrubs_south"], 0.55),
            "behindShrubsWest": behind(COLS["col_park_shrubs_west"], 0.55),
            "behindShrubsNorth": behind(COLS["col_park_shrubs_north"], 0.55),
        },
    }


def write_contract():
    with open(CONTRACT) as fh:
        doc = json.load(fh)
    doc["models"]["park"] = "/models/park.glb"
    doc["modelsLow"]["park"] = "/models/park_low.glb"
    district = {"name": "park", "model": "park", "bounds": BOUNDS, "walk": [WALK], "near": NEAR}
    doc["world"]["districts"] = [district if d["name"] == "park" else d for d in doc["world"]["districts"]]
    park = park_contract()
    doc["world"]["park"] = park
    doc["nodes"]["park"] = {
        "required": ["park_ground", "park_yard", "park_trees", "park_furniture", "park_town", "park_panda", "park_elephant"] + sorted(COLS) + park["lights"],
        "notes": {
            "meshes": "One mesh per part of the park and material: park_ground (earth with its lime lines and the chalk of 깡통차기 and だるまさんが転んだ, paving, sand, and the tar of the lane past the hedge), park_yard (hedge, fence, kerbs, shrubs, fallen leaves, lamps, every play thing), park_trees, park_furniture (benches, vending machines, name pillar, notice board, clock, fountain, the toilet block, and every piece of lettering), park_town (the houses, the flats, the walls, poles and wires past the hedge) and the two image-to-3D play things park_panda and park_elephant, with wood split by grain as in the alley. Nothing in the file is nested or animated.",
            "materials": "The alley's palette: M_wet_asphalt__tar_earth (wet packed earth, tinted earth, sand, lime and chalk per vertex), M_wet_asphalt__paving, M_wet_asphalt__tar (the lane), M_concrete (the hedge, the shrubs and the whole town too, tinted), M_tile, M_wood_dark, M_metal_dark, M_paper_sign, M_plant (loose leaves) and the lamps, each colour a vertex-colour tint over one material, with the practical lights baked into vertex colour the same way. The only pictures are the alley's window atlas on M_emit_window and the textures of the panda and the elephant. The lettering (" + NAME + ", おしらせ, おやくそく, たばこ) is geometry.",
            "vertexAlpha": "COLOR_0 alpha is read by the page (src/materials/ground.js). On M_wet_asphalt* it is how high the earth lies, 1 level and 0 the bottom of a hollow: water stands where it is low. On M_concrete and M_tile anything under 1 says the surface is under the open sky: snow settles on what of it faces up.",
        },
        "prefixes": {
            "col_": "Same as alley: every box of world.park.boxes, each an axis-aligned upright box. They stand in the page's physics only while the district is in.",
            "light_": "Same as alley: the five park lamps (light_park_gate, _south, _west, _east, _north), the glow of the vending machines and the tube over the toilet doors. They join the light rig with the district and leave with it. The street lamps and lit windows of the town are in the bake only.",
            "drip_": "Same as alley, under the lamps' shades, the clock, the notice board's roof and the toilet's eaves.",
        },
    }
    body = json.dumps(doc, indent=2, ensure_ascii=False) + "\n"
    with open(CONTRACT, "w") as fh:
        fh.write(body)
    return doc


def fold_grain(coll):
    """Joins each part's wood running along z into its wood along x (festival/build.py): a draw call
    saved matters more on a phone than which way a bench's grain runs."""
    for z in [o for o in coll.objects if o.name.endswith("_grain_z")]:
        x = coll.objects.get(z.name[:-1] + "x")
        if x is None:
            continue
        with bpy.context.temp_override(active_object=x, object=x, selected_objects=[x, z], selected_editable_objects=[x, z]):
            bpy.ops.object.join()


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    coll = bpy.context.scene.collection
    tex.bake_all()
    make_materials()
    yard = build_ground(coll)
    build_edge(yard)
    build_trees(coll, yard)
    build_lamps(yard)
    furniture = build_furniture(coll)
    build_toilet(furniture)
    build_play(coll, yard, furniture)
    build_town(coll, yard, furniture)
    if "--count" in sys.argv:
        print("COUNT", len(yard.f), len(furniture.f), flush=True)
    yard.build(coll, worn)
    furniture.build(coll, worn)
    props = build_props(coll)
    BAKE.extend(kit.glb_lights(os.path.join(ROOT, "public", "models", "alley.glb")))
    BAKE.extend((pos, colour_, intensity, reach) for (_, pos, colour_, intensity, reach, _, _) in P.LIGHTS)
    BAKE.extend(P.GLOWS)
    made = kit.flush()
    light_props(props)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in made) + sum(sum(len(p.vertices) - 2 for p in me.polygons) for (me, _, _) in props)
    for obj in made:
        print("  %-28s %6d tris  %s" % (obj.name, sum(len(p.vertices) - 2 for p in obj.data.polygons), ", ".join(m.name for m in obj.data.materials)), flush=True)
    fold_grain(coll)
    for name, box in COLS.items():
        collider(coll, name[len("col_"):], (box["minX"], box["minY"], box["minZ"]), (box["maxX"], box["maxY"], box["maxZ"]))
    for (name, pos, colour_, intensity, reach, flicker, shadow) in P.LIGHTS:
        empty(coll, "light_" + name, pos, extras={"color": [float(c) for c in colour_], "intensity": float(intensity), "range": float(reach), "flicker": float(flicker), "shadow": int(shadow)})
    for i, pos in enumerate(sorted(P.DRIPS, key=lambda p: (-p[2], p[0]))):
        empty(coll, "drip_park_%02d" % i, pos, size=0.05)
    if tris > TRIANGLE_BUDGET:
        raise SystemExit("park: %d triangles, over the budget of %d" % (tris, TRIANGLE_BUDGET))
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format="GLB", export_image_format="WEBP", export_image_quality=84,
        export_extras=True, export_yup=True, export_apply=False,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
        export_cameras=False, export_lights=False, export_tangents=False,
    )
    doc = write_contract()
    kit.contract_names(OUT, list(doc["materials"]["names"].keys()))
    kit.drop_unused_uvs(OUT)
    out = kit.pack_glb(OUT)
    print("PARK %s  %.2f MB  %d tris  %d meshes  %d primitives  %d materials  %d textures  %d colliders  %d lights  %d drips  %d joints" % (
        OUT, os.path.getsize(OUT) / 1e6, tris, len(out["meshes"]), sum(len(m["primitives"]) for m in out["meshes"]),
        len(out["materials"]), len(out.get("images", [])), len(COLS), len(P.LIGHTS), len(P.DRIPS), len(JOINTS)), flush=True)


main()
