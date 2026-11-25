// だるまさんが転んだ (shared/daruma.js) on the page: the key at the post, the
// 술래's one key, the runner's hand on the 술래's back (`CONTACTS`), and what a
// guest reads of a game that is on: the mark they wear (on the name tag and round their feet), the band with
// the chant, the next thing to do and the roster, and of each thing that
// happens the sentence, the moment and the stage. Nothing here keeps state.
import { keepIn, running } from "../../shared/game.js";
import { DARUMA, behindLine, chanted, darumaOf, facingOf, lineSpot, roleIn } from "../../shared/daruma.js";
import { allowed } from "./emote.js";
import { briefOf, commonFirsts, minutes, ruled, seconds } from "./guide.js";
import { SESSION_MOMENTS, SIZES, afoot, band, chipBanner, countClock, gatheringBanner, gatheringNews, keptOn, markIn, marksIn, momentOf, news, opener, regatherStage, resultBanner, resultStage, rosterOf, roundClock, stageOf, stoodOn, tellers, toucher, watchBanner, winnersOf, wonBy } from "./session.js";
import { named } from "./words.js";

const { post, stand, line, box, ground, syllables } = DARUMA;
/** The 술래's side, as the game's result names the winner. */
const SEEKERS = "it";
const NAME = "다루마상가 코론다";
/** The game's words for its gathering (play/session.js): the key has room for a short name only. */
export const WORDS = {
  name: NAME,
  key: "다루마상",
  native: "だるまさんが転んだ",
  thing: "기둥",
  place: "기둥",
  join: { key: "운동장 북쪽 가로등에서 E를 누르면 껴요.", touch: "운동장 북쪽 가로등을 누르면 껴요." },
};
/** The parts of the game, as a guest wears them (play/session.js): the word on the name tag and the side that colours it. */
export const ROLES = {
  player: { badge: "참가", side: "wait" },
  it: { badge: "술래", side: "it" },
  runner: { badge: "달리는 중", side: "run" },
  caught: { badge: "잡힘", side: "out" },
};

/**
 * 놀이 방법 (play/guide.js): the game in plain words, with the numbers of the
 * room it is played in (`rules`: its welcome's, or the game's own).
 */
