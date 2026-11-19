"""Builds public/models/owner.glb and guest_a.glb to guest_d.glb from the Tripo sources in src/.

Usage: tools/blender/run.sh tools/blender/characters/build.py [names...] [--out DIR] [--blend]
Every character goes through the same steps: contract skeleton, face morphs,
scarf or props, sockets, clips, 2k WebP textures, GLB.
"""

import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)

import bpy
from mathutils import Vector

import anim
import clips
import extras
import face
import glb
import prep
import solver

FPS = 30
TEXTURE_SIZE = {"Color": 2048, "NormalGL": 2048, "ORM": 1024}

CHARACTERS = {
    "owner": {
        "role": "owner", "height": 1.72,
        "face": {"mouth_dz": 0.006, "corner_dz": 0.005},
    },
    "guest_a": {"role": "guest", "height": 1.68, "face": {}, "scarf": {}},
    "guest_b": {"role": "guest", "height": 1.68, "face": {}, "scarf": {}},
    "guest_c": {"role": "guest", "height": 1.68, "face": {}, "scarf": {"over_collar": True}},
    "guest_d": {"role": "guest", "height": 1.68, "face": {}, "scarf": {}},
}


def shrink_textures():
    for image in bpy.data.images:
        kind = image.name.split("_")[0]
        size = TEXTURE_SIZE.get(kind)
        if size and image.size[0] > size:
            image.scale(size, size)


def name_materials(name, body):
    mat = body.data.materials[0]
    mat.name = "M_character_" + name
    for image in bpy.data.images:
        kind = image.name.split("_")[0]
        if kind in TEXTURE_SIZE:
            image.name = f"{name}_{kind.lower()}"


def assemble(name):
    cfg = CHARACTERS[name]
    role = cfg["role"]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    source = os.path.join(HERE, "src", name, "rigged.glb")
    arm, body, eyes = prep.prepare(source, cfg["height"])
    arm.name = arm.data.name = "Rig"
    body.name = body.data.name = "Body"

    marks = face.landmarks(body, eyes, cfg.get("face"))
    face.add_morphs(arm, body, marks, cfg.get("face"))
    face.mouth_patch(arm, marks, cfg.get("face"))
    mouth = marks["mouth"] + Vector((0, -0.004, 0))
    settings = {"mouth": mouth, **cfg.get("solver", {})}

    measure = solver.Skeleton(arm, settings)
    settings["clear"] = prep.clearances(arm, body, measure.limbs)
    print("CLEAR", name, {k: round(v, 4) for k, v in settings["clear"].items()})
    if role == "owner":
        extras.add_prop_bones(arm, extras.prop_spots(arm, measure))
        extras.add_owner_props(arm, measure)
    else:
        extras.add_scarf(arm, body, marks, cfg.get("scarf"))
    skeleton = solver.Skeleton(arm, settings)
    extras.add_sockets(arm, body, skeleton, mouth)

    for clip_name, clip in clips.CLIPS[role].items():
        anim.bake(arm, skeleton, clip_name, clip)
    name_materials(name, body)
    shrink_textures()
    return arm, body, marks


def export(path):
    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.export_scene.gltf(
        filepath=path,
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


def tidy(path, role):
    """Rotation-only tracks (plus the hips' travel and the prop scales), and a wave that only owns the right arm."""
    document, rest = glb.read(path)
    glb.drop_paths(document, ("translation", "scale"), keep=("Hips", "Prop."))
    if role == "guest":
        glb.keep_channels(document, "wave", anim.bones_for(clips.CLIPS["guest"]["wave"]["only"], None))
    glb.write(path, document, glb.compact(document, rest))


def manifest(name, path, arm, body):
    cfg = CHARACTERS[name]
    sources = json.load(open(os.path.join(HERE, "src", "sources.json")))[name]
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    return {
        "id": name,
        "kind": "character",
        "delivery": "runtime",
        "source": sources,
        "runtime": os.path.relpath(path, ROOT),
        "height": cfg["height"],
        "triangles": sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes),
        "megabytes": round(os.path.getsize(path) / 1e6, 2),
        "bones": len(arm.data.bones),
        "meshes": sorted(o.name for o in meshes),
        "sockets": sorted(o.name for o in bpy.data.objects if o.name.startswith("socket_")),
        "morphs": [k.name for k in body.data.shape_keys.key_blocks][1:],
        "clips": {
            clip_name: {"duration": clip["duration"], "loop": clip["loop"], "rootMotion": False}
            for clip_name, clip in clips.CLIPS[cfg["role"]].items()
        },
    }


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = os.path.join(ROOT, "public", "models")
    keep_blend = "--blend" in args
    if "--out" in args:
        out = args[args.index("--out") + 1]
    names = [a for a in args if a in CHARACTERS] or list(CHARACTERS)
    os.makedirs(out, exist_ok=True)
    report_path = os.path.join(HERE, "manifest.json")
    report = json.load(open(report_path)) if os.path.exists(report_path) else {}
    for name in names:
        started = time.time()
        arm, body, _ = assemble(name)
        path = os.path.join(out, name + ".glb")
        export(path)
        tidy(path, CHARACTERS[name]["role"])
        entry = manifest(name, path, arm, body)
        if out.startswith(os.path.join(ROOT, "public")):
            report[name] = entry
        if keep_blend:
            bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, name + ".blend"))
        print(f"BUILT {name}: {entry['triangles']} tris, {entry['megabytes']} MB, {time.time() - started:.1f}s")
    if out.startswith(os.path.join(ROOT, "public")):
        with open(report_path, "w") as handle:
            json.dump(report, handle, indent=1, ensure_ascii=False)
            handle.write("\n")


if __name__ == "__main__":
    main()
