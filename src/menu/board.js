import * as THREE from "three";
import { dishes } from "../config.js";

export const TITLE_FONT = '"Night Title", "Nanum Myeongjo", "AppleMyungjo", "Noto Serif KR", serif';
const corner = new THREE.Vector3();
const centre = new THREE.Vector3();

function drawPlaque(dish, ink) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 768;
  const context = canvas.getContext("2d");
  context.fillStyle = ink;
  context.textAlign = "center";
  context.textBaseline = "middle";
  const letters = [...dish.name.replace(/\s/g, "")];
  const top = 70;
  const bottom = 560;
  const step = Math.min(104, (bottom - top) / letters.length);
  const size = Math.min(100, step * 0.98);
  context.font = `800 ${size}px ${TITLE_FONT}`;
  const start = top + ((bottom - top) - step * letters.length) / 2 + step / 2;
  letters.forEach((letter, i) => context.fillText(letter, 128, start + i * step));
  context.globalAlpha = 0.85;
  context.fillRect(64, 596, 128, 5);
  context.globalAlpha = 1;
  context.font = `700 54px ${TITLE_FONT}`;
  context.fillText(dish.price, 128, 652);
  context.font = `600 34px ${TITLE_FONT}`;
  context.fillText("원", 128, 708);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function luminance(material) {
  const color = material?.color;
  if (!color) return 0.5;
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
}

/**
 * The five hanging plaques. Names are drawn on a decal over each plaque's
 * front face. State: { hover, selected } dish ids, set from pointer and from
 * the snapshot's visit.dish.
 */
export function createMenuBoard({ world, engine }) {
  const camera = engine.camera;
  const entries = dishes.map((dish) => {
    const mesh = world.plaques[dish.id];
    const meshes = [];
    mesh.traverse((node) => {
      if (node.isMesh) meshes.push(node);
    });
    if (!meshes.length) throw new Error(`menu_${dish.id}에 메시가 없습니다.`);
    const target =
      meshes.find((node) =>
        [node.material].flat().some((material) => material.name.startsWith("M_wood_plaque")),
      ) ?? meshes[0];
    const box = new THREE.Box3();
    for (const node of meshes) {
      if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
      box.union(node.geometry.boundingBox);
    }
    const size = box.getSize(new THREE.Vector3());
    const middle = box.getCenter(new THREE.Vector3());

    const sources = Array.isArray(target.material) ? target.material : [target.material];
    const own = sources.map((material) => {
      const copy = material.clone();
      copy.defines = { ...material.defines };
      copy.name = material.name;
      return copy;
    });
    target.material = Array.isArray(target.material) ? own : own[0];
    const front = own.find((material) => material.name.startsWith("M_wood_plaque")) ?? own[0];
    const dark = luminance(front) < 0.2;
    const texture = drawPlaque(dish, dark ? "#f3e6c8" : "#1d120b");
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(size.x * 0.92, size.y * 0.94),
      new THREE.MeshStandardMaterial({
        map: texture,
        transparent: true,
        roughness: 0.85,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        emissive: dark ? 0xfff0d0 : 0x000000,
        emissiveMap: dark ? texture : null,
        emissiveIntensity: dark ? 0.25 : 0,
      }),
    );
    decal.position.set(middle.x, middle.y, box.max.z + 0.0015);
    decal.name = `menu_label_${dish.id}`;
    target.add(decal);

    return {
      dish,
      mesh: target,
      root: mesh,
      materials: own,
      decal,
      texture,
      rest: mesh.rotation.clone(),
      restPosition: mesh.position.clone(),
      glow: 0,
      lift: 0,
      box,
    };
  });

  let hover = null;
  let selected = null;
  let active = false;

  /** Screen-space pick with a generous radius so the small plaques are easy on a phone. */
  function pick(clientX, clientY) {
    if (!active) return null;
    const rect = engine.canvas.getBoundingClientRect();
    let best = null;
    let bestDistance = Infinity;
    for (const entry of entries) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let behind = false;
      for (let i = 0; i < 8; i++) {
        corner
          .set(
            i & 1 ? entry.box.max.x : entry.box.min.x,
            i & 2 ? entry.box.max.y : entry.box.min.y,
            i & 4 ? entry.box.max.z : entry.box.min.z,
          )
          .applyMatrix4(entry.mesh.matrixWorld)
          .project(camera);
        if (corner.z > 1) behind = true;
        const x = rect.left + ((corner.x + 1) / 2) * rect.width;
        const y = rect.top + ((1 - corner.y) / 2) * rect.height;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      if (behind) continue;
      const pad = Math.max(10, 26 - (maxX - minX) / 2);
      const dx = Math.max(minX - pad - clientX, 0, clientX - maxX - pad);
      const dy = Math.max(minY - pad - clientY, 0, clientY - maxY - pad);
      if (dx > 0 || dy > 0) continue;
      const distance = Math.hypot(clientX - (minX + maxX) / 2, clientY - (minY + maxY) / 2);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = entry.dish.id;
      }
    }
    return best;
  }

  return {
    pick,
    get state() {
      return { hover, selected, active };
    },
    setActive(value) {
      active = value;
      if (!value) hover = null;
    },
    setHover(id) {
      hover = active ? id : null;
    },
    setSelected(id) {
      selected = id;
    },
    screenPoint(id) {
      const entry = entries.find((item) => item.dish.id === id);
      const rect = engine.canvas.getBoundingClientRect();
      entry.box.getCenter(centre).applyMatrix4(entry.mesh.matrixWorld).project(camera);
      return {
        x: rect.left + ((centre.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - centre.y) / 2) * rect.height,
        visible: centre.z < 1,
      };
    },
    update(dt, t) {
      for (const entry of entries) {
        const isSelected = entry.dish.id === selected;
        const isHover = entry.dish.id === hover;
        const want = isSelected ? 1 : isHover ? 0.55 : 0;
        entry.glow += (want - entry.glow) * Math.min(1, dt * 9);
        entry.lift += ((isSelected ? 1 : isHover ? 0.5 : 0) - entry.lift) * Math.min(1, dt * 8);
        for (const material of entry.materials) {
          if (!material.emissive) continue;
          material.emissive.setRGB(1.0, 0.62, 0.28);
          material.emissiveIntensity = entry.glow * 0.7;
        }
        const swing = Math.sin(t * 1.3 + entry.restPosition.x * 9) * 0.012 + entry.lift * Math.sin(t * 5) * 0.012;
        entry.root.rotation.z = entry.rest.z + swing;
        entry.root.position.z = entry.restPosition.z + entry.lift * 0.035;
        entry.root.scale.setScalar(1 + entry.lift * 0.07);
      }
    },
    dispose() {
      for (const entry of entries) {
        entry.root.rotation.copy(entry.rest);
        entry.root.position.copy(entry.restPosition);
        entry.root.scale.setScalar(1);
        entry.decal.removeFromParent();
        entry.decal.geometry.dispose();
        entry.decal.material.dispose();
        entry.texture.dispose();
      }
    },
  };
}
