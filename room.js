import { timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { WebSocketServer, WebSocket } from "ws";
import { createAlley } from "./alley.js";
import { PUBLIC_ROOM, isCheckRoom, roomFor } from "./shared/carts.js";
import { createRegulars } from "./regulars.js";
import {
  createRoom,
  defaultRules,
  keepsake,
  lineLength,
  openStools,
  reduce,
  setWeather,
  snapshot,
  stoolSpots,
  trace,
} from "./shared/room-core.js";
import { affiliationLabel } from "./shared/festival.js";
import { readShows, showAround, takesLaunch } from "./shared/fireworks.js";
import { carriedBy, judge as judgeDemae } from "./shared/demae.js";
import { judge } from "./shared/goldfish.js";
import { judge as judgeShooting } from "./shared/shooting.js";
import { LINE } from "./shared/line.js";
import { sealIds } from "./shared/rally.js";
import {
  closeCodes,
  createClockGap,
  inputFor,
  limits,
  parseClientMessage,
  parseRoomCode,
  poseTime,
  randomText,
  roomPath,
  sendable,
  tickHz,
  toClient,
} from "./shared/protocol.js";

export const defaultOptions = Object.freeze({
  rules: undefined,
  now: Date.now,
  graceMs: 20000,
  helloMs: 8000,
  heartbeatMs: 15000,
  maxSockets: 300,
  maxSocketsPerAddress: 200,
  joinBurst: 60,
  joinsPerSecond: 2,
  missedEvents: 120,
  replayMs: 2500,
  messagesPerSecond: 40,
  messageBurst: 60,
  badMessageCost: 4,
  strikes: 150,
  staleBytes: 64 * 1024,
  backlogBytes: 512 * 1024,
  dataDir: undefined,
  alley: undefined,
  alleyMs: 1000,
  awayGapMs: 180000,
  goMs: 1500,
  shows: undefined,
  regulars: false,
  observeWeather: undefined,
});

const localAddress = /^(::1$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|f[cd][0-9a-f]{2}:)/;

/**
 * Whose connection this is, for the limits kept per address. Behind a local proxy
 * that is the last entry of X-Forwarded-For, the one the proxy wrote itself:
 * every entry before it, and CF-Connecting-IP beside it, is whatever the client
 * chose to send.
 */
function addressOf(request) {
  const direct = (request.socket.remoteAddress ?? "").replace(/^::ffff:/, "");
  if (!localAddress.test(direct)) return direct;
  const hops = String(request.headers["x-forwarded-for"] ?? "").split(",");
  const forwarded = hops.at(-1).trim() || request.headers["cf-connecting-ip"];
  return String(forwarded ?? "").trim() || null;
}

function take(bucket, burst, perSecond) {
  const t = performance.now();
  bucket.tokens = Math.min(
    burst,
    bucket.tokens + ((t - bucket.stamp) * perSecond) / 1000,
  );
  bucket.stamp = t;
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}

/**
 * GET /carts: how full the public room is (`world`), and the alley's weather.
 * `carts` says the same as a list of one for a page loaded when there were three
 * public rooms to pick from: it reads its start card from that list.
 */
export function answerCarts(rooms, response) {
  const world = rooms.world();
  response.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
  });
  response.end(JSON.stringify({ world, carts: [{ n: 1, code: PUBLIC_ROOM, ...world }], weather: rooms.weather() }));
}

const sameSecret = (given, secret) => {
  const a = Buffer.from(String(given));
  const b = Buffer.from(String(secret));
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * /festival: `GET /festival` answers the alley's boards, newest note first,
 * and the leaderboards of the festival games: tonight's standings of the
 * ones anyone played, and 불꽃놀이 (the show on or next, and today's
 * tallies). With `adminToken`
 * set, `DELETE /festival/notes/<id>` and `Authorization: Bearer <token>` takes
 * a note down. Without it there is no way to delete through the server.
 */
export function answerFestival(rooms, request, response, { path, adminToken = null } = {}) {
  const json = (status, body) => {
    response.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    });
    response.end(body === undefined ? "" : JSON.stringify(body));
  };
  if (path === "/festival" && (request.method === "GET" || request.method === "HEAD"))
    return json(200, rooms.festival());
  const removal = /^\/festival\/notes\/([A-Za-z0-9_-]{4,24})$/.exec(path);
  if (!removal || request.method !== "DELETE" || !adminToken) return json(404, { error: "not-found" });
  const given = /^Bearer (.+)$/.exec(String(request.headers.authorization ?? ""))?.[1];
  if (!given || !sameSecret(given, adminToken)) return json(403, { error: "forbidden" });
  return rooms.unnote(removal[1]) ? json(200, { removed: removal[1] }) : json(404, { error: "no-note" });
}

