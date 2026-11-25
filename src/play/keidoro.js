// ケイドロ (shared/keidoro.js) on the page: the key at the jail's gate, what
// the bodies do by touching (a police guest who runs into a thief has caught
// them, a thief who runs into the jail's side lets it out: `CONTACTS`), and
// what a guest reads of a game that is on: the mark they wear (on the name tag
// and round their feet), the band with the next thing to do, its count and its
// roster, and of each thing that happens the sentence, the moment and the
// stage. Nothing here keeps state.
import { CALLS, itsOf, keepIn, running } from "../../shared/game.js";
import { KEIDORO, freeOf, fromJail, keidoroOf, roleIn, safeUntil, thievesOf } from "../../shared/keidoro.js";
import { allowed } from "./emote.js";
import { briefOf, commonFirsts, minutes, ruled, seconds } from "./guide.js";
import { BODY } from "./staging.js";
import { SESSION_MOMENTS, SIZES, band, chipBanner, countClock, gatheringBanner, gatheringNews, keptOn, markIn, marksIn, momentOf, news, opener, regatherStage, resultBanner, resultStage, rosterOf, roundClock, secondsTo, stageOf, stoodOn, tellers, toucher, watchBanner, winnersOf, wonBy } from "./session.js";
import { named } from "./words.js";

const { jail, gate, ground } = KEIDORO;
const NAME = "케이도로";
/** The police's side, as the game's result names the winner. */
const SEEKERS = "police";
/** The game's words for its gathering (play/session.js). */
export const WORDS = {
  name: NAME,
  native: "ケイドロ, 경찰과 도둑",
  thing: "감옥",
  place: "감옥",
  join: { key: "운동장의 분필 감옥에서 E를 누르면 껴요.", touch: "운동장의 분필 감옥을 누르면 껴요." },
};
/**
 * The parts of the game, as a guest wears them (play/session.js): the word on
 * the name tag and the side that colours it. `safe` is a thief who was just
 * let out, whose word is the seconds they still cannot be caught for.
 */
export const ROLES = {
  player: { badge: "참가", side: "wait" },
  police: { badge: "경찰", side: "it" },
  thief: { badge: "도둑", side: "run" },
  safe: { badge: "무적", side: "alert" },
  jailed: { badge: "잡힘", side: "out" },
};

/**
 * 놀이 방법 (play/guide.js): the game in plain words, with the numbers of the
 * room it is played in (`rules`: its welcome's, or the game's own).
 */
