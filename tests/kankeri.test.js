import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { GAME, playing, running } from "../shared/game.js";
import { KANKERI, penSpot, roleIn } from "../shared/kankeri.js";
import { KICK_CAN, KINDS, LOOSE, looseIn, things } from "../shared/loose.js";
import { inputFor, parseClientMessage, protocolVersion, sendable, toClient, toServer } from "../shared/protocol.js";
import { plays } from "../shared/play.js";
import { createRoom, defaultRules, reduce, snapshot, stoolSpots } from "../shared/room-core.js";
import { onStreet } from "../shared/street.js";

const { world } = JSON.parse(readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"));
const look = { body: "a", scarf: "#c0563f" };
const { circle, pen, post, ground } = KANKERI;
const upright = [0, 0, 0, 1];
const canY = KINDS.kick.half;
/** A place on the field, (dx, dz) metres from the middle of the circle. */
const off = (dx, dz) => [circle.x + dx, circle.z + dz];
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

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
    can: () => looseIn(snapshot(room), KICK_CAN),
    join(id, [x, z]) {
      feed({ type: "join", id, name: id, look, at: { x, z, yaw: 0 } });
    },
    walk: (id, [x, z], wait = 100) => feed({ type: "move", id, x, z, yaw: 0, moving: false }, wait),
    leave: (id) => feed({ type: "leave", id }),
    wait: (ms) => feed({ type: "tick" }, ms),
    /** The host starts the gathering and the beat goes by: the events of the game beginning. */
    begin() {
      feed({ type: "game", id: room.game.by, action: "start" });
      return kit.wait(room.rules.gameStartMs);
    },
    /** A play of the table, as the page's message would arrive; the events it made. */
    play(id, kind, target, { wait = 600, pick } = {}) {
      const parsed = parseClientMessage(JSON.stringify(toServer.play(kind, { ...(target ? { target } : null), pick })));
      assert.equal(parsed.ok, true, parsed.code);
      return feed({ type: "play", id, ...parsed.msg }, wait);
    },
    /** The page of guest `by` says the can is at (dx, dz) from the middle of the circle. */
    roll(by, [dx, dz], { rest = false, wait = 80 } = {}) {
      const at = [circle.x + dx, canY, circle.z + dz];
      return feed({ type: "loose", id: by, thing: KICK_CAN, at, rot: upright, ...(rest ? { rest: true } : {}) }, wait);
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
    /** Three at the circle open a game and it begins: { it, hiders } once the 술래 has counted. */
    hunt(ids = ["haruharu", "minamina", "dongdong"]) {
      for (const id of ids) kit.play(id, "kankeri");
      kit.begin();
      const { it } = kit.game;
      const hiders = ids.filter((id) => id !== it);
      hiders.forEach((id, n) => kit.walk(id, off(4 + n, -3)));
      kit.wait(room.rules.kankeriCountMs);
      assert.equal(kit.game.phase, "hunting");
      return { it, hiders };
    },
    /** The 술래 keeps their eyes on a hider for the time it takes and calls them out; the events of the call. */
    call(it, id) {
      kit.play(it, "kankeri_aim", id);
      return kit.play(it, "kankeri_find", id);
    },
    /** The 술래 calls a hider out and runs into the can. */
    catch(it, id) {
      kit.walk(it, off(2, -3));
      kit.call(it, id);
      kit.walk(it, off(0, -0.6));
      return kit.play(it, "kankeri_step");
    },
  };
  for (const [id, spot] of Object.entries(spots)) kit.join(id, spot);
  return kit;
}

const three = { haruharu: off(1, 0.5), minamina: off(-1, 0.5), dongdong: off(0, -1) };

test("깡통과 원: 깡통은 운동장 한가운데 원 안에 서 있고, 우리는 원 옆 운동장 위에 있다", () => {
  const { field: ground, spots } = world.park;
  assert.deepEqual([circle.x, circle.z], [spots.field[0], spots.field[2]]);
  assert.deepEqual(things[KICK_CAN], { kind: "kick", at: [circle.x, canY, circle.z], rot: upright });
  assert.ok(KINDS.kick.radius > KINDS.can.radius * 1.5, "음료 캔보다 크다");
  for (const [x, z] of [[pen.minX, pen.minZ], [pen.maxX, pen.maxZ], [circle.x - circle.radius, circle.z], [circle.x + circle.radius, circle.z]])
    assert.ok(x > ground.minX && x < ground.maxX && z > ground.minZ && z < ground.maxZ && onStreet(x, z));
  assert.ok(far(post, circle) < KANKERI.stepReach && far(post, circle) > KINDS.kick.radius + 0.3, "술래는 깡통 곁에 서서 센다");
  const spots9 = Array.from({ length: GAME.max - 1 }, (_, n) => penSpot(n));
  for (const [n, spot] of spots9.entries()) {
    assert.ok(spot.x > pen.minX && spot.x < pen.maxX && spot.z > pen.minZ && spot.z < pen.maxZ, `우리의 ${n}번째 자리`);
    assert.ok(spots9.every((other) => other === spot || far(other, spot) > 0.4), "서로 겹치지 않는다");
  }
  assert.ok(sendable(plays).includes("kankeri"), "방이 받는 놀이로 인사에 실린다");
});

test("모으기: 한 손님이 원에서 열면 방의 모두가 듣고, 원에 온 손님은 끼고, 멀리 선 손님은 못 낀다", () => {
  const park = field({ ...three, awayaway: off(6, 6) });
  assert.equal(park.game, null);
  const opened = park.play("haruharu", "kankeri");
  assert.deepEqual(opened, [{ kind: "game", id: "haruharu", t: park.now, game: "kankeri", what: "gather", until: park.now + defaultRules.gatherIdleMs }]);
  assert.equal("only" in opened[0], false, "방의 모두에게 간다");
  assert.deepEqual(park.game, { kind: "kankeri", phase: "gathering", players: ["haruharu"], by: "haruharu", until: park.now + 120_000 });
  assert.equal(running(park.game), false);
  assert.equal(park.refusal(park.play("awayaway", "kankeri")), "far");
  assert.deepEqual(park.play("minamina", "kankeri").map((event) => [event.what, event.id, event.count]), [["join", "minamina", 2]]);
  assert.equal(park.refusal(park.play("minamina", "kankeri")), "joined", "이미 낀 손님");
  assert.deepEqual(park.game.players, ["haruharu", "minamina"]);
  assert.equal(roleIn(park.game, "minamina"), "player");
});

