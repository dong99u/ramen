/**
 * 깡통차기 (缶蹴り, kick the can), on the park's field. A can stands in a chalk
 * circle. The 술래 counts at it with their eyes shut while the others hide,
 * then hunts: a hider the 술래 keeps their eyes on for a moment is called out
 * (찾았다!), and is caught only once the 술래 is back and has a foot on the can. Any hider who is not caught may run in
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
 *
 * While the hunt is on, `aim` { id, since } is the hider the 술래 has their
 * eyes on and since when: the call comes of holding it for `aimMs`.
 *   recount   the can was kicked out: the 술래 is back at the circle, eyes
 *             shut until `until`, and nobody is caught or found
 *
 * Nobody who plays leaves the park's ground while it runs: a hider does not
 * walk off down the alley and stand among the guests there.
 *
 * `caught` are the guests in the pen. The room judges it all from what it
 * has: where the guests stand and where the can is (shared/loose.js). Nobody
 * presses a key. The 술래's page says whom it looks at (only when nothing
 * stands between the two: the room has no walls) and calls them out once it
 * has looked long enough, and says the 술래 has a foot on the can when their
 * body is at it; the room checks how far apart they are and how long it was.
 */
import contract from "./contract.json" with { type: "json" };
import { TOUCH, finish, keepIn, news, opening, put, ruleOf, spotIn, standOn } from "./game.js";
import { KICK_CAN, isHome, putBack } from "./loose.js";

const { circle, pen, ground } = contract.world.park.kankeri;

export const KANKERI = Object.freeze({
  /** The chalk circle the can stands in: its middle and radius. A can further than the radius from the middle is out. */
  circle: Object.freeze({ ...circle }),
  /** Where the caught wait, beside the circle. */
  pen: Object.freeze({ ...pen }),
  /** The ground the game is played on, which no player leaves while it runs: the whole park inside its fence. */
  ground: Object.freeze({ ...ground }),
  /** Where the 술래 counts: at the can, on the side away from the pen, facing it. */
  post: Object.freeze({ x: circle.x, z: circle.z - 0.55, yaw: 0 }),
  /** Metres from the circle's middle within which a guest opens or joins a game. */
  joinReach: 2.2,
  /** Metres from the circle's middle at which the 술래's body is on the can: the room's `kankeriStepReach`, or this. */
  stepReach: TOUCH.reach,
  /** Metres the room allows past that for what it has not heard yet (shared/game.js `TOUCH`): the room's `kankeriSlack`, or this. */
  slack: TOUCH.slack,
  /** Metres within which the 술래 can call a guest out. */
  sight: 8,
  /** How long the 술래 keeps their eyes on a hider before the call: the room's `kankeriAimMs`, or this. */
  aimMs: 500,
  /** How much sooner than that the room takes the call: the two messages of an aim do not take the same time to arrive. */
  aimEarlyMs: 150,
  /** How long an aim that came to nothing is kept before the room forgets it. */
  aimStaleMs: 2000,
  /** How long after a jump of the 술래 the room heard of a foot on the can is a landing on it: a jump is told up to 0.13 s after take-off and is 0.53 s in the air. */
  stompMs: 900,
  /** How long the 술래 counts before the hunt, and again after the can is kicked: the room's `kankeriCountMs` and `kankeriRecountMs`, or these. */
  countMs: 10000,
  recountMs: 5000,
  /** How long the hunt lasts: the room's `kankeriRoundMs`, or this. */
  roundMs: 180000,
});

/** A time of the game as this room has it: the room's rule, or the game's own. */
const ofRoom = ruleOf("kankeri", KANKERI);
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
export const penSpot = (n) => spotIn(pen, n, { columns: 4, rows: 3, front: 0.4, yaw: Math.PI });

