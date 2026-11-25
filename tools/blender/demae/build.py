"""Builds public/models/demae.glb: the two small things of 데마에 (出前, ramen delivery on foot).

  okamochi        the 岡持ち, the tin delivery box a guest carries by its handle
  demae_lantern   the 出前 lantern that stands at the door the delivery goes to

Usage: npm run assets:demae   (this script, then gltfpack). tools/blender/demae/verify.py checks the
result and renders it.

Both are authored at the origin in three.js axes (metres, front on +Z) with the alley's mesh kit: flat
materials tinted per vertex, the lettering geometry, no picture. The okamochi's origin is the middle
of its handle, where a fist closes on it, so the page hangs it from a guest's grip as it is; the same
node stands on the ground at the cart, lifted by its height. The lantern's origin is on the ground
under its pole. The district models have no triangles to spare, so these are their own file."""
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
from kit import MB, ROOT, Tint, material, text  # noqa: E402

OUT = os.path.join(ROOT, "public", "models", "demae.glb")
CONTRACT = os.path.join(ROOT, "shared", "contract.json")
TRIANGLE_BUDGET = 1_500

# The okamochi, metres. Its origin is the handle's middle: the box hangs DROP below it.
BOX = {"width": 0.26, "depth": 0.19, "height": 0.31}
DROP = 0.075
# The lantern: a pole, an arm, and a paper lantern hung from it.
POLE = 2.5
LANTERN = {"radius": 0.17, "bottom": 1.72, "top": 2.2, "out": 0.3}

M = {}


def make_materials():
    paint = material("M_tile__flat", (1, 1, 1), rough=0.5)
    M.update(
        tin=Tint(paint, (0.56, 0.58, 0.6), "tin"),
        tin_dark=Tint(paint, (0.3, 0.31, 0.33), "tin_dark"),
        wood=Tint(paint, (0.36, 0.24, 0.15), "wood"),
        red=Tint(paint, (0.7, 0.08, 0.05), "red"),
        ink=Tint(paint, (0.05, 0.045, 0.045), "ink"),
        iron=Tint(paint, (0.09, 0.09, 0.1), "iron"),
        lamp=material("M_paper_lantern", (0.78, 0.12, 0.07), rough=0.8, emit=(1.0, 0.2, 0.07), emit_strength=2.6),
    )


def plain(p, n):
    """A thing carried through every light of the map: only a little darker underneath."""
    return (0.82 + 0.18 * np.clip(n[:, 1] * 0.5 + 0.5, 0, 1))[:, None] * np.ones((1, 3))


def lit(p, n):
    """The lantern's pole, warm where it is near the lantern."""
    mid = np.array([0.0, (LANTERN["bottom"] + LANTERN["top"]) / 2, LANTERN["out"]])
    d2 = ((p - mid[None, :]) ** 2).sum(1)
    glow = np.clip(1 - d2 / 0.9, 0, 1) ** 2
    return 0.7 + 0.3 * glow[:, None] * np.array([1.0, 0.6, 0.4])[None, :]


def okamochi(coll):
    mb = MB("okamochi")
    hw, hd, h = BOX["width"] / 2, BOX["depth"] / 2, BOX["height"]
    top = -DROP
    # The box, with a darker foot and a rim round its top.
    mb.box((-hw, top - h, -hd), (hw, top, hd), M["tin"], bevel=0.006)
    mb.box((-hw - 0.004, top - h, -hd - 0.004), (hw + 0.004, top - h + 0.022, hd + 0.004), M["tin_dark"], skip="y")
    mb.box((-hw - 0.004, top - 0.018, -hd - 0.004), (hw + 0.004, top + 0.004, hd + 0.004), M["tin_dark"])
    # The front slides up: a lid a hair proud of the face, with a finger pull.
    front = hd + 0.003
    mb.box((-hw + 0.022, top - h + 0.03, hd), (hw - 0.022, top - 0.03, front), M["tin"], skip="z")
    mb.box((-0.03, top - 0.07, front), (0.03, top - 0.058, front + 0.008), M["tin_dark"])
    # The shop's mark on the lid and on the back: a red disc with the two letters on it.
    for side in (1, -1):
        mb.push(Matrix.Rotation(0 if side > 0 else math.pi, 4, "Y"))
        mb.push(kit.tip((0, top - h * 0.56, front + 0.0005)))
        mb.lathe([(0.0, 0.0), (0.085, 0.0), (0.085, 0.002), (0.0, 0.002)], M["red"], seg=16)
        mb.pop()
        text(mb, "出前", M["tin"], (0, top - h * 0.56, front + 0.0045), 0.066, font="jp", maxw=0.14)
        mb.pop()
    # The handle: two uprights off the ends of the top and a wooden grip between them, through the origin.
    for sx in (-1, 1):
        mb.box((sx * (hw - 0.02) - 0.008, top, -0.012), (sx * (hw - 0.02) + 0.008, 0.012, 0.012), M["tin_dark"], skip="y")
    mb.tube([(-hw + 0.02, 0, 0), (hw - 0.02, 0, 0)], 0.014, M["wood"], seg=8)
    mb.build(coll, plain)


