import test from "node:test";
import assert from "node:assert/strict";
import { places, plays, whyNot } from "../shared/play.js";
import { readClientMessage, sendable } from "../shared/protocol.js";
import { createRoom, defaultRules, reduce, snapshot, stoolSpots } from "../shared/room-core.js";
import { TAKOYAKI, servingOf } from "../shared/takoyaki.js";

const look = { body: "a", scarf: "#c0563f" };
const second = 1000;
const night = 1763643600000;
const quiet = { newsMs: 600000, mealNewsMs: 600000, cat: "crate" };
const stall = TAKOYAKI.customer;
const vending = places.vending[0];

/** A cart on the real table, the same as the alley's tests use. */
function cart({ rules } = {}) {
  const room = createRoom({ code: "tako", rules: { ...quiet, ...rules } });
  const log = [];
  let now = night;
  const feed = (input, wait = 0) => {
    now += wait;
    const events = reduce(room, input, now);
    log.push(...events);
    return events;
  };
  const kit = {
    room,
    log,
    feed,
    get now() {
      return now;
    },
    guest: (id) => snapshot(room).guests.find((guest) => guest.id === id),
    wait: (ms) => feed({ type: "tick" }, ms),
    stand: (id, x = 0, z = 10) => feed({ type: "join", id, name: id, look, at: { x, z, yaw: Math.PI } }),
    put: (id, x, z) => feed({ type: "move", id, x, z, yaw: Math.PI, moving: false }),
    sit(id, stool) {
      kit.put(id, stoolSpots[stool].x, 1.9);
      return feed({ type: "act", id, action: "sit", stool });
    },
    act: (id, action, extra) => feed({ type: "act", id, action, ...extra }),
    play: (id, kind, extra, wait = 0) => feed({ type: "play", id, kind, ...extra }, wait),
    answer: (id, n, yes, wait = 0) => feed({ type: "answer", id, n, yes }, wait),
    /** To the stall for a tray, back to where the guest stood, and on until the vendor hands it over. */
    tray(id) {
      const { x, z } = room.guests.get(id);
      kit.put(id, stall.x, stall.z);
      assert.equal(kit.play(id, "takoyaki")[0]?.kind, "played", id + ": 타코야키");
      kit.put(id, x, z);
      kit.wait(TAKOYAKI.cookMs);
      assert.equal(kit.guest(id).tako, TAKOYAKI.balls, id + ": 받은 배");
    },
  };
  return kit;
}

const played = (c, id, kind, detail) => ({ kind: "played", id, t: c.now, play: kind, ...detail });
const refusal = (c, id, kind, reason, detail) => ({ kind: "refused", id, t: c.now, only: id, action: "play", reason, play: kind, ...detail });
const only = (events, ...kinds) => events.filter((event) => kinds.includes(event.kind));
const sixSeated = (c) => {
  for (const [n, id] of ["s0", "s1", "s2", "s3", "s4", "s5"].entries()) {
    c.stand(id, stoolSpots[n].x, 1.9);
    c.act(id, "sit", { stool: n });
  }
};

test("타코야키의 종류: 사기, 건네받기, 한 알 먹기, 나눠 주기가 표에 있고, 손님은 셋을 보낸다", () => {
  const data = (kind) => Object.fromEntries(Object.entries(plays[kind]).filter(([, value]) => typeof value !== "function"));
  const { target, ...buy } = data("takoyaki");
  assert.deepEqual(buy, { who: "standing", cooldownMs: 3000, state: { guest: { hold: null, tako: 0, trayAt: 0 } } });
  assert.deepEqual([target.metres, target.place()], [0.8, stall], "손님 자리에서 0.8 m 안");
  assert.deepEqual(data("takoyaki_ready"), {});
  assert.equal(typeof plays.takoyaki_ready.auto, "function", "건네는 것은 서버가 한다");
  assert.deepEqual(data("takoyaki_eat"), { holds: "tako", cooldownMs: 2300, perMinute: 12 });
  assert.deepEqual(data("takoyaki_share"), {
    holds: "tako",
    target: { guest: true, metres: 1.6, stools: 1 },
    consent: true,
    cooldownMs: 3000,
    perMinute: 6,
  });
  assert.equal(plays.takoyaki_share.prank, undefined, "장난이 아니라 청이다");
  assert.deepEqual(sendable(plays).filter((kind) => kind.startsWith("takoyaki")), ["takoyaki", "takoyaki_eat", "takoyaki_share"]);
  assert.deepEqual(defaultRules.takoyakiMs, undefined, "굽는 시간은 규칙으로 줄 수 있고, 없으면 4초");
  assert.equal(TAKOYAKI.cookMs, 4000);
  for (const [message, expected] of [
    [{ type: "play", kind: "takoyaki" }, { type: "play", kind: "takoyaki" }],
    [{ type: "play", kind: "takoyaki_eat" }, { type: "play", kind: "takoyaki_eat" }],
    [{ type: "play", kind: "takoyaki_share", target: "k3j2h1g0f9" }, { type: "play", kind: "takoyaki_share", target: "k3j2h1g0f9" }],
  ])
    assert.deepEqual(readClientMessage(message), { ok: true, msg: expected });
  assert.deepEqual(readClientMessage({ type: "play", kind: "takoyaki_ready" }), { ok: false, code: "kind" });
  assert.deepEqual(readClientMessage({ type: "play", kind: "takoyaki_share" }), { ok: false, code: "target" });
});

