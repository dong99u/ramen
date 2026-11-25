// 깡통차기 (shared/kankeri.js) on the page: the key over the can, 찾았다 over a
// hider the 술래 can see, and what a guest reads of a game that is on: the mark
// they wear (on the name tag and round their feet), the band with the next
// thing to do, its count and its roster, and of each thing that happens the
// sentence, the moment and the stage. Nothing here keeps state.
import { keepIn, running } from "../../shared/game.js";
import { KANKERI, kankeriOf, roleIn } from "../../shared/kankeri.js";
import { KICK_CAN, KINDS } from "../../shared/loose.js";
import { allowed } from "./emote.js";
import { SIZES, afoot, band, chipBanner, countClock, gatheringBanner, gatheringNews, gatheringStep, keptOn, markIn, marksIn, momentOf, news, opener, resultBanner, resultStage, rosterOf, roundClock, stageOf, stoodOn, tellers, watchBanner, winnersOf, wonBy } from "./session.js";
import { named } from "./words.js";

const { circle, pen, ground } = KANKERI;
/** The 술래's side, as the game's result names the winner. */
const SEEKERS = "it";
/** Over the can: where its prompt floats, and what a tap on it means. */
const CAN_AT = [circle.x, KINDS.kick.half * 2 + 0.35, circle.z];
/** The game's words for its gathering (play/session.js). */
const WORDS = {
  name: "깡통차기",
  native: "缶蹴り",
  thing: "깡통",
  place: "원",
  join: { key: "운동장 원에서 E를 누르면 껴요.", touch: "운동장 원의 깡통을 누르면 껴요." },
};
/** The parts of the game, as a guest wears them (play/session.js): the word on the name tag and the side that colours it. */
const ROLES = {
  player: { badge: "참가", side: "wait" },
  it: { badge: "술래", side: "it" },
  hider: { badge: "숨는 중", side: "run" },
  found: { badge: "들킴", side: "alert" },
  caught: { badge: "잡힘", side: "out" },
};
/** Metres from the middle of the circle a guest walks up to before the key is sent. */
const STAND = { join: 1, step: 0.8 };

/** Where a guest at `me` stands to use the can: on the ring `radius` round it, on their own side, facing it. */
function standBy(me, radius) {
  const dx = me.x - circle.x;
  const dz = me.z - circle.z;
  const away = Math.hypot(dx, dz);
  const yaw = Math.atan2(-dx, -dz);
  if (away <= radius) return { x: me.x, z: me.z, yaw };
  return { x: circle.x + (dx / away) * radius, z: circle.z + (dz / away) * radius, yaw };
}

const gameOf = (view) => kankeriOf(view.cart);

/**
 * 깡통차기: the key over the can in its circle. It opens a gathering, joins
 * the one that is open, and starts it early for the guest who opened it.
 */
const open = opener({ kind: "kankeri", icon: "can", words: WORDS, at: CAN_AT, stand: (me) => standBy(me, STAND.join) });

/** 깡통 밟기: the 술래's key over the can once they have called someone out. */
const step = {
  kind: "kankeri_step",
  label: "깡통 밟기",
  icon: "can",
  offer: "place",
  clips: {},
  available: (view) => allowed("kankeri_step", view),
  spots(view) {
    const game = gameOf(view);
    if (!afoot(view) || game?.phase !== "racing" || roleIn(game, view.me.id) !== "it") return [];
    return [
      {
        at: CAN_AT,
        reach: 0.5,
        stand: standBy(view.me, STAND.step),
        status: "깡통을 밟으면 잡아요.",
        detail: "부른 친구가 먼저 차면 놓쳐요.",
        off: allowed("kankeri_step", view),
      },
    ];
  },
  // What happens in a game is told by the game's own events (`newsOf`), never by a `played`.
  line: () => null,
  stage() {},
};

/**
 * 찾았다!: the 술래's key over a hider. It is there only for a hider within
 * reach whom nothing hides (`view.sees`, game.js): a hider behind the shrubs
 * has no prompt to give them away.
 */