test("모으기: 저절로 시작하지 않는다. 아무도 끼거나 나가지 않은 채 2분이 지나면 접히고, 끼거나 나가면 그 2분을 다시 센다", () => {
  const idle = defaultRules.gatherIdleMs;
  assert.deepEqual([idle, GAME.idleMs, "gatherMs" in defaultRules], [120_000, 120_000, false]);
  const park = field(three);
  park.play("haruharu", "kankeri");
  assert.equal(park.refusal(park.play("haruharu", "kankeri")), "alone", "혼자서는 시작하지 못한다");
  park.play("minamina", "kankeri");
  park.wait(20_000);
  assert.deepEqual([park.game.phase, park.game.players, park.told("start")], ["gathering", ["haruharu", "minamina"], []], "예전의 20초가 지나도 둘이 모인 판은 시작하지 않는다");
  park.wait(80_000);
  park.play("dongdong", "kankeri");
  assert.equal(park.game.until, park.now + idle, "끼면 접히는 때가 미뤄진다");
  park.wait(idle - 1000);
  park.quit("dongdong");
  assert.equal(park.game.until, park.now + idle, "나가도 미뤄진다");
  park.wait(idle - 200);
  assert.equal(park.game.phase, "gathering");
  const ended = park.wait(200);
  assert.deepEqual(ended, [{ kind: "game", id: null, t: park.now, game: "kankeri", what: "off", why: "idle", players: ["haruharu", "minamina"], begun: false }]);
  assert.equal(park.game, null);
  assert.equal("game" in park.view, false, "놀이가 없으면 스냅숏에 한 글자도 싣지 않는다");
  assert.equal(park.play("minamina", "kankeri")[0].what, "gather");
});

test("모으기: 모으던 손님이 나가면 다음 손님이 이어받고, 마지막 손님이 나가면 끝난다", () => {
  const park = field(three);
  park.play("haruharu", "kankeri");
  park.play("minamina", "kankeri");
  park.leave("haruharu");
  assert.deepEqual([park.game.players, park.game.by], [["minamina"], "minamina"]);
  park.leave("minamina");
  assert.equal(park.game, null);
  assert.equal(park.told("off").at(-1).why, "few");
});

test("시작: 둘 이상이 모이면 방이 그중 하나를 술래로 뽑고, 술래는 깡통 곁에서 열을 세는 동안 움직이지 못한다", () => {
  const park = field({ ...three, watcher1: off(5, 5) });
  for (const id of ["haruharu", "minamina", "dongdong"]) park.play(id, "kankeri");
  const begun = park.begin();
  const { it, until } = park.game;
  assert.ok(["haruharu", "minamina", "dongdong"].includes(it), "술래는 낀 손님 가운데 하나다");
  assert.deepEqual(begun, [{ kind: "game", id: it, t: park.now, game: "kankeri", what: "start", it, players: ["haruharu", "minamina", "dongdong"], until, stood: [] }]);
  assert.equal(until, park.now + defaultRules.kankeriCountMs, "모두가 세는 시간을 본다");
  assert.deepEqual([park.game.phase, roleIn(park.game, it), running(park.game)], ["counting", "it", true]);
  assert.deepEqual([park.guest(it).x, park.guest(it).z], [post.x, post.z]);
  park.walk(it, off(5, 0));
  assert.deepEqual([park.guest(it).x, park.guest(it).z, park.guest(it).moving], [post.x, post.z, false], "눈을 감은 술래의 발은 떨어지지 않는다");
  const hider = ["haruharu", "minamina", "dongdong"].find((id) => id !== it);
  park.walk(hider, off(6, -4));
  assert.deepEqual([park.guest(hider).x, park.guest(hider).z], off(6, -4), "나머지는 달아난다");
  park.wait(defaultRules.kankeriCountMs - 300);
  assert.equal(park.game.phase, "counting");
  const hunt = park.wait(300);
  assert.deepEqual(hunt.map((event) => [event.what, event.id, event.endsAt]), [["hunt", it, park.now + defaultRules.kankeriRoundMs]]);
  assert.deepEqual([park.game.phase, park.game.endsAt, "until" in park.game], ["hunting", park.now + 180_000, false]);
  park.walk(it, off(3, 0));
  assert.deepEqual([park.guest(it).x, park.guest(it).z], off(3, 0), "다 세면 술래가 찾으러 간다");
  assert.equal(roleIn(park.game, "watcher1"), null, "끼지 않은 손님은 놀이 밖이다");
});

test("시작: 연 손님이 시작을 누르면 3초 뒤에 벌어지고, 그 3초 동안에도 끼고 나갈 수 있다", () => {
  const beat = defaultRules.gameStartMs;
  assert.deepEqual([beat, GAME.startMs], [3000, 3000]);
  const park = field(four);
  park.play("haruharu", "kankeri");
  assert.deepEqual(park.host("haruharu", "start"), [], "혼자서는 시작하지 못한다");
  park.play("minamina", "kankeri");
  assert.deepEqual(park.host("minamina", "start"), [], "연 손님이 아니면 시작하지 못한다");
  assert.equal("startsAt" in park.game, false);
  const pressed = park.play("haruharu", "kankeri");
  const startsAt = park.now + beat;
  assert.deepEqual(pressed, [{ kind: "game", id: "haruharu", t: park.now, game: "kankeri", what: "starting", startsAt }]);
  assert.deepEqual([park.game.phase, park.game.startsAt, running(park.game)], ["gathering", startsAt, false], "세는 동안은 아직 모으는 판이다");
  assert.deepEqual(park.host("haruharu", "start"), [], "두 번 누른다고 다시 세지 않는다");
  assert.equal(park.refusal(park.play("haruharu", "kankeri")), "starting");
  assert.deepEqual(whats(park.play("dongdong", "kankeri")), [["join", "dongdong", 3]], "1초 늦은 손님도 낀다");
  assert.deepEqual(whats(park.quit("minamina")), [["leave", "minamina", 2]], "둘이 남으면 세던 것은 그대로다");
  assert.equal(park.game.startsAt, startsAt);
  park.wait(startsAt - park.now - 100);
  assert.equal(park.game.phase, "gathering");
  const begun = park.wait(100);
  assert.deepEqual(begun.map((event) => [event.what, event.players]), [["start", ["haruharu", "dongdong"]]]);
  assert.deepEqual([park.game.phase, "startsAt" in park.game], ["counting", false]);
  assert.equal(park.refusal(park.play("yunayuna", "kankeri")), "running", "시작한 판에는 끼지 못한다");

  const band = field(three);
  band.play("haruharu", "kankeri");
  band.play("minamina", "kankeri");
  assert.deepEqual(whats(band.host("haruharu", "start")), [["starting", "haruharu", null]], "띠의 시작도 같은 일이다");
});

test("시작: 세는 3초 사이에 둘보다 적어지면 멈추고, 다시 모으는 판이 된다", () => {
  const park = field(three);
  park.play("haruharu", "kankeri");
  park.play("minamina", "kankeri");
  park.host("haruharu", "start");
  const left = park.quit("minamina");
  assert.deepEqual(left, [{ kind: "game", id: "minamina", t: park.now, game: "kankeri", what: "leave", count: 1, stopped: true }]);
  assert.deepEqual([park.game.phase, "startsAt" in park.game, park.game.until], ["gathering", false, park.now + defaultRules.gatherIdleMs]);
  park.wait(defaultRules.gameStartMs * 2);
  assert.deepEqual([park.game.phase, park.told("start"), park.told("off")], ["gathering", [], []], "시작하지도 접히지도 않는다");
  park.play("minamina", "kankeri");
  park.host("haruharu", "start");
  assert.deepEqual(park.wait(defaultRules.gameStartMs).map((event) => event.what), ["start"], "다시 모이면 다시 시작한다");

  const host = field(three);
  for (const id of Object.keys(three)) host.play(id, "kankeri");
  host.host("haruharu", "start");
  assert.deepEqual(whats(host.quit("haruharu")), [["leave", "haruharu", 2]]);
  assert.deepEqual([host.game.by, typeof host.game.startsAt], ["minamina", "number"], "세는 동안 연 손님이 나가도 둘이 남으면 그대로 시작하고, 판은 다음 손님의 것이다");
  assert.deepEqual(host.wait(defaultRules.gameStartMs).map((event) => event.what), ["start"]);
});

