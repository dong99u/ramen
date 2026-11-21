// 반 순위: a night's tally of a festival game by 소속. A row is a class,
// { campus, cls, best, total, plays }: its best round, the points of all its
// rounds and how many it played. Names of guests are never in it.
import { CAMPUSES, affiliationLabel, readAffiliation } from "./festival.js";

const isCount = (value) => Number.isInteger(value) && value >= 0;

/** A tally as a file kept it: only well-formed rows of real classes, by their label ("서울 3반"). */
export function readTally(value) {
  const tally = {};
  if (!value || typeof value !== "object") return tally;
  for (const row of Object.values(value)) {
    const aff = readAffiliation(row);
    if (!aff || !isCount(row.best) || !isCount(row.total) || !isCount(row.plays) || row.plays < 1) continue;
    if (row.best > row.total) continue;
    tally[affiliationLabel(aff)] = { ...aff, best: row.best, total: row.total, plays: row.plays };
  }
  return tally;
}

/** Counts one round of `points` for the class `aff`. Changes `tally`. */
export function addRound(tally, aff, points) {
  const key = affiliationLabel(aff);
  const row = tally[key] ?? { campus: aff.campus, cls: aff.cls, best: 0, total: 0, plays: 0 };
  tally[key] = { ...row, best: Math.max(row.best, points), total: row.total + points, plays: row.plays + 1 };
}

const campusOrder = (a, b) => CAMPUSES.indexOf(a.campus) - CAMPUSES.indexOf(b.campus);

/**
 * The standings of a tally: `classes` by their best round, then all their
 * points, then fewer plays; `campuses` by all their points, then their best.
 * Ties fall to the start card's order.
 */
export function standings(tally) {
  const classes = Object.values(tally)
    .map((row) => ({ ...row }))
    .sort((a, b) => b.best - a.best || b.total - a.total || a.plays - b.plays || campusOrder(a, b) || a.cls - b.cls);
  const campuses = CAMPUSES.map((campus) => {
    const rows = classes.filter((row) => row.campus === campus);
    return {
      campus,
      best: Math.max(0, ...rows.map((row) => row.best)),
      total: rows.reduce((sum, row) => sum + row.total, 0),
      plays: rows.reduce((sum, row) => sum + row.plays, 0),
    };
  })
    .filter((row) => row.plays > 0)
    .sort((a, b) => b.total - a.total || b.best - a.best || campusOrder(a, b));
  return { classes, campuses };
}

/** Where the class `aff` stands, 1 for the first, or null when it has not played. */
export const rankOf = ({ classes }, aff) =>
  aff ? classes.findIndex((row) => row.campus === aff.campus && row.cls === aff.cls) + 1 || null : null;

/** Standings as a page got them: the same shape, or empty ones. */
export function readStandings(value) {
  const classes = Array.isArray(value?.classes) ? Object.values(readTally(value.classes)) : [];
  return standings(Object.fromEntries(classes.map((row) => [affiliationLabel(row), row])));
}
