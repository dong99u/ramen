"""Builds public/models/rally.glb: the stamp stand of the 고슈인 stamp rally (スタンプ台), one small
model that the page stands at every place of shared/rally.js.

Usage: npm run assets:rally   (this script, then gltfpack). tools/blender/rally/verify.py checks the
result, stands it at every place of the table against the alley, the cart, the festival and the park,
and renders it.

A low wooden desk with an ink pad, the stamp on its cord and a sheet with a trial seal on it, and at
its back, under a little roof, a signboard 「スタンプ」 that is a paper lamp (an andon), so that the
stand can be found and read in the dark. It is authored at the origin in three.js axes (metres, front on +Z) with the
alley's mesh kit, so it shares the alley's look: three flat materials tinted per vertex, the lettering
geometry, no picture. The district models have no triangles to spare, so the stand is its own file."""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "alley"))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix  # noqa: E402

import kit  # noqa: E402
from kit import MB, ROOT, Tint, collider, empty, material, text  # noqa: E402

OUT = os.path.join(ROOT, "public", "models", "rally.glb")
CONTRACT = os.path.join(ROOT, "shared", "contract.json")
TRIANGLE_BUDGET = 1_500

# The walk collider, as shared/rally.js RALLY.box says it (tools/check-assets.mjs holds the two together).
BOX = {"width": 0.56, "depth": 0.42, "height": 0.98}
TOP = 0.8            # the desk's top
SIGN = (1.1, 1.36)   # the signboard, bottom to top
ROOF = 1.56          # the ridge
LAMP = (0.0, 1.23, -0.12)   # the middle of the lit signboard, for the warmth it throws on the desk

M = {}