test("찾았다: 술래가 8 m 안의 손님을 부르는 것만으로는 잡히지 않고, 술래가 먼저 깡통을 밟아야 잡혀 우리에 선다", () => {
  const park = field(three);
  const { it, hiders } = park.hunt();
  const [first, second] = hiders;
  assert.equal(park.refusal(park.play(first, "kankeri_find", second)), "notIt", "술래만 부른다");
  park.walk(first, off(7, 6));
  park.walk(it, off(0, -2));
  assert.equal(park.refusal(park.play(it, "kankeri_aim", first)), "far", "8 m 밖은 바라봐도 소용없다");
  assert.equal(park.refusal(park.play(it, "kankeri_find", first)), "far", "8 m 밖");
  assert.equal(park.refusal(park.play(it, "kankeri_step")), "nobody", "부른 손님이 없다");
  park.walk(it, off(1, 1));
  assert.equal(park.refusal(park.play(it, "kankeri_find", first)), "noAim", "바라보지 않고는 부르지 못한다");
  assert.deepEqual(park.call(it, first).map((event) => [event.what, event.id, event.to]), [["found", it, first]]);
  assert.deepEqual([park.game.phase, park.game.found, park.game.caught], ["racing", [first], []]);
  assert.equal(roleIn(park.game, first), "found");
  assert.equal(park.refusal(park.play(it, "kankeri_find", first)), "found", "두 번 부르지 않는다");
  park.walk(first, off(6, 5));
  assert.deepEqual([park.guest(first).x, park.guest(first).z], off(6, 5), "불린 손님은 아직 뛸 수 있다");
  park.walk(it, off(2, 2));
  assert.equal(park.refusal(park.play(it, "kankeri_step")), "far", "깡통까지 돌아가야 한다");
  park.walk(it, off(0.3, -0.5));
  const stepped = park.play(it, "kankeri_step");
  assert.deepEqual(stepped.map((event) => [event.what, event.id, event.caught]), [["caught", it, [first]]]);
  assert.deepEqual([park.game.phase, park.game.found, park.game.caught], ["hunting", [], [first]]);
  const spot = penSpot(0);
  assert.deepEqual([park.guest(first).x, park.guest(first).z], [spot.x, spot.z], "잡힌 손님은 우리에 선다");
  park.walk(first, off(6, 5));
  const held = park.guest(first);
  assert.ok(held.x <= pen.maxX && held.x >= pen.minX && held.z <= pen.maxZ && held.z >= pen.minZ, "우리 밖으로 걸어 나가지 못한다");
  assert.equal(park.refusal(park.play(it, "kankeri_step")), "nobody", "부른 손님이 없으면 밟아도 아무 일 없다");
  assert.equal(park.refusal(park.play(it, "kankeri_find", first)), "caught");
  assert.equal(roleIn(park.game, second), "hider");
});

test("깡통 차기: 잡히지 않은 손님이 깡통을 원 밖으로 차면 잡힌 손님이 모두 풀려나고, 술래는 원에서 다섯을 다시 센다", () => {
  const park = field(three);
  const { it, hiders } = park.hunt();
  const [first, second] = hiders;
  park.catch(it, first);
  assert.deepEqual(park.game.caught, [first]);
  park.walk(it, off(5, 3));
  park.walk(second, off(0.4, 0));
  assert.deepEqual(park.roll(second, [-0.6, 0]), [], "원 안에서 구르는 동안은 아무 일도 없다");
  assert.equal(park.game.phase, "hunting");
  const kicked = park.roll(second, [-circle.radius - 0.2, 0]);
  assert.deepEqual(kicked, [{ kind: "game", id: second, t: park.now, game: "kankeri", what: "kicked", freed: [first], until: park.now + defaultRules.kankeriRecountMs }]);
  assert.deepEqual([park.game.phase, park.game.caught, park.game.found], ["recount", [], []]);
  assert.deepEqual([park.guest(it).x, park.guest(it).z], [post.x, post.z], "술래는 원으로 돌아와 있다");
  park.walk(first, off(6, 5));
  assert.deepEqual([park.guest(first).x, park.guest(first).z], off(6, 5), "풀려난 손님은 달아난다");
  park.walk(it, off(4, 4));
  assert.deepEqual([park.guest(it).x, park.guest(it).z], [post.x, post.z], "세는 동안 술래는 움직이지 못한다");
  assert.equal(park.can().owner, second, "찬 깡통은 모두의 화면에서 날아간다");
  park.roll(second, [-4, 0.5]);
  park.roll(second, [-4.6, 0.6], { rest: true });
  assert.deepEqual([park.can().at, park.can().owner, park.can().back], [[circle.x, canY, circle.z], null, 1], "멈춘 깡통은 원으로 돌아와 선다");
  park.wait(defaultRules.kankeriRecountMs - 500);
  assert.equal(park.game.phase, "recount");
  const again = park.wait(500);
  assert.deepEqual(again.map((event) => [event.what, event.again]), [["hunt", true]]);
  assert.equal(park.game.phase, "hunting");
});

test("깡통 차기: 불린 손님도 술래보다 먼저 차면 잡히지 않는다", () => {
  const park = field(three);
  const { it, hiders } = park.hunt();
  park.walk(it, off(3, -3));
  park.call(it, hiders[0]);
  park.walk(hiders[0], off(0.4, 0));
  assert.equal(park.roll(hiders[0], [-2, 0])[0].what, "kicked");
  park.walk(it, off(0, -0.5));
  assert.equal(park.refusal(park.play(it, "kankeri_step")), "noHunt", "차인 뒤에 밟아도 늦었다");
  assert.deepEqual([park.game.found, park.game.caught], [[], []]);
});

test("깡통 차기: 술래의 발에 채인 것, 잡힌 손님이 찬 것, 놀이 밖 손님이 찬 것은 아무도 풀어 주지 않고 깡통만 원으로 돌아온다", () => {
  const park = field({ ...three, watcher1: off(2, 0) });
  const { it, hiders } = park.hunt();
  park.catch(it, hiders[0]);
  for (const [n, by] of [it, hiders[0], "watcher1"].entries()) {
    park.wait(LOOSE.backMs + 100);
    assert.deepEqual(park.roll(by, [2, 0.3]), [], by);
    assert.deepEqual([park.game.phase, park.game.caught], ["hunting", [hiders[0]]], by);
    assert.deepEqual([park.can().at, park.can().owner, park.can().back], [[circle.x, canY, circle.z], null, n + 1], "깡통은 원 안에 다시 선다");
    assert.deepEqual(park.roll(by, [2.4, 0.3]), []);
    assert.equal(park.can().back, n + 1, "방이 막 돌려놓은 깡통은 잠깐 누구의 말도 듣지 않는다");
  }
  // Nor does a nudge inside the circle make the can the 술래's to keep from a hider's foot.
  park.wait(LOOSE.backMs + 100);
  park.roll(it, [0.4, 0.1]);
  assert.deepEqual([park.can().at, park.can().owner], [[circle.x, canY, circle.z], null]);
  park.wait(LOOSE.backMs + 100);
  assert.equal(park.roll(hiders[1], [-2, 0])[0].what, "kicked", "숨은 손님은 언제든 찬다");
  assert.equal(park.told("kicked").length, 1);
});

