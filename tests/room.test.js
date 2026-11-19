import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
import { attachRoom } from "../room.js";

function client(url) {
  const ws = new WebSocket(url);
  const messages = [];
  ws.on("message", (raw) => messages.push(JSON.parse(raw)));
  return {
    ws,
    async receive(match) {
      for (;;) {
        const i = messages.findIndex(match);
        if (i >= 0) return messages.splice(i, 1)[0];
        await once(ws, "message", { signal: AbortSignal.timeout(2500) });
      }
    },
  };
}

test("서로 다른 두 손님이 이동, 식사 상태, 인사, 퇴장을 공유한다", async (t) => {
  const server = createServer();
  attachRoom(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "ws://127.0.0.1:" + server.address().port + "/room";
  const a = client(url);
  const b = client(url);
  t.after(() => {
    a.ws.terminate();
    b.ws.terminate();
    server.close();
  });
  const first = await a.receive((m) => m.type === "welcome");
  const second = await b.receive((m) => m.type === "welcome");
  assert.notEqual(first.id, second.id);
  await b.receive((m) => m.type === "visitors" && m.guests.length === 2);
  a.ws.send(JSON.stringify({ type: "visit", x: 0.5, z: 1.8, phase: "served" }));
  const update = await b.receive((m) =>
    m.guests?.some((g) => g.phase === "served"),
  );
  assert.equal(update.guests.find((g) => g.id === first.id).z, 1.8);
  a.ws.send(JSON.stringify({ type: "greet", phrase: 1 }));
  const hello = await b.receive((m) => m.type === "greeting");
  assert.equal(hello.phrase, "맛있게 드세요!");
  assert.equal(hello.id, first.id);
  a.ws.close();
  const single = await b.receive(
    (m) => m.guests?.length === 1 && m.guests[0].id === second.id,
  );
  assert.equal(single.guests.length, 1);
});
