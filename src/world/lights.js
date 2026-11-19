import * as THREE from "three";
import { LIGHTS } from "../present/look.js";

const GAIN = LIGHTS.gain;
const SWAP_MARGIN = 1.25;
const STEADY = new Float32Array(8).fill(1);

/**
 * LightAnchor: { name, position: Vector3, color: Color, intensity, range, flicker, shadow }
 * read from light_ empties. A fixed pool of point lights follows the anchors
 * that matter most around the focus point, so the shader light count never
 * changes while the guest walks the alley.
 */
export function readLightAnchors(root) {
  const anchors = [];
  root.updateWorldMatrix(true, true);
  root.traverse((node) => {
    if (!node.name.startsWith("light_")) return;
    const extras = node.userData ?? {};
    const color = Array.isArray(extras.color) ? extras.color : [1, 0.7, 0.4];
    anchors.push({
      name: node.name,
      position: node.getWorldPosition(new THREE.Vector3()),
      color: new THREE.Color().setRGB(color[0], color[1], color[2], THREE.LinearSRGBColorSpace),
      intensity: Number(extras.intensity ?? 3),
      range: Number(extras.range ?? 6),
      flicker: Number(extras.flicker ?? 0),
      shadow: Number(extras.shadow ?? 0) > 0,
      channel: anchors.length % STEADY.length,
    });
  });
  return anchors;
}

const centre = new THREE.Vector3();

/**
 * Gives each anchor the flicker channel of the lamp it sits in, so a lantern's
 * paper and the light it throws waver together. `root` has been through
 * materials.upgrade, which tags every glowing mesh with its channel.
 */
export function matchFlickerChannels(anchors, root) {
  const lamps = [];
  root.traverse((node) => {
    if (!node.isMesh) return;
    const channel =
      node.userData.flickerChannel ?? [node.material].flat()[0]?.userData.flickerChannel;
    if (channel === undefined) return;
    if (!node.geometry.boundingSphere) node.geometry.computeBoundingSphere();
    const sphere = node.geometry.boundingSphere.clone().applyMatrix4(node.matrixWorld);
    lamps.push({ sphere, channel });
  });
  for (const anchor of anchors) {
    let nearest = 0.3;
    for (const lamp of lamps) {
      const gap = centre.copy(lamp.sphere.center).distanceTo(anchor.position) - lamp.sphere.radius;
      if (gap < nearest) {
        nearest = gap;
        anchor.channel = lamp.channel;
      }
    }
  }
}

/**
 * `flicker` is the material library's table of eight slowly wavering levels
 * around 1. It is the one source of flicker: glowing surfaces read it in their
 * shaders and each light here reads the channel of its own lamp.
 */
