// 깡통차기 (shared/kankeri.js) on the page: the key over the can, 찾았다 over a
// hider the 술래 can see, and what a guest reads of a game that is on: the mark
// on a name tag, the line of the help box, the banner with its count, and the
// sentence of each thing that happens. Nothing here keeps state.
import { GAME, running } from "../../shared/game.js";
import { KANKERI, kankeriOf, roleIn } from "../../shared/kankeri.js";
import { KINDS } from "../../shared/loose.js";
import { allowed } from "./emote.js";
import { named } from "./words.js";

const { circle, pen } = KANKERI;
/** Over the can: where its prompt floats, and what a tap on it means. */
const CAN_AT = [circle.x, KINDS.kick.half * 2 + 0.35, circle.z];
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
const afoot = (view) => Boolean(view.me) && view.me.stool === null;
const secondsTo = (until, now) => Math.max(0, Math.ceil((until - now) / 1000));
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** What the key over the can says and what the help box reads there, by how far the gathering has come for this guest; null when they have nothing to press. */
function gathering(view) {
  const game = view.cart?.game ?? null;
  if (!game)
    return { label: "깡통차기", status: "깡통차기 (缶蹴り) 자리예요.", detail: "열면 20초 동안 친구를 모아요. 둘부터 열 명까지." };
  const count = game.players.length;
  if (!game.players.includes(view.me.id)) return { label: "끼기", status: `깡통차기를 모으는 중이에요 · ${count}명`, detail: "지금 끼면 같이 해요." };
  if (game.by !== view.me.id || count < GAME.min) return null;
  return { label: "지금 시작", status: `깡통차기 · ${count}명이 모였어요.`, detail: "기다리지 않고 바로 시작해요." };
}

/**
 * 깡통차기: the key over the can in its circle. It opens a gathering, joins
 * the one that is open, and starts it early for the guest who opened it.
 */
const open = {
  kind: "kankeri",
  label: "깡통차기",
  icon: "can",
  offer: "place",
  clips: {},
  available: (view) => allowed("kankeri", view),
  spots(view) {
    if (!afoot(view)) return [];
    const game = view.cart?.game ?? null;
    if (game && (game.kind !== "kankeri" || game.phase !== "gathering")) return [];
    const key = gathering(view);
    return key ? [{ at: CAN_AT, reach: 0.5, stand: standBy(view.me, STAND.join), ...key, off: allowed("kankeri", view) }] : [];
  },
  /** The line of the help box while this guest is in a game: what to do next. */
  bar(view) {
    const game = gameOf(view);
    return afoot(view) ? nextStep(game, view.me.id, { touch: Boolean(view.touch) }) : null;
  },
  // What happens in a game is told by the game's own events (`newsOf`), never by a `played`.
  line: () => null,
  stage() {},
};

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

/** The mark a guest wears on their name tag while a game is on: 술래, 잡힘, 들킴, and 참가 while it gathers. */
export function gameBadge(game, id) {
  if (!game || game.phase === "over") return null;
  return { player: "참가", it: "술래", caught: "잡힘", found: "들킴" }[roleIn(game, id)] ?? null;
}

/** Whether the 술래 `viewer` is not to read where guest `id` is unless they see them: a hider of a game that runs. */
export function hidesFrom(game, viewer, id) {
  if (!running(game) || game.it !== viewer) return false;
  const role = roleIn(game, id);
  return role === "hider" || role === "found";
}

/**
 * Whether the game keeps this guest's feet: "post" (the 술래 counts at the
 * can), "pen" (caught), or null. The room holds them there too.
 */
export function heldBy(game, id) {
  if (!running(game)) return null;
  const role = roleIn(game, id);
  if (role === "it" && (game.phase === "counting" || game.phase === "recount")) return "post";
  return role === "caught" ? "pen" : null;
}

/** A place kept inside the pen, for the caught guest's own page. */
export const inPen = ({ x, z }) => ({
  x: Math.min(pen.maxX - 0.15, Math.max(pen.minX + 0.15, x)),
  z: Math.min(pen.maxZ - 0.15, Math.max(pen.minZ + 0.15, z)),
});

/**
 * What the help box reads for a guest in a game, { status, detail }: the one
 * thing to do next. Null for a guest who does not play, and once it is over.
 */
