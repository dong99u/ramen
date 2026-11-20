import * as THREE from "three";
import { fullBowl, world as W } from "../config.js";
import { BOWL_BOUNCE, CONTACT_SHADOW } from "../present/look.js";

const SHADOW = { width: 0.46, depth: 0.42, rim: 0.11, forward: 0.03 };
/**
 * A sample bowl is the one thing to look at while the menu is read, from a
 * seat a counter's width away: it stands a little nearer the guest and a
 * little larger than the bowl that is then served.
 */
const SAMPLE = { scale: 1.14, forward: 0.03 };

/**
 * The dark patch a bowl leaves on the counter: nearly solid under the bowl out
 * to its rim, gone by one and a half rim radii.
 */
function contactTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  const edge = SHADOW.rim / (SHADOW.depth * 0.5);
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(0,0,0,0.96)");
  gradient.addColorStop(edge * 0.5, "rgba(0,0,0,0.92)");
  gradient.addColorStop(edge, "rgba(0,0,0,0.8)");
  gradient.addColorStop(Math.min(0.92, edge * 1.25), "rgba(0,0,0,0.3)");
  gradient.addColorStop(Math.min(1, edge * 1.5), "rgba(0,0,0,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/** A soft ring of light: nothing under the bowl, brightest just outside its foot, gone by three rim radii. */
function bounceTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(255,255,255,0)");
  gradient.addColorStop(0.2, "rgba(255,255,255,0.25)");
  gradient.addColorStop(0.36, "rgba(255,255,255,1)");
  gradient.addColorStop(0.62, "rgba(255,255,255,0.34)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

const BOUNCE_SIZE = 0.72;

const counter = new THREE.Vector3();
const goal = new THREE.Vector3();
const hands = new THREE.Vector3();

/**
 * One bowl per stool, reconciled from BowlSpec[6]:
 *   null | { dish, remaining, place: 'sample' | 'owner' | 'counter' }
 * A bowl follows the owner's hands while it is carried. Its topping count
 * comes from `shown`.
 */
export function createBowls({ scene, world, ramen, modules, materials, steam, quality }) {
  const slots = new Array(W.stoolCount).fill(null);
  const shade = CONTACT_SHADOW[quality] ?? CONTACT_SHADOW.high;
  const shadowGeometry = new THREE.PlaneGeometry(SHADOW.width, SHADOW.depth).rotateX(-Math.PI / 2);
  const shadowMap = contactTexture();
  const bounceGeometry = new THREE.PlaneGeometry(BOUNCE_SIZE, BOUNCE_SIZE).rotateX(-Math.PI / 2);
  const bounceMap = bounceTexture();

  function make(stool, spec) {
    const bowl = modules.bowl.createBowl({
      ramen,
      materials,
      steam,
      dishId: spec.dish,
    });
    bowl.object.traverse((node) => {
      if (!node.isMesh) return;
      node.castShadow = !node.userData.noShadow;
      node.receiveShadow = !node.userData.noShadow;
    });
    scene.add(bowl.object);
    const shadow = new THREE.Mesh(
      shadowGeometry,
      new THREE.MeshBasicMaterial({
        map: shadowMap,
        transparent: true,
        depthWrite: false,
        opacity: 0,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    shadow.renderOrder = 1;
    world.bowls[stool].getWorldPosition(shadow.position);
    shadow.position.y += 0.0015;
    shadow.position.z += SHADOW.forward;
    scene.add(shadow);
    const bounce = new THREE.Mesh(
      bounceGeometry,
      new THREE.MeshBasicMaterial({
        map: bounceMap,
        color: BOWL_BOUNCE.color,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    );
    bounce.renderOrder = 2;
    bounce.position.copy(shadow.position);
    bounce.position.y += 0.0005;
    bounce.position.z -= SHADOW.forward;
    scene.add(bounce);
    return {
      bowl,
      shadow,
      bounce,
      dish: spec.dish,
      shown: -1,
      carried: spec.place === "owner" ? 1 : 0,
      sipped: 0,
      age: 0,
      placed: false,
    };
  }

  function drop(stool) {
    slots[stool]?.bowl.dispose();
    slots[stool]?.bowl.object.removeFromParent();
    slots[stool]?.shadow.removeFromParent();
    slots[stool]?.shadow.material.dispose();
    slots[stool]?.bounce.removeFromParent();
    slots[stool]?.bounce.material.dispose();
    slots[stool] = null;
  }

  return {
    get(stool) {
      return slots[stool]?.bowl ?? null;
    },
    /** Shows or hides every bowl for one render pass without touching `visible`. */
    setLayer(on) {
      for (const slot of slots) {
        if (!slot) continue;
        slot.bowl.object.traverse((node) => {
          if (on) node.layers.enable(0);
          else node.layers.disable(0);
        });
      }
    },
    describe() {
      return slots.map((slot) =>
        slot ? { dish: slot.dish, remaining: slot.shown } : null,
      );
    },
    /**
     * specs: BowlSpec[6]. extra(stool) -> { shown, sipping, carry }
     * While a guest sips, the noodle lift in src/ramen/eating.js is the one
     * mover of the bowl and this leaves its transform alone. The last noodles
     * sink out of sight first, because the nest does not tilt with the broth.
     */
    sync(specs, extra, dt) {
      for (let stool = 0; stool < slots.length; stool++) {
        const spec = specs[stool];
        let slot = slots[stool];
        if (!spec || (slot && slot.dish !== spec.dish)) {
          if (slot) drop(stool);
          slot = null;
        }
        if (!spec) continue;
        if (!slot) slot = slots[stool] = make(stool, spec);
        const info = extra(stool) ?? {};
        const shown = info.shown ?? spec.remaining;
        if (shown !== slot.shown) {
          slot.shown = shown;
          slot.bowl.setRemaining(shown, fullBowl);
        }
        slot.age += dt;
        slot.bowl.update(dt);
        slot.sipped = Math.min(1, Math.max(0, slot.sipped + (info.sipping ? dt / 0.3 : -dt / 0.3)));
        const nest = slot.bowl.noodles;
        if (nest && slot.sipped > 0) {
          nest.scale.multiplyScalar(1 - slot.sipped);
          if (slot.sipped >= 1) nest.visible = false;
        }
        const object = slot.bowl.object;
        world.bowls[stool].getWorldPosition(counter);
        const wantCarried = spec.place === "owner" && info.carry ? 1 : 0;
        slot.carried += (wantCarried - slot.carried) * Math.min(1, dt * (wantCarried ? 30 : 9));
        if (slot.carried < 0.004) slot.carried = 0;
        goal.copy(counter);
        if (slot.carried > 0 && info.carry)
          goal.lerp(info.carry.getWorldPosition(hands), slot.carried);
        const lifted = info.sipping ? 0.7 : slot.carried;
        slot.shadow.material.opacity += (shade * (1 - lifted) - slot.shadow.material.opacity) * Math.min(1, dt * 8);
        slot.bounce.material.opacity +=
          (BOWL_BOUNCE.opacity * (1 - lifted) - slot.bounce.material.opacity) * Math.min(1, dt * 8);
        const sample = spec.place === "sample" ? 1 : 0;
        slot.shadow.position.z = counter.z + SHADOW.forward + SAMPLE.forward * sample;
        slot.bounce.position.z = counter.z + SAMPLE.forward * sample;
        if (info.sipping) continue;
        object.position.copy(goal);
        object.position.z += SAMPLE.forward * sample;
        object.quaternion.identity();
        object.scale.setScalar(sample ? SAMPLE.scale * Math.min(1, 0.86 + slot.age * 1.4) : 1);
      }
    },
    dispose() {
      for (let stool = 0; stool < slots.length; stool++) drop(stool);
      shadowGeometry.dispose();
      shadowMap.dispose();
      bounceGeometry.dispose();
      bounceMap.dispose();
    },
  };
}
