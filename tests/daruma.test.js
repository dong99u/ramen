import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { GAME, playing, running } from "../shared/game.js";
import { DARUMA, behindLine, boxSpot, chanted, facingOf, lineSpot, roleIn } from "../shared/daruma.js";
import { KANKERI } from "../shared/kankeri.js";
import { JUMP } from "../shared/jump.js";
import { inputFor, parseClientMessage, protocolVersion, sendable, toServer } from "../shared/protocol.js";
import { plays } from "../shared/play.js";
import { createRoom, defaultRules, reduce, snapshot, stoolSpots } from "../shared/room-core.js";
import { onStreet } from "../shared/street.js";

const { world } = JSON.parse(readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"));
const look = { body: "a", scarf: "#c0563f" };
const { stand, line, box, post, ground } = DARUMA;
const R = defaultRules;
/** A place on the field, (dx, dz) metres from where the 술래 stands: the field is to the south, at negative dz. */
const by = (dx, dz) => [stand.x + dx, stand.z + dz];
/** A place `back` metres behind the start line. */
const behind = (dx, back = 1) => [stand.x + dx, line.z - back];
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** A yaw as a snapshot carries it. */
const seenYaw = (yaw) => Math.round(yaw * 1000) / 1000;
const inBox = ({ x, z }) => x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ;

/** The park's field with guests standing where `spots` says, { id: [x, z] }, and what their pages send. */
function field(spots = {}, rules = {}) {
  // These rounds put guests where a rule wants them, in one step: the room's belief of how fast a player runs (shared/game.js `paced`) has its own tests in tests/playground.test.js.
  const room = createRoom({ code: "field", rules: { gameRunSpeed: 1e6, ...rules } });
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
    at: (id) => [kit.guest(id).x, kit.guest(id).z],
    join(id, [x, z]) {
      feed({ type: "join", id, name: id, look, at: { x, z, yaw: 0 } });
    },
    /** The guest's page says where they stand, `wait` ms on; `at` is when the page says it was so (absent: now). */
    walk: (id, [x, z], wait = 100, at) => feed({ type: "move", id, x, z, yaw: 0, moving: false, ...(at === undefined ? null : { at }) }, wait),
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
    /** The guests at the post open a game and it begins: { it, runners }, the runners behind the line with the 술래 about to chant. */
    ready(ids = Object.keys(spots)) {
      for (const id of ids) kit.play(id, "daruma");
      kit.begin();
      const { it } = kit.game;
      const runners = ids.filter((id) => id !== it);
      runners.forEach((id, n) => kit.walk(id, behind(n - 1)));
      assert.equal(kit.game.phase, "ready");
      return { it, runners };
    },
    /** The same, on to the first chant. */
    chant(ids) {
      const round = kit.ready(ids);
      kit.wait(kit.game.until - now);
      assert.equal(kit.game.phase, "chant");
      return round;
    },
    /** The same, on to the first look with its grace over: every runner 3 m past the line, their marks taken. */
    look(ids) {
      const round = kit.chant(ids);
      round.runners.forEach((id, n) => kit.walk(id, [stand.x + n - 1, line.z + 3]));
      kit.wait(kit.game.until - now);
      assert.equal(kit.game.phase, "look");
      kit.wait(room.rules.darumaGraceMs);
      return round;
    },
  };
  for (const [id, spot] of Object.entries(spots)) kit.join(id, spot);
  return kit;
}

const three = { haruharu: by(1, -0.5), minamina: by(-1, -0.5), dongdong: by(0, -1.2) };
const four = { ...three, yunayuna: by(0.5, -1.5) };
const whats = (events) => events.filter((event) => event.kind === "game").map((event) => [event.what, event.id, event.count ?? event.why ?? event.how ?? null]);

test("자리: 술래는 운동장 북쪽 가로등 앞에 서고, 출발선은 거기서 10~12 m 떨어져 운동장을 가로지르며, 잡힌 손님의 칸은 기둥 옆에 있다", () => {
  const { field: ground, boxes } = world.park;
  const lamp = boxes.col_park_lamp_north;
  assert.ok(post.x > lamp.minX && post.x < lamp.maxX && post.z > lamp.minZ && post.z < lamp.maxZ, "기둥은 이미 서 있는 가로등이다");
  assert.ok(onStreet(stand.x, stand.z) && stand.z < lamp.minZ - 0.27 && stand.z <= ground.maxZ, "술래는 기둥 앞 운동장에 선다");
  assert.ok(stand.z - line.z >= 10 && stand.z - line.z <= 12, `출발선까지 ${stand.z - line.z} m`);
  assert.deepEqual([line.minX, line.maxX], [ground.minX, ground.maxX], "출발선은 운동장을 끝에서 끝까지 가로지른다");
  assert.deepEqual([behindLine({ z: line.z - 0.01 }), behindLine({ z: line.z }), behindLine({ z: line.z + 0.01 })], [true, true, false]);
  assert.deepEqual(lineSpot({ x: -30 }), { x: line.minX + 0.3, z: line.z - 0.4, yaw: 0 }, "운동장 밖에 있던 손님도 선 위에 선다");
  const spots9 = Array.from({ length: GAME.max - 1 }, (_, n) => boxSpot(n));
  for (const [n, spot] of spots9.entries()) {
    assert.ok(inBox(spot) && onStreet(spot.x, spot.z) && spot.z <= ground.maxZ, `칸의 ${n}번째 자리`);
    assert.ok(spots9.every((other) => other === spot || far(other, spot) > 0.4), "서로 겹치지 않는다");
    assert.ok(far(spot, stand) > 1, "술래와 겹치지 않는다");
  }
  const { circle, pen } = KANKERI;
  assert.ok(far(stand, circle) > DARUMA.joinReach + KANKERI.joinReach, "깡통차기의 원과 키가 겹치지 않는다");
  assert.ok(box.minZ > pen.maxZ, "깡통차기의 우리와 칸이 겹치지 않는다");
  for (const kind of ["daruma", "daruma_turn", "daruma_touch"]) assert.ok(sendable(plays).includes(kind), `${kind}: 방이 받는 놀이로 인사에 실린다`);
  assert.equal(protocolVersion, 1, "프로토콜 판은 그대로다");
});

