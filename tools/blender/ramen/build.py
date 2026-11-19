"""Builds public/models/ramen.glb: five plated bowls, chopsticks, a renge, a
noodle clump and the eater's own hands, named to shared/contract.json. Run with `npm run assets:ramen`."""
import json
import math
import os
import re
import struct
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)

from ramenkit import bowl, geo, noodles, tex, toppings, tripo, utensils  # noqa: E402

MM = geo.MM
OUT = os.path.join(ROOT, "public", "models", "ramen.glb")
TRI_BUDGET = 45_000

# Millimetres from the bowl centre, heights measured from the broth surface. The
# eater sits at -Y (three.js +Z). A topping's `z` is where the centre of its
# underside ends up, so a negative value sinks it; `on` instead rests it that far
# above the noodles under it. `rot` is XYZ degrees about that point: a positive X
# tips the near edge into the broth and shows the face to the eater.
# A noodle fold runs along `angle`, rolls over at its far end and rises out of the
# broth at its tail. `under` is the looser mass lying at the surface beneath it.
# `bite` is the mouthful (1 to 4 by chopsticks, 5 the last sip) a topping leaves
# with. Toppings that share a bite lie next to each other, and the pieces a dish
# is named for go last.
LAYOUT = {
    "shoyu": dict(
        noodles=dict(
            folds=[dict(at=(32, 20), angle=22, length=84, width=56, h=9.5, bend=-7)],
            under=[dict(at=(-6, -24), angle=24, length=118, width=74, peak=1.6, bend=8, gap=1.5)],
        ),
        seed=11,
        toppings=[
            dict(at=(-6, -40), z=1.0, rot=(11, 6, -10), bite=4),
            dict(at=(-47, -8), z=-1.5, rot=(9, 5, 24), bite=4),
            dict(at=(54, -30), z=-7.0, rot=(16, -8, 24), bite=3),
            dict(at=(-50, 42), z=-0.5, rot=(6, 8, 38), bite=2),
            dict(at=(-6, 52), z=2.5, rot=(32, -4, 8), bite=2),
            dict(at=(40, 70), z=-10.0, rot=(-54, 0, -30), bite=1),
            dict(at=(0, 4), z=1.0, args=dict(count=72, radius=19, height=12, green=0.62, size=1.2), afloat=8, bite=5),
        ],
    ),
    "miso": dict(
        noodles=dict(
            folds=[dict(at=(30, -38), angle=-14, length=82, width=54, h=9.5, bend=7, layers=2)],
            under=[dict(at=(-4, 4), angle=-28, length=118, width=72, peak=1.6, bend=-8, gap=1.5)],
        ),
        seed=12,
        toppings=[
            dict(at=(-26, -18), z=10.0, rot=(7, 5, 20), bite=4),
            dict(at=(-24, -22), z=-1.5, args=dict(count=132, radius=38, height=12), bite=4),
            dict(at=(-18, 46), z=0.5, args=dict(count=34, radius=28, height=11), bite=2),
            dict(at=(50, 14), z=0.0, rot=(10, -5, -22), bite=3),
            dict(at=(-52, 64), z=-10.0, rot=(-54, 0, 38), bite=1),
            dict(at=(14, 34), z=4.0, args=dict(count=70, radius=18, height=11, green=0.55, size=1.2), afloat=8, bite=5),
        ],
    ),
    "tantan": dict(
        noodles=dict(
            folds=[dict(at=(42, -20), angle=-72, length=88, width=56, h=9.5, bend=-7)],
            under=[dict(at=(-8, -22), angle=30, length=120, width=74, peak=1.6, bend=8, gap=1.5)],
        ),
        seed=13,
        toppings=[
            dict(at=(-12, -8), z=-5.0, rot=(4, 0, 40), scale=1.3, bite=4),
            dict(at=(-58, 30), z=-3.0, rot=(6, 6, 72), bite=2),
            dict(at=(-30, 58), z=-3.0, rot=(6, -4, 36), bite=1),
            dict(at=(-12, -8), z=0.0, args=dict(count=30, radius=34), bite=4),
            dict(at=(-10, 2), z=17.0, args=dict(count=30, radius=19, height=11), bite=3),
            dict(at=(36, 40), z=1.0, args=dict(count=70, radius=18, height=11, green=0.75, size=1.2), afloat=8, bite=5),
        ],
    ),
    "tonkotsu": dict(
        noodles=dict(
            folds=[dict(at=(36, 34), angle=18, length=84, width=56, h=9.5, bend=7, layers=4)],
            under=[dict(at=(0, -18), angle=-30, length=118, width=74, peak=1.3, bend=-8, gap=1.5)],
        ),
        seed=14,
        toppings=[
            dict(at=(8, -34), z=1.0, rot=(10, -6, -16), bite=4),
            dict(at=(48, -12), z=-1.5, rot=(9, 5, 22), bite=4),
            dict(at=(-50, -34), z=-7.0, rot=(16, 8, -24), bite=3),
            dict(at=(-60, 8), z=-1.0, args=dict(count=28, radius=22, height=9), bite=2),
            dict(at=(-36, 40), z=0.5, args=dict(count=72, radius=20, height=9), bite=2),
            dict(at=(-48, 66), z=-10.0, rot=(-54, 0, 34), bite=1),
            dict(at=(0, 30), z=1.0, args=dict(count=78, radius=19, height=12, green=0.85, size=1.0), afloat=8, bite=5),
        ],
    ),
    "kimchi": dict(
        noodles=dict(
            folds=[dict(at=(44, -20), angle=-70, length=88, width=56, h=9.5, bend=-7, layers=2)],
            under=[dict(at=(-4, -10), angle=30, length=118, width=72, peak=1.6, bend=8, gap=1.75)],
        ),
        seed=15,
        toppings=[
            dict(at=(-40, 32), z=-9.0, rot=(6, 0, 20), scale=1.15, bite=4),
            dict(at=(-46, -22), z=-1.0, rot=(10, 4, 34), bite=3),
            dict(at=(-10, -46), z=1.0, rot=(11, 5, 8), bite=3),
            dict(at=(14, 4), z=-1.5, args=dict(radius=19.0, height=13.5), bite=2),
            dict(at=(12, 58), z=0.0, args=dict(count=26, radius=22, height=9), bite=1),
            dict(at=(52, 40), z=0.5, bite=1),
            dict(at=(-14, 6), z=1.0, args=dict(count=64, radius=16, height=10, green=0.8, size=1.2), afloat=8, bite=5),
        ],
    ),
}

