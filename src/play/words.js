// The sentences of the play round. Like present/tables.js, nothing here keeps
// state: an event and the names in the cart always read the same.
import { plays } from "../../shared/play.js";

/** A guest as a sentence names them: "하루 님". It ends in a consonant, so 이, 을, 과 follow. */
export const named = (names, id) => `${names.get(id) ?? "손님"} 님`;

/**
 * What a guest is told when the room turns a play down, by the refusal's
 * `reason`. A row is a sentence, or a function of the event where `of` (whose
 * turn it is to change: "me" or "them") and `need` choose it.
 *
 * `bite` is the page's own: the room would allow the play, but the body is
 * busy with a mouthful and would not show it.
 */
export const PLAY_REFUSAL = {
  pose: ({ of, need, play }) => {
    if (of !== "them") return need === "seated" ? "앉아서만 할 수 있어요." : "서서만 할 수 있어요.";
    if (plays[play]?.target?.who === "same") return "둘 다 서 있거나 나란히 앉아 있어야 해요.";
    return need === "seated" ? "앉아 있는 손님에게만 할 수 있어요." : "서 있는 손님에게만 할 수 있어요.";
  },
  phase: ({ of }) => (of === "them" ? "그 손님은 지금 받을 수 없어요." : "지금은 할 수 없어요."),
  hold: ({ of }) => (of === "them" ? "그 손님도 캔을 들고 있어야 해요." : "캔이 있어야 해요."),
  weather: "눈이 올 때만 할 수 있어요.",
  pick: "다시 골라 주세요.",
  target: ({ play }) => NOT_THERE[play] ?? "그 손님은 여기 없어요.",
  away: "잠깐 자리를 비운 손님이에요.",
  far: "조금 더 가까이 가 주세요.",
  calm: "이 손님은 조용히 드시고 싶대요.",
  full: ({ of, play, held = "can" }) => {
    const thing = HELD[held] ?? HELD.can;
    if (of === "them") return `그 손님은 손에 ${thing} 들고 있어요.`;
    return play === "can" && held === "can" ? "캔은 하나씩만 들 수 있어요." : `${thing} 든 손으로는 할 수 없어요.`;
  },
  taken: ({ play }) => TAKEN[play] ?? "누가 앉아 있는 자리예요.",
  tooSoon: "조금 쉬었다 해 주세요.",
  tooMany: "너무 자주 했어요. 조금 쉬었다 해 주세요.",
  asking: "먼저 청한 것의 답을 기다리는 중이에요.",
  busy: ({ of }) => (of === "them" ? "그 손님은 다른 청에 답하는 중이에요." : "먼저 받은 청에 답해 주세요."),
  rest: ({ play }) =>
    plays[play]?.prank
      ? "그 손님은 방금도 장난을 받았어요. 조금 있다가 해 주세요."
      : "그 손님은 잠깐 쉬고 싶대요. 조금 뒤에 청해 주세요.",
  connecting: "골목에 연결하는 중이에요. 잠시만요.",
  noPlay: "이 포장마차는 아직 놀이를 할 수 없어요. 잠시 뒤에 다시 해 주세요.",
  bite: "한입 먹는 중이에요.",
  line: "줄을 선 손님만 재촉할 수 있어요.",
  ahead: "줄에서 바로 앞 손님에게만 할 수 있어요.",
  queued: "줄에 서 있는 동안은 제자리를 지켜 주세요.",
  robbed: "이미 누가 하나 집어 갔어요.",
  tray: "타코야키는 한 배씩만 들 수 있어요.",
  cooking: "아직 굽고 있어요. 조금만 기다려 주세요.",
  none: "사장님께 이를 일이 없어요.",
  late: "이미 늦었어요.",
  noRound: "먼저 시작해 주세요.",
  empty: "다 썼어요.",
  stamped: "이미 도장을 받은 스탬프대예요.",
  carrying: "지금 들고 있는 배달부터 가져다 주세요.",
  playing: ({ of }) => (of === "them" ? "그 손님은 놀이 중이에요. 끝나면 청해 주세요." : "놀이 중에는 청할 수 없어요."),
  // 깡통차기 (shared/kankeri.js).
  running: "지금은 한 판이 벌어지고 있어요. 끝나면 다시 열 수 있어요.",
  joined: "이미 꼈어요. 곧 시작해요.",
  alone: "친구가 한 명은 껴야 시작해요.",
  crowded: "열 명이 다 찼어요.",
  noHunt: "지금은 술래가 찾는 때가 아니에요.",
  notIt: "술래만 할 수 있어요.",
  found: "이미 부른 친구예요. 깡통을 밟으세요.",
  caught: "이미 잡힌 친구예요.",
  outside: "놀이에 끼지 않은 손님이에요.",
  nobody: "먼저 숨은 친구를 찾아 주세요.",
  otherGame: "지금은 다른 놀이를 하고 있어요. 끝나면 열 수 있어요.",
  // だるまさんが転んだ (shared/daruma.js).
  noTurn: "지금은 술래가 외치는 때가 아니에요.",
  notRunner: "달리는 친구만 할 수 있어요.",
  looking: "술래가 보고 있어요! 다시 외칠 때 누르세요.",
  early: "조금만 더 있다가요.",
  rushing: "곧 돌아봐요.",
  // ケイドロ (shared/keidoro.js).
  noChase: "지금은 쫓고 쫓기는 때가 아니에요.",
  notPolice: "경찰만 잡을 수 있어요.",
  police: "같은 편 경찰이에요.",
  safe: "방금 풀려난 도둑이에요. 조금만 더 있다가요.",
  notThief: "도둑만 풀어 줄 수 있어요.",
  // ベーゴマ (shared/beigoma.js).
  noThrow: "지금은 던지는 때가 아니에요.",
  thrown: "이미 던졌어요.",
  inside: "도효 밖에서 던져요.",
  miss: "도효를 바라보고 던져요.",
};

