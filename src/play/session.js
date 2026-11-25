// 놀이터 놀이 on the page, the part every game's own file (play/kankeri.js,
// play/daruma.js, play/keidoro.js) does alike: the key that opens, joins and
// starts a gathering, what a guest reads while one gathers, the keys of the
// band that are its host's (시작, 다시 모으기, 한 판 더), the palette of the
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
// The acts of a game are done with the body, not with a key (`touching`,
// `aimStep`): a game names what its guests touch as `CONTACTS` and whom
// they call out by looking as `AIMS`, and this page says so to the room by
// itself (game.js). Their kinds are in the page's list as `toucher`s.
//
// The ground says a game is on as well (`marksIn`): a game names its chalk
// as `places` and how each is lit in each of its phases, and every game's
// chalk gathers and ends alike.
//
// Nothing here keeps state.
import { CALLS, GAME, apart, itsOf, keepIn, running } from "../../shared/game.js";
import { allowed } from "./emote.js";
import { named } from "./words.js";

export const afoot = (view) => Boolean(view.me) && view.me.stool === null;
export const secondsTo = (until, now) => Math.max(0, Math.ceil((until - now) / 1000));
export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * The sides of a game, as every game's parts are coloured: `colour` is the
 * plate of the name tag, the ring on the ground and the dot of the roster,
 * `ink` what is written on it. `lead` has the roster say the part by its
 * word (the 술래, the police), `struck` has it cross the name out. `win`
 * is the side of whoever won, while the result is up.
 */
export const SIDES = Object.freeze({
  it: { colour: "#ff5340", ink: "#2a0905", lead: true },
  run: { colour: "#49d3c6", ink: "#04211e" },
  alert: { colour: "#ffd84d", ink: "#2b2100" },
  out: { colour: "#9298a8", ink: "#14161c", struck: true },
  wait: { colour: "#f3ece0", ink: "#1c1610" },
  win: { colour: "#ffb224", ink: "#2c1700", lead: true },
});

/** The mark of a guest on the side that won, while the result is up. */
const WON = Object.freeze({ badge: "승리", side: "win" });

/**
 * Whether guest `id` is on the side that won a game that is over. `seekers`
 * is the game's word for the 술래's side as its result names the winner
 * ("it", "police"): a 술래 won when that side did, anyone else when it did not.
 */
export const wonBy = (game, id, seekers) => game?.phase === "over" && game.players.includes(id) && itsOf(game).includes(id) === (game.result.winner === seekers);

/**
 * The mark of a guest whose part in `game` is `role`, { badge, side } out
 * of the game's `roles`: null for a guest who does not play. While the
 * result is up a guest who `won` wears 승리 on the gold side, and anyone
 * else the part they ended in, dimmed (`dim`).
 */
export function markIn(roles, game, role, won = false) {
  const mark = game && role ? (roles[role] ?? null) : null;
  if (!mark || game.phase !== "over") return mark;
  return won ? WON : { ...mark, dim: true };
}

/** How much of the band a guest sees, by where they are: one who plays, one on the game's ground who does not, one anywhere else in the room. */
export const SIZES = Object.freeze({ play: "full", near: "watch", far: "chip" });

/** A band as the HUD draws it (hud.js `setGame`): `parts` over a band that says nothing. */
export const band = (size, parts) => ({ size, title: "", detail: "", step: null, hint: null, first: null, brief: null, guide: null, time: null, last: false, tick: null, count: null, dark: null, leave: false, host: null, calls: [], roster: [], ...parts });

/** The seconds a game's clock has left when it turns to the alarm colour and each one is ticked off. */
const LAST = 10;

/** The clock of a count (a 술래's shut eyes, the time to get to the line), as a band has it: the seconds to `until`. */
export const countClock = (until, now) => ({ time: String(secondsTo(until, now)) });

/**
 * The clock of a round that ends at `endsAt`, as a band has it: `time` as
 * minutes and seconds, and in its last ten seconds `last` (the HUD beats
 * it in the alarm colour) and `tick`, the second that is up, which game.js
 * ticks off once.
 */
