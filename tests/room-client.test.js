import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { WebSocketServer } from "ws";
import { attachRoom } from "../room.js";
import { connectRoom, phrases } from "../src/net/room-client.js";
import { fullBowl } from "../shared/dishes.js";
import { looseIn, things } from "../shared/loose.js";
import { plays } from "../shared/play.js";
import { publicRules, sendable, toClient } from "../shared/protocol.js";
import { createRoom, reduce, snapshot, stoolSpots } from "../shared/room-core.js";

const quiet = { newsMs: 600000, mealNewsMs: 600000 };
const fast = {
  cookMs: 120,
  serveMs: 40,
  greetMs: 40,
  biteMs: 30,
  sayMs: 20,
  ...quiet,
};
const tuning = {
  offlineAfterMs: 250,
  retryMinMs: 30,
  retryMaxMs: 80,
  pingMs: 40,
};
const look = { body: "b", scarf: "#3f6f8f" };

async function freePort() {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  await once(probe, "close");
  return port;
}

async function openCart(t, { port = 0, ...options } = {}) {
  const server = createServer();
  const rooms = attachRoom(server, {
    rules: fast,
    graceMs: 5000,
    alleyMs: 40,
    ...options,
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    rooms.shutdown();
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  };
  t.after(stop);
  return {
    rooms,
    port: server.address().port,
    url: `ws://127.0.0.1:${server.address().port}/room`,
    stop,
    dropSockets() {
      for (const socket of rooms.clients) socket.terminate();
    },
  };
}

function player(t, options = {}) {
  const client = connectRoom({ name: "손님", look, rules: fast, tuning, ...options });
  const p = {
    client,
    events: [],
    statuses: [client.status],
    states: 0,
    of: (kind) => p.events.filter((event) => event.kind === kind),
    me: () => client.state.guests.find((guest) => guest.id === client.id),
    seen: (id) => client.state.guests.find((guest) => guest.id === id),
    async until(predicate, label, ms = 4000) {
      const deadline = performance.now() + ms;
      for (;;) {
        const value = predicate();
        if (value) return value;
        if (performance.now() > deadline)
          throw Error(`기다리다 시간 초과: ${label} (${client.status})`);
        await sleep(4);
      }
    },
    event: (kind, count = 1, id) =>
      p.until(
        () => p.events.filter((e) => e.kind === kind && (!id || e.id === id))[count - 1],
        `${kind} ×${count}`,
      ),
    status: (wanted) => p.until(() => client.status === wanted, wanted),
    walkTo(stool) {
      client.move({ x: stoolSpots[stool].x, z: 2, yaw: Math.PI, moving: false });
    },
    async sit(stool) {
      p.walkTo(stool);
      client.act("sit", { stool });
      return p.until(() => p.me()?.stool === stool, "앉기");
    },
    async eat(times = 1) {
      for (let n = 0; n < times; n += 1) {
        const before = p.of("bite").filter((e) => e.id === client.id).length;
        client.act("eat");
        await p.until(
          () => p.of("bite").filter((e) => e.id === client.id).length > before,
          "한 입",
        );
        await sleep(fast.biteMs + 8);
      }
    },
  };
  client.on("event", (event) => p.events.push(event));
  client.on("status", (status) => p.statuses.push(status));
  client.on("state", () => {
    p.states += 1;
  });
  t.after(() => client.close());
  return p;
}

test("온라인: 약속한 인터페이스대로 두 손님이 서로의 방문을 본다", async (t) => {
  const cart = await openCart(t);
  const a = player(t, { name: "  하루  ", room: "duo", url: cart.url });

  assert.equal(a.client.status, "connecting");
  assert.equal(a.client.id, null);
  assert.deepEqual(a.client.state.guests, []);
  assert.deepEqual(a.client.state.stools, Array(6).fill(null));
  assert.equal(a.client.state.owner.mode, "idle");
  assert.equal(a.client.sample("nobody"), null);
  assert.equal(a.client.alley, null);
  assert.deepEqual(a.client.state.left, []);
  assert.equal(a.client.state.stack, 0);
  const alleys = [];
  a.client.on("alley", (alley) => alleys.push(alley));

  await a.status("online");
  assert.match(a.client.id, /^[a-z0-9]{8,16}$/);
  assert.equal(a.client.room, "duo");
  assert.equal(a.client.state.room, "duo");
  assert.deepEqual(Object.keys(a.client.state), [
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
  assert.deepEqual(a.client.alley, {
    cart: 1,
    chain: [{ cart: 1, guests: 1, seated: 0, waiting: 0 }],
    capacity: 6,
    places: 24,
    canOpen: false,
    open: 1,
    bowls: 0,
    yesterday: 0,
    top: null,
    night: a.client.alley.night,
  });
  assert.deepEqual(alleys, [a.client.alley], "입장할 때 한 번 알린다");
  assert.equal(a.me().name, "하루");
  assert.deepEqual(a.me().look, look);
  assert.deepEqual(a.me().visit, { phase: "street", dish: "shoyu", remaining: 5 });
  assert.equal(a.client.rules.biteMs, fast.biteMs);
  assert.ok(Math.abs(a.client.serverNow() - Date.now()) < 200);

  const b = player(t, { name: "유키", room: "duo", url: cart.url });
  await b.status("online");
  assert.notEqual(b.client.id, a.client.id);
  const joined = await a.event("joined", 1, b.client.id);
  assert.equal(joined.name, "유키");
  assert.equal(a.client.state.guests.length, 2);
  await a.until(() => a.client.alley.chain[0].guests === 2, "등불이 밝아진다");
  assert.equal(alleys.at(-1), a.client.alley);

  let muted = 0;
  const off = b.client.on("event", () => {
    muted += 1;
  });
  assert.equal(typeof off, "function");
  off();
  b.client.on("event", () => {
    throw Error("듣는 쪽 오류가 연결을 망가뜨리면 안 된다");
  });
  const quietConsole = t.mock.method(console, "error", () => {});

  await a.sit(2);
  assert.equal((await b.event("sat", 1, a.client.id)).stool, 2);
  assert.equal(muted, 0);
  assert.ok(quietConsole.mock.callCount() > 0);
  assert.equal(b.client.state.stools[2], a.client.id);
  await b.until(() => b.client.sample(a.client.id).z === stoolSpots[2].z, "앉은 자리");
  assert.deepEqual(b.client.sample(a.client.id), {
    x: stoolSpots[2].x,
    z: stoolSpots[2].z,
    yaw: b.seen(a.client.id).yaw,
    moving: false,
    running: false,
  });

  a.client.act("choose", { dish: "kimchi" });
  await b.until(() => b.seen(a.client.id).visit.dish === "kimchi", "고른 메뉴");
  a.client.act("order");
  assert.equal((await b.event("cooking", 1, a.client.id)).dish, "kimchi");
  assert.equal(b.client.state.owner.mode, "cooking");
  assert.ok(b.client.state.owner.until > b.client.state.serverTime);
  await b.event("served", 1, a.client.id);
  await a.eat(fullBowl);
  await b.event("finished", 1, a.client.id);
  assert.deepEqual(
    b.of("bite").map((bite) => [bite.remaining, bite.sip]),
    [
      [4, false],
      [3, false],
      [2, false],
      [1, false],
      [0, true],
    ],
  );

  a.client.say(1);
  const said = await b.event("said", 1, a.client.id);
  assert.equal(said.phrase, 1);
  assert.equal(said.text, phrases[1]);

  assert.equal(a.client.say("  국물이   진하네요 "), true);
  const typed = await b.event("said", 2, a.client.id);
  assert.deepEqual([typed.phrase, typed.text], [null, "국물이 진하네요"], "적은 말은 다듬어져 옆 손님에게 들린다");
  assert.equal((await a.event("said", 2, a.client.id)).text, typed.text, "말한 손님도 같은 글을 받는다");

  a.client.act("fly");
  a.client.act("stand");
  const stood = await b.event("stood", 1, a.client.id);
  assert.deepEqual(
    b.client.state.left,
    [{ stool: 2, dish: "kimchi", remaining: 0, at: stood.t, away: false }],
    "일어선 자리에 빈 그릇이 남는다",
  );
  await b.until(() => b.client.alley.bowls === 1, "오늘 밤 나간 그릇");
  assert.deepEqual(b.client.alley.top, { dish: "kimchi", count: 1 });
  a.client.close();
  await b.event("left", 1, a.client.id);
  assert.equal(b.client.state.guests.length, 1);
  assert.deepEqual(b.client.state.stools, Array(6).fill(null));
});

/** A socket whose next `pong` is handed over `hold.ms` late, as on a link that stalls for a moment. */
function stallingSocket(hold) {
  return class {
    constructor(address) {
      const real = new WebSocket(address);
      this.real = real;
      real.onopen = () => this.onopen?.();
      real.onclose = (event) => this.onclose?.(event);
      real.onerror = () => this.onerror?.();
      real.onmessage = (event) => {
        const late = hold.ms > 0 && JSON.parse(event.data).type === "pong" ? hold.ms : 0;
        if (!late) return this.onmessage?.(event);
        hold.ms = 0;
        hold.held += 1;
        setTimeout(() => {
          this.onmessage?.(event);
          hold.passed += 1;
        }, late);
      };
    }
    send(text) {
      this.real.send(text);
    }
    close() {
      this.real.close();
    }
  };
}

test("늦게 도착한 pong 하나가 서버 시계를 밀지 않는다", async (t) => {
  const cart = await openCart(t);
  const hold = { ms: 0, held: 0, passed: 0 };
  const p = player(t, {
    room: "clock",
    url: cart.url,
    WebSocket: stallingSocket(hold),
    tuning: { ...tuning, pingMs: 400 },
  });
  await p.status("online");
  const off = () => Math.abs(p.client.serverNow() - Date.now());
  await p.until(() => off() < 40, "서버 시계와 맞음");
  await sleep(500);
  assert.ok(off() < 40, `평소에는 서버 시계와 맞는다 (${off()}ms)`);

  // Held 650 ms, it lands between two pings, so nothing else corrects the clock for a while.
  hold.ms = 650;
  await p.until(() => hold.passed === 1, "붙잡아 둔 pong이 늦게 도착");
  assert.ok(off() < 40, `650ms 늦은 pong은 시계를 325ms 밀지 못한다 (${off()}ms)`);
  await sleep(500);
  assert.ok(off() < 40, `그 뒤의 pong으로는 계속 맞춘다 (${off()}ms)`);
  assert.equal(p.client.status, "online");
});

test("걷는 손님의 위치는 12Hz로 보내지고 받는 쪽에서 매끄럽게 이어진다", async (t) => {
  const cart = await openCart(t);
  const sent = [];
  class CountingSocket extends WebSocket {
    send(data) {
      sent.push(JSON.parse(data));
      super.send(data);
    }
  }
  const walker = player(t, { url: cart.url, room: "walk", WebSocket: CountingSocket });
  const watcher = player(t, { url: cart.url, room: "walk" });
  await walker.status("online");
  await watcher.status("online");
  const id = walker.client.id;
  await watcher.until(() => watcher.seen(id), "걷는 손님 보임");
  const start = walker.me();

  const speed = 2;
  const spanMs = 900;
  const samples = [];
  const began = performance.now();
  let pose = { x: start.x, z: start.z, yaw: Math.PI, moving: true };
  while (performance.now() - began < spanMs) {
    const elapsed = performance.now() - began;
    pose = { ...pose, z: start.z - (speed * elapsed) / 1000 };
    walker.client.move(pose);
    samples.push({ at: elapsed, ...watcher.client.sample(id, performance.now()), truth: pose.z });
    await sleep(8);
  }
  const moves = sent.filter((message) => message.type === "move");
  assert.ok(moves.length >= 7 && moves.length <= 13, "보낸 걸음 " + moves.length);
  assert.deepEqual(walker.client.sample(id), { ...pose, running: false }, "내 위치는 내가 보낸 그대로");

  const steady = samples.filter((sample) => sample.at > 350);
  assert.ok(steady.every((sample) => sample.moving), "걷는 동안에는 걷는 중으로 보인다");
  const gaps = steady.map((sample) => sample.z - sample.truth);
  assert.ok(
    gaps.every((gap) => gap > 0.05 && gap < 0.9),
    "조금 뒤에서 따라온다: " + gaps.map((gap) => gap.toFixed(2)).join(" "),
  );
  let stalls = 0;
  for (let n = 1; n < steady.length; n += 1) {
    const step = steady[n - 1].z - steady[n].z;
    const span = steady[n].at - steady[n - 1].at;
    assert.ok(step >= -1e-6, "뒤로 튀지 않는다");
    assert.ok(step <= (speed * span) / 1000 + 0.3, "앞으로 튀지 않는다: " + step);
    if (step === 0) stalls += 1;
  }
  assert.ok(stalls <= steady.length / 3, "멈칫한 프레임 " + stalls + "/" + steady.length);

  const stop = { ...pose, z: pose.z - 0.05, moving: false };
  walker.client.move(stop);
  await sleep(400);
  const { t: sentAt, ...lastMove } = sent.filter((message) => message.type === "move").at(-1);
  assert.deepEqual(lastMove, { type: "move", ...stop });
  assert.ok(Number.isInteger(sentAt));
  const rest = watcher.client.sample(id, performance.now());
  assert.ok(Math.abs(rest.z - stop.z) < 0.002);
  assert.equal(rest.moving, false);
});

test("앉은 손님의 시선은 바뀔 때만, 1초에 네 번까지만 가고, 마지막에 본 곳은 반드시 닿는다", async (t) => {
  const cart = await openCart(t);
  const sent = [];
  class CountingSocket extends WebSocket {
    send(data) {
      sent.push(JSON.parse(data));
      super.send(data);
    }
  }
  const looker = player(t, { url: cart.url, room: "gaze", WebSocket: CountingSocket });
  const watcher = player(t, { url: cart.url, room: "gaze" });
  await looker.status("online");
  await watcher.status("online");
  const id = looker.client.id;
  const gazes = () => sent.filter((message) => message.type === "gaze");
  const sees = (yaw, pitch, label) =>
    watcher.until(() => String(watcher.seen(id)?.gaze) === `${yaw},${pitch}`, label);
  const seesNone = (label) =>
    watcher.until(() => watcher.seen(id) && watcher.seen(id).gaze === undefined, label);

  looker.client.gaze({ yaw: -12, pitch: 0 });
  await sleep(300);
  assert.deepEqual(gazes(), [], "서 있는 동안에는 보내지 않는다");
  await looker.sit(2);

  const spanMs = 1100;
  const began = performance.now();
  for (let swing = 0; performance.now() - began < spanMs; swing += 1) {
    looker.client.gaze({ yaw: swing % 2 ? 12 : -12, pitch: 0 });
    await sleep(8);
  }
  const swings = gazes().length;
  assert.ok(
    swings >= 3 && swings <= Math.floor(spanMs / 250) + 1,
    `좌우로 계속 흔들어도 1초에 네 번: ${spanMs}ms 동안 ${swings}번`,
  );

  looker.client.gaze({ yaw: 7, pitch: -2 });
  await sees(7, -2, "마지막에 본 곳");
  assert.deepEqual(gazes().at(-1), { type: "gaze", yaw: 7, pitch: -2 });
  const settled = gazes().length;
  for (let frame = 0; frame < 40; frame += 1) {
    looker.client.gaze({ yaw: 7, pitch: -2 });
    await sleep(8);
  }
  assert.equal(gazes().length, settled, "같은 곳을 보는 동안에는 보내지 않는다");

  await sleep(260);
  looker.client.gaze({ yaw: 99.4, pitch: 99 });
  await sees(12, 5, "목이 닿는 데까지");
  assert.deepEqual(gazes().at(-1), { type: "gaze", yaw: 12, pitch: 5 }, "보내기 전에 줄인다");

  const held = gazes().length;
  cart.dropSockets();
  await looker.status("connecting");
  await looker.status("online");
  await watcher.status("online");
  await sees(12, 5, "끊긴 동안 방이 잊은 시선은 돌아오자마자 다시 간다");
  assert.deepEqual(gazes().slice(held), [{ type: "gaze", yaw: 12, pitch: 5 }]);

  cart.dropSockets();
  await looker.status("connecting");
  looker.client.gaze({ yaw: 3, pitch: 0 });
  await looker.status("online");
  await watcher.status("online");
  await sees(3, 0, "끊긴 사이에 돌린 고개는 돌아오자마자 간다");

  looker.client.act("stand");
  await looker.event("stood");
  await seesNone("일어서면 사라진다");
  const stoodAt = gazes().length;
  looker.client.gaze({ yaw: 3, pitch: 0 });
  await sleep(300);
  assert.equal(gazes().length, stoodAt, "일어선 뒤에는 보내지 않는다");
  await looker.sit(2);
  assert.equal(looker.me().gaze, undefined, "다시 앉으면 정면부터다");
  looker.client.gaze({ yaw: 3, pitch: 0 });
  await sees(3, 0, "다시 앉아 같은 곳을 보면 다시 보낸다");
});

test("혼자 도는 방에서도 시선은 내 손님에게 실리고, 일어서면 사라진다", async (t) => {
  const p = player(t, {});
  await p.until(() => p.me(), "내 손님");
  await p.sit(3);
  p.client.gaze({ yaw: -12, pitch: 2 });
  await p.until(() => String(p.me().gaze) === "-12,2", "내 시선");
  p.client.gaze({ yaw: 0, pitch: 0 });
  await p.until(() => p.me().gaze === undefined, "정면");
  await sleep(260);
  p.client.gaze({ yaw: 5, pitch: 0 });
  await p.until(() => String(p.me().gaze) === "5,0", "다시 옆");
  p.client.act("stand");
  await p.event("stood");
  assert.equal(p.me().gaze, undefined);
  assert.deepEqual(p.of("refused"), []);
});

test("연결이 잠깐 끊겨도 같은 방, 같은 자리로 돌아온다", async (t) => {
  const cart = await openCart(t);
  const a = player(t, { url: cart.url });
  const b = player(t, { url: cart.url });
  await a.status("online");
  await b.status("online");
  const { id, room } = a.client;
  assert.equal(b.client.room, room);
  await a.sit(1);
  a.client.act("order");
  await a.event("served");
  await a.eat(2);

  cart.dropSockets();
  await a.status("connecting");
  a.client.act("eat");
  assert.equal(a.of("refused").at(-1).reason, "connecting");
  await a.status("online");
  await b.status("online");

  assert.deepEqual(a.statuses, ["connecting", "online", "connecting", "online"]);
  assert.equal(a.client.id, id);
  assert.equal(a.client.room, room);
  assert.equal(a.me().stool, 1);
  assert.deepEqual(a.me().visit, { phase: "served", dish: "shoyu", remaining: 3 });
  assert.equal(b.seen(id).stool, 1);
  assert.deepEqual(b.of("left"), [], "잠깐 끊긴 손님은 떠난 것으로 보이지 않는다");
  await a.eat(1);
  await b.until(() => b.seen(id).visit.remaining === 2, "이어서 먹기");
});

test("서버가 없으면 혼자서도 방문 전체를 끝까지 할 수 있다", async (t) => {
  const port = await freePort();
  const p = player(t, { url: `ws://127.0.0.1:${port}/room`, room: "solo" });
  assert.equal(p.client.say("아직 아무도 없어요"), false, "들을 방이 아직 없으면 말은 가지 않는다");
  await p.status("offline");
  assert.deepEqual(p.statuses, ["connecting", "offline"]);
  assert.match(p.client.id, /^[a-z0-9]{8,16}$/);
  assert.equal(p.client.room, null, "오프라인에서는 초대할 방이 없다");
  await p.until(() => p.me(), "내 손님");
  assert.equal(p.me().visit.phase, "street");
  assert.ok(Math.abs(p.client.serverNow() - Date.now()) < 50);

  p.walkTo(3);
  await p.event("greeted");
  p.client.act("sit", { stool: 3 });
  assert.equal((await p.event("sat")).stool, 3);
  p.client.act("choose", { dish: "tantan" });
  p.client.act("order");
  await p.event("cooking");
  assert.equal(p.client.state.owner.mode, "cooking");
  await p.event("serving");
  assert.equal((await p.event("served")).dish, "tantan");
  await p.eat(fullBowl);
  assert.deepEqual(
    p.of("bite").map((bite) => bite.sip),
    [false, false, false, false, true],
  );
  await p.event("finished");
  p.client.say(0);
  assert.equal((await p.event("said")).text, phrases[0]);
  assert.equal(p.client.say(" 혼자 하는 말 씨발 "), true);
  assert.deepEqual(
    (({ id, phrase, text }) => [id, phrase, text])(await p.event("said", 2)),
    [p.client.id, null, "혼자 하는 말 **"],
    "혼자여도 내 말은 같은 규칙으로 다듬어져 내 말풍선이 된다",
  );
  p.client.act("stand");
  await p.event("stood");
  assert.deepEqual(p.client.state.stools, Array(6).fill(null));
  assert.equal(p.me().visit.phase, "street");
  assert.deepEqual(
    p.client.state.left.map(({ stool, dish, remaining, away }) => [stool, dish, remaining, away]),
    [[3, "tantan", 0, false]],
    "혼자서도 내 그릇은 자리에 남는다",
  );
  assert.equal(p.client.alley, null, "혼자 도는 방에는 골목 소식이 없다");
  assert.deepEqual(p.of("news"), []);

  const noNetwork = player(t, {});
  assert.equal(noNetwork.client.status, "offline", "주소가 없으면 곧바로 혼자 논다");
  await noNetwork.until(() => noNetwork.me(), "내 손님");
});

test("혼자 먹던 손님은 서버가 돌아오면 먹던 그릇 그대로 온라인 방에 합류한다", async (t) => {
  const port = await freePort();
  const url = `ws://127.0.0.1:${port}/room`;
  const a = player(t, { url, room: "comeback", name: "먼저 온 손님" });
  await a.status("offline");
  await a.sit(3);
  a.client.act("choose", { dish: "miso" });
  a.client.act("order");
  await a.event("served");
  await a.eat(2);
  const offlineId = a.client.id;

  const cart = await openCart(t, { port });
  await a.status("online");
  assert.equal(a.client.id, offlineId, "아이디가 바뀌지 않아 아바타가 이어진다");
  assert.equal(a.client.room, "comeback");
  assert.equal(a.me().stool, 3);
  assert.deepEqual(a.me().visit, { phase: "served", dish: "miso", remaining: 3 });
  assert.equal(cart.rooms.stats().guests, 1);

  const b = player(t, { url, room: "comeback", name: "나중 온 손님" });
  await b.status("online");
  await b.until(() => b.seen(offlineId), "먼저 온 손님이 보인다");
  assert.equal(b.seen(offlineId).stool, 3);
  assert.equal(b.seen(offlineId).visit.remaining, 3);
  await a.eat(1);
  await b.until(() => b.seen(offlineId).visit.remaining === 2, "온라인에서 이어 먹기");
  assert.deepEqual(a.statuses, ["connecting", "offline", "online"]);
  assert.deepEqual(
    a.events
      .filter((event) => event.id === offlineId && ["joined", "sat"].includes(event.kind))
      .map((event) => event.kind),
    ["joined", "sat"],
    "방이 바뀌어도 내 입장과 착석 소식은 한 번만 온다",
  );
});

test("끊긴 사이 혼자 일어선 손님은 돌아와서도 일어선 그대로다", async (t) => {
  const cart = await openCart(t);
  const a = player(t, {
    url: cart.url,
    room: "adopt",
    tuning: { ...tuning, offlineAfterMs: 120, retryMinMs: 700, retryMaxMs: 700 },
  });
  const b = player(t, { url: cart.url, room: "adopt" });
  await a.status("online");
  await b.status("online");
  const id = a.client.id;
  await a.sit(0);
  a.client.act("order");
  await a.event("served");
  await b.until(() => b.seen(id)?.visit.phase === "served", "먹는 모습");

  for (const socket of cart.rooms.clients) socket.terminate();
  await a.status("offline");
  assert.equal(a.me().stool, 0, "혼자 도는 방으로 자리째 넘어온다");
  await a.eat(1);
  a.client.act("stand");
  await a.event("stood");
  a.client.move({ x: 0, z: 3.5, yaw: 0, moving: false });

  await a.status("online");
  await b.status("online");
  assert.equal(a.client.id, id);
  assert.equal(cart.rooms.stats().guests, 2, "예전 자리의 유령이 남지 않는다");
  await a.until(() => a.me()?.z === 3.5, "걸어 나온 자리");
  assert.equal(a.me().stool, null);
  assert.equal(a.me().visit.phase, "street");
  await b.until(() => b.seen(id)?.stool === null && b.seen(id).z === 3.5, "일어선 모습");
  assert.deepEqual(b.client.state.stools, Array(6).fill(null));
});

test("서버가 식사 중에 재시작해도 혼자 이어 먹다가 다시 합류한다", async (t) => {
  const port = await freePort();
  const url = `ws://127.0.0.1:${port}/room`;
  const first = await openCart(t, { port });
  const a = player(t, { url, room: "restart" });
  await a.status("online");
  const id = a.client.id;
  await a.sit(4);
  a.client.act("choose", { dish: "tonkotsu" });
  a.client.act("order");
  await a.event("served");
  await a.eat(1);
  await a.until(() => a.client.alley.bowls === 1, "오늘 밤 나간 그릇");
  const alleys = [];
  a.client.on("alley", (alley) => alleys.push(alley));

  await first.stop();
  await a.status("connecting");
  await a.status("offline");
  assert.deepEqual(alleys, [null], "혼자가 되면 골목 소식도 비운다");
  assert.equal(a.client.alley, null);
  assert.equal(a.client.id, id);
  assert.equal(a.me().stool, 4);
  assert.deepEqual(a.me().visit, { phase: "served", dish: "tonkotsu", remaining: 4 });
  await a.eat(1);
  assert.equal(a.me().visit.remaining, 3);

  await openCart(t, { port });
  await a.status("online");
  assert.equal(a.client.id, id);
  assert.equal(a.client.room, "restart");
  assert.equal(a.me().stool, 4);
  assert.deepEqual(a.me().visit, { phase: "served", dish: "tonkotsu", remaining: 3 });
  assert.equal(alleys.at(-1), a.client.alley);
  assert.deepEqual(
    [a.client.alley.cart, a.client.alley.bowls],
    [1, 0],
    "기록 파일 없이 다시 뜬 서버는 오늘 밤을 처음부터 센다",
  );
  assert.deepEqual(a.statuses, [
    "connecting",
    "online",
    "connecting",
    "offline",
    "online",
  ]);
  await a.eat(3);
  await a.event("finished");
});

async function scriptedVisit(p) {
  const { client } = p;
  await p.until(() => p.me(), "내 손님");
  client.act("eat");
  await p.event("refused", 1);
  client.act("sit", { stool: 4 });
  await p.event("refused", 2);
  client.move({ x: stoolSpots[4].x, z: 2, yaw: Math.PI, moving: true });
  await p.event("greeted");
  client.act("sit", { stool: 4 });
  await p.event("sat");
  client.act("sit", { stool: 1 });
  await p.event("refused", 3);
  client.say(2);
  await p.event("said");
  client.act("choose", { dish: "tonkotsu" });
  client.act("choose", { dish: "ice-cream" });
  client.act("order");
  await p.event("served");
  await p.eat(fullBowl);
  client.act("eat");
  await p.event("refused", 4);
  client.act("again");
  client.act("choose", { dish: "miso" });
  client.act("order");
  await p.event("served", 2);
  await p.eat(1);
  client.act("stand");
  await p.event("stood");
  await sleep(120);
  const me = p.me();
  return {
    events: p.events.map(({ t: _t, wait: _wait, ...event }) => ({
      ...event,
      id: event.id === client.id ? "me" : event.id,
      ...(event.only ? { only: "me" } : {}),
    })),
    me: { ...me, id: "me", t: 0 },
    stools: client.state.stools,
    owner: client.state.owner,
    queue: client.state.queue,
  };
}

test("서버 방과 혼자 도는 방은 같은 입력에 같은 이벤트를 낸다", async (t) => {
  const cart = await openCart(t);
  const online = player(t, { url: cart.url, room: "parity", name: "같은 손님" });
  await online.status("online");
  const port = await freePort();
  const offline = player(t, {
    url: `ws://127.0.0.1:${port}/room`,
    room: "parity",
    name: "같은 손님",
  });
  await offline.status("offline");

  const [served, alone] = await Promise.all([
    scriptedVisit(online),
    scriptedVisit(offline),
  ]);
  assert.deepEqual(
    served.events.map((event) => event.kind),
    [
      "joined",
      "refused",
      "refused",
      "greeted",
      "sat",
      "refused",
      "said",
      "ordered",
      "cooking",
      "serving",
      "served",
      ...Array(fullBowl).fill("bite"),
      "finished",
      "refused",
      "ordered",
      "cooking",
      "serving",
      "served",
      "bite",
      "stood",
    ],
  );
  assert.deepEqual(alone.events, served.events);
  assert.deepEqual({ ...alone.me, x: 0, z: 0 }, { ...served.me, x: 0, z: 0 });
  assert.ok(Math.hypot(alone.me.x - served.me.x, alone.me.z - served.me.z) < 0.002);
  assert.deepEqual(alone.stools, served.stools);
  assert.deepEqual(alone.owner, served.owner);
  assert.deepEqual(alone.queue, served.queue);
});

test("가득 찬 포장마차는 손님을 돌려보내고, 돌려보내진 화면은 다시 걸지도 혼자 놀지도 않는다", async (t) => {
  const cart = await openCart(t, { rules: { ...fast, capacity: 2 } });
  for (let n = 0; n < 2; n += 1) {
    const p = player(t, { url: cart.url, room: "party", name: "일행" + n });
    await p.status("online");
  }
  const late = player(t, { url: cart.url, room: "party", name: "늦은 친구" });
  await late.status("full");
  await sleep(600);
  assert.equal(late.client.status, "full", "혼자 노는 방으로 가지 않는다");
  assert.equal(late.client.room, null);
  assert.deepEqual(late.of("moved"), [], "옆 포장마차로 몰래 보내지 않는다");
  assert.equal(cart.rooms.stats().guests, 2, "다시 걸지 않는다");
});

test("주소창에 적은 방 이름은 한글이든 길든 그 이름만의 방이 된다", async (t) => {
  const cart = await openCart(t);
  const enter = async (room) => {
    const p = player(t, { url: cart.url, room });
    await p.status("online");
    return p;
  };
  const names = [
    "민지네",
    " 민지네 ",
    "우리 팀",
    "team-lunch-friday-night-ramen-cart",
    "my_room",
    "Bambi-1a2b",
    undefined,
  ];
  const [minji, friend, ...others] = await Promise.all(names.map(enter));
  const [, , , plain, open] = others;

  assert.match(minji.client.room, /^r-[a-z0-9]+$/);
  assert.equal(friend.client.room, minji.client.room);
  await minji.until(() => minji.client.state.guests.length === 2, "같은 이름으로 온 친구");
  assert.equal(plain.client.room, "bambi-1a2b", "쓸 수 있는 코드는 그대로 쓴다");
  assert.equal(open.client.room, "bambi", "이름이 없으면 빈 자리가 있는 공개 서버");
  assert.equal(new Set([minji, ...others].map((p) => p.client.room)).size, 6);
  for (const p of others)
    assert.equal(p.client.state.guests.length, 1, p.client.room + "에는 혼자다");

  const invited = await enter(minji.client.room);
  assert.equal(invited.client.room, minji.client.room, "초대 링크의 코드는 같은 방으로 간다");
  await minji.until(() => minji.client.state.guests.length === 3, "초대받은 손님");
});

/** Sitters are left in peace, so a test about the line sees only the line. */
const patient = { ...fast, idleAskMs: 6e7, doneAskMs: 6e7 };

/** Six players of one cart, each on the stool of their number. */
async function seatSix(t, cart, room) {
  const sitters = [];
  for (let stool = 0; stool < 6; stool += 1) {
    sitters.push(player(t, { url: cart.url, room, name: "앉은손님" + stool }));
    await sitters[stool].status("online");
    await sitters[stool].sit(stool);
  }
  return sitters;
}

test("줄: 줄과 맡아 둔 의자는 상태로, 부름과 거절은 이벤트로, 줄에 관한 행동은 act로 오간다", async (t) => {
  const cart = await openCart(t, { rules: patient });
  const sitters = await seatSix(t, cart, "line");
  const a = player(t, { url: cart.url, room: "line", name: "기다리는 손님" });
  await a.status("online");
  assert.deepEqual([a.client.state.waiting, a.client.state.held], [[], []]);
  assert.deepEqual(
    (({ capacity, callMs, holdMs }) => ({ capacity, callMs, holdMs }))(a.client.rules),
    { capacity: 24, callMs: 20000, holdMs: 25000 },
  );

  a.walkTo(2);
  a.client.act("sit", { stool: 2 });
  const full = await a.event("refused");
  assert.deepEqual(
    { ...full, t: 0 },
    { kind: "refused", id: a.client.id, t: 0, only: a.client.id, action: "sit", reason: "full", ahead: 0 },
  );

  a.client.act("wait");
  assert.equal((await a.event("waited")).place, 1);
  assert.deepEqual(a.client.state.waiting, [a.client.id]);
  await a.until(() => a.client.alley.chain[0].waiting === 1, "골목 소식의 대기 수");
  assert.deepEqual(a.client.alley.chain, [{ cart: 1, guests: 7, seated: 6, waiting: 1 }]);
  assert.equal(a.client.alley.canOpen, true, "의자가 모두 차면 새 포장마차를 열 수 있다");

  sitters[2].client.act("stand");
  const call = await a.event("called");
  assert.deepEqual(a.client.state.held, [
    { stool: 2, id: a.client.id, until: call.until, accepted: false },
  ]);
  const left = call.until - a.client.serverNow();
  assert.ok(left > 19000 && left <= 20000, "남은 시간은 서버 시계로 센다: " + left);

  a.client.act("accept");
  const accepted = await a.event("accepted");
  assert.equal(a.client.state.held[0].accepted, true);
  assert.equal(a.client.state.held[0].until, accepted.until);
  await a.sit(2);
  assert.deepEqual([a.client.state.waiting, a.client.state.held], [[], []]);
  assert.equal(sitters[0].client.state.stools[2], a.client.id);
  assert.deepEqual(
    sitters[0].events.filter((event) => event.id === a.client.id).map((event) => event.kind),
    ["joined", "greeted", "waited", "called", "accepted", "sat"],
    "다른 손님은 거절만 빼고 같은 소식을 듣는다",
  );
});

test("혼자 도는 방: 줄은 언제나 비어 있고, 줄에 관한 행동과 포장마차 고르기는 거절된다", async (t) => {
  const port = await freePort();
  const p = player(t, { url: `ws://127.0.0.1:${port}/room`, room: "alone" });
  assert.deepEqual([p.client.state.waiting, p.client.state.held], [[], []], "연결 전에도 읽을 수 있다");
  p.client.go({ open: true });
  assert.deepEqual(
    p.of("refused").map(({ action, reason }) => [action, reason]),
    [["go", "connecting"]],
  );
  await p.status("offline");
  await p.until(() => p.me(), "내 손님");
  assert.equal(p.client.rules.capacity, 24);

  const rows = [
    ["wait", "free"],
    ["unwait", "notWaiting"],
    ["accept", "notCalled"],
  ];
  for (const [n, [action, reason]] of rows.entries()) {
    p.client.act(action);
    const refused = await p.event("refused", n + 2);
    assert.deepEqual([refused.action, refused.reason, refused.only], [action, reason, p.client.id]);
  }
  p.client.go({ cart: 2 });
  p.client.go({ open: true });
  assert.deepEqual(
    p.of("refused").slice(-2).map(({ action, reason }) => [action, reason]),
    [
      ["go", "offline"],
      ["go", "offline"],
    ],
    "혼자서는 다른 포장마차가 없다",
  );

  await p.sit(4);
  p.client.act("order");
  await p.event("served");
  await p.eat(fullBowl);
  p.client.act("again");
  await p.until(() => p.me().visit.phase === "menu", "한 그릇 더");
  assert.deepEqual([p.client.state.waiting, p.client.state.held], [[], []]);
  assert.deepEqual(p.events.filter(({ kind }) => ["waited", "called", "asked", "went"].includes(kind)), []);
  assert.equal(p.client.alley, null);
});

test("포장마차 고르기: go로 옮기면 새 포장마차의 상태 다음에 went를 듣고, 그 포장마차의 어귀에 선다", async (t) => {
  const cart = await openCart(t, { rules: patient, goMs: 0 });
  const sitters = await seatSix(t, cart, "hop");
  const a = player(t, { url: cart.url, room: "hop", name: "옮기는 손님" });
  await a.status("online");
  const id = a.client.id;
  a.client.move({ x: 2.1, z: 3, yaw: Math.PI, moving: false });
  await sitters[0].until(() => sitters[0].seen(id)?.z === 3, "포장마차 앞에 선 모습");
  await a.until(() => a.client.alley.canOpen, "의자가 모두 찼다는 소식");

  a.client.go({ cart: 4 });
  const gone = await a.event("refused");
  assert.deepEqual(
    { ...gone, t: 0 },
    { kind: "refused", id, t: 0, only: id, action: "go", reason: "gone", cart: 4 },
  );
  assert.equal(a.client.room, "hop");

  const alleys = [];
  a.client.on("alley", (alley) => alleys.push(alley));
  a.client.go({ open: true });
  const went = await a.event("went");
  assert.deepEqual({ ...went, t: 0 }, { kind: "went", id, t: 0, from: 1, cart: 2 });
  assert.equal(a.client.id, id, "아이디가 그대로라 아바타가 이어진다");
  assert.equal(a.client.room, "hop-2");
  assert.equal(a.client.status, "online");
  assert.deepEqual(a.statuses, ["connecting", "online"], "옮기는 동안 연결은 끊기지 않는다");
  assert.equal(alleys[0].cart, 2, "went보다 먼저 새 포장마차의 골목 소식이 온다");
  assert.deepEqual(a.client.state.guests.map((guest) => guest.name), ["옮기는 손님"]);
  const here = a.client.sample(id);
  assert.ok(here.z > 6 && here.z < 10, "옛 포장마차에서 서 있던 곳이 아니라 새 포장마차의 골목 어귀다: " + here.z);
  assert.deepEqual([here.x, here.z], [a.me().x, a.me().z]);
  assert.deepEqual(a.of("moved"), [], "스스로 옮긴 것은 안내받은 것과 다르다");
  await sitters[0].event("left", 1, id);

  cart.dropSockets();
  await a.status("connecting");
  await a.status("online");
  assert.equal(a.client.room, "hop-2", "끊겼다 돌아와도 옮겨 간 포장마차다");
  assert.equal(a.of("went").length, 1);

  a.client.go({ cart: 1 });
  assert.deepEqual(
    (({ from, cart: to }) => [from, to])(await a.event("went", 2)),
    [2, 1],
  );
  assert.equal(a.client.room, "hop");
  await sitters[0].until(() => sitters[0].seen(id), "돌아온 손님");
});

const awayRows = [
  ["기다려 주는 동안 돌아오면 줄의 자리 그대로다", 5000, true],
  ["기다려 주는 시간이 지나 돌아오면 줄 밖에 선다", 150, false],
];

test("혼자 도는 방에서 먹다 돌아온 손님은 줄이 있으면 의자를 얻지 못하고 서서 돌아오며, 줄의 자리는 서버가 기다려 준 동안만 남는다", async (t) => {
  for (const [label, graceMs, kept] of awayRows) {
    const cart = await openCart(t, { rules: patient, graceMs });
    const sitters = await seatSix(t, cart, "fair");
    const waiter = player(t, { url: cart.url, room: "fair", name: "줄 선 손님" });
    await waiter.status("online");
    waiter.client.act("wait");
    await waiter.event("waited");
    const a = player(t, {
      url: cart.url,
      room: "fair",
      name: "혼자 먹고 온 손님",
      tuning: { ...tuning, offlineAfterMs: 120, retryMinMs: 1200, retryMaxMs: 1200 },
    });
    await a.status("online");
    const id = a.client.id;
    a.client.act("wait");
    assert.equal((await a.event("waited")).place, 2);

    // Only this guest's link drops: theirs is the socket the room took in last.
    [...cart.rooms.clients].at(-1).terminate();
    await a.status("offline");
    assert.deepEqual(a.client.state.waiting, [], "혼자 도는 방에는 줄이 없다");
    await a.sit(2);
    a.client.act("order");
    await a.event("served");
    await a.eat(1);
    sitters[2].client.act("stand");
    await waiter.event("called");
    if (!kept) await waiter.event("left", 1, id);

    await a.status("online");
    await a.until(() => a.me(), "돌아온 손님");
    assert.equal(a.client.id, id);
    assert.equal(a.me().stool, null, "혼자 먹던 그릇을 들고 줄을 건너뛰지 못한다: " + label);
    assert.equal(a.me().visit.phase, "street");
    assert.deepEqual(a.client.state.held.map((hold) => hold.id), [waiter.client.id]);
    assert.equal(a.client.state.stools[2], null);
    assert.deepEqual(a.client.state.waiting, kept ? [id] : [], label);
    assert.deepEqual(
      a.of("refused").map(({ action, reason, ahead, returning }) => ({ action, reason, ahead, returning })),
      kept ? [] : [{ action: "sit", reason: "full", ahead: 1, returning: true }],
      label,
    );
    if (kept) continue;
    a.client.act("wait");
    assert.equal((await a.event("waited", 2)).place, 1, "다시 줄 맨 뒤에 선다");
  }
});

test("놀이: 약속한 인터페이스대로 박수는 모두가 듣고, 하이파이브는 청하고 받아 이루어지고, 달리기와 장난 받지 않기는 상태로 보인다", async (t) => {
  const cart = await openCart(t);
  const sent = [];
  class CountingSocket extends WebSocket {
    send(data) {
      sent.push(JSON.parse(data));
      super.send(data);
    }
  }
  const a = player(t, { url: cart.url, room: "play", name: "하나", WebSocket: CountingSocket });
  assert.equal(a.client.answer(1, true), false, "방이 아직 없으면 답은 가지 않는다");
  a.client.play("clap");
  assert.deepEqual(
    a.of("refused").map(({ id, only, action, play, reason }) => ({ id, only, action, play, reason })),
    [{ id: null, only: null, action: "play", play: "clap", reason: "connecting" }],
    "연결 중에 한 놀이는 거절로 알려 준다",
  );
  const b = player(t, { url: cart.url, room: "play", name: "둘" });
  await a.status("online");
  await b.status("online");
  assert.deepEqual([a.client.rules.askMs, a.client.rules.pickMs], [8000, 5000]);
  a.client.move({ x: 0, z: 10, yaw: Math.PI, moving: false });
  b.client.move({ x: 1, z: 10, yaw: Math.PI, moving: false });
  await a.until(() => a.seen(b.client.id)?.x === 1, "둘이 가까이 섬");

  a.client.play("clap");
  for (const p of [a, b])
    assert.deepEqual(
      (({ kind, id, play }) => ({ kind, id, play }))(await p.event("played")),
      { kind: "played", id: a.client.id, play: "clap" },
    );

  a.client.play("highfive", { target: b.client.id });
  const asked = await b.event("requested");
  assert.deepEqual(
    (({ id, only, play, to }) => ({ id, only, play, to }))(asked),
    { id: a.client.id, only: b.client.id, play: "highfive", to: b.client.id },
  );
  const left = asked.until - b.client.serverNow();
  assert.ok(left > 7000 && left <= 8000, "남은 시간은 서버 시계로 센다: " + left);
  assert.equal((await a.event("requested")).n, asked.n, "청한 손님도 같은 청을 듣는다");
  assert.equal(b.client.answer(asked.n, true), true);
  for (const p of [a, b])
    assert.deepEqual(
      (({ id, play, to }) => ({ id, play, to }))(await p.event("played", 2)),
      { id: a.client.id, play: "highfive", to: b.client.id },
    );
  b.client.pick(asked.n, 1);
  assert.deepEqual(
    (({ action, reason, n }) => ({ action, reason, n }))(await b.event("refused")),
    { action: "answer", reason: "gone", n: asked.n },
    "끝난 청에 보낸 것은 거절로 돌아온다",
  );

  b.client.calm(true);
  await a.until(() => a.seen(b.client.id).calm === true, "장난을 받지 않는 손님");
  b.client.calm(true);
  b.client.calm(false);
  await a.until(() => !("calm" in a.seen(b.client.id)), "켰다가 바로 꺼도 마지막 것이 남는다");

  const run = { x: 0, z: 9.7, yaw: Math.PI, moving: true, running: true };
  a.client.move(run);
  assert.deepEqual(a.client.sample(a.client.id), run, "내 달리기는 내가 보낸 그대로");
  await b.until(() => b.seen(a.client.id).run === true, "달리는 손님");
  await b.until(() => b.client.sample(a.client.id).running, "받는 쪽에서도 달리는 것으로 이어진다");
  const { t: stamp, ...lastMove } = sent.filter((message) => message.type === "move").at(-1);
  assert.deepEqual(lastMove, { type: "move", x: 0, z: 9.7, yaw: Math.PI, moving: true, run: true });
  await sleep(120);
  a.client.move({ x: 0, z: 9.6, yaw: Math.PI, moving: false, running: true });
  assert.equal(a.client.sample(a.client.id).running, false, "멈춘 손님은 달리지 않는다");
  await b.until(() => !("run" in b.seen(a.client.id)), "멈춤");
  await b.until(() => b.client.sample(a.client.id).running === false, "받는 쪽에서도 멈춤");
  assert.equal("run" in sent.filter((message) => message.type === "move").at(-1), false);

  cart.dropSockets();
  await b.status("connecting");
  b.client.calm(true);
  await b.status("online");
  await a.status("online");
  await a.until(() => a.seen(b.client.id)?.calm === true, "끊긴 사이 켠 것도 돌아와서 전해진다");
});

test("혼자 도는 방: 감정 표현과 달리기와 장난 받지 않기는 되고, 청은 받을 손님이 없어 거절되며, 서버가 돌아오면 켜 둔 것이 따라간다", async (t) => {
  const port = await freePort();
  const url = `ws://127.0.0.1:${port}/room`;
  const p = player(t, { url, room: "alone", calm: true });
  await p.status("offline");
  await p.until(() => p.me(), "내 손님");
  assert.equal(p.me().calm, true, "처음부터 켜 둔 채로 들어온다");
  assert.deepEqual([p.client.rules.askMs, p.client.rules.pickMs], [8000, 5000]);

  for (const kind of ["clap", "bow", "laugh", "rub_hands"]) p.client.play(kind);
  await p.event("played", 4);
  assert.deepEqual(
    p.of("played").map(({ id, play }) => [id, play]),
    ["clap", "bow", "laugh", "rub_hands"].map((kind) => [p.client.id, kind]),
  );
  p.client.play("clap");
  assert.deepEqual(
    (({ action, play, reason }) => ({ action, play, reason }))(await p.event("refused")),
    { action: "play", play: "clap", reason: "tooSoon" },
    "혼자여도 같은 표의 쉬는 시간을 지킨다",
  );

  p.client.play("highfive", { target: "k3j2h1g0f9" });
  assert.deepEqual(
    (({ action, play, reason }) => ({ action, play, reason }))(await p.event("refused", 2)),
    { action: "play", play: "highfive", reason: "target" },
  );
  p.client.answer(1, true);
  assert.equal((await p.event("refused", 3)).reason, "gone");
  assert.deepEqual(p.of("requested"), []);

  p.client.calm(false);
  await p.until(() => !("calm" in p.me()), "끔");
  p.client.calm(true);
  await p.until(() => p.me().calm === true, "다시 켬");

  p.client.move({ x: 0, z: 12, yaw: 0, moving: true, running: true });
  await p.until(() => p.me().run === true, "혼자서도 달린다");
  assert.equal(p.client.sample(p.client.id).running, true);
  p.client.move({ x: 0, z: 12.2, yaw: 0, moving: false });
  await p.until(() => !("run" in p.me()), "멈춤");

  await openCart(t, { port });
  await p.status("online");
  assert.equal(p.me().calm, true, "온라인 방에 들어갈 때 인사에 실려 간다");
  const watcher = player(t, { url, room: "alone" });
  await watcher.status("online");
  await watcher.until(() => watcher.seen(p.client.id)?.calm === true, "다른 손님에게도 보임");
});

test("혼자 도는 방의 골목: 캔을 뽑아 마시다 식고, 벤치에 앉았다 걸어 나오고, 고양이를 쓰다듬고, 사진을 알린다", async (t) => {
  const p = player(t, { rules: { ...fast, canMs: 400, cat: "crate" } });
  await p.until(() => p.me(), "내 손님");
  const { canMs, catMs, cat, kinds } = p.client.rules;
  assert.deepEqual({ canMs, catMs, cat }, { canMs: 400, catMs: 150000, cat: "crate" });
  assert.deepEqual(kinds, sendable(plays), "혼자 도는 방도 받는 종류를 같은 자리에 둔다");
  const heard = () => p.of("played").map((event) => event.play);
  const still = (x, z) => p.client.move({ x, z, yaw: 0, moving: false });

  still(-1.84, 11.25);
  p.client.play("can");
  await p.until(() => p.me().hold === "can", "캔");
  assert.equal(p.of("played")[0].until, p.of("played")[0].t + 400);
  p.client.play("drink");
  await p.event("played", 2);
  p.client.play("cheers", { target: "k3j2h1g0f9" });
  assert.deepEqual(
    (({ play, reason }) => ({ play, reason }))(await p.event("refused")),
    { play: "cheers", reason: "target" },
    "혼자서는 건배할 손님이 없다",
  );
  await p.until(() => !("hold" in p.me()), "식은 캔");
  assert.deepEqual(heard(), ["can", "drink", "can_cold"]);

  still(4.18, -1.12);
  p.client.play("bench", { pick: 1 });
  await p.until(() => p.me().bench === 1, "벤치");
  await p.until(() => {
    const at = p.client.sample(p.client.id);
    return at.x === 4.18 && at.z === -1.12 && at.yaw === -1.571 && !at.moving;
  }, "앉은 동안에는 방이 적은 자리와 방향이 내 자세다");
  still(4.3, -1);
  await sleep(150);
  assert.equal(p.me().bench, 1, "가만히 있는 자세로는 일어서지 않는다");
  p.client.move({ x: 3.9, z: -1.1, yaw: 0, moving: true });
  await p.until(() => !("bench" in p.me()), "걸어 나오면 일어선다");
  assert.deepEqual([p.me().x, p.me().z], [3.9, -1.1]);

  still(-4.165, 1.646);
  p.client.play("pet");
  p.client.play("photo");
  await p.event("played", 6);
  assert.deepEqual(heard(), ["can", "drink", "can_cold", "bench", "pet", "photo"]);
  assert.deepEqual(p.of("refused").length, 1);
});

test("골목을 모르는 지난 서버: 감정 표현은 보내고, 캔과 건배와 벤치와 고양이와 사진은 보내지 않고 까닭을 알려 준다", async (t) => {
  // The server of the first play round: its welcome has `askMs` and names no kinds, and a kind it does not know is an error.
  const port = await freePort();
  const got = [];
  const old = new WebSocketServer({ port, host: "127.0.0.1" });
  await once(old, "listening");
  t.after(() => {
    for (const socket of old.clients) socket.terminate();
    old.close();
  });
  old.on("connection", (socket) => {
    const room = createRoom({ code: "first" });
    const send = (message) => socket.send(JSON.stringify(message));
    socket.on("message", (data) => {
      const message = JSON.parse(data);
      got.push(message);
      if (message.type === "ping") return send(toClient.pong(message.t, Date.now()));
      if (message.type !== "hello") return;
      reduce(room, { type: "join", id: "oldguest01", name: message.name, look: message.look }, Date.now());
      const welcome = toClient.welcome({ id: "oldguest01", room: "first", rules: room.rules, state: snapshot(room) });
      for (const later of ["canMs", "catMs", "cat"]) delete welcome.rules[later];
      send(welcome);
    });
  });

  const p = player(t, { url: `ws://127.0.0.1:${port}/room`, room: "first" });
  await p.status("online");
  assert.deepEqual([p.client.rules.askMs, p.client.rules.kinds], [8000, undefined]);
  p.client.play("clap");
  const later = ["can", "drink", "cheers", "bench", "pet", "photo"];
  for (const kind of later) p.client.play(kind, { target: "k3j2h1g0f9", pick: 0 });
  assert.deepEqual(
    p.of("refused").map(({ action, play, reason }) => ({ action, play, reason })),
    later.map((play) => ({ action: "play", play, reason: "noPlay" })),
    "그 방이 모르는 종류는 그렇다고 바로 알려 준다",
  );
  await p.until(() => got.some((message) => message.type === "play"), "박수는 간다");
  await sleep(80);
  assert.deepEqual(
    got.filter((message) => message.type === "play").map((message) => message.kind),
    ["clap"],
    "지난 서버가 오류로 답할 종류는 하나도 보내지 않는다",
  );
});

test("놀이를 모르는 예전 서버: 놀이와 장난 받지 않기를 보내지 않고 까닭을 알려 주며, 켜 둔 것은 놀이를 아는 방에 가서 전한다", async (t) => {
  // The server of the build before the play round: its welcome has no `askMs`, and a message it does not know is an error.
  const port = await freePort();
  const got = [];
  const old = new WebSocketServer({ port, host: "127.0.0.1" });
  await once(old, "listening");
  const stop = () => {
    for (const socket of old.clients) socket.terminate();
    old.close();
  };
  t.after(stop);
  old.on("connection", (socket) => {
    const room = createRoom({ code: "old" });
    const send = (message) => socket.send(JSON.stringify(message));
    socket.on("message", (data) => {
      const message = JSON.parse(data);
      got.push(message);
      if (message.type === "ping") return send(toClient.pong(message.t, Date.now()));
      if (["move", "bye"].includes(message.type)) return;
      if (message.type !== "hello") return send(toClient.error("type"));
      reduce(room, { type: "join", id: "oldguest01", name: message.name, look: message.look }, Date.now());
      const { askMs, pickMs, ...rules } = publicRules(room.rules);
      send(toClient.welcome({ id: "oldguest01", room: "old", rules, state: snapshot(room) }));
    });
  });

  const p = player(t, { url: `ws://127.0.0.1:${port}/room`, room: "old" });
  await p.status("online");
  p.client.play("clap");
  p.client.play("highfive", { target: "k3j2h1g0f9" });
  assert.deepEqual(
    p.of("refused").map(({ id, action, play, reason }) => ({ id, action, play, reason })),
    ["clap", "highfive"].map((play) => ({ id: "oldguest01", action: "play", play, reason: "noPlay" })),
    "놀이를 모르는 방에서는 그렇다고 바로 알려 준다",
  );
  p.client.calm(true);
  assert.equal(p.client.answer(1, true), false);
  assert.equal(p.client.pick(1, 2), false);
  await sleep(80);
  assert.deepEqual(
    got.map((message) => message.type).filter((type) => !["hello", "ping", "move"].includes(type)),
    [],
    "예전 서버가 오류로 답할 메시지는 하나도 보내지 않는다",
  );

  stop();
  await once(old, "close");
  await openCart(t, { port });
  await p.until(() => p.client.rules.askMs === 8000 && p.client.status === "online", "놀이를 아는 방");
  await p.until(() => p.me()?.calm === true, "켜 둔 장난 받지 않기가 전해짐");
  p.client.play("clap");
  assert.equal((await p.event("played")).play, "clap");
});

test("혼자 도는 방의 국자: 먹지 않으면 사장님이 오고, 장난은 겨눌 손님이 없어 거절된다", async (t) => {
  const port = await freePort();
  const alone = { ...fast, slowMs: 150, rapAgainMs: 6e7, rapLeadMs: 20, ownerGapMs: 20 };
  const p = player(t, { url: `ws://127.0.0.1:${port}/room`, room: "alone", rules: alone });
  await p.status("offline");
  assert.deepEqual([p.client.rules.rapLeadMs, p.client.rules.tellMs], [20, 10000], "화면이 알아야 할 국자의 시간");
  await p.sit(1);
  p.client.act("order");
  const served = await p.event("served");
  const rapped = await p.until(() => p.of("played").find((event) => event.play === "rap"), "국자");
  assert.deepEqual(
    (({ id, by, why, hits }) => ({ id, by, why, hits }))(rapped),
    { id: p.client.id, by: "owner", why: "slow", hits: 2 },
  );
  assert.ok(rapped.t - served.t >= 150);
  assert.deepEqual(p.client.state.owner, { mode: "rap", guestId: p.client.id, dish: null, until: rapped.t + 2520 });
  await p.eat(1);
  assert.equal(p.me().visit.remaining, fullBowl - 1, "맞는 동안에도 먹을 수 있다");

  const reasons = [];
  for (const [kind, detail] of [
    ["steal", { target: "k3j2h1g0f9" }],
    ["tell", undefined],
    ["heckle", { target: "k3j2h1g0f9", pick: 0 }],
    ["shake", { target: "k3j2h1g0f9" }],
  ]) {
    const before = p.of("refused").length;
    p.client.play(kind, detail);
    const { play, reason } = await p.until(() => p.of("refused")[before], kind + " 거절");
    reasons.push([play, reason]);
  }
  assert.deepEqual(reasons, [
    ["steal", "target"],
    ["tell", "none"],
    ["heckle", "pose"],
    ["shake", "pose"],
  ]);
});

test("국자와 장난을 모르는 앞 회차의 서버: 그 종류는 보내지 않고 까닭을 알려 주며, 아는 종류는 그대로 보낸다", async (t) => {
  // The server of the first build of the play round: its welcome names no kinds, and one it does not know is an error.
  const port = await freePort();
  const got = [];
  const first = new WebSocketServer({ port, host: "127.0.0.1" });
  await once(first, "listening");
  t.after(() => {
    for (const socket of first.clients) socket.terminate();
    first.close();
  });
  first.on("connection", (socket) => {
    const room = createRoom({ code: "first" });
    const send = (message) => socket.send(JSON.stringify(message));
    socket.on("message", (data) => {
      const message = JSON.parse(data);
      got.push(message);
      if (message.type === "ping") return send(toClient.pong(message.t, Date.now()));
      if (message.type !== "hello") return;
      reduce(room, { type: "join", id: "firstguest", name: message.name, look: message.look }, Date.now());
      const { rapLeadMs, tellMs, ...rules } = publicRules(room.rules);
      send(toClient.welcome({ id: "firstguest", room: "first", rules, state: snapshot(room) }));
    });
  });

  const p = player(t, { url: `ws://127.0.0.1:${port}/room`, room: "first" });
  await p.status("online");
  p.client.play("heckle", { target: "k3j2h1g0f9", pick: 1 });
  p.client.play("shake", { target: "k3j2h1g0f9" });
  p.client.play("steal", { target: "k3j2h1g0f9" });
  p.client.play("tell");
  p.client.play("clap");
  p.client.play("highfive", { target: "k3j2h1g0f9" });
  assert.deepEqual(
    p.of("refused").map(({ action, play, reason }) => ({ action, play, reason })),
    ["heckle", "shake", "steal", "tell"].map((play) => ({ action: "play", play, reason: "noPlay" })),
  );
  await p.until(() => got.filter((message) => message.type === "play").length === 2, "아는 종류 둘");
  assert.deepEqual(
    got.filter((message) => message.type === "play").map((message) => message.kind),
    ["clap", "highfive"],
    "앞 회차의 서버가 오류로 답할 종류는 보내지 않는다",
  );
});

test("국자와 장난까지 아는 서버: 인사에 실린 종류가 rules.kinds가 되고, 거기 없는 골목의 종류는 보내지 않고 까닭을 알려 준다", async (t) => {
  // The server that was live before the alley round: its welcome names the nine kinds it takes, and knows no can.
  const port = await freePort();
  const got = [];
  const live = new WebSocketServer({ port, host: "127.0.0.1" });
  await once(live, "listening");
  t.after(() => {
    for (const socket of live.clients) socket.terminate();
    live.close();
  });
  const knows = ["clap", "bow", "laugh", "rub_hands", "highfive", "heckle", "shake", "steal", "tell"];
  live.on("connection", (socket) => {
    const room = createRoom({ code: "live" });
    const send = (message) => socket.send(JSON.stringify(message));
    socket.on("message", (data) => {
      const message = JSON.parse(data);
      got.push(message);
      if (message.type === "ping") return send(toClient.pong(message.t, Date.now()));
      if (message.type !== "hello") return;
      reduce(room, { type: "join", id: "liveguest1", name: message.name, look: message.look }, Date.now());
      const { canMs, catMs, cat, ...rules } = publicRules(room.rules);
      send(toClient.welcome({ id: "liveguest1", room: "live", rules, plays: knows, state: snapshot(room) }));
    });
  });

  const p = player(t, { url: `ws://127.0.0.1:${port}/room`, room: "live" });
  await p.status("online");
  assert.deepEqual(p.client.rules.kinds, knows, "방이 받는 종류는 한 목록이고, 화면은 그것을 rules.kinds로 읽는다");
  assert.deepEqual([p.client.rules.rapLeadMs, p.client.rules.canMs], [1500, undefined]);
  const later = ["can", "drink", "cheers", "bench", "pet", "photo"];
  for (const kind of later) p.client.play(kind, { target: "k3j2h1g0f9", pick: 0 });
  p.client.play("heckle", { target: "k3j2h1g0f9", pick: 1 });
  p.client.play("tell");
  assert.deepEqual(
    p.of("refused").map(({ action, play, reason }) => ({ action, play, reason })),
    later.map((play) => ({ action: "play", play, reason: "noPlay" })),
    "거절은 한 가지다: 그 방이 모르는 종류는 보내기 전에 noPlay",
  );
  await p.until(() => got.filter((message) => message.type === "play").length === 2, "아는 종류 둘");
  await sleep(80);
  assert.deepEqual(
    got.filter((message) => message.type === "play").map((message) => message.kind),
    ["heckle", "tell"],
    "그 서버가 오류로 답할 종류는 하나도 보내지 않는다",
  );
});

test("굴러다니는 캔: 찬 손님이 보낸 자리를 다른 손님이 상태로 받고, 그 사이를 이어서 그리며, 멈춘 자리는 늦게 온 손님도 본다", async (t) => {
  const cart = await openCart(t);
  const kicker = player(t, { url: cart.url, room: "loose" });
  const watcher = player(t, { url: cart.url, room: "loose" });
  await Promise.all([kicker.status("online"), watcher.status("online")]);
  assert.ok(Object.keys(things).every((id) => kicker.client.keepsLoose(id)), "방이 아는 것들을 인사에서 읽는다");
  assert.equal(kicker.client.keepsLoose("can_99"), false);
  assert.equal(watcher.client.sampleLoose("can_0"), null, "아무도 차지 않은 캔은 이어 그릴 것이 없다");

  const [x, y, z] = things.can_0.at;
  const rot = [...things.can_0.rot];
  kicker.client.move({ x: x + 0.5, z, yaw: 0, moving: false });
  await watcher.until(() => Math.abs((watcher.seen(kicker.client.id)?.x ?? 99) - (x + 0.5)) < 0.01, "찰 손님이 캔 곁에 섬");
  assert.equal(kicker.client.loose("can_0", { at: [x, y, z - 0.1], rot }), true);
  await watcher.until(() => looseIn(watcher.client.state, "can_0").owner === kicker.client.id, "굴러가는 캔");
  const seen = [];
  for (let step = 2; step <= 8; step += 1) {
    await sleep(1000 / 12);
    kicker.client.loose("can_0", { at: [x, y, z - step * 0.1], rot });
    const drawn = watcher.client.sampleLoose("can_0");
    if (drawn) seen.push(drawn.at[2]);
  }
  assert.ok(seen.length >= 5 && seen.every((at, n) => n === 0 || at <= seen[n - 1] + 1e-9), `보는 화면에서 캔은 한쪽으로만 간다 ${seen}`);
  assert.ok(new Set(seen.map((at) => at.toFixed(3))).size >= 4, `틱 사이도 이어서 그린다 ${seen}`);
  assert.equal(watcher.client.loose("can_0", { at: [x, y, z], rot }), true, "보내지기는 하지만");
  kicker.client.loose("can_0", { at: [x, y, z - 0.85], rot, rest: true });
  await watcher.until(() => looseIn(watcher.client.state, "can_0").owner === null, "멈춘 캔");
  assert.deepEqual(looseIn(watcher.client.state, "can_0").at, [x, y, Math.round((z - 0.85) * 1000) / 1000], "방은 다른 손님이 굴리는 캔에 대한 말을 받지 않았다");
  assert.deepEqual(looseIn(watcher.client.state, "can_1").at, [...things.can_1.at]);

  const late = player(t, { url: cart.url, room: "loose" });
  await late.status("online");
  assert.deepEqual(looseIn(late.client.state, "can_0"), looseIn(watcher.client.state, "can_0"), "늦게 온 손님도 같은 자리에서 본다");
});

test("혼자 도는 방의 캔: 방이 캔을 맡되 손님이 하나뿐이라 모두 제 것이다", async (t) => {
  const p = player(t, { url: `ws://127.0.0.1:${await freePort()}/room` });
  await p.status("offline");
  const [x, y, z] = things.can_0.at;
  const rot = [...things.can_0.rot];
  assert.equal(p.client.keepsLoose("can_0"), true);
  p.client.move({ x: x + 0.5, z, yaw: 0, moving: false });
  assert.equal(p.client.loose("can_0", { at: [x, y, z - 0.1], rot }), true);
  await p.until(() => looseIn(p.client.state, "can_0").owner === p.client.id, "제 캔");
  p.client.loose("can_0", { at: [x, y, z - 0.2], rot, rest: true });
  await p.until(() => looseIn(p.client.state, "can_0").owner === null, "멈춘 캔");
  assert.deepEqual(looseIn(p.client.state, "can_0").at, [x, y, Math.round((z - 0.2) * 1000) / 1000]);
});

test("캔을 모르는 지난 서버: 인사에 캔의 이름이 없으면 캔에 대해 아무것도 보내지 않는다", async (t) => {
  const port = await freePort();
  const got = [];
  const old = new WebSocketServer({ port, host: "127.0.0.1" });
  await once(old, "listening");
  t.after(() => {
    for (const socket of old.clients) socket.terminate();
    old.close();
  });
  old.on("connection", (socket) => {
    const room = createRoom({ code: "before" });
    const send = (message) => socket.send(JSON.stringify(message));
    socket.on("message", (data) => {
      const message = JSON.parse(data);
      got.push(message);
      if (message.type === "ping") return send(toClient.pong(message.t, Date.now()));
      if (message.type !== "hello") return;
      reduce(room, { type: "join", id: "oldguest01", name: message.name, look: message.look }, Date.now());
      send(toClient.welcome({ id: "oldguest01", room: "before", rules: room.rules, plays: sendable(room.plays), state: snapshot(room) }));
    });
  });
  const p = player(t, { url: `ws://127.0.0.1:${port}/room`, room: "before" });
  await p.status("online");
  assert.equal(p.client.keepsLoose("can_0"), false);
  assert.equal(p.client.loose("can_0", { at: [...things.can_0.at], rot: [...things.can_0.rot] }), false);
  assert.equal(p.client.sampleLoose("can_0"), null);
  p.client.play("clap");
  await p.until(() => got.some((message) => message.type === "play"), "박수는 간다");
  assert.equal(got.some((message) => message.type === "loose"), false, "지난 서버가 오류로 답할 메시지는 보내지 않는다");
});
