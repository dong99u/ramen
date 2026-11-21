import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { WebSocket } from "ws";
import { attachRoom } from "../room.js";
import contract from "../shared/contract.json" with { type: "json" };
import { places } from "../shared/play.js";
import { createRoom, reduce, snapshot, stoolSpots } from "../shared/room-core.js";
import { cast, createRegulars, pace, wanted } from "../regulars.js";

const look = { body: "a", scarf: "#c0563f" };
const second = 1000;
const minute = 60 * second;
const quiet = { newsMs: 600 * minute, mealNewsMs: 600 * minute };

/**
 * A cart with regulars on a fake clock. `dice` is what every roll of the
 * regulars comes up as until a test sets it to something else.
 */
function cart({ dice = 0.5, policy, rules, times } = {}) {
  const room = createRoom({ code: "test", rules: { ...quiet, ...rules } });
  const log = [];
  let now = minute;
  let serial = 0;
  let kit = null;
  const crew = createRegulars({
    random: () => kit.dice,
    newId: () => "regular" + String((serial += 1)).padStart(3, "0"),
    policy,
    pace: times ? { ...pace, ...times } : pace,
  });
  const feed = (input) => {
    const events = reduce(room, input, now);
    log.push(...events);
    crew.hear(room, events, now);
    return events;
  };
  /** The server's clock runs `ms` on, one tick of the room every 100 ms. */
  const run = (ms, until = () => false) => {
    for (let t = 0; t < ms; t += 100) {
      now += 100;
      crew.tick(room, feed, now);
      feed({ type: "tick" });
      if (until()) return true;
    }
    return false;
  };
  const human = (id, extra) => feed({ type: "join", id, name: id, look, ...extra });
  const sit = (id, stool) => {
    feed({ type: "move", id, x: stoolSpots[stool].x, z: stoolSpots[stool].z + 0.7, yaw: Math.PI, moving: false });
    return feed({ type: "act", id, action: "sit", stool });
  };
  const regulars = () => [...room.guests.values()].filter((guest) => guest.regular);
  const isRegular = (id) => id.startsWith("regular");
  kit = {
    room,
    log,
    dice,
    crew,
    feed,
    run,
    human,
    sit,
    regulars,
    isRegular,
    get now() {
      return now;
    },
  };
  return kit;
}

test("단골 수는 사람 수로 정한다: 아무도 없으면 0, 혼자면 둘, 둘셋이면 하나, 넷부터는 없다", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 12].map(wanted), [0, 2, 1, 1, 0, 0, 0]);
});

test("단골은 정해진 이름과 계약에 있는 모습으로 온다", () => {
  const { body, scarf } = contract.guestLooks;
  assert.ok(cast.length >= 3);
  assert.equal(new Set(cast.map((who) => who.name)).size, cast.length);
  for (const who of cast) {
    assert.ok(body.includes(who.look.body) && scarf.includes(who.look.scarf), who.name);
    assert.ok([...who.name].length <= 12 && who.line.length > 0, who.name);
  }
});

test("혼자 온 손님에게는 단골 둘이 차례로 와서 앉아 먹고 가고, 스냅숏은 그들을 단골로 보인다", () => {
  const kit = cart();
  kit.human("me");
  kit.sit("me", 2);
  assert.equal(kit.regulars().length, 0, "들어오자마자 오지는 않는다");
  kit.run(minute, () => kit.regulars().length === 2);
  const joins = kit.log.filter((event) => event.kind === "joined" && kit.isRegular(event.id));
  assert.equal(joins.length, 2);
  assert.ok(joins[1].t - joins[0].t >= pace.nextArrive[0], "둘은 한꺼번에 오지 않는다");
  const shown = snapshot(kit.room).guests;
  assert.equal(shown.find((guest) => guest.id === "me").regular, undefined);
  for (const guest of shown.filter((one) => kit.isRegular(one.id))) {
    assert.equal(guest.regular, true);
    assert.ok(cast.some((who) => who.name === guest.name));
  }
  assert.ok(kit.run(2 * minute, () => kit.log.some((event) => event.kind === "finished" && kit.isRegular(event.id))));
  for (const kind of ["sat", "ordered", "served", "bite"])
    assert.ok(kit.log.some((event) => event.kind === kind && kit.isRegular(event.id)), kind);
  const first = kit.log.find((event) => event.kind === "sat" && kit.isRegular(event.id));
  assert.equal(Math.abs(first.stool - 2), 1, "앉은 사람 옆자리부터 앉는다");
  assert.ok(kit.run(minute, () => kit.log.some((event) => event.kind === "left" && kit.isRegular(event.id))), "다 먹고 조금 있다 떠난다");
  const left = kit.log.find((event) => event.kind === "left" && kit.isRegular(event.id));
  const stood = kit.log.find((event) => event.kind === "stood" && event.id === left.id);
  assert.ok(left.t - stood.t > 2 * second, "일어서서 골목을 걸어 나간 뒤에 사라진다");
});

