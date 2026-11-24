import assert from "node:assert/strict";
import test from "node:test";
import { KICK_CAN, KINDS, LOOSE, isHome, laid, lapsed, looseIn, putBack, things, whyNotMove } from "../shared/loose.js";
import { inputFor, limits, parseClientMessage, tickHz, toClient, toServer } from "../shared/protocol.js";
import { createRoom, reduce, snapshot } from "../shared/room-core.js";
import { onStreet } from "../shared/street.js";
import { clampToStreet, onStreet as pageOnStreet } from "../src/world/colliders.js";

const NOW = 1_000_000;
/** A guest standing a step from can_0. */
const beside = { x: things.can_0.at[0] + 0.5, z: things.can_0.at[2] };
const nudged = (id, dx = 0.1, dz = 0) => [things[id].at[0] + dx, things[id].at[1], things[id].at[2] + dz];
const ask = (thing, detail, id = "can_0") => whyNotMove(id, thing, { by: "aaaaaaaaaa", pose: beside, now: NOW, ...detail });

test("빈 캔 다섯 개가 골목 안, 땅 위에 옆으로 누워 있다", () => {
  assert.deepEqual(Object.keys(things), ["can_0", "can_1", "can_2", "can_3", "can_4", KICK_CAN]);
  for (const [id, thing] of Object.entries(things).filter(([, thing]) => thing.kind === "can")) {
    assert.equal(thing.kind, "can");
    assert.ok(onStreet(thing.at[0], thing.at[2]), `${id}은 골목 안에 있다`);
    assert.equal(thing.at[1], KINDS.can.radius, "옆으로 누운 캔의 가운데 높이");
    assert.ok(Math.abs(Math.hypot(...thing.rot) - 1) < 1e-9, "회전은 단위 사원수다");
    // The can's own length (its Y) lies flat on the ground.
    const [x, y, z, w] = thing.rot;
    assert.ok(Math.abs(1 - 2 * (x * x + z * z)) < 1e-9, `${id}의 길이는 땅과 나란하다`);
    assert.deepEqual(laid(id), { at: [...thing.at], rot: [...thing.rot], owner: null, t: 0 });
    assert.ok(Number.isFinite(w));
  }
});

test("방이 보는 골목은 페이지가 캔을 가두는 골목과 같은 것이다", () => {
  assert.equal(pageOnStreet, onStreet);
  assert.ok(onStreet(0, 5) && !onStreet(-40, 5) && !onStreet(0, 400));
  const held = clampToStreet({ x: -40, z: 5 }, 0);
  assert.ok(onStreet(held.x, held.z), "골목 밖의 점은 골목 가장자리로 온다");
});

test("캔 하나의 보고는 방의 틱보다 잦지 않다", () => {
  assert.equal(LOOSE.sendMs, 1000 / tickHz);
  assert.ok(1000 / LOOSE.pageMs + tickHz < 40, "캔과 제 자리를 함께 보내도 소켓 한도 아래다");
});

test("곁에 선 손님이 찬 캔은 받는다", () => {
  assert.equal(ask(laid("can_0"), { at: nudged("can_0") }), null);
});

test("멀리 선 손님이 움직였다는 캔은 받지 않는다", () => {
  const far = { x: beside.x, z: beside.z - LOOSE.reach - 1 };
  assert.equal(ask(laid("can_0"), { at: nudged("can_0"), pose: far }), "far");
  const edge = { x: things.can_0.at[0], z: things.can_0.at[2] - LOOSE.reach + 0.01 };
  assert.equal(ask(laid("can_0"), { at: nudged("can_0"), pose: edge }), null, "닿는 거리 안이면 받는다");
});

test("다른 손님이 굴리는 캔은 못 움직이고, 그 손님이 말이 없으면 누구나 다시 찬다", () => {
  const rolling = { ...laid("can_0"), owner: "bbbbbbbbbb", t: NOW - 100 };
  assert.equal(ask(rolling, { at: nudged("can_0") }), "owned");
  assert.equal(lapsed(rolling, NOW), false);
  const silent = { ...rolling, t: NOW - LOOSE.ownerMs - 1 };
  assert.equal(lapsed(silent, NOW), true);
  assert.equal(ask(silent, { at: nudged("can_0") }), null);
  assert.equal(lapsed({ ...silent, owner: null }, NOW), false, "누구의 것도 아닌 캔은 잃을 사람이 없다");
});

