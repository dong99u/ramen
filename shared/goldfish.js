// 금붕어 뜨기: what a round at the goldfish tub may catch, and the room's
// judgement of the catch a page sends. Nothing here keeps state or reads a
// clock of its own.

const ROUND_MS = 60000;
const CATCH_MS = 600;
/** No round catches more fish than one at once and then one each `catchMs` of a whole round. */
const MOST_FISH = 1 + Math.floor(ROUND_MS / CATCH_MS);

/**
 * The fish of the tub by kind: how many points each is worth and the most of
 * it one round can catch. The keeper tops the tub up with reds and now and
 * then a black (src/festival/goldfish-sim.js `REFILL`), so only time bounds
 * those; the golden one swims in once a round.
 */
export const FISH = Object.freeze({
  red: Object.freeze({ points: 1, most: MOST_FISH, name: "금붕어" }),
  black: Object.freeze({ points: 3, most: MOST_FISH, name: "데메킨" }),
  gold: Object.freeze({ points: 10, most: 1, name: "황금 금붕어" }),
});
export const fishKinds = Object.freeze(Object.keys(FISH));

export const GOLDFISH = Object.freeze({
  /** A round ends when the paper tears, or after this long. */
  roundMs: ROUND_MS,
  /**
   * The page starts counting when the room's answer to the start comes back,
   * so a round the room saw begin never lasts longer than the room has seen;
   * this much is allowed for the link and a frame or two.
   */
  slackMs: 3000,
  /**
   * A fish comes up only on paper that was under the water this long since
   * its dip (src/festival/goldfish-sim.js), so no round catches more than one
   * in this long.
   */
  catchMs: CATCH_MS,
  /** A fresh tub holds `least` to `most` fish: `black` black ones and `gold` golden ones among them, the rest red. */
  tub: Object.freeze({ least: 10, most: 14, black: 2, gold: 1 }),
});

/** A catch by kind, { red, black, gold }, from what a page sent: whole numbers up to each kind's `most`, absent as 0. Null for anything else. */
export function readCatch(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (Object.keys(value).some((kind) => !Object.hasOwn(FISH, kind))) return null;
  const caught = {};
  for (const kind of fishKinds) {
    const count = value[kind] ?? 0;
    if (!Number.isInteger(count) || count < 0 || count > FISH[kind].most) return null;
    caught[kind] = count;
  }
  return caught;
}

export const fishOf = (caught) => fishKinds.reduce((sum, kind) => sum + (caught[kind] ?? 0), 0);
export const scoreOf = (caught) => fishKinds.reduce((sum, kind) => sum + (caught[kind] ?? 0) * FISH[kind].points, 0);

/**
 * Whether the catch of a round could be: `caught` (readCatch) in `ms` of
 * play, for a round the room saw begin at `startedAt` (0 for none), judged at
 * `now`. Answers { fish, score }, or { reason }:
 *   noRound  the guest began no round, or this one's catch is already in
 *   late     the round began longer ago than a round lasts
 *   clock    more play than the room has seen since the round began
 *   tooMany  more fish than `ms` leaves time to scoop
 */
export function judge({ caught, ms, startedAt, now }) {
  if (!startedAt) return { reason: "noRound" };
  const since = now - startedAt;
  if (since > GOLDFISH.roundMs + GOLDFISH.slackMs) return { reason: "late" };
  if (ms > since + GOLDFISH.slackMs) return { reason: "clock" };
  const fish = fishOf(caught);
  if (fish > 1 + Math.floor(ms / GOLDFISH.catchMs)) return { reason: "tooMany" };
  return { fish, score: scoreOf(caught) };
}
