// Prints the col_ boxes of a GLB as world-space upright boxes. Usage: node tools/col-boxes.mjs alley yatai festival
import { NodeIO, getBounds } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

/** The col_ boxes of public/models/<name>.glb: [{ name, minX, maxX, minY, maxY, minZ, maxZ }]. */
export async function colBoxes(name) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const doc = await io.read(root + "public/models/" + name + ".glb");
  const boxes = [];
  for (const node of doc.getRoot().listNodes()) {
    if (!node.getName().startsWith("col_") || !node.getMesh()) continue;
    const { min, max } = getBounds(node);
    boxes.push({ name: node.getName(), minX: min[0], maxX: max[0], minY: min[1], maxY: max[1], minZ: min[2], maxZ: max[2] });
  }
  return boxes;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  for (const name of process.argv.slice(2))
    for (const box of await colBoxes(name)) console.log(name, JSON.stringify(box, (key, value) => (typeof value === "number" ? Math.round(value * 1000) / 1000 : value)));
