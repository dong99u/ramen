import assert from "node:assert/strict";
import test from "node:test";
import { KEIDORO } from "../../shared/keidoro.js";
import { sendable } from "../../shared/protocol.js";
import { plays } from "../../shared/play.js";
import { eventsFor } from "../analytics.js";
import { interactables } from "../play/focus.js";
import { helpOffers, offers, places } from "../play/index.js";
import { banner, contactsOf, heldBy, hidesFrom, inPen, markOf, marksOf, newsOf, placedBy, postOf, turnOf } from "../play/playground.js";
import { nextStep } from "../play/keidoro.js";
import { EFFECTS, TONES } from "../play/session.js";
import { BODY } from "../play/staging.js";
import { playRefusal } from "../play/words.js";

const { jail, gate, ground } = KEIDORO;
const NOW = 1_000_000;
const names = new Map([["p", "동규"], ["a", "하루"], ["b", "민지"], ["c", "유나"], ["w", "지호"]]);
const guest = (id, x, z) => ({ id, name: names.get(id), x, z, stool: null, visit: { phase: "street" } });
/** The police guest stands a metre from thief a; thief b is in the jail, thief c out on the field; w only watches. */
const crowd = [guest("p", 14, 46), guest("a", 15, 46), guest("b", jail.minX + 0.3, jail.minZ + 0.4), guest("c", jail.maxX + 2, jail.minZ + 1), guest("w", gate.x + 0.4, gate.z + 0.6)];
const round = { kind: "keidoro", players: ["p", "a", "b", "c"], by: "a", its: ["p"], jailed: [], safe: {} };
const count = { ...round, phase: "counting", until: NOW + 6200 };
const chase = (more) => ({ ...round, phase: "chase", endsAt: NOW + 95_000, ...more });
const gathering = { kind: "keidoro", phase: "gathering", players: ["a"], by: "a", until: NOW + 12_000 };
/** The play view of guest `id` (game.js `playView`) with `game` on. */
const view = (id, game, { kinds = sendable(plays), touch = false, rules = null, at = null } = {}) => ({
  now: NOW,
  me: { ...crowd.find((one) => one.id === id), ...at },
  cart: { guests: crowd, waiting: [], held: [], ...(game ? { game } : null) },
  cooling: {},
  rules,
  kinds,
  touch,
});
/** The word on guest `id`'s name tag. */
const gameBadge = (game, id, now) => markOf(game, id, now)?.badge ?? null;
/** What a guest reads of a band, in the order they read it. */
const read = (band) => [band.size, band.title, band.detail, band.step, band.time, band.leave];
const spot = (id, game, how) => places(view(id, game, how)).find((place) => place.kind.startsWith("keidoro")) ?? null;
/** What guest `id`'s body touches right now, as their page says it to the room (play/playground.js `contactsOf`): [kind, target]. `how.touched` is what it said a moment ago. */
const touches = (id, game, { touched = {}, inside = {}, clock = 5000, ...how } = {}) => contactsOf(game, { ...view(id, game, how), clock, touched, inside, feet: { airborne: false, landedMs: Infinity } }).sends.map((hit) => [hit.kind, hit.target ?? null]);
const over = (id, target, game, how) => offers("guest", view(id, game, how), crowd.find((one) => one.id === target)).map((offer) => [offer.kind, offer.off?.reason ?? null]);

test("감옥의 키: 놀이가 없으면 케이도로, 모으는 동안에는 끼기, 연 손님에게는 시작이고, 판이 벌어지거나 다른 놀이를 하면 사라진다", () => {
  assert.deepEqual([spot("w").kind, spot("w").label, spot("w").off, spot("w").status], ["keidoro", "케이도로", null, "케이도로 (ケイドロ, 경찰과 도둑) 자리예요."]);
  assert.deepEqual(spot("c").off, { reason: "far" }, "몇 걸음 떨어져 있으면 E가 걸어가서 한다");
  assert.ok(Math.hypot(spot("c").stand.x - gate.x, spot("c").stand.z - gate.z) < KEIDORO.joinReach, "문에서 방이 받아 주는 거리 안으로 걸어간다");
  assert.ok(spot("w").at[0] > jail.minX && spot("w").at[0] < jail.maxX && spot("w").at[2] > jail.minZ && spot("w").at[2] < jail.maxZ, "키는 감옥 위에 뜬다");
  assert.deepEqual([spot("w", gathering).label, spot("w", gathering).status], ["끼기", "케이도로를 모으는 중이에요 · 1명"]);
  assert.equal(spot("a", gathering), null, "혼자 연 손님에게는 누를 것이 없다");
  assert.equal(spot("a", { ...gathering, players: ["a", "w"] }).label, "시작");
  assert.equal(spot("w", count), null, "벌어진 판에는 끼는 키가 없다");
  assert.equal(spot("w", { kind: "kankeri", phase: "gathering", players: ["c"], by: "c", until: NOW + 5000 }), null, "깡통차기를 모으는 동안에는 감옥에 키가 없다");
  assert.deepEqual(places(view("w", gathering)).filter((place) => /^(kankeri|daruma)/.test(place.kind)), [], "케이도로를 모으는 동안에는 깡통과 기둥에 키가 없다");
  assert.deepEqual(interactables({ view: view("w", null, { kinds: ["clap", "highfive"] }) }).filter((item) => item.id.startsWith("place:keidoro")), [], "케이도로를 모르는 지난 서버에서는 키가 뜨지 않는다");
  assert.equal(playRefusal({ reason: "far", play: "keidoro" }), "운동장의 분필 감옥 앞으로 가 주세요.");
});

