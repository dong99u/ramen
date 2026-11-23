import contract from "../../../shared/contract.json" with { type: "json" };
import { allowed } from "../emote.js";
import { BALL } from "./stall.js";
import { HOT, react } from "./hot.js";

const clip = contract.clips.guest.drink;

/**
 * 한 알 먹기: one ball from the tray in the hand. The arm brings the tray up
 * as it does a can (`drink`), the ball goes into the mouth, and a hot one
 * makes the guest cry out and fan it. Offered while a tray is held: in the
 * guest's own wheel, and in the help box for a guest on their feet.
 */
export default {
  kind: "takoyaki_eat",
  label: "한 알 먹기",
  icon: "bite",
  offer: "emote",
  handy: true,
  clips: { guest: ["drink", "drink_seated", "wave"] },
  did: "타코야키를 한 알 먹었어요.",
  line: (event, { myId, names }) => {
    const who = event.id === myId ? "" : `${names.get(event.id) ?? "손님"} 님이 `;
    return `${who}타코야키를 한 알 먹었어요.${event.hot ? ` ${HOT.line}` : ""}`;
  },
  shown: (view) => view.me?.hold === "tako",
  available: (view) => allowed("takoyaki_eat", view),
  stage(ctx, event) {
    const shown = ctx.perform(event.id, ctx.seated(event.id) ? "drink_seated" : "drink", { mouth: 0.4 });
    ctx.parts.takoyaki?.eat(event.id, event.left, ctx.late, shown);
    if (!shown) return;
    ctx.mark(BALL.eat.mouth, "bite", () => ctx.sound("swallowA", { among: [event.id], part: "head", volume: 0.35, rate: 1.2 }));
    ctx.mark(Math.min(BALL.eat.gone + 0.05, clip.duration), "hot", () => react(ctx, event.id, event.hot));
  },
};
