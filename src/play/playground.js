// 놀이터 놀이 on the page: what game.js asks of the game that is on, answered
// by that game's own file (play/kankeri.js, play/daruma.js, play/keidoro.js).
// game.js knows no game by name; a new game is one more row of `pages`. What
// the games' files do alike is play/session.js.
import { KANKERI } from "../../shared/kankeri.js";
import * as daruma from "./daruma.js";
import * as kankeri from "./kankeri.js";
import * as keidoro from "./keidoro.js";

const pages = {
  kankeri: { ...kankeri, postOf: () => KANKERI.post },
  daruma,
  keidoro,
};
const of = (game) => (game ? (pages[game.kind] ?? null) : null);

/** The banner over the scene, { title, detail, time, dark, leave, result }, or null. */
export const banner = (game, id, how) => of(game)?.banner(game, id, how) ?? null;
/** The mark on guest `id`'s name tag while the game is on at `now` (server ms), or null. */
export const gameBadge = (game, id, now) => of(game)?.gameBadge(game, id, now) ?? null;
/**
 * Whether the game keeps guest `id`'s feet: "post" (bound where the game stands them), "pen" (put in its box and
 * kept in it), "ground" (kept on the game's ground, and put nowhere), or null.
 */
export const heldBy = (game, id) => of(game)?.heldBy(game, id) ?? null;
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
/** What a guest reads and sees of a `game` event, { line, toast, shout }, or null. */
export const newsOf = (event, how) => pages[event.game]?.newsOf(event, how) ?? null;
