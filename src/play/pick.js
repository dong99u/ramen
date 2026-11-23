// Picking a guest: what a tap on the scene means, and what the one prompt
// place of the game shows. Nothing here keeps state.

/** Metres from a guest's middle line within which a tap is on their body: with a mouse, and with a thumb. */
export const BODY_REACH = { fine: 0.25, coarse: 0.34 };
/** Pixels around a name tag that still count as the tag: with a mouse, and with a thumb. */
export const TAG_REACH = { fine: 4, coarse: 12 };

/** Metres of depth within which a guest and a stool under one tap stand side by side, not one behind the other. */
const SIDE_BY_SIDE = 0.5;

/** A guest and a free stool are both under the tap: true when the tap is the guest's. */
function guestOver(guest, stool) {
  if (guest.tag || !stool.direct) return true;
  if (Math.abs(guest.depth - stool.depth) > SIDE_BY_SIDE) return guest.depth < stool.depth;
  return guest.off <= stool.off;
}

/**
 * What a tap on the scene does: "eat", "choose", "sit", "pick", "place",
 * "walk" or "none". Picking a guest is new, and it takes no tap that already meant
 * something:
 *
 *   - while the camera has turned to a neighbour by itself (`peek`), the tap
 *     turns it back, and eats when there is a bowl, as before;
 *   - in the eating close-up every tap is a bite. No guest is picked there;
 *   - with the menu up, a tap on a dish chooses it. Beside the board it may
 *     pick a guest;
 *   - on the street a free stool under the tap is sat on, unless the tap is
 *     on a name tag, which is drawn over everything, or a guest's body is
 *     under it as well: then whichever stands in front has the tap, and of two
 *     side by side the one the tap is more squarely on. A tap on the cart
 *     that names no stool walks to the nearest free one, but not through a
 *     guest it is on. Bare ground is walked to;
 *   - seated without the menu, and looking at a neighbour, a tap did nothing:
 *     there it picks the guest under it.
 *
 * tap { mode, phase, peek, dish, stool, guest, ground }
 *   mode    the camera mode: "follow", "seat", "bowl" or "glance"
 *   phase   the guest's visit phase
 *   dish    the menu plaque under the tap, or null
 *   stool   the free stool the tap leads to, or null: { depth, direct, off }.
 *           `depth` is metres from the camera, `direct` whether the stool
 *           itself is under the tap, `off` 0..1 how far off its middle
 *   guest   the other guest under the tap, or null: { depth, tag, off }.
 *           `tag` when it is their name tag and not their body
 *   ground  whether the tap lands on ground a guest can walk to
 *   place   whether a thing of the alley that something is done at (the
 *           vending machine, a bench seat, the cat) is under the tap. Out in
 *           the alley it is used, or walked up to, unless a guest or a stool
 *           is under the same tap
 */
export function tapAction({ mode, phase, peek = false, dish = null, stool = null, guest = null, ground = false, place = false }) {
  if (peek) return phase === "served" ? "eat" : "none";
  if (mode === "bowl") return "eat";
  if (mode === "seat" && phase === "menu" && dish) return "choose";
  if (mode === "follow") {
    if (guest && (!stool || guestOver(guest, stool))) return "pick";
    if (place && !stool?.direct) return "place";
    if (stool) return "sit";
    return ground ? "walk" : "none";
  }
  if (guest && (mode === "seat" || mode === "glance")) return "pick";
  return "none";
}

/**
 * Why a bite must wait for a play of two, or null when it need not. A bite
 * takes the whole body and the room knows nothing of bites, so one begun while
 * this guest's request is out, or while the two play their clip, would leave
 * the other guest playing it alone.
 *
 * { now, asking, pairUntil }
 *   now        server milliseconds
 *   asking     this guest's request that is out ({ until }) or null
 *   pairUntil  server ms until which a clip of two has this guest's body
 * Answers "asking", "pair" or null.
 */
export function biteWaits({ now, asking = null, pairUntil = 0 }) {
  if (asking && asking.until > now) return "asking";
  return now < pairUntil ? "pair" : null;
}

/**
 * The one prompt of the game. Four things ask the guest something: a call
 * from the waiting line (the help box itself, with its countdown), a play
 * request from another guest, something a kind offers them after what just
 * happened (사장님한테 이르기) and the prompt over the thing or guest in
 * focus (play/focus.js). Only one is up at a time, in that order:
 *
 *   - a call that has not been answered outranks a request: the request waits
 *     and shows with the seconds it has left once the call is answered;
 *   - a request outranks an offer, because another guest waits for its answer
 *     and nobody waits for an offer: the offer shows with the seconds it has
 *     left once the request is answered;
 *   - a request or an offer outranks the focus, whose prompt goes, so E and
 *     the answer keys are never up together;
 *   - nothing is in focus in the eating close-up, where every tap is a bite.
 *
 * The request is a bubble over the head of the guest who asks; in the
 * close-up, where nobody's head is in view, it waits at the top of the
 * screen, clear of the bowl.
 *
 * { call, request, offer, focus, mode, now }
 *   call     the guest's call from the line ({ accepted }) or null
 *   request  { n, until, ... } waiting for this guest's answer, or null
 *   offer    { kind, until, ... } a kind offered as a prompt, or null
 *   focus    the id of the interactable in focus, or null
 *   now      server milliseconds
 * Answers { ask, focus }: the request or offer to show or null, and the focus to keep or null.
 */
export function onePrompt({ call = null, request = null, offer = null, focus = null, mode, now }) {
  const calling = Boolean(call && !call.accepted);
  const live = (item) => (item && item.until > now ? item : null);
  const ask = calling ? null : (live(request) ?? live(offer));
  return { ask, focus: calling || ask || mode === "bowl" || mode === "portrait" ? null : focus };
}
