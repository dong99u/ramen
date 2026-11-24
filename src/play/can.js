import * as THREE from "three";
import contract from "../../shared/contract.json" with { type: "json" };
import { allowed } from "./emote.js";

const W = contract.world;
const { vending } = W.play;
/** The looping arm poses that carry a can, on the feet and on a stool. */
const CARRY = { standing: "hold_can", seated: "hold_can_seated" };
/** The clips that do something with the can: while one plays, the can goes where the hand goes. */
const USES = ["drink", "drink_seated", "cheers", "cheers_seated"];
/**
 * The clips of the whole body whose right hand carries food to the mouth: a
 * mouthful's own, and `eat` again when it is a topping off the neighbour's
 * bowl (steal.js). While one plays, the can stands on the counter.
 */
const FEEDS = ["eat", "sip"];
/**
 * The clips of the arm whose right hand must be empty, a slap of 하이파이브:
 * while one plays, the can is put down as for busy hands, and is back in the
 * hand after it.
 */
const EMPTIES = ["highfive"];
/** Half the can's height: its origin is at its middle. */
const HALF = 0.052;

/**
 * Seconds after the press. The recording's button thump is at its start and
 * the can clatters into the tray from `lands`; it lies there until `leaves`
 * and is in the hand at `held`.
 */
export const VEND = { lands: 0.44, leaves: 0.95, held: 1.3 };
/**
 * Where a seated guest's can stands while the hand is busy with a bite, and
 * for the guest's own eyes, who see no arm of theirs: on the counter to the
 * right of the bowl, metres from the stool's middle and the bowl's line.
 */
export const REST = { x: 0.24, z: 0.07 };

/** The middle of the machine's front, for a tap on it. */
const FRONT = [vending.press[0], 0.95, vending.stand.at[2]];
const stand = { x: vending.stand.at[0], z: vending.stand.at[2], yaw: vending.stand.yaw };
const port = new THREE.Vector3(...vending.port);
const from = new THREE.Vector3();
const to = new THREE.Vector3();
const scale = new THREE.Vector3();
const upright = new THREE.Quaternion();
const tilt = new THREE.Quaternion();

/**
 * Where the can a guest holds is drawn: "tray" (it has dropped, the hand has
 * not taken it), "air" (on its way to the hand), "counter" (stood beside the
 * bowl), "away" (put away while the hands are busy) or "hand".
 *
 * since     seconds since it came out of the machine (Infinity for a can that was there before)
 * seated    the guest sits on a stool
 * eating    the right hand has food in it: a mouthful, or a topping taken off the neighbour's bowl
 * own       the guest's own body is not drawn (the seat is seen through their eyes)
 * busy      the hands are needed: a clip of the whole body needs both (a stroke
 *           of the cat), or an arm's clip needs the right hand empty (a high
 *           five). On a stool the can stands on the counter meanwhile.
 * using     a sip or a 건배 is on: the guest who sees no arm of theirs still
 *           sees their can go up to the lips, and across to the neighbour's
 */
export function canPlace({ since, seated, eating, own, busy, using = false }) {
  if (since < VEND.lands) return "away";
  if (since < VEND.leaves) return "tray";
  if (since < VEND.held) return "air";
  if (busy) return seated ? "counter" : "away";
  if (seated && (eating || (own && !using))) return "counter";
  return own && !seated ? "away" : "hand";
}

