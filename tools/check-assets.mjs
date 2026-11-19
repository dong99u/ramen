#!/usr/bin/env node
// Checks every GLB in public/models against shared/contract.json.
// Usage: node tools/check-assets.mjs [alley yatai owner guest ramen]
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const contract = JSON.parse(
  readFileSync(root + "shared/contract.json", "utf8"),
);
const budgets = {
  alley: { triangles: 400_000, megabytes: 14 },
  yatai: { triangles: 320_000, megabytes: 12 },
  owner: { triangles: 70_000, megabytes: 7 },
  guest: { triangles: 70_000, megabytes: 7 },
  ramen: { triangles: 280_000, megabytes: 9 },
};

function readGlb(path) {
  const file = readFileSync(path);
  if (file.readUInt32LE(0) !== 0x46546c67) throw Error("not a GLB");
  const length = file.readUInt32LE(12);
  return JSON.parse(file.subarray(20, 20 + length).toString("utf8"));
}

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

function check(name) {
  const problems = [];
  const path = root + "public" + contract.models[name];
  if (!existsSync(path)) return { name, problems: ["missing file " + path] };
  const gltf = readGlb(path);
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
    for (const [clip, rule] of Object.entries(contract.clips[role])) {
      if (!clips.has(clip)) problems.push("missing clip " + clip);
      else if (rule.duration) {
        const animation = gltf.animations.find((item) => item.name === clip);
        const end = Math.max(
          ...animation.samplers.map(
            (sampler) => gltf.accessors[sampler.input].max[0],
          ),
        );
        if (Math.abs(end - rule.duration) > 0.15)
          problems.push(
            "clip " + clip + " lasts " + end.toFixed(2) + "s, contract says " + rule.duration,
          );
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
  if (kind === "alley" || kind === "yatai") {
    for (const prefix of ["col_", "light_"])
      if (![...nodes].some((node) => node?.startsWith(prefix)))
        problems.push("no nodes with prefix " + prefix);
    for (const node of gltf.nodes ?? [])
      if (node.name?.startsWith("light_") && !node.extras?.color)
        problems.push(node.name + " has no extras.color");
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
  const budget = budgets[role];
  if (count > budget.triangles)
    problems.push(count + " triangles, budget " + budget.triangles);
  if (size > budget.megabytes)
    problems.push(size.toFixed(1) + " MB, budget " + budget.megabytes);
  return {
    name,
    problems,
    summary:
      count + " tris, " + size.toFixed(1) + " MB, " + nodes.size + " nodes, " +
      materials.length + " materials, " + clips.size + " clips",
  };
}

const names = process.argv.slice(2).length
  ? process.argv.slice(2)
  : Object.keys(contract.models);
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
