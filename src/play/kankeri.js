// 깡통차기 (shared/kankeri.js) on the page: the key over the can, what the
// 술래 does with their body (a hider they keep their eyes on is called out:
// `AIMS`; their body on the can is a foot on it: `CONTACTS`), and what a
// guest reads of a game that is on: the mark
// they wear (on the name tag and round their feet), the band with the next
// thing to do, its count and its roster, and of each thing that happens the
// sentence, the moment and the stage. Nothing here keeps state.
import { keepIn, running } from "../../shared/game.js";
import { KANKERI, kankeriOf, roleIn } from "../../shared/kankeri.js";
import { CALLS } from "../../shared/game.js";
import { KICK_CAN, KINDS } from "../../shared/loose.js";
import { allowed } from "./emote.js";
import { briefOf, commonFirsts, minutes, ruled, seconds } from "./guide.js";
import { SESSION_MOMENTS, SIZES, band, chipBanner, countClock, gatheringBanner, gatheringNews, keptOn, markIn, marksIn, momentOf, news, opener, regatherStage, resultBanner, resultStage, rosterOf, roundClock, stageOf, stoodOn, tellers, toucher, watchBanner, winnersOf, wonBy } from "./session.js";
import { named } from "./words.js";

const { circle, pen, ground } = KANKERI;
/** The 술래's side, as the game's result names the winner. */
const SEEKERS = "it";
/** Over the can: where its prompt floats, and what a tap on it means. */
const CAN_AT = [circle.x, KINDS.kick.half * 2 + 0.35, circle.z];
/** The game's words for its gathering (play/session.js). */
export const WORDS = {
  name: "깡통차기",
  native: "缶蹴り",
  thing: "깡통",
  place: "원",
  join: { key: "운동장 원에서 E를 누르면 껴요.", touch: "운동장 원의 깡통을 누르면 껴요." },
};
/** The parts of the game, as a guest wears them (play/session.js): the word on the name tag and the side that colours it. */
export const ROLES = {
  player: { badge: "참가", side: "wait" },
  it: { badge: "술래", side: "it" },
  hider: { badge: "숨는 중", side: "run" },
  found: { badge: "들킴", side: "alert" },
  caught: { badge: "잡힘", side: "out" },
};
/** Metres from the middle of the circle a guest walks up to before the key is sent. */
const STAND = { join: 1 };

/**
 * 놀이 방법 (play/guide.js): the game in plain words, with the numbers of the
 * room it is played in (`rules`: its welcome's, or the game's own).
 */
export function guideOf(rules = null) {
  const count = seconds(ruled(rules, "kankeriCountMs", KANKERI.countMs));
  const recount = seconds(ruled(rules, "kankeriRecountMs", KANKERI.recountMs));
  const round = minutes(ruled(rules, "kankeriRoundMs", KANKERI.roundMs));
  const shown = seconds(CALLS.taunt.showMs);
  const run = { key: "Shift로 달리고 C로 대시해요. 깡통은 달려가 몸으로 차요.", touch: "막대를 끝까지 밀어 달리고 바람 버튼으로 대시해요. 깡통은 달려가 몸으로 차요." };
  return {
    intro: "술래 몰래 깡통을 차서 친구를 구하는 숨바꼭질 · 일본의 缶蹴り",
    steps: [
      { icon: "hide", title: "숨어요", text: `술래가 눈을 감고 ${count}초를 세요. 그동안 술래 눈에 안 띄는 곳에 숨어요.` },
      { icon: "eye", title: "술래가 찾아요", text: `술래가 ${KANKERI.sight} m 안에서 보이는 친구를 잠깐 바라보면 "찾았다!" 불린 거예요.` },
      { icon: "can", title: "깡통으로 달려요", text: "불려도 아직 잡힌 게 아니에요. 술래가 먼저 깡통에 닿으면 우리에 갇혀요." },
      { icon: "unlock", title: "깡통을 차면 모두 풀려나요", text: `달려가 깡통을 원 밖으로 차면 갇힌 친구가 다 풀려나고, 술래는 ${recount}초를 다시 세요.` },
    ],
    win: { it: "술래는 숨은 친구를 모두 우리에 넣으면 이겨요.", hiders: `숨은 쪽은 ${round}분 동안 한 명이라도 버티면 이겨요.` },
    roles: {
      player: { goal: "친구가 모이면 연 손님이 시작해요.", watch: "시작하면 방이 술래 한 명을 뽑아요.", how: { key: "깡통 앞에서 E로 끼고, X로 나가요.", touch: "깡통을 눌러 끼고, 띠의 나가기로 나가요." } },
      it: {
        goal: "숨은 친구를 찾아 부르고, 깡통을 밟아 모두 잡아요.",
        watch: "깡통에서 멀어지면 숨은 친구가 와서 차 버려요.",
        how: { key: "보이는 친구를 잠깐 바라보면 찾았다! 그다음 깡통으로 달려가 부딪혀요.", touch: "화면을 끌어 보이는 친구를 바라보면 찾았다! 그다음 깡통으로 달려가 부딪혀요." },
      },
      hider: { goal: "들키지 않고 버티거나, 깡통을 차서 잡힌 친구를 구해요.", watch: "술래가 바라보면 발밑의 고리가 차올라요. 다 차기 전에 가려진 곳으로!", how: run },
      found: { goal: "술래보다 먼저 깡통을 원 밖으로 차요.", watch: "술래가 먼저 깡통에 닿으면 우리에 갇혀요.", how: run },
      caught: {
        goal: "친구가 깡통을 차 주면 풀려나요. 그동안 친구를 도와요.",
        watch: "우리 밖으로는 걸어 나갈 수 없어요.",
        how: { key: "띠의 살려 줘, 저기 있어 키로 친구에게 알려요.", touch: "살려 줘, 저기 있어 버튼으로 친구에게 알려요." },
      },
    },
    firsts: {
      ...commonFirsts(rules),
      found: "들켰어요! 아직 잡힌 게 아니에요. 술래보다 먼저 깡통을 원 밖으로 차면 살아요.",
      caught: "잡혔어요. 친구가 깡통을 차면 풀려나요. 살려 줘와 저기 있어로 친구를 도와요.",
      freed: "풀려났어요! 술래가 다시 세는 동안 얼른 숨어요.",
      call: `여기야로 술래를 꾀어낼 수 있어요. 대신 술래에게 내 자리가 ${shown}초 동안 보여요.`,
    },
  };
}
/** The guide with the game's own numbers. */
export const GUIDE = guideOf();