export function guideOf(rules = null) {
  const count = seconds(ruled(rules, "keidoroCountMs", KEIDORO.countMs));
  const safe = seconds(ruled(rules, "keidoroSafeMs", KEIDORO.safeMs));
  const round = minutes(ruled(rules, "keidoroRoundMs", KEIDORO.roundMs));
  const shown = seconds(CALLS.taunt.showMs);
  const run = { key: "Shift로 달리고 C로 대시해요. 감옥의 금에는 달려가 몸으로 부딪혀요.", touch: "막대를 끝까지 밀어 달리고 바람 버튼으로 대시해요. 감옥의 금에는 달려가 부딪혀요." };
  return {
    intro: "경찰과 도둑으로 나뉘는 술래잡기 · 일본의 ケイドロ",
    steps: [
      { icon: "team", title: "경찰과 도둑으로 나뉘어요", text: "시작하면 방이 경찰을 뽑아요. 나머지는 모두 도둑이에요." },
      { icon: "run", title: "도둑은 달아나요", text: `경찰이 감옥에서 눈을 감고 ${count}초를 세요. 그동안 공원 안으로 흩어져요.` },
      { icon: "siren", title: "몸이 닿으면 잡혀요", text: "경찰이 도둑에게 달려가 부딪히면 그 도둑은 분필 감옥에 갇혀요." },
      { icon: "unlock", title: "감옥에 부딪히면 풀려나요", text: `잡히지 않은 도둑이 감옥의 금에 달려가 부딪히면 모두 풀려나고, ${safe}초 동안 잡히지 않아요.` },
    ],
    win: { police: "경찰은 도둑이 모두 한꺼번에 감옥에 있으면 이겨요.", thieves: `도둑은 ${round}분 동안 한 명이라도 남으면 이겨요.` },
    roles: {
      player: { goal: "친구가 모이면 연 손님이 시작해요.", watch: "시작하면 방이 경찰을 뽑고 나머지는 도둑이에요.", how: { key: "감옥 앞에서 E로 끼고, X로 나가요.", touch: "감옥을 눌러 끼고, 띠의 나가기로 나가요." } },
      police: {
        goal: "도둑을 모두 감옥에 넣어요.",
        watch: "감옥을 비워 두면 다른 도둑이 와서 풀어 줘요.",
        how: { key: "도둑에게 달려가 몸으로 부딪혀요. Shift로 달리고 C로 대시해요.", touch: "도둑에게 달려가 몸으로 부딪혀요. 막대를 끝까지 밀어 달리고 바람 버튼으로 대시해요." },
      },
      thief: { goal: "잡히지 않고 버티고, 잡힌 친구를 풀어 줘요.", watch: "경찰의 몸에 닿으면 잡혀요. 풀어 주는 사람은 무적이 아니에요.", how: run },
      safe: { goal: "풀려났어요. 지금 멀리 달아나요!", watch: `${safe}초가 지나면 다시 잡힐 수 있어요.`, how: run },
      jailed: {
        goal: "친구가 감옥의 금에 부딪히면 풀려나요. 그동안 친구를 도와요.",
        watch: "감옥 밖으로는 걸어 나갈 수 없어요.",
        how: { key: "띠의 살려 줘, 저기 있어 키로 친구에게 알려요.", touch: "살려 줘, 저기 있어 버튼으로 친구에게 알려요." },
      },
    },
    firsts: {
      ...commonFirsts(rules),
      caught: "잡혔어요. 친구가 감옥의 금에 부딪히면 풀려나요. 살려 줘와 저기 있어로 친구를 도와요.",
      freed: `풀려났어요! ${safe}초 동안은 잡히지 않아요. 그사이에 멀리 달아나요.`,
      call: `메롱으로 경찰을 놀릴 수 있어요. 대신 경찰에게 내 자리가 ${shown}초 동안 보여요.`,
    },
  };
}
/** The guide with the game's own numbers. */
export const GUIDE = guideOf();

/** The situation of the game's own a guest is in, for the line they read the first time (play/guide.js `SITUATIONS`): just let out. */
export const situationOf = (game, id, now) => (roleIn(game, id) === "thief" && running(game) && safeUntil(game, id) > now ? "freed" : null);
/** Over the middle of the jail, at the height of a hand: where the prompt of the place floats, and what a tap on it means. */
const JAIL_AT = [(jail.minX + jail.maxX) / 2, 1.1, (jail.minZ + jail.maxZ) / 2];
/** Metres from the gate a guest walks up to before the key is sent. */
const STAND = 0.9;

/** The reaches as the room of this page has them (its welcome's rules), or the game's own. */
const reachOf = (view) => view.rules?.keidoroReach ?? KEIDORO.reach;
const freeReachOf = (view) => view.rules?.keidoroFreeReach ?? KEIDORO.freeReach;

/** Where a guest at `me` stands to use the gate: within `STAND` of it, on their own side, facing the jail. */
function standBy(me) {
  const dx = me.x - gate.x;
  const dz = me.z - gate.z;
  const away = Math.hypot(dx, dz);
  const yaw = Math.atan2((jail.minX + jail.maxX) / 2 - me.x, (jail.minZ + jail.maxZ) / 2 - me.z);
  if (away <= STAND) return { x: me.x, z: me.z, yaw };
  return { x: gate.x + (dx / away) * STAND, z: gate.z + (dz / away) * STAND, yaw };
}

const gameOf = (view) => keidoroOf(view.cart);
/** The names of the police, as a banner has room for them. */
const policeNames = (game, names) => itsOf(game).map((id) => names.get(id) ?? "손님").join(", ");
/** Whole seconds a thief who was let out still cannot be caught for: 0 once they can. */
const safeSeconds = (game, id, now) => secondsTo(safeUntil(game, id), now);

