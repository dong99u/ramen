import assert from "node:assert/strict";
import test from "node:test";
import { KANKERI } from "../../shared/kankeri.js";
import { sendable } from "../../shared/protocol.js";
import { plays } from "../../shared/play.js";
import { eventsFor } from "../analytics.js";
import { interactables } from "../play/focus.js";
import { helpOffers, offers, places } from "../play/index.js";
import { gameBadge, newsOf as kankeriNews, nextStep } from "../play/kankeri.js";
import { aimOf, aimsOf, banner, contactsOf, heldBy, hidesFrom, inPen, markOf, marksOf, newsOf, placedBy, whereOf } from "../play/playground.js";
import { AIM_CONE, EFFECTS, GLOWS, LANDED_MS, SIDES, TONES } from "../play/session.js";
import { playRefusal } from "../play/words.js";
import { announce } from "./tables.js";

const { circle, pen, ground } = KANKERI;
const NOW = 1_000_000;
const names = new Map([["it", "동규"], ["a", "하루"], ["b", "민지"], ["w", "유나"]]);
const guest = (id, dx, dz) => ({ id, name: names.get(id), x: circle.x + dx, z: circle.z + dz, stool: null, visit: { phase: "street" } });
const crowd = [guest("it", 0, -0.55), guest("a", 3, 1), guest("b", -3, 2), guest("w", 5, 5)];
const hunt = (more) => ({ kind: "kankeri", phase: "hunting", players: ["it", "a", "b"], by: "a", it: "it", endsAt: NOW + 95_000, found: [], caught: [], ...more });
/** The play view of guest `id` (game.js `playView`) with `game` on. `sees` is the page's sight line. */
const view = (id, game, { sees = () => true, kinds = sendable(plays), at = null, rules = null } = {}) => ({
  now: NOW,
  rules,
  me: { ...crowd.find((one) => one.id === id), ...at },
  cart: { guests: crowd, waiting: [], held: [], ...(game ? { game } : null) },
  cooling: {},
  kinds,
  sees,
});
const spot = (id, game, how) => places(view(id, game, how)).find((place) => place.kind.startsWith("kankeri")) ?? null;
/** What guest `id`'s body touches right now, as their page says it to the room (play/playground.js `contactsOf`): [kind, pick]. */
const touches = (id, game, { feet = { airborne: false, landedMs: Infinity }, ...how } = {}) => contactsOf(game, { ...view(id, game, how), clock: 5000, touched: {}, feet }).sends.map((hit) => [hit.kind, hit.pick ?? 0]);
/** The 술래 faces (dx, dz) from where they stand, body and camera alike. */
const facing = (dx, dz) => ({ yaw: Math.atan2(dx, dz), cameraYaw: Math.atan2(dx, dz) });
/** One frame of guest `id`'s look at page ms `clock`, after `before` (play/playground.js `aimsOf`): the one aim of the game. */
const gaze = (id, game, before, clock, { look = facing(3, 1.55), ...how } = {}) => aimsOf(game, before ? [before] : [], view(id, game, how), look, clock)[0];
const ring = (id, target, game, how) => offers("guest", view(id, game, how), crowd.find((one) => one.id === target)).map((offer) => [offer.kind, offer.off?.reason ?? null]);

test("깡통 위의 키: 놀이가 없으면 깡통차기, 모으는 동안에는 끼기, 연 손님에게는 시작이고, 시작을 세는 동안과 한 판이 벌어진 뒤에는 사라진다", () => {
  assert.deepEqual([spot("a").kind, spot("a").label, spot("a").off], ["kankeri", "깡통차기", { reason: "far" }], "한두 걸음 떨어져 있으면 E가 걸어가서 한다");
  assert.ok(Math.abs(Math.hypot(spot("a").stand.x - circle.x, spot("a").stand.z - circle.z) - 1) < 1e-9, "깡통에서 1 m, 제가 선 쪽에 선다");
  assert.equal(spot("it").off, null, "원 안에 선 손님은 바로 누른다");
  const gathering = { kind: "kankeri", phase: "gathering", players: ["a"], by: "a", until: NOW + 12_000 };
  assert.deepEqual([spot("it", gathering).label, spot("it", gathering).status], ["끼기", "깡통차기를 모으는 중이에요 · 1명"]);
  assert.equal(spot("a", gathering), null, "혼자 연 손님에게는 누를 것이 없다");
  const two = { ...gathering, players: ["a", "it"] };
  assert.deepEqual([spot("a", two).label, spot("a", two).status, spot("a", two).detail], ["시작", "깡통차기 · 2명이 모였어요.", "누르면 3초 뒤에 같이 시작해요."]);
  assert.equal(spot("it", two), null, "이미 낀 손님에게도 없다");
  assert.equal(spot("a").detail, "열면 친구를 모으고, 연 손님이 시작해요. 둘부터 열 명까지.");
  const soon = { ...two, startsAt: NOW + 2500 };
  assert.equal(spot("a", soon), null, "시작을 세는 동안에는 연 손님에게 누를 것이 없다");
  assert.deepEqual([spot("b", soon).label, spot("b", soon).status], ["끼기", "깡통차기가 곧 시작해요 · 2명"], "그 3초 동안에도 낄 수 있다");
  assert.equal(spot("w", hunt()), null, "벌어진 판에는 끼는 키가 없다");
  const old = view("it", null, { kinds: ["clap", "highfive"] });
  assert.deepEqual(spot("it", null, { kinds: ["clap", "highfive"] }).off, { reason: "noPlay" });
  assert.deepEqual(interactables({ view: old }).filter((item) => item.id.startsWith("place:kankeri")), [], "깡통차기를 모르는 지난 서버에서는 키가 뜨지 않는다");
  assert.equal(spot("it", hunt({ phase: "racing", found: ["a"] })), null, "깡통 밟기는 키가 아니다: 깡통 위에 뜨는 것이 없다");
});

test("깡통 밟기: 키가 아니라 몸이다. 누가 불린 뒤 술래의 몸이 깡통에 닿으면 화면이 스스로 말하고, 뛰어올라 내려서면 완벽한 밟기라고 말한다", () => {
  const racing = hunt({ phase: "racing", found: ["a"] });
  assert.deepEqual(touches("it", racing), [["kankeri_step", 0]], "깡통 곁 0.55 m에 선 술래는 닿아 있다");
  assert.deepEqual(touches("it", racing, { at: { z: circle.z - KANKERI.stepReach - 0.05 } }), [], "0.9 m를 넘으면 아직 닿지 않았다");
  assert.deepEqual(touches("it", racing, { at: { z: circle.z - 1.4 }, rules: { kankeriStepReach: 1.5 } }), [["kankeri_step", 0]], "방이 바꾼 거리를 따른다");
  assert.deepEqual(touches("it", hunt()), [], "부른 손님이 없으면 깡통을 스쳐도 밟은 것이 아니다: 깡통만 원으로 돌아온다");
  assert.deepEqual(touches("a", racing, { at: { x: circle.x + 0.3, z: circle.z } }), [], "밟는 것은 술래뿐이다. 불린 손님의 몸은 깡통을 찬다");
  assert.deepEqual(touches("it", racing, { feet: { airborne: true, landedMs: 900 } }), [], "깡통 위 공중에서는 아직 말하지 않는다");
  assert.deepEqual(touches("it", racing, { feet: { airborne: false, landedMs: LANDED_MS - 10 } }), [["kankeri_step", 1]], "내려선 순간에 닿아 있으면 완벽한 밟기");
  assert.deepEqual(touches("it", racing, { feet: { airborne: false, landedMs: LANDED_MS + 10 } }), [["kankeri_step", 0]], "내려선 지 오래면 그냥 밟기");
});

