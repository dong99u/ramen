// 놀이 방법: the park games' guides (play/guide.js), as the page teaches them. The words are kept true to the rules by test: every role has its row, and every number is read from the rules, none typed.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { CALLS, PACE } from "../../shared/game.js";
import { KANKERI } from "../../shared/kankeri.js";
import { defaultRules } from "../../shared/room-core.js";
import { publicRules } from "../../shared/protocol.js";
import * as daruma from "../play/daruma.js";
import * as kankeri from "../play/kankeri.js";
import * as beigoma from "../play/beigoma.js";
import * as keidoro from "../play/keidoro.js";
import { SITUATIONS, briefOf, controlsOf, firstOf, learn, numbersIn, readLearnt } from "../play/guide.js";
import { banner, guideCard } from "../play/playground.js";

const games = { kankeri, daruma, keidoro, beigoma };
const NOW = 1_000_000;
const names = new Map([["it", "동규"], ["a", "하루"], ["b", "민지"], ["w", "유나"]]);
/** The names of the icons src/icons.js draws: it imports SVGs, which only the bundler reads. */
const drawn = readFileSync(new URL("../icons.js", import.meta.url), "utf8").match(/export const icons = \{([^}]*)\}/)[1].split(",").map((name) => name.trim());
/** The numbers a guide may say, out of a room's rules: its seconds and minutes, its metres, and the seconds of the shouts' table. */
const said = (rules) => new Set([...Object.entries(rules).filter(([name, value]) => /Ms$/.test(name) && Number.isFinite(value)).flatMap(([, ms]) => [String(Math.round(ms / 1000)), String(Math.round(ms / 60000))]), String(KANKERI.sight), ...Object.values(CALLS).map((row) => String(Math.round(row.showMs / 1000)))]);
/** A room whose every time is another, and none of them a number someone would type. */
const odd = { ...defaultRules, kankeriCountMs: 13000, kankeriRecountMs: 7000, kankeriRoundMs: 11 * 60000, darumaReadyMs: 17000, darumaRoundMs: 9 * 60000, keidoroCountMs: 19000, keidoroSafeMs: 23000, keidoroRoundMs: 14 * 60000, beigomaThrowMs: 17000, beigomaBattleMs: 23000, dashRestMs: 29000 };

test("놀이 방법의 모양: 놀이마다 한 줄 소개, 차례대로의 서너 걸음, 누가 이기는지, 역할마다의 한 줄씩, 처음 겪는 일마다의 한 줄이 있다", () => {
  for (const [kind, page] of Object.entries(games)) {
    const guide = page.GUIDE;
    assert.deepEqual(guide, page.guideOf(null), `${kind}: GUIDE는 놀이 자신의 값으로 만든 것이다`);
    assert.ok(guide.intro.length > 8 && !guide.intro.includes("\n"), `${kind}: 한 줄 소개`);
    assert.ok(guide.steps.length >= 3 && guide.steps.length <= 4, `${kind}: 서너 걸음`);
    for (const step of guide.steps) {
      assert.ok(drawn.includes(step.icon), `${kind}: 그림 "${step.icon}"이 icons.js에 있다`);
      assert.ok(step.title.length <= 16 && step.text.length <= 52, `${kind}: 걸음마다 짧은 제목과 두 줄 안쪽의 글 (${step.title}: ${step.text.length}자)`);
    }
    assert.deepEqual(Object.keys(guide.roles).sort(), Object.keys(page.ROLES).sort(), `${kind}: ROLES의 역할마다 한 줄씩 있다`);
    for (const [role, row] of Object.entries(guide.roles)) for (const line of [row.goal, row.watch, row.how.key, row.how.touch]) assert.ok(typeof line === "string" && line.length > 4 && line.length <= 60, `${kind} ${role}: ${line}`);
    assert.ok(Object.keys(guide.win).length === 2, `${kind}: 두 편이 각각 어떻게 이기는지`);
    for (const situation of Object.keys(guide.firsts)) assert.ok(SITUATIONS.includes(situation), `${kind}: "${situation}"은 아는 상황이다`);
    for (const situation of ["fenced", "caught", "dash", ...(kind === "beigoma" ? [] : ["call"])]) assert.ok(guide.firsts[situation], `${kind}: ${situation}의 첫 한 줄`);
  }
  assert.ok(kankeri.GUIDE.firsts.found && kankeri.GUIDE.firsts.freed && keidoro.GUIDE.firsts.freed, "들킨 것과 풀려난 것은 그 일이 있는 놀이에");
  // 역할의 조작은 기기마다 다르게 말한다: 키보드의 말에는 E나 Shift나 C 같은 키가, 엄지의 말에는 없다.
  for (const [kind, page] of Object.entries(games)) for (const [role, row] of Object.entries(page.GUIDE.roles)) assert.doesNotMatch(row.how.touch, /\b(E|Shift|Space|WASD|X)\b|C로/, `${kind} ${role}: 엄지의 말에 키 이름이 없다`);
});

