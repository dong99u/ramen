import assert from "node:assert/strict";
import test from "node:test";
import { DARUMA } from "../../shared/daruma.js";
import { sendable } from "../../shared/protocol.js";
import { plays } from "../../shared/play.js";
import { eventsFor } from "../analytics.js";
import { interactables } from "../play/focus.js";
import { helpOffers, places } from "../play/index.js";
import { banner, chantOf, contactsOf, heldBy, hidesFrom, inPen, markOf, marksOf, newsOf, placedBy, postOf, turnOf } from "../play/playground.js";
import { nextStep } from "../play/daruma.js";
import { EFFECTS, TONES } from "../play/session.js";
import { playRefusal } from "../play/words.js";

const { stand, line, box, ground } = DARUMA;
const NOW = 1_000_000;
const names = new Map([["it", "동규"], ["a", "하루"], ["b", "민지"], ["w", "유나"]]);
const guest = (id, dx, dz) => ({ id, name: names.get(id), x: stand.x + dx, z: stand.z + dz, stool: null, visit: { phase: "street" } });
const crowd = [guest("it", 0, 0), guest("a", 0.5, -1), guest("b", -3, -6), guest("w", 2.5, -2)];
const round = { kind: "daruma", players: ["it", "a", "b"], by: "a", it: "it", caught: [], endsAt: NOW + 95_000 };
const chant = (more) => ({ ...round, phase: "chant", since: NOW - 1500, until: NOW + 3500, turnAt: NOW - 300, pace: 625, ...more });
const look = (more) => ({ ...round, phase: "look", since: NOW - 1500, until: NOW + 2500, turnAt: NOW - 500, graceAt: NOW - 1200, marks: {}, ...more });
const ready = { ...round, phase: "ready", until: NOW + 4200, endsAt: undefined };
const gathering = { kind: "daruma", phase: "gathering", players: ["a"], by: "a", until: NOW + 12_000 };
/** The play view of guest `id` (game.js `playView`) with `game` on. */
const view = (id, game, { kinds = sendable(plays), touch = false, at = null, rules = null } = {}) => ({
  now: NOW,
  rules,
  me: { ...crowd.find((one) => one.id === id), ...at },
  cart: { guests: crowd, waiting: [], held: [], ...(game ? { game } : null) },
  cooling: {},
  kinds,
  touch,
});
/** The word on guest `id`'s name tag. */
const gameBadge = (game, id, now) => markOf(game, id, now)?.badge ?? null;
/** What a guest reads of a band, in the order they read it. */
const read = (band) => [band.size, band.title, band.detail, band.step, band.time, band.leave];
const spot = (id, game, how) => places(view(id, game, how)).find((place) => place.kind.startsWith("daruma")) ?? null;
/** What guest `id`'s body touches right now, as their page says it to the room (play/playground.js `contactsOf`). */
const touches = (id, game, how) => contactsOf(game, { ...view(id, game, how), clock: 5000, touched: {}, feet: { airborne: false, landedMs: Infinity } }).sends.map((hit) => hit.kind);
const keys = (id, game) => interactables({ view: view(id, game) }).filter((item) => item.id.startsWith("place:daruma")).map((item) => item.verbs[0].label);

test("기둥의 키: 놀이가 없으면 다루마상, 모으는 동안에는 끼기, 연 손님에게는 시작이고, 다른 놀이가 벌어지면 사라진다", () => {
  assert.deepEqual([spot("a").kind, spot("a").label, spot("a").off], ["daruma", "다루마상", null]);
  assert.deepEqual(spot("w").off, { reason: "far" }, "몇 걸음 떨어져 있으면 E가 걸어가서 한다");
  assert.ok(spot("w").stand.z <= stand.z && Math.hypot(spot("w").stand.x - stand.x, spot("w").stand.z - stand.z) <= 1.2 + 1e-9, "술래 자리의 운동장 쪽으로 걸어간다");
  assert.deepEqual([spot("it", gathering).label, spot("it", gathering).status], ["끼기", "다루마상가 코론다를 모으는 중이에요 · 1명"]);
  assert.equal(spot("a", gathering), null, "혼자 연 손님에게는 누를 것이 없다");
  assert.equal(spot("a", { ...gathering, players: ["a", "it"] }).label, "시작");
  assert.equal(spot("w", ready), null, "벌어진 판에는 끼는 키가 없다");
  assert.equal(spot("a", { kind: "kankeri", phase: "gathering", players: ["w"], by: "w", until: NOW + 5000 }), null, "깡통차기를 모으는 동안에는 기둥에 키가 없다");
  const kankeri = places(view("a", gathering)).filter((place) => place.kind.startsWith("kankeri"));
  assert.deepEqual(kankeri, [], "다루마상을 모으는 동안에는 깡통에 키가 없다");
  assert.deepEqual(interactables({ view: view("a", null, { kinds: ["clap", "highfive"] }) }).filter((item) => item.id.startsWith("place:daruma")), [], "다루마상을 모르는 지난 서버에서는 키가 뜨지 않는다");
});

