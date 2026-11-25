import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { GAME, itsOf, playing, running } from "../shared/game.js";
import { DARUMA } from "../shared/daruma.js";
import { KANKERI } from "../shared/kankeri.js";
import { KEIDORO, freeOf, fromJail, jailSpot, policeOf, roleIn, safeUntil, thievesOf } from "../shared/keidoro.js";
import { inputFor, parseClientMessage, protocolVersion, publicRules, sendable, toServer } from "../shared/protocol.js";
import { plays } from "../shared/play.js";
import { createRoom, defaultRules, reduce, snapshot } from "../shared/room-core.js";
import { onStreet } from "../shared/street.js";

const { world } = JSON.parse(readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"));
const look = { body: "a", scarf: "#c0563f" };
const { jail, gate, ground } = KEIDORO;
const R = defaultRules;
/** A place (dx, dz) metres from the gate: the jail is to the south of it, at negative dz. */
const by = (dx, dz) => [gate.x + dx, gate.z + dz];
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const inJail = ({ x, z }) => x > jail.minX && x < jail.maxX && z > jail.minZ && z < jail.maxZ;
const onGround = ({ x, z }) => x >= ground.minX && x <= ground.maxX && z >= ground.minZ && z <= ground.maxZ;
/** Out on the field's east side, well clear of the jail: where the thieves of these rounds run to. */
const out = (n) => [14, 45 + n * 1.5];

/** The park with guests standing where `spots` says, { id: [x, z] }, and what their pages send. */
function park(spots = {}, rules = {}) {
  // These rounds put guests where a rule wants them, in one step: the room's belief of how fast a player runs (shared/game.js `paced`) has its own tests in tests/playground.test.js.
  const room = createRoom({ code: "park", rules: { gameRunSpeed: 1e6, ...rules } });
  const log = [];
  let now = 60_000;
  const feed = (input, wait = 0) => {
    const events = reduce(room, input, (now += wait));
    log.push(...events);
    return events;
  };
  const kit = {
    room,
    log,
    get now() {
      return now;
    },
    get view() {
      return snapshot(room);
    },
    get game() {
      return snapshot(room).game ?? null;
    },
    guest: (id) => snapshot(room).guests.find((guest) => guest.id === id),
    join(id, [x, z]) {
      feed({ type: "join", id, name: id, look, at: { x, z, yaw: 0 } });
    },
    /** The guest's page says where they stand, `wait` ms on. */
    walk: (id, [x, z], wait = 100) => feed({ type: "move", id, x, z, yaw: 0, moving: false }, wait),
    leave: (id) => feed({ type: "leave", id }),
    wait: (ms) => feed({ type: "tick" }, ms),
    /** The host starts the gathering and the beat goes by: the events of the game beginning. */
    begin() {
      feed({ type: "game", id: room.game.by, action: "start" });
      return kit.wait(room.rules.gameStartMs);
    },
    /** A play of the table, as the page's message would arrive `wait` ms on; the events it made. */
    play(id, kind, { wait = 600, ...detail } = {}) {
      const parsed = parseClientMessage(JSON.stringify(toServer.play(kind, detail)));
      assert.equal(parsed.ok, true, parsed.code);
      return feed({ type: "play", id, ...parsed.msg }, wait);
    },
    /** 나가기 on the banner, as the page's message would arrive; the game's events it made. */
    quit(id) {
      const parsed = parseClientMessage(JSON.stringify(toServer.leaveGame()));
      assert.equal(parsed.ok, true, parsed.code);
      return feed(inputFor.game(parsed.msg, id), 200).filter((event) => event.kind === "game");
    },
    /** A key of the band that is the host's (시작, 다시 모으기), as the page's message would arrive; the game's events it made. */
    host(id, action) {
      const parsed = parseClientMessage(JSON.stringify(action === "start" ? toServer.startGame() : toServer.regatherGame()));
      assert.equal(parsed.ok, true, parsed.code);
      return feed(inputFor.game(parsed.msg, id), 0).filter((event) => event.kind === "game");
    },
    told: (what) => log.filter((event) => event.kind === "game" && event.what === what),
    refusal: (events) => events.find((event) => event.kind === "refused")?.reason ?? null,
    /** The guests at the gate open a game and it begins: { police, thieves }, the police counting in the jail. */
    count(ids = Object.keys(spots)) {
      for (const id of ids) kit.play(id, "keidoro");
      kit.begin();
      assert.equal(kit.game.phase, "counting");
      const police = [...kit.game.its];
      return { police, thieves: ids.filter((id) => !police.includes(id)) };
    },
    /** The same, on to the chase: the thieves have run out onto the field meanwhile. */
    chase(ids) {
      const round = kit.count(ids);
      round.thieves.forEach((id, n) => kit.walk(id, out(n)));
      kit.wait(kit.game.until - now);
      assert.equal(kit.game.phase, "chase");
      return round;
    },
    /** A police guest runs up beside a thief and says 잡았다; the events it made. */
    seize(police, thief, gap = 1) {
      const { x, z } = kit.guest(thief);
      kit.walk(police, [x + gap, z]);
      return kit.play(police, "keidoro_catch", { target: thief });
    },
  };
  for (const [id, spot] of Object.entries(spots)) kit.join(id, spot);
  return kit;
}

/** `n` guests in a ring round the gate, each within reach of it. */
const crowd = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`player0${i}`, by(1.1 * Math.cos((i / n) * 2 * Math.PI), 1.1 * Math.sin((i / n) * 2 * Math.PI))]));
const three = crowd(3);
const four = crowd(4);
const whats = (events) => events.filter((event) => event.kind === "game").map((event) => [event.what, event.id, event.count ?? event.why ?? event.to ?? null]);
/** A round of `spots` in which `want(kit, round)` holds: the room picks the police by its clock, so the gathering is begun a little later until it does. */
function roundWhere(spots, want, begin = "chase", rules = {}) {
  for (let late = 0; late < 40; late += 1) {
    const kit = park(spots, rules);
    kit.wait(late);
    const round = kit[begin]();
    if (want(kit, round)) return { kit, ...round };
  }
  throw new Error("no such round in forty tries");
}

