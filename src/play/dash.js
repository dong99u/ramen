import { allowed } from "./emote.js";

/**
 * 대시 (shared/game.js `PACE`): a burst ahead for a player of a 놀이터 놀이 that
 * runs, on C or the round button over the jump button (`offer: "stick"`: a
 * button beside the touch stick, hud.js `setMoves`). The guest's own page
 * dashes at once (player/locomotion.js `dash`) and tells the room; every
 * other page draws the streak from the `played` event. Nothing is read
 * out: a dash is there to see.
 */
export default {
  kind: "dash",
  label: "대시",
  icon: "dash",
  offer: "stick",
  key: "C",
  clips: {},
  line: () => null,
  available: (view) => allowed("dash", view, null, { hands: false }),
  stage(ctx, event) {
    ctx.dashed(event.id);
  },
};