export function guideOf(rules = null) {
  const ready = seconds(ruled(rules, "darumaReadyMs", DARUMA.readyMs));
  const round = minutes(ruled(rules, "darumaRoundMs", DARUMA.roundMs));
  return {
    intro: "일본의 '무궁화 꽃이 피었습니다' · だるまさんが転んだ",
    steps: [
      { icon: "flag", title: "출발선에 서요", text: `술래는 가로등 앞에, 나머지는 ${ready}초 안에 분필 출발선 뒤에 서요.` },
      { icon: "run", title: "외치는 동안만 움직여요", text: "술래가 등을 돌리고 「다루마상가 코론다」를 외치는 동안 술래 쪽으로 달려요." },
      { icon: "halt", title: "돌아보면 멈춰요", text: "말이 끝나면 술래가 돌아봐요. 그때 걷거나 뛰면 잡혀서 가로등 옆 칸에 서요." },
      { icon: "highfive", title: "술래의 등에 닿으면 끝", text: "외치는 동안 술래에게 달려가 몸이 닿으면 \"끊었다!\" 달린 쪽이 모두 이겨요." },
    ],
    win: { runners: "달린 쪽은 한 명이라도 술래의 등에 닿으면 모두 이겨요.", it: `술래는 모두 잡거나, ${round}분 동안 아무도 못 닿으면 이겨요.` },
    roles: {
      player: { goal: "친구가 모이면 연 손님이 시작해요.", watch: "시작하면 방이 술래 한 명을 뽑아요.", how: { key: "가로등 앞에서 E로 끼고, X로 나가요.", touch: "가로등을 눌러 끼고, 띠의 나가기로 나가요." } },
      it: {
        goal: "돌아봤을 때 움직이는 친구를 모두 잡아요.",
        watch: "외치는 동안에는 뒤가 안 보여요. 빨리 끝내고 돌아보면 허를 찔러요.",
        how: { key: "E로 돌아보고, 다시 E로 외쳐요. 발은 가로등 앞에 묶여 있어요.", touch: "화면 아래의 돌아보기와 다시 외치기를 눌러요. 발은 묶여 있어요." },
      },
      runner: {
        goal: "술래가 외치는 동안 다가가 등에 몸이 닿으면 이겨요.",
        watch: "술래가 돌아보면 바로 멈춰요. 박수와 외침은 괜찮지만 점프와 대시는 잡혀요.",
        how: { key: "Shift로 달리고 C로 대시해요. 말이 끝나기 전에 손을 떼요.", touch: "막대를 끝까지 밀어 달려요. 말이 끝나기 전에 엄지를 떼요." },
      },
      caught: {
        goal: "칸에서 친구를 응원해요. 친구가 술래의 등에 닿으면 같이 이겨요.",
        watch: "칸 밖으로는 걸어 나갈 수 없어요.",
        how: { key: "띠의 살려 줘 키로 친구를 불러요.", touch: "살려 줘 버튼으로 친구를 불러요." },
      },
    },
    firsts: {
      ...commonFirsts(rules),
      dash: "대시는 술래가 외치는 동안에만 써요. 술래가 보는 동안 대시하면 움직인 거라 잡혀요.",
      caught: "움직여서 잡혔어요. 친구가 술래의 등에 닿으면 같이 이겨요. 살려 줘로 친구를 불러요.",
      call: "메롱으로 술래를 놀릴 수 있어요. 외침은 움직인 게 아니라서 술래가 보고 있어도 괜찮아요.",
    },
  };
}
/** The guide with the game's own numbers. */
export const GUIDE = guideOf();
/** On the post, at the height of a hand: where the prompt of the place floats, and what a tap on it means. */
const POST_AT = [post.x, 1.3, post.z];
/** Metres from where the 술래 stands that a guest walks up to before the key is sent. */
const STAND = 1.2;

/** Where a guest at `me` stands to use the post: within `STAND` of the 술래's place, on their own side and never behind the post. */
function standBy(me) {
  const dx = me.x - stand.x;
  const dz = Math.min(0, me.z - stand.z);
  const away = Math.hypot(dx, dz);
  const yaw = Math.atan2(post.x - me.x, post.z - me.z);
  if (away <= STAND && me.z <= stand.z) return { x: me.x, z: me.z, yaw };
  if (away < 1e-6) return { x: stand.x, z: stand.z - STAND, yaw };
  return { x: stand.x + (dx / away) * STAND, z: stand.z + (dz / away) * STAND, yaw };
}

const gameOf = (view) => darumaOf(view.cart);
/** The chant as far as it has been said: "다루마상…", and "다루마상가코론다!" when it is out. */
const said = (n) => (n >= syllables.length ? `${syllables.join("")}!` : `${syllables.slice(0, n).join("")}…`);

/** だるまさんが転んだ: the key at the post (the park's north lamp). It opens a gathering, joins the one that is open, and starts it early for the guest who opened it. */
const open = opener({ kind: "daruma", icon: "eye", words: WORDS, at: POST_AT, stand: standBy });

/**
 * The 술래's one key, docked low on the screen since their feet are bound: 돌아보기
 * while they chant, 다시 외치기 while they look. It is there only once the room
 * would take it.
 */
const turn = {
  kind: "daruma_turn",
  label: "돌아보기",
  icon: "eye",
  offer: "place",
  clips: {},
  available: (view) => allowed("daruma_turn", view),
  spots(view) {
    const game = gameOf(view);
    if (!afoot(view) || roleIn(game, view.me.id) !== "it" || (game.phase !== "chant" && game.phase !== "look")) return [];
    const chanting = game.phase === "chant";
    return [
      {
        at: [view.me.x, 1.95, view.me.z],
        // Behind shut eyes there is no head to float over, and a key that is pressed again and again keeps its place.
        dock: "low",
        reach: 0.5,
        stand: { x: view.me.x, z: view.me.z, yaw: facingOf(game) },
        label: chanting ? "돌아보기" : "다시 외치기",
        status: chanting ? "외치는 중이에요." : "돌아봤어요.",
        detail: chanting ? "누르면 남은 말을 빨리 끝내고 돌아봐요." : "누르면 다시 등을 돌리고 외쳐요.",
        off: allowed("daruma_turn", view),
      },
    ];
  },
  line: () => null,
  stage() {},
};