export function roundClock(endsAt, now) {
  const left = secondsTo(endsAt, now);
  const last = left > 0 && left <= LAST;
  return { time: clock(left), last, tick: last ? String(left) : null };
}

/** What a player who walks into the edge of the game's ground reads as the band's hint. */
const FENCED = "놀이 중에는 공원 밖으로 나갈 수 없어요";

/** A player's band while the edge of the game's ground has just stopped their feet (`fenced`): its hint says why. Any other band as it is. */
export const fencedBand = (model, fenced) => (fenced && model?.leave && !model.dark ? { ...model, hint: FENCED } : model);

/** A place kept on a game's `ground` { minX, maxX, minZ, maxZ }, for the own page of a player the game keeps on it. */
export const keptOn = (ground, pose) => keepIn(ground, pose, 0);

/** Where this guest's own page stands them when the room says it stood them back on the game's ground as it began (`stood` of its `start`), or null. */
export function stoodOn(ground, event, myId, pose) {
  if (event.what !== "start" || !event.stood?.includes(myId)) return null;
  const kept = keptOn(ground, pose);
  return kept === pose ? null : { ...kept, yaw: pose.yaw };
}

/** The roster row of a band: every player with their side, the 술래 first (of a result, whoever won); `mark(id)` is the game's `markOf` for them. `host` is the guest whose game it is: the one who starts it and calls it back. */
export function rosterOf(game, me, names, mark) {
  const rows = game.players.map((id) => ({ id, name: names.get(id) ?? "손님", me: id === me, host: id === game.by, ...(mark(id) ?? { badge: null, side: "wait" }) }));
  // Of a result the winners come first: a 술래 who lost (`dim`) leads nothing.
  const leads = (row) => Boolean(SIDES[row.side].lead) && !row.dim;
  return [...rows.filter(leads), ...rows.filter((row) => !leads(row))];
}

/** The chip of a guest elsewhere in the room: that a game gathers or runs in the park, and how many are in it. */
export const chipBanner = (game, { name }) =>
  band("chip", { title: game.phase === "gathering" ? `공원에서 ${name} 모으는 중 · ${game.players.length}명` : `공원에서 ${name} 중 · ${game.players.length}명` });

/** The band of a guest who stands by a game that runs: its name, `who` (the 술래 and the tally), the clock (`countClock`, `roundClock`) and the roster, and no 나가기. */
export const watchBanner = ({ name }, { who, roster, ...clocked }) => band("watch", { title: `${name} 진행 중`, detail: who, roster, ...clocked });

/**
 * The band of a game that is over: for a guest who played or stands by,
 * who won (`title`), how (`why`) and the roster with the winners marked;
 * for one elsewhere in the room a chip of one line.
 */
export const resultBanner = ({ name }, where, { winner, title, why, roster }) =>
  SIZES[where] === "chip" ? band("chip", { title: `공원의 ${name} · ${title}` }) : band("full", { title, detail: `${name} · ${why}`, roster, result: winner });

/** How near where they would stand to press a game's key a guest who does not play reads why it is not there, in metres. */
const AT_THE_PLACE = 1;

/** When the game a gathering is for begins (server ms), once its host has started it; null while it waits for them. A snapshot lists no `startsAt` till then. */
const startsAt = (game) => game.startsAt ?? null;

/** What the key of a game's place says and what the help box reads there, by how far the gathering has come for this guest; null when they have nothing to press. */
function gatheringKey(view, { name, key = name, native }) {
  const game = view.cart?.game ?? null;
  if (!game) return { label: key, status: `${name} (${native}) 자리예요.`, detail: "열면 친구를 모으고, 연 손님이 시작해요. 둘부터 열 명까지." };
  const count = game.players.length;
  const soon = startsAt(game) !== null;
  if (!game.players.includes(view.me.id)) return { label: "끼기", status: soon ? `${name}가 곧 시작해요 · ${count}명` : `${name}를 모으는 중이에요 · ${count}명`, detail: "지금 끼면 같이 해요." };
  return hostKey(game, view.me.id) ? { label: "시작", status: `${name} · ${count}명이 모였어요.`, detail: "누르면 3초 뒤에 같이 시작해요." } : null;
}

