import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { JUMP, standing, tickFeet } from "../shared/jump.js";
import { createPhysics } from "../src/world/physics.js";

await RAPIER.init();

const RADIUS = 0.27;
const WALK = 1.9 / 60;
const RUN = 3.4 / 60;

/** A col_ box as colliders.js reads it, turned `yaw` radians about Y. */
function box(name, [minX, maxX], [minZ, maxZ], [minY, maxY], yaw = 0) {
  return {
    name,
    cx: (minX + maxX) / 2,
    cz: (minZ + maxZ) / 2,
    ax: [Math.cos(yaw), -Math.sin(yaw)],
    az: [Math.sin(yaw), Math.cos(yaw)],
    hx: (maxX - minX) / 2,
    hz: (maxZ - minZ) / 2,
    minY,
    maxY,
  };
}

/** The little of an Object3D that physics.js reads and writes: a can lying on its side along Z. */
function thing(x, y, z) {
  return {
    position: { x, y, z, set(px, py, pz) { Object.assign(this, { x: px, y: py, z: pz }); } },
    quaternion: { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2, set(qx, qy, qz, qw) { Object.assign(this, { x: qx, y: qy, z: qz, w: qw }); } },
  };
}

function withPhysics(colliders, run) {
  const physics = createPhysics(RAPIER, colliders);
  try {
    return run(physics);
  } finally {
    physics.dispose();
  }
}

/** Walks `frames` frames of (dx, dz) with the feet on the ground. */
function walk(physics, pose, dx, dz, frames, feet = 0) {
  for (let i = 0; i < frames; i++) physics.slide(pose, dx, dz, RADIUS, feet);
  return pose;
}

const near = (actual, expected, slack, what) =>
  assert.ok(Math.abs(actual - expected) <= slack, `${what}: ${actual} is not within ${slack} of ${expected}`);

test("벽으로 걸어가면 벽 앞에서 멈추고, 비스듬히 가면 벽을 따라 미끄러진다", () => {
  withPhysics([box("col_wall", [2, 2.4], [-5, 5], [0, 3.4])], (physics) => {
    const straight = walk(physics, { x: 0, z: 0 }, WALK, 0, 240);
    near(straight.x, 2 - RADIUS, 0.01, "벽에서 반지름만큼 떨어져 멈춘다");
    near(straight.z, 0, 1e-3, "곧장 걸어가면 옆으로 밀리지 않는다");
    const running = walk(physics, { x: 0, z: 0 }, RUN, 0, 240);
    near(running.x, 2 - RADIUS, 0.01, "달려가도 같은 자리에서 멈춘다");
    const slant = walk(physics, { x: 1.5, z: 0 }, WALK, WALK / 2, 120);
    near(slant.x, 2 - RADIUS, 0.01, "비스듬히 가도 벽을 넘지 않는다");
    near(slant.z, 60 * WALK, 0.02, "벽을 따라가는 걸음은 그대로 간다");
  });
});

test("돌아앉은 상자도 제 면에서 막는다", () => {
  const yaw = Math.PI / 6;
  withPhysics([box("col_turned", [-1, 1], [-0.2, 0.2], [0, 2], yaw)], (physics) => {
    // The box's long side faces its own +Z, which is (sin yaw, cos yaw) in the world.
    const out = { x: Math.sin(yaw), z: Math.cos(yaw) };
    const pose = walk(physics, { x: out.x * 2, z: out.z * 2 }, -out.x * WALK, -out.z * WALK, 240);
    near(pose.x * out.x + pose.z * out.z, 0.2 + RADIUS, 0.01, "면에서 반지름만큼");
  });
});

test("손님보다 조금 좁은 틈(포장마차 기둥과 끝 의자 사이)은 지나가고, 더 좁으면 못 지나간다", () => {
  const gap = (width) => [box("col_a", [-1, 0], [-0.2, 0.2], [0, 2]), box("col_b", [width, width + 1], [-0.2, 0.2], [0, 2])];
  withPhysics(gap(0.531), (physics) => {
    assert.ok(walk(physics, { x: 0.2655, z: -1 }, 0, WALK, 120).z > 1, "0.531 m 틈은 지나간다");
  });
  withPhysics(gap(0.5), (physics) => {
    assert.ok(walk(physics, { x: 0.25, z: -1 }, 0, WALK, 120).z < -0.2, "0.5 m 틈은 못 지나간다");
  });
});

