"""Builds public/models/owner.glb and guest_a.glb to guest_d.glb from the Tripo sources in src/,
and a lower-detail <name>_low.glb of each for phones.

Usage: tools/blender/run.sh tools/blender/characters/build.py [names...] [--only full|low] [--out DIR] [--blend]
Every character goes through the same steps: contract skeleton, measurements on the
source mesh, decimation, face morphs, scarf or props, sockets, clips, WebP textures, GLB.
Both variants share the skeleton, sockets, morph names and clips.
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
VARIANTS = {
    "full": {
        "suffix": "", "body_triangles": 30000,
        "textures": {"Color": 2048, "NormalGL": 2048, "ORM": 1024},
        "scarf": {},
    },
    "low": {
        "suffix": "_low", "body_triangles": 12000,
        "textures": {"Color": 1024, "NormalGL": 1024, "ORM": 512},
        "scarf": {"around": 6, "spacing": 0.02},
    },
}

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


def finish_textures(name, body, sizes):
    """Scales the source maps (named <Kind>_<uuid>) to the variant's sizes, then gives them their runtime names."""
    body.data.materials[0].name = "M_character_" + name
    for image in bpy.data.images:
        kind = image.name.split("_")[0]
        size = sizes.get(kind)
        if size is None:
            continue
        if image.size[0] > size:
            image.scale(size, size)
        image.name = f"{name}_{kind.lower()}"


def assemble(name, variant):
    cfg = CHARACTERS[name]
    role = cfg["role"]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    source = os.path.join(HERE, "src", name, "rigged.glb")
    arm, body, eyes = prep.prepare(source, cfg["height"])
    arm.name = arm.data.name = "Rig"
    body.name = body.data.name = "Body"

    marks = face.landmarks(body, eyes, cfg.get("face"))
    mouth = marks["mouth"] + Vector((0, -0.004, 0))
    settings = {"mouth": mouth, **cfg.get("solver", {})}
    measure = solver.Skeleton(arm, settings)
    settings["clear"] = prep.clearances(arm, body, measure.limbs)
    crown = prep.crown_height(body)
    head = arm.data.bones["Head"].head_local
    settings["crown"] = Vector((head.x, head.y, crown))
    print("CLEAR", name, {k: round(v, 4) for k, v in settings["clear"].items()})

    prep.reduce(body, variant["body_triangles"])
    face.add_morphs(arm, body, marks, cfg.get("face"))
    face.mouth_patch(arm, marks, cfg.get("face"))
    if role == "owner":
        extras.add_prop_bones(arm, extras.prop_spots(arm, measure))
        extras.add_owner_props(arm, measure)
    else:
        extras.add_scarf(arm, body, marks, {**cfg.get("scarf", {}), **variant["scarf"]})
    skeleton = solver.Skeleton(arm, settings)
    extras.add_sockets(arm, skeleton, mouth, crown)

    for clip_name, clip in clips.CLIPS[role].items():
        anim.bake(arm, skeleton, clip_name, clip)
    finish_textures(name, body, variant["textures"])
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
    """Rotation-only tracks (plus the hips' travel and the prop scales), and layered clips that only own their bones."""
    document, rest = glb.read(path)
    glb.drop_paths(document, ("translation", "scale"), keep=("Hips", "Prop."))
    for name, clip in clips.CLIPS[role].items():
        if clip.get("only"):
            glb.keep_channels(document, name, anim.bones_for(clip["only"], None))
    glb.write(path, document, glb.compact(document, rest))


