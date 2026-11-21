import { named } from "../words.js";

/** Told to the guest whose tray it is. */
export const READY = "타코야키 나왔어요! 한 알씩 먹거나 친구에게 나눠 줄 수 있어요.";

/**
 * The vendor hands the tray over: the room starts this when the balls are
 * done and gives the guest their `tako`. He plays `serve` and the tray goes
 * from his hands to theirs.
 */
export default {
  kind: "takoyaki_ready",
  label: "타코야키",
  icon: "takoyaki",
  offer: "auto",
  clips: {},
  line: (event, { myId, names }) => (event.id === myId ? READY : `${named(names, event.id)}이 타코야키를 받았어요.`),
  stage(ctx, event) {
    ctx.parts.takoyaki?.handOver(event.id, ctx.late);
    if (event.id === ctx.me) ctx.toast(READY);
  },
};