test("숫자는 규칙에서 읽는다: 방의 시간을 모두 다른 값으로 바꾸면 놀이 방법의 숫자가 그대로 따라 바뀌고, 규칙에 없는 숫자는 하나도 없다", () => {
  for (const [kind, page] of Object.entries(games)) {
    for (const [what, rules] of [["놀이의 값", defaultRules], ["바꾼 방", odd]]) {
      const numbers = numbersIn(page.guideOf(rules));
      assert.ok(numbers.length >= 2, `${kind}: 숫자를 말한다 (${numbers})`);
      for (const number of numbers) assert.ok(said(rules).has(number), `${kind} · ${what}: "${number}"은 규칙에 있는 숫자다`);
    }
    const [own, other] = [numbersIn(page.guideOf(defaultRules)), numbersIn(page.guideOf(odd))];
    assert.equal(own.length, other.length);
    // The sight of 깡통차기 and the seconds a shout shows are tables of the game, not a room's rule: they stay. Everything else moves with the room.
    const fixed = new Set([String(KANKERI.sight), ...Object.values(CALLS).map((row) => String(Math.round(row.showMs / 1000)))]);
    own.forEach((number, n) => assert.ok(number !== other[n] || fixed.has(number), `${kind}: ${n}번째 숫자 "${number}"이 방의 규칙을 따라 바뀐다`));
  }
  const text = JSON.stringify(kankeri.guideOf(odd));
  assert.ok(text.includes("13초를 세요") && text.includes("7초를 다시") && text.includes("11분") && text.includes("29초에 한 번"), "바꾼 방의 깡통차기");
  assert.ok(JSON.stringify(keidoro.guideOf(odd)).includes("23초 동안"), "바꾼 방의 케이도로");
  assert.ok(JSON.stringify(beigoma.guideOf(odd)).includes("17초") && JSON.stringify(beigoma.guideOf(odd)).includes("23초"), "바꾼 방의 베이고마");
  assert.match(controlsOf(false, odd).find((row) => row.key === "C").does, /29초에 한 번/, "조작의 대시도 방의 값");
  // The page reads a room's rules from its welcome: every time a guide says is among those the welcome carries.
  const told = publicRules(odd);
  for (const page of Object.values(games)) assert.deepEqual(page.guideOf(told), page.guideOf(odd), "인사에 실린 규칙만으로 같은 놀이 방법이 나온다");
  assert.match(controlsOf(true, null).find((row) => row.key.includes("바람")).does, new RegExp(`${PACE.dashRestMs / 1000}초에 한 번`));
});

