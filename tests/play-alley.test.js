import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CAT, catAt, perches } from "../shared/cat.js";
import { places, plays, whyNot } from "../shared/play.js";
import { firstPlayKinds, publicRules, readClientMessage, sendable, toClient, toServer } from "../shared/protocol.js";
import { createRoom, defaultRules, reduce, snapshot, stoolSpots, trace } from "../shared/room-core.js";

const { world, clips } = JSON.parse(
  readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"),
);
const look = { body: "a", scarf: "#c0563f" };
const second = 1000;
const minute = 60 * second;
const night = 1763643600000;
const quiet = { newsMs: 600000, mealNewsMs: 600000 };
const vending = places.vending[0];
const [benchA, benchB] = places.bench;
const benchYaw = world.play.bench.seats[0].yaw;
const petSpot = (id) => {
  const { at, yaw } = perches.find((perch) => perch.id === id).pet;
  return { x: at[0], z: at[2], yaw };
};
const bytes = (value) => Buffer.byteLength(JSON.stringify(value));

/** A cart on the real table. The cat is held on the crate unless a test lets it roam. */
function cart({ rules, at = night, code = "alley" } = {}) {
  const room = createRoom({ code, rules: { ...quiet, cat: "crate", ...rules } });
  const log = [];
  let now = at;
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
    get view() {
      return snapshot(room);
    },
    guest: (id) => snapshot(room).guests.find((guest) => guest.id === id),
    wait: (ms) => feed({ type: "tick" }, ms),
    /** In the alley, out of the owner's hearing, unless a spot is given. */
    stand(id, x = 0, z = 10) {
      return feed({ type: "join", id, name: id, look, at: { x, z, yaw: Math.PI } });
    },
    sit(id, stool) {
      kit.put(id, stoolSpots[stool].x, 1.9);
      return feed({ type: "act", id, action: "sit", stool });
    },
    serve(id) {
      feed({ type: "act", id, action: "order" });
      // The owner may still be greeting whoever walked up, so the bowl comes a little after the cooking time.
      for (let n = 0; n < 40 && kit.guest(id).visit.phase !== "served"; n += 1) kit.wait(500);
      assert.equal(kit.guest(id).visit.phase, "served");
    },
    /** A step: the guest is walking. */
    walk: (id, x, z, extra) => feed({ type: "move", id, x, z, yaw: Math.PI, moving: true, ...extra }),
    /** Standing still at a spot, however far it is from the last one. */
    put: (id, x, z) => feed({ type: "move", id, x, z, yaw: Math.PI, moving: false }),
    play: (id, kind, extra, wait = 0) => feed({ type: "play", id, kind, ...extra }, wait),
    answer: (id, n, yes, wait = 0) => feed({ type: "answer", id, n, yes }, wait),
    act: (id, action, extra) => feed({ type: "act", id, action, ...extra }),
    /** To the vending machine for a can and back to where the guest stood. */
    can(id) {
      const { x, z } = room.guests.get(id);
      kit.put(id, vending.x, vending.z);
      const events = kit.play(id, "can");
      assert.equal(events[0].kind, "played", id + ": 캔");
      kit.put(id, x, z);
      return events;
    },
  };
  return kit;
}

const played = (c, id, kind, detail) => ({ kind: "played", id, t: c.now, play: kind, ...detail });
const refusal = (c, id, kind, reason, detail) => ({
  kind: "refused",
  id,
  t: c.now,
  only: id,
  action: "play",
  reason,
  play: kind,
  ...detail,
});
const toBoth = (c, kind, ask, detail) =>
  [ask.to, ask.from].map((only) => ({ kind, id: ask.from, t: c.now, only, ...ask, ...detail })).map(
    ({ from, ...event }) => event,
  );
const only = (events, ...kinds) => events.filter((event) => kinds.includes(event.kind));

test("골목의 종류: 자판기의 캔과 식어 버린 캔, 마시기, 건배, 벤치, 고양이 쓰다듬기, 사진", () => {
  const mine = ["can", "can_cold", "drink", "cheers", "bench", "pet", "photo"];
  for (const kind of mine) assert.ok(Object.hasOwn(plays, kind), kind);
  const data = (kind) =>
    Object.fromEntries(Object.entries(plays[kind]).filter(([, value]) => typeof value !== "function"));
  assert.deepEqual(data("can"), {
    who: "standing",
    target: { place: "vending", metres: 0.8 },
    cooldownMs: 3000,
    state: { guest: { hold: null } },
    memory: { guest: { holdUntil: 0 } },
  });
  assert.deepEqual(data("can_cold"), {});
  assert.deepEqual(data("drink"), { holds: "can", cooldownMs: clips.guest.drink.duration * 1000, perMinute: 10 });
  assert.deepEqual(data("cheers"), {
    holds: "can",
    target: { guest: true, who: "same", holds: "can", metres: 1.6, stools: 1 },
    consent: true,
    cooldownMs: 3000,
    perMinute: 6,
  });
  assert.deepEqual(data("bench"), {
    who: "standing",
    phase: ["street"],
    target: { place: "bench", metres: 0.9 },
    picks: 2,
    cooldownMs: 1500,
    perMinute: 10,
    state: { spot: { bench: null } },
  });
  const { target: catSpot, ...pet } = data("pet");
  assert.deepEqual(pet, { who: "standing", cooldownMs: CAT.petMs, perMinute: 10 });
  assert.equal(catSpot.metres, 0.6);
  assert.deepEqual(data("photo"), { cooldownMs: 10000, perMinute: 4 });
  assert.equal(typeof plays.can_cold.auto, "function", "식는 것은 서버가 시작한다");
  for (const kind of mine) assert.ok(Object.isFrozen(plays[kind]), kind);

  assert.deepEqual(
    sendable(plays).filter((kind) => mine.includes(kind)),
    ["can", "drink", "cheers", "bench", "pet", "photo"],
    "손님이 보낼 수 있는 것",
  );
  assert.deepEqual(sendable(plays).slice(0, 5), firstPlayKinds);
  assert.deepEqual(
    [defaultRules.canMs, defaultRules.catMs, defaultRules.cat],
    [180000, 150000, null],
    "캔은 3분, 고양이는 2분 반마다",
  );
  for (const [message, expected] of [
    [{ type: "play", kind: "can" }, { type: "play", kind: "can" }],
    [{ type: "play", kind: "can", target: "k3j2h1g0f9" }, { type: "play", kind: "can" }],
    [{ type: "play", kind: "bench", pick: 1 }, { type: "play", kind: "bench", pick: 1 }],
    [{ type: "play", kind: "cheers", target: "k3j2h1g0f9" }, { type: "play", kind: "cheers", target: "k3j2h1g0f9" }],
    [{ type: "play", kind: "pet" }, { type: "play", kind: "pet" }],
    [{ type: "play", kind: "photo" }, { type: "play", kind: "photo" }],
    [{ type: "play", kind: "drink" }, { type: "play", kind: "drink" }],
  ])
    assert.deepEqual(readClientMessage(message), { ok: true, msg: expected });
  for (const [message, code] of [
    [{ type: "play", kind: "can_cold" }, "kind"],
    [{ type: "play", kind: "cheers" }, "target"],
    [{ type: "play", kind: "bench", pick: 64 }, "pick"],
  ])
    assert.deepEqual(readClientMessage(message), { ok: false, code });
});