test("찾았다: 키가 아니라 눈이다. 술래가 8 m 안에서 가린 것 없이 보이는 숨은 손님을 0.5초 바라보면 화면이 스스로 부르고, 가려지거나 눈을 떼면 채우던 것이 사라진다", () => {
  assert.deepEqual(gaze("it", null, null, 0) ?? null, null, "놀이가 없으면 바라볼 것도 없다");
  const first = gaze("it", hunt(), null, 1000);
  assert.deepEqual([first.aim, first.sends, first.fill], [{ id: "a", since: 1000, called: false }, [{ kind: "kankeri_aim", target: "a" }], 0], "눈에 들어온 순간 방에 누구를 보는지 말한다");
  const half = gaze("it", hunt(), first, 1000 + KANKERI.aimMs / 2);
  assert.deepEqual([half.aim, half.sends, half.fill], [first.aim, [], 0.5], "바라보는 동안 고리가 찬다");
  const full = gaze("it", hunt(), half, 1000 + KANKERI.aimMs);
  assert.deepEqual([full.aim.called, full.sends, full.fill], [true, [{ kind: "kankeri_find", target: "a" }], 1], "다 차면 찾았다");
  assert.deepEqual(gaze("it", hunt(), full, 1000 + KANKERI.aimMs + 16).sends, [], "한 번만 부른다");
  assert.deepEqual(gaze("it", hunt(), half, 1300, { rules: { kankeriAimMs: 2000 } }).fill, 0.15, "방이 바꾼 시간을 따른다");

  const hidden = gaze("it", hunt(), half, 1300, { sees: () => false });
  assert.deepEqual([hidden.aim, hidden.sends, hidden.fill], [null, [{ kind: "kankeri_drop" }], 0], "숨은 손님이 가려지면 눈을 뗐다고 말하고 처음으로 돌아간다");
  assert.deepEqual(gaze("it", hunt(), half, 1300, { look: facing(-3, -1) }).sends, [{ kind: "kankeri_drop" }], "다른 곳을 보면 눈을 뗀 것이다");
  assert.deepEqual(gaze("it", hunt(), null, 1300, { sees: () => false }).sends, [], "보던 손님이 없으면 뗄 눈도 없다");
  const other = gaze("it", hunt(), half, 1300, { look: facing(-3, 2.55) });
  assert.deepEqual([other.aim, other.sends], [{ id: "b", since: 1300, called: false }, [{ kind: "kankeri_aim", target: "b" }]], "다른 손님을 보면 그 손님부터 다시 채운다");
  const off = Math.atan2(3, 1.55);
  assert.equal(gaze("it", hunt(), null, 0, { look: { yaw: off + AIM_CONE.take + 0.05, cameraYaw: off + AIM_CONE.take + 0.05 } }).aim, null, "바라보는 방향의 한가운데에서 벗어난 손님은 보는 것이 아니다");
  assert.equal(gaze("it", hunt(), half, 1300, { look: { yaw: off + AIM_CONE.take + 0.05, cameraYaw: off + AIM_CONE.take + 0.05 } }).aim.id, "a", "보던 손님은 한 걸음 움직여도 놓치지 않는다");
  assert.equal(gaze("it", hunt(), null, 0, { look: { yaw: off + 2, cameraYaw: off } }).aim.id, "a", "몸이 다른 쪽을 향해도 카메라가 보면 본 것이다 (휴대폰도 같다)");
  assert.equal(gaze("it", hunt({ caught: ["a"] }), null, 0).aim, null, "잡힌 손님");
  assert.equal(gaze("it", hunt({ phase: "racing", found: ["a"] }), null, 0).aim, null, "이미 부른 손님");
  assert.equal(gaze("a", hunt(), null, 0, { look: facing(-6, 1) }).aim, null, "숨은 손님끼리는 아무도 부르지 않는다");
  assert.equal(gaze("it", hunt(), null, 0, { at: { x: circle.x - 6 }, look: facing(1, 0.17) }).aim, null, "8 m 밖");
  assert.equal(gaze("it", hunt(), null, 0, { kinds: ["clap", "highfive"] }).aim, null, "깡통차기를 모르는 지난 서버");

  assert.deepEqual(aimOf(hunt({ aim: { id: "a", since: NOW - 250 } }), NOW), { id: "a", fill: 0.5 }, "다른 손님의 화면은 방이 알려 준 대로 같은 고리를 본다: 들키기 직전의 숨은 손님도");
  assert.equal(aimOf(hunt(), NOW), null);
  assert.deepEqual(ring("it", "a", hunt()), [], "숨은 손님 위에는 누를 것이 없다");
  assert.deepEqual(interactables({ view: view("it", hunt()), guests: [{ guest: crowd[1], at: [crowd[1].x, 1.1, crowd[1].z] }] }).filter((item) => item.type === "guest"), [], "프롬프트도 뜨지 않는다");
  assert.deepEqual(ring("w", "a", hunt()).find(([kind]) => kind === "highfive"), ["highfive", "playing"], "구경하는 손님이 놀이 중인 손님에게 청하면 까닭을 듣는다");
  assert.equal(playRefusal({ reason: "playing", of: "them", play: "highfive" }), "그 손님은 놀이 중이에요. 끝나면 청해 주세요.");
});

test("이름표와 발: 술래, 들킴, 잡힘이 이름표에 붙고, 세는 술래와 잡힌 손님은 제자리에 묶인다", () => {
  const racing = hunt({ phase: "racing", found: ["a"], caught: ["b"] });
  assert.deepEqual(["it", "a", "b", "w"].map((id) => gameBadge(racing, id)), ["술래", "들킴", "잡힘", null]);
  assert.equal(gameBadge(hunt(), "a"), "숨는 중", "숨은 손님도 표시를 단다");
  assert.deepEqual(["it", "a"].map((id) => gameBadge({ kind: "kankeri", phase: "gathering", players: ["a"], by: "a" }, id)), [null, "참가"]);
  assert.equal(gameBadge(null, "a"), null);
  assert.deepEqual(["it", "a", "b", "w"].map((id) => heldBy(racing, id)), ["ground", "ground", "pen", null], "잡힌 손님은 우리에, 낀 나머지는 공원 안에 머문다");
  assert.equal(heldBy(hunt({ phase: "counting", until: NOW + 4000 }), "it"), "post");
  assert.equal(heldBy(hunt({ phase: "recount", until: NOW + 4000 }), "it"), "post");
  assert.equal(heldBy(hunt({ phase: "counting", until: NOW + 4000 }), "a"), "ground", "세는 동안 숨으러 가는 손님도 공원 안에");
  assert.equal(heldBy({ ...racing, phase: "over" }, "b"), null, "결과가 뜨면 우리에서 풀려난다");
  assert.equal(heldBy({ kind: "kankeri", phase: "gathering", players: ["a"], by: "a" }, "a"), null, "모으는 동안에는 어디든 간다");
  const kept = inPen(racing, { x: circle.x + 6, z: circle.z }, "b");
  assert.ok(kept.x < pen.maxX && kept.z > pen.minZ, "우리 밖의 자리는 우리 안으로 온다");
  const alley = { x: 8.8, z: 30 };
  assert.deepEqual(["a", "it"].map((id) => inPen(racing, alley, id)), Array(2).fill({ x: 8.8, z: ground.minZ }), "숨는 손님도 술래도 공원 문턱에서 멈춘다");
  const inside = { x: circle.x + 6, z: circle.z };
  assert.equal(inPen(racing, inside, "a"), inside, "공원 안에서는 어디든 간다");
  const start = { game: "kankeri", what: "start", id: "it", it: "it", players: ["it", "a", "b"], stood: ["a"] };
  assert.deepEqual(placedBy(start, "a", { ...alley, yaw: 1 }), { x: 8.8, z: ground.minZ, yaw: 1 }, "밖에 있던 손님은 제 화면에서도 공원 안에 선다");
  assert.deepEqual([placedBy(start, "b", { ...alley, yaw: 1 }), placedBy(start, "a", { ...inside, yaw: 1 })], [null, null], "방이 세우지 않은 손님과 이미 안에 있는 손님은 그대로다");
  assert.deepEqual(["a", "b", "it", "w"].map((id) => hidesFrom(racing, "it", id)), [true, false, false, false], "술래는 잡히지 않은 손님의 이름표를 보이는 동안에만 읽는다");
  assert.equal(hidesFrom(racing, "a", "b"), false);
});

