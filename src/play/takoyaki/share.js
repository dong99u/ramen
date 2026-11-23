import contract from "../../../shared/contract.json" with { type: "json" };
import { allowed } from "../emote.js";
import { named } from "../words.js";
import { BALL } from "./stall.js";
import { HOT, react } from "./hot.js";

const clip = contract.clips.guest.cheers;
/** How far a seated guest turns on the stool toward the one they feed, or are fed by. */
const SWIVEL = 0.5;

/**
 * 하나 나눠 주기: a ball held out to a picked guest, who is asked first. The
 * giver plays `cheers` with the ball in the hand instead of a can and it
 * goes into the other's mouth at the clink; then the hot ball does to them
 * what it does (hot.js). The wheel shows it only to a guest with a tray.
 */
export default {
  kind: "takoyaki_share",
  label: "나눠 주기",
  icon: "share",
  offer: "guest",
  /** The prompt and the line of the guest who asked: a ball held out, not a thing asked for. */
  ask: (who, event, names) =>
    who === "asked"
      ? `${named(names, event.id)}이 타코야키를 하나 먹여 준대요`
      : `${named(names, event.to)}께 타코야키를 하나 내밀었어요.`,
  clips: { guest: ["cheers", "cheers_seated", "wave"] },
  seconds: clip.duration,
  line(event, { myId, names }) {
    const hot = event.hot ? ` ${HOT.line}` : "";
    if (event.id === myId) return `${named(names, event.to)}께 타코야키를 하나 먹여 줬어요.`;
    if (event.to === myId) return `${named(names, event.id)}이 타코야키를 하나 먹여 줬어요.${hot}`;
    return `${named(names, event.id)}이 ${named(names, event.to)}께 타코야키를 먹여 줬어요.`;
  },
  shown: (view) => view.me?.hold === "tako",
  available: (view, target) => allowed("takoyaki_share", view, target),
  stage(ctx, event) {
    const { id, to } = event;
    ctx.turn(id, to, { swivel: SWIVEL, seconds: clip.duration });
    ctx.turn(to, id, { swivel: SWIVEL, seconds: clip.duration });
    const shown = ctx.perform(id, ctx.seated(id) ? "cheers_seated" : "cheers", { smile: 1 });
    ctx.glance(to, id, clip.duration);
    ctx.parts.takoyaki?.feed(id, to, event.left, ctx.late, shown);
    ctx.after(Math.max(0, BALL.feed.gone - ctx.late), () => react(ctx, to, event.hot));
  },
};
