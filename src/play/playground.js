// 놀이터 놀이 on the page: what game.js asks of the game that is on, answered
// by that game's own file (play/kankeri.js, play/daruma.js, play/keidoro.js, play/beigoma.js).
// game.js knows no game by name; a new game is one more row of `pages`. What
// the games' files do alike is play/session.js.
import { running } from "../../shared/game.js";
import { daruma as darumaRules } from "../../shared/daruma.js";
import { KANKERI, kankeri as kankeriRules } from "../../shared/kankeri.js";
import { keidoro as keidoroRules } from "../../shared/keidoro.js";
import { beigoma as beigomaRules } from "../../shared/beigoma.js";
import * as beigoma from "./beigoma.js";
import * as daruma from "./daruma.js";
import * as kankeri from "./kankeri.js";
import * as keidoro from "./keidoro.js";
import { controlsOf, firstOf, teachBand } from "./guide.js";
import { aimStep, callNews, fencedBand, hostBand, shoutBand, shoutsOf, touching } from "./session.js";

const pages = {
  kankeri: { ...kankeri, postOf: () => KANKERI.post },
  daruma,
  keidoro,
  beigoma,
};
/** The rules of each game as the room has them (shared/): whose side a guest is on, and which shouts the game has. */
const rules = { kankeri: kankeriRules, daruma: darumaRules, keidoro: keidoroRules, beigoma: beigomaRules };
const of = (game) => (game ? (pages[game.kind] ?? null) : null);

/**
 * The band over the scene, { size, title, detail, step, hint, time, last, tick, dark, leave, host, roster, result }
 * (play/session.js `band`), or null. `how.where` is where the guest is (`whereOf`), and `how.fenced` whether
 * the edge of the game's ground has just stopped their feet: the hint of a player's band then says why. `host` is
 * the key of the guest whose game it is (play/session.js `hostKey`), the same in every game, and `calls` the
 * shouts the guest has right now (`shoutsOf`).
 */
export function banner(game, id, how) {
  const shouts = shoutsFor(game, id, how.where);
  const model = shoutBand(fencedBand(hostBand(of(game)?.banner(game, id, how) ?? null, game, id, how.names), how.fenced), shouts);
  return model ? teachBand(model, game.kind, firstFor(game, id, how, shouts)) : model;
}

/**
 * The line guest `id` reads of a situation they are in for the first time (play/guide.js `firstOf`), or null:
 * for a player of a game that runs whose page says what they have read (`how.learnt`). The situations are the
 * edge of the park (`how.fenced`), the game's own (`situationOf`: called out, just let out), being freed
 * (`how.freed`), being caught, having a shout to shout, and having the dash (`how.dash`).
 */
function firstFor(game, id, how, shouts) {
  if (!how.learnt || how.where !== "play" || !running(game)) return null;
  const side = rules[game.kind]?.sideOf(game, id) ?? null;
  const now = [how.fenced && "fenced", of(game).situationOf?.(game, id, how.now) ?? null, how.freed && "freed", side === "out" && "caught", side === "run" && shouts.length > 0 && "call", how.dash && "dash"].filter(Boolean);
  return firstOf(of(game).guideOf(how.rules ?? null), game.kind, now, how.learnt);
}

/**
 * 놀이 방법: the card of game `kind` as the HUD draws it (hud.js `showGuide`), { kind, name, native, intro, steps,
 * win, controls }, with the numbers of the room (`rules`) and the controls of the device in hand (`touch`). Null
 * for a kind that is no game.
 */
