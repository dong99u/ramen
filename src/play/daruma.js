// だるまさんが転んだ (shared/daruma.js) on the page: the key at the post, the
// 술래's one key, the runner's 끊었다, and what a guest reads of a game that is
// on: the mark on a name tag, the line of the help box, the banner with the
// chant, and the sentence of each thing that happens. Nothing here keeps state.
import { GAME, keepIn, running } from "../../shared/game.js";
import { DARUMA, behindLine, chanted, darumaOf, facingOf, lineSpot, roleIn } from "../../shared/daruma.js";
import { allowed } from "./emote.js";
import { named } from "./words.js";

const { post, stand, box, syllables } = DARUMA;
const NAME = "다루마상가 코론다";
/** The name as a key has room for it. */
const KEY = "다루마상";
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
const afoot = (view) => Boolean(view.me) && view.me.stool === null;
const secondsTo = (until, now) => Math.max(0, Math.ceil((until - now) / 1000));
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
/** The chant as far as it has been said: "다루마상…", and "다루마상가코론다!" when it is out. */
const said = (n) => (n >= syllables.length ? `${syllables.join("")}!` : `${syllables.slice(0, n).join("")}…`);

/** What the key at the post says and what the help box reads there, by how far the gathering has come for this guest; null when they have nothing to press. */
function gathering(view) {
  const game = view.cart?.game ?? null;
  if (!game)
    return { label: KEY, status: `${NAME} (だるまさんが転んだ) 자리예요.`, detail: "열면 20초 동안 친구를 모아요. 둘부터 열 명까지." };
  const count = game.players.length;
  if (!game.players.includes(view.me.id)) return { label: "끼기", status: `${NAME}를 모으는 중이에요 · ${count}명`, detail: "지금 끼면 같이 해요." };
  if (game.by !== view.me.id || count < GAME.min) return null;
  return { label: "지금 시작", status: `${NAME} · ${count}명이 모였어요.`, detail: "기다리지 않고 바로 시작해요." };
}

/** だるまさんが転んだ: the key at the post (the park's north lamp). It opens a gathering, joins the one that is open, and starts it early for the guest who opened it. */
const open = {
  kind: "daruma",
  label: KEY,
  icon: "eye",
  offer: "place",
  clips: {},
  available: (view) => allowed("daruma", view),
  spots(view) {
    if (!afoot(view)) return [];
    const game = view.cart?.game ?? null;
    if (game && (game.kind !== "daruma" || game.phase !== "gathering")) return [];
    const key = gathering(view);
    return key ? [{ at: POST_AT, reach: 0.5, stand: standBy(view.me), ...key, off: allowed("daruma", view) }] : [];
  },
  /** The line of the help box while this guest is in a game: what to do next. */
  bar(view) {
    const game = gameOf(view);
    return afoot(view) ? nextStep(game, view.me.id, { touch: Boolean(view.touch), now: view.now }) : null;
  },
  // What happens in a game is told by the game's own events (`newsOf`), never by a `played`.
  line: () => null,
  stage() {},
};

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

/** 끊었다!: a runner's key at the post while the 술래 chants. It is offered only from where it can be done: no key walks a runner into the 술래's look. */
const touch = {
  kind: "daruma_touch",
  label: "끊었다!",
  icon: "highfive",
  offer: "place",
  clips: {},
  available: (view) => allowed("daruma_touch", view),
  spots(view) {
    const game = gameOf(view);
    if (!afoot(view) || roleIn(game, view.me.id) !== "runner" || (game.phase !== "chant" && game.phase !== "look")) return [];
    if (Math.hypot(view.me.x - stand.x, view.me.z - stand.z) > DARUMA.touchReach) return [];
    return [
      {
        at: POST_AT,
        reach: 0.5,
        stand: { x: view.me.x, z: view.me.z, yaw: Math.atan2(post.x - view.me.x, post.z - view.me.z) },
        status: "기둥에 닿았어요!",
        detail: "술래가 외치는 동안 누르면 이겨요.",
        off: allowed("daruma_touch", view),
      },
    ];
  },
  line: () => null,
  stage() {},
};

