import contract from "./contract.json" with { type: "json" };
import { cleanLine, graphemes } from "./chat.js";
import { dishIds } from "./dishes.js";
import { NOTE, cleanNote, readAffiliation } from "./festival.js";
import { presetIds } from "./fireworks.js";
import { demaePublic, readSoup } from "./demae.js";
import { CALLS } from "./game.js";
import { GOLDFISH, readCatch } from "./goldfish.js";
import { readShots } from "./shooting.js";
import { readFloor } from "./jump.js";
import { things } from "./loose.js";
import { plays } from "./play.js";
import { readSeals } from "./rally.js";
import { guestActions, phrases } from "./room-core.js";
import { readVisit } from "./visit.js";

export { phrases, guestActions };

export const protocolVersion = 1;
export const tickHz = 12;
export const roomPath = "/room";
export const defaultName = "손님";

export const limits = Object.freeze({
  messageBytes: 1024,
  nameLength: 12,
  rawNameLength: 96,
  graphemeUnits: 12,
  coordinate: 500,
  roomCodeLength: 24,
  cartNumber: 999,
  pick: 63,
});

export const closeCodes = Object.freeze({
  goingAway: 1001,
  flood: 1008,
  tooBig: 1009,
  helloTimeout: 4000,
  replaced: 4001,
  bye: 4002,
  full: 4003,
});

const { body: bodies, scarf: scarves } = contract.guestLooks;
const stoolCount = contract.world.stoolCount;
const roomCodePattern = new RegExp(`^[a-z0-9-]{1,${limits.roomCodeLength}}$`);
const tokenPattern = /^[A-Za-z0-9_-]{16,64}$/;
const idPattern = /^[a-z0-9]{8,16}$/;

const ok = (msg) => ({ ok: true, msg });
const bad = (code) => ({ ok: false, code });
const isRecord = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isCoordinate = (value) =>
  Number.isFinite(value) && Math.abs(value) <= limits.coordinate;
const isStool = (value) =>
  Number.isInteger(value) && value >= 0 && value < stoolCount;
const isPick = (value) =>
  Number.isInteger(value) && value >= 0 && value <= limits.pick;
const milli = (value) => Math.round(value * 1000) / 1000;
const wrapYaw = (yaw) => Math.atan2(Math.sin(yaw), Math.cos(yaw));

export function parseRoomCode(value) {
  if (typeof value !== "string") return null;
  const code = value.trim().toLowerCase();
  return roomCodePattern.test(code) ? code : null;
}

export function roomCodeFor(value) {
  if (typeof value !== "string") return null;
  const name = value.normalize("NFC").replace(/\s+/gu, " ").trim().toLowerCase();
  if (!name) return null;
  return parseRoomCode(name) ?? "r-" + hash(name).toString(36);
}

export function cleanName(value) {
  const text = value
    .normalize("NFC")
    .replace(/[\s\p{Z}]+/gu, " ")
    .replace(/[\p{Cc}\p{Cs}\p{Co}\p{Cn}]/gu, "")
    .replace(/(?!\u200d)\p{Cf}/gu, "")
    .replace(/ +/g, " ")
    .trim();
  const visible = graphemes(text)
    .filter((part) => part.length <= limits.graphemeUnits)
    .slice(0, limits.nameLength)
    .join("")
    .trim();
  return visible || defaultName;
}

const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";

export function randomText(length) {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1)
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function cleanLook(value, seed) {
  const h = hash(seed);
  return {
    body: bodies.includes(value?.body) ? value.body : bodies[h % bodies.length],
    scarf: scarves.includes(value?.scarf)
      ? value.scarf
      : scarves[(h >>> 8) % scarves.length],
    // 단골 도장: a guest whose stamp card is full wears a ★ on the name tag.
    ...(value?.star === true ? { star: true } : {}),
    // 고슈인: a guest whose 고슈인초 was once full wears its red seal on the name tag.
    ...(value?.seal === true ? { seal: true } : {}),
  };
}

function parseSpot(value) {
  if (!isRecord(value)) return null;
  if (!isCoordinate(value.x) || !isCoordinate(value.z)) return null;
  if (!Number.isFinite(value.yaw)) return null;
  return { x: value.x, z: value.z, yaw: wrapYaw(value.yaw) };
}

