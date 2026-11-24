import assert from "node:assert/strict";
import test from "node:test";
import contract from "../shared/contract.json" with { type: "json" };
import { clampToWalk, createRoom, reduce, snapshot, walkable } from "../shared/room-core.js";
import { DISTRICTS, DISTRICT_KEEP, STREET, districtAt, districtGap, onStreet, wantsDistrict } from "../shared/street.js";
import { firstModels, LAZY_MODELS } from "../src/assets/lazy.js";
import { clampToStreet } from "../src/world/colliders.js";

const { world } = contract;
const park = DISTRICTS.find((district) => district.name === "park");
const [ground] = park.walk;
const [fieldX, , fieldZ] = world.park.spots.field;
const field = { x: fieldX, z: fieldZ };
const overlaps = (a, b, by) =>
  Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) > by && Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ) > by;

/** A room with one guest, moved by what their page says. */
function roomWith(id) {
  const room = createRoom({ code: "test" });
  let now = 60_000;
  reduce(room, { type: "join", id, name: id, look: { body: "a", scarf: "#c0563f" } }, now);
  return {
    say(x, z) {
      reduce(room, { type: "move", id, x, z, yaw: 0, moving: true }, (now += 100));
      const { x: atX, z: atZ } = snapshot(room).guests.find((guest) => guest.id === id);
      return { x: atX, z: atZ };
    },
  };
}

test("걸을 수 있는 곳은 하나의 목록이고, 방과 페이지가 같은 것을 쓴다", () => {
  assert.equal(walkable.allow, STREET);
  for (const rect of [world.pocket, world.festival.shooting.walk, ...world.sideLane.walk, ...park.walk])
    assert.ok(STREET.includes(rect), "계약의 칸이 그대로 들어 있다");
  for (const [x, z] of [[0, 2], [0, 15], [3.6, 18], [0, 28], [9, 28], [8.8, 33], [field.x, field.z]]) {
    assert.ok(onStreet(x, z), `(${x}, ${z})는 걸을 수 있다`);
    assert.deepEqual(clampToStreet({ x, z }, 0), { x, z }, "페이지는 그대로 둔다");
    assert.deepEqual(clampToWalk(x, z), { x, z }, "방도 그대로 둔다");
  }
  for (const [x, z] of [[-40, 5], [0, 400], [5, 22], [-4, 28], [3, 33], [20, 30], [40, 50]]) {
    assert.ok(!onStreet(x, z), `(${x}, ${z})는 걸을 수 없다`);
    const page = clampToStreet({ x, z }, 0);
    const room = clampToWalk(x, z);
    assert.ok(onStreet(page.x, page.z) && onStreet(room.x, room.z), "둘 다 가장자리로 데려온다");
    assert.deepEqual(page, room, "같은 자리로 데려온다");
  }
});

test("골목 끝에서 옆길, 샛길, 공원까지 걸을 수 있는 곳이 끊기지 않는다", () => {
  const body = 0.54;
  const [mouth, lane, passage] = world.sideLane.walk;
  assert.ok(overlaps(world.alleyRun, mouth, body), "골목과 옆길 어귀");
  assert.ok(overlaps(mouth, lane, body), "어귀와 옆길");
  assert.ok(overlaps(lane, passage, body), "옆길과 샛길");
  assert.ok(overlaps(passage, ground, body), "샛길과 공원");
  for (const rect of park.walk) {
    const { minX, maxX, minZ, maxZ } = park.bounds;
    assert.ok(rect.minX >= minX && rect.maxX <= maxX && rect.minZ >= minZ && rect.maxZ <= maxZ, "공원의 땅은 공원의 경계 안이다");
  }
});

test("방은 공원에 선 손님을 그 자리에 두고, 걸을 수 없는 곳이라는 말은 받지 않는다", () => {
  const room = roomWith("ha");
  assert.deepEqual(room.say(field.x, field.z), field, "공원 한가운데");
  assert.deepEqual(room.say(ground.minX, ground.maxZ), { x: ground.minX, z: ground.maxZ }, "공원의 모서리");
  const out = room.say(ground.maxX + 30, field.z);
  assert.deepEqual(out, { x: ground.maxX, z: field.z }, "공원 밖이라는 말은 공원 가장자리가 된다");
  for (const [x, z] of [[3, 33], [-4, 28], [20, 30], [0, 400], [-40, 50]]) {
    const at = room.say(x, z);
    assert.ok(at.x !== x || at.z !== z, `(${x}, ${z})에는 서지 못한다`);
    assert.ok(onStreet(at.x, at.z), "걸을 수 있는 곳으로 온다");
  }
});

test("구역은 가까이 가면 읽고, 그보다 멀어져야 내려놓는다", () => {
  const { minZ } = park.bounds;
  const x = 0;
  const at = (gap) => minZ - gap;
  assert.equal(districtGap(park, x, at(5)), 5);
  assert.equal(districtGap(park, field.x, field.z), 0, "안에서는 0");
  assert.equal(districtGap(park, park.bounds.maxX + 3, park.bounds.maxZ + 4), 5, "모서리에서는 모서리까지");
  for (const z of world.spawnZ)
    assert.ok(!wantsDistrict(park, world.alleyRun.maxX, z, false), "처음 서는 곳에서는 읽지 않는다");
  assert.ok(!wantsDistrict(park, x, at(park.near + 0.01), false), "near 밖에서는 읽지 않는다");
  assert.ok(wantsDistrict(park, x, at(park.near), false), "near에서 읽는다");
  assert.ok(wantsDistrict(park, x, at(park.near + DISTRICT_KEEP), true), "읽은 것은 더 멀리까지 둔다");
  assert.ok(!wantsDistrict(park, x, at(park.near + DISTRICT_KEEP + 0.01), true), "그보다 멀면 내려놓는다");

  // A guest who paces back and forth across the line reads it once and keeps it.
  let held = false;
  let changes = 0;
  for (let step = 0; step < 200; step++) {
    const next = wantsDistrict(park, x, at(park.near + Math.sin(step) * 0.5), held);
    if (next !== held) changes++;
    held = next;
  }
  assert.equal(changes, 1, "경계에서 서성여도 한 번 읽을 뿐이다");
  assert.ok(DISTRICT_KEEP >= 2 * 0.54, "두 거리는 한 걸음보다 넉넉히 떨어져 있다");
});

test("땅이 어느 구역의 것인지 안다", () => {
  assert.equal(districtAt(field.x, field.z), park);
  assert.equal(districtAt(0, 15), null, "골목은 어느 구역도 아니다");
  assert.equal(districtAt(9, 28), null, "옆길은 골목의 것이다");
});

test("첫 화면이 기다리는 모델에 구역은 없다", () => {
  const names = Object.keys(contract.models);
  assert.ok(names.includes(park.model), "공원은 계약의 모델이다");
  assert.ok(contract.modelsLow[park.model], "휴대폰용 가벼운 판이 있다");
  assert.ok(LAZY_MODELS.includes(park.model));
  for (const body of contract.guestLooks.body) {
    const first = firstModels(names, body);
    assert.deepEqual(first, ["alley", "yatai", "owner", "ramen", "guest_" + body, "festival"], "골목, 포장마차, 사장님, 라멘, 내 몸, 축제 자리뿐이다");
  }
});
