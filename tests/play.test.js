import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { places, plays, whyNot } from "../shared/play.js";
import { STANDS, useSpot } from "../shared/rally.js";
import { toClient, toServer } from "../shared/protocol.js";
import { fullBowl } from "../shared/dishes.js";
import { createRoom, defaultRules, reduce, setWeather, snapshot, stoolSpots, trace } from "../shared/room-core.js";

const { world, clips } = JSON.parse(
  readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"),
);
const look = { body: "a", scarf: "#c0563f" };
const second = 1000;
const minute = 60 * second;
const rainAt = Date.UTC(2026, 10, 20, 13);
/** The owner tells no news and raps nobody here: the ladle and its pranks are in tests/ladle.test.js. */
const quiet = {
  newsMs: 600000,
  mealNewsMs: 600000,
  slowMs: 600 * minute,
  slowHurriedMs: 600 * minute,
  lingerMs: 600 * minute,
};

/** Stand-ins for kinds of the later rounds, to prove each path of the table. The real ones have other names. */
const later = {
  poke: { target: { guest: true, metres: 3 }, prank: true, cooldownMs: 1000, perMinute: 5 },
  jeer: {
    who: "standing",
    target: { guest: true, who: "seated" },
    prank: true,
    picks: 3,
    perMinute: 3,
    guard: (room, actor) => (room.waiting.includes(actor.id) ? null : "line"),
    apply(room, actor, target, { pick }) {
      const loud = actor.plays.filter(([kind]) => kind === "jeer").length >= 3;
      if (!loud) return { line: pick };
      actor.playAt.jeer = room.now + 30 * second;
      return [{ line: pick }, { kind: "booed", id: actor.id }];
    },
  },
  nag: {
    owner: true,
    auto: (room) =>
      [...room.guests.values()]
        .filter(
          (guest) =>
            guest.visit.phase === "served" &&
            room.now - Math.max(guest.restAt, guest.biteAt, guest.naggedAt ?? -Infinity) >= 4000,
        )
        .map((target) => ({ target, why: "slow" })),
    apply(room, owner, target, { why }) {
      target.naggedAt = room.now;
      return { why, hits: 2 };
    },
  },
  duel: {
    target: { guest: true, who: "same", metres: 2, stools: 1 },
    consent: true,
    secret: 3,
    cooldownMs: 1000,
    apply(room, actor, target, { picks: [mine, theirs] }) {
      if (mine === null && theirs === null) return [];
      const beats = mine !== null && (theirs === null || (mine - theirs + 3) % 3 === 1);
      return { picks: [mine, theirs], won: mine === theirs ? null : beats ? actor.id : target.id };
    },
  },
  can: {
    who: "standing",
    target: { place: "vending", metres: 0.8 },
    guard: (room, actor) => (actor.hold ? "full" : null),
    apply(room, actor) {
      actor.hold = "can";
    },
  },
  sip: { holds: "can" },
  bench: { who: "standing", target: { place: "bench", metres: 0.9 }, picks: 2 },
  snowball: {
    who: "standing",
    weather: "snow",
    prank: true,
    target: { guest: true, metres: 9 },
    apply: (room, actor, target) => ({ glare: target.visit.phase === "served" }),
  },
};

/** The same without what the owner starts by himself, for carts where only guests should be heard. */
const { nag: _nag, ...sent } = later;

function cart({ rules, at = rainAt, extra = sent, weather } = {}) {
  const room = createRoom({
    code: "play",
    rules: { ...quiet, ...rules },
    plays: { ...plays, ...extra },
    weather,
  });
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
    /** In the alley, out of the owner's hearing, a step from each other unless a spot is given. */
    stand(id, x = 0, z = 10) {
      return feed({ type: "join", id, name: id, look, at: { x, z, yaw: Math.PI } });
    },
    sit(id, stool) {
      kit.stand(id, stoolSpots[stool].x, 1.9);
      return feed({ type: "act", id, action: "sit", stool });
    },
    serve(id, stool) {
      kit.sit(id, stool);
      feed({ type: "act", id, action: "order" });
      kit.wait(room.rules.cookMs);
      kit.wait(room.rules.serveMs);
      assert.equal(kit.guest(id).visit.phase, "served");
    },
    move: (id, x, z, extra) =>
      feed({ type: "move", id, x, z, yaw: Math.PI, moving: true, ...extra }),
    play: (id, kind, extra, wait = 0) => feed({ type: "play", id, kind, ...extra }, wait),
    answer: (id, n, reply, wait = 0) =>
      feed(
        { type: "answer", id, n, ...(typeof reply === "boolean" ? { yes: reply } : { pick: reply }) },
        wait,
      ),
    calm: (id, on) => feed({ type: "calm", id, on }),
  };
  return kit;
}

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
const bytes = (value) => Buffer.byteLength(JSON.stringify(value));

test("놀이 표: 감정 표현 넷과 하이파이브, 사장님의 국자와 꾸중, 장난 셋과 이르기, 그리고 골목의 일곱이 있고, 표의 약속을 지킨다", () => {
  assert.deepEqual(Object.keys(plays), [
    "clap",
    "bow",
    "laugh",
    "rub_hands",
    "highfive",
    "rap",
    "scold",
    "heckle",
    "tap",
    "shake",
    "steal",
    "tell",
    "can",
    "can_cold",
    "drink",
    "cheers",
    "bench",
    "pet",
    "photo",
    "goldfish",
    "goldfish_done",
    "shoot",
    "cork",
    "shoot_done",
    "takoyaki",
    "takoyaki_ready",
    "takoyaki_eat",
    "takoyaki_share",
    "jump",
    "dash",
    "kankeri",
    "kankeri_aim",
    "kankeri_drop",
    "kankeri_find",
    "kankeri_step",
    "daruma",
    "daruma_turn",
    "daruma_touch",
    "keidoro",
    "keidoro_catch",
    "keidoro_free",
    "beigoma",
    "beigoma_throw",
    "goshuin",
    "demae",
    "demae_done",
    "demae_quit",
    "demae_watch",
    "demae_bump",
  ]);
  for (const emote of ["clap", "bow", "laugh", "rub_hands"])
    assert.deepEqual(
      plays[emote],
      { cooldownMs: Math.round(clips.guest[emote].duration * 1000), perMinute: 10 },
      emote + ": 상대 없이, 서서도 앉아서도, 동작이 끝나면 다시",
    );
  assert.deepEqual(plays.highfive, {
    target: { guest: true, who: "same", metres: 1.6, stools: 1 },
    consent: true,
    cooldownMs: 3000,
    perMinute: 6,
    needs: plays.highfive.needs,
  });
  for (const [kind, rule] of Object.entries({ ...plays, ...later })) {
    assert.ok(!rule.consent || rule.target?.guest, kind + ": 허락은 손님에게만 구한다");
    assert.ok(!rule.prank || rule.target?.guest, kind + ": 장난에는 상대가 있다");
    assert.ok(!rule.secret || rule.consent, kind + ": 몰래 고르기는 허락 다음이다");
    assert.ok(!rule.auto || rule.apply, kind + ": 서버가 시작하는 것은 방을 바꿔 두 번 하지 않는다");
    assert.ok(!rule.owner || rule.auto, kind + ": 사장님이 하는 것은 서버가 시작한다");
    assert.ok(rule.auto || rule.cooldownMs > 0 || kind in later, kind + ": 손님이 하는 것에는 쉬는 시간이 있다");
    assert.ok(Object.isFrozen(plays[kind] ?? Object.freeze({})), kind);
    assert.ok(!rule.takes || rule.owner, kind + ": 걸리는 시간은 사장님이 하는 것에만 적는다");
    assert.ok(!rule.unseen || (rule.apply && !rule.state), kind + ": 스냅숏을 보내지 않는 것은 보이는 것을 간직하지 않는다");
  }
  assert.ok(Object.isFrozen(plays.steal.target.phase), "표는 속까지 얼어 있다");
  assert.deepEqual(places, {
    vending: [{ x: -1.84, z: 11.25 }],
    bench: [
      { x: 4.18, z: -0.62 },
      { x: 4.18, z: -1.12 },
    ],
    snowman: [{ x: -3.35, z: 1.93 }],
    goldfish: [{ x: -1.42, z: 16.95 }],
    shooting: [{ x: 3.92, z: 18.175 }],
    goshuin: STANDS.map((stand) => ({ x: useSpot(stand).x, z: useSpot(stand).z })),
    demae: [{ x: 3.42, z: -1.45 }],
  });
});