test("술래의 키와 끊었다: 술래에게는 때가 됐을 때만 돌아보기와 다시 외치기가 화면 아래에 뜨고, 끊었다는 키가 아니라 달리는 손님의 몸이 외치는 술래의 등에 닿는 것이다", () => {
  assert.deepEqual(keys("it", chant()), ["돌아보기"]);
  assert.equal(spot("it", chant()).dock, "low", "발이 묶인 술래의 키는 늘 같은 자리에 있다");
  assert.deepEqual(keys("it", chant({ turnAt: NOW + 200 })), [], "아직 이르면 뜨지 않는다");
  assert.deepEqual(keys("it", chant({ rushAt: NOW - 100, until: NOW + 300 })), [], "이미 재촉한 말");
  assert.deepEqual(keys("it", look()), ["다시 외치기"]);
  assert.deepEqual(keys("it", look({ turnAt: NOW + 200 })), []);
  assert.deepEqual(keys("it", ready), [], "준비하는 동안에는 누를 것이 없다");
  assert.deepEqual(keys("a", chant()), [], "달리는 손님에게는 누를 것이 없다");
  assert.deepEqual(touches("a", chant()), [], "술래에게서 1.1 m: 아직 닿지 않았다");
  const near = { at: { x: stand.x, z: stand.z - DARUMA.touchReach + 0.05 } };
  assert.deepEqual(touches("a", chant(), near), ["daruma_touch"], "몸이 닿는 0.9 m 안으로 달려들면 끊었다");
  assert.deepEqual(touches("a", chant(), { at: { x: stand.x, z: stand.z - DARUMA.touchReach - 0.05 } }), []);
  assert.deepEqual(touches("a", chant(), { at: { x: stand.x, z: stand.z - 1.4 }, rules: { darumaTouchReach: 1.5 } }), ["daruma_touch"], "방이 바꾼 거리를 따른다");
  assert.deepEqual(touches("a", look(), near), [], "술래가 보는 동안에는 닿아 있어도 말하지 않는다");
  assert.deepEqual(touches("a", ready, near), [], "외치기 전");
  assert.deepEqual(touches("a", chant({ caught: ["a"] }), near), [], "잡힌 손님");
  assert.deepEqual(touches("it", chant()), [], "술래 자신");
  assert.deepEqual(touches("w", chant(), near), [], "끼지 않은 손님");
  assert.equal(playRefusal({ reason: "otherGame", play: "kankeri" }), "지금은 다른 놀이를 하고 있어요. 끝나면 열 수 있어요.");
  assert.equal(playRefusal({ reason: "far", play: "daruma" }), "운동장 북쪽 가로등 앞으로 가 주세요.");
});

