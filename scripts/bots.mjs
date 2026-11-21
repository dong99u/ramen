// Guests without a browser, for the browser test and the screenshot runs: each
// speaks the room protocol over its own WebSocket, so a cart can be filled, a
// line formed and a call answered while a page or two look on.
import { randomBytes } from "node:crypto";
import { WebSocket } from "ws";
import contract from "../shared/contract.json" with { type: "json" };
import { toServer } from "../shared/protocol.js";

const { stoolX, stoolZ } = contract.world;
const { body: bodies, scarf: scarves } = contract.guestLooks;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The room endpoint of a game server given by its page address. */
export const roomAddress = (base, room) =>
  `${base.replace(/^http/, "ws")}/room?room=${encodeURIComponent(room)}`;

/**
 * One guest in `room` of the server at `base`. Resolves once the room has
 * welcomed it. `bot.state` is the newest snapshot, `bot.events` every event it
 * was sent, and `bot.me` its own guest in the snapshot.
 */
export async function joinBot(base, room, name, index = 0) {
  const socket = new WebSocket(roomAddress(base, room));
  const send = (message) => socket.readyState === WebSocket.OPEN && socket.send(JSON.stringify(message));
  const bot = {
    name,
    id: null,
    state: null,
    events: [],
    get me() {
      return bot.state.guests.find((guest) => guest.id === bot.id) ?? null;
    },
  };
  const look = { body: bodies[index % bodies.length], scarf: scarves[index % scarves.length] };
  await new Promise((resolve, reject) => {
    socket.on("error", reject);
    socket.on("open", () => send(toServer.hello({ name, look, token: randomBytes(18).toString("base64url") })));
    socket.on("message", (data) => {
      const message = JSON.parse(String(data));
      if (message.type === "welcome") {
        bot.id = message.id;
        bot.state = message.state;
        resolve();
      }
      if (message.type === "state") bot.state = message.state;
      if (message.type === "event") bot.events.push(message.event);
    });
  });
  const beat = setInterval(() => send(toServer.ping(Date.now())), 4000);
  beat.unref();
  Object.assign(bot, {
    act: (action, payload) => send(toServer.act(action, payload)),
    /** Something from the play table: `detail` is { target?, pick? }. */
    play: (kind, detail) => send(toServer.play(kind, detail)),
    /** Stands the bot at a spot, facing the counter. */
    stand: (x, z) => send(toServer.move({ x, z, yaw: Math.PI, moving: false })),
    /** Waits until `test(bot)` holds. */
    async until(test, what = "", timeout = 15000) {
      const started = Date.now();
      while (!test(bot)) {
        if (Date.now() - started > timeout) throw new Error(`봇 ${name}: 시간 초과 (${what})`);
        await sleep(40);
      }
    },
    /** Walks up to a stool and sits on it. */
    async sit(stool) {
      bot.stand(stoolX[stool], stoolZ + 0.7);
      bot.act("sit", { stool });
      await bot.until(() => bot.me?.stool === stool, `${stool + 1}번 자리에 앉기`);
    },
    /** Stands at a spot in front of the cart and joins the line. */
    async wait(x, z) {
      bot.stand(x, z);
      bot.act("wait");
      await bot.until(() => bot.state.waiting.includes(bot.id), "줄 서기");
    },
    /** Answers a call, walks to the stool kept for it and sits. */
    async accept() {
      await bot.until(() => bot.state.held.some((hold) => hold.id === bot.id), "호출");
      const { stool } = bot.state.held.find((hold) => hold.id === bot.id);
      bot.act("accept");
      await bot.sit(stool);
    },
    leave() {
      clearInterval(beat);
      send(toServer.bye());
      socket.close();
    },
  });
  return bot;
}

/** `count` bots named `name 1`, `name 2`, … in one room, joined one after another so their order is known. */
export async function joinBots(base, room, count, name = "손님") {
  const bots = [];
  for (let n = 0; n < count; n += 1) bots.push(await joinBot(base, room, `${name} ${n + 1}`, n));
  return bots;
}