test("표의 조건: 누가, 어떤 차림으로, 누구에게, 얼마나 가까이서, 어떤 날씨에 할 수 있는가", () => {
  const on = (id, extra) => ({ id, x: 0, z: 10, stool: null, visit: { phase: "street" }, ...extra });
  const at = (id, stool, phase = "menu") => ({
    id,
    ...stoolSpots[stool],
    stool,
    visit: { phase },
  });
  const me = on("me");
  const { highfive } = plays;
  const { poke, jeer, sip, can, bench, snowball } = later;
  const table = [
    ["서서 하는 감정 표현", plays.clap, { actor: me }, null],
    ["앉아서 하는 감정 표현", plays.bow, { actor: at("me", 2) }, null],
    ["서야 하는데 앉아 있음", { who: "standing" }, { actor: at("me", 2) }, { reason: "pose", of: "me", need: "standing" }],
    ["앉아야 하는데 서 있음", { who: "seated" }, { actor: me }, { reason: "pose", of: "me", need: "seated" }],
    ["방문 단계가 맞음", { phase: ["served"] }, { actor: at("me", 0, "served") }, null],
    ["방문 단계가 다름", { phase: ["served"] }, { actor: at("me", 0, "menu") }, { reason: "phase", of: "me" }],
    ["손에 든 것이 없음", sip, { actor: me }, { reason: "hold", of: "me", need: "can" }],
    ["캔을 들고 있음", sip, { actor: on("me", { hold: "can" }) }, null],
    ["고를 것이 없음", { picks: 3 }, { actor: me }, { reason: "pick" }],
    ["고를 수 있는 수를 넘음", { picks: 3 }, { actor: me, pick: 3 }, { reason: "pick" }],
    ["셋 중 하나를 고름", { picks: 3 }, { actor: me, pick: 2 }, null],

    ["상대를 말하지 않음", highfive, { actor: me }, { reason: "target" }],
    ["자기 자신", highfive, { actor: me, target: me }, { reason: "target" }],
    ["연결이 끊긴 손님", highfive, { actor: me, target: on("you", { x: 1, gone: true }) }, { reason: "away" }],
    ["1.6m 안에 선 두 손님", highfive, { actor: me, target: on("you", { x: 1.6 }) }, null],
    ["1.6m 밖", highfive, { actor: me, target: on("you", { x: 1.61 }) }, { reason: "far" }],
    ["대각선으로 1.6m 밖", highfive, { actor: me, target: on("you", { x: 1.2, z: 11.2 }) }, { reason: "far" }],
    ["옆자리에 앉은 두 손님", highfive, { actor: at("me", 2), target: at("you", 3) }, null],
    ["한 칸 건너 앉은 두 손님", highfive, { actor: at("me", 2), target: at("you", 4) }, { reason: "far" }],
    ["나는 서고 상대는 앉음", highfive, { actor: on("me", { x: stoolSpots[3].x, z: 1.9 }), target: at("you", 3) }, { reason: "pose", of: "them", need: "standing" }],
    ["나는 앉고 상대는 섬", highfive, { actor: at("me", 3), target: on("you", { x: stoolSpots[3].x, z: 1.9 }) }, { reason: "pose", of: "them", need: "seated" }],
    ["상대의 방문 단계가 다름", { target: { guest: true, phase: ["served"] } }, { actor: me, target: at("you", 1, "menu") }, { reason: "phase", of: "them" }],
    ["상대가 든 것이 없음", { target: { guest: true, holds: "can" } }, { actor: me, target: on("you") }, { reason: "hold", of: "them", need: "can" }],
    ["거리를 정하지 않으면 포장마차 어디든", jeer, { actor: on("me", { z: 25 }), target: at("you", 0), pick: 1 }, null],
    ["앉은 손님에게만 하는 것을 선 손님에게", jeer, { actor: me, target: on("you"), pick: 1 }, { reason: "pose", of: "them", need: "seated" }],
    ["의자 수로만 닿는 것은 선 손님에게 닿지 않음", { target: { guest: true, stools: 1 } }, { actor: me, target: on("you", { x: 0.2 }) }, { reason: "far" }],

    ["장난을 받지 않는 손님에게 장난", poke, { actor: me, target: on("you", { x: 1, calm: true }) }, { reason: "calm" }],
    ["장난을 받는 손님에게 장난", poke, { actor: me, target: on("you", { x: 1 }) }, null],
    ["장난을 받지 않는 손님에게 하이파이브", highfive, { actor: me, target: on("you", { x: 1, calm: true }) }, null],
    ["멀리 있으면 조용한 손님인지보다 먼 것이 먼저", poke, { actor: me, target: on("you", { x: 2.5, z: 13, calm: true }) }, { reason: "far" }],

    ["자판기 앞", can, { actor: on("me", { x: -1.84, z: 11.25 }) }, null],
    ["자판기에서 0.8m 밖", can, { actor: on("me", { x: -1, z: 11.25 }) }, { reason: "far" }],
    ["벤치 둘째 자리 앞", bench, { actor: on("me", { x: 4.18, z: -1.12 }), pick: 1 }, null],
    ["벤치 첫째 자리 앞에서 둘째 자리를 고르면 닿음(0.5m)", bench, { actor: on("me", { x: 4.18, z: -0.62 }), pick: 1 }, null],
    ["벤치에서 멂", bench, { actor: me, pick: 0 }, { reason: "far" }],
    ["시각에 따라 옮겨 다니는 곳", { target: { place: (now) => ({ x: now === rainAt ? 0 : 9, z: 10 }), metres: 0.5 } }, { actor: me }, null],
    ["지금은 없는 곳", { target: { place: () => null, metres: 0.5 } }, { actor: me }, { reason: "target" }],

    ["비 오는 때의 눈싸움", snowball, { actor: me, target: on("you", { x: 3 }) }, { reason: "weather", need: "snow" }],
    ["눈 오는 때의 눈싸움", snowball, { sky: "snow", actor: me, target: on("you", { x: 3 }) }, null],
    ["서버가 하늘을 비로 고정함", snowball, { sky: "rain", actor: me, target: on("you", { x: 3 }) }, { reason: "weather", need: "snow" }],
  ];
  for (const [name, rule, facts, expected] of table)
    assert.deepEqual(whyNot(rule, { now: rainAt, ...facts }), expected, name);
});

test("감정 표현: 서서도 앉아서도 하고, 포장마차의 모두가 한 번 듣고, 방의 상태는 바뀌지 않는다", () => {
  const c = cart();
  c.stand("ha");
  c.sit("na", 2);
  const rev = c.room.rev;
  const said = [];
  for (const [id, kind] of [
    ["ha", "clap"],
    ["na", "bow"],
    ["ha", "laugh"],
    ["na", "rub_hands"],
  ]) {
    const events = c.play(id, kind);
    assert.deepEqual(events, [{ kind: "played", id, t: c.now, play: kind }]);
    said.push(...events);
  }
  assert.ok(said.every((event) => event.only === undefined), "혼자만 듣는 것이 아니다");
  assert.equal(c.room.rev, rev, "스냅숏을 다시 보낼 일이 없다");
  assert.deepEqual(c.play("ha", "fly"), [], "표에 없는 종류는 없는 일이다");
  assert.deepEqual(c.play("nobody", "clap"), [], "방에 없는 손님의 것도");
});