/** ケイドロ: the key at the jail's gate. It opens a gathering, joins the one that is open, and starts it early for the guest who opened it. */
const open = opener({ kind: "keidoro", icon: "eye", words: WORDS, at: JAIL_AT, stand: standBy });

/** The place of the jail nearest { x, z }: on its line, or where they stand once they are over it. */
const edgeOf = ({ x, z }) => {
  const kept = keepIn(jail, { x, z }, 0);
  return { x: kept.x, z: kept.z };
};

/** 잡았다! and 풀어 주기: no key does them. The page says them when the bodies touch (`CONTACTS`). */
const seize = toucher({ kind: "keidoro_catch", label: "잡았다!", icon: "highfive" });
const release = toucher({ kind: "keidoro_free", label: "풀어 주기", icon: "highfive" });

/**
 * 몸으로 하는 판정 (play/session.js `touching`): a police guest's body on a
 * thief's is 잡았다, and a free thief's body on the jail's line is 풀어 주기.
 * Who may and when is each kind's own condition (shared/keidoro.js); a thief
 * who was just let out is not touched until their time is up, so a police
 * guest who stands beside the jail does not take them straight back. The
 * jail has to be run into (`enters`): a thief who waits on its line lets
 * out nobody the police bring, until they step off and run in again.
 */
export const CONTACTS = [
  { kind: "keidoro_catch", metres: reachOf, targets: (view) => (gameOf(view)?.phase === "chase" ? view.cart.guests.filter((guest) => roleIn(gameOf(view), guest.id) === "thief") : []) },
  { kind: "keidoro_free", metres: freeReachOf, enters: true, targets: (view) => (gameOf(view)?.phase === "chase" ? [edgeOf(view.me)] : []) },
];

export default [open, seize, release];

/**
 * The mark a guest wears while a game is on, { badge, side }: 경찰, 도둑,
 * 잡힘, and 참가 while it gathers. A thief who was just let out wears the
 * seconds they still cannot be caught for, which is how the police read it.
 * Once it is over, 승리 for the side that won and the last part of the
 * others, dimmed. Null for a guest who does not play.
 */
export function markOf(game, id, now = 0) {
  const role = roleIn(game, id);
  const safe = role === "thief" && running(game) ? safeSeconds(game, id, now) : 0;
  const mark = markIn(ROLES, game, safe > 0 ? "safe" : role, wonBy(game, id, SEEKERS));
  return safe > 0 && mark ? { ...mark, badge: `${mark.badge} ${safe}` } : mark;
}
/** The word of that mark, on the name tag. */
export const gameBadge = (game, id, now) => markOf(game, id, now)?.badge ?? null;

/** Whether the police guest `viewer` is not to read where guest `id` is unless they see them: a thief who is free. */
export function hidesFrom(game, viewer, id) {
  return running(game) && roleIn(game, viewer) === "police" && roleIn(game, id) === "thief";
}

/**
 * Whether the game keeps this guest's feet: "post" (a police guest who
 * counts, where the room stood them), "pen" (a thief in the jail), "ground"
 * (anyone else who plays: on the park's ground, wherever they like on it), or
 * null. The room holds them there too.
 */
export function heldBy(game, id) {
  if (!running(game)) return null;
  const role = roleIn(game, id);
  if (!role) return null;
  if (role === "police" && game.phase === "counting") return "post";
  return role === "jailed" ? "pen" : "ground";
}

/** A place kept where the game keeps guest `id`, for their own page: inside the jail, or on the park's ground. */
export const inPen = (pose, game, id) => (roleIn(game, id) === "jailed" ? keepIn(jail, pose) : keptOn(ground, pose));

/** Where this guest's own page stands them when the room says it stood them back on the park's ground, or null. */
export const placedBy = (event, myId, pose) => stoodOn(ground, event, myId, pose);

/**
 * What the band reads for a guest in a game, { status, detail }: the one
 * thing to do next, and how. Null for a guest who does not play, and once it is over.
 */
