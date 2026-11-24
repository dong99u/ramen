import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
import { answerCarts, attachRoom } from "../room.js";
import { PUBLIC_CARTS, bestCart, freeSeats, publicNumber } from "../shared/carts.js";
import { LINE } from "../shared/line.js";
import { closeCodes } from "../shared/protocol.js";
import { stoolSpots } from "../shared/room-core.js";

const quiet = { newsMs: 600000, mealNewsMs: 600000, idleAskMs: 600000, doneAskMs: 600000 };
let serial = 0;
const token = () => "carts-token-" + String(++serial).padStart(8, "0");

/** A server with the room on /room and the list on /carts, as server.js has them. */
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
      const seen = { ws, errors: [], welcome: null, state: null, closed: null };
      ws.on("open", () => ws.send(JSON.stringify({ type: "hello", token: token(), name })));
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw);
        if (msg.type === "error") seen.errors.push(msg.code);
        if (msg.type === "state") seen.state = msg.state;
        if (msg.type === "welcome") {
          Object.assign(seen, { welcome: msg, state: msg.state });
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
  const list = async () => (await listing()).carts;
  return { rooms, knock, list, listing };
}

const empty = (n) => ({ n, code: PUBLIC_CARTS[n - 1], seated: 0, seats: 6, waiting: 0, lineMax: LINE.places, guests: 0, full: false });

test("서버: 공개 포장마차는 언제나 1호점, 2호점, 3호점 셋이고 GET /carts가 저마다 얼마나 찼는지 알려 준다", async (t) => {
  const { knock, list } = await openServer(t);
  assert.deepEqual(PUBLIC_CARTS, ["bambi", "bambi-2", "bambi-3"]);
  assert.deepEqual(await list(), [empty(1), empty(2), empty(3)], "아무도 없어도 셋이 다 나온다");

  const sitter = await knock("bambi-2", "앉는 손님");
  const looker = await knock("bambi-2", "구경하는 손님");
  assert.equal(sitter.welcome.room, "bambi-2");
  assert.equal(looker.welcome.room, "bambi-2", "고른 서버에 그대로 들어간다");
  sitter.send({ type: "move", x: stoolSpots[1].x, z: 1.9, yaw: Math.PI, moving: false });
  sitter.send({ type: "act", action: "sit", stool: 1 });
  for (let n = 0; n < 50; n += 1) {
    if ((await list())[1].seated === 1) break;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.deepEqual(await list(), [empty(1), { ...empty(2), seated: 1, guests: 2 }, empty(3)]);
  const { alley } = looker.welcome;
  assert.equal(alley.public, true);
  assert.equal(alley.cart, 2);
  assert.deepEqual(alley.chain.map((entry) => entry.cart), [1, 2, 3], "포장마차 안에서 보는 목록도 늘 셋이다");
  assert.equal(alley.canOpen, false, "공개 포장마차는 새로 열지 않는다");
});

test("서버: 가득 찬 서버는 들어오는 손님을 다른 서버로 보내지 않고 돌려보낸다", async (t) => {
  const { rooms, knock, list } = await openServer(t, { rules: { ...quiet, capacity: 2 } });
  await knock("bambi", "하나");
  await knock("bambi", "둘");
  const third = await knock("bambi", "셋");
  assert.equal(third.welcome, null, "환영받지 못한다");
  assert.deepEqual(third.errors, ["full"]);
  assert.equal(third.closed, closeCodes.full);
  for (let n = 0; n < 100 && rooms.stats().sockets > 2; n += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(rooms.stats(), { rooms: 1, guests: 2, sockets: 2 }, "몰래 옆 포장마차가 열리지 않는다");
  assert.equal((await list())[0].full, true);
  const other = await knock("bambi-3", "넷");
  assert.equal(other.welcome.room, "bambi-3", "다른 서버는 그대로 받는다");

  await knock("friends", "친구1");
  await knock("friends", "친구2");
  const late = await knock("friends", "친구3");
  assert.deepEqual([late.welcome, late.closed], [null, closeCodes.full], "초대 코드의 포장마차도 가득 차면 돌려보낸다");
});

test("날씨가 바뀌면 대기 화면과 모든 방에 같은 하늘을 보낸다", { timeout: 5000 }, async (t) => {
  let update;
  const { knock, listing } = await openServer(t, {
    observeWeather(callback) {
      update = callback;
    },
  });
  const first = await knock("bambi");
  const second = await knock("bambi-2");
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
  assert.equal((await knock("bambi-3")).welcome.state.weather, "snow");
  await switchTo("rain");
});

test("서버: 코드 없이 온 손님은 빈 자리가 있는 공개 서버로, 초대 코드는 그 코드의 포장마차로 간다", async (t) => {
  const { knock } = await openServer(t, { rules: { ...quiet, capacity: 1 } });
  assert.equal((await knock(null, "처음")).welcome.room, "bambi");
  assert.equal((await knock(null, "둘째")).welcome.room, "bambi-2", "1호점이 차면 2호점을 권한다");
  assert.equal((await knock("our-club", "초대")).welcome.room, "our-club");
  assert.equal((await knock("bambi-3", "링크")).welcome.room, "bambi-3");
  const nobody = await knock(null, "넷째");
  assert.deepEqual([nobody.welcome, nobody.closed], [null, closeCodes.full], "모두 찼으면 돌려보낸다");
});

test("서버: 안에서 서버 번호로 다른 공개 서버에 옮겨 간다, 아무도 없던 서버여도", async (t) => {
  const { knock } = await openServer(t);
  const guest = await knock("bambi", "옮기는 손님");
  guest.send({ type: "go", cart: 3 });
  const moved = await new Promise((resolve) => {
    guest.ws.on("message", (raw) => {
      const msg = JSON.parse(raw);
      if (msg.type === "welcome") resolve(msg);
    });
  });
  assert.deepEqual([moved.room, moved.went, moved.alley.cart, moved.alley.public], ["bambi-3", true, 3, true]);
});

test("가장 좋은 서버: 빈 자리가 있는 곳(번호가 앞선 곳), 없으면 줄이 가장 짧은 곳, 가득 찬 곳은 아니다", () => {
  const cart = (n, patch) => ({ ...empty(n), ...patch });
  assert.equal(bestCart([cart(1), cart(2), cart(3)]).n, 1);
  assert.equal(bestCart([cart(1, { seated: 6 }), cart(2, { seated: 5 }), cart(3)]).n, 2);
  assert.equal(bestCart([cart(1, { seated: 6, waiting: 4 }), cart(2, { seated: 6, waiting: 1 }), cart(3, { seated: 6, waiting: 2 })]).n, 2);
  assert.equal(bestCart([cart(1, { seated: 5, waiting: 1 }), cart(2, { seated: 6, waiting: 0 })]).n, 2, "빈 의자가 있어도 줄이 있으면 빈 자리가 아니다");
  assert.equal(bestCart([cart(1, { full: true }), cart(2, { seated: 6, waiting: 3 })]).n, 2);
  assert.equal(bestCart([cart(1, { full: true }), cart(2, { full: true })]), null);
  assert.equal(freeSeats(cart(1, { seated: 2 })), 4);
  assert.deepEqual(PUBLIC_CARTS.map(publicNumber), [1, 2, 3]);
  assert.equal(publicNumber("bambi-4"), null);
  assert.equal(publicNumber("test-room"), null);
});