test("자리: 감옥은 깡통차기의 우리 그대로이고, 문은 깡통에서 먼 북쪽 변 한가운데에 있어 두 놀이의 키가 겹치지 않으며, 놀이터는 공원의 울타리 안 전부다", () => {
  const { field, kankeri, districts } = { ...world.park, districts: world.districts };
  assert.deepEqual(world.park.keidoro.jail, kankeri.pen, "새로 그린 것은 없다: 감옥은 이미 있는 분필 우리다");
  assert.deepEqual([gate.x, gate.z], [(jail.minX + jail.maxX) / 2, jail.maxZ], "문은 감옥 북쪽 변의 한가운데");
  assert.ok(gate.x > field.minX && gate.x < field.maxX && gate.z > field.minZ && gate.z < field.maxZ && onStreet(gate.x, gate.z), "문은 운동장 위에 있다");
  assert.ok(far(gate, KANKERI.circle) > KEIDORO.joinReach + KANKERI.joinReach, "깡통차기의 원과 키가 겹치지 않는다");
  assert.ok(far(gate, DARUMA.stand) > KEIDORO.joinReach + DARUMA.joinReach, "다루마상의 기둥과도 겹치지 않는다");
  assert.deepEqual(ground, districts.find((district) => district.name === "park").walk[0], "놀이터는 공원에서 걸을 수 있는 땅 전부다");
  const cells = Array.from({ length: GAME.max - 1 }, (_, n) => jailSpot(n));
  for (const [n, spot] of cells.entries()) {
    assert.ok(inJail(spot) && onStreet(spot.x, spot.z), `감옥의 ${n}번째 자리`);
    assert.ok(cells.every((other) => other === spot || far(other, spot) > 0.4), "서로 겹치지 않는다");
  }
  assert.deepEqual([fromJail({ x: gate.x, z: gate.z }), fromJail({ x: jail.minX - 3, z: jail.minZ - 4 }), fromJail({ x: gate.x, z: jail.minZ + 0.5 })], [0, 5, 0]);
  for (const kind of ["keidoro", "keidoro_catch", "keidoro_free"]) assert.ok(sendable(plays).includes(kind), `${kind}: 방이 받는 놀이로 인사에 실린다`);
  assert.equal(protocolVersion, 1, "프로토콜 판은 그대로다");
});

