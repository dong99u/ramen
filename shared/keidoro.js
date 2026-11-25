/**
 * ケイドロ (케이도로, 경찰과 도둑: cops and robbers), on the park's ground. The
 * room picks the police out of the players and the rest are thieves. The
 * police count at the jail with their eyes shut while the thieves scatter,
 * then chase: a police guest who runs into a thief has caught them, and the
 * thief stands in the jail. A thief who is still free and runs into the jail's
 * side lets everyone in it out, and for a moment after that the
 * freed cannot be caught, so a police guest who stands at the jail does not
 * take them straight back. The police win with every thief in the jail at
 * once, the thieves by having one of them free when the time is up.
 *
 * The session's gathering, roster and result are shared/game.js; this is the
 * game's own phases, on the same session:
 *
 *   counting  the police (`its`) stand in the jail, eyes shut, until `until`
 *   chase     the police hunt the thieves; the round ends at `endsAt`
 *
 * `jailed` are the thieves in the jail, and `safe` { [id]: until } is until
 * when each thief who was let out cannot be caught. The room judges it all
 * from where the guests' pages say they stand. Nobody presses a key: a page
 * says 잡았다 or 풀어 주기 by itself when its guest's body is within the reach
 * (shared/game.js `TOUCH`), and the room allows `slack` more, since it hears
 * of a runner a moment after their own page has them there.
 */
import contract from "./contract.json" with { type: "json" };
import { TOUCH, apart, finish, itsOf, keepIn, news, opening, put, ruleOf, spotIn, standOn } from "./game.js";

const { jail, gate, ground } = contract.world.park.keidoro;

export const KEIDORO = Object.freeze({
  /** The jail (牢屋): the chalk pen north of the can's circle, which 깡통차기 keeps its caught in. */
  jail: Object.freeze({ ...jail }),
  /** Where a game is opened and joined: the middle of the jail's north side, away from the can. */
  gate: Object.freeze({ ...gate }),
  /** The ground the game is played on, which no player leaves while it runs: the whole park inside its fence. */
  ground: Object.freeze({ ...ground }),
  /** Metres from the gate within which a guest opens or joins a game. */
  joinReach: 1.3,
  /** Metres between a police guest and a thief when they touch: the room's `keidoroReach`, or this. */
  reach: TOUCH.reach,
  /** Metres from the jail's line at which a free thief has run into it: the room's `keidoroFreeReach`, or this. A body is 0.27 m round, so this is a foot on the chalk or just short of it. */
  freeReach: 0.5,
  /** Metres the room allows past either reach for what it has not heard yet (shared/game.js `TOUCH`): the room's `keidoroSlack`, or this. */
  slack: TOUCH.slack,
  /** How long the police count before the chase: the room's `keidoroCountMs`, or this. */
  countMs: 10000,
  /** How long a thief who was let out cannot be caught: the room's `keidoroSafeMs`, or this. */
  safeMs: 3000,
  /** How long the chase lasts: the room's `keidoroRoundMs`, or this. */
  roundMs: 180000,
});

/** A value of the game as this room has it: the room's rule, or the game's own. */
const ofRoom = ruleOf("keidoro", KEIDORO);

/** The session when it is a game of ケイドロ, or null. Reads the room, and a snapshot on a page. */
export const keidoroOf = (cart) => (cart?.game?.kind === "keidoro" ? cart.game : null);

/** How many of `count` players are police: one of up to three, two of up to six, three of more. */
export const policeOf = (count) => (count <= 3 ? 1 : count <= 6 ? 2 : 3);

/**
 * What a guest is in a game of ケイドロ: "police", "jailed", "thief" (free),
 * or null for a guest who does not play. During the gathering every player
 * is a "player".
 */
export function roleIn(game, id) {
  if (!game?.players.includes(id)) return null;
  if (game.phase === "gathering") return "player";
  if (itsOf(game).includes(id)) return "police";
  return game.jailed?.includes(id) ? "jailed" : "thief";
}

/** The thieves of a game, and those of them who are free. */
export const thievesOf = (game) => game.players.filter((id) => !itsOf(game).includes(id));
export const freeOf = (game) => thievesOf(game).filter((id) => !game.jailed?.includes(id));

/** Until when (server ms) thief `id` cannot be caught: 0 for one who was not just let out. */
export const safeUntil = (game, id) => game?.safe?.[id] ?? 0;

/** Metres from { x, z } to the jail: 0 inside it and on its line. */
export const fromJail = ({ x, z }) => Math.hypot(Math.max(jail.minX - x, 0, x - jail.maxX), Math.max(jail.minZ - z, 0, z - jail.maxZ));

/** Where the `n`th guest the game stands in the jail goes (a police guest who counts, a thief who is caught), facing the field. */
export const jailSpot = (n) => spotIn(jail, n, { columns: 4, rows: 3, front: 0.4, yaw: Math.PI });

/** A place of the jail nobody in it stands at, for the thief caught next. */
function cell(room, game) {
  const taken = game.jailed.map((id) => room.guests.get(id)).filter(Boolean);
  for (let n = 0; n < 12; n += 1) {
    const spot = jailSpot(n);
    if (taken.every((guest) => Math.hypot(guest.x - spot.x, guest.z - spot.z) > 0.45)) return spot;
  }
  return jailSpot(game.jailed.length);
}

/** The game ends, and whoever is in the jail is let out of it. */
const end = (room, game, result) => finish(room, result, game.jailed);

