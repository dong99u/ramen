import * as THREE from "three";

/** Iron colours, one per top, picked from the player's id. */
const PAINT = [0xc4a574, 0x8a3a32, 0x3d5c4a, 0x2c3a4a, 0xb4532a, 0x6e5a4a, 0x8a7048, 0xd4c4a8, 0x4a3a32, 0x5c6570];

/**
 * ベーゴマ: the tops in `game.tops`, a spun cone each. The room steps them.
 * This only draws the latest snapshot, a short way along its velocity so the
 * picture does not wait for the next one, for anyone who can see the park.
 */
export function createTops({ scene, shown = () => true }) {
  const group = new THREE.Group();
  group.name = "beigoma";
  scene.add(group);
  const shape = new THREE.CylinderGeometry(0.045, 0.11, 0.14, 7);
  const meshes = new Map();
  const turned = new Map();

  function meshFor(id) {
    const kept = meshes.get(id);
    if (kept) return kept;
    const n = [...id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
    const mesh = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color: PAINT[n % PAINT.length] }));
    mesh.position.y = 0.08;
    group.add(mesh);
    meshes.set(id, mesh);
    return mesh;
  }

  return {
    update(tops, dt) {
      const live = new Set();
      const now = performance.now();
      for (const [id, top] of Object.entries(tops ?? {})) {
        if (!top) continue;
        live.add(id);
        const mesh = meshFor(id);
        const known = mesh.userData;
        if (known.sx !== top.x || known.sz !== top.z || known.svx !== top.vx || known.svz !== top.vz) {
          known.sx = top.x;
          known.sz = top.z;
          known.svx = top.vx;
          known.svz = top.vz;
          known.at = now;
        }
        const t = Math.min(0.2, (now - (known.at ?? now)) / 1000);
        const x = top.x + (top.vx || 0) * t;
        const z = top.z + (top.vz || 0) * t;
        mesh.position.set(x, top.out ? 0.04 : 0.08, z);
        const angle = (turned.get(id) ?? 0) + (top.spin || 0) * dt;
        turned.set(id, angle);
        mesh.rotation.y = angle;
        mesh.rotation.z = top.out ? 1.2 : 0.15;
        mesh.visible = shown(x, z);
      }
      for (const [id, mesh] of meshes) if (!live.has(id)) mesh.visible = false;
    },
    count: () => [...meshes.values()].filter((mesh) => mesh.visible).length,
    dispose() {
      scene.remove(group);
      shape.dispose();
      for (const mesh of meshes.values()) mesh.material.dispose();
      meshes.clear();
    },
  };
}
