// 놀이터 놀이 on the page: what game.js asks of the game that is on, answered
// by that game's own file (play/kankeri.js, play/daruma.js). game.js knows no
// game by name; a new game is one more row of `pages`.
import { KANKERI } from "../../shared/kankeri.js";
import * as daruma from "./daruma.js";
import * as kankeri from "./kankeri.js";

const pages = {
  kankeri: { ...kankeri, postOf: () => KANKERI.post },
  daruma,
};
const of = (game) => (game ? (pages[game.kind] ?? null) : null);

/** The banner over the scene, { title, detail, time, dark, leave, result }, or null. */
export const banner = (game, id, how) => of(game)?.banner(game, id, how) ?? null;
/** The mark on guest `id`'s name tag while the game is on, or null. */
export const gameBadge = (game, id) => of(game)?.gameBadge(game, id) ?? null;
/** Whether the game keeps guest `id`'s feet: "post" (bound where the game stands them), "pen" (kept in its box), or null. */
export const heldBy = (game, id) => of(game)?.heldBy(game, id) ?? null;
/** Whether `viewer` is not to read where guest `id` is unless they see them. */
export const hidesFrom = (game, viewer, id) => of(game)?.hidesFrom(game, viewer, id) ?? false;
/** Where the game stands a guest it holds at its post, { x, z, yaw }. */
export const postOf = (game) => of(game)?.postOf(game) ?? null;
/** A place kept inside the game's box, for a caught guest's own page. */
export const inPen = (game, pose) => of(game)?.inPen(pose) ?? pose;
/** Which way the game turns guest `id`'s body, { yaw, watch }, or null when it does not. */
export const turnOf = (game, id) => of(game)?.turnOf?.(game, id) ?? null;
/** What is being chanted over a guest's head right now, { id, n, text, seconds }, or null. */
export const chantOf = (game, now) => of(game)?.chantOf?.(game, now) ?? null;
/** Where this guest's own page stands them because the room put them there with `event`, or null. */
export const placedBy = (event, myId, pose) => pages[event.game]?.placedBy?.(event, myId, pose) ?? null;
/** What a guest reads and sees of a `game` event, { line, toast, shout }, or null. */
export const newsOf = (event, how) => pages[event.game]?.newsOf(event, how) ?? null;
