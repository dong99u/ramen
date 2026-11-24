#!/usr/bin/env node
// Derives the phone file <name>_low.glb from a shipped <name>.glb inside one
// glTF-Transform document: every WebP texture is shrunk and re-encoded, the
// meshes of the nodes a recipe names are simplified where it is safe, and the
// result is packed by gltfpack with the flags of `npm run pack`. Every
// primitive keeps its own material object, and node names and extras stay,
// so the game and check-assets read it as the same model.
// Usage: node tools/make-low.mjs [alley yatai ramen park]   (needs cwebp on PATH)
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO, Primitive } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptSimplifier } from "meshoptimizer";

const root = fileURLToPath(new URL("..", import.meta.url));

/**
 * How each phone file is made. `scale` shrinks every texture side and `most`
 * caps it in pixels; `quality` is the WebP quality (normal maps get 10 more).
 * Only the meshes of the nodes named in `simplify` (a trailing * matches a
 * prefix) are thinned, the rest stay whole: lettering, window bars and small
 * props come apart at any ratio, and colliders must keep their shape. A
 * thinned primitive loses triangles only while a collapse costs at most
 * `error`: a share of the primitive's size, plus weighted changes in normal,
 * vertex colour and UV, so baked shading and texture placement hold. Borders,
 * which include every UV and normal seam, do not move at all. `errors` gives
 * a node its own share: one mesh as wide as the park holds things a hand's
 * width across, which a share of the park's width would flatten.
 */
export const LOW_RECIPES = {
  alley: {
    scale: 0.5, most: 512, quality: 70, error: 0.005,
    simplify: ["backdrop", "bldg_*", "dress_*", "far_*", "gaps", "ground_*", "mouth_details", "pocket_props*"],
  },
  yatai: {
    scale: 0.5, most: 512, quality: 70, error: 0.005,
    simplify: ["cart_*", "counter", "dressing*", "kitchen*", "noren", "stools_*"],
  },
  ramen: {
    scale: 0.5, most: 512, quality: 75, error: 0.005,
    simplify: ["bowl", "broth", "noodles", "noodle_clump", "renge", "hand_*", "stick_*"],
  },
  // The park's phone file is the same park with a thinner ground, yard (hedge, fence, play things), trees
  // and town. Its furniture carries every piece of lettering, and the panda and the elephant are small already.
  park: {
    scale: 0.5, most: 512, quality: 70, error: 0.01, errors: { park_yard: 0.0012, park_town: 0.003 },
    simplify: ["park_ground", "park_yard", "park_trees", "park_town"],
  },
};

export function webpSize(data) {
  const bytes = Buffer.from(data);
  if (bytes.toString("latin1", 0, 4) !== "RIFF" || bytes.toString("latin1", 8, 12) !== "WEBP") return null;
  const kind = bytes.toString("latin1", 12, 16);
  if (kind === "VP8X") return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
  if (kind === "VP8 ") return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  if (kind === "VP8L") {
    const bits = bytes.readUInt32LE(21);
    return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
  }
  return null;
}

const named = (name, patterns) =>
  patterns.some((pattern) => (pattern.endsWith("*") ? name.startsWith(pattern.slice(0, -1)) : name === pattern));
// Per attribute: how many floats it gives the simplifier and how much a change in it costs.
const WEIGHTS = { NORMAL: [3, 0.5], COLOR_0: [4, 1], TEXCOORD_0: [2, 1] };

// New indices for one triangle primitive, or null when nothing can go.
function thinIndices(primitive, error) {
  const position = primitive.getAttribute("POSITION");
  const count = position.getCount();
  const element = [];
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) positions.set(position.getElement(i, element).slice(0, 3), i * 3);
  const used = Object.entries(WEIGHTS).filter(([semantic]) => primitive.getAttribute(semantic));
  const stride = used.reduce((sum, [, [width]]) => sum + width, 0);
  const attributes = new Float32Array(Math.max(1, count * stride));
  const weights = [];
  let offset = 0;
  for (const [semantic, [width, weight]] of used) {
    const accessor = primitive.getAttribute(semantic);
    for (let i = 0; i < count; i++) {
      const value = accessor.getElement(i, element);
      for (let k = 0; k < width; k++) attributes[i * stride + offset + k] = value[k] ?? 1;
    }
    weights.push(...Array(width).fill(weight));
    offset += width;
  }
  const source = primitive.getIndices();
  const indices = source ? Uint32Array.from(source.getArray()) : Uint32Array.from({ length: count }, (_, i) => i);
  const [thinned] = MeshoptSimplifier.simplifyWithAttributes(
    indices, positions, 3, attributes, stride, weights, null, 0, error, ["LockBorder"],
  );
  return thinned.length && thinned.length < indices.length ? thinned : null;
}

