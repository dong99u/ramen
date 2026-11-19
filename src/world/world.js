import * as THREE from "three";
import { contract, dishIds, sanitize, world as W } from "../config.js";
import { collectColliders } from "./colliders.js";
import { SURFACE_TONE } from "../present/look.js";
import { createLightRig, matchFlickerChannels, readLightAnchors } from "./lights.js";

const forward = new THREE.Vector3();
const quaternion = new THREE.Quaternion();

function need(root, name, model) {
  const node = root.getObjectByName(sanitize(name));
  if (!node)
    throw new Error(`${model}.glb에 필수 노드 "${name}"이(가) 없습니다.`);
  return node;
}

function pose(node, flip = false) {
  node.updateWorldMatrix(true, false);
  const position = node.getWorldPosition(new THREE.Vector3());
  node.getWorldQuaternion(quaternion);
  forward.set(0, 0, flip ? -1 : 1).applyQuaternion(quaternion);
  return { position, yaw: Math.atan2(forward.x, forward.z), node };
}

function prepare(root) {
  root.traverse((node) => {
    if (!node.isMesh) return;
    const name = node.material?.name ?? "";
    const glows =
      name.startsWith("M_emit_") ||
      name.startsWith("M_paper_lantern") ||
      name.startsWith("M_glass");
    node.castShadow = !glows && !name.startsWith("M_puddle");
    node.receiveShadow = !glows;
  });
}

const sphere = new THREE.Sphere();

/**
 * Meshes too small to matter in the wet-ground mirror: cups, bottles, tools.
 * Lit things stay, because lanterns and signs are what the puddles are for.
 */
function smallProps(root, into) {
  root.traverse((node) => {
    if (!node.isMesh || node.isSkinnedMesh) return;
    const name = [node.material].flat()[0]?.name ?? "";
    if (name.startsWith("M_emit_") || name.startsWith("M_paper_lantern")) return;
    if (!node.geometry.boundingSphere) node.geometry.computeBoundingSphere();
    sphere.copy(node.geometry.boundingSphere).applyMatrix4(node.matrixWorld);
    if (sphere.radius < 0.34) into.push({ node, centre: sphere.center.clone(), radius: sphere.radius });
  });
  return into;
}

function swayNoren(mesh, uniforms) {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  mesh.material = materials.map((source) => {
    if (source.userData.sways) return source;
    const material = source.clone();
    material.defines = { ...source.defines };
    material.name = source.name;
    material.userData.sways = true;
    material.vertexColors = false;
    const hemFromColor = Boolean(mesh.geometry.attributes.color);
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const top = mesh.geometry.boundingBox.max.y.toFixed(4);
    const drop = Math.max(
      0.01,
      mesh.geometry.boundingBox.max.y - mesh.geometry.boundingBox.min.y,
    ).toFixed(4);
    const previous = source.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      previous?.call(material, shader, renderer);
      shader.uniforms.uSwayTime = uniforms.time;
      shader.uniforms.uSwayGust = uniforms.gust;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
           uniform float uSwayTime;
           uniform float uSwayGust;
           ${hemFromColor ? "attribute vec3 color;" : ""}`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
           float hem = ${hemFromColor ? "color.r" : `clamp((${top} - position.y) / ${drop}, 0.0, 1.0)`};
           float swing = sin(uSwayTime * 1.7 + position.x * 2.4) * 0.6
                       + sin(uSwayTime * 3.1 + position.x * 5.7) * 0.4;
           transformed += normal * swing * hem * hem * (0.02 + 0.05 * uSwayGust);`,
        );
    };
    const baseKey = source.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => baseKey() + "|noren-sway-" + hemFromColor;
    material.side = THREE.DoubleSide;
    return material;
  });
  if (mesh.material.length === 1) mesh.material = mesh.material[0];
}

/**
 * World: the alley and the cart assembled from their GLBs, with everything the
 * rest of the game reads by contract name.
 */
