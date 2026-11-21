import { named } from "./words.js";

/**
 * 사장님의 꾸중. The room starts it for a guest who heckled three times inside
 * a minute: he turns to them where he stands, says his line and plays `glare`,
 * the ladle levelled at them. The room keeps that guest from heckling for a
 * while after it.
 */
export default {
  kind: "scold",
  label: "꾸중",
  icon: "ladle",
  offer: "auto",
  clips: { owner: ["glare"] },
  line: (event, { myId, names }) =>
    event.id === myId
      ? "사장님께 혼났어요. 한동안 재촉할 수 없어요."
      : `${named(names, event.id)}이 사장님께 혼났어요.`,
  stage(ctx, event) {
    ctx.owner.says("scold");
    ctx.owner.plays("glare", { at: 0, to: event.id });
  },
};