export function nextStep(game, id, { now = 0 } = {}) {
  const role = roleIn(game, id);
  if (!role || game.phase === "over") return null;
  const lines = {
    counting: {
      police: ["경찰이에요 · 눈을 감고 세는 중", "다 세면 도둑을 잡으러 가요."],
      thief: ["경찰이 세는 동안 멀리 가요.", "공원 밖으로는 나갈 수 없어요."],
    },
    chase: {
      police: ["도둑을 잡아요.", "도둑에게 달려가 부딪히면 잡아요."],
      thief:
        game.phase === "chase" && safeSeconds(game, id, now) > 0
          ? ["풀려났어요 · 달아나요!", "잠깐은 잡히지 않아요. 그사이에 멀리 가요."]
          : game.jailed?.length
            ? ["친구가 잡혀 있어요.", "감옥의 금으로 달려가 부딪히면 모두 풀려나요."]
            : ["경찰을 피해 달아나요.", "경찰의 몸에 닿으면 잡혀요. 잡힌 친구는 감옥에 부딪혀 풀어 줘요."],
      jailed: ["감옥에서 친구를 도와요.", "살려 줘로 친구를 부르고, 저기 있어로 경찰 자리를 알려 줘요."],
    },
  };
  const [status, detail] = lines[game.phase]?.[role] ?? [];
  return status ? { status, detail } : null;
}

const SIDE = { police: "경찰이에요", thief: "도둑이에요", jailed: "잡혔어요" };
/** Which side won, as the band and the card of a result say it. */
const SIDE_WON = { police: "경찰의 승리!", thieves: "도둑의 승리!" };
/** How a game ended, as its band and the card of its result say it. */
const ENDED = { caught: "도둑이 모두 잡혔어요", time: "끝까지 달아났어요" };

/**
 * The band over the scene while a game is on, for the guest `id` who is
 * `where`: { size, title, detail, step, hint, time, dark, leave, roster,
 * result } or null, as play/kankeri.js `banner` gives it. A player's band
 * says whose side they are on, how many thieves are free out of all, and the
 * time left; `dark` is a police guest's shut eyes.
 */
export function banner(game, id, { now, names, where = "far", touch = false, rules = null }) {
  if (!game || game.kind !== "keidoro") return null;
  const role = roleIn(game, id);
  const roster = rosterOf(game, id, names, (player) => markOf(game, player, now));
  if (game.phase === "over") {
    const { winner, why } = game.result;
    return resultBanner(WORDS, where, { winner, title: SIDE_WON[winner], why: ENDED[why], roster });
  }
  if (SIZES[where] === "chip") return chipBanner(game, WORDS);
  if (game.phase === "gathering") return gatheringBanner(game, id, { now, roster }, WORDS);
  const counting = game.phase === "counting";
  const clocked = counting ? countClock(game.until, now) : roundClock(game.endsAt, now);
  const { time } = clocked;
  const tally = `남은 도둑 ${freeOf(game).length}/${thievesOf(game).length}`;
  if (SIZES[where] === "watch") return watchBanner(WORDS, { who: `경찰 ${itsOf(game).length}명 · ${tally}`, ...clocked, roster });
  const next = nextStep(game, id, { now });
  const mine = { step: next?.status ?? null, hint: next?.detail ?? null, ...clocked, leave: "ask", roster };
  if (counting) {
    const police = role === "police";
    return band("full", {
      ...mine,
      title: police ? "눈을 감고 세는 중" : "도둑이에요 · 달아나요!",
      detail: police ? "도둑이 달아나고 있어요" : `경찰 ${policeNames(game, names)} · 세는 중`,
      dark: police ? { count: time, line: "경찰이에요. 눈을 감고 열을 세요." } : null,
      // The count is when a guest reads what their part is.
      brief: briefOf(guideOf(rules), ROLES, role, touch),
    });
  }
  const safe = role === "thief" ? safeSeconds(game, id, now) : 0;
  return band("full", { ...mine, title: SIDE[role], detail: safe > 0 ? `${tally} · 무적 ${safe}초` : tally });
}