const find = {
  kind: "kankeri_find",
  label: "찾았다!",
  icon: "eye",
  offer: "guest",
  lead: true,
  reach: KANKERI.sight,
  game: true,
  clips: {},
  shown(view, target) {
    const game = gameOf(view);
    if (!game || !target || roleIn(game, view.me?.id) !== "it" || roleIn(game, target.id) !== "hider") return false;
    if (game.phase !== "hunting" && game.phase !== "racing") return false;
    return Math.hypot(view.me.x - target.x, view.me.z - target.z) <= KANKERI.sight && (view.sees?.(target) ?? true);
  },
  available: (view, target) => allowed("kankeri_find", view, target, { hands: false }),
  // What happens in a game is told by the game's own events (`newsOf`), never by a `played`.
  line: () => null,
  stage() {},
};

export default [open, find, step];

/**
 * The mark a guest wears while a game is on, { badge, side }: 술래, 숨는 중,
 * 들킴, 잡힘, and 참가 while it gathers; once it is over 승리 for the side
 * that won and the last part of the others, dimmed. Null for a guest who does not play.
 */
export const markOf = (game, id) => markIn(ROLES, game, roleIn(game, id), wonBy(game, id, SEEKERS));
/** The word of that mark, on the name tag. */
export const gameBadge = (game, id) => markOf(game, id)?.badge ?? null;

/** Whether the 술래 `viewer` is not to read where guest `id` is unless they see them: a hider of a game that runs. */
export function hidesFrom(game, viewer, id) {
  if (!running(game) || game.it !== viewer) return false;
  const role = roleIn(game, id);
  return role === "hider" || role === "found";
}

/**
 * Whether the game keeps this guest's feet: "post" (the 술래 counts at the
 * can), "pen" (caught), "ground" (anyone else who plays: on the park's
 * ground, wherever they like on it), or null. The room holds them there too.
 */
export function heldBy(game, id) {
  if (!running(game)) return null;
  const role = roleIn(game, id);
  if (!role) return null;
  if (role === "it" && (game.phase === "counting" || game.phase === "recount")) return "post";
  return role === "caught" ? "pen" : "ground";
}

/** A place kept where the game keeps guest `id`, for their own page: inside the pen, or on the park's ground. */
export const inPen = (pose, game, id) => (roleIn(game, id) === "caught" ? keepIn(pen, pose) : keptOn(ground, pose));

/** Where this guest's own page stands them when the room says it stood them back on the park's ground, or null. */
export const placedBy = (event, myId, pose) => stoodOn(ground, event, myId, pose);

/**
 * What the band reads for a guest in a game, { status, detail }: the one
 * thing to do next, and how. Null for a guest who does not play, and once it is over.
 */
export function nextStep(game, id, { touch = false } = {}) {
  const role = roleIn(game, id);
  if (!role || game.phase === "over") return null;
  const lines = {
    gathering: { player: game.phase === "gathering" ? gatheringStep(game, id, touch, WORDS) : null },
    counting: {
      it: ["술래예요 · 눈을 감고 세는 중", "다 세면 숨은 친구를 찾으러 가요."],
      hider: ["숨으세요!", "술래가 세는 동안 보이지 않는 곳으로. 공원 밖으로는 나갈 수 없어요."],
    },
    hunting: {
      it: ["숨은 친구를 찾아요.", touch ? "보이는 친구 위의 찾았다!를 누르세요." : "8 m 안에서 바라보고 E · 찾았다!"],
      hider: ["들키지 않게 숨어요.", "술래 몰래 깡통을 원 밖으로 차면 잡힌 친구가 풀려나요."],
      caught: ["잡혔어요 · 우리에서 기다려요.", "친구가 깡통을 차 주면 풀려나요."],
    },
    racing: {
      it: ["깡통으로 뛰어요!", touch ? "먼저 깡통 밟기를 눌러야 잡아요." : "먼저 깡통에서 E를 눌러야 잡아요."],
      found: ["들켰어요! 깡통으로 뛰어요.", "술래보다 먼저 깡통을 원 밖으로 차면 살아요."],
      hider: ["들키지 않게 숨어요.", "지금 깡통을 차면 불린 친구도 살아요."],
      caught: ["잡혔어요 · 우리에서 기다려요.", "친구가 깡통을 차 주면 풀려나요."],
    },
    recount: {
      it: ["깡통이 차였어요 · 다시 세는 중", "다 세면 다시 찾으러 가요."],
      hider: ["다시 숨으세요!", "술래가 다섯을 세고 있어요."],
    },
  };
  const [status, detail] = lines[game.phase]?.[role] ?? [];
  return status ? { status, detail } : null;
}

