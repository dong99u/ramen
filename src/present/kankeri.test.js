import assert from "node:assert/strict";
import test from "node:test";
import { KANKERI } from "../../shared/kankeri.js";
import { sendable } from "../../shared/protocol.js";
import { plays } from "../../shared/play.js";
import { eventsFor } from "../analytics.js";
import { interactables } from "../play/focus.js";
import { helpOffers, offers, places } from "../play/index.js";
import { banner, gameBadge, heldBy, hidesFrom, inPen, markOf, newsOf, nextStep } from "../play/kankeri.js";
import { whereOf } from "../play/playground.js";
import { SIDES } from "../play/session.js";
import { playRefusal } from "../play/words.js";
import { announce } from "./tables.js";

const { circle, pen } = KANKERI;
const NOW = 1_000_000;
const names = new Map([["it", "동규"], ["a", "하루"], ["b", "민지"], ["w", "유나"]]);
const guest = (id, dx, dz) => ({ id, name: names.get(id), x: circle.x + dx, z: circle.z + dz, stool: null, visit: { phase: "street" } });
const crowd = [guest("it", 0, -0.55), guest("a", 3, 1), guest("b", -3, 2), guest("w", 5, 5)];
const hunt = (more) => ({ kind: "kankeri", phase: "hunting", players: ["it", "a", "b"], by: "a", it: "it", endsAt: NOW + 95_000, found: [], caught: [], ...more });
/** The play view of guest `id` (game.js `playView`) with `game` on. `sees` is the page's sight line. */
const view = (id, game, { sees = () => true, kinds = sendable(plays) } = {}) => ({
  now: NOW,
  me: crowd.find((one) => one.id === id),
  cart: { guests: crowd, waiting: [], held: [], ...(game ? { game } : null) },
  cooling: {},
  kinds,
  sees,
});
const spot = (id, game, how) => places(view(id, game, how)).find((place) => place.kind.startsWith("kankeri")) ?? null;
const ring = (id, target, game, how) => offers("guest", view(id, game, how), crowd.find((one) => one.id === target)).map((offer) => [offer.kind, offer.off?.reason ?? null]);

test("깡통 위의 키: 놀이가 없으면 깡통차기, 모으는 동안에는 끼기, 연 손님에게는 지금 시작이고, 한 판이 벌어지면 사라진다", () => {
  assert.deepEqual([spot("a").kind, spot("a").label, spot("a").off], ["kankeri", "깡통차기", { reason: "far" }], "한두 걸음 떨어져 있으면 E가 걸어가서 한다");
  assert.ok(Math.abs(Math.hypot(spot("a").stand.x - circle.x, spot("a").stand.z - circle.z) - 1) < 1e-9, "깡통에서 1 m, 제가 선 쪽에 선다");
  assert.equal(spot("it").off, null, "원 안에 선 손님은 바로 누른다");
  const gathering = { kind: "kankeri", phase: "gathering", players: ["a"], by: "a", until: NOW + 12_000 };
  assert.deepEqual([spot("it", gathering).label, spot("it", gathering).status], ["끼기", "깡통차기를 모으는 중이에요 · 1명"]);
  assert.equal(spot("a", gathering), null, "혼자 연 손님에게는 누를 것이 없다");
  const two = { ...gathering, players: ["a", "it"] };
  assert.equal(spot("a", two).label, "지금 시작");
  assert.equal(spot("it", two), null, "이미 낀 손님에게도 없다");
  assert.equal(spot("w", hunt()), null, "벌어진 판에는 끼는 키가 없다");
  const old = view("it", null, { kinds: ["clap", "highfive"] });
  assert.deepEqual(spot("it", null, { kinds: ["clap", "highfive"] }).off, { reason: "noPlay" });
  assert.deepEqual(interactables({ view: old }).filter((item) => item.id.startsWith("place:kankeri")), [], "깡통차기를 모르는 지난 서버에서는 키가 뜨지 않는다");
  assert.deepEqual([spot("it", hunt({ phase: "racing", found: ["a"] })).kind, spot("it", hunt({ phase: "racing", found: ["a"] })).label], ["kankeri_step", "깡통 밟기"]);
  assert.equal(spot("it", hunt()), null, "부른 손님이 없으면 밟을 것도 없다");
  assert.equal(spot("a", hunt({ phase: "racing", found: ["a"] })), null, "밟는 것은 술래뿐이다");
});

