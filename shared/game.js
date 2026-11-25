/**
 * 놀이터 놀이: a game the guests of a room play together out in the world,
 * on the park's field. This is the part every such game shares: one session
 * in the room at a time (`room.game`, null between games), its gathering, its
 * roster, who is 술래, leaving, calling off and the result. The rules of a
 * game are its own file (shared/kankeri.js, shared/daruma.js) and come in as a `games` table
 * ({ [kind]: rules }, see `advance`), so nothing here knows a game by name.
 *
 * A session is { kind, phase, players, by, it, until, result } and whatever
 * its game keeps beside those. It moves through phases, never flags:
 *
 *   gathering   one guest opened it and the others join; `until` is when the
 *               gathering ends. With fewer than `GAME.min` then, it is called off.
 *   …           the game's own phases, begun by its `begin` with a 술래 picked
 *   over        it ended with a `result`; `until` is when the session goes
 *
 * Calling off ends it at once with no result. Everything here changes the
 * room and answers the news of it, a list of { kind: "game", game, what,
 * id?, … } that the room emits as events (shared/room-core.js), so a play
 * kind's `apply` can answer the same list. No clock but `room.now`.
 *
 * A game's rules: {
 *   begin(room, game)        the gathering is over and `game.it` is picked: its first phase, and the news
 *   tick(room, game)         once a reduce while it runs: what time moved, as news
 *   left(room, game, id)     a player who is not the 술래 left; they are off the roster already: the news
 *   hold(game, guest, spot)  where the game lets that guest stand who asked for `spot` { x, z }: `spot`, or
 *                            where it keeps them
 *   moved(room, game, thing, guest)
 *                            a guest's page moved loose thing `thing`, and the room took its word: the news
 *   did(room, game, play, guest)
 *                            a guest did `play` of the play table (a jump) while the game runs: the news
 * }
 *
 * What the games do alike is here too: putting a guest somewhere (`put`),
 * keeping one inside a chalk box (`keepIn`), and the key that opens, joins
 * and starts a gathering (`opening`).
 */
export const GAME = Object.freeze({
  /** How long others may join after one guest opens a game: the room's `gatherMs`, or this. */
  gatherMs: 20000,
  /** How long the result stays before the session goes: the room's `gameOverMs`, or this. */
  overMs: 8000,
  /** The fewest and the most who play. */
  min: 2,
  max: 10,
});

const touch = (room) => {
  room.rev += 1;
};

/** One piece of news of the room's session, about guest `id` or nobody. */
export const news = (room, what, id = null, detail = null) => ({ kind: "game", id, game: room.game.kind, what, ...detail });

/** Whether a session is past its gathering and not over yet. Reads the room's session, and a snapshot's. */
export const running = (game) => Boolean(game) && game.phase !== "gathering" && game.phase !== "over";

/** Whether guest `id` is in a game that is running: nobody asks them for a 하이파이브 meanwhile. */
export const playing = (game, id) => running(game) && game.players.includes(id);

/** A guest opens a game of `kind` and is its first player. */
export function gather(room, guest, kind) {
  const until = room.now + (room.rules.gatherMs ?? GAME.gatherMs);
  room.game = { kind, phase: "gathering", players: [guest.id], by: guest.id, it: null, until, result: null };
  touch(room);
  return [news(room, "gather", guest.id, { until })];
}

/** A guest joins the gathering. */
export function join(room, guest) {
  room.game.players.push(guest.id);
  touch(room);
  return [news(room, "join", guest.id, { count: room.game.players.length })];
}

/** The session ends here with no result. `why`: "few" (not enough players) or "it" (the 술래 left). */
export function callOff(room, why) {
  const told = [news(room, "off", null, { why, players: [...room.game.players], begun: room.game.phase !== "gathering" })];
  room.game = null;
  touch(room);
  return told;
}

/** The game is over with `result` { winner, why }, and stays to be read for a while. */
export function finish(room, result) {
  const game = room.game;
  Object.assign(game, { phase: "over", result, until: room.now + (room.rules.gameOverMs ?? GAME.overMs) });
  touch(room);
  return [news(room, "over", game.it, { ...result, it: game.it, players: [...game.players] })];
}