export default [open, turn, touch];

/** The mark a guest wears on their name tag while a game is on: 술래, 잡힘, and 참가 while it gathers. */
export function gameBadge(game, id) {
  if (!game || game.phase === "over") return null;
  return { player: "참가", it: "술래", caught: "잡힘" }[roleIn(game, id)] ?? null;
}

/** Nobody hides in this game: the 술래 reads every name. */
export const hidesFrom = () => false;

/** Whether the game keeps this guest's feet: "post" (the 술래, from the start to the end), "pen" (caught, in the box), or null. */
export function heldBy(game, id) {
  if (!running(game)) return null;
  const role = roleIn(game, id);
  return role === "it" ? "post" : role === "caught" ? "pen" : null;
}

/** Where the 술래 stands, turned as the game has them. */
export const postOf = (game) => ({ x: stand.x, z: stand.z, yaw: facingOf(game) ?? stand.yaw });

/** A place kept inside the box, for the caught guest's own page. */
export const inPen = (pose) => keepIn(box, pose);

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

/** Where this guest's own page stands them when the room says it put them on the start line, or null. */
export function placedBy(event, myId, pose) {
  if (event.what !== "chant" || !event.lined?.includes(myId) || behindLine(pose)) return null;
  return lineSpot(pose);
}

/**
 * What the help box reads for a guest in a game, { status, detail }: the one
 * thing to do next. Null for a guest who does not play, and once it is over.
 */
export function nextStep(game, id, { touch: thumb = false, now = 0 } = {}) {
  const role = roleIn(game, id);
  if (!role || game.phase === "over") return null;
  const count = game.players.length;
  const press = (label) => (thumb ? `화면의 ${label}를 눌러요.` : `E · ${label}`);
  const lines = {
    gathering: {
      player:
        game.by === id && count >= GAME.min
          ? [`${NAME} · 친구를 모으는 중`, thumb ? "기둥 위의 지금 시작을 누르면 바로 해요." : "기둥에서 E를 누르면 바로 시작해요."]
          : [`${NAME} · 친구를 모으는 중`, "기둥에 온 친구가 끼면 시작해요."],
    },
    ready: {
      it: ["술래예요 · 기둥 앞에 서 있어요.", "친구들이 출발선에 서면 등을 돌리고 외쳐요."],
      runner: ["출발선 뒤로 가세요!", "분필 선 뒤에서 시작해요. 늦으면 선에 세워 줘요."],
    },
    chant: {
      it: ["눈을 감고 외치는 중", now >= game.turnAt && !game.rushAt ? press("돌아보기") : "조금 있으면 돌아볼 수 있어요."],
      runner: ["지금이에요! 기둥으로 가요.", thumb ? "기둥에 닿아 끊었다!를 누르면 이겨요. 말이 끝나면 멈춰요." : "기둥에 닿아 E · 끊었다! 말이 끝나면 멈춰요."],
      caught: ["잡혔어요 · 기둥 옆에서 기다려요.", "친구가 기둥에 닿으면 같이 이겨요."],
    },
    look: {
      it: ["돌아봤어요 · 움직이는 친구는 잡혀요.", now >= game.turnAt ? press("다시 외치기") : "잠깐 지켜봐요."],
      runner: ["멈춰요!", "술래가 보는 동안 걷거나 뛰면 잡혀요. 박수나 인사는 괜찮아요."],
      caught: ["잡혔어요 · 기둥 옆에서 기다려요.", "친구가 기둥에 닿으면 같이 이겨요."],
    },
  };
  const [status, detail] = lines[game.phase]?.[role] ?? [];
  return status ? { status, detail } : null;
}

/**
 * The banner over the scene while a game is on, for the guest `id`:
 * { title, detail, time, dark, leave, result } or null, as play/kankeri.js
 * `banner` gives it. While the 술래 chants the title is the chant as far as
 * it has been said, on every screen; `dark` { count, line, words } is the
 * 술래's shut eyes with the chant on them.
 */