test("골목의 조건: 누가, 어디서, 무엇을 들고, 어느 자리에, 얼마나 가까이서", () => {
  const on = (id, extra) => ({ id, x: 0, z: 10, stool: null, visit: { phase: "street" }, ...extra });
  const at = (id, stool, extra) => ({ id, ...stoolSpots[stool], stool, visit: { phase: "served" }, ...extra });
  const me = on("me");
  const canned = { hold: "can" };
  const crate = petSpot("crate");
  const { can, drink, cheers, bench, pet, photo, highfive } = plays;
  const standing = { reason: "pose", of: "me", need: "standing" };
  const table = [
    ["자판기 앞에 선 손님", can, { actor: on("me", vending) }, null],
    ["자판기에서 0.8m", can, { actor: on("me", { x: vending.x + 0.8, z: vending.z }) }, null],
    ["자판기에서 0.81m", can, { actor: on("me", { x: vending.x + 0.81, z: vending.z }) }, { reason: "far" }],
    ["의자에 앉아서", can, { actor: at("me", 0) }, standing],
    ["이미 캔을 들고", can, { actor: on("me", { ...vending, ...canned }) }, { reason: "full", of: "me" }],
    ["캔을 들고 멀리서: 먼 것이 먼저", can, { actor: on("me", canned) }, { reason: "far" }],

    ["캔 없이 마시기", drink, { actor: me }, { reason: "hold", of: "me", need: "can" }],
    ["서서 마시기", drink, { actor: on("me", canned) }, null],
    ["의자에 앉아 마시기", drink, { actor: at("me", 2, canned) }, null],
    ["벤치에 앉아 마시기", drink, { actor: on("me", { ...benchA, bench: 0, ...canned }) }, null],

    ["캔 없이 건배를 청함", cheers, { actor: me, target: on("you", { x: 1, ...canned }) }, { reason: "hold", of: "me", need: "can" }],
    ["상대에게 캔이 없음", cheers, { actor: on("me", canned), target: on("you", { x: 1 }) }, { reason: "hold", of: "them", need: "can" }],
    ["둘 다 캔을 들고 1.6m 안에 섬", cheers, { actor: on("me", canned), target: on("you", { x: 1.6, ...canned }) }, null],
    ["1.6m 밖", cheers, { actor: on("me", canned), target: on("you", { x: 1.61, ...canned }) }, { reason: "far" }],
    ["옆자리에 앉은 두 손님", cheers, { actor: at("me", 2, canned), target: at("you", 3, canned) }, null],
    ["한 칸 건너 앉은 두 손님", cheers, { actor: at("me", 2, canned), target: at("you", 4, canned) }, { reason: "far" }],
    ["나는 서고 상대는 앉음", cheers, { actor: on("me", { x: stoolSpots[3].x, z: 1.9, ...canned }), target: at("you", 3, canned) }, { reason: "pose", of: "them", need: "standing" }],
    ["나는 앉고 상대는 섬", cheers, { actor: at("me", 3, canned), target: on("you", { x: stoolSpots[3].x, z: 1.9, ...canned }) }, { reason: "pose", of: "them", need: "seated" }],
    ["벤치에 나란히 앉은 두 손님", cheers, { actor: on("me", { ...benchA, bench: 0, ...canned }), target: on("you", { ...benchB, bench: 1, ...canned }) }, null],
    ["벤치에 앉은 손님과 그 앞에 선 손님", cheers, { actor: on("me", { ...benchA, bench: 0, ...canned }), target: on("you", { x: benchA.x - 0.8, z: benchA.z, ...canned }) }, null],
    ["자기 자신과", cheers, { actor: on("me", canned), target: on("me", canned) }, { reason: "target" }],
    ["연결이 끊긴 손님과", cheers, { actor: on("me", canned), target: on("you", { x: 1, gone: true, ...canned }) }, { reason: "away" }],

    ["캔을 든 손으로도 하이파이브", highfive, { actor: on("me", canned), target: on("you", { x: 1 }) }, null],
    ["캔을 든 손님에게도 하이파이브", highfive, { actor: me, target: on("you", { x: 1, ...canned }) }, null],
    ["둘 다 캔을 들고", highfive, { actor: on("me", canned), target: on("you", { x: 1, ...canned }) }, null],
    ["타코야키 배를 든 손님에게는 아니다", highfive, { actor: me, target: on("you", { x: 1, hold: "tako" }) }, { reason: "full", of: "them", held: "tako" }],
    ["둘 다 빈손", highfive, { actor: me, target: on("you", { x: 1 }) }, null],
    ["캔을 들고 멀리서: 먼 것이 먼저", highfive, { actor: on("me", canned), target: on("you", { x: 5 }) }, { reason: "far" }],

    ["벤치 첫째 자리 앞", bench, { actor: on("me", benchA), pick: 0 }, null],
    ["벤치 둘째 자리 앞", bench, { actor: on("me", benchB), pick: 1 }, null],
    ["자리 앞 0.9m", bench, { actor: on("me", { x: benchA.x - 0.9, z: benchA.z }), pick: 0 }, null],
    ["자리 앞 0.91m", bench, { actor: on("me", { x: benchA.x - 0.91, z: benchA.z }), pick: 0 }, { reason: "far" }],
    ["자리를 고르지 않음", bench, { actor: on("me", benchA) }, { reason: "pick" }],
    ["없는 셋째 자리", bench, { actor: on("me", benchA), pick: 2 }, { reason: "pick" }],
    ["의자에 앉은 손님", bench, { actor: at("me", 5), pick: 0 }, standing],
    ["캔을 들고 앉기", bench, { actor: on("me", { ...benchA, ...canned }), pick: 0 }, null],
    ["이미 벤치에 앉은 손님이 옆자리로", bench, { actor: on("me", { ...benchA, bench: 0 }), pick: 1 }, standing],
    ["다른 손님이 앉은 자리(스냅숏으로 물음)", bench, { actor: on("me", benchB), pick: 1, cart: { guests: [on("you", { ...benchB, bench: 1 })] } }, { reason: "taken" }],
    ["다른 손님이 앉은 자리(방이 물음)", bench, { actor: on("me", benchB), pick: 1, cart: { guests: new Map([["you", on("you", { ...benchB, bench: 1 })]]) } }, { reason: "taken" }],
    ["옆자리에만 손님이 있음", bench, { actor: on("me", benchA), pick: 0, cart: { guests: [on("you", { ...benchB, bench: 1 })] } }, null],

    ["고양이가 앉은 상자 옆", pet, { actor: on("me", crate) }, null],
    ["0.59m", pet, { actor: on("me", { x: crate.x + 0.59, z: crate.z }) }, null],
    ["0.61m", pet, { actor: on("me", { x: crate.x + 0.61, z: crate.z }) }, { reason: "far" }],
    ["고양이는 상자에 있는데 벤치 옆에서", pet, { actor: on("me", petSpot("bench")) }, { reason: "far" }],
    ["고양이가 손이 닿지 않는 실외기 위에 있음", pet, { rules: { cat: "lantern" }, actor: on("me", crate) }, { reason: "target" }],
    ["의자에 앉아서", pet, { actor: at("me", 0) }, standing],
    ["벤치에 앉은 채로", pet, { rules: { cat: "bench" }, actor: on("me", { ...petSpot("bench"), bench: 0 }) }, standing],
    ["캔을 든 채로", pet, { actor: on("me", { ...crate, ...canned }) }, null],

    ["사진: 서서", photo, { actor: me }, null],
    ["사진: 앉아서", photo, { actor: at("me", 1) }, null],
    ["사진: 벤치에서 캔을 들고", photo, { actor: on("me", { ...benchA, bench: 0, ...canned }) }, null],
  ];
  for (const [name, rule, facts, expected] of table)
    assert.deepEqual(whyNot(rule, { now: night, rules: { cat: "crate" }, ...facts }), expected, name);
});

