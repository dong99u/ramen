import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { connect } from "node:net";
import { createServer as createTlsServer } from "node:tls";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { WebSocket } from "ws";
import { attachRoom } from "../room.js";
import { dishIds, fullBowl } from "../shared/dishes.js";
import { phrases, stoolSpots } from "../shared/room-core.js";
import { closeCodes, tickHz } from "../shared/protocol.js";
import { LINE, lineSlot } from "../shared/line.js";

const quiet = { newsMs: 600000, mealNewsMs: 600000 };
const fast = {
  cookMs: 120,
  serveMs: 40,
  greetMs: 40,
  biteMs: 30,
  sayMs: 20,
  ...quiet,
};
const steady = { ...fast, cookMs: 250, serveMs: 250 };
/** A cart that takes no more guests than it has stools, as every cart once did. */
const six = (rules = fast) => ({ ...rules, capacity: 6 });

let serial = 0;
const freshToken = () => "test-token-" + String(++serial).padStart(8, "0");

function guest(url, options = {}) {
  const { room, name = "손님", look, token = freshToken(), hello = true } = options;
  const ws = new WebSocket(url + (room ? "?room=" + room : ""), options.socket);
  const waiters = new Set();
  const g = {
    ws,
    token,
    id: null,
    room: null,
    welcome: null,
    state: null,
    states: 0,
    alley: null,
    alleys: [],
    events: [],
    trail: [],
    errors: [],
    pongs: new Set(),
    closed: null,
    refusal: null,
  };
  const wake = () => {
    for (const check of [...waiters]) check();
  };
  const onMessage = {
    welcome(msg) {
      Object.assign(g, {
        id: msg.id,
        room: msg.room,
        welcome: msg,
        state: msg.state,
        alley: msg.alley,
      });
    },
    alley(msg) {
      g.alley = msg.alley;
      g.alleys.push(msg.alley);
    },
    state(msg) {
      g.state = msg.state;
      g.states += 1;
    },
    event(msg) {
      g.events.push(msg.event);
      g.trail.push({ event: msg.event, state: g.state });
    },
    error: (msg) => g.errors.push(msg.code),
    pong: (msg) => g.pongs.add(msg.t),
  };
  ws.on("message", (raw) => {
    const msg = JSON.parse(raw);
    onMessage[msg.type](msg);
    wake();
  });
  ws.on("close", (code) => {
    g.closed = code;
    wake();
  });
  const refused = new Promise((resolve, reject) => {
    ws.on("unexpected-response", (request, response) => {
      g.refusal = response.statusCode;
      request.destroy();
      wake();
      reject(Error("연결 거절 " + response.statusCode));
    });
  });
  refused.catch(() => {});
  ws.on("error", () => {});

  g.until = (predicate, label, ms = 4000) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiters.delete(check);
        reject(Error("기다리다 시간 초과: " + label));
      }, ms);
      function check() {
        const value = predicate(g);
        if (!value) return;
        clearTimeout(timer);
        waiters.delete(check);
        resolve(value);
      }
      waiters.add(check);
      check();
    });
  g.send = (msg) => ws.send(typeof msg === "string" ? msg : JSON.stringify(msg));
  g.act = (action, extra) => g.send({ type: "act", action, ...extra });
  g.of = (kind, id = g.id) =>
    g.events.filter((event) => event.kind === kind && event.id === id);
  g.event = (kind, id = g.id, count = 1) =>
    g.until(() => g.of(kind, id)[count - 1], `${kind} ×${count}`);
  g.seen = (id = g.id) => g.state.guests.find((entry) => entry.id === id);
  g.roundtrip = () => {
    const t = ++serial;
    g.send({ type: "ping", t });
    return g.until(() => g.pongs.has(t), "pong");
  };
  g.walk = (x, z) => g.send({ type: "move", x, z, yaw: Math.PI, moving: false });
  g.sit = async (stool) => {
    g.walk(stoolSpots[stool].x, 2);
    g.act("sit", { stool });
    return g.event("sat");
  };
  g.eatAll = async () => {
    const before = g.of("bite").length;
    for (let bite = 1; bite <= fullBowl; bite += 1) {
      g.act("eat");
      await g.event("bite", g.id, before + bite);
      await sleep(fast.biteMs + 8);
    }
  };
  g.ready = Promise.race([once(ws, "open"), refused]).then(() => {
    if (!hello) return g;
    g.send({ type: "hello", token, name, look, ...options.extra });
    return g.until(() => g.welcome && g, "welcome");
  });
  g.ready.catch(() => {});
  return g;
}

async function openCart(t, options = {}) {
  const server = createServer();
  const rooms = attachRoom(server, { rules: fast, graceMs: 0, ...options });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  const url = `ws://127.0.0.1:${port}/room`;
  const guests = [];
  t.after(() => {
    for (const g of guests) g.ws.terminate();
    rooms.shutdown();
    server.close();
  });
  const dial = (guestOptions) => {
    const g = guest(guestOptions?.url ?? url, guestOptions);
    guests.push(g);
    return g;
  };
  return {
    server,
    rooms,
    port,
    url,
    dial,
    enter: (guestOptions) => dial(guestOptions).ready,
    settle: async (...list) => {
      for (const g of list) await g.roundtrip();
    },
  };
}

const kindsOf = (watcher, id) =>
  watcher.events
    .filter((event) => event.id === id && event.kind !== "refused")
    .map((event) => event.kind);

test("여섯 손님이 한 포장마차에서 서로 앉고, 주문하고, 먹는 모습을 보고, 정원이 여섯이면 일곱 번째는 다른 방으로 보내지 않고 돌려보낸다", async (t) => {
  const cart = await openCart(t, { rules: six() });
  const guests = [];
  for (let n = 0; n < 6; n += 1)
    guests.push(await cart.enter({ name: "손님" + (n + 1) }));

  assert.equal(new Set(guests.map((g) => g.room)).size, 1, "모두 같은 방");
  assert.equal(new Set(guests.map((g) => g.id)).size, 6);
  assert.deepEqual(
    guests[5].state.guests.map((entry) => entry.name),
    ["손님1", "손님2", "손님3", "손님4", "손님5", "손님6"],
  );
  assert.equal(guests[5].state.guests[5].visit.phase, "street");

  await Promise.all(
    guests.map(async (g, n) => {
      await g.sit(n);
      g.act("choose", { dish: dishIds[n % dishIds.length] });
      g.act("order");
      await g.event("served");
      await g.eatAll();
      await g.event("finished");
    }),
  );
  await cart.settle(...guests, ...guests);

  for (const watcher of guests) {
    assert.deepEqual(
      watcher.state.stools,
      guests.map((g) => g.id),
      "의자마다 누가 앉았는지 모두가 같게 본다",
    );
    for (const [n, actor] of guests.entries()) {
      const dish = dishIds[n % dishIds.length];
      assert.deepEqual(
        kindsOf(watcher, actor.id).filter((kind) => kind !== "joined"),
        [
          "greeted",
          "sat",
          "ordered",
          "cooking",
          "serving",
          "served",
          ...Array(fullBowl).fill("bite"),
          "finished",
        ],
        `${watcher.welcome.id}가 본 ${actor.id}`,
      );
      assert.deepEqual(watcher.of("sat", actor.id)[0].stool, n);
      assert.deepEqual(
        watcher.of("served", actor.id).map(({ dish, stool }) => ({ dish, stool })),
        [{ dish, stool: n }],
      );
      assert.deepEqual(
        watcher.of("bite", actor.id).map(({ remaining, sip }) => [remaining, sip]),
        [
          [4, false],
          [3, false],
          [2, false],
          [1, false],
          [0, true],
        ],
      );
      assert.deepEqual(watcher.seen(actor.id).visit, {
        phase: "finished",
        dish,
        remaining: 0,
      });
      assert.equal(watcher.seen(actor.id).stool, n);
    }
    const order = (kind) =>
      watcher.events.filter((event) => event.kind === kind).map((event) => event.id);
    assert.deepEqual(order("cooking"), order("ordered"), "주문 순서대로 조리");
    assert.deepEqual(order("served"), order("ordered"));
    for (const { event, state } of watcher.trail.filter(
      (entry) => entry.event.kind === "sat",
    ))
      assert.equal(
        state.stools[event.stool],
        event.id,
        "이벤트가 도착했을 때 스냅숏은 이미 그 결과를 담고 있다",
      );
  }

  assert.equal(guests[0].room, "bambi", "코드 없이 온 손님은 모두 공개 방에 있다");
  for (const room of [undefined, "bambi-2", "bambi-3"]) {
    const late = cart.dial({ name: "늦은 손님", room });
    await late.until(() => late.closed !== null, "가득 찬 공개 방의 거절");
    assert.deepEqual(
      [late.welcome, late.errors, late.closed],
      [null, ["full"], closeCodes.full],
      (room ?? "코드 없이") + ": 가득 찬 공개 방은 옆에 방을 열지 않고 돌려보낸다",
    );
  }
  const seventh = await cart.enter({ name: "일곱째", room: "next-door" });
  assert.equal(seventh.room, "next-door", "초대 코드의 포장마차는 따로다");
  assert.equal(seventh.welcome.moved, false);
  assert.deepEqual(
    seventh.state.guests.map((entry) => entry.name),
    ["일곱째"],
  );
  assert.deepEqual(seventh.state.stools, Array(6).fill(null));

  const invited = cart.dial({ name: "초대", room: guests[0].room });
  await invited.until(() => invited.closed !== null, "가득 찬 포장마차의 거절");
  assert.deepEqual(
    [invited.welcome, invited.errors, invited.closed],
    [null, ["full"], closeCodes.full],
    "꽉 찬 방 초대장은 옆 방으로 보내지 않고 돌려보낸다",
  );

  await cart.settle(seventh, guests[0]);
  assert.equal(guests[0].state.guests.length, 6);
  assert.ok(guests[0].events.every((event) => event.id !== seventh.id));
  while (cart.rooms.stats().sockets > 7) await sleep(10);
  assert.deepEqual(cart.rooms.stats(), { rooms: 2, guests: 7, sockets: 7 });

  guests[2].ws.close();
  await guests[0].event("left", guests[2].id);
  const eighth = await cart.enter({ name: "여덟째" });
  assert.equal(eighth.room, guests[0].room, "자리가 나면 공개 방이 다시 받는다");
  assert.equal((await eighth.sit(0)).stool, 2, "빈 의자는 떠난 손님의 자리뿐");
});

test("앉은 손님이 옆자리를 보면 같은 포장마차의 모두가 그 시선을 받고, 일어서면 사라진다", async (t) => {
  const cart = await openCart(t);
  const [looker, neighbour, passerby] = await Promise.all(
    ["보는", "옆", "서"].map((name) => cart.enter({ room: "gaze", name })),
  );
  const other = await cart.enter({ room: "elsewhere" });
  await looker.sit(2);
  await neighbour.sit(3);
  const everyone = [looker, neighbour, passerby];
  const gazeSeen = (g) => g.seen(looker.id)?.gaze ?? null;
  const allSee = (wanted, label) =>
    Promise.all(
      everyone.map((g) =>
        g.until(() => JSON.stringify(gazeSeen(g)) === JSON.stringify(wanted), `${label} (${g.id})`),
      ),
    );

  await Promise.all(everyone.map((g) => g.event("sat", neighbour.id)));
  const eventsBefore = everyone.map((g) => g.events.length);
  looker.send({ type: "gaze", yaw: -12, pitch: 1 });
  await allSee([-12, 1], "오른쪽 옆자리 보기");
  assert.equal(neighbour.seen(neighbour.id).gaze, undefined, "보는 손님의 시선만 바뀐다");
  assert.equal(passerby.seen(neighbour.id).gaze, undefined);

  looker.send({ type: "gaze", yaw: 500, pitch: -500 });
  await allSee([12, -5], "목이 닿는 데까지만");
  looker.send({ type: "gaze", yaw: 1.5, pitch: 0 });
  await looker.until(() => looker.errors.includes("gaze"), "걸음 사이의 값은 거절");
  await cart.settle(...everyone);
  assert.deepEqual(gazeSeen(neighbour), [12, -5], "거절된 메시지는 시선을 바꾸지 않는다");

  passerby.send({ type: "gaze", yaw: 6, pitch: 0 });
  await cart.settle(...everyone);
  assert.equal(looker.seen(passerby.id).gaze, undefined, "서 있는 손님의 시선은 실리지 않는다");

  looker.send({ type: "gaze", yaw: 0, pitch: 0 });
  await allSee(null, "정면으로 돌아옴");
  looker.send({ type: "gaze", yaw: 9, pitch: 0 });
  await allSee([9, 0], "왼쪽 보기");
  looker.act("stand");
  await looker.event("stood");
  await allSee(null, "일어서면 사라짐");
  assert.deepEqual(
    everyone.map((g, n) => g.events.slice(eventsBefore[n]).map((event) => event.kind)),
    [["stood"], ["stood"], ["stood"]],
    "시선은 이벤트로 오지 않는다",
  );
  await cart.settle(other);
  assert.ok(other.state.guests.every((entry) => entry.gaze === undefined), "다른 포장마차에는 가지 않는다");
});

test("방 코드가 다르면 서로 보이지 않고, 빈 방은 사라진다", async (t) => {
  const cart = await openCart(t);
  const a = await cart.enter({ name: "가", room: "alpha" });
  const b = await cart.enter({ name: "나", room: "beta" });
  const c = await cart.enter({ name: "다", room: "ALPHA" });
  assert.deepEqual([a.room, b.room, c.room], ["alpha", "beta", "alpha"]);
  assert.equal(a.welcome.moved, false);

  const joined = await a.event("joined", c.id);
  assert.equal(joined.name, "다");
  await a.until(() => a.state.guests.length === 2, "둘이 보인다");

  await c.sit(3);
  c.send({ type: "say", phrase: 1 });
  const said = await a.event("said", c.id);
  assert.equal(said.text, phrases[1]);
  assert.equal(said.phrase, 1);
  await a.event("sat", c.id);

  await cart.settle(a, c, b);
  assert.deepEqual(
    b.state.guests.map((entry) => entry.id),
    [b.id],
  );
  assert.deepEqual(kindsOf(b, c.id), []);
  assert.deepEqual(b.state.stools, Array(6).fill(null));

  const open = await cart.enter({ name: "라" });
  assert.ok(!["alpha", "beta"].includes(open.room), "코드 방은 공개 방으로 쓰이지 않는다");
  assert.match(open.room, /^[a-z0-9-]{1,24}$/);
  assert.equal(cart.rooms.stats().rooms, 3);

  for (const code of ["bad code!", "한글방", "a".repeat(25), "a/b"]) {
    const stray = cart.dial({ room: encodeURIComponent(code), hello: false });
    await stray.until(() => stray.refusal, "거절 " + code);
    assert.equal(stray.refusal, 400);
  }

  for (const g of [a, b, c, open]) g.ws.close();
  for (let wait = 0; wait < 100 && cart.rooms.stats().rooms > 0; wait += 1)
    await sleep(10);
  assert.deepEqual(cart.rooms.stats(), { rooms: 0, guests: 0, sockets: 0 });

  const later = await cart.enter({ room: "alpha" });
  assert.equal(later.state.guests.length, 1, "다시 만든 방은 비어 있다");
});

