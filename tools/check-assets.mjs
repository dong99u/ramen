#!/usr/bin/env node
// Checks every GLB in public/models against shared/contract.json.
// Usage: node tools/check-assets.mjs [alley yatai owner ramen guest_a guest_b guest_c guest_d props festival park rally demae]
// A name with _low (alley_low, owner_low, guest_a_low, ...) checks the phone file from contract.modelsLow.
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { RALLY } from "../shared/rally.js";
import { colBoxes } from "./col-boxes.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const contract = JSON.parse(
  readFileSync(root + "shared/contract.json", "utf8"),
);
const budgets = {
  alley: { triangles: 400_000, megabytes: 14 },
  yatai: { triangles: 320_000, megabytes: 12 },
  owner: { triangles: 36_000, megabytes: 4, texture: 2048 },
  guest: { triangles: 36_000, megabytes: 4, texture: 2048 },
  ramen: { triangles: 280_000, megabytes: 9 },
  props: { triangles: 60_000, megabytes: 2, texture: 1024 },
  festival: { triangles: 60_000, megabytes: 2, texture: 1024 },
  park: { triangles: 80_000, megabytes: 1, texture: 1024 },
  // The stamp stand is drawn at every place of shared/rally.js: it stays a few hundred triangles and a few kilobytes.
  rally: { triangles: 1_500, megabytes: 0.05, texture: 64 },
  // 데마에: the okamochi in a guest's hand and the lantern at the door. A few hundred triangles each and no picture.
  demae: { triangles: 1_500, megabytes: 0.05, texture: 64 },
};
// The phone files: lighter people, and an alley, cart and ramen with small textures (tools/make-low.mjs).
const lowCharacter = { triangles: 16_000, megabytes: 2, texture: 1024 };
const lowBudgets = {
  alley: { triangles: 240_000, megabytes: 3.5, texture: 512 },
  yatai: { triangles: 120_000, megabytes: 2.5, texture: 512 },
  ramen: { triangles: 200_000, megabytes: 1.5, texture: 512 },
  park: { triangles: 60_000, megabytes: 0.8, texture: 512 },
  owner: lowCharacter,
  guest: lowCharacter,
};
const LOW = "_low";

function readGlb(path) {
  const file = readFileSync(path);
  if (file.readUInt32LE(0) !== 0x46546c67) throw Error("not a GLB");
  const length = file.readUInt32LE(12);
  const gltf = JSON.parse(file.subarray(20, 20 + length).toString("utf8"));
  return { gltf, binary: file.subarray(20 + length + 8) };
}

function webpSize(data) {
  if (data.toString("latin1", 0, 4) !== "RIFF" || data.toString("latin1", 8, 12) !== "WEBP") return null;
  const kind = data.toString("latin1", 12, 16);
  if (kind === "VP8X") return [1 + data.readUIntLE(24, 3), 1 + data.readUIntLE(27, 3)];
  if (kind === "VP8 ") return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff];
  if (kind === "VP8L") {
    const bits = data.readUInt32LE(21);
    return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
  }
  return null;
}

function largestTexture(gltf, binary) {
  let largest = 0;
  for (const image of gltf.images ?? []) {
    const view = gltf.bufferViews[image.bufferView];
    const start = view.byteOffset ?? 0;
    const size = webpSize(binary.subarray(start, start + view.byteLength));
    if (!size) throw Error("image " + image.name + " is not WebP");
    largest = Math.max(largest, ...size);
  }
  return largest;
}

const jointNames = (gltf) =>
  (gltf.skins ?? []).flatMap((skin) => skin.joints.map((index) => gltf.nodes[index].name));
const clipLengths = (gltf) =>
  Object.fromEntries(
    (gltf.animations ?? []).map((clip) => [
      clip.name,
      Math.max(...clip.samplers.map((sampler) => gltf.accessors[sampler.input].max[0])),
    ]),
  );

function triangles(gltf) {
  let total = 0;
  const count = (mesh) => {
    let sum = 0;
    for (const primitive of mesh.primitives) {
      const accessor =
        gltf.accessors[primitive.indices ?? primitive.attributes.POSITION];
      sum += accessor.count / 3;
    }
    return sum;
  };
  for (const node of gltf.nodes ?? [])
    if (node.mesh !== undefined) total += count(gltf.meshes[node.mesh]);
  return Math.round(total);
}

