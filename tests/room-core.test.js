import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dishes, dishIds, fullBowl } from "../shared/dishes.js";
import {
  createRoom,
  defaultRules,
  phrases,
  reduce,
  snapshot,
  stoolSpots,
} from "../shared/room-core.js";

const { world } = JSON.parse(
  readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"),
);
const look = { body: "a", scarf: "#c0563f" };
const second = 1000;

function cart(rules) {
  const room = createRoom({ code: "test", rules });
  const log = [];
  let now = 60 * second;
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
    join: (id, extra) => feed({ type: "join", id, name: id, look, ...extra }),
    move: (id, x, z, wait = 100) =>
      feed({ type: "move", id, x, z, yaw: Math.PI, moving: true }, wait),
    act: (id, action, extra, wait = 0) =>
      feed({ type: "act", id, action, ...extra }, wait),
    walk(id, x, z) {
      const from = kit.guest(id);
      const steps = Math.ceil(Math.hypot(x - from.x, z - from.z) / 0.5);
      const events = [];
      for (let step = 1; step <= steps; step += 1) {
        const k = step / steps;
        events.push(
          ...kit.move(id, from.x + (x - from.x) * k, from.z + (z - from.z) * k),
        );
      }
      return events;
    },
    arrive(id, stool) {
      kit.join(id);
      kit.walk(id, stoolSpots[stool].x, 1.9);
      const events = kit.act(id, "sit", { stool });
      kit.wait(defaultRules.greetMs);
      return events;
    },
    serve(id, dish = "shoyu", stool = 0) {
      kit.arrive(id, stool);
      kit.act(id, "choose", { dish });
      kit.act(id, "order");
      kit.wait(defaultRules.cookMs);
      kit.wait(defaultRules.serveMs);
      assert.equal(kit.guest(id).visit.phase, "served");
    },
  };
  return kit;
}

const kinds = (events, id) =>
  events.filter((event) => !id || event.id === id).map((event) => event.kind);

for (const [index, dish] of dishes.entries()) {
  test(dish.name + ": 골목에서 걸어와 인사받고, 앉아 주문하고, 다섯 입 먹고 일어선다", () => {
    const c = cart();
    const stool = index;
    const [joined] = c.join("ha");
  assert.deepEqual(joined, {
    kind: "joined",
    id: "ha",
    t: c.now,
    name: "ha",
    look,
    carried: false,
  });
    const spawn = c.guest("ha");
    assert.ok(spawn.z >= world.spawnZ[0] && spawn.z <= world.spawnZ[1]);
    assert.equal(spawn.visit.phase, "street");

    const walked = c.walk("ha", stoolSpots[stool].x, 1.9);
    assert.deepEqual(kinds(walked), ["greeted"]);
    assert.deepEqual(c.view.owner.mode, "greeting");

    assert.deepEqual(c.act("ha", "sit", { stool }, 3000), [
      { kind: "sat", id: "ha", t: c.now, stool },
    ]);
    const seated = c.guest("ha");
    assert.equal(seated.stool, stool);
    assert.equal(seated.x, stoolSpots[stool].x);
    assert.equal(seated.z, world.stoolZ);
    assert.equal(seated.visit.phase, "menu");
    assert.equal(c.view.stools[stool], "ha");
    assert.equal(c.view.owner.mode, "idle");

    c.act("ha", "choose", { dish: dish.id });
    assert.equal(c.guest("ha").visit.dish, dish.id);

    const orderedAt = c.now;
    assert.deepEqual(c.act("ha", "order"), [
      { kind: "ordered", id: "ha", t: orderedAt, dish: dish.id, stool, ahead: 0 },
      { kind: "cooking", id: "ha", t: orderedAt, dish: dish.id, stool },
    ]);
    assert.deepEqual(c.view.owner, {
      mode: "cooking",
      guestId: "ha",
      dish: dish.id,
      until: orderedAt + 7000,
    });

    assert.deepEqual(c.wait(6999), []);
    assert.deepEqual(c.wait(1), [
      { kind: "serving", id: "ha", t: orderedAt + 7000, dish: dish.id, stool },
    ]);
    assert.equal(c.view.owner.mode, "serving");
    assert.equal(c.guest("ha").visit.phase, "cooking");
    assert.deepEqual(c.wait(1999), []);
    assert.deepEqual(c.wait(1), [
      { kind: "served", id: "ha", t: orderedAt + 9000, dish: dish.id, stool },
    ]);
    assert.equal(c.view.owner.mode, "idle");
    assert.deepEqual(c.guest("ha").visit, {
      phase: "served",
      dish: dish.id,
      remaining: fullBowl,
    });

    for (let left = fullBowl - 1; left >= 0; left -= 1) {
      const bite = c.act("ha", "eat", {}, 2400);
      assert.deepEqual(bite[0], {
        kind: "bite",
        id: "ha",
        t: c.now,
        dish: dish.id,
        stool,
        remaining: left,
        sip: left === 0,
      });
      assert.deepEqual(kinds(bite), left === 0 ? ["bite", "finished"] : ["bite"]);
    }
    assert.equal(c.guest("ha").visit.phase, "finished");
    assert.equal(kinds(c.act("ha", "eat", {}, 5000))[0], "refused");

    assert.deepEqual(kinds(c.act("ha", "stand")), ["stood"]);
    const out = c.guest("ha");
    assert.equal(out.stool, null);
    assert.equal(out.visit.phase, "street");
    assert.ok(out.z > world.stoolZ);
    assert.deepEqual(c.view.stools, Array(6).fill(null));

    c.move("ha", out.x, out.z + 1);
    assert.equal(c.guest("ha").z, out.z + 1, "일어선 뒤에는 다시 걸을 수 있다");
  });
}