test("자판기: 누르면 캔이 손에 들리고 스냅숏에 실리며, 하나를 든 동안에는 또 나오지 않는다", () => {
  const c = cart();
  c.stand("ha", vending.x, vending.z);
  c.stand("na");
  assert.equal("hold" in c.guest("ha"), false, "빈손은 스냅숏에 실리지 않는다");
  const rev = c.room.rev;
  assert.deepEqual(c.play("ha", "can"), [played(c, "ha", "can", { until: c.now + 180000 })]);
  assert.equal(c.guest("ha").hold, "can");
  assert.equal("holdUntil" in c.guest("ha"), false, "언제 식는지는 방만 안다");
  assert.equal(c.room.guests.get("ha").holdUntil, c.now + 180000);
  assert.ok(c.room.rev > rev, "스냅숏이 다시 간다");
  assert.deepEqual(
    c.play("ha", "can", {}, 3 * second),
    [refusal(c, "ha", "can", "full", { of: "me" })],
    "하나씩만",
  );
  assert.deepEqual(c.play("na", "can"), [refusal(c, "na", "can", "far")]);
  assert.equal("hold" in c.guest("na"), false);
  assert.equal("kept" in trace(c.room), false, "포장마차가 비어도 캔은 기억하지 않는다");
});

test("캔은 3분 뒤 식어서 손에서 사라지고, 그때 모두가 한 번 듣고, 새로 뽑을 수 있다", () => {
  const c = cart();
  c.stand("ha", vending.x, vending.z);
  c.stand("na");
  c.play("ha", "can");
  const got = c.now;
  assert.deepEqual(c.wait(180000 - 1), [], "3분이 되기 1ms 전");
  assert.equal(c.guest("ha").hold, "can");
  const rev = c.room.rev;
  assert.deepEqual(c.wait(1), [played(c, "ha", "can_cold")]);
  assert.equal(c.now - got, 180000);
  assert.equal("hold" in c.guest("ha"), false);
  assert.ok(c.room.rev > rev);
  assert.deepEqual(c.wait(minute), [], "한 번만 식는다");
  assert.deepEqual(c.play("ha", "drink"), [refusal(c, "ha", "drink", "hold", { of: "me", need: "can" })]);
  assert.deepEqual(c.play("ha", "can"), [played(c, "ha", "can", { until: c.now + 180000 })], "값도 횟수도 없이 또 뽑는다");
  assert.deepEqual(c.play("ha", "can_cold"), [], "식히는 것은 손님이 보낼 수 없다");
  assert.equal(c.guest("ha").hold, "can");

  const quick = cart({ rules: { canMs: 5000 } });
  quick.stand("ha", vending.x, vending.z);
  assert.deepEqual(quick.play("ha", "can"), [played(quick, "ha", "can", { until: quick.now + 5000 })]);
  assert.deepEqual(quick.wait(4999), []);
  assert.deepEqual(quick.wait(1), [played(quick, "ha", "can_cold")], "규칙으로 줄인 시간");

  const away = cart({ rules: { canMs: 5000 } });
  away.stand("ha", vending.x, vending.z);
  away.stand("na");
  away.play("ha", "can");
  away.feed({ type: "drop", id: "ha" });
  assert.deepEqual(away.wait(20000), [], "연결이 끊긴 손님의 캔은 돌아올 때까지 그대로다");
  assert.equal(away.guest("ha").hold, "can");
  assert.deepEqual(away.feed({ type: "back", id: "ha" }), [played(away, "ha", "can_cold")], "돌아오면 눈앞에서 식는다");
  away.play("ha", "can");
  away.feed({ type: "leave", id: "ha" });
  assert.deepEqual(only(away.wait(20000), "played"), [], "나간 손님의 캔은 함께 사라진다");
});

test("마시기: 캔을 든 손님이 서서도 앉아서도 벤치에서도, 한 모금이 끝나면 다시", () => {
  const c = cart();
  c.stand("ha");
  c.stand("na", 3, 10);
  c.can("ha");
  const rev = c.room.rev;
  assert.deepEqual(c.play("ha", "drink"), [played(c, "ha", "drink")]);
  assert.deepEqual(c.play("ha", "drink", {}, 2299), [refusal(c, "ha", "drink", "tooSoon", { wait: 1 })]);
  assert.deepEqual(c.play("ha", "drink", {}, 1), [played(c, "ha", "drink")]);
  assert.deepEqual(c.play("na", "drink"), [refusal(c, "na", "drink", "hold", { of: "me", need: "can" })]);
  assert.equal(c.room.rev, rev, "마시는 것으로는 스냅숏이 가지 않는다");
  c.sit("ha", 1);
  assert.deepEqual(c.play("ha", "drink", {}, 3 * second), [played(c, "ha", "drink")], "의자에서");
  c.can("na");
  c.put("na", benchA.x, benchA.z);
  c.play("na", "bench", { pick: 0 });
  assert.deepEqual(c.play("na", "drink"), [played(c, "na", "drink")], "벤치에서");
});

test("캔을 든 손님: 앉고, 주문하고, 먹고, 줄을 서고, 불려서 앉는 동안 캔은 손에 남고, 하이파이브만 못 한다", () => {
  const c = cart({ rules: { capacity: 12 } });
  c.stand("ha");
  c.can("ha");
  assert.deepEqual(only(c.sit("ha", 2), "sat", "refused"), [{ kind: "sat", id: "ha", t: c.now, stool: 2 }]);
  assert.equal(c.guest("ha").hold, "can", "앉아도 캔은 손에 있다");
  c.serve("ha");
  assert.equal(c.guest("ha").hold, "can", "주문하고 그릇을 받아도");
  const bite = c.act("ha", "eat");
  assert.deepEqual(bite.map((event) => event.kind), ["bite"], "캔을 들었다고 한 입이 막히지 않는다");
  assert.deepEqual(c.play("ha", "drink"), [played(c, "ha", "drink")], "한 입 사이에 한 모금");
  assert.equal(c.guest("ha").hold, "can");
  c.act("ha", "stand");
  assert.equal(c.guest("ha").stool, null);
  assert.equal(c.guest("ha").hold, "can", "일어서도 손에 있다");

  for (const [n, id] of ["s0", "s1", "s2", "s3", "s4", "s5"].entries()) {
    c.stand(id, stoolSpots[n].x, 1.9);
    c.act(id, "sit", { stool: n });
  }
  c.stand("na", 0, 10);
  c.can("na");
  assert.deepEqual(only(c.act("na", "wait"), "waited", "refused"), [{ kind: "waited", id: "na", t: c.now, place: 1 }]);
  assert.equal(c.guest("na").hold, "can", "줄을 서도");
  const called = only(c.act("s3", "stand"), "called");
  assert.deepEqual(called.map(({ id, stool }) => [id, stool]), [["na", 3]]);
  assert.deepEqual(only(c.act("na", "accept"), "accepted").length, 1);
  c.put("na", stoolSpots[3].x, 1.9);
  assert.deepEqual(only(c.act("na", "sit"), "sat"), [{ kind: "sat", id: "na", t: c.now, stool: 3 }]);
  assert.equal(c.guest("na").hold, "can", "불려서 앉아도");

  c.stand("da", 0, 10);
  c.stand("ra", 1, 10);
  c.can("da");
  assert.deepEqual(c.play("da", "clap"), [played(c, "da", "clap")], "감정 표현은 캔을 든 채로도 한다");

  const late = cart({ rules: { canMs: 5000 } });
  late.stand("da", 0, 10);
  late.stand("ra", 1, 10);
  late.play("da", "highfive", { target: "ra" });
  late.put("ra", vending.x, vending.z);
  late.play("ra", "can");
  late.put("ra", 1, 10);
  assert.deepEqual(
    late.answer("ra", 1, true),
    [played(late, "da", "highfive", { to: "ra" })],
    "청을 받은 뒤 캔을 뽑았어도 받으면 손뼉을 친다: 캔은 그동안 내려놓는다",
  );

  c.feed({ type: "leave", id: "da" });
  c.stand("da", 0, 10);
  assert.equal("hold" in c.guest("da"), false, "나갔다 들어온 손님(포장마차를 옮긴 손님)은 빈손이다");
});