test("벽 안에서 시작한 손님은 걸으면 벽 밖으로 나온다", () => {
  // The bench: a guest gets up from a seat that is inside its box.
  withPhysics([box("col_bench", [4.5, 5.15], [-1.8, -0.2], [0, 0.42]), box("col_wall", [5, 5.35], [-3.5, 4.8], [0, 3.4])], (physics) => {
    const still = physics.slide({ x: 4.75, z: -0.62 }, 0, 0, RADIUS, 0);
    assert.deepEqual(still, { x: 4.75, z: -0.62 }, "가만히 있으면 그대로다");
    const pose = walk(physics, { x: 4.75, z: -0.62 }, 0, -WALK, 3);
    near(pose.x, 4.5 - RADIUS, 0.01, "벤치 앞으로 나온다");
    assert.ok(pose.z < -0.62, "걷던 쪽으로 간다");
  });
});

test("JUMP.reach 이하의 상자 위에는 올라서고, 더 높은 상자는 벽이다", () => {
  const colliders = [box("col_crate", [1, 2], [-0.5, 0.5], [0, 0.45]), box("col_stool", [1, 2], [2, 3], [0, 0.68])];
  withPhysics(colliders, (physics) => {
    assert.equal(physics.floorUnder(1.5, 0, 0.45), 0.45, "발이 윗면 높이에 있으면 상자가 받친다");
    assert.equal(physics.floorUnder(1.5, 0, 1), 0.45, "그 위 공중에서도 아래 상자가 바닥이다");
    assert.equal(physics.floorUnder(1.5, 0, 0), 0, "땅에 선 발은 상자 위가 아니다");
    assert.equal(physics.floorUnder(1.5, 2.5, 0.68), 0, "닿지 않는 높이의 윗면은 바닥이 아니다");
    assert.equal(physics.floorUnder(1.5, 2.5, 2), 0, "위에서 떨어져도 마찬가지다");

    /** Walks toward +X from `pose`, pressing jump at frame `at` and holding it. */
    function jumpAt(pose, at, frames = 90) {
      const feet = standing();
      for (let i = 0; i < frames; i++) {
        physics.slide(pose, WALK, 0, RADIUS, feet.y);
        tickFeet(feet, { floorAt: (y) => physics.floorUnder(pose.x, pose.z, y), pressed: i === at, held: true });
      }
      return feet;
    }
    const onCrate = { x: 0.4, z: 0 };
    const up = jumpAt(onCrate, 2, 40);
    assert.equal(up.y, 0.45, "뛰어서 상자 위에 선다");
    assert.equal(up.body, null);
    assert.ok(onCrate.x > 1 && onCrate.x < 2, "상자 위에 있다");

    const blocked = walk(physics, { x: 0.4, z: 0 }, WALK, 0, 60);
    near(blocked.x, 1 - RADIUS, 0.01, "뛰지 않으면 상자는 벽이다");

    const atStool = { x: 0.4, z: 2.5 };
    const down = jumpAt(atStool, 2);
    assert.equal(down.y, 0, "높은 상자 위에는 서지 못한다");
    near(atStool.x, 1 - RADIUS, 0.01, "뛰어도 그 앞에서 막힌다");
  });
});

test("윗면 가장자리에서 JUMP.footing만큼은 발이 걸친다", () => {
  withPhysics([box("col_crate", [1, 2], [-0.5, 0.5], [0, 0.45])], (physics) => {
    assert.equal(physics.floorUnder(2 + JUMP.footing - 0.005, 0, 0.45), 0.45, "가장자리 밖 footing 안");
    assert.equal(physics.floorUnder(2 + JUMP.footing + 0.005, 0, 0.45), 0, "가장자리 밖 footing 너머");
    assert.equal(physics.floorUnder(1.5, -0.5 - JUMP.footing + 0.005, 0.45), 0.45, "다른 변에서도");
    assert.equal(physics.floorUnder(1.5, -0.5 - JUMP.footing - 0.005, 0.45), 0);

    // Walking off the top: the feet come down, and the guest ends beside the box, not in it.
    const pose = { x: 1.5, z: 0 };
    const feet = standing(0.45);
    let left = null;
    for (let i = 0; i < 90; i++) {
      physics.slide(pose, WALK, 0, RADIUS, feet.y);
      tickFeet(feet, { floorAt: (y) => physics.floorUnder(pose.x, pose.z, y) });
      if (left === null && feet.body) left = pose.x;
    }
    near(left, 2 + JUMP.footing, WALK + 1e-6, "footing을 지나면 떨어지기 시작한다");
    assert.equal(feet.y, 0, "땅에 내려선다");
    assert.ok(pose.x >= 2 + RADIUS - 0.01, `상자 옆에 선다: ${pose.x}`);
  });
});