test("이름표와 몸: 술래와 잡힌 손님이 표시되고, 술래의 몸은 외칠 때 기둥을, 그 밖에는 운동장을 보며, 술래는 내내 묶이고 잡힌 손님은 칸에 머문다", () => {
  const caught = look({ caught: ["b"] });
  assert.deepEqual(["it", "a", "b", "w"].map((id) => gameBadge(caught, id)), ["술래", "달리는 중", "잡힘", null]);
  for (const game of [ready, chant(), look()]) assert.deepEqual(markOf(game, "a"), { badge: "달리는 중", side: "run" }, `${game.phase}: 달리는 손님은 도는 판 내내 표시와 편의 색이 있다`);
  assert.deepEqual(["it", "b", "w"].map((id) => markOf(caught, id)?.side ?? null), ["it", "out", null]);
  assert.deepEqual(markOf(gathering, "a"), { badge: "참가", side: "wait" });
  assert.deepEqual(["it", "a"].map((id) => gameBadge(gathering, id)), [null, "참가"]);
  const ended = (result) => ({ ...caught, phase: "over", result });
  assert.deepEqual(["it", "a", "b", "w"].map((id) => markOf(ended({ winner: "it", why: "caught" }), id)), [{ badge: "승리", side: "win" }, { badge: "달리는 중", side: "run", dim: true }, { badge: "잡힘", side: "out", dim: true }, null], "결과가 떠 있는 동안 이긴 술래는 금색 승리, 진 쪽은 마지막 역할을 흐리게");
  assert.deepEqual(["it", "a", "b"].map((id) => markOf(ended({ winner: "runners", why: "touch", by: "a" }), id)), [{ badge: "술래", side: "it", dim: true }, { badge: "승리", side: "win" }, { badge: "승리", side: "win" }], "달린 쪽이 이기면 칸에 있던 손님도 이긴 쪽이다");
  assert.deepEqual([ready, chant(), caught].map((game) => heldBy(game, "it")), ["post", "post", "post"]);
  assert.deepEqual(["a", "b", "w"].map((id) => heldBy(caught, id)), ["ground", "pen", null], "달리는 손님은 공원 안에 머문다");
  assert.deepEqual(["it", "b"].map((id) => heldBy({ ...caught, phase: "over" }, id)), [null, null], "결과가 뜨면 칸에서도 풀려난다");
  assert.deepEqual([turnOf(ready, "it"), turnOf(chant(), "it"), turnOf(caught, "it")], [{ yaw: Math.PI, watch: true }, { yaw: 0, watch: false }, { yaw: Math.PI, watch: true }]);
  assert.deepEqual([turnOf(chant(), "a"), turnOf(gathering, "a"), turnOf(null, "it"), turnOf({ ...caught, phase: "over" }, "it")], [null, null, null, null], "달리는 손님은 제 몸대로 선다");
  assert.deepEqual(postOf(chant()), { x: stand.x, z: stand.z, yaw: 0 });
  assert.deepEqual(postOf(caught), { x: stand.x, z: stand.z, yaw: Math.PI });
  const kept = inPen(caught, { x: stand.x, z: stand.z - 5 }, "b");
  assert.ok(kept.x >= box.minX && kept.x <= box.maxX && kept.z >= box.minZ && kept.z <= box.maxZ);
  assert.deepEqual(inPen(caught, { x: 8.8, z: 30 }, "a"), { x: 8.8, z: ground.minZ }, "달리는 손님은 공원 문턱에서 멈춘다");
  const start = { game: "daruma", what: "start", id: "it", it: "it", players: ["it", "a", "b"], stood: ["a"] };
  assert.deepEqual([placedBy(start, "a", { x: 8.8, z: 30, yaw: 1 }), placedBy(start, "b", { x: 8.8, z: 30, yaw: 1 })], [{ x: 8.8, z: ground.minZ, yaw: 1 }, null], "밖에 있던 손님은 제 화면에서도 공원 안에 선다");
  assert.equal(banner(chant(), "a", { now: NOW, names, where: "play", fenced: true }).hint, "놀이 중에는 공원 밖으로 나갈 수 없어요", "문턱에서 멈추면 띠가 까닭을 말한다");
  assert.equal(hidesFrom(caught, "it", "a"), false, "숨는 놀이가 아니다: 술래는 모든 이름표를 본다");
  // The kankeri functions still answer a game of kankeri through the same door.
  const hunt = { kind: "kankeri", phase: "hunting", players: ["it", "a"], by: "a", it: "it", found: [], caught: [], endsAt: NOW + 1000 };
  assert.deepEqual([hidesFrom(hunt, "it", "a"), gameBadge(hunt, "it"), turnOf(hunt, "it"), chantOf(hunt, NOW)], [true, "술래", null, null]);
});

test("외침: 말은 술래의 머리 위와 띠에 한 글자씩 나오고, 술래의 화면은 그 말을 띄운 채 어둡다", () => {
  const game = chant({ since: NOW - 1300 });
  assert.deepEqual(chantOf(game, NOW), { id: "it", n: 3, text: "다루마…", seconds: 1.225 });
  assert.equal(chantOf(game, game.since + 4400).text, "다루마상가코론다!");
  assert.equal(chantOf(look({ since: NOW - 400 }), NOW).text, "다루마상가코론다!", "돌아본 바로 뒤에는 다 외친 말이 남아 있다");
  assert.equal(chantOf(look(), NOW), null);
  assert.equal(chantOf(ready, NOW), null);
  const how = { now: NOW, names, where: "play" };
  const mine = banner(game, "it", how);
  assert.deepEqual([...read(mine), mine.dark], ["full", "다루마…", "잡힘 0/2", "눈을 감고 외치는 중", "1:35", "ask", { count: "다루마…", line: "누르면 빨리 끝내고 돌아봐요.", words: true }]);
  assert.equal(banner(chant({ since: NOW - 300, turnAt: NOW + 900 }), "it", how).dark.line, "눈을 감고 외쳐요.");
  assert.deepEqual([...read(banner(game, "a", how)), banner(game, "a", how).hint, banner(game, "a", how).dark], ["full", "다루마…", "잡힘 0/2", "지금이에요! 술래에게 달려가요.", "1:35", "ask", "술래의 등에 몸이 닿으면 이겨요. 말이 끝나면 멈춰요.", null]);
  assert.equal(banner(game, "a", { ...how, touch: true }).hint, banner(game, "a", how).hint, "휴대폰에서도 같은 말이다: 누를 것이 없다");
  assert.deepEqual(banner(chant({ caught: ["b"] }), "b", how).detail, "잡힘 1/2");
});