def check_contract():
    """The contract tells the game which clips exist, which loop and when their moments fall: it must say what clips.py says."""
    contract = json.load(open(os.path.join(ROOT, "shared", "contract.json")))["clips"]
    problems = []
    for role, table in clips.CLIPS.items():
        for name in contract[role].keys() - table.keys():
            problems.append(f"{role} {name}: in the contract, not in clips.py")
        for name, clip in table.items():
            rule = contract[role].get(name)
            if rule is None:
                problems.append(f"{role} {name}: not in the contract")
                continue
            for field, mine in (("loop", clip["loop"]), ("marks", clip.get("marks")), ("aim", clip.get("aim")),
                                ("layer", "+".join(clip["only"]) if clip.get("only") else None)):
                if rule.get(field) != mine:
                    problems.append(f"{role} {name}: {field} is {mine!r} here and {rule.get(field)!r} in the contract")
            gait = next((p for kind, p in clip.get("layers", ()) if kind in ("gait", "run")), None)
            for field, mine in (("duration", clip["duration"]), ("speed", gait and gait["speed"])):
                if field in rule and rule[field] != mine:
                    problems.append(f"{role} {name}: {field} is {mine!r} here and {rule[field]!r} in the contract")
            for key, value in (clip.get("marks") or {}).items():
                for moment in value if isinstance(value, list) else [value]:
                    if abs(moment * FPS - round(moment * FPS)) > 1e-6 or not 0 < moment <= clip["duration"]:
                        problems.append(f"{role} {name}: mark {key} at {moment} is not on a frame inside the clip")
    if problems:
        raise SystemExit("shared/contract.json and clips.py disagree:\n  " + "\n  ".join(problems))


def manifest(name, built, path, arm, body):
    cfg = CHARACTERS[name]
    sources = json.load(open(os.path.join(HERE, "src", "sources.json")))[name]
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    return {
        "id": built,
        "kind": "character",
        "delivery": "runtime",
        "source": sources,
        "runtime": os.path.relpath(path, ROOT),
        "height": cfg["height"],
        "triangles": sum(prep.triangle_count(o) for o in meshes),
        "textures": {i.name: i.size[0] for i in bpy.data.images if i.name.startswith(name + "_")},
        "megabytes": round(os.path.getsize(path) / 1e6, 2),
        "bones": len(arm.data.bones),
        "meshes": sorted(o.name for o in meshes),
        "sockets": sorted(o.name for o in bpy.data.objects if o.name.startswith("socket_")),
        "morphs": [k.name for k in body.data.shape_keys.key_blocks][1:],
        "clips": {
            clip_name: {
                "duration": round((bpy.data.actions[clip_name].frame_range[1] - bpy.data.actions[clip_name].frame_range[0]) / FPS, 3),
                "loop": clip["loop"], "rootMotion": False,
                **({"layer": "+".join(clip["only"])} if clip.get("only") else {}),
                **({"marks": clip["marks"]} if clip.get("marks") else {}),
            }
            for clip_name, clip in clips.CLIPS[cfg["role"]].items()
        },
    }


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    check_contract()
    out = os.path.join(ROOT, "public", "models")
    keep_blend = "--blend" in args
    if "--out" in args:
        out = args[args.index("--out") + 1]
    names = [a for a in args if a in CHARACTERS] or list(CHARACTERS)
    only = args[args.index("--only") + 1] if "--only" in args else None
    os.makedirs(out, exist_ok=True)
    report_path = os.path.join(HERE, "manifest.json")
    report = json.load(open(report_path)) if os.path.exists(report_path) else {}
    for name in names:
        for key, variant in VARIANTS.items():
            if only and key != only:
                continue
            started = time.time()
            built = name + variant["suffix"]
            arm, body, _ = assemble(name, variant)
            path = os.path.join(out, built + ".glb")
            draft = os.path.join(out, "." + built + ".draft.glb")
            export(draft)
            tidy(draft, CHARACTERS[name]["role"])
            os.replace(draft, path)
            entry = manifest(name, built, path, arm, body)
            if out.startswith(os.path.join(ROOT, "public")):
                report[built] = entry
            if keep_blend:
                bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, built + ".blend"))
            print(f"BUILT {built}: {entry['triangles']} tris, {entry['megabytes']} MB, {time.time() - started:.1f}s")
    if out.startswith(os.path.join(ROOT, "public")):
        with open(report_path, "w") as handle:
            json.dump(report, handle, indent=1, ensure_ascii=False)
            handle.write("\n")


if __name__ == "__main__":
    main()