TRIPO = {"chashu", "ajitama", "mince", "pork", "kimchi", "bokchoy"}
FOOTPRINT = dict(chashu=39, ajitama=27, naruto=19, menma=27, nori=6, butter=18, corn=26, sprouts=24, mince=30,
                 bokchoy=30, peanut=8, chilithread=10, kikurage=19, benishoga=14, kimchi=35, pork=30, yolk=20,
                 gim=6, scallion=10)
FIXED_TRIS = 9800


def read_dishes():
    text = open(os.path.join(ROOT, "shared", "dishes.js"), encoding="utf8").read()
    found = re.findall(r'id:\s*"(\w+)".*?toppings:\s*\[(.*?)\]', text, flags=re.S)
    return [(dish, re.findall(r'"(\w+)"', tops)) for dish, tops in found]


def empty(name):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_size = 0.03
    bpy.context.scene.collection.objects.link(obj)
    return obj


def afloat_spots(rng, count, dish_spec, own, shape, heights):
    """Free places on the broth or on the noodles for loose scallion rings."""
    limit = shape.surface_r / MM - 12.0
    spots = []
    tries = 0
    while len(spots) < count and tries < 4000:
        tries += 1
        radius = limit * math.sqrt(rng.uniform(0.02, 1.0))
        angle = rng.uniform(0, 2 * math.pi)
        x, y = radius * math.cos(angle), radius * math.sin(angle)
        clear = all(
            math.hypot(x - spec["at"][0], y - spec["at"][1]) > FOOTPRINT[name] + 3.0
            for spec, name in zip(dish_spec["toppings"], dish_spec["names"])
            if spec is not own
        )
        if clear and all(math.hypot(x - sx, y - sy) > 7.0 for sx, sy, _ in spots):
            spots.append((x, y, max(0.2, heights.top(x, y, 3.0) + 0.3)))
    return spots


LATE = {
    "scallion": lambda spec: 64 * spec.get("args", {}).get("count", 26) + 80 * spec.get("afloat", 0),
    "peanut": lambda spec: 36 * spec.get("args", {}).get("count", 30),
}


def resting_height(spec, heights):
    """`z` is absolute; `on` rests the topping that far above whatever noodles lie under it."""
    if "on" in spec:
        return max(-2.0, heights.top(spec["at"][0], spec["at"][1], spec.get("reach", 7.0))) + spec["on"]
    return spec.get("z", 0.0)