/** 끊었다!: no key does it. The page says it when the runner's body touches the 술래's (`CONTACTS`). */
const touch = toucher({ kind: "daruma_touch", label: "끊었다!", icon: "highfive" });

/**
 * 몸으로 하는 판정 (play/session.js `touching`): a runner's body on the
 * 술래's back, while they chant, is 끊었다. During a look the kind's own
 * condition keeps it unsaid, and a runner that near has moved anyway.
 */
export const CONTACTS = [{ kind: "daruma_touch", metres: (view) => view.rules?.darumaTouchReach ?? DARUMA.touchReach, targets: (view) => (gameOf(view)?.phase === "chant" ? [POST] : []) }];

export default [open, turn, touch];

/**
 * The mark a guest wears while a game is on, { badge, side }: 술래, 달리는 중,
 * 잡힘, and 참가 while it gathers; once it is over 승리 for the side that
 * won and the last part of the others, dimmed. Null for a guest who does not play.
 */
export const markOf = (game, id) => markIn(ROLES, game, roleIn(game, id), wonBy(game, id, SEEKERS));
/** The word of that mark, on the name tag. */
export const gameBadge = (game, id) => markOf(game, id)?.badge ?? null;

/** Nobody hides in this game: the 술래 reads every name. */
export const hidesFrom = () => false;

/**
 * Whether the game keeps this guest's feet: "post" (the 술래, from the start
 * to the end), "pen" (caught, in the box), "ground" (a runner: on the park's
 * ground, wherever they like on it), or null.
 */
export function heldBy(game, id) {
  if (!running(game)) return null;
  const role = roleIn(game, id);
  if (!role) return null;
  return role === "it" ? "post" : role === "caught" ? "pen" : "ground";
}

/** Where the 술래 stands, turned as the game has them. */
export const postOf = (game) => ({ x: stand.x, z: stand.z, yaw: facingOf(game) ?? stand.yaw });

/** A place kept where the game keeps guest `id`, for their own page: inside the box, or on the park's ground. */
export const inPen = (pose, game, id) => (roleIn(game, id) === "caught" ? keepIn(box, pose) : keptOn(ground, pose));

/**
 * Which way the game turns guest `id`'s body, { yaw, watch }, or null for a
 * guest it does not turn. Only the 술래: to the post while they chant, to the
 * field (`watch`) otherwise. Every page draws the 술래 by this and not by what
 * that guest's own page says, so the turn is the same moment everywhere.
 */
export function turnOf(game, id) {
  if (!running(game) || game.it !== id) return null;
  const yaw = facingOf(game);
  return yaw === null ? null : { yaw, watch: yaw === DARUMA.facing.field };
}

/** The chant over the 술래's head right now, { id, n, text, seconds }, or null when nobody chants: `seconds` keeps it up until the next syllable. */
export function chantOf(game, now) {
  // The whole chant stays up a moment after the turn: that is when it is read.
  if (game?.kind === "daruma" && game.phase === "look" && now < game.since + 1200) return { id: game.it, n: syllables.length + 1, text: said(syllables.length), seconds: 1.2 };
  if (game?.phase !== "chant") return null;
  const n = chanted(game, now);
  return n > 0 ? { id: game.it, n, text: said(n), seconds: game.pace / 1000 + 0.6 } : null;
}

/** Where this guest's own page stands them when the room says it put them back on the park's ground or on the start line, or null. */
export function placedBy(event, myId, pose) {
  if (event.what === "start") return stoodOn(ground, event, myId, pose);
  if (event.what !== "chant" || !event.lined?.includes(myId) || behindLine(pose)) return null;
  return lineSpot(pose);
}

/**
 * What the band reads for a guest in a game, { status, detail }: the one
 * thing to do next, and how. Null for a guest who does not play, and once it is over.
 */