test("규칙: 시간과 가만히 있는 거리는 방의 규칙이라 ROOM_RULES로 줄일 수 있고, 놀이의 값과 같다", () => {
  const names = { darumaReadyMs: "readyMs", darumaChantMinMs: "chantMinMs", darumaChantMaxMs: "chantMaxMs", darumaRushMs: "rushMs", darumaGraceMs: "graceMs", darumaLookMinMs: "lookMinMs", darumaLookMaxMs: "lookMaxMs", darumaRoundMs: "roundMs", darumaStill: "still" };
  for (const [rule, own] of Object.entries(names)) {
    assert.ok(Number.isFinite(R[rule]) && R[rule] > 0, `${rule}: 서버가 ROOM_RULES에서 받아들이는 양수 규칙`);
    assert.equal(R[rule], DARUMA[own], rule);
  }
  assert.ok(R.darumaChantMinMs < R.darumaChantMaxMs && R.darumaLookMinMs < R.darumaLookMaxMs && R.darumaGraceMs < R.darumaLookMinMs);
  const quick = field(three, { darumaReadyMs: 500, darumaChantMaxMs: 800, darumaChantMinMs: 100 });
  for (const id of Object.keys(three)) quick.play(id, "daruma", { wait: 100 });
  quick.begin();
  assert.equal(quick.game.phase, "ready");
  assert.equal(quick.wait(500)[0].what, "chant");
  assert.equal(quick.wait(800)[0].what, "look", "줄인 시간대로 간다");
});

test("모으기: 한 손님이 기둥에서 열면 방의 모두가 듣고, 기둥에 온 손님은 끼고, 멀리 선 손님은 못 낀다", () => {
  const park = field({ ...three, awayaway: by(6, -6) });
  const opened = park.play("haruharu", "daruma");
  assert.deepEqual(opened, [{ kind: "game", id: "haruharu", t: park.now, game: "daruma", what: "gather", until: park.now + R.gatherIdleMs }]);
  assert.deepEqual(park.game, { kind: "daruma", phase: "gathering", players: ["haruharu"], by: "haruharu", until: park.now + 120_000 });
  assert.equal(park.refusal(park.play("awayaway", "daruma")), "far");
  assert.deepEqual(whats(park.play("minamina", "daruma")), [["join", "minamina", 2]]);
  assert.equal(park.refusal(park.play("minamina", "daruma")), "joined");
  assert.equal(roleIn(park.game, "minamina"), "player");
  assert.equal(facingOf(park.game), null, "모으는 동안에는 아무도 돌려세우지 않는다");
  assert.deepEqual(whats(park.quit("minamina")), [["leave", "minamina", 1]]);
  assert.equal(park.refusal(park.play("haruharu", "daruma")), "alone", "혼자서는 시작하지 못한다");
  park.wait(20_000);
  assert.equal(park.game.phase, "gathering", "예전의 20초가 지나도 그대로 모은다");
  const ended = park.wait(R.gatherIdleMs);
  assert.deepEqual(whats(ended), [["off", null, "idle"]], "아무도 끼거나 나가지 않은 채 2분이 지나면 접힌다");
  assert.equal(park.game, null);
});

