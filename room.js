import { randomUUID } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";

const phases = new Set(["street", "menu", "cooking", "served", "finished"]);
const coats = ["#937566", "#748995", "#9b8775", "#798375", "#a07570"];
export const phrases = ["안녕하세요!", "맛있게 드세요!", "따뜻하네요."];

export function attachRoom(server) {
  const room = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const visitors = new Map();
  let seat = 0;
  function send(socket, data) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data));
  }
  function broadcast(data) {
    for (const socket of visitors.keys()) send(socket, data);
  }
  const snapshot = () =>
    broadcast({ type: "visitors", guests: [...visitors.values()] });
  const onUpgrade = (request, socket, head) => {
    if (request.url?.split("?")[0] !== "/room") return;
    room.handleUpgrade(request, socket, head, (ws) =>
      room.emit("connection", ws),
    );
  };
  server.on("upgrade", onUpgrade);
  room.on("connection", (socket) => {
    const guest = {
      id: randomUUID(),
      name: "손님 " + ++seat,
      color: coats[(seat - 1) % coats.length],
      x: ((seat - 1) % 3) * 0.75 - 0.75,
      z: seat % 2 ? 7 : 5.6,
      stool: seat - 1,
      phase: "street",
    };
    visitors.set(socket, guest);
    send(socket, {
      type: "welcome",
      id: guest.id,
      spawn: { x: guest.x, z: guest.z },
    });
    snapshot();
    let lastGreeting = 0;
    let alive = true;
    socket.on("pong", () => {
      alive = true;
    });
    const pulse = setInterval(() => {
      if (!alive) return socket.terminate();
      alive = false;
      socket.ping();
    }, 30000);
    pulse.unref();
    socket.on("message", (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;
      if (
        msg.type === "visit" &&
        phases.has(msg.phase) &&
        Number.isFinite(msg.x) &&
        Number.isFinite(msg.z)
      ) {
        guest.phase = msg.phase;
        guest.x = Math.max(-100, Math.min(100, msg.x));
        guest.z = Math.max(-100, Math.min(100, msg.z));
        snapshot();
      }
      if (
        msg.type === "greet" &&
        Number.isInteger(msg.phrase) &&
        phrases[msg.phrase] &&
        Date.now() - lastGreeting > 1200
      ) {
        lastGreeting = Date.now();
        broadcast({
          type: "greeting",
          id: guest.id,
          name: guest.name,
          phrase: phrases[msg.phrase],
        });
      }
    });
    socket.on("error", () => socket.terminate());
    socket.on("close", () => {
      clearInterval(pulse);
      visitors.delete(socket);
      snapshot();
    });
  });
  server.on("close", () => {
    server.off("upgrade", onUpgrade);
    room.close();
  });
  return room;
}