test("아무도 없는 포장마차에는 단골이 오지 않고, 마지막 사람이 나가면 단골도 함께 간다", () => {
  const empty = cart();
  empty.run(3 * minute);
  assert.equal(empty.room.guests.size, 0);
  assert.equal(empty.crew.count(empty.room), 0);

  const kit = cart();
  kit.human("me");
  kit.run(minute, () => kit.regulars().length === 2);
  kit.feed({ type: "leave", id: "me" });
  kit.run(200);
  assert.equal(kit.room.guests.size, 0);
  kit.run(2 * minute);
  assert.equal(kit.room.guests.size, 0, "사람 없이 다시 오지 않는다");
});

test("줄에 선 사람이 생기면 가장 오래 앉은 단골이 바로 일어서고 그 자리가 줄 맨 앞에 간다", () => {
  const kit = cart({ policy: () => 4, times: { linger: [10 * minute, 10 * minute] } });
  kit.human("a");
  kit.sit("a", 0);
  kit.run(4 * minute, () => kit.regulars().filter((guest) => guest.stool !== null).length === 4);
  const seated = kit.regulars().filter((guest) => guest.stool !== null);
  assert.equal(seated.length, 4, "마지막 한 자리는 비워 둔다");
  const free = kit.room.stools.indexOf(null);
  kit.human("b");
  kit.sit("b", free);
  assert.equal(kit.room.guests.get("b").stool, free);
  kit.human("c");
  kit.sit("c", 3);
  kit.feed({ type: "act", id: "c", action: "wait" });
  assert.deepEqual(kit.room.waiting, ["c"]);
  const longest = kit.log.find((event) => event.kind === "sat" && kit.isRegular(event.id)).id;
  const from = kit.log.length;
  kit.run(100);
  const after = kit.log.slice(from);
  const stood = after.filter((event) => event.kind === "stood");
  assert.deepEqual(stood.map((event) => event.id), [longest], "한 명만, 가장 오래 앉은 단골이");
  assert.ok(after.some((event) => event.kind === "called" && event.id === "c"));
  kit.run(10 * second);
  assert.equal(kit.log.filter((event) => event.kind === "stood" && kit.isRegular(event.id)).length, 1);
});

test("줄이 서 있는 동안 단골은 오지도 앉지도 않고, 걸어오던 단골은 돌아간다", () => {
  const kit = cart({ policy: () => 2 });
  kit.human("a");
  kit.sit("a", 0);
  kit.run(minute, () => kit.log.some((event) => event.kind === "joined" && kit.isRegular(event.id)));
  const walking = kit.regulars()[0];
  assert.equal(walking.stool, null, "아직 걸어오는 중");
  for (const [n, id] of ["b", "c", "d", "e", "f"].entries()) {
    kit.human(id);
    kit.sit(id, n + 1);
  }
  kit.human("g");
  kit.feed({ type: "act", id: "g", action: "wait" });
  assert.deepEqual(kit.room.waiting, ["g"]);
  const from = kit.log.length;
  kit.run(2 * minute);
  const after = kit.log.slice(from);
  assert.ok(!after.some((event) => event.kind === "sat" && kit.isRegular(event.id)), "단골은 앉지 않는다");
  assert.ok(!after.some((event) => event.kind === "joined" && kit.isRegular(event.id)), "새 단골도 오지 않는다");
  assert.ok(after.some((event) => event.kind === "left" && event.id === walking.id), "걸어오던 단골은 돌아간다");
});

