import { KINDS, things } from "../../shared/loose.js";
import { world as W } from "../config.js";
import { onStreet } from "./colliders.js";

const { vending } = W.play;
/** Metres from the machine at which the cans are read and laid out: a guest walking down the alley has them before they get there. */
const NEAR = 8;
/**
 * 빈 캔: the empty cans of shared/loose.js on the ground by the vending machine that a guest
 * knocks about by walking or running into them (physics.js `addProp`). They
 * do not hold a guest up, and they are this page's own: no other guest sees
 * them move, and the room knows nothing of them. One that gets off the street
 * is put back where it lay.
 */
export function createLitter({ scene, physics, props }) {
  /** { object, body }: the drawn can and what physics.js answers for it. */
  const cans = [];
  let asked = false;
  let gone = false;

  function scatter() {
    asked = true;
    props
      .take(KINDS.can.model)
      .then((model) => {
        if (gone) return;
        for (const { kind, at, rot } of Object.values(things)) {
          const { radius, half, mass } = KINDS[kind];
          const object = model.clone();
          object.position.set(...at);
          object.quaternion.set(...rot);
          scene.add(object);
          const body = physics.addProp(object, { shape: { capsule: [radius, half] }, mass, inside: onStreet });
          cans.push({ object, body });
        }
      })
      // Without props.glb the alley has no cans on the ground, and nothing else is missing.
      .catch(() => {});
  }

  return {
    /** `pose` is where this page's guest stands. */
    update(pose) {
      if (!asked && Math.hypot(pose.x - vending.stand.at[0], pose.z - vending.stand.at[2]) < NEAR) scatter();
    },
    /** Each can for the browser test: { at: [x, y, z], resting }. */
    describe() {
      return cans.map(({ body }) => ({ at: body.at.map((v) => Math.round(v * 1000) / 1000), resting: body.resting }));
    },
    dispose() {
      gone = true;
      for (const { object } of cans) object.removeFromParent();
    },
  };
}