test("한 번에 한 놀이: 다루마상을 모으거나 하는 동안에는 깡통차기를 열 수 없고, 깡통차기 동안에는 다루마상을 열 수 없다", () => {
  const { circle } = KANKERI;
  const park = field({ ...three, cancan11: [circle.x + 1, circle.z], cancan22: [circle.x - 1, circle.z] });
  park.play("haruharu", "daruma");
  assert.equal(park.refusal(park.play("cancan11", "kankeri")), "otherGame", "모으는 동안: 깡통의 키는 다루마상에 끼는 키가 아니다");
  assert.deepEqual(park.game.players, ["haruharu"]);
  park.play("minamina", "daruma");
  assert.deepEqual(whats(park.play("haruharu", "daruma")), [["starting", "haruharu", null]], "연 손님의 같은 키가 시작을 센다");
  park.wait(R.gameStartMs);
  assert.equal(park.game.phase, "ready");
  assert.equal(park.refusal(park.play("cancan11", "kankeri")), "otherGame", "하는 동안");
  assert.equal(park.game.kind, "daruma");
  park.quit(park.game.it);
  assert.equal(park.game, null);
  assert.equal(park.play("cancan11", "kankeri")[0].what, "gather", "끝나면 다른 놀이를 연다");
  assert.equal(park.refusal(park.play("haruharu", "daruma")), "otherGame", "깡통차기를 모으는 동안");
  park.play("cancan22", "kankeri");
  park.play("cancan11", "kankeri");
  park.wait(R.gameStartMs);
  assert.equal(park.game.phase, "counting");
  assert.equal(park.refusal(park.play("haruharu", "daruma")), "otherGame", "깡통차기를 하는 동안");
  assert.equal(park.refusal(park.play("haruharu", "daruma_turn")), "noTurn");
  assert.equal(park.refusal(park.play("haruharu", "daruma_touch")), "noTurn");
});

test("준비: 방이 뽑은 술래는 기둥 앞에 묶여 운동장을 보고, 달릴 손님은 출발선 뒤로 가며, 시간이 다 되도록 선 앞에 있던 손님은 선 위에 세워진다", () => {
  const park = field({ ...four, watcher1: by(5, -5) });
  const ids = Object.keys(four);
  for (const id of ids) park.play(id, "daruma");
  const begun = park.begin();
  const { it, until } = park.game;
  assert.ok(ids.includes(it), "술래는 낀 손님 가운데 하나다");
  assert.deepEqual(begun, [{ kind: "game", id: it, t: park.now, game: "daruma", what: "start", it, players: ids, until, stood: [] }]);
  assert.equal(until, park.now + R.darumaReadyMs);
  assert.deepEqual([park.game.phase, roleIn(park.game, it), running(park.game), playing(park.game, it), park.game.caught], ["ready", "it", true, true, []]);
  assert.deepEqual([park.at(it), park.guest(it).yaw, facingOf(park.game)], [[stand.x, stand.z], seenYaw(DARUMA.facing.field), DARUMA.facing.field]);
  park.walk(it, by(3, -3));
  assert.deepEqual([park.at(it), park.guest(it).moving], [[stand.x, stand.z], false], "술래의 발은 기둥 앞에서 떨어지지 않는다");
  const [first, second, third] = ids.filter((id) => id !== it);
  park.walk(first, behind(-2, 1.5));
  park.walk(second, [stand.x + 30, line.z + 4]);
  assert.equal(park.refusal(park.play(it, "daruma_turn")), "noTurn", "아직 외칠 때가 아니다");
  park.wait(until - park.now - 100);
  assert.equal(park.game.phase, "ready");
  const chant = park.wait(100);
  assert.deepEqual(chant, [{ kind: "game", id: it, t: park.now, game: "daruma", what: "chant", until: park.now + R.darumaChantMaxMs, endsAt: park.now + R.darumaRoundMs, again: false, lined: [second, third] }]);
  assert.deepEqual(park.at(first), behind(-2, 1.5), "선 뒤에 가 있던 손님은 그대로 있다");
  assert.deepEqual([park.guest(second).z, park.guest(third).z], [line.z - 0.4, line.z - 0.4], "선 앞에 있던 손님은 선 위에 선다");
  assert.ok(Math.abs(park.guest(third).x - four[third][0]) < 1e-9 && park.guest(second).x <= line.maxX, "제가 있던 쪽에서, 선의 길이 안에");
  assert.equal(roleIn(park.game, "watcher1"), null);
  assert.deepEqual(park.at("watcher1"), by(5, -5), "끼지 않은 손님은 옮기지 않는다");
});

test("외침: 술래는 기둥을 보고, 말은 한 글자씩 모두에게 같은 때에 나오며, 그동안 걷고 달리고 뛰는 손님은 잡히지 않는다", () => {
  const park = field(three);
  const { it, runners } = park.chant();
  const game = park.game;
  assert.deepEqual([game.phase, game.since, game.until, game.turnAt, game.pace, game.endsAt], ["chant", park.now, park.now + 5000, park.now + 1200, 625, park.now + 120_000]);
  assert.deepEqual([park.guest(it).yaw, facingOf(game)], [seenYaw(DARUMA.facing.post), DARUMA.facing.post], "술래는 기둥을 본다");
  assert.equal(DARUMA.facing.post, 0, "외치는 술래는 운동장에 등을 진다");
  assert.equal(DARUMA.syllables.join(""), "다루마상가코론다");
  assert.deepEqual([0, 600, 700, 1300, 2499, 2500, 4374, 4375, 4999].map((ms) => chanted(game, game.since + ms)), [1, 1, 2, 3, 4, 5, 7, 8, 8], "5초에 여덟 글자");
  park.walk(runners[0], [stand.x, line.z + 2]);
  park.walk(runners[0], [stand.x, line.z + 4], 600);
  assert.deepEqual(whats(park.play(runners[0], "jump", { pick: JUMP.holdTicks, wait: 300 })), [], "외치는 동안의 점프");
  park.walk(runners[0], [stand.x, line.z + 6], 600);
  park.walk(it, by(2, -2));
  assert.deepEqual(park.at(it), [stand.x, stand.z], "술래의 발은 여전히 묶여 있다");
  assert.deepEqual([park.game.phase, park.game.caught, park.at(runners[0])], ["chant", [], [stand.x, line.z + 6]]);
  park.wait(game.until - park.now - 100);
  assert.equal(park.game.phase, "chant");
  const turned = park.wait(100);
  assert.deepEqual(turned, [{ kind: "game", id: it, t: park.now, game: "daruma", what: "look", until: park.now + R.darumaLookMaxMs }], "누르지 않으면 5초에 저절로 돌아본다");
  assert.deepEqual([park.game.phase, park.guest(it).yaw, facingOf(park.game), chanted(park.game, park.now)], ["look", seenYaw(DARUMA.facing.field), DARUMA.facing.field, 8]);
});