const dropPhases = {
  async street() {},
  async menu(actor) {
    await actor.sit(2);
  },
  async queued(actor, watcher) {
    await actor.sit(2);
    watcher.act("order");
    await watcher.event("cooking");
    actor.act("order");
    await actor.event("ordered");
  },
  async cooking(actor, watcher) {
    await actor.sit(2);
    actor.act("order");
    await actor.event("cooking");
    watcher.act("order");
    await watcher.event("ordered");
  },
  async serving(actor, watcher) {
    await actor.sit(2);
    actor.act("order");
    watcher.act("order");
    await actor.event("serving");
  },
  async served(actor) {
    await actor.sit(2);
    actor.act("order");
    await actor.event("served");
    actor.act("eat");
    await actor.event("bite");
  },
  async finished(actor) {
    await actor.sit(2);
    actor.act("order");
    await actor.event("served");
    await actor.eatAll();
  },
};

for (const [phase, prepare] of Object.entries(dropPhases)) {
  test(`${phase} 단계에서 연결이 끊기면 남은 손님에게 의자와 주문이 비워져 보인다`, async (t) => {
    const cart = await openCart(t, { rules: steady });
    const watcher = await cart.enter({ name: "지켜봄" });
    await watcher.sit(5);
    const actor = await cart.enter({ name: "떠남" });
    await prepare(actor, watcher);
    const phaseSeen = actor.seen().visit.phase;
    const hadStool = phase === "street" ? null : 2;

    actor.ws.terminate();
    const left = await watcher.event("left", actor.id);
    assert.equal(left.stool, hadStool);
    await watcher.until(() => !watcher.seen(actor.id), "스냅숏에서 사라짐");
    assert.equal(watcher.state.stools[2], null);
    assert.ok(!watcher.state.queue.includes(actor.id));
    assert.notEqual(watcher.state.owner.guestId, actor.id);

    if (watcher.of("ordered").length > 0) {
      await watcher.event("served");
      assert.equal(watcher.seen().visit.phase, "served");
    }
    await sleep(steady.cookMs + steady.serveMs + 60);
    await cart.settle(watcher);
    const after = watcher.events.slice(watcher.events.indexOf(left) + 1);
    assert.ok(
      after.every((event) => event.id !== actor.id),
      `떠난 뒤에는 ${actor.id}의 소식이 없다 (${phaseSeen})`,
    );
    assert.equal(watcher.state.owner.mode, "idle");

    const newcomer = await cart.enter({ name: "새 손님" });
    assert.equal((await newcomer.sit(2)).stool, 2);
    assert.equal(cart.rooms.stats().guests, 2);
  });
}

test("엉터리 메시지와 너무 큰 메시지는 거절되고 방은 그대로다", async (t) => {
  const cart = await openCart(t, { messageBurst: 200 });
  const watcher = await cart.enter({ name: "지켜봄" });
  await watcher.sit(0);

  const stranger = await cart.dial({ hello: false }).ready;
  stranger.act("sit", { stool: 1 });
  await stranger.until(() => stranger.errors.includes("hello-first"), "hello-first");
  stranger.send({ type: "hello", token: "short" });
  await stranger.until(() => stranger.errors.includes("token"), "token");
  assert.equal(stranger.welcome, null);

  const actor = await cart.enter({ name: "장난꾸러기" });
  await cart.settle(actor, watcher);
  const quiet = { states: watcher.states, events: watcher.events.length };

  const garbage = [
    ["국물 주세요", "json"],
    ["{", "json"],
    ["null", "shape"],
    ["[1,2,3]", "shape"],
    [{ type: "fly" }, "type"],
    [{ type: "join", id: watcher.id }, "type"],
    [{ type: "leave", id: watcher.id }, "type"],
    [{ type: "act", action: "serve" }, "action"],
    [{ type: "act", action: "sit", stool: 99 }, "stool"],
    [{ type: "act", action: "choose", dish: "pizza" }, "dish"],
    [{ type: "move", x: "1", z: 2, yaw: 0, moving: true }, "position"],
    ['{"type":"move","x":1e999,"z":0,"yaw":0,"moving":true}', "position"],
    [{ type: "say", phrase: 99 }, "phrase"],
    [{ type: "hello", token: actor.token }, "already-here"],
  ];
  for (const [message, code] of garbage) {
    const before = actor.errors.length;
    actor.send(message);
    await actor.until(() => actor.errors.length > before, "오류 " + code);
    assert.equal(actor.errors.at(-1), code, JSON.stringify(message));
  }
  actor.ws.send(Buffer.from([0xff, 0x00, 0xfe]));
  await actor.until(() => actor.errors.at(-1) === "json" && actor.errors.length > garbage.length, "binary");

  actor.act("eat");
  actor.act("order");
  const refused = await actor.event("refused", actor.id, 2);
  assert.equal(refused.reason, "phase");
  await cart.settle(actor, watcher);
  assert.deepEqual(
    { states: watcher.states, events: watcher.events.length },
    quiet,
    "거절된 메시지는 다른 손님에게 아무것도 보내지 않는다",
  );
  assert.equal(watcher.state.guests.length, 2);
  assert.equal(actor.closed, null, "엉터리 메시지 몇 개로 쫓겨나지는 않는다");
  assert.equal((await actor.sit(1)).stool, 1);

  actor.send(JSON.stringify({ type: "say", phrase: 0, pad: "국".repeat(2000) }));
  await actor.until(() => actor.closed !== null, "큰 메시지로 연결 종료");
  assert.equal(actor.closed, closeCodes.tooBig);
  const left = await watcher.event("left", actor.id);
  assert.equal(left.stool, 1);
  assert.deepEqual(kindsOf(watcher, actor.id), ["joined", "greeted", "sat", "left"]);
  assert.equal(watcher.state.stools[1], null);
  await watcher.roundtrip();
  assert.equal(watcher.closed, null);
});

test("인사 없이 머무는 소켓과 메시지를 쏟아붓는 소켓은 끊긴다", async (t) => {
  const cart = await openCart(t, {
    helloMs: 80,
    messagesPerSecond: 20,
    messageBurst: 20,
    strikes: 40,
  });
  const watcher = await cart.enter({ name: "지켜봄" });

  const silent = await cart.dial({ hello: false }).ready;
  await silent.until(() => silent.closed !== null, "hello 시간 초과");
  assert.equal(silent.closed, closeCodes.helloTimeout);

  const flooder = await cart.enter({ name: "도배" });
  await watcher.event("joined", flooder.id);
  const statesBefore = watcher.states;
  for (let n = 0; n < 300; n += 1) flooder.send({ type: "say", phrase: n % 3 });
  await flooder.until(() => flooder.closed !== null, "도배로 연결 종료");
  assert.equal(flooder.closed, closeCodes.flood);
  assert.ok(flooder.errors.includes("slow-down"));
  await watcher.event("left", flooder.id);
  const heard = watcher.of("said", flooder.id).length;
  assert.ok(heard >= 1 && heard <= 20, "들린 인사말 " + heard);
  assert.ok(watcher.states - statesBefore <= 2);
  assert.equal(watcher.closed, null);
});

test("끊긴 손님은 잠시 자리를 지키다가 같은 토큰으로 돌아오면 그대로 이어간다", async (t) => {
  // The owner cooks and serves on the test's clock. The bowl is not ready until the room has seen the
  // socket go, however late that is on a busy machine: what the owner does before the room knows is sent
  // to the dead socket and is not kept for the guest who comes back. And it is not served until the
  // watcher has spoken.
  const clock = { at: null, skew: 0 };
  const cookMs = 60_000;
  const cart = await openCart(t, { rules: { ...steady, cookMs }, graceMs: 900, now: () => clock.at ?? Date.now() + clock.skew });
  const watcher = await cart.enter({ name: "지켜봄" });
  const first = await cart.enter({ name: "돌아올 손님", room: watcher.room });
  await first.sit(1);
  first.act("choose", { dish: "tantan" });
  first.act("order");
  const cooking = await first.event("cooking");

  first.ws.terminate();
  while (cart.rooms.stats().sockets > 1) await sleep(5);
  clock.at = cooking.t + cookMs;
  await watcher.event("serving", first.id);
  watcher.send({ type: "say", phrase: 3 });
  await watcher.event("said");
  clock.at += steady.serveMs;
  await watcher.event("served", first.id);
  Object.assign(clock, { at: null, skew: clock.at - Date.now() });
  assert.equal(watcher.state.stools[1], first.id, "끊긴 동안에도 자리가 남아 있다");
  assert.deepEqual(watcher.of("left", first.id), []);

  const back = await cart.enter({ token: first.token, name: "다른 이름" });
  assert.equal(back.welcome.resumed, true);
  assert.equal(back.id, first.id);
  assert.equal(back.room, first.room);
  assert.equal(back.seen().stool, 1);
  assert.equal(back.seen().name, "돌아올 손님");
  assert.deepEqual(back.seen().visit, { phase: "served", dish: "tantan", remaining: 5 });
  await back.roundtrip();
  assert.deepEqual(
    back.events.map((event) => [event.kind, event.id === first.id]),
    [
      ["serving", true],
      ["said", false],
      ["served", true],
    ],
    "끊긴 사이의 소식을 순서대로 다시 받는다",
  );
  const served = back.of("served")[0];
  assert.equal(served.dish, "tantan");
  back.act("eat");
  assert.equal((await watcher.event("bite", first.id)).remaining, 4);

  const twin = await cart.enter({ token: first.token });
  await back.until(() => back.closed !== null, "먼저 붙은 소켓 종료");
  assert.equal(back.closed, closeCodes.replaced);
  assert.equal(twin.id, first.id);
  assert.equal(twin.seen().visit.remaining, 4);
  await cart.settle(twin, watcher);
  assert.deepEqual(kindsOf(watcher, first.id).filter((kind) => kind === "joined" || kind === "left"), [
    "joined",
  ]);
  assert.equal(cart.rooms.stats().guests, 2);

  twin.ws.terminate();
  await sleep(300);
  assert.deepEqual(watcher.of("left", first.id), []);
  const left = await watcher.event("left", first.id);
  assert.equal(left.stool, 1);
  assert.equal(watcher.state.stools[1], null);

  const stranger = await cart.enter({ token: first.token, room: watcher.room });
  assert.equal(stranger.welcome.resumed, false, "기다림이 끝난 뒤에는 새 손님이다");
  assert.equal(stranger.seen().visit.phase, "street");
});

test("옆자리를 보다가 끊긴 손님은 자리를 지키는 동안 정면을 보고, 돌아오면 다시 본다", async (t) => {
  const cart = await openCart(t, { graceMs: 900 });
  const neighbour = await cart.enter({ name: "옆자리" });
  const looker = await cart.enter({ name: "보는 손님", room: neighbour.room });
  await looker.sit(2);
  await neighbour.sit(3);
  const seen = () => neighbour.seen(looker.id);
  looker.send({ type: "gaze", yaw: -12, pitch: 1 });
  await neighbour.until(() => String(seen().gaze) === "-12,1", "옆자리 보기");

  looker.ws.terminate();
  await neighbour.until(() => seen() && seen().gaze === undefined, "끊기자마자 정면", 400);
  assert.equal(neighbour.state.stools[2], looker.id, "자리는 남아 있다");
  assert.deepEqual(neighbour.of("left", looker.id), []);

  const back = await cart.enter({ token: looker.token });
  assert.equal(back.welcome.resumed, true);
  assert.equal(back.seen().gaze, undefined, "돌아온 손님도 방이 시선을 잊은 것을 안다");
  back.send({ type: "gaze", yaw: -12, pitch: 1 });
  await neighbour.until(() => String(seen().gaze) === "-12,1", "돌아와서 다시 보기");
});

test("적은 말은 같은 포장마차의 손님에게만, 다듬고 가린 글로 들린다", async (t) => {
  const cart = await openCart(t, { rules: { ...fast, capacity: 2 } });
  const a = await cart.enter({ name: "가", room: "alpha" });
  const b = await cart.enter({ name: "나", room: "alpha" });
  const next = await cart.enter({ name: "다", room: "alpha-2" });
  const other = await cart.enter({ name: "라", room: "beta" });
  assert.deepEqual(
    [a.room, b.room, next.room, other.room],
    ["alpha", "alpha", "alpha-2", "beta"],
    "같은 줄의 다음 포장마차와 다른 줄의 포장마차",
  );

  a.send({ type: "say", text: "  국물이\n진하네요\u200b 씨발 " });
  const heard = await b.event("said", a.id);
  assert.deepEqual(
    { ...heard, t: 0 },
    { kind: "said", id: a.id, t: 0, phrase: null, text: "국물이 진하네요 **" },
  );
  assert.deepEqual(await a.event("said"), heard, "말한 손님도 같은 글을 본다");

  a.send({ type: "say", text: " \u200b\u3164 " });
  await a.until(() => a.errors.at(-1) === "empty", "빈 말 거절");
  a.send({ type: "say", phrase: 1 });
  assert.equal((await b.event("said", a.id, 2)).text, phrases[1], "인사말은 예전 메시지 그대로 나간다");

  await cart.settle(a, b, next, other, a, b, next, other);
  for (const far of [next, other])
    assert.deepEqual(
      far.events.filter((event) => event.kind === "said"),
      [],
      `${far.room}에는 들리지 않는다`,
    );
  assert.equal(b.of("said", a.id).length, 2, "빈 말은 아무에게도 가지 않는다");
  for (const g of [a, b, next, other]) {
    assert.ok(!JSON.stringify(g.state).includes("국물이"), "스냅숏에는 말이 없다");
    assert.ok(!JSON.stringify(g.alley).includes("국물이"), "골목 소식에도 없다");
  }
  const late = await cart.enter({ name: "마", room: "beta" });
  assert.ok(!JSON.stringify(late.welcome).includes("국물이"), "나중에 온 손님은 지난 말을 받지 않는다");
});

test("적은 말을 쏟아내면 세 줄만 들리고, 재촉하면 한동안 들리지 않는다", async (t) => {
  const cart = await openCart(t);
  const talker = await cart.enter({ name: "수다" });
  const watcher = await cart.enter({ name: "지켜봄", room: talker.room });
  for (let n = 0; n < 12; n += 1) talker.send({ type: "say", text: "말 " + n });
  await cart.settle(talker, watcher, talker, watcher);
  assert.deepEqual(
    watcher.of("said", talker.id).map((event) => event.text),
    ["말 0", "말 1", "말 2"],
  );
  const refusals = talker.of("refused");
  assert.equal(refusals.length, 9);
  assert.ok(refusals.every((event) => event.action === "line" && event.reason === "tooSoon"));
  assert.equal(refusals[2].wait, 10000, "세 번째 재촉부터는 10초를 기다려야 한다");
  assert.ok(refusals[8].wait > 9000 && refusals[8].wait <= 10000);
  assert.deepEqual(watcher.of("refused", talker.id), [], "거절은 말한 손님만 안다");
  talker.send({ type: "say", phrase: 0 });
  assert.equal((await watcher.event("said", talker.id, 4)).phrase, 0, "인사말은 따로 센다");
  assert.equal(talker.closed, null);
});

