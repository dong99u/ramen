// 놀이터 놀이 on the page, the part every game's own file (play/kankeri.js,
// play/daruma.js, play/keidoro.js) does alike: the key that opens, joins and
// starts a gathering, what a guest reads while one gathers, the palette of the
// sides, and the band as a guest who plays, one who stands by and one
// elsewhere in the room read it. A game says its own words for it as `words`:
//
//   name     the game as a sentence names it ("깡통차기")
//   key      the name as a key has room for it; absent, `name`
//   native   the name as it is written where the game is from ("缶蹴り")
//   thing    what the key floats over ("깡통")
//   place    where a guest goes to join ("원")
//   join     { key, touch }: how a guest elsewhere in the room joins, by keyboard and by thumb
//
// and its parts as `roles`, one row a part: { badge, side }. `badge` is the
// word on the name tag, `side` a row of `SIDES`, the one palette the name
// tag, the ring under a player's feet and the band's roster are coloured by.
//
// What happens in a game is told the same way by all of them too (`news`):
// the sentence, the moment (a card over the middle of the screen, in one of
// `TONES`) and the stage (what the world does about it, a list of effects
// out of `EFFECTS`). A game gives its words for the moments as one table,
// a row an event and a cell a reader's part in it (`momentOf`), and its
// stages as another (`stageOf`).
//
// Nothing here keeps state.
import { GAME, itsOf, running } from "../../shared/game.js";
import { allowed } from "./emote.js";
import { named } from "./words.js";

export const afoot = (view) => Boolean(view.me) && view.me.stool === null;
export const secondsTo = (until, now) => Math.max(0, Math.ceil((until - now) / 1000));
export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * The sides of a game, as every game's parts are coloured: `colour` is the
 * plate of the name tag, the ring on the ground and the dot of the roster,
 * `ink` what is written on it. `lead` has the roster say the part by its
 * word (the 술래, the police), `struck` has it cross the name out.
 */
export const SIDES = Object.freeze({
  it: { colour: "#ff5340", ink: "#2a0905", lead: true },
  run: { colour: "#49d3c6", ink: "#04211e" },
  alert: { colour: "#ffd84d", ink: "#2b2100" },
  out: { colour: "#9298a8", ink: "#14161c", struck: true },
  wait: { colour: "#f3ece0", ink: "#1c1610" },
});

/** The mark of a guest whose part in `game` is `role`, { badge, side } out of the game's `roles`: null for a guest who does not play, and once it is over. */
export const markIn = (roles, game, role) => (game && game.phase !== "over" && role ? (roles[role] ?? null) : null);

/** How much of the band a guest sees, by where they are: one who plays, one on the game's ground who does not, one anywhere else in the room. */
export const SIZES = Object.freeze({ play: "full", near: "watch", far: "chip" });

/** A band as the HUD draws it (hud.js `setGame`): `parts` over a band that says nothing. */
export const band = (size, parts) => ({ size, title: "", detail: "", step: null, hint: null, time: null, count: null, dark: null, leave: false, roster: [], ...parts });

/** The roster row of a band: every player with their side, the 술래 first; `mark(id)` is the game's `markOf` for them. */
export function rosterOf(game, me, names, mark) {
  const rows = game.players.map((id) => ({ id, name: names.get(id) ?? "손님", me: id === me, ...(mark(id) ?? { badge: null, side: "wait" }) }));
  return [...rows.filter((row) => SIDES[row.side].lead), ...rows.filter((row) => !SIDES[row.side].lead)];
}

/** The chip of a guest elsewhere in the room: that a game gathers or runs in the park, and how many are in it. */
export const chipBanner = (game, now, { name }) =>
  band("chip", { title: game.phase === "gathering" ? `공원에서 ${name} 모으는 중 · ${secondsTo(game.until, now)}초 · ${game.players.length}명` : `공원에서 ${name} 중 · ${game.players.length}명` });

/** The band of a guest who stands by a game that runs: its name, `who` (the 술래 and the tally), the clock and the roster, and no 나가기. */
export const watchBanner = ({ name }, { who, time, roster }) => band("watch", { title: `${name} 진행 중`, detail: who, time, roster });

/** How near where they would stand to press a game's key a guest who does not play reads why it is not there, in metres. */
const AT_THE_PLACE = 1;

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
 * who opened it. `at` is where the prompt floats and `stand(me)` where a
 * guest stands to press it. While the place has no key (this game runs, or
 * another is on), a guest who stands at it and does not play reads why in
 * the help box.
 */