test("빠르기: 술래는 1.2초가 지나면 키로 말을 끝내고, 남은 글자는 0.4초에 쏟아진 뒤 돌아본다. 그 전에는 못 누르고, 두 번 누를 수 없고, 달리는 손님은 못 누른다", () => {
  const park = field(three);
  const { it, runners } = park.chant();
  const { since } = park.game;
  assert.equal(park.refusal(park.play(it, "daruma_turn", { wait: 1100 })), "early", "너무 이르다");
  assert.equal(park.refusal(park.play(runners[0], "daruma_turn", { wait: 50 })), "notIt");
  assert.equal(park.game.until, since + 5000);
  const rushed = park.play(it, "daruma_turn", { wait: 250 });
  assert.deepEqual(rushed, [{ kind: "game", id: it, t: park.now, game: "daruma", what: "rush", until: park.now + R.darumaRushMs }]);
  const game = park.game;
  assert.deepEqual([game.phase, game.rushAt, game.until], ["chant", since + 1400, since + 1800]);
  assert.deepEqual([0, 1, 100, 200, 399, 400].map((ms) => chanted(game, game.rushAt + ms)), [3, 4, 5, 6, 8, 8], "남은 다섯 글자가 0.4초에 나온다");
  assert.equal(park.refusal(park.play(it, "daruma_turn", { wait: 250 })), "rushing", "한 번 재촉한 말은 다시 재촉하지 못한다");
  park.walk(runners[0], [stand.x, line.z + 1], 100);
  assert.equal(park.game.phase, "chant", "쏟아지는 동안은 아직 움직여도 된다");
  assert.deepEqual(whats(park.wait(50)), [["look", it, null]]);
  assert.equal(park.game.since, since + 1800);
  // Hurried at the very end, a chant does not get longer.
  const late = field(three);
  const round = late.chant();
  const end = late.game.until;
  late.play(round.it, "daruma_turn", { wait: 4900 });
  assert.equal(late.game.until, end, "끝나기 직전에 눌러도 5초를 넘기지 않는다");
});

test("돌아봄: 돌아본 뒤 0.3초까지는 멈추는 시간이고, 그 뒤에 0.3 m 넘게 움직인 손님은 모두가 듣는 가운데 잡혀 기둥 옆 칸에 선다", () => {
  const park = field({ ...four, watcher1: by(6, -4) });
  const ids = Object.keys(four);
  const { it, runners } = park.chant(ids);
  const [first, second, third] = runners;
  for (const id of runners) park.walk(id, [park.guest(id).x, line.z + 2], 0);
  park.wait(park.game.until - park.now);
  const { since, graceAt } = park.game;
  assert.deepEqual([park.game.phase, graceAt, park.game.turnAt], ["look", since + 300, since + 1000]);
  // Within the grace a runner still comes to a stop, however far that takes them.
  assert.deepEqual(whats(park.walk(first, [park.guest(first).x, line.z + 3], 250)), [], "0.25초: 아직 멈추는 중");
  assert.deepEqual(whats(park.wait(50)), [], "0.3초: 방이 선 자리를 본다");
  assert.deepEqual(park.game.caught, []);
  // After it: a shuffle within the still distance is nothing, a step is a move.
  assert.deepEqual(whats(park.walk(first, [park.guest(first).x + 0.2, line.z + 3.2], 100)), [], "0.28 m는 가만히 있은 것이다");
  assert.deepEqual(whats(park.walk(first, [park.guest(first).x - 0.2, line.z + 3], 100)), [], "선 자리에서 재므로 꼼지락거려도 쌓이지 않는다");
  const moved = park.walk(second, [park.guest(second).x, line.z + 2.4], 100);
  assert.deepEqual(moved, [{ kind: "game", id: second, t: park.now, game: "daruma", what: "moved", how: "step" }]);
  assert.equal("only" in moved[0], false, "방의 모두에게 간다");
  assert.deepEqual([park.game.caught, roleIn(park.game, second), park.game.phase], [[second], "caught", "look"]);
  assert.deepEqual([park.at(second), park.guest(second).yaw], [[boxSpot(0).x, boxSpot(0).z], seenYaw(DARUMA.facing.field)], "기둥 옆 칸에 운동장을 보고 선다");
  park.walk(second, by(-4, -4));
  assert.ok(inBox(park.guest(second)), "잡힌 손님은 칸을 벗어나지 못한다");
  park.walk(second, [boxSpot(1).x, boxSpot(1).z]);
  assert.deepEqual(park.at(second), [boxSpot(1).x, boxSpot(1).z], "칸 안에서는 움직인다");
  // The watcher walks about as they like, and the 술래 is nobody's to catch.
  assert.deepEqual(whats(park.walk("watcher1", by(3, -3))), []);
  assert.deepEqual(whats(park.walk(third, [park.guest(third).x, line.z + 2.31], 100)), [["moved", third, "step"]]);
  assert.deepEqual([park.game.caught, park.at(third)], [[second, third], [boxSpot(1).x, boxSpot(1).z]]);
  assert.deepEqual([park.game.phase, roleIn(park.game, first), roleIn(park.game, it)], ["look", "runner", "it"]);
});