test("한 주소의 손님들은 말의 한도가 저마다 따로고, 같은 id로 다시 들어와도 쓰던 한도를 이어받는다", async (t) => {
  const cart = await openCart(t, { joinBurst: 50, rules: { ...fast, lineMs: 60000 } });
  const here = { room: "crowd" };
  const campus = { ...from("203.0.113.7", "X-Forwarded-For"), ...here };
  const listener = await cart.enter({ ...from("198.51.100.4"), ...here, name: "듣는 손님" });
  const classmates = [];
  for (let n = 0; n < 5; n += 1) classmates.push(await cart.enter({ ...campus, name: "동기" + n }));
  const heard = () => listener.events.filter((event) => event.kind === "said" && event.id !== listener.id);

  for (const g of classmates) for (let n = 0; n < 3; n += 1) g.send({ type: "say", text: `${g.id} ${n}` });
  await cart.settle(...classmates, listener);
  assert.equal(heard().length, 15, "같은 주소의 다섯 손님이 저마다 세 줄씩");
  assert.deepEqual(classmates.flatMap((g) => g.of("refused")), []);

  for (const g of classmates) g.send({ type: "say", phrase: 0 });
  await cart.settle(...classmates, listener);
  assert.equal(heard().length, 20, "인사말도 저마다 나간다");

  const leaver = classmates[0];
  leaver.send({ type: "bye" });
  await listener.event("left", leaver.id);
  const again = await cart.enter({ ...campus, name: "다시 온 동기", extra: { id: leaver.id } });
  assert.equal(again.id, leaver.id);
  again.send({ type: "say", text: "또 왔어요" });
  assert.equal((await again.event("refused")).reason, "tooSoon", "나갔다 들어와도 쓰던 한도는 그대로다");
});

test("한 캠퍼스 주소에서 손님 예순 명이 한꺼번에 들어온다", async (t) => {
  const cart = await openCart(t);
  const campus = from("203.0.113.7", "X-Forwarded-For");
  const guests = await Promise.all(
    Array.from({ length: 60 }, (_, n) => cart.enter({ ...campus, room: "campus-" + (n % 6), name: "동기" + n })),
  );
  assert.equal(guests.filter((g) => g.welcome).length, 60);
  assert.equal(cart.rooms.stats().sockets, 60);
});
test("적은 말은 남겨 두지 않는다: 잠깐 끊겼다 돌아온 손님에게도 다시 들려주지 않는다", async (t) => {
  const cart = await openCart(t, { graceMs: 5000 });
  const talker = await cart.enter({ name: "말하는 손님", room: "nap" });
  const sleeper = await cart.enter({ name: "돌아올 손님", room: "nap" });
  sleeper.ws.terminate();
  while (cart.rooms.stats().sockets > 1) await sleep(10);

  talker.send({ type: "say", text: "방금 한 말" });
  talker.send({ type: "say", phrase: 3 });
  await talker.event("said", talker.id, 2);

  const back = await cart.enter({ token: sleeper.token });
  assert.equal(back.welcome.resumed, true);
  await back.roundtrip();
  assert.deepEqual(
    back.events.map((event) => [event.kind, event.phrase]),
    [["said", 3]],
    "인사말은 다시 듣고, 적은 말은 그 자리에 있던 손님만 들었다",
  );
});

const bowlAt = (stool, visit) => ({
  carry: { stool, visit: { phase: "served", dish: "shoyu", remaining: fullBowl, ...visit } },
});

test("오래 끊겼다 돌아오면 지난 소식은 건너뛰고 방금 일만 다시 듣는다", async (t) => {
  const cart = await openCart(t, { graceMs: 5000, replayMs: 700 });
  const talker = await cart.enter({ name: "말하는 손님", room: "nap" });
  const sleeper = await cart.enter({ name: "돌아올 손님", room: "nap" });
  sleeper.ws.terminate();

  const early = await cart.enter({ name: "먼저 간 손님", room: "nap", extra: bowlAt(2) });
  early.act("eat");
  await talker.event("bite", early.id);
  talker.send({ type: "say", phrase: 0 });
  await talker.event("said");
  early.send({ type: "bye" });
  await talker.event("left", early.id);
  await sleep(800);

  const brief = await cart.enter({ name: "스쳐 간 손님", room: "nap", extra: bowlAt(3) });
  brief.act("eat");
  await talker.event("bite", brief.id);
  talker.send({ type: "say", phrase: 3 });
  await talker.event("said", talker.id, 2);
  brief.send({ type: "bye" });
  await talker.event("left", brief.id);

  const back = await cart.enter({ token: sleeper.token });
  assert.equal(back.welcome.resumed, true);
  await back.roundtrip();
  assert.deepEqual(
    back.events.map((event) => [event.kind, event.id]),
    [
      ["said", talker.id],
      ["left", brief.id],
    ],
    "오래된 소식과 이미 떠난 손님의 한 입은 다시 들려주지 않는다",
  );
  assert.equal(back.events[0].phrase, 3);
});

test("혼자 도는 방에서 돌아온 손님은 서버가 이미 아는 만큼은 그대로 이어받는다", async (t) => {
  const cart = await openCart(t, { rules: steady, graceMs: 5000 });
  const watcher = await cart.enter({ name: "지켜봄", room: "back" });
  const alone = (who, carry) =>
    cart.enter({
      token: who.token,
      extra: { id: who.id, adopt: true, at: { x: 0, z: 2, yaw: 0 }, ...carry },
    });
  const comings = (id) =>
    kindsOf(watcher, id).filter((kind) => ["joined", "left", "cooking"].includes(kind));

  const waiting = await cart.enter({ name: "기다리는 손님", room: "back" });
  await waiting.sit(1);
  waiting.act("order");
  const cooking = await watcher.event("cooking", waiting.id);
  waiting.ws.terminate();
  await sleep(steady.cookMs / 2);
  const midCook = await alone(waiting, bowlAt(1, { phase: "cooking" }));
  assert.equal(midCook.welcome.resumed, true, "조리 중인 주문은 서버 것이 이어진다");
  assert.equal(midCook.id, waiting.id);
  const served = await watcher.event("served", waiting.id);
  assert.equal(served.t - cooking.t, steady.cookMs + steady.serveMs, "처음부터 다시 끓이지 않는다");
  assert.deepEqual(comings(waiting.id), ["joined", "cooking"]);

  midCook.ws.terminate();
  const afterServe = await alone(waiting, bowlAt(1, { phase: "cooking" }));
  assert.equal(afterServe.welcome.resumed, true, "그사이 나온 라멘을 버리지 않는다");
  assert.deepEqual(afterServe.seen().visit, { phase: "served", dish: "shoyu", remaining: fullBowl });
  await cart.settle(afterServe, watcher);
  assert.deepEqual(comings(waiting.id), ["joined", "cooking"]);

  const browsing = await cart.enter({ name: "고르는 손님", room: "back" });
  await browsing.sit(4);
  browsing.ws.terminate();
  const same = await alone(browsing, bowlAt(4, { phase: "menu" }));
  assert.equal(same.welcome.resumed, true, "혼자 한 일이 없으면 나갔다 온 것으로 치지 않는다");
  await cart.settle(same, watcher);
  assert.deepEqual(comings(browsing.id), ["joined"]);

  same.ws.terminate();
  const ordered = await alone(browsing, bowlAt(4, { phase: "cooking", dish: "miso" }));
  assert.equal(ordered.welcome.resumed, false, "혼자 넣은 주문은 손님 쪽이 앞서 있다");
  assert.equal((await watcher.event("served", ordered.id)).dish, "miso");
  assert.equal(ordered.seen().stool, 4);
});

const from = (address, header = "CF-Connecting-IP") => ({
  socket: { headers: { [header]: address } },
});

test("한 주소에서 열 수 있는 연결 수에는 한도가 있고, 프록시 뒤에서는 손님 주소로 센다", async (t) => {
  const cart = await openCart(t, { maxSocketsPerAddress: 3, maxSockets: 9, joinBurst: 50 });
  const tabs = [];
  for (let n = 0; n < 3; n += 1)
    tabs.push(await cart.enter({ ...from("203.0.113.7"), name: "탭" + n }));
  const greedy = cart.dial({ ...from("203.0.113.7"), hello: false });
  await greedy.until(() => greedy.refusal, "프록시 뒤 한도");
  assert.equal(greedy.refusal, 503);

  const visitor = await cart.enter({ ...from("198.51.100.4", "X-Forwarded-For") });
  assert.equal(visitor.room, tabs[0].room, "다른 주소의 손님은 그대로 들어온다");

  tabs[0].ws.close();
  await tabs[1].event("left", tabs[0].id);
  const retry = await cart.enter({ ...from("203.0.113.7"), name: "다시" });
  assert.equal(retry.closed, null, "자리가 나면 다시 받는다");

  const unnamed = [];
  for (let n = 0; n < 5; n += 1) unnamed.push(await cart.enter({ name: "주소 모름" + n }));
  assert.equal(
    cart.rooms.stats().sockets,
    9,
    "손님 주소를 알려 주지 않는 프록시 뒤의 손님들은 한 주소로 세지 않는다",
  );
  const overflow = cart.dial({ hello: false });
  await overflow.until(() => overflow.refusal, "전체 한도");
  assert.equal(overflow.refusal, 503, "전체 한도는 그대로다");
});

test("주소는 프록시가 적은 것만 믿는다: 손님이 헤더에 지어낸 주소를 붙여 보내도 한 주소로 센다", async (t) => {
  const cart = await openCart(t, { maxSocketsPerAddress: 3, joinBurst: 50 });
  const forged = [
    { "X-Forwarded-For": "192.0.2.1, 203.0.113.7" },
    { "X-Forwarded-For": "192.0.2.2,203.0.113.7" },
    { "X-Forwarded-For": "203.0.113.7", "CF-Connecting-IP": "192.0.2.3" },
    { "X-Forwarded-For": "192.0.2.4, 192.0.2.5, 203.0.113.7", "CF-Connecting-IP": "192.0.2.6" },
  ].map((headers) => cart.dial({ socket: { headers }, hello: false }));
  for (const g of forged) await g.ready.catch(() => {});
  assert.deepEqual(
    forged.map((g) => g.refusal ?? "in"),
    ["in", "in", "in", 503],
    "프록시가 마지막에 적은 주소가 같으면 한 손님이다",
  );
  const other = cart.dial({ socket: { headers: { "X-Forwarded-For": "203.0.113.7, 198.51.100.4" } }, hello: false });
  await other.ready.catch(() => {});
  assert.equal(other.refusal, null, "프록시가 적은 주소가 다르면 다른 손님이다");
});

test("한 주소가 쉬지 않고 들락거리면 새 연결을 잠시 받지 않는다", (t) =>
  churn(t, { joinBurst: 4 }, from("203.0.113.7")));

test("주소를 알 수 없는 연결들도 한데 묶어 들락거림을 막는다", (t) =>
  churn(t, { maxSockets: 4 }, {}));

async function churn(t, options, origin) {
  const cart = await openCart(t, { joinsPerSecond: 5, ...options });
  const victim = await cart.enter({ ...from("198.51.100.4"), name: "앉아 있는 손님", room: "churn" });
  const outcomes = [];
  for (let n = 0; n < 12; n += 1) {
    const comer = cart.dial({ ...origin, name: "들락", room: "churn" });
    await comer.until(() => comer.welcome || comer.refusal, "입장 또는 거절");
    outcomes.push(comer.refusal ?? "in");
    if (comer.refusal) continue;
    comer.send({ type: "bye" });
    await comer.until(() => comer.closed !== null, "나감");
  }
  assert.deepEqual(outcomes.slice(0, 4), Array(4).fill("in"));
  assert.ok(outcomes.filter((outcome) => outcome === 429).length >= 6, outcomes.join(" "));
  await cart.settle(victim);
  const notices = victim.events.filter((event) => ["joined", "left"].includes(event.kind));
  assert.ok(notices.length <= 12, "들락거림 알림 " + notices.length);

  const neighbour = await cart.enter({ ...from("192.0.2.9"), room: "churn" });
  assert.equal(neighbour.room, "churn", "다른 주소의 손님은 그대로 들어온다");
  await sleep(300);
  const later = await cart.enter({ ...origin, room: "churn" });
  assert.equal(later.room, "churn", "조금 기다리면 다시 받는다");
}

test("손님이 직접 나가면 기다림 없이 바로 자리가 빈다", async (t) => {
  const cart = await openCart(t, { graceMs: 5000 });
  const watcher = await cart.enter({ name: "지켜봄" });
  const leaver = await cart.enter({ name: "나감" });
  await leaver.sit(4);
  leaver.send({ type: "bye" });
  const left = await watcher.event("left", leaver.id);
  assert.equal(left.stool, 4);
  await leaver.until(() => leaver.closed !== null, "bye 뒤 종료");
  assert.equal(leaver.closed, closeCodes.bye);
  assert.equal(cart.rooms.stats().guests, 1);
});

test("응답 없는 연결은 심장박동 점검으로 정리된다", async (t) => {
  const cart = await openCart(t, { heartbeatMs: 50 });
  const watcher = await cart.enter({ name: "지켜봄" });
  const dead = await cart.enter({ name: "먹통", socket: { autoPong: false } });
  await watcher.event("joined", dead.id);
  const left = await watcher.event("left", dead.id);
  assert.equal(left.id, dead.id);
  await sleep(200);
  assert.equal(watcher.closed, null, "응답하는 연결은 유지된다");
  assert.equal(cart.rooms.stats().sockets, 1);
});

test("스냅숏은 바뀐 것이 있을 때만, 초당 12번까지만 온다", async (t) => {
  const cart = await openCart(t);
  const watcher = await cart.enter({ name: "지켜봄" });
  const walker = await cart.enter({ name: "걷는 손님" });
  await watcher.event("joined", walker.id);
  await sleep(150);

  const idle = watcher.states;
  await sleep(400);
  assert.equal(watcher.states, idle, "아무 일도 없으면 스냅숏도 없다");

  const started = watcher.states;
  const spanMs = 600;
  for (let step = 0; step < spanMs / 10; step += 1) {
    walker.send({ type: "move", x: 0, z: 20 - step * 0.02, yaw: Math.PI, moving: true });
    await sleep(10);
  }
  walker.send({ type: "move", x: 0, z: 18.5, yaw: Math.PI, moving: false });
  await watcher.until(() => watcher.seen(walker.id).z === 18.5, "마지막 위치");
  const received = watcher.states - started;
  assert.ok(received >= 4, "스냅숏 " + received);
  assert.ok(received <= Math.ceil((spanMs / 1000) * tickHz) + 4, "스냅숏 " + received);
  assert.equal(watcher.seen(walker.id).moving, false);
  assert.ok(watcher.seen(walker.id).t <= watcher.state.serverTime);
});