/**
 * The gathering is over, by its time or by the guest who opened it: the room
 * picks the 술래 out of the players, by its own count so every run of the
 * reducer picks the same one, and the game begins. Too few, and it is called off.
 */
export function begin(room, games) {
  const game = room.game;
  if (game.players.length < GAME.min) return callOff(room, "few");
  game.it = game.players[(Math.floor(room.now) + room.rev) % game.players.length];
  touch(room);
  return games[game.kind].begin(room, game);
}

/**
 * A guest is out of the game: they said so (the room's `game` input), left
 * the room or sat down at the cart. Out of a gathering they are just off the
 * roster, and the last one out ends it. Once it runs, the 술래 leaving calls
 * it off, and so does the last of the others; anyone else leaving is the
 * game's to judge (`left`). The leaving is told first whatever it does to the
 * game: a call-off lists who is still in it, so that alone would tell the
 * guest who left nothing.
 */
export function leave(room, id, games) {
  const game = room.game;
  if (!game?.players.includes(id)) return [];
  game.players = game.players.filter((player) => player !== id);
  touch(room);
  if (game.phase === "over") return [];
  const told = [news(room, "leave", id, { count: game.players.length })];
  if (game.phase === "gathering") {
    if (game.players.length === 0) return [...told, ...callOff(room, "few")];
    if (game.by === id) game.by = game.players[0];
    return told;
  }
  if (game.it === id) return [...told, ...callOff(room, "it")];
  if (game.players.length < GAME.min) return [...told, ...callOff(room, "few")];
  return [...told, ...games[game.kind].left(room, game, id)];
}

/** Once a reduce: the gathering ends at its time, the result goes at its, and a running game is its own to move. */
export function advance(room, games) {
  const game = room.game;
  if (!game) return [];
  if (game.phase === "gathering") return room.now >= game.until ? begin(room, games) : [];
  if (game.phase === "over") {
    if (room.now < game.until) return [];
    room.game = null;
    touch(room);
    return [];
  }
  return games[game.kind].tick(room, game);
}

/** The room puts a guest at `spot` { x, z, yaw }, standing still on the ground: a 술래 at their post, a caught guest in the box. */
export const put = (room, guest, spot) =>
  Object.assign(guest, { x: spot.x, z: spot.z, yaw: spot.yaw, moving: false, running: false, floor: 0, posedAt: room.now });

/** Where a guest who asked for `spot` stands when a game keeps them inside `box` { minX, maxX, minZ, maxZ }: `spot` itself when it is inside. */
export function keepIn(box, spot, margin = 0.15) {
  const inside = (value, low, high) => Math.min(high, Math.max(low, value));
  const kept = { x: inside(spot.x, box.minX + margin, box.maxX - margin), z: inside(spot.z, box.minZ + margin, box.maxZ - margin) };
  return kept.x === spot.x && kept.z === spot.z ? spot : kept;
}

/**
 * The row of the play table that opens a game of `kind` at `place` (within
 * `metres` of it): with no game on, it opens the gathering; during the
 * gathering it joins it; and the guest who opened it starts it early with
 * the same key once someone has joined. While a game of another kind is on,
 * gathering or running, it does nothing: the room has one game at a time.
 */
export const opening = (kind, rules, { place, metres }) => ({
  who: "standing",
  phase: ["street"],
  target: { place: () => place, metres },
  cooldownMs: 500,
  needs({ actor, cart }) {
    const game = cart.game;
    if (!game) return null;
    if (game.kind !== kind) return "otherGame";
    if (game.phase !== "gathering") return "running";
    if (!game.players.includes(actor.id)) return game.players.length >= GAME.max ? "crowded" : null;
    if (game.by !== actor.id) return "joined";
    return game.players.length >= GAME.min ? null : "alone";
  },
  apply(room, actor) {
    if (!room.game) return gather(room, actor, kind);
    if (!room.game.players.includes(actor.id)) return join(room, actor);
    return begin(room, { [kind]: rules });
  },
});

/** The session as a snapshot lists it: a copy, with nothing a page may not know. */
export const seen = (game) =>
  Object.fromEntries(
    Object.entries(game)
      .filter(([, value]) => value !== null)
      .map(([name, value]) => [name, Array.isArray(value) ? [...value] : value && typeof value === "object" ? { ...value } : value]),
  );