test("광선은 상자에서 멈추고, 길이 비면 끝까지 간다", () => {
  withPhysics([box("col_wall", [2, 2.4], [-5, 5], [0, 3.4]), box("col_shelf", [-3, -2], [-1, 1], [0.85, 1.6])], (physics) => {
    const eye = { x: 0, y: 1.4, z: 0 };
    near(physics.castRay(eye, { x: 1, y: 0, z: 0 }, 5), 2, 1e-4, "벽까지");
    assert.equal(physics.castRay(eye, { x: 1, y: 0, z: 0 }, 1.5), 1.5, "벽에 못 미치는 길이");
    assert.equal(physics.castRay(eye, { x: 0, y: 0, z: 1 }, 5), 5, "빈 길");
    near(physics.castRay(eye, { x: -1, y: 0, z: 0 }, 5), 2, 1e-4, "떠 있는 상자도 그 높이에서는 막는다");
    assert.equal(physics.castRay({ x: 0, y: 0.5, z: 0 }, { x: -1, y: 0, z: 0 }, 5), 5, "그 아래로는 지나간다");
    assert.equal(physics.castRay({ x: 2.2, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, 5), 0, "상자 안에서 시작하면 0");
    assert.equal(physics.castRay(eye, { x: 0, y: -1, z: 0 }, 5), 5, "땅은 막지 않는다");
    physics.addProp(thing(0, 0.033, 1), { shape: { capsule: [0.033, 0.052] }, mass: 0.04 });
    physics.step(1 / 60);
    assert.equal(physics.castRay({ x: 0, y: 0.03, z: 0 }, { x: 0, y: 0, z: 1 }, 5), 5, "굴러다니는 것도 막지 않는다");
  });
});

test("구역의 상자는 들어와 있는 동안만 막고, 내려놓으면 그 자리를 지나간다", () => {
  withPhysics([box("col_wall", [-6, -5.6], [-5, 5], [0, 3.4])], (physics) => {
    const district = [box("col_park_bench", [2, 2.6], [-1, 1], [0, 0.42]), box("col_park_toilet", [4, 6], [-1, 1], [0, 2.6])];
    const eye = { x: 0, y: 1.4, z: 0 };
    assert.equal(physics.castRay(eye, { x: 1, y: 0, z: 0 }, 9), 9, "구역이 없을 때는 길이 비어 있다");
    near(walk(physics, { x: 0, z: 0 }, WALK, 0, 300).x, 300 * WALK, 1e-6, "없는 구역은 걸음을 막지 않는다");

    const set = physics.addBoxes(district);
    assert.equal(set.length, 2);
    physics.step(1 / 60);
    near(physics.castRay(eye, { x: 1, y: 0, z: 0 }, 9), 4, 1e-4, "광선은 화장실 벽에서 멈춘다");
    near(walk(physics, { x: 0, z: 0 }, WALK, 0, 300).x, 2 - RADIUS, 0.01, "걸음은 벤치 앞에서 멈춘다");
    assert.equal(physics.floorUnder(2.3, 0, 0.5), 0.42, "벤치 위에는 올라설 수 있다");
    near(walk(physics, { x: 3.2, z: 0 }, WALK, 0, 300).x, 4 - RADIUS, 0.01, "화장실은 벽이다");
    near(walk(physics, { x: 0, z: 0 }, -WALK, 0, 300).x, -5.6 + RADIUS, 0.01, "처음부터 있던 벽은 그대로다");

    // A can that leans on the bench falls to the ground when the bench is taken away.
    const can = physics.addProp(thing(2.3, 0.6, 0), { shape: { capsule: [0.033, 0.052] }, mass: 0.04 });
    const away = { x: -3, z: 3 };
    for (let i = 0; i < 600 && !can.resting; i++) {
      physics.slide(away, 0, 0, RADIUS, 0);
      physics.step(1 / 60);
    }
    near(can.at[1], 0.42 + 0.033, 0.005, "캔은 벤치 위에 누워 있다");

    physics.removeBoxes(set);
    assert.equal(set.length, 0, "내려놓은 묶음은 비어 있다");
    assert.equal(physics.castRay(eye, { x: 1, y: 0, z: 0 }, 9), 9, "내려놓자마자 길이 빈다");
    near(walk(physics, { x: 0, z: 0 }, WALK, 0, 300).x, 300 * WALK, 1e-6, "벤치와 화장실이 있던 자리를 지나간다");
    assert.equal(physics.floorUnder(2.3, 0, 0.5), 0, "벤치가 있던 자리는 땅이다");
    for (let i = 0; i < 600; i++) {
      physics.slide(away, 0, 0, RADIUS, 0);
      physics.step(1 / 60);
      if (i > 30 && can.resting) break;
    }
    near(can.at[1], 0.033, 0.005, "벤치에 놓였던 캔은 땅으로 내려온다");
    near(walk(physics, { x: 0, z: 0 }, -WALK, 0, 300).x, -5.6 + RADIUS, 0.01, "골목의 벽은 남아 있다");

    const again = physics.addBoxes(district);
    physics.step(1 / 60);
    near(walk(physics, { x: 0, z: 0 }, WALK, 0, 300).x, 2 - RADIUS, 0.01, "다시 들이면 다시 막는다");
    // A guest whom the district comes in around is put outside its box by their next step.
    const caught = walk(physics, { x: 5, z: 0.6 }, 0, WALK, 1);
    assert.ok(caught.z >= 1 + RADIUS - 0.01, `화장실 안에 서 있던 손님은 밖으로 나온다: ${caught.z}`);
    physics.removeBoxes(again);
  });
});

/** A street 4 m wide and 8 m long with a wall on every side. */
const STREET = [
  box("col_left", [-2.4, -2], [-4, 4], [0, 3.4]),
  box("col_right", [2, 2.4], [-4, 4], [0, 3.4]),
  box("col_near", [-2.4, 2.4], [-4.4, -4], [0, 3.4]),
  box("col_far", [-2.4, 2.4], [4, 4.4], [0, 3.4]),
];
const inStreet = (x, z) => Math.abs(x) <= 2 && Math.abs(z) <= 4;
const CAN = { shape: { capsule: [0.033, 0.052] }, mass: 0.04 };

/** Steps the world with the guest standing at `pose` until `prop` lies still, at most `seconds`. */
function settle(physics, pose, prop, seconds = 20) {
  for (let i = 0; i < seconds * 60 && !prop.resting; i++) {
    physics.slide(pose, 0, 0, RADIUS, 0);
    physics.step(1 / 60);
  }
  return prop.resting;
}

test("걸어가서 부딪힌 캔은 밀려나고, 골목 안에서 멈춘다", () => {
  for (const [what, pace] of [["걸어서", WALK], ["달려서", RUN]]) {
    withPhysics(STREET, (physics) => {
      const object = thing(0.6, 0.033, 0.02);
      const can = physics.addProp(object, { ...CAN, inside: inStreet });
      const pose = { x: -1, z: 0 };
      assert.ok(settle(physics, pose, can), "놓인 캔은 곧 가만히 있는다");
      const [startX, , startZ] = can.at;
      for (let i = 0; i < 2.2 / pace; i++) {
        physics.slide(pose, pace, 0, RADIUS, 0);
        physics.step(1 / 60);
      }
      near(pose.x, 1.2, 0.05, `${what}: 캔은 손님을 막지 않는다`);
      assert.ok(settle(physics, pose, can), `${what}: 밀린 캔은 다시 멈춘다`);
      const [x, y, z] = can.at;
      assert.ok(Math.hypot(x - startX, z - startZ) > 0.2, `${what}: 캔이 밀려났다 (${x}, ${z})`);
      assert.ok(inStreet(x, z) && Math.abs(x) < 2 && Math.abs(z) < 4, `${what}: 골목 안에 있다 (${x}, ${z})`);
      near(y, 0.033, 0.003, `${what}: 땅 위에 누워 있다`);
      assert.ok(Math.hypot(x - pose.x, z - pose.z) >= RADIUS, `${what}: 손님 발 밖에 있다`);
      assert.deepEqual([object.position.x, object.position.y, object.position.z], [x, y, z], "그려지는 물건이 같은 자리에 있다");
    });
  }
});

test("캔을 뛰어넘으면 건드리지 않는다", () => {
  withPhysics(STREET, (physics) => {
    const can = physics.addProp(thing(0, 0.033, 0), CAN);
    const pose = { x: -1, z: 0 };
    settle(physics, pose, can);
    const before = can.at;
    for (let i = 0; i < 2 / WALK; i++) {
      physics.slide(pose, WALK, 0, RADIUS, 0.5);
      physics.step(1 / 60);
    }
    assert.deepEqual(can.at, before);
  });
});

test("골목 밖으로 나가거나 세상 아래로 떨어진 것은 처음 자리로 돌아온다", () => {
  withPhysics([], (physics) => {
    const object = thing(0.5, 0.033, 0);
    const can = physics.addProp(object, { ...CAN, inside: (x) => x < 1.5 });
    const pose = { x: -0.5, z: 0 };
    settle(physics, pose, can);
    let furthest = 0;
    for (let i = 0; i < 300; i++) {
      physics.slide(pose, RUN, 0, RADIUS, 0);
      physics.step(1 / 60);
      furthest = Math.max(furthest, object.position.x);
    }
    assert.ok(furthest < 1.5, `밖에 있는 모습은 그려지지 않는다: ${furthest}`);
    assert.ok(settle(physics, pose, can));
    near(can.at[0], 0.5, 0.01, "처음 자리");

    const fallen = thing(3, -5, 3);
    const lost = physics.addProp(fallen, CAN);
    physics.step(1 / 60);
    assert.deepEqual(lost.at, [3, -5, 3], "떨어진 것은 놓인 자리로 돌아간다");
  });
});

test("다른 손님이 굴리는 것은 이끄는 대로 가고, 발에도 다른 캔에도 걸리지 않다가, 놓이면 다시 채인다", () => {
  withPhysics(STREET, (physics) => {
    const object = thing(0.6, 0.033, 0);
    const led = physics.addProp(object, { ...CAN, inside: inStreet });
    const bystander = physics.addProp(thing(0.6, 0.033, 1), CAN);
    const pose = { x: -1, z: 0 };
    settle(physics, pose, bystander);
    const lay = bystander.at;
    const flat = [Math.SQRT1_2, 0, 0, Math.SQRT1_2];
    const turned = [0.5, 0.5, -0.5, 0.5];

    // The guest walks through where it is.
    for (let i = 0; i < 80; i++) {
      physics.slide(pose, WALK, 0, RADIUS, 0);
      led.follow([0.6, 0.033, 0], flat);
      physics.step(1 / 60);
    }
    assert.ok(pose.x > 1.4, "손님은 지나갔다");
    near(led.at[0], 0.6, 1e-6, "발에 채이지 않는다");
    near(led.at[2], 0, 1e-6, "발에 채이지 않는다");
    // It is carried through the other can, through the far wall and out of the street.
    for (let i = 0; i <= 120; i++) {
      physics.slide(pose, 0, 0, RADIUS, 0);
      led.follow([0.6, 0.033, i * 0.04], turned);
      physics.step(1 / 60);
    }
    near(led.at[2], 4.8, 1e-3, "이끄는 자리를 따라간다");
    assert.ok(!inStreet(led.at[0], led.at[2]), "골목 밖이어도 제자리로 돌려놓지 않는다");
    near(led.rot[1], 0.5, 1e-3, "도는 것도 따라간다");
    near(object.position.z, led.at[2], 1e-6, "그려지는 물건도 같이 간다");
    assert.deepEqual(bystander.at, lay, "지나간 자리의 다른 캔을 건드리지 않는다");
    assert.ok(bystander.resting);

    led.lay([0.2, 0.033, 0.01], flat);
    assert.ok(led.resting, "놓인 것은 가만히 있다");
    near(object.position.x, 0.2, 1e-6, "그려지는 물건이 놓인 자리에 있다");
    near(object.position.z, 0.01, 1e-6, "그려지는 물건이 놓인 자리에 있다");
    for (let i = 0; i < 30; i++) {
      physics.slide(pose, 0, 0, RADIUS, 0);
      physics.step(1 / 60);
      assert.ok(led.resting, "누가 건드릴 때까지 가만히 있다");
    }
    assert.ok(Math.hypot(led.at[0] - 0.2, led.at[2] - 0.01) < 0.005, `그 자리에서 (${led.at})`);
    near(led.at[1], 0.033, 0.002, "땅 위에");
    for (let i = 0; i < 50; i++) {
      physics.slide(pose, -WALK, 0, RADIUS, 0);
      physics.step(1 / 60);
    }
    assert.ok(!led.resting && led.at[0] < 0.15, `놓인 뒤에는 다시 발에 채인다 (${led.at})`);
    assert.ok(settle(physics, pose, led), "그리고 다시 멈춘다");
    near(led.at[1], 0.033, 0.003, "땅 위에 누워 있다");
  });
});

test("긴 멈춤은 한 걸음씩 따라잡지 않고, 치운 뒤에 새로 지을 수 있다", () => {
  const first = createPhysics(RAPIER, STREET);
  const object = thing(0, 1, 0);
  first.addProp(object, CAN);
  first.step(30);
  assert.ok(object.position.y > 0.6, `0.25초만 흐른다: ${object.position.y}`);
  first.dispose();
  withPhysics(STREET, (physics) => {
    near(walk(physics, { x: 0, z: 0 }, WALK, 0, 120).x, 2 - RADIUS, 0.01, "다시 지은 세상의 벽");
  });
});