/** Kinds whose refusals say nothing: a jump the room turns down is over before a word of it could be read. */
const QUIET = ["jump"];

/** Whole seconds of a refusal's `wait`, at least one: what a countdown in a sentence says. */
const secondsOf = (wait) => Math.max(1, Math.ceil((wait ?? 0) / 1000));

/**
 * Where the general sentence would not tell the guest what to do, a kind says
 * it in its own words: by kind, then by reason. A row is a sentence, a
 * function of the event like a row of PLAY_REFUSAL, or, for `pose` or
 * `phase`, by whose it is, { me, them }.
 */
export const KIND_REFUSAL = {
  heckle: {
    pose: { me: "줄에 서 있을 때만 재촉할 수 있어요.", them: "앉아 있는 손님만 재촉할 수 있어요." },
    tooSoon: "사장님이 보고 계세요. 조금 있다가요.",
  },
  tap: {
    pose: { me: "줄에 서 있을 때만 할 수 있어요.", them: "줄에 선 손님에게만 할 수 있어요." },
    line: "줄에 서 있을 때만 할 수 있어요.",
  },
  shake: {
    pose: { me: "일어서서 의자 뒤로 가 주세요.", them: "앉아 있는 손님의 의자만 흔들 수 있어요." },
    far: "의자 뒤로 가 주세요.",
  },
  steal: {
    pose: { me: "옆자리에 앉아야 손이 닿아요.", them: "옆자리에 앉아야 손이 닿아요." },
    far: "옆자리에 앉아야 손이 닿아요.",
    phase: { them: "뺏어 먹을 토핑이 없어요." },
  },
  tell: {
    pose: { me: "자리에서 일어나면 이를 수 없어요." },
    target: "그 손님은 벌써 갔어요.",
  },
  takoyaki: {
    pose: { me: "일어서서 포장마차 앞으로 가 주세요." },
    far: "타코야키 포장마차 앞으로 가 주세요.",
    queued: "줄에 선 동안은 사러 갈 수 없어요. 줄 밖의 친구가 나눠 줄 수 있어요.",
    taken: "앞 손님 타코야키를 굽는 중이에요. 잠깐만요.",
  },
  takoyaki_eat: { hold: { me: "타코야키가 없어요." } },
  shoot: {
    pose: { me: "일어서서 사격 판 앞으로 가 주세요." },
    far: "사격 판 앞으로 가 주세요.",
    queued: "줄에 선 동안은 사격 판에 갈 수 없어요.",
    taken: "다른 손님이 쏘는 중이에요. 잠깐만요.",
    tooSoon: ({ wait }) => `코르크를 다시 채우는 중이에요. ${secondsOf(wait)}초 뒤에 다시 쏴 주세요.`,
  },
  goldfish: { tooSoon: ({ wait }) => `새 뜰채를 꺼내는 중이에요. ${secondsOf(wait)}초 뒤에 다시 떠 주세요.` },
  cork: { noRound: "사격 판 앞에서 시작해 주세요.", empty: "코르크를 다 쐈어요." },
  takoyaki_share: { hold: { me: "타코야키를 들고 있어야 나눠 줄 수 있어요." } },
  kankeri: {
    pose: { me: "일어서서 공원 운동장의 원으로 가 주세요." },
    phase: { me: "일어서서 공원 운동장의 원으로 가 주세요." },
    far: "운동장 한가운데 원으로 가 주세요.",
    queued: "줄에 선 동안은 놀이에 낄 수 없어요.",
  },
  daruma: {
    pose: { me: "일어서서 공원 운동장 북쪽 가로등으로 가 주세요." },
    phase: { me: "일어서서 공원 운동장 북쪽 가로등으로 가 주세요." },
    far: "운동장 북쪽 가로등 앞으로 가 주세요.",
    queued: "줄에 선 동안은 놀이에 낄 수 없어요.",
  },
  daruma_touch: { far: "기둥까지 가야 끊을 수 있어요." },
  keidoro: {
    pose: { me: "일어서서 공원 운동장의 분필 감옥으로 가 주세요." },
    phase: { me: "일어서서 공원 운동장의 분필 감옥으로 가 주세요." },
    far: "운동장의 분필 감옥 앞으로 가 주세요.",
    queued: "줄에 선 동안은 놀이에 낄 수 없어요.",
  },
  keidoro_catch: { far: "더 바짝 붙어야 잡을 수 있어요.", caught: "이미 감옥에 있는 도둑이에요." },
  keidoro_free: { far: "감옥에 닿아야 풀어 줄 수 있어요.", caught: "잡혀 있어요. 친구가 풀어 줘야 해요.", nobody: "잡힌 친구가 없어요." },
  beigoma: {
    pose: { me: "일어서서 공원 운동장 서쪽 도효로 가 주세요." },
    phase: { me: "일어서서 공원 운동장 서쪽 도효로 가 주세요." },
    far: "운동장 서쪽 도효 앞으로 가 주세요.",
    queued: "줄에 선 동안은 놀이에 낄 수 없어요.",
  },
  beigoma_throw: { far: "도효 가장자리에서 던져요.", inside: "도효 밖에서 던져요.", miss: "도효를 바라보고 던져요.", thrown: "이미 던졌어요." },
  kankeri_find: { far: "8 m 안으로 다가가야 부를 수 있어요." },
  kankeri_step: { far: "깡통까지 가야 밟을 수 있어요." },
  // 데마에 (shared/demae.js).
  demae: {
    pose: { me: "일어서서 포장마차 옆 오카모치 앞으로 가 주세요." },
    phase: { me: "일어서서 포장마차 옆 오카모치 앞으로 가 주세요." },
    far: "포장마차 옆 오카모치 앞으로 가 주세요.",
    queued: "줄에 선 동안은 배달을 나갈 수 없어요.",
    playing: "놀이에 낀 동안은 배달을 나갈 수 없어요.",
    full: ({ held }) => `${HELD[held] ?? HELD.can} 든 손으로는 오카모치를 들 수 없어요.`,
    tooSoon: ({ wait }) => `다음 그릇을 담는 중이에요. ${secondsOf(wait)}초 뒤에 다시 와 주세요.`,
  },
  demae_done: { far: "주소 앞까지 가서 건네 주세요.", noRound: "들고 있는 배달이 없어요." },
  demae_quit: { noRound: "들고 있는 배달이 없어요." },
  demae_bump: {
    noRound: "배달 중인 손님에게만 할 수 있어요.",
    pose: { me: "일어서서 곁으로 가 주세요.", them: "서 있는 손님에게만 할 수 있어요." },
    far: "바로 곁까지 가야 칠 수 있어요.",
  },
  // 고슈인 (shared/rally.js).
  goshuin: {
    stamped: "이 스탬프대의 도장은 이미 받았어요.",
    pose: { me: "일어서서 스탬프대 앞으로 가 주세요." },
    far: "스탬프대 앞으로 가 주세요.",
    queued: "줄에 선 동안은 스탬프대에 갈 수 없어요.",
    pick: "이 스탬프대는 아직 도장을 받을 수 없어요.",
  },
};