function parseCarry(value) {
  if (!isRecord(value)) return null;
  const visit = readVisit(value.visit);
  if (!visit) return null;
  if (value.stool !== null && value.stool !== undefined && !isStool(value.stool))
    return null;
  return { stool: value.stool ?? null, visit };
}

const parsers = {
  hello(raw) {
    if (raw.v !== undefined && raw.v !== protocolVersion) return bad("version");
    if (typeof raw.token !== "string" || !tokenPattern.test(raw.token))
      return bad("token");
    if (raw.name !== undefined && typeof raw.name !== "string")
      return bad("name");
    if ((raw.name?.length ?? 0) > limits.rawNameLength) return bad("name");
    if (raw.look !== undefined && !isRecord(raw.look)) return bad("look");
    if (raw.id !== undefined && !(typeof raw.id === "string" && idPattern.test(raw.id)))
      return bad("id");
    const at = raw.at === undefined ? null : parseSpot(raw.at);
    if (raw.at !== undefined && !at) return bad("at");
    const carry = raw.carry === undefined ? null : parseCarry(raw.carry);
    if (raw.carry !== undefined && !carry) return bad("carry");
    if (raw.adopt !== undefined && typeof raw.adopt !== "boolean")
      return bad("adopt");
    if (raw.calm !== undefined && typeof raw.calm !== "boolean") return bad("calm");
    // 소속 is optional: anything that is not one of the campuses and classes is no 소속 at all.
    const aff = readAffiliation(raw.aff);
    // 고슈인: the stands this guest's book already has, by id. A stand this build does not know is passed over.
    const seals = raw.seals === undefined ? [] : readSeals(raw.seals);
    if (!seals) return bad("seals");
    return ok({
      type: "hello",
      token: raw.token,
      id: raw.id ?? null,
      name: cleanName(raw.name ?? ""),
      look: cleanLook(raw.look, raw.token),
      at,
      carry,
      adopt: raw.adopt === true,
      ...(raw.calm ? { calm: true } : {}),
      ...(aff ? { aff } : {}),
      ...(seals.length ? { seals } : {}),
    });
  },

  move(raw) {
    if (!isCoordinate(raw.x) || !isCoordinate(raw.z)) return bad("position");
    if (!Number.isFinite(raw.yaw)) return bad("yaw");
    if (typeof raw.moving !== "boolean") return bad("moving");
    if (raw.t !== undefined && !Number.isFinite(raw.t)) return bad("time");
    if (raw.run !== undefined && typeof raw.run !== "boolean") return bad("run");
    const floor = raw.floor === undefined ? 0 : readFloor(raw.floor);
    if (floor === null) return bad("floor");
    return ok({
      type: "move",
      x: raw.x,
      z: raw.z,
      yaw: wrapYaw(raw.yaw),
      moving: raw.moving,
      t: raw.t ?? null,
      // 달리기: only a guest who is moving runs, and a page from before it never says so.
      ...(raw.run && raw.moving ? { run: true } : {}),
      // 점프: what the feet stand on, from the ground up to the highest top a guest can reach.
      ...(floor ? { floor } : {}),
    });
  },

  /** 시선: whole steps to the side and up or down. The room holds them to what a neck can do. */
  gaze(raw) {
    if (!Number.isInteger(raw.yaw) || !Number.isInteger(raw.pitch))
      return bad("gaze");
    return ok({ type: "gaze", yaw: raw.yaw, pitch: raw.pitch });
  },

  act(raw) {
    if (!guestActions.includes(raw.action)) return bad("action");
    const msg = { type: "act", action: raw.action };
    if (raw.action === "sit") {
      if (raw.stool !== undefined && raw.stool !== null && !isStool(raw.stool))
        return bad("stool");
      msg.stool = raw.stool ?? null;
    }
    if (raw.action === "choose") {
      if (!dishIds.includes(raw.dish)) return bad("dish");
      msg.dish = raw.dish;
    }
    return ok(msg);
  },

  /** One of the greetings by number, or, with no `phrase`, a typed line in `text`. */
  say(raw) {
    if (raw.phrase === undefined && typeof raw.text === "string") {
      const text = cleanLine(raw.text);
      return text ? ok({ type: "say", text }) : bad("empty");
    }
    if (!Number.isInteger(raw.phrase) || !(raw.phrase in phrases))
      return bad("phrase");
    return ok({ type: "say", phrase: raw.phrase });
  },

  /**
   * 놀이: a kind from the play table, at another guest when the kind takes one,
   * with the kind's own choice in `pick`. A kind the server starts cannot be sent.
   */
  play(raw) {
    const known = typeof raw.kind === "string" && Object.hasOwn(plays, raw.kind);
    const rule = known ? plays[raw.kind] : null;
    if (!rule || rule.auto) return bad("kind");
    const msg = { type: "play", kind: raw.kind };
    if (rule.target?.guest) {
      if (typeof raw.target !== "string" || !idPattern.test(raw.target))
        return bad("target");
      msg.target = raw.target;
    }
    if (raw.pick !== undefined) {
      if (!isPick(raw.pick)) return bad("pick");
      msg.pick = raw.pick;
    }
    return ok(msg);
  },

  /** To request `n`: yes or no from the guest who was asked, or a secret pick once it is on. Never both. */
  answer(raw) {
    if (!Number.isSafeInteger(raw.n) || raw.n < 1) return bad("answer");
    if (typeof raw.yes === "boolean" && raw.pick === undefined)
      return ok({ type: "answer", n: raw.n, yes: raw.yes });
    if (raw.yes === undefined && isPick(raw.pick))
      return ok({ type: "answer", n: raw.n, pick: raw.pick });
    return bad("answer");
  },

  /** 장난 받지 않기, on or off. */
  calm(raw) {
    return typeof raw.on === "boolean"
      ? ok({ type: "calm", on: raw.on })
      : bad("calm");
  },

  /** 단골 도장: the stamp card has just filled. It only ever turns the ★ on. */
  star() {
    return ok({ type: "star" });
  },

  /** 놀이터 놀이: a key of the game's band (shared/game.js): the guest is out of the game on the field (`leave`), its host starts the gathering (`start`) or calls the game back to it (`regather`), or the guest shouts `what` across the field (`call`). A page from before the shouts never sends one. */
  game(raw) {
    if (raw.action === "call") return typeof raw.what === "string" && Object.hasOwn(CALLS, raw.what) ? ok({ type: "game", action: "call", what: raw.what }) : bad("game");
    return ["leave", "start", "regather"].includes(raw.action) ? ok({ type: "game", action: raw.action }) : bad("game");
  },

  /** To another cart of the guest's own chain, by its number; or, with `open`, to one with a stool to sit on. Never by a room code. */
  go(raw) {
    if (raw.open === true && raw.cart === undefined)
      return ok({ type: "go", open: true, cart: null });
    const known =
      raw.open === undefined &&
      Number.isInteger(raw.cart) &&
      raw.cart >= 1 &&
      raw.cart <= limits.cartNumber;
    return known ? ok({ type: "go", open: false, cart: raw.cart }) : bad("cart");
  },

  /** 후기 판과 소원 판: a note for one board, its text cleaned as the alley keeps it, on paper of colour `tint`. */
  note(raw) {
    if (!NOTE.boards.includes(raw.board)) return bad("board");
    if (typeof raw.text !== "string") return bad("text");
    const text = cleanNote(raw.text);
    if (!text) return bad("empty");
    if (raw.tint !== undefined && !(Number.isInteger(raw.tint) && raw.tint >= 0 && raw.tint < NOTE.tints))
      return bad("tint");
    return ok({ type: "note", board: raw.board, text, tint: raw.tint ?? 0 });
  },

  /** 불꽃놀이: one firework of a preset, launched in the show that is on. */
  firework(raw) {
    return presetIds.includes(raw.preset) ? ok({ type: "firework", preset: raw.preset }) : bad("preset");
  },

  /** 금붕어 뜨기: what one round caught, by kind, and how long it lasted. The room judges whether it could be. */
  goldfish(raw) {
    const caught = readCatch(raw.caught);
    if (!caught) return bad("caught");
    if (!Number.isInteger(raw.ms) || raw.ms < 0 || raw.ms > GOLDFISH.roundMs + GOLDFISH.slackMs) return bad("ms");
    return ok({ type: "goldfish", caught, ms: raw.ms });
  },

  /** 데마에: the soup left in the bowl the guest hands over, 0 to 100. The room knows the time and the way, and judges whether it could be. */
  demae(raw) {
    const soup = readSoup(raw.soup);
    return soup === null ? bad("soup") : ok({ type: "demae", soup });
  },

  /** 사격: the corks of one round, each with when it was fired and the prize it knocked down. The room judges whether it could be. */
  shooting(raw) {
    const shots = readShots(raw.shots);
    return shots ? ok({ type: "shooting", shots }) : bad("shots");
  },

  /**
   * 굴러다니는 것: where the page that is moving thing `id` has it now, and with
   * `rest` that it has come to lie still there. The room judges whether it
   * could be (shared/loose.js `whyNotMove`).
   */
  loose(raw) {
    if (typeof raw.id !== "string" || !Object.hasOwn(things, raw.id)) return bad("thing");
    if (!Array.isArray(raw.at) || raw.at.length !== 3 || !raw.at.every(isCoordinate)) return bad("position");
    const turn = Array.isArray(raw.rot) && raw.rot.length === 4 && raw.rot.every(Number.isFinite) ? Math.hypot(...raw.rot) : 0;
    if (!(turn > 0.5 && turn < 2)) return bad("rotation");
    if (raw.rest !== undefined && typeof raw.rest !== "boolean") return bad("rest");
    return ok({
      type: "loose",
      id: raw.id,
      at: [...raw.at],
      rot: raw.rot.map((part) => part / turn),
      ...(raw.rest ? { rest: true } : {}),
    });
  },

  ping(raw) {
    if (raw.t !== undefined && !Number.isFinite(raw.t)) return bad("ping");
    return ok({ type: "ping", t: raw.t ?? 0 });
  },

  bye() {
    return ok({ type: "bye" });
  },
};