test("놀이하는 손님의 표시: 도는 판의 어느 단계에서나 숨는 손님에게 이름표의 말과 편의 색이 있고, 구경하는 손님에게는 없다", () => {
  for (const phase of ["counting", "hunting", "racing", "recount"])
    assert.deepEqual(markOf(hunt({ phase, until: NOW + 3000 }), "a"), { badge: "숨는 중", side: "run" }, phase);
  const racing = hunt({ phase: "racing", found: ["a"], caught: ["b"] });
  assert.deepEqual(["it", "a", "b", "w"].map((id) => markOf(racing, id)), [{ badge: "술래", side: "it" }, { badge: "들킴", side: "alert" }, { badge: "잡힘", side: "out" }, null]);
  assert.deepEqual(markOf({ kind: "kankeri", phase: "gathering", players: ["a"], by: "a" }, "a"), { badge: "참가", side: "wait" });
  assert.deepEqual(["it", "run", "alert", "out", "wait", "win"].map((side) => typeof SIDES[side].colour), Array(6).fill("string"), "편마다 이름표와 발밑의 고리가 같이 쓰는 색이 하나 있다");
  assert.equal(new Set(Object.values(SIDES).map((side) => side.colour)).size, 6, "편의 색은 서로 다르다");
});

test("끝난 판의 표시: 결과가 떠 있는 동안 이긴 쪽은 금색 승리를 달고, 진 쪽은 마지막 역할을 흐리게 단다", () => {
  const ended = (result, more) => ({ ...hunt(more), phase: "over", result, until: NOW + 8000 });
  const caught = ended({ winner: "it", why: "caught" }, { caught: ["a", "b"] });
  assert.deepEqual(["it", "a", "b", "w"].map((id) => markOf(caught, id)), [{ badge: "승리", side: "win" }, { badge: "잡힘", side: "out", dim: true }, { badge: "잡힘", side: "out", dim: true }, null]);
  const lasted = ended({ winner: "hiders", why: "time" }, { caught: ["b"] });
  assert.deepEqual(["it", "a", "b"].map((id) => markOf(lasted, id)), [{ badge: "술래", side: "it", dim: true }, { badge: "승리", side: "win" }, { badge: "승리", side: "win" }], "우리에 있던 손님도 이긴 쪽이다");
  assert.equal(gameBadge(caught, "it"), "승리");
  const how = { now: NOW, names, where: "play" };
  assert.deepEqual(
    banner(lasted, "a", how).roster,
    [
      { id: "a", name: "하루", me: true, host: true, badge: "승리", side: "win" },
      { id: "b", name: "민지", me: false, host: false, badge: "승리", side: "win" },
      { id: "it", name: "동규", me: false, host: false, badge: "술래", side: "it", dim: true },
    ],
    "결과의 명단은 이긴 손님부터",
  );
  assert.equal(SIDES.win.lead, true, "이긴 손님의 칩은 승리라고 말한다");
});

test("땅의 표시: 모으는 동안 원과 우리가 흰빛으로 숨 쉬고, 술래가 세면 원이 술래의 색, 찾는 동안 숨는 쪽의 색, 누가 들키면 노랗게 뛰며, 우리는 누가 갇히면 밝아진다", () => {
  const lit = (game) => marksOf(game, NOW).map((mark) => [mark.id, mark.shape, mark.side, mark.glow, mark.pulse]);
  assert.deepEqual(marksOf(null, NOW), [], "놀이가 없으면 땅은 그대로다");
  assert.deepEqual(lit({ kind: "kankeri", phase: "gathering", players: ["a"], by: "a", until: NOW + 9000 }), [["circle", "ring", "wait", "lit", true], ["pen", "box", "wait", "lit", true]]);
  for (const phase of ["counting", "recount"]) assert.deepEqual(lit(hunt({ phase, until: NOW + 3000 })), [["circle", "ring", "it", "lit", true], ["pen", "box", "out", "soft", false]], phase);
  assert.deepEqual(lit(hunt()), [["circle", "ring", "run", "lit", false], ["pen", "box", "out", "soft", false]]);
  assert.deepEqual(lit(hunt({ caught: ["b"] }))[1], ["pen", "box", "out", "bright", false], "누가 갇히면 우리가 밝아진다");
  assert.deepEqual(lit(hunt({ phase: "racing", found: ["a"] }))[0], ["circle", "ring", "alert", "bright", true]);
  assert.deepEqual(lit({ ...hunt(), phase: "over", result: { winner: "it", why: "caught" } }).map(([, , side, , pulse]) => [side, pulse]), Array(2).fill(["win", false]), "결과가 떠 있는 동안은 금색");
  const [ring, box] = marksOf(hunt(), NOW);
  assert.deepEqual([ring.at, ring.radius, box.box], [{ x: circle.x, z: circle.z }, circle.radius, pen], "분필 원과 우리 그 자리에");
  for (const mark of marksOf(hunt({ phase: "racing", found: ["a"], caught: ["b"] }), NOW)) assert.ok(SIDES[mark.side] && GLOWS[mark.glow] > 0, mark.id);
  assert.ok(GLOWS.soft < GLOWS.lit && GLOWS.lit < GLOWS.bright);
});

