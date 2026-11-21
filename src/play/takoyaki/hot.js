/**
 * 앗 뜨거: what a guest does with a hot ball in the mouth. They cry out, blow
 * out hot breath and fan the mouth with the right hand (`wave`, up beside
 * the face). A ball that is not hot is only a happy hum.
 */
export const HOT = { line: "앗 뜨거!", yum: "음~ 맛있다!", seconds: 1.6 };

export function react(ctx, id, hot) {
  if (!hot) {
    ctx.shout(id, HOT.yum, HOT.seconds, "guest");
    return;
  }
  ctx.shout(id, HOT.line, HOT.seconds);
  ctx.parts.takoyaki?.puff(id);
  ctx.perform(id, "wave", { mouth: 0.9 });
  ctx.sound("sigh", { among: [id], part: "head", volume: 0.5, rate: 1.35 });
}
