import { allowed } from "./emote.js";
import { named } from "./words.js";

/** Seconds the robbed guest's call to the owner stays over their head. */
const CALL = 2;
/** How long the room lets a robbed guest tell, for a room that does not say (shared/room-core.js `tellMs`). */
const TELL_MS = 10000;

/**
 * 사장님한테 이르기: the guest whose topping was taken tells the owner, who
 * then raps the thief. It is offered as the one prompt of the game from the
 * moment of the theft until the room would no longer take it, and it asks
 * nothing of the guest's hands, so a mouthful does not stop it.
 */
export default {
  kind: "tell",
  label: "이르기",
  icon: "tell",
  offer: "prompt",
  clips: { guest: ["wave"] },
  available: (view) => allowed("tell", view, null, { hands: false }),
  /** The prompt a `played` event opens for this guest, or null: their topping was just taken. */
  prompt(event, { myId, names, rules }) {
    if (event.play !== "steal" || event.to !== myId) return null;
    return {
      line: `${named(names, event.id)}이 토핑을 집어 갔어요`,
      yes: "사장님한테 이르기",
      no: "봐주기",
      ms: rules.tellMs ?? TELL_MS,
      until: event.t + (rules.tellMs ?? TELL_MS),
    };
  },
  line(event, { myId, names }) {
    if (event.id === myId) return `사장님께 ${named(names, event.to)}을 일렀어요.`;
    if (event.to === myId) return `${named(names, event.id)}이 사장님께 일렀어요.`;
    return `${named(names, event.id)}이 사장님께 ${named(names, event.to)}을 일렀어요.`;
  },
  stage(ctx, event) {
    ctx.shout(event.id, "사장님, 여기요!", CALL, "guest");
    ctx.perform(event.id, "wave");
  },
};