/** The situation of the game's own a guest is in, for the line they read the first time (play/guide.js `SITUATIONS`): called out. */
export const situationOf = (game, id) => (roleIn(game, id) === "found" ? "found" : null);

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

/** 찾았다! and 깡통 밟기, and the two that tell the room whom the 술래 looks at: no key does them. The page says them by the 술래's eyes (`AIMS`) and body (`CONTACTS`). */
const aim = toucher({ kind: "kankeri_aim", label: "바라보기", icon: "eye" });
const drop = toucher({ kind: "kankeri_drop", label: "눈 떼기", icon: "eye" });
const find = toucher({ kind: "kankeri_find", label: "찾았다!", icon: "eye" });
const step = toucher({ kind: "kankeri_step", label: "깡통 밟기", icon: "can" });

/** The hiders of a hunt, as the snapshot has them: whom the 술래 may look at. */
const hidersOf = (view) => {
  const game = gameOf(view);
  return game ? view.cart.guests.filter((guest) => roleIn(game, guest.id) === "hider") : [];
};

/**
 * 바라보고 부르기 (play/session.js `aimStep`): the 술래 calls out a hider by
 * keeping their eyes on them, within sight and with nothing between, for as
 * long as the room's rule says. A hider who gets behind something meanwhile
 * is let go.
 */
export const AIMS = [{ kind: "kankeri_find", begin: "kankeri_aim", drop: "kankeri_drop", metres: KANKERI.sight, ms: (view) => view.rules?.kankeriAimMs ?? KANKERI.aimMs, targets: hidersOf }];

/**
 * 몸으로 하는 판정 (play/session.js `touching`): the 술래's body on the can,
 * once someone is called out, is a foot on it. Run into, it is a step;
 * come down on out of a jump, a stomp out of the air (`lands`). Before
 * anyone is called the kind's own condition keeps it unsaid, and the can
 * the 술래 brushes only goes back to its circle (shared/kankeri.js `moved`).
 */
export const CONTACTS = [{ kind: "kankeri_step", metres: (view) => view.rules?.kankeriStepReach ?? KANKERI.stepReach, lands: true, targets: (view) => (gameOf(view)?.phase === "racing" ? [CAN] : []) }];

/**
 * The hider the 술래 has their eyes on, as every page but the 술래's own
 * draws it (theirs fills by its own clock, game.js): { id, fill }, 0..1 how
 * far the ring round them has filled at `now` (server ms), or null.
 */
export function aimOf(game, now, rules = null) {
  if (!game?.aim || !running(game)) return null;
  return { id: game.aim.id, fill: Math.max(0, Math.min(1, (now - game.aim.since) / (rules?.kankeriAimMs ?? KANKERI.aimMs))) };
}

