import { TICK_MS } from "../../shared/jump.js";
import { allowed } from "./emote.js";

/**
 * 점프: Space, or the round button beside the touch stick (`offer: "stick"`,
 * input/controls.js). The guest's own page jumps at once on its own tick
 * (player/locomotion.js) and tells the room when it knows how long the button
 * was held; every other page draws the jump from the `played` event, on the
 * arc of shared/jump.js from the moment the feet left the floor, which was
 * `held` ticks before the room heard of it. Nothing is read out: a jump is
 * there to see, many times a minute.
 */
export default {
  kind: "jump",
  label: "점프",
  icon: "jump",
  offer: "stick",
  key: "Space",
  clips: { guest: ["jump", "jump_air", "jump_land"] },
  line: () => null,
  available: (view) => allowed("jump", view, null, { pick: 0 }),
  stage(ctx, event) {
    ctx.leap(event.id, { at: event.t - event.held * TICK_MS, held: event.held });
  },
};