def lantern(coll):
    mb = MB("demae_lantern")
    # A cross foot, the pole and the arm the lantern hangs from.
    mb.box((-0.2, 0, -0.03), (0.2, 0.04, 0.03), M["iron"], skip="y")
    mb.box((-0.03, 0, -0.2), (0.03, 0.04, 0.2), M["iron"], skip="y")
    mb.tube([(0, 0.04, 0), (0, POLE, 0)], 0.022, M["wood"], seg=6)
    out = LANTERN["out"]
    mb.tube([(0, POLE - 0.12, 0), (0, POLE - 0.06, out * 0.5), (0, POLE - 0.1, out)], 0.014, M["wood"], seg=5)
    mb.tube([(0, POLE - 0.1, out), (0, LANTERN["top"] + 0.03, out)], 0.005, M["iron"], seg=4, caps=False)
    # The lantern: a paper barrel between two black hoops, lit from inside.
    r, y0, y1 = LANTERN["radius"], LANTERN["bottom"], LANTERN["top"]
    mid, half = (y0 + y1) / 2, (y1 - y0) / 2
    barrel = [(r * (0.62 + 0.38 * math.cos(math.pi * 0.5 * t) ** 0.6), mid + half * 0.88 * t) for t in (-1, -0.72, -0.4, 0, 0.4, 0.72, 1)]
    mb.lathe(barrel, M["lamp"], seg=12, origin=(0, 0, out))
    low, high = mid - half * 0.88, mid + half * 0.88
    mb.lathe([(0.0, y0), (r * 0.66, y0), (r * 0.66, low), (r * 0.6, low)], M["iron"], seg=12, origin=(0, 0, out))
    mb.lathe([(r * 0.6, high), (r * 0.66, high), (r * 0.66, y1), (0.0, y1)], M["iron"], seg=12, origin=(0, 0, out))
    # 出前, brushed down the paper on the two sides a guest comes from.
    for turn in (0, math.pi):
        mb.push(Matrix.Translation((0, 0, out)) @ Matrix.Rotation(turn, 4, "Y"))
        text(mb, "出前", M["ink"], (0, mid, r * 1.02), 0.3, font="jp", vertical=True)
        mb.pop()
    mb.build(coll, lit)


def write_contract():
    with open(CONTRACT) as fh:
        doc = json.load(fh)
    doc["models"]["demae"] = "/models/demae.glb"
    doc["nodes"]["demae"] = {
        "required": ["okamochi", "demae_lantern"],
        "notes": {
            "use": "The two things of 데마에 (shared/demae.js), each at the file's origin, front on +Z. Nothing is shown as loaded: the page hangs a copy of `okamochi` from the grip of every guest who carries a delivery and stands one at the cart, and stands `demae_lantern` at the address of this page's own guest.",
            "okamochi": "The delivery box (岡持ち): a tin box 0.26 m wide, 0.19 m deep and 0.31 m tall with a sliding front, the mark 出前 on its front and back, and a wooden handle over its top. One mesh on M_tile. Its origin is the middle of the handle, where the fist closes: the box hangs from 0.075 m to 0.385 m below it. Stood on the ground it is lifted by 0.385 m.",
            "demae_lantern": "A red paper lantern lettered 出前, hung from the arm of a 2.5 m pole on a cross foot; its origin is on the ground under the pole and the lantern hangs 0.3 m toward +Z, from 1.72 to 2.2 m up. Two primitives: the pole, the hoops and the lettering on M_tile, the paper on M_paper_lantern. It has no collider and no light_ anchor: only the guest who carries the delivery sees it.",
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
    okamochi(coll)
    lantern(coll)
    made = kit.flush()
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in made)
    if tris > TRIANGLE_BUDGET:
        raise SystemExit("demae: %d triangles, over the budget of %d" % (tris, TRIANGLE_BUDGET))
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
    print("DEMAE %s  %.1f KB  %d tris  %d meshes  %d primitives  %d materials  objects %s" % (
        OUT, os.path.getsize(OUT) / 1e3, tris, len(out["meshes"]), sum(len(m["primitives"]) for m in out["meshes"]), len(out["materials"]),
        ", ".join(sorted(o.name for o in made))), flush=True)


main()