test("화면 위의 띠: 낀 손님은 제 차례에 할 일과 남은 시간, 낀 손님들의 명단을 한곳에서 읽는다", () => {
  assert.equal(nextStep(hunt(), "it").status, "숨은 친구를 찾아요.");
  assert.equal(nextStep(hunt(), "it").detail, "보이는 친구를 8 m 안에서 잠깐 바라보면 찾았다!", "누를 것이 아니라 몸으로 할 일을 말한다. 데스크톱도 휴대폰도 같다");
  assert.deepEqual(nextStep(hunt({ phase: "racing", found: ["a"] }), "it"), { status: "깡통으로 뛰어요!", detail: "깡통에 부딪히면 밟아요. 뛰어올라 내려서면 더 세게!" });
  assert.deepEqual(nextStep(hunt({ aim: { id: "a", since: NOW - 100 } }), "a"), { status: "술래가 보고 있어요!", detail: "가려진 곳으로 몸을 숨기면 불리지 않아요." }, "술래의 눈이 닿은 숨은 손님은 몸을 가릴 틈을 읽는다");
  assert.equal(nextStep(hunt({ aim: { id: "a", since: NOW - 100 } }), "b").status, "들키지 않게 숨어요.");
  for (const game of [hunt(), hunt({ phase: "racing", found: ["a"] })]) for (const id of game.players) assert.doesNotMatch(Object.values(nextStep(game, id)).join(" "), /E ·|누르|눌러/, `${game.phase} ${id}: 놀이의 일은 키로 하지 않는다`);
  assert.equal(nextStep(hunt(), "w"), null);
  assert.equal(nextStep(null, "a"), null);
  const how = { now: NOW, names, where: "play" };
  const read = (band) => [band.size, band.title, band.detail, band.step, band.hint, band.time, band.leave];
  assert.deepEqual(read(banner(hunt({ caught: ["b"] }), "a", how)), ["full", "술래 동규 님", "잡힘 1/2", "들키지 않게 숨어요.", "술래 몰래 깡통을 원 밖으로 차면 잡힌 친구가 풀려나요.", "1:35", "ask"]);
  assert.deepEqual(read(banner(hunt(), "it", how)), ["full", "술래예요", "잡힘 0/2", "숨은 친구를 찾아요.", "보이는 친구를 8 m 안에서 잠깐 바라보면 찾았다!", "1:35", "ask"]);
  assert.equal(banner(hunt(), "it", { ...how, touch: true }).hint, banner(hunt(), "it", how).hint, "휴대폰에서도 같은 말이다");
  const racing = hunt({ phase: "racing", found: ["a"], caught: ["b"] });
  assert.deepEqual([banner(racing, "b", how).detail, banner(racing, "a", how).step, banner(racing, "it", how).step, banner(racing, "b", how).step], ["하루 님 들킴 · 잡힘 1/2", "들켰어요! 깡통으로 뛰어요.", "깡통으로 뛰어요!", "잡혔어요 · 우리에서 친구를 도와요."]);
  assert.deepEqual(
    banner(racing, "a", how).roster,
    [
      { id: "it", name: "동규", me: false, host: false, badge: "술래", side: "it" },
      { id: "a", name: "하루", me: true, host: true, badge: "들킴", side: "alert" },
      { id: "b", name: "민지", me: false, host: false, badge: "잡힘", side: "out" },
    ],
    "명단은 술래부터, 손님마다 편의 색과 함께",
  );
  const ten = hunt({ players: ["it", ..."abcdefghi"] });
  assert.deepEqual([banner(ten, "a", how).roster.length, banner(ten, "a", how).roster[9].name], [10, "손님"], "열 명이 모두 명단에 있다");
  assert.deepEqual(banner(hunt({ phase: "counting", until: NOW + 6200 }), "it", how).dark, { count: "7", line: "눈을 감고 열을 세요." }, "술래의 눈");
  assert.deepEqual(read(banner(hunt({ phase: "counting", until: NOW + 6200 }), "a", how)), ["full", "술래 동규 님이 세는 중", "잡힘 0/2", "숨으세요!", "술래가 세는 동안 보이지 않는 곳으로. 공원 밖으로는 나갈 수 없어요.", "7", "ask"]);
  assert.equal(banner(hunt({ phase: "counting", until: NOW + 6200 }), "it", how).leave, "ask", "눈을 감은 술래도 나갈 수 있고, 도는 판에서는 한 번 더 묻는다");
  const recount = hunt({ phase: "recount", until: NOW + 2000 });
  assert.deepEqual([banner(recount, "it", how).dark.line, banner(recount, "a", how).detail, banner(recount, "a", how).step], ["깡통이 차였어요. 다섯을 다시 세요.", "깡통이 차였어요 · 모두 풀려났어요", "다시 숨으세요!"]);
  const gathering = { kind: "kankeri", phase: "gathering", players: ["a", "b"], by: "a", until: NOW + 11_500 };
  assert.deepEqual(read(banner(gathering, "a", how)), ["full", "깡통차기 · 2명", "친구를 모으는 중", "친구가 모이면 시작을 누르세요", null, null, true], "모으는 띠는 시작까지 세지 않는다");
  assert.equal(banner(gathering, "b", how).step, "하루 님이 시작하면 벌어져요");
  assert.deepEqual(banner(gathering, "a", how).roster.map((row) => [row.name, row.side]), [["하루", "wait"], ["민지", "wait"]]);
  const over = { ...hunt({ caught: ["a", "b"] }), phase: "over", result: { winner: "it", why: "caught" }, until: NOW + 8000 };
  assert.deepEqual(["it", "a"].map((id) => banner(over, id, how).title), ["술래의 승리!", "술래 동규 님의 승리!"]);
  assert.deepEqual([banner(over, "a", how).leave, banner(over, "a", how).result, banner(over, "a", how).detail], [false, "it", "깡통차기 · 모두 잡혔어요"], "끝난 판에는 나가기가 없다");
  assert.deepEqual(banner(over, "a", how).roster.map((row) => [row.name, row.badge, row.side, Boolean(row.dim)]), [["동규", "승리", "win", false], ["하루", "잡힘", "out", true], ["민지", "잡힘", "out", true]], "결과의 띠는 누가 이겼는지를 명단으로 보여 준다");
  assert.deepEqual([banner({ ...over, result: { winner: "hiders", why: "time" } }, "a", how).title, banner({ ...over, result: { winner: "hiders", why: "time" } }, "a", how).detail], ["숨은 쪽의 승리!", "깡통차기 · 끝까지 버텼어요"]);
});

test("공원 문턱: 낀 손님의 발이 공원 가장자리에서 멈추면 띠의 한 줄이 까닭을 말한다", () => {
  const how = { now: NOW, names, where: "play" };
  assert.equal(banner(hunt(), "a", { ...how, fenced: true }).hint, "놀이 중에는 공원 밖으로 나갈 수 없어요");
  assert.deepEqual([banner(hunt(), "a", { ...how, fenced: true }).step, banner(hunt(), "a", how).hint], ["들키지 않게 숨어요.", "술래 몰래 깡통을 원 밖으로 차면 잡힌 친구가 풀려나요."], "할 일은 그대로이고, 멈추지 않았으면 원래의 한 줄이다");
  assert.equal(banner(hunt(), "it", { ...how, fenced: true }).hint, "놀이 중에는 공원 밖으로 나갈 수 없어요", "술래에게도");
  assert.equal(banner(hunt(), "w", { ...how, where: "near", fenced: true }).hint, "응원으로 힘을 보태요", "구경하는 손님은 드나든다: 띠는 문턱이 아니라 제 할 일을 말한다");
});

test("마지막 10초: 도는 판의 남은 시간이 열 초 안이면 띠의 시계가 급해지고 초마다 똑딱인다. 세는 숫자는 그렇지 않다", () => {
  const how = { now: NOW, names, where: "play" };
  const clock = (ms, id = "a", where = "play") => {
    const band = banner(hunt({ endsAt: NOW + ms }), id, { ...how, where });
    return [band.time, band.last, band.tick];
  };
  assert.deepEqual([95_000, 10_400, 10_000, 9_100, 900, 0].map((ms) => clock(ms)), [["1:35", false, null], ["0:11", false, null], ["0:10", true, "10"], ["0:10", true, "10"], ["0:01", true, "1"], ["0:00", false, null]]);
  assert.deepEqual(clock(4_200, "it"), ["0:05", true, "5"], "술래에게도");
  assert.deepEqual(clock(4_200, "w", "near"), ["0:05", true, "5"], "공원에서 구경하는 손님에게도");
  assert.deepEqual(clock(4_200, "w", "far"), [null, false, null], "방의 다른 곳에서는 한 줄뿐이다");
  const recount = banner(hunt({ phase: "recount", until: NOW + 3000, endsAt: NOW + 4000 }), "a", how);
  assert.deepEqual([recount.time, recount.last, recount.tick], ["3", false, null], "술래가 세는 숫자는 띠의 숫자 그대로다");
  const gathering = banner({ kind: "kankeri", phase: "gathering", players: ["a", "it"], by: "a", until: NOW + 90_000, startsAt: NOW + 2100 }, "a", how);
  assert.deepEqual([gathering.count, gathering.tick, gathering.last], ["3", "3", false], "시작을 세는 3초도 초마다 똑딱인다");
});