test("깡통 차기: 술래가 처음 세는 동안에는 누구도 깡통을 원 밖으로 내보내지 못한다", () => {
  const park = field(three);
  for (const id of ["haruharu", "minamina", "dongdong"]) park.play(id, "kankeri");
  park.begin();
  const hider = ["haruharu", "minamina", "dongdong"].find((id) => id !== park.game.it);
  assert.deepEqual(park.roll(hider, [2, 0]), []);
  assert.deepEqual([park.game.phase, park.can().at], ["counting", [circle.x, canY, circle.z]]);
});

test("끝: 모두 잡히면 술래가 이기고, 결과는 모두에게 가며, 잠시 뒤에는 놀이가 없다", () => {
  const park = field({ ...three, watcher1: off(5, 5) });
  const { it, hiders } = park.hunt();
  park.catch(it, hiders[0]);
  park.walk(it, off(2, -3));
  park.call(it, hiders[1]);
  park.walk(it, off(0, -0.6));
  const ended = park.play(it, "kankeri_step");
  assert.deepEqual(ended.map((event) => event.what), ["caught", "over"]);
  assert.deepEqual(ended[1], { kind: "game", id: it, t: park.now, game: "kankeri", what: "over", winner: "it", why: "caught", it, players: ["haruharu", "minamina", "dongdong"], out: hiders }, "우리에 있던 손님이 누구였는지도 간다: 화면이 그들을 풀어 준다");
  assert.deepEqual([park.game.phase, park.game.result, park.game.until], ["over", { winner: "it", why: "caught" }, park.now + defaultRules.gameOverMs]);
  assert.equal(running(park.game), false);
  park.walk(hiders[0], off(6, 5));
  assert.deepEqual([park.guest(hiders[0]).x, park.guest(hiders[0]).z], off(6, 5), "끝나면 우리에서 나온다");
  assert.equal(park.refusal(park.play("watcher1", "kankeri")), "far");
  park.walk("watcher1", off(1, 1));
  assert.equal(park.refusal(park.play("watcher1", "kankeri")), "running", "결과가 떠 있는 동안은 새로 열지 못한다");
  park.wait(defaultRules.gameOverMs);
  assert.equal(park.game, null);
  assert.equal(park.play("watcher1", "kankeri")[0].what, "gather", "그다음에는 누구든 다시 연다");
});

test("끝: 3분을 버티면 숨은 쪽이 이긴다", () => {
  const park = field(three);
  const { it, hiders } = park.hunt();
  park.catch(it, hiders[0]);
  park.wait(defaultRules.kankeriRoundMs - 5000);
  assert.equal(park.game.phase, "hunting");
  const ended = park.wait(5000);
  assert.deepEqual(ended.map((event) => [event.what, event.winner, event.why]), [["over", "hiders", "time"]]);
  assert.deepEqual(park.game.result, { winner: "hiders", why: "time" });
});

test("나가기: 숨은 손님이 방을 나가거나 띠의 나가기를 누르면 놀이에서 빠지고, 남은 손님이 모두 잡혀 있으면 술래가 이긴다", () => {
  const park = field({ ...three, yunayuna: off(0.5, 1) });
  const { it, hiders } = park.hunt(["haruharu", "minamina", "dongdong", "yunayuna"]);
  park.catch(it, hiders[0]);
  const left = park.leave(hiders[1]).filter((event) => event.kind === "game");
  assert.deepEqual(left.map((event) => [event.what, event.id, event.count]), [["leave", hiders[1], 3]]);
  assert.deepEqual([park.game.phase, park.game.players.includes(hiders[1])], ["hunting", false]);
  // The last free hider cannot walk back to the cart while the game runs: they leave by the band's 나가기.
  park.walk(hiders[2], [stoolSpots[0].x, 1.9]);
  assert.deepEqual([park.guest(hiders[2]).z, park.guest(hiders[2]).stool], [ground.minZ, null], "포장마차로는 걸어가지 못한다");
  const quit = park.quit(hiders[2]);
  assert.deepEqual(quit.map((event) => [event.what, event.winner]), [["leave", undefined], ["over", "it"]]);
  assert.deepEqual(quit[1].out, [hiders[0]]);
  assert.deepEqual(park.game.players, [it, hiders[0]].sort((a, b) => ["haruharu", "minamina", "dongdong", "yunayuna"].indexOf(a) - ["haruharu", "minamina", "dongdong", "yunayuna"].indexOf(b)));
});

test("나가기: 불린 손님이 나가면 술래는 다시 찾고, 숨은 손님이 하나도 남지 않으면 없던 일이 된다", () => {
  const park = field(three);
  const { it, hiders } = park.hunt();
  park.walk(it, off(3, -3));
  park.call(it, hiders[0]);
  park.leave(hiders[0]);
  assert.deepEqual([park.game.phase, park.game.found], ["hunting", []]);
  const off2 = park.leave(hiders[1]).filter((event) => event.kind === "game");
  assert.deepEqual(off2.map((event) => [event.what, event.id, event.why, event.begun]), [["leave", hiders[1], undefined, undefined], ["off", null, "few", true]]);
  assert.equal(park.game, null);
});

test("나가기: 술래가 나가면 그 판은 없던 일이 되고, 우리에 있던 손님은 풀려난다", () => {
  const park = field(three);
  const { it, hiders } = park.hunt();
  park.catch(it, hiders[0]);
  const gone = park.leave(it).filter((event) => event.kind === "game");
  assert.deepEqual(gone, [
    { kind: "game", id: it, t: park.now, game: "kankeri", what: "leave", count: 2 },
    { kind: "game", id: null, t: park.now, game: "kankeri", what: "off", why: "it", players: hiders.length === 2 ? park.told("off")[0].players : [], begun: true },
  ]);
  assert.equal(park.game, null);
  park.walk(hiders[0], off(6, 5));
  assert.deepEqual([park.guest(hiders[0]).x, park.guest(hiders[0]).z], off(6, 5));
});

const four = { ...three, yunayuna: off(0.5, 1) };
const fourIds = Object.keys(four);
const whats = (events) => events.map((event) => [event.what, event.id, event.count ?? event.why ?? event.winner ?? null]);

