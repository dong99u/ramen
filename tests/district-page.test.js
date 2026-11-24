import assert from "node:assert/strict";
import test from "node:test";
import contract from "../shared/contract.json" with { type: "json" };
import { DISTRICTS, DISTRICT_KEEP } from "../shared/street.js";
import { createDistricts } from "../src/world/districts.js";

const { world } = contract;
const park = DISTRICTS.find((district) => district.name === "park");
const [fieldX, , fieldZ] = world.park.spots.field;
const field = { x: fieldX, z: fieldZ };

/** A page's districts over a world and a loader that only note what is asked of them. */
function page({ fail = () => false } = {}) {
  const log = [];
  const landing = [];
  const world = {
    districts: {
      ready: () => Promise.resolve(),
      add: (name) => log.push("in " + name),
      remove: (name) => log.push("out " + name),
    },
  };
  const loadModel = (name) => {
    log.push("read " + name);
    return new Promise((resolve, reject) => landing.push(() => (fail() ? reject(new Error("끊김")) : resolve({ name }))));
  };
  const changes = [];
  const districts = createDistricts({ world, loadModel, onChange: (name, on) => changes.push([name, on]) });
  return {
    log,
    changes,
    districts,
    /** Lets every read that is on its way land. */
    async land() {
      for (const done of landing.splice(0)) done();
      for (let i = 0; i < 5; i++) await Promise.resolve();
    },
  };
}
const quiet = (run) => async (t) => {
  t.mock.method(console, "warn", () => {});
  await run();
};

test("페이지는 제 손님이 가까이 가야 구역을 읽고, 다 읽은 뒤에 들이며, 멀리 가면 내려놓는다", async () => {
  const { log, changes, districts, land } = page();
  const { minZ } = park.bounds;
  districts.follow(null);
  assert.deepEqual(districts.describe(), { park: "out" }, "제 몸이 없는 동안에는 아무것도 읽지 않는다");
  // Up the alley from the spawn to its far end, a step at a time.
  for (let z = world.spawnZ[0]; z < minZ - park.near - 0.01; z += 0.2) districts.follow({ x: 0.2, z });
  assert.deepEqual(log, [], "near 밖에서는 청하지 않는다");
  assert.ok(districts.unread(field.x, field.z), "읽지 않은 구역에 선 손님은 그리지 않는다");
  assert.ok(!districts.unread(0, 15), "골목에 선 손님은 늘 그린다");

  districts.follow({ x: 0.2, z: minZ - park.near });
  assert.deepEqual(log, ["read park"]);
  assert.deepEqual(districts.describe(), { park: "reading" });
  for (let z = minZ - park.near; z < minZ; z += 0.2) districts.follow({ x: 0.2, z });
  assert.deepEqual(log, ["read park"], "읽는 동안 다시 청하지 않는다");
  assert.ok(districts.unread(field.x, field.z), "읽는 동안에도 아직 그리지 않는다");
  await land();
  assert.deepEqual(log, ["read park", "in park"]);
  assert.deepEqual(districts.describe(), { park: "in" });
  assert.ok(!districts.unread(field.x, field.z), "들어온 구역의 손님은 그린다");
  assert.deepEqual(changes, [["park", true]]);

  // On to the field and back: it stays in until the guest is well down the alley again.
  districts.follow(field);
  for (let z = minZ; z > minZ - park.near - DISTRICT_KEEP; z -= 0.2) districts.follow({ x: 0.2, z });
  assert.deepEqual(log, ["read park", "in park"], "near를 조금 벗어나도 그대로 둔다");
  districts.follow({ x: 0.2, z: minZ - park.near - DISTRICT_KEEP - 0.1 });
  assert.deepEqual(log, ["read park", "in park", "out park"]);
  assert.deepEqual(changes, [["park", true], ["park", false]]);
  assert.ok(districts.unread(field.x, field.z));

  // Pacing across the near line reads it once more and keeps it.
  for (let step = 0; step < 100; step++) {
    districts.follow({ x: 0.2, z: minZ - park.near + Math.sin(step) * 0.6 });
    await land();
  }
  assert.deepEqual(log.slice(3), ["read park", "in park"], "경계에서 서성여도 한 번 들일 뿐이다");
});

test("읽는 사이에 떠난 손님에게는 들이지 않고, 돌아오면 들인다", async () => {
  const { log, districts, land } = page();
  const near = { x: 0.2, z: park.bounds.minZ - 1 };
  const far = { x: 0.2, z: 5 };
  districts.follow(near);
  districts.follow(far);
  await land();
  assert.deepEqual(log, ["read park"], "없는 손님 앞에 구역을 세우지 않는다");
  assert.deepEqual(districts.describe(), { park: "out" });
  districts.follow(near);
  await land();
  assert.deepEqual(log, ["read park", "read park", "in park"]);
});

test("읽지 못한 구역은 잠시 뒤에 다시 청하고, 그동안 거듭 청하지 않는다", quiet(async () => {
  let broken = true;
  const { log, districts, land } = page({ fail: () => broken });
  const near = { x: 0.2, z: park.bounds.minZ - 1 };
  const t0 = performance.now();
  districts.follow(near, t0);
  await land();
  assert.deepEqual(districts.describe(), { park: "out" });
  for (let ms = 100; ms < 3000; ms += 100) districts.follow(near, t0 + ms);
  assert.deepEqual(log, ["read park"], "곧바로 되풀이해 청하지 않는다");
  broken = false;
  districts.follow(near, performance.now() + 5000);
  await land();
  assert.deepEqual(log, ["read park", "read park", "in park"]);
}));

test("치운 뒤에 도착한 구역은 들이지 않는다", async () => {
  const { log, districts, land } = page();
  districts.follow({ x: 0.2, z: park.bounds.minZ - 1 });
  districts.dispose();
  await land();
  assert.deepEqual(log, ["read park"]);
});