test("쉬는 시간과 1분 한도: 같은 것을 바로 또, 1분에 너무 많이, 이것저것 너무 많이", () => {
  const c = cart({ rules: { playsPerMinute: 14 } });
  c.stand("ha");
  const pause = plays.clap.cooldownMs;
  const done = [c.now];
  assert.equal(c.play("ha", "clap").length, 1);
  const table = [
    ["곧바로", 0, { reason: "tooSoon", wait: pause }],
    ["쉬는 시간이 1ms 남음", pause - 1, { reason: "tooSoon", wait: 1 }],
    ["쉬는 시간이 지남", 1, null],
  ];
  for (const [name, wait, expected] of table) {
    const events = c.play("ha", "clap", {}, wait);
    if (!expected) done.push(c.now);
    assert.deepEqual(
      events,
      [expected ? refusal(c, "ha", "clap", expected.reason, { wait: expected.wait }) : { kind: "played", id: "ha", t: c.now, play: "clap" }],
      name,
    );
  }
  for (let n = done.length; n < plays.clap.perMinute; n += 1) {
    assert.equal(c.play("ha", "clap", {}, pause)[0].kind, "played");
    done.push(c.now);
  }
  assert.equal(done.length, 10);
  assert.deepEqual(
    c.play("ha", "clap", {}, pause),
    [refusal(c, "ha", "clap", "tooMany", { wait: done[0] + minute - c.now })],
    "1분에 열 번까지",
  );
  assert.equal(c.play("ha", "bow")[0].kind, "played", "다른 종류는 제 한도를 따로 센다");
  assert.equal(c.play("ha", "laugh")[0].kind, "played");
  assert.equal(c.play("ha", "rub_hands")[0].kind, "played");
  assert.equal(c.play("ha", "bow", {}, 2 * second)[0].kind, "played", "열네 번째");
  assert.deepEqual(
    c.play("ha", "laugh", {}, 3 * second),
    [refusal(c, "ha", "laugh", "tooMany", { wait: done[0] + minute - c.now })],
    "이것저것 합쳐 1분에 playsPerMinute 번까지",
  );
  const left = done[0] + minute - c.now;
  assert.equal(c.play("ha", "laugh", {}, left - 1)[0].reason, "tooMany");
  assert.equal(c.play("ha", "clap", {}, 1)[0].kind, "played", "가장 오래된 것이 1분을 넘기면 다시 된다");

  c.stand("na", 5, 10);
  assert.equal(c.play("na", "clap")[0].kind, "played", "한도는 손님마다 따로다");
  assert.deepEqual(
    c.play("na", "highfive", { target: "ha" }),
    [refusal(c, "na", "highfive", "far")],
    "거절된 것은 세지 않는다",
  );
  assert.deepEqual(c.room.guests.get("na").plays, [["clap", c.now]]);
});

test("하이파이브: 청하면 두 사람만 듣고, 받으면 포장마차 모두가 듣는다", () => {
  const c = cart();
  c.stand("ha");
  c.stand("na", 1, 10);
  c.stand("da", 0, 11);
  const ask = { play: "highfive", from: "ha", to: "na", n: 1 };
  const until = c.now + defaultRules.askMs;
  assert.deepEqual(c.play("ha", "highfive", { target: "na" }), toBoth(c, "requested", ask, { until }));
  assert.deepEqual(
    c.log.filter((event) => event.kind === "requested").map((event) => event.only),
    ["na", "ha"],
    "셋째 손님은 듣지 않는다",
  );
  assert.equal("asks" in c.view, false, "기다리는 청은 스냅숏에 실리지 않는다");

  assert.deepEqual(c.answer("na", 1, true, 3 * second), [
    { kind: "played", id: "ha", t: c.now, play: "highfive", to: "na" },
  ]);
  assert.deepEqual(c.room.asks, []);
  assert.deepEqual(
    c.answer("na", 1, true),
    [{ kind: "refused", id: "na", t: c.now, only: "na", action: "answer", reason: "gone", n: 1 }],
    "한 번 받은 청은 다시 받을 수 없다",
  );
  assert.deepEqual(c.wait(defaultRules.askMs), [], "받은 청은 시간이 지나도 다시 끝나지 않는다");
});

test("청의 끝: 거절, 시간 초과, 청한 손님이 나감, 청받은 손님이 나가거나 끊김", () => {
  const table = [
    ["거절", (c) => c.answer("na", 1, false, 2 * second), "no", ["na", "ha"]],
    ["8초가 지남", (c) => c.wait(defaultRules.askMs), "expired", ["na", "ha"]],
    ["청한 손님이 나감", (c) => c.feed({ type: "leave", id: "ha" }), "left", ["na"]],
    ["청받은 손님이 나감", (c) => c.feed({ type: "leave", id: "na" }), "left", ["ha"]],
    ["청받은 손님의 연결이 끊김", (c) => c.feed({ type: "drop", id: "na" }), "away", ["na", "ha"]],
    ["청한 손님의 연결이 끊김", (c) => c.feed({ type: "drop", id: "ha" }), "away", ["na", "ha"]],
    ["받기 전에 멀어짐", (c) => (c.move("na", 2, 14), c.answer("na", 1, true)), "far", ["na", "ha"]],
    ["받기 전에 한 사람이 앉음", (c) => (c.move("na", stoolSpots[0].x, 1.9), c.feed({ type: "act", id: "na", action: "sit", stool: 0 }), c.answer("na", 1, true)), "pose", ["na", "ha"], "them"],
  ];
  for (const [name, end, why, heard, of] of table) {
    const c = cart();
    c.stand("ha");
    c.stand("na", 1, 10);
    c.play("ha", "highfive", { target: "na" });
    const events = end(c).filter((event) => event.kind === "declined");
    assert.deepEqual(
      events,
      heard.map((only) => ({ kind: "declined", id: "ha", t: c.now, only, play: "highfive", to: "na", n: 1, why, ...(of ? { of } : null) })),
      name,
    );
    assert.deepEqual(c.room.asks, [], name);
    assert.equal(c.log.some((event) => event.kind === "played"), false, name);
  }

  const c = cart();
  c.stand("ha");
  c.stand("na", 1, 10);
  c.play("ha", "highfive", { target: "na" });
  assert.deepEqual(c.wait(defaultRules.askMs - 1), [], "8초가 되기 1ms 전에는 아직 기다린다");
  assert.equal(c.wait(1).length, 2);
});