export default [open, aim, drop, find, step];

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
export function nextStep(game, id) {
  const role = roleIn(game, id);
  if (!role || game.phase === "over") return null;
  // The 술래's eyes are on this hider: there is a moment to get behind something.
  if (role === "hider" && game.aim?.id === id) return { status: "술래가 보고 있어요!", detail: "가려진 곳으로 몸을 숨기면 불리지 않아요." };
  const lines = {
    counting: {
      it: ["술래예요 · 눈을 감고 세는 중", "다 세면 숨은 친구를 찾으러 가요."],
      hider: ["숨으세요!", "술래가 세는 동안 보이지 않는 곳으로. 공원 밖으로는 나갈 수 없어요."],
    },
    hunting: {
      it: ["숨은 친구를 찾아요.", `보이는 친구를 ${KANKERI.sight} m 안에서 잠깐 바라보면 찾았다!`],
      hider: ["들키지 않게 숨어요.", "술래 몰래 깡통을 원 밖으로 차면 잡힌 친구가 풀려나요."],
      caught: ["잡혔어요 · 우리에서 친구를 도와요.", "살려 줘로 친구를 부르고, 저기 있어로 술래 자리를 알려 줘요."],
    },
    racing: {
      it: ["깡통으로 뛰어요!", "깡통에 부딪히면 밟아요. 뛰어올라 내려서면 더 세게!"],
      found: ["들켰어요! 깡통으로 뛰어요.", "술래보다 먼저 깡통을 원 밖으로 차면 살아요."],
      hider: ["들키지 않게 숨어요.", "지금 깡통을 차면 불린 친구도 살아요."],
      caught: ["잡혔어요 · 우리에서 친구를 도와요.", "살려 줘로 친구를 부르고, 저기 있어로 술래 자리를 알려 줘요."],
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
export function banner(game, id, { now, names, where = "far", touch = false, rules = null }) {
  if (!game || game.kind !== "kankeri") return null;
  const role = roleIn(game, id);
  const it = game.it ? named(names, game.it) : null;
  const roster = rosterOf(game, id, names, (player) => markOf(game, player));
  if (game.phase === "over") {
    const { winner, why } = game.result;
    const title = winner === "it" ? (role === "it" ? "술래의 승리!" : `술래 ${it}의 승리!`) : "숨은 쪽의 승리!";
    return resultBanner(WORDS, where, { winner, title, why: ENDED[why], roster });
  }
  if (SIZES[where] === "chip") return chipBanner(game, WORDS);
  if (game.phase === "gathering") return gatheringBanner(game, id, { now, roster }, WORDS);
  const hiders = game.players.length - 1;
  const tally = `잡힘 ${game.caught.length}/${hiders}`;
  const counting = game.phase === "counting" || game.phase === "recount";
  const clocked = counting ? countClock(game.until, now) : roundClock(game.endsAt, now);
  const { time } = clocked;
  if (SIZES[where] === "watch") return watchBanner(WORDS, { who: `술래 ${it} · ${tally}`, ...clocked, roster });
  const next = nextStep(game, id);
  const mine = { step: next?.status ?? null, hint: next?.detail ?? null, ...clocked, leave: "ask", roster };
  if (counting) {
    const again = game.phase === "recount";
    return band("full", {
      ...mine,
      // The count in is when a guest reads what their part is: not the count after a kick, which they have played up to.
      brief: again ? null : briefOf(guideOf(rules), ROLES, role, touch),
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
      if (mine) return told(`${named(names, event.to)} 찾았다! 먼저 깡통으로 달려가 밟으세요.`, shout);
      return among(`술래가 ${named(names, event.to)}을 찾았어요.`, shout);
    }
    case "caught": {
      const list = event.caught.map((id) => named(names, id)).join(", ");
      const shout = { id: event.id, text: event.perfect ? "쾅! 밟았다!" : "깡통 밟았다!" };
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
  ...SESSION_MOMENTS,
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
    doer: ({ them }) => ["alarm", `${them} 찾았다!`, "깡통으로 달려가 밟아요"],
    target: ["alarm", "들켰다! 깡통으로!", "술래보다 먼저 차면 살아요"],
    player: ({ them }) => ["alarm", `${them} 들켰다!`, "지금 깡통을 차면 살릴 수 있어요"],
  },
  caught: {
    doer: ({ them, event }) => ["got", event.perfect ? "완벽한 밟기!" : "잡았다!", `${them} · 깡통 밟았다`],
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
 * pen (a slam when the 술래 came down on it out of a jump), the kick that bursts the can out of its circle and the pen open, and
 * the result (`resultStage`).
 */
const STAGES = {
  regather: (event) => regatherStage(event, PEN),
  found: ({ id, to }) => [{ fx: "bang", ids: [to] }, { fx: "pulse", ids: [id, to] }],
  caught: ({ id, caught, perfect }) => [perfect ? { fx: "slam", id, at: CAN, thing: KICK_CAN } : { fx: "stomp", id, at: CAN, thing: KICK_CAN }, { fx: "whisk", ids: caught, side: "out" }],
  kicked: ({ freed }) => [{ fx: "flash", mark: "circle", side: "alert" }, { fx: "burst", at: CAN, side: "alert" }, ...(freed.length ? [{ fx: "burst", at: PEN, side: "run" }, { fx: "hop", ids: freed }] : [])],
  over: (event) => resultStage(event, winnersOf(event, SEEKERS), PEN),
};

/** What the game's shouts are about (play/session.js `callNews`): the pen, its mark on the ground, and a hider's own word for a taunt: it gives away where they hide. */
export const CALLING = { box: PEN, mark: "pen", words: { taunt: { label: "여기야", shout: "여기야!" } } };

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