export function assembleWorld({ engine, models, materials }) {
  const root = new THREE.Group();
  root.name = "world";
  const alley = models.alley.scene;
  const yatai = models.yatai.scene;
  root.add(alley, yatai);
  engine.scene.add(root);
  root.updateWorldMatrix(true, true);

  const colliders = [...collectColliders(alley), ...collectColliders(yatai)];
  for (const model of [alley, yatai]) {
    const boxes = [];
    model.traverse((node) => {
      if (node.userData.collider) boxes.push(node);
    });
    for (const node of boxes) node.removeFromParent();
  }
  const unknown = [
    ...(materials.upgrade(alley) ?? []),
    ...(materials.upgrade(yatai) ?? []),
  ];
  prepare(alley);
  prepare(yatai);
  const toned = new Set();
  yatai.traverse((node) => {
    for (const material of [node.material].flat()) {
      if (!material?.color || toned.has(material)) continue;
      const tone = SURFACE_TONE[material.name];
      if (tone === undefined) continue;
      toned.add(material);
      material.color.multiplyScalar(tone);
    }
  });

  const seats = [];
  const bowls = [];
  for (let i = 0; i < W.stoolCount; i++) {
    const seat = pose(need(yatai, "seat_" + i, "yatai"), true);
    seats.push({ ...seat, index: i });
    bowls.push(need(yatai, "bowl_" + i, "yatai"));
  }
  const potSteam = [need(yatai, "pot_steam_0", "yatai"), need(yatai, "pot_steam_1", "yatai")];
  const kettleSteam = need(yatai, "kettle_steam", "yatai");
  const ownerIdle = pose(need(yatai, "owner_idle", "yatai"));
  const cookNode = need(yatai, "owner_cook", "yatai");
  const ownerCook = pose(cookNode);
  const pot = potSteam[0].getWorldPosition(new THREE.Vector3());
  ownerCook.yaw = Math.atan2(pot.x - ownerCook.position.x, pot.z - ownerCook.position.z);
  const entry = pose(need(yatai, "entry", "yatai"));
  const noren = need(yatai, "noren", "yatai");
  const plaques = Object.fromEntries(
    dishIds.map((id) => [id, need(yatai, "menu_" + id, "yatai")]),
  );
  const spawns = contract.nodes.alley.required.map((name) =>
    pose(need(alley, name, "alley")),
  );

  const dripPoints = [];
  root.traverse((node) => {
    if (node.name.startsWith("drip_"))
      dripPoints.push(node.getWorldPosition(new THREE.Vector3()));
  });

  const sway = { time: { value: 0 }, gust: { value: 0 } };
  noren.traverse((node) => {
    if (node.isMesh) swayNoren(node, sway);
  });

  const anchors = [...readLightAnchors(alley), ...readLightAnchors(yatai)];
  matchFlickerChannels(anchors, root);
  const lights = createLightRig({
    scene: engine.scene,
    anchors,
    settings: engine.settings,
    flicker: materials.flicker,
  });

  const k = W.canopy;
  function coverAt(x, z) {
    const edge = Math.min(x - k.minX, k.maxX - x, z - k.minZ, k.maxZ - z);
    return THREE.MathUtils.smoothstep(edge, -0.25, 0.55);
  }

  const occupied = new Array(W.stoolCount).fill(false);
  const small = smallProps(yatai, smallProps(alley, []));
  const mirrorSkip = small.map((item) => item.node);
  let cullTimer = 0;
  let culling = false;

  /**
   * Below the high tier a small prop is not drawn while it would cover less
   * than `propSize` of the view: cups and bottles at the cart from the far end
   * of the alley, alley clutter from the stool.
   */
  function cullSmallProps(dt) {
    const limit = engine.settings.propSize ?? 0;
    if (!limit && !culling) return;
    cullTimer -= dt;
    if (cullTimer > 0) return;
    cullTimer = 0.2;
    culling = limit > 0;
    const eye = engine.camera.position;
    for (let i = 0; i < small.length; i++) {
      const item = small[i];
      item.node.visible = !limit || item.radius > limit * item.centre.distanceTo(eye);
    }
  }

  return {
    root,
    alley,
    yatai,
    seats,
    bowls,
    potSteam,
    kettleSteam,
    ownerIdle,
    ownerCook,
    entry,
    noren,
    plaques,
    spawns,
    colliders,
    dripPoints,
    lights,
    mirrorSkip,
    shelter: { ...k },
    unknownMaterials: unknown,
    coverAt,
    isSheltered: (x, z) => coverAt(x, z) > 0.5,
    occupied,
    update(dt, t, focus) {
      sway.time.value = t;
      sway.gust.value = 0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.11 + 1.3);
      lights.update(dt, t, focus, coverAt(focus.x, focus.z));
      cullSmallProps(dt);
    },
    dispose() {
      lights.dispose();
      engine.scene.remove(root);
    },
  };
}
