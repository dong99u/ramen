import * as THREE from "three";
import { dishIds, sanitize, world as W } from "../config.js";
import { districtAt } from "../../shared/street.js";
import { collectColliders } from "./colliders.js";
import { createPhysics } from "./physics.js";
import { SURFACE_TONE } from "../present/look.js";
import { createLightRig, matchFlickerChannels, readLightAnchors } from "./lights.js";
import { createAdScreen } from "./adscreen.js";

/* global __AD_FILES__ */
const AD_FILES = typeof __AD_FILES__ === "undefined" ? [] : __AD_FILES__;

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
 * Radius in metres under which a mesh is left out of the wet-ground mirror:
 * cups, bottles and tools on every tier, and on the low tier everything up to
 * the size of a stool or a crate, which leaves the buildings and the cart.
 */
const MIRROR_SKIP = { all: 0.34, low: 1.1 };

/**
 * Meshes of `root` smaller than `radius`. Lit things are never listed, because
 * lanterns and signs are what the puddles are for.
 */
function propsUnder(root, radius, into) {
  root.traverse((node) => {
    if (!node.isMesh || node.isSkinnedMesh) return;
    const name = [node.material].flat()[0]?.name ?? "";
    if (name.startsWith("M_emit_") || name.startsWith("M_paper_lantern")) return;
    if (!node.geometry.boundingSphere) node.geometry.computeBoundingSphere();
    sphere.copy(node.geometry.boundingSphere).applyMatrix4(node.matrixWorld);
    if (sphere.radius < radius) into.push({ node, centre: sphere.center.clone(), radius: sphere.radius });
  });
  return into;
}

/**
 * How the noren answers a gust: the hem is a weight on a soft spring pushed
 * `reach` metres downwind, so it swings out past that when the gust arrives,
 * hangs out while it blows and swings back when it drops.
 */
const NOREN_KICK = { reach: 0.13, stiffness: 38, damping: 5.2 };

/** The merged stool meshes of yatai.glb are named stools_<grain>, and a stool is this far across from its seat's middle. */
const STOOLS = "stools_";
const STOOL_HALF = 0.34;

/** +1 when the cloth's own normal points down the alley, the way the wind blows; -1 when it faces the cart. */
function facesAlley(mesh) {
  const normals = mesh.geometry.attributes.normal;
  if (!normals) return 1;
  mesh.updateWorldMatrix(true, false);
  forward.fromBufferAttribute(normals, 0).transformDirection(mesh.matrixWorld);
  return forward.z < 0 ? -1 : 1;
}

function swayNoren(mesh, uniforms) {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const outward = facesAlley(mesh).toFixed(1);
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
      shader.uniforms.uSwayKick = uniforms.kick;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
           uniform float uSwayTime;
           uniform float uSwayGust;
           uniform float uSwayKick;
           ${hemFromColor ? "attribute vec3 color;" : ""}`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
           float hem = ${hemFromColor ? "color.r" : `clamp((${top} - position.y) / ${drop}, 0.0, 1.0)`};
           float swing = sin(uSwayTime * 1.7 + position.x * 2.4) * 0.6
                       + sin(uSwayTime * 3.1 + position.x * 5.7) * 0.4;
           float flap = sin(uSwayTime * 9.3 + position.x * 13.0) * 0.5
                      + sin(uSwayTime * 6.1 + position.x * 7.3) * 0.5;
           transformed += normal * hem * hem * (swing * (0.02 + 0.05 * uSwayGust)
                        + flap * 0.014 * uSwayGust * uSwayGust
                        + ${outward} * uSwayKick * (0.85 + 0.3 * sin(position.x * 3.1 + 1.0)));`,
        );
    };
    const baseKey = source.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => baseKey() + "|noren-sway-" + hemFromColor + outward;
    material.side = THREE.DoubleSide;
    return material;
  });
  if (mesh.material.length === 1) mesh.material = mesh.material[0];
}

/** The col_ boxes of a model, read once and taken out of what is drawn. */
function takeColliders(model) {
  if (model.colliders) return model.colliders;
  model.colliders = collectColliders(model.scene);
  const boxes = [];
  model.scene.traverse((node) => {
    if (node.userData.collider) boxes.push(node);
  });
  for (const node of boxes) node.removeFromParent();
  return model.colliders;
}

/**
 * World: the alley, the cart and the festival corners around it assembled
 * from their GLBs, with everything the rest of the game reads by contract
 * name. `rapier` is the started Rapier module: the col_ boxes of the three
 * models become its static world (physics.js). `dispose` leaves the models
 * as they were loaded, so the world can be assembled again for another
 * quality tier.
 *
 * A district (shared/contract.json world.districts) is not part of that: its
 * model is read later and comes in and goes out through `districts`, drawn,
 * collided with and lit only while it is in.
 */
