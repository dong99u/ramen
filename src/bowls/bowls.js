import * as THREE from "three";
import { dishIds, fullBowl, world as W } from "../config.js";
import { BOWL_BOUNCE, CONTACT_SHADOW } from "../present/look.js";
import {
  CAPTION_GAZE,
  CLEARING,
  LEFT_STICKS,
  STACK,
  awayCaption,
  leftSteam,
  stackBowls,
  stackStep,
} from "../present/tables.js";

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
/** Metres from a bowl's foot up to where its caption hangs. */
const CAPTION_LIFT = 0.17;
/** Half the thickness of a chopstick, so the pair lies on the rim and not in it. */
const STICK_RADIUS = 0.004;

const counter = new THREE.Vector3();
const goal = new THREE.Vector3();
const hands = new THREE.Vector3();
const toBowl = new THREE.Vector3();
const gaze = new THREE.Vector3();
const eye = new THREE.Vector3();
const place = new THREE.Matrix4();
const box = new THREE.Box3();
const smooth = (k) => k * k * (3 - 2 * k);

/**
 * One bowl per stool, reconciled from BowlSpec[6]:
 *   null | { dish, remaining, place: 'sample' | 'owner' | 'counter', lost? }
 *        | { dish, remaining, place: 'left', at, away }
 * `lost` is the place in the dish's toppings of a piece stolen from it, or null.
 * A bowl follows the owner's hands while it is carried. Its topping count
 * comes from `shown`.
 *
 * A guest's bowl that becomes a left bowl stays the same object: it gains
 * chopsticks across the rim and its steam thins to a thread that fades with
 * the bowl's age. When a left bowl leaves the specs it is kept where it stands
 * until `clear(event)` sends it off, and the stack of washed bowls grows when
 * it has gone. `onStacked(position)` is called as a bowl lands on the stack.
 */
