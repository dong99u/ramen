import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dishes, dishIds, fullBowl } from "../shared/dishes.js";
import { toClient } from "../shared/protocol.js";
import {
  clampGaze,
  createRoom,
  defaultRules,
  gazeSteps,
  newsFor,
  newsTopics,
  phrases,
  reduce,
  snapshot,
  stoolSpots,
  trace,
} from "../shared/room-core.js";

const { world } = JSON.parse(
  readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"),
);
const look = { body: "a", scarf: "#c0563f" };
const second = 1000;
const minute = 60 * second;

const alleyOf = (extra) => ({
  cart: 1,
  chain: [{ cart: 1, guests: 1, seated: 1, waiting: 0 }],
  capacity: 6,
  places: 12,
  canOpen: false,
  open: 1,
  bowls: 0,
  yesterday: 0,
  top: null,
  night: 100,
  ...extra,
});

/** The cart of this file is the one before the owner's ladle, which tests/ladle.test.js describes: here he raps nobody. */
const noLadle = { slowMs: 600 * minute, slowHurriedMs: 600 * minute, lingerMs: 600 * minute };

function cart(rules, room = createRoom({ code: "test", rules: { ...noLadle, ...rules } })) {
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
    alley: (extra) => feed({ type: "alley", alley: alleyOf(extra) }),
    sitNow(id, stool) {
      kit.join(id);
      kit.walk(id, stoolSpots[stool].x, 1.9);
      return kit.act(id, "sit", { stool });
    },
    until(kind) {
      for (let n = 0; n < 600; n += 1) {
        const batch = kit.wait(100);
        if (batch.some((event) => event.kind === kind)) return batch;
      }
      throw Error(kind + " 이벤트가 오지 않음");
    },
    order(id) {
      kit.act(id, "order");
      return kit.until("served");
    },
    eat(id, bites) {
      for (let bite = 0; bite < bites; bite += 1)
        kit.act(id, "eat", {}, defaultRules.biteMs);
    },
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
const pick = (object, keys) => Object.fromEntries(keys.map((key) => [key, object[key]]));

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
  const c = cart();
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
      ahead: 0,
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

test("포장마차는 열두 손님을 받고, 열세 번째 손님과 같은 아이디의 손님은 들어오지 못한다", () => {
  const c = cart();
  assert.equal(defaultRules.capacity, 12);
  for (let n = 0; n < 12; n += 1) c.join("g" + n);
  assert.equal(c.join("g12")[0].reason, "full");
  assert.equal(c.join("g0")[0].reason, "duplicate");
  assert.equal(c.view.guests.length, 12);
  assert.equal(cart({ capacity: 2 }).room.rules.capacity, 2, "정원은 규칙이다");
});

test("열두 손님은 골목 안에서 서로 한 걸음 넘게 떨어져 출발한다", () => {
  const c = cart();
  for (let n = 0; n < 12; n += 1) c.join("g" + n);
  const { guests } = c.view;
  const { alleyRun, spawnZ } = world;
  for (const [n, a] of guests.entries()) {
    assert.ok(a.x > alleyRun.minX + 0.5 && a.x < alleyRun.maxX - 0.5, a.id);
    assert.ok(a.z >= spawnZ[0] && a.z <= spawnZ[1], a.id);
    for (const b of guests.slice(n + 1))
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.8, `${a.id}와 ${b.id}`);
  }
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

test("단골 도장: 별 소식을 들은 손님의 모습에 ★이 붙고, 처음부터 ★을 달고 온 손님은 그대로다", () => {
  const c = cart();
  c.join("ha");
  assert.equal(c.guest("ha").look.star, undefined);
  assert.equal(c.feed({ type: "star", id: "ha" }).length, 0, "상태일 뿐 소식은 없다");
  assert.deepEqual(c.guest("ha").look, { ...look, star: true });
  c.feed({ type: "star", id: "nobody" });
  c.join("ho", { look: { ...look, star: true } });
  assert.equal(c.guest("ho").look.star, true);
});

test("먹는 순간의 리듬: 분 한입과 후루룩은 한입 소식에 실려 모두에게 가고, 한입은 똑같이 센다", () => {
  const c = cart();
  c.serve("ha");
  const [blown] = c.act("ha", "eat", { how: "blow" });
  assert.equal(blown.how, "blow");
  const [slurp] = c.act("ha", "eat", { how: "slurp" }, 2400);
  assert.equal(slurp.how, "slurp");
  const [plain] = c.act("ha", "eat", {}, 2400);
  assert.equal("how" in plain, false, "그냥 한입에는 아무것도 붙지 않는다");
  assert.deepEqual([blown, slurp, plain].map((event) => event.remaining), [4, 3, 2]);
  assert.equal(c.act("ha", "eat", { how: "slurp" }, 100)[0].reason, "tooSoon", "후루룩도 2.4초를 기다린다");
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

test("시선은 5도 걸음으로 세고 목이 닿는 데까지만 간다", () => {
  const { yaw, up, down } = gazeSteps;
  assert.equal(gazeSteps.degrees, 5);
  assert.ok(yaw * gazeSteps.degrees < 90, "어깨를 넘어가면 안 된다");
  const table = [
    [0, 0, { yaw: 0, pitch: 0 }, "정면"],
    [3, -2, { yaw: 3, pitch: -2 }, "닿는 곳은 그대로"],
    [-yaw, down, { yaw: -yaw, pitch: down }, "오른쪽 끝, 가장 아래"],
    [yaw, -up, { yaw, pitch: -up }, "왼쪽 끝, 가장 위"],
    [yaw + 1, down + 1, { yaw, pitch: down }, "한 걸음 넘으면 끝에서 멈춘다"],
    [-400, -400, { yaw: -yaw, pitch: -up }, "한참 넘어도 끝에서 멈춘다"],
    [2.4, 2.6, { yaw: 2, pitch: 3 }, "걸음 사이는 가까운 걸음으로"],
    [-0.4, -0.2, { yaw: 0, pitch: 0 }, "반 걸음이 안 되면 정면이고, 0은 하나뿐이다"],
    [NaN, Infinity, { yaw: 0, pitch: 0 }, "수가 아니거나 끝이 없으면 정면"],
    [undefined, "3", { yaw: 0, pitch: 0 }, "없는 값과 글자도 정면"],
  ];
  for (const [side, tilt, expected, why] of table)
    assert.deepEqual(clampGaze(side, tilt), expected, why);
});

test("앉은 손님의 시선은 스냅숏에 실려 모두에게 가고, 정면을 보거나 일어서면 사라진다", () => {
  const c = cart();
  c.arrive("ha", 1);
  c.arrive("ru", 2);
  const gaze = (id, yaw, pitch) => c.feed({ type: "gaze", id, yaw, pitch }, 100);

  assert.deepEqual(gaze("ha", -9, 2), [], "시선은 이벤트가 아니라 상태다");
  assert.deepEqual(c.guest("ha").gaze, [-9, 2]);
  assert.equal("gaze" in c.guest("ru"), false, "정면을 보는 손님에게는 아무것도 붙지 않는다");
  const rev = c.room.rev;
  gaze("ha", -9, 2);
  assert.equal(c.room.rev, rev, "같은 시선을 다시 보내도 스냅숏은 다시 나가지 않는다");
  gaze("ha", -99, 99);
  assert.deepEqual(c.guest("ha").gaze, [-gazeSteps.yaw, gazeSteps.down], "방이 목이 닿는 데까지로 줄인다");
  c.serve("mi", "miso", 4);
  c.act("mi", "eat");
  assert.deepEqual(c.guest("ha").gaze, [-gazeSteps.yaw, gazeSteps.down], "다른 손님이 무엇을 해도 그대로다");
  gaze("ha", 0, 0);
  assert.equal("gaze" in c.guest("ha"), false, "정면으로 돌아오면 사라진다");

  gaze("ha", 12, 0);
  assert.deepEqual(c.guest("ha").gaze, [12, 0]);
  c.act("ha", "stand");
  assert.equal("gaze" in c.guest("ha"), false, "일어서면 사라진다");
  const standing = c.room.rev;
  gaze("ha", 12, 0);
  assert.equal(c.room.rev, standing, "서 있는 손님의 시선은 받지 않는다");
  c.act("ha", "sit", { stool: 1 });
  assert.equal(c.guest("ha").stool, 1);
  assert.equal("gaze" in c.guest("ha"), false, "다시 앉아도 예전 시선은 남아 있지 않다");

  gaze("ru", 6, -1);
  c.feed({ type: "leave", id: "ru" });
  assert.deepEqual(gaze("ru", 6, -1), [], "떠난 손님의 시선은 버린다");
  assert.deepEqual(gaze("nobody", 6, -1), []);
});

test("시선이 스냅숏에 더하는 것은 고개를 돌린 손님 한 명에 16바이트까지고, 정면을 보면 0이다", () => {
  const sized = (count) => {
    const c = cart({ capacity: count });
    for (let n = 0; n < count; n += 1) {
      if (n < world.stoolCount) c.sitNow("g" + n, n);
      else c.join("g" + n);
    }
    const bytes = () => Buffer.byteLength(JSON.stringify(toClient.state(c.view)));
    const all = (yaw, pitch) => {
      for (const { id } of c.view.guests) c.feed({ type: "gaze", id, yaw, pitch });
      return bytes();
    };
    assert.equal(c.view.guests.length, count);
    const base = bytes();
    return [all(-12, 0) - base, all(-12, -5) - base, all(0, 0) - base];
  };
  assert.deepEqual(sized(6), [6 * 15, 6 * 16, 0], "여섯 명이 모두 앉아 옆을 볼 때");
  assert.deepEqual(sized(12), [6 * 15, 6 * 16, 0], "열두 명이어도 의자는 여섯이고, 서 있는 손님은 시선을 보내지 않는다");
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

test("적은 말은 인사말 옆에서 같은 말하기로 나가고, 방 상태에는 남지 않는다", () => {
  const c = cart();
  c.join("ha");
  c.join("du");
  assert.deepEqual(c.feed({ type: "say", id: "ha", text: "국물이 진하네요" }), [
    { kind: "said", id: "ha", t: c.now, phrase: null, text: "국물이 진하네요" },
  ]);
  assert.equal(
    c.feed({ type: "say", id: "ha", phrase: 0 })[0].text,
    phrases[0],
    "적은 말을 한 직후에도 인사말은 제 간격대로 나간다",
  );
  assert.equal(
    c.feed({ type: "say", id: "ha", text: "한 줄 더" })[0].kind,
    "said",
    "인사말을 한 직후에도 적은 말은 제 간격대로 나간다",
  );
  assert.deepEqual(c.feed({ type: "say", id: "없는손님", text: "말" }), []);
  assert.ok(!JSON.stringify(c.view).includes("국물이"), "스냅숏에는 말이 실리지 않는다");
  assert.ok(!JSON.stringify(trace(c.room)).includes("국물이"), "포장마차가 남기는 기억에도 없다");
});

test("적은 말은 세 줄까지 이어서, 그 뒤로는 1.5초에 한 줄, 계속 밀어붙이면 10초 동안 들리지 않는다", () => {
  const c = cart();
  c.join("ha");
  c.join("du");
  const { lineMs, lineBurst, lineStrikes, lineCoolMs } = defaultRules;
  assert.deepEqual([lineMs, lineBurst, lineStrikes, lineCoolMs], [1500, 3, 3, 10000]);
  const table = [
    // ms since the line before, heard, ms the room says to wait, why
    [0, true, 0, "첫 줄"],
    [100, true, 0, "둘째 줄"],
    [100, true, 0, "셋째 줄까지는 이어서 나간다"],
    [100, false, 1200, "넷째 줄은 기다려야 한다"],
    [1200, true, 0, "말해 준 만큼 기다리면 나간다"],
    [1499, false, 1, "1.5초가 되기 전에는 안 된다"],
    [1, true, 0, "1.5초가 되면 된다"],
    [500, false, 1000, "재촉 한 번"],
    [100, false, 900, "재촉 두 번"],
    [100, false, lineCoolMs, "세 번째 재촉에 한동안 말을 못 한다"],
    [4000, false, 6000, "그동안은 기다려도 소용없고 남은 시간이 줄 뿐이다"],
    [5999, false, 1, "끝나기 직전"],
    [1, true, 0, "끝나면 다시 말할 수 있다"],
    [0, true, 0, "쉬는 동안 여유가 다시 찼다"],
    [0, true, 0, "세 줄까지"],
    [0, false, 1500, "네 번째는 다시 기다린다"],
    [60000, true, 0, "한참 쉬어도 여유는 세 줄뿐이다"],
    [0, true, 0],
    [0, true, 0],
    [0, false, 1500],
  ];
  for (const [gap, heard, wait, why] of table) {
    const [event, ...rest] = c.feed({ type: "say", id: "ha", text: "말" }, gap);
    assert.deepEqual(rest, [], why);
    if (heard) assert.deepEqual([event.kind, event.text], ["said", "말"], why);
    else
      assert.deepEqual(
        event,
        { kind: "refused", id: "ha", t: c.now, only: "ha", action: "line", reason: "tooSoon", wait },
        why,
      );
  }
  assert.equal(
    c.feed({ type: "say", id: "du", text: "저는 처음 말해요" })[0].kind,
    "said",
    "한도는 손님마다 따로 센다",
  );
});

test("한 주소에서 온 손님들의 말은 다 합쳐 손님 둘 몫까지만 들린다", () => {
  const c = cart();
  for (const id of ["a", "b", "c", "d", "far", "unknown"]) c.join(id);
  const { lineMs, lineBurst, lineCrowd } = defaultRules;
  assert.deepEqual([lineMs, lineBurst, lineCrowd], [1500, 3, 2]);
  const gang = "203.0.113.7";
  const table = [
    // guest, where the server says they connect from, ms since the say before, said how, heard, ms to wait, why
    ["a", gang, 0, "text", true, 0, "첫 손님의 세 줄"],
    ["a", gang, 0, "text", true, 0],
    ["a", gang, 0, "text", true, 0],
    ["a", gang, 0, "text", false, 1500, "넷째 줄은 손님 자신의 한도에 걸린다"],
    ["b", gang, 0, "text", true, 0, "같은 주소의 둘째 손님도 세 줄"],
    ["b", gang, 0, "text", true, 0],
    ["b", gang, 0, "text", true, 0, "여기까지가 손님 둘 몫"],
    ["c", gang, 0, "text", false, 750, "셋째 손님은 제 여유가 남았어도 주소의 몫이 비어 기다린다"],
    ["c", gang, 0, "phrase", false, 750, "인사말도 같은 몫에서 나간다"],
    ["far", "198.51.100.4", 0, "text", true, 0, "다른 주소의 손님은 그대로 말한다"],
    ["unknown", null, 0, "text", true, 0, "주소를 모르는 손님은 제 한도만 따른다"],
    ["unknown", undefined, 0, "phrase", true, 0],
    ["c", gang, 749, "text", false, 1, "주소의 몫은 손님 둘의 빠르기로 다시 찬다"],
    ["c", gang, 1, "text", true, 0],
    ["d", gang, 0, "phrase", false, 750],
    ["d", gang, 750, "phrase", true, 0, "기다리면 인사말도 나간다"],
    ["c", gang, 0, "text", false, 750, "재촉해도 제 여유는 줄지 않는다"],
    ["c", gang, 750, "text", true, 0],
    ["c", gang, 750, "text", true, 0],
    ["c", gang, 60000, "text", true, 0, "한참 쉬면 주소의 몫도 다 찬다"],
    ["d", gang, 0, "text", true, 0],
    ["d", gang, 0, "text", true, 0],
    ["d", gang, 0, "text", true, 0],
    ["b", gang, 0, "text", true, 0],
    ["b", gang, 0, "text", true, 0, "다 차도 손님 둘 몫인 여섯 줄"],
    ["b", gang, 0, "text", false, 750],
  ];
  for (const [id, from, gap, how, heard, wait, why = ""] of table) {
    const said = how === "text" ? { text: "말" } : { phrase: 0 };
    const [event, ...rest] = c.feed({ type: "say", id, from, ...said }, gap);
    const row = `${id} ${how} +${gap} ${why}`;
    assert.deepEqual(rest, [], row);
    if (heard) assert.deepEqual([event.kind, event.id], ["said", id], row);
    else
      assert.deepEqual(
        event,
        {
          kind: "refused",
          id,
          t: c.now,
          only: id,
          action: how === "text" ? "line" : "say",
          reason: "tooSoon",
          wait,
        },
        row,
      );
  }
  assert.ok(!JSON.stringify([c.view, trace(c.room)]).includes(gang), "주소는 스냅숏에도 기억에도 남지 않는다");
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
    "waiting",
    "held",
    "left",
    "stack",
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
    c.alley({ bowls: 4, open: 2 });
    c.feed({ type: "away", dish: "miso", at: c.now - minute, stool: 5 });
    for (const [n, dish] of dishIds.entries()) {
      c.arrive("g" + n, n);
      c.act("g" + n, "choose", { dish });
      c.act("g" + n, "order", {}, 700);
    }
    c.act("g1", "stand", {}, 4000);
    c.feed({ type: "leave", id: "g3" }, 9000);
    c.wait(40000);
    for (let n = 0; n < 8; n += 1) c.act("g0", "eat", {}, 1300);
    c.act("g0", "stand");
    c.wait(100 * second);
    return { log: c.log, view: c.view, kept: trace(c.room) };
  };
  assert.deepEqual(run(), run());
});

const told = (events) => events.filter((event) => event.kind === "news");
const gone = (ago, id = "gone") => ({ dish: "tantan", at: 60 * minute - ago, id });
const newsRows = [
  ["아무것도 참이 아니면 말하지 않는다", {}, null, null],
  [
    "방금 다녀간 손님의 라멘과 지난 분",
    { last: gone(3 * minute + 5 * second) },
    null,
    { topic: "lastGuest", dish: "tantan", minutes: 3 },
  ],
  ["다녀간 손님이 듣는 사람 본인이면 말하지 않는다", { last: gone(minute, "me") }, null, null],
  ["삼십 분이 넘은 손님 이야기는 하지 않는다", { last: gone(31 * minute) }, null, null],
  [
    "오늘 밤 가장 많이 나간 라멘",
    { top: { dish: "miso", count: 4 }, bowls: 9 },
    null,
    { topic: "topDish", dish: "miso", count: 4 },
  ],
  [
    "한 그릇 나간 라멘을 가장 많이 나갔다고 하지 않는다",
    { top: { dish: "miso", count: 1 }, bowls: 1 },
    null,
    { topic: "bowls", count: 1 },
  ],
  [
    "같은 줄의 가까운 포장마차가 만석",
    {
      cart: 2,
      chain: [
        { cart: 1, guests: 9, seated: 6 },
        { cart: 2, guests: 1, seated: 1 },
        { cart: 4, guests: 6, seated: 6 },
      ],
    },
    null,
    { topic: "nextFull", cart: 1 },
  ],
  [
    "서 있는 손님이 많아도 의자가 남은 포장마차는 만석이 아니다",
    {
      cart: 2,
      chain: [
        { cart: 1, guests: 11, seated: 5 },
        { cart: 2, guests: 1, seated: 1 },
      ],
    },
    null,
    null,
  ],
  [
    "내 포장마차가 만석인 것은 소식이 아니다",
    { chain: [{ cart: 1, guests: 6, seated: 6 }] },
    null,
    null,
  ],
  ["오늘 밤 골목에서 나간 그릇", { bowls: 37 }, null, { topic: "bowls", count: 37 }],
  ["골목에 열린 포장마차", { open: 5 }, null, { topic: "carts", count: 5 }],
  ["어제 나간 그릇", { yesterday: 212 }, null, { topic: "yesterday", count: 212 }],
  [
    "방금 한 말은 건너뛰고 그다음 참인 말을 고른다",
    { last: gone(0), bowls: 3 },
    "lastGuest",
    { topic: "bowls", count: 3 },
  ],
  [
    "끝까지 가면 처음으로 돌아온다",
    { last: gone(0), bowls: 3 },
    "bowls",
    { topic: "lastGuest", dish: "tantan", minutes: 0 },
  ],
  ["참인 말이 방금 한 그 말뿐이면 말하지 않는다", { bowls: 3 }, "bowls", null],
];

for (const [name, { last = null, ...alley }, before, expected] of newsRows) {
  test("사장님의 전언: " + name, () => {
    const facts = {
      alley: alleyOf(alley),
      last,
      now: 60 * minute,
      listener: "me",
      rules: defaultRules,
    };
    assert.deepEqual(newsFor(facts, before), expected);
  });
}

test("사장님의 전언: 모두 참이면 포장마차는 여섯 가지 말을 차례로 돈다", () => {
  const facts = {
    alley: alleyOf({
      cart: 1,
      chain: [
        { cart: 1, guests: 2, seated: 2 },
        { cart: 2, guests: 6, seated: 6 },
      ],
      open: 2,
      bowls: 8,
      yesterday: 30,
      top: { dish: "shoyu", count: 5 },
    }),
    last: gone(minute),
    now: 60 * minute,
    listener: "me",
    rules: defaultRules,
  };
  const heard = [];
  for (let n = 0; n < 7; n += 1) heard.push(newsFor(facts, heard.at(-1) ?? null).topic);
  assert.deepEqual(heard, [...newsTopics, newsTopics[0]]);
  assert.deepEqual(newsTopics, [
    "lastGuest",
    "topDish",
    "nextFull",
    "bowls",
    "carts",
    "yesterday",
  ]);
});

test("사장님의 전언: 앉고 2.5초 뒤 손이 빈 주인이 한 번 말하고, 같은 방문에 다시 말하지 않는다", () => {
  const c = cart();
  c.alley({ bowls: 12, open: 3 });
  assert.deepEqual(kinds(c.sitNow("ha", 2)), ["sat"]);
  assert.deepEqual(c.wait(defaultRules.newsMs - 1), []);
  assert.deepEqual(c.wait(1), [
    { kind: "news", id: "ha", t: c.now, stool: 2, topic: "bowls", count: 12 },
  ]);
  const rev = c.room.rev;
  assert.deepEqual(c.wait(5 * minute), [], "메뉴를 오래 봐도 다시 말하지 않는다");
  assert.equal(c.room.rev, rev, "전언은 스냅숏을 다시 보내게 하지 않는다");

  c.order("ha");
  c.eat("ha", fullBowl);
  assert.equal(c.guest("ha").visit.phase, "finished");
  c.act("ha", "again", {}, minute);
  c.act("ha", "stand", {}, minute);
  c.walk("ha", 0, 6);
  c.walk("ha", stoolSpots[2].x, 1.9);
  c.act("ha", "sit", { stool: 2 });
  assert.deepEqual(told(c.wait(minute)), [], "일어섰다 다시 앉아도 같은 방문이다");

  assert.deepEqual(kinds(c.sitNow("bo", 4)), ["sat"]);
  assert.deepEqual(
    told(c.wait(defaultRules.newsMs)).map(({ id, stool, topic, count }) => [id, stool, topic, count]),
    [["bo", 4, "carts", 3]],
    "다음 손님에게는 다른 말을 한다",
  );
});

const afterTheBowl = {
  "끊겼다 돌아와 먹던 그릇 앞에 다시 앉은 손님": [
    (c) => {
      c.feed({ type: "leave", id: "eater" });
      c.join("eater", {
        at: { x: stoolSpots[2].x, z: world.stoolZ, yaw: Math.PI },
        carry: { stool: 2, visit: { phase: "served", dish: "tantan", remaining: fullBowl - 1 } },
      });
    },
    2,
    [],
  ],
  "일어섰다가 같은 자리에 다시 앉은 손님": [
    (c) => {
      c.act("eater", "stand");
      c.act("eater", "sit", { stool: 2 });
    },
    2,
    [],
  ],
  "일어서서 아직 포장마차 앞에 서 있는 손님": [(c) => c.act("eater", "stand"), null, ["lastGuest"]],
  "포장마차를 떠난 손님": [(c) => c.feed({ type: "leave", id: "eater" }), undefined, ["lastGuest"]],
};

for (const [who, [goes, stool, heard]] of Object.entries(afterTheBowl)) {
  test("사장님의 전언: 다녀가셨다는 말은 정말 자리를 뜬 손님 이야기일 때만 한다: " + who, () => {
    const c = cart();
    c.alley({ bowls: 1 });
    c.arrive("eater", 2);
    c.wait(defaultRules.newsMs);
    assert.deepEqual(told(c.log).map((news) => news.topic), ["bowls"], "먼저 온 손님은 제 전언을 이미 들었다");
    c.act("eater", "choose", { dish: "tantan" });
    c.order("eater");
    c.eat("eater", 1);
    goes(c);
    assert.equal(c.guest("eater")?.stool, stool);

    c.sitNow("next", 4);
    assert.deepEqual(
      told(c.wait(defaultRules.newsGapMs)).map((news) => [news.id, news.topic]),
      heard.map((topic) => ["next", topic]),
    );
  });
}

test("사장님의 전언: 골목 소식을 듣지 못한 방(혼자 도는 방)은 아무 말도 하지 않는다", () => {
  const c = cart();
  c.serve("first", "tantan", 0);
  c.act("first", "stand");
  c.sitNow("ha", 2);
  assert.deepEqual(told(c.wait(10 * minute)), []);
  assert.deepEqual(told(c.log), []);
});

test("사장님의 전언: 참인 말이 없으면 기다렸다가 생기면 말한다", () => {
  const c = cart();
  c.alley({});
  c.sitNow("ha", 2);
  assert.deepEqual(c.wait(minute), []);
  c.alley({ yesterday: 40 });
  assert.deepEqual(
    told(c.log).map(({ id, topic, count, t }) => [id, topic, count, t]),
    [["ha", "yesterday", 40, c.now]],
  );
});

test("사장님의 전언: 주문을 받은 동안에는 미루고, 그때 앉아 있던 손님은 모두 들은 것으로 친다", () => {
  const c = cart();
  c.alley({ bowls: 5, open: 2 });
  c.sitNow("cook", 0);
  c.act("cook", "order");
  c.sitNow("ha", 3);
  const waited = c.log.length;
  const served = c.until("served");
  assert.ok(c.now - c.guest("ha").t > defaultRules.newsMs, "앉은 지 2.5초는 이미 지났다");
  assert.deepEqual(told(c.log.slice(waited, -served.length)), [], "조리 중에는 말하지 않는다");
  assert.deepEqual(kinds(served), ["served", "news"]);
  assert.deepEqual(told(served)[0], {
    kind: "news",
    id: "ha",
    t: c.now,
    stool: 3,
    topic: "bowls",
    count: 5,
  });

  c.eat("cook", fullBowl);
  assert.deepEqual(
    told(c.wait(defaultRules.mealNewsMs + minute)),
    [],
    "옆에서 같이 들은 손님에게 다시 말하지 않는다",
  );
});

test("사장님의 전언: 바로 주문한 손님은 다 먹고 6초 뒤에 듣는다", () => {
  const c = cart();
  c.alley({ top: { dish: "kimchi", count: 3 }, bowls: 7 });
  c.sitNow("ha", 1);
  c.order("ha");
  c.eat("ha", fullBowl);
  assert.deepEqual(told(c.log), []);
  assert.deepEqual(c.wait(defaultRules.mealNewsMs - 1), []);
  assert.deepEqual(c.wait(1), [
    { kind: "news", id: "ha", t: c.now, stool: 1, topic: "topDish", dish: "kimchi", count: 3 },
  ]);
});

test("사장님의 전언: 자리를 치워 드린 손님에게는 닦고 난 뒤부터 2.5초를 센다", () => {
  const c = cart();
  c.alley({ bowls: 4, open: 2 });
  c.serve("first", "miso", 2);
  c.act("first", "stand", {}, minute);
  assert.deepEqual(kinds(c.sitNow("ha", 2)), ["sat", "cleared"]);
  assert.deepEqual(c.wait(defaultRules.choreMs + defaultRules.newsMs - 1), []);
  assert.deepEqual(kinds(c.wait(1)), ["news"]);
});

test("사장님의 전언: 연달아 앉아도 한 포장마차에서 20초에 한 번만 말한다", () => {
  const c = cart();
  c.alley({ bowls: 5, open: 2, yesterday: 9 });
  c.sitNow("ha", 0);
  const first = told(c.wait(defaultRules.newsMs))[0];
  assert.equal(first.topic, "bowls");
  c.sitNow("bo", 5);
  assert.deepEqual(told(c.wait(first.t + defaultRules.newsGapMs - c.now - 1)), []);
  assert.deepEqual(
    told(c.wait(1)).map(({ id, topic }) => [id, topic]),
    [["bo", "carts"]],
  );
});

const bowlAfter = [
  ["메뉴만 보다가", () => {}, null],
  ["주문만 해 놓고", (c) => c.act("ha", "order"), null],
  ["라멘을 받자마자", (c) => c.order("ha"), fullBowl],
  [
    "두 입 먹고",
    (c) => {
      c.order("ha");
      c.eat("ha", 2);
    },
    fullBowl - 2,
  ],
  [
    "다 비우고",
    (c) => {
      c.order("ha");
      c.eat("ha", fullBowl);
    },
    0,
  ],
];
const waysOut = {
  "일어서면": (c) => c.act("ha", "stand"),
  "골목을 떠나면": (c) => c.feed({ type: "leave", id: "ha" }),
};

for (const [until, prepare, remaining] of bowlAfter) {
  for (const [how, go] of Object.entries(waysOut)) {
    const outcome = remaining === null ? "그릇이 남지 않는다" : `남은 ${remaining}입 그릇이 자리에 남는다`;
    test(`식지 않은 자리: ${until} ${how} ${outcome}`, () => {
      const c = cart();
      c.sitNow("ha", 2);
      c.act("ha", "choose", { dish: "tantan" });
      prepare(c);
      go(c);
      assert.deepEqual(
        c.view.left,
        remaining === null
          ? []
          : [{ stool: 2, dish: "tantan", remaining, at: c.now, away: false }],
      );
      assert.equal(c.view.stack, 0);
      assert.deepEqual(c.view.stools, Array(6).fill(null));
    });
  }
}

test("식지 않은 자리: 그 자리에 앉으면 주인이 바로 치우고 그릇 탑이 하나 높아진다", () => {
  const c = cart();
  c.serve("first", "miso", 2);
  c.eat("first", 3);
  c.act("first", "stand");
  c.serve("other", "shoyu", 5);
  c.feed({ type: "leave", id: "other" });
  assert.deepEqual(c.view.left.map((bowl) => bowl.stool), [2, 5]);

  c.join("ha");
  c.walk("ha", stoolSpots[3].x, 1.9);
  assert.deepEqual(kinds(c.act("ha", "sit", { stool: 3 })), ["sat"], "옆자리 그릇은 그대로 둔다");
  c.act("ha", "stand");
  const rev = c.room.rev;
  assert.deepEqual(c.act("ha", "sit", { stool: 2 }), [
    { kind: "sat", id: "ha", t: c.now, stool: 2 },
    {
      kind: "cleared",
      id: "ha",
      t: c.now,
      stool: 2,
      dish: "miso",
      remaining: 2,
      away: false,
      by: "sit",
      stack: 1,
    },
  ]);
  assert.notEqual(c.room.rev, rev);
  assert.deepEqual(c.view.left.map((bowl) => bowl.stool), [5]);
  assert.equal(c.view.stack, 1);
  assert.equal(c.guest("ha").stool, 2, "남은 그릇은 앉기를 막지 않는다");
});

test("식지 않은 자리: 아무도 앉지 않으면 90초 뒤 손이 빈 주인이 하나씩 치운다", () => {
  const c = cart();
  c.serve("a", "kimchi", 1);
  c.serve("b", "shoyu", 4);
  c.feed({ type: "leave", id: "a" });
  c.feed({ type: "leave", id: "b" });
  const leftAt = c.now;
  assert.deepEqual(c.wait(defaultRules.clearMs - 1), []);
  assert.deepEqual(c.wait(1), [
    {
      kind: "cleared",
      id: null,
      t: leftAt + defaultRules.clearMs,
      stool: 1,
      dish: "kimchi",
      remaining: fullBowl,
      away: false,
      by: "owner",
      stack: 1,
    },
  ]);
  assert.deepEqual(c.wait(defaultRules.choreMs - 1), [], "두 그릇을 한꺼번에 치우지 않는다");
  const [second] = c.wait(1);
  assert.deepEqual(
    [second.kind, second.stool, second.by, second.stack],
    ["cleared", 4, "owner", 2],
  );
  assert.deepEqual(c.view.left, []);
  assert.equal(c.view.stack, 2);
  assert.deepEqual(c.wait(10 * minute), []);
});

test("식지 않은 자리: 주인이 조리 중이면 그릇은 라멘을 낸 뒤에 치운다", () => {
  const c = cart();
  c.serve("a", "kimchi", 1);
  c.feed({ type: "leave", id: "a" });
  c.sitNow("ha", 4);
  c.act("ha", "order", {}, defaultRules.clearMs - 3000 - (c.now - c.view.left[0].at));
  assert.deepEqual(kinds(c.wait(3000 + 1000)), [], "90초가 지났지만 조리 중");
  assert.deepEqual(
    kinds(c.wait(defaultRules.cookMs + defaultRules.serveMs)),
    ["serving", "served", "cleared"],
  );
});

test("식지 않은 자리: 한 그릇 더 시키면 먼저 비운 그릇도 탑에 올라간다", () => {
  const c = cart();
  c.serve("ha", "miso", 0);
  c.eat("ha", fullBowl);
  assert.deepEqual(c.act("ha", "again"), []);
  assert.equal(c.view.stack, 1);
  assert.deepEqual(c.view.left, []);
});

const awayBowl = { type: "away", dish: "tantan", at: 0, stool: 4 };
const awayRows = [
  ["아무도 없는 포장마차", () => {}, 4],
  ["손님이 골목에 서 있기만 한 포장마차", (c) => c.join("ha"), 4],
  ["누가 앉아 있는 포장마차", (c) => c.sitNow("ha", 0), null],
  [
    "이미 남은 그릇이 있는 포장마차",
    (c) => {
      c.serve("ha", "miso", 0);
      c.act("ha", "stand");
    },
    null,
  ],
];

for (const [where, prepare, stool] of awayRows) {
  test(`다른 포장마차의 그릇: ${where}에는 ${stool === null ? "놓지 않는다" : "놓는다"}`, () => {
    const c = cart();
    prepare(c);
    const before = c.view.left;
    const at = c.now - 2 * minute;
    assert.deepEqual(c.feed({ ...awayBowl, at }), []);
    assert.deepEqual(
      c.view.left,
      stool === null
        ? before
        : [{ stool, dish: "tantan", remaining: 0, at, away: true }],
    );
  });
}

test("다른 포장마차의 그릇: 앉으면 치워지고, 그냥 두면 놓인 지 90초 뒤에 치워진다", () => {
  const c = cart();
  c.join("ha");
  c.feed({ ...awayBowl, at: c.now - 5 * minute });
  c.walk("ha", stoolSpots[4].x, 1.9);
  const [, cleared] = c.act("ha", "sit", { stool: 4 });
  assert.deepEqual(
    [cleared.kind, cleared.stool, cleared.dish, cleared.away, cleared.by, cleared.stack],
    ["cleared", 4, "tantan", true, "sit", 1],
  );
  c.act("ha", "stand");

  c.feed({ ...awayBowl, stool: 0, at: c.now - 5 * minute });
  assert.deepEqual(c.wait(defaultRules.clearMs - 1), [], "다른 포장마차에서 비운 지 오래여도 놓인 뒤 90초를 둔다");
  const [byOwner] = c.wait(1);
  assert.deepEqual([byOwner.kind, byOwner.id, byOwner.away, byOwner.by], ["cleared", null, true, "owner"]);
});

test("식지 않은 자리: 먹다 끊겼다 돌아온 손님의 그릇은 남의 그릇처럼 치워지지 않는다", () => {
  const c = cart();
  c.serve("ha", "kimchi", 2);
  c.eat("ha", 2);
  c.feed({ type: "leave", id: "ha" });
  assert.equal(c.view.left.length, 1);

  const back = c.join("ha", {
    carry: { stool: 2, visit: { phase: "served", dish: "kimchi", remaining: 3 } },
  });
  assert.deepEqual(kinds(back), ["joined", "sat"]);
  assert.deepEqual(c.view.left, []);
  assert.equal(c.view.stack, 0);
  assert.deepEqual(c.guest("ha").visit, { phase: "served", dish: "kimchi", remaining: 3 });

  c.feed({ type: "leave", id: "ha" });
  const stranger = c.join("bo", {
    carry: { stool: 2, visit: { phase: "served", dish: "miso", remaining: 5 } },
  });
  assert.deepEqual(kinds(stranger), ["joined", "sat", "cleared"], "다른 그릇을 들고 온 손님 자리는 치운다");
  assert.equal(c.view.stack, 1);
});

test("포장마차의 흔적: 빈 포장마차가 다시 열리면 그릇 탑과 남은 그릇, 마지막 손님, 방금 한 말이 이어진다", () => {
  const c = cart();
  c.alley({ bowls: 3 });
  c.sitNow("ha", 1);
  c.wait(defaultRules.newsMs);
  c.order("ha");
  c.eat("ha", fullBowl);
  c.act("ha", "again");
  c.order("ha");
  c.eat("ha", 1);
  c.feed({ type: "leave", id: "ha" });
  const kept = JSON.parse(JSON.stringify(trace(c.room)));
  assert.deepEqual(kept, {
    stack: 1,
    told: "bowls",
    last: { dish: "shoyu", at: c.now, id: "ha" },
    left: [
      {
        stool: 1,
        dish: "shoyu",
        remaining: 4,
        at: c.now,
        away: false,
        clearAt: c.now + defaultRules.clearMs,
      },
    ],
  });

  const soon = cart(undefined, createRoom({ code: "test", trace: kept, now: c.now + minute }));
  soon.wait(minute - soon.now + c.now);
  assert.deepEqual(soon.view.left, c.view.left);
  assert.equal(soon.view.stack, 1);
  soon.alley({ bowls: 3 });
  soon.sitNow("bo", 4);
  assert.deepEqual(
    told(soon.wait(defaultRules.newsMs)).map(({ topic, dish }) => [topic, dish]),
    [["lastGuest", "shoyu"]],
    "방금 한 말(bowls)은 건너뛰고 다녀간 손님 이야기를 한다",
  );

  const later = createRoom({ code: "test", trace: kept, now: c.now + defaultRules.clearMs });
  assert.deepEqual(snapshot(later).left, [], "그사이 주인이 치운 그릇은 탑에 올라가 있다");
  assert.equal(snapshot(later).stack, 2);

  const junk = createRoom({
    code: "test",
    trace: { stack: -3, told: "gossip", last: { dish: "pizza", at: 1 }, left: [{ stool: 9 }, null, "x"] },
  });
  assert.deepEqual(trace(junk), { stack: 0, told: null, last: null, left: [] });
});

test("포장마차의 흔적: 밤이 바뀌면 그릇 탑은 다시 0부터 쌓인다", () => {
  const c = cart();
  c.alley({ night: 100 });
  c.serve("ha", "miso", 0);
  c.eat("ha", fullBowl);
  c.act("ha", "again");
  assert.equal(c.view.stack, 1);
  const rev = c.room.rev;
  assert.deepEqual(c.alley({ night: 100, bowls: 9, open: 4 }), []);
  assert.equal(c.room.rev, rev, "골목 소식은 스냅숏을 다시 보내게 하지 않는다");
  assert.equal(c.view.stack, 1);
  c.alley({ night: 101 });
  assert.equal(c.view.stack, 0);
  assert.notEqual(c.room.rev, rev);
});

/** Sitters are left in peace, so a test about the line sees only the line. */
const patient = { idleAskMs: 600 * minute, doneAskMs: 600 * minute };
const { callMs, holdMs } = defaultRules;

/** Every stool taken by g0..g5, and `standing` on their feet within reach of the counter. */
function fullCart(rules, standing = []) {
  const c = cart(rules);
  for (let stool = 0; stool < 6; stool += 1) c.arrive("g" + stool, stool);
  for (const id of standing) {
    c.join(id);
    c.walk(id, 2.1, 3);
  }
  c.log.length = 0;
  return c;
}

/** Who waits and who was called, after checking what must always hold of both. */
function lineOf(c) {
  const { waiting, held, stools, guests } = c.view;
  const ids = [...waiting, ...held.map((hold) => hold.id)];
  assert.equal(new Set(ids).size, ids.length, "한 손님은 줄에 한 번만 있다");
  for (const id of ids)
    assert.equal(guests.find((guest) => guest.id === id)?.stool, null, id + "는 방에 서 있다");
  for (const { stool } of held) assert.equal(stools[stool], null, "맡아 둔 의자는 비어 있다");
  return { waiting, held: held.map(({ stool, id }) => [stool, id]) };
}

const refusal = (c, id, action, reason, detail) => ({
  kind: "refused",
  id,
  t: c.now,
  only: id,
  action,
  reason,
  ...detail,
});

test("줄: 의자가 모두 차면 한 번 눌러 줄을 서고, 의자가 날 때마다 선 순서대로 불린다", () => {
  const c = fullCart(patient, ["w1", "w2", "w3"]);
  assert.deepEqual(lineOf(c), { waiting: [], held: [] });

  for (const [place, id] of ["w1", "w2", "w3"].entries())
    assert.deepEqual(c.act(id, "wait"), [
      { kind: "waited", id, t: c.now, place: place + 1 },
    ]);
  assert.deepEqual(lineOf(c), { waiting: ["w1", "w2", "w3"], held: [] });

  c.move("w3", -4, 4.2);
  assert.deepEqual(c.view.waiting, ["w1", "w2", "w3"], "어디에 서 있든 차례는 그대로다");

  assert.deepEqual(c.act("g2", "stand"), [
    { kind: "stood", id: "g2", t: c.now, stool: 2 },
    { kind: "called", id: "w1", t: c.now, stool: 2, until: c.now + callMs, name: "w1" },
  ]);
  assert.deepEqual(c.view.held, [
    { stool: 2, id: "w1", until: c.now + callMs, accepted: false },
  ]);
  assert.deepEqual(c.view.stools[2], null, "부른 의자는 비어 있고, 맡아 둔 것으로만 표시된다");

  const steps = [
    ["다른 손님이 떠나면 다음 손님이 불린다", () => c.feed({ type: "leave", id: "g4" }), ["left", "called"], ["w3"], [[2, "w1"], [4, "w2"]]],
    ["불린 손님이 답한다", () => c.act("w2", "accept"), ["accepted"], ["w3"], [[2, "w1"], [4, "w2"]]],
    ["답한 손님이 앉는다", () => c.act("w2", "sit", { stool: 4 }), ["sat"], ["w3"], [[2, "w1"]]],
    ["답하지 않은 손님의 의자는 다음 손님에게 넘어간다", () => c.wait(callMs), ["unwaited", "called"], [], [[2, "w3"]]],
    ["멀리 있던 손님도 답하고 걸어와 앉으면 줄이 빈다", () => [...c.act("w3", "accept"), ...c.walk("w3", 2.1, 3), ...c.act("w3", "sit")], ["accepted", "sat"], [], []],
  ];
  for (const [name, step, expected, waiting, held] of steps) {
    assert.deepEqual(kinds(step()), expected, name);
    assert.deepEqual(lineOf(c), { waiting, held }, name);
  }
  assert.deepEqual(c.view.stools, ["g0", "g1", "w3", "g3", "w2", "g5"]);
});

test("줄: 답하면 의자를 25초 더 맡아 두고, 의자 둘이 한꺼번에 나면 두 손님이 한꺼번에 불린다", () => {
  const c = fullCart(patient, ["w1", "w2", "w3", "w4"]);
  for (const id of ["w1", "w2", "w3", "w4"]) c.act(id, "wait");
  c.act("g0", "stand");
  c.act("g5", "stand");
  assert.deepEqual(lineOf(c).waiting, ["w3", "w4"]);
  assert.deepEqual(c.act("w1", "accept", {}, 19000), [
    { kind: "accepted", id: "w1", t: c.now, stool: 0, until: c.now + holdMs },
  ]);
  assert.deepEqual(c.view.held, [
    { stool: 0, id: "w1", until: c.now + holdMs, accepted: true },
    { stool: 5, id: "w2", until: c.now + 1000, accepted: false },
  ]);

  assert.deepEqual(kinds(c.act("w1", "unwait")), ["unwaited", "called"]);
  assert.deepEqual(
    c.wait(1000).map(({ kind, id, stool, why }) => [kind, id, stool, why]),
    [
      ["unwaited", "w2", 5, "expired"],
      ["called", "w4", 5, undefined],
    ],
    "w1이 내놓은 의자는 이미 w3 몫이고, 기한이 지난 의자가 다음 손님을 부른다",
  );
  assert.deepEqual(lineOf(c).waiting, []);
  assert.deepEqual(c.view.held.map(({ id }) => id).sort(), ["w3", "w4"]);

  c.act("g1", "stand");
  c.act("g2", "stand");
  for (const id of ["w1", "w2"]) c.act(id, "wait");
  assert.deepEqual(lineOf(c).waiting, [], "의자가 비어 있으면 줄을 설 일이 없다");
  assert.equal(c.act("w1", "sit")[0].kind, "sat");
});

const waitRows = [
  ["빈 의자가 있으면 줄을 서지 않는다", [], (c) => c.act("g0", "stand"), "w1", "wait", "free"],
  ["이미 줄에 서 있다", ["w1"], () => {}, "w1", "wait", "already"],
  ["이미 불렸다", ["w1"], (c) => c.act("g0", "stand"), "w1", "wait", "already"],
  ["앉아 있는 손님은 줄을 서지 않는다", [], () => {}, "g0", "wait", "phase"],
  ["줄에 없는 손님은 줄에서 나갈 수 없다", ["w2"], () => {}, "w1", "unwait", "notWaiting"],
  ["불리지 않은 손님은 답할 수 없다", ["w1"], () => {}, "w1", "accept", "notCalled"],
  ["이미 답한 부름에 다시 답할 수 없다", ["w1"], (c) => (c.act("g0", "stand"), c.act("w1", "accept")), "w1", "accept", "already"],
  ["앉아 있는 손님은 부름에 답할 일이 없다", [], () => {}, "g3", "accept", "phase"],
];

for (const [name, waiters, prepare, id, action, reason] of waitRows) {
  test("줄: 거절 · " + name, () => {
    const c = fullCart(patient, ["w1", "w2"]);
    for (const waiter of waiters) c.act(waiter, "wait");
    prepare(c);
    const before = lineOf(c);
    const rev = c.room.rev;
    assert.deepEqual(c.act(id, action), [refusal(c, id, action, reason)]);
    assert.deepEqual(lineOf(c), before, "거절된 행동은 줄을 바꾸지 않는다");
    assert.equal(c.room.rev, rev);
  });
}

const called = (c) => c.act("g3", "stand");
const exitRows = [
  [
    "줄에 선 손님이 스스로 나간다",
    (c) => c.act("w1", "unwait"),
    [{ kind: "unwaited", id: "w1", stool: null, why: "self" }],
    { waiting: ["w2"], held: [] },
  ],
  [
    "줄에 선 손님이 포장마차를 떠난다",
    (c) => c.feed({ type: "leave", id: "w1" }),
    [{ kind: "left", id: "w1", stool: null, name: "w1" }],
    { waiting: ["w2"], held: [] },
  ],
  [
    "불린 손님이 20초 안에 답하지 않는다",
    (c) => {
      called(c);
      assert.deepEqual(c.wait(callMs - 1), [], "20초가 되기 전에는 맡아 둔 그대로다");
      return c.wait(1);
    },
    [
      { kind: "unwaited", id: "w1", stool: 3, why: "expired" },
      { kind: "called", id: "w2", stool: 3, name: "w2" },
    ],
    { waiting: [], held: [[3, "w2"]] },
  ],
  [
    "답한 손님이 25초 안에 앉지 않는다",
    (c) => {
      called(c);
      c.act("w1", "accept", {}, callMs - 1);
      assert.deepEqual(c.wait(holdMs - 1), [], "답한 뒤 25초는 의자가 기다린다");
      return c.wait(1);
    },
    [
      { kind: "unwaited", id: "w1", stool: 3, why: "late" },
      { kind: "called", id: "w2", stool: 3, name: "w2" },
    ],
    { waiting: [], held: [[3, "w2"]] },
  ],
  [
    "불린 손님이 자리를 사양한다",
    (c) => (called(c), c.act("w1", "unwait")),
    [
      { kind: "unwaited", id: "w1", stool: 3, why: "self" },
      { kind: "called", id: "w2", stool: 3, name: "w2" },
    ],
    { waiting: [], held: [[3, "w2"]] },
  ],
  [
    "불린 손님이 포장마차를 떠난다",
    (c) => (called(c), c.feed({ type: "leave", id: "w1" })),
    [
      { kind: "left", id: "w1", stool: null, name: "w1" },
      { kind: "called", id: "w2", stool: 3, name: "w2" },
    ],
    { waiting: [], held: [[3, "w2"]] },
  ],
  [
    "불린 손님이 답하고 앉는다",
    (c) => (called(c), c.act("w1", "accept"), c.act("w1", "sit")),
    [{ kind: "sat", id: "w1", stool: 3 }],
    { waiting: ["w2"], held: [] },
  ],
];

for (const [name, leave, expected, after] of exitRows) {
  test("줄에서 나가는 길: " + name, () => {
    const c = fullCart(patient, ["w1", "w2"]);
    c.act("w1", "wait");
    c.act("w2", "wait");
    const events = leave(c).map(({ t, until, ...event }) => {
      assert.equal(t, c.now);
      if (event.kind === "called") assert.equal(until, c.now + callMs);
      return event;
    });
    assert.deepEqual(events, expected);
    assert.deepEqual(lineOf(c), after);
    if (c.guest("w1")?.stool !== null) return;
    assert.equal(
      c.act("w1", "wait")[0].place,
      after.waiting.length + 1,
      "줄에서 나간 손님은 맨 뒤에 다시 설 수 있다",
    );
  });
}

const jumpRows = [
  [
    "불린 손님 몫으로 비워 둔 의자에 새로 온 손님은 앉지 못한다",
    (c) => (c.act("w1", "wait"), c.act("g0", "stand")),
    ["n1", { stool: 0 }],
    { reason: "full", ahead: 1 },
  ],
  [
    "줄에 서 있는 손님도 제 차례 전에는 앉지 못한다",
    (c) => (c.act("w1", "wait"), c.act("w2", "wait"), c.act("g0", "stand")),
    ["w2", { stool: 0 }],
    { reason: "full", ahead: 1 },
  ],
  [
    "방금 일어선 손님도 줄이 있으면 도로 앉지 못한다",
    (c) => (c.act("w1", "wait"), c.act("w2", "wait"), c.act("g0", "stand")),
    ["g0", { stool: 0 }],
    { reason: "full", ahead: 2 },
  ],
  [
    "줄 선 손님의 연결이 끊겨 의자가 비어 있어도 줄 밖의 손님은 앉지 못한다",
    (c) => (c.act("w1", "wait"), c.feed({ type: "drop", id: "w1" }), c.act("g0", "stand")),
    ["n1", { stool: 0 }],
    { reason: "full", ahead: 1 },
  ],
  [
    "불린 손님도 포장마차에서 멀면 앉지 못한다",
    (c) => (c.act("w1", "wait"), c.act("g0", "stand"), c.walk("w1", 0, 12)),
    ["w1", { stool: 0 }],
    { reason: "far" },
  ],
  [
    "불린 손님은 어느 의자를 눌러도 맡아 둔 의자에 앉는다",
    (c) => (c.act("w1", "wait"), c.act("g3", "stand")),
    ["w1", { stool: 5 }],
    { stool: 3 },
  ],
  [
    "불린 손님은 답하지 않고 바로 앉아도 된다",
    (c) => (c.act("w1", "wait"), c.act("g3", "stand")),
    ["w1", {}],
    { stool: 3 },
  ],
  [
    "줄이 비었으면 맡아 둔 의자 말고 남은 빈 의자에는 바로 앉는다",
    (c) => (c.act("w1", "wait"), c.act("g0", "stand"), c.act("g1", "stand")),
    ["n1", { stool: 0 }],
    { stool: 1 },
  ],
];

for (const [name, prepare, [id, payload], expected] of jumpRows) {
  test("새치기: " + name, () => {
    const c = fullCart(patient, ["w1", "w2", "n1"]);
    prepare(c);
    const before = lineOf(c);
    const [event, ...rest] = c.act(id, "sit", payload);
    if (expected.reason) {
      assert.deepEqual(event, refusal(c, id, "sit", expected.reason, "ahead" in expected ? { ahead: expected.ahead } : {}));
      assert.deepEqual(rest, []);
      assert.equal(c.guest(id).stool, null);
      assert.deepEqual(lineOf(c), before);
      return;
    }
    assert.deepEqual(event, { kind: "sat", id, t: c.now, stool: expected.stool });
    assert.equal(c.view.stools[expected.stool], id);
    assert.ok(!c.view.held.some((hold) => hold.id === id), "앉으면 맡아 둔 표시는 사라진다");
    lineOf(c);
  });
}

const meal = { phase: "served", dish: "miso", remaining: 3 };
const comingBack = (c, stool, visit = meal) =>
  c.join("back", {
    at: { x: stoolSpots[stool].x, z: stoolSpots[stool].z, yaw: Math.PI },
    carry: { stool, visit },
  });
const standingBehind = (stool) => ({
  stool: null,
  x: stoolSpots[stool].x,
  z: world.stoolZ + 0.55,
  visit: { phase: "street", dish: "miso", remaining: fullBowl },
});
const restoreRows = [
  [
    "줄도 맡아 둔 의자도 없으면 제 의자에 앉아 이어 먹는다",
    (c) => c.feed({ type: "leave", id: "g2" }),
    ["joined", "sat"],
    { stool: 2, visit: meal },
  ],
  [
    "줄이 있으면 빈 의자가 났어도 서서 돌아온다",
    (c) => {
      c.act("w1", "wait");
      c.act("w2", "wait");
      c.feed({ type: "leave", id: "g2" });
    },
    ["joined", "refused"],
    standingBehind(2),
    2,
  ],
  [
    "줄 선 손님이 자리를 비운 사이 의자가 비어 있어도 서서 돌아온다",
    (c) => {
      c.act("w1", "wait");
      c.feed({ type: "drop", id: "w1" });
      c.feed({ type: "leave", id: "g2" });
    },
    ["joined", "refused"],
    standingBehind(2),
    1,
  ],
  [
    "줄은 비었어도 제 의자가 불린 손님 몫이면 옆의 빈 의자에 앉는다",
    (c) => {
      c.act("w1", "wait");
      c.feed({ type: "leave", id: "g2" });
      c.act("g3", "stand");
    },
    ["joined", "sat"],
    { stool: 3, visit: meal },
  ],
  [
    "빈 의자가 불린 손님 몫뿐이면 서서 돌아온다",
    (c) => {
      c.act("w1", "wait");
      c.feed({ type: "leave", id: "g2" });
    },
    ["joined", "refused"],
    standingBehind(2),
    1,
  ],
  [
    "의자가 모두 찼으면 줄이 없어도 서서 돌아온다",
    () => {},
    ["joined", "refused"],
    standingBehind(2),
    0,
  ],
];

for (const [name, prepare, expected, guest, ahead] of restoreRows) {
  test("돌아온 손님: " + name, () => {
    const c = fullCart(patient, ["w1", "w2"]);
    prepare(c);
    const before = lineOf(c);
    const events = comingBack(c, 2);
    assert.deepEqual(kinds(events), expected);
    assert.deepEqual(pick(c.guest("back"), Object.keys(guest)), guest);
    assert.deepEqual(lineOf(c), before, "돌아온 손님이 줄을 건드리지 않는다");
    if (guest.stool !== null) return;
    assert.deepEqual(
      events[1],
      refusal(c, "back", "sit", "full", { ahead, returning: true }),
      "서서 돌아온 까닭을 그 손님만 듣는다",
    );
    assert.deepEqual(
      c.act("back", "wait")[0],
      { kind: "waited", id: "back", t: c.now, place: before.waiting.length + 1 },
      "서서 돌아온 손님은 줄 맨 뒤에 설 수 있다",
    );
  });
}

test("돌아온 손님: 서서 돌아오면 남기고 간 그릇은 자리에 남아, 불린 손님이 앉을 때 치워진다", () => {
  const c = cart(patient);
  c.serve("eater", "miso", 2);
  for (const stool of [0, 1, 3, 4, 5]) c.arrive("g" + stool, stool);
  c.join("w1");
  c.walk("w1", 2.1, 3);
  c.act("w1", "wait");
  c.act("eater", "eat", {}, defaultRules.biteMs);
  c.feed({ type: "leave", id: "eater" });
  assert.deepEqual(lineOf(c), { waiting: [], held: [[2, "w1"]] });

  comingBack(c, 2, { phase: "served", dish: "miso", remaining: 4 });
  assert.equal(c.guest("back").stool, null);
  assert.deepEqual(
    c.view.left.map(({ stool, dish, remaining }) => [stool, dish, remaining]),
    [[2, "miso", 4]],
  );
  assert.deepEqual(kinds(c.act("w1", "sit")), ["sat", "cleared"]);
  assert.deepEqual(c.view.left, []);
});

test("끊긴 손님: 불린 손님의 연결이 끊기면 곧바로 부름을 잃고, 줄 맨 앞에서 돌아오기를 기다린다", () => {
  const c = fullCart(patient, ["w1", "w2", "w3"]);
  for (const id of ["w1", "w2", "w3"]) c.act(id, "wait");
  c.act("g3", "stand");
  assert.deepEqual(lineOf(c), { waiting: ["w2", "w3"], held: [[3, "w1"]] });

  assert.deepEqual(c.feed({ type: "drop", id: "w1" }), [
    { kind: "uncalled", id: "w1", t: c.now, stool: 3, why: "dropped" },
    { kind: "called", id: "w2", t: c.now, stool: 3, until: c.now + callMs, name: "w2" },
  ]);
  assert.deepEqual(lineOf(c), { waiting: ["w1", "w3"], held: [[3, "w2"]] });
  assert.deepEqual(c.feed({ type: "drop", id: "w1" }), [], "끊겼다는 말을 두 번 들어도 같다");

  assert.deepEqual(kinds(c.act("g4", "stand"), "w3"), ["called"], "자리에 없는 손님은 건너뛰어 부른다");
  assert.deepEqual(lineOf(c), { waiting: ["w1"], held: [[3, "w2"], [4, "w3"]] });
  assert.deepEqual(kinds(c.act("g5", "stand")), ["stood"], "남은 손님이 없는 동안에는 아무도 부르지 않는다");
  assert.equal(c.act("g5", "sit")[0].reason, "full", "그사이에도 그 의자는 줄의 것이다");

  assert.deepEqual(c.feed({ type: "back", id: "w1" }), [
    { kind: "called", id: "w1", t: c.now, stool: 5, until: c.now + callMs, name: "w1" },
  ]);
  assert.deepEqual(lineOf(c).waiting, []);
});

test("끊긴 손님: 답하고 걸어오던 손님도 끊기면 부름을 잃는다", () => {
  const c = fullCart(patient, ["w1"]);
  c.act("w1", "wait");
  c.act("g0", "stand");
  c.act("w1", "accept");
  assert.deepEqual(kinds(c.feed({ type: "drop", id: "w1" })), ["uncalled"]);
  assert.deepEqual(lineOf(c), { waiting: ["w1"], held: [] });
  assert.deepEqual(c.wait(callMs + holdMs), [], "잃은 부름은 다시 끝나지 않는다");
});

test("끊긴 손님: 줄에 선 손님은 기다려 주는 동안 차례를 지키고, 그 시간이 지나 방을 떠나면 잃는다", () => {
  const c = fullCart(patient, ["w1", "w2"]);
  c.act("w1", "wait");
  c.act("w2", "wait");
  assert.deepEqual(c.feed({ type: "drop", id: "w1" }), []);
  assert.deepEqual(c.wait(19000), []);
  assert.deepEqual(lineOf(c).waiting, ["w1", "w2"], "끊긴 동안에도 차례는 그대로다");

  assert.deepEqual(kinds(c.feed({ type: "leave", id: "w1" })), ["left"]);
  assert.deepEqual(lineOf(c), { waiting: ["w2"], held: [] });
  assert.deepEqual(kinds(c.act("g1", "stand"), "w2"), ["called"]);
});

const stayRows = [
  [
    "주문하지 않고 앉아 있는 손님",
    (c) => {
      c.arrive("s", 5);
      return c.now - defaultRules.greetMs;
    },
    defaultRules.idleAskMs,
    defaultRules.idleStandMs,
    "idle",
    [],
  ],
  [
    "다 먹고 앉아 있는 손님",
    (c) => {
      c.serve("s", "tantan", 5);
      c.eat("s", fullBowl);
      return c.now;
    },
    defaultRules.doneAskMs,
    defaultRules.doneStandMs,
    "done",
    [[5, "tantan", 0]],
  ],
];

/** Five guests at their bowls, who are never asked for their stools, and a guest `w` on their feet. */
function busyCart(rules) {
  const c = cart(rules);
  for (let stool = 0; stool < 5; stool += 1) c.serve("e" + stool, "shoyu", stool);
  c.join("w");
  c.walk("w", 2.1, 3);
  return c;
}

for (const [name, prepare, askMs, standMs, why, bowls] of stayRows) {
  test(`자리 부탁: ${name}은 기다리는 손님이 있으면 ${askMs / second}초 뒤 부탁을 듣고 ${standMs / second}초 뒤 일으켜진다`, () => {
    assert.deepEqual([askMs, standMs], why === "idle" ? [60000, 30000] : [60000, 60000]);
    const c = busyCart();
    const rested = prepare(c);
    assert.deepEqual(kinds(c.act("w", "wait")), ["waited"]);
    assert.deepEqual(c.wait(askMs - (c.now - rested) - 1), []);
    assert.deepEqual(c.wait(1), [
      { kind: "asked", id: "s", t: c.now, stool: 5, why, until: c.now + standMs },
    ]);
    assert.deepEqual(c.wait(standMs - 1), []);
    assert.deepEqual(c.wait(1), [
      { kind: "stood", id: "s", t: c.now, stool: 5, by: "owner", why },
      { kind: "called", id: "w", t: c.now, stool: 5, until: c.now + callMs, name: "w" },
    ]);
    assert.deepEqual(pick(c.guest("s"), ["stool", "z"]), { stool: null, z: world.stoolZ + 0.55 });
    assert.equal(c.guest("s").visit.phase, "street");
    assert.deepEqual(
      c.view.left.map(({ stool, dish, remaining }) => [stool, dish, remaining]),
      bowls,
    );
    assert.equal(c.act("s", "sit")[0].reason, "full", "일으켜진 손님이 도로 앉지는 못한다");
    assert.deepEqual(kinds(c.act("s", "wait")), ["waited"], "다시 앉으려면 줄을 선다");
  });

  test(`자리 부탁: ${name}도 기다리는 손님이 없으면 그대로 둔다`, () => {
    const c = busyCart();
    prepare(c);
    assert.deepEqual(c.wait(10 * minute), []);
    assert.deepEqual(c.act("w", "wait").map(({ kind, id }) => [kind, id]), [
      ["waited", "w"],
      ["asked", "s"],
    ], "오래 앉아 있던 손님은 줄이 생기는 대로 부탁을 듣는다");
    assert.deepEqual(kinds(c.act("w", "unwait")), ["unwaited"]);
    assert.deepEqual(c.wait(10 * minute), [], "줄이 사라지면 부탁도 없던 일이 된다");
    assert.equal(c.guest("s").stool, 5);

    assert.deepEqual(kinds(c.act("w", "wait")), ["waited", "asked"]);
    assert.deepEqual(c.wait(standMs - 1), [], "다시 부탁하면 시간도 처음부터 다시 준다");
    assert.deepEqual(kinds(c.wait(1)), ["stood", "called"]);
  });
}

test("자리 부탁: 라멘을 기다리거나 먹고 있는 손님은 줄이 길어도 일으키지 않는다", () => {
  const c = busyCart();
  c.serve("s", "miso", 5);
  c.act("w", "wait");
  assert.deepEqual(c.wait(30 * minute), []);
  assert.ok(c.view.stools.every((holder) => holder !== null));

  c.act("s", "stand");
  c.act("w", "sit");
  assert.deepEqual(kinds(c.act("w", "order")), ["ordered", "cooking"]);
  assert.deepEqual(kinds(c.act("s", "wait")), ["waited"]);
  assert.deepEqual(
    kinds(c.wait(5 * minute)),
    ["serving", "served"],
    "주문해 둔 손님도 라멘이 나올 때까지, 나온 뒤에도 그대로다",
  );
  assert.equal(c.guest("w").stool, 5);
});

test("자리 부탁: 부탁을 듣고 주문한 손님은 일으키지 않는다", () => {
  const c = busyCart();
  c.arrive("s", 5);
  c.act("w", "wait");
  assert.deepEqual(kinds(c.wait(defaultRules.idleAskMs)), ["asked"]);
  assert.deepEqual(kinds(c.act("s", "order")), ["ordered", "cooking"]);
  assert.deepEqual(kinds(c.wait(10 * minute)), ["serving", "served"]);
  assert.equal(c.guest("s").stool, 5);
});

test("자리 부탁: 기다리는 손님 수만큼만, 오래 앉은 손님부터 한 사람씩 부탁한다", () => {
  const { idleAskMs, idleStandMs, newsHoldMs } = defaultRules;
  const brief = (events) => events.map(({ kind, id }) => [kind, id]);
  const one = fullCart(undefined, ["w1"]);
  one.wait(idleAskMs);
  assert.deepEqual(brief(one.act("w1", "wait")), [
    ["waited", "w1"],
    ["asked", "g0"],
  ]);
  assert.deepEqual(one.wait(idleStandMs - 1), [], "한 손님이 기다리면 한 손님에게만 부탁한다");
  assert.deepEqual(brief(one.wait(1)), [
    ["stood", "g0"],
    ["called", "w1"],
  ]);
  assert.deepEqual(brief(one.wait(10 * minute)), [["unwaited", "w1"]], "줄이 비면 더는 부탁하지 않는다");
  assert.deepEqual(one.view.stools, [null, "g1", "g2", "g3", "g4", "g5"]);

  const two = fullCart(undefined, ["w1", "w2"]);
  two.wait(idleAskMs);
  assert.deepEqual(brief(two.act("w1", "wait")), [
    ["waited", "w1"],
    ["asked", "g0"],
  ]);
  assert.deepEqual(brief(two.act("w2", "wait")), [["waited", "w2"]]);
  assert.deepEqual(two.wait(newsHoldMs - 1), [], "앞의 말이 끝난 뒤에 다음 손님에게 부탁한다");
  assert.deepEqual(brief(two.wait(1)), [["asked", "g1"]]);
  assert.deepEqual(two.wait(idleStandMs - newsHoldMs - 1), [], "두 손님이 기다리면 두 손님에게만 부탁한다");
  assert.deepEqual(brief(two.wait(1)), [
    ["stood", "g0"],
    ["called", "w1"],
  ]);
  assert.deepEqual(brief(two.act("w2", "unwait")), [["unwaited", "w2"]]);
  assert.deepEqual(brief(two.wait(10 * minute)), [["unwaited", "w1"]], "줄이 비면 부탁받은 손님도 그대로 앉아 있다");
  assert.deepEqual(two.view.stools, [null, "g1", "g2", "g3", "g4", "g5"]);
});

test("자리 부탁: 일으킬 시간에 다른 의자가 나면 기다리던 손님은 그 의자로 불리고, 부탁받은 손님은 그대로 앉아 있다", () => {
  const c = busyCart();
  c.arrive("s", 5);
  c.act("w", "wait");
  assert.deepEqual(kinds(c.wait(defaultRules.idleAskMs)), ["asked"]);
  assert.deepEqual(
    c.act("e0", "stand", {}, defaultRules.idleStandMs).map(({ kind, id, stool, by }) => [kind, id, stool, by]),
    [
      ["stood", "e0", 0, undefined],
      ["called", "w", 0, undefined],
    ],
  );
  assert.equal(c.guest("s").stool, 5);
  assert.deepEqual(
    kinds(c.wait(10 * minute)),
    ["unwaited", "cleared"],
    "부탁은 없던 일이 되어, 부름이 끝나고 빈 그릇이 치워질 뿐 아무도 일으켜지지 않는다",
  );
  assert.equal(c.guest("s").stool, 5);
});

test("자리 부탁: 기다리는 손님이 자리를 비운 동안에는 부탁하지 않고, 돌아오면 한다", () => {
  const c = busyCart();
  c.arrive("s", 5);
  c.act("w", "wait");
  c.feed({ type: "drop", id: "w" });
  assert.deepEqual(c.wait(10 * minute), []);
  assert.deepEqual(kinds(c.feed({ type: "back", id: "w" })), ["asked"]);
  c.feed({ type: "drop", id: "w" }, defaultRules.idleStandMs - 1);
  assert.deepEqual(c.wait(10 * minute), [], "앉힐 손님이 없는데 일으키지 않는다");
  assert.equal(c.guest("s").stool, 5);
});

test("한 그릇 더: 기다리는 손님이 있는 동안에는 거절된다", () => {
  const c = busyCart(patient);
  c.serve("s", "miso", 5);
  c.eat("s", fullBowl);
  c.act("w", "wait");
  assert.deepEqual(c.act("s", "again"), [refusal(c, "s", "again", "waiting")]);
  assert.equal(c.guest("s").visit.phase, "finished");
  c.act("w", "unwait");
  assert.deepEqual(c.act("s", "again"), []);
  assert.equal(c.guest("s").visit.phase, "menu");
});

const addressRows = [
  ["같은 주소에서 셋까지는 줄을 선다", ["a", "a"], "a", null],
  ["같은 주소의 네 번째 손님은 줄을 서지 못한다", ["a", "a", "a"], "a", "address"],
  ["다른 주소의 손님은 그대로 줄을 선다", ["a", "a", "a"], "b", null],
  ["주소를 모르는 손님은 세지 않는다", [null, null, null, null], null, null],
  ["주소를 모르는 손님이 많아도 아는 주소는 따로 센다", [null, null, null, "a"], "a", null],
];

for (const [name, inLine, from, reason] of addressRows) {
  test("줄: 한 주소에 세 자리 · " + name, () => {
    const ids = inLine.map((_, n) => "w" + n);
    const c = fullCart(patient, [...ids, "last"]);
    inLine.forEach((address, n) => c.act(ids[n], "wait", { from: address ?? undefined }));
    const [event] = c.act("last", "wait", { from: from ?? undefined });
    assert.deepEqual(
      event,
      reason
        ? refusal(c, "last", "wait", reason)
        : { kind: "waited", id: "last", t: c.now, place: inLine.length + 1 },
    );
  });
}

test("줄: 한 주소에 세 자리 · 불린 손님도 자리로 세고, 한 손님이 나가면 다시 설 수 있다", () => {
  const c = fullCart(patient, ["w0", "w1", "w2", "last"]);
  for (const id of ["w0", "w1", "w2"]) c.act(id, "wait", { from: "a" });
  c.act("g0", "stand");
  assert.deepEqual(lineOf(c), { waiting: ["w1", "w2"], held: [[0, "w0"]] });
  assert.equal(c.act("last", "wait", { from: "a" })[0].reason, "address");
  c.act("w0", "sit");
  assert.equal(c.act("last", "wait", { from: "a" })[0].place, 3);
  assert.equal(defaultRules.waitPerAddress, 3);
  assert.ok(!JSON.stringify(c.view).includes('"from"'), "주소는 방 밖으로 나가지 않는다");
});

test("줄이 있는 동안에는 다른 포장마차의 그릇을 가져다 놓지 않는다", () => {
  const c = cart({ ...patient, capacity: 3 });
  c.join("a");
  c.join("b");
  c.feed({ type: "away", dish: "miso", at: c.now - minute, stool: 1 });
  assert.equal(c.view.left.length, 1, "아무도 앉지 않고 줄도 없으면 놓인다");
  const d = fullCart(patient, ["w1"]);
  d.act("w1", "wait");
  for (let stool = 1; stool < 6; stool += 1) d.feed({ type: "leave", id: "g" + stool });
  d.feed({ type: "leave", id: "g0" });
  assert.deepEqual(lineOf(d), { waiting: [], held: [[1, "w1"]] });
  d.feed({ type: "away", dish: "miso", at: d.now - minute, stool: 4 });
  assert.deepEqual(d.view.left, [], "불린 손님이 지켜보는 빈 포장마차에 그릇이 생기지 않는다");
});

test("다른 포장마차에서 건너온 손님은 골목 어귀에, 인사가 닿지 않는 곳에 선다", () => {
  const c = cart();
  for (let n = 0; n < 8; n += 1)
    assert.deepEqual(kinds(c.join("m" + n, { mouth: true })), ["joined"]);
  const { guests } = c.view;
  const { alleyRun, greetRadius, spawnZ } = world;
  for (const [n, a] of guests.entries()) {
    assert.ok(a.x > alleyRun.minX + 0.9 && a.x < alleyRun.maxX - 0.9, a.id);
    assert.ok(a.z > alleyRun.minZ + 1 && a.z < 10, "골목 끝이 아니라 어귀다");
    assert.ok(a.z < spawnZ[0]);
    assert.ok(Math.hypot(a.x, a.z) > greetRadius, "걸어 들어올 때 인사를 받는다");
    assert.ok(Math.abs(a.yaw - Math.PI) < 0.001, "포장마차를 보고 선다");
    for (const b of guests.slice(n + 1))
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.8, `${a.id}와 ${b.id}`);
  }
  assert.deepEqual(kinds(c.walk("m0", 0, 2)), ["greeted"]);
});

test("혼자 도는 방에는 줄이 없다: 빈 방의 줄과 맡아 둔 의자는 비어 있고, 혼자서는 줄을 설 수 없다", () => {
  assert.deepEqual(pick(snapshot(createRoom()), ["waiting", "held"]), { waiting: [], held: [] });
  const c = cart();
  c.join("solo");
  assert.deepEqual(c.act("solo", "wait"), [refusal(c, "solo", "wait", "free")]);
  c.serve("solo2", "miso", 1);
  c.eat("solo2", fullBowl);
  assert.deepEqual(c.wait(30 * minute).filter(({ kind }) => kind !== "cleared"), [], "혼자 오래 앉아 있어도 일으키지 않는다");
  assert.deepEqual(c.act("solo2", "again"), []);
});
