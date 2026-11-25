// 놀이: what the page makes of the play table (shared/play.js). One file per
// kind, registered in the list below; the HUD and game.js know no kind by name.
//
// A kind { kind, label, icon, offer, available(view, target?, pick?), stage(ctx, event), ... }
//   label, icon  the Korean label and a key of src/icons.js
//   offer        where it is offered: "emote" (the action wheel when no
//                guest is focused), "guest" (the prompt over a focused guest
//                and their action wheel), "place" (a thing in the alley, with
//                its prompt in the world: play/focus.js), "prompt" (the one
//                prompt of the game, opened by something that happened: see
//                `prompt`), "tool" (a button of its own beside the scene),
//                "stick" (the round button beside the touch stick, held and
//                let go like a key: input/controls.js reads it, so it has no
//                click), "round" (a beat of a game the guest is playing, sent
//                by that game: nothing is offered; so is 데마에's 그만두기,
//                sent by the delivery's own strip), "touch" (an act of a game
//                on the field that the body does: the page sends it by itself
//                when its guest touches or looks long enough, play/session.js
//                `toucher`; nothing is offered) or "auto" (the room starts
//                it; nothing is offered)
//   available    null when the guest can do it now, else { reason, ... } as the
//                room's refusal would say it (see emote.js `allowed` for the view)
//   shown        (view, target) a kind that is not for every guest or every
//                pair: whether it is in the wheel, the prompt or the help box
//                of this guest at all (the pranks by who sits and who stands, 건배 and
//                마시기 for a guest who holds a can). A kind that is there and
//                cannot be done just now is drawn dimmed.
//   lead         a "guest" kind the prompt offers first whenever it can be
//                done, ahead of the kinds listed before it (건배 over
//                하이파이브 for two guests with cans); the wheel keeps the list's order
//   picks        a kind with a choice: the labels to choose from, in the order
//                the room numbers them
//   prompt       a prompt kind: prompt(event, { myId, names, rules }) answers
//                { line, yes, no, until } when that `played` event opens it
//                for this guest, else null
//   stage        what everyone at the cart sees and hears when it happens,
//                through the calls of `ctx` (game.js `stageOf`), timed against
//                the clip's marks in the contract
//   clips        the contract's clips it plays, { guest: [], owner: [] }. A
//                kind that names none plays the guest clip of its own name
//                (an emote); one that plays no clip at all says {}
//   props        the props of props.glb it shows, so the file is on its way
//                the moment the kind happens and not when the prop is due
//   did          a solo kind's line for the live region: "박수를 쳤어요."
//   together     a kind of two: "하이파이브를 했어요."
//   line         a kind that reads differently to each guest it is about:
//                line(event, { myId, names })
//   later        a kind whose line is not said when the news of it comes: its
//                stage says it with `ctx.report` once what it tells of has
//                happened, as it turned out (the ladle: the hits that landed)
//   ask          a kind that needs consent: what the prompt says is asked for
//   seconds      a kind of two: how long their clip has both bodies, during
//                which neither starts a bite (pick.js `biteWaits`)
//   game         a "guest" kind of a game on the field: while this guest plays
//                in one that runs, the prompt and the wheel over another guest
//                offer nothing else
//   reach        a "guest" kind that is offered from farther off than the
//                others: metres to the guest (찾았다, across the field)
//   handy        an emote that is also a key of the help box while the
//                guest is on their feet: what to do with the thing in hand
//   key          offer "tool" (a button that is always on screen, the
//                camera) or "stick": the key that presses it
//   spots        offer "place": (view) the spots it is done at right now,
//                each { pick?, at: [x, y, z] the thing to tap and where its
//                prompt floats, reach, stand: { x, z, yaw } where the guest
//                stands for it or null, status, detail: what the help box
//                reads while it is focused, off }
//   bar          (view) { status, detail } the help box reads while the guest
//                is in the kind's own state (seated on the bench), or null
//   mount        (ctx) the kind's own part of the scene, there whether or not
//                anything is played: { update(frame), dispose(), describe?() }.
//                `stage` finds it as `ctx.parts[kind]`
import bow from "./bow.js";
import clap from "./clap.js";
import heckle from "./heckle.js";
import highfive from "./highfive.js";
import laugh from "./laugh.js";
import rap from "./rap.js";
import rubHands from "./rub_hands.js";
import scold from "./scold.js";
import shake from "./shake.js";
import steal from "./steal.js";
import tap from "./tap.js";
import tell from "./tell.js";
import alley from "./alley.js";
import takoyaki from "./takoyaki/index.js";
import goldfish from "./goldfish.js";
import shooting from "./shooting.js";
import jump from "./jump.js";
import dash from "./dash.js";
import kankeri from "./kankeri.js";
import daruma from "./daruma.js";
import keidoro from "./keidoro.js";
import beigoma from "./beigoma.js";
import goshuin from "./goshuin.js";
import demae from "./demae.js";
import { playing } from "../../shared/game.js";
import { PLACES as FESTIVAL, festAct, placeOff } from "../festival/places.js";
import { declinedLine, playedLine, requestLine, requestedLine } from "./words.js";