test("돌아봄: 멈추기 전의 자리가 늦게 닿아도 움직인 것이 아니고, 방은 손님의 화면이 말한 때로 가린다. 다만 0.5초보다 늦은 말은 믿지 않는다", () => {
  const park = field(four);
  const { runners } = park.chant(Object.keys(four));
  const [first, second, third] = runners;
  park.walk(first, [stand.x, line.z + 2], 0);
  park.walk(second, [stand.x + 1, line.z + 2], 0);
  park.walk(third, [stand.x + 2, line.z + 2], 0);
  park.wait(park.game.until - park.now);
  const { graceAt } = park.game;
  park.wait(R.darumaGraceMs + 100);
  // A pose from before the grace, 150 ms on the way: the runner had stopped there in time.
  assert.deepEqual(whats(park.walk(first, [stand.x, line.z + 3], 50, graceAt - 20)), [], "늦게 닿은 멈추기 전의 자리");
  assert.deepEqual(whats(park.walk(first, [stand.x, line.z + 3.1], 100)), [], "그 자리가 선 자리가 된다");
  // The same step said to be from after the grace is a move.
  assert.deepEqual(whats(park.walk(second, [stand.x + 1, line.z + 3], 50, graceAt + 40)), [["moved", second, "step"]]);
  // And a page cannot go on saying "that was before" for the whole look.
  assert.ok(park.now + 300 > graceAt + DARUMA.lateMs);
  assert.deepEqual(whats(park.walk(third, [stand.x + 2, line.z + 3], 300, graceAt - 20)), [["moved", third, "step"]], "너무 늦게 닿은 옛 자리");
});

test("점프와 몸짓: 술래가 보는 동안 뛰면 잡히고, 멈추는 시간 안의 점프와 박수, 인사는 움직인 것이 아니다", () => {
  const park = field(four);
  const { it, runners } = park.chant(Object.keys(four));
  const [first, second, third] = runners;
  park.wait(park.game.until - park.now);
  assert.deepEqual(whats(park.play(first, "jump", { pick: 2, wait: 200 })), [], "돌아보는 순간에 이미 뛴 점프");
  park.wait(R.darumaGraceMs);
  assert.deepEqual(whats(park.play(first, "clap", { wait: 100 })), [], "박수");
  assert.deepEqual(whats(park.play(second, "bow", { wait: 100 })), [], "인사");
  assert.deepEqual(park.game.caught, []);
  const jumped = park.play(third, "jump", { pick: JUMP.holdTicks, wait: 100 });
  assert.deepEqual(whats(jumped), [["moved", third, "jump"]]);
  assert.equal(jumped.find((event) => event.kind === "played")?.play, "jump", "점프는 점프대로 보인다");
  assert.ok(inBox(park.guest(third)));
  assert.deepEqual(whats(park.play(it, "jump", { pick: 2, wait: 100 })), [], "술래의 점프는 아무 일도 아니다");
  assert.deepEqual(whats(park.play(third, "jump", { pick: 2, wait: 400 })), [], "잡힌 손님이 칸에서 뛰어도 아무 일 없다");
  assert.deepEqual(park.game.caught, [third]);
});

test("다시 외침: 술래는 1초를 본 뒤 키로 다시 등을 돌리고, 누르지 않으면 4초에 저절로 돌린다. 다음 외침에서는 다시 움직여도 된다", () => {
  const park = field(three);
  const { it, runners } = park.look();
  const { since } = park.game;
  assert.equal(park.refusal(park.play(it, "daruma_turn", { wait: 400 })), "early", "돌아보자마자 다시 돌리지는 못한다");
  const again = park.play(it, "daruma_turn", { wait: 400 });
  assert.deepEqual(again, [{ kind: "game", id: it, t: park.now, game: "daruma", what: "chant", until: park.now + R.darumaChantMaxMs, endsAt: park.game.endsAt, again: true }]);
  assert.deepEqual([park.game.phase, park.game.since, park.guest(it).yaw, "graceAt" in park.game, "marks" in park.game], ["chant", since + 1100, seenYaw(DARUMA.facing.post), false, false]);
  assert.equal(park.told("chant")[0].endsAt, again[0].endsAt, "판의 시간은 첫 외침부터 한 번만 잰다");
  assert.deepEqual(whats(park.walk(runners[0], [stand.x - 1, line.z + 6], 300)), [], "다시 외치는 동안에는 간다");
  park.wait(park.game.until - park.now);
  park.wait(R.darumaLookMaxMs - 100);
  assert.equal(park.game.phase, "look");
  assert.deepEqual(whats(park.wait(100)), [["chant", it, null]], "4초를 보면 저절로 다시 외친다");
});