const triangles = (primitive) => (primitive.getIndices()?.getCount() ?? primitive.getAttribute("POSITION").getCount()) / 3;

export async function makeLow(io, name, recipe = LOW_RECIPES[name], target = join(root, "public/models", name + "_low.glb")) {
  if (!recipe) throw Error("no low recipe for " + name + "; known: " + Object.keys(LOW_RECIPES).join(", "));
  const source = join(root, "public/models", name + ".glb");
  const work = mkdtempSync(join(tmpdir(), "ramen-low-"));
  try {
    const document = await io.read(source);
    const model = document.getRoot();

    const normals = new Set(model.listMaterials().map((material) => material.getNormalTexture()).filter(Boolean));
    model.listTextures().forEach((texture, n) => {
      const bytes = texture.getImage();
      const size = webpSize(bytes);
      if (!size) throw Error(name + ": texture " + texture.getName() + " is not WebP");
      const longest = Math.max(...size);
      const side = Math.min(recipe.most, Math.round(longest * recipe.scale));
      if (side >= longest) return;
      const [w, h] = size.map((s) => Math.max(4, Math.round((s * side) / longest)));
      const input = join(work, `i${n}.webp`);
      const output = join(work, `o${n}.webp`);
      writeFileSync(input, bytes);
      const quality = normals.has(texture) ? Math.min(100, recipe.quality + 10) : recipe.quality;
      execFileSync("cwebp", ["-quiet", "-mt", "-m", "6", "-q", String(quality), "-resize", String(w), String(h), "-metadata", "none", input, "-o", output]);
      const smaller = readFileSync(output);
      if (smaller.length < bytes.length) texture.setImage(new Uint8Array(smaller));
    });

    // A mesh is thinned only when every node wearing it is named in the recipe;
    // each primitive only gets new indices, so it keeps its material and vertices.
    let before = 0;
    let after = 0;
    for (const mesh of model.listMeshes()) {
      const wearers = mesh.listParents().filter((parent) => parent.propertyType === "Node");
      if (!wearers.length || !wearers.every((node) => named(node.getName(), recipe.simplify))) continue;
      const error = Math.min(...wearers.map((node) => recipe.errors?.[node.getName()] ?? recipe.error));
      for (const primitive of mesh.listPrimitives()) {
        if (primitive.getMode() !== Primitive.Mode.TRIANGLES || primitive.listTargets().length) continue;
        before += triangles(primitive);
        const thinned = thinIndices(primitive, error);
        if (thinned) {
          const indices = document.createAccessor().setType("SCALAR").setArray(thinned);
          primitive.setIndices(indices.setBuffer(model.listBuffers()[0]));
        }
        after += triangles(primitive);
      }
    }

    // gltfpack packs the whole as `npm run pack` packs the full file.
    for (const extension of model.listExtensionsUsed())
      if (extension.extensionName === "EXT_meshopt_compression") extension.dispose();
    const plain = join(work, "plain.glb");
    await io.write(plain, document);
    execFileSync(
      join(root, "node_modules/.bin/gltfpack"),
      ["-cc", "-kn", "-km", "-ke", "-kv", "-vpf", "-vtf", "-i", plain, "-o", target],
      { stdio: ["ignore", "ignore", "inherit"] },
    );
    const mb = (path) => (statSync(path).size / 1e6).toFixed(2) + " MB";   const thinned = before ? `, ${Math.round(before)} -> ${Math.round(after)} triangles thinned` : "";
    console.log(`${name}_low.glb  ${mb(source)} -> ${mb(target)}${thinned}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export async function lowIO() {
  await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready]);
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const io = await lowIO();
  for (const name of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(LOW_RECIPES)) await makeLow(io, name);
}