test("잡았다: 키가 아니라 몸이다. 경찰의 몸이 잡히지 않은 도둑에게 닿으면 화면이 스스로 말하고, 방금 풀려난 도둑에게는 닿아도 말하지 않으며, 도둑 위에는 아무 키도 뜨지 않는다", () => {
  assert.deepEqual(touches("p", chase()), [], "1 m 떨어져 있으면 아직 닿지 않았다");
  const near = { at: { x: 15 - KEIDORO.reach + 0.05 } };
  assert.deepEqual(touches("p", chase(), near), [["keidoro_catch", "a"]], "몸이 닿는 0.9 m 안으로 달려들면 잡았다");
  assert.deepEqual(touches("p", chase(), { at: { x: 15 - KEIDORO.reach - 0.05 } }), [], "닿는 거리를 조금 넘으면 없다");
  assert.deepEqual(touches("p", chase(), { at: { x: 15 - 1.8 }, rules: { keidoroReach: 2 } }), [["keidoro_catch", "a"]], "방이 바꾼 거리를 따른다");
  assert.deepEqual(touches("p", chase({ safe: { a: NOW + 1200 } }), near), [], "풀려난 지 얼마 안 된 도둑: 곁에 서 있던 경찰이 그대로 도로 잡지 않는다");
  assert.deepEqual(touches("p", chase({ safe: { a: NOW - 1 } }), near), [["keidoro_catch", "a"]], "무적이 끝나면 닿아 있는 것만으로 잡힌다");
  assert.deepEqual(touches("p", count, near), [], "세는 동안");
  assert.deepEqual(touches("a", chase(), { at: { x: 14.5 } }), [], "도둑은 경찰에게 닿아도 아무도 잡지 못한다");
  assert.deepEqual(touches("p", chase({ jailed: ["b"] }), { at: { x: jail.minX + 0.5, z: jail.minZ + 0.4 } }), [], "이미 갇힌 도둑");
  assert.deepEqual(touches("w", chase(), { at: { x: 14.8, z: 46 } }), [], "구경하는 손님의 몸은 아무것도 하지 않는다");
  assert.deepEqual(touches("p", chase(), { ...near, touched: { "keidoro_catch:a": 5200 } }), [], "방금 말한 것은 잠깐 쉬었다가 다시 말한다");
  assert.deepEqual(touches("p", chase(), { ...near, touched: { "keidoro_catch:a": 5200 }, clock: 5201 }), [["keidoro_catch", "a"]]);
  assert.deepEqual(touches("p", chase(), { ...near, kinds: ["clap", "highfive"] }), [], "케이도로를 모르는 지난 서버에는 말하지 않는다");
  assert.deepEqual(over("p", "a", chase(), near), [], "도둑 위에는 누를 것이 없다");
  assert.deepEqual(interactables({ view: view("p", chase(), near), guests: [{ guest: crowd[1], at: [15, 1.2, 46] }] }).filter((item) => item.type === "guest"), [], "프롬프트도 뜨지 않는다");
  assert.deepEqual(over("w", "a", chase(), { at: { x: 14.5, z: 46 } }).map(([kind]) => kind), ["highfive"], "구경하는 손님은 평소대로다");
  assert.equal(playRefusal({ reason: "safe", play: "keidoro_catch", wait: 900 }), "방금 풀려난 도둑이에요. 조금만 더 있다가요.");
});