/**
 * The key of the band that is the host's alone, { action, label, ask }, or
 * null for anyone else: 시작 on a gathering with enough in it that is not
 * started yet, 다시 모으기 on a game that runs (`ask`: it wants a second
 * press, as 나가기 does there) and 한 판 더 on a result. `action` is what
 * the page says to the room (shared/game.js `start`, `regather`).
 */
export function hostKey(game, id) {
  if (!game || game.by !== id) return null;
  if (game.phase === "gathering") return game.players.length >= GAME.min && startsAt(game) === null ? { action: "start", label: "시작", ask: false } : null;
  return game.phase === "over" ? { action: "regather", label: "한 판 더", ask: false } : { action: "regather", label: "다시 모으기", ask: true };
}

/**
 * A game's band with what its host has on it: for the host their key
 * (`hostKey`), and for anyone else who reads a result who it is that can
 * gather the same guests again. A chip has neither.
 */
export function hostBand(model, game, id, names) {
  if (!model || model.size === "chip") return model;
  const host = hostKey(game, id);
  if (host) return { ...model, host };
  return game.phase === "over" && game.by ? { ...model, hint: `${named(names, game.by)}이 한 판 더 모을 수 있어요` } : model;
}

/**
 * The kind of the page that is a game's key at its place: it opens a
 * gathering, joins the one that is open, and starts it for its host. `at` is where the prompt floats and `stand(me)` where a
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
    // `guide`: the place is where the game's 놀이 방법 is asked for, before a guest is in it (game.js).
    return key ? [{ at, reach: 0.5, stand: stand(view.me), ...key, guide: kind, off: allowed(kind, view) }] : [];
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

/**
 * A kind of the play table that no key does: the page sends it by itself
 * when its guest's body touches what the kind is about (`touching`), or
 * their eyes have been on it long enough (`aimStep`). It is in the page's
 * list so the room's table and the page's have the same kinds; nothing is
 * offered, and a refusal of it is not read out.
 */
export const toucher = ({ kind, label, icon }) => ({
  kind,
  label,
  icon,
  offer: "touch",
  clips: {},
  available: (view, target) => allowed(kind, view, target, { hands: false }),
  // What happens in a game is told by the game's own events (`newsOf`), never by a `played`.
  line: () => null,
  stage() {},
});

/** Page ms before the same contact is said again when a game's row names none: a touch the room turned down (a pose it had not heard yet) is said again while the bodies still touch. */
const TOUCH_REST_MS = 250;
/** Page ms after the feet come down within which a contact is a landing on the thing. */
export const LANDED_MS = 260;

/**
 * 몸으로 하는 판정: what this guest's body touches right now, as the page
 * says it to the room: { sends: [{ kind, key, restMs, target?, pick? }],
 * inside }. `rows` is a game's `CONTACTS`, a row a kind:
 *
 *   kind     the kind of the play table the contact is (its own conditions, `allowed`, say who touches and when)
 *   metres   (view) how near the guest's middle is to the target's when they touch: the room's rule, as its welcome has it
 *   targets  (view) what there is to touch: guests of the snapshot, or places { x, z }
 *   restMs   page ms before the same contact is said again
 *   lands    the thing can be come down on out of a jump: in the air over it nothing is said, and a contact within
 *            `LANDED_MS` of the feet coming down says so (`pick` 1)
 *   enters   the contact is running into the thing, not standing at it: it is said on the frame the guest comes
 *            within reach and not again until they have stepped out of it. A guest who waits on the thing for it
 *            to matter (a thief on the jail's line before anyone is in it) has to step off and run in again.
 *
 * `view` is the play view (game.js `playView`) with `clock` (page ms),
 * `touched` { [key]: the page ms until which that contact rests },
 * `inside` (what the last frame answered as `inside`: the contacts of
 * `enters` rows the guest was within reach of) and `feet` { airborne,
 * landedMs: page ms since the feet came down }.
 */