function selfSignedCertificate() {
  const directory = mkdtempSync(join(tmpdir(), "ramen-tls-"));
  try {
    execFileSync(
      "openssl",
      [
        "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
        "-subj", "/CN=localhost",
        "-keyout", join(directory, "key.pem"),
        "-out", join(directory, "cert.pem"),
      ],
      { stdio: "ignore" },
    );
    return {
      key: readFileSync(join(directory, "key.pem")),
      cert: readFileSync(join(directory, "cert.pem")),
    };
  } catch {
    return null;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("TLS를 끝내 주는 프록시 뒤에서도 코드 변경 없이 같은 방에 들어간다", async (t) => {
  const certificate = selfSignedCertificate();
  if (!certificate) return t.skip("openssl이 없어 인증서를 만들 수 없음");
  const cart = await openCart(t);
  const proxy = createTlsServer(certificate, (secure) => {
    const upstream = connect(cart.port, "127.0.0.1");
    secure.pipe(upstream).pipe(secure);
    secure.on("error", () => upstream.destroy());
    upstream.on("error", () => secure.destroy());
  });
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  t.after(() => proxy.close());

  const viaTunnel = await cart.enter({
    name: "터널 손님",
    room: "tunnel",
    url: `wss://127.0.0.1:${proxy.address().port}/room`,
    socket: {
      rejectUnauthorized: false,
      headers: {
        Host: "rainy-cart.trycloudflare.com",
        Origin: "https://rainy-cart.trycloudflare.com",
        "X-Forwarded-Proto": "https",
        "X-Forwarded-For": "203.0.113.9",
      },
    },
  });
  const direct = await cart.enter({ name: "직접 손님", room: "tunnel" });
  assert.equal(viaTunnel.room, "tunnel");
  await viaTunnel.event("joined", direct.id);

  await viaTunnel.sit(2);
  viaTunnel.act("order");
  await direct.event("served", viaTunnel.id);
  viaTunnel.act("eat");
  assert.equal((await direct.event("bite", viaTunnel.id)).remaining, 4);
  assert.equal(direct.seen(viaTunnel.id).stool, 2);
});

const pick = (object, ...keys) => Object.fromEntries(keys.map((key) => [key, object[key]]));
const lively = { alleyMs: 30, joinBurst: 100, maxSocketsPerAddress: 100 };
/** One cart as the alley view lists it: its number, its guests, and how many of them sit or wait. */
const at = (cart, guests, seated = 0, waiting = 0) => ({ cart, guests, seated, waiting });
const chatty = { ...fast, newsMs: 120, choreMs: 50, newsHoldMs: 50, newsGapMs: 100 };

async function eatOne(g, dish) {
  if (g.seen().visit.phase === "finished") g.act("again");
  if (dish) g.act("choose", { dish });
  const served = g.of("served").length;
  g.act("order");
  await g.event("served", g.id, served + 1);
  await g.eatAll();
  return g.event("finished", g.id, served + 1);
}

test("등불 줄: 같은 줄의 포장마차는 서로의 번호와 손님 수를 알고, 다른 줄에는 숫자만 건너간다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: six() });
  const lane = [];
  for (let n = 0; n < 6; n += 1)
    lane.push(await cart.enter({ name: "줄손님" + n, room: "lane" }));
  assert.deepEqual(lane[5].welcome.alley, {
    cart: 1,
    chain: [{ cart: 1, guests: 6, seated: 0, waiting: 0 }],
    capacity: 6,
    places: 6,
    canOpen: false,
    open: 1,
    bowls: 0,
    yesterday: 0,
    top: null,
    night: lane[0].welcome.alley.night,
  });

  const seventh = await cart.enter({ name: "일곱째", room: "lane-2" });
  assert.equal(seventh.room, "lane-2");
  assert.equal(seventh.welcome.moved, false);
  assert.deepEqual(pick(seventh.welcome.alley, "cart", "chain", "open"), {
    cart: 2,
    chain: [at(1, 6), at(2, 1)],
    open: 2,
  });
  await lane[0].until(() => lane[0].alley.chain.length === 2, "옆 포장마차의 등불");
  assert.deepEqual(pick(lane[0].alley, "cart", "chain", "open"), {
    cart: 1,
    chain: [at(1, 6), at(2, 1)],
    open: 2,
  });

  const loner = await cart.enter({ name: "혼밥", room: "hideout" });
  assert.deepEqual(pick(loner.welcome.alley, "cart", "chain", "open"), {
    cart: 1,
    chain: [at(1, 1)],
    open: 3,
  });
  await seventh.until(() => seventh.alley.open === 3, "골목에 열린 포장마차 수");
  assert.equal(seventh.alley.chain.length, 2, "다른 줄의 포장마차는 등불 줄에 끼지 않는다");

  await loner.sit(0);
  await eatOne(loner, "tonkotsu");
  await lane[3].until(() => lane[3].alley.bowls === 1, "오늘 밤 골목에서 나간 그릇");
  assert.deepEqual(lane[3].alley.top, { dish: "tonkotsu", count: 1 });

  const quietFor = lane[2].alleys.length;
  for (let step = 0; step < 30; step += 1) {
    lane[1].send({ type: "move", x: 0, z: 20 - step * 0.05, yaw: Math.PI, moving: true });
    await sleep(10);
  }
  lane[1].send({ type: "say", phrase: 0 });
  await lane[2].event("said", lane[1].id);
  await sleep(lively.alleyMs * 4);
  await cart.settle(lane[1], lane[2]);
  assert.equal(
    lane[2].alleys.length,
    quietFor,
    "걷거나 인사해도 골목이 그대로면 골목 소식을 다시 보내지 않는다",
  );
  await lane[1].sit(4);
  await lane[2].until(() => lane[2].alleys.length > quietFor, "앉은 손님 수");
  await sleep(lively.alleyMs * 4);
  assert.deepEqual(
    lane[2].alleys.slice(quietFor).map(({ chain }) => chain),
    [[at(1, 6, 1), at(2, 1)]],
    "한 손님이 앉으면 줄의 포장마차들은 그 수를 한 번 듣는다",
  );

  const crossed = (g) => JSON.stringify([g.welcome.alley, ...g.alleys]);
  for (const g of [...lane, seventh]) {
    assert.ok(!/hideout|혼밥|lane|줄손님|일곱째/.test(crossed(g)), crossed(g));
    assert.ok(!JSON.stringify(g.events).includes("hideout"));
  }
  assert.ok(!/lane|줄손님|일곱째|hideout|혼밥/.test(crossed(loner)), crossed(loner));

  seventh.send({ type: "bye" });
  await lane[0].until(() => lane[0].alley.chain.length === 1, "꺼진 등불");
  assert.deepEqual(pick(lane[0].alley, "cart", "chain", "open"), {
    cart: 1,
    chain: [at(1, 6, 1)],
    open: 2,
  });
});

test("포장마차 번호: 앞 포장마차가 비어도 번호는 그대로고, 줄에 속한 이름으로 열린 포장마차는 제 번호를 받는다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: six() });
  const view = (g) => pick(g.alley, "cart", "chain");
  const row = [];
  for (let n = 0; n < 6; n += 1) row.push(await cart.enter({ room: "row" }));
  const second = await cart.enter({ room: "row-2" });
  assert.equal(second.room, "row-2");

  for (const g of row) g.send({ type: "bye" });
  await second.until(() => second.alley.chain.length === 1, "첫 포장마차가 닫힘");
  assert.deepEqual(view(second), { cart: 2, chain: [at(2, 1)] });

  const reopened = await cart.enter({ room: "row" });
  assert.equal(reopened.room, "row", "자리가 있으면 줄의 첫 포장마차부터 다시 연다");
  const both = [at(1, 1), at(2, 1)];
  assert.deepEqual(view(reopened), { cart: 1, chain: both });
  await second.until(() => second.alley.chain.length === 2, "첫 포장마차가 다시 열림");

  second.send({ type: "bye" });
  await reopened.until(() => reopened.alley.chain.length === 1, "둘째 포장마차가 닫힘");
  const invited = await cart.enter({ room: "row-2" });
  assert.equal(invited.room, "row-2");
  assert.equal(invited.welcome.moved, false);
  assert.deepEqual(view(invited), { cart: 2, chain: both }, "초대 링크로 다시 연 둘째 포장마차");

  const named = await cart.enter({ room: "team-2" });
  assert.deepEqual(
    view(named),
    { cart: 1, chain: [at(1, 1)] },
    "이름이 숫자로 끝날 뿐인 방은 그 줄의 첫 포장마차다",
  );
  for (let n = 0; n < 6; n += 1) await cart.enter({ room: "team" });
  const spilled = await cart.enter({ room: "team-2" });
  assert.equal(spilled.room, "team-2");
  const joinedChain = { cart: 2, chain: [at(1, 6), at(2, 2)] };
  assert.deepEqual(view(spilled), joinedChain);
  await named.until(() => named.alley.cart === 2, "그 줄의 첫 포장마차가 열리면 둘째가 된다");
  assert.deepEqual(view(named), joinedChain);

  const full = [];
  for (let n = 0; n < 4; n += 1) full.push(await cart.enter({ room: "team-2" }));
  const refused = cart.dial({ room: "team-2" });
  await refused.until(() => refused.closed !== null, "꽉 찬 둘째 포장마차의 거절");
  assert.deepEqual([refused.welcome, refused.closed], [null, closeCodes.full], "꽉 찬 둘째 포장마차의 초대장은 다른 포장마차로 보내지 않는다");
  const third = await cart.enter({ room: "team-3" });
  assert.equal(third.welcome.moved, false);
  assert.equal(third.alley.cart, 3, "같은 줄의 다음 이름으로 열면 셋째 포장마차다");
});

test("포장마차 번호: 서버가 다시 뜬 뒤 뒤쪽 포장마차 손님이 먼저 돌아와도 줄은 다시 이어진다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: { ...chatty, capacity: 2 } });
  const view = (g) => pick(g.alley, "cart", "chain");
  const second = await cart.enter({ room: "split-2" });
  const third = await cart.enter({ room: "split-3" });
  for (const g of [second, third])
    assert.deepEqual(view(g), { cart: 1, chain: [at(1, 1)] }, "첫 포장마차가 열리기 전에는 혼자다");

  const first = await cart.enter({ room: "split" });
  const whole = [at(1, 1), at(2, 1), at(3, 1)];
  assert.deepEqual(view(first), { cart: 1, chain: whole }, "첫 포장마차가 열리면서 제 줄의 포장마차들을 찾는다");
  await second.until(() => second.alley.cart === 2, "둘째 포장마차가 제 번호를 되찾음");
  await third.until(() => third.alley.cart === 3, "셋째 포장마차가 제 번호를 되찾음");
  assert.deepEqual(view(second), { cart: 2, chain: whole });
  assert.deepEqual(view(third), { cart: 3, chain: whole });

  await cart.enter({ room: "split" });
  await second.sit(0);
  assert.deepEqual(
    pick(await second.event("news"), "topic", "cart"),
    { topic: "nextFull", cart: 1 },
    "이어진 줄에서는 옆 포장마차가 만석이라는 소식도 다시 들린다",
  );
  await cart.enter({ room: "split-2" });
  const invited = cart.dial({ room: "split-2" });
  await invited.until(() => invited.closed !== null, "꽉 찬 둘째 포장마차의 거절");
  assert.equal(invited.closed, closeCodes.full, "꽉 찬 둘째 포장마차의 초대장은 돌려보낸다");
  assert.equal(cart.rooms.stats().rooms, 3);
});

test("식지 않은 자리와 전언: 빈 포장마차에 혼자 온 손님도 방금 다녀간 손님의 그릇을 보고 소식을 듣는다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: chatty });
  const first = await cart.enter({ name: "먼저온손님", room: "nook" });
  await first.sit(3);
  const finished = await eatOne(first, "tantan");
  first.send({ type: "bye" });
  for (let wait = 0; wait < 100 && cart.rooms.stats().rooms > 0; wait += 1) await sleep(10);
  assert.equal(cart.rooms.stats().rooms, 0, "포장마차는 비었다");

  const second = await cart.enter({ name: "다음손님", room: "nook" });
  assert.deepEqual(second.state.left, [
    { stool: 3, dish: "tantan", remaining: 0, at: second.state.left[0]?.at, away: false },
  ]);
  assert.ok(second.state.left[0].at >= finished.t);
  assert.equal(second.state.stack, 0);
  assert.deepEqual(second.alley.top, { dish: "tantan", count: 1 });

  await second.sit(3);
  const cleared = await second.event("cleared");
  assert.deepEqual(
    { ...cleared, t: 0 },
    {
      kind: "cleared",
      id: second.id,
      t: 0,
      stool: 3,
      dish: "tantan",
      remaining: 0,
      away: false,
      by: "sit",
      stack: 1,
    },
  );
  await second.until(() => second.state.stack === 1, "그릇 탑");
  assert.deepEqual(second.state.left, []);

  const news = await second.event("news");
  assert.deepEqual(
    { ...news, t: 0 },
    { kind: "news", id: second.id, t: 0, stool: 3, topic: "lastGuest", dish: "tantan", minutes: 0 },
  );
  assert.ok(news.t - cleared.t >= chatty.choreMs + chatty.newsMs, "자리를 닦고 난 뒤에 말을 건넨다");
  assert.ok(!/nook|먼저온손님/.test(JSON.stringify([news, cleared, second.alley])));

  await sleep(chatty.newsMs + chatty.newsGapMs + 200);
  await cart.settle(second);
  assert.equal(second.of("news").length, 1, "한 번 방문에 한 번만 듣는다");

  const third = await cart.enter({ name: "셋째손님", room: "nook" });
  await third.sit(0);
  const next = await third.event("news");
  assert.deepEqual(pick(next, "topic", "count", "stool"), { topic: "bowls", count: 1, stool: 0 });
  assert.equal((await second.event("news", third.id)).topic, "bowls", "같은 포장마차의 손님은 같은 말을 본다");
});

test("끊겼다 돌아온 손님은 골목 소식과 남은 그릇을 다시 받고, 들은 전언을 또 듣지 않는다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: chatty, graceMs: 3000 });
  const eater = await cart.enter({ name: "먹다 일어선 손님", room: "bend" });
  await eater.sit(1);
  eater.act("order");
  await eater.event("served");
  eater.act("eat");
  await eater.event("bite");
  eater.act("stand");
  await eater.event("stood");

  const listener = await cart.enter({ name: "돌아올 손님", room: "bend" });
  await listener.sit(4);
  assert.equal((await listener.event("news")).topic, "lastGuest");
  listener.ws.terminate();
  await sleep(200);

  const back = await cart.enter({ token: listener.token });
  assert.equal(back.welcome.resumed, true);
  assert.deepEqual(back.welcome.alley, {
    cart: 1,
    chain: [at(1, 2, 1)],
    capacity: 6,
    places: 24,
    canOpen: false,
    open: 1,
    bowls: 1,
    yesterday: 0,
    top: { dish: "shoyu", count: 1 },
    night: eater.alley.night,
  });
  assert.deepEqual(
    back.state.left.map(({ stool, dish, remaining, away }) => [stool, dish, remaining, away]),
    [[1, "shoyu", fullBowl - 1, false]],
  );
  assert.equal(back.seen().stool, 4);

  await sleep(chatty.newsMs + chatty.newsGapMs + 200);
  await cart.settle(back, eater);
  assert.deepEqual(back.events, [], "돌아왔다고 전언을 다시 듣지 않는다");
  assert.equal(eater.of("news", listener.id).length, 1);
});

test("다른 포장마차의 그릇: 아무도 앉지 않은 포장마차에는 다른 포장마차에서 방금 비운 그릇이 이름 없이 놓인다", async (t) => {
  const cart = await openCart(t, { ...lively, awayGapMs: 150 });
  const eater = await cart.enter({ name: "비운손님", room: "east" });
  await eater.sit(0);
  const finished = await eatOne(eater, "kimchi");

  const visitor = await cart.enter({ name: "구경손님", room: "west" });
  const [bowl] = visitor.welcome.state.left;
  assert.deepEqual(visitor.welcome.state.left, [
    { stool: bowl?.stool, dish: "kimchi", remaining: 0, at: finished.t, away: true },
  ]);
  assert.ok(bowl.stool >= 0 && bowl.stool < 6);
  assert.ok(!/east|비운손님/.test(JSON.stringify(visitor.welcome)), "어느 포장마차의 누구 것인지는 건너가지 않는다");
  await cart.settle(eater);
  assert.deepEqual(eater.state.left, [], "제 포장마차의 그릇이 돌아오지는 않는다");

  await visitor.sit(bowl.stool);
  const cleared = await visitor.event("cleared");
  assert.deepEqual(pick(cleared, "dish", "away", "by", "stack"), {
    dish: "kimchi",
    away: true,
    by: "sit",
    stack: 1,
  });
  visitor.act("stand");
  await visitor.event("stood");
  await sleep(400);
  await cart.settle(visitor);
  assert.deepEqual(visitor.state.left, [], "같은 그릇을 두 번 놓지 않는다");

  await visitor.sit(2);
  const again = await eatOne(eater, "miso");
  await sleep(300);
  await cart.settle(visitor);
  assert.deepEqual(visitor.state.left, [], "누가 앉아 있는 동안에는 놓지 않는다");
  visitor.act("stand");
  await visitor.until(() => visitor.state.left.length === 1, "모두 일어서면 새로 비운 그릇이 놓인다");
  assert.deepEqual(pick(visitor.state.left[0], "dish", "remaining", "at", "away"), {
    dish: "miso",
    remaining: 0,
    at: again.t,
    away: true,
  });
});

