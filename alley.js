import { createHmac, randomBytes } from "node:crypto";
import {
  accessSync,
  constants,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { dishIds } from "./shared/dishes.js";
import { graphemes } from "./shared/chat.js";
import { NOTE, kstDate, kstDay, readNote } from "./shared/festival.js";
import { readTally as readFireworks, seoulClock, tallyRows } from "./shared/fireworks.js";
import { addRound, rankOf, readTally, standings } from "./shared/leaderboard.js";
import { readTrace } from "./shared/room-core.js";

const hour = 3600000;
const seoulOffset = 9 * hour;

/** Nights change at `rolloverHour` o'clock in Seoul, which keeps no summer time, so this is plain arithmetic. */
export const nightOf = (now, rolloverHour = 6) =>
  Math.floor((now + seoulOffset - rolloverHour * hour) / (24 * hour));

const secretBytes = 32;
const ownerOnly = { mode: 0o600 };

/**
 * The secret carts are named with in the saved file. Room codes are short enough
 * to try one by one, so a plain hash of a code would give it away to anyone who
 * reads that file. The secret is kept beside it in a file of its own; whoever
 * holds both can still test a guess, because the server itself has to find a
 * cart's trace again by its code.
 */
function readSecret(file) {
  if (!file) return randomBytes(secretBytes);
  const path = join(dirname(file), "alley.key");
  try {
    const kept = Buffer.from(readFileSync(path, "utf8").trim(), "base64url");
    if (kept.length >= secretBytes) return kept;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const secret = randomBytes(secretBytes);
  writeFileSync(path, secret.toString("base64url") + "\n", ownerOnly);
  return secret;
}

export const defaultAlley = Object.freeze({
  file: null,
  now: Date.now,
  saveMs: 2000,
  rolloverHour: 6,
  freshMs: 10 * 60000,
  recentBowls: 32,
  keptCarts: 300,
});

const isCount = (value) => Number.isInteger(value) && value >= 0;
const isBare = (trace) =>
  trace.stack === 0 && !trace.told && !trace.last && trace.left.length === 0 && !trace.kept;

/** The notes of each board as a file kept them: well formed and not too old, oldest first, at most `NOTE.keep`. */
function readNotes(value, now) {
  const notes = Object.fromEntries(NOTE.boards.map((board) => [board, []]));
  for (const board of NOTE.boards) {
    const kept = Array.isArray(value?.[board]) ? value[board] : [];
    notes[board] = kept
      .map(readNote)
      .filter((note) => note && note.board === board && now - note.at < NOTE.keepMs)
      .sort((a, b) => a.at - b.at)
      .slice(-NOTE.keep);
  }
  return notes;
}

function readMemory(value, night, now) {
  const memory = {
    night,
    bowls: 0,
    yesterday: 0,
    dishes: {},
    recent: [],
    carts: new Map(),
    notes: readNotes(value?.notes, now),
    fireworks: readFireworks(value?.fireworks, kstDay(now)),
    games: {},
  };
  if (!value || typeof value !== "object" || !Number.isInteger(value.night))
    return memory;
  memory.night = value.night;
  if (isCount(value.yesterday)) memory.yesterday = value.yesterday;
  for (const dish of dishIds) {
    const count = value.dishes?.[dish];
    if (isCount(count) && count > 0) memory.dishes[dish] = count;
  }
  memory.bowls = Object.values(memory.dishes).reduce((sum, n) => sum + n, 0);
  for (const bowl of Array.isArray(value.recent) ? value.recent : []) {
    if (!dishIds.includes(bowl?.dish) || !Number.isFinite(bowl.at)) continue;
    if (typeof bowl.cart !== "string") continue;
    memory.recent.push({ dish: bowl.dish, at: bowl.at, cart: bowl.cart });
  }
  for (const [game, kept] of Object.entries(value.games ?? {}))
    if (/^[a-z]{1,16}$/.test(game)) memory.games[game] = readTally(kept);
  for (const [key, kept] of Object.entries(value.carts ?? {})) {
    const trace = readTrace(kept);
    if (trace && !isBare(trace)) memory.carts.set(key, trace);
  }
  return memory;
}

/**
 * The alley's small memory: bowls served tonight, the bowls emptied most recently and
 * what each cart keeps while nobody is in it. With a `file` it is saved there, a little
 * after each change, by writing a temporary file and renaming it over the old one.
 */
export function createAlley(options = {}) {
  const config = { ...defaultAlley, ...options };
  const { file } = config;
  const tonight = () => nightOf(config.now(), config.rolloverHour);
  let dirty = false;
  let failing = false;
  let timer = null;

  function load() {
    if (!file) return null;
    try {
      mkdirSync(dirname(file), { recursive: true });
      accessSync(dirname(file), constants.W_OK);
    } catch {
      throw Error("DATA_DIR에 쓸 수 없습니다: " + dirname(file));
    }
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
    try {
      return JSON.parse(text);
    } catch {
      console.warn("골목 기록을 읽지 못해 새로 시작합니다: " + file);
      return null;
    }
  }

  const memory = readMemory(load(), tonight(), config.now());
  /** 후기와 소원: who wrote how many notes tonight and when they last wrote on each board, by the guest's token. Never saved. */
  const writers = new Map();
  /** 불꽃놀이: the guests who launched in a show, by token, so each launches once. Never saved. */
  const launchers = new Map();
  const secret = readSecret(file);
  /** Carts are remembered under this instead of their code, so the saved file names no room. */
  const cartKey = (code) =>
    createHmac("sha256", secret).update(code).digest("base64url").slice(0, 16);

  function save() {
    clearTimeout(timer);
    timer = null;
    if (!file || !dirty) return;
    const text = JSON.stringify({
      v: 1,
      night: memory.night,
      yesterday: memory.yesterday,
      dishes: memory.dishes,
      recent: memory.recent,
      carts: Object.fromEntries(memory.carts),
      notes: memory.notes,
      fireworks: memory.fireworks,
      games: memory.games,
    });
    try {
      writeFileSync(file + ".tmp", text, ownerOnly);
      renameSync(file + ".tmp", file);
      dirty = failing = false;
    } catch (error) {
      // The game goes on from memory; the next change tries the disk again.
      if (!failing) console.error("골목 기록을 저장하지 못했습니다: " + error.message);
      failing = true;
    }
  }

  function touch() {
    dirty = true;
    if (!file || timer) return;
    timer = setTimeout(save, config.saveMs);
    timer.unref();
  }

  function roll() {
    const night = tonight();
    if (night === memory.night) return false;
    memory.yesterday = night === memory.night + 1 ? memory.bowls : 0;
    Object.assign(memory, { night, bowls: 0, dishes: {}, games: {} });
    memory.carts.clear();
    writers.clear();
    touch();
    return true;
  }

  /** Takes down the notes that are older than the boards keep them. */
  function prune() {
    const oldest = config.now() - NOTE.keepMs;
    for (const board of NOTE.boards) {
      const kept = memory.notes[board].filter((note) => note.at > oldest);
      if (kept.length === memory.notes[board].length) continue;
      memory.notes[board] = kept;
      touch();
    }
  }

  function top() {
    const [first, second] = Object.entries(memory.dishes).sort(
      (a, b) => b[1] - a[1],
    );
    if (!first || first[1] === second?.[1]) return null;
    return { dish: first[0], count: first[1] };
  }

  roll();

  return {
    roll,
    served(dish) {
      memory.dishes[dish] = (memory.dishes[dish] ?? 0) + 1;
      memory.bowls += 1;
      touch();
    },
    finished(dish, code, at) {
      memory.recent.push({ dish, at, cart: cartKey(code) });
      while (memory.recent.length > config.recentBowls) memory.recent.shift();
      touch();
    },
    facts: () => ({
      night: memory.night,
      bowls: memory.bowls,
      yesterday: memory.yesterday,
      top: top(),
    }),
    /** The freshest bowl emptied at some other cart after `after`, without saying which cart. */
    borrow(code, after = -Infinity) {
      const here = cartKey(code);
      const oldest = Math.max(after, config.now() - config.freshMs);
      for (let n = memory.recent.length - 1; n >= 0; n -= 1) {
        const { dish, at, cart } = memory.recent[n];
        if (cart !== here && at > oldest) return { dish, at };
      }
      return null;
    },
    remember(code, trace) {
      const key = cartKey(code);
      const before = memory.carts.get(key);
      if (isBare(trace)) {
        if (before && memory.carts.delete(key)) touch();
        return;
      }
      if (before && JSON.stringify(before) === JSON.stringify(trace)) return;
      memory.carts.delete(key);
      memory.carts.set(key, trace);
      if (memory.carts.size > config.keptCarts)
        memory.carts.delete(memory.carts.keys().next().value);
      touch();
    },
    recall: (code) => memory.carts.get(cartKey(code)) ?? null,
    /**
     * 후기 판과 소원 판: puts up a note for the guest whose token is `writer`.
     * A review needs a bowl the room counted (`bowls`, `dish`). Answers
     * { note } or { reason, wait? }: "noBowl", "tooSoon" (one per board every
     * `NOTE.gapMs`) or "tooMany" (`NOTE.perNight` a night).
     */
    write({ board, text, tint = 0, name, tag = null, bowls = 0, dish = null, writer }) {
      prune();
      if (board === "review" && !(bowls >= 1 && dishIds.includes(dish))) return { reason: "noBowl" };
      const now = config.now();
      const night = tonight();
      const kept = writers.get(writer);
      const mine = kept?.night === night ? kept : { night, count: 0, at: {} };
      if (mine.count >= NOTE.perNight) return { reason: "tooMany" };
      const wait = (mine.at[board] ?? -Infinity) + NOTE.gapMs - now;
      if (wait > 0) return { reason: "tooSoon", wait };
      const note = {
        id: randomBytes(6).toString("base64url"),
        board,
        text,
        name,
        tag,
        ...(board === "review" ? { bowls, dish } : null),
        tint,
        at: now,
      };
      const list = memory.notes[board];
      list.push(note);
      while (list.length > NOTE.keep) list.shift();
      writers.set(writer, { night, count: mine.count + 1, at: { ...mine.at, [board]: now } });
      touch();
      return { note: { ...note } };
    },
    /** Every board's notes, newest first. */
    boards() {
      prune();
      return Object.fromEntries(
        NOTE.boards.map((board) => [board, memory.notes[board].map((note) => ({ ...note })).reverse()]),
      );
    },
    /** Takes a note down by its id: true when there was one. */
    unnote(id) {
      for (const board of NOTE.boards) {
        const list = memory.notes[board];
        const at = list.findIndex((note) => note.id === id);
        if (at < 0) continue;
        list.splice(at, 1);
        touch();
        return true;
      }
      return false;
    },
    /**
     * 불꽃놀이: the guest whose token is `launcher` launches in the show that
     * started at `show`, for their 소속 `tag` (null counts in no tally).
     * Answers { n, rows } with `n` the launches of the show so far and `rows`
     * its tally, or { reason: "again" } for a guest who already launched in it.
     */
    launch({ show, tag = null, launcher }) {
      const today = kstDay(config.now());
      if (memory.fireworks.day !== today) {
        memory.fireworks = { day: today, shows: {} };
        launchers.clear();
      }
      const done = launchers.get(show) ?? new Set();
      if (done.has(launcher)) return { reason: "again" };
      done.add(launcher);
      launchers.set(show, done);
      const kept = (memory.fireworks.shows[show] ??= { launches: 0, tally: {} });
      kept.launches += 1;
      if (tag) kept.tally[tag] = (kept.tally[tag] ?? 0) + 1;
      touch();
      return { n: kept.launches, rows: tallyRows(kept.tally) };
    },
    /** Today's shows in Seoul, earliest first: { date, shows: [{ start, at, launches, rows }] }. */
    fireworks() {
      const today = kstDay(config.now());
      const shows = memory.fireworks.day === today ? memory.fireworks.shows : {};
      return {
        date: kstDate(today),
        shows: Object.entries(shows)
          .map(([start, kept]) => ({ start: Number(start), at: seoulClock(Number(start)), launches: kept.launches, rows: tallyRows(kept.tally) }))
          .sort((a, b) => a.start - b.start),
      };
    },
    /** The newest short review of the last `NOTE.quoteMs`, for the owner to pass on: { text, bowls }, or null. */
    quote() {
      const since = config.now() - NOTE.quoteMs;
      for (let n = memory.notes.review.length - 1; n >= 0; n -= 1) {
        const { text, bowls, at } = memory.notes.review[n];
        if (at < since) return null;
        if (graphemes(text).length <= NOTE.quoteLength) return { text, bowls };
      }
      return null;
    },
    /**
     * 반 순위: one round of a festival game (`game`, "goldfish") for the
     * class `aff`, worth `points`, tonight. Answers the class's `rank` and
     * the game's new `standings`.
     */
    score(game, aff, points) {
      roll();
      memory.games[game] ??= {};
      addRound(memory.games[game], aff, points);
      touch();
      const now = standings(memory.games[game]);
      return { rank: rankOf(now, aff), standings: now };
    },
    /** Tonight's standings of every festival game anyone played, by game. */
    leaderboards() {
      roll();
      return Object.fromEntries(
        Object.entries(memory.games)
          .filter(([, tally]) => Object.keys(tally).length > 0)
          .map(([game, tally]) => [game, standings(tally)]),
      );
    },
    save,
  };
}