test("띠: 모으는 동안 누가 시작하는지, 준비, 돌아봄, 낀 손님들의 명단, 그리고 누가 어떻게 이겼는지", () => {
  const how = { now: NOW, names, where: "play" };
  assert.deepEqual(read(banner(gathering, "a", how)), ["full", "다루마상가 코론다 · 1명", "친구를 모으는 중", "한 명 더 끼면 시작할 수 있어요", null, true]);
  const two = { ...gathering, players: ["a", "b"] };
  assert.deepEqual([banner(two, "a", how).step, banner(two, "a", how).host, banner(two, "b", how).step, banner(two, "b", how).host], ["친구가 모이면 시작을 누르세요", { action: "start", label: "시작", ask: false }, "하루 님이 시작하면 벌어져요", null]);
  assert.deepEqual([banner(ready, ready.by, how).host, banner({ ...ready, phase: "over", result: { winner: "it", why: "caught" } }, ready.by, how).host?.label], [{ action: "regather", label: "다시 모으기", ask: true }, "한 판 더"], "연 손님의 키는 놀이마다 같다");
  assert.deepEqual(read(banner(ready, "a", how)), ["full", "술래 동규 님", "잡힘 0/2", "출발선 뒤로 가세요!", "5", "ask"]);
  assert.deepEqual([banner(ready, "it", how).title, banner(ready, "it", how).step], ["술래예요", "기둥 앞에서 기다려요."]);
  assert.deepEqual(read(banner(look({ caught: ["b"] }), "a", how)), ["full", "술래 동규 님이 보고 있어요", "잡힘 1/2", "멈춰요!", "1:35", "ask"]);
  assert.deepEqual(read(banner(look(), "it", how)), ["full", "돌아봤어요", "잡힘 0/2", "움직이는 친구는 잡혀요.", "1:35", "ask"]);
  assert.deepEqual(
    banner(look({ caught: ["b"] }), "a", how).roster,
    [
      { id: "it", name: "동규", me: false, host: false, badge: "술래", side: "it" },
      { id: "a", name: "하루", me: true, host: true, badge: "달리는 중", side: "run" },
      { id: "b", name: "민지", me: false, host: false, badge: "잡힘", side: "out" },
    ],
    "명단은 술래부터, 손님마다 편의 색과 함께",
  );
  const over = (result) => ({ ...round, phase: "over", result, until: NOW + 5000 });
  const won = banner(over({ winner: "runners", why: "touch", by: "a" }), "b", how);
  assert.deepEqual([...read(won), won.result], ["full", "달린 쪽의 승리!", "다루마상가 코론다 · 하루 님이 술래의 등에 닿았어요", null, null, false, "runners"]);
  assert.deepEqual(won.roster.map((row) => [row.name, row.badge, row.side, Boolean(row.dim)]), [["하루", "승리", "win", false], ["민지", "승리", "win", false], ["동규", "술래", "it", true]], "결과의 명단은 이긴 손님부터");
  assert.equal(banner(over({ winner: "runners", why: "touch", by: "a" }), "a", how).detail, "다루마상가 코론다 · 술래의 등에 닿았어요");
  const lost = over({ winner: "it", why: "caught" });
  assert.deepEqual([banner(lost, "it", how).title, banner(lost, "w", { ...how, where: "near" }).title, banner(lost, "w", { ...how, where: "far" }).title], ["술래의 승리!", "술래 동규 님의 승리!", "공원의 다루마상가 코론다 · 술래 동규 님의 승리!"]);
  assert.deepEqual([banner(lost, "w", { ...how, where: "near" }).size, banner(lost, "w", { ...how, where: "far" }).size], ["full", "chip"], "공원에서 구경하는 손님은 결과를 같이 보고, 방의 다른 곳에서는 한 줄로 읽는다");
  assert.equal(banner(over({ winner: "it", why: "time" }), "a", how).detail, "다루마상가 코론다 · 시간이 다 됐어요");
  // The last ten seconds of the round, on a player's band and a watcher's; the count to the line is not it.
  const late = look({ endsAt: NOW + 7_300 });
  assert.deepEqual(["play", "near"].map((where) => [banner(late, where === "play" ? "a" : "w", { ...how, where }).time, banner(late, where === "play" ? "a" : "w", { ...how, where }).last, banner(late, where === "play" ? "a" : "w", { ...how, where }).tick]), Array(2).fill(["0:08", true, "8"]));
  assert.deepEqual([banner(ready, "a", how).last, banner(ready, "a", how).tick, banner(look(), "a", how).last], [false, null, false]);
});