export function readClientMessage(value) {
  if (!isRecord(value)) return bad("shape");
  if (typeof value.type !== "string" || !Object.hasOwn(parsers, value.type))
    return bad("type");
  return parsers[value.type](value);
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

function toBytes(raw) {
  if (typeof raw === "string") return encoder.encode(raw);
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  return ArrayBuffer.isView(raw) ? raw : null;
}

export function parseClientMessage(raw) {
  if (typeof raw === "string" && raw.length > limits.messageBytes)
    return bad("too-big");
  const bytes = toBytes(raw);
  if (!bytes) return bad("shape");
  if (bytes.byteLength > limits.messageBytes) return bad("too-big");
  let value;
  try {
    value = JSON.parse(typeof raw === "string" ? raw : decoder.decode(bytes));
  } catch {
    return bad("json");
  }
  return readClientMessage(value);
}

export function parseServerMessage(raw) {
  try {
    const value = JSON.parse(
      typeof raw === "string" ? raw : decoder.decode(toBytes(raw)),
    );
    return isRecord(value) && typeof value.type === "string" ? value : null;
  } catch {
    return null;
  }
}

export const inputFor = {
  hello: (msg, id) => ({
    type: "join",
    id,
    name: msg.name,
    look: msg.look,
    at: msg.at,
    carry: msg.carry,
    ...(msg.calm ? { calm: true } : {}),
    ...(msg.aff ? { aff: msg.aff } : {}),
    ...(msg.seals ? { seals: msg.seals } : {}),
  }),
  move: (msg, id, at) => ({
    type: "move",
    id,
    x: msg.x,
    z: msg.z,
    yaw: msg.yaw,
    moving: msg.moving,
    at,
    ...(msg.run ? { run: true } : {}),
    ...(msg.floor ? { floor: msg.floor } : {}),
  }),
  play: (msg, id) => ({
    type: "play",
    id,
    kind: msg.kind,
    target: msg.target,
    pick: msg.pick,
  }),
  answer: (msg, id) => ({ type: "answer", id, n: msg.n, yes: msg.yes, pick: msg.pick }),
  calm: (msg, id) => ({ type: "calm", id, on: msg.on }),
  loose: (msg, id) => ({
    type: "loose",
    id,
    thing: msg.id,
    at: msg.at,
    rot: msg.rot,
    ...(msg.rest ? { rest: true } : {}),
  }),
  star: (msg, id) => ({ type: "star", id }),
  game: (msg, id) => ({ type: "game", id, action: msg.action, ...(msg.what ? { what: msg.what } : null) }),
  gaze: (msg, id) => ({ type: "gaze", id, yaw: msg.yaw, pitch: msg.pitch }),
  act: (msg, id) => ({
    type: "act",
    id,
    action: msg.action,
    stool: msg.stool,
    dish: msg.dish,
  }),
  say: (msg, id) =>
    msg.text === undefined
      ? { type: "say", id, phrase: msg.phrase }
      : { type: "say", id, text: msg.text },
};

export function createClockGap({ drift = 0.25, snap = 500 } = {}) {
  let gap = null;
  return (sample) => {
    gap =
      gap === null || sample - gap > snap
        ? sample
        : Math.min(sample, gap + drift);
    return gap;
  };
}

export const poseTime = (msg, now, gapOf) =>
  msg.t === null ? now : msg.t + gapOf(now - msg.t);

/**
 * The kinds of a room's table that a guest can send. A room says which it
 * takes in its welcome (`plays`), so a page never sends one its room would not
 * know, and offers only those: the room client hands the list on as
 * `client.rules.kinds`.
 */
export const sendable = (table) =>
  Object.keys(table).filter((kind) => !table[kind].auto);

/** What a room of the first play round takes: it did not say. */
export const firstPlayKinds = Object.freeze([
  "clap",
  "bow",
  "laugh",
  "rub_hands",
  "highfive",
]);

/** The rules of the park's games a page plays by and teaches by, beside the two of ケイドロ that were always told. */
const gamePublic = [
  "kankeriStepReach",
  "kankeriAimMs",
  "darumaTouchReach",
  "gameRunSpeed",
  "dashMs",
  "dashTimes",
  "dashRestMs",
  // 놀이 방법 (src/play/guide.js): the times a game's card says are this room's.
  "kankeriCountMs",
  "kankeriRecountMs",
  "kankeriRoundMs",
  "darumaReadyMs",
  "darumaRoundMs",
  "keidoroCountMs",
  "keidoroSafeMs",
  "keidoroRoundMs",
  "beigomaThrowMs",
  "beigomaBattleMs",
  "beigomaThrowReach",
];

export const publicRules = ({
  cookMs,
  serveMs,
  greetMs,
  biteMs,
  sayMs,
  capacity,
  lineMax,
  callMs,
  holdMs,
  askMs,
  pickMs,
  rapLeadMs,
  tellMs,
  canMs,
  catMs,
  cat,
  goldfishRestMs,
  keidoroReach,
  keidoroFreeReach,
  ...rest
}) => ({
  cookMs,
  serveMs,
  greetMs,
  biteMs,
  sayMs,
  capacity,
  lineMax,
  callMs,
  holdMs,
  askMs,
  pickMs,
  rapLeadMs,
  tellMs,
  canMs,
  catMs,
  cat,
  goldfishRestMs,
  // ケイドロ: a page says 잡았다 and 풀어 주기 within the reaches its room judges by.
  keidoroReach,
  keidoroFreeReach,
  // 놀이터 놀이: what else a page does by the rule its room judges by (the body on the can, the eyes on a hider, a hand on the 술래's back). A room from before them says none.
  ...Object.fromEntries(gamePublic.filter((name) => rest[name] !== undefined).map((name) => [name, rest[name]])),
  // 데마에: a page spills its soup by the rates its room judges by (shared/demae.js). A room from before the delivery says none.
  ...Object.fromEntries(demaePublic.filter((name) => rest[name] !== undefined).map((name) => [name, rest[name]])),
});

export const toClient = {
  welcome: ({ id, room, resumed, moved, went, rules, plays, loose, state, alley = null }) => ({
    type: "welcome",
    v: protocolVersion,
    id,
    room,
    resumed,
    moved,
    ...(went ? { went } : {}),
    rules: publicRules(rules),
    ...(plays ? { plays } : {}),
    // 굴러다니는 것: the loose things this room keeps, so a page reports no thing its room would not know.
    ...(loose ? { loose } : {}),
    serverTime: state.serverTime,
    alley,
    state,
  }),
  state: (state) => ({ type: "state", state }),
  alley: (alley) => ({ type: "alley", alley }),
  event: (event) => ({ type: "event", event }),
  pong: (t, serverTime) => ({ type: "pong", t, serverTime }),
  /** A note was put up on a board of the alley, or taken down: told to every cart, since the boards are the alley's. */
  note: (note) => ({ type: "note", note }),
  unnote: (id) => ({ type: "unnote", id }),
  /** 불꽃놀이: a guest's firework, told to every cart, with the show's tally after it ({ tag, n } rows). */
  firework: (launch, rows) => ({ type: "firework", launch, rows }),
  /** A festival game's standings tonight changed (alley.js `score`): told to every cart. */
  board: (game, standings) => ({ type: "board", game, standings }),
  error: (code) => ({ type: "error", code }),
};

export const toServer = {
  hello: ({ name, look, token, id, at, carry, adopt, calm, aff, seals }) => ({
    type: "hello",
    v: protocolVersion,
    name,
    look,
    token,
    ...(id ? { id } : {}),
    ...(at ? { at } : {}),
    ...(carry ? { carry } : {}),
    ...(adopt ? { adopt } : {}),
    ...(calm ? { calm: true } : {}),
    ...(aff ? { aff } : {}),
    ...(seals?.length ? { seals } : {}),
  }),
  move: ({ x, z, yaw, moving, running, floor, t }) => ({
    type: "move",
    x,
    z,
    yaw,
    moving,
    t,
    ...(running ? { run: true } : {}),
    ...(floor ? { floor } : {}),
  }),
  /** `play("clap")`, `play("highfive", { target: id })`, and `pick` where the kind takes a choice. */
  play: (kind, { target, pick } = {}) => ({
    type: "play",
    kind,
    ...(target ? { target } : {}),
    ...(pick === undefined ? {} : { pick }),
  }),
  /** `reply` is yes or no to request `n`, or a number: the secret pick. */
  answer: (n, reply) =>
    typeof reply === "boolean"
      ? { type: "answer", n, yes: reply }
      : { type: "answer", n, pick: reply },
  calm: (on) => ({ type: "calm", on }),
  star: () => ({ type: "star" }),
  leaveGame: () => ({ type: "game", action: "leave" }),
  startGame: () => ({ type: "game", action: "start" }),
  regatherGame: () => ({ type: "game", action: "regather" }),
  /** 외침: a shout across the field, by its name in shared/game.js `CALLS`. */
  callGame: (what) => ({ type: "game", action: "call", what }),
  gaze: ({ yaw, pitch }) => ({ type: "gaze", yaw, pitch }),
  act: (action, payload = {}) => ({ type: "act", action, ...payload }),
  /** `said` is a greeting's number, or a string for a typed line. */
  say: (said) =>
    typeof said === "string" ? { type: "say", text: said } : { type: "say", phrase: said },
  /** `{ cart: 2 }` for that cart of the chain, `{ open: true }` for one with a stool to sit on. */
  go: ({ cart, open }) => (open ? { type: "go", open: true } : { type: "go", cart }),
  note: (board, text, tint = 0) => ({ type: "note", board, text, tint }),
  firework: (preset) => ({ type: "firework", preset }),
  goldfish: (caught, ms) => ({ type: "goldfish", caught, ms }),
  shooting: (shots) => ({ type: "shooting", shots }),
  demae: (soup) => ({ type: "demae", soup }),
  /** Where this page has the loose thing `id` it is moving, to the millimetre, and whether it lies still. */
  loose: (id, { at, rot, rest }) => ({
    type: "loose",
    id,
    at: at.map(milli),
    rot: rot.map(milli),
    ...(rest ? { rest: true } : {}),
  }),
  ping: (t) => ({ type: "ping", t }),
  bye: () => ({ type: "bye" }),
};

export function socketUrl(address, room) {
  const url = new URL(address);
  url.protocol = { "https:": "wss:", "http:": "ws:" }[url.protocol] ?? url.protocol;
  url.hash = "";
  if (room) url.searchParams.set("room", room);
  return url.href;
}

export const roomUrl = (page, room) => socketUrl(new URL(roomPath, page), room);
