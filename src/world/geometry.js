import * as THREE from "three";

export function material(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...options });
}

export function mesh(parent, geometry, surface, position = [0, 0, 0], scale) {
  const object = new THREE.Mesh(geometry, surface);
  object.position.set(...position);
  if (scale) object.scale.set(...scale);
  parent.add(object);
  return object;
}

export function curveMesh(parent, points, radius, surface, segments = 28) {
  return mesh(
    parent,
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(
        points.map((point) => new THREE.Vector3(...point)),
      ),
      segments,
      radius,
      6,
      false,
    ),
    surface,
  );
}

export function disposeTree(root) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    const surfaces = Array.isArray(object.material)
      ? object.material
      : [object.material];
    for (const surface of surfaces) {
      if (!surface) continue;
      materials.add(surface);
      for (const value of Object.values(surface)) {
        if (value?.isTexture) textures.add(value);
      }
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const surface of materials) surface.dispose();
  for (const texture of textures) texture.dispose();
}

export function random(seed) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}
