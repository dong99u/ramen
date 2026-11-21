/** Told to the guest whose can it was. */
export const COLD = "캔이 다 식었어요.";

/**
 * The can has gone cold: the room starts this and takes `hold` off the guest,
 * so the can is gone from the hand with the snapshot (can.js draws what the
 * snapshot says). Only the guest whose can it was is told.
 */
export default {
  kind: "can_cold",
  label: "식은 캔",
  icon: "can",
  offer: "auto",
  clips: {},
  /** Read out to the guest whose can it was; nobody else is told. */
  line: (event, { myId }) => (event.id === myId ? COLD : null),
  stage(ctx, event) {
    if (event.id === ctx.me) ctx.toast(COLD);
  },
};