test("청은 한 번에 하나: 청한 손님도 청받은 손님도 그것이 끝날 때까지 다른 청에 들지 않는다", () => {
  const c = cart();
  c.stand("ha");
  c.stand("na", 1, 10);
  c.stand("da", 0, 11);
  c.stand("ra", 1, 11);
  c.play("ha", "highfive", { target: "na" });
  const pause = plays.highfive.cooldownMs;
  const table = [
    ["청한 손님이 같은 손님에게 또", "ha", "na", { reason: "asking" }],
    ["청한 손님이 다른 손님에게", "ha", "da", { reason: "asking" }],
    ["셋째 손님이 청받은 손님에게", "da", "na", { reason: "busy", of: "them" }],
    ["셋째 손님이 청한 손님에게", "da", "ha", { reason: "busy", of: "them" }],
    ["청받은 손님이 셋째 손님에게", "na", "da", { reason: "busy", of: "me" }],
  ];
  c.wait(pause);
  for (const [name, from, to, { reason, ...detail }] of table)
    assert.deepEqual(
      c.play(from, "highfive", { target: to }),
      [refusal(c, from, "highfive", reason, detail)],
      name,
    );
  assert.equal(c.room.asks.length, 1);
  assert.deepEqual(
    c.play("da", "highfive", { target: "ra" }).map((event) => [event.kind, event.only, event.n]),
    [
      ["requested", "ra", 2],
      ["requested", "da", 2],
    ],
    "상관없는 두 손님은 따로 청한다",
  );
  assert.deepEqual(
    c.answer("ha", 1, true),
    [{ kind: "refused", id: "ha", t: c.now, only: "ha", action: "answer", reason: "gone", n: 1 }],
    "청한 손님이 스스로 받을 수는 없다",
  );
  assert.equal(c.answer("da", 1, true)[0].reason, "gone", "남의 청에 답할 수 없다");
  assert.equal(c.answer("na", 7, true)[0].reason, "gone", "없는 청");
  assert.equal(c.answer("na", 1, 2)[0].reason, "gone", "고르기가 없는 청에 고른 값");

  assert.deepEqual(
    c.play("na", "highfive", { target: "ha" }),
    [{ kind: "played", id: "ha", t: c.now, play: "highfive", to: "na" }],
    "청받은 손님이 같은 것을 되청하면 받은 것이다",
  );
  assert.deepEqual(c.room.guests.get("na").plays, [], "되청한 손님의 한도는 줄지 않는다");
  assert.equal(c.answer("ra", 2, false)[0].why, "no");
  assert.equal(c.play("da", "highfive", { target: "na" }, pause)[0].kind, "requested", "끝나면 다시 청할 수 있다");
});

test("하이파이브의 상대: 같은 포장마차에서, 연결되어, 닿는 곳에, 나와 같은 차림으로 있는 다른 손님", () => {
  const c = cart();
  c.stand("ha");
  c.stand("na", 1, 10);
  c.stand("far", 0, 14);
  c.sit("s2", 2);
  c.sit("s3", 3);
  c.sit("s5", 5);
  c.stand("gone", -1, 10);
  c.feed({ type: "drop", id: "gone" });
  const elsewhere = cart();
  elsewhere.stand("other", 1, 10);
  const table = [
    ["다른 포장마차의 손님", "ha", "other", { reason: "target" }],
    ["없는 손님", "ha", "zz", { reason: "target" }],
    ["상대 없음", "ha", undefined, { reason: "target" }],
    ["자기 자신", "ha", "ha", { reason: "target" }],
    ["끊긴 손님", "ha", "gone", { reason: "away" }],
    ["먼 손님", "ha", "far", { reason: "far" }],
    ["선 손님이 앉은 손님에게", "ha", "s2", { reason: "pose", of: "them", need: "standing" }],
    ["앉은 손님이 선 손님에게", "s2", "ha", { reason: "pose", of: "them", need: "seated" }],
    ["한 칸 건너 앉은 손님", "s3", "s5", { reason: "far" }],
    ["옆에 선 손님", "ha", "na", null],
    ["옆자리에 앉은 손님", "s2", "s3", null],
  ];
  for (const [name, from, to, expected] of table) {
    const events = c.play(from, "highfive", { target: to });
    if (expected) {
      const { reason, ...detail } = expected;
      assert.deepEqual(events, [refusal(c, from, "highfive", reason, detail)], name);
    } else assert.deepEqual(events.map((event) => event.kind), ["requested", "requested"], name);
  }
});

test("장난 받지 않기: 스냅숏에 실리고, 그 손님을 겨눈 장난만 막는다", () => {
  const c = cart({ rules: { cookMs: 100, serveMs: 100 } });
  c.stand("ha");
  c.stand("na", 1, 10);
  assert.equal("calm" in c.guest("na"), false, "켜지 않은 손님에게는 실리지 않는다");
  const rev = c.room.rev;
  assert.deepEqual(c.calm("na", true), [], "상태이므로 이벤트는 없다");
  assert.equal(c.guest("na").calm, true);
  assert.ok(c.room.rev > rev);
  const same = c.room.rev;
  c.calm("na", true);
  assert.equal(c.room.rev, same, "이미 켠 것을 또 켜도 보낼 것이 없다");

  assert.deepEqual(
    c.play("ha", "poke", { target: "na" }),
    [refusal(c, "ha", "poke", "calm")],
    "장난은 장난친 손님만 듣는 거절로 끝난다",
  );
  assert.deepEqual(c.room.guests.get("ha").plays, [], "막힌 장난은 한도에 들지 않는다");
  assert.equal(c.play("ha", "highfive", { target: "na" })[0].kind, "requested", "청은 장난이 아니다");
  assert.equal(c.answer("na", 1, true)[0].kind, "played");
  assert.equal(c.play("na", "clap")[0].kind, "played", "조용한 손님도 감정 표현을 한다");
  assert.deepEqual(
    c.play("na", "poke", { target: "ha" }),
    [{ kind: "played", id: "na", t: c.now, play: "poke", to: "ha" }],
    "조용한 손님이 치는 장난은 막지 않는다",
  );

  c.calm("na", false);
  assert.equal("calm" in c.guest("na"), false);
  assert.deepEqual(c.play("ha", "poke", { target: "na" }), [
    { kind: "played", id: "ha", t: c.now, play: "poke", to: "na" },
  ]);

  const quietOne = cart({ rules: { cookMs: 100, serveMs: 100 }, extra: later });
  quietOne.serve("ha", 0);
  quietOne.calm("ha", true);
  const [rapped] = quietOne.wait(4000).filter((event) => event.kind === "played");
  assert.deepEqual(
    rapped,
    { kind: "played", id: "ha", t: quietOne.now, play: "nag", by: "owner", why: "slow", hits: 2 },
    "사장님의 국자는 장난이 아니어서 조용한 손님에게도 간다",
  );

  const joined = cart();
  joined.feed({ type: "join", id: "ha", name: "ha", look, calm: true });
  assert.equal(joined.guest("ha").calm, true, "들어올 때부터 켜 둘 수 있다");
});

test("서버가 시작하는 놀이: 때가 된 손님에게, 사장님 손이 비고 하던 말이 끝난 뒤에, 한 번에 한 손님씩", () => {
  const gap = defaultRules.ownerGapMs;
  const played = (event) => event.kind === "played";
  const c = cart({ rules: { cookMs: 3000, serveMs: 1500 }, extra: later });
  c.serve("ha", 0);
  const served = c.now;
  c.sit("na", 1);
  c.feed({ type: "act", id: "na", action: "order" });
  assert.equal(c.view.owner.mode, "cooking");
  assert.deepEqual(c.play("ha", "nag", { target: "na" }), [], "손님은 보낼 수 없다");
  assert.equal(c.wait(3500).some(played), false, "아직 때가 아니다");
  c.feed({ type: "tick" }, served + 4000 - c.now);
  assert.equal(c.view.owner.mode, "serving");
  assert.equal(c.log.some(played), false, "때가 됐어도 그릇을 든 사장님은 하지 않는다");
  assert.deepEqual(
    c.wait(500).map((event) => [event.kind, event.id]),
    [["served", "na"]],
    "그릇을 내려놓으며 한 말과 겹치지도 않는다",
  );
  assert.deepEqual(c.wait(gap - 1).filter(played), []);
  const rev = c.room.rev;
  assert.deepEqual(
    c.wait(1),
    [{ kind: "played", id: "ha", t: c.now, play: "nag", by: "owner", why: "slow", hits: 2 }],
    "그 말에서 ownerGapMs 뒤에",
  );
  assert.ok(c.room.rev > rev);
  assert.equal(c.view.owner.mode, "idle", "걸리는 시간을 적지 않은 종류는 그의 걸음이 되지 않는다");
  assert.equal(c.room.choreUntil, c.now + gap, "그의 다음 말은 잠깐 뒤로 밀린다");
  // na was served 4 s before this and is due as well.
  assert.deepEqual(c.wait(gap - 1).filter(played), [], "두 손님이 함께 때가 돼도 한 번에 한 손님이고, 같은 일이 되풀이되지 않는다");
  c.feed({ type: "act", id: "ha", action: "eat" });
  assert.deepEqual(
    c.wait(1).filter(played).map((event) => event.id),
    ["na"],
    "다음 손님은 사장님이 숨을 돌린 뒤에",
  );
  c.feed({ type: "act", id: "na", action: "eat" });
  assert.deepEqual(c.wait(3999).filter(played), [], "먹으면 다시 센다");
});

