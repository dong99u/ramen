import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { LOOSE, looseIn, things } from "../shared/loose.js";
import { inputFor, parseClientMessage, tickHz, toServer } from "../shared/protocol.js";
import { createRoom, reduce, snapshot } from "../shared/room-core.js";
import { onStreet } from "../shared/street.js";
import { createLitter, nextState } from "../src/world/litter.js";
import { createPhysics } from "../src/world/physics.js";

await RAPIER.init();

const RADIUS = 0.27;
const RUN = 3.4 / 60;
const FRAME = 1000 / 60;
const look = { body: "a", scarf: "#c0563f" };
/** The left wall of the alley run, which the cans lie along. */
const WALL = [{ name: "col_left", cx: -2.9, cz: 12, ax: [1, 0], az: [0, 1], hx: 0.3, hz: 10, minY: 0, maxY: 3 }];
const ids = Object.keys(things);
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The little of an Object3D that litter.js and physics.js use. */
const model = {
  clone: () => ({
    position: { set(x, y, z) { Object.assign(this, { x, y, z }); } },
    quaternion: { set(x, y, z, w) { Object.assign(this, { x, y, z, w }); } },
    removeFromParent() {},
  }),
};

/**
 * A cart and the pages of its guests. Each page has its own physics and its
 * own cans, and the room is the real reducer. A frame is a sixtieth of a
 * second on every page; at the room's tick each page tells the room where its
 * guest stands and gets the room's snapshot.
 */
function cart(t) {
  const room = createRoom({ code: "litter" });
  const clock = { now: 100_000 };
  const pages = [];
  let frames = 0;

  /**
   * A guest's page, standing at (x, z). `keeps: false` is a room of the build
   * before loose things, `walls` the col_ boxes of its alley, and `told` where
   * the room is told the guest stands when that is not where the page has them.
   */
  function page(id, x, z, { keeps = true, walls = WALL, told = null } = {}) {
    reduce(room, { type: "join", id, name: id, look }, clock.now);
    const physics = createPhysics(RAPIER, walls);
    t.after(() => physics.dispose());
    const litter = createLitter({ scene: { add() {} }, physics, props: { take: async () => model }, clock: () => clock.now });
    const mine = {
      id,
      pose: { x, z },
      /** Metres a frame, and for how many more frames. */
      stride: { x: 0, z: 0, frames: 0 },
      sent: [],
      state: snapshot(room),
      /** The states each can has been in, in order. */
      history: Object.fromEntries(ids.map((can) => [can, ["free"]])),
      cans: () => Object.fromEntries(litter.describe().map((can) => [can.id, can])),
      run(dx, dz, metres) {
        mine.stride = { x: dx * RUN, z: dz * RUN, frames: Math.round(metres / RUN) };
      },
      client: {
        id,
        get state() {
          return mine.state;
        },
        keepsLoose: (thing) => keeps && Object.hasOwn(things, thing),
        sampleLoose: () => null,
        loose(thing, place) {
          const { msg } = parseClientMessage(JSON.stringify(toServer.loose(thing, place)));
          mine.sent.push({ ...msg, when: clock.now });
          reduce(room, inputFor.loose(msg, id), clock.now);
          return true;
        },
      },
      frame(tick) {
        const { stride, pose } = mine;
        const walking = stride.frames > 0;
        if (walking) stride.frames -= 1;
        physics.slide(pose, walking ? stride.x : 0, walking ? stride.z : 0, RADIUS, 0);
        if (tick) {
          reduce(room, { type: "move", id, ...(told ?? pose), yaw: 0, moving: walking }, clock.now);
          mine.state = snapshot(room);
        }
        litter.update(pose, mine.client);
        physics.step(1 / 60);
        for (const can of litter.describe()) if (mine.history[can.id].at(-1) !== can.state) mine.history[can.id].push(can.state);
      },
    };
    pages.push(mine);
    return mine;
  }

  /** Runs every page until each has its cans and they all lie still, nobody's; at least `least` seconds and at most `most`. */
  async function settle(least = 0.5, most = 30) {
    const still = () => pages.every((mine) => { const cans = Object.values(mine.cans()); return cans.length === ids.length && cans.every((can) => can.resting); });
    for (let n = 0; n < most * 60; n += 1) {
      clock.now += FRAME;
      frames += 1;
      const tick = frames % (60 / tickHz) === 0;
      if (tick) reduce(room, { type: "tick" }, clock.now);
      for (const mine of pages) mine.frame(tick);
      // The cans are read from props.glb: that promise settles between frames.
      await null;
      if (n >= least * 60 && pages.every((mine) => mine.stride.frames === 0) && still()) return;
    }
    throw Error("캔이 멈추지 않음: " + JSON.stringify([pages.map((mine) => [mine.cans(), mine.sent.slice(-3)]), room.loose]));
  }

  return { room, clock, page, settle };
}