export function nextStep(game, id, { touch: thumb = false, now = 0 } = {}) {
  const role = roleIn(game, id);
  if (!role || game.phase === "over") return null;
  const press = (label) => (thumb ? `화면의 ${label}를 눌러요.` : `E · ${label}`);
  const lines = {
    ready: {
      it: ["기둥 앞에서 기다려요.", "친구들이 출발선에 서면 등을 돌리고 외쳐요."],
      runner: ["출발선 뒤로 가세요!", "분필 선 뒤에서 시작해요. 늦으면 선에 세워 줘요."],
    },
    chant: {
      it: ["눈을 감고 외치는 중", now >= game.turnAt && !game.rushAt ? press("돌아보기") : "조금 있으면 돌아볼 수 있어요."],
      runner: ["지금이에요! 술래에게 달려가요.", "술래의 등에 몸이 닿으면 이겨요. 말이 끝나면 멈춰요."],
      caught: ["잡혔어요 · 기둥 옆에서 응원해요.", "살려 줘로 친구를 불러요. 친구가 술래의 등에 닿으면 같이 이겨요."],
    },
    look: {
      it: ["움직이는 친구는 잡혀요.", now >= game.turnAt ? press("다시 외치기") : "잠깐 지켜봐요."],
      runner: ["멈춰요!", "술래가 보는 동안 걷거나 뛰면 잡혀요. 박수나 인사는 괜찮아요."],
      caught: ["잡혔어요 · 기둥 옆에서 응원해요.", "살려 줘로 친구를 불러요. 친구가 술래의 등에 닿으면 같이 이겨요."],
    },
  };
  const [status, detail] = lines[game.phase]?.[role] ?? [];
  return status ? { status, detail } : null;
}

/** How a game the 술래 won ended, as its band and the card of its result say it. */
const ENDED = { time: "시간이 다 됐어요", caught: "모두 잡혔어요" };

/**
 * The band over the scene while a game is on, for the guest `id` who is
 * `where`: { size, title, detail, step, hint, time, dark, leave, roster,
 * result } or null, as play/kankeri.js `banner` gives it. While the 술래
 * chants the title of a player's band is the chant as far as it has been
 * said, on every screen; `dark` { count, line, words } is the 술래's shut
 * eyes with the chant on them.
 */
export function banner(game, id, { now, names, where = "far", touch: thumb = false, rules = null }) {
  if (!game || game.kind !== "daruma") return null;
  const role = roleIn(game, id);
  const it = game.it ? named(names, game.it) : null;
  const roster = rosterOf(game, id, names, (player) => markOf(game, player));
  if (game.phase === "over") {
    const { winner, why, by } = game.result;
    const title = winner === "it" ? (role === "it" ? "술래의 승리!" : `술래 ${it}의 승리!`) : "달린 쪽의 승리!";
    const how = winner === "it" ? ENDED[why] : by === id ? "술래의 등에 닿았어요" : `${named(names, by)}이 술래의 등에 닿았어요`;
    return resultBanner(WORDS, where, { winner, title, why: how, roster });
  }
  if (SIZES[where] === "chip") return chipBanner(game, WORDS);
  if (game.phase === "gathering") return gatheringBanner(game, id, { now, roster }, WORDS);
  const tally = `잡힘 ${game.caught.length}/${game.players.length - 1}`;
  const clocked = game.phase === "ready" ? countClock(game.until, now) : roundClock(game.endsAt, now);
  if (SIZES[where] === "watch") return watchBanner(WORDS, { who: `술래 ${it} · ${tally}`, ...clocked, roster });
  const next = nextStep(game, id, { touch: thumb, now });
  const mine = { step: next?.status ?? null, hint: next?.detail ?? null, detail: tally, ...clocked, leave: "ask", roster };
  // The wait at the line is when a guest reads what their part is.
  if (game.phase === "ready") return band("full", { ...mine, title: role === "it" ? "술래예요" : `술래 ${it}`, brief: briefOf(guideOf(rules), ROLES, role, thumb) });
  if (game.phase === "chant") {
    const text = said(chanted(game, now));
    const may = now >= game.turnAt && !game.rushAt;
    return band("full", { ...mine, title: text, dark: role === "it" ? { count: text, line: may ? "누르면 빨리 끝내고 돌아봐요." : "눈을 감고 외쳐요.", words: true } : null });
  }
  return band("full", { ...mine, title: role === "it" ? "돌아봤어요" : `술래 ${it}이 보고 있어요` });
}