test("한 그릇 더: 다 먹은 손님은 같은 자리에서 다시 고르고 주문한다", () => {
  const c = cart();
  c.serve("ha", "miso", 3);
  for (let bite = 0; bite < fullBowl; bite += 1) c.act("ha", "eat", {}, 2400);
  c.act("ha", "again");
  assert.deepEqual(c.guest("ha").visit, {
    phase: "menu",
    dish: "miso",
    remaining: fullBowl,
  });
  assert.equal(c.guest("ha").stool, 3);
  c.act("ha", "choose", { dish: "kimchi" });
  assert.deepEqual(kinds(c.act("ha", "order")), ["ordered", "cooking"]);
  c.wait(9000);
  assert.deepEqual(c.guest("ha").visit, {
    phase: "served",
    dish: "kimchi",
    remaining: fullBowl,
  });
});

test("두 손님이 같은 의자를 노리면 늦은 손님은 가장 가까운 빈 의자에 앉는다", () => {
  const c = cart();
  c.join("early");
  c.join("late");
  c.walk("early", stoolSpots[2].x, 1.9);
  c.walk("late", stoolSpots[2].x + 0.3, 1.9);
  assert.deepEqual(kinds(c.act("early", "sit", { stool: 2 })), ["sat"]);
  const [sat] = c.act("late", "sit", { stool: 2 });
  assert.equal(sat.kind, "sat");
  assert.equal(sat.stool, 3, "손님이 서 있던 쪽 옆자리");
  assert.deepEqual(c.view.stools, [null, null, "early", "late", null, null]);
  assert.equal(c.guest("late").x, stoolSpots[3].x);
});

test("의자를 고르지 않으면 서 있는 곳에서 가장 가까운 빈 의자에 앉는다", () => {
  const c = cart();
  c.join("ha");
  c.walk("ha", 1.6, 2);
  assert.equal(c.act("ha", "sit")[0].stool, 5);
});

test("여섯 의자가 모두 차면 앉기는 거절되고 그 손님만 이유를 듣는다", () => {
  const c = cart({ capacity: 7 });
  for (let stool = 0; stool < 6; stool += 1) c.arrive("g" + stool, stool);
  assert.ok(c.view.stools.every((holder) => holder !== null));
  c.join("seventh");
  c.walk("seventh", 0, 2);
  assert.deepEqual(c.act("seventh", "sit", { stool: 0 }), [
    {
      kind: "refused",
      id: "seventh",
      t: c.now,
      only: "seventh",
      action: "sit",
      reason: "full",
    },
  ]);
  assert.equal(c.guest("seventh").visit.phase, "street");
  c.act("g4", "stand");
  assert.equal(c.act("seventh", "sit", { stool: 0 })[0].stool, 4);
});

test("포장마차에서 멀리 떨어져서는 앉을 수 없다", () => {
  const c = cart();
  c.join("ha");
  const [refused] = c.act("ha", "sit", { stool: 0 });
  assert.equal(refused.kind, "refused");
  assert.equal(refused.reason, "far");
  assert.deepEqual(c.view.stools, Array(6).fill(null));
});

