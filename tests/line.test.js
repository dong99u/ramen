import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LINE, calledSpot, holdInLine, leashFor, lineSlot } from "../shared/line.js";
import { createRoom, defaultRules, reduce, snapshot, stoolSpots, walkable } from "../shared/room-core.js";

const { world } = JSON.parse(readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"));
const look = { body: "a", scarf: "#c0563f" };
const radius = 0.27;
/** The boxes of alley.glb and yatai.glb a guest could bump into along the right side (tools/blender). */
const props = {
  post_right: { minX: 2.1, maxX: 2.96, minZ: 1.82, maxZ: 2.12 },
  arch_r: { minX: 2.74, maxX: 2.98, minZ: 4.24, maxZ: 4.48 },
  mouth_right: { minX: 2.6, maxX: 5.35, minZ: 4.5, maxZ: 4.85 },
  wall_right: { minX: 2.6, maxX: 2.95, minZ: 4.5, maxZ: 26.4 },
  bicycle: { minX: 1.75, maxX: 2.42, minZ: 12.85, maxZ: 14.65 },
  drum: { minX: 2.02, maxX: 2.68, minZ: 16.62, maxZ: 17.28 },
};
const gapTo = (box, x, z) =>
  Math.hypot(Math.max(box.minX - x, 0, x - box.maxX), Math.max(box.minZ - z, 0, z - box.maxZ));
const ground = (n) => ({ x: lineSlot(n).at[0], z: lineSlot(n).at[2] });

test("줄 자리: 포장마차 바로 앞에서 시작해 골목 오른쪽을 따라 0.7 m 간격으로 열다섯 자리, 모두 포장마차를 본다", () => {
  assert.equal(LINE.places, 15);
  assert.equal(defaultRules.lineMax, LINE.places, "줄의 최대 인원은 자리 수다");
  const spots = Array.from({ length: LINE.places }, (_, n) => lineSlot(n));
  const [x0, y0, z0] = spots[0].at;
  assert.equal(y0, 0);
  assert.ok(z0 > world.canopy.maxZ && z0 < world.canopy.maxZ + 0.6, "첫 자리는 차양 바로 바깥, 포장마차 앞이다");
  assert.ok(x0 > world.stoolX.at(-1), "첫 자리는 오른쪽 기둥 쪽이라 포렴 앞 들어가는 길을 비운다");
  for (const [n, spot] of spots.entries()) {
    const [x, , z] = spot.at;
    const inside = (box) => x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ;
    assert.ok(walkable.allow.some(inside), n + ": 걸을 수 있는 곳");
    assert.ok(!walkable.block.some(inside), n + ": 포장마차 안이 아니다");
    for (const [name, box] of Object.entries(props)) assert.ok(gapTo(box, x, z) > radius, `${n}: ${name}에 부딪히지 않는다`);
    assert.ok(z < world.spawnZ[0], n + ": 처음 서는 곳보다 앞이다");
    if (n > 0) {
      const [px, , pz] = spots[n - 1].at;
      assert.ok(Math.abs(Math.hypot(x - px, z - pz) - 0.7) < 1e-9, n + ": 앞사람과 0.7 m");
      assert.ok(z > pz, n + ": 뒤로 갈수록 골목 쪽이다");
    }
    // yaw 0 faces +z: a guest facing the cart looks toward -z.
    assert.ok(Math.cos(spot.yaw) < -0.5, n + ": 포장마차 쪽을 본다");
  }
  assert.deepEqual(lineSlot(-2), lineSlot(0));
  assert.deepEqual(lineSlot(99), lineSlot(LINE.places - 1), "자리보다 많으면 마지막 자리에 선다");
  assert.ok(Math.sin(spots[0].yaw) < 0, "맨 앞 손님은 의자 쪽으로 몸을 튼다");
});

test("불린 손님은 맡아 둔 의자 앞, 포렴 바로 밖으로 비켜선다", () => {
  for (const [stool, x] of world.stoolX.entries()) {
    const spot = calledSpot(stool);
    assert.deepEqual(spot.at, [x, 0, LINE.calledZ]);
    assert.ok(spot.at[2] > world.norenZ && spot.at[2] < lineSlot(0).at[2] + 0.1);
  }
});

test("줄에 선 손님이 갈 수 있는 곳: 제자리에서 반 걸음, 오는 길에는 이미 있던 거리까지", () => {
  const [x, , z] = lineSlot(3).at;
  const far = { x: 0, z: 20 };
  const leash = leashFor(3, far);
  assert.ok(Math.abs(leash - (Math.hypot(far.x - x, far.z - z) + LINE.slack)) < 1e-9);
  const step = holdInLine(3, { x: 0.3, z: 18 }, leash);
  assert.deepEqual(step.spot, { x: 0.3, z: 18 }, "다가오는 걸음은 그대로다");
  assert.ok(step.leash < leash, "다가온 만큼 줄어든다");
  const back = holdInLine(3, { x: 0, z: 25 }, step.leash);
  assert.ok(Math.hypot(back.spot.x - x, back.spot.z - z) <= step.leash + 1e-9, "멀어지려 하면 붙잡힌다");
  let held = { spot: { x, z }, leash: step.leash };
  held = holdInLine(3, { x, z }, held.leash);
  assert.equal(held.leash, LINE.reach, "제자리에 오면 반 걸음만 남는다");
  const wander = holdInLine(3, { x: -2, z }, held.leash);
  assert.ok(Math.abs(Math.hypot(wander.spot.x - x, wander.spot.z - z) - LINE.reach) < 1e-9);
});

/** A cart with every stool taken, and `standing` on their feet at the spawn. */
function fullCart(standing, rules = {}) {
  const room = createRoom({ code: "line", rules: { idleAskMs: 1e9, doneAskMs: 1e9, slowMs: 1e9, lingerMs: 1e9, ...rules } });
  let now = 1000;
  const feed = (input, wait = 0) => reduce(room, input, (now += wait));
  const join = (id) => feed({ type: "join", id, name: id, look });
  const walk = (id, x, z) => feed({ type: "move", id, x, z, yaw: Math.PI, moving: false });
  for (let stool = 0; stool < 6; stool += 1) {
    join("s" + stool);
    walk("s" + stool, stoolSpots[stool].x, 1.9);
    feed({ type: "act", id: "s" + stool, action: "sit", stool });
  }
  for (const id of standing) join(id);
  const guest = (id) => snapshot(room).guests.find((entry) => entry.id === id);
  const off = (id, n) => {
    const kept = room.guests.get(id);
    return Math.hypot(kept.x - ground(n).x, kept.z - ground(n).z);
  };
  return { room, feed, join, walk, guest, off, act: (id, action, extra) => feed({ type: "act", id, action, ...extra }) };
}

test("줄: 줄을 선 손님은 제자리로 걸어갈 수 있고, 도착하면 그 자리를 벗어나지 못한다", () => {
  const c = fullCart(["a"]);
  c.walk("a", 0, 20);
  c.act("a", "wait");
  assert.deepEqual(snapshot(c.room).waiting, ["a"]);
  for (let z = 19; z >= ground(0).z; z -= 0.5) c.walk("a", (2.05 * (20 - z)) / (20 - ground(0).z), z);
  c.walk("a", ground(0).x, ground(0).z);
  assert.ok(c.off("a", 0) < 1e-9, "제자리에 왔다");
  c.walk("a", -2, 10);
  assert.ok(Math.abs(c.off("a", 0) - LINE.reach) < 1e-6, "골목으로 가려 해도 반 걸음 안에 붙잡힌다");
  c.walk("a", ground(0).x, ground(0).z + 0.3);
  assert.ok(Math.abs(c.off("a", 0) - 0.3) < 1e-6, "자리 안에서는 움직인다");
  c.act("a", "unwait");
  c.walk("a", -2, 10);
  assert.deepEqual([c.guest("a").x, c.guest("a").z], [-2, 10], "줄에서 나오면 어디든 간다");
});

test("줄: 앞사람이 불리면 뒷사람들의 자리가 한 칸씩 앞으로 오고, 그 자리로 걸어갈 수 있다", () => {
  const c = fullCart(["a", "b", "d"]);
  ["a", "b", "d"].forEach((id, n) => {
    c.walk(id, ground(n).x, ground(n).z);
    c.act(id, "wait");
  });
  assert.deepEqual(snapshot(c.room).waiting, ["a", "b", "d"]);
  c.walk("d", 0, 9);
  assert.ok(Math.abs(c.off("d", 2) - LINE.reach) < 1e-6, "셋째도 제자리에 붙잡힌다");
  c.act("s3", "stand");
  const view = snapshot(c.room);
  assert.deepEqual(view.waiting, ["b", "d"], "맨 앞이 불렸다");
  assert.deepEqual(view.held.map(({ id }) => id), ["a"]);
  for (const [n, id] of ["b", "d"].entries()) {
    for (let k = 1; k <= 7; k += 1)
      c.walk(id, ground(n + 1).x, ground(n + 1).z - (k * LINE.step) / 7);
    assert.ok(c.off(id, n) < 1e-6, id + "가 한 칸 앞 자리에 섰다");
  }
  c.walk("a", calledSpot(3).at[0], calledSpot(3).at[2]);
  assert.deepEqual([c.guest("a").x, c.guest("a").z], [calledSpot(3).at[0], calledSpot(3).at[2]], "불린 손님은 줄 밖으로 나간다");
});

test("줄: 자리 수만큼 서면 꽉 차서 더는 설 수 없다", () => {
  const ids = Array.from({ length: LINE.places + 1 }, (_, n) => "w" + n);
  const c = fullCart(ids);
  for (const id of ids.slice(0, -1)) assert.equal(c.act(id, "wait")[0].kind, "waited");
  const [refused] = c.act(ids.at(-1), "wait");
  assert.deepEqual([refused.kind, refused.reason], ["refused", "lineFull"]);
  const small = fullCart(["x", "y"], { lineMax: 1 });
  small.act("x", "wait");
  assert.equal(small.act("y", "wait")[0].reason, "lineFull", "규칙으로 더 줄일 수 있다");
  const big = fullCart(ids, { lineMax: 99 });
  for (const id of ids.slice(0, -1)) big.act(id, "wait");
  assert.equal(big.act(ids.at(-1), "wait")[0].reason, "lineFull", "자리보다 길게는 서지 않는다");
});
