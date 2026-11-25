// What the play round adds to the help box: a key for what the guest holds in
// the hand (마시기, 한 알 먹기), and the words of a kind whose state they are in
// (seated on the bench). The things of the alley the guest stands at have
// their prompts over themselves in the world (play/focus.js). Nothing here
// keeps state.

/** Keys such a button may take, in order; one the help box already uses is passed over. E is the world prompt's. */
const KEYS = ["R", "G"];
/** Buttons added at most, so the help box stays small. */
const MOST = 2;

/** The help box action of an offer: "play:bench:1". The box, the prompt and the wheel report a press by this id. */
export const playAct = ({ kind, pick }) => `play:${kind}${pick === undefined || pick === null ? "" : `:${pick}`}`;

/** The kind and the pick of an action made by `playAct`, or null for any other action. */
export function readPlayAct(id) {
  const [lead, kind, pick] = String(id).split(":");
  if (lead !== "play" || !kind) return null;
  return { kind, pick: pick === undefined ? undefined : Number(pick) };
}

/**
 * The help box (present/tables.js `actionBar`) with the play round's own
 * keys for a guest on their feet.
 *
 *   offers  [{ kind, label }] what is handy with the thing in the hand, or [{ act, label }]: an action of
 *           the page's own (game.js `act`)
 *   text    { status, detail } to read in place of the box's own words while
 *           it has nothing better to say than how to walk: a kind's state
 *           (seated on the bench), or the place the guest has in focus
 *
 * A call from the line is the one thing in the box while it lasts: nothing is
 * added to it.
 */
export function helpWith(bar, { offers = [], text = null } = {}) {
  if (bar.call || (!offers.length && !text)) return bar;
  const free = KEYS.filter((key) => !bar.actions.some((action) => action.hint === key));
  // An offer that is no kind of the play table names its own action (`act`: a game's 놀이 방법).
  const added = offers.slice(0, MOST).map((offer, n) => ({ id: offer.act ?? playAct(offer), label: offer.label, hint: free[n] }));
  return { ...bar, ...(bar.idle && text ? text : null), actions: [...bar.actions, ...added] };
}