export function guideCard(kind, { rules = null, touch = false } = {}) {
  const page = pages[kind];
  if (!page) return null;
  const { intro, steps, win } = page.guideOf(rules);
  return { kind, name: page.WORDS.name, native: page.WORDS.native, intro, steps, win: Object.values(win), controls: controlsOf(touch, rules) };
}
/** The shouts guest `id`, who is `where`, has in the game right now: [{ what, label, icon }] (play/session.js `shoutsOf`). */
export const shoutsFor = (game, id, where) => shoutsOf(game ? (rules[game.kind] ?? null) : null, game, id, where, of(game)?.CALLING ?? null);
/** Where guest `id` is to the game: "play" (in it), "near" (`onGround`: on the game's ground, and not in it), "far" (anywhere else in the room). */
export const whereOf = (game, id, onGround) => (game?.players.includes(id) ? "play" : onGround ? "near" : "far");
/**
 * The mark guest `id` wears while the game is on at `now` (server ms), { badge, side }, or null: `badge` is the word on
 * the name tag, `side` a row of play/session.js `SIDES` that colours the tag and the ring under their feet. While
 * the result is up the winners wear 승리 and the others their last part with `dim`.
 */
export const markOf = (game, id, now) => of(game)?.markOf(game, id, now) ?? null;
/**
 * Whether the game keeps guest `id`'s feet: "post" (bound where the game stands them), "pen" (put in its box and
 * kept in it), "ground" (kept on the game's ground, and put nowhere), or null.
 */
export const heldBy = (game, id) => of(game)?.heldBy(game, id) ?? null;
/**
 * The game's marks on the ground right now, each { id, shape, …, side, glow, pulse } (play/session.js `marksIn`),
 * for every guest who can see the park: its chalk lit up while it gathers, runs and ends. None with no game on.
 */
export const marksOf = (game, now) => of(game)?.marksOf(game, now) ?? [];
/** Whether `viewer` is not to read where guest `id` is unless they see them. */
export const hidesFrom = (game, viewer, id) => of(game)?.hidesFrom(game, viewer, id) ?? false;
/**
 * 몸으로 하는 판정: what this guest's body touches right now in the game that runs, as the page says it to the room
 * by itself, { sends: [{ kind, key, restMs, target?, pick? }], inside } (play/session.js `touching`, over the game's
 * `CONTACTS`): `inside` is handed back as `view.inside` the next frame.
 */
export const contactsOf = (game, view) => touching((running(game) && of(game)?.CONTACTS) || [], view);
/**
 * 바라보고 부르기: one frame of each aim the game that runs has (play/session.js `aimStep`, over the game's `AIMS`).
 * `aims` is what the last frame answered; answers the same, [{ aim, sends, fill }], a row an aim of the game.
 */
export const aimsOf = (game, aims, view, look, clock) => (running(game) ? (of(game)?.AIMS ?? []).map((row, n) => aimStep(row, aims[n]?.aim ?? null, view, look, clock)) : []);
/** The guest someone has their eyes on as the room tells it, { id, fill } with `fill` 0..1, or null: the ring round them on every page but the looker's own. */
export const aimOf = (game, now, rules) => of(game)?.aimOf?.(game, now, rules) ?? null;
/** Where the game stands a guest it holds at its post, { x, z, yaw }; null when that is wherever the room has them. */
export const postOf = (game) => of(game)?.postOf?.(game) ?? null;
/** A place kept inside the game's box or on its ground, for the own page of guest `id` whom the game keeps there. */
export const inPen = (game, pose, id) => of(game)?.inPen(pose, game, id) ?? pose;
/** Which way the game turns guest `id`'s body, { yaw, watch }, or null when it does not. */
export const turnOf = (game, id) => of(game)?.turnOf?.(game, id) ?? null;
/** What is being chanted over a guest's head right now, { id, n, text, seconds }, or null. */
export const chantOf = (game, now) => of(game)?.chantOf?.(game, now) ?? null;
/** Where this guest's own page stands them because the room put them there with `event`, or null. */
export const placedBy = (event, myId, pose) => pages[event.game]?.placedBy?.(event, myId, pose) ?? null;
/**
 * What a guest reads and sees of a `game` event, { line, toast, shout, moment, stage } (play/session.js `news`), or
 * null. `how.where` is where the guest is (`whereOf`): a moment is for one who plays or stands by. A shout
 * (`call`) is told the same in every game (play/session.js `callNews`).
 */
export const newsOf = (event, how) => (event.what === "call" ? callNews(event, how, rules[event.game] ?? null, pages[event.game]?.CALLING ?? null) : (pages[event.game]?.newsOf(event, how) ?? null));