/** Every page has every can within 5 cm of where `first` has it. */
function agree(first, ...others) {
  for (const other of others)
    for (const id of ids) {
      const gap = apart(first.cans()[id].at, other.cans()[id].at);
      assert.ok(gap <= 0.05, `${id}: ${first.id}의 화면과 ${other.id}의 화면이 ${gap.toFixed(3)} m 다르다`);
    }
}

test("캔의 주인: 깨어나면 내 것, 방이 다른 손님을 대면 그 손님 것, 방이 놓으면 누구의 것도 아니다", () => {
  const quiet = { theirs: false, awake: false, settled: false };
  assert.equal(nextState("free", quiet), "free");
  assert.equal(nextState("free", { ...quiet, awake: true }), "mine", "내 발이나 내 캔에 맞아 깨어남");
  assert.equal(nextState("mine", { ...quiet, awake: true }), "mine");
  assert.equal(nextState("mine", quiet), "mine", "멈췄어도 방이 아직 모르면 내 것");
  assert.equal(nextState("mine", { ...quiet, settled: true }), "free", "멈췄고 방도 그렇게 안다");
  for (const state of ["free", "mine", "theirs"])
    assert.equal(nextState(state, { theirs: true, awake: true, settled: true }), "theirs", `${state}: 방이 다른 주인을 대면 언제든`);
  assert.equal(nextState("theirs", { ...quiet, awake: true }), "free", "방이 놓으면 깨어 있었든 아니든");
  assert.equal(nextState("theirs", quiet), "free");
});

test("한 손님이 찬 캔: 찬 화면에서는 내 것이었다가 놓이고, 보는 화면에서는 그 손님 것이었다가 같은 자리에 놓이고, 늦게 온 화면도 거기서 본다", async (t) => {
  const alley = cart(t);
  const kicker = alley.page("kicker", -2.42, 13.2);
  const watcher = alley.page("watcher", 0.5, 6);
  await alley.settle();
  for (const id of ids) assert.ok(apart(kicker.cans()[id].at, things[id].at) < 0.005, `${id}은 놓인 자리에 가만히 있다`);
  assert.deepEqual(kicker.sent, [], "가만히 있는 캔은 방에 말하지 않는다");

  kicker.run(0, -1, 2.2);
  const from = alley.clock.now;
  await alley.settle();
  const kicked = ids.filter((id) => apart(kicker.cans()[id].at, things[id].at) > 0.2);
  assert.ok(kicked.length > 0, "달려가 부딪힌 캔이 밀려났다");
  for (const id of ids) {
    const moved = kicker.history[id].length > 1;
    assert.deepEqual(kicker.history[id], moved ? ["free", "mine", "free"] : ["free"], `찬 화면의 ${id}`);
    assert.deepEqual(watcher.history[id], moved ? ["free", "theirs", "free"] : ["free"], `보는 화면의 ${id}`);
    const lies = looseIn(snapshot(alley.room), id);
    assert.equal(lies.owner, null);
    assert.ok(apart(lies.at, kicker.cans()[id].at) < 0.01, `방은 ${id}을 찬 화면이 멈춘 자리에 둔다 (${lies.at}, ${kicker.cans()[id].at})`);
    assert.ok(onStreet(lies.at[0], lies.at[2]));
  }
  agree(kicker, watcher);
  assert.deepEqual(watcher.sent, [], "보는 화면은 방에 아무 말도 하지 않는다");

  const seconds = (alley.clock.now - from) / 1000;
  assert.ok(kicker.sent.length <= seconds * (1000 / LOOSE.pageMs) + 1, `화면 하나는 1초에 스무 번까지만 말한다 (${kicker.sent.length}번, ${seconds.toFixed(1)}초)`);
  for (const id of kicked) {
    const times = kicker.sent.filter((msg) => msg.id === id).map((msg) => msg.when);
    assert.ok(times.every((at, n) => n === 0 || at - times[n - 1] >= LOOSE.sendMs - 1), `${id}은 틱보다 자주 말하지 않는다`);
    assert.equal(kicker.sent.filter((msg) => msg.id === id).at(-1).rest, true, "마지막 말은 멈췄다는 말이다");
  }

  const late = alley.page("late", 1, 5);
  await alley.settle();
  agree(kicker, late);
  assert.deepEqual(late.sent, []);
  assert.ok(ids.every((id) => late.history[id].length === 1), "늦게 온 화면의 캔은 처음부터 누구의 것도 아니다");
});

