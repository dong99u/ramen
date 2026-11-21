// 놀이: what the page makes of the play table (shared/play.js). One file per
// kind, registered in the list below; the HUD and game.js know no kind by name.
//
// A kind { kind, label, icon, offer, available(view, target?), stage(ctx, event), ... }
//   label, icon  the Korean label and a key of src/icons.js
//   offer        where it is offered: "emote" (the row in the greeting panel),
//                "ring" (around a picked guest), "place" (a thing in the alley),
//                "tool" (a button of its own beside the scene) or "auto" (the
//                room starts it; nothing is offered)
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
//   hidden       (view, target) true while the kind is not even shown: 건배
//                and 마시기 are for a guest who holds a can
//   handy        an emote that is also a button of the action bar while the
//                guest is on their feet: what to do with the thing in hand
//   key          offer "tool" (a button that is always on screen, the
//                camera): the letter that presses it
//   spots        offer "place": (view) the spots it is done at right now,
//                each { pick?, at: [x, y, z] the thing to tap, reach, stand:
//                { x, z, yaw } where the guest stands for it or null,
//                status, detail: what the bar reads there, off }
//   bar          (view) { status, detail } the bar reads while the guest is
//                in the kind's own state (seated on the bench), or null
//   mount        (ctx) the kind's own part of the scene, there whether or not
//                anything is played: { update(frame), dispose(), describe?() }.
//                `stage` finds it as `ctx.parts[kind]`
import bow from "./bow.js";
import clap from "./clap.js";
import highfive from "./highfive.js";
import laugh from "./laugh.js";
import rubHands from "./rub_hands.js";
import alley from "./alley.js";
import { declinedLine, playedLine, requestLine, requestedLine } from "./words.js";

/** Every kind the page shows, in the order its buttons are drawn. A new kind is one file and one entry here. */
export const kinds = Object.freeze(
  Object.fromEntries([clap, bow, laugh, rubHands, highfive, ...alley].map((kind) => [kind.kind, kind])),
);

/**
 * The buttons of one place on screen, `offer` being "emote", "ring" or "tool": each
 * { kind, label, icon, off }, where `off` is null or why the guest cannot do
 * it right now. A button that is off is still drawn, dimmed, so the row and
 * the ring do not jump about; pressing it says why.
 */
export function offers(offer, view, target = null) {
  return Object.values(kinds)
    .filter((kind) => kind.offer === offer && !kind.hidden?.(view, target))
    .map((kind) => ({
      kind: kind.kind,
      label: kind.label,
      icon: kind.icon,
      off: kind.available(view, target),
      ...(kind.key ? { key: kind.key } : {}),
    }));
}

/**
 * The things of the alley something is done at right now, from every kind
 * offered at a "place": each spot of a kind with the kind's name, label and
 * icon, and `away`, how far the guest is from where they stand for it
 * (Infinity for a spot nobody can stand at).
 */
export function places(view) {
  return Object.values(kinds)
    .filter((kind) => kind.offer === "place")
    .flatMap((kind) =>
      kind.spots(view).map((spot) => ({
        kind: kind.kind,
        label: kind.label,
        icon: kind.icon,
        ...spot,
        away: spot.stand && view.me ? Math.hypot(view.me.x - spot.stand.x, view.me.z - spot.stand.z) : Infinity,
      })),
    );
}

/**
 * What the play round adds to the bar of a guest on their feet (play/bar.js
 * `barWith`): the nearest spot they stand at and may use, then what is handy
 * with the thing in their hand, and the words of a kind whose state they are in.
 */
export function barOffers(view) {
  const near = places(view)
    .filter((spot) => spot.off === null)
    .sort((a, b) => a.away - b.away)
    .filter((spot, n, list) => list.findIndex((other) => other.kind === spot.kind) === n);
  const handy = Object.values(kinds)
    .filter((kind) => kind.handy && !kind.hidden?.(view) && kind.available(view) === null)
    .map((kind) => ({ kind: kind.kind, label: kind.label }));
  let text = null;
  for (const kind of Object.values(kinds)) text ??= kind.bar?.(view) ?? null;
  return { offers: [...near, ...handy], text };
}

/**
 * The parts of the scene the kinds keep (the cat, the cans in the guests'
 * hands, the bodies on the bench): mounted once for a game and brought up to
 * date every frame. `parts[kind]` is what a kind's `mount` answered.
 */
export function mount(ctx) {
  const parts = Object.fromEntries(
    Object.values(kinds)
      .filter((kind) => kind.mount)
      .map((kind) => [kind.kind, kind.mount(ctx)]),
  );
  return {
    parts,
    update(frame) {
      for (const part of Object.values(parts)) part.update(frame);
    },
    /** What each part shows right now, for the browser test. */
    describe() {
      return Object.fromEntries(
        Object.entries(parts)
          .filter(([, part]) => part.describe)
          .map(([kind, part]) => [kind, part.describe()]),
      );
    },
    dispose() {
      for (const part of Object.values(parts)) part.dispose();
    },
  };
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
