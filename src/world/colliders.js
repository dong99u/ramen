import * as THREE from "three";
import { world as W } from "../config.js";

const corner = new THREE.Vector3();
const axis = new THREE.Vector3();

/**
 * Collider: an upright oriented box in world space.
 * { name, cx, cz, ax:[x,z], az:[x,z], hx, hz, minY, maxY }
 */
export function colliderFromMesh(mesh) {
  mesh.updateWorldMatrix(true, false);
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const box = mesh.geometry.boundingBox;
  const m = mesh.matrixWorld;
  const centre = box.getCenter(new THREE.Vector3()).applyMatrix4(m);
  const size = box.getSize(new THREE.Vector3());
  axis.setFromMatrixColumn(m, 0);
  const sx = Math.hypot(axis.x, axis.z);
  const ax = sx > 1e-6 ? [axis.x / sx, axis.z / sx] : [1, 0];
  const hx = (size.x / 2) * axis.length();
  axis.setFromMatrixColumn(m, 2);
  const sz = Math.hypot(axis.x, axis.z);
  const az = sz > 1e-6 ? [axis.x / sz, axis.z / sz] : [-ax[1], ax[0]];
  const hz = (size.z / 2) * axis.length();
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < 8; i++) {
    corner
      .set(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      )
      .applyMatrix4(m);
    minY = Math.min(minY, corner.y);
    maxY = Math.max(maxY, corner.y);
  }
  return { name: mesh.name, cx: centre.x, cz: centre.z, ax, az, hx, hz, minY, maxY };
}

export function collectColliders(root) {
  const list = [];
  root.traverse((node) => {
    if (!node.isMesh || !node.name.startsWith("col_")) return;
    list.push(colliderFromMesh(node));
    node.visible = false;
    node.castShadow = false;
    node.userData.collider = true;
  });
  return list;
}

/**
 * The walkable outline when a GLB leaves a gap: the pocket, the alley run
 * (which runs on into the pocket, so the two overlap at the mouth) and the
 * bay of the 사격 stall off the run's right side (whose floor reaches into
 * the run). Each is shrunk by `radius`; a point outside all of them goes to
 * the nearest point of the nearest one.
 */
const STREET = [W.pocket, { ...W.alleyRun, minZ: W.pocket.minZ }, W.festival.shooting.walk];

/** Whether (x, z) is on that outline at all. */
export const onStreet = (x, z) => STREET.some((rect) => x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ);

export function clampToStreet(position, radius) {
  let bestX = position.x;
  let bestZ = position.z;
  let bestGap = Infinity;
  for (const rect of STREET) {
    const x = Math.min(rect.maxX - radius, Math.max(rect.minX + radius, position.x));
    const z = Math.min(rect.maxZ - radius, Math.max(rect.minZ + radius, position.z));
    const gap = (x - position.x) ** 2 + (z - position.z) ** 2;
    if (gap < bestGap) [bestX, bestZ, bestGap] = [x, z, gap];
    if (gap === 0) break;
  }
  position.x = bestX;
  position.z = bestZ;
  return position;
}
