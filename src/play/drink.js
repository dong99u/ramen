import contract from "../../shared/contract.json" with { type: "json" };
import { allowed } from "./emote.js";

const clip = contract.clips.guest.drink;
/** Seconds into the clip at which a shut can is cracked open, before it is raised. */
export const OPEN = 0.1;

/**
 * 마시기: a sip from the can in the hand, standing, on a stool or on the
 * bench. The first sip of a can opens it, and from then on it steams.
 * It is offered only while a can is held: on the guest's own wheel, and as a key
 * of the help box for a guest on their feet (`handy`).
 */
export default {
  kind: "drink",
  label: "마시기",
  icon: "drink",
  offer: "emote",
  handy: true,
  clips: { guest: ["drink", "drink_seated"] },
  did: "따뜻한 캔을 한 모금 마셨어요.",
  shown: (view) => view.me?.hold === "can",
  available: (view) => allowed("drink", view),
  stage(ctx, event) {
    if (!ctx.perform(event.id, ctx.seated(event.id) ? "drink_seated" : "drink", { mouth: 0.3 })) return;
    if (ctx.parts.can?.open(event.id))
      ctx.mark(OPEN, "open", () => ctx.sound("canOpen", { among: [event.id], volume: 0.6 }));
    ctx.mark(clip.marks.sip[0], "sip", () => ctx.sound("sip", { among: [event.id], volume: 0.3 }));
  },
};