/** Whose side a guest is on in a game that runs (shared/game.js `call`). */
const SIDES = { police: "it", thief: "run", jailed: "out" };

/** The rules of the game, as shared/game.js asks for them. */
export const keidoro = {
  its: policeOf,
  ground,
  sideOf: (game, id) => SIDES[roleIn(game, id)] ?? null,
  /** Every shout, once the chase is on. */
  calls: ["taunt", "help", "spot"],
  callsIn: ["chase"],


  /** The police stand in the jail and shut their eyes. A thief who had walked off the park's ground is stood back on it (`stood`). */
  begin(room, game) {
    Object.assign(game, { phase: "counting", until: room.now + ofRoom(room, "countMs"), endsAt: null, jailed: [], safe: {} });
    game.its.forEach((id, n) => {
      const guest = room.guests.get(id);
      if (guest) put(room, guest, jailSpot(n));
    });
    const stood = standOn(room, ground, thievesOf(game));
    room.rev += 1;
    return [news(room, "start", null, { its: [...game.its], players: [...game.players], until: game.until, stood })];
  },

  tick(room, game) {
    if (game.phase === "chase") return room.now >= game.endsAt ? end(room, game, { winner: "thieves", why: "time" }) : [];
    if (room.now < game.until) return [];
    Object.assign(game, { phase: "chase", until: null, endsAt: room.now + ofRoom(room, "roundMs") });
    room.rev += 1;
    return [news(room, "chase", null, { endsAt: game.endsAt })];
  },

  /** A thief left with the others all in the jail: the police have them all. */
  left(room, game, id) {
    game.jailed = game.jailed.filter((other) => other !== id);
    delete game.safe[id];
    return game.phase === "chase" && freeOf(game).length === 0 ? end(room, game, { winner: "police", why: "caught" }) : [];
  },

  /** The police stay where they count, the jailed stay in the jail, and nobody who plays leaves the park's ground. */
  hold(game, guest, spot) {
    const role = roleIn(game, guest.id);
    if (!role) return spot;
    if (role === "police" && game.phase === "counting") return { x: guest.x, z: guest.z };
    return role === "jailed" ? keepIn(jail, spot) : keepIn(ground, spot, 0);
  },

  /** The can of 깡통차기 is not this game's: kicked about, it goes home as it always does. */
  moved: () => [],

  /** Nothing a guest does with their own body is the game's to judge. */
  did: () => [],

  /** Back to the gathering: nobody is jailed or safe, and the round has no end. */
  reset(room, game) {
    const out = [...game.jailed];
    for (const kept of ["jailed", "safe", "endsAt"]) delete game[kept];
    return out;
  },
};

/** The kinds of the play table a guest plays it with (shared/play.js). Each answers the session's news. */
export const keidoroKinds = {
  /** ケイドロ: at the jail's gate. It opens the gathering, joins it, and starts it for its host. */
  keidoro: opening("keidoro", { place: KEIDORO.gate, metres: KEIDORO.joinReach }),
  /**
   * 잡았다!: a police guest who touches a free thief has caught them, and the
   * thief stands in the jail. Not one who was just let out. With every thief
   * in the jail the police have won. The page says it by itself on contact.
   */
  keidoro_catch: {
    who: "standing",
    target: { guest: true, who: "standing" },
    // Hardly a pause: two thieves within reach are caught one after the other.
    cooldownMs: 100,
    perMinute: 60,
    apart: true,
    needs({ now, actor, target, cart }) {
      const game = keidoroOf(cart);
      if (game?.phase !== "chase") return "noChase";
      if (roleIn(game, actor.id) !== "police") return "notPolice";
      const role = roleIn(game, target.id);
      if (role !== "thief") return role === "jailed" ? "caught" : (role ?? "outside");
      const wait = safeUntil(game, target.id) - now;
      return wait > 0 ? { reason: "safe", wait } : null;
    },
    guard: (room, actor, target) => (apart(actor, target) > ofRoom(room, "reach") + ofRoom(room, "slack") ? "far" : null),
    apply(room, actor, target) {
      const game = room.game;
      put(room, target, cell(room, game));
      game.jailed.push(target.id);
      delete game.safe[target.id];
      const free = freeOf(game).length;
      const told = [news(room, "caught", actor.id, { to: target.id, free })];
      return free === 0 ? [...told, ...end(room, game, { winner: "police", why: "caught" })] : told;
    },
  },
  /**
   * 풀어 주기: a free thief who runs into the jail's side lets everyone in it
   * out, and for `safeMs` none of those can be caught. The page says it by
   * itself on contact.
   */
  keidoro_free: {
    who: "standing",
    cooldownMs: 300,
    perMinute: 30,
    apart: true,
    needs({ actor, cart }) {
      const game = keidoroOf(cart);
      if (game?.phase !== "chase") return "noChase";
      const role = roleIn(game, actor.id);
      if (role !== "thief") return role === "jailed" ? "caught" : "notThief";
      return game.jailed.length > 0 ? null : "nobody";
    },
    guard: (room, actor) => (fromJail(actor) > ofRoom(room, "freeReach") + ofRoom(room, "slack") ? "far" : null),
    apply(room, actor) {
      const game = room.game;
      const freed = [...game.jailed];
      const until = room.now + ofRoom(room, "safeMs");
      const still = Object.entries(game.safe).filter(([, time]) => time > room.now);
      Object.assign(game, { jailed: [], safe: Object.fromEntries([...still, ...freed.map((id) => [id, until])]) });
      return [news(room, "freed", actor.id, { freed, until })];
    },
  },
};