test("구경하는 손님: 공원에서는 누가 술래이고 몇이 잡혔는지를 띠로, 방의 다른 곳에서는 한 줄로 읽고, 깡통 앞에서는 키가 없는 까닭을 읽는다", () => {
  const how = { now: NOW, names };
  const racing = hunt({ phase: "racing", found: ["a"], caught: ["b"] });
  assert.deepEqual(["a", "w", "w"].map((id, n) => whereOf(racing, id, n < 2)), ["play", "near", "far"], "낀 손님, 공원에 선 손님, 그 밖의 손님");
  const near = banner(racing, "w", { ...how, where: "near" });
  assert.deepEqual([near.size, near.title, near.detail, near.time, near.step, near.leave, near.dark], ["watch", "깡통차기 진행 중", "술래 동규 님 · 잡힘 1/2", "1:35", null, false, null], "나가기는 없다");
  assert.deepEqual(near.roster.map((row) => [row.name, row.side, row.me]), [["동규", "it", false], ["하루", "alert", false], ["민지", "out", false]]);
  assert.equal(banner(hunt({ phase: "counting", until: NOW + 6200 }), "w", { ...how, where: "near" }).time, "7", "세는 숫자도 본다");
  const far = banner(racing, "w", { ...how, where: "far" });
  assert.deepEqual([far.size, far.title, far.time, far.roster, far.leave], ["chip", "공원에서 깡통차기 중 · 3명", null, [], false]);
  const gathering = { kind: "kankeri", phase: "gathering", players: ["a", "b"], by: "a", until: NOW + 11_500 };
  assert.equal(banner(gathering, "w", { ...how, where: "far" }).title, "공원에서 깡통차기 모으는 중 · 2명");
  const by = banner(gathering, "w", { ...how, where: "near" });
  assert.deepEqual([by.size, by.title, by.detail, by.step, by.leave, by.roster.length], ["watch", "깡통차기 · 2명", "원에서 끼면 같이 해요", null, false, 2], "공원에 선 손님은 모으는 것을 본다");
  const over = { ...hunt({ caught: ["a", "b"] }), phase: "over", result: { winner: "it", why: "caught" }, until: NOW + 8000 };
  const ended = (where) => banner(over, "w", { ...how, where });
  assert.deepEqual([ended("near").size, ended("near").title, ended("near").result, ended("near").roster.length], ["full", "술래 동규 님의 승리!", "it", 3], "공원에서 구경하는 손님은 낀 손님과 같은 결과를 본다");
  assert.deepEqual([ended("far").size, ended("far").title, ended("far").roster, ended("far").result], ["chip", "공원의 깡통차기 · 술래 동규 님의 승리!", [], undefined], "방의 다른 곳에서는 한 줄로 읽는다");
  // The help box: a player reads the band alone, and a guest who stands at the can of a running game reads why it has no key.
  const at = (id, game, dx, dz) => ({ ...view(id, game), me: guest(id, dx, dz) });
  assert.equal(helpOffers(view("a", racing)).text, null, "낀 손님의 할 일은 띠에만 있다");
  assert.equal(helpOffers(at("a", racing, 0.5, 0.5)).text, null);
  assert.deepEqual(helpOffers(at("w", racing, 0.9, 0.6)).text, { status: "깡통차기가 벌어지는 중이에요", detail: "끝나면 다시 열 수 있어요" });
  assert.equal(helpOffers(view("w", racing)).text, null, "멀리 선 손님의 상자는 그대로다");
  assert.equal(helpOffers(at("w", gathering, 0.9, 0.6)).text, null, "모으는 동안에는 깡통 위의 끼기가 말한다");
  for (const phase of ["gathering", "chant"])
    assert.deepEqual(helpOffers(at("w", { kind: "daruma", phase, players: ["a", "b"], it: "a", caught: [] }, 0.9, 0.6)).text, { status: "지금은 깡통차기를 열 수 없어요", detail: "공원의 놀이가 끝나면 열 수 있어요" }, "방에는 놀이가 한 번에 하나다");
  assert.equal(helpOffers(at("w", { ...racing, phase: "over", result: { winner: "it", why: "caught" } }, 0.9, 0.6)).text, null, "결과가 떠 있는 동안에는 띠가 말한다");
});

test("일어난 일의 문장: 같은 일이 한 손님, 당한 손님, 지켜본 손님에게 각자의 말로 읽힌다", () => {
  const says = (event, myId, how) => newsOf({ kind: "game", game: "kankeri", t: NOW, ...event }, { myId, names, game: hunt(), ...how })?.line ?? null;
  const gather = { what: "gather", id: "a", until: NOW + 20_000 };
  assert.equal(says(gather, "a"), "깡통차기를 열었어요. 친구가 모이면 시작을 누르세요.");
  assert.equal(says(gather, "w"), "하루 님이 공원에서 깡통차기를 열었어요. 운동장 원에서 E를 누르면 껴요.");
  assert.equal(says(gather, "w", { touch: true }), "하루 님이 공원에서 깡통차기를 열었어요. 운동장 원의 깡통을 누르면 껴요.");
  const start = { what: "start", id: "it", it: "it", players: ["it", "a", "b"] };
  assert.deepEqual(["it", "a", "w"].map((id) => says(start, id)), ["술래가 됐어요! 눈을 감고 열을 세요.", "동규 님이 술래예요. 숨으세요!", "깡통차기가 시작됐어요. 술래는 동규 님."]);
  const found = { what: "found", id: "it", to: "a" };
  assert.deepEqual(["it", "a", "b"].map((id) => says(found, id)), ["하루 님 찾았다! 먼저 깡통으로 달려가 밟으세요.", "들켰어요! 술래보다 먼저 깡통을 차면 살아요.", "술래가 하루 님을 찾았어요."]);
  const watched = newsOf({ kind: "game", game: "kankeri", ...found }, { myId: "w", names, game: hunt(), where: "near" });
  assert.deepEqual([watched.line, watched.toast, watched.shout, watched.moment], [null, false, { id: "it", text: "하루 찾았다!" }, null], "구경하는 손님은 술래가 외치는 것만 본다");
  assert.equal(says({ what: "join", id: "b", count: 3 }, "w"), null, "누가 꼈는지는 낀 손님끼리만 읽는다");
  const caught = { what: "caught", id: "it", caught: ["a"] };
  assert.deepEqual(["it", "a", "b"].map((id) => says(caught, id)), ["하루 님을 잡았어요.", "잡혔어요. 친구가 깡통을 차 주면 풀려나요.", "하루 님이 잡혔어요."]);
  const kicked = { what: "kicked", id: "b", freed: ["a"] };
  assert.deepEqual(["b", "a", "it"].map((id) => says(kicked, id)), ["깡통을 찼어요! 모두 풀려났어요.", "민지 님이 깡통을 차서 풀려났어요. 달아나요!", "민지 님이 깡통을 찼어요! 술래는 원에서 다섯을 다시 세요."]);
  const over = { what: "over", id: "it", it: "it", winner: "it", why: "caught", players: ["it", "a", "b"] };
  assert.deepEqual(["it", "a"].map((id) => says(over, id)), ["모두 잡았어요. 술래의 승리!", "깡통차기 · 모두 잡혔어요. 술래 동규 님의 승리!"]);
  assert.equal(says({ ...over, winner: "hiders", why: "time" }, "w"), "깡통차기 · 끝까지 버텼어요. 숨은 쪽의 승리!");
  const off = { what: "off", id: null, players: ["a"], begun: false, why: "few" };
  assert.deepEqual(["a", "w"].map((id) => says({ ...off, why: "idle" }, id)), ["친구가 모이지 않아 깡통차기를 접었어요.", null]);
  assert.equal(says({ ...off, why: "idle", players: ["a", "b"] }, "b"), "오래 시작하지 않아 깡통차기를 접었어요.");
  const starting = { what: "starting", id: "a", startsAt: NOW + 3000 };
  assert.deepEqual(["a", "b", "w"].map((id) => says(starting, id)), ["곧 시작해요!", "하루 님이 시작을 눌렀어요. 곧 시작해요!", null]);
  assert.deepEqual(["a", "b"].map((id) => newsOf({ kind: "game", game: "kankeri", t: NOW, ...starting }, { myId: id, names, game: hunt() }).toast), [false, true], "누른 손님은 띠에서 읽고, 다른 손님은 누가 눌렀는지 듣는다");
  assert.deepEqual(["b", "it"].map((id) => says({ what: "leave", id, count: 1, stopped: true }, "a")), ["민지 님이 빠져서 시작을 멈췄어요. 한 명 더 끼면 시작할 수 있어요.", "동규 님이 빠져서 시작을 멈췄어요. 한 명 더 끼면 시작할 수 있어요."]);
  const regather = { what: "regather", id: "a", again: false, players: ["it", "a", "b"], out: ["b"] };
  assert.deepEqual(["a", "b", "w"].map((id) => says(regather, id)), ["판을 접고 다시 모아요. 못 낀 친구를 기다려요.", "하루 님이 판을 접고 다시 모아요.", "하루 님이 공원에서 깡통차기를 다시 모아요. 운동장 원에서 E를 누르면 껴요."]);
  assert.deepEqual(["a", "b"].map((id) => says({ ...regather, again: true, out: [] }, id)), ["한 판 더! 같은 친구들과 다시 모아요.", "하루 님이 한 판 더 모아요."]);
  assert.equal(says({ ...off, players: ["a", "b"], begun: true, why: "it" }, "a"), "술래가 떠나서 이번 판은 없던 일로 해요.");
  assert.equal(kankeriNews({ kind: "game", game: "daruma", what: "start" }, { myId: "a", names }), null, "다른 놀이의 일은 말하지 않는다");
  // The page's general reader of room events has nothing to say of a game event, as a page of the build before has not.
  assert.equal(announce({ kind: "game", game: "kankeri", ...start }, { myId: "a", names }), null);
});