test("풀어 주기: 키가 아니라 몸이다. 잡히지 않은 도둑이 친구가 갇힌 감옥의 금에 부딪히면 화면이 스스로 말한다", () => {
  const jailedB = chase({ jailed: ["b"] });
  assert.deepEqual(touches("c", jailedB), [], "두 걸음 밖에서는 닿지 않았다");
  assert.deepEqual(touches("c", jailedB, { at: { x: jail.maxX + KEIDORO.freeReach - 0.05 } }), [["keidoro_free", null]], "금에서 0.5 m 안으로 달려들면 풀어 준다");
  assert.deepEqual(touches("c", jailedB, { at: { x: jail.maxX + KEIDORO.freeReach + 0.05 } }), []);
  assert.deepEqual(touches("c", jailedB, { at: { x: jail.maxX - 0.4 } }), [["keidoro_free", null]], "금을 넘어 감옥 안으로 뛰어들어도 닿은 것이다");
  assert.deepEqual(touches("c", jailedB, { at: { x: jail.maxX + 1.4 }, rules: { keidoroFreeReach: 1.5 } }), [["keidoro_free", null]], "방이 바꾼 거리를 따른다");
  assert.deepEqual(touches("c", chase(), { at: { x: jail.maxX + 0.2 } }), [], "갇힌 친구가 없으면 감옥을 스쳐도 아무 일 없다");
  assert.deepEqual(touches("p", jailedB, { at: { x: jail.maxX + 0.2, z: jail.minZ + 1 } }), [], "경찰");
  assert.deepEqual(touches("b", jailedB), [], "갇힌 도둑은 금 안에 서 있어도 스스로 나오지 못한다");
  assert.deepEqual(touches("w", jailedB, { at: { x: jail.maxX + 0.2, z: jail.minZ + 1 } }), [], "구경하는 손님");
  // 감옥은 달려와 부딪히는 것이다: 금 위에 서서 기다리던 도둑은 경찰이 데려온 친구를 그 자리에서 풀어 주지 못한다.
  const onTheLine = { at: { x: jail.maxX + 0.2 } };
  const waiting = contactsOf(chase(), { ...view("c", chase(), onTheLine), clock: 5000, touched: {}, inside: {}, feet: { airborne: false, landedMs: Infinity } });
  assert.deepEqual([waiting.sends, waiting.inside], [[], { "keidoro_free:": true }], "아무도 갇히지 않은 감옥의 금에 서 있는 도둑");
  assert.deepEqual(touches("c", jailedB, { ...onTheLine, inside: waiting.inside }), [], "그대로 서 있으면 친구가 갇혀도 풀리지 않는다");
  assert.deepEqual(contactsOf(jailedB, { ...view("c", jailedB), clock: 5000, touched: {}, inside: waiting.inside, feet: { airborne: false, landedMs: Infinity } }).inside, {}, "금에서 물러나면");
  assert.deepEqual(touches("c", jailedB, onTheLine), [["keidoro_free", null]], "다시 달려와 부딪혀 풀어 준다");
  assert.equal(spot("c", jailedB, { at: { x: jail.maxX + 0.2 } }), null, "감옥에는 누를 것이 뜨지 않는다");
  assert.equal(playRefusal({ reason: "nobody", play: "keidoro_free" }), "잡힌 친구가 없어요.");
});

