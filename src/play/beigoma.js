// ベーゴマ (shared/beigoma.js) on the page: the key west of the chalk ring,
// the throw at its rim, and what a guest reads while the tops spin.
// Nothing here keeps state.
import { BEIGOMA, beigomaOf, roleIn } from "../../shared/beigoma.js";
import { running } from "../../shared/game.js";
import { allowed } from "./emote.js";
import { briefOf, commonFirsts, ruled, seconds } from "./guide.js";
import { band, chipBanner, countClock, gatheringBanner, gatheringNews, keptOn, markIn, marksIn, momentOf, news, opener, regatherStage, resultBanner, resultStage, rosterOf, roundClock, stageOf, stoodOn, tellers, watchBanner } from "./session.js";
import { named } from "./words.js";

const { dohyo, stand, ground } = BEIGOMA;
const NAME = "베이고마";
/** A step south of the stand, clear of the west lamp, still inside the join reach. */
const CLEAR = { x: stand.x, z: stand.z - 0.95 };
const RING = { x: dohyo.x, z: dohyo.z };
const STAND_AT = [CLEAR.x, 1.1, CLEAR.z];

export const WORDS = {
  name: NAME,
  native: "ベーゴマ",
  thing: "도효",
  place: "도효",
  join: { key: "운동장 서쪽 도효에서 E를 누르면 껴요.", touch: "운동장 서쪽 도효를 누르면 껴요." },
};

export const ROLES = {
  player: { badge: "참가", side: "wait" },
  pitcher: { badge: "던지는 중", side: "run" },
  out: { badge: "탈락", side: "out" },
};

export function guideOf(rules = null) {
  const count = seconds(ruled(rules, "beigomaThrowMs", BEIGOMA.throwMs));
  const round = seconds(ruled(rules, "beigomaBattleMs", BEIGOMA.battleMs));
  const aim = { key: "가장자리에서 도효를 바라보고 E로 던져요.", touch: "가장자리에서 도효를 바라보고 던지기를 눌러요." };
  return {
    intro: "쇠 팽이를 도효에 던져 부딪히는 놀이 · 일본의 ベーゴマ",
    steps: [
      { icon: "flag", title: "가장자리에 서요", text: `던지는 시간은 ${count}초예요. 도효 바깥에서 던져요.` },
      { icon: "target", title: "바라보는 쪽으로", text: "바라보는 방향으로 나가요. 가운데를 보면 세게 돌아요." },
      { icon: "can", title: "부딪히면 밀려요", text: "팽이끼리 부딪히면 밀려요. 금 밖으로 나가거나 멈추면 져요." },
      { icon: "trophy", title: "마지막 팽이가 이겨요", text: `시간은 ${round}초예요. 끝나면 더 세게 도는 팽이가 이겨요.` },
    ],
    win: { last: "마지막으로 도는 팽이가 이겨요.", time: "시간이 끝나면 더 세게 돌던 팽이가 이겨요." },
    roles: {
      player: { goal: "친구가 모이면 연 손님이 시작해요.", watch: "시작하면 각자 팽이를 던져요.", how: { key: "도효 앞에서 E로 끼고, X로 나가요.", touch: "도효를 눌러 끼고, 띠의 나가기로 나가요." } },
      pitcher: { goal: "내 팽이가 도효 안에서 끝까지 돌게 해요.", watch: "금 밖으로 나가거나 멈추면 져요.", how: aim },
      out: { goal: "이번 팽이는 끝났어요. 남은 팽이를 봐요.", watch: "공원 밖으로는 나갈 수 없어요.", how: { key: "띠의 X로 놀이에서 나갈 수 있어요.", touch: "띠의 나가기로 놀이에서 나갈 수 있어요." } },
    },
    firsts: {
      ...commonFirsts(rules),
      caught: "팽이가 멈추거나 도효 밖으로 나갔어요.",
    },
  };
}

export const GUIDE = guideOf();

const gameOf = (view) => beigomaOf(view.cart);
const reachOf = (view) => view.rules?.beigomaThrowReach ?? BEIGOMA.throwReach;

function standBy(me) {
  const dx = me.x - CLEAR.x;
  const dz = me.z - CLEAR.z;
  const away = Math.hypot(dx, dz);
  const yaw = Math.atan2(dohyo.x - me.x, dohyo.z - me.z);
  if (away <= 0.9) return { x: me.x, z: me.z, yaw };
  return { x: CLEAR.x + (dx / away) * 0.9, z: CLEAR.z + (dz / away) * 0.9, yaw };
}