export function assembleWorld({ engine, models, materials, rapier }) {
  const root = new THREE.Group();
  root.name = "world";
  const alley = models.alley.scene;
  const yatai = models.yatai.scene;
  const festival = models.festival.scene;
  root.add(alley, yatai, festival);
  engine.scene.add(root);
  root.updateWorldMatrix(true, true);

  const colliders = [
    ...takeColliders(models.alley),
    ...takeColliders(models.yatai),
    ...takeColliders(models.festival),
  ];
  const physics = createPhysics(rapier, colliders);
  const unknown = [
    ...(materials.upgrade(alley) ?? []),
    ...(materials.upgrade(yatai) ?? []),
    ...(materials.upgrade(festival) ?? []),
  ];
  prepare(alley);
  prepare(yatai);
  prepare(festival);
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
  const dripPoints = [];
  root.traverse((node) => {
    if (node.name.startsWith("drip_"))
      dripPoints.push(node.getWorldPosition(new THREE.Vector3()));
  });

  const sway = { time: { value: 0 }, gust: { value: 0 }, kick: { value: 0 } };
  let gust = 0;
  let kickSpeed = 0;
  noren.traverse((node) => {
    if (node.isMesh) swayNoren(node, sway);
  });

  const anchors = [...readLightAnchors(alley), ...readLightAnchors(yatai), ...readLightAnchors(festival)];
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

  const lean = [alley, yatai, festival].reduce((into, model) => propsUnder(model, MIRROR_SKIP.low, into), []);
  const small = lean.filter((item) => item.radius < MIRROR_SKIP.all);
  const mirrorSkip = small.map((item) => item.node);
  const mirrorSkipLow = lean.map((item) => item.node);

  /** The districts that are in, by name: what each brought, so that exactly that is taken out again. */
  const inNow = new Map();
  /** Takes the entries of `gone` out of a list that others hold. */
  const drop = (list, gone) => {
    const out = new Set(gone);
    for (let i = list.length - 1; i >= 0; i--) if (out.has(list[i])) list.splice(i, 1);
  };
  const districts = {
    /**
     * Dresses a district's model and links its shaders, off the scene, so
     * that putting it in does not stall a frame. Resolves when it can go in.
     */
    ready(model) {
      if (model.linkedFor === materials) return Promise.resolve();
      model.linkedFor = materials;
      takeColliders(model);
      const unknownNames = materials.upgrade(model.scene) ?? [];
      if (unknownNames.length) console.warn("계약에 없는 재질 이름:", unknownNames.join(", "));
      prepare(model.scene);
      return engine.compile(model.scene);
    },
    /** Puts a district that is `ready` in: its meshes, its col_ boxes, its lamps and its drips. */
    add(name, model) {
      if (inNow.has(name)) return;
      const scene = model.scene;
      root.add(scene);
      scene.updateWorldMatrix(true, true);
      const anchors = readLightAnchors(scene);
      matchFlickerChannels(anchors, scene);
      lights.add(anchors);
      const drips = [];
      scene.traverse((node) => {
        if (node.name.startsWith("drip_")) drips.push(node.getWorldPosition(new THREE.Vector3()));
      });
      dripPoints.push(...drips);
      const items = propsUnder(scene, MIRROR_SKIP.low, []);
      const smallItems = items.filter((item) => item.radius < MIRROR_SKIP.all);
      small.push(...smallItems);
      mirrorSkip.push(...smallItems.map((item) => item.node));
      mirrorSkipLow.push(...items.map((item) => item.node));
      inNow.set(name, { scene, boxes: physics.addBoxes(takeColliders(model)), anchors, drips, items, smallItems });
    },
    /** Takes a district out again and frees what it held on the GPU. The model itself is kept, to go in again. */
    remove(name) {
      const held = inNow.get(name);
      if (!held) return;
      inNow.delete(name);
      physics.removeBoxes(held.boxes);
      lights.remove(held.anchors);
      drop(dripPoints, held.drips);
      drop(small, held.smallItems);
      drop(mirrorSkip, held.smallItems.map((item) => item.node));
      drop(mirrorSkipLow, held.items.map((item) => item.node));
      for (const item of held.smallItems) item.node.visible = true;
      root.remove(held.scene);
      held.scene.traverse((node) => node.geometry?.dispose());
    },
  };
  let cullTimer = 0;
  let culling = false;

  /**
   * From a district's ground the cart and the festival stalls are out of sight
   * behind the houses the side lane runs between, as tools/blender/park/verify.py
   * holds for the park, so while the camera stands on such ground they are not
   * drawn at all. Their lights and colliders stay.
   */
  let hidden = false;
  function hideOutOfSight() {
    const eye = engine.camera.position;
    const away = districtAt(eye.x, eye.z) !== null;
    if (away === hidden) return;
    hidden = away;
    yatai.visible = !away;
    festival.visible = !away;
  }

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

  const adScreen = createAdScreen({ screen: need(yatai, "tv_screen", "yatai"), files: AD_FILES });

  /**
   * 의자 흔들기. The six stools are one mesh per wood grain, so no stool is a
   * node that could be moved. The first time one is rocked every stool gets
   * meshes of its own that share the vertices of the merged ones: each draws
   * the triangles within `STOOL_HALF` metres of its seat, under a pivot at its
   * foot. They take the place of the merged meshes only while a stool is off
   * its rest.
   */
  const merged = [];
  yatai.traverse((node) => {
    if (node.isMesh && node.name.startsWith(STOOLS)) merged.push(node);
  });
  let stools = null;
  function splitStools() {
    const pivots = seats.map((seat) => {
      const pivot = new THREE.Group();
      pivot.name = `stool_${seat.index}`;
      pivot.position.set(seat.position.x, 0, seat.position.z);
      pivot.visible = false;
      root.add(pivot);
      pivot.updateWorldMatrix(true, false);
      return pivot;
    });
    const corner = new THREE.Vector3();
    for (const mesh of merged) {
      const { index, attributes } = mesh.geometry;
      if (!index) continue;
      mesh.updateWorldMatrix(true, false);
      const faces = seats.map(() => []);
      for (let i = 0; i < index.count; i += 3) {
        corner.fromBufferAttribute(attributes.position, index.getX(i)).applyMatrix4(mesh.matrixWorld);
        const stool = seats.findIndex((seat) => Math.abs(seat.position.x - corner.x) < STOOL_HALF);
        if (stool >= 0) faces[stool].push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
      }
      faces.forEach((list, stool) => {
        if (!list.length) return;
        const geometry = new THREE.BufferGeometry();
        for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute);
        geometry.setIndex(list);
        const part = new THREE.Mesh(geometry, mesh.material);
        part.name = `${mesh.name}_${stool}`;
        part.castShadow = mesh.castShadow;
        part.receiveShadow = mesh.receiveShadow;
        part.frustumCulled = false;
        part.matrixAutoUpdate = false;
        part.matrix.copy(pivots[stool].matrixWorld).invert().multiply(mesh.matrixWorld);
        pivots[stool].add(part);
      });
    }
    return { pivots, lean: seats.map(() => 0), split: false };
  }
  function rockStool(index, angle) {
    if (!merged.length || !seats[index]) return;
    if (!stools && !angle) return;
    stools ??= splitStools();
    stools.lean[index] = angle;
    stools.pivots[index].rotation.z = angle;
    const split = stools.lean.some((lean) => lean !== 0);
    if (split === stools.split) return;
    stools.split = split;
    for (const mesh of merged) mesh.visible = !split;
    for (const pivot of stools.pivots) pivot.visible = split;
  }

  return {
    root,
    adScreen,
    alley,
    yatai,
    festival,
    seats,
    bowls,
    potSteam,
    kettleSteam,
    ownerIdle,
    ownerCook,
    entry,
    noren,
    plaques,
    /** What a walk, the feet, the camera and the loose things ask about the walls (physics.js). */
    physics,
    districts,
    dripPoints,
    lights,
    mirrorSkip,
    mirrorSkipLow,
    shelter: { ...k },
    /** What keeps the rain off: the canopy and the ceiling of the 사격 bay (shared/contract.json world.festival.shooting.roof). */
    roofs: [{ ...k }, { ...W.festival.shooting.roof }],
    unknownMaterials: unknown,
    coverAt,
    /** Leans stool `index` by `angle` radians about its foot, to the side of a guest's left when positive; 0 stands it up again. */
    rockStool,
    /** Radians each stool leans right now, for the browser test. */
    get stoolLean() {
      return stools ? [...stools.lean] : seats.map(() => 0);
    },
    /** 0..1, the gust of this instant from the shared sky. */
    setGust(value) {
      gust = Math.min(1, Math.max(0, value));
    },
    update(dt, t, focus, bowl = null) {
      const step = Math.min(dt, 0.05);
      sway.time.value = t;
      sway.gust.value = Math.min(1, 0.3 + 0.2 * Math.sin(t * 0.37) * Math.sin(t * 0.11 + 1.3) + 0.7 * gust);
      kickSpeed +=
        ((gust * NOREN_KICK.reach - sway.kick.value) * NOREN_KICK.stiffness - kickSpeed * NOREN_KICK.damping) * step;
      sway.kick.value += kickSpeed * step;
      lights.update(dt, t, focus, coverAt(focus.x, focus.z), bowl);
      physics.step(dt);
      cullSmallProps(dt);
      hideOutOfSight();
      adScreen.update(Date.now());
    },
    dispose() {
      for (const name of [...inNow.keys()]) districts.remove(name);
      adScreen.dispose();
      lights.dispose();
      physics.dispose();
      for (const item of small) item.node.visible = true;
      yatai.visible = true;
      festival.visible = true;
      for (const mesh of merged) mesh.visible = true;
      // The parts share their vertices with the merged meshes, so their geometries are left for the collector.
      for (const pivot of stools?.pivots ?? []) pivot.removeFromParent();
      root.remove(alley, yatai, festival);
      engine.scene.remove(root);
    },
  };
}