/** The sentence of one thing that happened in a game, { line, toast, shout } or null (play/session.js `tellers`). */
function sentenceOf(event, how) {
  const gathered = gatheringNews(event, how, WORDS);
  if (gathered !== undefined) return gathered;
  const { myId, names, game = null } = how;
  const who = event.id ? named(names, event.id) : null;
  const mine = event.id === myId;
  const { playing, told, among } = tellers(event, how);
  const police = (event.its ?? (game ? itsOf(game) : [])).includes(myId);
  switch (event.what) {
    case "off":
      if (!playing) return null;
      return told(event.why === "it" ? "경찰이 모두 떠나서 이번 판은 없던 일로 해요." : "도둑이 남지 않아 이번 판은 없던 일로 해요.");
    case "start": {
      if (police) return told("경찰이 됐어요! 눈을 감고 열을 세요.");
      const list = event.its.map((id) => named(names, id)).join(", ");
      return told(playing ? `도둑이에요! 경찰은 ${list}. 달아나요!` : `${NAME}가 시작됐어요. 경찰은 ${list}.`);
    }
    case "chase":
      return police ? told("다 셌어요. 도둑을 잡으러 가요!") : among("경찰이 잡으러 와요!");
    case "caught": {
      const shout = { id: event.id, text: `${names.get(event.to) ?? "손님"} 잡았다!` };
      const left = event.free > 0 ? ` 남은 도둑 ${event.free}명` : "";
      if (event.to === myId) return told("잡혔어요! 친구가 감옥에 닿으면 풀려나요.", shout);
      if (mine) return told(`${named(names, event.to)}을 잡았어요.${left}`, shout);
      return among(`${named(names, event.to)}이 잡혔어요.${left}`, shout);
    }
    case "freed": {
      const shout = { id: event.id, text: "풀어 줬다!" };
      if (mine) return told(`잡힌 친구 ${event.freed.length}명을 풀어 줬어요!`, shout);
      if (event.freed.includes(myId)) return told(`${who}이 풀어 줬어요. 잠깐은 잡히지 않아요. 달아나요!`, shout);
      return among(`${who}이 잡힌 도둑을 모두 풀어 줬어요!`, shout);
    }
    case "over":
      if (event.winner === "police") return told(police ? "도둑을 모두 잡았어요. 경찰의 승리!" : `${NAME} · 도둑이 모두 잡혔어요. 경찰의 승리!`);
      return told(`${NAME} · 끝까지 달아났어요. 도둑의 승리!`);
    default:
      return null;
  }
}

/**
 * The moments of the game (play/session.js `momentOf`): a row an event, a
 * cell the reader's part in it. `who` is the guest the event is about,
 * `them` those it was done to and `police` the police, by their names;
 * `left` is how many thieves are still free; `seeker` whether the reader is police.
 */
const MOMENTS = {
  ...SESSION_MOMENTS,
  start: {
    doer: ["start", "내가 경찰!", "눈을 감고 열을 세요"],
    player: ({ police }) => ["start", "나는 도둑!", `경찰은 ${police} · 달아나요!`],
    watcher: ({ police }) => ["start", `${NAME} 시작!`, `경찰은 ${police}`],
  },
  chase: {
    doer: ["go", "잡으러 간다!", "도둑에게 부딪히면 잡아요"],
    player: ["go", "경찰이 온다!", "달아나요!"],
  },
  caught: {
    doer: ({ them, left }) => ["got", "잡았다!", `${them} · ${left}`],
    target: ["caught", "잡혔다!", "친구가 감옥에 부딪히면 풀려나요"],
    player: ({ seeker, them, left }) => (seeker ? ["got", `${them} 잡았다!`, left] : ["caught", `${them} 잡혔다!`, "감옥에 부딪히면 풀어 줄 수 있어요"]),
  },
  freed: {
    doer: ({ event }) => ["freed", "풀어 줬다!", `${event.freed.length}명이 풀려났어요`],
    target: ({ who }) => ["freed", "풀려났다!", `${who} 님이 풀어 줬어요 · 달아나요!`],
    player: ({ seeker, who }) => (seeker ? ["alarm", "도둑이 풀려났다!", `${who} 님이 감옥을 열었어요`] : ["freed", "풀어 줬다!", `${who} 님이 감옥을 열었어요`]),
  },
  over: {
    player: ({ seeker, event }) => {
      const won = (event.winner === SEEKERS) === seeker;
      return [won ? "win" : "lose", SIDE_WON[event.winner], `${ENDED[event.why]} · ${won ? "이겼어요" : "졌어요"}`];
    },
    watcher: ({ event }) => ["win", SIDE_WON[event.winner], `${NAME} · ${ENDED[event.why]}`],
  },
};