test("규칙: 시간과 거리는 모두 방의 규칙이라 ROOM_RULES로 바꿀 수 있고, 놀이의 값과 같으며, 닿는 거리 둘은 화면도 인사에서 읽는다", () => {
  const names = { keidoroCountMs: "countMs", keidoroRoundMs: "roundMs", keidoroSafeMs: "safeMs", keidoroReach: "reach", keidoroFreeReach: "freeReach", keidoroSlack: "slack" };
  for (const [rule, own] of Object.entries(names)) {
    assert.ok(Number.isFinite(R[rule]) && R[rule] > 0, `${rule}: 서버가 ROOM_RULES에서 받아들이는 양수 규칙`);
    assert.equal(R[rule], KEIDORO[own], rule);
  }
  assert.deepEqual([R.keidoroCountMs, R.keidoroRoundMs, R.keidoroSafeMs, R.keidoroReach, R.keidoroFreeReach, R.keidoroSlack], [10000, 180000, 3000, 0.9, 0.5, 0.8]);
  const seen = publicRules({ ...R, keidoroReach: 2, keidoroFreeReach: 1.5 });
  assert.deepEqual([seen.keidoroReach, seen.keidoroFreeReach, "keidoroSlack" in seen], [2, 1.5, false]);
  const quick = park(three, { keidoroCountMs: 500, keidoroRoundMs: 2000, keidoroReach: 3, keidoroSlack: 0.1 });
  for (const id of Object.keys(three)) quick.play(id, "keidoro", { wait: 100 });
  quick.begin();
  assert.equal(quick.game.phase, "counting");
  const [police] = quick.game.its;
  const [thief] = thievesOf(quick.game);
  quick.walk(thief, out(0));
  assert.equal(quick.wait(500)[0].what, "chase", "줄인 시간대로 간다");
  assert.equal(quick.refusal(quick.seize(police, thief, 3.2)), "far", "바꾼 거리에 바꾼 여유를 더한 것보다 멀면 못 잡는다");
  assert.deepEqual(whats(quick.seize(police, thief, 3.05))[0], ["caught", police, thief], "바꾼 거리 안에서는 잡는다");
  assert.deepEqual(whats(quick.wait(2000)), [["over", null, "time"]], "줄인 판 시간이 지나면 끝난다");
});

test("모으기: 감옥의 문에서 열고 끼고, 연 손님이 시작하며, 알림은 다른 두 놀이와 같다. 멀리서는 못 끼고 오래 그대로면 접힌다", () => {
  const p = park({ ...three, faraway1: by(0, 6) });
  const [a, b, c] = Object.keys(three);
  assert.deepEqual(whats(p.play(a, "keidoro")), [["gather", a, null]]);
  assert.deepEqual([p.game.kind, p.game.phase, p.game.players, p.game.by, p.game.until], ["keidoro", "gathering", [a], a, p.now + R.gatherIdleMs]);
  assert.equal(roleIn(p.game, a), "player");
  assert.equal(p.refusal(p.play(a, "keidoro")), "alone", "혼자서는 시작하지 못한다");
  assert.equal(p.refusal(p.play("faraway1", "keidoro")), "far", "문에서 먼 손님은 끼지 못한다");
  assert.deepEqual(whats(p.play(b, "keidoro")), [["join", b, 2]]);
  assert.equal(p.refusal(p.play(b, "keidoro")), "joined");
  assert.deepEqual(whats(p.play(c, "keidoro")), [["join", c, 3]]);
  assert.deepEqual([running(p.game), playing(p.game, a)], [false, false], "모으는 동안은 아직 판이 아니다");
  assert.deepEqual(whats(p.play(a, "keidoro")), [["starting", a, null]], "연 손님의 같은 키가 시작을 센다");
  assert.deepEqual([p.game.phase, p.game.startsAt], ["gathering", p.now + R.gameStartMs]);
  assert.deepEqual(p.wait(R.gameStartMs).map((event) => event.what), ["start"], "3초 뒤에 벌어진다");
  assert.equal(p.game.phase, "counting");
  assert.equal(p.refusal(p.play("faraway1", "keidoro")), "far");
  p.walk("faraway1", by(0.5, 0.8));
  assert.ok(Math.hypot(0.5, 0.8) < KEIDORO.joinReach);
  assert.equal(p.refusal(p.play("faraway1", "keidoro")), "running", "벌어진 판에는 끼지 못한다");

  const alone = park(three);
  alone.play(a, "keidoro");
  alone.wait(20_000);
  assert.equal(alone.game.phase, "gathering", "예전의 20초가 지나도 그대로 모은다");
  assert.deepEqual(whats(alone.wait(R.gatherIdleMs)), [["off", null, "idle"]], "아무도 끼거나 나가지 않은 채 2분이 지나면 접힌다");
  assert.equal(alone.game, null);
});

