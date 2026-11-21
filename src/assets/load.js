import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { contract } from "../config.js";
import { LAZY_MODELS } from "./lazy.js";

const GLB_MAGIC = 0x46546c67;
const GUESS_BYTES = 4_000_000;

/* global __MODEL_FILES__, __MODEL_BYTES__ */
const SHIPPED = new Set(typeof __MODEL_FILES__ === "undefined" ? [] : __MODEL_FILES__);
/** Each shipped file's size, so progress counts real bytes before a response says how many. */
const BYTES = typeof __MODEL_BYTES__ === "undefined" ? {} : __MODEL_BYTES__;
/** Files in flight at once. Two keep the line full while each one lands early enough to be parsed as the next comes in. */
const LANES = 2;

/**
 * The file a model is read from on a tier. The low tier takes the lighter
 * `<name>_low.glb` beside a model when the build shipped one.
 */
export function modelPath(name, tier) {
  const path = contract.models[name];
  const light = path.replace(/\.glb$/, "_low.glb");
  return tier === "low" && SHIPPED.has(light.split("/").pop()) ? light : path;
}

async function download(url, report) {
  const response = await fetch(url);
  if (!response.ok) return null;
  const type = response.headers.get("content-type") ?? "";
  if (type.includes("text/html")) return null;
  const total = Number(response.headers.get("content-length")) || 0;
  report(0, total);
  if (!response.body) {
    const buffer = await response.arrayBuffer();
    report(buffer.byteLength, buffer.byteLength);
    return buffer;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    report(loaded, Math.max(total, loaded));
  }
  const bytes = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  report(loaded, loaded);
  if (loaded < 12 || new DataView(bytes.buffer).getUint32(0, true) !== GLB_MAGIC)
    return null;
  return bytes.buffer;
}

const TEXTURE_SLOTS = ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap"];

/** Frees the GPU side of a loaded model that nothing draws any more. */
export function disposeModel(model) {
  model.scene.traverse((node) => {
    node.geometry?.dispose();
    for (const material of [node.material].flat()) {
      if (!material) continue;
      for (const slot of TEXTURE_SLOTS) material[slot]?.dispose();
      material.dispose();
    }
  });
}

/**
 * Loads the GLBs named in contract.models as they ship for `tier`.
 * `onProgress` gets { fraction 0..1, loadedBytes, totalBytes, stage } from real
 * byte counts. A missing or broken file is an error that names the file.
 * `have` is an earlier result: a model already read from the same file is kept.
 * `only` names the models to read; without it, all but the lazy ones.
 */
export async function loadModels({
  onProgress = () => {},
  base = "/",
  tier = "high",
  have = {},
  only = Object.keys(contract.models).filter((name) => !LAZY_MODELS.includes(name)),
} = {}) {
  const paths = Object.fromEntries(only.map((name) => [name, modelPath(name, tier)]));
  const names = Object.keys(paths).filter((name) => have[name]?.path !== paths[name]);
  if (!names.length) return have;
  const bytes = Object.fromEntries(names.map((name) => [name, [0, 0]]));
  let parsed = 0;
  function emit(stage) {
    let loaded = 0;
    let total = 0;
    for (const [name, [got, size]] of Object.entries(bytes)) {
      loaded += got;
      total += size || BYTES[paths[name].split("/").pop()] || GUESS_BYTES;
    }
    const fraction =
      0.86 * (total ? loaded / total : 0) + 0.14 * (parsed / names.length);
    onProgress({
      fraction: Math.min(1, fraction),
      loadedBytes: loaded,
      totalBytes: total,
      stage,
    });
  }

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const root = base.replace(/\/$/, "");
  const models = { ...have };
  const missing = [];
  // Files come in order, `LANES` at a time, and each is parsed as soon as it
  // is in, one at a time, while the next ones still download.
  let parsing = Promise.resolve();
  let next = 0;
  async function lane() {
    while (next < names.length) {
      const name = names[next++];
      const buffer = await download(root + paths[name], (loaded, total) => {
        bytes[name] = [loaded, total];
        emit("download");
      }).catch(() => null);
      if (!buffer) {
        missing.push(name);
        continue;
      }
      parsing = parsing.then(async () => {
        if (missing.length) return;
        const begun = performance.now();
        const gltf = await loader.parseAsync(buffer, root + "/models/");
        performance.measure(`parse ${name}`, { start: begun });
        models[name] = { scene: gltf.scene, animations: gltf.animations, path: paths[name] };
        parsed++;
        emit("parse");
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
  }
  await Promise.all(Array.from({ length: Math.min(LANES, names.length) }, lane));
  await parsing;
  if (missing.length)
    throw new Error(
      "필수 3D 모델을 불러오지 못했습니다: " +
        missing.map((name) => paths[name]).join(", "),
    );
  return models;
}