test("이름표와 발: 경찰, 도둑, 잡힘이 붙고 풀려난 도둑은 남은 무적 시간을 달며, 세는 경찰은 묶이고 갇힌 도둑은 감옥에, 나머지는 공원 안에 머문다", () => {
  const game = chase({ jailed: ["b"], safe: { a: NOW + 2400 } });
  assert.deepEqual(["p", "a", "b", "c", "w"].map((id) => gameBadge(game, id, NOW)), ["경찰", "무적 3", "잡힘", "도둑", null]);
  assert.equal(gameBadge(game, "a", NOW + 2400), "도둑", "무적이 끝나면 도둑으로 돌아온다");
  assert.deepEqual(["p", "a", "b", "c", "w"].map((id) => markOf(game, id, NOW)?.side ?? null), ["it", "alert", "out", "run", null], "편의 색: 경찰, 무적, 갇힌 도둑, 도둑");
  for (const running of [count, chase()]) assert.deepEqual(markOf(running, "c", NOW), { badge: "도둑", side: "run" }, `${running.phase}: 도둑은 도는 판 내내 표시와 편의 색이 있다`);
  assert.deepEqual(["a", "w"].map((id) => gameBadge(gathering, id, NOW)), ["참가", null]);
  const ended = (result) => ({ ...game, phase: "over", result });
  assert.deepEqual(["p", "a", "b", "c", "w"].map((id) => markOf(ended({ winner: "police", why: "caught" }), id, NOW)), [{ badge: "승리", side: "win" }, { badge: "도둑", side: "run", dim: true }, { badge: "잡힘", side: "out", dim: true }, { badge: "도둑", side: "run", dim: true }, null], "결과가 떠 있는 동안 이긴 경찰은 금색 승리, 도둑은 마지막 역할을 흐리게 (무적은 끝났다)");
  assert.deepEqual(["p", "a", "b"].map((id) => markOf(ended({ winner: "thieves", why: "time" }), id, NOW)), [{ badge: "경찰", side: "it", dim: true }, { badge: "승리", side: "win" }, { badge: "승리", side: "win" }], "도둑이 이기면 감옥에 있던 도둑도 이긴 쪽이다");
  assert.deepEqual(["p", "b"].map((id) => heldBy(ended({ winner: "police", why: "caught" }), id)), [null, null], "결과가 뜨면 감옥에서도 풀려난다");
  assert.equal(banner(game, "c", { now: NOW, names, where: "play", fenced: true }).hint, "놀이 중에는 공원 밖으로 나갈 수 없어요", "문턱에서 멈추면 띠가 까닭을 말한다");
  assert.equal(banner(count, "p", { now: NOW, names, where: "play", fenced: true }).hint, "다 세면 도둑을 잡으러 가요.", "눈을 감은 경찰의 띠는 그대로다");
  assert.deepEqual(["p", "a", "w"].map((id) => heldBy(count, id)), ["post", "ground", null]);
  assert.deepEqual(["p", "a", "b", "c", "w"].map((id) => heldBy(game, id)), ["ground", "ground", "pen", "ground", null]);
  assert.equal(heldBy(gathering, "a"), null);
  assert.equal(postOf(count), null, "세는 경찰은 방이 세운 자리에 선다");
  assert.equal(turnOf(game, "p"), null);
  assert.deepEqual(inPen(game, { x: 30, z: 20 }, "b"), { x: jail.maxX - 0.15, z: jail.minZ + 0.15 });
  assert.deepEqual(inPen(game, { x: 8.8, z: 30 }, "c"), { x: 8.8, z: ground.minZ }, "도둑은 공원 문턱에서 멈춘다");
  assert.deepEqual(inPen(game, { x: 8.8, z: 30 }, "p"), { x: 8.8, z: ground.minZ }, "경찰도");
  const inside = { x: 3, z: 60 };
  assert.equal(inPen(game, inside, "c"), inside, "공원 안에서는 그대로다");
  assert.deepEqual([hidesFrom(game, "p", "c"), hidesFrom(game, "p", "b"), hidesFrom(game, "c", "p"), hidesFrom(game, "c", "a"), hidesFrom(count, "p", "a")], [true, false, false, false, true], "경찰은 가려진 도둑의 이름표를 읽지 못한다");
  const start = { game: "keidoro", what: "start", its: ["p"], players: round.players, stood: ["c"] };
  assert.deepEqual(placedBy(start, "c", { x: 8.8, z: 30, yaw: 1 }), { x: 8.8, z: ground.minZ, yaw: 1 }, "밖에 있던 도둑은 제 화면에서도 공원 안에 선다");
  assert.equal(placedBy(start, "a", { x: 8.8, z: 30, yaw: 1 }), null);
  assert.equal(placedBy(start, "c", { x: 8.8, z: 40, yaw: 1 }), null, "그새 제 발로 들어온 손님은 옮기지 않는다");
});