const hunting = (game) => game.phase === "hunting" || game.phase === "racing";
/** Whether the room, `now`, has an aim of the 술래 on anyone: one it has not forgotten. */
const aimed = (room, game) => Boolean(game.aim) && room.now - game.aim.since <= ofRoom(room, "aimMs") + KANKERI.aimStaleMs;
/** The 술래 has their eyes on nobody. */
function lookAway(room, game) {
  if (!game.aim) return;
  game.aim = null;
  room.rev += 1;
}
const hiders = (game) => game.players.filter((id) => id !== game.it);
const everyoneCaught = (game) => hiders(game).every((id) => game.caught.includes(id));
/** The game ends, and whoever waits in the pen is let out of it. */
const end = (room, game, result) => finish(room, result, game.caught);

/** The 술래 goes to the can and shuts their eyes for `ms`; the can stands in its circle. */
function count(room, game, phase, ms) {
  Object.assign(game, { phase, until: room.now + ms, found: [], caught: [], aim: null });
  const it = room.guests.get(game.it);
  if (it) put(room, it, KANKERI.post);
  if (phase === "counting" && !isHome(KICK_CAN, room.loose[KICK_CAN])) putBack(room.loose, KICK_CAN, room.now);
  room.rev += 1;
}

/** Whose side a guest is on in a game that runs (shared/game.js `call`): a hider who was called out still runs. */
const SIDES = { it: "it", hider: "run", found: "run", caught: "out" };