export function touching(rows, view) {
  const inside = {};
  if (!afoot(view)) return { sends: [], inside };
  const sends = [];
  for (const row of rows) {
    if (row.lands && view.feet?.airborne) continue;
    const reach = row.metres(view);
    for (const target of row.targets(view)) {
      const key = `${row.kind}:${target.id ?? ""}`;
      if (apart(view.me, target) > reach) continue;
      if (row.enters) inside[key] = true;
      if ((view.touched?.[key] ?? 0) > view.clock || (row.enters && view.inside?.[key])) continue;
      if (allowed(row.kind, view, target.id ? target : null, { hands: false })) continue;
      const landed = Boolean(row.lands) && (view.feet?.landedMs ?? Infinity) <= LANDED_MS;
      sends.push({ kind: row.kind, key, restMs: row.restMs ?? TOUCH_REST_MS, ...(target.id ? { target: target.id } : null), ...(landed ? { pick: 1 } : null) });
    }
  }
  return { sends, inside };
}

/** How far off the middle of where the guest or the camera looks a guest may be and still be looked at, in radians: `hold` for the one already looked at, so a step of theirs does not break it. */
export const AIM_CONE = Object.freeze({ take: 0.4, hold: 0.55 });
const turnOff = (angle) => Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));

/**
 * Whom this guest has their eyes on, out of the guests a game's aim is for
 * (`row.targets(view)`): within `row.metres`, with nothing between
 * (`view.sees`, game.js `inSight`), and the nearest to the middle of where
 * the guest's body (`look.yaw`) or their camera (`look.cameraYaw`) looks,
 * inside `AIM_CONE`. `held` is the id looked at last frame. Null for nobody.
 */
export function eyed(row, view, look, held = null) {
  if (!afoot(view)) return null;
  let best = null;
  let least = Infinity;
  for (const target of row.targets(view)) {
    if (apart(view.me, target) > row.metres || allowed(row.begin, view, target, { hands: false })) continue;
    const bearing = Math.atan2(target.x - view.me.x, target.z - view.me.z);
    const off = Math.min(turnOff(bearing - look.yaw), turnOff(bearing - look.cameraYaw));
    if (off > (target.id === held ? AIM_CONE.hold : AIM_CONE.take) || off >= least) continue;
    if (!(view.sees?.(target) ?? true)) continue;
    least = off;
    best = target;
  }
  return best;
}

/**
 * 바라보고 부르기: one frame of a held aim. `row` is a row of a game's `AIMS`:
 *
 *   kind     the kind of the play table the aim ends in (찾았다)
 *   begin    the kind that tells the room whom the guest looks at, from now
 *   drop     the kind that tells it they look at nobody
 *   metres   how far off a guest can be looked at
 *   ms       (view) how long the eyes stay on them: the room's rule
 *   targets  (view) the guests it is for
 *
 * `aim` is what the last frame answered ({ id, since, called }, or null)
 * and `clock` page ms. Answers { aim, sends: [{ kind, target? }], fill }:
 * the aim now, what the page says to the room about it, and 0..1 how far
 * the ring round the guest looked at has filled. Looking at someone else
 * starts over; looking away, or the guest getting behind something, drops
 * it; held for `ms` it calls them out, once.
 */
export function aimStep(row, aim, view, look, clock) {
  const target = eyed(row, view, look, aim?.id ?? null);
  if (!target) return { aim: null, sends: aim && !aim.called ? [{ kind: row.drop }] : [], fill: 0 };
  if (target.id !== aim?.id) return { aim: { id: target.id, since: clock, called: false }, sends: [{ kind: row.begin, target: target.id }], fill: 0 };
  const fill = Math.min(1, (clock - aim.since) / row.ms(view));
  if (fill < 1 || aim.called) return { aim, sends: [], fill };
  return { aim: { ...aim, called: true }, sends: [{ kind: row.kind, target: target.id }], fill };
}