test("한 번에 한 놀이: 케이도로를 모으거나 하는 동안에는 깡통차기도 다루마상도 열리지 않고, 그 반대도 같다", () => {
  const { circle } = KANKERI;
  const spots = { ...three, atcan11: [circle.x + 1, circle.z], atpost1: [DARUMA.stand.x, DARUMA.stand.z - 1] };
  const p = park(spots);
  const [a, b] = Object.keys(three);
  p.play(a, "keidoro");
  assert.equal(p.refusal(p.play("atcan11", "kankeri")), "otherGame");
  assert.equal(p.refusal(p.play("atpost1", "daruma")), "otherGame");
  assert.deepEqual(p.game.players, [a], "다른 놀이의 키로 끼지도 않는다");
  p.play(b, "keidoro");
  p.play(a, "keidoro");
  p.wait(R.gameStartMs);
  assert.equal(p.game.phase, "counting");
  assert.equal(p.refusal(p.play("atcan11", "kankeri")), "otherGame", "벌어진 동안에도");

  for (const other of ["kankeri", "daruma"]) {
    const q = park(spots);
    q.play(other === "kankeri" ? "atcan11" : "atpost1", other);
    assert.equal(q.refusal(q.play(a, "keidoro")), "otherGame", `${other}를 모으는 동안에는 감옥의 키가 듣지 않는다`);
    assert.equal(q.game.kind, other);
  }
});

test("편 나누기: 둘이나 셋이면 경찰 하나, 넷에서 여섯이면 둘, 일곱에서 열이면 셋이고, 나머지는 도둑이다. 다른 두 놀이의 술래는 그대로 하나다", () => {
  assert.deepEqual([2, 3, 4, 5, 6, 7, 8, 9, 10].map(policeOf), [1, 1, 2, 2, 2, 3, 3, 3, 3]);
  const picks = new Set();
  for (let n = GAME.min; n <= GAME.max; n += 1) {
    for (const late of [0, 1, 2, 3, 7]) {
      const p = park(crowd(n));
      p.wait(late);
      const { police, thieves } = p.count();
      assert.equal(police.length, policeOf(n), `${n}명일 때 경찰 수`);
      assert.equal(new Set(police).size, police.length, "같은 손님이 두 번 뽑히지 않는다");
      assert.ok(police.every((id) => p.game.players.includes(id)));
      assert.equal(thieves.length, n - police.length);
      assert.ok(thieves.length >= 1, "도둑은 늘 한 명은 있다");
      assert.deepEqual([p.game.its, "it" in p.game], [police, false], "스냅숏은 경찰을 its로 싣는다");
      for (const id of police) assert.equal(roleIn(p.game, id), "police");
      for (const id of thieves) assert.equal(roleIn(p.game, id), "thief");
      assert.deepEqual(p.told("start").at(-1).its, police, "누가 경찰인지 모두에게 알린다");
      if (n === 5) picks.add(police.join());
    }
  }
  assert.ok(picks.size > 1, "때에 따라 다른 손님이 뽑힌다");

  const { circle } = KANKERI;
  const can = park({ cancan11: [circle.x + 1, circle.z], cancan22: [circle.x - 1, circle.z], cancan33: [circle.x, circle.z + 1] });
  for (const id of ["cancan11", "cancan22", "cancan33"]) can.play(id, "kankeri");
  can.begin();
  assert.deepEqual([typeof can.game.it, "its" in can.game, itsOf(can.game)], ["string", false, [can.game.it]], "깡통차기의 술래는 그대로 it 하나다");
});

test("세기: 경찰은 감옥 안에 서서 10초 동안 움직이지 못하고, 도둑은 그동안 달아나며, 다 세기 전에는 아무도 잡지 못한다", () => {
  const p = park(four);
  const { police, thieves } = p.count();
  assert.deepEqual([p.game.until, p.game.jailed, p.game.safe], [p.now + R.keidoroCountMs, [], {}]);
  for (const id of police) {
    const stood = p.guest(id);
    assert.ok(inJail(stood), "경찰은 감옥 안에 선다");
    p.walk(id, out(3));
    assert.deepEqual([p.guest(id).x, p.guest(id).z], [stood.x, stood.z], "세는 동안 발이 묶여 있다");
  }
  assert.ok(far(p.guest(police[0]), p.guest(police[1])) > 0.4, "두 경찰이 겹쳐 서지 않는다");
  p.walk(thieves[0], out(0));
  assert.deepEqual([p.guest(thieves[0]).x, p.guest(thieves[0]).z], out(0), "도둑은 달아난다");
  p.walk(thieves[1], [p.guest(police[0]).x + 0.5, p.guest(police[0]).z]);
  assert.equal(p.refusal(p.play(police[0], "keidoro_catch", { target: thieves[1] })), "noChase", "세는 동안에는 곁에 있어도 못 잡는다");
  assert.deepEqual(whats(p.wait(p.game.until - p.now - 1)), []);
  const chase = p.wait(1);
  assert.deepEqual(whats(chase), [["chase", null, null]]);
  assert.deepEqual([p.game.phase, p.game.endsAt, chase[0].endsAt], ["chase", p.now + R.keidoroRoundMs, p.now + R.keidoroRoundMs]);
  p.walk(police[0], out(3));
  assert.deepEqual([p.guest(police[0]).x, p.guest(police[0]).z], out(3), "다 세면 경찰도 걷는다");
});