/** The rules of the game, as shared/game.js asks for them. */
export const kankeri = {
  ground,
  sideOf: (game, id) => SIDES[roleIn(game, id)] ?? null,
  /** Every shout, while the 술래 hunts: a hider's 여기야! lures them off the can, and the pen tells where they went. */
  calls: ["taunt", "help", "spot"],
  callsIn: ["hunting", "racing"],

  /** The 술래 goes to the can. A hider who had walked off the park's ground is stood back on it (`stood`). */
  begin(room, game) {
    Object.assign(game, { endsAt: null });
    count(room, game, "counting", ofRoom(room, "countMs"));
    const stood = standOn(room, ground, hiders(game));
    return [news(room, "start", game.it, { it: game.it, players: [...game.players], until: game.until, stood })];
  },

  tick(room, game) {
    if (game.endsAt !== null && room.now >= game.endsAt) return end(room, game, { winner: "hiders", why: "time" });
    // An aim nobody followed up (the 술래's page went quiet) is not left on the hider.
    if (game.aim && !aimed(room, game)) lookAway(room, game);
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
    if (game.aim?.id === id) lookAway(room, game);
    if (hunting(game) && everyoneCaught(game)) return end(room, game, { winner: "it", why: "caught" });
    if (game.phase === "racing" && game.found.length === 0) game.phase = "hunting";
    return [];
  },

  /** The 술래's feet stay at the can while they count, the caught stay in the pen, and nobody who plays leaves the park's ground. */
  hold(game, guest, spot) {
    const role = roleIn(game, guest.id);
    if (!role) return spot;
    if (role === "it" && (game.phase === "counting" || game.phase === "recount")) return { x: guest.x, z: guest.z };
    return role === "caught" ? keepIn(pen, spot) : keepIn(ground, spot, 0);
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

  /** Nothing a guest does with their own body is the game's to judge. */
  did: () => [],

  /** Back to the gathering: nobody is found or caught, the round has no end, and the can stands in its circle. */
  reset(room, game) {
    const out = [...game.caught];
    for (const kept of ["found", "caught", "endsAt", "aim"]) delete game[kept];
    if (!isHome(KICK_CAN, room.loose[KICK_CAN])) putBack(room.loose, KICK_CAN, room.now);
    return out;
  },
};

/** What the table has against the 술래 looking at, or calling out, a guest: the hunt is on, they are the 술래, and the other hides. */
function seeks({ actor, target, cart }) {
  const game = kankeriOf(cart);
  if (!game || !hunting(game)) return "noHunt";
  if (roleIn(game, actor.id) !== "it") return "notIt";
  const role = roleIn(game, target.id);
  return role === "hider" ? null : (role ?? "outside");
}

/** The kinds of the play table a guest plays it with (shared/play.js). Each answers the session's news. */
export const kankeriKinds = {
  /**
   * 깡통차기: at the circle. With no game on, it opens the gathering; during
   * the gathering it joins it; and the host starts it with the same key
   * once someone has joined.
   */
  kankeri: opening("kankeri", { place: KANKERI.circle, metres: KANKERI.joinReach }),
  /**
   * The 술래 has their eyes on a hider within `sight`, from now: their page
   * says so the moment it has them in view with nothing between, and every
   * page reads it from the session (`aim`), the hider's too. Looking at
   * another hider, or at the same one again, starts over.
   */
  kankeri_aim: {
    who: "standing",
    target: { guest: true, who: "standing", metres: KANKERI.sight },
    cooldownMs: 60,
    perMinute: 240,
    apart: true,
    needs: seeks,
    apply(room, actor, target) {
      room.game.aim = { id: target.id, since: room.now };
      return [];
    },
  },
  /** The 술래 lost them: they looked away, or the hider got behind something. */
  kankeri_drop: {
    who: "standing",
    cooldownMs: 60,
    perMinute: 240,
    apart: true,
    needs({ actor, cart }) {
      const game = kankeriOf(cart);
      if (!game || !hunting(game)) return "noHunt";
      return roleIn(game, actor.id) === "it" ? null : "notIt";
    },
    apply(room) {
      room.game.aim = null;
      return [];
    },
  },
  /**
   * 찾았다!: the 술래 calls out the hider they have kept their eyes on for
   * `aimMs` (`kankeri_aim`). That catches nobody yet: the 술래 has to get a
   * foot on the can (`kankeri_step`) first.
   */
  kankeri_find: {
    who: "standing",
    target: { guest: true, who: "standing", metres: KANKERI.sight },
    cooldownMs: 400,
    needs: seeks,
    guard(room, actor, target) {
      const game = room.game;
      if (!aimed(room, game) || game.aim.id !== target.id) return "noAim";
      const wait = game.aim.since + ofRoom(room, "aimMs") - KANKERI.aimEarlyMs - room.now;
      return wait > 0 ? { reason: "early", wait } : null;
    },
    apply(room, actor, target) {
      const game = room.game;
      game.found.push(target.id);
      Object.assign(game, { phase: "racing", aim: null });
      return [news(room, "found", actor.id, { to: target.id })];
    },
  },
  /**
   * 깡통 밟기: the 술래, back at the can with their body on it, catches
   * everyone called out. They go to the pen. With every hider caught the 술래
   * has won. The page says it by itself on contact, and with `pick` 1 that
   * the 술래 came down on the can out of a jump: when the room heard of that
   * jump a moment ago it is a stomp out of the air (`perfect`), which catches
   * the same and is told with more of a bang.
   */
  kankeri_step: {
    who: "standing",
    cooldownMs: 400,
    needs({ actor, cart }) {
      const game = kankeriOf(cart);
      if (!game || !hunting(game)) return "noHunt";
      if (roleIn(game, actor.id) !== "it") return "notIt";
      return game.phase === "racing" ? null : "nobody";
    },
    guard: (room, actor) => (fromMiddle(actor) > ofRoom(room, "stepReach") + ofRoom(room, "slack") ? "far" : null),
    apply(room, actor, target, input) {
      const game = room.game;
      const leapt = actor.plays.findLast(([kind]) => kind === "jump")?.[1] ?? -Infinity;
      const perfect = input.pick === 1 && room.now - leapt <= KANKERI.stompMs;
      const caught = [...game.found];
      for (const id of caught) {
        const guest = room.guests.get(id);
        if (guest) put(room, guest, penSpot(game.caught.length));
        game.caught.push(id);
      }
      Object.assign(game, { found: [], phase: "hunting", aim: null });
      const told = [news(room, "caught", actor.id, { caught, ...(perfect ? { perfect } : null) })];
      return everyoneCaught(game) ? [...told, ...end(room, game, { winner: "it", why: "caught" })] : told;
    },
  },
};