/**
 * 외침 (shared/game.js `CALLS`), as a guest reads and hears each: `label`
 * is the word on its button, `shout` what goes up over the head of the
 * guest who shouts it, `icon` a key of src/icons.js and `sound` a stinger
 * of audio/stingers.js. A game may have a word of its own for one (its
 * `CALLING.words`: a hider's 여기야!).
 */
export const CALL_WORDS = Object.freeze({
  taunt: { label: "메롱", shout: "메롱!", icon: "taunt", sound: "taunt" },
  help: { label: "살려 줘", shout: "살려 줘!", icon: "help", sound: "help" },
  spot: { label: "저기 있어", shout: "저기 있어!", icon: "spot", sound: "spot" },
  cheer: { label: "응원", shout: "와아!", icon: "clap", sound: "cheer" },
});

/** A shout's words in a game: the game's own over the table's. */
const callWords = (what, calling) => ({ ...CALL_WORDS[what], ...calling?.words?.[what] });

/**
 * The shouts guest `id` has right now, as buttons: [{ what, label, icon }],
 * one or two, by their part in the game (not a menu: a caught guest's are
 * not a runner's). `rules` are the game's rules (shared: `sideOf`, `calls`,
 * `callsIn`), `where` where the guest is (play/playground.js `whereOf`) and
 * `calling` the game's `CALLING`. A guest who stands by a game that runs
 * has 응원; a 술래 has none, and nobody has any while the 술래 count.
 */
export function shoutsOf(rules, game, id, where, calling = null) {
  if (!game || !rules || !running(game)) return [];
  const button = (what) => ({ what, label: callWords(what, calling).label, icon: callWords(what, calling).icon });
  if (where === "near") return [button("cheer")];
  if (where !== "play" || !rules.callsIn.includes(game.phase)) return [];
  const side = rules.sideOf(game, id);
  return rules.calls.filter((what) => CALLS[what].who === side).map(button);
}

/** What the band of a guest who stands by a game says they can do about it. */
const CHEER_HINT = "응원으로 힘을 보태요";

/**
 * A band with the shouts of the guest who reads it (`shoutsOf`), as
 * `calls`. A chip has none. A guest who stands by is not left with nothing
 * to do: their band says the one thing they have.
 */
export function shoutBand(model, shouts) {
  if (!model || model.size === "chip" || !shouts.length) return model;
  const cheers = model.size === "watch" && shouts.some((one) => one.what === "cheer");
  return { ...model, calls: shouts, ...(cheers && !model.hint ? { hint: CHEER_HINT } : null) };
}

/**
 * What a guest reads and sees of a shout (a `call` event of the room), the
 * same in every game: { line, toast, shout, moment, stage } (`news`), or
 * null for a guest elsewhere in the room. The word goes up over the head of
 * the guest who shouts and is read out, never toasted. What the world does
 * about it depends on who reads it (`rules.sideOf` of `how.myId`):
 *
 *   taunt  the guest waves; the 술래 get a mark over where it came from for as long as it shows, through cover
 *   help   the box beats; the caught guest's free friends get a mark over it
 *   spot   the caught guest's side (the free, and the others in the box) get an arrow over the 술래 it names
 *   cheer  the guest claps, and is heard from where they stand
 *
 * `calling` is the game's `CALLING`: { box: { x, z } the middle of the box
 * its caught wait in, mark: the name of that box's mark on the ground,
 * words? }.
 */
