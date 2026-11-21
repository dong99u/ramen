// What the play round adds to the action bar: a button for the thing of the
// alley the guest stands at (the vending machine, a bench seat, the cat) and
// for what they hold in the hand. Nothing here keeps state.

/** Keys such a button may take, in order; one the bar already uses is passed over. */
const KEYS = ["E", "R", "G"];
/** Buttons added at most, so the bar stays one row on a phone. */
const MOST = 2;

/** The bar action of an offer: "play:bench:1". The bar reports a press by this id. */
export const playAct = ({ kind, pick }) => `play:${kind}${pick === undefined || pick === null ? "" : `:${pick}`}`;

/** The kind and the pick of a bar action made by `playAct`, or null for any other action. */
export function readPlayAct(id) {
  const [lead, kind, pick] = String(id).split(":");
  if (lead !== "play" || !kind) return null;
  return { kind, pick: pick === undefined ? undefined : Number(pick) };
}

/**
 * The action bar (present/tables.js `actionBar`) with the play round's own
 * buttons for a guest on their feet.
 *
 *   offers  [{ kind, label, pick?, act?, status?, detail? }] in the order they are
 *           wanted: the place the guest stands at first, then what is in hand.
 *           `act` is the bar action of a place opened on the page (a festival board)
 *   text    { status, detail } a kind has for the guest as they are now
 *           (seated on the bench), or null
 *
 * A call from the line is the one thing on the bar while it lasts: nothing is
 * added to it. Where the bar had nothing better to say than "walk to the
 * cart", the first offer is the main button and the bar reads its words;
 * anywhere else the buttons stand behind the bar's own.
 */
export function barWith(bar, { offers = [], text = null } = {}) {
  if (bar.call || (!offers.length && !text)) return bar;
  const idle = bar.actions.length === 1 && bar.actions[0].id === "walk";
  const free = KEYS.filter((key) => !bar.actions.some((action) => action.hint === key));
  // A place the guest stands at leads the bar; what is in the hand never does.
  const leads = idle && Boolean(offers[0]?.status);
  const added = offers.slice(0, MOST).map((offer, n) => ({
    id: offer.act ?? playAct(offer),
    label: offer.label,
    hint: free[n],
    ...(leads && n === 0 ? { primary: true } : {}),
  }));
  if (!idle) return { ...bar, actions: [...bar.actions, ...added] };
  const words = leads ? { status: offers[0].status, detail: offers[0].detail ?? "" } : text;
  if (!leads) return { ...bar, ...(words ?? {}), actions: [...bar.actions, ...added] };
  return { ...bar, ...words, actions: [...added, ...bar.actions.map(({ primary, ...action }) => action)] };
}
