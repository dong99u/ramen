/**
 * 놀이터 놀이: a game the guests of a room play together out in the world,
 * on the park's field. This is the part every such game shares: one session
 * in the room at a time (`room.game`, null between games), its gathering, its
 * roster, who is 술래, leaving, calling off and the result. The rules of a
 * game are its own file (shared/kankeri.js, shared/daruma.js, shared/keidoro.js) and come in as a `games` table
 * ({ [kind]: rules }, see `advance`), so nothing here knows a game by name.
 *
 * A session is { kind, phase, players, by, it, until, result } and whatever
 * its game keeps beside those. A game with several 술래 (the police of ケイドロ)
 * has them in `its` and no `it`; `itsOf` reads either. It moves through
 * phases, never flags:
 *
 *   gathering   one guest opened it (`by`, the host) and the others join. It begins
 *               when the host says so: `startsAt` is null until then, and after it
 *               the time, a beat later, at which the game begins; guests still join
 *               and leave meanwhile, and with fewer than `GAME.min` left the beat is
 *               off again. `until` is when a gathering nobody starts is called off:
 *               every join and leave puts it off.
 *   …           the game's own phases, begun by its `begin` with a 술래 picked
 *   over        it ended with a `result`; `until` is when the session goes
 *
 * The host is the guest who opened it, and when they leave, in any phase, the
 * next player. They alone start the gathering (`start`) and call a game that
 * runs or is over back to its gathering with the same players (`regather`).
 *
 * Calling off ends it at once with no result. Everything here changes the
 * room and answers the news of it, a list of { kind: "game", game, what,
 * id?, … } that the room emits as events (shared/room-core.js), so a play
 * kind's `apply` can answer the same list. No clock but `room.now`.
 *
 * A game's rules: {
 *   its(count)               absent in a game of one 술래; how many of `count` players are 술래 in a game of several
 *   begin(room, game)        the gathering is over and `game.it` (or `game.its`) is picked: its first phase, and the news
 *   reset(room, game)        the game is called back to its gathering: whatever the game kept on the session is taken off it
 *                            and its things stand where they start; answers the ids of the guests it had in its box
 *   tick(room, game)         once a reduce while it runs: what time moved, as news
 *   left(room, game, id)     a player left and the game goes on (a 술래 and another are still in it); they are off the roster already: the news
 *   hold(game, guest, spot)  where the game lets that guest stand who asked for `spot` { x, z }: `spot`, or
 *                            where it keeps them
 *   moved(room, game, thing, guest)
 *                            a guest's page moved loose thing `thing`, and the room took its word: the news
 *   did(room, game, play, guest)
 *                            a guest did `play` of the play table (a jump) while the game runs: the news
 * }
 *
 * What the games do alike is here too: putting a guest somewhere (`put`),
 * keeping one inside a chalk box or on the game's ground (`keepIn`), how near two bodies are when they touch
 * (`TOUCH`, `apart`), standing
 * the players on that ground as it begins (`standOn`), the places of a box the caught
 * stand at (`spotIn`), a value the room's rules may change (`ruleOf`), and
 * the key that opens, joins and starts a gathering (`opening`).
 */
export const GAME = Object.freeze({
  /** How long a gathering waits with nobody joining or leaving before it is called off: the room's `gatherIdleMs`, or this. */
  idleMs: 120000,
  /** The beat between the host's start and the game: the room's `gameStartMs`, or this. */
  startMs: 3000,
  /** How long the result stays before the session goes: the room's `gameOverMs`, or this. */
  overMs: 8000,
  /** The fewest and the most who play. */
  min: 2,
  max: 10,
});

/**
 * 몸으로 하는 판정: the acts of a game happen when bodies meet, and a page says so by itself the moment its
 * guest touches (a tag, a stamp on the can, a hand on the 술래's back). `reach` is how near two guests'
 * middles are when they touch, or a guest's middle and a thing's; each game has it as a rule of its own that
 * starts here. `slack` is what the room allows past it for what it has not heard yet: a guest who runs
 * (3.4 m/s) is known to the room as of their last pose, up to two ticks of the room (12 a second) and the
 * trip there and back old, 0.8 m with a 70 ms round trip.
 */
export const TOUCH = Object.freeze({ reach: 0.9, slack: 0.8 });

/** Metres between two places { x, z }. */
export const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

const touch = (room) => {
  room.rev += 1;
};

/** One piece of news of the room's session, about guest `id` or nobody. */
export const news = (room, what, id = null, detail = null) => ({ kind: "game", id, game: room.game.kind, what, ...detail });

