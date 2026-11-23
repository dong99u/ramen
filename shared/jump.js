/**
 * 점프: how high a guest jumps and how the jump falls, the same on every page
 * and in the room. A page moves its own guest with `stepJump` on a fixed
 * tick; every other page draws that jump from the `played` event with
 * `heightAt`, which runs the very same ticks, so the arc a remote guest is
 * drawn on is the arc the guest jumped, not a line between two 12 Hz poses.
 *
 * Heights are metres up from the ground of the alley. A guest stands on a
 * `floor`: the ground (0) or the top of something low enough to stand on
 * (a bench, a crate), never higher than `JUMP.reach`.
 *
 * The numbers come from the platformer skill's jump_tuner.py:
 *   jump_tuner.py --height 0.55 --apex-time 0.3 --tile 1 --tick 60 --integrator half
 * which gives rise gravity 12.2 m/s², fall gravity 22 m/s², take-off speed
 * 3.67 m/s, a top of exactly 0.55 m at 0.3 s and 0.53 s in the air on flat
 * ground; a tap hop reaches a third of that.
 */
export const JUMP = Object.freeze({
  /** Ticks a second the jump is worked out at, on a page and in a replay alike. */
  tickHz: 60,
  /** Metres from the floor to the feet at the top of a held jump. */
  height: 0.55,
  /** Seconds from take-off to the top of a held jump. */
  apexSeconds: 0.3,
  /** How much harder gravity pulls on the way down than on the way up. */
  fallScale: 1.8,
  /** Fastest fall, metres a second. */
  maxFall: 8,
  /** What is left of the upward speed when the button comes up early. */
  cut: 0.5,
  /**
   * Ticks after take-off in which letting go still makes the jump a short
   * hop. Past them the jump is a full one. A page tells the room of its jump
   * once it knows which (`held`), so the room hears of it at most this late.
   */
  holdTicks: 8,
  /** Ticks after the feet leave a floor in which a press still jumps from it (coyote time, 0.1 s). */
  coyoteTicks: 6,
  /** Ticks before landing in which a press is kept and jumps on touchdown (jump buffer, 0.12 s). */
  bufferTicks: 7,
  /** The highest top a guest can stand on. Anything taller is only a wall. */
  reach: 0.53,
  /** How far past a top's edge the middle of the feet may be and still stand on it. */
  footing: 0.18,
  /** A top this little above the feet still takes them: the rounding of a landing. */
  step: 0.02,
  /** Milliseconds between two jumps the room takes from one guest: shorter than any jump lasts. */
  restMs: 200,
});

export const TICK_MS = 1000 / JUMP.tickHz;
const DT = 1 / JUMP.tickHz;
/** Rise and fall gravity, m/s², and the take-off speed, m/s, from the height and the time to the top. */
export const RISE = (2 * JUMP.height) / JUMP.apexSeconds ** 2;
export const FALL = RISE * JUMP.fallScale;
export const LAUNCH = (2 * JUMP.height) / JUMP.apexSeconds;

/**
 * One tick of a body in the air, `{ y, vy }` in metres and metres a second
 * (up is positive), changed in place. Gravity is applied half before the move
 * and half after, so the top of the arc lands on the designed height at this
 * tick rate instead of a tick's worth short.
 */
export function fly(body) {
  const g = body.vy > 0 ? RISE : FALL;
  body.vy -= 0.5 * g * DT;
  body.y += body.vy * DT;
  body.vy = Math.max(body.vy - 0.5 * g * DT, -JUMP.maxFall);
  return body;
}

/**
 * A jump's own ticks after take-off: `{ y, vy, air, held }`, where `air`
 * counts the ticks flown and `held` is how many of them the button stayed
 * down, null until that is known. `up` says the button is up at this tick.
 * The first tick it is seen up within `JUMP.holdTicks` cuts the rise; at
 * `JUMP.holdTicks` with the button still down the jump is a full one.
 */
export function stepJump(body, up) {
  if (body.held === null && (up || body.air >= JUMP.holdTicks)) {
    body.held = Math.min(body.air, JUMP.holdTicks);
    if (body.held < JUMP.holdTicks && body.vy > 0) body.vy *= JUMP.cut;
  }
  fly(body);
  body.air += 1;
  return body;
}