test("일어난 일의 카드: 낀 손님이 받는 일마다 화면 한가운데의 큰 말이 있고, 한 손님과 당한 손님과 지켜본 손님이 다르게 읽는다", () => {
  const told = (event, myId, how) => newsOf({ kind: "game", game: "kankeri", t: NOW, ...event }, { myId, names, game: hunt(), where: myId === "w" ? "near" : "play", ...how });
  const card = (event, myId, how) => {
    const moment = told(event, myId, how)?.moment ?? null;
    return moment && [moment.tone, moment.title, moment.sub];
  };
  const start = { what: "start", id: "it", it: "it", players: ["it", "a", "b"] };
  assert.deepEqual(["it", "a", "w"].map((id) => card(start, id)), [["start", "내가 술래!", "눈을 감고 열을 세요"], ["start", "술래는 동규!", "숨으세요!"], ["start", "깡통차기 시작!", "술래는 동규"]]);
  assert.equal(card(start, "w", { where: "far" }), null, "공원 밖의 손님에게는 카드가 없다");
  assert.equal(told(start, "w", { where: "far" }).toast, true, "카드가 없는 손님은 알림으로 읽는다");
  const go = { what: "hunt", id: "it", again: false };
  assert.deepEqual([card(go, "it"), card({ ...go, again: true }, "it"), card(go, "a")], [["go", "찾으러 간다!", "숨은 친구를 찾아요"], ["go", "다시 간다!", "숨은 친구를 찾아요"], ["go", "술래가 온다!", "들키지 않게 숨어요"]]);
  const found = { what: "found", id: "it", to: "a" };
  assert.deepEqual(["it", "a", "b"].map((id) => card(found, id)), [["alarm", "하루 찾았다!", "깡통으로 달려가 밟아요"], ["alarm", "들켰다! 깡통으로!", "술래보다 먼저 차면 살아요"], ["alarm", "하루 들켰다!", "지금 깡통을 차면 살릴 수 있어요"]]);
  const caught = { what: "caught", id: "it", caught: ["a"] };
  assert.deepEqual(["it", "a", "b"].map((id) => card(caught, id)), [["got", "잡았다!", "하루 · 깡통 밟았다"], ["caught", "잡혔다!", "친구가 깡통을 차 주면 풀려나요"], ["caught", "하루 잡혔다!", "깡통을 차면 풀려나요"]]);
  const kicked = { what: "kicked", id: "b", freed: ["a"] };
  assert.deepEqual(["b", "a", "it"].map((id) => card(kicked, id)), [["freed", "깡!", "모두 풀려났어요"], ["freed", "풀려났다!", "민지 님이 깡통을 찼어요 · 달아나요!"], ["alarm", "깡통이 차였다!", "원에서 다섯을 다시 세요"]]);
  assert.deepEqual([card({ ...kicked, freed: [] }, "b"), card({ ...kicked, freed: [] }, "a")], [["freed", "깡!", "술래가 다시 세요"], ["freed", "깡!", "민지 님이 깡통을 찼어요"]]);
  const over = { what: "over", id: "it", it: "it", winner: "it", why: "caught", players: ["it", "a", "b"] };
  const held = { ...over, winner: "hiders", why: "time" };
  assert.deepEqual([card(over, "it"), card(over, "a"), card(over, "w")], [["win", "술래의 승리!", "모두 잡혔어요 · 이겼어요"], ["lose", "술래의 승리!", "모두 잡혔어요 · 졌어요"], ["win", "술래의 승리!", "깡통차기 · 모두 잡혔어요"]]);
  assert.deepEqual([card(held, "it"), card(held, "a"), card(held, "w")], [["lose", "숨은 쪽의 승리!", "끝까지 버텼어요 · 졌어요"], ["win", "숨은 쪽의 승리!", "끝까지 버텼어요 · 이겼어요"], ["win", "숨은 쪽의 승리!", "깡통차기 · 끝까지 버텼어요"]]);
  assert.equal(card(over, "w", { where: "far" }), null, "방의 다른 곳에서는 결과도 알림 줄로 읽는다");
  assert.deepEqual(["win", "lose"].map((tone) => [TONES[tone].result, TONES[tone].seconds >= 3, SIDES[TONES[tone].side] !== undefined]), Array(2).fill([true, true, true]), "결과의 카드는 가장 크고 3초쯤 떠 있다");
  assert.equal(TONES.win.side, "win", "이긴 카드는 금색이다");
  // Every event of a game that runs gives every player a card in a known tone with that tone's sound, and its sentence is read out and not shown as well.
  for (const event of [start, go, { ...go, again: true }, found, caught, kicked, { ...kicked, freed: [] }, over, held])
    for (const id of ["it", "a", "b"]) {
      const news = told(event, id);
      assert.deepEqual([news.moment.sound, news.toast, typeof news.line], [TONES[news.moment.tone].sound, false, "string"], `${event.what} ${id}`);
    }
  // Between the start and the result a guest who stands by has no card, and the gathering has none for anybody: it is still a toast.
  for (const event of [go, found, caught, kicked]) assert.equal(card(event, "w"), null, event.what);
  const join = told({ what: "join", id: "a", count: 2 }, "a");
  assert.deepEqual([join.moment, join.toast, join.stage], [null, true, []]);
});