/** Whether a session is past its gathering and not over yet. Reads the room's session, and a snapshot's. */
export const running = (game) => Boolean(game) && game.phase !== "gathering" && game.phase !== "over";

/** Whether guest `id` is in a game that is running: nobody asks them for a 하이파이브 meanwhile. */
export const playing = (game, id) => running(game) && game.players.includes(id);

/** The 술래 of a session: the one of most games, the several of a game that has `its`, nobody before they are picked. */
export const itsOf = (game) => game.its ?? (game.it ? [game.it] : []);

/** When a gathering that nobody joins, leaves or starts from now on is called off. */
const idleFrom = (room) => room.now + (room.rules.gatherIdleMs ?? GAME.idleMs);

/** A guest opens a game of `kind`, is its first player and its host. */
export function gather(room, guest, kind) {
  const until = idleFrom(room);
  room.game = { kind, phase: "gathering", players: [guest.id], by: guest.id, it: null, until, startsAt: null, result: null };
  touch(room);
  return [news(room, "gather", guest.id, { until })];
}

/** A guest joins the gathering, also in the beat before it begins. */
export function join(room, guest) {
  const game = room.game;
  game.players.push(guest.id);
  game.until = idleFrom(room);
  touch(room);
  return [news(room, "join", guest.id, { count: game.players.length })];
}

/** The host `id` starts the gathering: it begins a beat from now (`startsAt`). From anyone else, with too few, or twice, it is nothing. */
export function start(room, id) {
  const game = room.game;
  if (game?.phase !== "gathering" || game.by !== id || game.startsAt !== null || game.players.length < GAME.min) return [];
  game.startsAt = room.now + (room.rules.gameStartMs ?? GAME.startMs);
  touch(room);
  return [news(room, "starting", id, { startsAt: game.startsAt })];
}

/**
 * The host `id` calls a game that runs, or one that is over (`again`), back to its gathering: the same players,
 * host and kind, nobody a 술래, nothing held, and whatever the game kept is the game's to take off (`reset`).
 * `out` are the guests a running game had in its box. From anyone else, or of a gathering, it is nothing.
 */
export function regather(room, id, games) {
  const game = room.game;
  if (!game || game.phase === "gathering" || game.by !== id) return [];
  const again = game.phase === "over";
  const out = games[game.kind].reset(room, game);
  delete game.its;
  Object.assign(game, { phase: "gathering", it: null, until: idleFrom(room), startsAt: null, result: null });
  touch(room);
  return [news(room, "regather", id, { again, players: [...game.players], out: again ? [] : out })];
}

/** The session ends here with no result. `why`: "few" (not enough players), "it" (the 술래 left) or "idle" (a gathering nobody started). */
export function callOff(room, why) {
  const told = [news(room, "off", null, { why, players: [...room.game.players], begun: room.game.phase !== "gathering" })];
  room.game = null;
  touch(room);
  return told;
}

/**
 * The game is over with `result` { winner, why }, and stays to be read for a while. `out` are the guests the game
 * had in its box when it ended (the caught, the jailed): nothing holds them now, and every page is told who they were.
 */
export function finish(room, result, out = []) {
  const game = room.game;
  Object.assign(game, { phase: "over", result, until: room.now + (room.rules.gameOverMs ?? GAME.overMs) });
  touch(room);
  return [news(room, "over", game.it, { ...result, it: game.it, ...(game.its ? { its: [...game.its] } : null), players: [...game.players], out: [...out] })];
}

/** `count` of the players, picked by `turn`; one player at least is left over. */
function pick(players, turn, count) {
  const left = [...players];
  const picked = [];
  while (picked.length < count && left.length > 1) {
    picked.push(...left.splice(turn % left.length, 1));
    turn = (Math.imul(turn, 1103515245) + 12345) >>> 0;
  }
  return picked;
}

/**
 * The beat after the host's start is over: the room picks the 술래 out of the
 * players, by its own count so every run of the reducer picks the same ones,
 * and the game begins. A game says how many it has (`its`); most have one.
 */
function begin(room, games) {
  const game = room.game;
  const rules = games[game.kind];
  game.startsAt = null;
  const picked = pick(game.players, Math.floor(room.now) + room.rev, rules.its?.(game.players.length) ?? 1);
  if (rules.its) game.its = picked;
  else [game.it] = picked;
  touch(room);
  return rules.begin(room, game);
}