test("땅의 표시: 출발선과 기둥 둘레와 칸이 모으는 동안 흰빛으로 숨 쉬고, 준비에는 선이 뛰며, 기둥은 외치는 동안 달리는 쪽의 색, 돌아보면 술래의 색이다", () => {
  const lit = (game) => Object.fromEntries(marksOf(game, NOW).map((mark) => [mark.id, [mark.shape, mark.side, mark.glow, mark.pulse]]));
  assert.deepEqual(lit(gathering), { line: ["line", "wait", "lit", true], post: ["ring", "wait", "lit", true], box: ["box", "wait", "lit", true] });
  assert.deepEqual(lit(ready), { line: ["line", "run", "bright", true], post: ["ring", "it", "lit", false], box: ["box", "out", "soft", false] });
  assert.deepEqual(lit(chant()), { line: ["line", "wait", "soft", false], post: ["ring", "run", "lit", true], box: ["box", "out", "soft", false] }, "외치는 동안은 가도 된다");
  assert.deepEqual(lit(look({ caught: ["b"] })), { line: ["line", "wait", "soft", false], post: ["ring", "it", "bright", false], box: ["box", "out", "bright", false] }, "돌아보면 멈춘다, 그리고 누가 잡히면 칸이 밝아진다");
  assert.deepEqual(Object.values(lit({ ...round, phase: "over", result: { winner: "it", why: "caught" } })).map(([, side]) => side), ["win", "win", "win"]);
  const [start, post, caught] = marksOf(chant(), NOW);
  assert.deepEqual([start.from, start.to, post.at, post.radius, caught.box], [{ x: line.minX, z: line.z }, { x: line.maxX, z: line.z }, { x: stand.x, z: stand.z }, DARUMA.touchReach, box], "분필 선과 닿아야 하는 거리, 칸 그 자리에");
});

test("구경하는 손님: 공원에서는 누가 술래이고 몇이 잡혔는지를 띠로, 방의 다른 곳에서는 한 줄로 읽고, 기둥 앞에서는 키가 없는 까닭을 읽는다", () => {
  const how = { now: NOW, names };
  const game = look({ caught: ["b"] });
  const near = banner(game, "w", { ...how, where: "near" });
  assert.deepEqual([...read(near), near.dark], ["watch", "다루마상가 코론다 진행 중", "술래 동규 님 · 잡힘 1/2", null, "1:35", false, null]);
  assert.deepEqual(near.roster.map((row) => [row.name, row.side]), [["동규", "it"], ["하루", "run"], ["민지", "out"]]);
  assert.deepEqual(read(banner(ready, "w", { ...how, where: "near" })), ["watch", "다루마상가 코론다 진행 중", "술래 동규 님 · 잡힘 0/2", null, "5", false]);
  assert.equal(banner(chant(), "w", { ...how, where: "near" }).title, "다루마상가 코론다 진행 중", "구경하는 손님은 외침을 술래 머리 위에서 본다");
  assert.deepEqual(read(banner(game, "w", { ...how, where: "far" })), ["chip", "공원에서 다루마상가 코론다 중 · 3명", "", null, null, false]);
  assert.equal(banner(gathering, "w", { ...how, where: "far" }).title, "공원에서 다루마상가 코론다 모으는 중 · 1명");
  assert.deepEqual(read(banner(gathering, "w", { ...how, where: "near" })), ["watch", "다루마상가 코론다 · 1명", "기둥에서 끼면 같이 해요", null, null, false]);
  assert.deepEqual(helpOffers({ ...view("w", game), me: guest("w", 0.8, -1) }).text, { status: "다루마상가 코론다가 벌어지는 중이에요", detail: "끝나면 다시 열 수 있어요" });
  assert.equal(helpOffers(view("a", game)).text, null, "낀 손님의 할 일은 띠에만 있다");
  assert.equal(helpOffers({ ...view("w", game), me: guest("w", 6, -8) }).text, null, "멀리 선 손님의 상자는 그대로다");
});