test("몰래 고르기: 받은 뒤 둘이 고른 것은 둘 다 고르거나 시간이 다 될 때까지 아무에게도 보이지 않는다", () => {
  const start = () => {
    const c = cart();
    c.stand("ha");
    c.stand("na", 1, 10);
    c.stand("da", 0, 11);
    c.play("ha", "duel", { target: "na" });
    return c;
  };
  const ask = { play: "duel", from: "ha", to: "na", n: 1 };

  const c = start();
  assert.equal(c.answer("ha", 1, 0)[0].reason, "gone", "받기 전에는 고를 수 없다");
  assert.deepEqual(
    c.answer("na", 1, true, second),
    toBoth(c, "picking", ask, { until: c.now + defaultRules.pickMs }),
  );
  assert.equal(c.answer("na", 1, true)[0].reason, "gone", "이미 받은 청");
  assert.equal(c.answer("da", 1, 2)[0].reason, "gone", "셋째 손님은 고를 수 없다");
  assert.deepEqual(
    c.answer("ha", 1, 3),
    [{ kind: "refused", id: "ha", t: c.now, only: "ha", action: "answer", reason: "pick", n: 1 }],
    "셋 중에서만 고른다",
  );
  assert.deepEqual(c.answer("ha", 1, 0), [], "한 사람만 고른 동안에는 아무 일도 없다");
  assert.equal(JSON.stringify(c.view).includes("picks"), false, "고른 것은 스냅숏에 없다");
  assert.deepEqual(c.answer("na", 1, 2, second), [
    { kind: "played", id: "ha", t: c.now, play: "duel", to: "na", picks: [0, 2], won: "ha" },
  ]);
  assert.deepEqual(c.room.asks, []);

  const table = [
    ["비김", [1, 1], null],
    ["청받은 손님이 이김", [0, 1], "na"],
    ["청한 손님만 고름", [2, null], "ha"],
    ["청받은 손님만 고름", [null, 0], "na"],
  ];
  for (const [name, [mine, theirs], won] of table) {
    const d = start();
    d.answer("na", 1, true);
    if (mine !== null) d.answer("ha", 1, mine);
    if (theirs !== null) d.answer("na", 1, theirs);
    const events = mine === null || theirs === null ? d.wait(defaultRules.pickMs) : d.log.slice(-1);
    assert.deepEqual(
      events,
      [{ kind: "played", id: "ha", t: d.now, play: "duel", to: "na", picks: [mine, theirs], won }],
      name,
    );
  }

  const nobody = start();
  nobody.answer("na", 1, true);
  assert.deepEqual(nobody.wait(defaultRules.pickMs - 1), []);
  assert.deepEqual(nobody.wait(1), [], "아무도 고르지 않으면 그 종류가 정한 대로 조용히 끝난다");
  assert.deepEqual(nobody.room.asks, []);

  const leaver = start();
  leaver.answer("na", 1, true);
  leaver.answer("ha", 1, 1);
  assert.deepEqual(
    leaver.feed({ type: "leave", id: "na" }).filter((event) => event.kind === "declined"),
    [{ kind: "declined", id: "ha", t: leaver.now, only: "ha", play: "duel", to: "na", n: 1, why: "left" }],
    "고르는 중에 나가면 없던 일이 된다",
  );
});

test("종류가 정하는 것: 고를 값, 제 조건, 든 것, 장소, 날씨, 제 숫자와 덧붙는 이벤트", () => {
  const c = cart({ rules: { cookMs: 100, serveMs: 100 } });
  for (let stool = 0; stool < 6; stool += 1) c.serve("s" + stool, stool);
  c.stand("ha", 0, 6);
  assert.deepEqual(
    c.play("ha", "jeer", { target: "s1", pick: 1 }),
    [refusal(c, "ha", "jeer", "line")],
    "종류가 내놓은 이유가 그대로 거절의 이유가 된다",
  );
  c.feed({ type: "act", id: "ha", action: "wait" });
  assert.deepEqual(c.play("ha", "jeer", { target: "s1" }), [refusal(c, "ha", "jeer", "pick")]);
  assert.deepEqual(c.play("ha", "jeer", { target: "s1", pick: 2 }), [
    { kind: "played", id: "ha", t: c.now, play: "jeer", to: "s1", line: 2 },
  ]);
  assert.deepEqual(c.play("ha", "jeer", { target: "s2", pick: 0 }, second).map((event) => event.kind), ["played"]);
  assert.deepEqual(
    c.play("ha", "jeer", { target: "s3", pick: 1 }, second),
    [
      { kind: "played", id: "ha", t: c.now, play: "jeer", to: "s3", line: 1 },
      { kind: "booed", id: "ha", t: c.now },
    ],
    "1분에 세 번째에는 종류가 이벤트를 하나 더 낸다",
  );
  assert.deepEqual(
    c.play("ha", "jeer", { target: "s1", pick: 0 }, second),
    [refusal(c, "ha", "jeer", "tooSoon", { wait: 29 * second })],
    "종류가 제 쉬는 시간을 늘릴 수 있다",
  );

  const alley = cart();
  alley.stand("ha");
  assert.deepEqual(alley.play("ha", "sip"), [refusal(alley, "ha", "sip", "hold", { of: "me", need: "can" })]);
  assert.deepEqual(alley.play("ha", "can"), [refusal(alley, "ha", "can", "far")]);
  alley.move("ha", ...Object.values(places.vending[0]));
  const rev = alley.room.rev;
  assert.deepEqual(alley.play("ha", "can"), [{ kind: "played", id: "ha", t: alley.now, play: "can" }]);
  assert.ok(alley.room.rev > rev, "방을 바꾸는 종류는 스냅숏을 다시 보내게 한다");
  assert.deepEqual(alley.play("ha", "can"), [refusal(alley, "ha", "can", "full")]);
  assert.deepEqual(alley.play("ha", "sip"), [{ kind: "played", id: "ha", t: alley.now, play: "sip" }]);

  const sky = (weather, rules) => {
    const s = cart({ weather, rules: { cookMs: 100, serveMs: 100, ...rules } });
    s.serve("na", 3);
    s.stand("ha", 0, 6);
    return s.play("ha", "snowball", { target: "na" });
  };
  assert.equal(sky("rain")[0].reason, "weather");
  assert.deepEqual(
    sky("snow").map(({ kind, play, to, glare }) => ({ kind, play, to, glare })),
    [{ kind: "played", play: "snowball", to: "na", glare: true }],
    "방에 눈이 내린다",
  );
  assert.equal(sky("rain", { sky: "snow" })[0].kind, "played", "sky 규칙으로 서버의 하늘을 고정한다");
});