/** The cans of the cart: one in the hand of every guest the snapshot says holds one. */
function mount(ctx) {
  /** By guest id: { object, steam, open, where, lifted, stool }; `stool` is the one they last sat on. */
  const cans = new Map();
  /** By guest id: the server ms their can came out of the machine. */
  const vended = new Map();
  let model = null;
  let reading = false;

  function read() {
    if (model || reading) return;
    reading = true;
    ctx.props
      .take("can_hot")
      .then((object) => {
        model = object;
      })
      .catch(() => {})
      .finally(() => {
        reading = false;
      });
  }

  function make() {
    const object = model.clone();
    object.matrixAutoUpdate = false;
    ctx.scene.add(object);
    const steam = ctx.steam.emitter({ parent: object, offset: [0, HALF + 0.01, 0], kind: "lift", rate: 0.3, scale: 0.6 });
    steam.setActive(false);
    return { object, steam, open: false, where: "away", lifted: null, stool: null };
  }

  function drop(id) {
    const can = cans.get(id);
    if (!can) return;
    can.steam.dispose();
    can.object.removeFromParent();
    cans.delete(id);
  }

  return {
    /** A can came out of the machine for this guest at server ms `t`. */
    vend(id, t) {
      vended.set(id, t);
    },
    /** Opens the guest's can. True when it was shut: this is its first sip. */
    open(id) {
      const can = cans.get(id);
      if (!can || can.open) return false;
      can.open = true;
      return true;
    },
    update({ guests, now, dt }) {
      const holding = new Set();
      for (const guest of guests) {
        const actor = ctx.actorOf(guest.id);
        if (guest.hold !== "can" || !actor) continue;
        holding.add(guest.id);
        if (!model) {
          read();
          continue;
        }
        if (!cans.has(guest.id)) cans.set(guest.id, make());
        const can = cans.get(guest.id);
        const since = (now - (vended.get(guest.id) ?? -Infinity)) / 1000;
        const seated = actor.seatBlend > 0.5;
        const where = canPlace({
          since,
          seated,
          eating: actor.eating || FEEDS.includes(actor.animator.state.shot),
          own: !actor.rig.model.visible,
          busy: actor.handsBusy || EMPTIES.includes(actor.animator.state.layer),
          using: USES.includes(actor.animator.state.layer),
        });
        can.where = where;
        if (where !== "hand" && where !== "counter") can.lifted = null;
        actor.carry(since >= VEND.leaves ? CARRY : null);
        can.object.visible = where !== "away";
        can.steam.setActive(can.open && where !== "away");
        if (where === "hand" || where === "counter") {
          // Between the hand and the counter it is carried, not swapped: `lifted` is how far it is in the hand.
          const goal = where === "hand" ? 1 : 0;
          const step = Math.min(1, dt / 0.16);
          can.lifted = can.lifted === null ? goal : THREE.MathUtils.clamp(can.lifted + (goal > can.lifted ? step : -step), 0, 1);
          actor.grip.matrixWorld.decompose(to, tilt, scale);
          // Getting up, the body is still on the stool for a moment after the room has taken the stool away.
          if (guest.stool != null) can.stool = guest.stool;
          if (can.lifted < 1 && seated && can.stool != null) {
            const seat = ctx.world.seats[can.stool].position;
            from.set(seat.x + REST.x, W.counterTop + HALF, W.bowlZ + REST.z);
            const k = can.lifted * can.lifted * (3 - 2 * can.lifted);
            to.lerpVectors(from, to, k);
            tilt.slerpQuaternions(upright, tilt, k);
          }
          can.object.matrix.compose(to, tilt, scale.setScalar(1));
        } else if (where === "tray") {
          // It tumbles in on its side and rocks to a stop.
          const k = Math.min(1, (since - VEND.lands) / 0.3);
          tilt.set(Math.SQRT1_2, 0, 0, Math.SQRT1_2);
          from.copy(port).setY(port.y + 0.05 * (1 - k) * Math.abs(Math.cos(k * 9)));
          can.object.matrix.compose(from, tilt, scale.setScalar(1));
        } else if (where === "air") {
          const k = THREE.MathUtils.smoothstep((since - VEND.leaves) / (VEND.held - VEND.leaves), 0, 1);
          actor.grip.matrixWorld.decompose(to, tilt, scale);
          from.copy(port).lerp(to, k);
          from.y += 0.12 * Math.sin(Math.PI * k);
          can.object.matrix.compose(from, tilt, scale.setScalar(1));
        }
      }
      for (const id of [...cans.keys()])
        if (!holding.has(id)) {
          drop(id);
          vended.delete(id);
          ctx.actorOf(id)?.carry(null);
        }
    },
    /** Where each guest's can is drawn right now, for the browser test: { [id]: { where, open, at } }. */
    describe() {
      return Object.fromEntries(
        [...cans].map(([id, can]) => [
          id,
          {
            where: can.where,
            open: can.open,
            at: from.setFromMatrixPosition(can.object.matrix).toArray().map((v) => Math.round(v * 1000) / 1000),
          },
        ]),
      );
    },
    dispose() {
      for (const id of [...cans.keys()]) drop(id);
    },
  };
}

/** 자판기: a press, a clunk, a hot can in the tray and then in the hand. */
export default {
  kind: "can",
  label: "캔 뽑기",
  icon: "can",
  offer: "place",
  clips: { guest: Object.values(CARRY) },
  props: ["can_hot"],
  did: "자판기에서 따뜻한 캔을 뽑았어요.",
  available: (view) => allowed("can", view),
  spots: (view) => [
    {
      at: FRONT,
      reach: 0.6,
      stand,
      status: "자판기 앞이에요.",
      detail: "따뜻한 캔 하나, 그냥 드려요.",
      off: allowed("can", view),
    },
  ],
  mount,
  stage(ctx, event) {
    ctx.parts.can?.vend(event.id, event.t);
    ctx.face(event.id, stand.yaw, VEND.held);
    ctx.soundAt("vendingClunk", vending.port, { by: event.id, volume: 0.7 });
  },
};
