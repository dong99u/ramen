/**
 * ベーゴマ (베이고마), on the park's ground west of the can. Everyone is a
 * pitcher. They throw an iron top into the chalk 土俵, the tops run into each
 * other, and a top that leaves the ring or stops spinning is out. The last
 * one still spinning wins. When the time is up, the one spinning hardest
 * wins, and a tie goes to the earlier id.
 *
 * The session's gathering, roster and result are shared/game.js. This game
 * has no 술래 (`its` answers 0, so `it` stays null). Its own phases:
 *
 *   throwing  each player throws once, until `until`. A top still unthrown is thrown weakly toward the middle
 *   battle    the tops move until one is left spinning, or until `endsAt`
 *
 * The room keeps every top in `tops` and steps them itself. Nothing about a
 * top is a body in the world, and a throw carries no power: the play message
 * has only its kind, and the top leaves along the thrower's yaw.
 */
import contract from "./contract.json" with { type: "json" };
import { GAME, callOff, finish, keepIn, news, opening, ruleOf, standOn } from "./game.js";

const { dohyo, stand, ground } = contract.world.park.beigoma;

export const BEIGOMA = Object.freeze({
  /** The chalk 土俵: its middle and radius, west of the can. */
  dohyo: Object.freeze({ ...dohyo }),
  /** Where a game is opened and joined: west of the dohyo. The west lamp stands against this point, so a body waits a step south of it, still within `joinReach`. */
  stand: Object.freeze({ ...stand }),
  /** The ground the game is played on, which no player leaves while it runs: the whole park inside its fence. */
  ground: Object.freeze({ ...ground }),
  /** Metres from the stand within which a guest opens or joins a game. */
  joinReach: 1.3,
  /** Metres outside the chalk a pitcher may throw from: the room's `beigomaThrowReach`, or this. */
  throwReach: 1.2,
  /** How long the players have to throw: the room's `beigomaThrowMs`, or this. */
  throwMs: 45000,
  /** How long the tops spin before the hardest one wins: the room's `beigomaBattleMs`, or this. */
  battleMs: 90000,
  /** Metres a second a throw aimed by hand leaves at. An unthrown top at the deadline leaves at `auto` of this. */
  speed: 1.05,
  /** The share of `speed` an unthrown top leaves at when the throw is over. */
  auto: 0.35,
  /** How hard a top aimed straight at the middle spins. A glance spins less. */
  spin: 8,
  /** How much spin a top loses each second. */
  decay: 0.045,
  /** The spring that pulls a top back to the middle, metres a second squared at the chalk. */
  inward: 4.4,
  /** Half the width of a top, metres. Two tops that meet this close hit. */
  body: 0.2,
  /** How hard a hit flings the tops. Above 1, so a clash can throw a top out of the ring while a lone top stays in. */
  bounce: 3.4,
  /** How fast a top's run slows, aside from the spin. */
  drag: 0.08,
  /** How much spin a hit moves from the harder top to the other. */
  transfer: 0.15,
});

/** A value of the game as this room has it: the room's rule, or the game's own. */
const ofRoom = ruleOf("beigoma", BEIGOMA);

/** The session when it is a game of ベーゴマ, or null. Reads the room, and a snapshot on a page. */
export const beigomaOf = (cart) => (cart?.game?.kind === "beigoma" ? cart.game : null);

/**
 * What a guest is in a game of ベーゴマ: "player" while it gathers, "pitcher"
 * while their top is still to be thrown or still spinning, "out" once it has
 * left the ring or stopped, or null for a guest who does not play.
 */
export function roleIn(game, id) {
  if (!game?.players.includes(id)) return null;
  if (game.phase === "gathering") return "player";
  const top = game.tops?.[id];
  return top && (top.out || top.spin <= 0) ? "out" : "pitcher";
}

/** Metres from { x, z } to the chalk: negative inside it. */
export const fromDohyo = ({ x, z }) => Math.hypot(x - dohyo.x, z - dohyo.z) - dohyo.radius;

const milli = (value) => Math.round(value * 1000) / 1000;
const forward = (yaw) => ({ x: Math.sin(yaw), z: Math.cos(yaw) });
const spinning = (game) => game.players.filter((id) => {
  const top = game.tops?.[id];
  return top && !top.out && top.spin > 0;
});

/** When each game was last stepped, so a tick moves the tops by the room's own clock. Kept off the session: a snapshot does not list it. */
const stepped = new WeakMap();