test("두 손님이 같은 순간에 같은 캔을 차면 방이 먼저 들은 손님의 것이 되고, 두 화면은 같은 자리에서 끝난다", async (t) => {
  const alley = cart(t);
  const [x, , z] = things.can_3.at;
  const first = alley.page("first", x, z + 0.8);
  const second = alley.page("second", x, z - 0.8);
  await alley.settle();
  // Both reach it in the same frame, from either side.
  first.run(0, -1, 0.62);
  second.run(0, 1, 0.62);
  await alley.settle();
  // What either does to it afterwards (it may come to lie against the other's feet) is another kick.
  assert.deepEqual(first.history.can_3.slice(0, 3), ["free", "mine", "free"], "먼저 들린 손님은 멈출 때까지 제 캔을 굴린다");
  assert.deepEqual(second.history.can_3.slice(0, 4), ["free", "mine", "theirs", "free"], "둘째는 잠깐 제 것인 줄 알다가 방의 말을 따른다");
  const claimed = (page) => page.sent.find((msg) => msg.id === "can_3").when;
  assert.ok(Math.abs(claimed(second) - claimed(first)) < 1000 / tickHz, "둘은 같은 틱에 방에 말했다");
  assert.ok(apart(first.cans().can_3.at, things.can_3.at) > 0.05, "캔은 움직였다");
  agree(first, second);
});

test("방이 받지 않는 캔: 방이 멀리 있다고 아는 손님이 찬 캔은 멈춘 뒤 방이 아는 자리로 돌아온다", async (t) => {
  const alley = cart(t);
  const [x, , z] = things.can_3.at;
  const ghost = alley.page("ghost", x, z + 0.8, { told: { x: 1, z: z - LOOSE.reach - 2 } });
  await alley.settle();
  // On past the cans: the guest does not end up standing where one is laid.
  ghost.run(0, -1, 2.4);
  await alley.settle();
  assert.deepEqual(ghost.history.can_3, ["free", "mine", "free"]);
  assert.ok(ghost.sent.some((msg) => msg.id === "can_3"), "방에 말은 했다");
  assert.ok(apart(ghost.cans().can_3.at, things.can_3.at) < 0.005, `방이 아는 자리, 놓인 자리로 돌아왔다 (${ghost.cans().can_3.at})`);
  assert.equal("loose" in snapshot(alley.room), false, "방은 그대로다");
});

test("골목 밖으로 나간 캔은 찬 화면이 처음 자리에 돌려놓고, 방과 다른 화면도 거기서 본다", async (t) => {
  const alley = cart(t);
  const [x, , z] = things.can_0.at;
  // No wall on this page's left: the can rolls off the paving.
  const kicker = alley.page("kicker", x + 0.9, z, { walls: [] });
  const watcher = alley.page("watcher", 0.5, 6);
  await alley.settle();
  kicker.run(-1, 0, 2);
  await alley.settle();
  const told = kicker.sent.filter((msg) => msg.id === "can_0");
  assert.ok(told.length >= 2 && told.at(-1).rest, "찬 것과 멈춘 것을 방에 말했다");
  assert.ok(kicker.sent.every((msg) => onStreet(msg.at[0], msg.at[2])), "골목 밖의 자리는 말한 적이 없다");
  assert.ok(apart(kicker.cans().can_0.at, things.can_0.at) < 0.005, `처음 자리로 돌아왔다 (${kicker.cans().can_0.at})`);
  const lies = looseIn(snapshot(alley.room), "can_0");
  assert.ok(lies.t > 0 && lies.owner === null && apart(lies.at, things.can_0.at) <= 0.002, "방도 돌아온 것을 들었다");
  agree(kicker, watcher);
});

test("캔을 모르는 지난 서버와 방이 없는 화면: 캔은 이 화면만의 것이고, 방에 아무 말도 하지 않는다", async (t) => {
  const alley = cart(t);
  const [x, , z] = things.can_3.at;
  const old = alley.page("old", x, z + 0.8, { keeps: false });
  await alley.settle();
  old.run(0, -1, 2.4);
  await alley.settle();
  assert.deepEqual(old.sent, []);
  assert.deepEqual(old.history.can_3, ["free", "mine", "free"]);
  assert.ok(apart(old.cans().can_3.at, things.can_3.at) > 0.05, "찬 자리에 그대로 있다");
  assert.equal("loose" in snapshot(alley.room), false);

  const physics = createPhysics(RAPIER, WALL);
  t.after(() => physics.dispose());
  const alone = createLitter({ scene: { add() {} }, physics, props: { take: async () => model } });
  const pose = { x, z: z + 0.8 };
  alone.update(pose);
  await null;
  for (let n = 0; n < 600; n += 1) {
    physics.slide(pose, 0, n < 40 ? -RUN : 0, RADIUS, 0);
    alone.update(pose, null);
    physics.step(1 / 60);
  }
  const can = alone.describe().find((entry) => entry.id === "can_3");
  assert.ok(can.resting && apart(can.at, things.can_3.at) > 0.05, JSON.stringify(can));
});
