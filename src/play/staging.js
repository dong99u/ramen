// 놀이터 놀이: how a body moves through an effect of a stage (play/session.js
// `EFFECTS`), as vfx/gamefx.js plays it and the actor draws it. A row of
// `BODY` an effect that moves a body, and `bodyAt` where the body is some
// seconds into one. Nothing here keeps state.

/**
 * The effects that have a guest's body, in seconds and metres. A whisk
 * carries the body from where it stood to where the room put it
 * (`carries`): it crouches until `off` (the share of its time at which the feet leave the
 * ground), flies `height` high, turning once, and is down at `down`, where
 * it squashes and springs back. A stomp and a hop rise `height` and come
 * down at `down`; a stomp comes down hard. A cheer is a winner's jump: higher
 * than a hop, with a turn in the air. A hit and a slam are the hit-stop of a
 * contact: the body is held dead still (`freeze`) where it is drawn for a
 * few frames, on this page alone, and what follows (a whisk) takes it from there.
 */
export const BODY = Object.freeze({
  whisk: { seconds: 0.95, off: 0.2, down: 0.76, height: 1.7, crouch: 0.32, land: 0.42, turns: 1, carries: true },
  stomp: { seconds: 0.6, off: 0.12, down: 0.5, height: 0.34, crouch: 0.14, land: 0.34, turns: 0 },
  hop: { seconds: 0.55, off: 0.14, down: 0.72, height: 0.5, crouch: 0.16, land: 0.2, turns: 0 },
  cheer: { seconds: 0.8, off: 0.16, down: 0.74, height: 0.78, crouch: 0.22, land: 0.24, turns: 1 },
  hit: { seconds: 0.09, carries: true, freeze: true },
  slam: { seconds: 0.14, carries: true, freeze: true },
});

const REST = Object.freeze({ along: 1, lift: 0, wide: 1, tall: 1, spin: 0, fade: 1 });
const smooth = (k) => k * k * (3 - 2 * k);
/** A body `tall` times its height keeps its bulk: it is that much wider. */
const squashed = (by) => ({ tall: 1 - by, wide: 1 + by * 0.6 });

/**
 * The body `age` seconds into effect `fx`: { along, lift, wide, tall, spin,
 * fade }. `along` is how far it has come from where it stood to where it is
 * going (0 to 1), `lift` the metres its feet are off the ground, `wide` and
 * `tall` its squash, `spin` the radians it has turned about its upright and
 * `fade` how much of it is there. Null once the effect is over. A guest who
 * asked for less motion (`still`) sees no arc and no squash: a body that is
 * carried fades out where it stood and in where it is going over the same
 * time, and any other stands as it is. A body an effect stops dead
 * (`freeze`) is where it was, and for a guest who asked for less motion
 * it is only kept there, not stopped.
 */
export function bodyAt(fx, age, { still = false } = {}) {
  const row = BODY[fx];
  if (!row || age >= row.seconds) return null;
  const k = Math.max(0, age) / row.seconds;
  if (row.freeze) return { ...REST, along: 0, freeze: !still };
  if (still) return row.carries ? { ...REST, along: k < 0.5 ? 0 : 1, fade: Math.abs(1 - 2 * k) } : REST;
  if (k < row.off) return { ...REST, along: 0, ...squashed(row.crouch * Math.sin((k / row.off) * (Math.PI / 2))) };
  if (k < row.down) {
    const air = (k - row.off) / (row.down - row.off);
    return { along: smooth(air), lift: row.height * 4 * air * (1 - air), tall: 1 + 0.12 * Math.sin(air * Math.PI), wide: 1 - 0.07 * Math.sin(air * Math.PI), spin: row.turns * 2 * Math.PI * smooth(air), fade: 1 };
  }
  // Down: squashed flat at once, then springing back past its height and settling.
  const settle = (k - row.down) / (1 - row.down);
  return { ...REST, ...squashed(row.land * Math.cos(settle * Math.PI * 1.5) * (1 - settle)) };
}

/**
 * What an effect on a body sets off between `before` and `age` seconds
 * into it: "off" on the frame the feet leave the ground, "down" on the one
 * they are back on it.
 */
export function beatsOf(fx, before, age) {
  const row = BODY[fx];
  if (row.freeze) return [];
  const crossed = (at) => before < at * row.seconds && age >= at * row.seconds;
  return ["off", "down"].filter((beat) => crossed(row[beat]));
}
