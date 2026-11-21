#!/usr/bin/env node
// Derives the phone file <name>_low.glb from a shipped <name>.glb: every WebP
// texture is shrunk and re-encoded, the meshes thinned except those a recipe
// keeps whole, and the result packed by gltfpack with the flags of
// `npm run pack`. Node names, materials and extras stay, so the game and
// check-assets read it as the same model.
// Usage: node tools/make-low.mjs [alley yatai ramen]   (needs cwebp on PATH)
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { copyToDocument } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";

const root = fileURLToPath(new URL("..", import.meta.url));

/**
 * How each phone file is made. `scale` shrinks every texture side and `most`
 * caps it in pixels; `quality` is the WebP quality (normal maps get 10 more).
 * `ratio` is the share of triangles gltfpack aims to keep and `error` how far,
 * as a share of the mesh's size, a thinned surface may move. Meshes of the
 * nodes named in `keep` (a trailing * matches a prefix) are put back whole
 * afterwards: lettering and window bars come apart at any ratio.
 */
export const LOW_RECIPES = {
  alley: { scale: 0.5, most: 512, quality: 70, ratio: 0.25, error: 0.01, keep: ["dress_*", "bldg_*", "prop_bicycle", "ground_details", "wires"] },
  yatai: { scale: 0.5, most: 512, quality: 70, ratio: 0.25, error: 0.01, keep: [] },
  ramen: { scale: 0.5, most: 512, quality: 75, ratio: 0.5, error: 0.005, keep: [] },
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

const kept = (name, keep) =>
  keep.some((pattern) => (pattern.endsWith("*") ? name.startsWith(pattern.slice(0, -1)) : name === pattern));

async function makeLow(io, name) {
  const recipe = LOW_RECIPES[name];
  if (!recipe) throw Error("no low recipe for " + name + "; known: " + Object.keys(LOW_RECIPES).join(", "));
  const source = join(root, "public/models", name + ".glb");
  const target = join(root, "public/models", name + "_low.glb");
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

    // gltfpack thins every mesh, then the kept ones are copied back from the
    // textured original by node name, and gltfpack packs the whole as `npm run pack` does.
    for (const extension of model.listExtensionsUsed())
      if (extension.extensionName === "EXT_meshopt_compression") extension.dispose();
    const textured = join(work, "textured.glb");
    const thinned = join(work, "thinned.glb");
    const plain = join(work, "plain.glb");
    await io.write(textured, document);
    const pack = (input, output, extra) =>
      execFileSync(
        join(root, "node_modules/.bin/gltfpack"),
        [...extra, "-kn", "-km", "-ke", "-kv", "-vpf", "-vtf", "-i", input, "-o", output],
        { stdio: ["ignore", "ignore", "inherit"] },
      );
    pack(textured, thinned, ["-si", String(recipe.ratio), "-se", String(recipe.error)]);
    const thin = await io.read(thinned);
    const original = new Map(model.listNodes().map((node) => [node.getName(), node]));
    const materials = new Map(thin.getRoot().listMaterials().map((material) => [material.getName(), material]));
    const copies = [];
    for (const node of thin.getRoot().listNodes()) {
      const source = original.get(node.getName())?.getMesh();
      if (!node.getMesh() || !source || !kept(node.getName(), recipe.keep)) continue;
      const copied = copyToDocument(thin, document, [source]);
      const mesh = copied.get(source);
      for (const primitive of mesh.listPrimitives()) {
        const own = materials.get(primitive.getMaterial()?.getName());
        if (own) primitive.setMaterial(own);
      }
      node.setMesh(mesh);
      copies.push(...copied.values());
    }
    // The kept meshes wear the thinned file's materials; the copies of materials and textures go.
    for (const type of ["Material", "Texture"])
      for (const property of copies)
        if (property.propertyType === type && !property.isDisposed())
          if (property.listParents().every((parent) => parent.propertyType === "Root")) property.dispose();
    const [buffer, ...copiedBuffers] = thin.getRoot().listBuffers();
    for (const accessor of thin.getRoot().listAccessors()) accessor.setBuffer(buffer);
    for (const extra of copiedBuffers) extra.dispose();
    await io.write(plain, thin);
    pack(plain, target, ["-cc"]);
    const mb = (path) => (statSync(path).size / 1e6).toFixed(2) + " MB";
    console.log(`${name}_low.glb  ${mb(source)} -> ${mb(target)}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
for (const name of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(LOW_RECIPES)) await makeLow(io, name);
