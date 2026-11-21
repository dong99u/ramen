import test from "node:test";
import assert from "node:assert/strict";
import { plays, whyNot } from "../shared/play.js";
import { createRoom, defaultRules, reduce, snapshot, stoolSpots } from "../shared/room-core.js";

const look = { body: "a", scarf: "#c0563f" };

/** Six on the stools and `standing` on their feet; `waiting` of them stand in the line in that order. */
function cart(standing, waiting = standing) {
  const room = createRoom({ code: "tap", rules: { idleAskMs: 1e9, doneAskMs: 1e9, slowMs: 1e9, lingerMs: 1e9 } });
  let now = 1000;
  const feed = (input, wait = 0) => reduce(room, input, (now += wait));
  const join = (id, extra) => feed({ type: "join", id, name: id, look, ...extra });
  for (let stool = 0; stool < 6; stool += 1) {
    join("s" + stool);
    feed({ type: "move", id: "s" + stool, x: stoolSpots[stool].x, z: 1.9, yaw: Math.PI, moving: false });
    feed({ type: "act", id: "s" + stool, action: "sit", stool });
  }
  for (const id of standing) join(id);
  for (const id of waiting) feed({ type: "act", id, action: "wait" });
  const tap = (id, target, wait = 0) => feed({ type: "play", id, kind: "tap", target }, wait);
  return { room, feed, join, tap };
}
const refusedFor = (events) => events.find((event) => event.kind === "refused")?.reason ?? null;

test("어깨 톡톡: 줄에 선 손님이 바로 앞 손님에게만 하고, 모두가 듣는다", () => {
  const c = cart(["a", "b", "d"]);
  assert.deepEqual(snapshot(c.room).waiting, ["a", "b", "d"]);
  const [played] = c.tap("b", "a");
  assert.deepEqual(
    { kind: played.kind, id: played.id, play: played.play, to: played.to, only: played.only },
    { kind: "played", id: "b", play: "tap", to: "a", only: undefined },
  );
  assert.equal(refusedFor(c.tap("d", "a", 5000)), "ahead", "두 칸 앞 손님에게는 못 한다");
  assert.equal(refusedFor(c.tap("a", "b", 5000)), "ahead", "뒷사람에게는 못 한다");
  assert.equal(refusedFor(c.tap("a", "s0", 5000)), "pose", "앉은 손님에게는 못 한다");
  assert.equal(c.tap("d", "b", 5000)[0].kind, "played");
  assert.deepEqual(plays.tap.prank, true, "장난이다");
});

test("어깨 톡톡: 줄 밖에서도, 불린 손님도 하지 못한다", () => {
  const c = cart(["a", "b", "x"], ["a", "b"]);
  assert.equal(refusedFor(c.tap("x", "b")), "line", "줄에 서지 않은 손님");
  c.feed({ type: "act", id: "s3", action: "stand" });
  const view = snapshot(c.room);
  assert.deepEqual([view.waiting, view.held.map(({ id }) => id)], [["b"], ["a"]]);
  assert.equal(refusedFor(c.tap("b", "a", 5000)), "ahead", "불려 나간 앞사람은 이제 줄에 없다");
  assert.deepEqual(
    whyNot(plays.tap, { now: 0, actor: { id: "b", stool: null, visit: { phase: "street" } }, target: { id: "a", stool: null, visit: { phase: "street" } }, cart: { waiting: ["a", "b"] } }),
    null,
    "화면도 스냅숏의 줄로 같은 것을 물어본다",
  );
});

test("어깨 톡톡: 장난 받지 않는 손님에게는 못 하고, 한 손님이 받는 장난의 한도를 함께 센다", () => {
  const c = cart(["a", "b"]);
  c.feed({ type: "calm", id: "a", on: true });
  assert.equal(refusedFor(c.tap("b", "a")), "calm");
  c.feed({ type: "calm", id: "a", on: false });
  assert.equal(c.tap("b", "a")[0].kind, "played");
  assert.equal(refusedFor(c.tap("b", "a", plays.tap.cooldownMs - 1)), "tooSoon", "친 손님은 잠깐 쉬어야 한다");
  const d = cart(["a", "b"]);
  const { prankRestMs } = defaultRules;
  d.feed({ type: "play", id: "b", kind: "heckle", target: "s0", pick: 0 });
  assert.equal(d.tap("b", "a")[0].kind, "played", "다른 손님이 받은 장난은 세지 않는다");
  d.room.guests.get("b").playAt.tap = 0;
  assert.equal(refusedFor(d.tap("b", "a", prankRestMs - 1)), "rest", "받은 지 3초가 안 된 손님은 쉰다");
  assert.equal(d.tap("b", "a", 1)[0].kind, "played");
});