test("지금 할 한 가지: 낀 손님이 띠에서 읽는 말", () => {
  assert.deepEqual(nextStep(ready, "a"), { status: "출발선 뒤로 가세요!", detail: "분필 선 뒤에서 시작해요. 늦으면 선에 세워 줘요." });
  assert.deepEqual(nextStep(chant(), "it", { now: NOW }), { status: "눈을 감고 외치는 중", detail: "E · 돌아보기" });
  assert.equal(nextStep(chant(), "it", { now: NOW, touch: true }).detail, "화면의 돌아보기를 눌러요.");
  assert.equal(nextStep(chant({ turnAt: NOW + 500 }), "it", { now: NOW }).detail, "조금 있으면 돌아볼 수 있어요.");
  assert.deepEqual(nextStep(chant(), "a"), { status: "지금이에요! 술래에게 달려가요.", detail: "술래의 등에 몸이 닿으면 이겨요. 말이 끝나면 멈춰요." });
  assert.equal(nextStep(look(), "a").status, "멈춰요!");
  assert.equal(nextStep(look({ caught: ["b"] }), "b").status, "잡혔어요 · 기둥 옆에서 응원해요.");
  assert.equal(nextStep(look(), "w"), null);
  assert.equal(nextStep({ ...round, phase: "over", result: { winner: "it", why: "caught" } }, "a"), null);
});

test("일어난 일: 움직인 손님은 낀 모두가 읽고, 선에 세워진 손님은 제 화면에서도 선에 서며, 끝은 방의 모두가 읽는다", () => {
  const says = (event, myId, how) => newsOf({ kind: "game", game: "daruma", t: NOW, ...event }, { myId, names, game: look(), ...how })?.line ?? null;
  assert.equal(says({ what: "gather", id: "a" }, "a"), "다루마상가 코론다를 열었어요. 친구가 모이면 시작을 누르세요.");
  const back = newsOf({ kind: "game", game: "daruma", t: NOW, what: "regather", id: "a", again: false, players: ["it", "a", "b"], out: ["b"] }, { myId: "b", names, game: look(), where: "play" });
  assert.deepEqual([back.moment.title, back.moment.sub, back.stage.map((effect) => effect.fx)], ["다시 모아요", "하루 님이 판을 접었어요 · 못 낀 친구를 기다려요", ["burst", "hop"]], "다시 모으기는 놀이마다 같은 카드와 무대다");
  assert.equal(says({ what: "gather", id: "a" }, "w", { touch: true }), "하루 님이 공원에서 다루마상가 코론다를 열었어요. 운동장 북쪽 가로등을 누르면 껴요.");
  assert.equal(says({ what: "start", id: "it", it: "it", players: ["it", "a", "b"] }, "it"), "술래가 됐어요! 기둥 앞에서 친구들을 기다려요.");
  assert.equal(says({ what: "start", id: "it", it: "it", players: ["it", "a", "b"] }, "a"), "동규 님이 술래예요. 출발선 뒤로 가세요!");
  assert.equal(says({ what: "start", id: "it", it: "it", players: ["it", "a", "b"] }, "w"), "다루마상가 코론다가 시작됐어요. 술래는 동규 님.");
  const first = { what: "chant", id: "it", again: false, lined: ["b"] };
  assert.deepEqual([says(first, "it"), says(first, "a"), says(first, "b"), says(first, "w")], ["눈을 감고 외쳐요. 다 외치면 돌아봐요.", "술래가 외치는 동안만 움직여요!", "출발선에 섰어요. 술래가 외치는 동안만 움직여요!", null]);
  assert.equal(says({ ...first, again: true }, "a"), null, "되풀이되는 외침은 띠와 머리 위의 말로 충분하다");
  assert.deepEqual(placedBy({ game: "daruma", ...first }, "b", { x: stand.x - 2, z: line.z + 3 }), { x: stand.x - 2, z: line.z - 0.4, yaw: 0 });
  assert.equal(placedBy({ game: "daruma", ...first }, "b", { x: stand.x - 2, z: line.z - 1 }), null, "그새 제 발로 선 뒤에 간 손님은 옮기지 않는다");
  assert.equal(placedBy({ game: "daruma", ...first }, "a", { x: stand.x, z: line.z + 3 }), null);
  assert.equal(placedBy({ game: "kankeri", what: "start", id: "it" }, "a", { x: 0, z: 0 }), null);
  const moved = { what: "moved", id: "a", how: "step" };
  const seen = (event, myId) => {
    const { line, shout } = newsOf({ kind: "game", game: "daruma", ...event }, { myId, names, game: look() });
    return { line, shout };
  };
  assert.deepEqual(seen(moved, "b"), { line: "하루 님이 움직였어요!", shout: { id: "it", text: "하루 움직였다!" } });
  assert.deepEqual([says(moved, "a"), says({ ...moved, how: "jump" }, "a"), says(moved, "it")], ["움직였어요! 기둥 옆에서 기다려요.", "뛰었어요! 기둥 옆에서 기다려요.", "하루 님이 움직였어요!"]);
  assert.deepEqual(seen(moved, "w"), { line: null, shout: { id: "it", text: "하루 움직였다!" } }, "구경하는 손님은 술래가 외치는 것만 본다");
  const cut = { what: "over", id: "it", it: "it", winner: "runners", why: "touch", by: "a", players: ["it", "a", "b"] };
  assert.deepEqual(seen(cut, "a"), { line: "끊었다! 달린 쪽의 승리!", shout: { id: "a", text: "끊었다!" } });
  assert.equal(says(cut, "w"), "다루마상가 코론다 · 하루 님이 끊었어요. 달린 쪽의 승리!");
  assert.deepEqual([says({ ...cut, winner: "it", why: "caught", by: undefined }, "it"), says({ ...cut, winner: "it", why: "time", by: undefined }, "a")], ["모두 잡았어요. 술래의 승리!", "다루마상가 코론다 · 시간이 다 됐어요. 술래 동규 님의 승리!"]);
  assert.equal(says({ what: "off", id: null, why: "it", players: ["a", "b"], begun: true }, "a"), "술래가 떠나서 이번 판은 없던 일로 해요.");
  assert.equal(says({ what: "rush", id: "it" }, "a"), null);
  assert.equal(says({ what: "look", id: "it" }, "a"), null);
});

