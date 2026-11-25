/**
 * だるまさんが転んだ (다루마상가 코론다, the Japanese "red light, green light"), on
 * the park's field. The 술래 stands at a post with their back to the field
 * and chants 「だるまさんが転んだ」. While the chant runs the others come nearer
 * from the start line; at its last syllable the 술래 turns and looks, and
 * whoever moves then is caught and waits beside the post. A runner who gets
 * to the 술래 during a chant and touches their back (끊었다!) wins it for the
 * runners: nobody presses a key, the runner's page says so on contact.
 * The 술래 wins by catching everyone, or by keeping them off until the time
 * is up.
 *
 * The session's gathering, roster and result are shared/game.js; this is the
 * game's own phases, on the same session:
 *
 *   ready   the 술래 is at the post, and the runners have until `until` to
 *           get behind the start line; one who is not is stood on it
 *   chant   the 술래 faces the post, eyes shut, from `since`. The chant ends
 *           at `until`: at its longest unless the 술래 hurries it (from
 *           `turnAt` on), which sets `rushAt` and ends it a moment later
 *   look    the 술래 faces the field from `since`. From `graceAt` on a
 *           runner who moves or jumps is caught. It ends at `until`, or when
 *           the 술래 says so (from `turnAt` on), and the next chant begins
 *
 * `caught` are the guests in the box; the round ends at `endsAt`. The room
 * judges the look from what it has: where the guests' pages say they stand
 * and when (`posedAt`), and the jumps of the play table.
 */
import contract from "./contract.json" with { type: "json" };
import { TOUCH, apart, finish, keepIn, news, opening, put, ruleOf, spotIn, standOn } from "./game.js";

const { post, stand, line, box, ground } = contract.world.park.daruma;
/**
 * Which way the 술래 faces while they chant and while they look. The post is
 * north of the line (+z) and they stand beside it: chanting, their back is
 * square to the field, which is what the runners read from across it.
 */
const FACING = Object.freeze({ post: 0, field: Math.PI });

export const DARUMA = Object.freeze({
  /** The post the 술래 stands at (the park's north lamp), the chalk start line across the field, and the box of the caught. */
  post: Object.freeze({ ...post }),
  line: Object.freeze({ ...line }),
  box: Object.freeze({ ...box }),
  /** The ground the game is played on, which no player leaves while it runs: the whole park inside its fence. */
  ground: Object.freeze({ ...ground }),
  /** Where the 술래 stands: beside the post, their back to the field. */
  stand: Object.freeze({ ...stand, yaw: FACING.post }),
  facing: FACING,
  /** The chant as it is read here, a syllable at a time. */
  syllables: Object.freeze(["다", "루", "마", "상", "가", "코", "론", "다"]),
  /** Metres from where the 술래 stands within which a guest opens or joins a game. */
  joinReach: 2.2,
  /** Metres from where the 술래 stands at which a runner touches their back: the room's `darumaTouchReach`, or this. */
  touchReach: TOUCH.reach,
  /** Metres the room allows past that for what it has not heard yet (shared/game.js `TOUCH`): the room's `darumaSlack`, or this. */
  slack: TOUCH.slack,
  /** Metres a runner may be off where they stood when the look began before they have moved: the room's `darumaStill`, or this. */
  still: 0.3,
  /** How long the runners have to get behind the line: the room's `darumaReadyMs`, or this. */
  readyMs: 8000,
  /** The chant: how soon the 술래 may hurry it, how long it lasts unhurried, and how long the hurried rest takes (`darumaChantMinMs`, `darumaChantMaxMs`, `darumaRushMs`). */
  chantMinMs: 1200,
  chantMaxMs: 5000,
  rushMs: 400,
  /** The look: how long after the turn a runner may still come to a stop, how soon the 술래 may end it, and how long it lasts at most (`darumaGraceMs`, `darumaLookMinMs`, `darumaLookMaxMs`). */
  graceMs: 300,
  lookMinMs: 1000,
  lookMaxMs: 4000,
  /** How long after the grace a pose that says it is from before it is still believed: what a slow link may take. */
  lateMs: 500,
  /** How long the runners have to reach the post, from the first chant: the room's `darumaRoundMs`, or this. */
  roundMs: 120000,
});

/** A value of the game as this room has it: the room's rule, or the game's own. */
const ofRoom = ruleOf("daruma", DARUMA);
const count = DARUMA.syllables.length;

/** The session when it is a game of だるまさんが転んだ, or null. Reads the room, and a snapshot on a page. */
export const darumaOf = (cart) => (cart?.game?.kind === "daruma" ? cart.game : null);

/**
 * What a guest is in a game of だるまさんが転んだ: "it" (the 술래), "caught",
 * "runner", or null for a guest who does not play. During the gathering every
 * player is a "player".
 */
export function roleIn(game, id) {
  if (!game?.players.includes(id)) return null;
  if (game.phase === "gathering") return "player";
  if (game.it === id) return "it";
  return game.caught?.includes(id) ? "caught" : "runner";
}