/**
 * A guest is out of the game: they said so (the room's `game` input), left
 * the room or sat down at the cart. Out of a gathering they are just off the
 * roster, and the last one out ends it; a beat before the start that is left
 * with too few is off (`stopped`). The host leaving hands the game to the
 * next player, in any phase. Once it runs, the last 술래 leaving
 * calls it off, and so does the last of the others; anyone else leaving is
 * the game's to judge (`left`). The leaving is told first whatever it does to the
 * game: a call-off lists who is still in it, so that alone would tell the
 * guest who left nothing.
 */
export function leave(room, id, games) {
  const game = room.game;
  if (!game?.players.includes(id)) return [];
  game.players = game.players.filter((player) => player !== id);
  if (game.by === id) game.by = game.players[0] ?? null;
  touch(room);
  if (game.phase === "over") return [];
  const stopped = game.phase === "gathering" && game.startsAt !== null && game.players.length < GAME.min;
  const told = [news(room, "leave", id, { count: game.players.length, ...(stopped ? { stopped } : null) })];
  if (game.phase === "gathering") {
    if (game.players.length === 0) return [...told, ...callOff(room, "few")];
    game.until = idleFrom(room);
    if (stopped) game.startsAt = null;
    return told;
  }
  const its = itsOf(game).filter((it) => it !== id);
  if (its.length === 0) return [...told, ...callOff(room, "it")];
  if (game.its) game.its = its;
  if (game.players.length === its.length) return [...told, ...callOff(room, "few")];
  return [...told, ...games[game.kind].left(room, game, id)];
}

/** Once a reduce: a gathering begins a beat after its host's start or is called off when nobody came or went for too long, the result goes at its time, and a running game is its own to move. */
export function advance(room, games) {
  const game = room.game;
  if (!game) return [];
  if (game.phase === "gathering") {
    if (game.startsAt !== null) return room.now >= game.startsAt ? begin(room, games) : [];
    return room.now >= game.until ? callOff(room, "idle") : [];
  }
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
 * Whoever of the guests `ids` stands off `ground` { minX, maxX, minZ, maxZ } is stood back on it, at the nearest
 * place of it and turned as they were: a game that keeps its players on its ground begins with all of them there.
 * Answers the ids of those it moved (the `stood` of a game's `start`), so their own pages stand them there too.
 */
export function standOn(room, ground, ids) {
  const stood = [];
  for (const id of ids) {
    const guest = room.guests.get(id);
    const kept = guest ? keepIn(ground, guest, 0) : guest;
    if (kept === guest) continue;
    put(room, guest, { ...kept, yaw: guest.yaw });
    stood.push(id);
  }
  return stood;
}

/** Where the `n`th guest a game stands in `box` goes: rows of `columns` across it, the first `front` metres in, facing `yaw`. */
export function spotIn(box, n, { columns, rows, front, yaw }) {
  const place = n % (columns * rows);
  const milli = (value) => Math.round(value * 1000) / 1000;
  return {
    x: milli(box.minX + 0.3 + (place % columns) * ((box.maxX - box.minX - 0.6) / (columns - 1))),
    z: milli(box.minZ + front + Math.floor(place / columns) * 0.6),
    yaw,
  };
}

/**
 * A game's values as a room has them: `own` is the game's table, and the room's
 * rule `<prefix><Name>` (`darumaRoundMs` for `roundMs`) stands in for one when it is set.
 */
export const ruleOf = (prefix, own) => (room, name) => room.rules[`${prefix}${name[0].toUpperCase()}${name.slice(1)}`] ?? own[name];

/**
 * The row of the play table that opens a game of `kind` at `place` (within
 * `metres` of it): with no game on, it opens the gathering; during the
 * gathering it joins it; and the host starts it with the same key once
 * someone has joined (`start`). While a game of another kind is on,
 * gathering or running, it does nothing: the room has one game at a time.
 */
export const opening = (kind, { place, metres }) => ({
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
    // A snapshot lists no `startsAt` until the host has started it.
    if (game.startsAt != null) return "starting";
    return game.players.length >= GAME.min ? null : "alone";
  },
  apply(room, actor) {
    if (!room.game) return gather(room, actor, kind);
    if (!room.game.players.includes(actor.id)) return join(room, actor);
    return start(room, actor.id);
  },
});

/** The session as a snapshot lists it: a copy, with nothing a page may not know. */
export const seen = (game) =>
  Object.fromEntries(
    Object.entries(game)
      .filter(([, value]) => value !== null)
      .map(([name, value]) => [name, Array.isArray(value) ? [...value] : value && typeof value === "object" ? { ...value } : value]),
  );
