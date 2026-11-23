import contract from "../../shared/contract.json" with { type: "json" };
import { heckleLines } from "../../shared/play.js";
import { allowed } from "./emote.js";
import { named } from "./words.js";

const clip = contract.clips.guest.fist_shake;
/** Seconds the shout stays up. */
const SHOUT = 2.4;
/** The small shake of the camera of the guest who is shouted at: metres and seconds. */
const KNOCK = { size: 0.012, seconds: 0.3 };
/**
 * The sweat drop of the guest who is shouted at: beside the temple, running
 * down. In a mouthful it waits up to `wait` seconds for the swallow.
 */
const SWEAT = {
  seconds: 1.5,
  wait: 1.6,
  motion: (age, k) => ({
    x: 0.115,
    y: -0.13 - 0.07 * k,
    z: 0.02,
    spin: 0,
    scale: 1.5 * Math.min(1, age * 8) * Math.min(1, (1 - k) * 4),
  }),
};

/** A guest in the line, or one called to a stool they have not reached: the snapshot's own lists. */
const inLine = (cart, id) =>
  (cart?.waiting ?? []).includes(id) || (cart?.held ?? []).some((hold) => hold?.id === id);

/**
 * 재촉하기: a guest who waits for a stool shouts one of the canned lines at a
 * guest on one. The heckler shakes a fist under a shout; the guest it is for
 * gets a sweat drop and a small shake of the camera at the first beat.
 */
export default {
  kind: "heckle",
  label: "재촉하기",
  icon: "heckle",
  offer: "guest",
  /** The lines to choose from, in the order the room numbers them. */
  picks: heckleLines,
  clips: { guest: ["fist_shake"] },
  props: ["fx_sweat"],
  /** In the ring only for a guest who waits, around a guest on a stool. */
  shown: (view, target) =>
    Boolean(view.me) && view.me.stool === null && target?.stool != null && inLine(view.cart, view.me.id),
  available: (view, target, pick = 0) => allowed("heckle", view, target, { pick }),
  line(event, { myId, names }) {
    const said = heckleLines[event.line] ?? heckleLines[0];
    if (event.id === myId) return `${named(names, event.to)}을 재촉했어요.`;
    if (event.to === myId) return `${named(names, event.id)}이 재촉해요. “${said}”`;
    return `${named(names, event.id)}이 ${named(names, event.to)}을 재촉했어요.`;
  },
  stage(ctx, event) {
    ctx.shout(event.id, heckleLines[event.line] ?? heckleLines[0], SHOUT);
    ctx.turn(event.id, event.to, { seconds: clip.duration });
    ctx.perform(event.id, "fist_shake", { mouth: 1 });
    ctx.glance(event.to, event.id, clip.duration);
    ctx.mark(clip.marks.beats[0], "beats", () => {
      ctx.over(event.to, "fx_sweat", SWEAT);
      if (!ctx.eating(event.to)) ctx.knock(event.to, KNOCK.size, KNOCK.seconds);
    });
  },
};
