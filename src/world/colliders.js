import * as THREE from "three";
import { JUMP } from "../../shared/jump.js";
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

/**
 * Pushes a circle (x,z,radius) out of every collider that reaches walking
 * height. `feet` is how high the feet are: a guest up on something, or in
 * the air over it, passes over what is below them.
 */
export function resolveCircle(position, radius, colliders, iterations = 2, feet = 0) {
  let touched = false;
  for (let pass = 0; pass < iterations; pass++) {
    let moved = false;
    for (const c of colliders) {
      if (c.minY > feet + 1.7 || c.maxY < 0.12 || c.maxY <= feet + JUMP.step) continue;
      const dx = position.x - c.cx;
      const dz = position.z - c.cz;
      const lx = dx * c.ax[0] + dz * c.ax[1];
      const lz = dx * c.az[0] + dz * c.az[1];
      const qx = Math.max(-c.hx, Math.min(c.hx, lx));
      const qz = Math.max(-c.hz, Math.min(c.hz, lz));
      let ox = lx - qx;
      let oz = lz - qz;
      let distance = Math.hypot(ox, oz);
      let push;
      if (distance < 1e-6) {
        const px = c.hx - Math.abs(lx);
        const pz = c.hz - Math.abs(lz);
        if (px < pz) {
          ox = Math.sign(lx) || 1;
          oz = 0;
          push = px + radius;
        } else {
          ox = 0;
          oz = Math.sign(lz) || 1;
          push = pz + radius;
        }
      } else {
        if (distance >= radius) continue;
        ox /= distance;
        oz /= distance;
        push = radius - distance;
      }
      position.x += (ox * c.ax[0] + oz * c.az[0]) * push;
      position.z += (ox * c.ax[1] + oz * c.az[1]) * push;
      moved = true;
      touched = true;
    }
    if (!moved) break;
  }
  return touched;
}

/**
 * 점프: the height of what holds feet at `feet` over (x, z): the highest top
 * of a collider that is low enough to stand on (`JUMP.reach`), not above the
 * feet, and has the middle of the feet over it or within `JUMP.footing` of
 * its edge. The ground (0) when there is none.
 */
export function floorUnder(colliders, x, z, feet) {
  let floor = 0;
  for (const c of colliders) {
    if (c.maxY <= floor || c.maxY < 0.12 || c.maxY > JUMP.reach || c.maxY > feet + JUMP.step) continue;
    const dx = x - c.cx;
    const dz = z - c.cz;
    const lx = dx * c.ax[0] + dz * c.ax[1];
    const lz = dx * c.az[0] + dz * c.az[1];
    if (Math.abs(lx) <= c.hx + JUMP.footing && Math.abs(lz) <= c.hz + JUMP.footing) floor = c.maxY;
  }
  return floor;
}

/**
 * Distance along a ray (origin, unit direction, max length) to the first
 * collider, or `length` when the way is clear. Used to keep the camera out of
 * walls without hiding them.
 */
export function castRay(origin, direction, length, colliders) {
  let nearest = length;
  for (const c of colliders) {
    const dx = origin.x - c.cx;
    const dz = origin.z - c.cz;
    const ox = dx * c.ax[0] + dz * c.ax[1];
    const oz = dx * c.az[0] + dz * c.az[1];
    const rx = direction.x * c.ax[0] + direction.z * c.ax[1];
    const rz = direction.x * c.az[0] + direction.z * c.az[1];
    let t0 = 0;
    let t1 = nearest;
    let hit = true;
    for (const [o, r, h] of [
      [ox, rx, c.hx],
      [origin.y - (c.minY + c.maxY) / 2, direction.y, (c.maxY - c.minY) / 2],
      [oz, rz, c.hz],
    ]) {
      if (Math.abs(r) < 1e-6) {
        if (Math.abs(o) > h) {
          hit = false;
          break;
        }
        continue;
      }
      let a = (-h - o) / r;
      let b = (h - o) / r;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, b);
      if (t0 > t1) {
        hit = false;
        break;
      }
    }
    if (hit && t0 < nearest) nearest = t0;
  }
  return nearest;
}
