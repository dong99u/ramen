/**
 * 깡통차기 (缶蹴り, kick the can), on the park's field. A can stands in a chalk
 * circle. The 술래 counts at it with their eyes shut while the others hide,
 * then hunts: a hider the 술래 calls out (찾았다!) is caught only once the 술래
 * is back and has a foot on the can. Any hider who is not caught may run in
 * and kick the can out of the circle first, and then everyone caught is free
 * and the 술래 counts again. The 술래 wins by catching everyone, the hiders
 * by lasting the round out.
 *
 * The session's gathering, roster and result are shared/game.js; this is the
 * game's own phases, on the same session:
 *
 *   counting  the 술래 stands at the can, eyes shut, until `until`
 *   hunting   the 술래 looks for the others; the round ends at `endsAt`
 *   racing    the 술래 has called out the guests of `found`: the 술래's foot
 *             on the can catches them, a kick frees everybody
 *   recount   the can was kicked out: the 술래 is back at the circle, eyes
 *             shut until `until`, and nobody is caught or found
 *
 * `caught` are the guests in the pen. The room judges it all from what it
 * has: where the guests stand and where the can is (shared/loose.js). The
 * page offers 찾았다 only when nothing stands between the two; the room
 * checks how far apart they are.
 */
import contract from "./contract.json" with { type: "json" };
import { GAME, begin, finish, gather, join, news } from "./game.js";
import { KICK_CAN, isHome, putBack } from "./loose.js";

const { circle, pen } = contract.world.park.kankeri;

export const KANKERI = Object.freeze({
  /** The chalk circle the can stands in: its middle and radius. A can further than the radius from the middle is out. */
  circle: Object.freeze({ ...circle }),
  /** Where the caught wait, beside the circle. */
  pen: Object.freeze({ ...pen }),
  /** Where the 술래 counts: at the can, on the side away from the pen, facing it. */
  post: Object.freeze({ x: circle.x, z: circle.z - 0.55, yaw: 0 }),
  /** Metres from the circle's middle within which a guest opens or joins a game. */
  joinReach: 2.2,
  /** Metres from the circle's middle within which the 술래 has a foot on the can. */
  stepReach: 1.2,
  /** Metres within which the 술래 can call a guest out. */
  sight: 8,
  /** How long the 술래 counts before the hunt, and again after the can is kicked: the room's `kankeriCountMs` and `kankeriRecountMs`, or these. */
  countMs: 10000,
  recountMs: 5000,
  /** How long the hunt lasts: the room's `kankeriRoundMs`, or this. */
  roundMs: 180000,
});

/** A time of the game as this room has it: the room's rule, or the game's own. */
const RULE = { countMs: "kankeriCountMs", recountMs: "kankeriRecountMs", roundMs: "kankeriRoundMs" };
const ofRoom = (room, name) => room.rules[RULE[name]] ?? KANKERI[name];
const fromMiddle = ({ x, z }) => Math.hypot(x - circle.x, z - circle.z);

/** The session when it is a game of 깡통차기, or null. Reads the room, and a snapshot on a page. */
export const kankeriOf = (cart) => (cart?.game?.kind === "kankeri" ? cart.game : null);

/**
 * What a guest is in a game of 깡통차기: "it" (the 술래), "caught", "found"
 * (called out, not caught yet), "hider", or null for a guest who does not
 * play. During the gathering every player is a "player".
 */
export function roleIn(game, id) {
  if (!game?.players.includes(id)) return null;
  if (game.phase === "gathering") return "player";
  if (game.it === id) return "it";
  if (game.caught?.includes(id)) return "caught";
  return game.found?.includes(id) ? "found" : "hider";
}

/** Where the `n`th caught guest stands in the pen, facing the circle. */
export function penSpot(n) {
  const columns = 4;
  const place = n % (columns * 3);
  const milli = (value) => Math.round(value * 1000) / 1000;
  return {
    x: milli(pen.minX + 0.3 + (place % columns) * ((pen.maxX - pen.minX - 0.6) / (columns - 1))),
    z: milli(pen.minZ + 0.4 + Math.floor(place / columns) * 0.6),
    yaw: Math.PI,
  };
}

const put = (room, guest, spot) =>
  Object.assign(guest, { x: spot.x, z: spot.z, yaw: spot.yaw, moving: false, running: false, floor: 0, posedAt: room.now });

const hunting = (game) => game.phase === "hunting" || game.phase === "racing";
const hiders = (game) => game.players.filter((id) => id !== game.it);
const everyoneCaught = (game) => hiders(game).every((id) => game.caught.includes(id));

/** The 술래 goes to the can and shuts their eyes for `ms`; the can stands in its circle. */
function count(room, game, phase, ms) {
  Object.assign(game, { phase, until: room.now + ms, found: [], caught: [] });
  const it = room.guests.get(game.it);
  if (it) put(room, it, KANKERI.post);
  if (phase === "counting" && !isHome(KICK_CAN, room.loose[KICK_CAN])) putBack(room.loose, KICK_CAN, room.now);
  room.rev += 1;
}

