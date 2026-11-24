import assert from "node:assert/strict";
import test from "node:test";
import { KINDS, LOOSE, laid, lapsed, things, whyNotMove } from "../shared/loose.js";
import { tickHz } from "../shared/protocol.js";
import { onStreet } from "../shared/street.js";
import { clampToStreet, onStreet as pageOnStreet } from "../src/world/colliders.js";

const NOW = 1_000_000;
/** A guest standing a step from can_0. */
const beside = { x: things.can_0.at[0] + 0.5, z: things.can_0.at[2] };
const nudged = (id, dx = 0.1, dz = 0) => [things[id].at[0] + dx, things[id].at[1], things[id].at[2] + dz];
const ask = (thing, detail, id = "can_0") => whyNotMove(id, thing, { by: "aaaaaaaaaa", pose: beside, now: NOW, ...detail });

test("빈 캔 다섯 개가 골목 안, 땅 위에 옆으로 누워 있다", () => {
  assert.deepEqual(Object.keys(things), ["can_0", "can_1", "can_2", "can_3", "can_4"]);
  for (const [id, thing] of Object.entries(things)) {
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
  // Just set moving: one report's time, and one more for the link.
  assert.equal(ask(laid("can_0"), { at: nudged("can_0", 0, -step(2 * LOOSE.sendMs) + 0.01) }), null);
  assert.equal(ask(laid("can_0"), { at: nudged("can_0", 0, -step(2 * LOOSE.sendMs) - 0.01) }), "fast");
  // Already moving: the time since the room last heard.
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
