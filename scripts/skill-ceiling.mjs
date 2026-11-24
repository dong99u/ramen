// 기술의 천장: plays the shooting rounds with simple policies
// and prints their scores, so the rules are tuned by measurement. Deterministic:
// every round is seeded. `node scripts/skill-ceiling.mjs [runs] [new|old]`:
// "old" shoots six corks and no more, but with this checkout's prizes, so the
// old game's numbers come from running it on a checkout from before the
// change. The tests (tests/ceiling.test.js) run a few of the same rounds.
import contract from "../shared/contract.json" with { type: "json" };
import { PRIZES, SHOOTING } from "../shared/shooting.js";
import { numbers } from "../src/festival/goldfish-sim.js";
import { knock, prizeBody, rock, still } from "../src/festival/shooting-sim.js";

const stall = contract.world.festival.shooting;

/** A normal draw from `random` (Box-Muller). */
const normal = (random) => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

// ------------------------------------------------------------------ 사격

/** The eye of the fine (mouse) view, as festival/shooting.js `aimShot` puts it: 1.3 m behind the stand, 2.1 m up. */
const EYE = { x: stall.use.at[0] - 1.3, y: 2.1 };

/** Whether the cork at `body` as it stands sends it over (festival/shooting-stall.js `predict`). */
function predict(body, height) {
  const copy = knock({ ...body }, height);
  for (let t = 0; t < 3; t += 1 / 120) {
    if (rock(copy, 1 / 120)) return true;
    if (still(copy)) return false;
  }
  return false;
}

/**
 * Where a cork aimed at (y, z) on the shelves' front lands: the standing
 * prize whose face (or, seen from above, top) it meets and how high up, or
 * null past them all.
 */
function struck(prizes, y, z) {
  for (const entry of prizes) {
    if (entry.state !== "stand") continue;
    const { at, size: [d, h, w] } = entry.prize;
    if (Math.abs(z - at[2]) > w / 2) continue;
    const front = at[0] - d / 2;
    const slope = (EYE.y - (at[1] + h)) / (front - EYE.x);
    const height = y - at[1];
    if (height >= 0 && height <= h + d * slope) return { entry, height: Math.min(h, height) };
  }
  return null;
}

/**
 * One round at the counter. The policy aims at the priciest prize standing,
 * `share` of the way up it, and the cork lands off that by a normal spread
 * of `spread` metres each way; it fires `aimMs` after the gun is loaded.
 * `rules` "old": six corks; "new": a cork that fells a prize comes back,
 * the round ends at the sixth miss or at the end of the time, and the shelves
 * are stocked again once every prize is down.
 */
export function shootRound(seed, { spread, share, aimMs, rules = "new" }) {
  const random = numbers(seed);
  const prizes = PRIZES.map((prize) => ({ prize, body: prizeBody(prize), state: "stand" }));
  const restock = () => prizes.forEach((entry) => Object.assign(entry, { body: prizeBody(entry.prize), state: "stand" }));
  const endMs = SHOOTING.roundMs - 500;
  let now = 0;
  let misses = 0;
  let shots = 0;
  let score = 0;
  let hits = 0;
  let waves = 1;
  const pass = (ms) => {
    for (let t = 0; t < ms; t += 1000 / 60) for (const entry of prizes) if (entry.state === "stand" && !still(entry.body)) rock(entry.body, 1 / 60);
    now += ms;
  };
  pass(aimMs + 600);
  while (now <= endMs) {
    if (rules === "old" && shots >= SHOOTING.corks) break;
    if (rules === "new" && misses >= SHOOTING.corks) break;
    const standing = prizes.filter((entry) => entry.state === "stand");
    if (!standing.length) {
      // The keeper sets them all up again: the last one drops out of sight and the new ones pop up.
      pass(1000);
      restock();
      waves += 1;
      continue;
    }
    const target = standing.reduce((best, entry) => (entry.prize.points > best.prize.points ? entry : best));
    const { at, size } = target.prize;
    const hit = struck(prizes, at[1] + share * size[1] + normal(random) * spread, at[2] + normal(random) * spread);
    shots += 1;
    const fell = hit ? predict(hit.entry.body, hit.height) : false;
    if (fell) {
      hit.entry.state = "down";
      hits += 1;
      score += hit.entry.prize.points;
    } else {
      if (hit) knock(hit.entry.body, hit.height);
      misses += 1;
    }
    pass(SHOOTING.reloadMs + aimMs);
  }
  return { score, shots, hits, waves };
}

/** Players at the counter: who aims where, how tightly and how quickly. */
export const SHOOTERS = Object.freeze({
  /**
   * As players shoot today: aims high on the prize, a hand good to about 2 cm,
   * a shot every 1.6 s. Under the old rules it scores a median 28 with 76% of
   * its corks felling a prize, against the rounds PostHog saw (25, 83%).
   */
  typical: { spread: 0.02, share: 0.78, aimMs: 900 },
  /** Aims nearer the top, a steadier hand, quicker. */
  good: { spread: 0.014, share: 0.85, aimMs: 500 },
  /** Aims just under the top edge with a steady hand, fires soon after the gun is loaded. */
  skilled: { spread: 0.01, share: 0.9, aimMs: 250 },
  /** As steady and as quick as a hand gets. */
  best: { spread: 0.006, share: 0.94, aimMs: 150 },
});

// ------------------------------------------------------------------ the table

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
export function summary(scores) {
  const sorted = [...scores].sort((a, b) => a - b);
  return { median: quantile(sorted, 0.5), p90: quantile(sorted, 0.9), max: sorted.at(-1), mean: Math.round((sorted.reduce((s, x) => s + x, 0) / sorted.length) * 10) / 10 };
}

export function measure(runs = 200, rules = "new") {
  const rows = [];
  for (const [name, policy] of Object.entries(SHOOTERS)) {
    const rounds = Array.from({ length: runs }, (_, seed) => shootRound(seed + 1, { ...policy, rules }));
    const hits = rounds.reduce((sum, round) => sum + round.hits, 0);
    const shots = rounds.reduce((sum, round) => sum + round.shots, 0);
    rows.push({ game: "shooting", policy: name, ...summary(rounds.map((round) => round.score)), fell: Math.round((hits / shots) * 100) + "%", waves: summary(rounds.map((round) => round.waves)).median });
  }
  return rows;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const runs = Number(process.argv[2] ?? 200);
  const rules = process.argv[3] ?? "new";
  console.log(`seeds 1..${runs} for each policy, shooting under the ${rules} rules`);
  console.table(measure(runs, rules));
}