test("일곱 번째 손님과 같은 아이디의 손님은 방에 들어오지 못한다", () => {
  const c = cart();
  for (let n = 0; n < 6; n += 1) c.join("g" + n);
  const spots = c.view.guests.map((guest) => guest.x + "," + guest.z);
  assert.equal(new Set(spots).size, 6, "서로 다른 자리에서 출발한다");
  assert.equal(c.join("g7")[0].reason, "full");
  assert.equal(c.join("g0")[0].reason, "duplicate");
  assert.equal(c.view.guests.length, 6);
});

test("주인은 주문을 받은 순서대로 한 번에 한 그릇씩 만든다", () => {
  const c = cart();
  c.arrive("a", 0);
  c.arrive("b", 1);
  c.arrive("c", 2);
  c.act("a", "choose", { dish: "tantan" });
  c.act("c", "choose", { dish: "miso" });
  c.wait(5000);
  const start = c.now;
  assert.equal(c.act("c", "order")[0].ahead, 0);
  assert.equal(c.act("a", "order", {}, 1000)[0].ahead, 1);
  assert.equal(c.act("b", "order", {}, 1000)[0].ahead, 2);
  assert.deepEqual(c.view.queue, ["a", "b"]);
  assert.equal(c.view.owner.guestId, "c");

  c.log.length = 0;
  c.wait(8999 - 2000);
  assert.deepEqual(kinds(c.log), ["serving"]);
  assert.equal(c.guest("a").visit.phase, "cooking");
  c.wait(1);
  assert.deepEqual(
    c.log.map((event) => [event.kind, event.id, event.t - start]),
    [
      ["serving", "c", 7000],
      ["served", "c", 9000],
      ["cooking", "a", 9000],
    ],
  );
  assert.deepEqual(c.view.queue, ["b"]);
  assert.deepEqual(c.view.owner, {
    mode: "cooking",
    guestId: "a",
    dish: "tantan",
    until: start + 16000,
  });

  c.log.length = 0;
  c.wait(60000);
  assert.deepEqual(
    c.log.map((event) => [event.kind, event.id, event.t - start]),
    [
      ["serving", "a", 16000],
      ["served", "a", 18000],
      ["cooking", "b", 18000],
      ["serving", "b", 25000],
      ["served", "b", 27000],
    ],
    "틱이 늦게 와도 그릇마다 9초씩 차례가 지켜진다",
  );
  assert.equal(c.view.owner.mode, "idle");
  assert.deepEqual(c.view.queue, []);
  for (const id of ["a", "b", "c"])
    assert.equal(c.guest(id).visit.phase, "served");
});

test("한 입은 2.4초에 한 번만, 마지막 한 입은 국물 마시기다", () => {
  const c = cart();
  c.serve("ha");
  assert.deepEqual(kinds(c.act("ha", "eat")), ["bite"]);
  const [early] = c.act("ha", "eat", {}, 1000);
  assert.deepEqual(early, {
    kind: "refused",
    id: "ha",
    t: c.now,
    only: "ha",
    action: "eat",
    reason: "tooSoon",
    wait: 1400,
  });
  assert.equal(c.guest("ha").visit.remaining, 4);
  assert.equal(c.act("ha", "eat", {}, 1399)[0].kind, "refused");
  assert.equal(c.act("ha", "eat", {}, 1)[0].remaining, 3);

  const bites = [];
  for (let n = 0; n < 3; n += 1) bites.push(...c.act("ha", "eat", {}, 2400));
  assert.deepEqual(
    bites.filter((event) => event.kind === "bite").map((event) => event.sip),
    [false, false, true],
  );
  assert.equal(bites.at(-1).kind, "finished");
});

const standingCases = {
  menu(c) {
    c.arrive("ha", 2);
  },
  queued(c) {
    c.arrive("first", 0);
    c.arrive("ha", 2);
    c.act("first", "order");
    c.act("ha", "order");
    assert.deepEqual(c.view.queue, ["ha"]);
  },
  cooking(c) {
    c.arrive("ha", 2);
    c.arrive("next", 4);
    c.act("ha", "order");
    c.act("next", "order");
    c.wait(3000);
    assert.equal(c.view.owner.mode, "cooking");
    assert.equal(c.view.owner.guestId, "ha");
  },
  serving(c) {
    c.arrive("ha", 2);
    c.arrive("next", 4);
    c.act("ha", "order");
    c.act("next", "order");
    c.wait(7500);
    assert.equal(c.view.owner.mode, "serving");
    assert.equal(c.view.owner.guestId, "ha");
  },
  served(c) {
    c.serve("ha", "tonkotsu", 2);
    c.act("ha", "eat");
  },
  finished(c) {
    c.serve("ha", "tonkotsu", 2);
    for (let n = 0; n < fullBowl; n += 1) c.act("ha", "eat", {}, 2400);
    assert.equal(c.guest("ha").visit.phase, "finished");
  },
};