// What each mesh node wears, by its path of node names: per primitive the
// material and base-colour image indices (-1 for none). Repeated paths (five
// dishes' "noodles" sit under different parents, but two siblings may share a
// name) get #2, #3 in file order.
function wardrobe(gltf) {
  const parents = new Map();
  (gltf.nodes ?? []).forEach((node, index) =>
    (node.children ?? []).forEach((child) => parents.set(child, index)),
  );
  const pathOf = (index) => {
    const names = [];
    for (let at = index; at !== undefined; at = parents.get(at)) names.unshift(gltf.nodes[at].name ?? "#" + at);
    return names.join("/");
  };
  const imageOf = (material) => {
    const slot = gltf.materials?.[material]?.pbrMetallicRoughness?.baseColorTexture;
    if (!slot) return -1;
    const texture = gltf.textures[slot.index];
    return texture.extensions?.EXT_texture_webp?.source ?? texture.source ?? -1;
  };
  const dressed = new Map();
  (gltf.nodes ?? []).forEach((node, index) => {
    if (node.mesh === undefined) return;
    let path = pathOf(index);
    for (let n = 2; dressed.has(path); n++) path = pathOf(index) + "#" + n;
    dressed.set(
      path,
      gltf.meshes[node.mesh].primitives.map((primitive) => ({
        material: primitive.material ?? -1,
        name: gltf.materials?.[primitive.material]?.name ?? "(none)",
        image: imageOf(primitive.material ?? -1),
      })),
    );
  });
  return dressed;
}

// A phone file must dress every node as the full file does: the same
// primitives in the same order, each wearing the same material and showing the
// same base-colour picture. Materials and images are matched one to one by
// first use, so a shrunk copy of a picture or a renumbered material still
// counts as the same, while a node that borrows a same-named material or
// another picture does not.
function wardrobeProblems(full, low) {
  const problems = [];
  const mine = wardrobe(low);
  const pairs = { material: [new Map(), new Map()], image: [new Map(), new Map()] };
  const bind = ([there, back], a, b) => {
    if (a === -1 || b === -1) return a === b;
    if (there.has(a) || back.has(b)) return there.get(a) === b;
    there.set(a, b);
    back.set(b, a);
    return true;
  };
  for (const [path, wanted] of wardrobe(full)) {
    const worn = mine.get(path);
    mine.delete(path);
    if (!worn) problems.push(path + " has no mesh in the phone file");
    else if (worn.length !== wanted.length)
      problems.push(path + " has " + worn.length + " primitives, the full file " + wanted.length);
    else
      wanted.forEach((want, i) => {
        const wear = worn[i];
        if (wear.name !== want.name)
          problems.push(path + " primitive " + i + " wears " + wear.name + ", the full file " + want.name);
        else if (!bind(pairs.material, want.material, wear.material))
          problems.push(path + " primitive " + i + " wears " + wear.name + " #" + wear.material + ", which does not pair one to one with the full file's #" + want.material);
        else if (!bind(pairs.image, want.image, wear.image))
          problems.push(path + " primitive " + i + " (" + want.name + ") shows another base-colour picture than the full file");
      });
  }
  for (const path of mine.keys()) problems.push(path + " has a mesh the full file lacks");
  const shown = 6;
  return problems.length > shown
    ? [...problems.slice(0, shown), "... and " + (problems.length - shown) + " more meshes dressed unlike the full file"]
    : problems;
}