test("타코야키의 조건: 손님 자리에 서서, 빈손으로, 줄 밖에서, 앞 손님 것을 굽고 있지 않을 때", () => {
  const on = (id, extra) => ({ id, x: stall.x, z: stall.z, stool: null, visit: { phase: "street" }, ...extra });
  const buy = plays.takoyaki;
  const ask = (actor, cart = null) => whyNot(buy, { now: 0, actor, cart });
  assert.equal(ask(on("me")), null);
  assert.equal(ask(on("me", { x: stall.x + 0.79 })), null, "0.8 m 안");
  assert.deepEqual(ask(on("me", { x: stall.x + 0.81 })), { reason: "far" });
  assert.deepEqual(ask(on("me", { ...stoolSpots[0], stool: 0 })), { reason: "pose", of: "me", need: "standing" });
  assert.deepEqual(ask(on("me"), { waiting: ["me"], held: [] }), { reason: "queued" }, "줄에 선 손님은 제자리를 지킨다");
  assert.deepEqual(ask(on("me", { hold: "tako" })), { reason: "tray" }, "한 배씩");
  assert.deepEqual(ask(on("me", { hold: "can" })), { reason: "full", of: "me" });
  const snapshotCart = { guests: [on("you", { trayAt: 5 }), on("me")] };
  assert.deepEqual(ask(on("me"), snapshotCart), { reason: "taken" }, "앞 손님 것을 굽는 동안");
  assert.equal(servingOf(snapshotCart).id, "you", "스냅숏에서도 누구 것을 굽는지 읽는다");
  assert.equal(servingOf({ guests: [on("you")] }), null);

  const share = plays.takoyaki_share;
  const tray = { hold: "tako", tako: 3 };
  const at = (id, stool, extra) => ({ id, ...stoolSpots[stool], stool, visit: { phase: "served" }, ...extra });
  const give = (actor, target) => whyNot(share, { now: 0, actor, target });
  assert.deepEqual(give(on("me"), on("you", { x: stall.x + 1 })), { reason: "hold", of: "me", need: "tako" });
  assert.deepEqual(give(on("me", { hold: "tako", tako: 0 }), on("you", { x: stall.x + 1 })), { reason: "cooking" }, "굽는 동안에는 나눌 것이 없다");
  assert.equal(give(on("me", tray), on("you", { x: stall.x + 1.6 })), null, "서서 1.6 m");
  assert.deepEqual(give(on("me", tray), on("you", { x: stall.x + 1.61 })), { reason: "far" });
  assert.equal(give(at("me", 2, tray), at("you", 3)), null, "옆자리");
  assert.deepEqual(give(at("me", 2, tray), at("you", 4)), { reason: "far" }, "한 칸 건너");
  assert.equal(give(on("me", { ...tray, x: stoolSpots[3].x, z: 1.9 }), at("you", 3)), null, "선 손님이 앉은 손님에게");
  assert.equal(give(on("me", tray), on("you", { x: stall.x + 1, calm: true })), null, "장난 받지 않는 손님도 받을 수 있다");
  assert.deepEqual(give(on("me", tray), on("you", { x: stall.x + 1, gone: true })), { reason: "away" });
  assert.deepEqual(whyNot(plays.takoyaki_eat, { now: 0, actor: on("me", { hold: "tako", tako: 0 }) }), { reason: "cooking" });
  assert.deepEqual(
    whyNot(plays.highfive, { now: 0, actor: on("me", tray), target: on("you", { x: stall.x + 1 }) }),
    { reason: "full", of: "me", held: "tako" },
    "배를 든 손으로는 하이파이브를 못 하고, 무엇을 들었는지 알린다",
  );
  assert.deepEqual(
    whyNot(plays.can, { now: 0, actor: on("me", { ...tray, ...vending }) }),
    { reason: "full", of: "me", held: "tako" },
    "배를 든 채 캔은 뽑지 않는다",
  );
});