/** Every kind the page shows, in the order its buttons are drawn. A new kind is one file and one entry here. */
export const kinds = Object.freeze(
  Object.fromEntries(
    [clap, bow, laugh, rubHands, highfive, heckle, tap, shake, steal, tell, rap, scold, ...alley, ...goldfish, ...shooting, ...takoyaki, jump, dash, ...kankeri, ...daruma, ...keidoro, ...beigoma, goshuin, ...demae].map((kind) => [
      kind.kind,
      kind,
    ]),
  ),
);

/**
 * The buttons of one place on screen, `offer` being "emote", "guest" or "tool":
 * each { kind, label, icon, off, picks, key? }, where `off` is null or why the
 * guest cannot do it right now, `picks` the labels of a kind with a choice and
 * `key` the letter that presses a tool. A button that is off is still drawn,
 * dimmed, so the wheel does not jump about; pressing it says why.
 */
export function offers(offer, view, target = null) {
  // 놀이터 놀이: a guest in a game that runs has the game's own key over the others, and no 하이파이브 beside it.
  const inGame = offer === "guest" && playing(view.cart?.game, view.me?.id);
  return Object.values(kinds)
    .filter((kind) => kind.offer === offer && (!inGame || kind.game) && (kind.shown?.(view, target) ?? true))
    .map((kind) => ({
      kind: kind.kind,
      label: kind.label,
      icon: kind.icon,
      off: kind.available(view, target),
      picks: kind.picks ?? null,
      ...(kind.key ? { key: kind.key } : {}),
      ...(kind.lead ? { lead: true } : {}),
      ...(kind.reach ? { reach: kind.reach } : {}),
    }));
}

/**
 * The things of the alley something is done at right now, from every kind
 * offered at a "place": each spot of a kind with the kind's name, label and
 * icon, and `away`, how far the guest is from where they stand for it
 * (Infinity for a spot nobody can stand at).
 */
export function places(view) {
  const away = (spot) => (spot.stand && view.me ? Math.hypot(view.me.x - spot.stand.x, view.me.z - spot.stand.z) : Infinity);
  const played = Object.values(kinds)
    .filter((kind) => kind.offer === "place")
    .flatMap((kind) =>
      kind.spots(view).map((spot) => ({
        kind: kind.kind,
        label: kind.label,
        icon: kind.icon,
        ...spot,
        away: away(spot),
      })),
    );
  // 축제 자리 (festival/places.js): opened on the page, nothing is sent. `place` and `act` say so.
  const festival = FESTIVAL.map(({ id, label, icon, at, reach, stand, status, detail }) => ({
    kind: `fest_${id}`,
    place: id,
    act: festAct(id),
    label,
    icon,
    at,
    reach,
    stand,
    status,
    detail,
    off: placeOff(view, { stand }),
  }));
  return [...played, ...festival.map((spot) => ({ ...spot, away: away(spot) }))];
}

/**
 * What the play round adds to the help box of a guest on their feet (play/bar.js
 * `helpWith`): what is handy with the thing in their hand, and the words of a
 * kind whose state they are in. The things they stand at have their prompts in
 * the world instead (play/focus.js).
 */
export function helpOffers(view) {
  const handy = Object.values(kinds)
    .filter((kind) => kind.handy && (kind.shown?.(view) ?? true) && kind.available(view) === null)
    .map((kind) => ({ kind: kind.kind, label: kind.label }));
  let text = null;
  for (const kind of Object.values(kinds)) text ??= kind.bar?.(view) ?? null;
  return { offers: handy, text };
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

/**
 * The prompt a `played` event opens for this guest, of the first kind that has
 * one for it: { kind, line, yes, no, until }, or null. `rules` are the room's
 * (the room client's `rules`).
 */
export function promptFor(event, { myId, names, rules }) {
  for (const kind of Object.values(kinds)) {
    const prompt = kind.prompt?.(event, { myId, names, rules });
    if (prompt) return { kind: kind.kind, ...prompt };
  }
  return null;
}