test("끊었다: 잡히지 않은 손님이 술래가 외치는 동안 술래의 등에 몸이 닿으면(0.9 m에 여유 0.8 m) 달린 쪽이 이긴다. 멀리서도, 보는 동안에도, 잡힌 손님도, 술래도 못 끊는다", () => {
  const park = field({ ...four, watcher1: by(1, -1) });
  const { it, runners } = park.look(Object.keys(four));
  const [first, second] = runners;
  assert.deepEqual(whats(park.walk(second, by(2, -4))), [["moved", second, "step"]]);
  park.play(it, "daruma_turn", { wait: 900 });
  assert.equal(park.game.phase, "chant");
  assert.equal(park.refusal(park.play(first, "daruma_touch", { wait: 100 })), "far", "술래까지 가야 한다");
  const reach = R.darumaTouchReach + R.darumaSlack;
  assert.deepEqual([R.darumaTouchReach, R.darumaSlack, DARUMA.touchReach, DARUMA.slack], [0.9, 0.8, 0.9, 0.8], "몸이 닿는 거리와 늦게 닿는 걸음의 여유는 방의 규칙이다");
  park.walk(first, [stand.x, stand.z - reach - 0.1]);
  assert.equal(park.refusal(park.play(first, "daruma_touch", { wait: 50 })), "far", "여유를 넘는 거리에서는 닿은 것이 아니다");
  park.walk(first, [stand.x, stand.z - reach + 0.05]);
  assert.equal(park.refusal(park.play(second, "daruma_touch", { wait: 50 })), "caught", "잡힌 손님은 끊지 못한다");
  assert.equal(park.refusal(park.play(it, "daruma_touch", { wait: 50 })), "notRunner");
  assert.equal(park.refusal(park.play("watcher1", "daruma_touch", { wait: 50 })), "notRunner", "끼지 않은 손님");
  park.wait(park.game.until - park.now);
  park.wait(R.darumaGraceMs);
  assert.equal(park.refusal(park.play(first, "daruma_touch", { wait: 100 })), "looking", "술래가 보는 동안에는 못 끊는다");
  assert.deepEqual(park.game.caught, [second], "가만히 서서 누른 것은 움직인 것이 아니다");
  park.play(it, "daruma_turn", { wait: 900 });
  const won = park.play(first, "daruma_touch", { wait: 300 });
  assert.deepEqual(won, [{ kind: "game", id: it, t: park.now, game: "daruma", what: "over", winner: "runners", why: "touch", by: first, it, players: Object.keys(four), out: [second] }], "칸에 있던 손님이 누구였는지도 간다: 화면이 그들을 풀어 준다");
  assert.deepEqual([park.game.phase, park.game.result, running(park.game)], ["over", { winner: "runners", why: "touch", by: first }, false]);
  park.walk(it, by(3, -3));
  park.walk(second, by(-3, -3));
  assert.deepEqual([park.at(it), park.at(second)], [by(3, -3), by(-3, -3)], "끝나면 술래도 잡힌 손님도 풀린다");
  assert.equal(park.refusal(park.play("watcher1", "daruma")), "running", "결과가 떠 있는 동안은 새로 열지 못한다");
  park.wait(R.gameOverMs);
  assert.equal(park.game, null);
  assert.equal(park.play("watcher1", "daruma")[0].what, "gather");
});

test("끝: 달리는 손님이 모두 잡히면 술래가 이긴다", () => {
  const park = field(three);
  const { it, runners } = park.look();
  park.walk(runners[0], by(3, -5));
  const ended = park.play(runners[1], "jump", { pick: 2, wait: 100 });
  assert.deepEqual(whats(ended), [["moved", runners[1], "jump"], ["over", it, "caught"]]);
  assert.deepEqual([park.game.phase, park.game.result, park.game.caught], ["over", { winner: "it", why: "caught" }, runners]);
});

test("끝: 첫 외침부터 2분이 지나도록 아무도 닿지 못하면 술래가 이긴다", () => {
  const park = field(three);
  const { it } = park.chant();
  const { endsAt } = park.game;
  assert.equal(endsAt, park.now + R.darumaRoundMs);
  park.wait(R.darumaRoundMs - 1000);
  assert.ok(["chant", "look"].includes(park.game.phase), "그동안 외침과 돌아봄이 저절로 되풀이된다");
  assert.equal(park.game.endsAt, endsAt);
  const ended = park.wait(1000);
  assert.deepEqual(ended.at(-1), { kind: "game", id: it, t: park.now, game: "daruma", what: "over", winner: "it", why: "time", it, players: Object.keys(three), out: [] });
});

