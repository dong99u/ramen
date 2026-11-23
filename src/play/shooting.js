import contract from "../../shared/contract.json" with { type: "json" };
import { readCorkPick } from "../../shared/shooting.js";
import { createStall, SHELF_MIDDLE } from "../festival/shooting-stall.js";
import { allowed } from "./emote.js";
import { named } from "./words.js";

const { use } = contract.world.festival.shooting;
/** At the counter, square to the shelves, for as long as the round is on: the arms are the stall's (shooting-stall.js `hold`). */
const STAND = { x: use.at[0], z: use.at[2], yaw: use.yaw, clip: "idle", hands: true };
/** Seconds the round's result stays up over the guest's head, and before the keeper stocks the shelves again. */
const SHOUT = 3.4;
const RESTOCK = 3;

/** Nothing of the stall is a spot of the play round: its button is the festival's (festival/places.js), and a round starts there. */
const noSpots = () => [];

/**
 * 사격: the guest steps up to the counter for their round. The snapshot's
 * `aim` says so, so a guest who comes to the cart meanwhile sees them there
 * with the gun up; it ends with the result, or when they walk off. The kind's
 * part of the scene is the whole stall: its prizes, the corks in the air and
 * the guns of the guests at the counter.
 */
const shoot = {
  kind: "shoot",
  label: "사격",
  icon: "target",
  offer: "place",
  clips: {},
  did: "사격을 시작했어요.",
  available: (view) => allowed("shoot", view),
  spots: noSpots,
  mount(ctx) {
    const stall = createStall(ctx);
    /** By guest id: the body their stand was said to, while they are at the counter. */
    const standing = new Map();
    /** Where each guest's last cork went, so their gun stays on it. */
    const aims = new Map();
    return {
      stall,
      aims,
      update(frame) {
        const here = new Set();
        // This guest's own gun is their round's to point (festival/shooting.js).
        const me = ctx.me?.() ?? null;
        for (const guest of frame.guests) {
          const actor = ctx.actorOf(guest.id);
          if (!actor || guest.id === me) continue;
          here.add(guest.id);
          const up = Boolean(guest.aim);
          const was = standing.get(guest.id);
          if (up && was !== actor) actor.settle(STAND);
          if (!up && was) actor.settle(null);
          if (up) standing.set(guest.id, actor);
          else standing.delete(guest.id);
          stall.aimAt(guest.id, up ? (aims.get(guest.id) ?? SHELF_MIDDLE) : null);
        }
        for (const id of [...standing.keys()]) if (!here.has(id)) standing.delete(id), stall.aimAt(id, null);
        stall.update(frame);
      },
      describe: () => ({ ...stall.describe(), standing: [...standing.keys()] }),
      dispose() {
        standing.clear();
        stall.dispose();
      },
    };
  },
  stage(ctx) {
    // The shelves are full again for every round, whoever's it is.
    ctx.parts.shoot?.stall.restock();
  },
};

/**
 * One cork of another guest's round, flying from their gun to where it went
 * (shared/shooting.js `corkPick`). The guest's own corks are their round's.
 */
const cork = {
  kind: "cork",
  label: "코르크",
  icon: "target",
  offer: "round",
  clips: {},
  line: () => null,
  available: (view, target, pick) => allowed("cork", view, null, { pick }),
  spots: noSpots,
  stage(ctx, event) {
    const part = ctx.parts.shoot;
    const went = readCorkPick(event.pick);
    if (!part || !went || event.id === ctx.me || ctx.late > 1) return;
    const to = went.prize ? part.stall.prizePoint(went.prize) : part.stall.cellPoint(went.cell);
    part.aims.set(event.id, to);
    part.stall.aimAt(event.id, to);
    part.stall.fire({ by: event.id, from: part.stall.muzzle(event.id), to, prize: went.prize, fell: went.prize ? went.fell : null });
  },
};

/**
 * The round as the room counted it: everyone at the cart sees over the
 * guest's head how many prizes fell as they step back. The page never sends
 * it: the room plays it when the round is judged.
 */
const shootDone = {
  kind: "shoot_done",
  label: "사격 결과",
  icon: "target",
  offer: "place",
  clips: {},
  available: () => ({ reason: "judge" }),
  spots: noSpots,
  line(event, { myId, names }) {
    const down = event.hits > 0 ? `경품 ${event.hits}개를 맞혀 떨어뜨렸어요` : "경품을 하나도 못 떨어뜨렸어요";
    return event.id === myId ? `${down}.` : `${named(names, event.id)}이 ${down}.`;
  },
  stage(ctx, event) {
    const part = ctx.parts.shoot;
    part?.aims.delete(event.id);
    // The keeper stocks the shelves again a moment after a round, unless the next one has begun.
    ctx.after(RESTOCK, () => part && !part.stall.busy && part.stall.restock());
    if (event.score === undefined) return;
    ctx.shout(event.id, event.hits > 0 ? `사격 ${event.score}점!` : "하나도 못 맞혔어요…", SHOUT, "guest");
  },
};

export default [shoot, cork, shootDone];