test("사기와 건네받기: 굽는 몇 초 동안 손은 배의 몫이고, 다 구우면 여섯 알이 든 배가 손에 들려 모두에게 보인다", () => {
  const c = cart();
  c.stand("ha", stall.x, stall.z);
  c.stand("na", stall.x + 0.5, stall.z + 0.3);
  assert.deepEqual(c.play("ha", "takoyaki"), [played(c, "ha", "takoyaki", { until: c.now + 4000 })]);
  assert.deepEqual(
    [c.guest("ha").hold, c.guest("ha").tako, c.guest("ha").trayAt],
    ["tako", undefined, c.now + 4000],
    "굽는 동안: 손은 배의 몫이고 알은 아직 없다",
  );
  assert.deepEqual(c.play("ha", "takoyaki_eat"), [refusal(c, "ha", "takoyaki_eat", "cooking")]);
  assert.deepEqual(c.play("na", "takoyaki"), [refusal(c, "na", "takoyaki", "taken")], "한 번에 한 손님 것만 굽는다");
  assert.deepEqual(c.play("ha", "takoyaki", {}, 3 * second), [refusal(c, "ha", "takoyaki", "tray")]);
  c.put("ha", 0, 10);
  assert.deepEqual(c.wait(999), [], "아직");
  assert.deepEqual(c.wait(1), [played(c, "ha", "takoyaki_ready", { balls: 6 })], "어디에 있든 4초 뒤에 손에 들린다");
  assert.deepEqual([c.guest("ha").hold, c.guest("ha").tako, c.guest("ha").trayAt], ["tako", 6, undefined]);
  assert.deepEqual(c.wait(5 * second), [], "한 번만 건넨다");
  assert.equal(c.play("na", "takoyaki")[0].kind, "played", "다음 손님 차례");

  const quick = cart({ rules: { takoyakiMs: 500 } });
  quick.stand("da", stall.x, stall.z);
  quick.play("da", "takoyaki");
  assert.equal(only(quick.wait(500), "played")[0]?.play, "takoyaki_ready", "ROOM_RULES의 takoyakiMs");
});

test("기다리는 사이 끊기거나 떠난 손님: 끊긴 손님 것은 돌아올 때까지 들고 있고, 떠난 손님 것은 접는다", () => {
  const c = cart();
  c.stand("ha", stall.x, stall.z);
  c.stand("na", stall.x + 0.3, stall.z + 0.4);
  c.play("ha", "takoyaki");
  c.feed({ type: "drop", id: "ha" });
  c.wait(6 * second);
  assert.equal(c.guest("ha").trayAt > 0, true, "끊긴 동안은 건네지 않는다");
  assert.deepEqual(c.play("na", "takoyaki"), [refusal(c, "na", "takoyaki", "taken")], "그동안 다른 배는 굽지 않는다");
  assert.deepEqual(only(c.feed({ type: "back", id: "ha" }), "played"), [played(c, "ha", "takoyaki_ready", { balls: 6 })], "돌아오면 받는다");

  const gone = cart();
  gone.stand("ha", stall.x, stall.z);
  gone.stand("na", stall.x + 0.3, stall.z + 0.4);
  gone.play("ha", "takoyaki");
  gone.feed({ type: "leave", id: "ha" });
  assert.equal(gone.play("na", "takoyaki")[0].kind, "played", "떠난 손님 것을 기다리지 않는다");
  gone.stand("ha", 0, 10);
  assert.equal("hold" in gone.guest("ha"), false, "다시 들어온 손님은 빈손이다");
});