/**
 * How many syllables of the chant have been said at `now`, 0 to 8. Unhurried
 * they come evenly, the last one a beat before the turn; once the 술래
 * hurries (`rushAt`), what is left comes out by `until`. Every page reads the
 * same count from the session.
 */
export function chanted(game, now) {
  if (game.phase !== "chant") return game.phase === "look" ? count : 0;
  const steady = (at) => Math.max(0, Math.min(count, Math.floor((at - game.since) / game.pace) + 1));
  if (!game.rushAt) return steady(now);
  const said = steady(game.rushAt);
  const through = Math.max(0, Math.min(1, (now - game.rushAt) / Math.max(1, game.until - game.rushAt)));
  return Math.min(count, said + Math.ceil((count - said) * through));
}

/** Which way the 술래's body faces by the game alone: the post while they chant, the field otherwise; null when no 술래 stands there. */
export function facingOf(game) {
  if (!game || !game.it || game.phase === "gathering" || game.phase === "over") return null;
  return game.phase === "chant" ? FACING.post : FACING.field;
}

/** Whether a guest at { z } is behind the start line: on it, or on the side away from the post. */
export const behindLine = ({ z }) => z <= line.z;

/** Where a guest who stood at { x } in front of the line is stood on it, facing the post. */
export const lineSpot = ({ x }) => ({ x: Math.min(line.maxX - 0.3, Math.max(line.minX + 0.3, x)), z: line.z - 0.4, yaw: 0 });

/** Where the `n`th caught guest stands in the box, looking back over the field. */
export const boxSpot = (n) => spotIn(box, n, { columns: 5, rows: 2, front: 0.35, yaw: FACING.field });

const runners = (game) => game.players.filter((id) => id !== game.it);
const free = (game) => runners(game).filter((id) => !game.caught.includes(id));
/** The game ends, and whoever waits in the box is let out of it. */
const end = (room, game, result) => finish(room, result, game.caught);

/** The 술래 turns to the post and the chant begins; the first one starts the round's time. */
function chant(room, game) {
  const first = game.endsAt === null;
  if (first) game.endsAt = room.now + ofRoom(room, "roundMs");
  const longest = ofRoom(room, "chantMaxMs");
  Object.assign(game, {
    phase: "chant",
    since: room.now,
    until: room.now + longest,
    turnAt: room.now + Math.min(longest, ofRoom(room, "chantMinMs")),
    rushAt: null,
    pace: longest / count,
    graceAt: null,
    marks: null,
  });
  const it = room.guests.get(game.it);
  if (it) put(room, it, DARUMA.stand);
  room.rev += 1;
  return [news(room, "chant", game.it, { until: game.until, endsAt: game.endsAt, again: !first })];
}

/** The 술래 turns round. Where each runner stands is taken a moment later (`graceAt`), in `tick`. */
function look(room, game) {
  const longest = ofRoom(room, "lookMaxMs");
  Object.assign(game, {
    phase: "look",
    since: room.now,
    until: room.now + longest,
    turnAt: room.now + Math.min(longest, ofRoom(room, "lookMinMs")),
    rushAt: null,
    pace: null,
    graceAt: room.now + Math.min(longest, ofRoom(room, "graceMs")),
    marks: {},
  });
  const it = room.guests.get(game.it);
  if (it) put(room, it, { ...DARUMA.stand, yaw: FACING.field });
  room.rev += 1;
  return [news(room, "look", game.it, { until: game.until })];
}

/** A runner moved (`how`: "step" or "jump") under the 술래's eyes: everyone is told, and they go to the box. With nobody left, the 술래 has won. */
function seen(room, game, id, how) {
  const guest = room.guests.get(id);
  if (guest) put(room, guest, boxSpot(game.caught.length));
  game.caught.push(id);
  delete game.marks[id];
  room.rev += 1;
  const told = [news(room, "moved", id, { how })];
  return free(game).length === 0 ? [...told, ...end(room, game, { winner: "it", why: "caught" })] : told;
}

/**
 * The look, once its grace is over: where a runner's page said they were by
 * then is their mark (a pose from before the grace that comes in up to
 * `lateMs` late still sets it), and a pose from after it, further than
 * `still` from the mark, is a move.
 */
function judge(room, game) {
  if (room.now < game.graceAt) return [];
  const still = ofRoom(room, "still");
  const told = [];
  for (const id of free(game)) {
    const guest = room.guests.get(id);
    if (!guest) continue;
    const mark = game.marks[id];
    if (!mark || (guest.posedAt <= game.graceAt && room.now <= game.graceAt + DARUMA.lateMs)) game.marks[id] = { x: guest.x, z: guest.z };
    else if (Math.hypot(guest.x - mark.x, guest.z - mark.z) > still) told.push(...seen(room, game, id, "step"));
    if (game.phase !== "look") break;
  }
  return told;
}

/** Whose side a guest is on in a game that runs (shared/game.js `call`). */
const SIDES = { it: "it", runner: "run", caught: "out" };