test("일어난 일의 무대: 들킨 손님 위의 느낌표, 깡통을 밟는 술래와 우리로 들려 가는 손님, 차인 깡통과 터지는 우리가 모든 화면에서 같다", () => {
  const stage = (event, myId = "w") => newsOf({ kind: "game", game: "kankeri", t: NOW, ...event }, { myId, names, game: hunt() })?.stage ?? [];
  assert.deepEqual(stage({ what: "found", id: "it", to: "a" }), [{ fx: "bang", ids: ["a"] }, { fx: "pulse", ids: ["it", "a"] }]);
  const caught = { what: "caught", id: "it", caught: ["a", "b"] };
  assert.deepEqual(stage(caught), [{ fx: "stomp", id: "it", at: { x: circle.x, z: circle.z }, thing: "kick_can" }, { fx: "whisk", ids: ["a", "b"], side: "out" }], "밟은 술래와 잡힌 손님 모두");
  assert.deepEqual(stage(caught, "a"), stage(caught), "낀 손님의 화면도 구경하는 손님의 화면도 같은 무대를 본다");
  assert.deepEqual(stage({ ...caught, perfect: true }), [{ fx: "slam", id: "it", at: { x: circle.x, z: circle.z }, thing: "kick_can" }, { fx: "whisk", ids: ["a", "b"], side: "out" }], "뛰어올라 내려선 완벽한 밟기는 더 크게 터진다");
  assert.deepEqual(kankeriNews({ kind: "game", game: "kankeri", t: NOW, ...caught, perfect: true }, { myId: "it", names, game: hunt(), where: "play" }).moment.title, "완벽한 밟기!");
  for (const effect of stage({ ...caught, perfect: true })) assert.ok(EFFECTS.includes(effect.fx), effect.fx);
  const freed = stage({ what: "kicked", id: "b", freed: ["a"] });
  assert.deepEqual(freed.map((effect) => effect.fx), ["flash", "burst", "burst", "hop"]);
  assert.deepEqual([freed[0], freed[1].at, freed[3].ids], [{ fx: "flash", mark: "circle", side: "alert" }, { x: circle.x, z: circle.z }, ["a"]], "땅의 원이 번쩍이고, 깡통이 있던 원에서 터지고, 풀려난 손님이 뛴다");
  assert.ok(marksOf(hunt(), NOW).some((mark) => mark.id === freed[0].mark), "번쩍이는 것은 땅에 있는 표시다");
  assert.ok(freed[2].at.x > pen.minX && freed[2].at.x < pen.maxX && freed[2].at.z > pen.minZ && freed[2].at.z < pen.maxZ, "우리 안에서 터진다");
  assert.deepEqual(stage({ what: "kicked", id: "b", freed: [] }).map((effect) => effect.fx), ["flash", "burst"], "잡힌 손님이 없으면 깡통만 터진다");
  for (const what of ["gather", "join", "start", "hunt"]) assert.deepEqual(stage({ what, id: "it", it: "it", players: ["it", "a", "b"] }), [], what);
  for (const effect of [...stage(caught), ...freed]) assert.ok(EFFECTS.includes(effect.fx) && (!effect.side || SIDES[effect.side]), effect.fx);
});

test("끝의 무대: 이긴 쪽이 기뻐 뛰고, 우리에 있던 진 손님은 우리가 터지며 뛰어나온다. 마지막 잡기가 내려앉은 뒤에", () => {
  const stage = (event, myId = "w") => newsOf({ kind: "game", game: "kankeri", t: NOW, ...event }, { myId, names, game: hunt() })?.stage ?? [];
  const over = { what: "over", id: "it", it: "it", winner: "it", why: "caught", players: ["it", "a", "b"], out: ["a", "b"] };
  const won = stage(over);
  assert.deepEqual(won.map((effect) => [effect.fx, effect.ids ?? effect.side]), [["cheer", ["it"]], ["burst", "run"], ["hop", ["a", "b"]]]);
  assert.ok(won.every((effect) => effect.wait >= 0.95), "잡힌 손님이 우리에 내려앉은 뒤에 벌어진다");
  assert.ok(won[1].at.x > pen.minX && won[1].at.x < pen.maxX && won[1].at.z > pen.minZ && won[1].at.z < pen.maxZ, "우리가 터진다");
  const lasted = stage({ ...over, winner: "hiders", why: "time", out: ["b"] });
  assert.deepEqual(lasted.map((effect) => [effect.fx, effect.ids ?? effect.side]), [["cheer", ["a", "b"]], ["burst", "run"], ["hop", []]], "우리에 있던 손님도 이긴 쪽이면 기뻐 뛴다");
  assert.deepEqual(stage({ ...over, winner: "hiders", why: "time", out: [] }).map((effect) => effect.fx), ["cheer"], "우리가 비었으면 터질 것도 없다");
  assert.deepEqual(stage(over, "a"), stage(over), "모든 화면이 같은 무대를 본다");
  for (const effect of won) assert.ok(EFFECTS.includes(effect.fx), effect.fx);
});

test("시작의 3초: 연 손님이 시작을 누른 판에 낀 손님은 화면 한가운데에서 3, 2, 1을 읽고, 띠는 곧 시작한다고 말한다", () => {
  const gathering = (ms, more) => ({ kind: "kankeri", phase: "gathering", players: ["a", "it"], by: "a", until: NOW + 100_000, startsAt: NOW + ms, ...more });
  const read = (game, id, where = "play") => banner(game, id, { now: NOW, names, where });
  const count = (game, id, where) => read(game, id, where).count;
  assert.deepEqual([3900, 3000, 2100, 1000, 300, 0].map((ms) => count(gathering(ms), "a", "play")), [null, "3", "3", "1", "1", null]);
  assert.equal(count(gathering(2500), "it", "play"), "3", "연 손님이 아닌 손님도 센다");
  assert.equal(count(gathering(2500), "w", "near"), null, "구경하는 손님에게는 세지 않는다");
  assert.equal(count(gathering(2500, { startsAt: undefined, until: NOW + 2500 }), "a", "play"), null, "시작을 누르지 않은 판은 접힐 때가 다가와도 세지 않는다");
  for (const id of ["a", "it"]) assert.deepEqual([read(gathering(2500), id).detail, read(gathering(2500), id).step, read(gathering(2500), id).host, read(gathering(2500), id).leave], ["곧 시작해요", null, null, true], "세는 동안에는 시작 키가 없고 나가기는 있다");
  assert.equal(read(gathering(2500), "w", "near").detail, "곧 시작해요 · 지금 원에서 끼면 같이 해요");
  assert.equal(count(hunt({ phase: "counting", until: NOW + 2500 }), "a", "play"), null, "벌어진 판의 숫자는 띠에 있다");
});

test("분석: 낀 손님에게 한 판의 시작과 끝이 하나씩, 구경한 손님에게는 없다", () => {
  const start = { kind: "game", game: "kankeri", what: "start", id: "it", it: "it", players: ["it", "a", "b"] };
  const over = { kind: "game", game: "kankeri", what: "over", id: "it", it: "it", winner: "it", why: "caught", players: ["it", "a", "b"] };
  assert.deepEqual(eventsFor(start, "it", {}), [["game_started", { game: "kankeri", players: 3, role: "it" }]]);
  assert.deepEqual(eventsFor(start, "a", {}), [["game_started", { game: "kankeri", players: 3, role: "hider" }]]);
  assert.deepEqual(eventsFor(start, "w", {}), []);
  assert.deepEqual(eventsFor(over, "it", {}), [["game_ended", { game: "kankeri", players: 3, role: "it", result: "it", why: "caught", won: true }]]);
  assert.deepEqual(eventsFor(over, "a", {}), [["game_ended", { game: "kankeri", players: 3, role: "hider", result: "it", why: "caught", won: false }]]);
  assert.deepEqual(eventsFor({ ...over, winner: "hiders", why: "time" }, "b", {})[0][1].won, true);
  const off = { kind: "game", game: "kankeri", what: "off", id: null, why: "it", players: ["a", "b"], begun: true };
  assert.deepEqual(eventsFor(off, "a", {}), [["game_ended", { game: "kankeri", players: 2, result: "off", why: "it" }]]);
  assert.deepEqual(eventsFor({ ...off, begun: false, why: "few" }, "a", {}), [], "모으다 접힌 것은 시작한 판이 아니다");
  const back = { kind: "game", game: "kankeri", what: "regather", id: "a", again: false, players: ["it", "a", "b"], out: [] };
  assert.deepEqual(eventsFor(back, "b", {}), [["game_ended", { game: "kankeri", players: 3, result: "off", why: "regather" }]], "다시 모으려고 접은 판도 끝난 판이다");
  assert.deepEqual(eventsFor({ ...back, again: true }, "b", {}), [], "결과가 뜬 판은 이미 끝났다");
  for (const what of ["gather", "join", "found", "caught", "kicked", "hunt", "leave", "starting"])
    assert.deepEqual(eventsFor({ kind: "game", game: "kankeri", what, id: "a", to: "b" }, "a", {}), [], what);
});