test("카드: 한 판(panel)이 어느 놀이든 그린다. 이름과 소개, 걸음, 이기는 법, 그리고 손에 든 기기의 조작", () => {
  for (const kind of Object.keys(games)) {
    const card = guideCard(kind, { rules: publicRules(defaultRules), touch: false });
    assert.deepEqual(Object.keys(card), ["kind", "name", "native", "intro", "steps", "win", "controls"]);
    assert.deepEqual([card.kind, card.name, card.steps, card.win], [kind, games[kind].WORDS.name, games[kind].GUIDE.steps, Object.values(games[kind].GUIDE.win)]);
    assert.ok(card.controls.some((row) => row.key === "W A S D") && card.controls.some((row) => row.key === "?"), "키보드의 조작");
    const thumb = guideCard(kind, { touch: true }).controls;
    assert.ok(thumb.some((row) => row.key === "왼쪽 막대") && !thumb.some((row) => /W A S D|Space/.test(row.key)), "엄지의 조작");
  }
  assert.equal(guideCard("nothing"), null);
});

test("띠의 열쇠와 역할 소개: 낀 손님의 띠에는 놀이 방법, 구경하는 띠에는 규칙 보기가 있고, 세는 동안에는 제 역할의 소개가 실린다", () => {
  const how = { now: NOW, names, where: "play", rules: null };
  const counting = { kind: "keidoro", phase: "counting", players: ["it", "a", "b"], by: "a", its: ["it"], jailed: [], safe: {}, until: NOW + 5000 };
  const chase = { ...counting, phase: "chase", until: null, endsAt: NOW + 90_000 };
  assert.deepEqual(banner(counting, "a", how).guide, { kind: "keidoro", label: "놀이 방법" });
  assert.deepEqual(banner(counting, "w", { ...how, where: "near" }).guide, { kind: "keidoro", label: "규칙 보기" });
  assert.equal(banner(counting, "w", { ...how, where: "far" }).guide, null, "한 줄 띠에는 없다");
  assert.deepEqual(banner({ kind: "daruma", phase: "gathering", players: ["a"], by: "a", until: NOW + 90_000 }, "a", how).guide, { kind: "daruma", label: "놀이 방법" }, "모으는 동안에도 있다");
  const thief = banner(counting, "a", how).brief;
  assert.deepEqual(thief, { badge: "도둑", side: "run", ...(({ goal, watch, how: way }) => ({ goal, watch, how: way.key }))(keidoro.GUIDE.roles.thief) }, "도둑의 소개: 할 일, 조심할 것, 조작");
  const police = banner(counting, "it", how);
  assert.deepEqual([police.brief.badge, police.brief.goal, Boolean(police.dark)], ["경찰", keidoro.GUIDE.roles.police.goal, true], "경찰의 소개는 어두운 화면의 숫자 아래에 뜬다");
  assert.equal(banner(counting, "a", { ...how, touch: true }).brief.how, keidoro.GUIDE.roles.thief.how.touch, "휴대폰에서는 엄지의 조작");
  assert.equal(banner(chase, "a", how).brief, null, "다 세면 소개는 사라진다");
  const ready = { kind: "daruma", phase: "ready", players: ["it", "a", "b"], by: "a", it: "it", caught: [], until: NOW + 4000 };
  assert.deepEqual([banner(ready, "it", how).brief.badge, banner(ready, "a", how).brief.badge], ["술래", "달리는 중"], "다루마상은 출발선에 서는 동안");
  const hide = { kind: "kankeri", phase: "counting", players: ["it", "a", "b"], by: "a", it: "it", until: NOW + 5000, found: [], caught: [] };
  assert.deepEqual([banner(hide, "a", how).brief.goal, banner({ ...hide, phase: "recount" }, "a", how).brief], [kankeri.GUIDE.roles.hider.goal, null], "깡통차기는 처음 세는 동안만: 깡통이 차인 뒤의 다섯은 이미 해 본 판이다");
  for (const page of Object.values(games)) for (const role of Object.keys(page.ROLES)) assert.ok(briefOf(page.GUIDE, page.ROLES, role), role);
  assert.equal(briefOf(keidoro.GUIDE, keidoro.ROLES, "nobody"), null);
});

