import assert from "node:assert/strict";
import test from "node:test";
import { DARUMA } from "../../shared/daruma.js";
import { sendable } from "../../shared/protocol.js";
import { plays } from "../../shared/play.js";
import { eventsFor } from "../analytics.js";
import { interactables } from "../play/focus.js";
import { places } from "../play/index.js";
import { banner, chantOf, gameBadge, heldBy, hidesFrom, inPen, newsOf, placedBy, postOf, turnOf } from "../play/playground.js";
import { nextStep } from "../play/daruma.js";
import { playRefusal } from "../play/words.js";

const { stand, line, box } = DARUMA;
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
const view = (id, game, { kinds = sendable(plays), touch = false } = {}) => ({
  now: NOW,
  me: crowd.find((one) => one.id === id),
  cart: { guests: crowd, waiting: [], held: [], ...(game ? { game } : null) },
  cooling: {},
  kinds,
  touch,
});
const spot = (id, game, how) => places(view(id, game, how)).find((place) => place.kind.startsWith("daruma")) ?? null;
const keys = (id, game) => interactables({ view: view(id, game) }).filter((item) => item.id.startsWith("place:daruma")).map((item) => item.verbs[0].label);

test("기둥의 키: 놀이가 없으면 다루마상, 모으는 동안에는 끼기, 연 손님에게는 지금 시작이고, 다른 놀이가 벌어지면 사라진다", () => {
  assert.deepEqual([spot("a").kind, spot("a").label, spot("a").off], ["daruma", "다루마상", null]);
  assert.deepEqual(spot("w").off, { reason: "far" }, "몇 걸음 떨어져 있으면 E가 걸어가서 한다");
  assert.ok(spot("w").stand.z <= stand.z && Math.hypot(spot("w").stand.x - stand.x, spot("w").stand.z - stand.z) <= 1.2 + 1e-9, "술래 자리의 운동장 쪽으로 걸어간다");
  assert.deepEqual([spot("it", gathering).label, spot("it", gathering).status], ["끼기", "다루마상가 코론다를 모으는 중이에요 · 1명"]);
  assert.equal(spot("a", gathering), null, "혼자 연 손님에게는 누를 것이 없다");
  assert.equal(spot("a", { ...gathering, players: ["a", "it"] }).label, "지금 시작");
  assert.equal(spot("w", ready), null, "벌어진 판에는 끼는 키가 없다");
  assert.equal(spot("a", { kind: "kankeri", phase: "gathering", players: ["w"], by: "w", until: NOW + 5000 }), null, "깡통차기를 모으는 동안에는 기둥에 키가 없다");
  const kankeri = places(view("a", gathering)).filter((place) => place.kind.startsWith("kankeri"));
  assert.deepEqual(kankeri, [], "다루마상을 모으는 동안에는 깡통에 키가 없다");
  assert.deepEqual(interactables({ view: view("a", null, { kinds: ["clap", "highfive"] }) }).filter((item) => item.id.startsWith("place:daruma")), [], "다루마상을 모르는 지난 서버에서는 키가 뜨지 않는다");
});

test("술래의 키와 끊었다: 술래에게는 때가 됐을 때만 돌아보기와 다시 외치기가 화면 아래에 뜨고, 달리는 손님에게는 기둥에 닿았을 때 외치는 동안만 끊었다가 뜬다", () => {
  assert.deepEqual(keys("it", chant()), ["돌아보기"]);
  assert.equal(spot("it", chant()).dock, "low", "발이 묶인 술래의 키는 늘 같은 자리에 있다");
  assert.deepEqual(keys("it", chant({ turnAt: NOW + 200 })), [], "아직 이르면 뜨지 않는다");
  assert.deepEqual(keys("it", chant({ rushAt: NOW - 100, until: NOW + 300 })), [], "이미 재촉한 말");
  assert.deepEqual(keys("it", look()), ["다시 외치기"]);
  assert.deepEqual(keys("it", look({ turnAt: NOW + 200 })), []);
  assert.deepEqual(keys("it", ready), [], "준비하는 동안에는 누를 것이 없다");
  assert.deepEqual(keys("a", chant()), ["끊었다!"]);
  assert.deepEqual(keys("a", look()), [], "술래가 보는 동안에는 뜨지 않는다");
  assert.deepEqual(keys("b", chant()), [], "기둥에서 먼 손님: 키가 손님을 술래의 눈앞으로 걸어가게 하지 않는다");
  assert.deepEqual(keys("a", chant({ caught: ["a"] })), [], "잡힌 손님");
  assert.deepEqual(keys("w", chant()), [], "끼지 않은 손님");
  assert.equal(playRefusal({ reason: "looking", play: "daruma_touch" }), "술래가 보고 있어요! 다시 외칠 때 누르세요.");
  assert.equal(playRefusal({ reason: "otherGame", play: "kankeri" }), "지금은 다른 놀이를 하고 있어요. 끝나면 열 수 있어요.");
  assert.equal(playRefusal({ reason: "far", play: "daruma" }), "운동장 북쪽 가로등 앞으로 가 주세요.");
});