test("잡기: 방은 두 손님의 자리로 판정한다. 몸이 닿는 0.9 m에 늦게 닿는 걸음의 여유 0.8 m까지 잡히고, 잡힌 도둑은 감옥에 서서 나가지 못하며, 낀 모두가 듣는다", () => {
  const p = park(four);
  const { police, thieves } = p.chase();
  const [cop, mate] = police;
  const [first, second] = thieves;
  const reach = R.keidoroReach + R.keidoroSlack;
  assert.equal(p.refusal(p.seize(cop, first, reach + 0.1)), "far", "여유를 넘는 거리");
  assert.deepEqual(p.game.jailed, []);
  const caught = p.seize(cop, first, reach - 0.05);
  assert.deepEqual(whats(caught), [["caught", cop, first]]);
  assert.deepEqual([caught[0].free, caught[0].only ?? null], [1, null], "남은 도둑 수와 함께 방의 모두에게 간다");
  assert.deepEqual([p.game.jailed, roleIn(p.game, first), freeOf(p.game)], [[first], "jailed", [second]]);
  assert.ok(inJail(p.guest(first)), "잡힌 도둑은 감옥으로 옮겨진다");
  p.walk(first, out(0));
  assert.ok(inJail(p.guest(first)), "감옥 밖으로 걸어 나가지 못한다");
  p.walk(first, [jail.minX + 0.5, jail.minZ + 0.5]);
  assert.deepEqual([p.guest(first).x, p.guest(first).z], [jail.minX + 0.5, jail.minZ + 0.5], "감옥 안에서는 걷는다");

  assert.equal(p.refusal(p.seize(cop, first, 0.5)), "caught", "이미 감옥에 있는 도둑");
  assert.equal(p.refusal(p.seize(cop, mate, 0.5)), "police", "경찰은 경찰을 잡지 못한다");
  assert.equal(p.refusal(p.seize(second, cop, 0.5)), "notPolice", "도둑은 아무도 잡지 못한다");
  assert.equal(p.refusal(p.seize(first, second, 0.5)), "notPolice");
  p.join("watcher1", by(3, 3));
  assert.equal(p.refusal(p.seize(cop, "watcher1", 0.5)), "outside", "구경하는 손님은 잡히지 않는다");
  assert.equal(p.refusal(p.seize("watcher1", second, 0.5)), "notPolice");
  assert.equal(p.refusal(p.play(cop, "keidoro_catch", { target: cop })), "target", "제 자신도");
  assert.deepEqual(p.game.jailed, [first]);
});

test("풀어 주기: 잡히지 않은 도둑이 감옥의 변에 몸이 닿으면(0.5 m에 여유 0.8 m) 갇힌 도둑이 모두 풀려나고, 3초 동안은 다시 잡히지 않는다. 경찰과 갇힌 도둑은 풀지 못한다", () => {
  const p = park(crowd(5));
  const { police, thieves } = p.chase();
  const [cop] = police;
  const [first, second, third] = thieves;
  assert.equal(p.refusal(p.play(third, "keidoro_free")), "nobody", "갇힌 친구가 없으면 풀 것도 없다");
  p.seize(cop, first);
  p.seize(cop, second);
  assert.deepEqual(p.game.jailed, [first, second]);
  assert.ok(far(p.guest(first), p.guest(second)) > 0.4, "갇힌 둘이 겹쳐 서지 않는다");

  const edge = R.keidoroFreeReach + R.keidoroSlack;
  p.walk(third, [jail.maxX + edge + 0.1, jail.minZ + 1]);
  assert.equal(p.refusal(p.play(third, "keidoro_free")), "far", "감옥에서 멀다");
  p.walk(cop, [jail.maxX + 0.2, jail.minZ + 0.5]);
  assert.equal(p.refusal(p.play(cop, "keidoro_free")), "notThief", "경찰은 풀어 주지 못한다");
  assert.equal(p.refusal(p.play(first, "keidoro_free")), "caught", "갇힌 도둑은 스스로 나오지 못한다");
  p.walk(third, [jail.maxX + edge - 0.05, jail.minZ + 1]);
  const freed = p.play(third, "keidoro_free");
  assert.deepEqual(whats(freed), [["freed", third, null]]);
  assert.deepEqual([freed[0].freed, freed[0].until], [[first, second], p.now + R.keidoroSafeMs]);
  assert.deepEqual([p.game.jailed, freeOf(p.game).length, safeUntil(p.game, first), safeUntil(p.game, second), safeUntil(p.game, third)], [[], 3, freed[0].until, freed[0].until, 0], "풀려난 도둑만 잠깐 잡히지 않는다");
  assert.deepEqual(p.game.safe, { [first]: freed[0].until, [second]: freed[0].until }, "스냅숏에 실려 경찰의 화면도 읽는다");

  const tried = p.seize(cop, first, 0.5);
  assert.equal(p.refusal(tried), "safe", "감옥 곁에 서 있던 경찰이 바로 다시 잡지 못한다");
  const wait = tried.find((event) => event.kind === "refused").wait;
  assert.ok(wait > 0 && wait < R.keidoroSafeMs, `남은 시간과 함께 거절된다: ${wait}`);
  p.walk(first, out(0));
  assert.deepEqual([p.guest(first).x, p.guest(first).z], out(0), "풀려난 도둑은 감옥에서 걸어 나온다");
  assert.deepEqual(whats(p.seize(cop, third, 0.5)), [["caught", cop, third]], "풀어 준 도둑은 바로 잡힐 수 있다");
  p.wait(freed[0].until - p.now);
  assert.deepEqual(whats(p.seize(cop, first, 0.5)), [["caught", cop, first]], "3초가 지나면 다시 잡힌다");
  assert.equal(safeUntil(p.game, first), 0);
});