test("띠: 제 편, 남은 도둑, 남은 시간, 지금 할 한 가지, 그리고 낀 손님들의 명단", () => {
  const how = { now: NOW, names, where: "play" };
  assert.deepEqual(read(banner(gathering, "a", how)), ["full", "케이도로 · 1명", "친구를 모으는 중", "한 명 더 끼면 시작할 수 있어요", null, true]);
  const two = { ...gathering, players: ["a", "w"] };
  assert.deepEqual([banner(two, "a", how).step, banner(two, "a", how).host, banner(two, "w", how).step, banner(two, "w", how).host], ["친구가 모이면 시작을 누르세요", { action: "start", label: "시작", ask: false }, "하루 님이 시작하면 벌어져요", null]);
  assert.deepEqual([banner(count, count.by, how).host, banner({ ...round, phase: "over", result: { winner: "police", why: "caught" } }, "a", how).host?.label], [{ action: "regather", label: "다시 모으기", ask: true }, "한 판 더"], "연 손님의 키는 놀이마다 같다");
  const blind = banner(count, "p", how);
  assert.deepEqual([...read(blind), blind.dark], ["full", "눈을 감고 세는 중", "도둑이 달아나고 있어요", "경찰이에요 · 눈을 감고 세는 중", "7", "ask", { count: "7", line: "경찰이에요. 눈을 감고 열을 세요." }]);
  assert.deepEqual([...read(banner(count, "a", how)), banner(count, "a", how).hint], ["full", "도둑이에요 · 달아나요!", "경찰 동규 · 세는 중", "경찰이 세는 동안 멀리 가요.", "7", "ask", "공원 밖으로는 나갈 수 없어요."]);
  assert.equal(banner({ ...count, its: ["p", "c"] }, "a", how).detail, "경찰 동규, 유나 · 세는 중");
  const game = chase({ jailed: ["b"], safe: { a: NOW + 2400 } });
  assert.deepEqual([...read(banner(game, "p", how)), banner(game, "p", how).hint], ["full", "경찰이에요", "남은 도둑 2/3", "도둑을 잡아요.", "1:35", "ask", "도둑에게 달려가 부딪히면 잡아요."]);
  assert.equal(banner(game, "p", { ...how, touch: true }).hint, banner(game, "p", how).hint, "휴대폰에서도 같은 말이다: 누를 것이 없다");
  assert.deepEqual([banner(game, "c", how).title, banner(game, "b", how).title, banner(game, "a", how).detail], ["도둑이에요", "잡혔어요", "남은 도둑 2/3 · 무적 3초"]);
  assert.deepEqual(["a", "b", "c"].map((id) => banner(game, id, how).step), ["풀려났어요 · 달아나요!", "감옥에서 친구를 도와요.", "친구가 잡혀 있어요."]);
  assert.deepEqual(
    banner(game, "c", how).roster,
    [
      { id: "p", name: "동규", me: false, host: false, badge: "경찰", side: "it" },
      { id: "a", name: "하루", me: false, host: true, badge: "무적 3", side: "alert" },
      { id: "b", name: "민지", me: false, host: false, badge: "잡힘", side: "out" },
      { id: "c", name: "유나", me: true, host: false, badge: "도둑", side: "run" },
    ],
    "명단은 경찰부터, 손님마다 편의 색과 함께",
  );
  assert.deepEqual(banner({ ...game, its: ["c", "p"] }, "a", how).roster.map((row) => row.id), ["p", "c", "a", "b"], "경찰이 여럿이면 모두 앞에 선다");
  const won = { ...game, phase: "over", result: { winner: "police", why: "caught" } };
  assert.deepEqual([...read(banner(won, "w", { ...how, where: "near" })), banner(won, "w", { ...how, where: "near" }).result], ["full", "경찰의 승리!", "케이도로 · 도둑이 모두 잡혔어요", null, null, false, "police"]);
  assert.deepEqual(banner(won, "c", how).roster.map((row) => [row.name, row.badge, row.side, Boolean(row.dim)]), [["동규", "승리", "win", false], ["하루", "도둑", "run", true], ["민지", "잡힘", "out", true], ["유나", "도둑", "run", true]], "결과의 명단은 이긴 손님부터");
  assert.deepEqual([banner(won, "w", { ...how, where: "far" }).size, banner(won, "w", { ...how, where: "far" }).title], ["chip", "공원의 케이도로 · 경찰의 승리!"], "방의 다른 곳에서는 한 줄로 읽는다");
  assert.deepEqual([banner({ ...won, result: { winner: "thieves", why: "time" } }, "a", how).title, banner({ ...won, result: { winner: "thieves", why: "time" } }, "a", how).detail], ["도둑의 승리!", "케이도로 · 끝까지 달아났어요"]);
  // The last ten seconds of the chase, for a player and for a guest who stands by; the police's count is not it.
  const late = chase({ endsAt: NOW + 3_400 });
  assert.deepEqual([["c", "play"], ["w", "near"]].map(([id, where]) => [banner(late, id, { ...how, where }).time, banner(late, id, { ...how, where }).last, banner(late, id, { ...how, where }).tick]), Array(2).fill(["0:04", true, "4"]));
  assert.deepEqual([banner(count, "a", how).last, banner(count, "a", how).tick, banner(game, "c", how).last], [false, null, false]);

  const says = (g, id, more) => nextStep(g, id, { now: NOW, ...more })?.status ?? null;
  assert.deepEqual([says(count, "p"), says(count, "a"), says(count, "w")], ["경찰이에요 · 눈을 감고 세는 중", "경찰이 세는 동안 멀리 가요.", null]);
  assert.equal(says(chase(), "c"), "경찰을 피해 달아나요.");
  assert.equal(nextStep({ ...gathering, players: ["a", "w"] }, "a"), null, "모으는 동안의 할 일은 모으는 띠가 말한다");
  assert.equal(nextStep(won, "p"), null);
});