export function createLightRig({ scene, anchors, settings, flicker = STEADY }) {
  const flickerValue = (anchor) =>
    1 + anchor.flicker * LIGHTS.flickerDepth * (flicker[anchor.channel] - 1);
  const group = new THREE.Group();
  group.name = "light-rig";
  scene.add(group);

  let shadowAnchor = null;
  let spot = null;
  if (settings.shadows) {
    shadowAnchor =
      anchors
        .filter((anchor) => anchor.shadow)
        .sort(
          (a, b) =>
            Math.hypot(a.position.x, a.position.z) -
            Math.hypot(b.position.x, b.position.z),
        )[0] ?? null;
    if (shadowAnchor) {
      spot = new THREE.SpotLight(
        shadowAnchor.color,
        shadowAnchor.intensity * GAIN * LIGHTS.key,
        shadowAnchor.range * 1.4,
        1.12,
        0.85,
        2,
      );
      spot.position.copy(shadowAnchor.position);
      spot.target.position.set(
        shadowAnchor.position.x * 0.35,
        0,
        shadowAnchor.position.z + 0.75,
      );
      spot.castShadow = true;
      spot.shadow.mapSize.set(settings.shadowSize, settings.shadowSize);
      spot.shadow.camera.near = 0.25;
      spot.shadow.camera.far = 9;
      spot.shadow.bias = -0.0006;
      spot.shadow.normalBias = 0.018;
      spot.shadow.radius = 5;
      group.add(spot, spot.target);
    }
  }

  const pooled = anchors.filter((anchor) => anchor !== shadowAnchor);
  const slots = [];
  const count = Math.min(settings.lights, pooled.length);
  for (let i = 0; i < count; i++) {
    const light = new THREE.PointLight(0xffffff, 0, 6, 2);
    group.add(light);
    slots.push({ light, anchor: null, next: null, level: 0 });
  }

  const fill = new THREE.PointLight(LIGHTS.avatarFill.color, 0, LIGHTS.avatarFill.range, 2);
  group.add(fill);
  let fillLevel = settings.avatarFill ?? 0;

  const focus = new THREE.Vector3();
  let rankTimer = 0;
  let shadowEvery = settings.shadowEvery ?? 1;
  let shadowTick = 0;

  function score(anchor) {
    const distance = anchor.position.distanceTo(focus);
    return (anchor.intensity * anchor.range) / (4 + distance * distance);
  }

  function rank() {
    const wanted = pooled
      .map((anchor) => ({ anchor, value: score(anchor) }))
      .sort((a, b) => b.value - a.value);
    const top = wanted.slice(0, slots.length);
    const held = new Set(slots.map((slot) => slot.next ?? slot.anchor));
    const weakest = top.length ? top[top.length - 1].value : 0;
    for (const slot of slots) {
      const current = slot.next ?? slot.anchor;
      if (current && score(current) * SWAP_MARGIN >= weakest) continue;
      const pick = top.find((entry) => !held.has(entry.anchor));
      if (!pick) continue;
      held.delete(current);
      held.add(pick.anchor);
      slot.next = pick.anchor;
    }
  }

  function update(dt, t, focusPoint, cover = 0) {
    focus.copy(focusPoint);
    fill.position.set(focus.x + 0.5, 2.3, focus.z + 1.5);
    fill.intensity = LIGHTS.avatarFill.intensity * fillLevel * (1 - cover);
    rankTimer -= dt;
    if (rankTimer <= 0) {
      rankTimer = 0.4;
      rank();
    }
    for (const slot of slots) {
      if (slot.next) {
        slot.level = Math.max(0, slot.level - dt * 3);
        if (slot.level === 0 || !slot.anchor) {
          slot.anchor = slot.next;
          slot.next = null;
          slot.light.position.copy(slot.anchor.position);
          slot.light.color.copy(slot.anchor.color);
          slot.light.distance = slot.anchor.range;
        }
      } else if (slot.anchor) slot.level = Math.min(1, slot.level + dt * 3);
      slot.light.intensity = slot.anchor
        ? slot.anchor.intensity * GAIN * slot.level * flickerValue(slot.anchor)
        : 0;
    }
    if (spot) {
      spot.shadow.autoUpdate = shadowEvery <= 1;
      if (shadowEvery > 1 && ++shadowTick % shadowEvery === 0) spot.shadow.needsUpdate = true;
    }
    if (spot)
      spot.intensity =
        shadowAnchor.intensity * GAIN * LIGHTS.key * flickerValue(shadowAnchor);
  }

  return {
    update,
    anchors,
    /** Live quality change: shadows on or off, map size. The pool size stays as built. */
    applySettings(next) {
      fillLevel = next.avatarFill ?? 0;
      if (!spot) return;
      shadowEvery = next.shadowEvery ?? 1;
      spot.castShadow = Boolean(next.shadows);
      if (next.shadows && spot.shadow.mapSize.x !== next.shadowSize) {
        spot.shadow.mapSize.set(next.shadowSize, next.shadowSize);
        spot.shadow.map?.dispose();
        spot.shadow.map = null;
      }
    },
    /** Every practical light as { position, color, intensity, range } for particle shading. */
    descriptors: anchors.map((anchor) => ({
      position: anchor.position,
      color: anchor.color,
      intensity: anchor.intensity * GAIN,
      range: anchor.range,
    })),
    get active() {
      return slots.filter((slot) => slot.anchor).map((slot) => slot.anchor.name);
    },
    get shadowLight() {
      return spot;
    },
    dispose() {
      spot?.shadow.map?.dispose();
      spot?.dispose();
      for (const slot of slots) slot.light.dispose();
      fill.dispose();
      scene.remove(group);
    },
  };
}