/** Where this guest stands to throw: on the rim when they are already there, keeping the way they face. */
function throwStand(me, reach) {
  const dx = me.x - dohyo.x;
  const dz = me.z - dohyo.z;
  const dist = Math.hypot(dx, dz) || 1;
  const gap = dist - dohyo.radius;
  if (gap >= 0.05 && gap <= reach) return { x: me.x, z: me.z, yaw: me.yaw };
  let x = dohyo.x + (dx / dist) * (dohyo.radius + 0.45);
  let z = dohyo.z + (dz / dist) * (dohyo.radius + 0.45);
  // The west lamp stands on this side of the ring.
  if (x < dohyo.x - dohyo.radius + 0.15 && Math.abs(z - dohyo.z) < 0.7) z = dohyo.z + (dz >= 0 ? 0.9 : -0.9);
  return { x, z, yaw: me.yaw };
}

const open = opener({ kind: "beigoma", icon: "target", words: WORDS, at: STAND_AT, stand: standBy });

const toss = {
  kind: "beigoma_throw",
  label: "던지기",
  icon: "can",
  offer: "place",
  clips: {},
  available: (view) => allowed("beigoma_throw", view),
  spots(view) {
    const game = gameOf(view);
    if (!view.me || game?.phase !== "throwing" || !game.players.includes(view.me.id) || game.tops?.[view.me.id]) return [];
    const feet = throwStand(view.me, reachOf(view));
    const span = Math.hypot(feet.x - dohyo.x, feet.z - dohyo.z) || 1;
    return [{
      at: [dohyo.x + ((feet.x - dohyo.x) / span) * dohyo.radius, 1, dohyo.z + ((feet.z - dohyo.z) / span) * dohyo.radius],
      reach: 0.7,
      stand: feet,
      label: "던지기",
    }];
  },
  line: () => null,
  stage() {},
};

export default [open, toss];

const liveOf = (game) => game.players.filter((id) => {
  const top = game.tops?.[id];
  return top ? !top.out && top.spin > 0 : game.phase === "throwing";
}).length;

export function markOf(game, id) {
  const role = roleIn(game, id);
  const won = game?.phase === "over" && game.result?.id === id;
  return markIn(ROLES, game, role, won);
}

export const hidesFrom = () => false;

export function heldBy(game, id) {
  return running(game) && roleIn(game, id) ? "ground" : null;
}

export const inPen = (pose, game, id) => (roleIn(game, id) ? keptOn(ground, pose) : pose);
export const placedBy = (event, myId, pose) => stoodOn(ground, event, myId, pose);

export function nextStep(game, id) {
  const role = roleIn(game, id);
  if (!role || game.phase === "over") return null;
  const lines = {
    throwing: game.tops?.[id]
      ? ["던졌어요.", "모두가 던지면 팽이가 돌아요."]
      : ["가장자리에서 던져요.", "도효를 바라보고 던지면 세게 돌아요."],
    battle: role === "out" ? ["이번 팽이는 끝났어요.", "남은 팽이를 봐요."] : ["팽이를 봐요.", "금 밖으로 나가거나 멈추면 져요."],
  };
  const [status, detail] = lines[game.phase] ?? [];
  return status ? { status, detail } : null;
}

const WON = { last: "마지막 팽이의 승리!", time: "세게 돈 팽이의 승리!" };
const ENDED = { spin: "끝까지 돌았어요", still: "팽이가 모두 멈췄어요", left: "상대가 나갔어요" };

export function banner(game, id, { now, names, where = "far", touch = false, rules = null }) {
  if (!game || game.kind !== "beigoma") return null;
  const role = roleIn(game, id);
  const roster = rosterOf(game, id, names, (player) => markOf(game, player));
  if (game.phase === "over") {
    const { winner, why } = game.result;
    return resultBanner(WORDS, where, { winner, title: WON[winner], why: ENDED[why], roster });
  }
  if (where === "far") return chipBanner(game, WORDS);
  if (game.phase === "gathering") return gatheringBanner(game, id, { now, roster }, WORDS);
  const clocked = game.phase === "throwing" ? countClock(game.until, now) : roundClock(game.endsAt, now);
  const tally = `도는 팽이 ${liveOf(game)}/${game.players.length}`;
  if (where === "near") return watchBanner(WORDS, { who: tally, ...clocked, roster });
  const next = nextStep(game, id);
  const mine = { step: next?.status ?? null, hint: next?.detail ?? null, ...clocked, leave: "ask", roster };
  if (game.phase === "throwing") {
    return band("full", {
      ...mine,
      title: game.tops?.[id] ? "던졌어요" : "도효 가장자리에서 던져요",
      detail: tally,
      brief: briefOf(guideOf(rules), ROLES, role, touch),
    });
  }
  return band("full", { ...mine, title: role === "out" ? "탈락했어요" : "팽이가 돌고 있어요", detail: tally });
}