def topping_mesh(name, spec, order, shape, dish_spec, heights):
    label = f"top_{order}_{name}"
    if name in TRIPO:
        mesh, pivot = tripo.asset(name)
        obj = bpy.data.objects.new(label, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return obj, pivot
    at = spec["at"]
    args = dict(spec.get("args", {}))
    seed = dish_spec["seed"] * 100 + order
    if name == "peanut":
        mince = next((s for s, n in zip(dish_spec["toppings"], dish_spec["names"]) if n == "mince"), None)
        own = resting_height(spec, heights)
        heap = resting_height(mince, heights) if mince else -99.0

        def lift(x, y):
            px, py = at[0] + x, at[1] + y
            ground = max(0.0, heights.top(px, py, 2.0))
            if mince:
                d = math.hypot(px - mince["at"][0], py - mince["at"][1])
                size = mince.get("scale", 1.0)
                ground = max(ground, heap + 19.0 * size * max(0.0, 1 - (d / (31.0 * size)) ** 2))
            return ground - own

        args["lift"] = lift
    if name == "scallion" and spec.get("afloat"):
        rng = np.random.default_rng(seed + 7)
        own = resting_height(spec, heights)
        args["afloat"] = [(x - at[0], y - at[1], z - own)
                          for x, y, z in afloat_spots(rng, spec["afloat"], dish_spec, spec, shape, heights)]
    builder, materials = toppings.BUILDERS[name](seed, **args)
    pivot = builder.recenter()
    return builder.build(label, materials, weld=1e-6 if name in ("menma", "butter") else None), pivot


def place_topping(obj, pivot, name, spec, order, shape, heights):
    at = spec["at"]
    base = np.array([at[0], at[1], resting_height(spec, heights)]) * MM
    base[2] += shape.surface_z
    scale = spec.get("scale", 1.0)
    rotation = geo.rot(*spec.get("rot", (0, 0, 0)))
    geo.place(obj, base + rotation @ (pivot * scale), spec.get("rot", (0, 0, 0)), scale)
    obj["topping"] = name
    obj["order"] = order
    obj["bite"] = spec["bite"]
    return obj


def waterline(obj, shape):
    """Where a placed topping sits against the broth and the bowl: lowest and
    highest point in millimetres, the share of its vertices under the surface,
    and how far its worst vertex reaches past the inner wall."""
    co = np.empty(len(obj.data.vertices) * 3, dtype=np.float64)
    obj.data.vertices.foreach_get("co", co)
    world = np.array(obj.matrix_basis)
    p = co.reshape(-1, 3) @ world[:3, :3].T + world[:3, 3]
    z = (p[:, 2] - shape.surface_z) / MM
    inside = p[:, 2] < shape.rim_z
    wall = (np.hypot(p[:, 0], p[:, 1]) - shape.radius_at(p[:, 2]))[inside] / MM
    return dict(low=round(float(z.min()), 1), high=round(float(z.max()), 1), under=round(float((z < 0).mean()), 2),
                wall=round(float(wall.max()), 1) if len(wall) else -99.0)


def tri_count(objects):
    total = 0
    for obj in objects:
        if obj.type == "MESH":
            total += sum(len(p.vertices) - 2 for p in obj.data.polygons)
    return total


def build_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    tex.set_output(os.path.join(HERE, "build", "textures"))
    dishes = read_dishes()
    report = {}
    for index, (dish, names) in enumerate(dishes):
        spec = LAYOUT[dish]
        if len(spec["toppings"]) != len(names):
            raise RuntimeError(f"{dish}: layout has {len(spec['toppings'])} toppings, shared/dishes.js lists {len(names)}")
        spec["names"] = names
        root = empty(f"dish_{dish}")
        root.location = ((index - 2) * 0.30, 0, 0)
        root["dish"] = dish
        bowl_obj, shape = bowl.build_bowl(dish)
        broth = bowl.build_broth(dish, shape)
        made = {}
        for order, (name, placement) in enumerate(zip(names, spec["toppings"]), start=1):
            if name not in LATE:
                made[order] = topping_mesh(name, placement, order, shape, spec, None)
        reserve = sum(LATE[n](p) + 40 for n, p in zip(names, spec["toppings"]) if n in LATE)
        budget = TRI_BUDGET - 300 - tri_count([bowl_obj, broth, *(obj for obj, _ in made.values())]) - reserve
        nest, heights = noodles.build_noodles(dish, shape, spec["noodles"], spec["seed"], budget=min(budget, 27000))
        tops = {}
        for order, (name, placement) in enumerate(zip(names, spec["toppings"]), start=1):
            obj, pivot = made[order] if order in made else topping_mesh(name, placement, order, shape, spec, heights)
            tops[order] = place_topping(obj, pivot, name, placement, order, shape, heights)
        parts = [bowl_obj, broth, nest] + [tops[k] for k in sorted(tops)]
        for part in parts:
            geo.set_parent(part, root)
        root["surface"] = round(shape.surface_z, 5)
        root["rim"] = round(shape.rim_z, 5)
        report[dish] = dict(
            triangles=tri_count(parts),
            diameter=round(shape.outer_r * 2, 4),
            height=round(shape.rim_z, 4),
            surface=round(shape.surface_z, 4),
            surface_radius=round(shape.surface_r, 4),
            strands=nest["strands"],
            detail=nest["detail"],
            parts={p.name: tri_count([p]) for p in parts},
            waterline={
                tops[k].name: dict(waterline(tops[k], shape), nest=round(heights.top(*spec["toppings"][k - 1]["at"], 6.0), 1))
                for k in sorted(tops)
            },
        )
    sticks = utensils.build_chopsticks()
    sticks.location = (-0.2, -0.26, 0.02)
    spoon = utensils.build_renge()
    spoon.location = (0.0, -0.26, 0.02)
    clump = noodles.build_clump()
    clump.location = (0.2, -0.26, 0.04)
    for k, pose in enumerate(utensils.HANDS):
        hand = utensils.build_hand(pose)
        hand.location = (-0.5 + 0.3 * k, -0.6, 0.02)
        report[pose] = dict(triangles=tri_count([hand]))
    report["chopsticks"] = dict(triangles=tri_count(sticks.children))
    report["renge"] = dict(triangles=tri_count([spoon]))
    report["noodle_clump"] = dict(triangles=tri_count([clump]))
    return report


def clean_names(path):
    """Blender makes object names unique with .001 suffixes. The contract wants
    every dish to hold children literally named bowl, broth, noodles, top_N_x."""
    data = open(path, "rb").read()
    magic, version, _ = struct.unpack_from("<III", data, 0)
    length, kind = struct.unpack_from("<II", data, 12)
    gltf = json.loads(data[20 : 20 + length].decode("utf8"))
    rest = data[20 + length :]
    for node in gltf.get("nodes", []):
        if "name" in node:
            node["name"] = re.sub(r"\.\d{3}$", "", node["name"])
    for mesh in gltf.get("meshes", []):
        if "name" in mesh:
            mesh["name"] = re.sub(r"\.\d{3}$", "", mesh["name"])
    gltf.setdefault("asset", {})["generator"] = "bambi-ramen tools/blender/ramen/build.py"
    body = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf8")
    body += b" " * ((4 - len(body) % 4) % 4)
    total = 12 + 8 + len(body) + len(rest)
    with open(path, "wb") as handle:
        handle.write(struct.pack("<III", magic, version, total))
        handle.write(struct.pack("<II", len(body), kind))
        handle.write(body)
        handle.write(rest)


def export():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT,
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=90,
        export_extras=True,
        export_apply=True,
        export_animations=False,
        export_yup=True,
    )
    clean_names(OUT)