test("하이파이브: 캔을 든 손님과 빈손인 손님이 청하고 받으면 손뼉을 치고, 캔은 그대로 손에 남는다", () => {
  const c = cart();
  c.stand("da", 0, 10);
  c.stand("ra", 1, 10);
  c.can("da");
  assert.deepEqual(
    c.play("da", "highfive", { target: "ra" }),
    toBoth(c, "requested", { play: "highfive", from: "da", to: "ra", n: 1 }, { until: c.now + defaultRules.askMs }),
    "캔을 든 손님이 빈손인 손님에게 청한다",
  );
  assert.deepEqual(c.answer("ra", 1, true, second), [played(c, "da", "highfive", { to: "ra" })]);
  assert.equal(c.guest("da").hold, "can", "손뼉을 친 뒤에도 캔은 손에 있다");
  assert.deepEqual(
    c.play("ra", "highfive", { target: "da" }, 3 * second),
    toBoth(c, "requested", { play: "highfive", from: "ra", to: "da", n: 2 }, { until: c.now + defaultRules.askMs }),
    "빈손인 손님도 캔을 든 손님에게 청한다",
  );
  assert.deepEqual(c.answer("da", 2, true), [played(c, "ra", "highfive", { to: "da" })]);
});

test("건배: 캔을 든 두 손님이 청하고 받으면 포장마차 모두가 듣고, 되받아 청하면 그것이 받는 것이다", () => {
  const c = cart();
  c.stand("ha", 0, 10);
  c.stand("na", 1, 10);
  c.stand("da", 0, 12);
  c.can("ha");
  c.can("na");
  const rev = c.room.rev;
  const ask = { play: "cheers", from: "ha", to: "na", n: 1 };
  assert.deepEqual(
    c.play("ha", "cheers", { target: "na" }),
    toBoth(c, "requested", ask, { until: c.now + defaultRules.askMs }),
  );
  assert.deepEqual(c.answer("na", 1, true, 2 * second), [played(c, "ha", "cheers", { to: "na" })]);
  assert.equal(c.room.rev, rev, "건배로는 스냅숏이 가지 않는다");
  assert.deepEqual([c.guest("ha").hold, c.guest("na").hold], ["can", "can"], "건배해도 캔은 남는다");

  c.play("na", "cheers", { target: "ha" }, 3 * second);
  assert.deepEqual(
    c.play("ha", "cheers", { target: "na" }),
    [played(c, "na", "cheers", { to: "ha" })],
    "서로 청하면 묻지 않고 건배한다",
  );
  assert.deepEqual(c.room.asks, []);

  c.put("ha", stoolSpots[2].x, 1.9);
  c.act("ha", "sit", { stool: 2 });
  c.put("na", stoolSpots[3].x, 1.9);
  c.act("na", "sit", { stool: 3 });
  c.play("ha", "cheers", { target: "na" }, 3 * second);
  assert.deepEqual(c.answer("na", 3, true), [played(c, "ha", "cheers", { to: "na" })], "옆자리에 앉아서");
});

test("건배의 끝: 거절, 시간 초과, 나감, 끊김, 멀어짐, 앉음, 그리고 받기 전에 식어 버린 캔", () => {
  const cold = (c) => c.wait(defaultRules.askMs - 1);
  const table = [
    ["거절", {}, (c) => c.answer("na", 1, false, 2 * second), "no", ["na", "ha"]],
    ["8초가 지남", {}, (c) => c.wait(defaultRules.askMs), "expired", ["na", "ha"]],
    ["청한 손님이 나감", {}, (c) => c.feed({ type: "leave", id: "ha" }), "left", ["na"]],
    ["청받은 손님이 나감", {}, (c) => c.feed({ type: "leave", id: "na" }), "left", ["ha"]],
    ["청받은 손님의 연결이 끊김", {}, (c) => c.feed({ type: "drop", id: "na" }), "away", ["na", "ha"]],
    ["청한 손님의 연결이 끊김", {}, (c) => c.feed({ type: "drop", id: "ha" }), "away", ["na", "ha"]],
    ["받기 전에 멀어짐", {}, (c) => (c.walk("na", 2, 14), c.answer("na", 1, true)), "far", ["na", "ha"]],
    // What the table had against the yes is about one of the two: `of` says which, "me" being the guest who asked.
    ["받기 전에 한 사람이 의자에 앉음", {}, (c) => (c.sit("na", 0), c.answer("na", 1, true)), { why: "pose", of: "them" }, ["na", "ha"]],
    ["받기 전에 청한 손님의 캔이 식음", { ha: 7000, na: 60000 }, (c) => (cold(c), c.answer("na", 1, true)), { why: "hold", of: "me" }, ["na", "ha"]],
    ["받기 전에 청받은 손님의 캔이 식음", { ha: 60000, na: 7000 }, (c) => (cold(c), c.answer("na", 1, true)), { why: "hold", of: "them" }, ["na", "ha"]],
  ];
  for (const [name, life, end, ending, heard] of table) {
    const why = typeof ending === "string" ? { why: ending } : ending;
    const c = cart();
    c.stand("ha", 0, 10);
    c.stand("na", 1, 10);
    c.can("ha");
    c.can("na");
    for (const [id, ms] of Object.entries(life)) c.room.guests.get(id).holdUntil = c.now + ms;
    c.play("ha", "cheers", { target: "na" });
    const events = only(end(c), "declined");
    assert.deepEqual(
      events,
      heard.map((to) => ({ kind: "declined", id: "ha", t: c.now, only: to, play: "cheers", to: "na", n: 1, ...why })),
      name,
    );
    assert.deepEqual(c.room.asks, [], name);
    assert.equal(c.log.some((event) => event.kind === "played" && event.play === "cheers"), false, name);
  }

  const c = cart();
  c.stand("ha", 0, 10);
  c.stand("na", 1, 10);
  c.stand("da", 1, 11);
  for (const id of ["ha", "na", "da"]) c.can(id);
  c.play("ha", "cheers", { target: "na" });
  assert.deepEqual(c.play("da", "cheers", { target: "na" }), [refusal(c, "da", "cheers", "busy", { of: "them" })]);
  assert.deepEqual(
    c.play("ha", "cheers", { target: "da" }),
    [refusal(c, "ha", "cheers", "tooSoon", { wait: 3000 })],
    "청한 쪽의 쉬는 시간은 청할 때 센다",
  );
  assert.deepEqual(
    c.play("ha", "cheers", { target: "da" }, 3 * second),
    [refusal(c, "ha", "cheers", "asking")],
    "답을 기다리는 동안에는 다른 손님에게 청하지 못한다",
  );
  c.answer("na", 1, false);
  assert.deepEqual(
    c.play("da", "cheers", { target: "na" }),
    [refusal(c, "da", "cheers", "rest", { wait: defaultRules.askRestMs })],
    "거절한 손님은 잠깐 쉰다",
  );
});