test("단골은 사람이 들어올 한 자리를 늘 남기고, 그래도 가득 차면 하나가 바로 자리를 비운다", () => {
  const kit = cart({ rules: { capacity: 3 } });
  kit.human("me");
  kit.run(2 * minute);
  assert.equal(kit.regulars().length, 1, "정원 셋에 사람 하나면 단골은 하나만");
  kit.human("you");
  assert.equal(kit.room.guests.size, 3);
  assert.equal(kit.crew.makeRoom(kit.room, kit.feed), true);
  assert.equal(kit.regulars().length, 0);
  kit.human("they");
  assert.ok(kit.room.guests.has("they"));
});

/** A cart where a regular sits served beside "me" on stool 2, with no plays of its own planned. */
function besideServed(dice) {
  const kit = cart({ dice: 0.99 });
  kit.human("me");
  kit.sit("me", 2);
  const ready = kit.run(2 * minute, () =>
    kit.regulars().some((guest) => guest.visit.phase === "served" && Math.abs(guest.stool - 2) === 1),
  );
  assert.ok(ready, "옆자리 단골이 라멘을 받는다");
  kit.dice = dice;
  const victim = kit.regulars().find((guest) => guest.visit.phase === "served");
  return { kit, victim };
}

test("단골의 토핑을 뺏으면 대개 사장님한테 이른다", () => {
  const { kit, victim } = besideServed(0);
  const stole = kit.feed({ type: "play", id: "me", kind: "steal", target: victim.id });
  assert.ok(stole.some((event) => event.kind === "played" && event.play === "steal"));
  const told = kit.run(4 * second, () =>
    kit.log.some((event) => event.kind === "played" && event.play === "tell" && event.id === victim.id),
  );
  assert.ok(told, "단골이 이른다");
  assert.equal(kit.log.findLast((event) => event.play === "tell").to, "me");
  assert.ok(kit.run(20 * second, () => kit.log.some((event) => event.play === "rap" && event.id === "me" && event.why === "thief")), "사장님의 국자가 도둑에게 간다");
});

test("주사위가 봐주라고 하면 단골은 웃고 이르지 않는다", () => {
  const { kit, victim } = besideServed(0.99);
  kit.feed({ type: "play", id: "me", kind: "steal", target: victim.id });
  kit.run(8 * second);
  assert.ok(!kit.log.some((event) => event.play === "tell"));
  assert.ok(kit.log.some((event) => event.play === "laugh" && event.id === victim.id));
});

test("단골은 청한 하이파이브를 1~2초 뒤에 받는다", () => {
  const kit = cart({ dice: 0.99 });
  kit.human("me");
  kit.sit("me", 2);
  kit.run(2 * minute, () => kit.regulars().some((guest) => guest.stool !== null && Math.abs(guest.stool - 2) === 1));
  const buddy = kit.regulars().find((guest) => guest.stool !== null && Math.abs(guest.stool - 2) === 1);
  kit.dice = 0;
  const asked = kit.feed({ type: "play", id: "me", kind: "highfive", target: buddy.id });
  assert.ok(asked.some((event) => event.kind === "requested"));
  const at = kit.now;
  kit.run(3 * second, () => kit.log.some((event) => event.kind === "played" && event.play === "highfive"));
  const done = kit.log.find((event) => event.kind === "played" && event.play === "highfive");
  assert.ok(done && done.t - at >= second && done.t - at <= 2 * second + 200);
});

test("캔을 든 단골은 건배를 받는다", () => {
  const kit = cart({ dice: 0 });
  kit.human("me", { calm: true });
  const [vending] = places.vending;
  kit.feed({ type: "move", id: "me", x: vending.x, z: vending.z, yaw: 0, moving: false });
  kit.feed({ type: "play", id: "me", kind: "can" });
  assert.equal(kit.room.guests.get("me").hold, "can");
  kit.sit("me", 2);
  const ready = kit.run(2 * minute, () =>
    kit.regulars().some((guest) => guest.hold === "can" && guest.stool !== null && Math.abs(guest.stool - 2) === 1),
  );
  assert.ok(ready, "단골이 자판기에 들렀다가 옆자리에 앉는다");
  const buddy = kit.regulars().find((guest) => guest.hold === "can" && guest.stool !== null);
  const from = kit.log.length;
  kit.feed({ type: "play", id: "me", kind: "cheers", target: buddy.id });
  kit.run(3 * second);
  assert.ok(kit.log.slice(from).some((event) => event.kind === "played" && event.play === "cheers"));
});