export function createBowls({
  scene,
  world,
  ramen,
  modules,
  materials,
  steam,
  quality,
  labels = null,
  onStacked = null,
}) {
  const slots = new Array(W.stoolCount).fill(null);
  const leaving = [];
  const shade = CONTACT_SHADOW[quality] ?? CONTACT_SHADOW.high;
  const shadowGeometry = new THREE.PlaneGeometry(SHADOW.width, SHADOW.depth).rotateX(-Math.PI / 2);
  const shadowMap = contactTexture();
  const bounceGeometry = new THREE.PlaneGeometry(BOUNCE_SIZE, BOUNCE_SIZE).rotateX(-Math.PI / 2);
  const bounceMap = bounceTexture();
  const chopsticks = ramen.getObjectByName("chopsticks") ?? null;

  const shadowMaterial = () =>
    new THREE.MeshBasicMaterial({
      map: shadowMap,
      transparent: true,
      depthWrite: false,
      opacity: 0,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

  /** The stack: one instanced porcelain per dish, so a bowl keeps its glaze when it is washed. */
  const stackAt = world.bowls[STACK.stool].getWorldPosition(new THREE.Vector3());
  stackAt.x += STACK.at.x;
  stackAt.z += STACK.at.z;
  const piles = new Map();
  let rise = 0.032;
  ramen.updateWorldMatrix(true, true);
  for (const dishId of dishIds) {
    const source = ramen.getObjectByName(`dish_${dishId}`);
    const shell = source?.children.find((child) => /^bowl/i.test(child.name));
    let part = null;
    shell?.traverse((node) => {
      if (!part && node.isMesh) part = node;
    });
    if (!part) continue;
    const local = new THREE.Matrix4().copy(source.matrixWorld).invert().multiply(part.matrixWorld);
    if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
    box.copy(part.geometry.boundingBox).applyMatrix4(local);
    if (!piles.size) rise = (box.max.y - box.min.y) * STACK.nest;
    const mesh = new THREE.InstancedMesh(part.geometry, part.material, STACK.cap);
    mesh.name = `bowl_stack_${dishId}`;
    mesh.count = 0;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    piles.set(dishId, { mesh, local });
  }
  const stackShadow = new THREE.Mesh(shadowGeometry, shadowMaterial());
  stackShadow.renderOrder = 1;
  stackShadow.position.copy(stackAt);
  stackShadow.position.y += 0.0015;
  stackShadow.position.z += SHADOW.forward;
  scene.add(stackShadow);
  const stack = { known: false, shown: 0, fall: 0, glaze: new Map(), dirty: true, veiled: false, veil: 0 };

  /** Takes the stack out of the picture, or puts it back, a moment after `away` changes. */
  function veilStack(away, dt) {
    if (away === stack.veiled) {
      stack.veil = 0;
      return;
    }
    stack.veil += dt;
    if (stack.veil < STACK.veil) return;
    stack.veiled = away;
    stack.veil = 0;
    for (const pile of piles.values()) pile.mesh.visible = !away;
    stackShadow.visible = !away;
  }

  function drawStack() {
    stack.dirty = false;
    for (const pile of piles.values()) pile.mesh.count = 0;
    const bowls = stackBowls(stack.shown, dishIds);
    bowls.forEach((bowl, slot) => {
      const pile = piles.get(stack.glaze.get(bowl.index) ?? bowl.dish) ?? piles.values().next().value;
      if (!pile) return;
      const air = slot === bowls.length - 1 ? STACK.fall * (1 - (1 - stack.fall) ** 2) : 0;
      place
        .makeRotationY(bowl.yaw)
        .setPosition(stackAt.x + bowl.x, stackAt.y + slot * rise + air, stackAt.z + bowl.z)
        .multiply(pile.local);
      pile.mesh.setMatrixAt(pile.mesh.count++, place);
    });
    for (const pile of piles.values()) pile.mesh.instanceMatrix.needsUpdate = true;
    stackShadow.material.opacity = bowls.length ? shade : 0;
  }

  /**
   * `count` is the room's stack, or null while it is not known: before there
   * is a room, and for a frame when the room is a new one. present/tables.js
   * `stackStep` says what the stack shows next.
   */
  function growStack(count, dt) {
    if (count === null || count === undefined) {
      stack.known = false;
      return;
    }
    const awaited = leaving.filter((item) => item.phase === "limbo").length;
    const step = stackStep(stack.known ? stack.shown : null, count, leaving.length - awaited, awaited);
    if (!stack.known || (!step.drop && step.shown !== stack.shown)) {
      stack.known = true;
      stack.dirty ||= stack.shown !== step.shown || stack.fall > 0;
      stack.shown = step.shown;
      stack.fall = 0;
    } else if (stack.fall > 0) {
      stack.fall = Math.max(0, stack.fall - dt / STACK.land);
      stack.dirty = true;
      if (stack.fall === 0) {
        const top = Math.min(stack.shown, STACK.cap) - 1;
        onStacked?.(new THREE.Vector3(stackAt.x, stackAt.y + top * rise, stackAt.z));
      }
    } else if (step.drop) {
      stack.shown += 1;
      stack.fall = 1;
      stack.dirty = true;
    }
    if (stack.dirty) drawStack();
  }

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
    const shadow = new THREE.Mesh(shadowGeometry, shadowMaterial());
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
      lost: null,
      carried: spec.place === "owner" ? 1 : 0,
      sipped: 0,
      age: 0,
      placed: false,
      left: false,
      away: false,
      sticks: null,
      thread: null,
      caption: null,
      captionAt: null,
      captionText: null,
    };
  }

  /** Lays the chopsticks across the rim and swaps the bowl's steam for a thread. */
  function leave(slot, spec) {
    slot.left = true;
    slot.away = Boolean(spec.away);
    slot.bowl.setSteam(false);
    slot.thread ??= steam?.emitter?.({ parent: slot.bowl.steamAnchor, kind: "lift", rate: 0 }) ?? null;
    if (slot.sticks || !chopsticks) return;
    const pair = chopsticks.clone(true);
    pair.position.set(0, 0, 0);
    pair.quaternion.identity();
    box.setFromObject(pair);
    pair.position.z = -(box.min.z + box.max.z) / 2;
    pair.traverse((node) => {
      if (node.isMesh) node.castShadow = node.receiveShadow = true;
    });
    slot.sticks = new THREE.Group();
    slot.sticks.name = "left_chopsticks";
    slot.sticks.add(pair);
    slot.sticks.rotation.y = Math.PI / 2 + LEFT_STICKS.yaw;
    slot.sticks.position.set(0, slot.bowl.shape.rimY + STICK_RADIUS, LEFT_STICKS.offset);
    slot.bowl.object.add(slot.sticks);
  }

  function undress(slot) {
    slot.sticks?.removeFromParent();
    slot.sticks = null;
    slot.thread?.dispose();
    slot.thread = null;
    slot.caption?.dispose();
    slot.caption = null;
    slot.captionText = null;
    slot.captionAt?.removeFromParent();
    slot.captionAt = null;
  }

  /** The guest it belonged to came back to it. */
  function reclaim(slot) {
    undress(slot);
    slot.left = false;
    slot.away = false;
    slot.bowl.setSteam(true);
  }

  function discard(slot) {
    undress(slot);
    slot.bowl.dispose();
    slot.bowl.object.removeFromParent();
    slot.shadow.removeFromParent();
    slot.shadow.material.dispose();
    slot.bounce.removeFromParent();
    slot.bounce.material.dispose();
  }

  function drop(stool) {
    if (slots[stool]) discard(slots[stool]);
    slots[stool] = null;
  }

  /** Takes a left bowl out of the specs' hands and keeps it standing until it is sent off. */
  function retire(stool) {
    const slot = slots[stool];
    slots[stool] = null;
    slot.caption?.dispose();
    slot.caption = null;
    slot.captionText = null;
    const item = { slot, stool, phase: "limbo", t: 0, by: "owner", from: slot.bowl.object.position.clone() };
    leaving.push(item);
    return item;
  }

  function stepLeaving(dt, owner) {
    for (let i = leaving.length - 1; i >= 0; i--) {
      const item = leaving[i];
      item.t += dt;
      const slot = item.slot;
      slot?.bowl.update(dt);
      if (item.phase === "limbo") {
        if (item.t < CLEARING.limbo) continue;
        discard(slot);
        leaving.splice(i, 1);
      } else if (item.phase === "wait") {
        const near = owner ? Math.abs(owner.x - item.from.x) < CLEARING.near : false;
        if (!near && item.t < CLEARING.wait[item.by]) continue;
        item.phase = "pull";
        item.t = 0;
        slot.thread?.setRate(0);
      } else if (item.phase === "pull") {
        const k = smooth(Math.min(1, item.t / CLEARING.pull));
        slot.bowl.object.position.z = item.from.z - CLEARING.back * k;
        slot.shadow.material.opacity = shade * (1 - k);
        slot.bounce.material.opacity = BOWL_BOUNCE.opacity * (1 - k);
        slot.shadow.position.z = slot.bowl.object.position.z + SHADOW.forward;
        if (item.t < CLEARING.pull) continue;
        item.phase = "sink";
        item.t = 0;
      } else if (item.phase === "sink") {
        const k = Math.min(1, item.t / CLEARING.sink);
        slot.bowl.object.position.y = item.from.y - CLEARING.drop * k * k;
        slot.bowl.object.position.z = item.from.z - CLEARING.back - 0.06 * k;
        if (k < 1) continue;
        discard(slot);
        item.slot = null;
        item.phase = "wash";
        item.t = 0;
      } else if (item.t >= CLEARING.wash) leaving.splice(i, 1);
    }
  }

  /** The line over a bowl from another cart, up while the camera looks at it. */
  function caption(slot, spec, view) {
    if (!labels || !view.camera) return;
    const text = spec.away ? awayCaption(spec, view.now ?? spec.at) : null;
    if (text !== slot.captionText) {
      slot.caption?.dispose();
      slot.caption = null;
      slot.captionText = text;
      if (text) {
        if (!slot.captionAt) {
          slot.captionAt = new THREE.Object3D();
          slot.captionAt.position.y = CAPTION_LIFT;
          slot.bowl.object.add(slot.captionAt);
        }
        slot.caption = labels.caption(slot.captionAt, text);
      }
    }
    if (!slot.caption) return;
    view.camera.getWorldPosition(eye);
    view.camera.getWorldDirection(gaze);
    toBowl.copy(slot.bowl.object.position).sub(eye);
    slot.caption.setVisible(toBowl.length() < CAPTION_GAZE.far && gaze.angleTo(toBowl) < CAPTION_GAZE.angle);
  }

  const everyBowl = (fn) => {
    for (const slot of slots) if (slot) fn(slot.bowl.object);
    for (const item of leaving) if (item.slot) fn(item.slot.bowl.object);
    for (const pile of piles.values()) fn(pile.mesh);
  };

  return {
    get(stool) {
      return slots[stool]?.bowl ?? null;
    },
    /** Shows or hides every bowl for one render pass without touching `visible`. */
    setLayer(on) {
      everyBowl((object) =>
        object.traverse((node) => {
          if (on) node.layers.enable(0);
          else node.layers.disable(0);
        }),
      );
    },
    describe() {
      return slots.map((slot) =>
        slot
          ? {
              dish: slot.dish,
              remaining: slot.shown,
              ...(slot.bowl.stolen.length ? { stolen: slot.bowl.stolen } : null),
              ...(slot.left ? { left: true, away: slot.away, caption: slot.captionText } : null),
            }
          : null,
      );
    },
    /** What the stack shows: bowls counted, bowls drawn, and left bowls on their way by stage. */
    get stack() {
      return {
        count: stack.shown,
        drawn: [...piles.values()].reduce((sum, pile) => sum + pile.mesh.count, 0),
        leaving: leaving.map((item) => item.phase),
        veiled: stack.veiled,
        position: stackAt,
      };
    },
    /**
     * A `cleared` event: the left bowl of that stool goes to the owner and a
     * clean one to the stack. The stack keeps the glaze of a bowl seen leaving.
     */
    clear(event) {
      if (Number.isInteger(event.stack) && piles.has(event.dish)) stack.glaze.set(event.stack - 1, event.dish);
      let item = leaving.find((entry) => entry.stool === event.stool && entry.phase === "limbo");
      if (!item && slots[event.stool]?.left) item = retire(event.stool);
      if (!item) return;
      item.phase = "wait";
      item.t = 0;
      item.by = event.by === "sit" ? "sit" : "owner";
    },
    /**
     * specs: BowlSpec[6]. extra(stool) -> { shown, sipping, carry }
     * view: { now, stack, owner, camera, closeUp } the server clock, the
     * room's stack count, where the owner stands, the camera that reads
     * captions, and the stool whose bowl fills the picture, if one does.
     * While a guest sips, the noodle lift in src/ramen/eating.js is the one
     * mover of the bowl and this leaves its transform alone. The last noodles
     * sink out of sight first, because the nest does not tilt with the broth.
     */
    sync(specs, extra, dt, view = {}) {
      for (let stool = 0; stool < slots.length; stool++) {
        const spec = specs[stool];
        let slot = slots[stool];
        const left = spec?.place === "left";
        if (slot && (!spec || slot.dish !== spec.dish || (slot.left && !left && spec.place !== "counter"))) {
          if (slot.left) retire(stool);
          else drop(stool);
          slot = null;
        }
        if (!spec) continue;
        if (!slot) {
          if (leaving.some((item) => item.stool === stool && item.slot)) continue;
          slot = slots[stool] = make(stool, spec);
        }
        if (left && !slot.left) leave(slot, spec);
        else if (!left && slot.left) reclaim(slot);
        const info = extra(stool) ?? {};
        const shown = info.shown ?? spec.remaining;
        if (shown !== slot.shown) {
          const fresh = slot.shown < 0;
          slot.shown = shown;
          slot.bowl.setRemaining(shown, fullBowl);
          if (fresh) slot.bowl.settle();
        }
        // A left bowl says nothing of it and stays as its guest left it.
        if (spec.lost !== undefined && spec.lost !== slot.lost) {
          const fresh = slot.age === 0;
          slot.lost = spec.lost;
          slot.bowl.setLost(spec.lost);
          if (fresh) slot.bowl.settle();
        }
        slot.age += dt;
        slot.bowl.update(dt);
        if (left) {
          slot.thread?.setRate(leftSteam((view.now ?? spec.at) - spec.at));
          caption(slot, spec, view);
        }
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
      stepLeaving(dt, view.owner ?? null);
      growStack(view.stack, dt);
      veilStack(view.closeUp === STACK.stool, dt);
    },
    dispose() {
      for (let stool = 0; stool < slots.length; stool++) drop(stool);
      for (const item of leaving) if (item.slot) discard(item.slot);
      leaving.length = 0;
      for (const pile of piles.values()) {
        pile.mesh.removeFromParent();
        pile.mesh.dispose();
      }
      stackShadow.removeFromParent();
      stackShadow.material.dispose();
      shadowGeometry.dispose();
      shadowMap.dispose();
      bounceGeometry.dispose();
      bounceMap.dispose();
    },
  };
}