const departures = {
  "일어서면": (c) => c.act("ha", "stand"),
  "방을 나가면": (c) => c.feed({ type: "leave", id: "ha" }),
};

for (const [phase, prepare] of Object.entries(standingCases)) {
  for (const [how, depart] of Object.entries(departures)) {
    test(`${phase} 단계에서 ${how} 의자와 주문이 깨끗이 비워진다`, () => {
      const c = cart();
      prepare(c);
      const events = depart(c);
      const gone = how === "방을 나가면";
      assert.equal(events[0].kind, gone ? "left" : "stood");
      assert.equal(events[0].stool, 2);

      const view = c.view;
      assert.equal(view.stools[2], null);
      assert.ok(!view.queue.includes("ha"));
      assert.notEqual(view.owner.guestId, "ha");
      if (gone) assert.equal(c.guest("ha"), undefined);
      else {
        assert.deepEqual(c.guest("ha").visit.phase, "street");
        assert.equal(c.guest("ha").stool, null);
      }

      c.log.length = 0;
      c.wait(60000);
      assert.ok(
        c.log.every((event) => event.id !== "ha"),
        "떠난 손님의 그릇은 나오지 않는다",
      );
      for (const other of view.guests.filter((guest) => guest.id !== "ha"))
        assert.equal(c.guest(other.id).visit.phase, "served", other.id);
      assert.equal(c.view.owner.mode, "idle");

      c.join("newcomer");
      c.walk("newcomer", stoolSpots[2].x, 1.9);
      assert.equal(c.act("newcomer", "sit", { stool: 2 })[0].stool, 2);
    });
  }
}

test("조리 중이던 손님이 일어서면 주인은 곧바로 다음 주문을 시작한다", () => {
  const c = cart();
  standingCases.cooking(c);
  const events = c.act("ha", "stand");
  assert.deepEqual(
    events.map((event) => [event.kind, event.id, event.t]),
    [
      ["stood", "ha", c.now],
      ["cooking", "next", c.now],
    ],
  );
  assert.equal(c.view.owner.until, c.now + 7000);
});

test("주인은 손님이 다가올 때 한 번만 인사한다", () => {
  const c = cart();
  c.join("ha");
  c.walk("ha", 0, world.greetRadius + 0.4);
  assert.deepEqual(kinds(c.log, "ha"), ["joined"]);

  const [greeted] = c.move("ha", 0, world.greetRadius - 0.1);
  assert.deepEqual(greeted, { kind: "greeted", id: "ha", t: c.now });
  assert.deepEqual(c.view.owner, {
    mode: "greeting",
    guestId: "ha",
    dish: null,
    until: c.now + defaultRules.greetMs,
  });

  c.log.length = 0;
  c.move("ha", 0, world.greetRadius + 0.3);
  c.move("ha", 0, world.greetRadius - 0.3);
  c.walk("ha", 1, 2);
  c.act("ha", "sit");
  c.wait(defaultRules.greetMs);
  assert.equal(c.view.owner.mode, "idle");
  c.act("ha", "stand");
  c.walk("ha", 0, 3);
  assert.deepEqual(kinds(c.log), ["sat", "stood"], "안에서 서성여도 다시 인사하지 않는다");

  c.walk("ha", 0, world.greetRadius + 3);
  c.log.length = 0;
  c.walk("ha", 0, 3);
  assert.deepEqual(kinds(c.log), [], "금방 돌아오면 다시 인사하지 않는다");

  c.walk("ha", 0, world.greetRadius + 3);
  c.wait(defaultRules.greetAgainMs);
  c.walk("ha", 0, 3);
  assert.deepEqual(kinds(c.log), ["greeted"], "한참 나갔다 돌아오면 다시 인사한다");
});

