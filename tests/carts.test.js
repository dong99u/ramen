import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
import { answerCarts, attachRoom } from "../room.js";
import { PUBLIC_ROOM, roomFor } from "../shared/carts.js";
import { LINE } from "../shared/line.js";
import { closeCodes } from "../shared/protocol.js";
import { stoolSpots } from "../shared/room-core.js";

const quiet = { newsMs: 600000, mealNewsMs: 600000, idleAskMs: 600000, doneAskMs: 600000 };
let serial = 0;
const token = () => "carts-token-" + String(++serial).padStart(8, "0");

/** A server with the room on /room and the public room's numbers on /carts, as server.js has them. */
async function openServer(t, options = {}) {
  let rooms;
  const server = createServer((request, response) => {
    if (request.url === "/carts") return answerCarts(rooms, response);
    response.writeHead(404).end();
  });
  rooms = attachRoom(server, { rules: quiet, graceMs: 0, joinBurst: 100, ...options });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `127.0.0.1:${server.address().port}`;
  const sockets = [];
  t.after(() => {
    for (const ws of sockets) ws.terminate();
    rooms.shutdown();
    server.close();
  });
  /** A guest at the door of `room`: resolves with the welcome, or with how the door was shut. */
  const knock = (room, name = "손님") =>
    new Promise((resolve) => {
      const ws = new WebSocket(`ws://${base}/room${room ? "?room=" + room : ""}`);
      sockets.push(ws);
      const seen = { ws, errors: [], welcome: null, state: null, alley: null, closed: null };
      ws.on("open", () => ws.send(JSON.stringify({ type: "hello", token: token(), name })));
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw);
        if (msg.type === "error") seen.errors.push(msg.code);
        if (msg.type === "state") seen.state = msg.state;
        if (msg.type === "alley") seen.alley = msg.alley;
        if (msg.type === "welcome") {
          Object.assign(seen, { welcome: msg, state: msg.state, alley: msg.alley });
          resolve(seen);
        }
      });
      ws.on("close", (code) => {
        seen.closed = code;
        resolve(seen);
      });
      seen.send = (msg) => ws.send(JSON.stringify(msg));
    });
  const listing = async () => {
    const response = await fetch(`http://${base}/carts`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    return response.json();
  };
  return { rooms, knock, listing };
}

const empty = { seated: 0, seats: 6, waiting: 0, lineMax: LINE.places, guests: 0, full: false };
/** The welcome of the next cart a guest who asked to go is put in. */
const nextWelcome = (guest) =>
  new Promise((resolve) => {
    guest.ws.on("message", (raw) => {
      const msg = JSON.parse(raw);
      if (msg.type === "welcome") resolve(msg);
    });
  });
const refusedGo = (guest) =>
  new Promise((resolve) => {
    guest.ws.on("message", (raw) => {
      const msg = JSON.parse(raw);
      if (msg.type === "event" && msg.event.kind === "refused" && msg.event.action === "go") resolve(msg.event);
    });
  });

