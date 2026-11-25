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
 *   its(count)               absent in a game of one 술래; how many of `count` players are 술래 in a game of several.
 *                            0: the game has no 술래 (ベーゴマ). `it` stays null, and a player who leaves is `left`'s to judge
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
 * the key that opens, joins and starts a gathering (`opening`), how fast the
 * room believes a player moves and the dash that is faster for a moment
 * (`PACE`, `paced`, `gameKinds`), and what a guest shouts across the field
 * (`CALLS`, `call`).
 *
 * A game's rules say two more things for those: `sideOf(game, id)`, whose
 * side a guest is on in a game that runs ("it": a 술래; "run": free and
 * running, hiding or fleeing; "out": caught; null: not in it), and which
 * shouts it has and when (`calls`, `callsIn`). `ground` is the box of the
 * park the game is played on.
 */
import contract from "./contract.json" with { type: "json" };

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

/**
 * 빠르기와 대시. A player of a game that runs is believed only as fast as a guest can go. The room keeps, for
 * each, the metres they may still have moved: it fills at the run's speed and `over` (clocks drift, and a pose
 * is a moment old), holds what `burstMs` of that fills at most (what a hitch of the link delivers at once: 2 m),
 * and a step that asks for more is cut short where it runs out (`paced`) and made up as the metres come back (`advance`), so a page that says its guest is somewhere they could not have
 * got to is not believed, and what the room judges by (a tag, a touch) is where they could be.
 *
 * A dash is the one thing faster than a run: `dashMs` at `dashTimes` the run's speed, in the direction the
 * guest was going, once every `dashRestMs`. It is a kind of the play table (`gameKinds.dash`), so the room
 * judges how often, everyone sees it, and it is legal by rule: the room adds to that guest's metres exactly what
 * the dash covers beyond a run, for as long as the dash lasts and `dashLateMs` (the poses of it arrive a moment
 * after it). Each of the four is the room's rule of that name (`gameRunSpeed`, `dashMs`,
 * `dashTimes`, `dashRestMs`), or this.
 *
 * The numbers: a run is 3.4 m/s and a tag is 0.9 m. A dash of 0.35 s at 1.8 times covers 2.14 m where a run
 * covers 1.19 m, so it gains 0.95 m: a police guest about two metres behind a thief closes to touching with one,
 * and a thief with a police guest at their heels gets a body's length and a bit clear. Both have it, both wait
 * 4 s for the next, and it goes where the guest was heading when they pressed and cannot be steered: the one who
 * dashes second, or sideways, wins the exchange, and a dash that misses has carried its guest two metres past.
 */
export const PACE = Object.freeze({
  runSpeed: contract.clips.guest.run.speed,
  over: 1.15,
  burstMs: 500,
  dashMs: 350,
  dashLateMs: 400,
  dashTimes: 1.8,
  dashRestMs: 4000,
});

/** A value of `PACE` as this room has it: its rule of the name `rule`, or the table's. */
const paceOf = (rules, name, rule = name) => rules?.[rule] ?? PACE[name];
/** The run's speed, m/s, and what a dash is, as a room's rules (or a page's, from its welcome) have them: { runSpeed, dashMs, dashTimes, dashRestMs, gain }, `gain` the metres a dash covers beyond a run. */
export function paceIn(rules) {
  const [runSpeed, dashMs, dashTimes, dashRestMs] = [paceOf(rules, "runSpeed", "gameRunSpeed"), paceOf(rules, "dashMs"), paceOf(rules, "dashTimes"), paceOf(rules, "dashRestMs")];
  return { runSpeed, dashMs, dashTimes, dashRestMs, gain: (dashTimes - 1) * runSpeed * (dashMs / 1000) };
}

/** The most metres a room keeps in hand for a guest: what `burstMs` at the believed speed fills. */
export const brimOf = (rules) => paceIn(rules).runSpeed * PACE.over * (PACE.burstMs / 1000);

/**
 * The metres guest `guest` may still have moved, brought up to the room's
 * clock: { at, left, dash, dashUntil }. `left` fills with time up to the
 * brim; `dash` is what a dash added, there until `dashUntil`.
 */
function reined(room, guest) {
  const brim = brimOf(room.rules);
  const pace = (guest.pace ??= { at: room.now, left: brim, dash: 0, dashUntil: 0 });
  pace.left = Math.min(brim, pace.left + (brim / PACE.burstMs) * (room.now - pace.at));
  if (room.now > pace.dashUntil) pace.dash = 0;
  pace.at = room.now;
  return pace;
}

/**
 * Where a player who asked for `spot` { x, z } is believed to stand: `spot`
 * itself when they could have got there, else as far toward it from where
 * the room has them as their metres go.
 */
export function paced(room, guest, spot) {
  const pace = reined(room, guest);
  const far = apart(guest, spot);
  const may = Math.min(far, pace.left + pace.dash);
  // The time's metres go first, then the dash's.
  pace.dash -= Math.max(0, may - pace.left);
  pace.left = Math.max(0, pace.left - may);
  // What is left of the way is made up as the metres come back, whether or not the page says it again: a page says a pose once.
  pace.want = may >= far ? null : { x: spot.x, z: spot.z };
  if (may >= far) return spot;
  const k = may / far;
  return { x: guest.x + (spot.x - guest.x) * k, z: guest.z + (spot.z - guest.z) * k };
}

/** The players a game that runs has short of where their pages have them (`paced`) come as much nearer as they now may. */
function catchUp(room, game) {
  for (const id of game.players) {
    const guest = room.guests.get(id);
    const want = guest?.pace?.want;
    if (!want) continue;
    const { x, z } = paced(room, guest, want);
    if (x === guest.x && z === guest.z) continue;
    Object.assign(guest, { x, z, posedAt: room.now });
    touch(room);
  }
}