/** Where a throw along `yaw` at `power` (0..1) enters the ring, or null when that yaw misses it. */
function shotFrom(actor, yaw, power, room) {
  const dir = forward(yaw);
  const ox = actor.x - dohyo.x;
  const oz = actor.z - dohyo.z;
  const along = ox * dir.x + oz * dir.z;
  const disc = along * along - (ox * ox + oz * oz - dohyo.radius * dohyo.radius);
  if (disc < 0) return null;
  const root = Math.sqrt(disc);
  const near = -along - root;
  const far = -along + root;
  const enter = near > 0.02 ? near : far > 0.02 ? far : null;
  if (enter == null) return null;
  const into = near > 0.02 ? 0.16 : -0.16;
  const x = actor.x + dir.x * (enter + into);
  const z = actor.z + dir.z * (enter + into);
  const ix = dohyo.x - x;
  const iz = dohyo.z - z;
  const span = Math.hypot(ix, iz) || 1;
  const aim = Math.max(0, dir.x * (ix / span) + dir.z * (iz / span));
  const pace = ofRoom(room, "speed") * power;
  return {
    x: milli(x),
    z: milli(z),
    vx: milli(dir.x * pace),
    vz: milli(dir.z * pace),
    spin: milli(ofRoom(room, "spin") * power * (0.25 + 0.75 * aim)),
  };
}

/** The weak throw the deadline gives a player who has not thrown: toward the middle from wherever they stand. */
function weakShot(room, id) {
  const actor = room.guests.get(id);
  if (!actor) return null;
  const yaw = Math.atan2(dohyo.x - actor.x, dohyo.z - actor.z);
  return shotFrom(actor, yaw, ofRoom(room, "auto"), room) ?? {
    x: milli(dohyo.x),
    z: milli(dohyo.z),
    vx: 0,
    vz: 0,
    spin: milli(ofRoom(room, "spin") * ofRoom(room, "auto")),
  };
}

function drift(top, h, room) {
  if (!top || top.out || top.spin <= 0) return top;
  const dx = top.x - dohyo.x;
  const dz = top.z - dohyo.z;
  const spring = (ofRoom(room, "inward") / dohyo.radius) * h;
  let vx = top.vx - dx * spring;
  let vz = top.vz - dz * spring;
  const drag = Math.exp(-ofRoom(room, "drag") * h);
  vx *= drag;
  vz *= drag;
  return {
    x: milli(top.x + vx * h),
    z: milli(top.z + vz * h),
    vx: milli(vx),
    vz: milli(vz),
    spin: milli(Math.max(0, top.spin - ofRoom(room, "decay") * h)),
  };
}

function collide(tops, ids, room) {
  const min = ofRoom(room, "body") * 2;
  const bounce = ofRoom(room, "bounce");
  const transfer = ofRoom(room, "transfer");
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const a = tops[ids[i]];
      const b = tops[ids[j]];
      if (!a || !b || a.out || b.out || a.spin <= 0 || b.spin <= 0) continue;
      let nx = b.x - a.x;
      let nz = b.z - a.z;
      const dist = Math.hypot(nx, nz);
      if (dist >= min) continue;
      if (dist < 1e-4) {
        nx = 1;
        nz = 0;
      } else {
        nx /= dist;
        nz /= dist;
      }
      const overlap = min - Math.max(dist, 1e-4);
      a.x = milli(a.x - nx * overlap * 0.5);
      a.z = milli(a.z - nz * overlap * 0.5);
      b.x = milli(b.x + nx * overlap * 0.5);
      b.z = milli(b.z + nz * overlap * 0.5);
      const approach = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
      if (approach >= 0) continue;
      const impulse = -(1 + bounce) * approach * 0.5;
      a.vx = milli(a.vx - impulse * nx);
      a.vz = milli(a.vz - impulse * nz);
      b.vx = milli(b.vx + impulse * nx);
      b.vz = milli(b.vz + impulse * nz);
      const give = Math.min(transfer, Math.abs(approach) * 0.25);
      if (a.spin >= b.spin) {
        const moved = Math.min(a.spin, give);
        a.spin = milli(a.spin - moved);
        b.spin = milli(b.spin + moved * 0.5);
      } else {
        const moved = Math.min(b.spin, give);
        b.spin = milli(b.spin - moved);
        a.spin = milli(a.spin + moved * 0.5);
      }
    }
  }
}

/** Steps the tops for `seconds`. Answers the ids whose tops left the ring during it. */
function integrate(room, game, seconds) {
  const left = [];
  let remain = seconds;
  while (remain > 1e-6) {
    const h = Math.min(1 / 30, remain);
    remain -= h;
    const ids = Object.keys(game.tops);
    const next = {};
    for (const id of ids) next[id] = drift(game.tops[id], h, room);
    collide(next, ids, room);
    for (const id of ids) {
      const top = next[id];
      if (!top || top.out) continue;
      if (Math.hypot(top.x - dohyo.x, top.z - dohyo.z) > dohyo.radius) {
        next[id] = { x: top.x, z: top.z, vx: 0, vz: 0, spin: 0, out: true };
        left.push(id);
      } else if (top.spin <= 0) next[id] = { ...top, vx: 0, vz: 0, spin: 0 };
    }
    game.tops = next;
    if (spinning(game).length <= 1) break;
  }
  return left;
}

/** The one spinning hardest inside the ring. A tie goes to the earlier id. */
function hardest(game) {
  const ids = spinning(game).sort((a, b) => game.tops[b].spin - game.tops[a].spin || (a < b ? -1 : 1));
  return ids[0] ?? null;
}

const end = (room, game, result) => finish(room, result);