function check(given) {
  const problems = [];
  const low = given.endsWith(LOW);
  const name = low ? given.slice(0, -LOW.length) : given;
  const file = (low ? contract.modelsLow : contract.models)[name];
  if (!file) return { name: given, problems: ["unknown model " + given] };
  const path = root + "public" + file;
  if (!existsSync(path)) return { name: given, problems: ["missing file " + path] };
  const { gltf, binary } = readGlb(path);
  const nodes = new Set((gltf.nodes ?? []).map((node) => node.name));
  const materials = (gltf.materials ?? []).map((material) => material.name);
  const clips = new Set((gltf.animations ?? []).map((clip) => clip.name));
  const role = name.startsWith("guest") ? "guest" : name;
  const kind = role === "owner" || role === "guest" ? "character" : name;
  const spec = contract.nodes[kind];

  for (const required of spec.required ?? [])
    if (!nodes.has(required)) problems.push("missing node " + required);
  if (kind === "character") {
    const joints = new Set(
      (gltf.skins ?? []).flatMap((skin) =>
        skin.joints.map((index) => gltf.nodes[index].name),
      ),
    );
    for (const bone of spec.bones)
      if (!joints.has(bone)) problems.push("missing bone " + bone);
    for (const socket of Object.keys(spec.sockets))
      if (!nodes.has(socket)) problems.push("missing socket " + socket);
    const parents = new Map();
    (gltf.nodes ?? []).forEach((node, index) =>
      (node.children ?? []).forEach((child) => parents.set(child, index)),
    );
    // The contract bone a node moves with: itself, or the nearest one above a finger, twist bone or Spine1.
    const boneOf = (index) => {
      for (let at = index; at !== undefined; at = parents.get(at))
        if (spec.bones.includes(gltf.nodes[at].name)) return gltf.nodes[at].name;
      return gltf.nodes[index].name;
    };
    for (const [clip, rule] of Object.entries(contract.clips[role])) {
      if (!clips.has(clip)) {
        problems.push("missing clip " + clip);
        continue;
      }
      const animation = gltf.animations.find((item) => item.name === clip);
      const end = Math.max(
        ...animation.samplers.map(
          (sampler) => gltf.accessors[sampler.input].max[0],
        ),
      );
      if (rule.duration && Math.abs(end - rule.duration) > 0.15)
        problems.push(
          "clip " + clip + " lasts " + end.toFixed(2) + "s, contract says " + rule.duration,
        );
      if (end < 0.2) problems.push("clip " + clip + " has no length");
      for (const [mark, moments] of Object.entries(rule.marks ?? {}))
        for (const moment of [moments].flat())
          if (!(moment > 0 && moment <= end + 1e-3))
            problems.push(
              "clip " + clip + " marks " + mark + " at " + moment + "s, outside its " + end.toFixed(2) + "s",
            );
      if (rule.aim && rule.aim.length !== [rule.marks?.hits ?? []].flat().length)
        problems.push("clip " + clip + " has " + rule.aim.length + " aim points for its hits");
      if (rule.layer) {
        const parts = rule.layer.split("+");
        for (const part of parts)
          if (!spec.layers?.[part]) problems.push("clip " + clip + " names unknown layer " + part);
        const owned = new Set(parts.flatMap((part) => spec.layers?.[part] ?? []));
        const moved = new Set(animation.channels.map((channel) => boneOf(channel.target.node)));
        for (const bone of moved)
          if (!owned.has(bone))
            problems.push("clip " + clip + " is layered on " + rule.layer + " but moves " + bone);
        for (const bone of owned)
          if (!moved.has(bone))
            problems.push("clip " + clip + " is layered on " + rule.layer + " but has no track for " + bone);
        if (animation.channels.some((channel) => channel.target.path !== "rotation"))
          problems.push("clip " + clip + " is layered but carries more than rotations");
      }
    }
    const targets = new Set(
      (gltf.meshes ?? []).flatMap((mesh) => mesh.extras?.targetNames ?? []),
    );
    for (const morph of spec.morphs)
      if (!targets.has(morph)) problems.push("missing morph target " + morph);
    if (role === "guest" && !nodes.has(contract.guestLooks.scarfMesh))
      problems.push("missing scarf mesh " + contract.guestLooks.scarfMesh);
  }
  if (kind === "props") {
    const joints = new Set(jointNames(gltf));
    for (const bone of spec.bones)
      if (!joints.has(bone)) problems.push("missing bone " + bone);
    const targets = new Set(
      (gltf.meshes ?? []).flatMap((mesh) => mesh.extras?.targetNames ?? []),
    );
    for (const morph of spec.morphs)
      if (!targets.has(morph)) problems.push("missing morph target " + morph);
    const lengths = clipLengths(gltf);
    for (const [clip, rule] of Object.entries(spec.clips)) {
      if (lengths[clip] === undefined) problems.push("missing clip " + clip);
      else if (Math.abs(lengths[clip] - rule.duration) > 0.15)
        problems.push(
          "clip " + clip + " lasts " + lengths[clip].toFixed(2) + "s, contract says " + rule.duration,
        );
    }
  }
  if (kind === "alley" || kind === "yatai" || kind === "festival" || kind === "park") {
    for (const prefix of ["col_", "light_"])
      if (![...nodes].some((node) => node?.startsWith(prefix)))
        problems.push("no nodes with prefix " + prefix);
    for (const node of gltf.nodes ?? [])
      if (node.name?.startsWith("light_") && !node.extras?.color)
        problems.push(node.name + " has no extras.color");
  }
  if (kind === "rally") {
    // The page and the tests place the stand's collider from shared/rally.js: the model's own box must be that box.
    const box = standBoxes.find((item) => item.name === "col_stamp_stand");
    const want = { minX: -RALLY.box.width / 2, maxX: RALLY.box.width / 2, minY: 0, maxY: RALLY.box.height, minZ: -RALLY.box.depth / 2, maxZ: RALLY.box.depth / 2 };
    for (const [side, value] of Object.entries(want))
      if (!box || Math.abs(box[side] - value) > 0.005)
        problems.push("col_stamp_stand " + side + " is " + box?.[side]?.toFixed(3) + ", shared/rally.js RALLY.box says " + value);
    if ((gltf.meshes ?? []).reduce((sum, mesh) => sum + mesh.primitives.length, 0) > 4)
      problems.push("more than three drawn primitives: every stand in view costs that many draw calls");
  }
  if (kind === "demae") {
    // Ten guests may each carry one: the box in a hand is one draw call, the lantern at the door two.
    const drawn = Object.fromEntries((gltf.nodes ?? []).filter((node) => node.mesh !== undefined).map((node) => [node.name, gltf.meshes[node.mesh].primitives.length]));
    if (drawn.okamochi !== 1) problems.push("okamochi has " + drawn.okamochi + " primitives: every box in a hand should cost one draw call");
    if (!(drawn.demae_lantern <= 2)) problems.push("demae_lantern has " + drawn.demae_lantern + " primitives, more than two");
    if ((gltf.images ?? []).length) problems.push("demae.glb carries a picture: its colours are vertex colours");
  }
  if (kind === "ramen")
    for (const node of gltf.nodes ?? []) {
      if (!node.name?.startsWith("dish_")) continue;
      const children = (node.children ?? []).map(
        (index) => gltf.nodes[index].name,
      );
      for (const part of ["bowl", "broth", "noodles"])
        if (!children.some((child) => child === part || child.startsWith(part + ".")))
          problems.push(node.name + " lacks child " + part);
      if (!children.some((child) => child.startsWith("top_")))
        problems.push(node.name + " has no toppings");
      for (const index of node.children ?? []) {
        const child = gltf.nodes[index];
        if (child.name.startsWith("top_") && !Number.isInteger(child.extras?.bite))
          problems.push(node.name + "/" + child.name + " has no integer extras.bite");
      }
    }

  const known = Object.keys(contract.materials.names);
  for (const material of materials) {
    const ok = known.some((key) =>
      key.endsWith("*") ? material?.startsWith(key.slice(0, -1)) : material === key,
    );
    if (!ok) problems.push("material not in contract: " + material);
  }

  const size = statSync(path).size / 1e6;
  const count = triangles(gltf);
  const budget = low ? lowBudgets[role] : budgets[role];
  if (count > budget.triangles)
    problems.push(count + " triangles, budget " + budget.triangles);
  if (size > budget.megabytes)
    problems.push(size.toFixed(1) + " MB, budget " + budget.megabytes);
  let texture = "";
  if (budget.texture) {
    const largest = largestTexture(gltf, binary);
    texture = ", textures up to " + largest + " px";
    if (largest > budget.texture)
      problems.push("a " + largest + " px texture, budget " + budget.texture);
  }
  if (low && existsSync(root + "public" + contract.models[name])) {
    const full = readGlb(root + "public" + contract.models[name]).gltf;
    problems.push(...wardrobeProblems(full, gltf));
    if (jointNames(full).join() !== jointNames(gltf).join())
      problems.push("joints differ from " + contract.models[name]);
    const mine = clipLengths(gltf);
    for (const [clip, length] of Object.entries(clipLengths(full)))
      if (Math.abs((mine[clip] ?? -1) - length) > 1e-3)
        problems.push("clip " + clip + " differs from " + contract.models[name]);
  }
  return {
    name: given,
    problems,
    summary:
      count + " tris, " + size.toFixed(1) + " MB, " + nodes.size + " nodes, " +
      materials.length + " materials, " + clips.size + " clips" + texture,
  };
}

const names = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
      ...Object.keys(contract.models),
      ...Object.keys(contract.modelsLow ?? {}).map((name) => name + LOW),
    ];
const standBoxes = names.includes("rally") && existsSync(root + "public" + contract.models.rally) ? await colBoxes("rally") : [];
let failed = false;
for (const name of names) {
  const result = check(name);
  if (result.problems.length) failed = true;
  console.log(
    (result.problems.length ? "FAIL " : "PASS ") + name + (result.summary ? "  " + result.summary : ""),
  );
  for (const problem of result.problems) console.log("  - " + problem);
}
process.exit(failed ? 1 : 0);