export const opener = ({ kind, icon, words, at, stand }) => ({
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
  /**
   * The line of the help box at the place while it has no key, for a guest
   * who does not play: this game runs, or another one gathers or runs (the
   * room has one game at a time). What a player does next is on the band
   * (the game's `banner`), not here.
   */
  bar(view) {
    const game = view.cart?.game ?? null;
    if (!afoot(view) || !game || game.phase === "over" || game.players.includes(view.me.id)) return null;
    const there = stand(view.me);
    if (Math.hypot(view.me.x - there.x, view.me.z - there.z) > AT_THE_PLACE) return null;
    if (game.kind !== kind) return { status: `지금은 ${words.key ?? words.name}를 열 수 없어요`, detail: "공원의 놀이가 끝나면 열 수 있어요" };
    return running(game) ? { status: `${words.name}가 벌어지는 중이에요`, detail: "끝나면 다시 열 수 있어요" } : null;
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

/** The last seconds of a gathering that will begin, which its players read big over the middle of the screen. */
const COUNT_FROM = 3;

/**
 * The banner while the game gathers: for a guest in it (`id` plays) what starts it, for one who stands near how to
 * join. `count` is the last three seconds, for a player of a gathering with enough in it to begin.
 */
export const gatheringBanner = (game, id, { now, touch = false, roster }, words) => {
  const mine = game.players.includes(id);
  const left = secondsTo(game.until, now);
  return band(mine ? "full" : "watch", {
    count: mine && game.players.length >= GAME.min && left >= 1 && left <= COUNT_FROM ? String(left) : null,
    title: `${words.name} · ${game.players.length}명`,
    detail: mine ? "친구를 모으는 중" : `${words.place}에서 끼면 같이 해요`,
    step: mine ? gatheringStep(game, id, touch, words)[1] : null,
    time: String(left),
    leave: mine,
    roster,
  });
};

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
 * The tones of a moment, as every game's moments are shown and heard: `side`
 * is the row of `SIDES` the card is coloured by, `seconds` how long it is
 * up, `big` sets it a size larger (a start, a result), and `sound` is the
 * stinger of audio/stingers.js the reader hears with it, or null when the
 * world makes the sound (a stage).
 */
export const TONES = Object.freeze({
  start: { side: "wait", seconds: 2.2, big: true, sound: "whistle" },
  go: { side: "it", seconds: 1.6, sound: "whistle" },
  alarm: { side: "alert", seconds: 1.6, sound: "alarm" },
  got: { side: "it", seconds: 1.6, sound: null },
  caught: { side: "out", seconds: 1.8, sound: null },
  freed: { side: "run", seconds: 1.8, sound: "fanfare" },
  win: { side: "alert", seconds: 2.2, big: true, sound: "win" },
  lose: { side: "out", seconds: 2.2, big: true, sound: "lose" },
});

/** A moment as the HUD's card shows it (hud.js `moment`): the tone, the big word and the line under it. */
export const moment = (tone, title, sub = "") => ({ tone, title, sub, sound: TONES[tone].sound });

/**
 * A reader's part in an event: "doer" (they did it), "target" (it was done
 * to them), "player" (in the game), "watcher" (on the game's ground and not
 * in it, `how.where` "near"), or null for a guest elsewhere in the room.
 * `cast` { doers, targets } is who did it and to whom; absent, the guest the
 * event is about did it to nobody.
 */
export function partIn(event, how, { doers = event.id ? [event.id] : [], targets = [] } = {}) {
  const { myId, where = null } = how;
  if (doers.includes(myId)) return "doer";
  if (targets.includes(myId)) return "target";
  if (tellers(event, how).playing) return "player";
  return where === "near" ? "watcher" : null;
}

/**
 * The moment of an event for its reader, out of a game's table: a row an
 * event (`event.what`), a cell a part (`partIn`), each [tone, title, sub]
 * or a function of the game's `words` for the event that answers one (or
 * null). `words.seeker` is whether the reader is a 술래. A doer and a target
 * with no cell of their own read the player's; a watcher reads only what is
 * written for one.
 */
export function momentOf(table, event, how, { words = {}, ...cast } = {}) {
  const row = table[event.what];
  const part = row ? partIn(event, how, cast) : null;
  const cell = part ? (row[part] ?? (part === "watcher" ? null : row.player)) : null;
  if (!cell) return null;
  const seeker = (event.its ?? (event.it ? [event.it] : how.game ? itsOf(how.game) : [])).includes(how.myId);
  const said = typeof cell === "function" ? cell({ seeker, ...words }) : cell;
  return said ? moment(...said) : null;
}

/**
 * What the world does about an event, as game.js plays it through
 * vfx/gamefx.js, the same on every page. Each effect is a plain object:
 *
 *   { fx: "whisk", ids, side }   each guest is lifted from where they stand and dropped where the room put them,
 *                                with a ring of `side` where they land
 *   { fx: "stomp", id, at, thing }
 *                                guest `id` stamps a foot down at `at` { x, z }: a ring spreads from it, and the loose
 *                                thing `thing` (shared/loose.js) that stands there is squashed
 *   { fx: "hop", ids }           each guest hops where they stand
 *   { fx: "burst", at, side }    stars fly up from `at` { x, z } and a ring of `side` spreads on the ground
 *   { fx: "bang", ids }          a "!" over each guest's head
 *   { fx: "pulse", ids }         the ring under each guest's feet beats once
 *
 * An effect on a guest the reader is not to see (`hidesFrom`) is not played for that guest.
 */
export const EFFECTS = Object.freeze(["whisk", "stomp", "hop", "burst", "bang", "pulse"]);

/** The stage of an event out of a game's table, a row an event: a function of the event that answers its effects. */
export const stageOf = (table, event) => table[event.what]?.(event) ?? [];

/**
 * What a guest reads and sees of an event, as a game's `newsOf` answers it:
 * `said` { line, toast, shout } is its sentence (`tellers`), `moment` the
 * card and `stage` the effects. The sentence of an event with a moment is
 * not shown over the scene as well: the card says it. Null when there is
 * nothing to read and nothing to see.
 */
export const news = (said, moment = null, stage = []) =>
  said || moment || stage.length ? { line: said?.line ?? null, toast: Boolean(said?.toast) && !moment, shout: said?.shout ?? null, moment, stage } : null;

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
