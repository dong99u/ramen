import contract from "../../shared/contract.json" with { type: "json" };
import { allowed } from "./emote.js";

const clip = contract.clips.guest.cheers;

/**
 * How the two bodies meet (play/meet.js). The standing clip brings the can to
 * the body's centre line about 0.37 m ahead of the root, so two guests on
 * their feet stand `gap` apart. The seated clip clinks straight ahead over
 * the far side of the bowl, 0.7 m out and 0.1 m to the right: neighbours
 * 0.7 m apart bring the two cans together by each turning `swivel` on the
 * stool (0.7 sin(swivel) is half the space between them).
 */
export const TOAST = { gap: 0.76, swivel: 0.52 };

/**
 * 건배: asked of a picked guest, done by both once they say yes. Both hold a
 * can; the wheel and the prompt over a guest show it only to a guest who holds
 * one, and when it can be done the prompt offers it before 하이파이브 (`lead`).
 */
export default {
  kind: "cheers",
  label: "건배",
  icon: "cheers",
  offer: "guest",
  ask: "건배를",
  together: "건배했어요.",
  clips: { guest: ["cheers", "cheers_seated"] },
  seconds: clip.duration,
  shown: (view) => view.me?.hold === "can",
  lead: true,
  available: (view, target) => allowed("cheers", view, target),
  stage(ctx, event) {
    const pair = [event.id, event.to];
    ctx.meet(event.id, event.to, { ...TOAST, seconds: clip.duration });
    const raised = pair.filter((id) =>
      ctx.perform(id, ctx.seated(id) ? "cheers_seated" : "cheers", { smile: 1 }),
    );
    ctx.glance(event.id, event.to, clip.duration);
    ctx.glance(event.to, event.id, clip.duration);
    if (raised.length === 2)
      ctx.mark(clip.marks.contact, "contact", () =>
        ctx.sound("canClink", { among: pair, volume: 0.7 }),
      );
  },
};