test("저장: DATA_DIR을 주면 서버가 다시 떠도 오늘 밤 그릇 수와 포장마차의 그릇 탑이 이어진다", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "ramen-data-"));
  const runs = [];
  t.after(() => {
    for (const run of runs) run.rooms.shutdown();
    rmSync(directory, { recursive: true, force: true });
  });
  const file = join(directory, "alley.json");
  const options = { ...lively, dataDir: directory, alley: { saveMs: 30 } };
  const open = async () => runs[runs.push(await openCart(t, options)) - 1];

  const firstRun = await open();
  const regular = await firstRun.enter({ name: "단골손님", room: "keeper" });
  await regular.sit(2);
  await eatOne(regular, "miso");
  await eatOne(regular, "miso");
  await regular.until(() => regular.alley.bowls === 2, "두 그릇");
  await regular.until(() => regular.state.stack === 1, "먼저 비운 그릇");
  await regular.until(() => {
    if (!existsSync(file)) return false;
    const saved = JSON.parse(readFileSync(file, "utf8"));
    return saved.dishes.miso === 2 && Object.keys(saved.carts).length === 1;
  }, "손님이 있는 동안에도 파일에 적는다");
  assert.ok(!/keeper|단골손님/.test(readFileSync(file, "utf8")), "방 코드와 이름은 적지 않는다");
  firstRun.rooms.shutdown();
  firstRun.server.close();
  await regular.until(() => regular.closed !== null, "서버 종료");

  const secondRun = await open();
  const back = await secondRun.enter({ name: "다시 온 손님", room: "keeper" });
  assert.deepEqual(pick(back.welcome.alley, "cart", "open", "bowls", "top"), {
    cart: 1,
    open: 1,
    bowls: 2,
    top: { dish: "miso", count: 2 },
  });
  assert.equal(back.state.stack, 1);

  const elsewhere = await secondRun.enter({ room: "another" });
  assert.equal(elsewhere.state.stack, 0, "그릇 탑은 포장마차마다 따로다");
  assert.equal(elsewhere.alley.bowls, 2);
});

test("밤이 바뀌면 손님이 앉아 있는 포장마차에서도 오늘 밤 그릇 수와 그릇 탑이 0으로 돌아간다", async (t) => {
  const clock = { skew: 0 };
  const cart = await openCart(t, { ...lively, now: () => Date.now() + clock.skew });
  const owl = await cart.enter({ name: "밤샘 손님", room: "late" });
  await owl.sit(5);
  await eatOne(owl, "shoyu");
  owl.act("again");
  await owl.until(() => owl.state.stack === 1 && owl.alley.bowls === 1, "오늘 밤 한 그릇");
  const { night } = owl.alley;

  clock.skew = 24 * 60 * 60 * 1000;
  await owl.until(() => owl.alley.night === night + 1, "다음 밤");
  assert.deepEqual(pick(owl.alley, "bowls", "yesterday", "top"), { bowls: 0, yesterday: 1, top: null });
  await owl.until(() => owl.state.stack === 0, "그릇 탑을 다시 쌓는다");
});

/** Sitters are left in peace, so a test about the line sees only the line. */
const patient = { ...fast, idleAskMs: 6e7, doneAskMs: 6e7 };

/** Six guests of one cart, each on the stool of their number. */
async function seatSix(cart, room) {
  const sitters = [];
  for (let stool = 0; stool < 6; stool += 1) {
    sitters.push(await cart.enter({ room, name: "앉은손님" + stool }));
    await sitters[stool].sit(stool);
  }
  return sitters;
}

const lineSeen = (g) => ({
  waiting: g.state.waiting,
  held: g.state.held.map(({ stool, id }) => [stool, id]),
});
const refusedGo = (g, count = 1) =>
  g.until(() => g.events.filter((event) => event.action === "go")[count - 1], "go 거절 ×" + count);

test("열두 손님이 한 포장마차에 서로 떨어져 서고, 정원이 열둘이면 열세 번째는 옆 포장마차로 가지 않고 돌려보내진다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: { ...fast, capacity: 12 } });
  const dozen = [];
  for (let n = 0; n < 12; n += 1)
    dozen.push(await cart.enter({ room: "dozen", name: "손님" + (n + 1) }));
  assert.deepEqual([...new Set(dozen.map((g) => g.room))], ["dozen"], "열두 명이 한 포장마차다");
  const { guests } = dozen[11].state;
  assert.equal(guests.length, 12);
  for (const [n, a] of guests.entries())
    for (const b of guests.slice(n + 1))
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.8, `${a.name}와 ${b.name}는 겹쳐 서지 않는다`);
  assert.deepEqual(pick(dozen[11].welcome.alley, "cart", "chain", "capacity", "places", "canOpen"), {
    cart: 1,
    chain: [at(1, 12)],
    capacity: 6,
    places: 12,
    canOpen: false,
  });
  assert.deepEqual(pick(dozen[11].welcome.rules, "capacity", "callMs", "holdMs"), {
    capacity: 12,
    callMs: 20000,
    holdMs: 25000,
  });

  const turned = cart.dial({ room: "dozen", name: "열셋째" });
  await turned.until(() => turned.closed !== null, "가득 찬 포장마차의 거절");
  assert.deepEqual([turned.welcome, turned.errors, turned.closed], [null, ["full"], closeCodes.full]);
  while (cart.rooms.stats().sockets > 12) await sleep(10);
  assert.deepEqual(cart.rooms.stats(), { rooms: 1, guests: 12, sockets: 12 });
  const next = await cart.enter({ room: "dozen-2", name: "열셋째" });
  assert.equal(next.welcome.moved, false);
  assert.deepEqual(pick(next.welcome.alley, "cart", "chain"), {
    cart: 2,
    chain: [at(1, 12), at(2, 1)],
  });
  assert.deepEqual(cart.rooms.stats(), { rooms: 2, guests: 13, sockets: 13 });

  for (let stool = 0; stool < 6; stool += 1) await dozen[stool].sit(stool);
  for (const g of dozen.slice(6)) {
    g.act("wait");
    await g.event("waited");
  }
  await cart.settle(...dozen);
  for (const g of dozen)
    assert.deepEqual(
      lineSeen(g),
      { waiting: dozen.slice(6).map((waiter) => waiter.id), held: [] },
      "여섯은 앉고 여섯은 선 순서대로 줄을 선 것을 모두가 같게 본다",
    );
  await next.until(() => next.alley.chain[0].waiting === 6, "옆 포장마차의 대기 수");
  assert.deepEqual(pick(next.alley, "chain", "canOpen"), {
    chain: [at(1, 12, 6, 6), at(2, 1)],
    canOpen: false,
  });
  const bytes = Buffer.byteLength(JSON.stringify({ type: "state", state: dozen[0].state }));
  t.diagnostic(`state bytes over the wire: 6 seated + line of 6: ${bytes}`);
  assert.ok(bytes < 3200, String(bytes));
});

test("줄: 줄을 서고, 불리고, 답하고, 앉는 것을 모두가 스냅숏 다음에 듣고, 예전 화면의 앉기는 '자리 없음'으로 거절된다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: patient });
  const sitters = await seatSix(cart, "queue");
  const [watcher] = sitters;
  const first = await cart.enter({ room: "queue", name: "첫째" });
  const second = await cart.enter({ room: "queue", name: "둘째" });
  const old = await cart.enter({ room: "queue", name: "예전 화면" });

  first.act("wait");
  assert.deepEqual(pick(await first.event("waited"), "kind", "id", "place"), {
    kind: "waited",
    id: first.id,
    place: 1,
  });
  second.act("wait");
  assert.equal((await watcher.event("waited", second.id)).place, 2);
  assert.deepEqual(lineSeen(watcher), { waiting: [first.id, second.id], held: [] });

  sitters[2].act("stand");
  const call = await first.event("called");
  assert.deepEqual(pick(call, "stool", "name"), { stool: 2, name: "첫째" });
  assert.equal(call.until - call.t, 20000);
  for (const g of [watcher, second, old]) {
    await g.event("called", first.id);
    const { state } = g.trail.find(({ event }) => event.kind === "called");
    assert.deepEqual(
      state.held,
      [{ stool: 2, id: first.id, until: call.until, accepted: false }],
      "부르는 소식이 닿을 때 스냅숏에는 이미 맡아 둔 의자가 있다",
    );
    assert.equal(state.stools[2], null);
  }

  old.walk(stoolSpots[2].x, 2);
  old.act("sit", { stool: 2 });
  assert.deepEqual(pick(await old.event("refused"), "action", "reason", "ahead"), {
    action: "sit",
    reason: "full",
    ahead: 2,
  });
  await cart.settle(old, watcher, first);
  assert.deepEqual(watcher.of("refused", old.id), [], "거절은 그 손님만 듣는다");
  assert.equal(old.seen().stool, null);

  // The alley's news from before the stool was given up also counts two waiting: this waits for the news after it.
  await watcher.until(() => watcher.alley.chain[0].waiting === 2 && watcher.alley.chain[0].seated === 5, "골목 소식의 대기 수");
  assert.deepEqual(watcher.alley.chain, [at(1, 9, 5, 2)], "불린 손님도 앉기 전에는 기다리는 손님이다");

  first.act("accept");
  const accepted = await watcher.event("accepted", first.id);
  assert.deepEqual(pick(accepted, "stool"), { stool: 2 });
  assert.equal(accepted.until - accepted.t, 25000);
  first.walk(stoolSpots[5].x, 2);
  first.act("sit", { stool: 5 });
  assert.equal((await watcher.event("sat", first.id)).stool, 2, "맡아 둔 의자에 앉는다");
  await cart.settle(watcher);
  assert.deepEqual(lineSeen(watcher), { waiting: [second.id], held: [] });

  second.act("unwait");
  assert.deepEqual(pick(await watcher.event("unwaited", second.id), "stool", "why"), {
    stool: null,
    why: "self",
  });
  await watcher.until(() => watcher.alley.chain[0].waiting === 0, "빈 줄");
  for (const g of [first, second, old, ...sitters])
    assert.ok(!JSON.stringify(g.events).includes("127.0.0.1"), "주소는 손님에게 가지 않는다");
});

test("줄: 줄에 선 손님이 멀리 가려 해도 모두에게는 제자리에 선 것으로 보인다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: patient });
  await seatSix(cart, "keep");
  const waiter = await cart.enter({ room: "keep", name: "줄 선 손님" });
  const watcher = await cart.enter({ room: "keep", name: "보는 손님" });
  const [x, , z] = lineSlot(0).at;
  waiter.walk(x, z);
  waiter.act("wait");
  await waiter.event("waited");
  waiter.walk(-2, 15);
  await cart.settle(waiter, watcher);
  await watcher.until(() => watcher.seen(waiter.id).z < 4, "붙잡힌 자리");
  const seen = watcher.seen(waiter.id);
  assert.ok(Math.hypot(seen.x - x, seen.z - z) <= LINE.reach + 0.01, JSON.stringify(seen));
  waiter.act("unwait");
  await waiter.event("unwaited");
  waiter.walk(-2, 15);
  await watcher.until(() => watcher.seen(waiter.id).z === 15, "줄에서 나온 뒤에는 어디든");
});

test("줄: 같은 주소에서 온 손님들도 저마다 줄을 선다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: patient });
  await seatSix(cart, "nat");
  const tabs = [];
  for (let n = 0; n < 5; n += 1)
    tabs.push(await cart.enter({ ...from("203.0.113.7"), room: "nat", name: "같은 캠퍼스" + n }));
  for (const g of tabs) {
    g.act("wait");
    await g.event("waited");
  }
  await cart.settle(...tabs);
  assert.deepEqual(tabs[0].state.waiting, tabs.map((g) => g.id));
  assert.deepEqual(tabs.flatMap((g) => g.of("refused")), []);
});

test("끊긴 손님: 불린 손님의 소켓이 끊기면 의자는 곧바로 다음 손님에게 가고, 줄의 자리는 돌아올 때까지만 지켜진다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: patient, graceMs: 700 });
  const sitters = await seatSix(cart, "blink");
  const [watcher] = sitters;
  const waiters = [];
  for (const name of ["가", "나", "다"]) {
    const g = await cart.enter({ room: "blink", name });
    g.act("wait");
    await g.event("waited");
    waiters.push(g);
  }
  const [a, b, c] = waiters;

  sitters[1].act("stand");
  await watcher.event("called", a.id);
  a.ws.terminate();
  assert.deepEqual(pick(await watcher.event("uncalled", a.id), "stool", "why"), {
    stool: 1,
    why: "dropped",
  });
  assert.equal((await watcher.event("called", b.id)).stool, 1);
  assert.deepEqual(lineSeen(watcher), { waiting: [a.id, c.id], held: [[1, b.id]] });

  sitters[3].act("stand");
  assert.equal((await watcher.event("called", c.id)).stool, 3, "끊긴 손님은 건너뛰어 부른다");
  sitters[4].act("stand");
  await watcher.event("stood", sitters[4].id);
  await cart.settle(watcher);
  assert.deepEqual(lineSeen(watcher), {
    waiting: [a.id],
    held: [
      [1, b.id],
      [3, c.id],
    ],
  });
  assert.equal(watcher.state.stools[4], null, "끊긴 손님밖에 없으면 의자는 빈 채로 기다린다");

  const back = await cart.enter({ token: a.token });
  assert.equal(back.welcome.resumed, true);
  assert.deepEqual(back.welcome.state.waiting, [a.id], "돌아온 손님의 자리는 줄 맨 앞에 그대로다");
  const again = await back.event("called");
  assert.equal(again.stool, 4);
  assert.deepEqual(
    back.of("uncalled").concat(back.of("called")).map(({ kind, stool }) => [kind, stool]),
    [
      ["uncalled", 1],
      ["called", 4],
    ],
    "끊긴 사이 부름을 잃었다는 것을 듣고, 그다음에 새 부름을 듣는다",
  );
  assert.equal(back.events.at(-1), again, "새 부름은 지난 소식 뒤에 온다");
  assert.ok(
    back.trail.at(-1).state.held.some((hold) => hold.id === a.id && hold.stool === 4),
    "돌아와 불릴 때도 스냅숏이 먼저다",
  );

  b.ws.terminate();
  await watcher.event("uncalled", b.id);
  assert.deepEqual(watcher.state.waiting, [b.id], "기다려 주는 동안은 줄에 남는다");
  assert.deepEqual(watcher.of("left", b.id), []);
  await watcher.event("left", b.id);
  await cart.settle(watcher);
  assert.deepEqual(lineSeen(watcher), {
    waiting: [],
    held: [
      [3, c.id],
      [4, a.id],
    ],
  });
});

