import assert from "node:assert/strict";
import test from "node:test";
import { BEIGOMA } from "../../shared/beigoma.js";
import { sendable } from "../../shared/protocol.js";
import { plays } from "../../shared/play.js";
import { places } from "../play/index.js";
import { banner, heldBy, inPen, markOf, marksOf, newsOf } from "../play/playground.js";
import { playRefusal } from "../play/words.js";

const { dohyo, stand, ground } = BEIGOMA;
const NOW = 1_000_000;
const names = new Map([["a", "동규"], ["b", "하루"], ["w", "민지"]]);
const clear = { x: stand.x, z: stand.z - 0.95 };
const guest = (id, x, z, yaw = 0) => ({ id, name: names.get(id), x, z, yaw, stool: null, visit: { phase: "street" } });
const crowd = [guest("a", clear.x, clear.z, 0.4), guest("b", clear.x - 0.3, clear.z + 0.2), guest("w", dohyo.x + 6, dohyo.z)];
const gathering = { kind: "beigoma", phase: "gathering", players: ["a"], by: "a", until: NOW + 12_000 };
const throwing = { kind: "beigoma", phase: "throwing", players: ["a", "b"], by: "a", until: NOW + 8000, tops: { a: null, b: null } };
const view = (id, game, { at = null, rules = null, kinds = sendable(plays) } = {}) => ({
  now: NOW,
  me: { ...crowd.find((one) => one.id === id), ...at },
  cart: { guests: crowd, waiting: [], held: [], ...(game ? { game } : null) },
  cooling: {},
  rules,
  kinds,
});
const spot = (id, game, how) => places(view(id, game, how)).find((place) => place.kind === "beigoma") ?? null;
const toss = (id, game, how) => places(view(id, game, how)).find((place) => place.kind === "beigoma_throw") ?? null;
const how = { now: NOW, names, where: "play" };

test("도효의 키: 놀이가 없으면 베이고마, 모으는 동안에는 끼기이고, 서쪽 가로등 남쪽에서 연다", () => {
  assert.equal(spot("a").label, "베이고마");
  assert.ok(Math.hypot(spot("a").stand.x - stand.x, spot("a").stand.z - stand.z) < BEIGOMA.joinReach, "방이 받아 주는 거리 안에서 연다");
  assert.ok(spot("a").stand.z < stand.z - 0.4, "가로등 바로 앞이 아니라 그 남쪽에 선다");
  assert.equal(spot("w").off?.reason, "far");
  assert.deepEqual([spot("b", gathering).label, spot("a", { ...gathering, players: ["a", "b"] }).label], ["끼기", "시작"]);
  assert.equal(spot("a", throwing), null, "던지는 동안에는 여는 키가 없다");
  assert.equal(playRefusal({ reason: "far", play: "beigoma" }), "운동장 서쪽 도효 앞으로 가 주세요.");
});

test("던지기: 가장자리에 서 있으면 키가 뜨고, 바라보는 쪽은 지금 몸이 향한 쪽 그대로다", () => {
  const east = { x: dohyo.x + dohyo.radius + 0.5, z: dohyo.z, yaw: -1.2 };
  const key = toss("a", throwing, { at: east });
  assert.equal(key.label, "던지기");
  assert.equal(key.stand.yaw, east.yaw, "걸어가서 가운데를 보게 만들지 않는다");
  assert.ok(Math.hypot(key.stand.x - east.x, key.stand.z - east.z) < 1e-6);
  assert.equal(toss("a", { ...throwing, tops: { a: { x: dohyo.x, z: dohyo.z, vx: 0, vz: 0, spin: 4 }, b: null } }, { at: east }), null, "이미 던진 뒤에는 없다");
  assert.equal(toss("w", throwing, { at: east }), null, "끼지 않은 손님");
  assert.equal(playRefusal({ reason: "miss", play: "beigoma_throw" }), "도효를 바라보고 던져요.");
});

test("띠와 이름표와 금: 던지는 동안 할 일을 말하고, 도는 팽이와 탈락이 다르며, 도효가 빛난다", () => {
  const band = banner(throwing, "a", how);
  assert.equal(band.title, "도효 가장자리에서 던져요");
  assert.equal(band.step, "가장자리에서 던져요.");
  assert.equal(band.brief.badge, "던지는 중");
  const battle = { ...throwing, phase: "battle", until: null, endsAt: NOW + 40_000, tops: { a: { x: 1, z: 1, vx: 0, vz: 0, spin: 3 }, b: { x: 2, z: 2, vx: 0, vz: 0, spin: 0, out: true } } };
  assert.deepEqual([markOf(battle, "a").badge, markOf(battle, "b").badge], ["던지는 중", "탈락"]);
  assert.equal(banner(battle, "b", how).title, "탈락했어요");
  assert.equal(heldBy(battle, "a"), "ground");
  const kept = inPen(battle, { x: ground.minX - 2, z: dohyo.z }, "a");
  assert.equal(kept.x, ground.minX);
  const ring = marksOf(throwing, NOW).find((mark) => mark.id === "dohyo");
  assert.deepEqual([ring.shape, ring.radius, ring.side], ["ring", dohyo.radius, "run"]);
  assert.deepEqual(marksOf(null, NOW), []);
});

test("일어난 일: 던지기와 나감과 결과가 문장과 카드로 읽힌다", () => {
  const read = (event) => newsOf(event, { ...how, myId: "a", game: throwing });
  const thrown = read({ kind: "game", game: "beigoma", what: "throw", id: "a", players: ["a", "b"] });
  assert.equal(thrown.moment.title, "던졌다!");
  const out = read({ kind: "game", game: "beigoma", what: "out", ids: ["b"], players: ["a", "b"] });
  assert.match(out.line, /하루/);
  const won = read({ kind: "game", game: "beigoma", what: "over", id: "a", winner: "last", why: "spin", players: ["a", "b"] });
  assert.equal(won.moment.tone, "win");
  const lost = newsOf({ kind: "game", game: "beigoma", what: "over", id: "a", winner: "last", why: "spin", players: ["a", "b"] }, { ...how, myId: "b", game: throwing });
  assert.equal(lost.moment.tone, "lose");
});