test("이름표와 몸: 술래와 잡힌 손님이 표시되고, 술래의 몸은 외칠 때 기둥을, 그 밖에는 운동장을 보며, 술래는 내내 묶이고 잡힌 손님은 칸에 머문다", () => {
  const caught = look({ caught: ["b"] });
  assert.deepEqual(["it", "a", "b", "w"].map((id) => gameBadge(caught, id)), ["술래", null, "잡힘", null]);
  assert.deepEqual(["it", "a"].map((id) => gameBadge(gathering, id)), [null, "참가"]);
  assert.equal(gameBadge({ ...caught, phase: "over", result: { winner: "it", why: "caught" } }, "it"), null);
  assert.deepEqual([ready, chant(), caught].map((game) => heldBy(game, "it")), ["post", "post", "post"]);
  assert.deepEqual(["a", "b", "w"].map((id) => heldBy(caught, id)), [null, "pen", null]);
  assert.equal(heldBy({ ...caught, phase: "over" }, "it"), null);
  assert.deepEqual([turnOf(ready, "it"), turnOf(chant(), "it"), turnOf(caught, "it")], [{ yaw: Math.PI, watch: true }, { yaw: 0, watch: false }, { yaw: Math.PI, watch: true }]);
  assert.deepEqual([turnOf(chant(), "a"), turnOf(gathering, "a"), turnOf(null, "it"), turnOf({ ...caught, phase: "over" }, "it")], [null, null, null, null], "달리는 손님은 제 몸대로 선다");
  assert.deepEqual(postOf(chant()), { x: stand.x, z: stand.z, yaw: 0 });
  assert.deepEqual(postOf(caught), { x: stand.x, z: stand.z, yaw: Math.PI });
  const kept = inPen(caught, { x: stand.x, z: stand.z - 5 });
  assert.ok(kept.x >= box.minX && kept.x <= box.maxX && kept.z >= box.minZ && kept.z <= box.maxZ);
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
  const mine = banner(game, "it", { now: NOW, names });
  assert.deepEqual(mine, { title: "다루마…", detail: "눈을 감고 외치는 중", time: "1:35", dark: { count: "다루마…", line: "누르면 빨리 끝내고 돌아봐요.", words: true }, leave: "ask" });
  assert.equal(banner(chant({ since: NOW - 300, turnAt: NOW + 900 }), "it", { now: NOW, names }).dark.line, "눈을 감고 외쳐요.");
  assert.deepEqual(banner(game, "a", { now: NOW, names }), { title: "다루마…", detail: "지금 가요! · 잡힘 0/2", time: "1:35", dark: null, leave: "ask" });
  assert.deepEqual(banner(chant({ caught: ["b"] }), "b", { now: NOW, names }).detail, "잡힘 1/2");
  assert.equal(banner(game, "w", { now: NOW, names, near: true }), null, "구경하는 손님에게는 띠가 없다");
});

test("띠: 모으는 동안의 남은 시간, 준비, 돌아봄, 그리고 누가 어떻게 이겼는지", () => {
  assert.deepEqual(banner(gathering, "a", { now: NOW, names }), { title: "다루마상가 코론다 · 1명", detail: "친구를 모으는 중", time: "12", dark: null, leave: true });
  assert.deepEqual(banner(gathering, "w", { now: NOW, names, near: true }).detail, "기둥에서 끼면 같이 해요");
  assert.equal(banner(gathering, "w", { now: NOW, names }), null, "공원 밖의 손님은 모으는 것을 띠로 보지 않는다");
  assert.deepEqual(banner(ready, "a", { now: NOW, names }), { title: "술래 동규 님", detail: "출발선 뒤로 가세요!", time: "5", dark: null, leave: "ask" });
  assert.deepEqual(banner(ready, "it", { now: NOW, names }).title, "술래예요");
  assert.deepEqual(banner(look({ caught: ["b"] }), "a", { now: NOW, names }), { title: "술래 동규 님이 보고 있어요", detail: "멈춰요! · 잡힘 1/2", time: "1:35", dark: null, leave: "ask" });
  assert.deepEqual(banner(look(), "it", { now: NOW, names }), { title: "돌아봤어요", detail: "잡힘 0/2", time: "1:35", dark: null, leave: "ask" });
  const over = (result) => ({ ...round, phase: "over", result, until: NOW + 5000 });
  assert.deepEqual(banner(over({ winner: "runners", why: "touch", by: "a" }), "b", { now: NOW, names }), { title: "달린 쪽의 승리!", detail: "다루마상가 코론다 · 하루 님이 기둥에 닿았어요", time: null, dark: null, leave: false, result: "runners" });
  assert.equal(banner(over({ winner: "runners", why: "touch", by: "a" }), "a", { now: NOW, names }).detail, "다루마상가 코론다 · 기둥에 닿았어요");
  assert.deepEqual([banner(over({ winner: "it", why: "caught" }), "it", { now: NOW, names }).title, banner(over({ winner: "it", why: "caught" }), "w", { now: NOW, names }).title], ["술래의 승리!", "술래 동규 님의 승리!"]);
  assert.equal(banner(over({ winner: "it", why: "time" }), "a", { now: NOW, names }).detail, "다루마상가 코론다 · 시간이 다 됐어요");
});