test("구경하는 손님: 공원에서는 경찰이 몇이고 도둑이 몇 남았는지를 띠로, 방의 다른 곳에서는 한 줄로 읽고, 감옥 앞에서는 키가 없는 까닭을 읽는다", () => {
  const how = { now: NOW, names };
  const game = chase({ jailed: ["b"], safe: { a: NOW + 2400 } });
  const near = banner(game, "w", { ...how, where: "near" });
  assert.deepEqual([...read(near), near.dark], ["watch", "케이도로 진행 중", "경찰 1명 · 남은 도둑 2/3", null, "1:35", false, null]);
  assert.deepEqual(near.roster.map((row) => [row.name, row.side]), [["동규", "it"], ["하루", "alert"], ["민지", "out"], ["유나", "run"]]);
  assert.equal(banner({ ...game, its: ["p", "c"] }, "w", { ...how, where: "near" }).detail, "경찰 2명 · 남은 도둑 1/2");
  assert.deepEqual(read(banner(count, "w", { ...how, where: "near" })), ["watch", "케이도로 진행 중", "경찰 1명 · 남은 도둑 3/3", null, "7", false]);
  assert.deepEqual(read(banner(game, "w", { ...how, where: "far" })), ["chip", "공원에서 케이도로 중 · 4명", "", null, null, false]);
  assert.equal(banner(gathering, "w", { ...how, where: "far" }).title, "공원에서 케이도로 모으는 중 · 1명");
  assert.deepEqual(read(banner(gathering, "w", { ...how, where: "near" })), ["watch", "케이도로 · 1명", "감옥에서 끼면 같이 해요", null, null, false]);
  // crowd's "w" stands at the jail's gate.
  assert.deepEqual(helpOffers(view("w", game)).text, { status: "케이도로가 벌어지는 중이에요", detail: "끝나면 다시 열 수 있어요" });
  assert.equal(helpOffers(view("c", game)).text, null, "낀 손님의 할 일은 띠에만 있다");
  assert.equal(helpOffers(view("w", game, { at: { x: jail.maxX + 8, z: jail.minZ } })).text, null, "멀리 선 손님의 상자는 그대로다");
});

test("일어난 일: 같은 일이 한 손님, 당한 손님, 지켜본 손님에게 각자의 말로 읽히고, 구경하는 손님은 외침만 본다", () => {
  const game = chase();
  const says = (event, myId, how) => newsOf({ kind: "game", game: "keidoro", t: NOW, ...event }, { myId, names, game, ...how })?.line ?? null;
  const gather = { what: "gather", id: "a", until: NOW + 20_000 };
  assert.deepEqual([says(gather, "a"), says(gather, "w"), says(gather, "w", { touch: true })], ["케이도로를 열었어요. 친구가 모이면 시작을 누르세요.", "하루 님이 공원에서 케이도로를 열었어요. 운동장의 분필 감옥에서 E를 누르면 껴요.", "하루 님이 공원에서 케이도로를 열었어요. 운동장의 분필 감옥을 누르면 껴요."]);
  const start = { what: "start", id: null, its: ["p"], players: round.players, until: NOW + 10_000, stood: [] };
  assert.deepEqual([says(start, "p"), says(start, "a"), says(start, "w")], ["경찰이 됐어요! 눈을 감고 열을 세요.", "도둑이에요! 경찰은 동규 님. 달아나요!", "케이도로가 시작됐어요. 경찰은 동규 님."]);
  const hunt = { what: "chase", id: null, endsAt: NOW + 180_000 };
  assert.deepEqual([says(hunt, "p"), says(hunt, "a"), says(hunt, "w")], ["다 셌어요. 도둑을 잡으러 가요!", "경찰이 잡으러 와요!", null]);
  const caught = { what: "caught", id: "p", to: "a", free: 2 };
  assert.deepEqual([says(caught, "p"), says(caught, "a"), says(caught, "c")], ["하루 님을 잡았어요. 남은 도둑 2명", "잡혔어요! 친구가 감옥에 닿으면 풀려나요.", "하루 님이 잡혔어요. 남은 도둑 2명"]);
  const watched = newsOf({ kind: "game", game: "keidoro", ...caught }, { myId: "w", names, game, where: "near" });
  assert.deepEqual([watched.line, watched.toast, watched.shout, watched.moment], [null, false, { id: "p", text: "하루 잡았다!" }, null]);
  assert.equal(says({ ...caught, free: 0 }, "p"), "하루 님을 잡았어요.");
  const freed = { what: "freed", id: "c", freed: ["a", "b"], until: NOW + 3000 };
  assert.deepEqual([says(freed, "c"), says(freed, "a"), says(freed, "p")], ["잡힌 친구 2명을 풀어 줬어요!", "유나 님이 풀어 줬어요. 잠깐은 잡히지 않아요. 달아나요!", "유나 님이 잡힌 도둑을 모두 풀어 줬어요!"]);
  const off = (why) => ({ what: "off", id: null, why, players: ["a", "b"], begun: true });
  assert.deepEqual([says(off("it"), "a"), says(off("few"), "a"), says(off("it"), "w"), says({ ...off("idle"), players: ["a"], begun: false }, "a")], ["경찰이 모두 떠나서 이번 판은 없던 일로 해요.", "도둑이 남지 않아 이번 판은 없던 일로 해요.", null, "친구가 모이지 않아 케이도로를 접었어요."]);
  const over = (winner, why) => ({ what: "over", id: null, it: null, its: ["p"], winner, why, players: round.players });
  assert.deepEqual([says(over("police", "caught"), "p"), says(over("police", "caught"), "a"), says(over("thieves", "time"), "w")], ["도둑을 모두 잡았어요. 경찰의 승리!", "케이도로 · 도둑이 모두 잡혔어요. 경찰의 승리!", "케이도로 · 끝까지 달아났어요. 도둑의 승리!"]);
});

