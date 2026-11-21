import { CAT, catAt, meowAt } from "../../shared/cat.js";
import contract from "../../shared/contract.json" with { type: "json" };
import { createCat } from "./cat.js";
import { allowed } from "./emote.js";

const clips = contract.clips.guest;
/** The stroke: down beside the cat, one pass of the hand over its head, and up again. */
const CROUCH = { enter: "crouch_down", clip: "crouch_idle", leave: "crouch_up", seconds: clips.crouch_idle.duration, hands: true };

/**
 * The guest's own camera during their stroke: `turn` radians round from
 * behind them, its middle `height` metres up, where a crouched guest's
 * shoulder and the cat's ears are (and on a phone the cat is then above the
 * stick).
 */
export const VIEW = { turn: 1.3, height: 0.85 };

/**
 * The way the guest's own camera looks during their stroke: over one
 * shoulder, most of the way round to side-on, from the open side of the
 * pocket park (the alley mouth, +Z). From behind, where the walk up to the
 * cat leaves it, their own crouched back covers the cat and the heart; from
 * fully side-on the things that stand along the walls beside the perches do.
 * `yaw` is the way the guest faces at the spot.
 */
export const sideOn = (yaw) => (Math.cos(yaw + VIEW.turn) < Math.cos(yaw - VIEW.turn) ? yaw + VIEW.turn : yaw - VIEW.turn);

/**
 * Whether the cat is under another guest's hand, as this page saw it begin
 * (`view.staged`). The room takes one stroke at a time (shared/play.js), and
 * a guest who is told so before they walk up does not end in the same spot.
 */
const stroked = (view) =>
  view.staged?.some((event) => event.play === "pet" && event.id !== view.me?.id && view.now < event.t + CAT.petMs) ?? false;

function free(view) {
  const no = allowed("pet", view);
  return (no === null || no.reason === "far") && stroked(view) ? { reason: "taken" } : no;
}

/**
 * 쓰다듬기: at the spot beside the perch the cat sits on. The cat itself is
 * this kind's part of the scene (cat.js): it is there for everyone, stroked
 * or not. Where it sits and whether it can be stroked is the shared clock's
 * (shared/cat.js), so the event carries nothing but its moment.
 */
export default {
  kind: "pet",
  label: "쓰다듬기",
  icon: "cat",
  offer: "place",
  clips: { guest: [CROUCH.enter, CROUCH.clip, CROUCH.leave] },
  props: ["cat", "fx_heart"],
  did: "고양이를 쓰다듬었어요.",
  available: free,
  spots(view) {
    const cat = catAt(view.now, view.rules ?? {});
    if (cat.phase === "away") return [];
    const { at, pet } = cat.perch;
    return [
      {
        at: [at[0], at[1] + 0.18, at[2]],
        reach: 0.3,
        stand: pet ? { x: pet.at[0], z: pet.at[2], yaw: pet.yaw } : null,
        status: "고양이가 앉아 있어요.",
        detail: "쪼그려 앉아 쓰다듬어 보세요.",
        off: free(view),
      },
    ];
  },
  mount: (ctx) => createCat(ctx),
  stage(ctx, event) {
    const spot = catAt(event.t, ctx.rules ?? {}).perch.pet;
    if (!spot) return;
    ctx.settle(event.id, { x: spot.at[0], z: spot.at[2], yaw: spot.yaw, view: { yaw: sideOn(spot.yaw), height: VIEW.height, seconds: CAT.petMs / 1000 }, ...CROUCH });
    ctx.parts.pet?.purr(event.t + clips.crouch_down.duration * 1000, CROUCH.seconds, {
      by: event.id,
      meow: meowAt(event.t),
    });
  },
};