test("벤치: 두 자리에 한 명씩 앉고, 방에서는 자리 앞에 선 손님이며, 어느 자리인지만 스냅숏에 실린다", () => {
  const c = cart();
  c.stand("ha", benchA.x - 0.5, benchA.z + 0.2);
  c.stand("na", benchB.x - 0.3, benchB.z);
  c.stand("da", benchB.x - 0.6, benchB.z);
  assert.equal("bench" in c.guest("ha"), false);
  assert.deepEqual(c.play("ha", "bench", { pick: 0 }), [played(c, "ha", "bench", { seat: 0 })]);
  assert.deepEqual(
    (({ x, z, yaw, moving, stool, bench, t }) => ({ x, z, yaw, moving, stool, bench, t }))(c.guest("ha")),
    { x: 4.18, z: -0.62, yaw: -1.571, moving: false, stool: null, bench: 0, t: c.now },
    "자리 앞 빈 곳에, 벤치가 보는 쪽을 보고 선 것으로 적힌다",
  );
  assert.equal(benchYaw, -1.5708);
  assert.deepEqual(c.play("na", "bench", { pick: 0 }), [refusal(c, "na", "bench", "taken")]);
  assert.deepEqual(c.play("na", "bench", { pick: 1 }), [played(c, "na", "bench", { seat: 1 })]);
  assert.deepEqual([c.guest("na").x, c.guest("na").z, c.guest("na").bench], [4.18, -1.12, 1]);
  for (const pick of [0, 1])
    assert.deepEqual(c.play("da", "bench", { pick }), [refusal(c, "da", "bench", "taken")], "두 자리가 다 찼다");
  assert.deepEqual(c.play("da", "bench"), [refusal(c, "da", "bench", "pick")]);
  assert.deepEqual(c.play("da", "bench", { pick: 2 }), [refusal(c, "da", "bench", "pick")]);
  assert.deepEqual(
    c.play("ha", "bench", { pick: 1 }, 2 * second),
    [refusal(c, "ha", "bench", "pose", { of: "me", need: "standing" })],
    "앉은 채로 옆자리로 옮기지 않는다",
  );
  assert.deepEqual(c.view.stools, Array(6).fill(null), "의자는 그대로 비어 있다");
  assert.deepEqual(c.play("ha", "laugh"), [played(c, "ha", "laugh")], "벤치에서도 감정 표현을 한다");
  assert.deepEqual(
    c.play("ha", "highfive", { target: "na" }),
    toBoth(c, "requested", { play: "highfive", from: "ha", to: "na", n: 1 }, { until: c.now + defaultRules.askMs }),
    "나란히 앉은 손님과는 선 손님끼리처럼 청한다",
  );
});

test("벤치에서 일어나기: 걸어 나가면 일어서고, 가만히 있는 자세는 받지 않으며, 끊기거나 나가도 자리가 빈다", () => {
  const table = [
    ["한 걸음 걸음", (c) => c.walk("ha", 3.9, -0.6), null, [3.9, -0.6, true]],
    ["앉기 전에 보낸 제자리 자세", (c) => c.put("ha", 3.7, -0.5), 0, [4.18, -0.62, false]],
    ["앉은 자리 그대로의 자세", (c) => c.put("ha", 4.75, -0.62), 0, [4.18, -0.62, false]],
    ["1.4m 떨어진 제자리 자세", (c) => c.put("ha", 4.18 - 1.4, -0.62), 0, [4.18, -0.62, false]],
    ["1.6m 떨어진 제자리 자세", (c) => c.put("ha", 4.18, 0.98), null, [4.18, 0.98, false]],
    ["멀리 떨어진 제자리 자세(순간 이동)", (c) => c.put("ha", 0, 10), null, [0, 10, false]],
    ["벤치 바로 앞에서 달림", (c) => c.walk("ha", 4.18, -0.62, { run: true }), null, [4.18, -0.62, true]],
    ["연결이 끊김", (c) => c.feed({ type: "drop", id: "ha" }), null, [4.18, -0.62, false]],
    ["쉬다가 캔이 식음", (c) => c.wait(180000), 0, [4.18, -0.62, false]],
  ];
  for (const [name, step, bench, [x, z, moving]] of table) {
    const c = cart();
    c.stand("ha", 3.7, -0.5);
    c.stand("na", benchA.x, benchA.z - 0.3);
    c.can("ha");
    c.play("ha", "bench", { pick: 0 });
    const rev = c.room.rev;
    step(c);
    const ha = c.guest("ha");
    assert.deepEqual([ha.bench ?? null, ha.x, ha.z, ha.moving], [bench, x, z, moving], name);
    assert.equal(c.room.rev > rev, name === "쉬다가 캔이 식음" || bench === null, name + ": 달라졌을 때만 스냅숏이 간다");
    assert.deepEqual(
      c.play("na", "bench", { pick: 0 }),
      bench === null ? [played(c, "na", "bench", { seat: 0 })] : [refusal(c, "na", "bench", "taken")],
      name + ": 빈 자리에는 다른 손님이 앉는다",
    );
  }

  const c = cart();
  c.stand("ha", benchA.x, benchA.z);
  c.stand("na", benchB.x, benchB.z);
  c.play("ha", "bench", { pick: 0 });
  c.feed({ type: "leave", id: "ha" });
  assert.deepEqual(c.play("na", "bench", { pick: 0 }), [played(c, "na", "bench", { seat: 0 })], "나간 손님의 자리");
  assert.deepEqual(
    c.play("na", "bench", { pick: 0 }, 2 * second),
    [refusal(c, "na", "bench", "pose", { of: "me", need: "standing" })],
  );
  c.walk("na", 3.5, 0);
  assert.deepEqual(c.play("na", "bench", { pick: 1 }), [refusal(c, "na", "bench", "far")]);
  c.put("na", benchB.x, benchB.z);
  assert.deepEqual(c.play("na", "bench", { pick: 1 }), [played(c, "na", "bench", { seat: 1 })], "일어났다가 다른 자리에 앉는다");

  const near = cart({ rules: { sitReach: 4 } });
  near.stand("ha", benchA.x, benchA.z);
  near.play("ha", "bench", { pick: 0 });
  assert.deepEqual(only(near.act("ha", "sit", { stool: 5 }), "sat").length, 1, "닿는 곳이면 벤치에서 곧장 의자에 앉는다");
  assert.deepEqual([near.guest("ha").stool, "bench" in near.guest("ha")], [5, false]);
  near.act("ha", "stand");
  assert.equal("bench" in near.guest("ha"), false);
});