test("나가기 버튼: 모으는 동안 낀 손님이 나가면 명단이 줄고, 연 손님이 나가면 다음 손님이 이어받고, 마지막 손님이 나가면 접힌다", () => {
  const park = field(three);
  for (const id of ["haruharu", "minamina", "dongdong"]) park.play(id, "kankeri");
  assert.deepEqual(whats(park.quit("minamina")), [["leave", "minamina", 2]]);
  assert.deepEqual([park.game.phase, park.game.players, park.game.by], ["gathering", ["haruharu", "dongdong"], "haruharu"]);
  assert.equal(roleIn(park.game, "minamina"), null, "이름표의 참가가 사라진다");
  assert.deepEqual(whats(park.quit("haruharu")), [["leave", "haruharu", 1]]);
  assert.deepEqual([park.game.players, park.game.by], [["dongdong"], "dongdong"], "모으기는 남은 손님의 것이 된다");
  assert.deepEqual(whats(park.play("minamina", "kankeri")), [["join", "minamina", 2]], "나간 손님은 모으는 동안 다시 낄 수 있다");
  assert.equal(park.play("dongdong", "kankeri")[0].what, "starting", "이어받은 손님이 시작한다");
  const alone = field(three);
  alone.play("haruharu", "kankeri");
  assert.deepEqual(whats(alone.quit("haruharu")), [["leave", "haruharu", 0], ["off", null, "few"]], "혼자 열었다 나가도 나갔다는 말은 듣는다");
  assert.equal(alone.game, null);
  assert.equal(alone.play("minamina", "kankeri")[0].what, "gather", "그다음에는 누구든 다시 연다");
});

test("나가기 버튼: 술래가 세는 동안 숨을 손님이 나가면 판은 이어지고, 술래가 나가면 없던 일이 되어 묶였던 발이 풀린다", () => {
  const park = field(four);
  for (const id of fourIds) park.play(id, "kankeri");
  park.begin();
  const { it } = park.game;
  const hiders = fourIds.filter((id) => id !== it);
  assert.equal(park.game.phase, "counting");
  assert.deepEqual(whats(park.quit(hiders[0])), [["leave", hiders[0], 3]]);
  assert.deepEqual([park.game.phase, park.game.it, park.game.players], ["counting", it, fourIds.filter((id) => id !== hiders[0])]);
  assert.equal(park.refusal(park.play(hiders[0], "kankeri")), "running", "벌어진 판에는 다시 끼지 못한다");
  park.walk(it, off(5, 5));
  assert.ok(far(park.guest(it), post) < 0.01, "세는 술래는 깡통 곁에 묶여 있다");
  assert.deepEqual(whats(park.quit(it)), [["leave", it, 2], ["off", null, "it"]]);
  assert.deepEqual(park.told("off").at(-1).players, [hiders[1], hiders[2]], "남은 손님이 접힌 것을 듣는다");
  assert.equal(park.game, null);
  park.walk(it, off(5, 5));
  assert.deepEqual([park.guest(it).x, park.guest(it).z], off(5, 5), "나간 술래는 걸어 나간다");
});

test("나가기 버튼: 찾는 동안 불린 손님이 나가면 술래는 다시 찾고, 잡힌 손님이 나가면 우리에서 걸어 나오며, 남은 손님이 모두 잡혀 있으면 술래가 이긴다", () => {
  const park = field(four);
  const { it, hiders } = park.hunt(fourIds);
  park.catch(it, hiders[0]);
  park.walk(it, off(3, -3));
  park.call(it, hiders[1]);
  assert.equal(park.game.phase, "racing");
  assert.deepEqual(whats(park.quit(hiders[1])), [["leave", hiders[1], 3]]);
  assert.deepEqual([park.game.phase, park.game.found, park.game.caught], ["hunting", [], [hiders[0]]]);
  assert.deepEqual(whats(park.quit(hiders[2])), [["leave", hiders[2], 2], ["over", it, "caught"]], "숨은 손님이 하나도 남지 않고 잡힌 손님만 남았다");
  assert.deepEqual(park.game.result, { winner: "it", why: "caught" });
  assert.deepEqual(park.quit(hiders[0]), [], "끝난 판에서 나가는 것은 아무에게도 알리지 않는다");

  const pen2 = field(four);
  const round = pen2.hunt(fourIds);
  pen2.catch(round.it, round.hiders[0]);
  pen2.walk(round.hiders[0], off(6, 5));
  assert.ok(pen2.guest(round.hiders[0]).z <= pen.maxZ, "잡힌 손님은 우리에 있다");
  assert.deepEqual(whats(pen2.quit(round.hiders[0])), [["leave", round.hiders[0], 3]]);
  assert.deepEqual([pen2.game.phase, pen2.game.caught], ["hunting", []]);
  pen2.walk(round.hiders[0], off(6, 5));
  assert.deepEqual([pen2.guest(round.hiders[0]).x, pen2.guest(round.hiders[0]).z], off(6, 5), "나가면 우리가 붙잡지 않는다");
  pen2.quit(round.hiders[1]);
  assert.deepEqual(whats(pen2.quit(round.hiders[2])), [["leave", round.hiders[2], 1], ["off", null, "few"]], "술래만 남으면 없던 일이 된다");
  assert.deepEqual(pen2.told("off").at(-1).players, [round.it]);
  assert.equal(pen2.game, null);
});

test("띠의 키: 놀이에 끼지 않은 손님과 놀이가 없는 방에서는 아무 일도 아니고, 예전 화면이 모르는 메시지 하나의 세 가지 말뿐이다", () => {
  const park = field({ ...three, watcher1: off(5, 5) });
  assert.deepEqual(park.quit("watcher1"), [], "놀이가 없다");
  const { it, hiders } = park.hunt();
  const before = park.game;
  assert.deepEqual(park.quit("watcher1"), [], "구경하는 손님");
  assert.deepEqual(reduce(park.room, { type: "game", id: "nobody00", action: "leave" }, park.now), [], "방에 없는 손님");
  assert.deepEqual(reduce(park.room, { type: "game", id: it, action: "begin" }, park.now), [], "모르는 말은 받지 않는다");
  assert.deepEqual(park.host(it, "start"), [], "벌어진 판은 시작할 것이 없다");
  assert.deepEqual(park.game, before);
  assert.deepEqual(park.game.players.length, hiders.length + 1);
  assert.deepEqual(parseClientMessage(JSON.stringify(toServer.leaveGame())), { ok: true, msg: { type: "game", action: "leave" } });
  assert.deepEqual(parseClientMessage(JSON.stringify(toServer.startGame())), { ok: true, msg: { type: "game", action: "start" } });
  assert.deepEqual(parseClientMessage(JSON.stringify(toServer.regatherGame())), { ok: true, msg: { type: "game", action: "regather" } });
  assert.equal(protocolVersion, 1, "프로토콜 판은 그대로다");
  for (const raw of [{ type: "game" }, { type: "game", action: "begin" }, { type: "game", leave: true }])
    assert.deepEqual(parseClientMessage(JSON.stringify(raw)), { ok: false, code: "game" });
  assert.deepEqual(inputFor.game({ type: "game", action: "leave" }, "g1"), { type: "game", id: "g1", action: "leave" });
});

test("놀이 중인 손님: 하이파이브를 청하지도 받지도 않고, 구경하는 손님끼리는 그대로 한다", () => {
  const park = field({ ...three, araarara: off(4, 4), borabora: off(4.5, 4) });
  const { it, hiders } = park.hunt();
  park.walk(hiders[0], off(4.2, 4.6));
  assert.equal(playing(park.game, hiders[0]), true);
  const asked = park.play("araarara", "highfive", hiders[0]);
  assert.deepEqual([park.refusal(asked), asked[0].of], ["playing", "them"]);
  const asking = park.play(hiders[0], "highfive", "araarara");
  assert.deepEqual([park.refusal(asking), asking[0].of], ["playing", "me"]);
  assert.equal(park.play("araarara", "highfive", "borabora")[0].kind, "requested");
  assert.equal(playing(park.game, "araarara"), false);
  assert.equal(playing(park.game, it), true);
});