export function banner(game, id, { now, names, near = false }) {
  if (!game || game.kind !== "daruma") return null;
  const role = roleIn(game, id);
  const it = game.it ? named(names, game.it) : null;
  if (game.phase === "over") {
    const { winner, why, by } = game.result;
    const title = winner === "it" ? (role === "it" ? "술래의 승리!" : `술래 ${it}의 승리!`) : "달린 쪽의 승리!";
    const how = winner === "it" ? (why === "time" ? "시간이 다 됐어요" : "모두 잡았어요") : by === id ? "기둥에 닿았어요" : `${named(names, by)}이 기둥에 닿았어요`;
    return { title, detail: `${NAME} · ${how}`, time: null, dark: null, leave: false, result: winner };
  }
  if (!role && !(near && game.phase === "gathering")) return null;
  if (game.phase === "gathering")
    return { title: `${NAME} · ${game.players.length}명`, detail: role ? "친구를 모으는 중" : "기둥에서 끼면 같이 해요", time: String(secondsTo(game.until, now)), dark: null, leave: Boolean(role) };
  const tally = `잡힘 ${game.caught.length}/${game.players.length - 1}`;
  if (game.phase === "ready")
    return {
      title: role === "it" ? "술래예요" : `술래 ${it}`,
      detail: role === "it" ? "친구들이 출발선에 서는 중" : "출발선 뒤로 가세요!",
      time: String(secondsTo(game.until, now)),
      dark: null,
      leave: "ask",
    };
  const time = clock(secondsTo(game.endsAt, now));
  if (game.phase === "chant") {
    const text = said(chanted(game, now));
    const may = now >= game.turnAt && !game.rushAt;
    return {
      title: text,
      detail: role === "runner" ? `지금 가요! · ${tally}` : role === "it" ? "눈을 감고 외치는 중" : tally,
      time,
      dark: role === "it" ? { count: text, line: may ? "누르면 빨리 끝내고 돌아봐요." : "눈을 감고 외쳐요.", words: true } : null,
      leave: "ask",
    };
  }
  return {
    title: role === "it" ? "돌아봤어요" : `술래 ${it}이 보고 있어요`,
    detail: role === "runner" ? `멈춰요! · ${tally}` : tally,
    time,
    dark: null,
    leave: "ask",
  };
}

/**
 * What a guest reads and sees of one thing that happened in a game (a `game`
 * event of the room): { line, toast, shout } or null, as play/kankeri.js
 * `newsOf` gives it. The chant itself is not news: it is on the banner and
 * over the 술래's head as it is said.
 */
export function newsOf(event, { myId, names, game = null, touch: thumb = false }) {
  if (event.game !== "daruma") return null;
  const who = event.id ? named(names, event.id) : null;
  const mine = event.id === myId;
  const playing = (event.players ?? game?.players ?? []).includes(myId);
  const told = (line, shout = null) => ({ line, toast: true, shout });
  /** Between players only: a guest who does not play sees the shout and reads nothing. */
  const among = (line, shout = null) => (playing ? told(line, shout) : shout ? { line: null, toast: false, shout } : null);
  switch (event.what) {
    case "gather":
      return told(mine ? `${NAME}를 열었어요. 20초 동안 친구를 기다려요.` : `${who}이 공원에서 ${NAME}를 열었어요. ${thumb ? "운동장 북쪽 가로등을 누르면 껴요." : "운동장 북쪽 가로등에서 E를 누르면 껴요."}`);
    case "join":
      return mine ? told(`${NAME}에 꼈어요 · ${event.count}명`) : among(`${who}이 ${NAME}에 꼈어요 · ${event.count}명`);
    case "leave":
      return mine ? told(`${NAME}에서 빠졌어요.`) : among(`${who}이 ${NAME}에서 빠졌어요.`);
    case "off": {
      if (!playing) return null;
      if (!event.begun) return told(`친구가 모이지 않아 ${NAME}를 접었어요.`);
      return told(event.why === "it" ? "술래가 떠나서 이번 판은 없던 일로 해요." : "달릴 친구가 남지 않아 이번 판은 없던 일로 해요.");
    }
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