/**
 * The sentence of one thing that happened in a game, { line, toast, shout }
 * or null (play/session.js `tellers`). The chant itself is not news: it is
 * on the banner and over the 술래's head as it is said.
 */
function sentenceOf(event, how) {
  const gathered = gatheringNews(event, how, WORDS);
  if (gathered !== undefined) return gathered;
  const { myId, names, game = null } = how;
  const who = event.id ? named(names, event.id) : null;
  const mine = event.id === myId;
  const { playing, told, among } = tellers(event, how);
  switch (event.what) {
    case "off":
      if (!playing) return null;
      return told(event.why === "it" ? "술래가 떠나서 이번 판은 없던 일로 해요." : "달릴 친구가 남지 않아 이번 판은 없던 일로 해요.");
    case "start": {
      if (event.it === myId) return told("술래가 됐어요! 기둥 앞에서 친구들을 기다려요.");
      return told(playing ? `${who}이 술래예요. 출발선 뒤로 가세요!` : `${NAME}가 시작됐어요. 술래는 ${who}.`);
    }
    case "chant": {
      if (event.again) return null;
      if (mine) return told("눈을 감고 외쳐요. 다 외치면 돌아봐요.");
      return among(event.lined?.includes(myId) ? "출발선에 섰어요. 술래가 외치는 동안만 움직여요!" : "술래가 외치는 동안만 움직여요!");
    }
    case "moved": {
      const shout = game?.it ? { id: game.it, text: `${names.get(event.id) ?? "손님"} 움직였다!` } : null;
      if (mine) return told(event.how === "jump" ? "뛰었어요! 기둥 옆에서 기다려요." : "움직였어요! 기둥 옆에서 기다려요.", shout);
      return among(`${who}이 움직였어요!`, shout);
    }
    case "over": {
      const it = named(names, event.it);
      if (event.winner === "runners") {
        const shout = { id: event.by, text: "끊었다!" };
        return told(event.by === myId ? "끊었다! 달린 쪽의 승리!" : `${NAME} · ${named(names, event.by)}이 끊었어요. 달린 쪽의 승리!`, shout);
      }
      const how = event.why === "time" ? "시간이 다 됐어요." : event.it === myId ? "모두 잡았어요." : "모두 잡혔어요.";
      return told(event.it === myId ? `${how} 술래의 승리!` : `${NAME} · ${how} 술래 ${it}의 승리!`);
    }
    default:
      return null;
  }
}

/** Which side won, as the card of a result says it. */
const SIDE_WON = { it: "술래의 승리!", runners: "달린 쪽의 승리!" };
/**
 * The moments of the game (play/session.js `momentOf`): a row an event, a
 * cell the reader's part in it. `who` is the guest the event is about and
 * `by` the runner who reached the post, by their names; `lined` whether the
 * room stood the reader on the start line; `seeker` whether the reader is 술래. A chant after the first, the look and the rush are the
 * chant itself, which is on the band and over the 술래's head.
 */
