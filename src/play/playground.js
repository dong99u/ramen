// 놀이터 놀이 on the page: what game.js asks of the game that is on, answered
// by that game's own file (play/kankeri.js, play/daruma.js, play/keidoro.js).
// game.js knows no game by name; a new game is one more row of `pages`. What
// the games' files do alike is play/session.js.
import { KANKERI } from "../../shared/kankeri.js";
import * as daruma from "./daruma.js";
import * as kankeri from "./kankeri.js";
import * as keidoro from "./keidoro.js";
import { fencedBand, hostBand } from "./session.js";

const pages = {
  kankeri: { ...kankeri, postOf: () => KANKERI.post },
  daruma,
  keidoro,
};
const of = (game) => (game ? (pages[game.kind] ?? null) : null);

/**
 * The band over the scene, { size, title, detail, step, hint, time, last, tick, dark, leave, host, roster, result }
 * (play/session.js `band`), or null. `how.where` is where the guest is (`whereOf`), and `how.fenced` whether
 * the edge of the game's ground has just stopped their feet: the hint of a player's band then says why. `host` is
 * the key of the guest whose game it is (play/session.js `hostKey`), the same in every game.
 */
export const banner = (game, id, how) => fencedBand(hostBand(of(game)?.banner(game, id, how) ?? null, game, id, how.names), how.fenced);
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
 * null. `how.where` is where the guest is (`whereOf`): a moment is for one who plays or stands by.
 */
export const newsOf = (event, how) => pages[event.game]?.newsOf(event, how) ?? null;
