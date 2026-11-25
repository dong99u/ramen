import { KICK_CAN, KINDS, LOOSE, looseIn, things } from "../../shared/loose.js";
import { world as W } from "../config.js";
import { onStreet } from "./colliders.js";

const { vending } = W.play;
/** Metres from the machine at which the cans are read and laid out: a guest walking down the alley has them before they get there. */
const NEAR = 8;
/** Metres from the can of 깡통차기 at which it is: from the park's gate a guest sees it standing in its circle. */
const NEAR_KICK = 26;
/** Two places this near, in metres, are one: the room keeps a place to the millimetre. */
const SAME = 0.002;
/** A can under a foot (`press`): how much of its height it loses, and for how long it is out of shape. */
const PRESS = { by: 0.55, ms: 420 };

const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * Whose a can is on this page, and what it becomes next.
 *
 * - `free`: nobody's. It is held where the room has it, out of the simulation, until this page's guest reaches it.
 * - `mine`: this page set it moving. It is simulated here and the room is told where it is.
 * - `theirs`: another guest's page moves it. It is out of the simulation and follows what the room says.
 *
 * `theirs` is that the room names another guest as its mover, `awake` that
 * this guest's feet, or a can this page is already moving, reached it and it
 * moves in this page's simulation (physics.js lets a held thing go for
 * nothing else), and `settled` that it lies still and the room has it there
 * (or would not have it at all).
 */
export function nextState(state, { theirs, awake, settled }) {
  if (theirs) return "theirs";
  if (state === "theirs") return "free";
  if (state === "free") return awake ? "mine" : "free";
  return settled ? "free" : "mine";
}

/**
 * 빈 캔: the empty cans of shared/loose.js on the ground by the vending
 * machine that a guest knocks about by walking or running into them
 * (physics.js `addProp`). They do not hold a guest up. One that gets off the
 * street is put back where it was laid. The can of 깡통차기 (shared/kankeri.js)
 * is one more of them, standing in its circle on the park's field: the room
 * stands it back there whenever it comes to rest, and this page follows.
 *
 * Every guest of the cart sees them in the same place. The page whose guest
 * set a can moving simulates it and tells the room where it is; every other
 * page shows it where the room says. `update` is handed the room client
 * (src/net/room-client.js) for that. A can the room does not keep (no room,
 * or a server of the build before this) is this page's own.
 */