/** How a game ended, as its band and the card of its result say it. */
const ENDED = { caught: "모두 잡혔어요", time: "끝까지 버텼어요" };

/**
 * The band over the scene while a game is on, for the guest `id`, as
 * play/session.js `band` lays it out: { size, title, detail, step, hint,
 * time, dark, leave, roster } or null. `where` is where the guest is: "play"
 * (in the game: the whole band, with `step` and `hint` their next thing to
 * do), "near" (on the park's ground and not in it: who is 술래, the tally and
 * the clock), "far" (anywhere else in the room: a chip that says a game is on
 * in the park). `time` is the seconds that count down, written as the guest
 * reads them; `dark` { count, line } is the 술래's shut eyes; `roster` is
 * every player with their side. `leave` is the guest's 나가기: true while
 * gathering, where a guest can come back, "ask" once the game runs, where
 * they cannot and the key wants a second press, false for a guest who does
 * not play or a result. `last` and `tick` are the last ten seconds of the
 * round's clock (play/session.js `roundClock`). The result
 * (`resultBanner`) is the whole band, with the roster and its winners, for
 * a guest who played or stands by, and a chip for one elsewhere in the room.
 */
export function banner(game, id, { now, names, where = "far", touch = false }) {
  if (!game || game.kind !== "kankeri") return null;
  const role = roleIn(game, id);
  const it = game.it ? named(names, game.it) : null;
  const roster = rosterOf(game, id, names, (player) => markOf(game, player));
  if (game.phase === "over") {
    const { winner, why } = game.result;
    const title = winner === "it" ? (role === "it" ? "술래의 승리!" : `술래 ${it}의 승리!`) : "숨은 쪽의 승리!";
    return resultBanner(WORDS, where, { winner, title, why: ENDED[why], roster });
  }
  if (SIZES[where] === "chip") return chipBanner(game, now, WORDS);
  if (game.phase === "gathering") return gatheringBanner(game, id, { now, touch, roster }, WORDS);
  const hiders = game.players.length - 1;
  const tally = `잡힘 ${game.caught.length}/${hiders}`;
  const counting = game.phase === "counting" || game.phase === "recount";
  const clocked = counting ? countClock(game.until, now) : roundClock(game.endsAt, now);
  const { time } = clocked;
  if (SIZES[where] === "watch") return watchBanner(WORDS, { who: `술래 ${it} · ${tally}`, ...clocked, roster });
  const next = nextStep(game, id, { touch });
  const mine = { step: next?.status ?? null, hint: next?.detail ?? null, ...clocked, leave: "ask", roster };
  if (counting) {
    const again = game.phase === "recount";
    return band("full", {
      ...mine,
      title: role === "it" ? "눈을 감고 세는 중" : `술래 ${it}이 세는 중`,
      detail: again ? "깡통이 차였어요 · 모두 풀려났어요" : tally,
      dark: role === "it" ? { count: time, line: again ? "깡통이 차였어요. 다섯을 다시 세요." : "눈을 감고 열을 세요." } : null,
    });
  }
  return band("full", {
    ...mine,
    title: role === "it" ? "술래예요" : `술래 ${it}`,
    detail: game.phase === "racing" ? `${game.found.map((found) => named(names, found)).join(", ")} 들킴 · ${tally}` : tally,
  });
}

/**
 * The sentence of one thing that happened in a game, { line, toast, shout }
 * or null (play/session.js `tellers`). The gathering, the start and the
 * result are told to every guest of the room; what happens in between is
 * told to those who play, and a guest who does not reads nothing.
 */