/** A body that has just left the floor: `launch` false for one that only walked off an edge. */
export const takeOff = (y, launch = true) => ({ y, vy: launch ? LAUNCH : 0, air: 0, held: launch ? null : JUMP.holdTicks });

/**
 * Where the feet are `ms` after take-off: `{ y, airborne }`. `from` is
 * the floor jumped from, `to` the floor under the guest now: the body comes
 * down onto it once it is falling and reaches it. `held` is the jump's
 * `held` (`JUMP.holdTicks`: a full jump). `launch` false is a fall off an
 * edge with no jump. Between two ticks the height is a straight blend, which
 * at 60 Hz the eye cannot tell from the curve.
 */
export function heightAt(ms, { from = 0, to = from, held = JUMP.holdTicks, launch = true } = {}) {
  if (ms <= 0) return { y: from, airborne: launch || from > to };
  // Rounded to a millionth of a tick, so a whole number of ticks in milliseconds is that number of ticks.
  const ticks = Math.round((ms / TICK_MS) * 1e6) / 1e6;
  const body = takeOff(from, launch);
  let before = body.y;
  for (let n = 0; n < Math.ceil(ticks); n += 1) {
    before = body.y;
    stepJump(body, n >= held);
    if (body.vy <= 0 && body.y <= to) return { y: to, airborne: false };
  }
  const k = ticks - Math.floor(ticks);
  return { y: k === 0 ? body.y : before + (body.y - before) * k, airborne: true };
}

const NEVER = -1e9;

/**
 * The feet of a guest moved by their own page: `y` now and `before` at the
 * tick before, the `body` in the air (`takeOff`) or null on a floor, the
 * ticks of the last floor and the last press, `leaps` the take-offs so far,
 * and `from`, the floor of a jump whose `held` the room has not heard yet.
 */
export const standing = (y = 0) => ({ tick: 0, y, before: y, body: null, groundTick: NEVER, pressTick: NEVER, leaps: 0, from: null });

/**
 * One tick of the feet (the platformer skill's feel core, in whole ticks): a
 * floor that fell away starts a fall, a press is kept for `JUMP.bufferTicks`
 * and jumps from a floor stood on within `JUMP.coyoteTicks`, the jump flies
 * and comes down onto the floor below it. `floorAt(y)` is the height of what
 * would hold feet at `y` where the guest is (colliders.js `floorUnder`);
 * `pressed` a new press, `held` the button down, `may` whether the guest
 * may jump at all. Answers `{ told }`: the `{ held, from }` of a jump to
 * tell the room of at this tick, or null.
 */
export function tickFeet(feet, { floorAt, pressed = false, held = false, may = true }) {
  feet.tick += 1;
  feet.before = feet.y;
  if (!feet.body) {
    const under = floorAt(feet.y);
    if (under < feet.y - JUMP.step) feet.body = takeOff(feet.y, false);
    else {
      feet.y = under;
      feet.groundTick = feet.tick;
    }
  }
  // A press when the guest may not jump is dropped, not kept for later.
  if (pressed && may) feet.pressTick = feet.tick;
  if (may && feet.tick - feet.pressTick <= JUMP.bufferTicks && feet.tick - feet.groundTick <= JUMP.coyoteTicks) {
    feet.body = takeOff(feet.y);
    feet.from = feet.y;
    feet.pressTick = feet.groundTick = NEVER;
    feet.leaps += 1;
  }
  if (!feet.body) return { told: null };
  const above = feet.y;
  stepJump(feet.body, !held);
  let told = null;
  if (feet.from !== null && feet.body.held !== null) {
    told = { held: feet.body.held, from: feet.from };
    feet.from = null;
  }
  const floor = floorAt(above);
  if (feet.body.vy <= 0 && feet.body.y <= floor) {
    feet.y = floor;
    feet.body = null;
    feet.groundTick = feet.tick;
  } else feet.y = feet.body.y;
  return { told };
}

/** A floor a page may say its guest stands on: a height in metres from 0 to `JUMP.reach`, or null. */
export const readFloor = (value) =>
  Number.isFinite(value) && value >= 0 && value <= JUMP.reach ? Math.round(value * 1000) / 1000 : null;