test("청을 받는 쪽의 한도: 청하는 손님이 나갔다 새로 들어와도, 여럿이어도, 한 손님이 받는 청은 늘지 않는다", () => {
  const { asksPerMinute, askRestMs, askMs } = defaultRules;
  const asked = (events) => events.some((event) => event.kind === "requested" && event.only === "na");

  // One address, a new guest every second: each asks once, is told no at once, and leaves.
  const c = cart();
  c.stand("na");
  const began = c.now;
  const prompts = [];
  for (let n = 0; n < 60; n += 1) {
    const id = "pest" + n;
    c.stand(id, 1, 10);
    if (asked(c.play(id, "highfive", { target: "na" }))) {
      prompts.push(c.now - began);
      c.answer("na", c.room.askCount, false);
    }
    c.feed({ type: "leave", id }, second);
  }
  assert.deepEqual(
    prompts,
    Array.from({ length: asksPerMinute }, (_, n) => n * askRestMs),
    "새 손님이 1분 내내 청해도 거절한 뒤 잠깐은 오지 않고, 1분에 받는 청은 정해진 만큼이다",
  );
  c.stand("late", 1, 10);
  assert.ok(asked(c.play("late", "highfive", { target: "na" })), "1분이 지나면 다시 청할 수 있다");

  // Eleven guests of one address at once.
  const crowd = cart();
  crowd.stand("na");
  for (let n = 0; n < 11; n += 1) crowd.stand("pest" + n, 1, 10);
  const first = Array.from({ length: 11 }, (_, n) => crowd.play("pest" + n, "highfive", { target: "na" }));
  assert.deepEqual(first.map(asked), [true, ...Array(10).fill(false)]);
  assert.deepEqual(first[1], [refusal(crowd, "pest1", "highfive", "busy", { of: "them" })]);
  crowd.answer("na", 1, false);
  assert.deepEqual(
    crowd.play("pest1", "highfive", { target: "na" }, second),
    [refusal(crowd, "pest1", "highfive", "rest", { wait: askRestMs - second })],
    "거절한 손님은 누가 청하든 잠깐 쉰다",
  );
  assert.deepEqual(crowd.room.guests.get("pest1").plays, [], "받아들여지지 않은 청은 청한 손님의 한도에 세지 않는다");
  let got = 1;
  for (let n = 1; n < 11; n += 1) {
    if (!asked(crowd.play("pest" + n, "highfive", { target: "na" }, askRestMs))) continue;
    got += 1;
    crowd.answer("na", crowd.room.askCount, false);
  }
  assert.equal(got, asksPerMinute, "열한 손님이 번갈아 청해도 한 손님이 받는 청은 정해진 만큼이다");
  assert.deepEqual(
    crowd.play("pest10", "highfive", { target: "na" }, askRestMs),
    [refusal(crowd, "pest10", "highfive", "rest", { wait: minute - second - 11 * askRestMs })],
    "기다릴 시간은 가장 오래된 청이 1분을 채울 때까지다",
  );

  // What counts is a request that came to nothing: a no, no answer, the asker walking out. A yes does not.
  const friends = cart();
  friends.stand("na");
  friends.stand("ha", 1, 10);
  for (let n = 1; n <= plays.highfive.perMinute; n += 1) {
    assert.ok(asked(friends.play("ha", "highfive", { target: "na" }, plays.highfive.cooldownMs)), n + "번째 청");
    assert.deepEqual(friends.answer("na", n, true).map((event) => event.kind), ["played"]);
  }
  assert.deepEqual(friends.room.guests.get("na").misses, [], "받은 청은 세지 않는다");
  const quiet = cart();
  quiet.stand("na");
  for (let n = 0; n < asksPerMinute; n += 1) {
    quiet.stand("pest" + n, 1, 10);
    assert.ok(asked(quiet.play("pest" + n, "highfive", { target: "na" })), "답하지 않은 청 뒤에는 쉬는 시간이 없다");
    if (n % 2) quiet.wait(askMs);
    else quiet.feed({ type: "leave", id: "pest" + n });
  }
  quiet.stand("more", 1, 10);
  assert.equal(quiet.play("more", "highfive", { target: "na" })[0].reason, "rest", "답이 없었던 청과 청한 손님이 나간 청도 센다");
  assert.equal("misses" in quiet.guest("na"), false, "센 것은 스냅숏에 실리지 않는다");
});

test("서버가 시작하는 놀이의 조건: 표에 적은 상대의 조건과 날씨를 지키고, 연결이 끊긴 손님은 건너뛴다", () => {
  /** The ladle as its slice declares it: about a guest on a stool. */
  const nag = {
    owner: true,
    target: { guest: true, who: "seated" },
    memory: { guest: { naggedAt: -Infinity }, seat: { owed: false } },
    auto: (room) =>
      [...room.guests.values()].flatMap((guest) => {
        if (guest.owed) return [{ target: guest, why: "thief" }];
        const still = room.now - Math.max(guest.restAt, guest.biteAt, guest.naggedAt);
        return guest.visit.phase === "served" && still >= 4000 ? [{ target: guest, why: "slow" }] : [];
      }),
    apply(room, owner, target, { why }) {
      Object.assign(target, { naggedAt: room.now, owed: false });
      return { why };
    },
  };
  const raps = (events) =>
    events.filter((event) => event.play === "nag").map(({ id, why }) => [id, why]);
  const table = { rules: { cookMs: 100, serveMs: 100, newsHoldMs: 0 }, extra: { ...sent, nag } };

  const c = cart(table);
  c.serve("thief", 2);
  c.room.guests.get("thief").owed = true;
  c.feed({ type: "act", id: "thief", action: "stand" });
  assert.equal(c.room.guests.get("thief").owed, false, "자리에서 일어나면 자리에 매인 것은 처음으로 돌아간다");
  c.room.guests.get("thief").owed = true;
  assert.deepEqual(raps(c.wait(10 * second)), [], "길에 서 있는 손님에게 사장님의 국자는 닿지 않는다");
  c.feed({ type: "act", id: "thief", action: "sit", stool: 2 });
  assert.deepEqual(raps(c.wait(defaultRules.ownerGapMs - 1)), [], "앉는 손님에게 한 말이 끝나기 전에는 하지 않는다");
  assert.deepEqual(raps(c.wait(1)), [["thief", "thief"]], "다시 앉으면 그때 한다");

  const away = cart(table);
  away.serve("slow", 1);
  away.feed({ type: "drop", id: "slow" });
  assert.deepEqual(raps(away.wait(40 * second)), [], "연결이 끊긴 손님은 건너뛴다");
  assert.deepEqual(raps(away.feed({ type: "back", id: "slow" })), [["slow", "slow"]], "돌아오면 그때 한다");

  /** Everything an entry may ask of the guest it is about, on a kind nobody sends. */
  const tease = {
    weather: "snow",
    prank: true,
    target: { guest: true, who: "seated", phase: ["served"] },
    memory: { guest: { teased: false } },
    auto: (room) =>
      [...room.guests.values()].filter((guest) => !guest.teased).map((target) => ({ target })),
    apply(room, nobody, target) {
      target.teased = true;
    },
  };
  const teased = (c) => [...c.room.guests.values()].filter((guest) => guest.teased).map((guest) => guest.id);
  const scene = (weather) => {
    const s = cart({ weather, rules: { cookMs: 100, serveMs: 100 }, extra: { ...sent, tease } });
    s.serve("served", 0);
    s.sit("menu", 1);
    s.stand("calm", stoolSpots[2].x, 1.9);
    s.calm("calm", true);
    s.feed({ type: "act", id: "calm", action: "sit", stool: 2 });
    s.feed({ type: "act", id: "calm", action: "order" });
    s.wait(100);
    s.wait(100);
    assert.equal(s.guest("calm").visit.phase, "served");
    s.stand("street", 0, 10);
    s.wait(second);
    return s;
  };
  assert.deepEqual(teased(scene("snow")), ["served"], "앉아서 그릇을 받은, 장난을 받는 손님에게만");
  assert.deepEqual(teased(scene("rain")), [], "눈이 올 때만");
});