test("놀이가 없을 때의 깡통: 누구나 차고, 멈추면 원으로 돌아와 서며, 찬 손님이 말이 없어져도 돌아온다", () => {
  const park = field({ haruharu: off(0.5, 0), minamina: off(3, 3) });
  assert.equal("loose" in park.view, false);
  assert.deepEqual(park.roll("haruharu", [2.5, 0]), []);
  assert.deepEqual([park.can().at, park.can().owner], [[circle.x + 2.5, canY, circle.z], "haruharu"], "원 밖으로도 굴러간다");
  park.roll("haruharu", [3.5, 0.2], { rest: true });
  assert.deepEqual([park.can().at, park.can().rot, park.can().owner, park.can().back], [[circle.x, canY, circle.z], upright, null, 1]);
  park.wait(LOOSE.backMs + 100);
  park.roll("minamina", [1, 1]);
  assert.equal(park.can().owner, "minamina");
  park.wait(LOOSE.ownerMs + 200);
  assert.deepEqual([park.can().at, park.can().owner, park.can().back], [[circle.x, canY, circle.z], null, 2]);
  assert.equal(park.game, null);
});

test("스냅숏: 놀이 한 판은 인사와 상태에 실려, 늦게 온 손님도 누가 술래이고 누가 잡혔는지 읽는다", () => {
  const park = field(three);
  const { it, hiders } = park.hunt();
  park.catch(it, hiders[0]);
  const welcome = toClient.welcome({ id: "latelate", room: "field", rules: park.room.rules, state: park.view });
  assert.deepEqual(welcome.state.game, {
    kind: "kankeri",
    phase: "hunting",
    players: ["haruharu", "minamina", "dongdong"],
    by: "haruharu",
    it,
    endsAt: park.game.endsAt,
    found: [],
    caught: [hiders[0]],
  });
  assert.equal(welcome.v, 1, "프로토콜 판은 그대로다");
  assert.deepEqual(["it", "caught", "hider", null], [it, hiders[0], hiders[1], "latelate"].map((id) => roleIn(welcome.state.game, id)));
  assert.ok(JSON.stringify(welcome.state.game).length < 200);
});

test("울타리: 판이 벌어진 동안 낀 손님은 공원 밖 골목으로 걸어 나가지 못하고, 구경하는 손님은 드나들며, 모으는 사이 밖으로 나가 있던 손님은 공원 안에 세워진다", () => {
  const alley = [8.8, 30.8];
  const onGround = ({ x, z }) => x >= ground.minX && x <= ground.maxX && z >= ground.minZ && z <= ground.maxZ;
  assert.ok(onStreet(...alley) && !onGround({ x: alley[0], z: alley[1] }), "공원 문 밖 샛길은 걸을 수 있는 땅이다");
  assert.deepEqual(ground, world.park.keidoro.ground, "놀이터는 케이도로와 같은, 울타리 안의 공원 전체다");
  const park = field({ ...three, watcher1: off(5, 5) });
  for (const id of Object.keys(three)) park.play(id, "kankeri");
  park.walk("minamina", alley);
  assert.deepEqual([park.guest("minamina").x, park.guest("minamina").z], alley, "모으는 동안에는 어디든 간다");
  park.walk("minamina", off(-1, 0.5));
  park.begin();
  const { it } = park.game;
  const hiders = Object.keys(three).filter((id) => id !== it);
  // While the 술래 counts a hider runs for the alley, and stops at the park's gate.
  park.walk(hiders[0], alley);
  assert.deepEqual([park.guest(hiders[0]).x, park.guest(hiders[0]).z], [alley[0], ground.minZ], "숨으러 가는 손님: 공원 문턱에서 멈춘다");
  park.wait(defaultRules.kankeriCountMs);
  assert.equal(park.game.phase, "hunting");
  for (const id of [it, hiders[1]]) {
    park.walk(id, alley);
    assert.deepEqual([park.guest(id).x, park.guest(id).z], [alley[0], ground.minZ], `${roleIn(park.game, id)}: 공원 문턱에서 멈춘다`);
  }
  park.walk(hiders[1], off(6, 5));
  assert.deepEqual([park.guest(hiders[1]).x, park.guest(hiders[1]).z], off(6, 5), "공원 안에서는 어디든 간다");
  park.walk("watcher1", alley);
  assert.deepEqual([park.guest("watcher1").x, park.guest("watcher1").z], alley, "끼지 않은 손님은 나간다");
  // A hider who leaves the game walks out; and once the result is up, so does everyone.
  park.quit(hiders[1]);
  park.walk(hiders[1], alley);
  assert.deepEqual([park.guest(hiders[1]).x, park.guest(hiders[1]).z], alley, "빠진 손님은 공원 밖으로도 나간다");
  park.walk(hiders[0], off(4, -3));
  assert.deepEqual(park.catch(it, hiders[0]).map((event) => event.what), ["caught", "over"]);
  for (const id of [it, hiders[0]]) {
    park.walk(id, alley);
    assert.deepEqual([park.guest(id).x, park.guest(id).z], alley, "결과가 뜨면 다시 나갈 수 있다");
  }

  const walker = Object.keys(three)[1];
  for (const want of ["hider", "it"]) {
    let found = null;
    for (let late = 0; late < 40 && !found; late += 1) {
      const q = field(three);
      q.wait(late);
      for (const id of Object.keys(three)) q.play(id, "kankeri");
      q.walk(walker, alley);
      const start = q.begin().find((event) => event.what === "start");
      if (roleIn(q.game, walker) === want) found = { q, start };
    }
    assert.ok(found, `밖에 나가 있던 손님이 ${want}이 되는 판`);
    const stood = found.q.guest(walker);
    assert.ok(onGround(stood), "시작하면 공원 안에 있다");
    if (want === "hider") assert.deepEqual([found.start.stood, stood.x, stood.z], [[walker], alley[0], ground.minZ], "숨을 손님은 문 안쪽에 세워지고, 제 화면도 그렇게 듣는다");
    else assert.deepEqual([found.start.stood, stood.x, stood.z], [[], post.x, post.z], "술래는 어차피 깡통 곁에 선다");
  }

  // During the gathering nothing holds a player: one who walks back to the cart and sits down is out of it.
  const cart = field(three);
  for (const id of Object.keys(three)) cart.play(id, "kankeri");
  cart.walk("minamina", [stoolSpots[0].x, 1.9]);
  const sat = reduce(cart.room, { type: "act", id: "minamina", action: "sit", stool: 0 }, cart.now);
  assert.deepEqual(sat.filter((event) => event.kind === "game").map((event) => [event.what, event.id, event.count]), [["leave", "minamina", 2]], "모으는 동안 의자에 앉은 손님은 빠진다");
});

/** A game of four that is hunting, in which the host (the guest who opened it) is not the 술래: the room picks by its clock, so it is begun a little later until that is so. */
function hostHides() {
  for (let late = 0; late < 40; late += 1) {
    const park = field({ ...four, latecome: off(-0.5, 1.2), watcher1: off(5, 5) });
    park.wait(late);
    const round = park.hunt(fourIds);
    if (round.it !== "haruharu") return { park, ...round };
  }
  throw new Error("no such round in forty tries");
}
/** The session as a gathering of `players` that `by` hosts has it, from `now`: nothing of a game that ran is left on it. */
const gathered = (players, by, now) => ({ kind: "kankeri", phase: "gathering", players, by, until: now + defaultRules.gatherIdleMs });