def linear(hex_colour):
    c = [int(hex_colour.lstrip("#")[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def make_materials():
    # The festival's palette (tools/blender/festival/build.py): untextured wood whose base colour is the brown, paint over one flat material, a white paper lamp.
    wood = material("M_wood_dark", linear("#8a6d55"), rough=0.75)
    paint = material("M_tile__flat", (1, 1, 1), rough=0.55)
    M.update(
        wood_mid=Tint(wood, (0.74, 0.68, 0.62), "mid"),
        wood_trim=Tint(wood, (0.3, 0.25, 0.22), "trim"),
        wood_pale=Tint(wood, (1.0, 0.95, 0.86), "pale"),
        white=Tint(paint, (0.86, 0.84, 0.78), "white"),
        ink=Tint(paint, (0.05, 0.045, 0.045), "ink"),
        red=Tint(paint, (0.66, 0.07, 0.05), "red"),
        tin=Tint(paint, (0.12, 0.13, 0.15), "tin"),
        cord=Tint(paint, (0.62, 0.5, 0.3), "cord"),
        copper=Tint(paint, (0.16, 0.27, 0.24), "copper"),
        lamp=material("M_paper_lantern__white", (0.92, 0.84, 0.68), rough=0.8, emit=(1.0, 0.78, 0.5), emit_strength=1.5),
    )


BASE_TINT = np.array([0.6, 0.63, 0.7])


def colour(p, n):
    """The alley's vertex light without a place: darker toward the ground, and warm round the stand's own lamp."""
    shade = (0.66 + 0.34 * np.clip(p[:, 1] / 1.4, 0, 1) ** 0.7)
    d = np.asarray(LAMP)[None, :] - p
    d2 = (d * d).sum(1)
    facing = np.clip((n * d).sum(1) / (np.sqrt(d2) + 1e-6) * 0.6 + 0.4, 0, 1)
    glow = 0.3 * facing / (0.08 + d2) * np.clip(1 - d2 / 1.2, 0, 1) ** 2
    warm = np.array([1.0, 0.72, 0.4])[None, :] * glow[:, None]
    return shade[:, None] * (BASE_TINT + (1 - BASE_TINT) * (1 - np.exp(-warm * 1.5)))


def slope(mb, eave_w, ridge_w, eave_y, ridge_y, half, material, thick=0.022):
    """One side of the little roof: a slab from the eave up to the ridge, `half` wide either way."""
    run, rise = ridge_w - eave_w, ridge_y - eave_y
    length = math.hypot(run, rise)
    mb.push(Matrix.Translation((0, eave_y, eave_w)) @ Matrix.Rotation(-math.atan2(rise, run), 4, "X"))
    mb.box((-half, 0, 0), (half, thick, length), material, bevel=0.003)
    mb.pop()


def stand(coll):
    mb = MB("stamp_stand")
    hw, hd = 0.27, 0.2
    # The desk: four legs, a shelf low between them, an apron and the top.
    for sx in (-1, 1):
        for sz in (-1, 1):
            mb.box((sx * 0.235 - 0.022, 0, sz * 0.165 - 0.022), (sx * 0.235 + 0.022, TOP - 0.04, sz * 0.165 + 0.022), M["wood_mid"], grain="y", skip="yY")
    mb.box((-0.24, 0.2, -0.17), (0.24, 0.222, 0.17), M["wood_trim"], grain="x")
    mb.box((-0.25, TOP - 0.13, 0.168), (0.25, TOP - 0.04, 0.186), M["wood_trim"], grain="x", skip="Y")
    for sx in (-1, 1):
        mb.box((sx * 0.25 - 0.009, TOP - 0.13, -0.186), (sx * 0.25 + 0.009, TOP - 0.04, 0.168), M["wood_trim"], grain="z", skip="Y")
    mb.box((-hw, TOP - 0.04, -hd), (hw, TOP, hd), M["wood_pale"], grain="x", bevel=0.006)
    # The back: two posts, the signboard between them and a roof to keep the rain off it.
    back = -0.178
    for sx in (-1, 1):
        mb.box((sx * 0.245 - 0.018, TOP, back - 0.018), (sx * 0.245 + 0.018, ROOF - 0.1, back + 0.018), M["wood_mid"], grain="y", skip="y")
    # An andon: a box of paper lit from inside, so the stand can be found and read in the dark.
    mb.box((-0.227, SIGN[0], back - 0.02), (0.227, SIGN[1], back + 0.02), M["lamp"], skip="yY")
    for y in (SIGN[0] - 0.014, SIGN[1]):
        mb.box((-0.227, y, back - 0.024), (0.227, y + 0.014, back + 0.024), M["wood_trim"], grain="x")
    face = back + 0.0205
    # A lean-to: high at the back, where the stand meets a wall or a hedge, and down toward the guest.
    slope(mb, back + 0.2, -0.2, ROOF - 0.1, ROOF, 0.32, M["copper"])
    mb.box((-0.325, ROOF - 0.03, -0.208), (0.325, ROOF + 0.022, -0.184), M["wood_trim"], grain="x")
    # On the top: the ink pad in its tin, a sheet with a trial seal, the stamp standing on its rest, its cord to the post.
    mb.box((-0.215, TOP, 0.03), (-0.075, TOP + 0.02, 0.13), M["tin"], bevel=0.003, skip="y")
    mb.quad((-0.205, TOP + 0.0205, 0.12), (-0.085, TOP + 0.0205, 0.12), (-0.085, TOP + 0.0205, 0.04), (-0.205, TOP + 0.0205, 0.04), M["red"])
    mb.box((-0.045, TOP, -0.06), (0.125, TOP + 0.006, 0.14), M["white"], skip="y")
    mb.push(Matrix.Translation((0.04, TOP + 0.0065, 0.04)) @ Matrix.Rotation(0.2, 4, "Y"))
    mb.quad((-0.033, 0, 0.033), (0.033, 0, 0.033), (0.033, 0, -0.033), (-0.033, 0, -0.033), M["red"])
    mb.pop()
    grip = (0.19, TOP, 0.085)
    mb.lathe([(0.036, 0.0), (0.036, 0.012), (0.0, 0.012)], M["wood_trim"], seg=8, origin=grip)
    mb.lathe([(0.027, 0.012), (0.027, 0.04), (0.015, 0.052), (0.013, 0.1), (0.021, 0.118), (0.021, 0.136), (0.0, 0.142)], M["wood_pale"], seg=8, origin=grip)
    mb.lathe([(0.0275, 0.016), (0.0275, 0.026)], M["red"], seg=8, origin=grip)
    top = (grip[0], TOP + 0.142, grip[2])
    post = (0.245, 1.02, back + 0.02)
    sag = [(top[0] + (post[0] - top[0]) * t, top[1] + (post[1] - top[1]) * t - 0.07 * math.sin(math.pi * t), top[2] + (post[2] - top[2]) * t) for t in (0, 0.25, 0.5, 0.75, 1)]
    mb.tube(sag, 0.0045, M["cord"], seg=4, caps=False)
    # The lettering, and the red seal mark beside it.
    mid = (SIGN[0] + SIGN[1]) / 2
    mb.push(kit.tip((-0.155, mid, face)))
    mb.lathe([(0.0, 0.0), (0.05, 0.0), (0.05, 0.003), (0.0, 0.003)], M["red"], seg=12)
    mb.pop()
    text(mb, "印", M["white"], (-0.155, mid, face + 0.0035), 0.062, font="jp")
    # A stack of blank sheets on the back corner, for the guest with no book.
    mb.box((-0.225, TOP, -0.15), (-0.105, TOP + 0.03, -0.03), M["white"], skip="y")
    text(mb, "スタンプ", M["ink"], (0.06, mid, face + 0.001), 0.092, font="jp", maxw=0.3)
    mb.build(coll, colour)
    collider(coll, "stamp_stand", (-BOX["width"] / 2, 0, -BOX["depth"] / 2), (BOX["width"] / 2, BOX["height"], BOX["depth"] / 2))


def fold_wood(coll):
    """Joins the wood of every grain into one mesh: on a thing this small a draw call matters more than
    which way its grain runs. The grain is said to run up, as the legs and the posts have it."""
    parts = sorted((o for o in coll.objects if "_grain_" in o.name), key=lambda o: o.name)
    keep = next(o for o in parts if o.name.endswith("_grain_y"))
    with bpy.context.temp_override(active_object=keep, object=keep, selected_objects=parts, selected_editable_objects=parts):
        bpy.ops.object.join()
    keep.name = keep.data.name = "stamp_stand_wood"
    keep["grain"] = keep.data["grain"] = "y"
    return keep


def write_contract():
    with open(CONTRACT) as fh:
        doc = json.load(fh)
    doc["models"]["rally"] = "/models/rally.glb"
    doc["nodes"]["rally"] = {
        "required": ["stamp_stand", "stamp_stand_wood", "stamp_stand_paint", "col_stamp_stand"],
        "notes": {
            "use": "One stamp stand (スタンプ台) of the 고슈인 stamp rally at the file's origin, on the ground, its front on +Z. Nothing is shown as loaded: the page stands a copy of `stamp_stand` at every place of shared/rally.js, turned to the place's `facing`, and the copies share their geometry and materials.",
            "stamp_stand": "An empty on the ground under the middle of the desk, parenting two meshes: `stamp_stand_wood` (the desk, the posts, the stamp's handle; one grain) and `stamp_stand_paint` (the lettering, the ink pad, the sheets, the cord and the roof on M_tile, and the signboard, a box of lit paper, on M_paper_lantern). The desk's top is 0.80 m up, the signboard runs from 1.10 to 1.36 m and the roof's ridge is at 1.58 m; the whole is 0.65 m wide and 0.42 m deep.",
            "col_stamp_stand": "The walk collider: 0.56 m wide, 0.42 m deep and 0.98 m tall, the same box as shared/rally.js RALLY.box, which is what the page and the tests place. The posts and the roof above it are thinner than a guest and collide with nothing.",
            "materials": "The festival's palette: M_wood_dark, M_tile and M_paper_lantern, each colour a vertex-colour tint. There is no light_ anchor: the signboard only glows, and a little of its warmth is in the vertex colour of the desk under it. The lettering (スタンプ, 印) is geometry.",
        },
    }
    with open(CONTRACT, "w") as fh:
        fh.write(json.dumps(doc, indent=2, ensure_ascii=False) + "\n")
    return doc


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    coll = bpy.context.scene.collection
    kit.FONTS["jp"] = kit.system_font("ヒラギノ角ゴシック W7.ttc")
    make_materials()
    stand(coll)
    made = kit.flush()
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in made)
    fold_wood(coll)
    paint = coll.objects["stamp_stand"]
    paint.name = paint.data.name = "stamp_stand_paint"
    node = empty(coll, "stamp_stand", (0, 0, 0))
    for obj in list(coll.objects):
        if obj.type == "MESH" and obj.name.startswith("stamp_stand_"):
            obj.parent = node
    if tris > TRIANGLE_BUDGET:
        raise SystemExit("rally: %d triangles, over the budget of %d" % (tris, TRIANGLE_BUDGET))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format="GLB", export_extras=True, export_yup=True, export_apply=False,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
        export_cameras=False, export_lights=False, export_tangents=False,
    )
    doc = write_contract()
    kit.contract_names(OUT, list(doc["materials"]["names"].keys()))
    kit.drop_unused_uvs(OUT)
    out = kit.pack_glb(OUT)
    print("RALLY %s  %.1f KB  %d tris  %d meshes  %d primitives  %d materials" % (
        OUT, os.path.getsize(OUT) / 1e3, tris, len(out["meshes"]), sum(len(m["primitives"]) for m in out["meshes"]), len(out["materials"])), flush=True)


main()