export function createLitter({ scene, physics, props, clock = () => performance.now() }) {
  /** { id, object, body, state, lies, sentAt, restAt, pressed }: the drawn can, what physics.js answers for it, where it was last laid, and since when a foot is on it. */
  const cans = [];
  /** The kinds whose things were asked for: the cans come when the guest nears the machine, the can of 깡통차기 when they near the field. */
  const asked = new Set();
  let gone = false;
  /** When this page last told the room of any can. */
  let toldAt = -Infinity;

  function scatter(kind) {
    asked.add(kind);
    const { model: name, radius, half, mass, scale = 1 } = KINDS[kind];
    props
      .take(name)
      .then((model) => {
        if (gone) return;
        for (const [id, { at, rot }] of Object.entries(things).filter(([, thing]) => thing.kind === kind)) {
          const object = model.clone();
          if (scale !== 1) object.scale.multiplyScalar(scale);
          object.position.set(...at);
          object.quaternion.set(...rot);
          scene.add(object);
          const body = physics.addProp(object, { shape: { capsule: [radius, half] }, mass, inside: onStreet });
          const can = { id, object, body, state: "free", lies: null, sentAt: -Infinity, restAt: null, back: 0, pressed: null };
          lay(can, { at, rot });
          cans.push(can);
        }
      })
      // Without props.glb there are no cans on the ground, and nothing else is missing.
      .catch(() => {});
  }

  function lay(can, { at, rot }) {
    can.body.lay(at, rot);
    can.lies = [...at];
  }

  /** The can lies still and its page has no more to say of it. `said` is the room's word, null for a can of the page's own. */
  function settled(can, said, room, now) {
    if (!can.body.resting) return false;
    if (!said) return true;
    // The room has it at rest where it lies here.
    if (said.owner !== room.id && apart(said.at, can.body.at) <= SAME) return true;
    // The room was told and still has it elsewhere: it would not take this page's word.
    return can.restAt !== null && now - can.restAt > LOOSE.ownerMs;
  }

  const enter = {
    /** Held where the room has it: the same on every page, to the millimetre. One the room does not keep is held where it stopped. */
    free(can, said) {
      lay(can, said ?? { at: can.body.at, rot: can.body.rot });
    },
    mine(can) {
      can.sentAt = -Infinity;
      can.restAt = null;
    },
    theirs() {},
  };

  const during = {
    /** A can the room has moved while this page was not looking (another cart, a link that came back) goes where the room has it. */
    free(can, said) {
      if (said && apart(said.at, can.lies) > SAME) lay(can, said);
    },
    mine(can) {
      if (!can.body.resting) can.restAt = null;
    },
    theirs(can, said, room) {
      const drawn = room.sampleLoose(can.id) ?? said;
      can.body.follow(drawn.at, drawn.rot);
    },
  };

  /**
   * Tells the room of one of this page's cans: the one it has heard of least
   * lately. While a can moves that is where it is, and once it lies still
   * that it rests, until the room has it so.
   */
  function report(room, now) {
    if (now - toldAt < LOOSE.pageMs) return;
    let due = null;
    for (const can of cans) {
      if (can.state !== "mine" || !room.keepsLoose(can.id) || now - can.sentAt < LOOSE.sendMs) continue;
      if (!due || can.sentAt < due.sentAt) due = can;
    }
    if (!due) return;
    const rest = due.body.resting;
    if (!room.loose(due.id, { at: due.body.at, rot: due.body.rot, rest })) return;
    due.sentAt = toldAt = now;
    if (rest) due.restAt ??= now;
  }

  return {
    /**
     * Once a frame. `pose` is where this page's guest stands on the street,
     * null while they sit; `room` is the room client, null before there is one.
     */
    update(pose, room = null) {
      if (!asked.has("can") && pose && Math.hypot(pose.x - vending.stand.at[0], pose.z - vending.stand.at[2]) < NEAR) scatter("can");
      if (!asked.has("kick") && pose && Math.hypot(pose.x - things[KICK_CAN].at[0], pose.z - things[KICK_CAN].at[2]) < NEAR_KICK) scatter("kick");
      const now = clock();
      for (const can of cans) {
        const said = room?.keepsLoose(can.id) ? looseIn(room.state, can.id) : null;
        // The room put it back where it is laid (shared/loose.js `putBack`): whatever this page was doing with it, it is there.
        if (said && (said.back ?? 0) !== can.back) {
          can.back = said.back ?? 0;
          can.state = "free";
          lay(can, said);
        }
        const next = nextState(can.state, {
          theirs: Boolean(said?.owner) && said.owner !== room.id,
          awake: !can.body.resting,
          settled: can.state === "mine" && settled(can, said, room, now),
        });
        if (next !== can.state) {
          can.state = next;
          enter[next](can, said);
        }
        during[next](can, said, room);
        // A can a foot came down on is flat for a moment and springs back.
        if (can.pressed) {
          const { at, size } = can.pressed;
          const k = Math.min(1, (now - at) / PRESS.ms);
          const by = PRESS.by * Math.cos(k * Math.PI * 1.5) * (1 - k);
          can.object.scale.set(size.x * (1 + by * 0.5), size.y * (1 - by), size.z * (1 + by * 0.5));
          if (k >= 1) can.pressed = null;
        }
      }
      if (room) report(room, now);
    },
    /** A foot comes down on the thing `id` (the 술래's on the can of 깡통차기): it is squashed where it stands, and springs back. */
    press(id) {
      const can = cans.find((one) => one.id === id);
      if (can) can.pressed = { at: clock(), size: can.pressed?.size ?? can.object.scale.clone() };
    },
    /** Each can for the tests: { id, at: [x, y, z], state, resting }. A can is resting when it lies still and is nobody's. */
    describe() {
      return cans.map(({ id, body, state }) => ({
        id,
        at: body.at.map((v) => Math.round(v * 1000) / 1000),
        state,
        resting: state === "free" && body.resting,
      }));
    },
    dispose() {
      gone = true;
      for (const { object } of cans) object.removeFromParent();
    },
  };
}
