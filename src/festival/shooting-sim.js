// 사격의 물리: how a prize on the shelf takes a cork, and the path a cork
// flies. No physics library: a prize is a block that rocks back about its
// rear bottom edge, and it goes over the edge when the cork gave it enough to
// lift its middle over that edge. Pure numbers, so tests/shooting.test.js
// can say which hits fell what.

/** Gravity, m/s². */
const G = 9.8;

/**
 * How hard a cork hits (an impulse, in units where a prize's mass is its
 * kind's `heft`): softly enough that a prize goes over only when it is hit
 * high up, so aiming is the game (scripts/skill-ceiling.mjs). And what the
 * shelf does to a prize that rocks: the share of its swing it keeps when it
 * slaps back down, and the damping of its swing per second.
 */
export const CORK_HIT = Object.freeze({ impulse: 0.4, bounce: 0.3, damping: 1.2 });

/**
 * How heavy each kind sits on the shelf, against a caramel box: the squat
 * daruma and the golden one are weighted so that only a hit near the top
 * sends them over, which is why they are worth more.
 */
export const HEFT = Object.freeze({ box: 1, ramune: 1, kokeshi: 1, daruma: 0.55, neko: 0.8, gold: 0.6 });

/**
 * The cork in the air: metres a second, the height of its arc for each metre
 * it flies, and how long a cork stays in the scene after it lands.
 */
export const CORK_FLIGHT = Object.freeze({ speed: 9, arc: 0.035, linger: 0.9 });

/**
 * A prize that can rock: `d` its depth toward the shooter, `h` its height,
 * `heft` its weight. Its angle `tilt` (radians, backward) and `spin` (its
 * rate) start at rest; `fell` turns true once its middle passes over the
 * back edge, after which it only goes on falling.
 */
export function prizeBody({ kind, size: [d, h] }) {
  return { kind, d, h, heft: HEFT[kind] ?? 1, tilt: 0, spin: 0, fell: false };
}

/** The half-diagonal and the angle of the middle from straight up over the back edge, at rest. */
const lever = (body) => ({ r: Math.hypot(body.d, body.h) / 2, rest: Math.atan2(body.d, body.h) });
/** Moment of inertia about the back edge, for a block of the body's heft. */
const inertia = (body) => (body.heft * (body.d ** 2 + body.h ** 2)) / 3;

/** A cork lands `height` metres above the prize's base: it starts rocking back (or rocks harder). */
export function knock(body, height) {
  if (body.fell) return body;
  const y = Math.max(0, Math.min(body.h, height));
  body.spin += (CORK_HIT.impulse * y) / inertia(body);
  return body;
}

/**
 * Moves a prize on by `dt` seconds: gravity pulls its middle back over the
 * edge it pivots on (or past it, once it has gone over), the shelf catches it
 * when it rocks forward onto its base, and it falls once past the balance.
 * Answers true on the step it goes over.
 */
export function rock(body, dt) {
  if (body.fell) return false;
  const { r, rest } = lever(body);
  const steps = Math.max(1, Math.ceil(dt / 0.004));
  const h = dt / steps;
  for (let n = 0; n < steps; n += 1) {
    const pull = ((3 * G) / (4 * r)) * Math.sin(body.tilt - rest);
    body.spin += pull * h;
    body.spin *= Math.exp(-CORK_HIT.damping * h);
    body.tilt += body.spin * h;
    if (body.tilt <= 0) {
      body.tilt = 0;
      body.spin = body.spin < -0.05 ? -body.spin * CORK_HIT.bounce : 0;
    }
    if (body.tilt > rest + 0.02) {
      body.fell = true;
      return true;
    }
  }
  return false;
}

/** Whether a prize is still: on its base and not moving. */
export const still = (body) => !body.fell && body.tilt === 0 && body.spin === 0;

/** Whether a cork landing `height` above a prize at rest knocks it off the shelf. */
export function topples(prize, height) {
  const body = knock(prizeBody(prize), height);
  for (let t = 0; t < 3; t += 1 / 120) {
    if (rock(body, 1 / 120)) return true;
    if (still(body)) return false;
  }
  return false;
}

/** How long a cork takes to fly from `from` to `to` ([x, y, z]), in seconds. */
export const flightSeconds = (from, to) => Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / CORK_FLIGHT.speed;

/**
 * Where a cork is `k` (0..1) of the way from `from` to `to`: along the
 * line, lifted on a low arc that comes back down to it at the end, so it
 * lands where the crosshair was.
 */
export function corkAt(from, to, k, out = [0, 0, 0]) {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  const lift = 4 * CORK_FLIGHT.arc * length * k * (1 - k);
  for (let axis = 0; axis < 3; axis += 1) out[axis] = from[axis] + (to[axis] - from[axis]) * k;
  out[1] += lift;
  return out;
}
