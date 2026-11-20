"""Builds public/models/yatai.glb. Run with `npm run assets:yatai`.

    tools/blender/run.sh tools/blender/yatai/build.py [--fresh-textures]
"""
import hashlib
import json
import os
import sys
import time

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)

import meshkit as mk  # noqa: E402
import texkit as tk  # noqa: E402
import parts_frame  # noqa: E402
import parts_kitchen  # noqa: E402
import parts_props  # noqa: E402
import parts_extra  # noqa: E402

TEX = os.path.join(HERE, "build", "tex")
SRC = os.path.join(ROOT, "assets-src", "higgsfield", "textures")
OUT = os.path.join(ROOT, "public", "models", "yatai.glb")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
# The client clamps the scalar roughness of these metals, so their maps hold roughness relative to
# that ceiling and the material carries the ceiling as its factor. Blender and the game then agree.
ROUGH_REF = {"steel": 0.32, "brass": 0.28, "roof": 0.5, "iron": 0.7}


def source(name, fallback):
    path = os.path.join(SRC, name)
    if os.path.exists(path):
        return mk.read_pixels(path)
    print("yatai: missing", path, "- using a plain fallback")
    return fallback


def generate_textures():
    os.makedirs(TEX, exist_ok=True)
    digest = hashlib.sha1()
    for name in ("texkit.py", "build.py"):
        with open(os.path.join(HERE, name), "rb") as fh:
            digest.update(fh.read())
    digest = digest.hexdigest()
    stamp = os.path.join(TEX, "stamp.json")
    if "--fresh-textures" not in ARGS and os.path.exists(stamp):
        with open(stamp) as fh:
            data = json.load(fh)
        if data.get("digest") == digest:
            return data["layouts"]
    t0 = time.time()
    layouts = {}

    def emit(name, sheet, normal=True, data_scale=1):
        small = lambda a: tk.resize(a, a.shape[1] // data_scale, a.shape[0] // data_scale) if data_scale > 1 else a
        if name in ROUGH_REF:
            sheet.orm[..., 1] = np.clip(sheet.orm[..., 1] / ROUGH_REF[name], 0.0, 1.0)
        mk.save_image(name + "_bc", sheet.color, os.path.join(TEX, name + "_bc.png"))
        mk.save_image(name + "_orm", small(sheet.orm), os.path.join(TEX, name + "_orm.png"))
        if normal:
            mk.save_image(name + "_n", small(sheet.normal), os.path.join(TEX, name + "_n.png"))
        if sheet.emit is not None:
            mk.save_image(name + "_e", sheet.emit, os.path.join(TEX, name + "_e.png"))
        layouts[name] = sheet.layout()

    emit("cart", tk.wood_sheet(11, tk.hx("#a37850"), tk.hx("#3f2614"), tk.hx("#bd9a70"), 0.70, 0.45, 0.30, True, contrast=0.62, age=1.0), data_scale=2)
    emit("dark", tk.wood_sheet(53, tk.hx("#553626"), tk.hx("#180e09"), tk.hx("#8d6a48"), 0.55, 0.38, 0.22, False, contrast=0.6, age=0.6), data_scale=2)
    emit("counter", tk.counter_sheet(91), data_scale=2)
    emit("steel", tk.steel_sheet(5))
    emit("roof", tk.roof_sheet(23), normal=False)
    emit("iron", tk.dark_metal_sheet(31))
    emit("brass", tk.brass_sheet(37))
    emit("cloth", tk.cloth_sheet(41))
    emit("food", tk.food_sheet(47))
    red = np.zeros((376, 2240, 4), np.float32)
    red[...] = (0.70, 0.07, 0.05, 1.0)
    lant = np.zeros((576, 1248, 4), np.float32)
    lant[...] = (0.85, 0.08, 0.04, 1.0)
    wood = np.zeros((1168, 880, 4), np.float32)
    wood[...] = (0.72, 0.52, 0.30, 1.0)
    paper = np.zeros((1168, 880, 4), np.float32)
    paper[...] = (0.85, 0.78, 0.62, 1.0)
    emit("lantern", tk.lantern_sheet(source("lantern_red.png", lant), 61), normal=False)
    emit("sign", tk.sign_sheet(source("sign_bambi.png", wood), source("posters.png", paper), 67), normal=False)
    col, nrm, rough = tk.noren_images(source("noren.png", red), 71, w=4096, h=1024)
    mk.save_image("noren_bc", col, os.path.join(TEX, "noren_bc.png"))
    mk.save_image("noren_n", nrm, os.path.join(TEX, "noren_n.png"))
    orm = np.zeros(col.shape, np.float32)
    orm[..., 0] = 1.0
    orm[..., 1] = rough
    mk.save_image("noren_orm", orm, os.path.join(TEX, "noren_orm.png"))
    pc, pn, pr = tk.plaque_image(79)
    mk.save_image("plaque_bc", pc, os.path.join(TEX, "plaque_bc.png"))
    mk.save_image("plaque_n", pn, os.path.join(TEX, "plaque_n.png"))
    mk.save_image("porcelain_bc", tk.porcelain_image(83), os.path.join(TEX, "porcelain_bc.png"))
    mk.save_image("glass_bc", tk.glass_image(), os.path.join(TEX, "glass_bc.png"))
    mk.save_image("umbrella_bc", tk.swatch_image([tk.hx("#27375c"), tk.hx("#d9a531"), tk.hx("#8c2f2a"), tk.hx("#3f5f4a")]),
                  os.path.join(TEX, "umbrella_bc.png"))
    with open(stamp, "w") as fh:
        json.dump({"digest": digest, "layouts": layouts}, fh)
    print("yatai: textures generated in %.1fs" % (time.time() - t0))
    return layouts


def make_materials():
    def img(name, data=False):
        return mk.load_image(os.path.join(TEX, name + ".png"), data)

    def pbr(mname, tex, normal=True, **kw):
        return mk.material(mname, bc=img(tex + "_bc"), orm=img(tex + "_orm", True),
                           normal=img(tex + "_n", True) if normal else None, **kw)

    pbr("M_wood_cart", "cart")
    pbr("M_wood_dark", "dark")
    pbr("M_wood_counter", "counter", nscale=0.6)
    mk.material("M_wood_plaque", bc=img("plaque_bc"), normal=img("plaque_n", True), rough=0.62)
    pbr("M_cloth_noren", "noren", double=True)
    pbr("M_cloth_towel", "cloth", double=True)
    pbr("M_metal_steel", "steel", rough_scale=ROUGH_REF["steel"])
    pbr("M_metal_roof", "roof", normal=False, double=True, rough_scale=ROUGH_REF["roof"])
    pbr("M_metal_dark", "iron", rough_scale=ROUGH_REF["iron"])
    pbr("M_metal_brass", "brass", rough_scale=ROUGH_REF["brass"])
    mk.material("M_paper_lantern", bc=img("lantern_bc"), emit=img("lantern_e"), emit_strength=2.2, rough=0.9, double=True)
    mk.material("M_paper_sign", bc=img("sign_bc"), orm=img("sign_orm", True), double=True)
    mk.material("M_porcelain_bowl", bc=img("porcelain_bc"), rough=0.16)
    mk.material("M_porcelain_tv_black", color=(0.018, 0.016, 0.015), rough=0.3)
    mk.material("M_emit_screen", color=(0.03, 0.036, 0.034), rough=0.12)
    mk.material("M_glass", bc=img("glass_bc"), rough=0.06, alpha="texture")
    pbr("M_food_toppings", "food")
    mk.material("M_emit_flame", bc=img("food_bc"), emit=img("food_bc"), emit_strength=3.0, rough=0.8, double=True)
    mk.material("M_emit_bulb", color=(1.0, 0.86, 0.62), emit_color=(1.0, 0.72, 0.38), emit_strength=8.0, rough=0.3)
    mk.material("M_cloth_coat_umbrella", bc=img("umbrella_bc"), rough=0.5, double=True)
    mk.material("M_concrete", color=(0.36, 0.35, 0.34), rough=0.9)
    mk.material("M_puddle", color=(0.03, 0.04, 0.06), rough=0.04)


class Kit:
    pass


def main():
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    with open(os.path.join(ROOT, "shared", "contract.json")) as fh:
        contract = json.load(fh)
    layouts = generate_textures()
    make_materials()
    k = Kit()
    k.c = contract["world"]
    k.dishes = ["shoyu", "miso", "tantan", "tonkotsu", "kimchi"]
    k.S = layouts
    k.col = scene.collection
    k.src = os.path.join(HERE, "src")
    k.meshes = {}

    def mesh(name):
        if name not in k.meshes:
            k.meshes[name] = mk.Mesh(name, split=True)
        return k.meshes[name]

    def light(name, pos, color, intensity, rng, flicker=0.0, shadow=0):
        return mk.empty(k.col, name, pos, size=0.06, props={
            "color": [float(c) for c in color], "intensity": float(intensity), "range": float(rng),
            "flicker": float(flicker), "shadow": int(shadow)})

    k.mesh = mesh
    k.light = light
    parts_frame.build(k)
    parts_kitchen.build(k)
    parts_props.build(k)
    parts_extra.build(k)
    parts = [part for m in k.meshes.values() for part in m.parts() if part.f]
    t1 = time.time()
    corners = mk.bake_ao(parts, flip=("cart_roof",))
    print("yatai: baked occlusion at %d face corners in %.1fs" % (corners, time.time() - t1))
    total = 0
    for m in k.meshes.values():
        for part in m.parts():
            if not part.f:
                continue
            part.build(k.col, **{**m.opts, **part.opts})
            total += part.tris
            print("yatai: mesh %-18s %6d tris" % (part.name, part.tris))
    print("yatai: authored tris", total)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format="GLB", export_image_format="WEBP", export_image_quality=80,
        export_apply=True, export_extras=True, export_yup=True, export_vertex_color="ACTIVE",
        export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
        export_cameras=False, export_lights=False, export_animations=False, export_tangents=False,
    )
    print("yatai: wrote %s (%.2f MB) in %.1fs" % (OUT, os.path.getsize(OUT) / 1e6, time.time() - t0))


main()