test("찾았다: 술래에게만, 8 m 안에서 가린 것 없이 보이는 숨은 손님 위에만 뜨고, 놀이 중에는 하이파이브가 그 곁에 없다", () => {
  assert.deepEqual(ring("it", "a", hunt()), [["kankeri_find", null]]);
  assert.deepEqual(ring("it", "a", hunt(), { sees: () => false }), [], "가려진 손님 위에는 아무것도 없다");
  assert.deepEqual(ring("it", "a", hunt({ caught: ["a"] })), [], "잡힌 손님");
  assert.deepEqual(ring("it", "a", hunt({ phase: "racing", found: ["a"] })), [], "이미 부른 손님");
  assert.deepEqual(ring("it", "w", hunt()), [], "놀이 밖의 손님");
  assert.deepEqual(ring("a", "b", hunt()), [], "숨은 손님끼리는 아무것도 청하지 않는다");
  assert.deepEqual(ring("w", "a", hunt()).find(([kind]) => kind === "highfive"), ["highfive", "playing"], "구경하는 손님이 놀이 중인 손님에게 청하면 까닭을 듣는다");
  assert.equal(playRefusal({ reason: "playing", of: "them", play: "highfive" }), "그 손님은 놀이 중이에요. 끝나면 청해 주세요.");
  assert.equal(ring("w", "a", null).find(([kind]) => kind === "kankeri_find"), undefined, "놀이가 없으면 찾을 것도 없다");
  const far = { ...crowd[1], x: circle.x + 9 };
  assert.deepEqual(offers("guest", view("it", hunt()), far), [], "8 m 밖");
  // The prompt over a hider reaches as far as the game does, not as far as a 하이파이브.
  const items = interactables({ view: view("it", hunt()), guests: [{ guest: crowd[1], at: [crowd[1].x, 1.1, crowd[1].z] }] });
  assert.deepEqual([items.at(-1).id, items.at(-1).reach, items.at(-1).verbs[0].label], ["guest:a", KANKERI.sight, "찾았다!"]);
});

test("이름표와 발: 술래, 들킴, 잡힘이 이름표에 붙고, 세는 술래와 잡힌 손님은 제자리에 묶인다", () => {
  const racing = hunt({ phase: "racing", found: ["a"], caught: ["b"] });
  assert.deepEqual(["it", "a", "b", "w"].map((id) => gameBadge(racing, id)), ["술래", "들킴", "잡힘", null]);
  assert.equal(gameBadge(hunt(), "a"), "숨는 중", "숨은 손님도 표시를 단다");
  assert.deepEqual(["it", "a"].map((id) => gameBadge({ kind: "kankeri", phase: "gathering", players: ["a"], by: "a" }, id)), [null, "참가"]);
  assert.equal(gameBadge({ ...racing, phase: "over", result: { winner: "it", why: "caught" } }, "it"), null, "끝나면 표시도 없다");
  assert.equal(gameBadge(null, "a"), null);
  assert.deepEqual(["it", "a", "b", "w"].map((id) => heldBy(racing, id)), [null, null, "pen", null]);
  assert.equal(heldBy(hunt({ phase: "counting", until: NOW + 4000 }), "it"), "post");
  assert.equal(heldBy(hunt({ phase: "recount", until: NOW + 4000 }), "it"), "post");
  assert.equal(heldBy({ ...racing, phase: "over" }, "b"), null);
  const kept = inPen({ x: circle.x + 6, z: circle.z });
  assert.ok(kept.x < pen.maxX && kept.z > pen.minZ, "우리 밖의 자리는 우리 안으로 온다");
  assert.deepEqual(["a", "b", "it", "w"].map((id) => hidesFrom(racing, "it", id)), [true, false, false, false], "술래는 잡히지 않은 손님의 이름표를 보이는 동안에만 읽는다");
  assert.equal(hidesFrom(racing, "a", "b"), false);
});

test("놀이하는 손님의 표시: 도는 판의 어느 단계에서나 숨는 손님에게 이름표의 말과 편의 색이 있고, 구경하는 손님에게는 없다", () => {
  for (const phase of ["counting", "hunting", "racing", "recount"])
    assert.deepEqual(markOf(hunt({ phase, until: NOW + 3000 }), "a"), { badge: "숨는 중", side: "run" }, phase);
  const racing = hunt({ phase: "racing", found: ["a"], caught: ["b"] });
  assert.deepEqual(["it", "a", "b", "w"].map((id) => markOf(racing, id)), [{ badge: "술래", side: "it" }, { badge: "들킴", side: "alert" }, { badge: "잡힘", side: "out" }, null]);
  assert.deepEqual(markOf({ kind: "kankeri", phase: "gathering", players: ["a"], by: "a" }, "a"), { badge: "참가", side: "wait" });
  assert.equal(markOf({ ...racing, phase: "over", result: { winner: "it", why: "caught" } }, "it"), null, "끝나면 표시도 없다");
  assert.deepEqual(["it", "run", "alert", "out", "wait"].map((side) => typeof SIDES[side].colour), Array(5).fill("string"), "편마다 이름표와 발밑의 고리가 같이 쓰는 색이 하나 있다");
  assert.equal(new Set(Object.values(SIDES).map((side) => side.colour)).size, 5, "편의 색은 서로 다르다");
});