test("도움말 상자: 낀 손님은 지금 할 한 가지를 읽는다", () => {
  assert.deepEqual(nextStep(ready, "a"), { status: "출발선 뒤로 가세요!", detail: "분필 선 뒤에서 시작해요. 늦으면 선에 세워 줘요." });
  assert.deepEqual(nextStep(chant(), "it", { now: NOW }), { status: "눈을 감고 외치는 중", detail: "E · 돌아보기" });
  assert.equal(nextStep(chant(), "it", { now: NOW, touch: true }).detail, "화면의 돌아보기를 눌러요.");
  assert.equal(nextStep(chant({ turnAt: NOW + 500 }), "it", { now: NOW }).detail, "조금 있으면 돌아볼 수 있어요.");
  assert.equal(nextStep(chant(), "a").status, "지금이에요! 기둥으로 가요.");
  assert.equal(nextStep(look(), "a").status, "멈춰요!");
  assert.equal(nextStep(look({ caught: ["b"] }), "b").status, "잡혔어요 · 기둥 옆에서 기다려요.");
  assert.equal(nextStep(look(), "w"), null);
  assert.equal(nextStep({ ...round, phase: "over", result: { winner: "it", why: "caught" } }, "a"), null);
});

test("일어난 일: 움직인 손님은 낀 모두가 읽고, 선에 세워진 손님은 제 화면에서도 선에 서며, 끝은 방의 모두가 읽는다", () => {
  const says = (event, myId, how) => newsOf({ kind: "game", game: "daruma", t: NOW, ...event }, { myId, names, game: look(), ...how })?.line ?? null;
  assert.equal(says({ what: "gather", id: "a" }, "a"), "다루마상가 코론다를 열었어요. 20초 동안 친구를 기다려요.");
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
  assert.deepEqual(newsOf({ kind: "game", game: "daruma", ...moved }, { myId: "b", names, game: look() }), { line: "하루 님이 움직였어요!", toast: true, shout: { id: "it", text: "하루 움직였다!" } });
  assert.deepEqual([says(moved, "a"), says({ ...moved, how: "jump" }, "a"), says(moved, "it")], ["움직였어요! 기둥 옆에서 기다려요.", "뛰었어요! 기둥 옆에서 기다려요.", "하루 님이 움직였어요!"]);
  assert.deepEqual(newsOf({ kind: "game", game: "daruma", ...moved }, { myId: "w", names, game: look() }), { line: null, toast: false, shout: { id: "it", text: "하루 움직였다!" } }, "구경하는 손님은 술래가 외치는 것만 본다");
  const cut = { what: "over", id: "it", it: "it", winner: "runners", why: "touch", by: "a", players: ["it", "a", "b"] };
  assert.deepEqual(newsOf({ kind: "game", game: "daruma", ...cut }, { myId: "a", names }), { line: "끊었다! 달린 쪽의 승리!", toast: true, shout: { id: "a", text: "끊었다!" } });
  assert.equal(says(cut, "w"), "다루마상가 코론다 · 하루 님이 끊었어요. 달린 쪽의 승리!");
  assert.deepEqual([says({ ...cut, winner: "it", why: "caught", by: undefined }, "it"), says({ ...cut, winner: "it", why: "time", by: undefined }, "a")], ["모두 잡았어요. 술래의 승리!", "다루마상가 코론다 · 시간이 다 됐어요. 술래 동규 님의 승리!"]);
  assert.equal(says({ what: "off", id: null, why: "it", players: ["a", "b"], begun: true }, "a"), "술래가 떠나서 이번 판은 없던 일로 해요.");
  assert.equal(says({ what: "rush", id: "it" }, "a"), null);
  assert.equal(says({ what: "look", id: "it" }, "a"), null);
});

test("분석: 한 판의 시작과 끝을 낀 손님이 달린 쪽인지 술래인지와 함께 센다", () => {
  const start = { kind: "game", game: "daruma", what: "start", id: "it", it: "it", players: ["it", "a", "b"] };
  const over = { kind: "game", game: "daruma", what: "over", id: "it", it: "it", winner: "runners", why: "touch", by: "a", players: ["it", "a", "b"] };
  assert.deepEqual(eventsFor(start, "a", {}), [["game_started", { game: "daruma", players: 3, role: "runner" }]]);
  assert.deepEqual(eventsFor(over, "b", {}), [["game_ended", { game: "daruma", players: 3, role: "runner", result: "runners", why: "touch", won: true }]]);
  assert.deepEqual(eventsFor(over, "it", {}), [["game_ended", { game: "daruma", players: 3, role: "it", result: "runners", why: "touch", won: false }]]);
  assert.deepEqual(eventsFor(over, "w", {}), []);
});