test("나가기: 준비하는 동안 달릴 손님이 빠지면 판은 이어지고, 술래가 빠지면 없던 일이 되어 묶였던 발이 풀린다", () => {
  const park = field(four);
  const ids = Object.keys(four);
  const { it, runners } = park.ready(ids);
  assert.deepEqual(whats(park.quit(runners[0])), [["leave", runners[0], 3]]);
  assert.deepEqual([park.game.phase, park.game.players], ["ready", ids.filter((id) => id !== runners[0])]);
  assert.equal(park.refusal(park.play(runners[0], "daruma")), "far");
  park.walk(runners[0], by(0.5, -1));
  assert.equal(park.refusal(park.play(runners[0], "daruma")), "running", "벌어진 판에는 다시 끼지 못한다");
  assert.deepEqual(whats(park.quit(it)), [["leave", it, 2], ["off", null, "it"]]);
  assert.deepEqual(park.told("off").at(-1).players, [runners[1], runners[2]]);
  assert.equal(park.game, null);
  park.walk(it, by(4, -4));
  assert.deepEqual(park.at(it), by(4, -4), "나간 술래는 걸어 나간다");
});

test("나가기: 외치는 동안 달리던 손님이 방을 나가거나 띠의 나가기를 누르면 빠지고, 마지막 손님이 빠지면 없던 일이 된다", () => {
  const park = field(four);
  const { it, runners } = park.chant(Object.keys(four));
  assert.deepEqual(whats(park.leave(runners[0])), [["leave", runners[0], 3]]);
  assert.equal(park.game.phase, "chant");
  // A runner cannot walk back to the cart while the game runs: they leave by the band's 나가기.
  park.walk(runners[1], [stoolSpots[0].x, 1.9]);
  assert.deepEqual([park.guest(runners[1]).z, park.guest(runners[1]).stool], [ground.minZ, null], "포장마차로는 걸어가지 못한다");
  assert.deepEqual(whats(park.quit(runners[1])), [["leave", runners[1], 2]]);
  assert.deepEqual(park.game.players.slice().sort(), [it, runners[2]].sort());
  assert.deepEqual(whats(park.quit(runners[2])), [["leave", runners[2], 1], ["off", null, "few"]]);
  assert.equal(park.game, null);
});

test("나가기: 보는 동안 잡힌 손님이 빠지면 칸에서 걸어 나오고, 남은 손님이 모두 잡혀 있으면 술래가 이기며, 술래가 빠지면 잡힌 손님이 풀린다", () => {
  const park = field(four);
  const { it, runners } = park.look(Object.keys(four));
  const [first, second, third] = runners;
  park.walk(first, by(2, -5));
  park.walk(second, by(-2, -5));
  assert.deepEqual(park.game.caught, [first, second]);
  assert.deepEqual(whats(park.quit(first)), [["leave", first, 3]]);
  assert.deepEqual([park.game.caught, park.game.phase], [[second], "look"]);
  park.walk(first, by(5, -5));
  assert.deepEqual(park.at(first), by(5, -5), "빠진 손님은 칸에서 걸어 나온다");
  // The last free runner leaves: everyone who is left is caught.
  assert.deepEqual(whats(park.quit(third)), [["leave", third, 2], ["over", it, "caught"]]);
  assert.deepEqual(park.game.result, { winner: "it", why: "caught" });
  const other = field(three);
  const round = other.look();
  other.walk(round.runners[0], by(2, -5));
  assert.deepEqual(whats(other.quit(round.it)), [["leave", round.it, 2], ["off", null, "it"]]);
  other.walk(round.runners[0], by(-4, -6));
  assert.deepEqual(other.at(round.runners[0]), by(-4, -6), "술래가 떠나면 칸도 없다");
});

test("스냅숏: 늦게 온 손님도 지금의 판을 읽고, 놀이 중인 손님에게는 하이파이브를 청하지 못하며, 깡통은 이 놀이의 것이 아니다", () => {
  const park = field(three);
  const { it, runners } = park.look();
  park.walk(runners[0], by(1, -6));
  park.join("latelate", by(1.2, -6));
  const seen = park.game;
  assert.deepEqual(
    { kind: seen.kind, phase: seen.phase, it: seen.it, caught: seen.caught, players: seen.players, until: seen.until, endsAt: seen.endsAt },
    { kind: "daruma", phase: "look", it, caught: [runners[0]], players: Object.keys(three), until: seen.since + R.darumaLookMaxMs, endsAt: seen.endsAt },
  );
  assert.equal(roleIn(seen, "latelate"), null);
  assert.equal(park.refusal(park.play("latelate", "highfive", { target: runners[1] })), "playing");
  assert.equal(park.refusal(park.play("latelate", "daruma")), "far");
  // A message of a page from before this game still parses as it did, and one it never sends is still refused.
  assert.equal(parseClientMessage(JSON.stringify({ type: "game", action: "leave" })).ok, true);
  assert.equal(parseClientMessage(JSON.stringify({ type: "game", action: "turn" })).ok, false, "돌아보기는 놀이 표의 종류로 간다");
});