test("골목에서 서성이는 손님이 있어도 주문한 라멘은 제때 나온다", () => {
  const c = cart();
  c.arrive("diner", 3);
  c.join("pacer", { at: { x: 0, z: 9, yaw: Math.PI } });
  const step = 1000 / 12;
  const stride = (1.9 * step) / 1000;
  let z = 9;
  let heading = -1;
  const pace = (ms) => {
    for (let elapsed = 0; elapsed < ms; elapsed += step) {
      z += heading * stride;
      if (z < world.greetRadius - 0.2) heading = 1;
      if (z > world.greetRadius + defaultRules.greetRearm + 0.2) heading = -1;
      c.move("pacer", 0, z, step);
    }
  };
  pace(3000);
  assert.equal(c.view.owner.mode, "greeting");
  const [ordered] = c.act("diner", "order");
  c.log.length = 0;
  pace(60 * second);

  const [cooking] = c.log.filter((event) => event.kind === "cooking");
  assert.ok(cooking, "서성이는 손님 때문에 조리가 밀리지 않는다");
  assert.ok(cooking.t - ordered.t <= defaultRules.greetMs);
  assert.equal(c.guest("diner").visit.phase, "served");
  const greetings = c.log.filter((event) => event.kind === "greeted").length;
  assert.ok(greetings <= 3, `1분 동안 같은 손님에게 인사 ${greetings}번`);
});

test("주문이 기다리는 동안에는 새로 온 손님 인사가 조리를 미루지 않는다", () => {
  const c = cart();
  c.arrive("diner", 0);
  c.join("first");
  c.walk("first", 0, 3);
  const until = c.view.owner.until;
  assert.equal(c.view.owner.mode, "greeting");
  c.act("diner", "order", {}, 500);
  c.join("second", { at: { x: 1, z: world.greetRadius + 1, yaw: Math.PI } });
  assert.deepEqual(kinds(c.move("second", 1, world.greetRadius - 1)), ["greeted"]);
  assert.equal(c.view.owner.mode, "greeting");
  assert.equal(c.view.owner.until, until, "인사가 길어지지 않는다");
  const [cooking] = c.wait(until - c.now);
  assert.deepEqual([cooking.kind, cooking.id, cooking.t], ["cooking", "diner", until]);
});

test("주인이 조리 중일 때 온 손님도 인사를 받지만 조리는 끊기지 않는다", () => {
  const c = cart();
  c.arrive("cook", 0);
  c.act("cook", "order");
  const until = c.view.owner.until;
  c.join("ha");
  assert.deepEqual(kinds(c.walk("ha", 0, 3)), ["greeted"]);
  assert.equal(c.view.owner.mode, "cooking");
  assert.equal(c.view.owner.until, until);
});

test("인사 도중에 들어온 주문은 인사가 끝난 뒤 조리를 시작한다", () => {
  const c = cart();
  c.join("ha");
  c.walk("ha", stoolSpots[1].x, 5.6);
  c.move("ha", stoolSpots[1].x, 2.2, 1000);
  const greetingEnds = c.view.owner.until;
  assert.equal(c.view.owner.mode, "greeting");
  c.act("ha", "sit", {}, 200);
  assert.deepEqual(kinds(c.act("ha", "order", {}, 200)), ["ordered"]);
  assert.equal(c.view.owner.mode, "greeting");
  const [cooking] = c.wait(defaultRules.greetMs);
  assert.equal(cooking.kind, "cooking");
  assert.equal(cooking.t, greetingEnds);
});

test("걷기는 골목과 포장마차 앞마당 안으로 제한되고 앉아 있는 동안은 무시된다", () => {
  const c = cart();
  c.join("ha");
  c.move("ha", 99, 99);
  assert.deepEqual(
    [c.guest("ha").x, c.guest("ha").z],
    [world.alleyRun.maxX, world.alleyRun.maxZ],
  );
  c.move("ha", -3.5, 10);
  assert.equal(c.guest("ha").x, world.alleyRun.minX);
  c.move("ha", -99, 3);
  assert.equal(c.guest("ha").x, world.pocket.minX);

  c.walk("ha", 0, 2);
  c.move("ha", 0, 0.2);
  const blocked = c.guest("ha");
  assert.equal(blocked.z, world.cartBody.maxZ, "수레 몸통 안으로는 들어가지 못한다");

  c.act("ha", "sit", { stool: 3 });
  const seated = c.guest("ha");
  assert.deepEqual(c.move("ha", 3, 3), []);
  assert.deepEqual(c.guest("ha"), seated);
});