test("자리 부탁: 기다리는 손님이 있으면 주인이 오래 앉은 손님에게 부탁하고 일으키며, 예전 화면도 그것을 일어선 것으로 본다", async (t) => {
  const rules = { ...fast, idleAskMs: 250, idleStandMs: 200, newsHoldMs: 30 };
  const cart = await openCart(t, { ...lively, rules });
  const sitters = await seatSix(cart, "linger");
  const [idle, watcher] = sitters;
  const waiter = await cart.enter({ room: "linger", name: "기다리는 손님" });
  await sleep(rules.idleAskMs);
  assert.deepEqual(
    sitters.flatMap((g) => [...g.of("asked", idle.id), ...g.of("stood", idle.id)]),
    [],
    "기다리는 손님이 없으면 오래 앉아 있어도 그대로 둔다",
  );

  waiter.act("wait");
  const asked = await watcher.event("asked", idle.id);
  assert.deepEqual(pick(asked, "stool", "why"), { stool: 0, why: "idle" });
  assert.equal(asked.until - asked.t, rules.idleStandMs);
  const stood = await idle.event("stood");
  assert.deepEqual(pick(stood, "kind", "id", "stool", "by", "why"), {
    kind: "stood",
    id: idle.id,
    stool: 0,
    by: "owner",
    why: "idle",
  });
  assert.ok(stood.t - asked.t >= rules.idleStandMs);
  assert.deepEqual(
    pick(idle.trail.find(({ event }) => event.kind === "stood").state.guests.find((g) => g.id === idle.id), "stool"),
    { stool: null },
  );
  assert.equal(idle.seen().visit.phase, "street");
  assert.equal((await waiter.event("called")).stool, 0);
  await sleep(rules.idleAskMs + rules.idleStandMs);
  await cart.settle(watcher);
  assert.equal(
    watcher.events.filter((event) => event.kind === "asked").length,
    1,
    "한 손님이 기다리면 한 손님에게만 부탁한다",
  );
  assert.equal(watcher.state.stools.filter(Boolean).length, 5);
});

test("포장마차 고르기: 번호로 옮기고, 의자가 다 차면 새 포장마차를 열며, 다른 포장마차의 방 코드는 어디에도 실리지 않는다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: patient, goMs: 0 });
  const sitters = await seatSix(cart, "pick");
  const mover = await cart.enter({ room: "pick", name: "옮기는 손님", look: { body: "b", scarf: "#3f6f8f" } });
  await mover.until(() => mover.alley.canOpen, "의자가 모두 찼다는 골목 소식");
  assert.deepEqual(pick(mover.alley, "cart", "chain", "canOpen"), {
    cart: 1,
    chain: [at(1, 7, 6)],
    canOpen: true,
  });
  mover.act("wait");
  await sitters[0].event("waited", mover.id);
  mover.walk(1, 3);

  for (const [n, [cartNumber, reason]] of [[2, "gone"], [1, "here"]].entries()) {
    mover.send({ type: "go", cart: cartNumber });
    assert.deepEqual(
      pick(await refusedGo(mover, n + 1), "kind", "id", "only", "action", "reason", "cart"),
      { kind: "refused", id: mover.id, only: mover.id, action: "go", reason, cart: cartNumber },
    );
  }
  assert.equal(mover.room, "pick");
  const before = JSON.stringify([mover.welcome.alley, mover.alleys, mover.events]);
  assert.ok(!before.includes("pick"), "고르기 전에 받은 골목 소식과 거절에는 방 코드가 없다");

  mover.send({ type: "go", open: true });
  await mover.until(() => mover.room === "pick-2", "새 포장마차의 환영 인사");
  assert.deepEqual(pick(mover.welcome, "id", "resumed", "moved", "went"), {
    id: mover.id,
    resumed: false,
    moved: false,
    went: true,
  });
  assert.deepEqual(pick(mover.welcome.alley, "cart", "chain", "canOpen"), {
    cart: 2,
    chain: [at(1, 6, 6), at(2, 1)],
    canOpen: false,
  });
  const arrived = mover.welcome.state.guests;
  assert.deepEqual(
    arrived.map(({ id, name, look, stool, visit }) => ({ id, name, look, stool, phase: visit.phase })),
    [{ id: mover.id, name: "옮기는 손님", look: { body: "b", scarf: "#3f6f8f" }, stool: null, phase: "street" }],
    "같은 이름과 모습으로 들어선다",
  );
  assert.ok(arrived[0].z > 6 && arrived[0].z < 10 && Math.abs(arrived[0].x) < 1.7, "골목 어귀에 선다");

  const left = await sitters[0].event("left", mover.id);
  assert.equal(left.name, "옮기는 손님");
  await cart.settle(sitters[0]);
  assert.deepEqual(sitters[0].state.waiting, [], "떠난 손님은 줄에서도 빠진다");
  await sitters[0].until(() => sitters[0].alley.chain.length === 2, "새 포장마차의 등불");
  assert.deepEqual(pick(sitters[0].alley, "cart", "chain", "canOpen"), {
    cart: 1,
    chain: [at(1, 6, 6), at(2, 1)],
    canOpen: false,
  });

  const friend = sitters[5];
  friend.send({ type: "go", cart: 2 });
  await friend.until(() => friend.room === "pick-2", "번호로 고른 포장마차");
  assert.equal(friend.welcome.alley.cart, 2);
  const joined = await mover.event("joined", friend.id);
  assert.deepEqual(pick(joined, "name", "carried"), { name: "앉은손님5", carried: false });
  assert.equal((await sitters[0].event("left", friend.id)).stool, 5, "앉아 있던 손님이 옮기면 의자가 빈다");

  const third = sitters[4];
  third.send({ type: "go", open: true });
  await third.until(() => third.room === "pick-2", "의자가 남은 포장마차");
  assert.equal(cart.rooms.stats().rooms, 2, "의자가 남은 포장마차가 있으면 새로 열지 않고 그리로 간다");

  await cart.settle(...sitters, mover);
  for (const g of sitters.slice(0, 4)) {
    const heard = JSON.stringify([g.welcome.alley, g.alleys, g.events]);
    assert.ok(!/pick/.test(heard), "남은 손님에게 다른 포장마차의 코드가 가지 않는다: " + heard);
  }
  for (const g of [mover, friend, third]) {
    const heard = JSON.stringify([g.welcome.alley, g.alleys, g.events]);
    assert.ok(!/pick/.test(heard), "옮긴 손님도 골목 소식과 이벤트로는 코드를 듣지 않는다: " + heard);
    assert.equal(g.welcome.room, "pick-2", "제가 들어선 포장마차의 코드만 환영 인사로 안다");
  }
});

const goRows = [
  [{ cart: 1 }, "full", { cart: 1 }],
  [{ cart: 3 }, "gone", { cart: 3 }],
  [{ cart: 2 }, "here", { cart: 2 }],
  [{ open: true }, "free", {}],
];

test("포장마차 고르기: 꽉 찼거나 없는 포장마차, 지금 있는 포장마차, 의자가 남았는데 새로 열기는 거절되고 손님은 제자리에 있다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: { ...patient, capacity: 2 }, goMs: 400 });
  const pair = [await cart.enter({ room: "few" }), await cart.enter({ room: "few" })];
  const lone = await cart.enter({ room: "few-2", name: "혼자" });
  assert.equal(lone.room, "few-2");
  const welcomed = lone.welcome;

  for (const [n, [choice, reason, detail]] of goRows.entries()) {
    lone.send({ type: "go", ...choice });
    const refused = await refusedGo(lone, n + 1);
    assert.deepEqual(
      { ...refused, t: 0 },
      { kind: "refused", id: lone.id, t: 0, only: lone.id, action: "go", reason, ...detail },
      JSON.stringify(choice),
    );
  }
  await cart.settle(lone, ...pair);
  assert.equal(lone.welcome, welcomed, "거절되면 다시 환영받지 않는다");
  assert.deepEqual(lone.state.guests.map((g) => g.id), [lone.id]);
  assert.deepEqual(pair[0].events.filter((event) => event.id === lone.id), []);
  assert.equal(cart.rooms.stats().rooms, 2);

  pair[1].send({ type: "bye" });
  await pair[0].event("left", pair[1].id);
  lone.send({ type: "go", cart: 1 });
  await lone.until(() => lone.room === "few", "자리가 난 첫 포장마차");
  assert.equal((await pair[0].event("joined", lone.id)).name, "혼자");
  for (let wait = 0; wait < 100 && cart.rooms.stats().rooms > 1; wait += 1) await sleep(5);
  assert.equal(cart.rooms.stats().rooms, 1, "비운 포장마차는 닫힌다");

  lone.send({ type: "go", cart: 2 });
  const hurried = await refusedGo(lone, goRows.length + 1);
  assert.equal(hurried.reason, "tooSoon", "방금 옮긴 손님은 잠시 뒤에야 다시 옮긴다");
  assert.ok(hurried.wait > 0 && hurried.wait <= 400);
  await sleep(420);
  lone.send({ type: "go", cart: 2 });
  assert.equal((await refusedGo(lone, goRows.length + 2)).reason, "gone", "닫힌 포장마차로는 가지 못한다");
  assert.equal(lone.room, "few");

  lone.send({ type: "go", cart: "few" });
  lone.send({ type: "go", room: "few" });
  await lone.until(() => lone.errors.length === 2, "코드로는 고를 수 없다");
  assert.deepEqual(lone.errors, ["cart", "cart"]);
});

test("혼자 도는 방에서 돌아온 손님: 기다려 주는 동안에는 혼자 먹다 왔어도 줄의 자리를 지키고, 자리를 내놓고 다시 오면 의자 없이 줄 밖에 선다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: patient, graceMs: 5000 });
  await seatSix(cart, "keep");
  const waiters = [];
  for (const name of ["먼저 선 손님", "뒤에 선 손님"]) {
    const g = await cart.enter({ room: "keep", name });
    g.act("wait");
    await g.event("waited");
    waiters.push(g);
  }
  const [a, b] = waiters;
  const alone = (carry) =>
    cart.enter({
      room: "keep",
      token: a.token,
      extra: { id: a.id, adopt: true, at: { x: stoolSpots[2].x, z: 1.15, yaw: Math.PI }, ...carry },
    });

  a.ws.terminate();
  const idle = await alone();
  assert.equal(idle.welcome.resumed, true);
  assert.deepEqual(idle.welcome.state.waiting, [a.id, b.id]);

  idle.ws.terminate();
  const ate = await alone(bowlAt(2, { remaining: 3 }));
  assert.equal(ate.welcome.resumed, true, "서버가 지키던 줄의 자리가 혼자 먹은 그릇보다 앞선다");
  assert.deepEqual(ate.welcome.state.waiting, [a.id, b.id], "먼저 서 있던 자리 그대로다");
  assert.deepEqual(pick(ate.seen(), "stool", "visit"), {
    stool: null,
    visit: { phase: "street", dish: "shoyu", remaining: fullBowl },
  });
  await cart.settle(ate);
  assert.deepEqual(ate.of("refused"), []);

  ate.send({ type: "bye" });
  await b.event("left", a.id);
  const late = await alone(bowlAt(2, { remaining: 3 }));
  assert.equal(late.welcome.resumed, false, "자리를 내놓고 온 손님은 새로 온 손님이다");
  assert.deepEqual(late.welcome.state.waiting, [b.id], "먼저 서 있던 자리는 사라진다");
  assert.deepEqual(pick(late.seen(), "stool", "x", "z"), {
    stool: null,
    x: stoolSpots[2].x,
    z: 1.7,
  });
  assert.equal(late.seen().visit.phase, "street");
  assert.deepEqual(pick(await late.event("refused"), "action", "reason", "ahead", "returning"), {
    action: "sit",
    reason: "full",
    ahead: 1,
    returning: true,
  });
  late.act("wait");
  assert.equal((await late.event("waited")).place, 2);
});

const blipRows = [
  ["줄이 서 있으면 서버가 지키던 의자와 그릇 그대로다", true, { resumed: true, stool: 2, remaining: 4 }],
  ["줄이 없으면 혼자 먹은 한 입까지 들고 제 의자로 돌아온다", false, { resumed: false, stool: 2, remaining: 3 }],
];

test("혼자 도는 방에서 한 입 먹고 돌아온 손님: 서버가 의자를 지키는 동안에는 줄이 서 있어도 의자와 그릇을 잃지 않는다", async (t) => {
  for (const [label, withLine, kept] of blipRows) {
    const cart = await openCart(t, { ...lively, rules: patient, graceMs: 5000 });
    const sitters = await seatSix(cart, "blip");
    const [watcher, , eater] = sitters;
    eater.act("order");
    await eater.event("served");
    eater.act("eat");
    await eater.event("bite");
    const waiter = withLine ? await cart.enter({ room: "blip", name: "줄 선 손님" }) : null;
    waiter?.act("wait");
    await waiter?.event("waited");

    eater.ws.terminate();
    const back = await cart.enter({
      token: eater.token,
      extra: {
        id: eater.id,
        adopt: true,
        at: { x: stoolSpots[2].x, z: stoolSpots[2].z, yaw: Math.PI },
        ...bowlAt(2, { remaining: 3 }),
      },
    });
    await cart.settle(back, watcher);
    assert.deepEqual(
      { resumed: back.welcome.resumed, stool: back.seen().stool, remaining: back.seen().visit.remaining },
      kept,
      label,
    );
    assert.equal(back.seen().visit.phase, "served", label);
    assert.deepEqual(back.of("refused"), [], label);
    assert.deepEqual(lineSeen(watcher), { waiting: waiter ? [waiter.id] : [], held: [] }, label);
    assert.deepEqual(waiter?.of("called") ?? [], [], label);
  }
});

const playKinds = (g) =>
  g.events.filter((event) => ["played", "requested", "declined", "picking"].includes(event.kind));

test("놀이: 박수와 하이파이브는 같은 포장마차의 손님에게만 닿고, 옆 포장마차와 다른 방에는 닿지 않는다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: { ...fast, capacity: 3 } });
  const a = await cart.enter({ room: "hand", name: "하나" });
  const b = await cart.enter({ room: "hand", name: "둘" });
  const c = await cart.enter({ room: "hand", name: "셋" });
  const next = await cart.enter({ room: "hand-2", name: "옆 포장마차" });
  const other = await cart.enter({ room: "else", name: "다른 방" });
  assert.deepEqual([a.room, b.room, c.room, next.room, other.room], ["hand", "hand", "hand", "hand-2", "else"]);
  a.walk(0, 10);
  b.walk(1, 10);
  c.walk(0, 14);
  next.walk(1, 10);
  other.walk(1, 10);
  await cart.settle(a, b, c, next, other);
  await sleep(2000 / tickHz);
  const states = [a, b, c].map((g) => g.states);

  a.send({ type: "play", kind: "clap" });
  for (const g of [a, b, c])
    assert.deepEqual(
      pick(await g.event("played", a.id), "kind", "id", "play", "to", "only"),
      { kind: "played", id: a.id, play: "clap", to: undefined, only: undefined },
      "같은 포장마차의 모두가 듣는다",
    );

  a.send({ type: "play", kind: "highfive", target: next.id });
  assert.deepEqual(
    pick(await a.event("refused"), "action", "play", "reason", "only"),
    { action: "play", play: "highfive", reason: "target", only: a.id },
    "같은 자리에 서 있어도 옆 포장마차의 손님은 상대가 될 수 없다",
  );

  a.send({ type: "play", kind: "highfive", target: b.id });
  const asked = await b.event("requested", a.id);
  assert.deepEqual(pick(asked, "id", "only", "play", "to", "n"), {
    id: a.id,
    only: b.id,
    play: "highfive",
    to: b.id,
    n: 1,
  });
  assert.equal(asked.until - asked.t, 8000);
  assert.equal((await a.event("requested")).only, a.id);
  b.send({ type: "answer", n: asked.n, yes: true });
  for (const g of [a, b, c])
    assert.deepEqual(
      pick(await g.until(() => g.of("played", a.id)[1], "하이파이브"), "play", "to", "only"),
      { play: "highfive", to: b.id, only: undefined },
    );

  await cart.settle(a, b, c, next, other);
  await sleep(2000 / tickHz);
  assert.deepEqual(playKinds(c).map((event) => event.play), ["clap", "highfive"], "셋째 손님은 청을 듣지 않고 일어난 일만 듣는다");
  assert.deepEqual(playKinds(next), [], "옆 포장마차");
  assert.deepEqual(playKinds(other), [], "다른 방");
  assert.deepEqual(next.of("refused", a.id), []);
  assert.deepEqual([a, b, c].map((g) => g.states), states, "노는 것만으로는 상태 메시지가 가지 않는다");
  for (const g of [a, b, c, next, other]) assert.deepEqual(g.errors, []);
});

