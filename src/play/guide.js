// 놀이 방법: how a 놀이터 놀이 is taught in the game, the part every game's
// file does alike. A game's own file says its rules in plain words as one
// `GUIDE` (built by its `guideOf(rules)`, so every number in it is the
// room's rule and none is typed):
//
//   intro   one line: what the game is
//   steps   [{ icon, title, text }], three or four, in the order they are played. `icon` is a key of src/icons.js
//   win     { [side]: line } who wins, a line a side
//   roles   { [role]: { goal, watch, how: { key, touch } } }, a row a role of the game's `ROLES`: what they are
//           after, what to look out for, and how it is done with a keyboard and with a thumb
//   firsts  { [situation]: line } what a guest reads the first time they are in each of `SITUATIONS`
//
// One panel of the HUD draws any of them (hud.js `showGuide`), a card
// beside the count draws a role's `brief`, and the band says a `first`
// line once. What a guest has read already is kept by the page (game.js)
// in the browser's storage, as `readLearnt` and `learn` write it. Nothing
// here keeps state.
import { paceIn } from "../../shared/game.js";

/** The situations a guest is told about the first time they are in them, most pressing first. */
export const SITUATIONS = Object.freeze(["fenced", "found", "freed", "caught", "call", "dash"]);

/** Whole seconds of `ms`, as a guide says them. */
export const seconds = (ms) => String(Math.round(ms / 1000));
/** Whole minutes of `ms`. */
export const minutes = (ms) => String(Math.round(ms / 60000));

/** The room's rule `name` when the page was told it, else the game's own value: a guide reads its numbers through this. */
export const ruled = (rules, name, own) => rules?.[name] ?? own;

/** The lines every game's `firsts` has alike: the edge of the park, and the dash with the room's own numbers. */
export function commonFirsts(rules = null) {
  const { dashRestMs } = paceIn(rules);
  return {
    fenced: "놀이는 공원 안에서만 해요. 판이 끝나면 다시 나갈 수 있어요.",
    dash: `대시가 준비됐어요! 바람 버튼(키보드는 C)을 누르면 잠깐 훨씬 빨리 달려요. ${seconds(dashRestMs)}초에 한 번 쓸 수 있어요.`,
  };
}

/**
 * How the body is moved in any game, for the device in hand: [{ key, does }],
 * a row a control. `touch` is a phone; `rules` the room's (the dash's rest).
 */
export function controlsOf(touch, rules = null) {
  const rest = seconds(paceIn(rules).dashRestMs);
  return touch
    ? [
        { key: "왼쪽 막대", does: "걸어요. 끝까지 밀면 달려요." },
        { key: "화면 끌기", does: "둘러봐요." },
        { key: "오른쪽 둥근 버튼", does: "뛰어올라요." },
        { key: "그 위의 바람 버튼", does: `대시: 잠깐 훨씬 빨리 달려요. ${rest}초에 한 번.` },
        { key: "말이 적힌 버튼", does: "외쳐요. 역할마다 달라요." },
        { key: "띠의 나가기", does: "놀이에서 빠져요." },
      ]
    : [
        { key: "W A S D", does: "걸어요. Shift를 같이 누르면 달려요." },
        { key: "마우스 끌기", does: "둘러봐요." },
        { key: "Space", does: "뛰어올라요." },
        { key: "C", does: `대시: 잠깐 훨씬 빨리 달려요. ${rest}초에 한 번.` },
        { key: "1 · 2", does: "외쳐요. 역할마다 달라요." },
        { key: "X", does: "놀이에서 빠져요." },
        { key: "?", does: "이 놀이 방법을 다시 봐요." },
      ];
}

/**
 * A role's brief as a guest reads it while the game counts in: { badge,
 * side, goal, watch, how }, `how` for the device in hand. `marks` is the
 * game's `ROLES`. Null for a role the guide says nothing of.
 */
export function briefOf(guide, marks, role, touch = false) {
  const row = guide.roles[role];
  const mark = marks[role];
  return row && mark ? { badge: mark.badge, side: mark.side, goal: row.goal, watch: row.watch, how: touch ? row.how.touch : row.how.key } : null;
}

/**
 * The line a guest reads of the situation they are in for the first time:
 * { key, line }, or null when they have read them all. `now` are the
 * situations they are in (names of `SITUATIONS`, any order), `learnt` what
 * they have read (`readLearnt`), `kind` the game.
 */
export function firstOf(guide, kind, now, learnt) {
  const key = SITUATIONS.find((one) => now.includes(one) && guide.firsts[one] && !learnt.firsts.includes(`${kind}:${one}`));
  return key ? { key: `${kind}:${key}`, line: guide.firsts[key] } : null;
}

/** The word on the band's key that opens the card: a player asks how it is played, a guest who stands by reads the rules. */
const GUIDE_KEY = { full: "놀이 방법", watch: "규칙 보기" };

/**
 * A band with what teaches the game on it: `guide` { kind, label }, the
 * key that opens the card of game `kind` (a chip has none), and `first`
 * { key, line }, the line of a situation the guest is in for the first
 * time (`firstOf`), which the band says in place of its hint.
 */
export function teachBand(model, kind, first = null) {
  if (!model || !GUIDE_KEY[model.size]) return model;
  return { ...model, guide: { kind, label: GUIDE_KEY[model.size] }, ...(first ? { first } : null) };
}

/** The name the browser keeps what a guest has read under. */
export const LEARNT_STORE = "ramen-guide";

/** What a guest has read, out of what the browser kept: { cards: [kind], firsts: ["kind:situation"] }. Anything else in there is nothing read. */
export function readLearnt(text) {
  try {
    const kept = JSON.parse(text ?? "null");
    const list = (value) => (Array.isArray(value) ? value.filter((one) => typeof one === "string").slice(0, 200) : []);
    return { cards: list(kept?.cards), firsts: list(kept?.firsts) };
  } catch {
    return { cards: [], firsts: [] };
  }
}

/** `learnt` with one more thing read: the card of game `card`, or the first line `first` ("kind:situation"). */
export const learn = (learnt, { card = null, first = null }) => ({
  cards: card && !learnt.cards.includes(card) ? [...learnt.cards, card] : learnt.cards,
  firsts: first && !learnt.firsts.includes(first) ? [...learnt.firsts, first] : learnt.firsts,
});

/** Every number a guide says, as it is written: the digits of each of its lines, in order. For the test that none is typed. */
export function numbersIn(guide) {
  const lines = [guide.intro, ...guide.steps.flatMap((step) => [step.title, step.text]), ...Object.values(guide.win), ...Object.values(guide.roles).flatMap((row) => [row.goal, row.watch, row.how.key, row.how.touch]), ...Object.values(guide.firsts)];
  return lines.flatMap((line) => line.match(/\d+(?:\.\d+)?/g) ?? []);
}