test("처음 겪는 일: 띠가 그 일을 큰 한 줄로 한 번 말하고, 읽은 뒤에는 짧은 한 줄로 돌아간다. 급한 일이 먼저다", () => {
  const fresh = readLearnt(null);
  const how = { now: NOW, names, where: "play", rules: null, learnt: fresh };
  const chase = { kind: "keidoro", phase: "chase", players: ["it", "a", "b"], by: "a", its: ["it"], jailed: ["b"], safe: {}, endsAt: NOW + 90_000 };
  assert.deepEqual(banner(chase, "b", how).first, { key: "keidoro:caught", line: keidoro.GUIDE.firsts.caught }, "잡힌 손님");
  assert.deepEqual(banner(chase, "a", how).first, { key: "keidoro:call", line: keidoro.GUIDE.firsts.call }, "외칠 수 있는 손님");
  assert.equal(banner(chase, "a", { ...how, dash: true }).first.key, "keidoro:call", "외침이 대시보다 먼저");
  assert.equal(banner(chase, "a", { ...how, fenced: true, dash: true }).first.key, "keidoro:fenced", "문턱에서 멈춘 것이 가장 먼저");
  assert.equal(banner({ ...chase, jailed: [], safe: { b: NOW + 2000 } }, "b", how).first.key, "keidoro:freed", "방금 풀려난 도둑");
  assert.equal(banner(chase, "it", { ...how, dash: true }).first.key, "keidoro:dash", "경찰은 대시부터");
  assert.equal(banner(chase, "it", how).first, null, "말할 것이 없으면 없다");
  let learnt = fresh;
  for (const key of ["keidoro:call", "keidoro:dash"]) learnt = learn(learnt, { first: key });
  assert.equal(banner(chase, "a", { ...how, learnt, dash: true }).first, null, "읽은 줄은 다시 뜨지 않는다");
  assert.equal(banner(chase, "a", { ...how, learnt, dash: true }).hint, "감옥의 금으로 달려가 부딪히면 모두 풀려나요.", "그 뒤로는 짧은 한 줄");
  assert.equal(banner(chase, "b", { ...how, learnt }).first.key, "keidoro:caught", "다른 일은 처음이면 뜬다");
  const racing = { kind: "kankeri", phase: "racing", players: ["it", "a", "b"], by: "a", it: "it", endsAt: NOW + 90_000, found: ["a"], caught: [] };
  assert.equal(banner(racing, "a", how).first.key, "kankeri:found", "깡통차기에서 들킨 손님");
  assert.equal(banner(racing, "b", { ...how, freed: true }).first.key, "kankeri:freed", "깡통이 차여 풀려난 손님");
  assert.equal(banner(racing, "a", { ...how, learnt: undefined }).first, null, "읽은 것을 모르는 화면(테스트의 띠)에는 없다");
  assert.equal(banner(chase, "w", { ...how, where: "near" }).first, null, "구경하는 손님에게는 없다");
  assert.deepEqual(firstOf(keidoro.GUIDE, "keidoro", ["dash", "caught"], fresh), { key: "keidoro:caught", line: keidoro.GUIDE.firsts.caught });
});

test("읽은 것의 기록: 브라우저에 남긴 것을 읽고, 깨진 값은 아무것도 읽지 않은 것이다", () => {
  assert.deepEqual(readLearnt(null), { cards: [], firsts: [] });
  assert.deepEqual(readLearnt("{broken"), { cards: [], firsts: [] });
  assert.deepEqual(readLearnt(JSON.stringify({ cards: ["kankeri", 3, null], firsts: "x" })), { cards: ["kankeri"], firsts: [] });
  const once = learn(readLearnt(null), { card: "daruma" });
  assert.deepEqual(learn(once, { card: "daruma" }), once, "같은 것을 두 번 적지 않는다");
  assert.deepEqual(readLearnt(JSON.stringify(learn(once, { first: "daruma:caught" }))), { cards: ["daruma"], firsts: ["daruma:caught"] });
});