test("굴리는 손님은 멀리 가 있어도 제 캔을 계속 굴린다", () => {
  const mine = { ...laid("can_0"), owner: "aaaaaaaaaa", t: NOW - 100 };
  const far = { x: beside.x, z: beside.z - LOOSE.reach - 3 };
  assert.equal(ask(mine, { at: nudged("can_0"), pose: far }), null);
});

test("골목 밖, 땅 밑, 공중의 자리는 받지 않는다", () => {
  const [x, y, z] = things.can_0.at;
  assert.equal(ask(laid("can_0"), { at: [x - 1, y, z] }), "off", "왼쪽 벽 너머");
  assert.equal(ask(laid("can_0"), { at: [x, -0.2, z] }), "off");
  assert.equal(ask(laid("can_0"), { at: [x, LOOSE.height[1] + 0.1, z] }), "off");
  assert.equal(ask(laid("can_0"), { at: [x, NaN, z] }), "off");
});

test("가장 빠른 캔보다 멀리 간 자리는 받지 않는다", () => {
  const step = (ms) => (LOOSE.topSpeed * ms) / 1000;
  // Lying a long while: as far as a thing rolls before its mover would have lost it.
  const far = step(LOOSE.ownerMs + LOOSE.sendMs);
  const beside = (dz) => ({ x: things.can_0.at[0] + 0.5, z: things.can_0.at[2] + dz });
  assert.equal(ask(laid("can_0"), { at: nudged("can_0", 0, -far + 0.01), pose: beside(-3) }), null);
  assert.equal(ask(laid("can_0"), { at: nudged("can_0", 0, far + 0.01), pose: beside(3) }), "fast");
  // Laid down a moment ago by another guest: only as far as it could have gone since.
  const fresh = { ...laid("can_0"), t: NOW - 100 };
  assert.equal(ask(fresh, { at: nudged("can_0", 0, -step(100 + LOOSE.sendMs) - 0.01) }), "fast");
  // Moving: the time since the room last heard.
  const mine = { ...laid("can_0"), owner: "aaaaaaaaaa", t: NOW - 250 };
  assert.equal(ask(mine, { at: nudged("can_0", 0, -step(250 + LOOSE.sendMs) + 0.01) }), null);
  assert.equal(ask(mine, { at: nudged("can_0", 0, -step(250 + LOOSE.sendMs) - 0.01) }), "fast");
  // Two reports that arrive together are not a jump.
  const justNow = { ...mine, t: NOW };
  assert.equal(ask(justNow, { at: nudged("can_0", 0, -0.3) }), null);
});

test("골목 밖으로 나간 캔이 처음 자리로 돌아오는 것은 얼마나 멀든 받는다", () => {
  const away = { at: nudged("can_0", 0.4, -4), rot: [...things.can_0.rot], owner: "aaaaaaaaaa", t: NOW - 16 };
  assert.equal(ask(away, { at: [...things.can_0.at] }), null);
  assert.equal(ask(away, { at: [...things.can_1.at] }), "fast", "다른 캔의 자리는 제 자리가 아니다");
});

// The room: shared/room-core.js keeps where each thing lies and who is moving it.

const look = { body: "a", scarf: "#c0563f" };
const [canX, canY, canZ] = things.can_0.at;
const flat = [...things.can_0.rot];
const milli = (value) => Math.round(value * 1000) / 1000;
/** A place (dx, dz) metres from where can_0 is laid, to the millimetre as a page sends it. */
const spot = (dx, dz, y = canY) => [milli(canX + dx), y, milli(canZ + dz)];

/** A cart with guests standing where `spots` says, { id: [x, z] }, and what they send as their pages would. */
function alley(spots = {}) {
  const room = createRoom({ code: "loose" });
  let now = 60_000;
  const feed = (input, wait = 0) => reduce(room, input, (now += wait));
  const kit = {
    room,
    get now() {
      return now;
    },
    get view() {
      return snapshot(room);
    },
    can: (id = "can_0") => looseIn(snapshot(room), id),
    join(id, [x, z]) {
      feed({ type: "join", id, name: id, look });
      feed({ type: "move", id, x, z, yaw: 0, moving: false });
    },
    leave: (id) => feed({ type: "leave", id }),
    wait: (ms) => feed({ type: "tick" }, ms),
    /** What the page of guest `by` says of a thing, through the parser as it would arrive. */
    say(by, at, { id = "can_0", rest = false, wait = 80, rot = flat } = {}) {
      const parsed = parseClientMessage(JSON.stringify(toServer.loose(id, { at, rot, rest })));
      assert.equal(parsed.ok, true, parsed.code);
      const before = room.rev;
      feed(inputFor.loose(parsed.msg, by), wait);
      return room.rev !== before;
    },
  };
  for (const [id, spot] of Object.entries(spots)) kit.join(id, spot);
  return kit;
}