/** The rules of the game, as shared/game.js asks for them. */
export const daruma = {
  ground,
  sideOf: (game, id) => SIDES[roleIn(game, id)] ?? null,
  /** The 술래 stands where everyone sees them, so nobody points them out; a shout moves no feet, and is safe under their eyes. */
  calls: ["taunt", "help"],
  callsIn: ["chant", "look"],

  begin(room, game) {
    Object.assign(game, { phase: "ready", until: room.now + ofRoom(room, "readyMs"), endsAt: null, caught: [] });
    const it = room.guests.get(game.it);
    if (it) put(room, it, { ...DARUMA.stand, yaw: FACING.field });
    // A runner who had walked off the park's ground is stood back on it.
    const stood = standOn(room, ground, runners(game));
    room.rev += 1;
    return [news(room, "start", game.it, { it: game.it, players: [...game.players], until: game.until, stood })];
  },

  tick(room, game) {
    if (game.endsAt !== null && room.now >= game.endsAt) return end(room, game, { winner: "it", why: "time" });
    if (game.phase === "ready") {
      if (room.now < game.until) return [];
      // Whoever is still in front of the line is stood on it.
      const lined = [];
      for (const id of runners(game)) {
        const guest = room.guests.get(id);
        if (!guest || behindLine(guest)) continue;
        put(room, guest, lineSpot(guest));
        lined.push(id);
      }
      return chant(room, game).map((told) => ({ ...told, lined }));
    }
    if (game.phase === "chant") return room.now >= game.until ? look(room, game) : [];
    const told = judge(room, game);
    if (game.phase !== "look" || room.now < game.until) return told;
    return [...told, ...chant(room, game)];
  },

  left(room, game, id) {
    game.caught = game.caught.filter((other) => other !== id);
    if (game.marks) delete game.marks[id];
    return game.phase !== "ready" && free(game).length === 0 ? end(room, game, { winner: "it", why: "caught" }) : [];
  },

  /** The 술래's feet stay at the post from the start to the end, the caught stay in the box, and no runner leaves the park's ground. */
  hold(game, guest, spot) {
    const role = roleIn(game, guest.id);
    if (!role) return spot;
    if (role === "it") return { x: guest.x, z: guest.z };
    return role === "caught" ? keepIn(box, spot) : keepIn(ground, spot, 0);
  },

  /** The can of 깡통차기 is not this game's: kicked about, it goes home as it always does. */
  moved: () => [],

  /** A jump under the 술래's eyes is a move, and so is a dash. Nothing else a guest does with their body is: a clap or a bow moves no feet. */
  did(room, game, play, guest) {
    if ((play !== "jump" && play !== "dash") || game.phase !== "look" || room.now < game.graceAt) return [];
    return roleIn(game, guest.id) === "runner" ? seen(room, game, guest.id, play) : [];
  },

  /** Back to the gathering: nobody is caught, and nothing of a chant or a look is left. */
  reset(room, game) {
    const out = [...game.caught];
    for (const kept of ["caught", "endsAt", "since", "turnAt", "rushAt", "pace", "graceAt", "marks"]) delete game[kept];
    return out;
  },
};

const turning = (game) => game.phase === "chant" || game.phase === "look";

/** The kinds of the play table a guest plays it with (shared/play.js). Each answers the session's news. */
export const darumaKinds = {
  /** だるまさんが転んだ: at the post. It opens the gathering, joins it, and starts it for its host. */
  daruma: opening("daruma", { place: DARUMA.stand, metres: DARUMA.joinReach }),
  /**
   * The 술래's one key. In a chant it hurries it: what is left of the chant
   * comes out in `rushMs` and then they turn. In a look it ends it, and the
   * next chant begins. Neither before `turnAt`.
   */
  daruma_turn: {
    who: "standing",
    cooldownMs: 200,
    perMinute: 150,
    apart: true,
    needs({ now, actor, cart }) {
      const game = darumaOf(cart);
      if (!game || !turning(game)) return "noTurn";
      if (roleIn(game, actor.id) !== "it") return "notIt";
      if (game.phase === "chant" && game.rushAt) return "rushing";
      return now < game.turnAt ? { reason: "early", wait: game.turnAt - now } : null;
    },
    apply(room) {
      const game = room.game;
      if (game.phase === "look") return chant(room, game);
      Object.assign(game, { rushAt: room.now, until: Math.min(game.until, room.now + ofRoom(room, "rushMs")) });
      room.rev += 1;
      return [news(room, "rush", game.it, { until: game.until })];
    },
  },
  /** 끊었다!: a runner who is not caught and touches the 술래's back while they chant wins the game for the runners. The page says it by itself on contact. */
  daruma_touch: {
    who: "standing",
    cooldownMs: 300,
    needs({ actor, cart }) {
      const game = darumaOf(cart);
      if (!game || !turning(game)) return "noTurn";
      const role = roleIn(game, actor.id);
      if (role !== "runner") return role === "caught" ? "caught" : "notRunner";
      return game.phase === "chant" ? null : "looking";
    },
    guard: (room, actor) => (apart(actor, DARUMA.stand) > ofRoom(room, "touchReach") + ofRoom(room, "slack") ? "far" : null),
    apply: (room, actor) => end(room, room.game, { winner: "runners", why: "touch", by: actor.id }),
  },
};