test("종류가 간직하는 것: 표에 적으면 방과 손님이 처음 값으로 지니고, 스냅숏과 포장마차의 기억에 실리고, 제때 처음으로 돌아간다", () => {
  /** The snowman and the stolen topping as their slices declare them. */
  const kept = {
    snowman: {
      who: "standing",
      weather: "snow",
      target: { place: "snowman", metres: 1.1 },
      state: { room: { snowman: 0 } },
      memory: { room: { builders: 0 } },
      needs: ({ cart }) => (cart.snowman >= 3 ? "done" : null),
      apply(room) {
        room.snowman += 1;
        room.builders += 1;
        return { stage: room.snowman };
      },
    },
    melt: {
      weather: "rain",
      auto: (room) => (room.snowman > 0 ? [{}] : []),
      apply(room) {
        room.snowman = 0;
      },
    },
    pinch: {
      who: "seated",
      target: { guest: true, who: "seated", phase: ["served"], stools: 1 },
      prank: true,
      state: { bowl: { pinched: null } },
      memory: { seat: { stole: 0 }, guest: { thefts: 0 } },
      needs: ({ target }) => (target.pinched ? "empty" : null),
      apply(room, actor, target) {
        target.pinched = actor.id;
        actor.stole += 1;
        actor.thefts += 1;
      },
    },
  };
  const table = { ...plays, ...kept };
  const made = (extra) => cart({ weather: "snow", rules: { cookMs: 100, serveMs: 100 }, extra });

  const c = made(kept);
  assert.deepEqual([c.room.snowman, c.room.builders], [0, 0], "방은 처음 값으로 시작한다");
  c.stand("ha", ...Object.values(places.snowman[0]));
  assert.deepEqual(
    [c.room.guests.get("ha").pinched, c.room.guests.get("ha").stole, c.room.guests.get("ha").thefts],
    [null, 0, 0],
    "손님도 들어올 때 처음 값을 지닌다",
  );
  assert.equal("snowman" in c.view, false, "처음 값은 스냅숏에 싣지 않는다");
  assert.deepEqual(trace(c.room), { stack: 0, told: null, last: null, left: [] }, "기억에도 싣지 않는다");
  for (const stage of [1, 2, 3])
    assert.deepEqual(c.play("ha", "snowman", null, second), [
      { kind: "played", id: "ha", t: c.now, play: "snowman", stage },
    ]);
  assert.deepEqual(c.play("ha", "snowman", null, second), [refusal(c, "ha", "snowman", "done")]);
  assert.equal(c.view.snowman, 3, "처음 값이 아니면 스냅숏에 실린다");
  assert.equal("builders" in c.view, false, "방만 아는 것은 스냅숏에 싣지 않는다");
  assert.deepEqual(
    whyNot(kept.snowman, { now: c.now, sky: c.view.weather, actor: c.guest("ha"), cart: c.view }),
    { reason: "done" },
    "종류의 조건은 스냅숏만 가진 화면에서도 같은 답을 낸다",
  );
  assert.equal(whyNot(kept.snowman, { now: c.now, sky: c.view.weather, actor: c.guest("ha"), cart: made(kept).view }), null);

  // The last guest leaves while it snows: the cart keeps its snowman for whoever comes next.
  c.feed({ type: "leave", id: "ha" });
  const memory = JSON.parse(JSON.stringify(trace(c.room)));
  assert.deepEqual(memory.kept, { snowman: 3, builders: 3 });
  const again = createRoom({ code: "play", trace: memory, plays: table, weather: "snow" });
  assert.deepEqual([again.snowman, again.builders], [3, 3], "빈 포장마차가 다시 열려도 눈사람은 그대로다");
  assert.equal(snapshot(again).snowman, 3);
  const junk = createRoom({
    code: "play",
    trace: { kept: { snowman: "tall", builders: { n: 1 }, stack: 9, other: 4 } },
    plays: table,
  });
  assert.deepEqual([junk.snowman, junk.builders, junk.stack, "other" in junk], [0, 0, 0, false], "맞지 않는 기억은 버린다");
  assert.equal(createRoom({ code: "play", trace: memory }).snowman, undefined, "표에 없는 것은 되살리지 않는다");
  const rainy = c.now + minute;
  setWeather(again, "rain");
  assert.deepEqual(
    reduce(again, { type: "tick" }, rainy),
    [{ kind: "played", id: null, t: rainy, play: "melt" }],
    "비가 오면 녹는다",
  );
  assert.equal("snowman" in snapshot(again), false);
  assert.equal("kept" in trace(again) && "snowman" in trace(again).kept, false);

  // A topping is stolen once from a bowl. The next bowl is a new one, and so is the next sitting.
  const s = made(kept);
  s.serve("ha", 0);
  s.serve("na", 1);
  assert.deepEqual(s.play("ha", "pinch", { target: "na" }).map((event) => event.kind), ["played"]);
  assert.equal(s.guest("na").pinched, "ha", "손님의 것도 처음 값이 아니면 스냅숏에 실린다");
  assert.deepEqual(Object.keys(s.guest("ha")).filter((key) => ["stole", "thefts", "pinched"].includes(key)), []);
  assert.deepEqual(s.play("ha", "pinch", { target: "na" }), [refusal(s, "ha", "pinch", "empty")]);
  assert.deepEqual(
    whyNot(kept.pinch, { now: s.now, actor: s.guest("ha"), target: s.guest("na"), cart: s.view }),
    { reason: "empty" },
  );
  for (let bite = 0; bite <= fullBowl; bite += 1)
    s.feed({ type: "act", id: "na", action: "eat" }, defaultRules.biteMs);
  assert.equal(s.guest("na").visit.phase, "finished");
  assert.equal(s.guest("na").pinched, "ha", "그릇을 비워도 그 그릇의 일이다");
  s.feed({ type: "act", id: "na", action: "again" });
  s.feed({ type: "act", id: "na", action: "order" });
  s.wait(100);
  s.wait(100);
  assert.deepEqual([s.guest("na").visit.phase, "pinched" in s.guest("na")], ["served", false], "새 그릇이 놓이면 처음으로 돌아간다");
  assert.deepEqual(s.play("ha", "pinch", { target: "na" }).map((event) => event.kind), ["played"]);
  assert.deepEqual([s.room.guests.get("ha").stole, s.room.guests.get("ha").thefts], [2, 2]);
  s.feed({ type: "act", id: "na", action: "stand" });
  s.feed({ type: "act", id: "ha", action: "stand" });
  assert.equal("pinched" in s.guest("na"), false, "자리에서 일어나도 처음으로 돌아간다");
  assert.deepEqual(
    [s.room.guests.get("ha").stole, s.room.guests.get("ha").thefts],
    [0, 2],
    "자리에 매인 것은 일어나면 돌아가고, 손님에 매인 것은 포장마차에 있는 동안 남는다",
  );

  for (const [why, entry] of [
    ["아는 수명만", { state: { visit: { n: 0 } } }],
    ["처음 값은 숫자, 글, 참거짓, null", { state: { guest: { bag: [] } } }],
    ["같은 이름을 다르게 적을 수 없다", { memory: { guest: { lost: 0 } } }],
    ["방에 이미 있는 이름", { state: { room: { stack: 0 } } }],
  ])
    assert.throws(() => createRoom({ plays: { ...table, wrong: entry } }), /play table/, why);
  // The room tells a clash with its own fields itself. A guest's fields exist only once one has joined.
  const bare = createRoom({ plays: {} });
  reduce(bare, { type: "join", id: "ha", name: "ha", look }, 0);
  const clashes = (fields) =>
    fields.filter(({ name, life }) => life !== "room" && name in bare.guests.get("ha")).map(({ name }) => name);
  assert.deepEqual(clashes(createRoom().fields), [], "이번 표가 손님에게 간직하는 이름은 손님이 이미 쓰는 이름과 겹치지 않는다");
  assert.deepEqual(clashes(createRoom({ plays: { wrong: { state: { seat: { stool: 0, told: false } } } } }).fields), ["stool"]);
});