const near = [canX + 0.6, canZ];
const alsoNear = [canX + 0.6, canZ + 0.5];
const elsewhere = [canX + 1, canZ - LOOSE.reach - 2];

test("방: 아무도 차지 않은 캔은 스냅숏에 한 글자도 싣지 않는다", () => {
  const cart = alley({ kicker: near });
  assert.equal("loose" in cart.view, false);
  assert.deepEqual(cart.can(), { at: [canX, canY, canZ], rot: flat, owner: null, t: 0 }, "놓인 자리에 누구의 것도 아닌 채로 있다");
});

test("방: 곁에서 찬 캔은 찬 손님의 것이 되어 스냅숏에 실리고, 멈췄다고 하면 그 자리에 놓인다", () => {
  const cart = alley({ kicker: near, watcher: elsewhere });
  assert.equal(cart.say("kicker", spot(-0.05, -0.1)), true);
  assert.deepEqual(cart.view.loose, {
    can_0: { at: spot(-0.05, -0.1), rot: flat.map(milli), t: cart.now, owner: "kicker" },
  });
  assert.equal(cart.say("kicker", spot(-0.05, -0.5)), true, "굴러가는 대로 받는다");
  assert.equal(cart.say("kicker", spot(-0.05, -0.8), { rest: true }), true);
  const lies = cart.can();
  assert.deepEqual([lies.at, lies.owner], [spot(-0.05, -0.8), null], "멈춘 자리에, 누구의 것도 아니게");
  assert.equal("owner" in cart.view.loose.can_0, false);
  assert.equal(Object.keys(cart.view.loose).length, 1, "다른 캔은 여전히 싣지 않는다");
});

test("방: 멀리서 찼다는 캔은 받지 않고, 방은 그대로다", () => {
  const cart = alley({ faker: elsewhere });
  assert.equal(cart.say("faker", spot(-0.05, -0.1)), false);
  assert.equal("loose" in cart.view, false);
  assert.equal(cart.say("nobody", spot(-0.05, -0.1)), false, "방에 없는 손님의 말도 받지 않는다");
});

test("방: 한 손님이 굴리는 캔은 다른 손님이 움직이지 못한다", () => {
  const cart = alley({ first: near, second: alsoNear });
  assert.equal(cart.say("first", spot(0, -0.1)), true);
  assert.equal(cart.say("second", spot(+0.1, +0.1), { wait: 0 }), false, "같은 틱에 온 둘째의 말");
  assert.equal(cart.say("second", spot(+0.1, +0.1), { rest: true }), false, "멈췄다는 말로도 뺏지 못한다");
  assert.deepEqual([cart.can().at, cart.can().owner], [spot(0, -0.1), "first"]);
  cart.say("first", spot(0, -0.2), { rest: true });
  assert.equal(cart.say("second", spot(+0.1, -0.15)), true, "멈춘 뒤에는 둘째가 찬다");
  assert.equal(cart.can().owner, "second");
});

test("방: 말이 없는 주인은 1.5초 뒤 캔을 잃고, 캔은 마지막 자리에 남는다", () => {
  const cart = alley({ sleeper: near, other: alsoNear });
  cart.say("sleeper", spot(0, -0.1));
  cart.wait(LOOSE.ownerMs - 100);
  assert.equal(cart.can().owner, "sleeper", "그동안은 그 손님의 것이다");
  assert.equal(cart.say("other", spot(0, -0.2), { wait: 0 }), false);
  const before = cart.room.rev;
  cart.wait(200);
  assert.deepEqual([cart.can().at, cart.can().owner], [spot(0, -0.1), null]);
  assert.ok(cart.room.rev > before, "놓인 것을 모두에게 알린다");
  assert.equal(cart.say("other", spot(0, -0.2)), true, "이제 다른 손님이 찬다");
});

test("방: 골목 밖의 자리와 너무 멀리 뛴 자리는 받지 않고, 다음에 온 맞는 자리는 받는다", () => {
  const cart = alley({ kicker: near });
  cart.say("kicker", spot(0, -0.1));
  assert.equal(cart.say("kicker", spot(-1.5, -0.1)), false, "왼쪽 벽 너머");
  assert.equal(cart.say("kicker", spot(0, -4)), false, "한 틱에 4 m");
  assert.equal(cart.say("kicker", spot(0, -4), { id: "can_1" }), true, "오래 누워 있던 캔은 한 번 차인 거리만큼 떨어져 있어도 받는다");
  assert.equal(cart.say("kicker", spot(0, -0.2, 5)), false, "하늘 위");
  assert.deepEqual([cart.can().at, cart.can().owner], [spot(0, -0.1), "kicker"], "거절은 아무것도 바꾸지 않는다");
  assert.equal(cart.say("kicker", spot(0, -0.3)), true);
  assert.equal(cart.say("kicker", spot(0, 0), { rest: true }), true, "골목 밖으로 나가 처음 자리로 돌아온 캔");
});