test("끝: 도둑이 모두 한꺼번에 감옥에 있으면 경찰이 이기고, 3분 동안 한 명이라도 남으면 도둑이 이기며, 결과는 8초 뒤에 사라진다", () => {
  const p = park(four);
  const { police, thieves } = p.chase();
  p.seize(police[0], thieves[0]);
  assert.equal(p.game.phase, "chase", "한 명이 남아 있으면 이어진다");
  const last = p.seize(police[1], thieves[1]);
  assert.deepEqual(whats(last).map(([what, , more]) => [what, more]), [["caught", thieves[1]], ["over", "caught"]]);
  const over = last.at(-1);
  assert.deepEqual([over.winner, over.its, over.players, over.free ?? null], ["police", police, p.game.players, null]);
  assert.deepEqual([p.game.phase, p.game.result, p.game.until], ["over", { winner: "police", why: "caught" }, p.now + R.gameOverMs]);
  p.walk(police[0], by(0.5, 0.5));
  assert.equal(p.refusal(p.play(police[0], "keidoro")), "running", "결과가 떠 있는 동안은 새로 열지 못한다");
  p.walk(thieves[0], out(0));
  assert.deepEqual([p.guest(thieves[0]).x, p.guest(thieves[0]).z], out(0), "끝나면 감옥에서 걸어 나온다");
  p.wait(R.gameOverMs);
  assert.equal(p.game, null);
  assert.deepEqual(whats(p.play(police[0], "keidoro")), [["gather", police[0], null]], "누구든 다시 연다");

  const q = park(four);
  const round = q.chase();
  q.seize(round.police[0], round.thieves[0]);
  assert.deepEqual(whats(q.wait(q.game.endsAt - q.now - 1)), []);
  const timeUp = q.wait(1);
  assert.deepEqual(whats(timeUp), [["over", null, "time"]]);
  assert.deepEqual([timeUp[0].winner, q.game.result], ["thieves", { winner: "thieves", why: "time" }], "한 명이라도 남아 있으면 도둑의 승리");
  assert.deepEqual(timeUp[0].out, [round.thieves[0]], "감옥에 있던 도둑이 누구였는지도 간다: 화면이 그들을 풀어 준다");
});