test("한 알 먹기: 서서도, 앉아서도, 줄에서도, 첫 알은 늘 뜨겁고, 여섯 알을 다 먹으면 빈 배는 손에서 사라진다", () => {
  const c = cart();
  c.stand("ha", 0, 10);
  c.tray("ha");
  const first = c.play("ha", "takoyaki_eat");
  assert.deepEqual(first, [played(c, "ha", "takoyaki_eat", { left: 5, hot: true })], "갓 구운 첫 알은 뜨겁다");
  assert.deepEqual(c.play("ha", "takoyaki_eat"), [refusal(c, "ha", "takoyaki_eat", "tooSoon", { wait: 2300 })], "한 알을 삼킬 때까지");
  c.sit("ha", 2);
  assert.equal(c.guest("ha").hold, "tako", "앉아도 손에 있다");
  const seated = c.play("ha", "takoyaki_eat", {}, 2300);
  assert.equal(seated[0].left, 4, "앉아서");
  assert.equal(typeof seated[0].hot, "boolean");
  c.act("ha", "stand");
  for (let left = 3; left >= 1; left -= 1) assert.equal(c.play("ha", "takoyaki_eat", {}, 2300)[0].left, left);
  const last = c.play("ha", "takoyaki_eat", {}, 2300);
  assert.equal(last[0].left, 0);
  assert.deepEqual([c.guest("ha").hold, c.guest("ha").tako], [undefined, undefined], "빈 배는 사라진다");
  assert.deepEqual(c.play("ha", "takoyaki_eat", {}, 2300), [refusal(c, "ha", "takoyaki_eat", "hold", { of: "me", need: "tako" })]);
  assert.equal(c.play("ha", "takoyaki", {}, 0).at(-1).reason, "far", "다 먹으면 또 살 수 있다(가게 앞에서)");

  const line = cart();
  line.stand("na", 0, 10);
  line.tray("na");
  sixSeated(line);
  assert.deepEqual(only(line.act("na", "wait"), "waited").length, 1);
  assert.equal(line.guest("na").hold, "tako", "줄을 서도 손에 있다");
  assert.equal(line.play("na", "takoyaki_eat")[0].kind, "played", "줄에서 먹는다");
});

test("나눠 주기: 청하고 받으면 한 알이 상대의 입으로 가고 모두가 보며, 거절하면 청의 쉬는 시간이 든다", () => {
  const c = cart();
  c.stand("ha", 0, 10);
  c.stand("na", 1, 10);
  c.stand("da", 0.5, 11);
  c.tray("ha");
  const asked = c.play("ha", "takoyaki_share", { target: "na" });
  assert.deepEqual(asked.map(({ kind, only: to, play }) => [kind, to, play]), [
    ["requested", "na", "takoyaki_share"],
    ["requested", "ha", "takoyaki_share"],
  ], "두 손님만 듣는다");
  assert.deepEqual(c.answer("na", asked[0].n, true), [played(c, "ha", "takoyaki_share", { to: "na", left: 5, hot: true })]);
  assert.equal(c.guest("ha").tako, 5, "준 손님의 배에서 한 알이 빠진다");
  assert.equal("hold" in c.guest("na"), false, "받은 손님은 바로 먹어서 손은 빈 채다");

  const no = c.play("ha", "takoyaki_share", { target: "da" }, 3 * second);
  c.answer("da", no[0].n, false);
  assert.deepEqual(
    c.play("ha", "takoyaki_share", { target: "da" }, 3 * second),
    [refusal(c, "ha", "takoyaki_share", "rest", { wait: defaultRules.askRestMs - 3 * second })],
    "거절한 손님은 잠깐 쉰다",
  );
  assert.equal(c.guest("ha").tako, 5);

  c.put("da", 0.5, 13);
  assert.deepEqual(c.play("ha", "takoyaki_share", { target: "da" }, 3 * second), [refusal(c, "ha", "takoyaki_share", "far")]);
  c.feed({ type: "calm", id: "na", on: true });
  assert.equal(c.play("ha", "takoyaki_share", { target: "na" })[0].kind, "requested", "장난 받지 않기는 나눠 주기를 막지 않는다");
});

test("줄의 친구에게: 줄에 선 손님은 가게에 못 가지만, 줄 옆에 선 손님이 사 와서 한 알 먹여 줄 수 있다", () => {
  const c = cart();
  sixSeated(c);
  c.stand("friend", 0, 10);
  c.act("friend", "wait");
  c.stand("buyer", stall.x, stall.z);
  c.put("friend", stall.x, stall.z);
  assert.deepEqual(c.play("friend", "takoyaki"), [refusal(c, "friend", "takoyaki", "queued")], "줄을 지키는 손님은 사러 못 간다");
  assert.equal(c.play("buyer", "takoyaki")[0].kind, "played");
  c.wait(TAKOYAKI.cookMs);
  const place = c.room.guests.get("friend");
  c.put("buyer", place.x - 1, place.z);
  const asked = c.play("buyer", "takoyaki_share", { target: "friend" });
  assert.equal(asked[0].kind, "requested", JSON.stringify(asked));
  assert.deepEqual(only(c.answer("friend", asked[0].n, true), "played"), [played(c, "buyer", "takoyaki_share", { to: "friend", left: 5, hot: true })]);

  c.put("buyer", stoolSpots[2].x, 1.9);
  const seated = c.play("buyer", "takoyaki_share", { target: "s2" }, 3 * second);
  assert.equal(seated[0].kind, "requested", "앉은 손님은 살 수 없지만 받을 수 있다");
  assert.equal(only(c.answer("s2", seated[0].n, true), "played")[0].left, 4);
});