function sentenceOf(event, how) {
  const gathered = gatheringNews(event, how, WORDS);
  if (gathered !== undefined) return gathered;
  const { myId, names } = how;
  const mine = event.id === myId;
  const who = event.id ? named(names, event.id) : null;
  const { playing, told, among } = tellers(event, how);
  switch (event.what) {
    case "off":
      return playing ? told("사람이 모자라 이번 판은 없던 일로 해요.") : null;
    case "start":
      return told(playing ? "베이고마가 시작됐어요. 도효 가장자리에서 던져요." : `${NAME}가 시작됐어요.`);
    case "throw":
      return mine ? told("던졌어요. 도효 안에서 돌아요.") : among(`${who}이 팽이를 던졌어요.`);
    case "battle":
      return among("팽이가 돌기 시작했어요.");
    case "out": {
      const ids = event.ids ?? [];
      if (ids.includes(myId)) return told("팽이가 나갔어요.");
      const list = ids.map((one) => named(names, one)).join(", ");
      return list ? among(`${list}의 팽이가 나갔어요.`) : null;
    }
    case "over":
      if (!event.id) return told(`${NAME} · ${ENDED[event.why] ?? "끝났어요."}`);
      return told(event.id === myId ? `${WON[event.winner]} 내가 이겼어요.` : `${NAME} · ${named(names, event.id)}이 이겼어요.`);
    default:
      return null;
  }
}

const MOMENTS = {
  start: {
    player: ["start", "베이고마 시작!", "도효 가장자리에서 던져요"],
    watcher: ["start", `${NAME} 시작!`, "도효를 봐요"],
  },
  throw: {
    doer: ["got", "던졌다!", "도효 안에서 돌아요"],
    player: ({ who }) => ["got", `${who} 던졌다!`, "도효를 바라보면 세게 돌아요"],
  },
  battle: {
    player: ["go", "팽이가 돌아요!", "부딪히면 밀려요"],
    watcher: ["go", `${NAME}!`, "도효 안의 팽이를 봐요"],
  },
  out: {
    target: ["caught", "나갔다!", "이번 팽이는 끝났어요"],
    player: ({ who }) => ["caught", "나갔다!", who ? `${who}의 팽이` : "도효 밖으로 나갔어요"],
  },
  over: {
    player: ({ event, myId }) => {
      if (!event.id) return ["win", "무승부", ENDED[event.why] ?? "끝났어요"];
      const won = event.id === myId;
      return [won ? "win" : "lose", WON[event.winner], `${ENDED[event.why]} · ${won ? "이겼어요" : "졌어요"}`];
    },
    watcher: ({ event }) => ["win", event.id ? WON[event.winner] : "무승부", `${NAME} · ${ENDED[event.why] ?? "끝났어요"}`],
  },
};

function castOf(event, { names, myId }) {
  const name = (id) => names.get(id) ?? "손님";
  const targets = event.what === "out" ? (event.ids ?? []) : [];
  return { ...(event.what === "throw" && event.id ? { doers: [event.id] } : null), targets, words: { event, myId, who: event.id ? name(event.id) : targets.map(name).join(", ") } };
}

const STAGES = {
  regather: (event) => regatherStage(event, RING),
  throw: ({ id }) => [{ fx: "hop", ids: [id] }],
  out: () => [{ fx: "flash", mark: "dohyo", side: "out" }],
  over: (event) => resultStage(event, event.id ? [event.id] : (event.players ?? []), RING),
};

const PLACES = [{ id: "dohyo", shape: "ring", at: RING, radius: dohyo.radius }];
const LIT = {
  throwing: () => ({ dohyo: ["run", "lit", true] }),
  battle: (game) => ({ dohyo: [liveOf(game) <= 1 ? "alert" : "run", "bright", liveOf(game) > 1] }),
};

export const marksOf = (game) => marksIn(game, PLACES, LIT);
export const newsOf = (event, how) => (event.game === "beigoma" ? news(sentenceOf(event, how), momentOf(MOMENTS, event, how, castOf(event, how)), stageOf(STAGES, event)) : null);