/** A battle that already has its winner, or null while two tops or more still spin and the clock has not run out. */
const judged = (room, game) => {
  const alive = spinning(game);
  if (alive.length === 1) return end(room, game, { winner: "last", id: alive[0], why: "spin" });
  if (alive.length === 0) return end(room, game, { winner: "last", why: "still" });
  if (game.phase === "battle" && room.now >= game.endsAt) {
    const id = hardest(game);
    return end(room, game, id ? { winner: "time", id, why: "spin" } : { winner: "time", why: "still" });
  }
  return null;
};

/** The rules of the game, as shared/game.js asks for them. `its` answers 0: nobody is 술래. */
export const beigoma = {
  its: () => 0,
  ground,
  sideOf(game, id) {
    if (!game.players.includes(id) || game.phase === "gathering") return null;
    return roleIn(game, id) === "out" ? "out" : "run";
  },
  calls: [],
  callsIn: ["throwing", "battle"],

  /** Every top is still to be thrown. A player who had walked off the park's ground is stood back on it (`stood`). */
  begin(room, game) {
    const tops = {};
    for (const id of game.players) tops[id] = null;
    Object.assign(game, { phase: "throwing", until: room.now + ofRoom(room, "throwMs"), endsAt: null, tops });
    stepped.set(game, room.now);
    const stood = standOn(room, ground, game.players);
    room.rev += 1;
    return [news(room, "start", null, { players: [...game.players], until: game.until, stood })];
  },

  tick(room, game) {
    if (game.phase === "throwing") {
      if (room.now < game.until) return [];
      const tops = { ...game.tops };
      for (const id of game.players) if (tops[id] == null) tops[id] = weakShot(room, id);
      game.tops = tops;
      Object.assign(game, { phase: "battle", until: null, endsAt: room.now + ofRoom(room, "battleMs") });
      stepped.set(game, room.now);
      room.rev += 1;
      return [news(room, "battle", null, { endsAt: game.endsAt })];
    }
    if (game.phase !== "battle") return [];
    const cap = Math.min(room.now, game.endsAt);
    const from = stepped.get(game) ?? cap;
    stepped.set(game, cap);
    const went = cap > from ? integrate(room, game, (cap - from) / 1000) : [];
    const done = judged(room, game);
    if (done) return went.length ? [news(room, "out", null, { ids: went }), ...done] : done;
    if (went.length || cap > from) room.rev += 1;
    return went.length ? [news(room, "out", null, { ids: went })] : [];
  },

  /** Their top leaves with them. One player left, still spinning, has won. Too few left, and nobody spinning, calls it off. */
  left(room, game, id) {
    if (game.tops) {
      const tops = { ...game.tops };
      delete tops[id];
      game.tops = tops;
    }
    if (game.players.length >= GAME.min) {
      const done = game.phase === "battle" ? judged(room, game) : null;
      return done ?? [];
    }
    const last = game.players[0];
    const top = last ? game.tops?.[last] : null;
    if (last && top && !top.out && top.spin > 0) return end(room, game, { winner: "last", id: last, why: "left" });
    return callOff(room, "few");
  },

  /** Nobody who plays leaves the park's ground. */
  hold(game, guest, spot) {
    return roleIn(game, guest.id) ? keepIn(ground, spot, 0) : spot;
  },

  /** A kicked can is not this game's. */
  moved: () => [],

  /** Nothing a guest does with their own body is the game's to judge. */
  did: () => [],

  /** Back to the gathering: the tops are gone, and the round has no end. */
  reset(room, game) {
    stepped.delete(game);
    for (const kept of ["tops", "endsAt"]) delete game[kept];
    return [];
  },
};

/** Why a guest at `actor` may not throw, or null when they may. */
function whyNotThrow(room, actor) {
  const gap = fromDohyo(actor);
  if (gap < 0.05) return "inside";
  if (gap > ofRoom(room, "throwReach")) return "far";
  return shotFrom(actor, actor.yaw, 1, room) ? null : "miss";
}

/** The kinds of the play table a guest plays it with (shared/play.js). */
export const beigomaKinds = {
  /** ベーゴマ: at the stand. It opens the gathering, joins it, and starts it for its host. */
  beigoma: opening("beigoma", { place: BEIGOMA.stand, metres: BEIGOMA.joinReach }),
  /**
   * 던지기: a pitcher at the rim throws once, along the way they face.
   * The top is born just inside the chalk on that line.
   */
  beigoma_throw: {
    who: "standing",
    phase: ["street"],
    cooldownMs: 400,
    perMinute: 30,
    apart: true,
    needs({ actor, cart }) {
      const game = beigomaOf(cart);
      if (game?.phase !== "throwing") return "noThrow";
      if (!game.players.includes(actor.id)) return "outside";
      return game.tops?.[actor.id] ? "thrown" : null;
    },
    guard: (room, actor) => whyNotThrow(room, actor),
    apply(room, actor) {
      const game = room.game;
      const thrown = shotFrom(actor, actor.yaw, 1, room);
      game.tops = { ...game.tops, [actor.id]: thrown };
      return [news(room, "throw", actor.id, { spin: thrown.spin })];
    },
  },
};