test("벤치와 줄: 벤치에 앉은 채 줄을 서면 벤치에서 불리고 답한 뒤 걸어가 앉고, 줄에 선 손님은 벤치에 가 앉지 않는다", () => {
  const c = cart();
  for (const [n, id] of ["s0", "s1", "s2", "s3", "s4", "s5"].entries()) {
    c.stand(id, stoolSpots[n].x, 1.9);
    c.act(id, "sit", { stool: n });
  }
  c.stand("ha", benchA.x, benchA.z);
  c.stand("na", benchB.x, benchB.z);
  c.stand("da", 0, 10);
  assert.deepEqual(c.play("ha", "bench", { pick: 0 }), [played(c, "ha", "bench", { seat: 0 })]);
  c.act("ha", "wait");
  assert.deepEqual([c.guest("ha").bench, c.view.waiting], [0, ["ha"]], "벤치에 앉은 채 줄을 선다");
  c.play("na", "bench", { pick: 1 });
  assert.deepEqual(only(c.act("na", "wait"), "waited"), [{ kind: "waited", id: "na", t: c.now, place: 2 }], "벤치에 앉은 채로 줄을 선다");
  c.act("da", "wait");
  assert.deepEqual(c.view.waiting, ["ha", "na", "da"]);
  c.put("da", benchA.x - 0.3, benchA.z - 0.3);
  assert.deepEqual(
    c.play("da", "bench", { pick: 0 }),
    [refusal(c, "da", "bench", "queued")],
    "줄에 선 손님은 벤치에 가 앉지 않는다: 제 줄 자리를 지킨다",
  );
  c.put("da", vending.x, vending.z);
  assert.deepEqual(c.play("da", "can"), [refusal(c, "da", "can", "queued")], "자판기 앞에 있어도 줄에 선 동안은 뽑지 않는다");
  c.put("da", 0, 10);
  assert.deepEqual(
    only(c.act("ha", "sit", { stool: 5 }), "refused").map(({ action, reason }) => [action, reason]),
    [["sit", "far"]],
    "벤치는 의자에 닿지 않는 곳이다",
  );

  const called = only(c.act("s4", "stand"), "called");
  assert.deepEqual(
    called,
    [{ kind: "called", id: "ha", t: c.now, stool: 4, until: c.now + c.room.rules.callMs, name: "ha" }],
    "벤치에 앉은 맨 앞 손님이 불린다",
  );
  assert.equal(c.guest("ha").bench, 0, "불려도 아직 벤치에 앉아 있다");
  assert.deepEqual(
    only(c.act("ha", "accept"), "accepted"),
    [{ kind: "accepted", id: "ha", t: c.now, stool: 4, until: c.now + c.room.rules.holdMs }],
    "벤치에서 답한다",
  );
  assert.equal(c.guest("ha").bench, 0);
  c.walk("ha", 3, 1.5);
  assert.equal("bench" in c.guest("ha"), false, "걸어 나가면 일어선다");
  assert.deepEqual(c.view.held.map(({ id, stool, accepted }) => [id, stool, accepted]), [["ha", 4, true]]);
  c.put("ha", stoolSpots[4].x, 1.9);
  assert.deepEqual(only(c.act("ha", "sit"), "sat"), [{ kind: "sat", id: "ha", t: c.now, stool: 4 }]);
  assert.deepEqual(c.view.waiting, ["na", "da"]);

  c.feed({ type: "drop", id: "na" });
  assert.equal("bench" in c.guest("na"), false, "연결이 끊기면 벤치 자리는 비지만");
  assert.deepEqual(c.view.waiting, ["na", "da"], "줄의 자리는 돌아올 때까지 남는다");
  const next = only(c.act("s0", "stand"), "called");
  assert.deepEqual(next.map(({ id }) => id), ["da"], "끊긴 손님 대신 그 뒤 손님이 불린다");
  c.feed({ type: "back", id: "na" });
  assert.deepEqual(c.view.waiting, ["na"]);
  assert.deepEqual(
    c.play("na", "bench", { pick: 1 }, 2 * second),
    [refusal(c, "na", "bench", "queued")],
    "줄에 자리가 남은 채로 돌아온 손님은 벤치에 다시 앉지 않고 줄 자리로 간다",
  );
});

test("고양이 쓰다듬기: 어느 자리에서든 고양이가 앉아 있을 때 그 옆에서만 되고, 방이 지닌 것은 없다", () => {
  const first = Math.floor(night / CAT.slotMs);
  const seenAt = new Map();
  for (let n = first; n < first + 8; n += 1) seenAt.set(catAt(n * CAT.slotMs).perch.id, n * CAT.slotMs);
  assert.deepEqual([...seenAt.keys()].sort(), ["bench", "bucket", "crate", "lantern"], "한 바퀴에 네 자리");
  for (const [id, from] of seenAt) {
    const c = cart({ rules: { cat: null }, at: from + CAT.arriveMs });
    const two = cart({ rules: { cat: null }, at: from + CAT.arriveMs });
    const spot = perches.find((perch) => perch.id === id).pet;
    const [x, z] = spot ? [spot.at[0], spot.at[2]] : [4.68, 4.2];
    for (const room of [c, two]) {
      room.stand("ha", x, z);
      room.stand("na", 0, 10);
    }
    const rev = c.room.rev;
    const before = c.view;
    const got = c.play("ha", "pet");
    assert.deepEqual(
      got,
      spot ? [played(c, "ha", "pet")] : [refusal(c, "ha", "pet", "target")],
      id + (spot ? ": 막 앉은 고양이를 쓰다듬는다" : ": 손이 닿지 않는 곳"),
    );
    assert.deepEqual(two.play("ha", "pet"), got, id + ": 같은 시각의 다른 포장마차에서도 똑같다");
    assert.deepEqual(c.play("na", "pet"), [refusal(c, "na", "pet", spot ? "far" : "target")]);
    assert.equal(c.room.rev, rev, "방은 달라지지 않는다");
    assert.deepEqual(c.view, before);
    if (!spot) continue;
    assert.deepEqual(
      c.play("ha", "pet", {}, CAT.petMs - 1),
      [refusal(c, "ha", "pet", "tooSoon", { wait: 1 })],
      "쓰다듬는 동작이 끝나야 다시",
    );
    assert.deepEqual(c.play("ha", "pet", {}, 1), [played(c, "ha", "pet")]);

    const leaves = from + CAT.slotMs - CAT.awayMs - CAT.hopMs - CAT.stretchMs;
    const table = [
      ["손을 뗄 수 있는 마지막 순간", leaves - CAT.petMs, null],
      ["그 1ms 뒤", leaves - CAT.petMs + 1, "target"],
      ["기지개를 켜는 중", leaves, "target"],
      ["자리를 비운 사이", from + CAT.slotMs - 1, "target"],
      ["다음 자리에 나타나는 순간", from + CAT.slotMs, "target"],
      ["다음 자리에 앉은 뒤: 고양이는 이미 다른 곳", from + CAT.slotMs + CAT.arriveMs, catAt(from + CAT.slotMs).perch.pet ? "far" : "target"],
    ];
    for (const [name, at, reason] of table) {
      const late = cart({ rules: { cat: null }, at });
      late.stand("ha", x, z);
      assert.deepEqual(
        late.play("ha", "pet"),
        reason ? [refusal(late, "ha", "pet", reason)] : [played(late, "ha", "pet")],
        `${id}: ${name}`,
      );
    }
  }
  assert.equal("kept" in trace(cart().room), false);
});