function refuseUpgrade(socket, status, reason) {
  socket.end(
    `HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
  );
}

const attached = Symbol.for("bambi-ramen.room");

export function attachRoom(server, options = {}) {
  if (server[attached]) return server[attached];
  const config = { ...defaultOptions, ...options };
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: limits.messageBytes,
    perMessageDeflate: false,
  });
  const halls = new Map();
  const seats = new Map();
  const guestIds = new Set();
  const conns = new Set();
  const perAddress = new Map();
  const joins = new Map();
  const oneAddress = {
    sockets: config.maxSocketsPerAddress,
    burst: config.joinBurst ?? config.maxSocketsPerAddress,
  };
  const unknownAddresses = { sockets: config.maxSockets, burst: config.maxSockets };
  const limitFor = (address) => (address === null ? unknownAddresses : oneAddress);

  function send(conn, text, droppable = false) {
    const socket = conn?.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    if (droppable && socket.bufferedAmount > config.staleBytes) {
      conn.stale = true;
      return;
    }
    if (socket.bufferedAmount > config.backlogBytes) return socket.terminate();
    socket.send(text);
  }

  const tell = (conn, message) => send(conn, JSON.stringify(message));

  const alley = createAlley({
    ...config.alley,
    now: config.now,
    file: config.dataDir ? join(config.dataDir, "alley.json") : null,
  });
  const chains = new Map();
  let alleyStale = false;
  let weather = "rain";
  const shows = readShows(config.shows);

  function link(hall, root, n) {
    Object.assign(hall, { root, n });
    if (!chains.has(root)) chains.set(root, new Map());
    chains.get(root).set(n, hall);
    alleyStale = true;
  }

  function unlink(hall) {
    const carts = chains.get(hall.root);
    if (carts.get(hall.n) === hall) carts.delete(hall.n);
    if (carts.size === 0) chains.delete(hall.root);
    alleyStale = true;
  }

  function openHall(code, open, root = code, n = 1) {
    const hall = {
      code,
      open,
      core: createRoom({
        code,
        rules: config.rules,
        trace: alley.recall(code),
        now: config.now(),
        weather,
      }),
      seats: new Map(),
      sentRev: 0,
      alley: null,
      alleyText: null,
      awayAt: -Infinity,
      awayBowlAt: -Infinity,
      checking: isCheckRoom(root),
    };
    halls.set(code, hall);
    link(hall, root, n);
    if (n === 1) adopt(root);
    return hall;
  }

  function closeHall(hall) {
    alley.remember(hall.code, trace(hall.core));
    halls.delete(hall.code);
    unlink(hall);
  }

  /** 단골: the server's own guests at a cart where few people are (regulars.js), when the server keeps them. */
  const crew = config.regulars
    ? createRegulars({
        newId() {
          let id;
          do id = randomText(10);
          while (guestIds.has(id));
          guestIds.add(id);
          return id;
        },
        freeId: (id) => guestIds.delete(id),
      })
    : null;

  /** The people at a cart: its guests but the regulars. */
  const peopleIn = (core) => [...core.guests.values()].filter((guest) => !guest.regular).length;

  /** A regular never keeps a person out: one gives up its place to them as they come in (`settleIn`). */
  const hasRoom = (hall) => peopleIn(hall.core) < hall.core.rules.capacity;

  function overflowCode(code, n) {
    const suffix = "-" + n;
    return code.slice(0, limits.roomCodeLength - suffix.length) + suffix;
  }

  /** A code nobody is in may still be a cart of a chain that is open, when it carries that chain's overflow name. */
  function placeOf(code) {
    const n = Number(/-(\d+)$/.exec(code)?.[1]);
    if (n >= 2)
      for (const [root, carts] of chains)
        if (!carts.has(n) && overflowCode(root, n) === code) return [root, n];
    return [code, 1];
  }

  const standsAlone = (hall) =>
    hall.n === 1 && hall.root === hall.code && chains.get(hall.root).size === 1;

  /**
   * Carts that opened under a chain's overflow names before its first cart did
   * take their places in it. After a restart the guests come back in any order.
   * The public room has no chain to take a place in.
   */
  function adopt(root) {
    if (root === PUBLIC_ROOM) return;
    for (const hall of halls.values()) {
      const n = Number(/-(\d+)$/.exec(hall.code)?.[1]);
      if (!(n >= 2) || !standsAlone(hall) || overflowCode(root, n) !== hall.code)
        continue;
      unlink(hall);
      link(hall, root, n);
    }
  }

  /**
   * The cart a guest who asks for `code` comes into, opened if nobody is in it,
   * or null when it is full: nobody is sent on to another cart behind their back.
   */
  function pickHall(code) {
    const home = halls.get(code) ?? openCart(code);
    return hasRoom(home) ? home : null;
  }

  /** Opens the cart of a code: the public room by itself, a private one in the chain its name says. */
  function openCart(code) {
    if (code === PUBLIC_ROOM) return openHall(code, true);
    const [root, place] = placeOf(code);
    if (root === PUBLIC_ROOM || place === 1) return openHall(code, false);
    return openHall(code, false, root, place);
  }

  /** The numbers of the public room that GET /carts and the start card show, while nobody is in it as well. */
  function worldNumbers() {
    const core = halls.get(PUBLIC_ROOM)?.core;
    const rules = core?.rules ?? { ...defaultRules, ...config.rules };
    const seats = core?.stools.length ?? stoolSpots.length;
    const kept = core ? core.held.filter(Boolean).length : 0;
    const guests = core ? peopleIn(core) : 0;
    return {
      seated: core ? core.stools.filter((holder) => holder !== null).length + kept : 0,
      seats,
      waiting: core?.waiting.length ?? 0,
      lineMax: core ? lineLength(core) : Math.min(rules.lineMax, LINE.places),
      guests,
      full: guests >= rules.capacity,
    };
  }

  /** A guest of `home` could sit down in this cart at once: it has an open stool, and room for them if they are not in it yet. */
  const hasStool = (hall, home) =>
    openStools(hall.core) > 0 && (hall === home || hasRoom(hall));

  const cartsOf = (root) =>
    [...chains.get(root).values()].sort((a, b) => a.n - b.n);

  const isPublic = (hall) => hall.code === PUBLIC_ROOM;

  /**
   * What a cart is told about its own chain and the alley. `capacity` is what a
   * lantern is lit against, the stools; `places` is how many guests a cart holds.
   * Other carts appear as numbers only: no code, no name.
   */
  function viewOf(hall) {
    const carts = cartsOf(hall.root);
    const { night, bowls, yesterday, top } = alley.facts();
    const quote = alley.quote();
    const { stools, rules } = hall.core;
    const entry = (n, core) => ({
      cart: n,
      guests: core ? peopleIn(core) : 0,
      seated: core ? core.stools.filter((holder) => holder !== null).length : 0,
      waiting: core ? core.waiting.length + core.held.filter(Boolean).length : 0,
    });
    // The public room is one room: it has no chain to move along and opens no other cart.
    const open = isPublic(hall);
    return {
      cart: hall.n,
      chain: open ? [] : carts.map(({ n, core }) => entry(n, core)),
      capacity: Math.min(stools.length, rules.capacity),
      places: rules.capacity,
      ...(open ? { public: true } : null),
      canOpen: !open && !carts.some((cart) => hasStool(cart, hall)),
      open: halls.size,
      bowls,
      yesterday,
      top,
      night,
      ...(quote ? { quote } : null),
    };
  }

  /** Tells a cart, and its reducer, what the alley looks like from there, when that changed. */
  function brief(hall) {
    const view = viewOf(hall);
    const text = JSON.stringify(toClient.alley(view));
    if (text === hall.alleyText) return;
    Object.assign(hall, { alley: view, alleyText: text });
    feed(hall, { type: "alley", alley: view });
    for (const { conn } of hall.seats.values()) send(conn, text);
  }

  function offerBowl(hall) {
    const now = config.now();
    if (now - hall.awayAt < config.awayGapMs) return;
    const bowl = alley.borrow(hall.code, hall.awayBowlAt);
    if (!bowl) return;
    const { left, stools } = hall.core;
    const stool = Math.floor(Math.random() * stools.length);
    feed(hall, { type: "away", ...bowl, stool });
    if (!left.some((placed) => placed?.away && placed.at === bowl.at)) return;
    Object.assign(hall, { awayAt: now, awayBowlAt: bowl.at });
  }

  function publishState(hall) {
    const fresh = hall.core.rev !== hall.sentRev;
    if (!fresh && ![...hall.seats.values()].some((seat) => seat.conn?.stale))
      return;
    hall.sentRev = hall.core.rev;
    const text = JSON.stringify(toClient.state(snapshot(hall.core)));
    for (const { conn } of hall.seats.values()) {
      if (!conn || !(fresh || conn.stale)) continue;
      conn.stale = false;
      send(conn, text, true);
    }
  }

  function updateWeather(kind) {
    if (kind === weather) return;
    weather = kind;
    for (const hall of halls.values()) setWeather(hall.core, kind);
  }

  /** A typed line is for whoever is at the cart that moment. It is never kept, not even for a guest who dropped for a second. */
  const passing = (event) => event.kind === "said" && event.phrase === null;

  function deliver(seat, event, text) {
    if (!seat) return;
    if (seat.conn) return send(seat.conn, text);
    if (passing(event)) return;
    seat.missed.push({ event, text });
    if (seat.missed.length > config.missedEvents) seat.missed.shift();
  }

  function publishEvents(hall, events) {
    for (const event of events) {
      if (event.kind === "served") alley.served(event.dish);
      if (event.kind === "finished") alley.finished(event.dish, hall.code, event.t);
      if (!event.only) alleyStale = true;
      const text = JSON.stringify(toClient.event(event));
      if (event.only) deliver(hall.seats.get(event.only), event, text);
      else for (const seat of hall.seats.values()) deliver(seat, event, text);
    }
    crew?.hear(hall.core, events, config.now());
  }

  function feed(hall, input) {
    const events = reduce(hall.core, input, config.now());
    if (events.length === 0) return;
    publishState(hall);
    publishEvents(hall, events);
  }

  function welcome(seat, detail) {
    tell(
      seat.conn,
      toClient.welcome({
        id: seat.id,
        room: seat.hall.code,
        rules: seat.hall.core.rules,
        plays: sendable(seat.hall.core.plays),
        loose: Object.keys(seat.hall.core.loose),
        state: snapshot(seat.hall.core),
        alley: seat.hall.alley,
        ...detail,
      }),
    );
  }

  function detach(seat) {
    clearTimeout(seat.graceTimer);
    const previous = seat.conn;
    seat.conn = null;
    if (!previous) return;
    previous.seat = null;
    previous.socket.close(closeCodes.replaced, "replaced");
  }

  function retire(seat) {
    detach(seat);
    seats.delete(seat.token);
    guestIds.delete(seat.id);
    seat.hall.seats.delete(seat.id);
    feed(seat.hall, { type: "leave", id: seat.id });
  }

  /** A cart closes when its last person is gone. Its regulars go with them. */
  function closeIfEmpty(hall) {
    if (hall.seats.size > 0) return;
    crew?.dismiss(hall.core, (input) => feed(hall, input));
    closeHall(hall);
  }

  function drop(seat) {
    retire(seat);
    closeIfEmpty(seat.hall);
  }

  function resume(conn, seat) {
    detach(seat);
    seat.conn = conn;
    conn.seat = seat;
    welcome(seat, { resumed: true, moved: false });
    const { guests } = seat.hall.core;
    const since = config.now() - config.replayMs;
    for (const { event, text } of seat.missed.splice(0))
      if (event.t >= since && (event.kind === "left" || guests.has(event.id)))
        send(conn, text);
    feed(seat.hall, { type: "back", id: seat.id });
  }

  function alreadyHas(seat, carry) {
    const { stool, visit } = seat.hall.core.guests.get(seat.id);
    if (!carry) return visit.phase === "street";
    if (stool !== carry.stool || visit.dish !== carry.visit.dish) return false;
    if (carry.visit.phase === "cooking")
      return visit.phase === "cooking" || visit.phase === "served";
    return (
      visit.phase === carry.visit.phase &&
      visit.remaining === carry.visit.remaining
    );
  }

  /**
   * Taking the guest's word for what they did alone means they leave and join
   * again, and the line takes what they let go of. So what the server still
   * keeps for them wins: their place in the line, and the stool they still sit
   * on alone while anyone waits for one.
   */
  function wouldLose(seat, carry) {
    const { guests, waiting, held } = seat.hall.core;
    if (!carry) return false;
    if (guests.get(seat.id).stool !== null) return waiting.length > 0;
    return waiting.includes(seat.id) || held.some((hold) => hold?.id === seat.id);
  }

  function enter(conn, msg) {
    clearTimeout(conn.helloTimer);
    const known = seats.get(msg.token);
    if (
      known &&
      (!msg.adopt || alreadyHas(known, msg.carry) || wouldLose(known, msg.carry))
    )
      return resume(conn, known);
    const hall = known?.hall ?? pickHall(conn.code);
    if (!hall) {
      tell(conn, toClient.error("full"));
      return conn.socket.close(closeCodes.full, "full");
    }
    // The guest goes out and comes in again with the visit their page has; what else the room knew of them goes with them.
    const kept = known ? keepsake(hall.core, known.id) : null;
    if (known) retire(known);
    const id = msg.id && !guestIds.has(msg.id) ? msg.id : randomText(10);
    const seat = {
      token: msg.token,
      id,
      hall,
      conn,
      graceTimer: null,
      missed: [],
      wentAt: -Infinity,
    };
    seats.set(seat.token, seat);
    guestIds.add(id);
    conn.seat = seat;
    settleIn(seat, { ...inputFor.hello(msg, id), ...(kept ? { kept } : null) }, {
      resumed: false,
      moved: conn.code !== hall.code,
    });
  }

  /** The guest joins the cart their seat names: the others see the cart with them in it, then they are welcomed. */
  function settleIn(seat, input, detail) {
    const { hall } = seat;
    if (crew && hall.core.guests.size >= hall.core.rules.capacity)
      crew.makeRoom(hall.core, (regular) => feed(hall, regular));
    const events = reduce(hall.core, input, config.now());
    offerBowl(hall);
    brief(hall);
    publishState(hall);
    hall.seats.set(seat.id, seat);
    welcome(seat, detail);
    publishEvents(hall, events);
  }

  /** The next cart of a chain that is not open yet, opened. */
  function openNext(root, open) {
    for (let n = 1; ; n += 1) {
      const name = n === 1 ? root : overflowCode(root, n);
      if (!halls.has(name)) return openHall(name, open, root, n);
    }
  }

  /**
   * A guest asks for another cart of their own chain. They name it by its number,
   * the only thing they know it by, or ask for one with a stool to sit on, which
   * opens the next cart when the chain has none. They leave this cart, bowl and
   * place in the line behind, and walk into the other from the alley's mouth with
   * the same name and look. Refused, nothing changes.
   */
  function go(conn, msg) {
    const { seat } = conn;
    const now = config.now();
    const refuse = (reason, detail) =>
      tell(
        conn,
        toClient.event({
          kind: "refused",
          id: seat.id,
          t: now,
          only: seat.id,
          action: "go",
          reason,
          ...detail,
        }),
      );
    const wait = seat.wentAt + config.goMs - now;
    if (wait > 0) return refuse("tooSoon", { wait });
    const here = seat.hall;
    const carts = cartsOf(here.root);
    if (isPublic(here) && msg.open) return refuse("full");
    const there = msg.open
      ? (carts.find((cart) => cart !== here && hasStool(cart, here)) ??
        (hasStool(here, here) ? null : openNext(here.root, here.open)))
      : carts.find((cart) => cart.n === msg.cart);
    if (msg.open && !there) return refuse("free");
    if (!there) return refuse("gone", { cart: msg.cart });
    if (there === here) return refuse("here", { cart: msg.cart });
    if (!hasRoom(there)) return refuse("full", { cart: msg.cart });
    const { name, look, calm, aff, seals } = here.core.guests.get(seat.id);
    here.seats.delete(seat.id);
    feed(here, { type: "leave", id: seat.id });
    closeIfEmpty(here);
    Object.assign(seat, { hall: there, missed: [], wentAt: now });
    settleIn(
      seat,
      { type: "join", id: seat.id, name, look, mouth: true, calm, ...(aff ? { aff } : null), ...(seals ? { seals: sealIds(seals) } : null) },
      { resumed: false, moved: false, went: true },
    );
  }

  /** Something every cart hears at once: the alley's boards changed. */
  function broadcast(message) {
    const text = JSON.stringify(message);
    for (const conn of conns) if (conn.seat) send(conn, text);
  }

  /**
   * 후기 판과 소원 판: a guest puts up a note. The name, the 소속 and, on a
   * review, the bowls and the dish come from what the room knows of them, never
   * from the page. The writer hears `noted` or `refused`; every cart gets the note.
   */
  function note(conn, msg) {
    const { seat } = conn;
    const guest = seat.hall.core.guests.get(seat.id);
    const now = config.now();
    const told = { id: seat.id, t: now, only: seat.id, board: msg.board };
    const result = alley.write({
      board: msg.board,
      text: msg.text,
      tint: msg.tint,
      name: guest.name,
      tag: affiliationLabel(guest.aff),
      bowls: guest.bowls,
      dish: guest.ate,
      writer: seat.token,
    });
    if (!result.note)
      return tell(
        conn,
        toClient.event({
          kind: "refused",
          ...told,
          action: "note",
          reason: result.reason,
          ...(result.wait ? { wait: result.wait } : null),
        }),
      );
    tell(conn, toClient.event({ kind: "noted", ...told, note: result.note.id, bowls: result.note.bowls ?? 0 }));
    broadcast(toClient.note(result.note));
    if (msg.board === "review") alleyStale = true;
  }

  /**
   * 불꽃놀이: a guest launches one firework in the show that is on. Once a
   * show per guest (their token, not their address); the 소속 comes from the
   * room, and no name goes with it. The guest hears `launched` or
   * `refused`; every cart gets the firework and the show's tally.
   */
  function firework(conn, msg) {
    const { seat } = conn;
    const now = config.now();
    const told = { id: seat.id, t: now, only: seat.id, action: "firework" };
    const show = showAround(now, shows);
    if (!takesLaunch(now, show)) return tell(conn, toClient.event({ kind: "refused", ...told, reason: "noShow" }));
    const tag = affiliationLabel(seat.hall.core.guests.get(seat.id).aff);
    const result = alley.launch({ show: show.start, tag, launcher: seat.token });
    if (!result.n) return tell(conn, toClient.event({ kind: "refused", ...told, reason: result.reason }));
    tell(conn, toClient.event({ kind: "launched", ...told, preset: msg.preset, tagged: Boolean(tag) }));
    broadcast(toClient.firework({ show: show.start, n: result.n, preset: msg.preset, tag, at: now }, result.rows));
  }

  /**
   * 금붕어 뜨기: the catch of the round the guest began at the tub, judged
   * against when the room saw it begin (shared/goldfish.js `judge`). A catch
   * that could be counts for the guest's 소속 tonight and every cart hears the
   * new standings; one that could not is refused. Either way the round is
   * over and the guest gets up.
   */
  function goldfish(conn, msg) {
    const { seat } = conn;
    const guest = seat.hall.core.guests.get(seat.id);
    const now = config.now();
    const judged = judge({ ...msg, startedAt: guest.scoop ? guest.scoopAt : 0, now });
    const done = { type: "play", id: seat.id, kind: "goldfish_done", judged: true };
    if (judged.reason) {
      tell(conn, toClient.event({ kind: "refused", id: seat.id, t: now, only: seat.id, action: "goldfish", reason: judged.reason }));
      if (guest.scoop) feed(seat.hall, done);
      return;
    }
    const ranked = guest.aff ? alley.score("goldfish", guest.aff, judged.score) : null;
    feed(seat.hall, { ...done, ...judged, caught: msg.caught, rank: ranked?.rank ?? null });
    if (ranked) broadcast(toClient.board("goldfish", ranked.standings));
  }

  /**
   * 사격: the corks of the round the guest began at the counter, judged
   * against when the room saw it begin and how many corks it showed the cart
   * knocking a prize down
   * (shared/shooting.js `judge`). A result that could be counts for the
   * guest's 소속 tonight and every cart hears the new standings; one that
   * could not is refused. Either way the round is over and the guest steps back.
   */
  function shooting(conn, msg) {
    const { seat } = conn;
    const guest = seat.hall.core.guests.get(seat.id);
    const now = config.now();
    const judged = judgeShooting({ shots: msg.shots, startedAt: guest.aim ? guest.aimAt : 0, felled: guest.felled ?? 0, now });
    const done = { type: "play", id: seat.id, kind: "shoot_done", judged: true };
    if (judged.reason) {
      tell(conn, toClient.event({ kind: "refused", id: seat.id, t: now, only: seat.id, action: "shooting", reason: judged.reason }));
      if (guest.aim) feed(seat.hall, done);
      return;
    }
    const ranked = guest.aff ? alley.score("shooting", guest.aff, judged.score) : null;
    feed(seat.hall, { ...done, ...judged, rank: ranked?.rank ?? null });
    if (ranked) broadcast(toClient.board("shooting", ranked.standings));
  }

  /**
   * 데마에: the bowl the guest hands over at the address, judged against
   * what the room kept of the delivery: when and where it was taken, where
   * the guest stands now, and the jumps and bumps it saw
   * (shared/demae.js `judge`). A result that could be counts for the
   * guest's 소속 tonight and every cart hears the new standings; one that
   * could not is refused, and the delivery has failed. A guest who carries
   * nothing is only refused.
   */
  function demae(conn, msg) {
    const { seat } = conn;
    const guest = seat.hall.core.guests.get(seat.id);
    const now = config.now();
    const judged = judgeDemae({ soup: msg.soup, carried: carriedBy(guest), pose: guest, now, rules: seat.hall.core.rules });
    const done = { type: "play", id: seat.id, kind: "demae_done", judged: true };
    if (judged.reason) {
      tell(conn, toClient.event({ kind: "refused", id: seat.id, t: now, only: seat.id, action: "demae", reason: judged.reason }));
      // Short of the door the bowl is still in the hand: the guest walks the last steps and hands it over again.
      if (guest.demae != null && judged.reason !== "far") feed(seat.hall, { ...done, why: judged.reason });
      return;
    }
    const ranked = guest.aff ? alley.score("demae", guest.aff, judged.score) : null;
    feed(seat.hall, { ...done, ...judged, rank: ranked?.rank ?? null });
    if (ranked) broadcast(toClient.board("demae", ranked.standings));
  }

  const relay = (conn, msg) => feed(conn.seat.hall, inputFor[msg.type](msg, conn.seat.id));

  const seated = {
    hello: (conn) => tell(conn, toClient.error("already-here")),
    move(conn, msg) {
      const at = poseTime(msg, config.now(), conn.gapOf);
      feed(conn.seat.hall, inputFor.move(msg, conn.seat.id, at));
    },
    gaze: relay,
    loose: relay,
    act: relay,
    say: relay,
    play: relay,
    answer: relay,
    calm: relay,
    note,
    firework,
    goldfish,
    shooting,
    demae,
    star: relay,
    game: relay,
    go,
    bye(conn) {
      const { seat } = conn;
      conn.seat = null;
      seat.conn = null;
      drop(seat);
      conn.socket.close(closeCodes.bye, "bye");
    },
  };

  function allow(conn) {
    if (take(conn, config.messageBurst, config.messagesPerSecond)) return true;
    conn.strikes += 1;
    if (conn.strikes === 1) tell(conn, toClient.error("slow-down"));
    if (conn.strikes > config.strikes)
      conn.socket.close(closeCodes.flood, "flood");
    return false;
  }

  function receive(conn, raw) {
    conn.alive = true;
    if (!allow(conn)) return;
    const parsed = parseClientMessage(raw);
    if (!parsed.ok) {
      conn.tokens -= config.badMessageCost;
      return tell(conn, toClient.error(parsed.code));
    }
    const { msg } = parsed;
    if (msg.type === "ping")
      return tell(conn, toClient.pong(msg.t, config.now()));
    if (conn.seat) return seated[msg.type](conn, msg);
    if (msg.type === "hello") return enter(conn, msg);
    tell(conn, toClient.error("hello-first"));
  }

  function depart(conn) {
    clearTimeout(conn.helloTimer);
    conns.delete(conn);
    perAddress.set(conn.address, perAddress.get(conn.address) - 1);
    if (perAddress.get(conn.address) <= 0) perAddress.delete(conn.address);
    const { seat } = conn;
    if (!seat || seat.conn !== conn) return;
    seat.conn = null;
    if (config.graceMs <= 0) return drop(seat);
    const guest = seat.hall.core.guests.get(seat.id);
    if (guest.moving)
      feed(seat.hall, {
        type: "move",
        id: seat.id,
        x: guest.x,
        z: guest.z,
        yaw: guest.yaw,
        moving: false,
      });
    // Nobody is behind those eyes while the stool is held. The page that
    // comes back reads this in its welcome and sends its look again.
    feed(seat.hall, { type: "gaze", id: seat.id, yaw: 0, pitch: 0 });
    feed(seat.hall, { type: "drop", id: seat.id });
    seat.graceTimer = setTimeout(drop, config.graceMs, seat);
    seat.graceTimer.unref();
  }

  function mayJoin(address) {
    const { burst } = limitFor(address);
    const bucket = joins.get(address) ?? {
      tokens: burst,
      stamp: performance.now(),
    };
    joins.set(address, bucket);
    return take(bucket, burst, config.joinsPerSecond);
  }

  function forgetQuietAddresses() {
    const t = performance.now();
    for (const [address, { tokens, stamp }] of joins) {
      const refilled = tokens + ((t - stamp) * config.joinsPerSecond) / 1000;
      if (refilled >= limitFor(address).burst) joins.delete(address);
    }
  }

  function accept(socket, code, address) {
    perAddress.set(address, (perAddress.get(address) ?? 0) + 1);
    const conn = {
      socket,
      code,
      address,
      seat: null,
      alive: true,
      stale: false,
      gapOf: createClockGap(),
      tokens: config.messageBurst,
      stamp: performance.now(),
      strikes: 0,
      helloTimer: setTimeout(
        () => socket.close(closeCodes.helloTimeout, "hello"),
        config.helloMs,
      ),
    };
    conn.helloTimer.unref();
    conns.add(conn);
    socket.on("pong", () => {
      conn.alive = true;
    });
    socket.on("message", (raw) => receive(conn, raw));
    socket.on("error", () => socket.terminate());
    socket.on("close", () => depart(conn));
  }

  function onUpgrade(request, socket, head) {
    let url;
    try {
      url = new URL(request.url ?? "/", "http://room.invalid");
    } catch {
      return socket.destroy();
    }
    if (url.pathname !== roomPath) {
      if (server.listenerCount("upgrade") === 1) socket.destroy();
      return;
    }
    const wanted = url.searchParams.get("room") || null;
    const named = wanted === null ? null : parseRoomCode(wanted);
    if (wanted !== null && named === null)
      return refuseUpgrade(socket, 400, "Bad Request");
    const code = roomFor(named);
    const address = addressOf(request);
    if (
      conns.size >= config.maxSockets ||
      (perAddress.get(address) ?? 0) >= limitFor(address).sockets
    )
      return refuseUpgrade(socket, 503, "Service Unavailable");
    if (!mayJoin(address))
      return refuseUpgrade(socket, 429, "Too Many Requests");
    wss.handleUpgrade(request, socket, head, (ws) => accept(ws, code, address));
  }

  const ticker = setInterval(() => {
    for (const hall of halls.values()) {
      // What the regulars do in a turn goes out with the turn: one snapshot, not one for each step they take.
      const events = [];
      if (!hall.checking)
        crew?.tick(hall.core, (input) => events.push(...reduce(hall.core, input, config.now())), config.now());
      events.push(...reduce(hall.core, { type: "tick" }, config.now()));
      publishState(hall);
      publishEvents(hall, events);
    }
  }, 1000 / tickHz);
  ticker.unref();

  const rounds = setInterval(() => {
    if (alley.roll()) alleyStale = true;
    for (const hall of halls.values()) offerBowl(hall);
    if (!alleyStale) return;
    alleyStale = false;
    for (const hall of halls.values()) {
      brief(hall);
      alley.remember(hall.code, trace(hall.core));
    }
  }, config.alleyMs);
  rounds.unref();

  const pulse = setInterval(() => {
    forgetQuietAddresses();
    for (const conn of conns) {
      if (!conn.alive) {
        conn.socket.terminate();
        continue;
      }
      conn.alive = false;
      conn.socket.ping();
    }
  }, config.heartbeatMs);
  pulse.unref();

  const stopWeather = config.observeWeather?.(updateWeather);
  let closed = false;
  function shutdown() {
    if (closed) return;
    closed = true;
    delete server[attached];
    clearInterval(ticker);
    clearInterval(pulse);
    clearInterval(rounds);
    stopWeather?.();
    for (const hall of halls.values())
      alley.remember(hall.code, trace(hall.core));
    alley.save();
    server.off("upgrade", onUpgrade);
    for (const seat of seats.values()) clearTimeout(seat.graceTimer);
    for (const conn of conns) {
      clearTimeout(conn.helloTimer);
      conn.seat = null;
      conn.socket.close(closeCodes.goingAway, "closing");
    }
    wss.close();
  }

  server.on("upgrade", onUpgrade);
  server.on("close", shutdown);

  server[attached] = wss;
  return Object.assign(wss, {
    shutdown,
    world: worldNumbers,
    weather: () => config.rules?.sky ?? weather,
    festival: () => ({
      boards: alley.boards(),
      leaderboards: { ...alley.leaderboards(), fireworks: { show: showAround(config.now(), shows), ...alley.fireworks() } },
    }),
    unnote(id) {
      if (!alley.unnote(id)) return false;
      broadcast(toClient.unnote(id));
      alleyStale = true;
      return true;
    },
    stats: () => ({
      rooms: halls.size,
      guests: seats.size,
      ...(crew
        ? {
            regulars: [...halls.values()].reduce(
              (sum, hall) => sum + hall.core.guests.size - peopleIn(hall.core),
              0,
            ),
          }
        : null),
      sockets: conns.size,
    }),
  });
}