/** The rules of the game, as shared/game.js asks for them. */
export const kankeri = {
  begin(room, game) {
    Object.assign(game, { endsAt: null });
    count(room, game, "counting", ofRoom(room, "countMs"));
    return [news(room, "start", game.it, { it: game.it, players: [...game.players], until: game.until })];
  },

  tick(room, game) {
    if (game.endsAt !== null && room.now >= game.endsAt) return finish(room, { winner: "hiders", why: "time" });
    if ((game.phase !== "counting" && game.phase !== "recount") || room.now < game.until) return [];
    const first = game.phase === "counting";
    if (first) game.endsAt = room.now + ofRoom(room, "roundMs");
    // The can a kick sent off stands in its circle again before the hunt goes on.
    else if (!isHome(KICK_CAN, room.loose[KICK_CAN])) putBack(room.loose, KICK_CAN, room.now);
    Object.assign(game, { phase: "hunting", until: null });
    room.rev += 1;
    return [news(room, "hunt", game.it, { endsAt: game.endsAt, again: !first })];
  },

  left(room, game, id) {
    game.found = game.found.filter((other) => other !== id);
    game.caught = game.caught.filter((other) => other !== id);
    if (hunting(game) && everyoneCaught(game)) return finish(room, { winner: "it", why: "caught" });
    if (game.phase === "racing" && game.found.length === 0) game.phase = "hunting";
    return [];
  },

  /** The 술래's feet stay at the can while they count, and the caught stay in the pen. */
  hold(game, guest, spot) {
    const role = roleIn(game, guest.id);
    if (role === "it" && (game.phase === "counting" || game.phase === "recount")) return { x: guest.x, z: guest.z };
    if (role !== "caught") return spot;
    const inside = (value, low, high) => Math.min(high, Math.max(low, value));
    const kept = { x: inside(spot.x, pen.minX + 0.15, pen.maxX - 0.15), z: inside(spot.z, pen.minZ + 0.15, pen.maxZ - 0.15) };
    return kept.x === spot.x && kept.z === spot.z ? spot : kept;
  },

  /**
   * The can moved and the room took the mover's word. While the hunt is on
   * it is the hiders' to kick: one who is not caught sends it out of the
   * circle, and everyone is free and the 술래 counts again. Moved by anyone
   * else (the 술래's own feet, a caught guest, a guest who does not play),
   * it stands in the middle of its circle again at once and nothing has
   * happened: nobody keeps it from a hider's foot by nudging it about.
   * While the 술래 counts for the first time nobody moves it either.
   */
  moved(room, game, thing, guest) {
    if (thing !== KICK_CAN || !(hunting(game) || game.phase === "counting")) return [];
    const role = roleIn(game, guest.id);
    if (!hunting(game) || (role !== "hider" && role !== "found")) {
      putBack(room.loose, KICK_CAN, room.now);
      return [];
    }
    const [x, , z] = room.loose[KICK_CAN].at;
    if (fromMiddle({ x, z }) <= circle.radius) return [];
    const freed = [...game.caught];
    count(room, game, "recount", ofRoom(room, "recountMs"));
    return [news(room, "kicked", guest.id, { freed, until: game.until })];
  },
};

/** The kinds of the play table a guest plays it with (shared/play.js). Each answers the session's news. */
export const kankeriKinds = {
  /**
   * 깡통차기: at the circle. With no game on, it opens the gathering; during
   * the gathering it joins it; and the guest who opened it starts it early
   * with the same key once someone has joined.
   */
  kankeri: {
    who: "standing",
    phase: ["street"],
    target: { place: () => KANKERI.circle, metres: KANKERI.joinReach },
    cooldownMs: 500,
    needs({ actor, cart }) {
      const game = cart.game;
      if (!game) return null;
      if (game.phase !== "gathering") return "running";
      if (!game.players.includes(actor.id)) return game.players.length >= GAME.max ? "crowded" : null;
      if (game.by !== actor.id) return "joined";
      return game.players.length >= GAME.min ? null : "alone";
    },
    apply(room, actor) {
      if (!room.game) return gather(room, actor, "kankeri");
      if (!room.game.players.includes(actor.id)) return join(room, actor);
      return begin(room, { kankeri });
    },
  },
  /**
   * 찾았다!: the 술래 calls out a hider within `sight`. That catches nobody
   * yet: the 술래 has to get a foot on the can (`kankeri_step`) first.
   */
  kankeri_find: {
    who: "standing",
    target: { guest: true, who: "standing", metres: KANKERI.sight },
    cooldownMs: 400,
    needs({ actor, target, cart }) {
      const game = kankeriOf(cart);
      if (!game || !hunting(game)) return "noHunt";
      if (roleIn(game, actor.id) !== "it") return "notIt";
      const role = roleIn(game, target.id);
      return role === "hider" ? null : (role ?? "outside");
    },
    apply(room, actor, target) {
      const game = room.game;
      game.found.push(target.id);
      game.phase = "racing";
      return [news(room, "found", actor.id, { to: target.id })];
    },
  },
  /**
   * 깡통 밟기: the 술래, back at the can, catches everyone called out. They
   * go to the pen. With every hider caught the 술래 has won.
   */
  kankeri_step: {
    who: "standing",
    target: { place: () => KANKERI.circle, metres: KANKERI.stepReach },
    cooldownMs: 400,
    needs({ actor, cart }) {
      const game = kankeriOf(cart);
      if (!game || !hunting(game)) return "noHunt";
      if (roleIn(game, actor.id) !== "it") return "notIt";
      return game.phase === "racing" ? null : "nobody";
    },
    apply(room, actor) {
      const game = room.game;
      const caught = [...game.found];
      for (const id of caught) {
        const guest = room.guests.get(id);
        if (guest) put(room, guest, penSpot(game.caught.length));
        game.caught.push(id);
      }
      Object.assign(game, { found: [], phase: "hunting" });
      const told = [news(room, "caught", actor.id, { caught })];
      return everyoneCaught(game) ? [...told, ...finish(room, { winner: "it", why: "caught" })] : told;
    },
  },
};