test("고양이는 한 번에 한 손님만 쓰다듬는다: 쓰다듬는 동안 곁의 다른 손님은 거절당하고, 끝나면 그 손님 차례다", () => {
  const c = cart({ rules: { cat: "bench" } });
  const { x, z } = petSpot("bench");
  c.stand("ha", x - 0.5, z);
  c.stand("na", x, z + 0.55);
  c.stand("da", x, z - 0.55);
  c.stand("ra", 0, 10);
  const rev = c.room.rev;
  assert.deepEqual(c.play("ha", "pet"), [played(c, "ha", "pet")]);
  assert.deepEqual(c.play("na", "pet", {}, 200), [refusal(c, "na", "pet", "taken")], "0.2초 뒤 곁의 손님");
  assert.deepEqual(c.play("ra", "pet"), [refusal(c, "ra", "pet", "far")], "멀리 선 손님은 먼저 다가가야 한다");
  assert.deepEqual(c.play("da", "pet", {}, CAT.petMs - 201), [refusal(c, "da", "pet", "taken")], "쓰다듬기가 끝나기 1ms 전까지");
  assert.deepEqual(c.play("na", "pet", {}, 1), [played(c, "na", "pet")], "끝나면 다음 손님");
  assert.deepEqual(c.play("ha", "pet", {}, 200), [refusal(c, "ha", "pet", "taken")], "먼저 쓰다듬은 손님도 기다린다");
  assert.deepEqual(
    c.play("na", "pet"),
    [refusal(c, "na", "pet", "tooSoon", { wait: CAT.petMs - 200 })],
    "제 쓰다듬기는 제 쉬는 시간으로 센다",
  );
  assert.equal(c.room.rev, rev, "누가 쓰다듬는 중인지는 방의 상태가 아니다: 상태 메시지가 가지 않는다");
  c.feed({ type: "leave", id: "na" });
  assert.deepEqual(c.play("ha", "pet"), [played(c, "ha", "pet")], "쓰다듬던 손님이 나가면 고양이는 비어 있다");
});

test("고양이를 규칙으로 붙잡아 두기와 짧은 자리: 방과 화면이 같은 규칙으로 같은 고양이를 본다", () => {
  for (const [index, perch] of perches.entries())
    for (const pin of [perch.id, index + 1]) {
      const c = cart({ rules: { cat: pin }, at: night + 77777 });
      const [x, z] = perch.pet ? [perch.pet.at[0], perch.pet.at[2]] : [0, 10];
      c.stand("ha", x, z);
      assert.deepEqual(
        c.play("ha", "pet"),
        perch.pet ? [played(c, "ha", "pet")] : [refusal(c, "ha", "pet", "target")],
        `${pin}`,
      );
      assert.deepEqual(catAt(c.now, publicRules(c.room.rules)).index, index, "화면이 받는 규칙으로도 같은 자리");
      assert.equal(
        whyNot(plays.pet, { now: c.now, rules: publicRules(c.room.rules), actor: c.guest("ha") })?.reason ?? null,
        perch.pet ? null : "target",
        "화면이 미리 물어도 같은 답",
      );
    }

  const catMs = 20000;
  const from = Math.floor(night / catMs) * catMs;
  let petted = 0;
  for (let n = 0; n < 8; n += 1) {
    const at = from + n * catMs + CAT.arriveMs;
    const cat = catAt(at, { catMs });
    if (!cat.pet) continue;
    const c = cart({ rules: { cat: null, catMs }, at });
    c.stand("ha", cat.pet.x, cat.pet.z);
    assert.deepEqual(c.play("ha", "pet"), [played(c, "ha", "pet")]);
    assert.deepEqual(c.wait(catMs), []);
    assert.deepEqual(
      c.play("ha", "pet")[0].reason,
      catAt(c.now, { catMs }).pet ? "far" : "target",
      "20초 뒤에는 다른 자리에 가 있다",
    );
    petted += 1;
  }
  assert.equal(petted, 6, "여덟 자리 가운데 손이 닿는 여섯 번");
});

test("사진: 찍는 손님이 알리면 포장마차 모두가 '찰칵'을 듣고, 10초에 한 번, 1분에 네 번까지다", () => {
  const c = cart();
  c.stand("ha");
  c.stand("na", stoolSpots[2].x, 1.9);
  c.act("na", "sit", { stool: 2 });
  c.stand("da", benchA.x, benchA.z);
  c.play("da", "bench", { pick: 0 });
  const rev = c.room.rev;
  assert.deepEqual(c.play("ha", "photo"), [played(c, "ha", "photo")]);
  assert.equal(c.log.at(-1).only, undefined, "혼자만 듣는 것이 아니다");
  assert.deepEqual(c.play("ha", "photo", {}, 9999), [refusal(c, "ha", "photo", "tooSoon", { wait: 1 })]);
  assert.deepEqual(c.play("na", "photo"), [played(c, "na", "photo")], "앉아서도");
  assert.deepEqual(c.play("da", "photo"), [played(c, "da", "photo")], "벤치에서도");
  assert.equal(c.room.rev, rev, "사진으로는 스냅숏이 가지 않는다");
  const first = night;
  assert.deepEqual(c.play("ha", "photo", {}, 1), [played(c, "ha", "photo")], "10초 뒤 두 번째");
  for (const nth of ["세 번째", "네 번째"])
    assert.deepEqual(c.play("ha", "photo", {}, 10000), [played(c, "ha", "photo")], nth);
  assert.deepEqual(
    c.play("ha", "photo", {}, 10000),
    [refusal(c, "ha", "photo", "tooMany", { wait: first + minute - c.now })],
    "1분에 네 번까지: 첫 사진이 1분을 넘길 때까지 기다린다",
  );
  assert.deepEqual(c.play("ha", "photo", {}, first + minute - c.now), [played(c, "ha", "photo")]);
});