function sentenceOf(event, how) {
  const gathered = gatheringNews(event, how, WORDS);
  if (gathered !== undefined) return gathered;
  const { myId, names } = how;
  const who = event.id ? named(names, event.id) : null;
  const mine = event.id === myId;
  const { playing, told, among } = tellers(event, how);
  switch (event.what) {
    case "off":
      if (!playing) return null;
      return told(event.why === "it" ? "술래가 떠나서 이번 판은 없던 일로 해요." : "숨을 친구가 남지 않아 이번 판은 없던 일로 해요.");
    case "start": {
      if (event.it === myId) return told("술래가 됐어요! 눈을 감고 열을 세요.");
      return told(playing ? `${who}이 술래예요. 숨으세요!` : `깡통차기가 시작됐어요. 술래는 ${who}.`);
    }
    case "hunt": {
      const shout = { id: event.id, text: event.again ? "다시 간다!" : "찾으러 간다!" };
      return mine ? told("다 셌어요. 찾으러 가요!", shout) : among("술래가 찾으러 와요!", shout);
    }
    case "found": {
      const shout = { id: event.id, text: `${names.get(event.to) ?? "손님"} 찾았다!` };
      if (event.to === myId) return told("들켰어요! 술래보다 먼저 깡통을 차면 살아요.", shout);
      if (mine) return told(`${named(names, event.to)} 찾았다! 먼저 깡통을 밟으세요.`, shout);
      return among(`술래가 ${named(names, event.to)}을 찾았어요.`, shout);
    }
    case "caught": {
      const list = event.caught.map((id) => named(names, id)).join(", ");
      const shout = { id: event.id, text: "깡통 밟았다!" };
      if (event.caught.includes(myId)) return told("잡혔어요. 친구가 깡통을 차 주면 풀려나요.", shout);
      return mine ? told(`${list}을 잡았어요.`, shout) : among(`${list}이 잡혔어요.`, shout);
    }
    case "kicked": {
      const shout = { id: event.id, text: "깡!" };
      if (mine) return told(event.freed.length ? "깡통을 찼어요! 모두 풀려났어요." : "깡통을 찼어요! 술래가 다시 세요.", shout);
      if (event.freed.includes(myId)) return told(`${who}이 깡통을 차서 풀려났어요. 달아나요!`, shout);
      return among(`${who}이 깡통을 찼어요! 술래는 원에서 다섯을 다시 세요.`, shout);
    }
    case "over": {
      const it = named(names, event.it);
      if (event.winner === "it") return told(event.it === myId ? "모두 잡았어요. 술래의 승리!" : `깡통차기 · 모두 잡혔어요. 술래 ${it}의 승리!`);
      return told("깡통차기 · 끝까지 버텼어요. 숨은 쪽의 승리!");
    }
    default:
      return null;
  }
}

/** Which side won, as the card of a result says it. */
const SIDE_WON = { it: "술래의 승리!", hiders: "숨은 쪽의 승리!" };
/**
 * The moments of the game (play/session.js `momentOf`): a row an event, a
 * cell the reader's part in it. `who` is the guest the event is about and
 * `them` those it was done to, by their names; `seeker` whether the reader is 술래.
 */
const MOMENTS = {
  start: {
    doer: ["start", "내가 술래!", "눈을 감고 열을 세요"],
    player: ({ who }) => ["start", `술래는 ${who}!`, "숨으세요!"],
    watcher: ({ who }) => ["start", "깡통차기 시작!", `술래는 ${who}`],
  },
  hunt: {
    doer: ({ event }) => ["go", event.again ? "다시 간다!" : "찾으러 간다!", "숨은 친구를 찾아요"],
    player: ["go", "술래가 온다!", "들키지 않게 숨어요"],
  },
  found: {
    doer: ({ them }) => ["alarm", `${them} 찾았다!`, "먼저 깡통을 밟으세요"],
    target: ["alarm", "들켰다! 깡통으로!", "술래보다 먼저 차면 살아요"],
    player: ({ them }) => ["alarm", `${them} 들켰다!`, "지금 깡통을 차면 살릴 수 있어요"],
  },
  caught: {
    doer: ({ them }) => ["got", "잡았다!", `${them} · 깡통 밟았다`],
    target: ["caught", "잡혔다!", "친구가 깡통을 차 주면 풀려나요"],
    player: ({ them }) => ["caught", `${them} 잡혔다!`, "깡통을 차면 풀려나요"],
  },
  kicked: {
    doer: ({ event }) => ["freed", "깡!", event.freed.length ? "모두 풀려났어요" : "술래가 다시 세요"],
    target: ({ who }) => ["freed", "풀려났다!", `${who} 님이 깡통을 찼어요 · 달아나요!`],
    player: ({ seeker, who }) => (seeker ? ["alarm", "깡통이 차였다!", "원에서 다섯을 다시 세요"] : ["freed", "깡!", `${who} 님이 깡통을 찼어요`]),
  },
  over: {
    player: ({ seeker, event }) => {
      const won = (event.winner === SEEKERS) === seeker;
      return [won ? "win" : "lose", SIDE_WON[event.winner], `${ENDED[event.why]} · ${won ? "이겼어요" : "졌어요"}`];
    },
    watcher: ({ event }) => ["win", SIDE_WON[event.winner], `깡통차기 · ${ENDED[event.why]}`],
  },
};