test("놀이: 예전 화면은 모르는 이벤트를 받으며 하던 일을 계속하고, 받지 못한 청은 시간이 지나 끝난다", async (t) => {
  const cart = await openCart(t, { rules: { ...fast, askMs: 150 } });
  const fresh = await cart.enter({ room: "mixed", name: "새 화면" });
  const old = await cart.enter({ room: "mixed", name: "예전 화면" });
  fresh.walk(stoolSpots[1].x, 2);
  old.send({ type: "move", x: stoolSpots[2].x, z: 2, yaw: Math.PI, moving: false, t: 5120 });
  await cart.settle(fresh, old);
  assert.deepEqual(pick(old.welcome.rules, "cookMs", "capacity"), { cookMs: fast.cookMs, capacity: 24 });
  assert.equal("run" in old.seen(fresh.id), false);

  fresh.send({ type: "play", kind: "laugh" });
  fresh.send({ type: "play", kind: "highfive", target: old.id });
  await old.event("played", fresh.id);
  const asked = await old.event("requested", fresh.id);
  assert.equal(asked.until - asked.t, 150);
  const lapsed = await fresh.event("declined");
  assert.deepEqual(pick(lapsed, "play", "to", "n", "why", "only"), {
    play: "highfive",
    to: old.id,
    n: asked.n,
    why: "expired",
    only: fresh.id,
  });
  assert.ok(lapsed.t - asked.t >= 150);

  old.act("sit", { stool: 2 });
  await old.event("sat");
  old.act("order");
  await old.event("served");
  old.act("eat");
  assert.equal((await fresh.event("bite", old.id)).remaining, fullBowl - 1);
  assert.deepEqual(old.errors, []);

  for (const [message, code] of [
    [{ type: "play", kind: "fly" }, "kind"],
    [{ type: "play", kind: "highfive" }, "target"],
    [{ type: "answer", n: 1 }, "answer"],
    [{ type: "calm", on: "yes" }, "calm"],
  ]) {
    const before = fresh.errors.length;
    fresh.send(message);
    await fresh.until(() => fresh.errors.length > before, "오류 " + code);
    assert.equal(fresh.errors.at(-1), code);
  }
});

// 골목: the vending machine and its can, the bench, the cat, the photo.
const vendingSpot = [-1.84, 11.25];
const benchFront = [
  [4.18, -0.62],
  [4.18, -1.12],
];
const byTheCrate = [-4.165, 1.646];
const playsHeard = (g) =>
  g.events
    .filter((event) => ["played", "requested", "declined"].includes(event.kind))
    .map((event) => [event.kind, event.play, event.id]);

test("골목: 캔, 건배, 마시기, 사진, 벤치, 고양이는 같은 포장마차의 손님만 듣고, 포장마차를 옮기면 캔은 두고 간다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: { ...fast, capacity: 3, cat: 2 } });
  const a = await cart.enter({ room: "lane", name: "하나" });
  const b = await cart.enter({ room: "lane", name: "둘" });
  const c = await cart.enter({ room: "lane", name: "셋" });
  const next = await cart.enter({ room: "lane-2", name: "옆 포장마차" });
  const other = await cart.enter({ room: "else", name: "다른 방" });
  assert.deepEqual([a.room, b.room, c.room, next.room, other.room], ["lane", "lane", "lane", "lane-2", "else"]);
  assert.deepEqual(pick(a.welcome.rules, "canMs", "catMs", "cat"), { canMs: 180000, catMs: 150000, cat: 2 });
  assert.deepEqual(a.welcome.plays.slice(0, 5), ["clap", "bow", "laugh", "rub_hands", "highfive"]);
  assert.equal("kinds" in a.welcome.rules, false, "방이 받는 종류는 인사에 한 번, 규칙과 따로 실린다");
  const here = [a, b, c];

  for (const g of [a, b, next, other]) g.walk(...vendingSpot);
  a.send({ type: "play", kind: "can" });
  for (const g of here) {
    const got = await g.event("played", a.id);
    assert.deepEqual(pick(got, "play", "only"), { play: "can", only: undefined });
    assert.equal(got.until - got.t, 180000);
    await g.until(() => g.seen(a.id).hold === "can", "캔을 든 손님이 스냅숏에 보임");
  }
  next.send({ type: "play", kind: "can" });
  await next.until(() => next.seen().hold === "can", "옆 포장마차의 손님도 제 캔을 뽑음");
  b.send({ type: "play", kind: "can" });
  await a.until(() => a.seen(b.id).hold === "can", "둘째 손님의 캔");

  a.send({ type: "play", kind: "cheers", target: next.id });
  assert.deepEqual(
    pick(await a.event("refused"), "action", "play", "reason"),
    { action: "play", play: "cheers", reason: "target" },
    "같은 자판기 앞에 캔을 들고 서 있어도 옆 포장마차의 손님과는 건배할 수 없다",
  );
  a.send({ type: "play", kind: "cheers", target: b.id });
  const asked = await b.event("requested", a.id);
  assert.deepEqual(pick(asked, "play", "to", "only"), { play: "cheers", to: b.id, only: b.id });
  b.send({ type: "answer", n: asked.n, yes: true });
  const heard = (g, id, kind) =>
    g.until(() => g.of("played", id).find((event) => event.play === kind), kind);
  for (const g of here) assert.equal((await heard(g, a.id, "cheers")).to, b.id);

  a.send({ type: "play", kind: "drink" });
  for (const g of here) await heard(g, a.id, "drink");
  a.send({ type: "play", kind: "photo" });
  for (const g of here) await heard(g, a.id, "photo");

  c.walk(...benchFront[1]);
  c.send({ type: "play", kind: "bench", pick: 1 });
  for (const g of here) {
    assert.equal((await heard(g, c.id, "bench")).seat, 1);
    await g.until(() => g.seen(c.id).bench === 1, "벤치에 앉은 손님이 스냅숏에 보임");
  }
  assert.deepEqual(pick(a.seen(c.id), "x", "z", "yaw", "stool", "moving"), {
    x: 4.18,
    z: -1.12,
    yaw: -1.571,
    stool: null,
    moving: false,
  });
  b.walk(...byTheCrate);
  b.send({ type: "play", kind: "pet" });
  for (const g of here) await heard(g, b.id, "pet");
  c.send({ type: "move", x: 3.6, z: -1, yaw: 0, moving: true });
  await a.until(() => !("bench" in a.seen(c.id)), "걸어 나온 손님은 일어선 것으로 보임");

  await cart.settle(a, b, c, next, other);
  await sleep(2000 / tickHz);
  assert.deepEqual(
    playsHeard(c),
    [
      ["played", "can", a.id],
      ["played", "can", b.id],
      ["played", "cheers", a.id],
      ["played", "drink", a.id],
      ["played", "photo", a.id],
      ["played", "bench", c.id],
      ["played", "pet", b.id],
    ],
    "셋째 손님은 청을 듣지 않고 일어난 일만 차례로 듣는다",
  );
  assert.deepEqual(playsHeard(next), [["played", "can", next.id]], "옆 포장마차는 제 캔 소리만 듣는다");
  assert.deepEqual(playsHeard(other), [], "다른 방");
  assert.equal(here.some((g) => g.state.guests.some((guest) => guest.id === next.id)), false);

  a.send({ type: "go", cart: 2 });
  await a.until(() => a.room === "lane-2", "옆 포장마차로 옮김");
  assert.equal("hold" in a.seen(), false, "캔은 두고 간다");
  assert.equal(a.seen(next.id).hold, "can", "그곳 손님의 캔은 보인다");
  await b.until(() => !b.seen(a.id), "떠난 손님");
  assert.equal(b.seen().hold, "can");
  for (const g of [a, b, c, next, other]) assert.deepEqual(g.errors, []);
});

test("골목: 식은 캔은 포장마차의 모두가 듣고, 벤치에 앉은 손님의 연결이 끊기면 자리가 비어 다른 손님이 앉는다", async (t) => {
  const cart = await openCart(t, { ...lively, graceMs: 3000, rules: { ...fast, canMs: 300 } });
  const a = await cart.enter({ room: "nap", name: "쉬는 손님" });
  const b = await cart.enter({ room: "nap", name: "둘" });
  a.walk(...vendingSpot);
  a.send({ type: "play", kind: "can" });
  const got = await b.event("played", a.id);
  const cold = await b.event("played", a.id, 2);
  assert.deepEqual([got.play, cold.play], ["can", "can_cold"]);
  assert.ok(cold.t - got.t >= 300 && cold.t - got.t < 300 + 4000 / tickHz, String(cold.t - got.t));
  assert.equal(got.until, got.t + 300);
  await b.until(() => !("hold" in b.seen(a.id)), "식은 캔은 손에 없음");

  a.walk(...benchFront[0]);
  b.walk(benchFront[0][0] - 0.5, benchFront[0][1]);
  a.send({ type: "play", kind: "bench", pick: 0 });
  await b.until(() => b.seen(a.id).bench === 0, "벤치에 앉음");
  b.send({ type: "play", kind: "bench", pick: 0 });
  assert.equal((await b.event("refused")).reason, "taken");
  a.ws.close();
  await b.until(() => !("bench" in b.seen(a.id)), "끊긴 손님의 자리가 빔");
  b.send({ type: "play", kind: "bench", pick: 0 });
  await b.until(() => b.seen().bench === 0, "그 자리에 앉음");
  const back = await cart.enter({ room: "nap", name: "쉬는 손님", token: a.token });
  assert.equal(back.welcome.resumed, true);
  assert.deepEqual(pick(back.seen(), "x", "z", "stool", "bench"), { x: 4.18, z: -0.62, stool: null, bench: undefined }, "돌아오면 벤치 앞에 서 있다");
  assert.deepEqual([b.errors, back.errors], [[], []]);
});

test("장난 받지 않기: 다른 손님의 스냅숏에 실리고, 들어올 때 켜 둘 수 있고, 포장마차를 옮겨도 끊겼다 돌아와도 남는다", async (t) => {
  const cart = await openCart(t, { ...lively, graceMs: 3000, rules: { ...fast, capacity: 2 } });
  const a = await cart.enter({ room: "calm", name: "조용한 손님" });
  const b = await cart.enter({ room: "calm", name: "둘" });
  const c = await cart.enter({ room: "calm-2", name: "옆 포장마차", extra: { calm: true } });
  assert.equal(c.room, "calm-2");
  assert.equal(c.seen().calm, true, "입장 인사에 실어 처음부터 켠다");
  assert.equal("calm" in a.seen(), false);

  a.send({ type: "calm", on: true });
  await b.until(() => b.seen(a.id).calm === true, "조용한 손님이 스냅숏에 보임");
  assert.deepEqual(b.events.filter((event) => event.id === a.id && event.kind !== "joined"), [], "이벤트는 없다");

  a.ws.close();
  await b.roundtrip();
  const back = await cart.enter({ room: "calm", name: "조용한 손님", token: a.token });
  assert.equal(back.welcome.resumed, true);
  assert.equal(back.seen().calm, true, "잠깐 끊겼다 돌아와도 켜져 있다");

  c.send({ type: "calm", on: false });
  await c.until(() => !("calm" in c.seen()), "끔");
  c.send({ type: "go", cart: 1 });
  await c.until(() => c.closed === null && c.of("refused").length === 1, "꽉 찬 포장마차");
  back.send({ type: "go", cart: 2 });
  await back.until(() => back.room === "calm-2", "옆 포장마차로 옮김");
  assert.equal(back.seen().calm, true, "옮겨 간 포장마차에서도 켜져 있다");
  await c.until(() => c.seen(back.id)?.calm === true, "그곳의 손님에게도 보임");
});

test("열두 손님이 한꺼번에 박수를 쳐도 모두가 열두 번을 듣고, 달리는 손님은 모두에게 run으로 보인다", async (t) => {
  const cart = await openCart(t, lively);
  const dozen = [];
  for (let n = 0; n < 12; n += 1)
    dozen.push(await cart.enter({ room: "claps", name: "열두글자이름의손님" + String(n).padStart(3, "0") }));
  assert.equal(new Set(dozen.map((g) => g.room)).size, 1);
  for (const g of dozen) g.send({ type: "play", kind: "clap" });
  for (const g of dozen) {
    await g.until(() => g.events.filter((event) => event.kind === "played").length === 12, "박수 열두 번");
    assert.deepEqual(
      g.events.filter((event) => event.kind === "played").map((event) => event.id).sort(),
      dozen.map((clapper) => clapper.id).sort(),
    );
  }
  for (const [n, g] of dozen.entries())
    g.send({ type: "move", x: 0.137 * n - 0.9, z: 6.6 + 0.123 * n, yaw: 2.957, moving: true });
  const [runner, watcher] = dozen;
  await watcher.until(() => dozen.every((g) => watcher.seen(g.id).moving), "모두 걷는 중");
  const walking = Buffer.byteLength(JSON.stringify({ type: "state", state: watcher.state }));
  runner.send({ type: "move", x: -0.9, z: 6.3, yaw: 2.957, moving: true, run: true });
  for (const g of dozen) await g.until(() => g.seen(runner.id).run === true, "달리는 손님");
  assert.deepEqual(dozen.filter((g) => "run" in watcher.seen(g.id)), [runner]);
  const running = Buffer.byteLength(JSON.stringify({ type: "state", state: watcher.state }));
  t.diagnostic(`state bytes over the wire: 12 walking ${walking}, one of them running ${running}`);
  assert.ok(walking < 3200 && running - walking <= 12, `${walking} ${running}`);
  runner.send({ type: "move", x: -0.9, z: 6.2, yaw: 2.957, moving: false });
  await watcher.until(() => !("run" in watcher.seen(runner.id)), "멈춤");
});

const playedAs = (g, id, play) =>
  g.until(() => g.of("played", id).find((event) => event.play === play), `${play} 이벤트`, 6000);
/** The owner's ladle and lines without their waits, and nobody rapped for eating slowly. */
const quickLadle = { rapLeadMs: 30, ownerGapMs: 30, slowMs: 6e7, slowHurriedMs: 6e7, lingerMs: 6e7 };