test("일어난 일의 카드와 무대: 시작, 첫 외침, 움직였다, 끊었다가 화면 한가운데의 큰 말로 읽히고, 움직인 손님은 칸으로 들려 간다", () => {
  const told = (event, myId, how) => newsOf({ kind: "game", game: "daruma", t: NOW, ...event }, { myId, names, game: look(), where: myId === "w" ? "near" : "play", ...how });
  const card = (event, myId, how) => {
    const moment = told(event, myId, how)?.moment ?? null;
    return moment && [moment.tone, moment.title, moment.sub];
  };
  const start = { what: "start", id: "it", it: "it", players: ["it", "a", "b"] };
  assert.deepEqual(["it", "a", "w"].map((id) => card(start, id)), [["start", "내가 술래!", "기둥 앞에서 기다려요"], ["start", "술래는 동규!", "출발선 뒤로!"], ["start", "다루마상 시작!", "술래는 동규"]]);
  assert.equal(card(start, "w", { where: "far" }), null);
  const first = { what: "chant", id: "it", again: false, lined: ["b"] };
  assert.deepEqual(["it", "a", "b"].map((id) => card(first, id)), [["go", "외친다!", "다 외치면 돌아봐요"], ["go", "출발!", "술래가 외치는 동안만 움직여요"], ["go", "출발!", "출발선에 섰어요 · 외치는 동안만 움직여요"]]);
  const moved = { what: "moved", id: "a", how: "step" };
  assert.deepEqual(["a", "b", "it", "w"].map((id) => card(moved, id)), [["caught", "움직였다!", "기둥 옆에서 기다려요"], ["caught", "하루 움직였다!", "술래가 볼 때는 멈춰요"], ["got", "하루 움직였다!", "기둥 옆에 세웠어요"], null]);
  const cut = { what: "over", id: "it", it: "it", winner: "runners", why: "touch", by: "a", players: ["it", "a", "b"] };
  assert.deepEqual(["a", "b", "it", "w"].map((id) => card(cut, id)), [["win", "달린 쪽의 승리!", "내가 끊었어요 · 이겼어요"], ["win", "달린 쪽의 승리!", "하루 님이 끊었어요 · 이겼어요"], ["lose", "달린 쪽의 승리!", "하루 님이 끊었어요 · 졌어요"], ["win", "달린 쪽의 승리!", "다루마상 · 하루 님이 끊었어요"]]);
  const won = { ...cut, winner: "it", why: "time", by: undefined };
  assert.deepEqual([card(won, "it"), card(won, "a"), card({ ...won, why: "caught" }, "a"), card(won, "w")], [["win", "술래의 승리!", "시간이 다 됐어요 · 이겼어요"], ["lose", "술래의 승리!", "시간이 다 됐어요 · 졌어요"], ["lose", "술래의 승리!", "모두 잡혔어요 · 졌어요"], ["win", "술래의 승리!", "다루마상 · 시간이 다 됐어요"]]);
  assert.equal(card(cut, "w", { where: "far" }), null, "방의 다른 곳에서는 결과도 알림 줄로 읽는다");
  // Every one of these gives every player a card in a known tone, and takes its sentence off the toast.
  for (const event of [start, first, moved, cut, won])
    for (const id of ["it", "a", "b"]) {
      const news = told(event, id);
      assert.deepEqual([news.moment.sound, news.toast], [TONES[news.moment.tone].sound, false], `${event.what} ${id}`);
    }
  // The chant itself (said again, the look, the rush) is on the band and over the 술래's head: no card.
  for (const event of [{ ...first, again: true }, { what: "look", id: "it" }, { what: "rush", id: "it" }]) assert.deepEqual(["it", "a"].map((id) => told(event, id)?.moment ?? null), [null, null], event.what);
  const stage = (event) => told(event, "w")?.stage ?? [];
  assert.deepEqual(stage(moved), [{ fx: "bang", ids: ["a"] }, { fx: "whisk", ids: ["a"], side: "out" }], "움직인 손님 위의 느낌표, 그리고 칸으로");
  const touched = stage({ ...cut, out: ["b"] });
  assert.deepEqual(touched.slice(0, 3), [{ fx: "hit", ids: ["a", "it"], side: "run", big: true }, { fx: "flash", mark: "post", side: "run" }, { fx: "burst", at: { x: stand.x, z: stand.z }, side: "run" }], "닿은 손님과 술래가 그 자리에서 멎고, 기둥 둘레가 번쩍이며 터진다");
  assert.deepEqual(touched.slice(3).map((effect) => [effect.fx, effect.ids ?? effect.side, effect.wait > 0]), [["cheer", ["a", "b"], true], ["burst", "run", true], ["hop", [], true]], "달린 쪽이 모두 기뻐 뛰고, 칸이 터지며 잡혀 있던 손님이 풀려난다");
  assert.ok(touched[4].at.x > box.minX && touched[4].at.x < box.maxX && touched[4].at.z > box.minZ && touched[4].at.z < box.maxZ);
  assert.deepEqual(stage({ ...won, why: "caught", out: ["a", "b"] }).map((effect) => [effect.fx, effect.ids ?? effect.side]), [["cheer", ["it"]], ["burst", "run"], ["hop", ["a", "b"]]], "술래가 이기면 술래가 뛰고, 칸에 있던 손님은 뛰어나온다");
  assert.deepEqual(stage({ ...won, out: [] }).map((effect) => effect.fx), ["cheer"]);
  assert.deepEqual([stage(start), stage(first)], [[], []]);
  for (const effect of [...stage(moved), ...touched]) assert.ok(EFFECTS.includes(effect.fx), effect.fx);
});

test("분석: 한 판의 시작과 끝을 낀 손님이 달린 쪽인지 술래인지와 함께 센다", () => {
  const start = { kind: "game", game: "daruma", what: "start", id: "it", it: "it", players: ["it", "a", "b"] };
  const over = { kind: "game", game: "daruma", what: "over", id: "it", it: "it", winner: "runners", why: "touch", by: "a", players: ["it", "a", "b"] };
  assert.deepEqual(eventsFor(start, "a", {}), [["game_started", { game: "daruma", players: 3, role: "runner" }]]);
  assert.deepEqual(eventsFor(over, "b", {}), [["game_ended", { game: "daruma", players: 3, role: "runner", result: "runners", why: "touch", won: true }]]);
  assert.deepEqual(eventsFor(over, "it", {}), [["game_ended", { game: "daruma", players: 3, role: "it", result: "runners", why: "touch", won: false }]]);
  assert.deepEqual(eventsFor(over, "w", {}), []);
});