/** A whole visit of a lone guest with a bowl in front of them, every roll of the regulars at its likeliest but the can, whose hand would refuse a high-five. */
function eagerVisit(calm) {
  const kit = cart({ dice: 0, times: { can: 0 } });
  kit.human("me", calm ? { calm: true } : undefined);
  kit.sit("me", 2);
  kit.feed({ type: "act", id: "me", action: "order" });
  kit.run(3 * minute);
  return kit;
}

test("장난 받지 않기를 켠 손님에게 단골은 아무것도 먼저 걸지 않는다", () => {
  const started = (kit) =>
    kit.log.filter(
      (event) =>
        kit.isRegular(event.id) &&
        (event.to === "me" || (event.kind === "said" && event.phrase === null) || event.kind === "refused"),
    );
  const calm = eagerVisit(true);
  assert.deepEqual(started(calm), []);
  const open = eagerVisit(false);
  const kinds = new Set(started(open).map((event) => event.play ?? event.kind));
  assert.ok(kinds.has("said"), "인사를 건넨다");
  assert.ok(kinds.has("highfive"), "하이파이브를 청한다");
  assert.ok(kinds.has("steal"), "토핑을 하나 뺏어 먹는다");
  const greeting = started(open).find((event) => event.kind === "said");
  assert.ok(cast.some((who) => greeting.text.includes(who.line)), "인사에 자기 소개 한 줄이 들어 있다");
  const steals = open.log.filter((event) => event.kind === "played" && event.play === "steal" && open.isRegular(event.id));
  const visits = open.log.filter((event) => event.kind === "sat" && open.isRegular(event.id));
  assert.ok(steals.length <= visits.length, "한 방문에 한 번까지");
});

test("서버: 혼자 들어온 사람의 포장마차에 단골이 오고, 그 사람이 나가면 단골도 가고 포장마차가 닫힌다", async (t) => {
  let clock = Date.UTC(2026, 10, 21, 13);
  const server = createServer();
  const rooms = attachRoom(server, { regulars: true, now: () => clock, rules: quiet });
  t.after(() => {
    rooms.shutdown();
    server.close();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const ws = new WebSocket(`ws://127.0.0.1:${server.address().port}/room?room=alone`);
  let state = null;
  ws.on("message", (raw) => {
    const message = JSON.parse(raw);
    if (message.type === "welcome" || message.type === "state") state = message.state;
  });
  await once(ws, "open");
  ws.send(JSON.stringify({ type: "hello", name: "나", token: "regulars-test-token-0001" }));
  const regularsSeen = () => state?.guests.filter((guest) => guest.regular) ?? [];
  for (let step = 0; step < 200 && regularsSeen().length === 0; step += 1) {
    clock += 500;
    await sleep(25);
  }
  const [regular] = regularsSeen();
  assert.ok(regular, "단골이 스냅숏에 단골로 보인다");
  assert.ok(cast.some((who) => who.name === regular.name));
  assert.match(regular.id, /^[a-z0-9]{8,16}$/, "손님을 고르는 메시지가 겨냥할 수 있는 id");
  assert.deepEqual(rooms.stats(), { rooms: 1, guests: 1, regulars: 1, sockets: 1 });
  ws.send(JSON.stringify({ type: "bye" }));
  await once(ws, "close");
  const { sockets, ...left } = rooms.stats();
  assert.deepEqual(left, { rooms: 0, guests: 0, regulars: 0 });
});

test("서버: 확인용 방(test-, ph, tv-)에는 혼자 들어와도 단골이 오지 않는다", async (t) => {
  let clock = Date.UTC(2026, 10, 21, 13);
  const server = createServer();
  const rooms = attachRoom(server, { regulars: true, now: () => clock, rules: quiet });
  t.after(() => {
    rooms.shutdown();
    server.close();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const ws = new WebSocket(`ws://127.0.0.1:${server.address().port}/room?room=test-alone`);
  let state = null;
  ws.on("message", (raw) => {
    const message = JSON.parse(raw);
    if (message.type === "welcome" || message.type === "state") state = message.state;
  });
  await once(ws, "open");
  ws.send(JSON.stringify({ type: "hello", name: "나", token: "regulars-test-token-0002" }));
  for (let step = 0; step < 200; step += 1) {
    clock += 500;
    await sleep(5);
  }
  assert.equal(state?.guests.length, 1, "확인하러 온 손님 혼자");
  assert.deepEqual(rooms.stats(), { rooms: 1, guests: 1, regulars: 0, sockets: 1 });
  ws.close();
});
