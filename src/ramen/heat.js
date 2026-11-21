/**
 * 먹는 순간의 리듬: how hot a bowl is and what a bite at that heat is.
 *
 * Heat is 0..1, a pure function of the seconds since the bowl was set down,
 * the bites taken from it and the seconds the guest blew on it. It only falls.
 * Its band says how a bite feels; a bite always counts whatever the band.
 *
 *   1 ── hot ── HEAT.hot ── sweet ── HEAT.sweet ── good ── HEAT.floor
 *       후후 blow first     후루룩 slurp           a plain bite
 *
 * The sweet spot is the window just after the steam settles: `steamOf` drops
 * the bowl's steam where hot ends, so the eye can catch it.
 */
export const HEAT = {
  /** Seconds a bowl left alone takes to cool from 1 to 0, were there no floor. */
  coolSeconds: 26,
  /** What one bite takes off: stirring the noodles lets the heat out. */
  perBite: 0.05,
  /** A second of blowing cools as much as this many seconds of waiting. */
  blowRate: 4,
  floor: 0.2,
  hot: 0.7,
  sweet: 0.58,
};

/** Seconds: the shortest blow a hot press makes, and how long a touch is held before it counts as a press. */
export const BLOW = { min: 0.8, hold: 0.3 };

/**
 * The heat of a bowl `since` seconds after it was set down, with `bites`
 * taken and `blown` seconds of blowing. Null when it was set down is not
 * known (the page came in on a bowl already served): such a bowl is neither
 * hot nor sweet.
 */
export function heat({ since, bites = 0, blown = 0 }) {
  if (since === null || since === undefined || !Number.isFinite(since)) return null;
  const waited = Math.max(0, since) + Math.max(0, blown) * (HEAT.blowRate - 1);
  const cooled = waited / HEAT.coolSeconds + Math.max(0, bites) * HEAT.perBite;
  return Math.min(1, Math.max(HEAT.floor, 1 - cooled));
}

/** The band of heat `h`: "hot", "sweet" or "good". */
export function band(h) {
  if (h === null || h === undefined) return "good";
  if (h > HEAT.hot) return "hot";
  return h >= HEAT.sweet ? "sweet" : "good";
}

/** What a bite in each band is sent as (protocol `biteHows`); null is a plain bite. */
export const HOW = { hot: "blow", sweet: "slurp", good: null };

/** A press to eat at heat `h` blows on the noodles first. */
export const blowsFirst = (h) => band(h) === "hot";

/**
 * What a bite at heat `h` is sent as. After a blow (`blew`) a bite that
 * cooled into the sweet spot is a slurp and any other is a blown one.
 */
export function biteHow(h, blew = false) {
  const how = HOW[band(h)];
  return how ?? (blew ? "blow" : null);
}

/**
 * How strong a bowl's steam is drawn at heat `h`, against the rate it has
 * when its heat is not known (1). Hot billows, the sweet spot has settled, and
 * from there it thins with the heat.
 */
export function steamOf(h) {
  if (h === null || h === undefined) return 1;
  if (h > HEAT.hot) return 1.3 + (0.6 * (h - HEAT.hot)) / (1 - HEAT.hot);
  if (h >= HEAT.sweet) return 0.85;
  return 0.4 + (0.45 * (h - HEAT.floor)) / (HEAT.sweet - HEAT.floor);
}

/** How each kind of bite shows on the eater's own screen: the little word that pops up over the bowl. */
export const FEEL = {
  blow: { text: "앗 뜨거! 후후…", tone: "blow" },
  slurp: { text: "후루룩!", tone: "slurp" },
};