test("울타리: 판이 벌어진 동안 달리는 손님은 공원 밖 골목으로 걸어 나가지 못하고, 구경하는 손님은 드나들며, 모으는 사이 밖으로 나가 있던 손님은 공원 안에 세워진다", () => {
  const alley = [8.8, 30.8];
  const onGround = ({ x, z }) => x >= ground.minX && x <= ground.maxX && z >= ground.minZ && z <= ground.maxZ;
  assert.ok(onStreet(...alley) && !onGround({ x: alley[0], z: alley[1] }), "공원 문 밖 샛길은 걸을 수 있는 땅이다");
  assert.deepEqual(ground, world.park.keidoro.ground, "놀이터는 케이도로와 같은, 울타리 안의 공원 전체다");
  const park = field({ ...three, watcher1: by(5, -5) });
  const { it, runners } = park.chant();
  park.walk(runners[0], alley);
  assert.deepEqual(park.at(runners[0]), [alley[0], ground.minZ], "외치는 동안 골목으로 가려던 손님은 공원 문턱에서 멈춘다");
  park.walk("watcher1", alley);
  assert.deepEqual(park.at("watcher1"), alley, "끼지 않은 손님은 나간다");
  park.quit(runners[0]);
  park.walk(runners[0], alley);
  assert.deepEqual(park.at(runners[0]), alley, "빠진 손님은 공원 밖으로도 나간다");
  park.walk(runners[1], by(0.4, -1));
  assert.deepEqual(whats(park.play(runners[1], "daruma_touch")).map(([what]) => what), ["over"]);
  for (const id of [it, runners[1]]) {
    park.walk(id, alley);
    assert.deepEqual(park.at(id), alley, "결과가 뜨면 다시 나갈 수 있다");
  }

  const walker = Object.keys(three)[1];
  for (const want of ["runner", "it"]) {
    let found = null;
    for (let late = 0; late < 40 && !found; late += 1) {
      const q = field(three);
      q.wait(late);
      for (const id of Object.keys(three)) q.play(id, "daruma");
      q.walk(walker, alley);
      assert.deepEqual(q.at(walker), alley, "모으는 동안에는 어디든 간다");
      const start = q.begin().find((event) => event.what === "start");
      if (roleIn(q.game, walker) === want) found = { q, start };
    }
    assert.ok(found, `밖에 나가 있던 손님이 ${want}이 되는 판`);
    if (want === "runner") assert.deepEqual([found.start.stood, found.q.at(walker)], [[walker], [alley[0], ground.minZ]], "달릴 손님은 문 안쪽에 세워지고, 제 화면도 그렇게 듣는다");
    else assert.deepEqual([found.start.stood, found.q.at(walker)], [[], [stand.x, stand.z]], "술래는 어차피 기둥 곁에 선다");
  }

  // During the gathering nothing holds a player: one who walks back to the cart and sits down is out of it.
  const cart = field(three);
  for (const id of Object.keys(three)) cart.play(id, "daruma");
  cart.walk("minamina", [stoolSpots[0].x, 1.9]);
  const sat = reduce(cart.room, { type: "act", id: "minamina", action: "sit", stool: 0 }, cart.now);
  assert.deepEqual(whats(sat), [["leave", "minamina", 2]], "모으는 동안 의자에 앉은 손님은 빠진다");
});

test("다시 모으기: 연 손님이 돌아보는 판을 되돌리면 술래도 잡힌 손님도 외침도 남지 않고, 묶인 발과 칸이 풀리며, 결과가 뜬 뒤에도 한 판 더 모은다", () => {
  const park = field(four);
  const ids = Object.keys(four);
  const { it, runners } = park.look();
  park.walk(runners[0], [stand.x - 1, line.z + 5]);
  assert.deepEqual([park.game.phase, park.game.caught], ["look", [runners[0]]]);
  const host = park.game.by;
  const other = ids.find((id) => id !== host);
  assert.deepEqual(park.host(other, "regather"), [], "연 손님이 아니면");
  const told = park.host(host, "regather");
  assert.deepEqual(told, [{ kind: "game", id: host, t: park.now, game: "daruma", what: "regather", again: false, players: ids, out: [runners[0]] }]);
  assert.deepEqual(park.game, { kind: "daruma", phase: "gathering", players: ids, by: host, until: park.now + R.gatherIdleMs }, "판에 남은 것이 없다");
  assert.equal(facingOf(park.game), null);
  for (const id of [it, runners[0]]) {
    park.walk(id, by(3, -6));
    assert.deepEqual(park.at(id), by(3, -6), "묶였던 술래와 칸에 있던 손님이 걸어 나간다");
  }
  park.wait(R.darumaLookMaxMs + R.darumaChantMaxMs);
  assert.deepEqual([park.game.phase, park.told("chant").length], ["gathering", 1], "되돌린 판은 다시 외치지 않는다");
  assert.deepEqual(park.begin().map((event) => event.what), ["start"]);
  assert.deepEqual([park.game.phase, park.game.caught, park.game.endsAt], ["ready", [], undefined]);

  const over = field(four);
  over.chant();
  over.wait(R.darumaRoundMs);
  assert.equal(over.game.phase, "over");
  assert.deepEqual(whats(over.host(over.game.by, "regather")), [["regather", over.game.by, null]]);
  assert.deepEqual(over.game, { kind: "daruma", phase: "gathering", players: ids, by: "haruharu", until: over.now + R.gatherIdleMs });
});