/**
 * The kinds of the play table every game on the field has alike (shared/play.js).
 *
 * dash: a player of a game that runs bursts ahead (`PACE`). Everyone sees it (the `played` event), and the
 * game is asked what it meant (`did`: under the 술래's eyes of だるまさんが転んだ it is a move like any other).
 */
export const gameKinds = {
  dash: {
    who: "standing",
    phase: ["street"],
    cooldownMs: PACE.dashRestMs,
    perMinute: 30,
    apart: true,
    unseen: true,
    needs: ({ actor, cart }) => (playing(cart.game, actor.id) ? null : "noGame"),
    apply(room, actor) {
      const { dashMs, dashRestMs, gain } = paceIn(room.rules);
      actor.playAt.dash = room.now + dashRestMs;
      Object.assign(reined(room, actor), { dash: gain, dashUntil: room.now + dashMs + PACE.dashLateMs });
      return {};
    },
  },
};

/**
 * 외침: what a guest shouts across the field, by name. `who` is whose it is:
 * a side of a game that runs ("run", "out"; shared/game.js `sideOf` of the
 * game's rules), or "watch", a guest on the game's ground who does not play.
 * `restMs` is how long before the same guest shouts it again, and `showMs`
 * how long what it shows stays up.
 *
 *   taunt  a free runner, hider or thief: 메롱! The price is that the 술래 read where it came from for a moment,
 *          even through cover (`at`).
 *   help   a caught guest: 살려 줘! The box they wait in beats for their free friends.
 *   spot   a caught guest: 저기 있어! The 술래 nearest them is pointed out to their free friends (`mark`).
 *   cheer  a guest who watches: 와아! Heard from where they stand, and nothing else.
 */
export const CALLS = Object.freeze({
  taunt: Object.freeze({ who: "run", restMs: 6000, showMs: 2000 }),
  help: Object.freeze({ who: "out", restMs: 5000, showMs: 2500 }),
  spot: Object.freeze({ who: "out", restMs: 10000, showMs: 3000 }),
  cheer: Object.freeze({ who: "watch", restMs: 3000, showMs: 1500 }),
});

/** Whether { x, z } is on a game's ground { minX, maxX, minZ, maxZ }. */
const onGround = (ground, { x, z }) => x >= ground.minX && x <= ground.maxX && z >= ground.minZ && z <= ground.maxZ;

/**
 * Guest `guest` shouts `what` (a name of `CALLS`). The room judges whose it
 * is, when, and how often, and answers { told } (the news of it, for
 * everyone) or { no: { reason, wait? } }, for that guest alone: "noGame",
 * "notYours" (not their side's, or not this game's), "notNow" (the game is
 * not in a phase shouts are heard in), "tooSoon".
 */
export function call(room, guest, what, games) {
  const game = room.game;
  const row = Object.hasOwn(CALLS, what) ? CALLS[what] : null;
  if (!game || !row) return { no: { reason: "noGame" } };
  const rules = games[game.kind];
  if (row.who === "watch") {
    if (game.players.includes(guest.id) || guest.stool !== null || !onGround(rules.ground, guest)) return { no: { reason: "notYours" } };
  } else {
    if (!running(game) || !rules.callsIn.includes(game.phase)) return { no: { reason: game.players.includes(guest.id) ? "notNow" : "notYours" } };
    if (!rules.calls.includes(what) || rules.sideOf(game, guest.id) !== row.who) return { no: { reason: "notYours" } };
  }
  const called = (guest.called ??= {});
  const wait = (called[what] ?? -Infinity) - room.now;
  if (wait > 0) return { no: { reason: "tooSoon", wait } };
  called[what] = room.now + row.restMs;
  const at = { x: guest.x, z: guest.z };
  const until = room.now + row.showMs;
  if (what !== "spot") return { told: [news(room, "call", guest.id, { call: what, at, until })] };
  // The 술래 nearest the guest who shouts: the one they can see from the box.
  const seekers = itsOf(game).map((id) => room.guests.get(id)).filter(Boolean);
  const mark = seekers.reduce((near, one) => (!near || apart(one, guest) < apart(near, guest) ? one : near), null);
  return { told: [news(room, "call", guest.id, { call: what, at, until, mark: mark?.id ?? null, markAt: mark ? { x: mark.x, z: mark.z } : null })] };
}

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
 * A game whose `its` answers 0 has none, and `it` stays null.
 */
function begin(room, games) {
  const game = room.game;
  const rules = games[game.kind];
  game.startsAt = null;
  const count = rules.its?.(game.players.length) ?? 1;
  if (count > 0) {
    const picked = pick(game.players, Math.floor(room.now) + room.rev, count);
    if (rules.its) game.its = picked;
    else [game.it] = picked;
  }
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
 * the game's to judge (`left`). A game with no 술래 (ベーゴマ) judges every
 * leaving itself. The leaving is told first whatever it does to the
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
  if (game.it == null && !game.its) return [...told, ...games[game.kind].left(room, game, id)];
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
  catchUp(room, game);
  return games[game.kind].tick(room, game);
}

/** The room puts a guest at `spot` { x, z, yaw }, standing still on the ground: a 술래 at their post, a caught guest in the box. */
export function put(room, guest, spot) {
  // Wherever their page had them going, they are here now.
  if (guest.pace) guest.pace.want = null;
  return Object.assign(guest, { x: spot.x, z: spot.z, yaw: spot.yaw, moving: false, running: false, floor: 0, posedAt: room.now });
}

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