def main():
    report = build_scene()
    export()
    failed = False
    for name, info in report.items():
        line = f"{name:13s} {info['triangles']:6d} tris"
        if "diameter" in info:
            line += f"  d={info['diameter']:.3f} h={info['height']:.3f} surface={info['surface']:.3f}"
            if info["triangles"] > TRI_BUDGET:
                failed = True
                line += "  OVER BUDGET"
        print("RAMEN", line)
        if "strands" in info:
            print("RAMEN     ", f"{info['strands']} strands, detail {info['detail']}, surface radius {info['surface_radius']:.4f}")
        for part, count in info.get("parts", {}).items():
            level = info.get("waterline", {}).get(part)
            note = (f"  z {level['low']:6.1f}..{level['high']:5.1f} mm, {level['under'] * 100:3.0f}% under, "
                    f"nest {level['nest']:5.1f}, past wall {level['wall']:5.1f}") if level else ""
            print("RAMEN     ", f"{part:22s} {count:6d}{note}")
    print("RAMEN", "wrote", OUT, f"{os.path.getsize(OUT) / 1e6:.2f} MB")
    with open(os.path.join(HERE, "build", "report.json"), "w", encoding="utf8") as handle:
        json.dump(report, handle, indent=1)
    if failed:
        raise SystemExit("a dish is over the 45k triangle budget")


if __name__ == "__main__":
    main()
