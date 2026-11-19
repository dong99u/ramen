import * as THREE from "three";
import { blob } from "../actors/rig.js";
import { fullBowl, world as W } from "../config.js";
import { CONTACT_SHADOW } from "../present/look.js";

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
  const shadowGeometry = new THREE.PlaneGeometry(0.3, 0.3).rotateX(-Math.PI / 2);

  function make(stool, spec) {
    const bowl = modules.bowl.createBowl({
      ramen,
      materials,
      steam,
      dishId: spec.dish,
    });
    bowl.object.traverse((node) => {
      if (!node.isMesh) return;
      node.castShadow = true;
      node.receiveShadow = true;
    });
    scene.add(bowl.object);
    const shadow = new THREE.Mesh(
      shadowGeometry,
      new THREE.MeshBasicMaterial({
        map: blob(),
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
    scene.add(shadow);
    return {
      bowl,
      shadow,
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
        if (info.sipping) continue;
        object.position.copy(goal);
        object.quaternion.identity();
        const pop = spec.place === "sample" ? Math.min(1, 0.86 + slot.age * 1.4) : 1;
        object.scale.setScalar(pop);
      }
    },
    dispose() {
      for (let stool = 0; stool < slots.length; stool++) drop(stool);
      shadowGeometry.dispose();
    },
  };
}
