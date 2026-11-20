"""Builds public/models/props.glb: the things guests play with and the alley cat.
Usage: npm run assets:props   (this script, then gltfpack). tools/blender/props/verify.py renders the result."""
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import cat  # noqa: E402
import items  # noqa: E402
import kit  # noqa: E402
from kit import linear, material  # noqa: E402

TRIANGLE_BUDGET = 60_000


def materials():
    white = (1.0, 1.0, 1.0)
    label = kit.save_image("can_label", items.can_label())
    signs = kit.save_image("signs", items.sign_atlas())
    snow = kit.save_image("snow", items.snow_texture())
    return {
        "steel": material("M_metal_steel", (0.74, 0.75, 0.76), rough=0.34, metal=1.0),
        "steel_dark": material("M_metal_dark", (0.03, 0.03, 0.035), rough=0.6, metal=0.5),
        "can": material("M_porcelain_can", white, rough=0.34, image=label),
        "sign": material("M_paper_sign", white, rough=0.9, image=signs, emit_image=signs, emit_strength=0.6),
        "sign_rim": material("M_wood_dark", linear("#3a2618"), rough=0.7),
        "star": material("M_emit_star", linear("#ffcf3f"), rough=0.5, emit=linear("#ffcf3f")),
        "sweat": material("M_emit_sweat", linear("#c4e6ff"), rough=0.2, emit=linear("#9fd2ff"), emit_strength=0.6),
        "heart": material("M_emit_heart", linear("#ff6f8e"), rough=0.4, emit=linear("#ff5a80"), emit_strength=0.8),
        "snow": material("M_snow", white, rough=0.72, image=snow),
        "coal": material("M_wood_dark", linear("#17120f"), rough=0.9),
        "twig": material("M_wood_dark", linear("#4b3524"), rough=0.8),
        "carrot": material("M_plant", linear("#e8792a"), rough=0.6),
        "cat": material("M_character_cat", white, rough=0.85),
    }


def build_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = cat.FPS
    mats = materials()
    made = [
        items.hot_can(mats),
        items.snowball(mats),
        items.snow_splat(mats),
        items.snowman(mats),
        items.sign("rock", 0, mats),
        items.sign("scissors", 1, mats),
        items.sign("paper", 2, mats),
        items.star(mats),
        items.sweat(mats),
        items.heart(mats),
    ]
    arm = cat.build(mats)
    cat.bake_clips(arm)
    made.append(arm)
    return made


def export():
    os.makedirs(os.path.dirname(kit.OUT), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.export_scene.gltf(
        filepath=kit.OUT,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_image_format="WEBP",
        export_image_quality=90,
        export_tangents=False,
        export_skins=True,
        export_def_bones=False,
        export_morph=True,
        export_morph_normal=False,
        export_morph_animation=False,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_force_sampling=True,
        export_optimize_animation_size=True,
        export_optimize_animation_keep_anim_armature=True,
        export_anim_slide_to_zero=True,
        export_extras=True,
        export_cameras=False,
        export_lights=False,
    )
    return kit.contract_names(kit.OUT)


def main():
    made = build_scene()
    total = 0
    for obj in made:
        family = [obj] + list(obj.children_recursive)
        count = sum(kit.triangles(o) for o in family)
        total += count
        print("%-12s %6d tris" % (obj.name, count))
    doc = export()
    print("total %d tris, %.2f MB before gltfpack, %d clips" % (
        total, os.path.getsize(kit.OUT) / 1e6, len(doc.get("animations", []))))
    if total > TRIANGLE_BUDGET:
        raise SystemExit("over the triangle budget of %d" % TRIANGLE_BUDGET)


main()
