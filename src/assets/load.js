import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { contract } from "../config.js";

const GLB_MAGIC = 0x46546c67;
const GUESS_BYTES = 4_000_000;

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

/**
 * Loads every GLB named in contract.models. `onProgress` gets
 * { fraction 0..1, loadedBytes, totalBytes, stage } from real byte counts.
 * A missing or broken file is an error that names the file.
 */
export async function loadModels({ onProgress = () => {}, base = "/" } = {}) {
  const names = Object.keys(contract.models);
  const bytes = Object.fromEntries(names.map((name) => [name, [0, 0]]));
  let parsed = 0;
  function emit(stage) {
    let loaded = 0;
    let total = 0;
    for (const [got, size] of Object.values(bytes)) {
      loaded += got;
      total += size || GUESS_BYTES;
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
  const buffers = await Promise.all(
    names.map((name) =>
      download(root + contract.models[name], (loaded, total) => {
        bytes[name] = [loaded, total];
        emit("download");
      }).catch(() => null),
    ),
  );

  const missing = names.filter((_, i) => !buffers[i]);
  if (missing.length)
    throw new Error(
      "필수 3D 모델을 불러오지 못했습니다: " +
        missing.map((name) => contract.models[name]).join(", "),
    );

  const models = {};
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    const gltf = await loader.parseAsync(buffers[i], root + "/models/");
    models[name] = { scene: gltf.scene, animations: gltf.animations };
    parsed++;
    emit("parse");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return models;
}