/** Who did an event and to whom, with their names (play/session.js `momentOf`): nobody does a result. */
function castOf(event, { names }) {
  const name = (id) => names.get(id) ?? "손님";
  const targets = event.to ? [event.to] : (event.caught ?? event.freed ?? []);
  return { ...(event.what === "over" ? { doers: [] } : null), targets, words: { event, who: event.id ? name(event.id) : null, them: targets.map(name).join(", ") } };
}

const CAN = { x: circle.x, z: circle.z };
const PEN = { x: (pen.minX + pen.maxX) / 2, z: (pen.minZ + pen.maxZ) / 2 };
/**
 * The stages of the game (play/session.js `stageOf`): a "!" over the guest
 * the 술래 calls out, the stamp on the can that whisks the caught into the
 * pen, the kick that bursts the can out of its circle and the pen open, and
 * the result (`resultStage`).
 */
const STAGES = {
  found: ({ id, to }) => [{ fx: "bang", ids: [to] }, { fx: "pulse", ids: [id, to] }],
  caught: ({ id, caught }) => [{ fx: "stomp", id, at: CAN, thing: KICK_CAN }, { fx: "whisk", ids: caught, side: "out" }],
  kicked: ({ freed }) => [{ fx: "flash", mark: "circle", side: "alert" }, { fx: "burst", at: CAN, side: "alert" }, ...(freed.length ? [{ fx: "burst", at: PEN, side: "run" }, { fx: "hop", ids: freed }] : [])],
  over: (event) => resultStage(event, winnersOf(event, SEEKERS), PEN),
};

/** The game's chalk (play/session.js `marksIn`): the circle the can stands in and the pen beside it. */
const PLACES = [
  { id: "circle", shape: "ring", at: CAN, radius: circle.radius },
  { id: "pen", shape: "box", box: pen },
];
/** The pen: there while it is empty, bright once someone waits in it. */
const penLit = (game) => ["out", game.caught.length ? "bright" : "soft"];
/**
 * How the chalk is lit while a game runs: the circle in the 술래's colour
 * while they count at it, in the hiders' while it is theirs to kick, and
 * beating yellow while someone called out races the 술래 to it.
 */
const LIT = {
  counting: (game) => ({ circle: ["it", "lit", true], pen: penLit(game) }),
  recount: (game) => ({ circle: ["it", "lit", true], pen: penLit(game) }),
  hunting: (game) => ({ circle: ["run", "lit"], pen: penLit(game) }),
  racing: (game) => ({ circle: ["alert", "bright", true], pen: penLit(game) }),
};
/** The game's marks on the ground right now (play/session.js `marksIn`). */
export const marksOf = (game) => marksIn(game, PLACES, LIT);

/**
 * What a guest reads and sees of one thing that happened in a game (a
 * `game` event of the room), as play/session.js `news` lays it out:
 * { line, toast, shout, moment, stage } or null. `line` goes to the live
 * region, and over the scene as well when `toast`; `shout` { id, text } is a
 * bubble over that guest's head, there for anyone who looks; `moment`
 * { tone, title, sub, sound } is the card over the middle of the screen, for
 * a guest who plays and, of the start and the result, one who stands by
 * (`how.where`); `stage` is what the world does, the same on every page.
 * `how.game` is the session as the snapshot has it.
 */
export const newsOf = (event, how) => (event.game === "kankeri" ? news(sentenceOf(event, how), momentOf(MOMENTS, event, how, castOf(event, how)), stageOf(STAGES, event)) : null);
