import { world as W } from "../config.js";
import { onStreet } from "./colliders.js";

const { vending } = W.play;
/** The can of props.glb (can_hot): its origin is at its middle and it stands along its Y. Kilograms of an empty steel can. */
const CAN = { radius: 0.033, half: 0.052, mass: 0.04 };
/** Metres from the machine at which the cans are read and laid out: a guest walking down the alley has them before they get there. */
const NEAR = 8;
/**
 * Where the empty cans lie, [x, z, the heading of the can's length]: on the
 * paving to either side of the machine, by the left wall of the alley run,
 * clear of the spot a guest uses the machine from and of every col_ box.
 */
const SPOTS = [
  [-2.42, 11.95, 0.4],
  [-2.18, 12.2, 1.9],
  [-2.45, 12.4, 2.7],
  [-2.36, 10.5, 1.2],
  [-2.1, 10.3, 0.2],
];

/**
 * 빈 캔: a few empty cans on the ground by the vending machine that a guest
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
      .take("can_hot")
      .then((model) => {
        if (gone) return;
        for (const [x, z, yaw] of SPOTS) {
          const object = model.clone();
          object.position.set(x, CAN.radius, z);
          object.rotation.set(Math.PI / 2, yaw, 0, "YXZ");
          scene.add(object);
          const body = physics.addProp(object, { shape: { capsule: [CAN.radius, CAN.half] }, mass: CAN.mass, inside: onStreet });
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