/** Who did an event and to whom, with their names (play/session.js `momentOf`): the police do the start and the chase, and nobody a result. */
function castOf(event, { names, game = null }) {
  const name = (id) => names.get(id) ?? "손님";
  const its = event.its ?? (game ? itsOf(game) : []);
  const doers = { start: its, chase: its, over: [] }[event.what];
  const targets = event.to ? [event.to] : (event.freed ?? []);
  const words = { event, who: event.id ? name(event.id) : null, them: targets.map(name).join(", "), police: its.map(name).join(", "), left: event.free > 0 ? `남은 도둑 ${event.free}명` : "모두 잡았어요" };
  return { ...(doers ? { doers } : null), targets, words };
}

const JAIL = { x: (jail.minX + jail.maxX) / 2, z: (jail.minZ + jail.maxZ) / 2 };
/**
 * The stages of the game (play/session.js `stageOf`): the two bodies of a
 * catch stop dead where they met, and then the thief is whisked into the
 * jail; the thief who runs into the jail stops dead on its line as it bursts
 * open; and the result (`resultStage`).
 */
const STAGES = {
  regather: (event) => regatherStage(event, JAIL),
  caught: ({ id, to }) => [{ fx: "hit", ids: [id, to], side: "it" }, { fx: "pulse", ids: [id] }, { fx: "bang", ids: [to] }, { fx: "whisk", ids: [to], side: "out", wait: BODY.hit.seconds }],
  freed: ({ id, freed }) => [{ fx: "hit", ids: [id], side: "run" }, { fx: "flash", mark: "jail", side: "run" }, { fx: "burst", at: JAIL, side: "run" }, { fx: "hop", ids: freed }],
  over: (event) => resultStage(event, winnersOf(event, SEEKERS), JAIL),
};

/** What the game's shouts are about (play/session.js `callNews`): the jail and its mark on the ground. */
export const CALLING = { box: JAIL, mark: "jail" };

/** How far the door's mark lies outside the jail's north line, and how long it is, in metres. */
const DOOR = { out: 0.5, half: 0.6 };
/** The game's chalk (play/session.js `marksIn`): the jail, and the door on its north side where a game is opened. */
const PLACES = [
  { id: "jail", shape: "box", box: jail },
  { id: "door", shape: "line", from: { x: gate.x - DOOR.half, z: gate.z + DOOR.out }, to: { x: gate.x + DOOR.half, z: gate.z + DOOR.out } },
];
/**
 * How the chalk is lit while a game runs: the jail in the police's colour
 * while they count in it, then grey, bright once a thief is in it, and
 * then the door beats in the thieves' colour: someone can be let out.
 */
const LIT = {
  counting: () => ({ jail: ["it", "lit", true], door: ["it", "soft"] }),
  chase: (game) => (game.jailed.length ? { jail: ["out", "bright"], door: ["run", "lit", true] } : { jail: ["out", "soft"], door: ["out", "soft"] }),
};
/** The game's marks on the ground right now (play/session.js `marksIn`). */
export const marksOf = (game) => marksIn(game, PLACES, LIT);

/**
 * What a guest reads and sees of one thing that happened in a game (a `game`
 * event of the room): { line, toast, shout, moment, stage } or null, as
 * play/kankeri.js `newsOf` gives it.
 */
export const newsOf = (event, how) => (event.game === "keidoro" ? news(sentenceOf(event, how), momentOf(MOMENTS, event, how, castOf(event, how)), stageOf(STAGES, event)) : null);