test("화면 위의 띠: 낀 손님은 제 차례에 할 일과 남은 시간, 낀 손님들의 명단을 한곳에서 읽는다", () => {
  assert.equal(nextStep(hunt(), "it").status, "숨은 친구를 찾아요.");
  assert.equal(nextStep(hunt(), "it").detail, "8 m 안에서 바라보고 E · 찾았다!");
  assert.equal(nextStep(hunt(), "it", { touch: true }).detail, "보이는 친구 위의 찾았다!를 누르세요.");
  assert.equal(nextStep(hunt(), "w"), null);
  assert.equal(nextStep(null, "a"), null);
  const how = { now: NOW, names, where: "play" };
  const read = (band) => [band.size, band.title, band.detail, band.step, band.hint, band.time, band.leave];
  assert.deepEqual(read(banner(hunt({ caught: ["b"] }), "a", how)), ["full", "술래 동규 님", "잡힘 1/2", "들키지 않게 숨어요.", "술래 몰래 깡통을 원 밖으로 차면 잡힌 친구가 풀려나요.", "1:35", "ask"]);
  assert.deepEqual(read(banner(hunt(), "it", how)), ["full", "술래예요", "잡힘 0/2", "숨은 친구를 찾아요.", "8 m 안에서 바라보고 E · 찾았다!", "1:35", "ask"]);
  assert.equal(banner(hunt(), "it", { ...how, touch: true }).hint, "보이는 친구 위의 찾았다!를 누르세요.", "휴대폰에서는 누를 것을 말한다");
  const racing = hunt({ phase: "racing", found: ["a"], caught: ["b"] });
  assert.deepEqual([banner(racing, "b", how).detail, banner(racing, "a", how).step, banner(racing, "it", how).step, banner(racing, "b", how).step], ["하루 님 들킴 · 잡힘 1/2", "들켰어요! 깡통으로 뛰어요.", "깡통으로 뛰어요!", "잡혔어요 · 우리에서 기다려요."]);
  assert.deepEqual(
    banner(racing, "a", how).roster,
    [
      { id: "it", name: "동규", me: false, badge: "술래", side: "it" },
      { id: "a", name: "하루", me: true, badge: "들킴", side: "alert" },
      { id: "b", name: "민지", me: false, badge: "잡힘", side: "out" },
    ],
    "명단은 술래부터, 손님마다 편의 색과 함께",
  );
  const ten = hunt({ players: ["it", ..."abcdefghi"] });
  assert.deepEqual([banner(ten, "a", how).roster.length, banner(ten, "a", how).roster[9].name], [10, "손님"], "열 명이 모두 명단에 있다");
  assert.deepEqual(banner(hunt({ phase: "counting", until: NOW + 6200 }), "it", how).dark, { count: "7", line: "눈을 감고 열을 세요." }, "술래의 눈");
  assert.deepEqual(read(banner(hunt({ phase: "counting", until: NOW + 6200 }), "a", how)), ["full", "술래 동규 님이 세는 중", "잡힘 0/2", "숨으세요!", "술래가 세는 동안 보이지 않는 곳으로.", "7", "ask"]);
  assert.equal(banner(hunt({ phase: "counting", until: NOW + 6200 }), "it", how).leave, "ask", "눈을 감은 술래도 나갈 수 있고, 도는 판에서는 한 번 더 묻는다");
  const recount = hunt({ phase: "recount", until: NOW + 2000 });
  assert.deepEqual([banner(recount, "it", how).dark.line, banner(recount, "a", how).detail, banner(recount, "a", how).step], ["깡통이 차였어요. 다섯을 다시 세요.", "깡통이 차였어요 · 모두 풀려났어요", "다시 숨으세요!"]);
  const gathering = { kind: "kankeri", phase: "gathering", players: ["a", "b"], by: "a", until: NOW + 11_500 };
  assert.deepEqual(read(banner(gathering, "a", how)), ["full", "깡통차기 · 2명", "친구를 모으는 중", "깡통에서 E를 누르면 바로 시작해요.", null, "12", true]);
  assert.equal(banner(gathering, "b", how).step, "원에 온 친구가 끼면 시작해요.");
  assert.deepEqual(banner(gathering, "a", how).roster.map((row) => [row.name, row.side]), [["하루", "wait"], ["민지", "wait"]]);
  const over = { ...hunt({ caught: ["a", "b"] }), phase: "over", result: { winner: "it", why: "caught" }, until: NOW + 8000 };
  assert.deepEqual(["it", "a"].map((id) => banner(over, id, how).title), ["술래의 승리!", "술래 동규 님의 승리!"]);
  assert.deepEqual([banner(over, "a", how).leave, banner(over, "a", how).result, banner(over, "a", how).roster], [false, "it", []], "끝난 판에는 나가기가 없다");
  assert.equal(banner({ ...over, result: { winner: "hiders", why: "time" } }, "a", how).title, "숨은 쪽의 승리!");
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
  assert.equal(banner(gathering, "w", { ...how, where: "far" }).title, "공원에서 깡통차기 모으는 중 · 12초 · 2명");
  const by = banner(gathering, "w", { ...how, where: "near" });
  assert.deepEqual([by.size, by.title, by.detail, by.step, by.leave, by.roster.length], ["watch", "깡통차기 · 2명", "원에서 끼면 같이 해요", null, false, 2], "공원에 선 손님은 모으는 것을 본다");
  const over = { ...hunt({ caught: ["a", "b"] }), phase: "over", result: { winner: "it", why: "caught" }, until: NOW + 8000 };
  assert.deepEqual(["near", "far"].map((where) => [banner(over, "w", { ...how, where }).size, banner(over, "w", { ...how, where }).title]), Array(2).fill(["full", "술래 동규 님의 승리!"]), "결과는 방의 모두가 본다");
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
  assert.equal(says(gather, "a"), "깡통차기를 열었어요. 20초 동안 친구를 기다려요.");
  assert.equal(says(gather, "w"), "하루 님이 공원에서 깡통차기를 열었어요. 운동장 원에서 E를 누르면 껴요.");
  assert.equal(says(gather, "w", { touch: true }), "하루 님이 공원에서 깡통차기를 열었어요. 운동장 원의 깡통을 누르면 껴요.");
  const start = { what: "start", id: "it", it: "it", players: ["it", "a", "b"] };
  assert.deepEqual(["it", "a", "w"].map((id) => says(start, id)), ["술래가 됐어요! 눈을 감고 열을 세요.", "동규 님이 술래예요. 숨으세요!", "깡통차기가 시작됐어요. 술래는 동규 님."]);
  const found = { what: "found", id: "it", to: "a" };
  assert.deepEqual(["it", "a", "b"].map((id) => says(found, id)), ["하루 님 찾았다! 먼저 깡통을 밟으세요.", "들켰어요! 술래보다 먼저 깡통을 차면 살아요.", "술래가 하루 님을 찾았어요."]);
  assert.deepEqual(newsOf({ kind: "game", game: "kankeri", ...found }, { myId: "w", names, game: hunt() }), { line: null, toast: false, shout: { id: "it", text: "하루 찾았다!" } }, "구경하는 손님은 술래가 외치는 것만 본다");
  assert.equal(says({ what: "join", id: "b", count: 3 }, "w"), null, "누가 꼈는지는 낀 손님끼리만 읽는다");
  const caught = { what: "caught", id: "it", caught: ["a"] };
  assert.deepEqual(["it", "a", "b"].map((id) => says(caught, id)), ["하루 님을 잡았어요.", "잡혔어요. 친구가 깡통을 차 주면 풀려나요.", "하루 님이 잡혔어요."]);
  const kicked = { what: "kicked", id: "b", freed: ["a"] };
  assert.deepEqual(["b", "a", "it"].map((id) => says(kicked, id)), ["깡통을 찼어요! 모두 풀려났어요.", "민지 님이 깡통을 차서 풀려났어요. 달아나요!", "민지 님이 깡통을 찼어요! 술래는 원에서 다섯을 다시 세요."]);
  const over = { what: "over", id: "it", it: "it", winner: "it", why: "caught", players: ["it", "a", "b"] };
  assert.deepEqual(["it", "a"].map((id) => says(over, id)), ["모두 잡았어요. 술래의 승리!", "깡통차기 · 모두 잡혔어요. 술래 동규 님의 승리!"]);
  assert.equal(says({ ...over, winner: "hiders", why: "time" }, "w"), "깡통차기 · 끝까지 버텼어요. 숨은 쪽의 승리!");
  const off = { what: "off", id: null, players: ["a"], begun: false, why: "few" };
  assert.deepEqual(["a", "w"].map((id) => says(off, id)), ["친구가 모이지 않아 깡통차기를 접었어요.", null]);
  assert.equal(says({ ...off, players: ["a", "b"], begun: true, why: "it" }, "a"), "술래가 떠나서 이번 판은 없던 일로 해요.");
  assert.equal(newsOf({ kind: "game", game: "daruma", what: "start" }, { myId: "a", names }), null, "모르는 놀이의 일은 말하지 않는다");
  // The page's general reader of room events has nothing to say of a game event, as a page of the build before has not.
  assert.equal(announce({ kind: "game", game: "kankeri", ...start }, { myId: "a", names }), null);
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
  for (const what of ["gather", "join", "found", "caught", "kicked", "hunt", "leave"])
    assert.deepEqual(eventsFor({ kind: "game", game: "kankeri", what, id: "a", to: "b" }, "a", {}), [], what);
});