test("울타리: 판이 벌어진 동안 낀 손님은 공원 밖 골목으로 걸어 나가지 못하고, 구경하는 손님은 드나들며, 모으는 사이 밖으로 나가 있던 도둑은 공원 안에 세워진다", () => {
  const alley = [8.8, 30.8];
  assert.ok(onStreet(...alley) && !onGround({ x: alley[0], z: alley[1] }), "공원 문 밖 샛길은 걸을 수 있는 땅이다");
  const p = park({ ...three, watcher1: by(3, 3) });
  const { police, thieves } = p.chase(Object.keys(three));
  for (const id of [police[0], thieves[0]]) {
    p.walk(id, alley);
    const kept = p.guest(id);
    assert.deepEqual([kept.x, kept.z], [alley[0], ground.minZ], `${roleIn(p.game, id)}: 공원 문턱에서 멈춘다`);
  }
  p.walk("watcher1", alley);
  assert.deepEqual([p.guest("watcher1").x, p.guest("watcher1").z], alley, "끼지 않은 손님은 나간다");
  p.seize(police[0], thieves[0]);
  p.seize(police[0], thieves[1]);
  p.wait(R.gameOverMs);
  p.walk(police[0], alley);
  assert.deepEqual([p.guest(police[0]).x, p.guest(police[0]).z], alley, "판이 끝나면 다시 나갈 수 있다");

  const walker = Object.keys(three)[1];
  for (const want of ["thief", "police"]) {
    let found = null;
    for (let late = 0; late < 40 && !found; late += 1) {
      const q = park(three);
      q.wait(late);
      for (const id of Object.keys(three)) q.play(id, "keidoro");
      q.walk(walker, alley);
      assert.deepEqual([q.guest(walker).x, q.guest(walker).z], alley, "모으는 동안에는 어디든 간다");
      const start = q.begin().find((event) => event.what === "start");
      if (roleIn(q.game, walker) === want) found = { q, start };
    }
    assert.ok(found, `밖에 나가 있던 손님이 ${want}이 되는 판`);
    const stood = found.q.guest(walker);
    assert.ok(onGround(stood), "시작하면 공원 안에 있다");
    if (want === "thief") assert.deepEqual([found.start.stood, stood.x, stood.z], [[walker], alley[0], ground.minZ], "도둑은 문 안쪽에 세워지고, 제 화면도 그렇게 듣는다");
    else assert.deepEqual([found.start.stood, inJail(stood)], [[], true], "경찰은 어차피 감옥에 선다");
  }
});

test("나가기: 경찰이 남아 있으면 판은 이어지고 마지막 경찰이 빠지면 접히며, 마지막 도둑이 빠져도 접히고, 남은 도둑이 모두 갇혀 있으면 경찰이 이긴다", () => {
  // One of two police leaves: the game goes on with the other.
  const a = park(crowd(5));
  const first = a.chase();
  assert.deepEqual(whats(a.quit(first.police[0])), [["leave", first.police[0], 4]]);
  assert.deepEqual([a.game.phase, a.game.its, a.game.players.length], ["chase", [first.police[1]], 4]);
  assert.equal(a.refusal(a.seize(first.police[0], first.thieves[0], 0.5)), "notPolice", "빠진 손님은 더는 경찰이 아니다");
  a.walk(first.police[0], [8.8, 30.8]);
  assert.ok(!onGround(a.guest(first.police[0])), "빠진 손님은 공원 밖으로도 나간다");
  // The last police guest leaves: called off.
  const off = a.quit(first.police[1]);
  assert.deepEqual(whats(off), [["leave", first.police[1], 3], ["off", null, "it"]]);
  assert.deepEqual([off[1].begun, off[1].players, a.game], [true, first.thieves, null]);

  // A police guest who leaves the room while they count, and one who sits down at the cart.
  const b = park(four);
  const counting = b.count();
  assert.deepEqual(whats(b.leave(counting.police[0]).filter((event) => event.kind === "game")), [["leave", counting.police[0], 3]], "세는 동안 방을 나간 경찰");
  assert.deepEqual([b.game.phase, b.game.its], ["counting", [counting.police[1]]]);
  assert.deepEqual(whats(b.quit(counting.police[1])), [["leave", counting.police[1], 2], ["off", null, "it"]]);

  // A free thief leaves and another is still free: nothing but the roster changes.
  const c = park(crowd(5));
  const chase = c.chase();
  assert.deepEqual(whats(c.quit(chase.thieves[0])), [["leave", chase.thieves[0], 4]]);
  assert.deepEqual([c.game.phase, thievesOf(c.game)], ["chase", chase.thieves.slice(1)]);
  // A jailed thief leaves: they walk out of the jail, and the game goes on.
  c.seize(chase.police[0], chase.thieves[1]);
  assert.deepEqual(whats(c.quit(chase.thieves[1])), [["leave", chase.thieves[1], 3]]);
  assert.deepEqual([c.game.jailed, c.game.phase], [[], "chase"]);
  c.walk(chase.thieves[1], out(4));
  assert.deepEqual([c.guest(chase.thieves[1]).x, c.guest(chase.thieves[1]).z], out(4), "빠진 손님은 감옥에서 걸어 나온다");
  // The last thief leaves: called off.
  assert.deepEqual(whats(c.quit(chase.thieves[2])), [["leave", chase.thieves[2], 2], ["off", null, "few"]]);
  assert.equal(c.game, null);

  // The last free thief leaves with the others in the jail: the police have them all.
  const d = park(three);
  const three_ = d.chase();
  d.seize(three_.police[0], three_.thieves[0]);
  const won = d.quit(three_.thieves[1]);
  assert.deepEqual(whats(won), [["leave", three_.thieves[1], 2], ["over", null, "caught"]]);
  assert.deepEqual([won[1].winner, d.game.result], ["police", { winner: "police", why: "caught" }]);
  // During the count nobody is in the jail, so a thief leaving ends nothing.
  const e = park(three);
  const early = e.count();
  assert.deepEqual(whats(e.quit(early.thieves[0])), [["leave", early.thieves[0], 2]]);
  assert.equal(e.game.phase, "counting");
  // Out of a gathering a guest is just off the roster.
  const f = park(three);
  const [g0, g1] = Object.keys(three);
  f.play(g0, "keidoro");
  f.play(g1, "keidoro");
  assert.deepEqual(whats(f.quit(g0)), [["leave", g0, 1]]);
  assert.deepEqual([f.game.phase, f.game.by, f.game.players], ["gathering", g1, [g1]]);
  assert.deepEqual(f.quit("nobody11"), [], "끼지 않은 손님의 나가기는 아무 일도 아니다");
});