export function callNews(event, how, rules, calling) {
  const { myId, names, game = null, where = null } = how;
  const playing = Boolean(game?.players.includes(myId));
  if (!playing && where !== "near") return null;
  const words = callWords(event.call, calling);
  const mine = rules?.sideOf(game, myId) ?? null;
  const seconds = Math.max(0.5, (event.until - event.t) / 1000);
  const sound = { fx: "sound", name: words.sound, at: event.at, by: event.id };
  const stages = {
    taunt: () => [{ fx: "wave", ids: [event.id] }, ...(mine === "it" ? [{ fx: "mark", at: event.at, side: "alert", seconds, ring: true }] : [])],
    help: () => [{ fx: "flash", mark: calling.mark, side: "alert" }, ...(mine === "run" ? [{ fx: "mark", at: calling.box, side: "alert", seconds, ring: true }] : [])],
    spot: () => (event.mark && (mine === "run" || mine === "out") ? [{ fx: "mark", id: event.mark, at: event.markAt, side: "it", seconds }] : []),
    cheer: () => [{ fx: "clap", ids: [event.id] }],
  };
  const who = names.get(event.id) ?? "손님";
  return news({ line: event.id === myId ? null : `${who}: ${words.shout}`, toast: false, shout: { id: event.id, text: words.shout } }, null, [sound, ...(stages[event.call]?.() ?? [])]);
}

/** The seconds of the beat before a game begins that its players read big over the middle of the screen. */
const COUNT_FROM = 3;
/** The seconds before a gathering nobody starts is called off from which its band says so. */
const FOLDS_FROM = 10;

/** What a player reads as the one thing that starts the gathering: the host what to press or wait for, anyone else whose it is to start. */
const startedBy = (game, id, roster) => {
  if (game.by !== id) return `${roster.find((row) => row.host)?.name ?? "손님"} 님이 시작하면 벌어져요`;
  return game.players.length >= GAME.min ? "친구가 모이면 시작을 누르세요" : "한 명 더 끼면 시작할 수 있어요";
};

/**
 * The banner while the game gathers. It counts down to no start: a guest in
 * it (`id` plays) reads who starts it, and one who stands near how to join.
 * Once the host has started it, it says so and `count` is each second of
 * the beat, for a player. Only the last seconds before a gathering nobody
 * starts is called off are counted, small, as its `hint`.
 */
