import contract from "../../shared/contract.json" with { type: "json" };
import { allowed } from "./emote.js";
import { named } from "./words.js";

const clip = contract.clips.guest.eat;
/**
 * How the thief reaches. There is no clip for it, so the thief turns `swivel`
 * radians on the stool toward the neighbour and plays `eat`, whose hand goes
 * down and ahead by 0.5 s and is at the mouth by 1.2 s. The hand stops about
 * 0.3 m short of the neighbour's bowl, so the piece comes up out of the bowl
 * to it on an arc `lift` metres high between `leap[0]` and `leap[1]` seconds,
 * rides the hand to the mouth and is gone by `gone` seconds.
 */
export const REACH = { swivel: 0.6, leap: [0.3, 0.62], lift: 0.09, gone: [1.2, 1.38] };

/**
 * 토핑 뺏어 먹기: a seated guest takes one topping off the bowl of the guest on
 * the next stool and eats it. The bowl looks one piece short from then on (the
 * snapshot's `lost`); its bites are untouched. The guest it was taken from may
 * tell the owner (tell.js).
 */
export default {
  kind: "steal",
  label: "토핑 뺏기",
  icon: "steal",
  offer: "guest",
  clips: { guest: ["eat"] },
  /** On the wheel between two guests on stools. */
  shown: (view, target) => Boolean(view.me) && view.me.stool !== null && target?.stool != null,
  available: (view, target) => allowed("steal", view, target),
  line(event, { myId, names }) {
    if (event.id === myId) return `${named(names, event.to)}의 토핑을 하나 뺏어 먹었어요.`;
    if (event.to === myId) return `${named(names, event.id)}이 내 토핑을 하나 뺏어 먹었어요!`;
    return `${named(names, event.id)}이 ${named(names, event.to)}의 토핑을 뺏어 먹었어요.`;
  },
  stage(ctx, event) {
    const bowl = ctx.bowl(event.to);
    ctx.turn(event.id, event.to, { swivel: REACH.swivel, seconds: clip.duration, clip: "eat" });
    const reaching = ctx.perform(event.id, "eat", { smile: 0.8 });
    const piece = bowl?.take(event.topping) ?? null;
    ctx.note({ piece: piece?.name ?? null });
    if (!piece) return;
    // A thief whose body is not shown reaching leaves the bowl a piece short all the same.
    if (!reaching) return bowl.release(piece);
    ctx.glance(event.to, event.id, REACH.gone[1]);
    ctx.hand(piece, event.id, REACH, () => bowl.release(piece));
    ctx.mark(REACH.leap[1], "grab", () =>
      ctx.sound("chopsticksA", { among: [event.id], volume: 0.4, rate: 1.1 }),
    );
  },
};