/** What a guest has in the hand, as a full hand's sentence names it (`held` of the refusal; absent, the can). */
const HELD = { can: "캔을", tako: "타코야키를", okamochi: "오카모치를" };

/** What `target` means for a kind that is done at a place: the place is not there right now. */
const NOT_THERE = { pet: "고양이가 지금은 손이 닿지 않아요." };

/** What `taken` means where it is not a seat. */
const TAKEN = { pet: "다른 손님이 쓰다듬고 있어요." };

/** Why a bite waits for a play of two (play/pick.js `biteWaits`). */
export const BITE_WAITS = {
  asking: "청한 것의 답을 기다리는 동안에는 먹을 수 없어요.",
  pair: "같이 하던 것을 마치고 드세요.",
};

/** A reason no row names: a later kind's own guard that came without its sentence. */
const NOT_NOW = "지금은 할 수 없어요.";

/** An answer the room would not take: the request is over, or the choice is not one of the kind's. */
export const ANSWER_REFUSAL = {
  gone: "이미 지나간 청이에요.",
  pick: PLAY_REFUSAL.pick,
};

/** The sentence for a `refused` play, or for what `available` of a kind answered: { reason, of?, need?, play? }. */
export function playRefusal(event) {
  if (QUIET.includes(event.play)) return null;
  const own = KIND_REFUSAL[event.play]?.[event.reason];
  const mine = typeof own === "function" ? own(event) : typeof own === "object" ? own[event.of ?? "me"] : own;
  if (mine) return mine;
  const row = PLAY_REFUSAL[event.reason] ?? NOT_NOW;
  return typeof row === "function" ? row(event) : row;
}