test("놀이 중인 손님과 스냅숏: 하이파이브를 청하지도 받지도 않고, 늦게 온 손님도 누가 경찰이고 누가 갇혔고 누가 방금 풀려났는지 읽는다", () => {
  const { kit: p, police, thieves } = roundWhere(crowd(5), () => true);
  const [cop] = police;
  const [first, second] = thieves;
  p.walk(cop, [p.guest(second).x + 1, p.guest(second).z]);
  assert.deepEqual(p.play(cop, "highfive", { target: second }).find((event) => event.kind === "refused")?.of, "me", "놀이 중에는 청하지 않는다");
  p.seize(cop, first);
  p.walk(second, [jail.maxX + 0.5, jail.minZ + 1]);
  p.play(second, "keidoro_free");
  p.seize(cop, second, 0.5);
  p.join("latecomer", by(4, 4));
  const seen = p.view.game;
  assert.deepEqual([seen.kind, seen.phase, seen.its, seen.jailed, Object.keys(seen.safe)], ["keidoro", "chase", police, [second], [first]]);
  assert.deepEqual(["latecomer", cop, first, second].map((id) => roleIn(seen, id)), [null, "police", "thief", "jailed"]);
  assert.ok(seen.endsAt > p.now && !("it" in seen) && !("until" in seen), "없는 값은 싣지 않는다");
  assert.equal(p.refusal(p.play("latecomer", "keidoro_free")), "notThief", "구경하는 손님은 풀어 주지 못한다");
});

test("다시 모으기: 연 손님이 쫓는 판을 되돌리면 경찰도 갇힌 도둑도 무적 시간도 남지 않고, 감옥이 풀리며, 다시 시작하면 경찰을 새로 뽑는다", () => {
  const p = park({ ...four, watcher1: by(0, 6) });
  const ids = Object.keys(four);
  const { police, thieves } = p.chase(ids);
  p.seize(police[0], thieves[0]);
  assert.deepEqual([p.game.phase, p.game.jailed, p.game.its], ["chase", [thieves[0]], police]);
  const host = p.game.by;
  assert.deepEqual(p.host(ids.find((id) => id !== host), "regather"), [], "연 손님이 아니면");
  assert.deepEqual(p.host("watcher1", "regather"), [], "구경하는 손님");
  const told = p.host(host, "regather");
  assert.deepEqual(told, [{ kind: "game", id: host, t: p.now, game: "keidoro", what: "regather", again: false, players: ids, out: [thieves[0]] }]);
  assert.deepEqual(p.game, { kind: "keidoro", phase: "gathering", players: ids, by: host, until: p.now + R.gatherIdleMs }, "판에 남은 것이 없다");
  assert.deepEqual([itsOf(p.game), ...ids.map((id) => roleIn(p.game, id))], [[], "player", "player", "player", "player"]);
  p.walk(thieves[0], out(3));
  assert.deepEqual([p.guest(thieves[0]).x, p.guest(thieves[0]).z], out(3), "갇혔던 도둑이 걸어 나온다");
  assert.deepEqual(p.begin().map((event) => event.what), ["start"]);
  assert.deepEqual([p.game.phase, p.game.its.length, p.game.jailed, p.game.safe], ["counting", 2, [], {}]);

  const over = park(three);
  over.chase();
  over.wait(R.keidoroRoundMs);
  assert.equal(over.game.phase, "over");
  assert.deepEqual(whats(over.host(over.game.by, "regather")), [["regather", over.game.by, null]]);
  assert.deepEqual(over.game, { kind: "keidoro", phase: "gathering", players: Object.keys(three), by: over.game.by, until: over.now + R.gatherIdleMs });
});