test("공개 방은 하나다: 코드 없이 온 손님도, 예전 2호점과 3호점의 링크로 온 손님도 같은 방에서 서로를 본다", async (t) => {
  const { rooms, knock, listing } = await openServer(t);
  assert.equal(PUBLIC_ROOM, "bambi");
  assert.deepEqual([undefined, null, "bambi", "bambi-2", "bambi-3"].map(roomFor), Array(5).fill("bambi"));
  assert.deepEqual(["bambi-4", "our-club", "test-room"].map(roomFor), ["bambi-4", "our-club", "test-room"], "다른 이름은 그 이름의 포장마차다");
  assert.deepEqual((await listing()).world, empty, "아무도 없어도 얼마나 찼는지 답한다");

  const guests = [];
  for (const room of [null, "bambi", "bambi-2", "bambi-3"]) guests.push(await knock(room, room ?? "코드 없이"));
  assert.deepEqual(guests.map((guest) => guest.welcome.room), Array(4).fill("bambi"));
  assert.deepEqual(guests.map((guest) => guest.welcome.moved), Array(4).fill(false), "옮겨졌다는 말을 듣지 않는다");
  assert.deepEqual(
    guests[3].welcome.state.guests.map((guest) => guest.name),
    ["코드 없이", "bambi", "bambi-2", "bambi-3"],
    "넷이 한 방에서 서로를 본다",
  );
  assert.deepEqual(rooms.stats(), { rooms: 1, guests: 4, sockets: 4 }, "남은 방에 혼자 있는 손님이 없다");

  const [sitter] = guests;
  sitter.send({ type: "move", x: stoolSpots[1].x, z: 1.9, yaw: Math.PI, moving: false });
  sitter.send({ type: "act", action: "sit", stool: 1 });
  for (let n = 0; n < 50; n += 1) {
    if ((await listing()).world.seated === 1) break;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const listed = await listing();
  assert.deepEqual(listed.world, { ...empty, seated: 1, guests: 4 });
  assert.deepEqual(listed.carts, [{ n: 1, code: "bambi", ...listed.world }], "셋 가운데 고르던 페이지는 같은 숫자를 한 줄짜리 목록으로 읽는다");

  const { alley } = guests[3].welcome;
  assert.deepEqual(
    [alley.public, alley.cart, alley.chain, alley.canOpen, alley.places],
    [true, 1, [], false, 24],
    "공개 방에는 옮겨 갈 다른 포장마차도, 새로 열 포장마차도 없다",
  );
  for (const [choice, reason] of [[{ cart: 2 }, "gone"], [{ cart: 1 }, "here"], [{ open: true }, "full"]]) {
    const refused = refusedGo(sitter);
    sitter.send({ type: "go", ...choice });
    assert.equal((await refused).reason, reason, JSON.stringify(choice));
  }
  assert.equal(rooms.stats().rooms, 1);
});

test("공개 방은 스물네 명까지 받고, 스물다섯 번째는 다른 방으로 보내지 않고 돌려보낸다", async (t) => {
  const { rooms, knock, listing } = await openServer(t, { maxSocketsPerAddress: 100 });
  const guests = [];
  for (let n = 1; n <= 24; n += 1) guests.push(await knock(n % 3 === 0 ? "bambi-2" : null, "손님" + n));
  assert.ok(guests.every((guest) => guest.welcome?.room === "bambi"), "스물네 명이 모두 들어온다");
  assert.equal(guests[23].welcome.state.guests.length, 24);
  assert.equal((await listing()).world.full, true);
  for (const room of [null, "bambi-3"]) {
    const late = await knock(room, "스물다섯째");
    assert.deepEqual([late.welcome, late.errors, late.closed], [null, ["full"], closeCodes.full], room ?? "코드 없이");
  }
  for (let n = 0; n < 100 && rooms.stats().sockets > 24; n += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(rooms.stats(), { rooms: 1, guests: 24, sockets: 24 }, "몰래 옆 방이 열리지 않는다");
  assert.equal((await knock("our-club", "초대")).welcome.room, "our-club", "초대 코드의 포장마차는 그대로 받는다");
});

test("초대 코드의 포장마차는 그대로다: 그 코드의 방에 들어가고, 가득 차면 돌려보내고, 방코드-2가 같은 줄을 잇는다", async (t) => {
  const { rooms, knock } = await openServer(t, { rules: { ...quiet, capacity: 2 }, goMs: 0, alleyMs: 30 });
  const first = await knock("friends", "친구1");
  const second = await knock("friends", "친구2");
  assert.deepEqual([first.welcome.room, second.welcome.room], ["friends", "friends"]);
  assert.equal(first.welcome.alley.public, undefined);
  assert.deepEqual(second.welcome.alley.chain.map((entry) => [entry.cart, entry.guests]), [[1, 2]]);
  const late = await knock("friends", "친구3");
  assert.deepEqual([late.welcome, late.errors, late.closed], [null, ["full"], closeCodes.full], "가득 찬 포장마차는 돌려보낸다");

  const next = await knock("friends-2", "친구3");
  assert.deepEqual([next.welcome.room, next.welcome.alley.cart, next.welcome.alley.public], ["friends-2", 2, undefined], "방코드-2는 같은 줄의 둘째 포장마차다");
  assert.deepEqual(next.welcome.alley.chain.map((entry) => [entry.cart, entry.guests]), [[1, 2], [2, 1]]);
  const refused = refusedGo(next);
  next.send({ type: "go", cart: 1 });
  assert.deepEqual([(await refused).reason, rooms.stats().rooms], ["full", 2], "가득 찬 첫 포장마차로는 옮기지 못한다");
  first.ws.close();
  for (let n = 0; n < 100 && rooms.stats().guests > 2; n += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  const moved = nextWelcome(next);
  next.send({ type: "go", cart: 1 });
  const there = await moved;
  assert.deepEqual([there.room, there.went, there.alley.cart, rooms.stats().rooms], ["friends", true, 1, 1], "번호로 옮겨 가고, 빈 포장마차는 닫힌다");

  // A private cart whose name looks like the public room's overflow is no part of the public room.
  const lookalike = await knock("bambi-4", "닮은 이름");
  const open = await knock(null, "공개 손님");
  assert.deepEqual([lookalike.welcome.room, open.welcome.room, open.welcome.alley.chain], ["bambi-4", "bambi", []]);
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.deepEqual(lookalike.alley.chain.map((entry) => [entry.cart, entry.guests]), [[1, 1]], "공개 방의 손님 수가 건너오지 않는다");
});

test("확인용 방(ph, tv-, test-)은 공개 방이 아니라 제 이름의 포장마차다", async (t) => {
  const { knock } = await openServer(t);
  for (const room of ["ph", "ph-check", "tv-ads", "test-room"]) {
    const { welcome } = await knock(room);
    assert.deepEqual([welcome.room, welcome.alley.public, welcome.state.guests.length], [room, undefined, 1], room);
  }
});

test("날씨가 바뀌면 대기 화면과 모든 방에 같은 하늘을 보낸다", { timeout: 5000 }, async (t) => {
  let update;
  const { knock, listing } = await openServer(t, {
    observeWeather(callback) {
      update = callback;
    },
  });
  const first = await knock("bambi");
  const second = await knock("friends");
  assert.equal((await listing()).weather, "rain");

  const nextSky = (guest, kind) => new Promise((resolve) => {
    const listen = (raw) => {
      const message = JSON.parse(raw);
      if (message.type !== "state" || (message.state.weather ?? "rain") !== kind) return;
      guest.ws.off("message", listen);
      resolve();
    };
    guest.ws.on("message", listen);
  });
  const switchTo = async (kind) => {
    const changed = Promise.all([nextSky(first, kind), nextSky(second, kind)]);
    update(kind);
    await changed;
    assert.equal((await listing()).weather, kind);
  };
  await switchTo("snow");
  assert.equal((await knock("late-club")).welcome.state.weather, "snow");
  await switchTo("rain");
});