test("열두 손님과 골목: 상태 메시지는 캔을 든 손님과 벤치에 앉은 손님 몫만 늘고, 새 이벤트는 모두 작다", (t) => {
  const c = cart({ code: "play" });
  const ids = Array.from({ length: 12 }, (_, n) => "k3j2h1g0f" + n.toString(36));
  const spot = (n) => [0.137 * n - 0.9, 6.6 + 0.123 * n];
  for (const [n, id] of ids.entries()) {
    c.feed({ type: "join", id, name: "열두글자이름의손님" + String(n).padStart(3, "0"), look });
    c.feed({ type: "move", id, x: spot(n)[0], z: spot(n)[1], yaw: 2.957, moving: true, at: c.now }, 83);
  }
  const state = () => bytes(toClient.state(c.view));
  const walking = state();
  assert.equal(walking, 3007, "골목의 종류가 생기기 전과 같은 크기: tests/play.test.js가 같은 열두 손님을 잰다");

  for (const [n, id] of ids.entries()) {
    c.feed({ type: "move", id, x: vending.x, z: vending.z, yaw: 2.957, moving: true, at: c.now });
    assert.equal(c.play(id, "can")[0].kind, "played");
    c.feed({ type: "move", id, x: spot(n)[0], z: spot(n)[1], yaw: 2.957, moving: true, at: c.now });
  }
  const canned = state();
  assert.equal(canned - walking, 12 * 13, '캔을 든 손님 한 명에 ,"hold":"can" 13바이트');

  const rev = c.room.rev;
  const drunk = ids.flatMap((id) => c.play(id, "drink"));
  assert.deepEqual(drunk.map((event) => [event.kind, event.id, event.play]), ids.map((id) => ["played", id, "drink"]));
  for (let n = 0; n < 12; n += 2) c.play(ids[n], "cheers", { target: ids[n + 1] });
  assert.equal(c.room.asks.length, 6, "여섯 쌍이 한꺼번에 건배를 청한다");
  const clinked = ids.flatMap((id, n) => (n % 2 ? c.answer(id, (n + 1) / 2, true) : []));
  assert.deepEqual(
    clinked.map((event) => [event.play, event.id, event.to]),
    Array.from({ length: 6 }, (_, pair) => ["cheers", ids[pair * 2], ids[pair * 2 + 1]]),
  );
  const snapped = ids.flatMap((id) => c.play(id, "photo"));
  assert.equal(snapped.length, 12);
  assert.equal(c.room.rev, rev, "마시고 건배하고 사진을 찍는 것으로는 상태 메시지가 가지 않는다");
  assert.equal(state(), canned);

  for (const [pick, id] of ids.slice(0, 2).entries()) {
    c.feed({ type: "move", id, ...places.bench[pick], yaw: 2.957, moving: true, at: c.now });
    assert.equal(c.play(id, "bench", { pick })[0].kind, "played");
  }
  for (const id of ids.slice(2))
    assert.equal(c.play(id, "bench", { pick: 0 })[0].kind, "refused", "열두 손님에 벤치는 두 자리");
  const benched = bytes(toClient.state({ ...c.view, guests: c.view.guests.map(({ bench, ...guest }) => guest) }));
  assert.equal(state() - benched, 2 * 10, '벤치에 앉은 손님 한 명에 ,"bench":0 10바이트');
  t.diagnostic(
    `state bytes, twelve guests: walking ${walking}, all twelve with a can ${canned}, and two of them on the bench ${state()}`,
  );
  assert.ok(state() < 3400, String(state()));

  assert.deepEqual(only(c.wait(180000), "played").map((event) => event.play), Array(12).fill("can_cold"));
  assert.equal(c.view.guests.some((guest) => "hold" in guest), false, "열두 캔이 모두 식는다");

  const ask = { only: ids[1], play: "cheers", to: ids[1], n: 4294967295, until: c.now };
  const sizes = {
    "play can": toServer.play("can"),
    "play drink": toServer.play("drink"),
    "play cheers": toServer.play("cheers", { target: ids[1] }),
    "play bench": toServer.play("bench", { pick: 1 }),
    "play pet": toServer.play("pet"),
    "play photo": toServer.play("photo"),
    "event played can": toClient.event(played(c, ids[0], "can", { until: c.now })),
    "event played can_cold": toClient.event(played(c, ids[0], "can_cold")),
    "event played drink": toClient.event(played(c, ids[0], "drink")),
    "event played cheers": toClient.event(played(c, ids[0], "cheers", { to: ids[1] })),
    "event played bench": toClient.event(played(c, ids[0], "bench", { seat: 1 })),
    "event played pet": toClient.event(played(c, ids[0], "pet")),
    "event played photo": toClient.event(played(c, ids[0], "photo")),
    "event requested cheers": toClient.event({ kind: "requested", id: ids[0], t: c.now, ...ask }),
    "event declined cheers": toClient.event({ kind: "declined", id: ids[0], t: c.now, ...ask, until: undefined, why: "expired" }),
    "event declined cheers (of)": toClient.event({ kind: "declined", id: ids[0], t: c.now, ...ask, until: undefined, why: "phase", of: "them" }),
    "event refused (longest)": toClient.event(refusal(c, ids[0], "bench", "pose", { of: "me", need: "standing" })),
  };
  const sized = Object.entries(sizes).map(([name, message]) => [name, bytes(message)]);
  t.diagnostic("message bytes: " + sized.map(([name, size]) => `${name} ${size}`).join(", "));
  for (const [name, size] of sized) assert.ok(size <= 180, `${name}: ${size}`);

  // The room's kinds ride in the welcome once, beside its rules (`plays`): this slice adds its six to that list.
  const { canMs, catMs, cat, ...before } = publicRules(defaultRules);
  const kinds = sendable(plays);
  const hello = { id: ids[0], room: "alley", resumed: false, moved: false, rules: defaultRules, state: c.view };
  const sent = JSON.parse(JSON.stringify(toClient.welcome({ ...hello, plays: kinds })));
  const six = ["can", "drink", "cheers", "bench", "pet", "photo"];
  const grew = bytes(sent) - bytes({ ...sent, rules: before, plays: kinds.filter((kind) => !six.includes(kind)) });
  t.diagnostic(`welcome grew by ${grew} bytes: canMs, catMs, cat and six of the ${kinds.length} kinds the room takes`);
  assert.ok(grew < 200, String(grew));
});

test("예전 화면: 모르는 종류와 모르는 칸을 받아도 제 할 일을 하고, 캔이 없으니 건배는 청할 수도 받을 수도 없다", () => {
  const c = cart();
  c.stand("old", 0, 10);
  c.stand("new", 1, 10);
  c.can("new");
  const known = ["id", "name", "look", "x", "z", "yaw", "moving", "t", "stool", "visit"];
  assert.deepEqual(Object.keys(c.guest("old")), known, "빈손으로 선 손님은 예전 그대로 적힌다");
  assert.deepEqual(Object.keys(c.guest("new")), [...known, "hold"], "캔은 맨 뒤에 덧붙는 칸이다");
  assert.deepEqual(
    Object.keys(c.view),
    ["room", "guests", "stools", "owner", "queue", "waiting", "held", "left", "stack", "serverTime"],
    "스냅숏의 맨 위 칸은 그대로다",
  );
  assert.deepEqual(
    c.play("new", "cheers", { target: "old" }),
    [refusal(c, "new", "cheers", "hold", { of: "them", need: "can" })],
    "캔을 뽑을 줄 모르는 화면의 손님에게는 건배를 청할 수 없다",
  );
  assert.deepEqual(
    c.play("old", "highfive", { target: "new" }),
    toBoth(c, "requested", { play: "highfive", from: "old", to: "new", n: 1 }, { until: c.now + defaultRules.askMs }),
    "예전 화면도 캔을 든 손님에게 하이파이브를 청한다",
  );
  c.answer("new", 1, false);
  c.put("new", benchA.x, benchA.z);
  c.play("new", "bench", { pick: 0 });
  assert.deepEqual(Object.keys(c.guest("new")), [...known, "hold", "bench"]);
  assert.deepEqual(
    (({ x, z, stool, moving }) => ({ x, z, stool, moving }))(c.guest("new")),
    { x: 4.18, z: -0.62, stool: null, moving: false },
    "예전 화면에는 벤치 앞에 가만히 선 손님으로 보인다",
  );
});