export const gatheringBanner = (game, id, { now, roster }, words) => {
  const mine = game.players.includes(id);
  const begins = startsAt(game);
  const beat = begins === null ? null : secondsTo(begins, now);
  const count = mine && beat !== null && beat >= 1 && beat <= COUNT_FROM ? String(beat) : null;
  const folds = begins === null ? secondsTo(game.until, now) : null;
  const join = `${words.place}에서 끼면 같이 해요`;
  return band(mine ? "full" : "watch", {
    count,
    tick: count,
    title: `${words.name} · ${game.players.length}명`,
    detail: begins !== null ? (mine ? "곧 시작해요" : `곧 시작해요 · 지금 ${join}`) : mine ? "친구를 모으는 중" : join,
    step: mine && begins === null ? startedBy(game, id, roster) : null,
    hint: folds !== null && folds <= FOLDS_FROM ? `아무도 없으면 접혀요 · ${folds}초` : null,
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
 * up, `big` sets it a size larger (a start), `result` makes it the card
 * of a result (larger again, and up long enough to be read), and `sound`
 * is the stinger of audio/stingers.js the reader hears with it, or null
 * when the world makes the sound (a stage).
 */
export const TONES = Object.freeze({
  start: { side: "wait", seconds: 2.2, big: true, sound: "whistle" },
  go: { side: "it", seconds: 1.6, sound: "whistle" },
  alarm: { side: "alert", seconds: 1.6, sound: "alarm" },
  got: { side: "it", seconds: 1.6, sound: null },
  caught: { side: "out", seconds: 1.8, sound: null },
  freed: { side: "run", seconds: 1.8, sound: "fanfare" },
  win: { side: "win", seconds: 3.2, result: true, sound: "win" },
  lose: { side: "out", seconds: 3.2, result: true, sound: "lose" },
  again: { side: "wait", seconds: 2.2, sound: "whistle" },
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
 *   { fx: "cheer", ids }         each guest jumps for joy where they stand, and gold stars fly from them
 *   { fx: "flash", mark, side }  the game's mark on the ground of that name (`marksIn`) flashes in the colour of `side`
 *   { fx: "hit", ids, side, big }
 *                                bodies met (a tag, a hand on a back, a body on the jail's line): the guests of `ids` stop
 *                                dead for a few frames, stars fly from between them and the camera of one who is in it
 *                                is knocked; `big` is the one that ends a game
 *   { fx: "slam", id, at, thing }
 *                                guest `id` came down on `at` { x, z } out of the air: a stomp with twice the ring and the
 *                                stars, the thing squashed flat and the body stopped dead where it landed
 *   { fx: "puff", at }           dust at `at` { x, z }: a touch that missed by a little
 *   { fx: "streak", ids, seconds }
 *                                each guest leaves a streak behind them for `seconds`: a dash
 *   { fx: "wave", ids }          each guest waves; { fx: "clap", ids } each guest claps
 *   { fx: "mark", at, id, side, seconds, ring }
 *                                a pointer hangs over `at` { x, z }, or over guest `id` wherever they go, for
 *                                `seconds`, drawn through whatever stands in the way; `ring` beats a ring
 *                                on the ground under it
 *   { fx: "sound", name, at, by } the stinger `name` (audio/stingers.js) from `at` { x, z }, the listener's own when it is `by` them
 *
 * Any of them may say `wait`, the seconds it holds off: what follows a
 * catch (the winners' cheer, the caught let out of the box) waits for the
 * catch to land. An effect on a guest the reader is not to see
 * (`hidesFrom`) is not played for that guest.
 */
export const EFFECTS = Object.freeze(["whisk", "stomp", "hop", "burst", "bang", "pulse", "cheer", "flash", "hit", "slam", "puff", "streak", "wave", "clap", "mark", "sound"]);

/** Seconds the end of a game waits for what ended it (a stamp on the can, a body on its way to the box) before its own stage. */
const AFTER_THE_LAST = 1.05;

/**
 * The stage of a result, the same in every game: whoever won jumps for
 * joy, and whoever was in the box when it ended (`event.out`) hops out of
 * it, the box bursting open in the colour of the side that is free again.
 * `winners` are the ids of the side that won and `box` { x, z } the middle
 * of the game's box.
 */
export const resultStage = (event, winners, box) => [
  { fx: "cheer", ids: winners, wait: AFTER_THE_LAST },
  ...(event.out?.length ? [{ fx: "burst", at: box, side: "run", wait: AFTER_THE_LAST }, { fx: "hop", ids: event.out.filter((id) => !winners.includes(id)), wait: AFTER_THE_LAST }] : []),
];

/** The players of a game that is over who won it, by its `over` event: the 술래 when `seekers` (the game's word for their side) won, everyone else when it did not. */
export function winnersOf(event, seekers) {
  const its = event.its ?? (event.it ? [event.it] : []);
  return event.players.filter((id) => its.includes(id) === (event.winner === seekers));
}

/** The stage of a game called back to its gathering: whoever it had in its box (`event.out`) hops out of it as it bursts open. `box` { x, z } is the middle of the game's box. */
export const regatherStage = (event, box) => (event.out.length ? [{ fx: "burst", at: box, side: "run" }, { fx: "hop", ids: event.out }] : []);

/**
 * The moments of a session's own events, the same in every game: the first
 * rows of a game's table of moments (`momentOf`). A game called back to
 * its gathering is a card for those in it; a guest who stands by reads the
 * band of the gathering instead.
 */
export const SESSION_MOMENTS = Object.freeze({
  regather: {
    doer: ({ event }) => (event.again ? ["again", "한 판 더!", "같은 친구들과 다시 모아요"] : ["again", "다시 모아요", "판을 접었어요 · 못 낀 친구를 기다려요"]),
    player: ({ event, who }) => (event.again ? ["again", "한 판 더!", `${who} 님이 다시 모아요`] : ["again", "다시 모아요", `${who} 님이 판을 접었어요 · 못 낀 친구를 기다려요`]),
  },
});

/** How bright a mark on the ground is: `soft` (it is there), `lit` (it matters now), `bright` (look here). */
export const GLOWS = Object.freeze({ soft: 0.34, lit: 0.72, bright: 1 });

/**
 * A game's marks on the ground at this moment, as vfx/gamemarks.js draws
 * them over the chalk: each { id, shape, …, side, glow, pulse }. `places`
 * is the game's chalk, a row a mark:
 *
 *   { id, shape: "ring", at: { x, z }, radius }
 *   { id, shape: "box", box: { minX, maxX, minZ, maxZ } }
 *   { id, shape: "line", from: { x, z }, to: { x, z } }
 *
 * and `lit` how each is lit in each phase of the game while it runs: a row
 * a phase, a function of the game that answers { [id]: [side, glow, pulse] }
 * (`side` a row of `SIDES`, `glow` one of `GLOWS`, `pulse` whether it
 * breathes). Every game's chalk gathers alike, soft white and breathing,
 * and is gold while the result is up. Nothing with no game on.
 */
export function marksIn(game, places, lit) {
  if (!game) return [];
  const all = (side, glow, pulse) => places.map((place) => ({ ...place, side, glow, pulse }));
  if (game.phase === "gathering") return all("wait", "lit", true);
  if (game.phase === "over") return all("win", "lit", false);
  const now = lit[game.phase]?.(game) ?? {};
  return places.map((place) => {
    const [side, glow = "lit", pulse = false] = now[place.id] ?? ["wait", "soft"];
    return { ...place, side, glow, pulse };
  });
}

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
 * What a guest reads of the session's own events (`gather`, `join`,
 * `leave`, `starting`, `regather`, and `off` before the game began), as a
 * game's `newsOf` answers it. Undefined for any other event: that one is the game's to tell.
 */
export function gatheringNews(event, { myId, names, game = null, touch = false }, { name, join }) {
  const who = event.id ? named(names, event.id) : null;
  const mine = event.id === myId;
  const { playing, told, among } = tellers(event, { myId, game });
  switch (event.what) {
    case "gather":
      return told(mine ? `${name}를 열었어요. 친구가 모이면 시작을 누르세요.` : `${who}이 공원에서 ${name}를 열었어요. ${touch ? join.touch : join.key}`);
    case "join":
      return mine ? told(`${name}에 꼈어요 · ${event.count}명`) : among(`${who}이 ${name}에 꼈어요 · ${event.count}명`);
    case "leave":
      return mine ? told(`${name}에서 빠졌어요.`) : among(event.stopped ? `${who}이 빠져서 시작을 멈췄어요. 한 명 더 끼면 시작할 수 있어요.` : `${who}이 ${name}에서 빠졌어요.`);
    case "starting":
      // The host reads it on the band they pressed; the others are told who pressed it.
      return mine ? { ...told("곧 시작해요!"), toast: false } : among(`${who}이 시작을 눌렀어요. 곧 시작해요!`);
    case "regather":
      if (!playing) return told(`${who}이 공원에서 ${name}를 다시 모아요. ${touch ? join.touch : join.key}`);
      if (event.again) return told(mine ? "한 판 더! 같은 친구들과 다시 모아요." : `${who}이 한 판 더 모아요.`);
      return told(mine ? "판을 접고 다시 모아요. 못 낀 친구를 기다려요." : `${who}이 판을 접고 다시 모아요.`);
    case "off":
      if (event.begun) return undefined;
      if (!playing) return null;
      return told(event.players.length < GAME.min ? `친구가 모이지 않아 ${name}를 접었어요.` : `오래 시작하지 않아 ${name}를 접었어요.`);
    default:
      return undefined;
  }
}
