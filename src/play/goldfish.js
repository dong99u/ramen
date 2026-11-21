import contract from "../../shared/contract.json" with { type: "json" };
import { allowed } from "./emote.js";
import { named } from "./words.js";

const { use, tub } = contract.world.festival.goldfish;
/** Down at the tub's long side, the hand low over the water, for as long as the round is on. */
const CROUCH = { x: use.at[0], z: use.at[2], yaw: use.yaw, enter: "crouch_down", clip: "crouch_idle", leave: "crouch_up", hands: true };
/** The middle of the water, where the splash is heard. */
const WATER = [(tub.minX + tub.maxX) / 2, tub.y, (tub.minZ + tub.maxZ) / 2];
/** Seconds the catch stays up over the guest's head. */
const SHOUT = 3.4;

/** Nothing of the booth is a spot of the play round: its button is the festival's (festival/places.js), and a round starts from its sheet. */
const noSpots = () => [];

/**
 * 금붕어 뜨기: the guest crouches at the tub while their round is on. The
 * snapshot's `scoop` says so, so a guest who comes to the cart meanwhile sees
 * it too; getting up is the snapshot's as well, when the catch is in or they
 * walk off.
 */
const goldfish = {
  kind: "goldfish",
  label: "금붕어 뜨기",
  icon: "fish",
  offer: "place",
  clips: { guest: [CROUCH.enter, CROUCH.clip, CROUCH.leave] },
  did: "금붕어를 뜨기 시작했어요.",
  available: (view) => allowed("goldfish", view),
  spots: noSpots,
  mount(ctx) {
    /** By guest id: whether their body is crouched at the tub, and the body it was said to. */
    const drawn = new Map();
    return {
      update({ guests }) {
        const here = new Set();
        for (const guest of guests) {
          const actor = ctx.actorOf(guest.id);
          if (!actor) continue;
          here.add(guest.id);
          const down = Boolean(guest.scoop);
          const was = drawn.get(guest.id);
          if (was?.actor === actor && was.down === down) continue;
          if (down || was?.actor === actor) actor.settle(down ? CROUCH : null);
          drawn.set(guest.id, { actor, down });
        }
        for (const id of [...drawn.keys()]) if (!here.has(id)) drawn.delete(id);
      },
      describe: () => [...drawn].filter(([, { down }]) => down).map(([id]) => id),
      dispose() {
        drawn.clear();
      },
    };
  },
  stage(ctx, event) {
    ctx.soundAt("dripB", WATER, { by: event.id, volume: 0.5, rate: 0.8 });
  },
};

/**
 * The catch of a round, as the room counted it: everyone at the cart sees
 * how many fish over the guest's head as they get up. The page never sends
 * it: the room plays it when the catch is judged.
 */
const goldfishDone = {
  kind: "goldfish_done",
  label: "금붕어 결과",
  icon: "fish",
  offer: "place",
  clips: {},
  available: () => ({ reason: "judge" }),
  spots: noSpots,
  line(event, { myId, names }) {
    const fish = event.fish > 0 ? `금붕어 ${event.fish}마리를 떴어요` : "금붕어를 한 마리도 못 떴어요";
    return event.id === myId ? `${fish}.` : `${named(names, event.id)}이 ${fish}.`;
  },
  stage(ctx, event) {
    ctx.shout(event.id, event.fish > 0 ? `금붕어 ${event.fish}마리!` : "한 마리도 못 떴어요…", SHOUT, "guest");
    if (event.fish > 0) ctx.soundAt("dripC", WATER, { by: event.id, volume: 0.6, rate: 1.3 });
  },
};

export default [goldfish, goldfishDone];
