import { allowed } from "./emote.js";
import { named } from "./words.js";

/** Seconds the tapped guest looks back over the shoulder, and the tapper looks away whistling. */
const LOOK = 2.4;
/** Radians the tapper turns from facing the one ahead: well past a quarter turn, at nothing in particular. */
const AWAY = 1.9;

/** The guest directly ahead of this one in the line, from the snapshot's own list, or null. */
const aheadOf = (cart, id) => {
  const waiting = cart?.waiting ?? [];
  const place = waiting.indexOf(id);
  return place > 0 ? waiting[place - 1] : null;
};

/**
 * 어깨 톡톡: a guest in the line taps the shoulder of the one right in front.
 * That guest turns round with a question mark; the one who did it has already
 * turned away and whistles. The guest who was tapped is not told who did it.
 */
export default {
  kind: "tap",
  label: "어깨 톡톡",
  icon: "tap",
  offer: "guest",
  /** No clip of its own: two turns of the body and two bubbles. */
  clips: { guest: [] },
  /** In the ring only around the guest right ahead in the line. */
  shown: (view, target) => Boolean(view.me && target) && aheadOf(view.cart, view.me.id) === target.id,
  available: (view, target) => allowed("tap", view, target),
  line(event, { myId, names }) {
    if (event.id === myId) return `${named(names, event.to)}의 어깨를 톡톡 쳤어요.`;
    if (event.to === myId) return "누가 어깨를 톡톡 쳤어요. 뒤를 돌아봤지만…";
    return `${named(names, event.id)}이 ${named(names, event.to)}의 어깨를 톡톡 쳤어요.`;
  },
  stage(ctx, event) {
    ctx.turn(event.to, event.id, { seconds: LOOK });
    ctx.shout(event.to, "?", LOOK, "guest");
    ctx.turn(event.id, event.to, { seconds: LOOK, away: AWAY });
    ctx.shout(event.id, "♪ 휘~익", LOOK, "guest");
    ctx.note({ tapped: event.to, whistled: event.id });
  },
};
