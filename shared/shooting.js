// 사격(射的): the prizes on the cork-gun stall's shelves, the rules of a
// round, and the room's judgement of the round a page sends. The page aims
// and knocks the prizes down itself (src/festival/shooting-sim.js); the room
// only asks whether what it claims could have happened. Nothing here keeps
// state or reads a clock of its own.
import contract from "./contract.json" with { type: "json" };

const stall = contract.world.festival.shooting;

/**
 * What a prize of each kind is worth and is called. Its size and where it
 * stands are the model's (world.festival.shooting.prizes): the small and the
 * squat ones are worth more, because they are harder to hit or to tip.
 */
export const PRIZE_KINDS = Object.freeze({
  box: Object.freeze({ points: 1, name: "캐러멜" }),
  ramune: Object.freeze({ points: 2, name: "라무네" }),
  kokeshi: Object.freeze({ points: 3, name: "고케시" }),
  daruma: Object.freeze({ points: 4, name: "다루마" }),
  neko: Object.freeze({ points: 5, name: "마네키네코" }),
  gold: Object.freeze({ points: 10, name: "황금 다루마" }),
});

/**
 * The prizes, shelf by shelf from the bottom: { id, node, kind, shelf, at,
 * size, points, name }. `at` is the middle of its base, `size` [depth
 * along x, height, width along z] in metres.
 */
export const PRIZES = Object.freeze(
  stall.prizes.map((prize) => Object.freeze({ ...prize, ...PRIZE_KINDS[prize.kind] })),
);
export const prizeById = Object.freeze(Object.fromEntries(PRIZES.map((prize) => [prize.id, prize])));

const ROUND_MS = 45000;
const SLACK_MS = 3000;
const RELOAD_MS = 700;

export const SHOOTING = Object.freeze({
  /**
   * Corks a round may lose. A cork that fells a prize is given back; one
   * that misses or only rocks a prize is spent, and the round ends when
   * this many are.
   */
  corks: 6,
  /** A round ends when its corks are spent, or after this long. */
  roundMs: ROUND_MS,
  /**
   * The page counts from the room's answer to the start, so a round the room
   * saw begin never lasts longer than the room has seen; this much is
   * allowed for the link and a frame or two.
   */
  slackMs: SLACK_MS,
  /** The gun takes this long to load the next cork: no two shots of a round are closer. */
  reloadMs: RELOAD_MS,
  /** The most corks one round can fire: one at once, then one each reload for as long as a round can last. */
  shots: 1 + Math.floor((ROUND_MS + SLACK_MS) / RELOAD_MS),
  /**
   * The room's own pause between the corks it shows the cart. Shorter than
   * `reloadMs` by what the link may bunch up, so a page that keeps to the
   * reload is never refused a cork.
   */
  corkGapMs: 350,
});

/**
 * One cork as the cart sees it, in the play's `pick` (0..63): the prize it
 * felled, the prize it hit and left standing, or the cell of the curtain it
 * flew into (`missCols` by `missRows` over the shelves, row by row from the
 * bottom, column by column toward +z).
 */
export const CORK = Object.freeze({ picks: 64, felled: 0, wobbled: 16, missed: 32, missCols: 8, missRows: 4 });

/** The pick of a cork: { prize, fell } for one that hit, { cell } for a miss. */
export function corkPick({ prize = null, fell = false, cell = 0 }) {
  const n = PRIZES.findIndex((one) => one.id === prize);
  if (n >= 0) return (fell ? CORK.felled : CORK.wobbled) + n;
  return CORK.missed + Math.max(0, Math.min(CORK.missCols * CORK.missRows - 1, cell));
}

/** What a pick says: { prize, fell } or { prize: null, cell }. Null for a pick that names no prize. */
export function readCorkPick(pick) {
  if (!Number.isInteger(pick) || pick < 0 || pick >= CORK.picks) return null;
  if (pick >= CORK.missed) return { prize: null, fell: false, cell: pick - CORK.missed };
  const fell = pick < CORK.wobbled;
  const prize = PRIZES[pick - (fell ? CORK.felled : CORK.wobbled)];
  return prize ? { prize: prize.id, fell, cell: null } : null;
}

/**
 * The shots of a round from what a page sent: at most `shots` of { ms,
 * prize }, `ms` whole milliseconds since the round began in the order they
 * were fired, `prize` the id of the prize that cork knocked off its shelf or
 * null, and no more than `corks` of them null. The shelves are stocked
 * again once every prize is down: no prize falls twice before that.
 * Null for anything else.
 */
export function readShots(value) {
  if (!Array.isArray(value) || value.length > SHOOTING.shots) return null;
  const shots = [];
  const felled = new Set();
  let misses = 0;
  for (const shot of value) {
    if (!shot || typeof shot !== "object" || Array.isArray(shot)) return null;
    if (Object.keys(shot).some((key) => key !== "ms" && key !== "prize")) return null;
    const { ms, prize = null } = shot;
    if (!Number.isInteger(ms) || ms < 0 || ms > SHOOTING.roundMs + SHOOTING.slackMs) return null;
    if (shots.length && ms < shots.at(-1).ms) return null;
    if (prize !== null && (typeof prize !== "string" || !Object.hasOwn(prizeById, prize) || felled.has(prize))) return null;
    if (prize === null && ++misses > SHOOTING.corks) return null;
    if (prize !== null) felled.add(prize);
    if (felled.size === PRIZES.length) felled.clear();
    shots.push({ ms, prize });
  }
  return shots;
}

export const hitsOf = (shots) => shots.filter((shot) => shot.prize !== null).length;
/** How many times a round's corks cleared the shelves. */
export const clearedOf = (shots) => Math.floor(hitsOf(shots) / PRIZES.length);
export const scoreOf = (shots) => shots.reduce((sum, shot) => sum + (shot.prize ? prizeById[shot.prize].points : 0), 0);

/**
 * Whether a round could be: `shots` (readShots) for a round the room saw
 * begin at `startedAt` (0 for none), in which it showed the cart `felled`
 * corks that knocked a prize down, judged at `now`. Answers { shots, hits,
 * score }, or { reason }:
 *   noRound  the guest began no round, or this one's result is already in
 *   late     the round began longer ago than a round lasts
 *   clock    a shot later than the room has seen of the round
 *   fast     two shots closer than the gun reloads
 *   unseen   more prizes down than corks the room saw knock one down
 */
export function judge({ shots, startedAt, felled = 0, now }) {
  if (!startedAt) return { reason: "noRound" };
  const since = now - startedAt;
  if (since > SHOOTING.roundMs + SHOOTING.slackMs) return { reason: "late" };
  if (shots.length && shots.at(-1).ms > since + SHOOTING.slackMs) return { reason: "clock" };
  if (shots.some((shot, n) => n > 0 && shot.ms - shots[n - 1].ms < SHOOTING.reloadMs)) return { reason: "fast" };
  const hits = hitsOf(shots);
  if (hits > felled) return { reason: "unseen" };
  return { shots: shots.length, hits, score: scoreOf(shots) };
}
