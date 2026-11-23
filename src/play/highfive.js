import contract from "../../shared/contract.json" with { type: "json" };
import { allowed } from "./emote.js";

const clip = contract.clips.guest.highfive;

/**
 * How the two bodies meet. The clip slaps along the body's centre line about
 * 0.4 m ahead of the root, so two guests on their feet stand `gap` apart.
 * Stools are 0.7 m apart and nobody leaves theirs: each neighbour turns
 * `swivel` on the stool instead. A seated arm reaches further than a standing
 * one, so the turn is the one measured to bring the two right hands within
 * 0.1 m of each other at the mark (bodies a with d, and c with b); from
 * 0.7 rad on the arms cross and miss.
 */
export const MEET = { gap: 0.8, swivel: 0.55 };

/** 하이파이브: asked of a guest picked in the scene, played by both once they say yes. */
export default {
  kind: "highfive",
  label: "하이파이브",
  icon: "highfive",
  offer: "guest",
  /** What the prompt says is asked for: "○○ 님이 하이파이브를 청해요". */
  ask: "하이파이브를",
  together: "하이파이브를 했어요.",
  seconds: clip.duration,
  available: (view, target) => allowed("highfive", view, target),
  stage(ctx, event) {
    const pair = [event.id, event.to];
    ctx.meet(event.id, event.to, { ...MEET, seconds: clip.duration });
    const slapping = pair.filter((id) => ctx.perform(id, "highfive", { smile: 1 }));
    ctx.glance(event.id, event.to, clip.duration);
    ctx.glance(event.to, event.id, clip.duration);
    if (slapping.length === 2)
      ctx.mark(clip.marks.contact, "contact", () =>
        ctx.sound("highFive", { among: pair, volume: 0.85 }),
      );
  },
};