test("다시 모으기: 연 손님만 벌어진 판을 모으는 판으로 되돌리고, 술래도 잡힌 손님도 없이 같은 손님이 그대로 남아 못 낀 친구가 낀다", () => {
  const { park, it, hiders } = hostHides();
  park.catch(it, hiders[0]);
  assert.deepEqual([park.game.phase, park.game.caught, park.game.by], ["hunting", [hiders[0]], "haruharu"]);
  const before = park.game;
  assert.deepEqual(park.host(it, "regather"), [], "연 손님이 아닌 술래");
  assert.deepEqual(park.host("watcher1", "regather"), [], "구경하는 손님");
  assert.deepEqual(park.game, before);
  const told = park.host("haruharu", "regather");
  assert.deepEqual(told, [{ kind: "game", id: "haruharu", t: park.now, game: "kankeri", what: "regather", again: false, players: fourIds, out: [hiders[0]] }]);
  assert.equal("only" in told[0], false, "방의 모두에게 간다");
  assert.deepEqual(park.game, gathered(fourIds, "haruharu", park.now), "술래, 잡힌 손님, 판의 시간이 남지 않는다");
  assert.deepEqual([running(park.game), ...fourIds.map((id) => roleIn(park.game, id))], [false, "player", "player", "player", "player"]);
  park.walk(hiders[0], off(6, 5));
  assert.deepEqual([park.guest(hiders[0]).x, park.guest(hiders[0]).z], off(6, 5), "우리에 있던 손님이 걸어 나온다");
  assert.deepEqual(park.host("haruharu", "regather"), [], "모으는 판은 되돌릴 것이 없다");
  assert.deepEqual(whats(park.play("latecome", "kankeri")), [["join", "latecome", 5]], "못 꼈던 손님이 낀다");
  park.host("haruharu", "start");
  const [start] = park.wait(defaultRules.gameStartMs);
  assert.deepEqual([start.what, start.players], ["start", [...fourIds, "latecome"]], "같은 손님에 한 명을 더해 다시 시작한다");
  assert.deepEqual([park.game.phase, park.game.caught, park.game.found, park.game.endsAt], ["counting", [], [], undefined]);
});

test("다시 모으기: 세는 동안, 불린 손님이 있는 동안, 깡통이 차인 뒤 어느 단계에서든 되돌리고, 묶인 술래가 풀리며 깡통은 원으로 돌아온다", () => {
  const counting = field(four);
  for (const id of fourIds) counting.play(id, "kankeri");
  counting.begin();
  const first = counting.game.it;
  counting.walk(first, off(5, 5));
  assert.ok(far(counting.guest(first), post) < 0.01, "세는 술래는 깡통 곁에 묶여 있다");
  assert.deepEqual(whats(counting.host("haruharu", "regather")), [["regather", "haruharu", null]]);
  assert.deepEqual(counting.game, gathered(fourIds, "haruharu", counting.now));
  counting.walk(first, off(5, 5));
  assert.deepEqual([counting.guest(first).x, counting.guest(first).z], off(5, 5), "술래였던 손님이 걸어 나간다");
  counting.wait(defaultRules.kankeriCountMs + defaultRules.kankeriRoundMs);
  assert.deepEqual([counting.game?.phase ?? null, counting.told("hunt"), counting.told("over")], [null, [], []], "되돌린 판의 시계는 돌지 않고, 오래 그대로면 접힌다");
  assert.equal(counting.told("off").at(-1).why, "idle");

  const racing = hostHides();
  racing.park.walk(racing.it, off(2, -3));
  racing.park.call(racing.it, racing.hiders[0]);
  assert.deepEqual([racing.park.game.phase, racing.park.game.found], ["racing", [racing.hiders[0]]]);
  assert.deepEqual(racing.park.host("haruharu", "regather")[0].out, [], "불렸을 뿐인 손님은 우리에 없었다");
  assert.deepEqual(racing.park.game, gathered(fourIds, "haruharu", racing.park.now));

  const kicked = hostHides();
  kicked.park.catch(kicked.it, kicked.hiders[0]);
  assert.equal(kicked.park.roll(kicked.hiders[1], [-2, 0])[0].what, "kicked");
  assert.equal(kicked.park.game.phase, "recount");
  assert.notDeepEqual(kicked.park.can().at, [circle.x, canY, circle.z]);
  kicked.park.host("haruharu", "regather");
  assert.deepEqual(kicked.park.game, gathered(fourIds, "haruharu", kicked.park.now));
  assert.deepEqual(kicked.park.can().at, [circle.x, canY, circle.z], "깡통이 원 한가운데에 다시 선다");
});

test("한 판 더: 결과가 떠 있는 동안 연 손님이 같은 손님으로 다시 모으고, 그 판은 결과의 시간이 지나도 사라지지 않는다", () => {
  const { park, it, hiders } = hostHides();
  for (const id of hiders) park.catch(it, id);
  assert.deepEqual([park.game.phase, park.game.result.winner], ["over", "it"]);
  assert.deepEqual(park.host(it, "regather"), [], "연 손님이 아니면");
  const told = park.host("haruharu", "regather");
  assert.deepEqual(told, [{ kind: "game", id: "haruharu", t: park.now, game: "kankeri", what: "regather", again: true, players: fourIds, out: [] }]);
  assert.deepEqual(park.game, gathered(fourIds, "haruharu", park.now), "결과도 술래도 남지 않는다");
  park.wait(defaultRules.gameOverMs);
  assert.equal(park.game.phase, "gathering");
  assert.deepEqual(park.begin().map((event) => event.what), ["start"]);
});

test("연 손님: 벌어진 판에서도 결과가 뜬 뒤에도, 연 손님이 나가면 다음 손님이 이어받아 다시 모을 수 있다", () => {
  const { park, it, hiders } = hostHides();
  assert.deepEqual(whats(park.quit("haruharu")), [["leave", "haruharu", 3]]);
  assert.deepEqual([park.game.phase, park.game.by], ["hunting", "minamina"], "판은 이어지고 다음 손님의 것이 된다");
  assert.deepEqual(park.host("haruharu", "regather"), [], "나간 손님은 되돌리지 못한다");
  const rest = hiders.filter((id) => id !== "haruharu");
  for (const id of rest) park.catch(it, id);
  assert.equal(park.game.phase, "over");
  park.quit("minamina");
  assert.equal(park.game.by, "dongdong", "결과가 뜬 뒤에 나가도 이어받는다");
  assert.deepEqual(whats(park.host("dongdong", "regather")), [["regather", "dongdong", null]]);
  assert.deepEqual(park.game, gathered(["dongdong", "yunayuna"], "dongdong", park.now));
  park.leave("dongdong");
  assert.equal(park.game.by, "yunayuna", "방을 나가도 같다");
});

