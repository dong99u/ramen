"""Reads and rewrites the JSON chunk of a GLB, for fixes the Blender exporter has no switch for."""

import json
import struct


def read(path):
    data = open(path, "rb").read()
    magic, version, _ = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF":
        raise RuntimeError(path + " is not a GLB")
    length, kind = struct.unpack_from("<I4s", data, 12)
    document = json.loads(data[20:20 + length].decode("utf8"))
    return document, data[20 + length:]


def write(path, document, rest):
    body = json.dumps(document, separators=(",", ":"), ensure_ascii=False).encode("utf8")
    body += b" " * (-len(body) % 4)
    total = 12 + 8 + len(body) + len(rest)
    with open(path, "wb") as handle:
        handle.write(struct.pack("<4sII", b"glTF", 2, total))
        handle.write(struct.pack("<I4s", len(body), b"JSON"))
        handle.write(body)
        handle.write(rest)


def keep_channels(document, clip, allowed):
    """Leaves only the channels of `clip` that drive a node named in `allowed`."""
    nodes = document["nodes"]
    for animation in document.get("animations", []):
        if animation["name"] != clip:
            continue
        channels = [c for c in animation["channels"] if nodes[c["target"]["node"]].get("name") in allowed]
        used = sorted({c["sampler"] for c in channels})
        remap = {old: new for new, old in enumerate(used)}
        animation["samplers"] = [animation["samplers"][i] for i in used]
        for channel in channels:
            channel["sampler"] = remap[channel["sampler"]]
        animation["channels"] = channels
        return len(channels)
    raise RuntimeError("no clip named " + clip)


def drop_paths(document, paths, keep=()):
    """Drops translation or scale channels everywhere except on the nodes in `keep`."""
    nodes = document["nodes"]
    for animation in document.get("animations", []):
        channels = [
            c for c in animation["channels"]
            if c["target"]["path"] not in paths or nodes[c["target"]["node"]].get("name") in keep
            or nodes[c["target"]["node"]].get("name", "").startswith(tuple(k for k in keep if k.endswith(".")))
        ]
        used = sorted({c["sampler"] for c in channels})
        remap = {old: new for new, old in enumerate(used)}
        animation["samplers"] = [animation["samplers"][i] for i in used]
        for channel in channels:
            channel["sampler"] = remap[channel["sampler"]]
        animation["channels"] = channels


def compact(document, rest):
    """Rebuilds the binary chunk with only the accessors and buffer views something still uses."""
    length, _ = struct.unpack_from("<I4s", rest, 0)
    blob = rest[8:8 + length]
    used = set()
    for mesh in document.get("meshes", []):
        for primitive in mesh["primitives"]:
            used.update(primitive["attributes"].values())
            if "indices" in primitive:
                used.add(primitive["indices"])
            for target in primitive.get("targets", []):
                used.update(target.values())
    for skin in document.get("skins", []):
        if "inverseBindMatrices" in skin:
            used.add(skin["inverseBindMatrices"])
    for animation in document.get("animations", []):
        for sampler in animation["samplers"]:
            used.update((sampler["input"], sampler["output"]))
    order = sorted(used)
    accessor_map = {old: new for new, old in enumerate(order)}
    accessors = [document["accessors"][i] for i in order]

    views = set()
    for accessor in accessors:
        if "bufferView" in accessor:
            views.add(accessor["bufferView"])
        sparse = accessor.get("sparse")
        if sparse:
            views.update((sparse["indices"]["bufferView"], sparse["values"]["bufferView"]))
    for image in document.get("images", []):
        if "bufferView" in image:
            views.add(image["bufferView"])
    packed = bytearray()
    view_map, new_views = {}, []
    for old in sorted(views):
        view = dict(document["bufferViews"][old])
        start = view.get("byteOffset", 0)
        packed += b"\0" * (-len(packed) % 4)
        view["byteOffset"] = len(packed)
        packed += blob[start:start + view["byteLength"]]
        view_map[old] = len(new_views)
        new_views.append(view)
    packed += b"\0" * (-len(packed) % 4)

    for accessor in accessors:
        if "bufferView" in accessor:
            accessor["bufferView"] = view_map[accessor["bufferView"]]
        sparse = accessor.get("sparse")
        if sparse:
            sparse["indices"]["bufferView"] = view_map[sparse["indices"]["bufferView"]]
            sparse["values"]["bufferView"] = view_map[sparse["values"]["bufferView"]]
    for image in document.get("images", []):
        if "bufferView" in image:
            image["bufferView"] = view_map[image["bufferView"]]
    for mesh in document.get("meshes", []):
        for primitive in mesh["primitives"]:
            primitive["attributes"] = {k: accessor_map[v] for k, v in primitive["attributes"].items()}
            if "indices" in primitive:
                primitive["indices"] = accessor_map[primitive["indices"]]
            if "targets" in primitive:
                primitive["targets"] = [{k: accessor_map[v] for k, v in t.items()} for t in primitive["targets"]]
    for skin in document.get("skins", []):
        if "inverseBindMatrices" in skin:
            skin["inverseBindMatrices"] = accessor_map[skin["inverseBindMatrices"]]
    for animation in document.get("animations", []):
        for sampler in animation["samplers"]:
            sampler["input"] = accessor_map[sampler["input"]]
            sampler["output"] = accessor_map[sampler["output"]]
    document["accessors"] = accessors
    document["bufferViews"] = new_views
    document["buffers"][0]["byteLength"] = len(packed)
    return struct.pack("<I4s", len(packed), b"BIN\0") + bytes(packed)