test("국자와 장난: 재촉하고, 흔들고, 뺏고, 이르고, 맞고, 꾸중 듣는 것은 그 포장마차의 손님만 듣고, 거절은 보낸 손님만 듣는다", async (t) => {
  const cart = await openCart(t, { ...lively, rules: { ...patient, ...quickLadle, prankRestMs: 300, capacity: 8 } });
  const sitters = await seatSix(cart, "ladle");
  const heckler = await cart.enter({ room: "ladle", name: "줄 선 손님" });
  const shaker = await cart.enter({ room: "ladle", name: "선 손님" });
  const next = await cart.enter({ room: "ladle-2", name: "옆 포장마차" });
  const other = await cart.enter({ room: "else", name: "다른 방" });
  assert.deepEqual([heckler.room, shaker.room, next.room, other.room], ["ladle", "ladle", "ladle-2", "else"]);
  assert.deepEqual(
    next.welcome.plays,
    ["clap", "bow", "laugh", "rub_hands", "highfive", "heckle", "tap", "shake", "steal", "tell", "can", "drink", "cheers", "bench", "pet", "photo", "goldfish", "goldfish_done", "shoot", "cork", "shoot_done", "takoyaki", "takoyaki_eat", "takoyaki_share", "jump", "dash", "kankeri", "kankeri_aim", "kankeri_drop", "kankeri_find", "kankeri_step", "daruma", "daruma_turn", "daruma_touch", "keidoro", "keidoro_catch", "keidoro_free", "beigoma", "beigoma_throw", "goshuin", "demae", "demae_done", "demae_quit", "demae_bump"],
    "인사에 손님이 보낼 수 있는 종류가 실린다",
  );
  assert.deepEqual(pick(next.welcome.rules, "rapLeadMs", "tellMs"), { rapLeadMs: 30, tellMs: 10000 });
  const here = [...sitters, heckler, shaker];
  const [, thief, victim] = sitters;
  thief.act("order");
  victim.act("order");
  await victim.event("served");
  heckler.act("wait");
  await heckler.event("waited");

  const heckle = (line) => heckler.send({ type: "play", kind: "heckle", target: victim.id, pick: line });
  heckle(2);
  const firstShout = performance.now();
  for (const g of here)
    assert.deepEqual(
      pick(await playedAs(g, heckler.id, "heckle"), "to", "line", "only"),
      { to: victim.id, line: 2, only: undefined },
      "누가 누구에게 몇 번째 말로 외쳤는지 포장마차의 모두가 듣는다",
    );
  shaker.send({ type: "play", kind: "heckle", target: victim.id, pick: 0 });
  assert.deepEqual(
    pick(await shaker.event("refused"), "action", "play", "reason", "only"),
    { action: "play", play: "heckle", reason: "line", only: shaker.id },
    "줄에 서지 않은 손님의 재촉",
  );

  shaker.walk(stoolSpots[2].x, stoolSpots[2].z + 0.55);
  shaker.send({ type: "play", kind: "shake", target: victim.id });
  const rest = await shaker.event("refused", shaker.id, 2);
  assert.deepEqual(
    pick(rest, "action", "play", "reason", "only"),
    { action: "play", play: "shake", reason: "rest", only: shaker.id },
    "방금 재촉받은 손님에게는 누구의 장난이든 조금 뒤에",
  );
  assert.ok(rest.wait > 0 && rest.wait <= 300, String(rest.wait));
  await sleep(300);
  shaker.send({ type: "play", kind: "shake", target: victim.id });
  for (const g of here)
    assert.deepEqual(pick(await playedAs(g, shaker.id, "shake"), "to", "only"), { to: victim.id, only: undefined });

  await sleep(300);
  thief.send({ type: "play", kind: "steal", target: victim.id });
  const stolen = await playedAs(victim, thief.id, "steal");
  assert.equal(stolen.to, victim.id);
  assert.ok(Number.isInteger(stolen.topping) && stolen.topping >= 0 && stolen.topping < 7, String(stolen.topping));
  for (const g of here) {
    assert.equal((await playedAs(g, thief.id, "steal")).topping, stolen.topping, "모두가 같은 토핑을 본다");
    assert.equal(g.seen(victim.id).lost, stolen.topping, "이벤트보다 먼저 온 스냅숏에 이미 실려 있다");
  }
  assert.deepEqual(Object.keys(heckler.seen(victim.id)).filter((key) => /rob|told/.test(key)), []);

  victim.send({ type: "play", kind: "tell" });
  for (const g of here) {
    assert.deepEqual(pick(await playedAs(g, victim.id, "tell"), "to", "only"), { to: thief.id, only: undefined });
    assert.deepEqual(
      pick(await playedAs(g, thief.id, "rap"), "by", "why", "hits", "only"),
      { by: "owner", why: "thief", hits: 2, only: undefined },
      "사장님이 도둑을 두 번 치는 것을 모두가 듣는다",
    );
  }
  const rapped = thief.of("played", thief.id).find((event) => event.play === "rap");
  assert.deepEqual(
    thief.trail.find(({ event }) => event === rapped).state.owner,
    { mode: "rap", guestId: thief.id, dish: null, until: rapped.t + 30 + 2500 },
    "그 이벤트가 올 때 스냅숏의 사장님은 이미 국자를 들고 있다",
  );
  victim.act("eat");
  assert.equal((await heckler.event("bite", victim.id)).remaining, fullBowl - 1, "털린 손님의 한 입은 그대로다");

  await sleep(Math.max(0, 3050 - (performance.now() - firstShout)));
  heckle(0);
  await sleep(3050);
  heckle(1);
  for (const g of here)
    assert.deepEqual(pick(await playedAs(g, heckler.id, "scold"), "by", "only"), { by: "owner", only: undefined });
  assert.equal(heckler.of("played", heckler.id).filter((event) => event.play === "heckle").length, 3, "세 번째 재촉까지는 들린다");
  heckle(2);
  const hushed = await heckler.until(() => heckler.of("refused").find((event) => event.reason === "tooSoon"), "입막음");
  assert.ok(hushed.wait > 25000 && hushed.wait <= 30000, String(hushed.wait));

  await cart.settle(...here, next, other);
  await sleep(2000 / tickHz);
  assert.deepEqual(playKinds(next), [], "옆 포장마차");
  assert.deepEqual(playKinds(other), [], "다른 방");
  for (const g of here.filter((guest) => guest !== heckler && guest !== shaker))
    assert.deepEqual(g.events.filter((event) => event.kind === "refused"), [], "거절은 보낸 손님만 듣는다");
  assert.deepEqual(
    playKinds(sitters[5]).map((event) => event.play),
    ["heckle", "shake", "steal", "tell", "rap", "heckle", "heckle", "scold"],
    "구경하는 손님이 들은 순서",
  );
  for (const g of [...here, next, other]) assert.deepEqual(g.errors, []);
});

test("국자: 예전 화면의 손님은 맞아도 털려도 모르는 채로 먹던 것을 먹고, 국자를 든 사장님에게 한 주문은 기다린다", async (t) => {
  const cart = await openCart(t, { rules: { ...fast, ...quickLadle, slowMs: 200, rapAgainMs: 6e7 } });
  const old = await cart.enter({ room: "mixed", name: "예전 화면" });
  const fresh = await cart.enter({ room: "mixed", name: "새 화면" });
  await old.sit(2);
  await fresh.sit(3);
  old.act("order");
  const served = await old.event("served");
  const rapped = await playedAs(old, old.id, "rap");
  assert.deepEqual(pick(rapped, "by", "why", "hits"), { by: "owner", why: "slow", hits: 2 });
  assert.ok(rapped.t - served.t >= 200, "그릇을 받고 slowMs 뒤");
  const { owner } = old.trail.find(({ event }) => event === rapped).state;
  assert.deepEqual(owner, { mode: "rap", guestId: old.id, dish: null, until: rapped.t + 2530 }, "예전 화면이 모르는 mode");

  fresh.act("order");
  const ordered = await fresh.event("ordered");
  old.act("eat");
  assert.equal((await fresh.event("bite", old.id)).remaining, fullBowl - 1, "맞는 동안에도 한 입은 그대로 먹힌다");
  const cooking = await fresh.event("cooking");
  assert.ok(ordered.t < owner.until, "국자가 끝나기 전에 한 주문");
  assert.equal(cooking.t, owner.until, "국자가 끝난 그 시각에 요리가 시작된다");
  await fresh.event("served");

  fresh.send({ type: "play", kind: "steal", target: old.id });
  const stolen = await playedAs(old, fresh.id, "steal");
  assert.equal(old.seen().lost, stolen.topping, "예전 화면은 읽지 않는 칸");
  assert.deepEqual(old.seen().visit, { phase: "served", dish: "shoyu", remaining: fullBowl - 1 });
  await sleep(fast.biteMs + 8);
  old.act("eat");
  assert.equal((await fresh.event("bite", old.id, 2)).remaining, fullBowl - 2, "털린 그릇도 남은 만큼 그대로 먹는다");
  assert.deepEqual([old.errors, fresh.errors], [[], []]);
});

test("혼자 놀다 돌아온 손님의 그릇: 털린 그릇은 돌아와도 털린 그릇이고, 그 일을 아직 이를 수 있다", async (t) => {
  const cart = await openCart(t, { rules: { ...patient, ...quickLadle }, graceMs: 5000 });
  const thief = await cart.enter({ room: "robbed", name: "도둑" });
  const victim = await cart.enter({ room: "robbed", name: "털린 손님" });
  await thief.sit(2);
  await victim.sit(3);
  victim.act("order");
  await victim.event("served");
  thief.send({ type: "play", kind: "steal", target: victim.id });
  const stolen = await playedAs(thief, thief.id, "steal");
  assert.equal(thief.seen(victim.id).lost, stolen.topping);

  // The victim's link is down long enough for the page to play alone: it takes a bite there and comes back with that bowl.
  victim.ws.terminate();
  const back = await cart.enter({
    token: victim.token,
    extra: { id: victim.id, adopt: true, at: { x: stoolSpots[3].x, z: 1.15, yaw: Math.PI }, ...bowlAt(3, { remaining: fullBowl - 1 }) },
  });
  assert.deepEqual([back.welcome.resumed, back.id], [false, victim.id], "혼자 먹은 한 입은 손님 쪽이 앞서 있다");
  assert.deepEqual(
    pick(back.seen(), "stool", "visit", "lost"),
    { stool: 3, visit: { phase: "served", dish: "shoyu", remaining: fullBowl - 1 }, lost: stolen.topping },
    "같은 자리의 같은 그릇이다: 빈 토핑은 돌아오지 않는다",
  );
  await thief.until(() => thief.seen(victim.id)?.visit.remaining === fullBowl - 1, "돌아온 손님");
  assert.equal(thief.seen(victim.id).lost, stolen.topping, "다른 손님의 화면에도");
  thief.send({ type: "play", kind: "steal", target: victim.id });
  assert.deepEqual(
    pick(await thief.event("refused"), "play", "reason"),
    { play: "steal", reason: "robbed" },
    "한 그릇에 한 번",
  );
  back.send({ type: "play", kind: "tell" });
  assert.deepEqual(pick(await playedAs(back, thief.id, "rap"), "by", "why"), { by: "owner", why: "thief" }, "돌아와서도 이를 수 있다");
  assert.deepEqual([thief.errors, back.errors], [[], []]);
});

test("혼자 놀다 돌아온 손님의 캔: 서버가 내보냈다 다시 들인 손님은 캔을 든 채이고, 캔은 뽑은 때부터 세어 식는다", async (t) => {
  const canMs = 3000;
  const cart = await openCart(t, { rules: { ...patient, ...quickLadle, canMs }, graceMs: 5000 });
  const guest = await cart.enter({ room: "kept-can", name: "캔 든 손님" });
  const other = await cart.enter({ room: "kept-can", name: "보는 손님" });
  guest.walk(...vendingSpot);
  guest.send({ type: "play", kind: "can" });
  const got = await playedAs(other, guest.id, "can");
  await guest.sit(3);
  guest.act("order");
  await guest.event("served");
  assert.equal(other.seen(guest.id).hold, "can");

  // The link is down long enough for the page to play alone: it takes a bite there and comes back with that bowl.
  guest.ws.terminate();
  const back = await cart.enter({
    token: guest.token,
    extra: { id: guest.id, adopt: true, at: { x: stoolSpots[3].x, z: 1.15, yaw: Math.PI }, ...bowlAt(3, { remaining: fullBowl - 1 }) },
  });
  assert.deepEqual([back.welcome.resumed, back.id], [false, guest.id], "혼자 먹은 한 입은 손님 쪽이 앞서 있다");
  assert.deepEqual(
    pick(back.seen(), "stool", "visit", "hold"),
    { stool: 3, visit: { phase: "served", dish: "shoyu", remaining: fullBowl - 1 }, hold: "can" },
    "같은 손님이다: 캔은 손에 그대로 있다",
  );
  await other.until(() => other.seen(guest.id)?.visit.remaining === fullBowl - 1, "돌아온 손님");
  assert.equal(other.seen(guest.id).hold, "can", "다른 손님의 화면에도");
  const cold = await playedAs(back, guest.id, "can_cold");
  assert.ok(cold.t - got.t >= canMs && cold.t - got.t < canMs + 4000 / tickHz, `새로 3초를 세지 않고 뽑은 때부터 센다 (${cold.t - got.t} ms)`);
  await other.until(() => !("hold" in other.seen(guest.id)), "식은 캔은 손에 없음");
  assert.deepEqual([other.errors, back.errors], [[], []]);
});

test("굴러다니는 캔: 찬 손님의 말을 같은 포장마차의 모두가 상태로 받고, 늦게 온 손님은 인사에서 멈춘 자리를 읽는다", async (t) => {
  const cart = await openCart(t);
  const kicker = await cart.enter({ room: "loose-cans", name: "차는 손님" });
  const watcher = await cart.enter({ room: "loose-cans", name: "보는 손님" });
  const other = await cart.enter({ room: "other-cans", name: "옆 포장마차" });
  assert.deepEqual(kicker.welcome.loose, ["can_0", "can_1", "can_2", "can_3", "can_4", "kick_can"], "방이 아는 것들은 인사에 실린다");
  assert.equal("loose" in kicker.welcome.state, false, "아무도 차지 않았으면 상태에는 없다");

  const rot = [0.707, 0, 0, 0.707];
  kicker.walk(-1.9, 12);
  watcher.walk(1, 4);
  kicker.send({ type: "loose", id: "can_0", at: [-2.3, 0.033, 11.8], rot });
  await watcher.until(() => watcher.state.loose?.can_0?.owner === kicker.id, "굴러가는 캔이 보는 손님에게 보임");
  // The watcher stands 8 m away and another guest is moving it: both are refused, silently.
  watcher.send({ type: "loose", id: "can_0", at: [-2, 0.033, 11], rot });
  watcher.send({ type: "loose", id: "can_1", at: [-2, 0.033, 12], rot });
  kicker.send({ type: "loose", id: "can_0", at: [-2.25, 0.033, 11.5], rot, rest: true });
  await watcher.until(() => watcher.state.loose?.can_0 && !("owner" in watcher.state.loose.can_0), "멈춘 캔");
  await cart.settle(kicker, watcher);
  assert.deepEqual(Object.keys(watcher.state.loose), ["can_0"], "보는 손님이 멀리서 찼다는 캔은 그대로다");
  assert.deepEqual(watcher.state.loose.can_0.at, [-2.25, 0.033, 11.5]);
  assert.deepEqual(kicker.state.loose, watcher.state.loose, "두 손님이 같은 것을 받는다");

  const late = await cart.enter({ room: "loose-cans", name: "늦게 온 손님" });
  assert.deepEqual(late.welcome.state.loose.can_0.at, [-2.25, 0.033, 11.5], "늦게 온 손님도 그 자리에서 본다");
  assert.equal("loose" in other.state, false, "다른 포장마차의 캔은 따로다");
  assert.deepEqual([kicker.errors, watcher.errors, late.errors], [[], [], []]);
});