test("일어난 일의 카드와 무대: 시작, 쫓기, 잡았다, 풀려났다, 끝이 화면 한가운데의 큰 말로 읽히고, 잡힌 도둑은 감옥으로 들려 간다", () => {
  const game = chase();
  const told = (event, myId, how) => newsOf({ kind: "game", game: "keidoro", t: NOW, ...event }, { myId, names, game, where: myId === "w" ? "near" : "play", ...how });
  const card = (event, myId, how) => {
    const moment = told(event, myId, how)?.moment ?? null;
    return moment && [moment.tone, moment.title, moment.sub];
  };
  const start = { what: "start", id: null, its: ["p"], players: round.players, until: NOW + 10_000, stood: [] };
  assert.deepEqual(["p", "a", "w"].map((id) => card(start, id)), [["start", "내가 경찰!", "눈을 감고 열을 세요"], ["start", "나는 도둑!", "경찰은 동규 · 달아나요!"], ["start", "케이도로 시작!", "경찰은 동규"]]);
  assert.equal(card(start, "w", { where: "far" }), null);
  const hunt = { what: "chase", id: null, endsAt: NOW + 180_000 };
  assert.deepEqual(["p", "a", "w"].map((id) => card(hunt, id)), [["go", "잡으러 간다!", "도둑에게 부딪히면 잡아요"], ["go", "경찰이 온다!", "달아나요!"], null]);
  const caught = { what: "caught", id: "p", to: "a", free: 2 };
  assert.deepEqual(["p", "a", "c"].map((id) => card(caught, id)), [["got", "잡았다!", "하루 · 남은 도둑 2명"], ["caught", "잡혔다!", "친구가 감옥에 부딪히면 풀려나요"], ["caught", "하루 잡혔다!", "감옥에 부딪히면 풀어 줄 수 있어요"]]);
  assert.deepEqual(card({ ...caught, free: 0 }, "p"), ["got", "잡았다!", "하루 · 모두 잡았어요"]);
  const freed = { what: "freed", id: "c", freed: ["a", "b"], until: NOW + 3000 };
  assert.deepEqual(["c", "a", "p"].map((id) => card(freed, id)), [["freed", "풀어 줬다!", "2명이 풀려났어요"], ["freed", "풀려났다!", "유나 님이 풀어 줬어요 · 달아나요!"], ["alarm", "도둑이 풀려났다!", "유나 님이 감옥을 열었어요"]]);
  const over = (winner, why) => ({ what: "over", id: null, it: null, its: ["p"], winner, why, players: round.players });
  assert.deepEqual([card(over("police", "caught"), "p"), card(over("police", "caught"), "a"), card(over("thieves", "time"), "p"), card(over("thieves", "time"), "a"), card(over("thieves", "time"), "w")], [["win", "경찰의 승리!", "도둑이 모두 잡혔어요 · 이겼어요"], ["lose", "경찰의 승리!", "도둑이 모두 잡혔어요 · 졌어요"], ["lose", "도둑의 승리!", "끝까지 달아났어요 · 졌어요"], ["win", "도둑의 승리!", "끝까지 달아났어요 · 이겼어요"], ["win", "도둑의 승리!", "케이도로 · 끝까지 달아났어요"]]);
  assert.equal(card(over("police", "caught"), "w", { where: "far" }), null, "방의 다른 곳에서는 결과도 알림 줄로 읽는다");
  // Every event of a game that runs gives every player a card in a known tone, and takes its sentence off the toast.
  for (const event of [start, hunt, caught, freed, over("police", "caught"), over("thieves", "time")])
    for (const id of round.players) {
      const news = told(event, id);
      assert.deepEqual([news.moment.sound, news.toast], [TONES[news.moment.tone].sound, false], `${event.what} ${id}`);
    }
  const stage = (event) => told(event, "w")?.stage ?? [];
  assert.deepEqual(stage(caught), [{ fx: "hit", ids: ["p", "a"], side: "it" }, { fx: "pulse", ids: ["p"] }, { fx: "bang", ids: ["a"] }, { fx: "whisk", ids: ["a"], side: "out", wait: BODY.hit.seconds }], "부딪힌 두 몸이 그 자리에서 멎고, 잡은 경찰의 고리, 잡힌 도둑 위의 느낌표, 멎은 것이 풀리는 순간 감옥으로");
  const out = stage(freed);
  assert.deepEqual([out.map((effect) => effect.fx), out[0], out[1], out[3].ids], [["hit", "flash", "burst", "hop"], { fx: "hit", ids: [freed.id], side: "run" }, { fx: "flash", mark: "jail", side: "run" }, ["a", "b"]], "감옥에 부딪힌 도둑이 멎고, 땅의 감옥이 번쩍이며 터지고, 풀려난 도둑이 모두 뛴다");
  assert.ok(out[2].at.x > jail.minX && out[2].at.x < jail.maxX && out[2].at.z > jail.minZ && out[2].at.z < jail.maxZ, "감옥 안에서 터진다");
  assert.deepEqual([stage(start), stage(hunt)], [[], []]);
  const end = stage({ ...over("police", "caught"), out: ["a", "b", "c"] });
  assert.deepEqual(end.map((effect) => [effect.fx, effect.ids ?? effect.side, effect.wait >= 0.95]), [["cheer", ["p"], true], ["burst", "run", true], ["hop", ["a", "b", "c"], true]], "경찰이 기뻐 뛰고, 마지막 도둑이 내려앉은 뒤 감옥이 터지며 도둑이 뛰어나온다");
  assert.deepEqual(stage({ ...over("thieves", "time"), out: ["b"] }).map((effect) => [effect.fx, effect.ids ?? effect.side]), [["cheer", ["a", "b", "c"]], ["burst", "run"], ["hop", []]], "도둑이 이기면 감옥에 있던 도둑도 기뻐 뛴다");
  for (const effect of [...stage(caught), ...out, ...end]) assert.ok(EFFECTS.includes(effect.fx), effect.fx);
});