test("모으는 띠: 연 손님은 시작을 누르라는 말과 시작 키를, 낀 손님은 누가 시작하는지를, 지나가는 손님은 끼는 법을 읽고, 시작까지 세는 숫자는 없다", () => {
  const how = { now: NOW, names, where: "play" };
  const gathering = (players, more) => ({ kind: "kankeri", phase: "gathering", players, by: "a", until: NOW + 100_000, ...more });
  const read = (band) => [band.size, band.detail, band.step, band.hint, band.time, band.count, band.host?.label ?? null];
  assert.deepEqual(read(banner(gathering(["a"]), "a", how)), ["full", "친구를 모으는 중", "한 명 더 끼면 시작할 수 있어요", null, null, null, null], "혼자 연 손님");
  assert.deepEqual(read(banner(gathering(["a", "b"]), "a", how)), ["full", "친구를 모으는 중", "친구가 모이면 시작을 누르세요", null, null, null, "시작"], "둘이 모인 연 손님");
  assert.deepEqual(banner(gathering(["a", "b"]), "a", how).host, { action: "start", label: "시작", ask: false });
  assert.deepEqual(read(banner(gathering(["a", "b"]), "b", how)), ["full", "친구를 모으는 중", "하루 님이 시작하면 벌어져요", null, null, null, null], "낀 손님");
  assert.deepEqual(read(banner(gathering(["a", "b"]), "w", { ...how, where: "near" })), ["watch", "원에서 끼면 같이 해요", null, null, null, null, null], "지나가는 손님");
  assert.deepEqual(read(banner(gathering(["b", "it"], { by: "b" }), "it", how)).slice(2, 3), ["민지 님이 시작하면 벌어져요"], "연 손님이 바뀌면 그 이름으로");
  // Only the last ten seconds before a gathering nobody starts is called off are counted, as a small line.
  const folds = (ms, id, where = "play") => banner(gathering(["a", "b"], { until: NOW + ms }), id, { ...how, where });
  assert.deepEqual([10_500, 10_000, 3200, 0].map((ms) => folds(ms, "a").hint), [null, "아무도 없으면 접혀요 · 10초", "아무도 없으면 접혀요 · 4초", "아무도 없으면 접혀요 · 0초"]);
  assert.deepEqual([folds(3200, "b").hint, folds(3200, "w", "near").hint, folds(3200, "a").time, folds(3200, "a").count, folds(3200, "a").tick], ["아무도 없으면 접혀요 · 4초", "아무도 없으면 접혀요 · 4초", null, null, null]);
  assert.equal(banner(gathering(["a", "b"], { until: NOW + 3200, startsAt: NOW + 2500 }), "a", how).hint, null, "시작을 세는 판은 접히지 않는다");
  assert.equal(folds(3200, "w", "far").title, "공원에서 깡통차기 모으는 중 · 2명", "방의 다른 곳의 한 줄에도 세는 숫자는 없다");
});

test("연 손님의 키와 표시: 도는 판의 띠에는 다시 모으기가 나가기 곁에 있고 한 번 더 묻으며, 결과의 띠에는 한 판 더가 있고, 명단은 누가 연 손님인지 보여 준다", () => {
  const how = { now: NOW, names, where: "play" };
  const key = (game, id, more) => banner(game, id, { ...how, ...more }).host;
  const again = { action: "regather", label: "다시 모으기", ask: true };
  for (const game of [hunt(), hunt({ phase: "counting", until: NOW + 6200 }), hunt({ phase: "racing", found: ["b"] }), hunt({ phase: "recount", until: NOW + 2000 })]) {
    assert.deepEqual(["a", "it", "b"].map((id) => key(game, id)), [again, null, null], game.phase);
    assert.equal(key(game, "w", { where: "near" }), null, "구경하는 손님");
  }
  const blind = banner(hunt({ phase: "counting", until: NOW + 6200, by: "it" }), "it", how);
  assert.deepEqual([Boolean(blind.dark), blind.host, blind.leave], [true, again, "ask"], "눈을 감고 세는 술래가 연 손님이어도 키는 있다");
  assert.deepEqual(banner(hunt(), "b", how).roster.map((row) => [row.name, row.host]), [["동규", false], ["하루", true], ["민지", false]], "명단의 연 손님");
  assert.deepEqual(banner(hunt({ by: "b" }), "a", how).roster.filter((row) => row.host).map((row) => row.name), ["민지"], "이어받은 손님에게 옮겨 간다");
  assert.deepEqual(banner({ kind: "kankeri", phase: "gathering", players: ["a", "b"], by: "a", until: NOW + 90_000 }, "w", { ...how, where: "near" }).roster.map((row) => row.host), [true, false], "지나가는 손님도 본다");
  const over = { ...hunt({ caught: ["a", "b"] }), phase: "over", result: { winner: "it", why: "caught" }, until: NOW + 8000 };
  assert.deepEqual([key(over, "a"), key(over, "it"), key(over, "w", { where: "near" })], [{ action: "regather", label: "한 판 더", ask: false }, null, null]);
  assert.deepEqual([banner(over, "a", how).hint, banner(over, "it", how).hint, banner(over, "w", { ...how, where: "near" }).hint], [null, "하루 님이 한 판 더 모을 수 있어요", "하루 님이 한 판 더 모을 수 있어요"], "다른 손님은 누가 누를 수 있는지 읽는다");
  assert.deepEqual([banner(over, "it", { ...how, where: "far" }).hint, banner(over, "it", { ...how, where: "far" }).host], [null, null], "방의 다른 곳의 한 줄에는 없다");
  assert.equal(banner(hunt(), "a", { ...how, fenced: true }).host.label, "다시 모으기", "문턱에서 멈춘 띠에도 그대로다");
});

test("다시 모으기의 카드와 무대: 낀 손님은 다시 모은다는 큰 말을 읽고, 우리에 있던 손님은 우리가 터지며 뛰어나온다", () => {
  const told = (event, myId, where = "play") => newsOf({ kind: "game", game: "kankeri", t: NOW, ...event }, { myId, names, game: hunt(), where });
  const card = (event, myId, where) => {
    const { moment } = told(event, myId, where);
    return moment ? [moment.tone, moment.title, moment.sub] : null;
  };
  const back = { what: "regather", id: "a", again: false, players: ["it", "a", "b"], out: ["b"] };
  assert.deepEqual(["a", "it", "b"].map((id) => card(back, id)), [["again", "다시 모아요", "판을 접었어요 · 못 낀 친구를 기다려요"], ["again", "다시 모아요", "하루 님이 판을 접었어요 · 못 낀 친구를 기다려요"], ["again", "다시 모아요", "하루 님이 판을 접었어요 · 못 낀 친구를 기다려요"]]);
  assert.deepEqual(["a", "it"].map((id) => card({ ...back, again: true, out: [] }, id)), [["again", "한 판 더!", "같은 친구들과 다시 모아요"], ["again", "한 판 더!", "하루 님이 다시 모아요"]]);
  const watched = told(back, "w", "near");
  assert.deepEqual([watched.moment, watched.toast, watched.line], [null, true, "하루 님이 공원에서 깡통차기를 다시 모아요. 운동장 원에서 E를 누르면 껴요."], "구경하는 손님은 카드 없이 한 줄과 모으는 띠로 읽는다");
  assert.deepEqual([told(back, "b").toast, told(back, "b").moment.sound], [false, TONES.again.sound]);
  assert.deepEqual(told(back, "w").stage.map((effect) => [effect.fx, effect.ids ?? effect.side]), [["burst", "run"], ["hop", ["b"]]]);
  assert.deepEqual(told({ ...back, out: [] }, "w").stage, [], "우리에 아무도 없었으면 터질 것이 없다");
  for (const effect of told(back, "w").stage) assert.ok(EFFECTS.includes(effect.fx), effect.fx);
});
