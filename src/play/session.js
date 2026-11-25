// 놀이터 놀이 on the page, the part every game's own file (play/kankeri.js,
// play/daruma.js, play/keidoro.js) does alike: the key that opens, joins and
// starts a gathering, and what a guest reads while one gathers. A game says
// its own words for it as `words`:
//
//   name     the game as a sentence names it ("깡통차기")
//   key      the name as a key has room for it; absent, `name`
//   native   the name as it is written where the game is from ("缶蹴り")
//   thing    what the key floats over ("깡통")
//   place    where a guest goes to join ("원")
//   join     { key, touch }: how a guest elsewhere in the room joins, by keyboard and by thumb
//
// Nothing here keeps state.
import { GAME } from "../../shared/game.js";
import { allowed } from "./emote.js";
import { named } from "./words.js";

export const afoot = (view) => Boolean(view.me) && view.me.stool === null;
export const secondsTo = (until, now) => Math.max(0, Math.ceil((until - now) / 1000));
export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** What the key of a game's place says and what the help box reads there, by how far the gathering has come for this guest; null when they have nothing to press. */
function gatheringKey(view, { name, key = name, native }) {
  const game = view.cart?.game ?? null;
  if (!game) return { label: key, status: `${name} (${native}) 자리예요.`, detail: "열면 20초 동안 친구를 모아요. 둘부터 열 명까지." };
  const count = game.players.length;
  if (!game.players.includes(view.me.id)) return { label: "끼기", status: `${name}를 모으는 중이에요 · ${count}명`, detail: "지금 끼면 같이 해요." };
  if (game.by !== view.me.id || count < GAME.min) return null;
  return { label: "지금 시작", status: `${name} · ${count}명이 모였어요.`, detail: "기다리지 않고 바로 시작해요." };
}

/**
 * The kind of the page that is a game's key at its place: it opens a
 * gathering, joins the one that is open, and starts it early for the guest
 * who opened it. `at` is where the prompt floats, `stand(me)` where a guest
 * stands to press it, and `step(game, id, how)` the game's line of the help
 * box (its `nextStep`).
 */
export const opener = ({ kind, icon, words, at, stand, step }) => ({
  kind,
  label: words.key ?? words.name,
  icon,
  offer: "place",
  clips: {},
  available: (view) => allowed(kind, view),
  spots(view) {
    if (!afoot(view)) return [];
    const game = view.cart?.game ?? null;
    if (game && (game.kind !== kind || game.phase !== "gathering")) return [];
    const key = gatheringKey(view, words);
    return key ? [{ at, reach: 0.5, stand: stand(view.me), ...key, off: allowed(kind, view) }] : [];
  },
  /** The line of the help box while this guest is in a game: what to do next. */
  bar(view) {
    const game = view.cart?.game?.kind === kind ? view.cart.game : null;
    return afoot(view) ? step(game, view.me.id, { touch: Boolean(view.touch), now: view.now }) : null;
  },
  // What happens in a game is told by the game's own events (`newsOf`), never by a `played`.
  line: () => null,
  stage() {},
});

/** The line of the help box for a player while the game gathers, [status, detail]. */
export const gatheringStep = (game, id, touch, { name, thing, place }) =>
  game.by === id && game.players.length >= GAME.min
    ? [`${name} · 친구를 모으는 중`, touch ? `${thing} 위의 지금 시작을 누르면 바로 해요.` : `${thing}에서 E를 누르면 바로 시작해요.`]
    : [`${name} · 친구를 모으는 중`, `${place}에 온 친구가 끼면 시작해요.`];

/** The banner while the game gathers, for a guest whose part in it is `role` (null: one who only stands near). */
export const gatheringBanner = (game, role, now, { name, place }) => ({
  title: `${name} · ${game.players.length}명`,
  detail: role ? "친구를 모으는 중" : `${place}에서 끼면 같이 해요`,
  time: String(secondsTo(game.until, now)),
  dark: null,
  leave: Boolean(role),
});

/**
 * How a game's `newsOf` tells: `told` to every guest of the room, `among`
 * to those who play (a guest who does not sees the shout and reads nothing).
 * `playing` is whether this guest is in the game the event is of.
 */
export function tellers(event, { myId, game = null }) {
  const playing = (event.players ?? game?.players ?? []).includes(myId);
  const told = (line, shout = null) => ({ line, toast: true, shout });
  const among = (line, shout = null) => (playing ? told(line, shout) : shout ? { line: null, toast: false, shout } : null);
  return { playing, told, among };
}

/**
 * What a guest reads of the gathering's own events (`gather`, `join`,
 * `leave`, and `off` before the game began), as a game's `newsOf` answers
 * it. Undefined for any other event: that one is the game's to tell.
 */
export function gatheringNews(event, { myId, names, game = null, touch = false }, { name, join }) {
  const who = event.id ? named(names, event.id) : null;
  const mine = event.id === myId;
  const { playing, told, among } = tellers(event, { myId, game });
  switch (event.what) {
    case "gather":
      return told(mine ? `${name}를 열었어요. 20초 동안 친구를 기다려요.` : `${who}이 공원에서 ${name}를 열었어요. ${touch ? join.touch : join.key}`);
    case "join":
      return mine ? told(`${name}에 꼈어요 · ${event.count}명`) : among(`${who}이 ${name}에 꼈어요 · ${event.count}명`);
    case "leave":
      return mine ? told(`${name}에서 빠졌어요.`) : among(`${who}이 ${name}에서 빠졌어요.`);
    case "off":
      if (event.begun) return undefined;
      return playing ? told(`친구가 모이지 않아 ${name}를 접었어요.`) : null;
    default:
      return undefined;
  }
}