test("방: 굴리던 손님이 나가면 캔은 있던 자리에 놓인다", () => {
  const cart = alley({ kicker: near, watcher: elsewhere });
  cart.say("kicker", spot(0, -0.3));
  cart.leave("kicker");
  assert.deepEqual([cart.can().at, cart.can().owner], [spot(0, -0.3), null]);
});

test("방: 늦게 온 손님의 인사에는 캔이 멈춘 자리가 실려 있다", () => {
  const cart = alley({ kicker: near });
  cart.say("kicker", spot(0, -0.3));
  cart.say("kicker", spot(+0.2, -0.7), { rest: true });
  cart.leave("kicker");
  cart.wait(60_000);
  cart.join("late", elsewhere);
  const welcome = toClient.welcome({ id: "late", room: "loose", rules: cart.room.rules, loose: Object.keys(cart.room.loose), state: cart.view });
  assert.deepEqual(welcome.loose, Object.keys(things), "방은 제가 아는 것들을 인사에 적는다");
  const lies = looseIn(welcome.state, "can_0");
  assert.deepEqual([lies.at, lies.owner], [spot(+0.2, -0.7), null]);
  assert.deepEqual(looseIn(welcome.state, "can_1").at, [...things.can_1.at], "아무도 차지 않은 캔은 놓인 자리에");
});

test("메시지: loose는 아는 것의 이름, 세 좌표, 단위 사원수, rest만 받고, 1 mm까지 적어 보낸다", () => {
  const parse = (value) => parseClientMessage(JSON.stringify(value));
  const sent = toServer.loose("can_3", { at: [1.23456, 0.0331, -2.00049], rot: [0.70711, 0, 0, 0.70711], rest: false });
  assert.deepEqual(sent, { type: "loose", id: "can_3", at: [1.235, 0.033, -2], rot: [0.707, 0, 0, 0.707] });
  const { msg } = parse(sent);
  assert.deepEqual([msg.id, msg.at, "rest" in msg], ["can_3", [1.235, 0.033, -2], false]);
  assert.ok(Math.abs(Math.hypot(...msg.rot) - 1) < 1e-12, "사원수는 길이 1로 맞춘다");
  assert.deepEqual(inputFor.loose({ ...msg, rest: true }, "g1"), { type: "loose", id: "g1", thing: "can_3", at: msg.at, rot: msg.rot, rest: true });
  for (const [bad, code] of [
    [{ id: "can_9" }, "thing"],
    [{ id: "toString" }, "thing"],
    [{ at: [1, 2] }, "position"],
    [{ at: [1, "2", 3] }, "position"],
    [{ at: [1, 2, limits.coordinate + 1] }, "position"],
    [{ rot: [0, 0, 0, 0] }, "rotation"],
    [{ rot: [0, 0, 1] }, "rotation"],
    [{ rot: [9, 9, 9, 9] }, "rotation"],
    [{ rest: 1 }, "rest"],
  ])
    assert.deepEqual(parse({ ...sent, ...bad }), { ok: false, code }, JSON.stringify(bad));
  const widest = JSON.stringify(toServer.loose("can_4", { at: [-499.999, -499.999, -499.999], rot: [-0.707, -0.707, -0.707, -0.707], rest: true }));
  assert.ok(widest.length < 120, `가장 긴 메시지 ${widest.length}바이트`);
});

test("스냅숏: 멈춘 캔 하나에 90바이트 안쪽, 굴러가는 동안은 주인 이름만큼 더", (t) => {
  const cart = alley({ kickerkick: near });
  const size = () => JSON.stringify(toClient.state(cart.view)).length;
  const none = size();
  cart.say("kickerkick", spot(-0.05, -0.1));
  const rolling = size() - none;
  cart.say("kickerkick", spot(-0.05, -0.2), { rest: true });
  const lying = size() - none;
  t.diagnostic(`state bytes for loose things: none moved 0, one rolling ${rolling}, one lying ${lying}`);
  assert.ok(rolling < 130 && lying < 105, `${rolling}, ${lying}`);
});