test("달리기: 걸음에 run을 실으면 스냅숏에 run이 실리고, 멈추거나 앉으면 사라진다", () => {
  const c = cart();
  c.stand("ha", 0, 20);
  const pose = (extra) => c.feed({ type: "move", id: "ha", x: 0, z: 19, yaw: Math.PI, moving: true, ...extra });
  const table = [
    ["걷는 걸음", { z: 19.8 }, undefined],
    ["달리는 걸음", { z: 19.5, run: true }, true],
    ["예전 화면의 걸음에는 run이 없다", { z: 19.3 }, undefined],
    ["다시 달림", { z: 19, run: true }, true],
    ["제자리에서 run만 켬", { z: 19, moving: false, run: true }, undefined],
    ["run이 참이 아닌 값", { z: 18.8, run: 1 }, undefined],
  ];
  for (const [name, extra, expected] of table) {
    pose(extra);
    assert.equal(c.guest("ha").run, expected, name);
    assert.equal("run" in c.guest("ha"), expected === true, name);
  }
  pose({ x: stoolSpots[1].x, z: 1.9, run: true });
  assert.equal(c.guest("ha").run, true);
  c.feed({ type: "act", id: "ha", action: "sit", stool: 1 });
  assert.equal("run" in c.guest("ha"), false, "앉은 손님은 달리지 않는다");
  c.feed({ type: "act", id: "ha", action: "stand" });
  assert.equal("run" in c.guest("ha"), false, "일어선 손님은 다음 걸음까지 서 있다");
});

test("걸음의 빠르기: 달리는 보폭은 그대로 받고, 서버는 걸을 수 있는 곳인지만 본다", () => {
  const runSpeed = clips.guest.run.speed;
  assert.equal(runSpeed, 3.4, "걷기 1.9m/s의 1.8배");
  const c = cart();
  c.stand("ha", 0, 20);
  const stride = runSpeed / 12;
  let z = 20;
  for (let step = 0; step < 12; step += 1) {
    z -= stride;
    c.feed({ type: "move", id: "ha", x: 0, z, yaw: Math.PI, moving: true, run: true, at: c.now + 83 }, 83);
    assert.ok(Math.abs(c.guest("ha").z - z) < 0.001, "12Hz로 오는 달리기 걸음은 한 걸음도 깎이지 않는다");
  }
  const table = [
    ["한 번에 골목 끝에서 끝까지", { x: 0, z: 5 }, { x: 0, z: 5 }],
    ["골목 벽 밖", { x: 9, z: 12 }, { x: world.alleyRun.maxX, z: 12 }],
    ["포장마차 몸통 속", { x: 0, z: 0.5 }, { x: 0, z: world.cartBody.maxZ }],
  ];
  for (const [name, to, expected] of table) {
    c.feed({ type: "move", id: "ha", ...to, yaw: 0, moving: false }, 83);
    const { x, z: seenZ } = c.guest("ha");
    assert.deepEqual({ x, z: seenZ }, expected, name);
  }
});

test("열두 손님: 모두가 한꺼번에 놀아도 이벤트는 하나씩이고, 상태 메시지는 달리는 손님과 조용한 손님 몫만 는다", (t) => {
  const c = cart({ at: 1763643600000 });
  const ids = Array.from({ length: 12 }, (_, n) => "k3j2h1g0f" + n.toString(36));
  for (const [n, id] of ids.entries()) {
    c.feed({ type: "join", id, name: "열두글자이름의손님" + String(n).padStart(3, "0"), look });
    c.feed({ type: "move", id, x: 0.137 * n - 0.9, z: 6.6 + 0.123 * n, yaw: 2.957, moving: true, at: c.now }, 83);
  }
  const state = () => bytes(toClient.state(c.view));
  const walking = state();
  assert.equal(c.view.guests.length, 12);

  const rev = c.room.rev;
  const clapped = ids.flatMap((id) => c.play(id, "clap"));
  assert.deepEqual(
    clapped.map((event) => [event.kind, event.id]),
    ids.map((id) => ["played", id]),
  );
  for (let n = 0; n < 12; n += 2) c.play(ids[n], "highfive", { target: ids[n + 1] });
  assert.equal(c.room.asks.length, 6, "여섯 쌍이 한꺼번에 청한다");
  const slapped = ids.flatMap((id, n) => (n % 2 ? c.answer(id, (n + 1) / 2, true) : []));
  assert.deepEqual(
    slapped.map((event) => [event.kind, event.id, event.to]),
    Array.from({ length: 6 }, (_, pair) => ["played", ids[pair * 2], ids[pair * 2 + 1]]),
  );
  assert.equal(c.room.rev, rev);
  assert.equal(state(), walking, "노는 것만으로는 상태 메시지가 달라지지 않는다");

  for (const [n, id] of ids.entries())
    c.feed({ type: "move", id, x: 0.137 * n - 0.9, z: 6.6 + 0.123 * n, yaw: 2.957, moving: true, run: true, at: c.now }, 83);
  const running = state();
  for (const id of ids) c.calm(id, true);
  const calm = state();
  t.diagnostic(`state bytes, twelve guests: walking ${walking}, all running ${running}, all running and calm ${calm}`);
  assert.equal(running - walking, 12 * 11, '달리는 손님 한 명에 ,"run":true 11바이트');
  assert.equal(calm - running, 12 * 12, '조용한 손님 한 명에 ,"calm":true 12바이트');
  assert.ok(calm < 3400, String(calm));

  const ask = { only: ids[1], play: "highfive", to: ids[1], n: 4294967295, until: c.now };
  const sizes = {
    "play (emote)": toServer.play("rub_hands"),
    "play (at a guest, with a pick)": toServer.play("highfive", { target: ids[1], pick: 63 }),
    answer: toServer.answer(4294967295, false),
    pick: toServer.answer(4294967295, 63),
    calm: toServer.calm(false),
    "move (running)": toServer.move({ x: -1.234567, z: 12.345678, yaw: -3.141592, moving: true, running: true, t: 123456789 }),
    "event played (emote)": toClient.event({ kind: "played", id: ids[0], t: c.now, play: "rub_hands" }),
    "event played (two guests)": toClient.event({ kind: "played", id: ids[0], t: c.now, play: "highfive", to: ids[1] }),
    "event requested": toClient.event({ kind: "requested", id: ids[0], t: c.now, ...ask }),
    "event declined": toClient.event({ kind: "declined", id: ids[0], t: c.now, ...ask, until: undefined, why: "expired" }),
    "event refused": toClient.event(refusal(c, ids[0], "highfive", "pose", { of: "them", need: "standing" })),
  };
  const sized = Object.entries(sizes).map(([name, message]) => [name, bytes(message)]);
  t.diagnostic("message bytes: " + sized.map(([name, size]) => `${name} ${size}`).join(", "));
  for (const [name, size] of sized) assert.ok(size <= 180, `${name}: ${size}`);
  assert.equal(bytes(toServer.play("clap")), 29);
});