export function nextStep(game, id, { touch = false } = {}) {
  const role = roleIn(game, id);
  if (!role || game.phase === "over") return null;
  const count = game.players.length;
  const lines = {
    gathering: {
      player:
        game.by === id && count >= GAME.min
          ? ["깡통차기 · 친구를 모으는 중", touch ? "깡통 위의 지금 시작을 누르면 바로 해요." : "깡통에서 E를 누르면 바로 시작해요."]
          : ["깡통차기 · 친구를 모으는 중", "원에 온 친구가 끼면 시작해요."],
    },
    counting: {
      it: ["술래예요 · 눈을 감고 세는 중", "다 세면 숨은 친구를 찾으러 가요."],
      hider: ["숨으세요!", "술래가 세는 동안 보이지 않는 곳으로."],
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

const RESULT = {
  it: { caught: "모두 잡았어요" },
  hiders: { time: "끝까지 버텼어요" },
};

/**
 * The banner over the scene while a game is on, for the guest `id`:
 * { title, detail, time, dark, leave } or null. `time` is the seconds that
 * count down, written as the guest reads them; `dark` { count, line } is the
 * 술래's shut eyes; `leave` is the guest's 나가기: true while gathering, where a
 * guest can come back, "ask" once the game runs, where they cannot and the
 * key wants a second press, false for a guest who does not play or a result. A guest who does not play sees the
 * gathering only on the park's ground (`near`), and the result wherever they are.
 */
export function banner(game, id, { now, names, near = false }) {
  if (!game || game.kind !== "kankeri") return null;
  const role = roleIn(game, id);
  const it = game.it ? named(names, game.it) : null;
  if (game.phase === "over") {
    const { winner, why } = game.result;
    const title = winner === "it" ? (role === "it" ? "술래의 승리!" : `술래 ${it}의 승리!`) : "숨은 쪽의 승리!";
    return { title, detail: `깡통차기 · ${RESULT[winner]?.[why] ?? ""}`, time: null, dark: null, leave: false, result: winner };
  }
  if (!role && !(near && game.phase === "gathering")) return null;
  if (game.phase === "gathering")
    return { title: `깡통차기 · ${game.players.length}명`, detail: role ? "친구를 모으는 중" : "원에서 끼면 같이 해요", time: String(secondsTo(game.until, now)), dark: null, leave: Boolean(role) };
  const hiders = game.players.length - 1;
  const tally = `잡힘 ${game.caught.length}/${hiders}`;
  if (game.phase === "counting" || game.phase === "recount") {
    const count = secondsTo(game.until, now);
    const again = game.phase === "recount";
    return {
      title: role === "it" ? "눈을 감고 세는 중" : `술래 ${it}이 세는 중`,
      detail: again ? "깡통이 차였어요 · 모두 풀려났어요" : "숨으세요!",
      time: String(count),
      dark: role === "it" ? { count: String(count), line: again ? "깡통이 차였어요. 다섯을 다시 세요." : "눈을 감고 열을 세요." } : null,
      leave: "ask",
    };
  }
  return {
    title: role === "it" ? "술래예요" : `술래 ${it}`,
    detail: game.phase === "racing" ? `${game.found.map((found) => named(names, found)).join(", ")} 들킴 · ${tally}` : tally,
    time: clock(secondsTo(game.endsAt, now)),
    dark: null,
    leave: "ask",
  };
}

/**
 * What a guest reads and sees of one thing that happened in a game (a
 * `game` event of the room): { line, toast, shout } or null. `line` goes to
 * the live region, and over the scene as well when `toast`; `shout`
 * { id, text } is a bubble over that guest's head, there for anyone who
 * looks. `game` is the session as the snapshot has it. The gathering, the
 * start and the result are told to every guest of the room; what happens in
 * between is told to those who play, and a guest who does not reads nothing.
 */
export function newsOf(event, { myId, names, game = null, touch = false }) {
  if (event.game !== "kankeri") return null;
  const who = event.id ? named(names, event.id) : null;
  const mine = event.id === myId;
  const playing = (event.players ?? game?.players ?? []).includes(myId);
  const told = (line, shout = null) => ({ line, toast: true, shout });
  /** Between players only: a guest who does not play sees the shout and reads nothing. */
  const among = (line, shout = null) => (playing ? told(line, shout) : shout ? { line: null, toast: false, shout } : null);
  switch (event.what) {
    case "gather":
      return told(mine ? "깡통차기를 열었어요. 20초 동안 친구를 기다려요." : `${who}이 공원에서 깡통차기를 열었어요. ${touch ? "운동장 원의 깡통을 누르면 껴요." : "운동장 원에서 E를 누르면 껴요."}`);
    case "join":
      return mine ? told(`깡통차기에 꼈어요 · ${event.count}명`) : among(`${who}이 깡통차기에 꼈어요 · ${event.count}명`);
    case "leave":
      return mine ? told("깡통차기에서 빠졌어요.") : among(`${who}이 깡통차기에서 빠졌어요.`);
    case "off": {
      if (!playing) return null;
      if (!event.begun) return told("친구가 모이지 않아 깡통차기를 접었어요.");
      return told(event.why === "it" ? "술래가 떠나서 이번 판은 없던 일로 해요." : "숨을 친구가 남지 않아 이번 판은 없던 일로 해요.");
    }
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