test("땅의 표시: 감옥과 그 문이 모으는 동안 흰빛으로 숨 쉬고, 경찰이 세는 동안 경찰의 색, 쫓는 동안 회색이다가 도둑이 갇히면 밝아지며 문이 도둑의 색으로 뛴다", () => {
  const lit = (game) => Object.fromEntries(marksOf(game, NOW).map((mark) => [mark.id, [mark.shape, mark.side, mark.glow, mark.pulse]]));
  assert.deepEqual(lit(gathering), { jail: ["box", "wait", "lit", true], door: ["line", "wait", "lit", true] });
  assert.deepEqual(lit(count), { jail: ["box", "it", "lit", true], door: ["line", "it", "soft", false] });
  assert.deepEqual(lit(chase()), { jail: ["box", "out", "soft", false], door: ["line", "out", "soft", false] });
  assert.deepEqual(lit(chase({ jailed: ["b"] })), { jail: ["box", "out", "bright", false], door: ["line", "run", "lit", true] }, "풀어 줄 친구가 있다");
  assert.deepEqual(Object.values(lit({ ...chase(), phase: "over", result: { winner: "police", why: "caught" } })).map(([, side]) => side), ["win", "win"]);
  const [box, door] = marksOf(chase(), NOW);
  assert.deepEqual(box.box, jail, "깡통차기의 분필 우리 그 자리에");
  assert.ok(door.from.z > jail.maxZ && door.from.z - jail.maxZ <= 0.5 && Math.abs((door.from.x + door.to.x) / 2 - gate.x) < 1e-9, "문은 감옥의 북쪽 변 바로 밖, 놀이를 여는 자리에");
});

test("분석: 한 판의 시작과 끝을 낀 손님이 경찰인지 도둑인지와 함께 세고, 술래가 하나인 놀이는 그대로 센다", () => {
  const start = { kind: "game", game: "keidoro", what: "start", id: null, its: ["p"], players: round.players };
  const over = { kind: "game", game: "keidoro", what: "over", id: null, it: null, its: ["p"], winner: "police", why: "caught", players: round.players };
  assert.deepEqual(eventsFor(start, "p", {}), [["game_started", { game: "keidoro", players: 4, role: "police" }]]);
  assert.deepEqual(eventsFor(start, "a", {}), [["game_started", { game: "keidoro", players: 4, role: "thief" }]]);
  assert.deepEqual(eventsFor(start, "w", {}), []);
  assert.deepEqual(eventsFor(over, "p", {}), [["game_ended", { game: "keidoro", players: 4, role: "police", result: "police", why: "caught", won: true }]]);
  assert.deepEqual(eventsFor(over, "a", {}), [["game_ended", { game: "keidoro", players: 4, role: "thief", result: "police", why: "caught", won: false }]]);
  assert.deepEqual(eventsFor({ ...over, winner: "thieves", why: "time" }, "a", {}), [["game_ended", { game: "keidoro", players: 4, role: "thief", result: "thieves", why: "time", won: true }]]);
  const hide = { kind: "game", game: "kankeri", what: "over", id: "p", it: "p", winner: "hiders", why: "time", players: ["p", "a"] };
  assert.deepEqual(eventsFor(hide, "a", {}), [["game_ended", { game: "kankeri", players: 2, role: "hider", result: "hiders", why: "time", won: true }]]);
});