export const answerRefusal = (event) => ANSWER_REFUSAL[event.reason] ?? null;

/** Told to the guest who asked, by the `why` of `declined`. Any other `why` is the table's reason at the moment of the yes. */
const DECLINED_ASKER = {
  no: (who) => `${who}이 다음에 하재요.`,
  expired: (who) => `${who}의 답이 없었어요.`,
  left: (who) => `${who}이 자리를 떠났어요.`,
  away: (who) => `${who}의 연결이 잠깐 끊겼어요.`,
};

/** Told to the guest who was asked. Their own no and a request that ran out need no words: the prompt goes. */
const DECLINED_ASKED = {
  no: () => null,
  expired: () => null,
  left: (who) => `${who}이 자리를 떠났어요.`,
  away: () => null,
};

const OTHER = { me: "them", them: "me" };

/**
 * The sentence for a `declined` event, for the one of the two who reads it,
 * or null. `names` maps guest id to name. The event's `of` is whose turn it
 * was to change as the guest who asked would be told, so the guest who was
 * asked reads it turned round. A pose the two must share is about both,
 * whichever of them sat down or got up, and a room that does not say `of`
 * reads as "them": those read the same to both.
 */
export function declinedLine(event, { myId, names }) {
  const asker = event.id === myId;
  if (!asker && event.to !== myId) return null;
  const row = (asker ? DECLINED_ASKER : DECLINED_ASKED)[event.why];
  if (row) return row(named(names, asker ? event.to : event.id));
  const pair = event.why === "pose" && plays[event.play]?.target?.who === "same";
  const of = (asker || pair ? event.of : OTHER[event.of]) ?? "them";
  return playRefusal({ reason: event.why, of, play: event.play });
}

/**
 * The request prompt's line: "하루 님이 하이파이브를 청해요". `ask` is the kind's own word for what is asked,
 * or for a request that is no asking, `ask(who, event, names)` the whole line for "asked" and "asker".
 */
export const requestLine = (event, names, ask) =>
  typeof ask === "function" ? ask("asked", event, names) : `${named(names, event.id)}이 ${ask} 청해요`;

/** Told to the guest whose request is out. */
export const requestedLine = (event, names, ask) =>
  typeof ask === "function" ? ask("asker", event, names) : `${named(names, event.to)}께 ${ask} 청했어요.`;

/**
 * Line for the live region when a play happened. `kind` is the page's entry
 * for it: `did` is what one guest did ("박수를 쳤어요"), `together` what two
 * did ("하이파이브를 했어요"). A kind that one guest does to another, or the
 * owner to a guest, reads differently to each of them and says it itself:
 * `line(event, { myId, names })`.
 */
export function playedLine(event, kind, { myId, names }) {
  if (!kind) return null;
  if (kind.line) return kind.line(event, { myId, names });
  if (event.to && kind.together) {
    if (event.id === myId) return `${named(names, event.to)}과 ${kind.together}`;
    if (event.to === myId) return `${named(names, event.id)}과 ${kind.together}`;
    return `${named(names, event.id)}과 ${named(names, event.to)}이 ${kind.together}`;
  }
  if (!kind.did) return null;
  return event.id === myId ? kind.did : `${named(names, event.id)}이 ${kind.did}`;
}
