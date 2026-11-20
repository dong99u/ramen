// 놀이: what the page makes of the play table (shared/play.js). One file per
// kind, registered in the list below; the HUD and game.js know no kind by name.
//
// A kind { kind, label, icon, offer, available(view, target?), stage(ctx, event), ... }
//   label, icon  the Korean label and a key of src/icons.js
//   offer        where it is offered: "emote" (the row in the greeting panel),
//                "ring" (around a picked guest), "place" (a thing in the alley)
//                or "auto" (the room starts it; nothing is offered)
//   available    null when the guest can do it now, else { reason, ... } as the
//                room's refusal would say it (see emote.js `allowed` for the view)
//   stage        what everyone at the cart sees and hears when it happens,
//                through the calls of `ctx` (game.js `stageOf`), timed against
//                the clip's marks in the contract
//   did          a solo kind's line for the live region: "박수를 쳤어요."
//   together     a kind of two: "하이파이브를 했어요."
//   ask          a kind that needs consent: what the prompt says is asked for
//   seconds      a kind of two: how long their clip has both bodies, during
//                which neither starts a bite (pick.js `biteWaits`)
import bow from "./bow.js";
import clap from "./clap.js";
import highfive from "./highfive.js";
import laugh from "./laugh.js";
import rubHands from "./rub_hands.js";
import { declinedLine, playedLine, requestLine, requestedLine } from "./words.js";

/** Every kind the page shows, in the order its buttons are drawn. A new kind is one file and one entry here. */
export const kinds = Object.freeze(
  Object.fromEntries([clap, bow, laugh, rubHands, highfive].map((kind) => [kind.kind, kind])),
);

/**
 * The buttons of one place on screen, `offer` being "emote" or "ring": each
 * { kind, label, icon, off }, where `off` is null or why the guest cannot do
 * it right now. A button that is off is still drawn, dimmed, so the row and
 * the ring do not jump about; pressing it says why.
 */
export function offers(offer, view, target = null) {
  return Object.values(kinds)
    .filter((kind) => kind.offer === offer)
    .map((kind) => ({
      kind: kind.kind,
      label: kind.label,
      icon: kind.icon,
      off: kind.available(view, target),
    }));
}

/** What everyone sees and hears of a `played` event. A kind this page does not know is not shown. */
export function stage(ctx, event) {
  kinds[event.play]?.stage(ctx, event);
}

/**
 * The line of a play event for the live region and, where the game shows one,
 * the toast: `played`, `requested` (to the guest who asked) and `declined`.
 */
export function playLine(event, { myId, names }) {
  const kind = kinds[event.play];
  if (!kind) return null;
  if (event.kind === "played") return playedLine(event, kind, { myId, names });
  if (event.kind === "declined") return declinedLine(event, { myId, names });
  if (event.kind === "requested" && event.id === myId && kind.ask)
    return requestedLine(event, names, kind.ask);
  return null;
}

/** The prompt for a request this guest must answer: { n, line, until }, or null for a kind this page cannot ask about. */
export function requestPrompt(event, names) {
  const kind = kinds[event.play];
  if (!kind?.ask) return null;
  return { n: event.n, id: event.id, play: event.play, line: requestLine(event, names, kind.ask), until: event.until };
}
