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
 *
 * The cart's key spot is lit on every tier, so the cart is the warm thing at
 * the end of the alley however few lamps the tier affords; only its shadow is
 * a tier setting. One more point light walks with the guest as a fill in the
 * alley and, at the counter, sits behind the guest's bowl so the broth has a
 * lamp to mirror.
 *
 * The lamps of a district join with `add` and leave with `remove`. They are
 * ranked with the rest for the same pool: the rig lights no more lamps for
 * them.
 */
export function createLightRig({ scene, anchors: first, settings, flicker = STEADY }) {
  const anchors = [...first];
  const flickerValue = (anchor) =>
    1 + anchor.flicker * LIGHTS.flickerDepth * (flicker[anchor.channel] - 1);
  const group = new THREE.Group();
  group.name = "light-rig";
  scene.add(group);

  const shadowAnchor =
    anchors
      .filter((anchor) => anchor.shadow)
      .sort(
        (a, b) =>
          Math.hypot(a.position.x, a.position.z) -
          Math.hypot(b.position.x, b.position.z),
      )[0] ?? null;
  let spot = null;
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
    spot.shadow.camera.near = 0.25;
    spot.shadow.camera.far = 9;
    spot.shadow.bias = -0.0006;
    spot.shadow.normalBias = 0.018;
    spot.shadow.radius = 5;
    group.add(spot, spot.target);
  }

  const pooled = anchors.filter((anchor) => anchor !== shadowAnchor);
  const pool = [];
  for (let i = 0; i < Math.min(LIGHTS.poolSize, pooled.length); i++) {
    const light = new THREE.PointLight(0xffffff, 0, 6, 2);
    group.add(light);
    pool.push({ light, anchor: null, next: null, level: 0 });
  }
  let slots = pool;

  const fill = new THREE.PointLight(LIGHTS.avatarFill.color, 0, LIGHTS.avatarFill.range, 2);
  group.add(fill);
  const fillColor = new THREE.Color(LIGHTS.avatarFill.color);
  const glintColor = new THREE.Color(LIGHTS.bowlGlint.color);
  let fillLevel = 0;
  let glint = 0;

  const closeUp = [LIGHTS.bowlKey, LIGHTS.bowlRim].map((lamp, index) => ({
    name: index ? "closeup_rim" : "closeup_key",
    position: new THREE.Vector3(),
    offset: lamp.offset,
    color: new THREE.Color(lamp.color),
    intensity: lamp.intensity,
    range: lamp.range,
    flicker: lamp.flicker,
    shadow: false,
    channel: 0,
  }));
  let overBowl = false;
  const closeGlow = closeUp.map((lamp) => ({
    position: lamp.position,
    color: lamp.color,
    intensity: 0,
    range: lamp.range,
  }));

  const focus = new THREE.Vector3();
  let rankTimer = 0;
  let shadowEvery = 1;
  let shadowTick = 0;

  /**
   * What decides which shader programs the scene needs under tier settings
   * `next`: how many lamps are in the scene and whether the key casts a shadow.
   */
  function shape(next) {
    pool.forEach((slot, i) => {
      slot.light.visible = i < next.lights;
    });
    if (spot) spot.castShadow = Boolean(next.shadows);
  }

  /** Tier settings: how many pooled lamps are lit, the shadow, the alley fill. */
  function applySettings(next) {
    shape(next);
    slots = pool.slice(0, next.lights);
    for (const slot of pool.slice(next.lights)) {
      slot.anchor = slot.next = null;
      slot.level = 0;
    }
    fillLevel = next.avatarFill ?? 0;
    rankTimer = 0;
    if (!spot) return;
    shadowEvery = next.shadowEvery ?? 1;
    if (next.shadows && spot.shadow.mapSize.x !== next.shadowSize) {
      spot.shadow.mapSize.set(next.shadowSize, next.shadowSize);
      spot.shadow.map?.dispose();
      spot.shadow.map = null;
    }
  }
  applySettings(settings);

  function score(anchor) {
    if (anchor.offset) return overBowl ? Infinity : -1;
    const distance = anchor.position.distanceTo(focus);
    return (anchor.intensity * anchor.range) / (4 + distance * distance);
  }

  function rank() {
    const wanted = (overBowl ? [...closeUp, ...pooled] : pooled)
      .map((anchor) => ({ anchor, value: score(anchor) }))
      .sort((a, b) => b.value - a.value);
    const top = wanted.slice(0, slots.length);
    const held = new Set(slots.map((slot) => slot.next ?? slot.anchor));
    // The best lamp that has no slot takes the slot of the weakest lamp that has one, when it beats it
    // by the margin. In the park the twelfth best lamp is a far one in the alley, as weak as the ones
    // still held from there, so a held lamp is measured against the newcomer, not against the twelfth.
    for (const pick of top) {
      if (held.has(pick.anchor)) continue;
      let weak = null;
      let least = Infinity;
      for (const slot of slots) {
        const current = slot.next ?? slot.anchor;
        const value = current ? score(current) : -1;
        if (value < least) {
          least = value;
          weak = slot;
        }
      }
      if (!weak || least * SWAP_MARGIN >= pick.value) break;
      held.delete(weak.next ?? weak.anchor);
      held.add(pick.anchor);
      weak.next = pick.anchor;
    }
    if (!overBowl) return;
    for (const lamp of closeUp) {
      if (held.has(lamp)) continue;
      let weak = null;
      let least = Infinity;
      for (const slot of slots) {
        const current = slot.next ?? slot.anchor;
        const value = current ? score(current) : -1;
        if (value < least) {
          least = value;
          weak = slot;
        }
      }
      if (!weak) return;
      held.delete(weak.next ?? weak.anchor);
      held.add(lamp);
      weak.next = lamp;
    }
  }

  /** `bowl` is the guest's own bowl position while the camera is on it, else null. */
  /** Lamps that came with a district: they are ranked from the next frame on. */
  function add(list) {
    anchors.push(...list);
    pooled.push(...list);
    rankTimer = 0;
  }

  /** Lamps that left with a district: a slot that was on one of them goes dark at once. */
  function remove(list) {
    const gone = new Set(list);
    for (const from of [anchors, pooled])
      for (let i = from.length - 1; i >= 0; i--) if (gone.has(from[i])) from.splice(i, 1);
    for (const slot of pool) {
      if (gone.has(slot.next)) slot.next = null;
      if (!gone.has(slot.anchor)) continue;
      slot.anchor = null;
      slot.level = 0;
      slot.light.intensity = 0;
    }
    rankTimer = 0;
  }

  function update(dt, t, focusPoint, cover = 0, bowl = null) {
    focus.copy(focusPoint);
    glint = THREE.MathUtils.clamp(glint + (bowl ? dt : -dt) * 2.5, 0, 1);
    if (bowl) {
      const [x, y, z] = LIGHTS.bowlGlint.offset;
      fill.position.set(bowl.x + x, bowl.y + y, bowl.z + z);
    } else if (glint === 0) fill.position.set(focus.x + 0.5, 2.3, focus.z + 1.5);
    if (Boolean(bowl) !== overBowl) {
      overBowl = Boolean(bowl);
      rankTimer = 0;
    }
    if (bowl)
      for (const lamp of closeUp)
        lamp.position.set(bowl.x + lamp.offset[0], bowl.y + lamp.offset[1], bowl.z + lamp.offset[2]);
    closeUp.forEach((lamp, index) => {
      closeGlow[index].intensity = lamp.intensity * GAIN * glint;
    });
    const lit = glint > 0;
    fill.color.copy(lit ? glintColor : fillColor);
    fill.distance = lit ? LIGHTS.bowlGlint.range : LIGHTS.avatarFill.range;
    fill.intensity = lit
      ? LIGHTS.bowlGlint.intensity * glint
      : LIGHTS.avatarFill.intensity * fillLevel * (1 - cover);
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
      if (slot.anchor?.offset) slot.light.position.copy(slot.anchor.position);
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
    add,
    remove,
    shape,
    applySettings,
    /**
     * Every practical light as { position, color, intensity, range } for particle
     * shading, as the lamps stand now. The last two are the close-up's key and rim, dark until the
     * camera is on the guest's bowl, so its steam is lit from behind as the food is.
     */
    get descriptors() {
      return [
        ...anchors.map((anchor) => ({
          position: anchor.position,
          color: anchor.color,
          intensity: anchor.intensity * GAIN,
          range: anchor.range,
        })),
        ...closeGlow,
      ];
    },
    get active() {
      return slots.filter((slot) => slot.anchor).map((slot) => slot.anchor.name);
    },
    dispose() {
      spot?.shadow.map?.dispose();
      spot?.dispose();
      for (const slot of pool) slot.light.dispose();
      fill.dispose();
      scene.remove(group);
    },
  };
}