test("걸음의 시각은 보낸 쪽 시각을 따르되 앞뒤가 뒤집히거나 미래로 가지 않는다", () => {
  const c = cart();
  c.join("ha");
  const joinedAt = c.guest("ha").t;
  assert.equal(joinedAt, c.now);
  const step = (z, at) =>
    c.feed({ type: "move", id: "ha", x: 0, z, yaw: 0, moving: true, at }, 100);
  step(20, c.now + 100 - 30);
  assert.equal(c.guest("ha").t, c.now - 30);
  const before = c.guest("ha").t;
  step(19.9, before - 500);
  assert.equal(c.guest("ha").t, before, "이전 걸음보다 과거로 가지 않는다");
  step(19.8, c.now + 999_999);
  assert.equal(c.guest("ha").t, c.now, "지금보다 미래로 가지 않는다");
  step(19.7);
  assert.equal(c.guest("ha").t, c.now);
});

test("미리 정해진 인사말만 말할 수 있고 연달아 말할 수 없다", () => {
  const c = cart();
  c.join("ha");
  assert.deepEqual(c.feed({ type: "say", id: "ha", phrase: 1 }), [
    { kind: "said", id: "ha", t: c.now, phrase: 1, text: phrases[1] },
  ]);
  const [refused] = c.feed({ type: "say", id: "ha", phrase: 2 }, 500);
  assert.equal(refused.kind, "refused");
  assert.equal(refused.only, "ha");
  assert.equal(
    c.feed({ type: "say", id: "ha", phrase: 2 }, defaultRules.sayMs)[0].text,
    phrases[2],
  );
});

test("끊겼다 돌아온 손님은 먹던 그릇과 자리를 그대로 이어받는다", () => {
  const c = cart();
  c.arrive("other", 2);
  const events = c.join("back", {
    at: { x: stoolSpots[2].x, z: world.stoolZ, yaw: Math.PI },
    carry: { stool: 2, visit: { phase: "served", dish: "kimchi", remaining: 2 } },
  });
  assert.deepEqual(kinds(events), ["joined", "sat"]);
  assert.ok(events.every((event) => event.carried), "이어받은 입장임을 알린다");
  const back = c.guest("back");
  assert.deepEqual(back.visit, { phase: "served", dish: "kimchi", remaining: 2 });
  assert.ok([1, 3].includes(back.stool), "원래 자리가 찼으면 옆자리");
  assert.deepEqual(kinds(c.act("back", "eat")), ["bite"]);

  const waiting = c.join("queued", {
    carry: { stool: 5, visit: { phase: "cooking", dish: "miso", remaining: 5 } },
  });
  assert.deepEqual(kinds(waiting), ["joined", "sat", "ordered", "cooking"]);
  c.wait(9000);
  assert.equal(c.guest("queued").visit.phase, "served");
});

test("스냅숏은 방과 분리된 복사본이고, 바뀐 것이 없으면 판 번호가 그대로다", () => {
  const c = cart();
  c.arrive("ha", 1);
  const view = c.view;
  assert.deepEqual(Object.keys(view), [
    "room",
    "guests",
    "stools",
    "owner",
    "queue",
    "serverTime",
  ]);
  assert.deepEqual(Object.keys(view.guests[0]), [
    "id",
    "name",
    "look",
    "x",
    "z",
    "yaw",
    "moving",
    "t",
    "stool",
    "visit",
  ]);
  view.stools[1] = null;
  view.guests[0].visit.phase = "served";
  view.guests[0].look.body = "z";
  view.owner.mode = "cooking";
  view.queue.push("ha");
  assert.equal(c.view.stools[1], "ha");
  assert.equal(c.guest("ha").visit.phase, "menu");
  assert.equal(c.guest("ha").look.body, "a");
  assert.equal(c.view.owner.mode, "idle");
  assert.deepEqual(c.view.queue, []);

  c.wait(10000);
  const rev = c.room.rev;
  c.wait(1000);
  c.move("ha", 0, 0);
  assert.equal(c.room.rev, rev, "틱과 무시된 입력은 스냅숏을 다시 보내게 하지 않는다");
  assert.equal(c.view.serverTime, c.now);
  c.act("ha", "choose", { dish: "miso" });
  assert.notEqual(c.room.rev, rev);
});

test("같은 입력과 같은 시각이면 언제 돌려도 같은 결과가 나온다", () => {
  const run = () => {
    const c = cart();
    for (const [n, dish] of dishIds.entries()) {
      c.arrive("g" + n, n);
      c.act("g" + n, "choose", { dish });
      c.act("g" + n, "order", {}, 700);
    }
    c.act("g1", "stand", {}, 4000);
    c.feed({ type: "leave", id: "g3" }, 9000);
    c.wait(40000);
    for (let n = 0; n < 8; n += 1) c.act("g0", "eat", {}, 1300);
    return { log: c.log, view: c.view };
  };
  assert.deepEqual(run(), run());
});