const MOMENTS = {
  ...SESSION_MOMENTS,
  start: {
    doer: ["start", "내가 술래!", "기둥 앞에서 기다려요"],
    player: ({ who }) => ["start", `술래는 ${who}!`, "출발선 뒤로!"],
    watcher: ({ who }) => ["start", "다루마상 시작!", `술래는 ${who}`],
  },
  chant: {
    doer: ({ event }) => (event.again ? null : ["go", "외친다!", "다 외치면 돌아봐요"]),
    player: ({ event, lined }) => (event.again ? null : ["go", "출발!", lined ? "출발선에 섰어요 · 외치는 동안만 움직여요" : "술래가 외치는 동안만 움직여요"]),
  },
  moved: {
    doer: ["caught", "움직였다!", "기둥 옆에서 기다려요"],
    player: ({ seeker, who }) => [seeker ? "got" : "caught", `${who} 움직였다!`, seeker ? "기둥 옆에 세웠어요" : "술래가 볼 때는 멈춰요"],
  },
  over: {
    doer: ({ event }) => ["win", SIDE_WON[event.winner], "내가 끊었어요 · 이겼어요"],
    player: ({ seeker, event, by }) => {
      const won = (event.winner === SEEKERS) === seeker;
      return [won ? "win" : "lose", SIDE_WON[event.winner], `${by ? `${by} 님이 끊었어요` : ENDED[event.why]} · ${won ? "이겼어요" : "졌어요"}`];
    },
    watcher: ({ event, by }) => ["win", SIDE_WON[event.winner], `다루마상 · ${by ? `${by} 님이 끊었어요` : ENDED[event.why]}`],
  },
};

/** Who did an event, with their names (play/session.js `momentOf`): a result is the doing of the runner who reached the post, or nobody's. */
function castOf(event, { names, myId }) {
  const name = (id) => (id ? (names.get(id) ?? "손님") : null);
  return { ...(event.what === "over" ? { doers: event.by ? [event.by] : [] } : null), words: { event, who: name(event.id), by: name(event.by), lined: Boolean(event.lined?.includes(myId)) } };
}

const POST = { x: stand.x, z: stand.z };
const BOX = { x: (box.minX + box.maxX) / 2, z: (box.minZ + box.maxZ) / 2 };
/**
 * The stages of the game (play/session.js `stageOf`): a "!" over the runner
 * who moved, whisked into the box, the runner and the 술래 stopped dead where
 * the hand met the back and a burst at the post, and the result (`resultStage`).
 */
const STAGES = {
  regather: (event) => regatherStage(event, BOX),
  moved: ({ id }) => [{ fx: "bang", ids: [id] }, { fx: "whisk", ids: [id], side: "out" }],
  over: (event) => [...(event.winner === "runners" ? [{ fx: "hit", ids: [event.by, event.it], side: "run", big: true }, { fx: "flash", mark: "post", side: "run" }, { fx: "burst", at: POST, side: "run" }] : []), ...resultStage(event, winnersOf(event, SEEKERS), BOX)],
};

/** What the game's shouts are about (play/session.js `callNews`): the box of the caught and its mark on the ground. */
export const CALLING = { box: BOX, mark: "box" };

/** The game's chalk (play/session.js `marksIn`): the start line, the ground round the post a runner has to reach, and the box of the caught. */
const PLACES = [
  { id: "line", shape: "line", from: { x: line.minX, z: line.z }, to: { x: line.maxX, z: line.z } },
  { id: "post", shape: "ring", at: POST, radius: DARUMA.touchReach },
  { id: "box", shape: "box", box },
];
/** The box: there while it is empty, bright once someone waits in it. */
const boxLit = (game) => ["out", game.caught.length ? "bright" : "soft"];
/**
 * How the chalk is lit while a game runs: the line beats while the runners
 * are to get behind it, and the post is the game's light, the runners'
 * colour while the 술래 chants (go) and the 술래's while they look (stop).
 */
const LIT = {
  ready: (game) => ({ line: ["run", "bright", true], post: ["it", "lit"], box: boxLit(game) }),
  chant: (game) => ({ line: ["wait", "soft"], post: ["run", "lit", true], box: boxLit(game) }),
  look: (game) => ({ line: ["wait", "soft"], post: ["it", "bright"], box: boxLit(game) }),
};
/** The game's marks on the ground right now (play/session.js `marksIn`). */
export const marksOf = (game) => marksIn(game, PLACES, LIT);

/**
 * What a guest reads and sees of one thing that happened in a game (a `game`
 * event of the room): { line, toast, shout, moment, stage } or null, as
 * play/kankeri.js `newsOf` gives it.
 */
export const newsOf = (event, how) => (event.game === "daruma" ? news(sentenceOf(event, how), momentOf(MOMENTS, event, how, castOf(event, how)), stageOf(STAGES, event)) : null);