test("몸으로 밟기: 깡통 밟기는 키가 아니라 술래의 몸이 깡통에 닿은 것이고, 방은 0.9 m에 늦게 닿는 걸음의 여유 0.8 m까지 받는다", () => {
  const R = defaultRules;
  assert.deepEqual([R.kankeriStepReach, R.kankeriSlack, KANKERI.stepReach, KANKERI.slack], [0.9, 0.8, 0.9, 0.8], "닿는 거리와 여유는 방의 규칙이다");
  assert.equal(plays.kankeri_step.target, undefined, "서서 누르는 자리가 없다: 닿은 것은 화면이 스스로 말한다");
  const park = field(three);
  const { it, hiders } = park.hunt();
  park.walk(it, off(2, -3));
  park.call(it, hiders[0]);
  const reach = R.kankeriStepReach + R.kankeriSlack;
  park.walk(it, off(0, -(reach + 0.1)));
  assert.equal(park.refusal(park.play(it, "kankeri_step")), "far", "여유를 넘는 거리에서는 닿은 것이 아니다");
  assert.equal(park.game.phase, "racing");
  park.walk(it, off(0, -(reach - 0.05)));
  const stepped = park.play(it, "kankeri_step");
  assert.deepEqual(stepped.map((event) => [event.what, event.caught, event.perfect ?? false]), [["caught", [hiders[0]], false]], "달려와 부딪힌 것은 그냥 밟은 것이다");

  const near = field(three, { kankeriStepReach: 0.4, kankeriSlack: 0.1 });
  const round = near.hunt();
  near.walk(round.it, off(2, -3));
  near.call(round.it, round.hiders[0]);
  near.walk(round.it, off(0, -0.6));
  assert.equal(near.refusal(near.play(round.it, "kankeri_step")), "far", "방이 줄인 거리를 따른다");
  near.walk(round.it, off(0, -0.45));
  assert.equal(near.play(round.it, "kankeri_step")[0].what, "caught");
});

test("완벽한 밟기: 술래가 뛰어올라 깡통 위에 내려서면 같은 잡기가 perfect로 알려지고, 방이 본 점프가 없으면 화면이 그렇게 말해도 그냥 밟기다", () => {
  const park = field(three);
  const { it, hiders } = park.hunt();
  park.walk(it, off(2, -3));
  park.call(it, hiders[0]);
  park.walk(it, off(0, -0.5));
  park.play(it, "jump", null, { wait: 100, pick: 8 });
  const landed = park.play(it, "kankeri_step", null, { wait: 450, pick: 1 });
  assert.deepEqual(landed.filter((event) => event.kind === "game").map((event) => [event.what, event.caught, event.perfect]), [["caught", [hiders[0]], true]]);
  assert.deepEqual(park.game.caught, [hiders[0]], "결과는 그냥 밟기와 같다");

  park.call(it, hiders[1]);
  const claimed = park.play(it, "kankeri_step", null, { wait: KANKERI.stompMs + 100, pick: 1 });
  assert.deepEqual(claimed.map((event) => [event.what, event.perfect ?? false]).slice(0, 1), [["caught", false]], "점프가 오래전이면 그냥 밟기다");

  const liar = field(three);
  const round = liar.hunt();
  liar.walk(round.it, off(2, -3));
  liar.call(round.it, round.hiders[0]);
  liar.walk(round.it, off(0, -0.5));
  assert.equal(liar.play(round.it, "kankeri_step", null, { pick: 1 })[0].perfect, undefined, "뛰지 않은 손님의 화면이 내려섰다고 말해도 방은 믿지 않는다");
});

test("바라보고 부르기: 찾았다는 술래가 숨은 손님을 0.5초 바라본 끝에 나오고, 방이 그 시간을 잰다. 그 전에는 이르고, 눈을 떼면 없던 일이 된다", () => {
  const R = defaultRules;
  assert.deepEqual([R.kankeriAimMs, KANKERI.aimMs], [500, 500]);
  const park = field(three);
  const { it, hiders } = park.hunt();
  const [first, second] = hiders;
  park.walk(it, off(1, 1));
  assert.equal(park.refusal(park.play(first, "kankeri_aim", second)), "notIt", "술래만 바라본다");
  assert.deepEqual(park.play(it, "kankeri_aim", first, { wait: 100 }), [], "바라보기 시작한 것은 소식이 아니다");
  assert.deepEqual(park.game.aim, { id: first, since: park.now }, "누구를 언제부터 보는지는 판에 실려, 그 손님의 화면도 읽는다");
  const early = park.play(it, "kankeri_find", first, { wait: 200 });
  assert.equal(park.refusal(early), "early", "0.5초가 되기 전에는 부르지 못한다");
  assert.ok(early[0].wait > 0 && early[0].wait <= R.kankeriAimMs, `남은 시간과 함께 거절된다: ${early[0].wait}`);
  assert.equal(park.game.phase, "hunting");
  assert.equal(park.refusal(park.play(it, "kankeri_find", second, { wait: 300 })), "noAim", "바라본 손님만 부른다");
  assert.deepEqual(park.play(it, "kankeri_find", first, { wait: 0 }).map((event) => [event.what, event.to]), [["found", first]], "0.5초를 채우면 불린다");
  assert.equal(park.game.aim ?? null, null, "부르고 나면 바라보는 손님이 없다");

  // 숨은 손님이 가려지면 술래의 화면이 눈을 뗐다고 말한다: 채우던 것은 없던 일이 된다.
  park.play(it, "kankeri_aim", second, { wait: 100 });
  assert.equal(park.game.aim.id, second);
  assert.deepEqual(park.play(it, "kankeri_drop", null, { wait: 300 }), []);
  assert.equal(park.game.aim ?? null, null);
  assert.equal(park.refusal(park.play(it, "kankeri_find", second, { wait: 300 })), "noAim", "가려진 뒤에는 시간이 지나도 불리지 않는다");
  assert.equal(roleIn(park.game, second), "hider");
  // 다시 보이면 처음부터 다시 채운다.
  park.play(it, "kankeri_aim", second, { wait: 100 });
  assert.equal(park.refusal(park.play(it, "kankeri_find", second, { wait: 100 })), "early");
  assert.equal(park.play(it, "kankeri_find", second, { wait: 400 })[0].what, "found");

  const quiet = field(three);
  const round = quiet.hunt();
  quiet.walk(round.it, off(1, 1));
  quiet.play(round.it, "kankeri_aim", round.hiders[0], { wait: 100 });
  quiet.wait(R.kankeriAimMs + KANKERI.aimStaleMs + 100);
  assert.equal(quiet.game.aim ?? null, null, "말이 끊긴 화면의 바라보기는 방이 잊는다");
  assert.equal(quiet.refusal(quiet.play(round.it, "kankeri_find", round.hiders[0], { wait: 0 })), "noAim");

  const slow = field(three, { kankeriAimMs: 2000 });
  const long = slow.hunt();
  slow.walk(long.it, off(1, 1));
  slow.play(long.it, "kankeri_aim", long.hiders[0], { wait: 100 });
  assert.equal(slow.refusal(slow.play(long.it, "kankeri_find", long.hiders[0], { wait: 1000 })), "early", "방이 늘린 시간을 따른다");
  for (const kind of ["kankeri_aim", "kankeri_drop"]) assert.ok(sendable(plays).includes(kind), `${kind}: 방이 받는 놀이로 인사에 실린다`);
});
