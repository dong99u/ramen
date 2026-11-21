// End-to-end visit against the built app: two desktop browsers and one
// phone-sized browser share a room, walk in, sit, order, eat and leave. The
// guest who leaves comes back as a new guest, finds the bowl still on the
// counter, and sits where it stands. Then bots take the other stools, so the
// same three browsers see a full cart: the line, the owner asking a sitter for
// the stool, a call that runs out and passes on, a call that is answered from
// out in the alley and survives a dropped link, a sit the line refuses, and
// the cart sheet moving each of them to a new cart.
// 놀이 runs through the same visit: out in the alley a guest runs, the emotes
// are played standing, a guest is picked and a 하이파이브 is accepted, declined
// and left to run out; at the counter the emotes are played seated, and the
// 장난 받지 않기 switch is still on when its browser comes back as a new guest.
// 국자와 깽판 has a cart of its own on a second server with short ladle waits: a guest who does
// not eat is rapped, a topping is stolen and told on, a guest in the line heckles until the owner
// scolds, a stool is shaken, and a guest who takes no pranks is rapped all the same. Then what the
// ladle does when a guest does not sit still for it: one stands up as he walks over, one starts
// to eat, a newcomer walks up, and one page was not looked at meanwhile.
// Run `npm run build` first. Screenshots land in test-results/.
//
//   RAMEN_GL=swiftshader     software rendering (default off macOS)
//   RAMEN_URL=https://host   test a server that is already running, in its own room
//   RAMEN_ONLY=ladle         only 국자와 깽판, for a quick look at that part
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dishById, fullBowl } from "../shared/dishes.js";
import { joinBot, joinBots } from "../scripts/bots.mjs";
import { calledSpot, lineSlot } from "../shared/line.js";
import { heckleLines, plays } from "../shared/play.js";
import { LAZY_MODELS } from "../src/assets/lazy.js";
import { kinds } from "../src/play/index.js";
import { ROCK } from "../src/play/shake.js";
import { FOOT_SPLASH, NEW_CART, OWNER_LINE, WARM_SEAT } from "../src/present/tables.js";

const contract = JSON.parse(readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"));

const out = fileURLToPath(new URL("../test-results/", import.meta.url));
mkdirSync(out, { recursive: true });

const software =
  process.env.RAMEN_GL === "swiftshader" ||
  (process.env.RAMEN_GL !== "gpu" && process.platform !== "darwin");
const glArgs = software
  ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
  : ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"];
const room = "test-" + Math.random().toString(36).slice(2, 8);
const query = `?room=${room}${software ? "&quality=low" : ""}`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pass = (message) => console.log("PASS " + message);

/** Short waits for the line, so a call can run out and a sitter can be stood up inside one test. */
const HOUR = 3600000;
/** The ladle is held off in the cart of the visit, whose steps were timed without it. */
const NO_LADLE = { slowMs: HOUR, slowHurriedMs: HOUR, lingerMs: HOUR };
const RULES = { cookMs: 4500, callMs: 12000, holdMs: 9000, idleAskMs: 5000, idleStandMs: 10000, askMs: 5000, ...NO_LADLE };
/**
 * The cart of 국자와 깽판. A guest who does not eat is rapped `slowMs` after the bowl is set down and
 * then left alone, so each guest gets one rap that can be waited for; the line's own asking is off.
 */
const LADLE_RULES = {
  cookMs: 2500,
  slowMs: 6000,
  slowHurriedMs: 6000,
  lingerMs: HOUR,
  rapAgainMs: HOUR,
  idleAskMs: HOUR,
  doneAskMs: HOUR,
};
const only = process.env.RAMEN_ONLY ?? null;

const deployed = process.env.RAMEN_URL?.replace(/\/+$/, "");
const servers = [];
/** A game server of our own with these rules, on a port it picks. `address()` resolves to where it listens. */
function startServer(rules) {
  const child = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, HOST: "127.0.0.1", PORT: "0", ROOM_RULES: JSON.stringify(rules) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  servers.push(child);
  child.address = async () => {
    const [line] = await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit").then(([code]) => {
        throw new Error("먼저 npm run build를 실행해 주세요. 서버 종료 " + code);
      }),
    ]);
    return String(line)
      .match(/http:\/\/localhost:\d+/)?.[0]
      ?.replace("localhost", "127.0.0.1");
  };
  return child;
}
const server = deployed || only ? null : startServer(RULES);

let browser;
let url;
const guests = [];
const bots = [];

/** Polls in the page with evaluate, because rAF-driven waits stall on heavy 3D pages. */
async function until(page, fn, arg, { timeout = 30000, what = "" } = {}) {
  const started = Date.now();
  let last;
  for (;;) {
    last = await page.evaluate(fn, arg);
    if (last) return last;
    if (Date.now() - started > timeout) {
      const seen = await page
        .evaluate(() => {
          const s = window.__game.state;
          return JSON.stringify({
            me: s.me,
            pose: s.pose,
            walking: s.walking,
            lastTap: s.lastTap,
            camera: s.camera,
            stools: s.stools,
            owner: s.ownerView,
            events: window.__game.events.slice(-6).map((e) => `${e.kind}${e.reason ? ":" + e.reason : ""}`),
          });
        })
        .catch(() => "");
      await page.screenshot({ path: `${out}failure.jpg`, type: "jpeg" }).catch(() => {});
      throw new Error(`시간 초과 (${page.label}): ${what || fn}\n${seen}`);
    }
    await sleep(80);
  }
}
const game = (page, fn, arg) => page.evaluate(fn, arg);
const state = (page) => page.evaluate(() => window.__game.state);
const settle = async (page) => {
  await sleep(300);
  await until(page, () => !window.__game.state.blending, null, { what: "camera blend" });
};

async function shot(page, name) {
  const data = await page.evaluate(() => window.__game.screenshot());
  writeFileSync(`${out}${name}-canvas.jpg`, Buffer.from(data.split(",")[1], "base64"));
  await page
    .screenshot({ path: `${out}${name}.jpg`, type: "jpeg", quality: 85, timeout: 20000 })
    .catch(() => {});
}

async function openGuest(label, options, { stallAudio = false, meterAudio = false, cutLink = false, address = null } = {}) {
  const context = await browser.newContext(options);
  if (stallAudio) await context.route("**/audio/**", () => {});
  const page = await context.newPage();
  // The page's link to the room can be cut and mended. A cut closes its sockets; a socket it
  // opens meanwhile never answers, and the mend closes that one so the page dials again.
  if (cutLink)
    await page.addInitScript(() => {
      const Real = window.WebSocket;
      const live = new Set();
      const dead = new Set();
      let down = false;
      window.WebSocket = function (address, protocols) {
        if (down) {
          const socket = { send() {}, close() {} };
          dead.add(socket);
          return socket;
        }
        const socket = new Real(address, protocols);
        live.add(socket);
        return socket;
      };
      window.cutLink = () => {
        down = true;
        for (const socket of live) socket.close();
        live.clear();
      };
      window.mendLink = () => {
        down = false;
        for (const socket of dead) socket.onclose?.();
        dead.clear();
      };
    });
  page.label = label;
  page.errors = [];
  page.consoleErrors = [];
  page.on("pageerror", (error) => page.errors.push(`${label}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") page.consoleErrors.push(`${label}: ${message.text()}`);
  });
  if (meterAudio)
    await page.addInitScript(() => {
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (destination, ...ports) {
        if (destination instanceof AudioDestinationNode) {
          const meter = this.context.createAnalyser();
          connect.call(this, meter);
          window.outputSignal = () => {
            const samples = new Float32Array(meter.fftSize);
            meter.getFloatTimeDomainData(samples);
            return samples.some((value) => Math.abs(value) > 0.0001);
          };
        }
        return connect.call(this, destination, ...ports);
      };
    });
  await page.goto(address ?? url + "/" + query);
  guests.push(page);
  return page;
}

async function enter(page, name, body, scarf) {
  await until(page, () => ["start", "error"].includes(window.__game?.boot.stage), null, {
    timeout: 90000,
    what: "loading",
  });
  const boot = await game(page, () => window.__game.boot);
  assert.equal(boot.stage, "start", `${page.label} 로딩 실패: ${boot.error}`);
  assert.equal(
    await page.locator("#progress").getAttribute("aria-valuenow"),
    "100",
    "로딩 진행률이 100%에 닿아야 한다",
  );
  assert.deepEqual(
    await page.evaluate(() => [
      ...new Set(
        performance
          .getEntriesByType("resource")
          .map((entry) => new URL(entry.name).pathname)
          .filter((path) => path.startsWith("/models/"))
          .map((path) => path.replace(/_low\.glb$/, ".glb")),
      ),
    ].sort()),
    Object.entries(contract.models)
      .filter(([name]) => !LAZY_MODELS.includes(name))
      .map(([, path]) => path)
      .sort(),
    "계약에 적힌 GLB 가운데 첫 화면에 쓰이는 여덟 개를, 낮은 화질에서는 가벼운 판으로 내려받고, 소품은 아직 받지 않아야 한다",
  );
  // The invite link's cart is picked, above the three public carts.
  await until(page, () => document.querySelectorAll("#servers label.server").length === 4, null, { what: "서버 목록" });
  assert.deepEqual(await page.locator("#servers label.server b").allInnerTexts(), ["초대받은 포장마차", "1호점", "2호점", "3호점"]);
  assert.equal(
    await page.locator("#servers input:checked").getAttribute("value"),
    new URL(page.url()).searchParams.get("room"),
    "초대 링크의 포장마차가 골라져 있다",
  );
  await page.locator("#name").fill(name);
  await page.locator(`#bodies input[value="${body}"]`).check({ force: true });
  await page.locator("#scarves input").nth(scarf).check({ force: true });
  await page.getByRole("button", { name: "골목으로 들어가기" }).click();
  await until(page, () => window.__game.state?.me, null, { what: "입장" });
  await page.locator("#bar").waitFor();
  const me = (await state(page)).me;
  assert.equal(me.name, name);
  assert.equal(me.look.body, body);
  assert.equal(me.visit.phase, "street");
  page.guestId = me.id;
  page.guestName = name;
  return me;
}

/** Debug jump. The room limits walking speed, so wait until it has caught up. */
async function teleport(page, x, z) {
  await game(page, ([px, pz]) => window.__game.teleport(px, pz, Math.PI), [x, z]);
  await until(
    page,
    ([px, pz]) => {
      const me = window.__game.state.me;
      return Math.hypot(me.x - px, me.z - pz) < 0.4;
    },
    [x, z],
    { what: "순간 이동" },
  );
  await sleep(500);
}

const act = (page, label) => page.locator("#bar-actions").getByRole("button", { name: label });
/** The cart pill as the guest reads it: a narrow screen leaves out the long parts. */
const pillSays = (page, text) =>
  until(page, (wanted) => document.querySelector("#guests-text").innerText === wanted, text, {
    what: `알림 칸 "${text}"`,
  });
const newsSeen = (page) => page.evaluate(() => window.__game.events.filter((e) => e.kind === "news"));
const remainingOf = (page, id) =>
  page.evaluate((guestId) => window.__game.state.guests.find((g) => g.id === guestId).visit.remaining, id);
/** A line in the log of what was said, as the guest reads it: "이름 말". */
const logLine = (page, name, text) =>
  page.locator("#log li").filter({ hasText: `${name} ${text}` });
const heardSaid = (page, id, text) =>
  until(page, ([from, said]) => window.__game.events.some((e) => e.kind === "said" && e.id === from && e.text === said), [id, text], {
    what: `"${text}" 도착`,
  });

const toastSays = (page, text) => page.locator("#toast.show").filter({ hasText: text }).waitFor();
const barStatus = (page, text) =>
  until(page, (wanted) => document.querySelector("#bar-status").innerText === wanted, text, {
    what: `행동 막대 "${text}"`,
  });
const ownerSays = (page, kind, text, to) =>
  until(
    page,
    ([wantKind, wantText, wantTo]) => {
      const view = window.__game.state.ownerView;
      return view.said?.kind === wantKind && view.said.text === wantText && view.talkingTo === wantTo;
    },
    [kind, text, to],
    { what: `사장님이 그 손님을 보며 "${text}"` },
  );
/** The top row of a page: how many rows its buttons make and whether they stay inside the screen. */
const topRow = (page) =>
  page.evaluate(() => {
    const boxes = [...document.querySelectorAll("#tools > *")].map((el) => el.getBoundingClientRect());
    return {
      rows: new Set(boxes.map((box) => Math.round(box.top))).size,
      left: Math.min(...boxes.map((box) => box.left)),
      right: Math.max(...boxes.map((box) => box.right)),
      brand: document.querySelector(".brand").getBoundingClientRect().right,
      width: innerWidth,
    };
  });

/**
 * Until every page sees each guest of `ids` standing at the spot of the same index, `[x, y, z]`
 * as shared/line.js gives it, within `near` metres.
 */
async function standsAt(pages, ids, spots, what, near = 0.25) {
  for (const page of pages)
    await until(
      page,
      ([list, at, reach]) =>
        list.every((id, i) => {
          const actor = window.__game.state.actors.find((item) => item.id === id);
          return actor && Math.hypot(actor.position[0] - at[i][0], actor.position[2] - at[i][2]) < reach;
        }),
      [ids, spots, near],
      { what: `${what} (${page.label})` },
    );
}

/** Debug jump to a spot of the alley with the camera behind the guest, looking up the alley at the cart. */
async function stand(page, x, z) {
  await teleport(page, x, z);
  await game(page, () => window.__game.game.director.faceAlong(Math.PI));
  await settle(page);
}

/**
 * Notes on a page, every few frames, what its guests' bodies do in the play round, so a clip that
 * lasts two seconds is not missed between two looks at the page: per guest and layered clip the
 * looping clip under it and how far the right hand moved from where it rested, and for a 하이파이브
 * how squarely the two faced each other and how near their hands came.
 */
const watchPlay = (page) =>
  page.evaluate(() => {
    const live = window.__game.game;
    const Vector = live.world.seats[0].position.constructor;
    const seen = (window.__seen = { layers: {}, faced: Infinity, gap: Infinity, bases: {} });
    const rest = {};
    const off = (angle) => Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
    clearInterval(window.__seenTimer);
    window.__seenTimer = setInterval(() => {
      for (const [id, actor] of live.actors) {
        const { layer, base } = actor.animator.state;
        (seen.bases[id] ??= {})[base] = true;
        const hand = actor.handPosition(new Vector()).sub(actor.rig.object.position);
        if (!layer) {
          rest[id] = hand;
          continue;
        }
        const entry = ((seen.layers[id] ??= {})[layer] ??= { base, lift: 0 });
        if (rest[id]) entry.lift = Math.max(entry.lift, hand.distanceTo(rest[id]));
      }
      const five = live.playing.staged.findLast((item) => item.play === "highfive");
      const [one, two] = five ? [live.actors.get(five.id), live.actors.get(five.to)] : [];
      if (one?.animator.state.layer !== "highfive" || two?.animator.state.layer !== "highfive") return;
      const from = one.rig.object.position;
      const to = two.rig.object.position;
      const bearing = Math.atan2(to.x - from.x, to.z - from.z);
      seen.faced = Math.min(
        seen.faced,
        Math.max(off(one.rig.object.rotation.y - bearing), off(two.rig.object.rotation.y - bearing - Math.PI)),
      );
      seen.gap = Math.min(seen.gap, one.handPosition(new Vector()).distanceTo(two.handPosition(new Vector())));
    }, 40);
  });
const seenPlay = (page) => page.evaluate(() => window.__seen);
const heardPlay = (page, kind, play, id) =>
  until(
    page,
    ([wantKind, wantPlay, who]) =>
      window.__game.events.some((e) => e.kind === wantKind && e.play === wantPlay && e.id === who),
    [kind, play, id],
    { what: `${play} ${kind} (${page.label})` },
  );
/** The last staging of a play on a page, once every one of its `marks` has fallen. */
const stagedPlay = (page, play, id, marks) =>
  until(
    page,
    ([wantPlay, who, count]) => {
      const staged = window.__game.state.play.staged.findLast((item) => item.play === wantPlay && item.id === who);
      return staged && staged.marks.length >= count ? staged : null;
    },
    [play, id, marks],
    { what: `${play}의 표시 ${marks}개 (${page.label})`, timeout: 15000 },
  );
/** An emote from the row in the greeting panel, as the guest presses it. */
async function emote(page, label) {
  const press = (locator) => (page.label.startsWith("휴대폰") ? locator.tap() : locator.click());
  await press(page.getByRole("button", { name: "인사", exact: true }));
  await press(page.locator("#emotes").getByRole("button", { name: label, exact: true }));
  assert.ok(await page.locator("#say").isHidden(), "감정 표현을 고르면 인사 칸은 다시 접힌다");
}
/** A press on what a debug `locate` finds on a page: a guest's body or name tag. */
async function pressOn(page, kind, id) {
  const at = await until(page, ([what, who]) => window.__game.locate(what, who), [kind, id], {
    what: `${kind} 위치 (${page.label})`,
  });
  if (page.label.startsWith("휴대폰")) await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
}
const ringOf = (page) =>
  page.evaluate(() => {
    const ring = document.getElementById("ring");
    if (ring.hidden) return null;
    const box = (el) => {
      const rect = el.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
    };
    return {
      id: window.__game.state.play.ring,
      name: document.getElementById("ring-name").innerText,
      buttons: [...ring.querySelectorAll("button")].map((button) => ({
        label: button.innerText.trim(),
        off: button.getAttribute("aria-disabled") === "true",
        ...box(button),
      })),
      bar: box(document.getElementById("bar")),
      stick: document.getElementById("stick").hidden ? null : box(document.getElementById("stick")),
      width: innerWidth,
    };
  });
const askOf = (page) =>
  page.evaluate(() =>
    document.getElementById("ask").hidden
      ? null
      : {
          line: document.getElementById("ask-line").innerText,
          count: document.getElementById("ask-count").innerText,
          barText: getComputedStyle(document.querySelector(".bar-text")).display,
        },
  );

/** The HUD is drawn once a frame, so what a press or an event takes away is gone a frame later. */
const askGone = (page, what) =>
  until(page, () => document.getElementById("ask").hidden, null, { what: `${what} (${page.label})` });

async function everyoneSees(what, fn, arg) {
  for (const page of guests.filter((item) => !item.isClosed()))
    await until(page, fn, arg, { what: `${what} (${page.label})` });
}

/**
 * 국자와 깽판. Three browsers in a cart of their own, on a server with short ladle waits: A does not
 * eat and is rapped; C takes no pranks, turns one down and is rapped all the same; B steals a topping
 * from A, A tells and B is rapped for it; then the cart fills, B joins the line, heckles A until the
 * owner scolds, and shakes A's stool. Last A hides B, and what B does is no longer shown to A.
 */
async function ladleAndPranks() {
  const base = await startServer(LADLE_RULES).address();
  assert.ok(base, "국자 서버 주소를 읽지 못했다");
  const cart = "ladle-" + Math.random().toString(36).slice(2, 8);
  const address = `${base}/?room=${cart}&weather=rain${software ? "&quality=low" : ""}`;
  const a = await openGuest("데스크톱 A (국자)", desktop, { address });
  const b = await openGuest("데스크톱 B (국자)", desktop, { address });
  const c = await openGuest("휴대폰 C (국자)", phone, { address });
  await enter(a, "하루", "a", 1);
  await enter(b, "동규", "c", 2);
  await enter(c, "민지", "d", 3);
  const everyone = [a, b, c];
  const { stoolX, stoolZ } = contract.world;
  const owner = contract.clips.owner;
  const [stoolA, stoolB, stoolC] = [2, 3, 4];
  const press = (page, locator, options) => (page.label.startsWith("휴대폰") ? locator.tap(options) : locator.click(options));
  const ringButton = (page, label) => page.locator("#ring-actions").getByRole("button", { name: label, exact: true });
  /** The ring of a picked guest is drawn a frame after the pick. */
  const ringUp = (page, id) =>
    until(page, (target) => window.__game.state.play.ring === target && !document.getElementById("ring").hidden, id, {
      what: `고리 (${page.label})`,
    });
  /** A toast lasts under three seconds, so every one a page shows is written down by `watch` and looked up here. */
  const toasted = (page, text) =>
    until(page, (wanted) => window.__ladle.toasts.includes(wanted), text, { what: `"${text}" (${page.label})` });

  /**
   * Notes on a page, every few frames, what a later look would miss: where the owner stood and what he
   * played and said at each step of his ladle, every whole-body and layered clip each guest played,
   * the props shown over heads, how far each stool leaned, and every toast.
   */
  const watch = (page) =>
    page.evaluate((seatX) => {
      const live = window.__game.game;
      const seen = (window.__ladle = { owner: {}, shots: {}, layers: {}, fx: {}, lean: seatX.map(() => 0), toasts: [], toastAt: {}, said: [] });
      clearInterval(window.__ladleTimer);
      window.__ladleToasts?.disconnect();
      const toast = document.getElementById("toast");
      window.__ladleToasts = new MutationObserver(() => {
        if (!toast.textContent) return;
        seen.toasts.push(toast.textContent);
        seen.toastAt[toast.textContent] = live.serverNow();
      });
      window.__ladleToasts.observe(toast, { childList: true, characterData: true, subtree: true });
      window.__ladleTimer = setInterval(() => {
        // Every line of the owner's as he begins it, by the room's clock.
        const line = live.owner.view.said?.text;
        if (line && seen.said.at(-1)?.text !== line) seen.said.push({ text: line, at: live.serverNow() });
        // The guest he is at his ladle with: by the room's step, and for as long as his clip of it plays here.
        const step = live.snapshot?.owner;
        const withGuest = live.owner.cuedAt ?? (step && (step.mode === "rap" || step.mode === "scold") ? step.guestId : null);
        if (withGuest) {
          const { view, position, rig } = live.owner;
          const note = (seen.owner[withGuest] ??= { clips: {}, atStool: false, turned: 0, said: [] });
          // Each clip by the moment it was first seen, on the same clock as his lines.
          note.clips[view.clip] ??= live.serverNow();
          if (view.said && !note.said.includes(view.said.text)) note.said.push(view.said.text);
          note.turned = Math.max(note.turned, Math.abs(rig.object.rotation.y));
          const guest = live.snapshot.guests.find((item) => item.id === withGuest);
          if (view.spot === "stool" && view.arrived && guest?.stool != null && Math.abs(position.x - seatX[guest.stool]) < 0.08)
            note.atStool = true;
        }
        for (const [id, actor] of live.actors) {
          const { shot, layer } = actor.animator.state;
          if (shot) (seen.shots[id] ??= {})[shot] = true;
          if (layer) (seen.layers[id] ??= {})[layer] = true;
        }
        for (const name of live.fx.shown) seen.fx[name] = (seen.fx[name] ?? 0) + 1;
        live.world.stoolLean.forEach((lean, stool) => {
          if (Math.abs(lean) > Math.abs(seen.lean[stool])) seen.lean[stool] = lean;
        });
      }, 30);
    }, stoolX);
  const seen = (page) => page.evaluate(() => window.__ladle);
  /** Walks a guest up to a stool, sits them down, orders and waits for the bowl. */
  const dine = async (page, stool, dish) => {
    await teleport(page, stoolX[stool], stoolZ + 0.7);
    await game(page, (index) => window.__game.act("sit", { stool: index }), stool);
    await until(page, (index) => window.__game.state.me.stool === index, stool, { what: `${stool + 1}번 자리에 앉기` });
    await game(page, (id) => window.__game.act("choose", { dish: id }), dish);
    await until(page, (id) => window.__game.state.me.visit.dish === id, dish, { what: "메뉴 고르기" });
    await game(page, () => window.__game.act("order"));
    await until(page, () => window.__game.state.me.visit.phase === "served", null, { what: "라멘이 나옴" });
  };
  /** The rap of guest `id` for `why` as a page heard and staged it, once every hit and the stars after them have fallen. */
  const rapOf = (page, id, why, hits = 2) =>
    until(
      page,
      ([who, reason, marks]) => {
        const event = window.__game.events.findLast((e) => e.kind === "played" && e.play === "rap" && e.id === who && e.why === reason);
        const item = event && window.__game.state.play.staged.findLast((entry) => entry.play === "rap" && entry.id === who && entry.t === event.t);
        return item && item.marks.length >= marks ? { event, item } : null;
      },
      [id, why, hits + 1],
      { what: `${why} 국자 (${page.label})`, timeout: 45000 },
    );
  /** What every page that looks on must have seen and heard of one rap. */
  const rapSeen = async (page, target, why, clip) => {
    const { event, item } = await rapOf(page, target.guestId, why, owner[clip].marks.hits.length);
    assert.deepEqual([event.by, event.hits], ["owner", owner[clip].marks.hits.length], `${page.label}: 사장님이 한 일이다`);
    const hits = item.marks.filter((mark) => mark.name === "hits");
    assert.equal(hits.length, owner[clip].marks.hits.length, `${page.label}: 클립의 내려치는 순간마다`);
    for (const [n, hit] of hits.entries()) {
      const due = event.t + LADLE.lead + owner[clip].marks.hits[n] * 1000;
      // A page that draws slowly falls behind the room's clock, never ahead of it.
      assert.ok(hit.at - due > -200 && hit.at - due < 1000, `${page.label}: ${n + 1}번째 대는 말하고 걸어간 뒤 클립의 그 순간에 떨어진다 (${Math.round(hit.at - due)} ms)`);
      assert.equal(hit.sound?.key, "ladleRap", `${page.label}: 깡 소리`);
      assert.ok(hit.sound.heard, `${page.label}: 깡 소리가 실제로 재생된다`);
      assert.ok(
        hit.reach && hit.reach.gap < LADLE.touch && hit.reach.up > 0 && hit.reach.flat < LADLE.aside,
        `${page.label}: ${n + 1}번째 대에 국자가 머리 위에 닿는다 ${JSON.stringify(hit.reach)}`,
      );
    }
    assert.equal(item.marks.at(-1).name, "dizzy");
    assert.match(item.notes.reported ?? "", /국자에 (한|두) 대 맞았어요\.$/, `${page.label}: 맞은 일은 맞은 뒤에 읽어 준다`);
    const look = await seen(page);
    const step = look.owner[target.guestId];
    assert.ok(step?.atStool, `${page.label}: 사장님이 그 손님의 의자 앞에 선다 ${JSON.stringify(step)}`);
    assert.ok(step.clips[clip], `${page.label}: 사장님이 ${clip} 동작을 한다 ${JSON.stringify(step.clips)}`);
    assert.ok(step.said.includes(OWNER_LINE.rap({ why })), `${page.label}: 사장님의 한마디 ${JSON.stringify(step.said)}`);
    assert.ok(look.shots[target.guestId]?.flinch_seated, `${page.label}: 맞은 손님이 움찔한다 ${JSON.stringify(look.shots[target.guestId])}`);
    assert.ok(look.fx.fx_star > 0, `${page.label}: 머리 위에 별이 뜬다`);
    return event;
  };
  /** Centimetres from the middle of the ladle's cup, which is 4.5 cm across, to the crown: at most this far, and this far to the side. */
  const LADLE = { lead: 1500, touch: 3.5, aside: 2 };
  /**
   * Centimetres a stolen piece is carried from the bowl to the thief's hand at least (38 to 53 by body and side),
   * and from the lips at most when it begins to shrink in that hand (11 to 14; left in the bowl it would be over 50).
   */
  const PIECE = { across: 25, atMouth: 22 };

  // The ladle: A is served and does not eat. B and C look on from the alley.
  for (const page of everyone) await watch(page);
  await stand(b, 0.9, 4.2);
  await teleport(c, -0.9, 4.2);
  await dine(a, stoolA, "shoyu");
  const servedAt = await game(a, (id) => window.__game.events.findLast((e) => e.kind === "served" && e.id === id).t, a.guestId);
  const firstRap = await rapSeen(b, a, "slow", "rap");
  await rapSeen(c, a, "slow", "rap");
  const waited = firstRap.t - servedAt;
  assert.ok(
    waited >= LADLE_RULES.slowMs && waited < LADLE_RULES.slowMs + 4000,
    `라멘을 받고 한 입도 먹지 않은 지 ${LADLE_RULES.slowMs / 1000}초 뒤에 온다 (${waited} ms)`,
  );
  const rapped = (await rapOf(a, a.guestId, "slow")).item;
  assert.equal(rapped.notes.knocked, 2, "맞은 손님의 화면이 대마다 흔들린다");
  await toasted(a, "사장님 국자에 두 대 맞았어요.");
  /** The toast of a rap comes when the last hit has landed, not with the owner's line 2.5 s before the first. */
  const toldAfterHits = async (page, item, text) => {
    const at = (await seen(page)).toastAt[text];
    const last = item.marks.filter((mark) => mark.name === "hits").at(-1).at;
    assert.ok(at >= last && at - last < 1500, `${page.label}: "${text}"는 마지막 대가 떨어진 뒤에 뜬다 (${Math.round(at - last)} ms)`);
  };
  await toldAfterHits(a, rapped, "사장님 국자에 두 대 맞았어요.");
  const afterRap = (await state(a)).me;
  assert.deepEqual(
    [afterRap.stool, afterRap.visit.phase, afterRap.visit.remaining],
    [stoolA, "served", fullBowl],
    "국자를 맞아도 자리와 라멘은 그대로다",
  );
  await shot(b, "16-ladle-desktop");
  await shot(c, "16-ladle-phone");
  pass(`사장님의 국자: 먹지 않는 손님의 의자 앞으로 가서 "${OWNER_LINE.rap({ why: "slow" })}" 깡 깡, 다른 두 브라우저가 국자 소리와 움찔과 별을 봄`);

  // 장난 받지 않기: C takes no pranks. B, on the next stool, is told so; the owner raps C all the same.
  await press(c, c.getByRole("button", { name: "인사", exact: true }));
  await press(c, c.locator("label.switch"));
  await until(a, (id) => window.__game.state.guests.find((guest) => guest.id === id)?.calm === true, c.guestId, {
    what: "장난 받지 않기가 다른 손님에게 보임",
  });
  await c.keyboard.press("Escape");
  await dine(c, stoolC, "tantan");
  await dine(b, stoolB, "miso");
  /** Turns a seated guest's view to the neighbour on `side` and opens that neighbour's ring. */
  const pickNeighbour = async (page, side, id) => {
    for (let n = 0; n < 3 && (await state(page)).glance !== side; n++) await game(page, () => window.__game.act("glance"));
    await until(page, (wanted) => window.__game.state.camera === "glance" && window.__game.state.glance === wanted && !window.__game.state.blending, side, {
      what: `${side} 옆자리 보기`,
    });
    // The view takes a moment to come round to the other side, and a guest who is not in it yet cannot be picked.
    await until(
      page,
      (target) => {
        const up = window.__game.state.play.ring === target && !document.getElementById("ring").hidden;
        if (!up && window.__game.state.play.ring !== target && window.__game.locate("body", target)?.onScreen) window.__game.game.pick(target);
        return up;
      },
      id,
      { what: `옆자리 손님의 고리 (${page.label})` },
    );
  };
  await pickNeighbour(b, "right", c.guestId);
  const calmRing = await ringOf(b);
  assert.deepEqual(
    calmRing.buttons.map((button) => [button.label, button.off]),
    [["하이파이브", false], ["토핑 뺏기", true]],
    "장난 받지 않는 손님의 고리: 장난은 흐리게 뜬다",
  );
  await ringButton(b, "토핑 뺏기").click({ force: true });
  await toasted(b, "이 손님은 조용히 드시고 싶대요.");
  await game(b, () => window.__game.game.closeRing());
  await rapSeen(a, c, "slow", "rap");
  const calmGuest = (await state(a)).guests.find((guest) => guest.id === c.guestId);
  assert.deepEqual([calmGuest.calm, calmGuest.lost ?? null], [true, null], "장난 받지 않는 손님의 그릇은 그대로다");
  assert.equal(
    await game(a, (id) => window.__game.events.some((e) => e.kind === "played" && e.to === id), c.guestId),
    false,
    "그 손님에게는 어떤 장난도 일어나지 않았다",
  );
  pass("장난 받지 않기: 옆자리의 장난은 문장과 함께 거절되고, 사장님의 국자는 그대로 맞음");

  // 토핑 뺏어 먹기: B takes a piece off A's bowl. A is offered 사장님한테 이르기, tells, and B is rapped.
  await rapOf(a, b.guestId, "slow");
  await sleep(2600);
  for (const page of everyone) await watch(page);
  await pickNeighbour(b, "left", a.guestId);
  assert.deepEqual(
    (await ringOf(b)).buttons.map((button) => [button.label, button.off]),
    [["하이파이브", false], ["토핑 뺏기", false]],
    "나란히 앉은 손님의 고리",
  );
  await ringButton(b, "토핑 뺏기").click();
  for (const page of everyone) await heardPlay(page, "played", "steal", b.guestId);
  const theft = await game(a, (id) => window.__game.events.findLast((e) => e.kind === "played" && e.play === "steal" && e.id === id), b.guestId);
  const dish = dishById.shoyu.toppings;
  assert.ok(Number.isInteger(theft.topping) && theft.topping >= 0 && theft.topping < dish.length, `뺏긴 토핑의 자리 ${theft.topping}`);
  for (const page of everyone) {
    const robbed = await until(page, (stool) => window.__game.state.bowls[stool]?.stolen, stoolA, { what: `그릇에서 한 조각이 빔 (${page.label})` });
    assert.deepEqual(robbed, [`top_${theft.topping + 1}_${dish[theft.topping]}`], `${page.label}: 방이 고른 그 조각이 사라진다`);
    const victim = (await state(page)).guests.find((guest) => guest.id === a.guestId);
    assert.deepEqual([victim.lost, victim.visit.remaining], [theft.topping, fullBowl], `${page.label}: 그릇은 한 조각 비고, 남은 입은 그대로다`);
    if (page === b) continue;
    await until(page, (id) => window.__ladle.shots[id]?.eat, b.guestId, { what: `도둑이 집어 먹는 동작 (${page.label})` });
    assert.equal((await stagedPlay(page, "steal", b.guestId, 1)).notes.piece, robbed[0], `${page.label}: 그 조각이 도둑의 손으로 간다`);
    // Where the piece is drawn: out of the bowl, across to the next stool, and up to the thief's mouth before it is gone.
    const carried = await until(
      page,
      (id) => {
        const { carried } = window.__game.state.play.staged.findLast((item) => item.play === "steal" && item.id === id).notes;
        return carried?.mouth === undefined ? null : carried;
      },
      b.guestId,
      { what: `조각이 입까지 감 (${page.label})` },
    );
    assert.ok(carried.moved > PIECE.across, `${page.label}: 조각이 그릇에서 옆자리 손까지 건너간다 (${carried.moved} cm)`);
    assert.ok(carried.mouth < PIECE.atMouth, `${page.label}: 조각이 입 앞에서 사라진다 (${carried.mouth} cm)`);
  }
  await toasted(a, "동규 님이 내 토핑을 하나 뺏어 먹었어요!");
  const tellAsk = await until(a, () => !document.getElementById("ask").hidden && document.getElementById("ask").innerText, null, { what: "이르기 알림" });
  assert.match(tellAsk, /^동규 님이 토핑을 집어 갔어요\s+사장님한테 이르기\s*\d+초/, "뺏긴 손님에게 이를지 묻는다");
  const tellSeconds = Number(tellAsk.match(/(\d+)초/)[1]);
  assert.ok(tellSeconds > 0 && tellSeconds <= 10, `이를 수 있는 시간은 10초다 (${tellSeconds}초)`);
  assert.equal(await askOf(b), null, "도둑에게는 묻지 않는다");
  await shot(a, "17-told-on-desktop");
  await a.locator("#ask-yes").click();
  await askGone(a, "이른 뒤 알림");
  for (const page of everyone) await heardPlay(page, "played", "tell", a.guestId);
  await toasted(b, "하루 님이 사장님께 일렀어요.");
  await rapSeen(c, b, "thief", "rap");
  assert.equal(OWNER_LINE.rap({ why: "thief" }), "남의 그릇에 손대면 안 돼요!");
  await toasted(b, "사장님 국자에 두 대 맞았어요.");
  await pickNeighbour(b, "left", a.guestId);
  assert.equal((await ringOf(b)).buttons.find((button) => button.label === "토핑 뺏기").off, true, "한 그릇에서는 한 번만 뺏을 수 있다");
  await ringButton(b, "토핑 뺏기").click({ force: true });
  await toasted(b, "이미 누가 하나 집어 갔어요.");
  await game(b, () => window.__game.game.closeRing());
  pass(`토핑 뺏어 먹기와 이르기: ${dish[theft.topping]} 한 조각이 옆 손님 입으로 가고, 이른 뒤 도둑이 국자를 맞음`);

  // 재촉하기: the cart fills, B gives up the stool and joins the line. Only a guest who waits may heckle.
  await sleep(owner.rap.duration * 1000);
  await game(b, () => window.__game.act("stand"));
  await until(b, () => window.__game.state.me.stool === null && window.__game.state.camera === "follow", null, { what: "B 일어서기" });
  const filling = await joinBots(base, cart, 4, "봇");
  bots.push(...filling);
  for (const [n, stool] of [0, 1, stoolB, 5].entries()) await filling[n].sit(stool);
  await stand(b, 2.1, 2.8);
  await pressOn(b, "body", a.guestId);
  await ringUp(b, a.guestId);
  assert.ok(
    !(await ringOf(b)).buttons.some((button) => button.label === "재촉하기"),
    "줄에 서지 않은 손님의 고리에는 재촉하기가 없다",
  );
  await game(b, () => window.__game.game.closeRing());
  await act(b, "줄 서기").click();
  await until(b, () => window.__game.state.waiting.includes(window.__game.state.me.id), null, { what: "줄 서기" });
  for (const page of everyone) await watch(page);
  const heckle = async (line) => {
    await pressOn(b, "body", a.guestId);
    await ringUp(b, a.guestId);
    await ringButton(b, "재촉하기").click();
    await b.locator("#ring-actions.picks").waitFor();
    const choices = await b.locator("#ring-actions button").allInnerTexts();
    await ringButton(b, heckleLines[line]).click();
    return choices;
  };
  assert.deepEqual(await heckle(0), heckleLines, "재촉하는 말 세 가지 가운데 고른다");
  for (const page of everyone) {
    const staged = await stagedPlay(page, "heckle", b.guestId, 1);
    assert.deepEqual(staged.notes.said, { text: heckleLines[0], tone: "shout" }, `${page.label}: 외치는 말풍선`);
    assert.deepEqual(staged.notes.over, ["fx_sweat"], `${page.label}: 들은 손님의 땀방울`);
    assert.equal(staged.notes.knocked ?? 0, page === a ? 1 : 0, `${page.label}: 들은 손님의 화면만 살짝 흔들린다`);
  }
  for (const page of [a, c]) {
    await until(page, (id) => window.__ladle.layers[id]?.fist_shake, b.guestId, { what: `주먹을 흔드는 동작 (${page.label})` });
    if (page === c) await until(page, () => window.__ladle.fx.fx_sweat > 0, null, { what: "땀방울" });
  }
  await toasted(a, `동규 님이 재촉해요. “${heckleLines[0]}”`);
  await shot(c, "18-heckle-phone");
  await shot(a, "18-heckled-desktop");
  const eatenBefore = (await state(a)).me.visit;
  for (const line of [1, 2]) {
    await sleep(plays.heckle.cooldownMs + 300);
    await heckle(line);
    await until(a, ([id, said]) => window.__game.events.filter((e) => e.play === "heckle" && e.id === id).at(-1)?.line === said, [b.guestId, line], {
      what: `${line + 1}번째 재촉`,
    });
  }
  // The third inside a minute: the owner turns on the heckler.
  for (const page of everyone) await heardPlay(page, "played", "scold", b.guestId);
  for (const page of [a, c]) {
    const step = await until(page, (id) => window.__ladle.owner[id]?.clips.glare && window.__ladle.owner[id], b.guestId, {
      what: `사장님의 꾸중 (${page.label})`,
    });
    assert.ok(step.said.includes(OWNER_LINE.scold({})), `${page.label}: 사장님의 한마디 ${JSON.stringify(step.said)}`);
    assert.ok(step.turned > 0.12, `${page.label}: 사장님이 줄에 선 손님 쪽으로 몸을 돌린다 (${step.turned.toFixed(2)} rad)`);
  }
  await toasted(b, "사장님께 혼났어요. 한동안 재촉할 수 없어요.");
  await shot(c, "19-scold-phone");
  await sleep(plays.heckle.cooldownMs + 300);
  await heckle(0);
  await toasted(b, "사장님이 보고 계세요. 조금 있다가요.");
  assert.equal(
    await game(a, (id) => window.__game.events.filter((e) => e.kind === "played" && e.play === "heckle" && e.id === id).length, b.guestId),
    3,
    "혼난 뒤의 재촉은 방이 받지 않는다",
  );
  pass("재촉하기: 줄에 선 손님만, 세 마디 가운데 골라 외치고, 들은 손님은 땀을 흘림. 세 번째에 사장님이 꾸짖고 한동안 막힘");

  // 의자 흔들기: from behind A's stool. It costs A nothing. In the line B keeps to the place, so B steps out of it first.
  await game(b, () => window.__game.act("unwait"));
  await until(a, (id) => !window.__game.state.waiting.includes(id), b.guestId, { what: "B가 줄에서 나옴" });
  await stand(b, stoolX[stoolA] + 0.5, stoolZ + 0.75);
  for (const page of everyone) await watch(page);
  await pressOn(b, "body", a.guestId);
  await ringUp(b, a.guestId);
  await ringButton(b, "의자 흔들기").click();
  for (const page of everyone) {
    const staged = await stagedPlay(page, "shake", b.guestId, 0);
    await until(page, (id) => window.__ladle.shots[id]?.wobble, a.guestId, { what: `흔들리는 동작 (${page.label})` });
    await until(page, (stool) => window.__game.game.world.stoolLean[stool] === 0 && window.__ladle.lean[stool] !== 0, stoolA, {
      what: `의자가 기울었다가 다시 섬 (${page.label})`,
    });
    const look = await seen(page);
    assert.ok(Math.abs(look.lean[stoolA]) > ROCK.angle * 0.6, `${page.label}: 의자가 기운다 (${look.lean[stoolA].toFixed(3)} rad)`);
    assert.deepEqual(look.lean.filter((lean) => lean !== 0).length, 1, `${page.label}: 그 의자만 기운다`);
    const creaks = (await stagedPlay(page, "shake", b.guestId, 0)).notes.sounds ?? [];
    assert.deepEqual(creaks.map((sound) => sound.key), ["stoolCreak", "stoolCreak"], `${page.label}: 삐걱 소리 두 번 ${JSON.stringify(staged.notes)}`);
  }
  assert.deepEqual((await state(a)).me.visit, eatenBefore, "재촉과 의자 흔들기는 손님의 라멘을 건드리지 않는다");
  await toasted(a, "동규 님이 의자를 흔들었어요!");
  pass("의자 흔들기: 앉은 손님이 휘청하고, 그 의자만 기울었다 서고, 삐걱 소리가 남");

  // 이 손님 말 숨기기: A hides B. What B does next is shown to C and not on A's page.
  await game(a, (id) => window.__game.game.hide(id), b.guestId);
  const shownOf = (page) =>
    page.evaluate((id) => window.__game.state.play.staged.filter((item) => item.id === id && !["rap", "scold"].includes(item.play)).length, b.guestId);
  const shownBefore = { a: await shownOf(a), c: await shownOf(c) };
  // The wobble of the shake before is over by the time B may shake again, and the pages look afresh from there.
  await sleep(plays.shake.cooldownMs);
  for (const page of everyone) await watch(page);
  await pressOn(b, "body", a.guestId);
  await ringUp(b, a.guestId);
  await ringButton(b, "의자 흔들기").click();
  await until(c, (id) => window.__ladle.shots[id]?.wobble, a.guestId, { what: "C는 흔들리는 손님을 본다" });
  await emote(b, "박수");
  for (const page of [a, c]) await heardPlay(page, "played", "clap", b.guestId);
  await until(c, ([id, count]) => window.__game.state.play.staged.filter((item) => item.id === id && !["rap", "scold"].includes(item.play)).length === count, [b.guestId, shownBefore.c + 2], {
    what: "C는 숨기지 않은 손님의 장난과 박수를 본다",
  });
  await sleep(1500);
  const hiddenFrom = await seen(a);
  assert.equal(await shownOf(a), shownBefore.a, "숨긴 손님의 장난과 감정 표현은 내 화면에 오르지 않는다");
  assert.deepEqual(
    [hiddenFrom.lean[stoolA], Boolean(hiddenFrom.shots[a.guestId]?.wobble), Boolean(hiddenFrom.layers[b.guestId]?.clap)],
    [0, false, false],
    "숨긴 손님이 흔든 의자도, 그 손님의 박수도 보이지 않는다",
  );
  assert.ok(!hiddenFrom.toasts.some((text) => text.includes("의자를 흔들었어요")), "숨긴 손님의 장난은 알림으로도 뜨지 않는다");
  pass("이 손님 말 숨기기: 숨긴 손님의 장난과 감정 표현이 그 화면에만 나오지 않음");

  // 국자의 사정: what the ladle does when a guest does not sit still for it. The four bots on stools are its guests.
  const [slowBot, greetedBot, awayBot, robbedBot] = filling;
  const newcomer = await joinBot(base, cart, "늦은 손님", 5);
  bots.push(newcomer);
  newcomer.stand(0.6, 12);
  const order = async (bot) => {
    bot.act("choose", { dish: "shoyu" });
    await sleep(150);
    bot.act("order");
  };
  const botHeard = async (bot, test, what) => {
    await bot.until(() => bot.events.some(test), what, 60000);
    return bot.events.find(test);
  };
  const rapAbout = (id, why = "slow", after = 0) => (event) =>
    event.kind === "played" && event.play === "rap" && event.id === id && event.why === why && event.t > after;
  /** The room and this test share a clock: waits until that moment of it. */
  const at = (t) => sleep(Math.max(0, t - Date.now()));
  const stagedRap = (page, t) =>
    until(page, (when) => window.__game.state.play.staged.find((item) => item.play === "rap" && item.t === when), t, {
      what: `국자를 무대에 올림 (${page.label})`,
    });
  const rang = (item) => item.marks.filter((mark) => mark.sound?.key === "ladleRap").length;
  const saidAt = (look, text, from = 0) => look.said.find((line) => line.text === text && line.at >= from)?.at ?? null;
  const hitRule = owner.rap.marks.hits.at(-1) * 1000 + LADLE.lead;

  // A thief who stands up as he walks over is not hit, is not told so, and has not paid: sitting down again brings the ladle.
  for (const page of everyone) await watch(page);
  await order(robbedBot);
  // C's page must have seen the bowl set down before it can reach for it.
  await until(c, (id) => window.__game.state.guests.find((guest) => guest.id === id)?.visit.phase === "served", robbedBot.id, {
    what: "봇의 라멘",
  });
  // The bot eats its bowl through, so the ladle has no business with it.
  const eating = setInterval(() => robbedBot.act("eat"), 2600);
  assert.equal(await game(c, (id) => window.__game.game.play("steal", id), robbedBot.id), true, "C가 옆 그릇의 토핑을 뺏는다");
  await heardPlay(c, "played", "steal", c.guestId);
  robbedBot.play("tell");
  const walked = await until(c, (id) => window.__game.events.find((e) => e.kind === "played" && e.play === "rap" && e.id === id && e.why === "thief"), c.guestId, {
    what: "이른 도둑에게 오는 국자",
    timeout: 20000,
  });
  await game(c, () => window.__game.act("stand"));
  await until(c, () => window.__game.state.me.stool === null, null, { what: "C 일어서기" });
  assert.ok(
    (await game(c, () => window.__game.game.serverNow())) < walked.t + LADLE.lead + owner.rap.marks.hits[0] * 1000,
    "첫 대가 떨어지기 전에 일어섰다",
  );
  // By then his clip is over and the four seconds after his line have passed: what he says next is said at once.
  await at(walked.t + LADLE.lead + owner.rap.duration * 1000 + 500);
  for (const page of [a, c]) {
    const dodged = await stagedRap(page, walked.t);
    assert.deepEqual([rang(dodged), dodged.notes.reported ?? null], [0, null], `${page.label}: 일어선 손님의 머리에는 국자가 떨어지지 않는다`);
  }
  assert.ok(!(await seen(c)).toasts.some((text) => text.includes("국자에")), "맞지 않은 손님에게 맞았다고 알리지 않는다");
  await game(c, (stool) => window.__game.act("sit", { stool }), stoolC);
  await until(c, (stool) => window.__game.state.me.stool === stool, stoolC, { what: "C 다시 앉기" });
  const paid = await until(
    c,
    ([id, after]) => {
      const event = window.__game.events.find((e) => e.kind === "played" && e.play === "rap" && e.id === id && e.why === "thief" && e.t > after);
      const item = event && window.__game.state.play.staged.find((entry) => entry.play === "rap" && entry.t === event.t);
      return item && item.marks.length >= 3 ? { event, item } : null;
    },
    [c.guestId, walked.t],
    { what: "다시 앉은 도둑에게 오는 국자", timeout: 30000 },
  );
  assert.equal(rang(paid.item), 2, "다시 앉으면 그때 두 대를 맞는다");
  await toasted(c, "사장님 국자에 두 대 맞았어요.");
  await toldAfterHits(c, paid.item, "사장님 국자에 두 대 맞았어요.");
  const cleared = await game(a, (id) => window.__game.events.findLast((e) => e.kind === "cleared" && e.by === "sit" && e.id === id)?.t, c.guestId);
  assert.ok(cleared > walked.t && paid.event.t - cleared >= 4000, `"치워 드릴게요" 4초 뒤에 국자를 든다 (${paid.event.t - cleared} ms)`);
  assert.ok(saidAt(await seen(a), OWNER_LINE.clearing({})), "치우는 말도 한다");
  // The stars of that rap are gone before the pages look afresh: a page that draws slowly shows them longer.
  await everyoneSees("별이 사라짐", () => !window.__game.game.fx.shown.includes("fx_star"));
  pass("국자를 피한 도둑: 걸어오는 사이에 일어서면 맞지도, 맞았다는 말을 듣지도 않고, 다시 앉으면 그때 두 대를 맞음");

  // A slow eater who takes a bite at his word is spared; an order placed then is answered when he is done.
  for (const page of everyone) await watch(page);
  await order(slowBot);
  await order(greetedBot);
  const spared = await botHeard(slowBot, rapAbout(slowBot.id), "먹지 않는 봇의 국자");
  await at(spared.t + 300);
  await order(awayBot);
  await at(spared.t + 800);
  slowBot.act("eat");
  await at(spared.t + hitRule + 600);
  const sparedLine = OWNER_LINE.rap({ why: "slow" });
  const orderedLine = OWNER_LINE.ordered({ dish: "shoyu" });
  for (const page of everyone) {
    const item = await stagedRap(page, spared.t);
    const look = await seen(page);
    assert.deepEqual(
      [item.marks.length, item.notes.reported ?? null, Boolean(look.shots[slowBot.id]?.flinch_seated), look.fx.fx_star ?? 0, Boolean(look.owner[slowBot.id]?.clips.rap)],
      [0, null, false, 0, false],
      `${page.label}: 한입 먹기 시작한 손님에게서 국자를 거둔다`,
    );
    const line = saidAt(look, sparedLine);
    const answer = await until(page, ([text, from]) => window.__ladle.said.find((said) => said.text === text && said.at >= from)?.at, [orderedLine, line], {
      what: `국자 뒤의 주문 받는 말 (${page.label})`,
    });
    assert.ok(line && answer - line >= 3900, `${page.label}: 국자를 들고 한 말 4초 안에는 주문 받는 말을 하지 않는다 (${Math.round(answer - line)} ms)`);
  }
  assert.equal((await state(a)).guests.find((guest) => guest.id === slowBot.id).visit.remaining, fullBowl - 1, "봇은 한입 먹었다");
  pass(`국자를 거두기: "${sparedLine}" 하자마자 먹기 시작한 손님은 맞지 않고, 그사이 들어온 주문에는 4초 뒤에 답함`);

  // A newcomer who walks up while he is at his ladle: the rap is played out, and the welcome comes after it.
  for (const page of everyone) await watch(page);
  const greetedRap = await botHeard(greetedBot, rapAbout(greetedBot.id), "두 번째 봇의 국자");
  await at(greetedRap.t + 2150);
  newcomer.stand(0.6, 4.6);
  const welcome = await botHeard(newcomer, (event) => event.kind === "greeted" && event.id === newcomer.id, "새 손님 인사");
  assert.ok(welcome.t > greetedRap.t + 1950 && welcome.t < greetedRap.t + hitRule, `국자가 떨어지기 전에 새 손님이 다가왔다 (${welcome.t - greetedRap.t} ms)`);
  const awayRap = await botHeard(awayBot, rapAbout(awayBot.id), "세 번째 봇의 국자");
  // A's page is looked away from just after this rap is staged, its hits still waiting for their frames.
  await stagedRap(a, awayRap.t);
  const setHidden = (page, hidden) =>
    page.evaluate((hide) => {
      if (hide) {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      } else {
        delete document.hidden;
        delete document.visibilityState;
      }
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await setHidden(a, true);
  const greetings = [OWNER_LINE.greeted({}), OWNER_LINE.greetedFull({}), OWNER_LINE.greetedWaiting({})];
  for (const page of [b, c]) {
    const item = await until(page, (t) => window.__game.state.play.staged.find((entry) => entry.play === "rap" && entry.t === t && entry.marks.length >= 3), greetedRap.t, {
      what: `인사가 끼어들어도 끝까지 치는 국자 (${page.label})`,
    });
    assert.equal(rang(item), 2, `${page.label}: 새 손님이 와도 두 대를 다 친다`);
    const look = await seen(page);
    const step = look.owner[greetedBot.id];
    const line = saidAt(look, OWNER_LINE.rap({ why: "slow" }), greetedRap.t - 50);
    // The room's step is still his rap on this page until the next state arrives, so the wave may be noted under it: what counts is when it began.
    assert.ok(line && step.clips.rap && !(step.clips.greet < line + 3900), `${page.label}: 국자를 든 채로 손을 흔들지 않는다 ${JSON.stringify({ line, ...step.clips })}`);
    assert.ok(look.shots[greetedBot.id]?.flinch_seated && look.fx.fx_star > 0, `${page.label}: 맞은 손님이 움찔하고 별이 뜬다`);
    const greeted = await until(page, (lines) => window.__ladle.said.find((said) => lines.includes(said.text))?.at, greetings, {
      what: `국자 뒤에 하는 인사 (${page.label})`,
    });
    assert.ok(line && greeted - line >= 3900, `${page.label}: 인사는 국자가 끝난 뒤에 한다 (${Math.round(greeted - line)} ms)`);
  }
  pass("국자 중의 인사: 새 손님이 다가와도 국자를 끝까지 치고, 어서 오세요는 그 뒤에 함");

  // Meanwhile on A's page, which nobody looks at: C claps, the rap runs its course in the room. Back, none of it plays.
  await emote(c, "박수");
  await heardPlay(a, "played", "clap", c.guestId);
  await at(awayRap.t + hitRule + 2500);
  await setHidden(a, false);
  await watch(a);
  await sleep(1200);
  const back = await game(a, ([t, id]) => {
    const { staged } = window.__game.state.play;
    return {
      rap: staged.find((item) => item.play === "rap" && item.t === t).marks.length,
      clap: staged.filter((item) => item.play === "clap" && item.id === id && item.t > t).length,
      cued: window.__game.game.owner.cued,
    };
  }, [awayRap.t, c.guestId]);
  const afterBack = await seen(a);
  assert.deepEqual(
    [back, Boolean(afterBack.shots[awayBot.id]?.flinch_seated), afterBack.fx.fx_star ?? 0, Boolean(afterBack.layers[c.guestId]?.clap)],
    [{ rap: 0, clap: 0, cued: null }, false, 0, false],
    "보지 않던 화면은 돌아와서 지난 국자와 박수를 한꺼번에 틀지 않는다",
  );
  assert.deepEqual((await stagedRap(c, awayRap.t)).marks.length, 3, "보고 있던 화면에서는 그 국자가 그대로 떨어졌다");
  clearInterval(eating);
  pass("보지 않던 화면: 숨겨진 동안의 국자와 박수는 돌아와서 재생되지 않음");

  const errors = everyone.flatMap((page) => [...page.errors, ...page.consoleErrors]);
  assert.deepEqual(errors, [], "국자와 깽판 동안 페이지와 콘솔 오류가 없어야 한다");
  for (const bot of filling) bot.leave();
}

const desktop = { viewport: { width: 1440, height: 900 } };
const phone = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};

async function finish() {
  for (const bot of bots) bot.leave();
  await browser?.close();
  for (const child of servers) child.kill();
}

try {
  browser = await chromium.launch({ args: glArgs });
  if (only === "ladle") {
    await ladleAndPranks();
    await finish();
    process.exit(0);
  }
  url = deployed ?? (await server.address());
  assert.ok(url, "서버 주소를 읽지 못했다");

  // 1. Loading, the start card, sound.
  const a = await openGuest("데스크톱 A", desktop, { meterAudio: true, cutLink: true });
  await enter(a, "동규", "a", 0);
  await until(a, () => window.outputSignal?.(), null, { what: "빗소리 출력" });
  await until(a, () => window.__game.game.radio?.level > 0.0001, null, { what: "라디오 음악 출력" });
  await a.getByRole("button", { name: "소리 끄기" }).click();
  await until(a, () => !window.outputSignal(), null, { what: "음소거" });
  await until(a, () => window.__game.game.radio.level < 0.00001, null, { what: "라디오 음소거" });
  await a.getByRole("button", { name: "소리 켜기" }).click();
  await until(a, () => window.outputSignal(), null, { what: "소리 다시 켜기" });
  assert.equal((await state(a)).camera, "follow");
  pass("로딩 100%, 시작 카드, 빗소리와 라디오 출력, 음소거");

  const b = await openGuest("데스크톱 B", desktop, { stallAudio: true });
  await enter(b, "하루", "b", 1);
  const c = await openGuest("휴대폰 C", phone);
  await enter(c, "민지", "d", 2);
  await everyoneSees("손님 세 명", () => window.__game.state.guests.length === 3);
  for (const page of [a, b]) await pillSays(page, "1번째 포장마차 · 3명");
  await pillSays(c, "1번째 · 3명");
  assert.match(
    await c.locator("#guests").getAttribute("aria-label"),
    /^1번째 포장마차 · 손님 3명 · 오늘 밤 포장마차 \d+곳$/,
    "알림 칸은 화면 낭독기에 포장마차 번호와 손님 수, 골목의 포장마차 수를 말한다",
  );
  assert.deepEqual(
    await c.locator("#servers-open").evaluate((button) => [button.tagName, button.disabled, button.getAttribute("aria-expanded"), button.getAttribute("aria-label")]),
    ["BUTTON", false, "false", "서버 고르기"],
    "알림 칸 옆에 보이는 서버 버튼이 고르는 칸을 연다",
  );
  for (const page of [a, c])
    await until(
      page,
      () => {
        const lamps = [...document.querySelectorAll("#lamps .lamp")];
        return (
          lamps.length === 1 &&
          lamps[0].classList.contains("mine") &&
          lamps[0].style.getPropertyValue("--fill") === "0.50"
        );
      },
      null,
      { what: "포장마차가 하나면 등불도 하나, 여섯 자리 중 셋이 찬 밝기" },
    );
  assert.match(await a.locator("#alley-open").innerText(), /^오늘 밤 포장마차 \d+곳$/);
  assert.equal((await state(a)).status, "online");
  await settle(a);
  await shot(a, "01-alley-desktop");
  await shot(c, "01-alley-phone");
  pass("세 브라우저가 같은 방에 입장");

  // 1b. 서버 고르기. Without an invite the start card lists the three public carts with live counts, and the
  // guest goes in where they pick; inside, the 서버 button opens the same list.
  const bare = software ? "/?quality=low" : "/";
  const loaded = (page) =>
    until(page, () => ["start", "error"].includes(window.__game?.boot.stage), null, { timeout: 90000, what: "loading" });
  const serverRows = (page) => page.locator("#servers label.server b").allInnerTexts();
  const forget = async (page) => {
    guests.splice(guests.indexOf(page), 1);
    await page.context().close();
  };
  if (deployed) console.log("SKIP 서버 고르기: 떠 있는 서버의 공개 포장마차에는 실제 손님이 있음");
  else {
    const e = await openGuest("데스크톱 E", desktop, { address: url + bare });
    await loaded(e);
    await until(e, () => document.querySelectorAll("#servers label.server").length === 3, null, { what: "공개 서버 셋" });
    assert.deepEqual(await serverRows(e), ["1호점", "2호점", "3호점"], "공개 서버 셋이 늘 나온다");
    assert.equal(await e.locator("#servers input:checked").getAttribute("value"), "bambi", "모두 비었으면 1호점을 골라 둔다");
    const early = await joinBot(url, "bambi-2", "먼저 온 손님", 3);
    await until(
      e,
      () => document.querySelector('#servers input[value="bambi-2"]')?.closest("label").innerText.includes("손님 1명"),
      null,
      { what: "열려 있는 동안 몇 초마다 새로 센다" },
    );
    await e.locator("#servers label.server", { hasText: "2호점" }).click();
    await e.locator("#name").fill("고르는 손님");
    await e.getByRole("button", { name: "골목으로 들어가기" }).click();
    await until(e, () => window.__game.state?.me, null, { what: "고른 서버에 입장" });
    await until(e, () => window.__game.state.alley?.cart === 2, null, { what: "2호점의 골목 소식" });
    const there = await state(e);
    assert.deepEqual([there.room, there.alley.public, there.guests.length], ["bambi-2", true, 2], "고른 2호점, 먼저 온 손님이 있는 그곳이다");
    await pillSays(e, "2호점 · 2명");
    await e.locator("#servers-open").click();
    await e.locator("#carts").waitFor();
    assert.equal(await e.locator("#carts-title").innerText(), "서버 고르기");
    assert.deepEqual(
      await e.locator("#carts-list button").evaluateAll((list) => list.map((row) => row.innerText.replace(/\s+/g, " ").trim())),
      ["1호점 · 손님 0명 · 대기 0명 빈 자리 6", "2호점 · 손님 2명 · 대기 0명 지금 여기", "3호점 · 손님 0명 · 대기 0명 빈 자리 6"],
      "안에서도 같은 세 서버가 나온다",
    );
    assert.ok(await e.locator("#carts-new").isHidden(), "공개 서버는 새로 열지 않는다");
    const listed = await (await fetch(url + "/carts")).json();
    assert.deepEqual(listed.carts.map((cart) => [cart.code, cart.guests]), [["bambi", 0], ["bambi-2", 2], ["bambi-3", 0]]);
    await shot(e, "02-servers-in-game-desktop");
    early.leave();
    await forget(e);

    // A cart that fills while the card still shows it free turns the guest away, and the list comes back.
    const small = startServer({ ...RULES, capacity: 1 });
    const smallUrl = await small.address();
    const f = await openGuest("데스크톱 F", desktop, { address: smallUrl + bare });
    await loaded(f);
    await until(f, () => document.querySelectorAll("#servers label.server").length === 3, null, { what: "공개 서버 셋" });
    const stale = { carts: [1, 2, 3].map((n) => ({ n, code: n === 1 ? "bambi" : "bambi-" + n, seated: 0, seats: 6, waiting: 0, lineMax: 15, guests: 0, full: false })) };
    await f.route("**/carts", (route) => route.fulfill({ json: stale }));
    const taker = await joinBot(smallUrl, "bambi", "마지막 자리 손님", 1);
    await f.locator("#servers label.server", { hasText: "1호점" }).click();
    await shot(f, "02-start-card-servers-desktop");
    await f.getByRole("button", { name: "골목으로 들어가기" }).click();
    await toastSays(f, "1호점이 가득 찼어요. 다른 곳을 골라 주세요.");
    await f.locator("#start").waitFor();
    assert.equal(await f.locator("#servers-note").innerText(), "1호점이 가득 찼어요. 다른 곳을 골라 주세요.");
    assert.deepEqual([(await state(f)).started, await f.locator("#bar").isHidden()], [false, true], "시작 카드로 돌아온다");
    await f.unroute("**/carts");
    await until(f, () => document.querySelector('#servers input[value="bambi"]')?.disabled, null, { what: "가득 찬 1호점은 고를 수 없음" });
    assert.equal(await f.locator("#servers input:checked").getAttribute("value"), "bambi-2", "목록이 돌아오면 빈 서버가 골라져 있다");
    await f.getByRole("button", { name: "골목으로 들어가기" }).click();
    await until(f, () => window.__game.state?.room === "bambi-2", null, { what: "다시 고른 2호점에 입장" });
    taker.leave();
    await forget(f);
    small.kill();
    pass("서버 고르기: 시작 카드가 공개 서버 셋을 손님 수와 함께 몇 초마다 새로 보이고, 고른 2호점에 들어가며, 안에서는 서버 버튼이 같은 목록을 열고, 가득 찬 서버는 돌려보내 목록으로 돌아옴");
  }

  // 2. Typing a line: every letter goes into the field and none of them is a game key.
  await a.locator("#world").focus();
  const stood = (await state(a)).pose;
  await a.keyboard.press("Enter");
  assert.equal(await a.evaluate(() => document.activeElement.id), "line-text", "Enter는 말 적는 칸을 연다");
  await a.keyboard.type("wasd 반가워요 efqxm");
  await sleep(400);
  const typing = await state(a);
  assert.deepEqual(
    [typing.pose.x, typing.pose.z, typing.walking, typing.me.stool, typing.audio.muted],
    [stood.x, stood.z, false, null, false],
    "글을 적는 동안에는 걷기, 앉기, 자동 걷기, 음소거 단축키가 듣지 않는다",
  );
  assert.equal(await a.locator("#line-text").inputValue(), "wasd 반가워요 efqxm");
  await a.keyboard.press("Enter");
  for (const page of [b, c]) {
    await heardSaid(page, a.guestId, "wasd 반가워요 efqxm");
    await logLine(page, "동규", "wasd 반가워요 efqxm").waitFor();
    assert.ok((await state(page)).bubbles >= 1, "적은 말은 3D 말풍선으로도 보인다");
  }
  await logLine(a, "나", "wasd 반가워요 efqxm").waitFor();
  assert.equal(await a.evaluate(() => document.activeElement.id), "world", "보낸 뒤에는 다시 게임 화면이 키를 받는다");
  assert.ok(await a.locator("#say").isHidden(), "보낸 뒤에는 칸이 접힌다");
  await a.keyboard.press("KeyT");
  await a.keyboard.type("보내지 않은 말");
  await a.keyboard.press("Escape");
  assert.ok(await a.locator("#say").isHidden(), "Esc는 칸을 닫는다");
  await a.locator("#line-text").evaluate((field) => (field.value = ""));
  await shot(c, "01-typed-line-phone");
  pass("키보드로 적은 말이 다른 손님의 말풍선과 대화 기록에 뜨고, 적는 동안 손님은 움직이지 않음");

  // Walking in: keyboard, auto-walk, tap, touch stick.
  const startZ = (await state(a)).pose.z;
  await a.locator("#world").focus();
  await a.keyboard.down("KeyW");
  await until(a, (z) => window.__game.state.pose.z < z - 1.5, startZ, { what: "W로 걷기" });
  await a.keyboard.up("KeyW");
  await until(
    b,
    (id) => {
      const actor = window.__game.state.actors.find((item) => item.id === id);
      return actor && actor.position[2] < 19;
    },
    a.guestId,
    { what: "B가 A의 걸음을 본다" },
  );
  await act(a, "포장마차로 걸어가기").click();
  await until(a, () => window.__game.state.walking, null, { what: "자동 걷기 시작" });
  await shot(a, "02-walking-desktop");

  const groundBefore = (await state(b)).pose;
  const target = await game(b, (pose) => window.__game.locate("ground", { x: pose.x, z: pose.z - 4 }), groundBefore);
  await b.mouse.click(target.x, target.y);
  await until(b, (z) => window.__game.state.pose.z < z - 1, groundBefore.z, {
    what: "화면을 눌러 걷기",
  });

  await until(c, () => !document.getElementById("stick").hidden, null, { what: "휴대폰 조이스틱" });
  const stick = await c.locator("#stick").boundingBox();
  assert.ok(stick, "휴대폰에는 조이스틱이 보여야 한다");
  const cz = (await state(c)).pose.z;
  const pointer = (type, dy) =>
    c.locator("#stick").dispatchEvent(type, {
      pointerId: 7,
      pointerType: "touch",
      isPrimary: true,
      clientX: stick.x + stick.width / 2,
      clientY: stick.y + stick.height / 2 + dy,
      bubbles: true,
    });
  await pointer("pointerdown", 0);
  await pointer("pointermove", -stick.height / 2);
  await until(c, (z) => window.__game.state.pose.z < z - 1, cz, { what: "조이스틱으로 걷기" });
  await pointer("pointerup", -stick.height / 2);
  pass("WASD, 화면 누르기, 터치 조이스틱으로 걷기");

  // 2b. 놀이, out in the alley. First a run: Shift with a walk key, seen from another browser.
  for (const page of [a, b, c]) await watchPlay(page);
  await a.evaluate(() => window.__game.game.loco.stop());
  await stand(a, 0.4, 24);
  await stand(b, -0.9, 17);
  /** How fast and in which clip a page shows a guest over `ms`, and how far behind them its own camera is. */
  const paceOf = (page, id, ms = 700) =>
    page.evaluate(
      async ([guest, span]) => {
        const actor = window.__game.game.actors.get(guest);
        const from = actor.rig.object.position.clone();
        const began = performance.now();
        await new Promise((resolve) => setTimeout(resolve, span));
        const camera = window.__game.engine.camera.position;
        const at = actor.rig.object.position;
        return {
          speed: at.distanceTo(from) / ((performance.now() - began) / 1000),
          base: actor.animator.state.base,
          camera: Math.hypot(camera.x - at.x, camera.z - at.z),
          fov: window.__game.engine.camera.fov,
        };
      },
      [id, ms],
    );
  const baseSeen = (page, id, base) =>
    until(page, ([guest, clip]) => window.__game.game.actors.get(guest).animator.state.base === clip, [id, base], {
      what: `${base} 클립 (${page.label})`,
    });
  await a.locator("#world").focus();
  await a.keyboard.down("KeyW");
  await baseSeen(b, a.guestId, "walk");
  const [walkOwn, walkSeen] = await Promise.all([paceOf(a, a.guestId), paceOf(b, a.guestId)]);
  await until(a, () => window.__game.state.play.splash, null, { what: "걸을 때 튀는 물" });
  assert.equal((await state(a)).play.splash.radius, FOOT_SPLASH.walk.radius, "걸을 때는 작은 물결");
  assert.ok(!(await state(b)).guests.find((guest) => guest.id === a.guestId).run, "걷는 손님에게는 달리기 표시가 없다");
  await a.keyboard.down("ShiftLeft");
  await baseSeen(a, a.guestId, "run");
  await baseSeen(b, a.guestId, "run");
  const [runOwn, runSeen] = await Promise.all([paceOf(a, a.guestId), paceOf(b, a.guestId)]);
  assert.equal(runSeen.base, "run", "다른 브라우저가 달리는 클립을 본다");
  assert.ok(
    runSeen.speed > walkSeen.speed * 1.5,
    `다른 브라우저에서 달리는 손님은 걷는 손님보다 1.5배 넘게 빠르다 (${walkSeen.speed.toFixed(2)} → ${runSeen.speed.toFixed(2)} m/s)`,
  );
  assert.ok(
    runOwn.fov > walkOwn.fov + 2,
    `달리는 동안 카메라의 화각이 넓어진다 (${walkOwn.fov.toFixed(1)}° → ${runOwn.fov.toFixed(1)}°)`,
  );
  // The camera follows from about 3.6 m; one that fell a stride behind a runner would be past 4.4 m.
  assert.ok(runOwn.camera < 4.4, `달리는 동안 카메라가 손님을 놓치지 않는다 (${runOwn.camera.toFixed(2)} m)`);
  assert.equal((await state(a)).play.splash.radius, FOOT_SPLASH.run.radius, "달릴 때는 큰 물결");
  assert.ok(FOOT_SPLASH.run.spray > 0 && (await state(a)).play.splash.spray === FOOT_SPLASH.run.spray, "달릴 때는 물보라도 튄다");
  assert.equal((await state(b)).guests.find((guest) => guest.id === a.guestId).run, true, "방이 달리는 손님을 알린다");
  await a.keyboard.up("KeyW");
  await until(b, (id) => window.__game.game.actors.get(id).animator.state.base !== "run", a.guestId, {
    what: "멈추면 달리는 클립도 멈춤",
  });
  // A route is always walked, Shift or not.
  await stand(a, 0.4, 14);
  await act(a, "포장마차로 걸어가기").click();
  await until(a, () => window.__game.state.walking && window.__game.state.pose.moving, null, { what: "자동 걷기" });
  const routed = await paceOf(a, a.guestId, 500);
  assert.deepEqual(
    [routed.base, (await state(a)).pose.running, (await state(a)).walking],
    ["walk", false, true],
    "Shift를 누르고 있어도 자동으로 걷는 길은 걸어서 간다",
  );
  await a.keyboard.up("ShiftLeft");
  await a.evaluate(() => window.__game.game.loco.stop());

  // The stick: part of the way is a walk, the rim is a run.
  await stand(c, 0, 13);
  await pointer("pointerdown", 0);
  await pointer("pointermove", -stick.height * 0.3);
  await until(c, () => window.__game.state.pose.moving, null, { what: "조이스틱을 조금 밀어 걷기" });
  assert.equal((await state(c)).pose.running, false, "조이스틱을 조금만 밀면 걷는다");
  await pointer("pointermove", -stick.height / 2);
  await until(c, () => window.__game.state.pose.running, null, { what: "조이스틱을 끝까지 밀어 달리기" });
  assert.ok(await c.locator("#stick.run").count(), "달리는 동안 조이스틱 테두리가 밝아진다");
  await baseSeen(a, c.guestId, "run");
  await pointer("pointerup", -stick.height / 2);
  await until(c, () => !window.__game.state.pose.running && !window.__game.state.pose.moving, null, {
    what: "조이스틱을 놓으면 멈춤",
  });
  pass(
    `달리기: Shift와 조이스틱 끝으로 달리고, 카메라 화각이 ${(runOwn.fov - walkOwn.fov).toFixed(1)}° 넓어지고, 다른 브라우저가 달리는 클립과 ${(runSeen.speed / walkSeen.speed).toFixed(2)}배 빠르기를 보며, 자동 걷기는 걷는다`,
  );

  // The three stand close: A and B side by side, C a step ahead of them, every camera behind its guest.
  await stand(a, 0.6, 9);
  await stand(b, -0.6, 9);
  await stand(c, 0, 7.9);
  await sleep(600);
  for (const page of [a, b, c]) await watchPlay(page);
  const emotes = Object.values(kinds).filter((kind) => kind.offer === "emote");
  assert.deepEqual(
    await a.locator("#emotes button").evaluateAll((buttons) => buttons.map((button) => button.innerText.trim())),
    emotes.map((kind) => kind.label),
    "인사 칸의 감정 표현 줄은 등록부에서 나온다",
  );
  for (const kind of emotes) {
    await emote(a, kind.label);
    for (const page of [a, b, c]) await heardPlay(page, "played", kind.kind, a.guestId);
    await sleep(Math.round(contract.clips.guest[kind.kind].duration * 1000) + 200);
  }
  for (const page of [a, b, c]) {
    const shown = (await seenPlay(page)).layers[a.guestId] ?? {};
    for (const kind of emotes) {
      assert.ok(
        ["idle", "shiver"].includes(shown[kind.kind]?.base),
        `${page.label}: 서 있는 손님의 ${kind.label}은 서 있는 클립 위에 덧입혀진다 (${JSON.stringify(shown[kind.kind])})`,
      );
      assert.ok(shown[kind.kind].lift > 0.12, `${page.label}: ${kind.label} 동안 손이 움직인다 (${shown[kind.kind].lift.toFixed(2)} m)`);
    }
  }
  const clapping = await stagedPlay(c, "clap", a.guestId, 5);
  assert.deepEqual(
    clapping.marks.map((mark) => [mark.name, mark.sound.key, mark.sound.own]),
    contract.clips.guest.clap.marks.claps.map(() => ["claps", "clap", false]),
    "박수 소리는 손뼉이 마주칠 때마다 박수 치는 손님의 손에서 난다",
  );
  clapping.marks.forEach((mark, n) => {
    const late = mark.at - clapping.t - contract.clips.guest.clap.marks.claps[n] * 1000;
    assert.ok(late > -60 && late < 320, `${n + 1}번째 손뼉은 계약의 시각에 난다 (${Math.round(late)}ms 차이)`);
  });
  assert.ok(clapping.marks.some((mark) => mark.sound.heard), "박수 소리가 실제로 재생된다");
  assert.ok((await stagedPlay(a, "clap", a.guestId, 5)).marks.every((mark) => mark.sound.own), "내 박수는 내 귀에 바로 들린다");
  pass(`서서 하는 감정 표현(${emotes.map((kind) => kind.label).join(", ")})을 세 브라우저가 모두 봄 (높은 화질과 낮은 화질의 모델)`);

  // Picking a guest: a click on the body opens the ring, a click elsewhere closes it and still walks.
  await pressOn(b, "body", a.guestId);
  await until(b, () => !document.getElementById("ring").hidden, null, { what: "고리" });
  let ring = await ringOf(b);
  assert.deepEqual(
    [ring.id, ring.name, ring.buttons.map((button) => [button.label, button.off])],
    [a.guestId, "동규 님", [["하이파이브", false]]],
    "몸을 누른 손님의 고리에 그 손님에게 할 수 있는 일이 뜬다",
  );
  assert.equal((await state(b)).lastTap.did, "pick");
  assert.equal((await state(b)).walking, false, "손님을 고르는 누름은 걷지 않는다");
  const aside = await game(b, (pose) => window.__game.locate("ground", { x: pose.x - 1.6, z: pose.z - 1 }), (await state(b)).pose);
  await b.mouse.click(aside.x, aside.y);
  await until(b, () => document.getElementById("ring").hidden, null, { what: "다른 곳을 누르면 고리가 닫힘" });
  assert.deepEqual(
    [(await state(b)).lastTap.did, (await state(b)).walking],
    ["walk", true],
    "고리를 닫는 누름도 걷는 누름이다",
  );
  await stand(b, -0.6, 9);
  const beside = await game(b, (id) => {
    const actor = window.__game.game.actors.get(id).rig.object.position;
    return window.__game.locate("ground", { x: actor.x + 0.75, z: actor.z });
  }, a.guestId);
  await b.mouse.click(beside.x, beside.y);
  await sleep(300);
  assert.deepEqual(
    [(await state(b)).lastTap.did, await ringOf(b)],
    ["walk", null],
    "손님 발 옆의 바닥을 누르면 고리가 아니라 걷기다",
  );
  await stand(b, -0.6, 9);
  await pressOn(b, "body", a.guestId);
  await until(b, () => !document.getElementById("ring").hidden, null, { what: "고리 다시 열기" });
  await b.keyboard.press("Escape");
  await until(b, () => document.getElementById("ring").hidden, null, { what: "Esc는 고리를 닫는다" });

  // 하이파이브 accepted: asked from the ring, answered in the bar, played by both, seen by the third.
  const askMs = await a.evaluate(() => window.__game.game.client.rules.askMs);
  await pressOn(b, "body", a.guestId);
  await b.locator("#ring-actions").getByRole("button", { name: "하이파이브" }).click();
  await toastSays(b, "동규 님께 하이파이브를 청했어요.");
  await until(b, () => document.getElementById("ring").hidden, null, { what: "청하면 고리는 닫힌다" });
  await until(a, () => !document.getElementById("ask").hidden, null, { what: "청을 받은 손님의 알림" });
  const asked = await askOf(a);
  assert.equal(asked.line, "하루 님이 하이파이브를 청해요");
  assert.match(asked.count, new RegExp(`^[${Math.round(askMs / 1000) - 1}${Math.round(askMs / 1000)}]초$`), "남은 시간을 센다");
  assert.equal(asked.barText, "none", "알림은 행동 막대의 글 자리에 뜬다");
  assert.equal(await askOf(c), null, "청은 두 손님만 안다");
  await pressOn(a, "body", c.guestId);
  await sleep(200);
  assert.equal(await ringOf(a), null, "답할 청이 있는 동안에는 고리가 뜨지 않는다");
  await a.locator("#world").focus();
  await a.keyboard.press("KeyY");
  for (const page of [a, b, c]) await heardPlay(page, "played", "highfive", b.guestId);
  await toastSays(a, "하루 님과 하이파이브를 했어요.");
  await toastSays(b, "동규 님과 하이파이브를 했어요.");
  await askGone(a, "답하면 알림이 사라진다");
  for (const page of [a, b, c]) {
    const slap = await stagedPlay(page, "highfive", b.guestId, 1);
    const [mark] = slap.marks;
    const late = mark.at - slap.t - contract.clips.guest.highfive.marks.contact * 1000;
    assert.deepEqual([slap.to, mark.name, mark.sound.key], [a.guestId, "contact", "highFive"]);
    assert.ok(late > -60 && late < 320, `${page.label}: 손뼉 소리는 계약의 맞닿는 시각에 난다 (${Math.round(late)}ms 차이)`);
    assert.equal(mark.sound.own, page !== c, `${page.label}: 구경하는 손님에게는 두 손이 만난 곳에서, 두 손님에게는 바로 들린다`);
    assert.ok(mark.sound.spread < 0.25, `${page.label}: 소리가 날 때 두 손은 맞닿아 있다 (가운데에서 ${mark.sound.spread.toFixed(2)} m)`);
    // B's sound files never arrive (stallAudio), so only the other two can hear it.
    if (page !== b) assert.ok(mark.sound.heard, `${page.label}: 손뼉 소리가 실제로 재생된다`);
  }
  await sleep(1500);
  for (const page of [a, b, c]) {
    const shown = await seenPlay(page);
    assert.ok(shown.faced < 0.3, `${page.label}: 두 손님이 서로를 향해 돈다 (${shown.faced.toFixed(2)} rad)`);
    assert.ok(shown.gap < 0.3, `${page.label}: 두 손이 만난다 (${shown.gap.toFixed(2)} m)`);
    for (const id of [a.guestId, b.guestId])
      assert.ok(shown.layers[id]?.highfive, `${page.label}: 두 손님 모두 하이파이브 동작을 한다`);
  }
  pass("손님 고르기와 하이파이브 받기: 고리에서 청하고, 행동 막대에서 받고, 둘이 마주 보고 손이 맞닿는 순간에 소리가 남");

  // Declined, from the phone: a tap on a name tag opens the ring above the action bar.
  await pressOn(c, "tag", b.guestId);
  await until(c, () => !document.getElementById("ring").hidden, null, { what: "휴대폰 고리" });
  ring = await ringOf(c);
  assert.equal(ring.name, "하루 님");
  for (const button of ring.buttons) {
    assert.ok(button.width >= 44 && button.height >= 44, `휴대폰 고리의 단추는 엄지 크기다 (${button.width}×${button.height})`);
    assert.ok(button.bottom <= ring.bar.top, "고리는 행동 막대 위에 놓인다");
    assert.ok(button.left >= ring.stick.right && button.right <= ring.width, "고리는 조이스틱을 가리지 않고 화면 안에 있다");
  }
  await c.locator("#ring-actions").getByRole("button", { name: "하이파이브" }).tap();
  await until(b, () => !document.getElementById("ask").hidden, null, { what: "B가 청을 받음" });
  assert.equal((await askOf(b)).line, "민지 님이 하이파이브를 청해요");
  await b.locator("#ask-no").click();
  await toastSays(c, "하루 님이 다음에 하재요.");
  await askGone(b, "거절하면 알림이 사라진다");
  assert.ok(
    !(await c.evaluate((id) => window.__game.events.some((e) => e.kind === "played" && e.play === "highfive" && e.id === id), c.guestId)),
    "거절한 하이파이브는 일어나지 않는다",
  );

  // Left to run out. Meanwhile the asker is told why they cannot ask anyone else.
  await pressOn(a, "body", c.guestId);
  await a.locator("#ring-actions").getByRole("button", { name: "하이파이브" }).click();
  await until(c, () => !document.getElementById("ask").hidden, null, { what: "C가 청을 받음" });
  assert.equal((await askOf(c)).line, "동규 님이 하이파이브를 청해요");
  await pressOn(a, "body", b.guestId);
  // A's own copy of the request can land a frame after C's prompt is up, and the button dims with it.
  await until(
    a,
    () => !document.getElementById("ring").hidden && document.querySelector("#ring-actions button")?.getAttribute("aria-disabled") === "true",
    null,
    { what: "답을 기다리는 동안 다른 청은 흐리게 보인다" },
  );
  assert.equal((await ringOf(a)).buttons[0].off, true, "답을 기다리는 동안 다른 청은 흐리게 보인다");
  // Playwright will not press what is marked unavailable; a guest can, and is told why.
  await a.locator("#ring-actions").getByRole("button", { name: "하이파이브" }).click({ force: true });
  // Within its cooldown the room would say "too soon", after it "you are still asking": either is the reason.
  await toastSays(a, /^(조금 쉬었다 해 주세요\.|먼저 청한 것의 답을 기다리는 중이에요\.)$/);
  await a.keyboard.press("Escape");
  await until(a, () => document.getElementById("ring").hidden, null, { what: "고리 닫기" });
  await toastSays(a, "민지 님의 답이 없었어요.");
  await askGone(c, "시간이 지난 청은 알림에서 사라진다");
  assert.ok(
    await a.evaluate((id) => window.__game.events.some((e) => e.kind === "declined" && e.why === "expired" && e.to === id), c.guestId),
  );
  assert.equal(plays.highfive.consent, true);
  pass("하이파이브 거절과 시간 초과: 휴대폰은 이름표를 눌러 엄지 크기의 고리로 청하고, 청한 손님은 까닭을 들음");

  // The props of later rounds are not downloaded until something asks for one, and then once.
  const propsFetched = (page) =>
    page.evaluate(() => performance.getEntriesByType("resource").filter((entry) => entry.name.endsWith("/models/props.glb")).length);
  assert.deepEqual([await propsFetched(a), (await state(a)).play.props], [0, false], "소품은 쓰기 전에는 받지 않는다");
  const taken = await a.evaluate(async () => {
    const { props } = window.__game.game;
    const [star, ball, cat] = await Promise.all([props.take("fx_star"), props.take("snowball"), props.take("cat", { clips: true })]);
    const dressed = [];
    ball.traverse((node) => node.isMesh && dressed.push([node.material.name, Boolean(node.material.surface)]));
    return { star: star.name, dressed, catClips: cat.animations.map((clip) => clip.name).sort(), same: star !== (await props.take("fx_star")) };
  });
  assert.deepEqual(
    [taken.star, taken.dressed, taken.same, await propsFetched(a)],
    ["fx_star", [["M_snow", true]], true, 1],
    "소품은 한 번만 내려받아 이름으로 꺼내 쓰고, 눈 재질도 게임의 재질로 입혀진다",
  );
  assert.deepEqual(taken.catClips, Object.keys(contract.nodes.props.clips).sort());
  pass("소품 파일은 처음 쓸 때 한 번만 내려받음");

  await act(a, "포장마차로 걸어가기").click();
  await until(a, () => window.__game.state.walking, null, { what: "다시 자동 걷기" });

  await until(a, () => !window.__game.state.walking && window.__game.state.pose.z < 3, null, {
    timeout: 60000,
    what: "포장마차 도착",
  });
  await until(a, (id) => window.__game.events.some((e) => e.kind === "greeted" && e.id === id), a.guestId, {
    what: "주인의 인사",
  });
  await act(a, "앉기").waitFor();
  await shot(a, "03-at-the-cart-desktop");
  await a.keyboard.press("KeyE");
  await until(a, () => window.__game.state.me.stool !== null, null, { what: "A 앉기" });
  const stoolA = (await state(a)).me.stool;
  await until(a, () => window.__game.state.camera === "seat", null, { what: "앉은 시점" });

  const stoolB = stoolA === 4 ? 1 : 4;
  await teleport(b, 1.2, 3.4);
  const stoolPoint = await game(b, (stool) => window.__game.locate("stool", stool), stoolB);
  await b.mouse.click(stoolPoint.x, stoolPoint.y);
  await until(b, (stool) => window.__game.state.me.stool === stool, stoolB, {
    what: "의자를 눌러 앉기",
  });

  await teleport(c, -0.4, 6);
  await act(c, "포장마차로 걸어가기").tap();
  await act(c, "앉기").waitFor({ timeout: 30000 });
  await act(c, "앉기").tap();
  await until(c, () => window.__game.state.me.stool !== null, null, { what: "C 앉기" });
  const stoolC = (await state(c)).me.stool;
  assert.equal(new Set([stoolA, stoolB, stoolC]).size, 3, "세 손님은 서로 다른 자리에 앉아야 한다");
  const seats = { [a.guestId]: stoolA, [b.guestId]: stoolB, [c.guestId]: stoolC };
  await everyoneSees(
    "자리 배치",
    (wanted) =>
      Object.entries(wanted).every(
        ([id, stool]) =>
          window.__game.state.stools[stool] === id &&
          window.__game.state.guests.find((guest) => guest.id === id)?.stool === stool,
      ),
    seats,
  );
  await everyoneSees(
    "앉은 자세",
    (ids) =>
      ids.every((id) => {
        const actor = window.__game.state.actors.find((item) => item.id === id);
        return actor && actor.base === "sit_idle" && actor.seat === 1;
      }),
    Object.keys(seats),
  );
  await settle(a);
  await settle(c);
  await shot(a, "04-seated-menu-desktop");
  await shot(c, "04-seated-menu-phone");
  pass(`서로 다른 자리에 앉음 (${stoolA + 1}번, ${stoolB + 1}번, ${stoolC + 1}번)`);

  // 놀이, seated: the phone's guest plays each emote at the counter over the seated clip.
  for (const page of [a, b, c]) await watchPlay(page);
  for (const kind of emotes) {
    await emote(c, kind.label);
    for (const page of [a, b, c]) await heardPlay(page, "played", kind.kind, c.guestId);
    await sleep(Math.round(contract.clips.guest[kind.kind].duration * 1000) + 200);
  }
  for (const page of [a, b, c]) {
    const shown = (await seenPlay(page)).layers[c.guestId] ?? {};
    for (const kind of emotes) {
      assert.equal(shown[kind.kind]?.base, "sit_idle", `${page.label}: 앉은 손님의 ${kind.label}은 앉은 클립 위에 덧입혀진다`);
      assert.ok(shown[kind.kind].lift > 0.12, `${page.label}: 앉아서 하는 ${kind.label} 동안 손이 움직인다 (${shown[kind.kind].lift.toFixed(2)} m)`);
    }
    assert.equal((await state(page)).guests.find((guest) => guest.id === c.guestId).stool, stoolC, "감정 표현을 해도 자리는 그대로다");
  }
  // 하이파이브 on stools: the phone's guest and the neighbour turn on their stools and the hands meet between them.
  const pal = [a, b].find((page) => Math.abs(seats[page.guestId] - stoolC) === 1);
  assert.ok(pal, `휴대폰 손님(${stoolC + 1}번) 옆자리에 다른 손님이 앉아 있어야 한다`);
  const fives = (page) =>
    page.evaluate(
      ([from, to]) => window.__game.events.filter((e) => e.kind === "played" && e.play === "highfive" && e.id === from && e.to === to).length,
      [pal.guestId, c.guestId],
    );
  for (const page of [a, b, c]) await watchPlay(page);
  assert.equal(await game(pal, (id) => window.__game.game.play("highfive", id), c.guestId), true, "옆자리 손님에게 청한다");
  await until(c, () => !document.getElementById("ask").hidden, null, { what: "앉아서 받은 청" });
  await c.locator("#ask-yes").tap();
  for (const page of [a, b, c]) {
    await until(page, ([from, to]) => window.__game.events.some((e) => e.kind === "played" && e.play === "highfive" && e.id === from && e.to === to), [pal.guestId, c.guestId], {
      what: `앉아서 하는 하이파이브 (${page.label})`,
    });
    const [mark] = (await stagedPlay(page, "highfive", pal.guestId, 1)).marks;
    assert.ok(mark.sound.spread < 0.25, `${page.label}: 앉아서도 소리가 날 때 두 손은 맞닿아 있다 (가운데에서 ${mark.sound.spread.toFixed(2)} m)`);
    if (page !== b) assert.ok(mark.sound.heard, `${page.label}: 앉아서 하는 하이파이브도 소리가 난다`);
  }
  await sleep(1500);
  for (const page of [a, b, c]) {
    const shown = await seenPlay(page);
    assert.ok(shown.gap < 0.3, `${page.label}: 의자에서 몸을 돌려 두 손이 만난다 (${shown.gap.toFixed(2)} m)`);
    for (const id of [pal.guestId, c.guestId])
      assert.equal(shown.layers[id]?.highfive?.base, "sit_idle", `${page.label}: 두 손님 모두 앉은 채로 하이파이브를 한다`);
  }
  pass("나란히 앉은 두 손님의 하이파이브: 의자에서 몸을 돌려 손이 맞닿고 소리가 남");

  // 장난 받지 않기: the switch in the greeting panel, kept in the browser and told to the room.
  await b.getByRole("button", { name: "인사", exact: true }).click();
  assert.equal(await b.getByRole("switch", { name: "장난 받지 않기" }).isChecked(), false);
  await b.locator("label.switch").click();
  await toastSays(b, "이제 장난을 받지 않아요.");
  assert.equal(await b.evaluate(() => localStorage.getItem("ramen-calm")), "yes");
  await everyoneSees("장난 받지 않기 표시", (id) => window.__game.state.guests.find((guest) => guest.id === id)?.calm === true, b.guestId);
  assert.ok(!(await state(a)).guests.find((guest) => guest.id === a.guestId).calm, "켜지 않은 손님에게는 표시가 없다");
  await b.keyboard.press("Escape");
  pass(`앉아서 하는 감정 표현(${emotes.map((kind) => kind.label).join(", ")})을 세 브라우저가 모두 보고, 장난 받지 않기가 방에 전해짐`);

  // 3. The 3D menu and three different orders.
  const plaque = await game(a, () => window.__game.locate("menu", "tantan"));
  assert.ok(plaque.visible, "메뉴판이 화면 안에 있어야 한다");
  await a.mouse.move(plaque.x, plaque.y);
  await until(a, () => window.__game.state.menu.hover === "tantan", null, { what: "메뉴판 강조" });
  await a.mouse.click(plaque.x, plaque.y);
  await until(a, () => window.__game.state.me.visit.dish === "tantan", null, { what: "메뉴판 고르기" });
  await until(
    a,
    (stool) => window.__game.state.bowls[stool]?.dish === "tantan" && window.__game.state.menu.selected === "tantan",
    stoolA,
    { what: "견본 그릇" },
  );
  await a.getByText(dishById.tantan.name, { exact: false }).first().waitFor();
  await sleep(600);
  await shot(a, "05-sample-bowl-desktop");
  assert.equal((await state(b)).bowls[stoolA], null, "견본 그릇은 고르는 손님에게만 보인다");
  await a.keyboard.press("Enter");

  await b.locator("#world").focus();
  await b.keyboard.press("ArrowLeft");
  await until(b, () => window.__game.state.me.visit.dish === "kimchi", null, { what: "방향키로 고르기" });
  await act(b, "주문하기").click();

  await act(c, "다음 라멘").tap();
  await until(c, () => window.__game.state.me.visit.dish === "miso", null, { what: "버튼으로 고르기" });
  await sleep(500);
  await shot(c, "05-sample-bowl-phone");
  await act(c, "주문하기").tap();

  const dishes = { [a.guestId]: "tantan", [b.guestId]: "kimchi", [c.guestId]: "miso" };
  await everyoneSees(
    "서로 다른 주문",
    (wanted) =>
      Object.entries(wanted).every(([id, dish]) => {
        const guest = window.__game.state.guests.find((item) => item.id === id);
        return guest?.visit.dish === dish && guest.visit.phase !== "menu";
      }),
    dishes,
  );
  pass("메뉴판, 방향키, 버튼으로 서로 다른 라멘 주문");

  // 4. The owner cooks in the order the orders came in.
  const stages = new Set();
  const served = () =>
    a.evaluate(() => window.__game.state.guests.every((guest) => guest.visit.phase === "served"));
  let cookingShot = false;
  let carryShot = false;
  const cookStarted = Date.now();
  while (!(await served())) {
    const view = (await state(a)).ownerView;
    if (view.stage) stages.add(view.stage);
    if (view.stage === "cook" && !cookingShot && view.arrived) {
      cookingShot = true;
      await sleep(900);
      await shot(a, "06-owner-cooking-desktop");
    }
    if (view.stage === "carry" && !carryShot) {
      carryShot = true;
      await shot(a, "07-owner-carrying-desktop");
    }
    assert.ok(Date.now() - cookStarted < 90000, "주문 세 개가 90초 안에 나와야 한다");
    await sleep(60);
  }
  for (const stage of ["cook", "plate", "carry", "serve", "set"])
    assert.ok(stages.has(stage), `주인이 "${stage}" 단계를 거쳐야 한다`);
  for (const page of [a, b, c]) {
    const kinds = (kind) =>
      page.evaluate((k) => window.__game.events.filter((e) => e.kind === k).map((e) => e.id), kind);
    const ordered = await kinds("ordered");
    assert.equal(ordered.length, 3);
    assert.deepEqual(await kinds("cooking"), ordered, `${page.label}: 주문한 순서대로 조리`);
    assert.deepEqual(await kinds("served"), ordered, `${page.label}: 주문한 순서대로 서빙`);
  }
  await everyoneSees(
    "모두의 그릇",
    ({ seats, dishes, full }) =>
      Object.entries(seats).every(([id, stool]) => {
        const bowl = window.__game.state.bowls[stool];
        return bowl && bowl.dish === dishes[id] && bowl.remaining === full;
      }),
    { seats, dishes, full: fullBowl },
  );
  for (const page of [a, b, c])
    await until(page, () => window.__game.state.camera === "bowl", null, { what: "그릇 클로즈업" });
  await settle(a);
  await settle(c);
  await shot(a, "08-served-desktop");
  await shot(c, "08-served-phone");
  pass("주인이 주문 순서대로 조리하고, 나르고, 내려놓음");

  // 5. Greetings. A seated neighbour within two stools turns their head to the guest who speaks.
  assert.ok(await a.locator("#chips").isHidden(), "인사말은 인사 버튼을 누르기 전에는 접혀 있어야 한다");
  const looker = [c, b].find((page) => Math.abs(seats[page.guestId] - stoolA) <= 2);
  assert.ok(looker, "A에게서 두 자리 안에 앉은 손님이 있어야 한다");
  await until(
    a,
    (id) => {
      const actor = window.__game.game.actors.get(id);
      const { eating, busy, sinceGlance } = actor.gaze;
      return !eating && !busy && sinceGlance >= 4 && Math.abs(actor.headTurn.yaw) < 0.05;
    },
    looker.guestId,
    { what: "옆자리 손님이 가만히 앉아 있음" },
  );
  await a.getByRole("button", { name: "인사", exact: true }).click();
  await a.locator("#chips").getByRole("button", { name: "맛있게 드세요!" }).click();
  assert.ok(await a.locator("#chips").isHidden(), "인사를 건넨 뒤에는 다시 접혀야 한다");
  // The bubble lives 3.4 s, so it is looked for as soon as the line is heard, before the slower head turn.
  await heardSaid(b, a.guestId, "맛있게 드세요!");
  assert.ok((await state(b)).bubbles >= 1, "인사는 3D 말풍선으로도 보인다");
  await until(a, (id) => Math.abs(window.__game.game.actors.get(id).headTurn.yaw) > 0.3, looker.guestId, {
    timeout: 8000,
    what: "옆자리 손님이 인사하는 손님 쪽으로 고개를 돌림",
  });
  await until(a, (id) => Math.abs(window.__game.game.actors.get(id).headTurn.yaw) < 0.05, looker.guestId, {
    timeout: 12000,
    what: "돌린 고개가 제자리로 돌아옴",
  });
  for (const page of [b, c]) {
    await heardSaid(page, a.guestId, "맛있게 드세요!");
    await logLine(page, "동규", "맛있게 드세요!").waitFor();
  }
  await c.getByRole("button", { name: "인사", exact: true }).tap();
  await c.locator("#chips").getByRole("button", { name: "안녕하세요!" }).tap();
  await logLine(a, "민지", "안녕하세요!").waitFor();
  pass("인사가 다른 손님에게 도착하고, 옆자리 손님이 고개를 돌렸다가 되돌림");

  // A typed line at the counter: Space is a letter, not a bite. The phone sends with its button.
  await a.locator("#world").focus();
  await a.keyboard.press("Enter");
  await a.keyboard.type("국물이 진하네요 씨발 ");
  await a.keyboard.press("Enter");
  for (const page of [b, c]) await logLine(page, "동규", "국물이 진하네요 **").waitFor();
  assert.equal(await remainingOf(a, a.guestId), fullBowl, "말에 든 빈칸은 한입 먹기가 아니다");

  await c.getByRole("button", { name: "인사", exact: true }).tap();
  const field = c.locator("#line-text");
  await field.tap();
  assert.equal(await field.evaluate((el) => getComputedStyle(el).fontSize), "16px", "휴대폰이 화면을 확대하지 않는 글자 크기");
  await c.keyboard.type("저는 미소 버터 라멘이에요");
  const fieldBox = await field.boundingBox();
  assert.ok(
    fieldBox.y >= 0 && fieldBox.y + fieldBox.height < 844 / 2,
    "말 적는 칸은 화면 위쪽 절반에 있어 자판에 가리지 않는다",
  );
  await shot(c, "08-typing-phone");
  await c.getByRole("button", { name: "보내기" }).tap();
  for (const page of [a, b]) await logLine(page, "민지", "저는 미소 버터 라멘이에요").waitFor();
  await logLine(c, "나", "저는 미소 버터 라멘이에요").waitFor();
  assert.ok(await c.locator("#say").isHidden(), "휴대폰에서도 보낸 뒤에는 칸이 접힌다");
  await until(c, () => window.__game.state.camera === "bowl" && !window.__game.state.blending, null, {
    what: "C의 그릇 클로즈업",
  });
  assert.ok(
    await c.evaluate(() => {
      const log = document.querySelector("#log").getBoundingClientRect();
      const bowl = window.__game.locate("bowl", window.__game.state.me.stool);
      return log.bottom < bowl.y - 60;
    }),
    "대화 기록은 클로즈업의 그릇을 가리지 않는다",
  );
  await shot(a, "08-typed-line-desktop");
  await shot(c, "08-typed-line-phone");

  // Hiding a guest is this viewer's own: B stops seeing C's words, A still sees them.
  await logLine(b, "민지", "저는 미소 버터 라멘이에요").getByRole("button").first().click();
  await b.getByRole("button", { name: "이 손님 말 숨기기" }).click();
  await b.locator("#toast.show").filter({ hasText: "민지 님의 말을 숨겼어요." }).waitFor();
  assert.equal(await b.locator("#log li").filter({ hasText: "민지" }).count(), 0, "숨긴 손님의 말은 기록에서도 사라진다");
  await c.getByRole("button", { name: "인사", exact: true }).tap();
  await c.locator("#chips").getByRole("button", { name: "따뜻하네요." }).tap();
  await logLine(a, "민지", "따뜻하네요.").waitFor();
  await until(
    b,
    (id) => window.__game.events.filter((e) => e.kind === "said" && e.id === id).at(-1)?.text === null,
    c.guestId,
    { what: "숨긴 손님의 말은 글 없이 도착" },
  );
  await sleep(300);
  assert.equal(await b.locator("#log li").filter({ hasText: "민지" }).count(), 0, "숨긴 뒤의 말도 보이지 않는다");

  // Sixty letters can be sixty of the widest ones. The log shows three rows of them and keeps off the bowl and the buttons.
  const wide = "\ufdfd".repeat(60);
  await a.locator("#world").focus();
  await a.keyboard.press("Enter");
  await a.keyboard.insertText(wide);
  await a.keyboard.press("Enter");
  for (const page of [b, c]) {
    await heardSaid(page, a.guestId, wide);
    const entry = await logLine(page, "동규", wide).boundingBox();
    assert.ok(entry && entry.height < 90, `${page.label}: 넓은 글자 60자도 기록에서는 세 줄까지만 보인다 (${entry?.height}px)`);
  }
  const covered = await c.evaluate(() => {
    const log = document.querySelector("#log").getBoundingClientRect();
    const bowl = window.__game.locate("bowl", window.__game.state.me.stool);
    const button = document.querySelector("#bar-actions button").getBoundingClientRect();
    const under = document.elementFromPoint(button.left + button.width / 2, button.top + button.height / 2);
    return { log: log.bottom, limit: innerHeight * 0.4 + log.top, bowl: bowl.y, button: Boolean(under?.closest("#log")) };
  });
  assert.ok(covered.log < covered.bowl - 60, `넓은 글자로 채운 말도 클로즈업의 그릇을 가리지 않는다 ${JSON.stringify(covered)}`);
  assert.ok(covered.log <= covered.limit + 1 && !covered.button, `대화 기록은 화면 위쪽에 머물고 버튼을 덮지 않는다 ${JSON.stringify(covered)}`);
  await shot(c, "08-wide-line-phone");
  pass("자리에서 적은 말이 가려져 전해지고, 휴대폰은 보내기 버튼으로 말하고, 숨긴 손님의 말은 그 손님에게만 보이지 않고, 넓은 글자로 채운 말은 세 줄로 줄어듦");

  // 6. Eating. B's sound files never arrive.
  await a.locator("#world").focus();
  await a.keyboard.press("Space");
  await until(a, () => window.__game.state.me.visit.remaining === 4, null, { what: "A 한입" });
  await until(
    b,
    (id) => window.__game.state.actors.find((actor) => actor.id === id)?.shot === "eat",
    a.guestId,
    { what: "B가 A의 먹는 동작을 본다" },
  );
  await sleep(700);
  await shot(a, "09-bite-desktop");
  await until(b, ({ stool }) => window.__game.state.bowls[stool]?.remaining === 4, { stool: stoolA }, {
    what: "B가 A의 그릇이 줄어드는 것을 본다",
  });
  assert.equal(await remainingOf(c, a.guestId), 4);

  await until(
    c,
    (stool) => {
      const bowl = window.__game.locate("bowl", stool);
      return bowl.onScreen && bowl.y < innerHeight * 0.7;
    },
    stoolC,
    { what: "C 화면에 내 그릇이 버튼 위로 보임" },
  );
  const ownBowl = await game(c, (stool) => window.__game.locate("bowl", stool), stoolC);
  assert.ok(ownBowl.onScreen, "휴대폰 클로즈업에 내 그릇이 보여야 한다");
  // A request waits in the bar while C takes the bite. A yes in the middle of the mouthful is held back: the
  // room knows nothing of bites, and the neighbour would slap the air beside a guest who is eating.
  const fivesBefore = await fives(pal);
  await until(pal, (id) => !window.__game.state.actors.find((actor) => actor.id === id)?.eating, pal.guestId, {
    what: "청할 손님이 한입을 마침",
  });
  assert.equal(await game(pal, (id) => window.__game.game.play("highfive", id), c.guestId), true, "그릇을 받은 옆자리 손님에게 청한다");
  await until(c, () => !document.getElementById("ask").hidden, null, { what: "그릇 앞에서 받은 청" });
  assert.equal(await game(pal, () => window.__game.act("eat")), false, "답을 기다리는 동안에는 청한 손님도 한입을 시작하지 않는다");
  await toastSays(pal, "청한 것의 답을 기다리는 동안에는 먹을 수 없어요.");
  await c.touchscreen.tap(ownBowl.x, ownBowl.y);
  await until(c, () => window.__game.state.me.visit.remaining === 4, null, { what: "C 그릇을 눌러 한입" });
  await c.locator("#ask-yes").tap();
  await toastSays(c, "한입 먹는 중이에요.");
  assert.ok(await askOf(c), "먹는 동안 누른 받기는 보내지 않고, 알림은 그대로 남는다");
  await c.locator("#ask-no").tap();
  await toastSays(pal, "민지 님이 다음에 하재요.");
  assert.equal(await fives(pal), fivesBefore, "한입 먹는 동안에는 하이파이브가 일어나지 않는다");
  pass("한입 먹는 중에 누른 받기는 가지 않아, 옆자리 손님이 혼자 손을 내밀지 않음");
  await sleep(900);
  await shot(c, "09-bite-phone");

  // 시선: A turns to a neighbour with the neighbour view. The other browsers see A's head go
  // that way, with the face toward that neighbour's stool, and come back when the view does.
  const others = [stoolB, stoolC];
  const sidesOfA = [
    ["left", Math.max(...others.filter((stool) => stool < stoolA))],
    ["right", Math.min(...others.filter((stool) => stool > stoolA))],
  ].filter(([, stool]) => Number.isFinite(stool));
  // A's head as a page draws it: true once it has turned past 40 degrees to `sign` and the
  // face points at least 30 degrees toward stool `toward`. The seated clip sways the face by
  // itself, so the face gets there a little after the turn does and is waited for with it.
  const facesNeighbour = ([id, own, toward, sign]) => {
    const { actors, world } = window.__game.game;
    const actor = actors.get(id);
    const head = actor.rig.bones.Head.getWorldPosition(world.seats[0].position.clone());
    const face = actor.rig.sockets.socket_mouth.getWorldPosition(head.clone()).sub(head);
    const side = Math.sign(world.seats[toward].position.x - world.seats[own].position.x);
    // Along the counter, 1 when the face points straight at the neighbour.
    const along = (side * face.x) / Math.hypot(face.x, face.z);
    return actor.headTurn.yaw * sign > 0.7 && along > 0.5;
  };
  for (const page of [b, c])
    await until(
      page,
      (id) => {
        const actor = window.__game.game.actors.get(id);
        return !actor.eating && !actor.gaze.busy && Math.abs(actor.headTurn.yaw) < 0.05;
      },
      a.guestId,
      { what: "A가 정면을 보고 앉아 있음" },
    );
  await a.locator("#world").focus();
  for (const [side, stool] of sidesOfA) {
    await a.keyboard.press("KeyQ");
    await until(a, (wanted) => window.__game.state.camera === "glance" && window.__game.state.glance === wanted, side, {
      what: `A의 ${side} 옆자리 보기`,
    });
    // The head turn is positive toward the guest's own left.
    const sign = side === "left" ? 1 : -1;
    for (const page of [b, c]) {
      await until(page, facesNeighbour, [a.guestId, stoolA, stool, sign], {
        timeout: 8000,
        what: `A가 ${side} 옆자리를 보면 A의 고개가 그쪽으로 40도 넘게 돌아가고 얼굴이 그 손님 쪽을 향함`,
      });
      assert.equal(
        await page.evaluate((id) => String(window.__game.state.guests.find((guest) => guest.id === id).gaze), a.guestId),
        `${12 * sign},0`,
        "바로 옆자리를 보는 시선은 목이 닿는 60도다",
      );
    }
  }
  await a.keyboard.press("KeyQ");
  await until(a, () => window.__game.state.glance === null && window.__game.state.camera !== "glance", null, {
    what: "A의 내 자리 보기",
  });
  for (const page of [b, c]) {
    await until(page, (id) => Math.abs(window.__game.game.actors.get(id).headTurn.yaw) < 0.05, a.guestId, {
      timeout: 8000,
      what: "A가 내 자리로 돌아오면 A의 고개도 정면으로 돌아옴",
    });
    assert.equal(
      await page.evaluate((id) => window.__game.state.guests.find((guest) => guest.id === id).gaze, a.guestId),
      undefined,
      "정면을 보는 손님의 시선은 스냅숏에 실리지 않는다",
    );
  }
  pass(`옆자리 보기를 누른 손님의 고개가 다른 두 브라우저에서 그쪽(${sidesOfA.map(([side]) => side).join(", ")})으로 돌아갔다가 돌아옴`);

  const towardB = stoolB < stoolA ? "left" : "right";
  for (let press = 0; press < 3 && (await state(a)).glance !== towardB; press++) {
    await a.keyboard.press("KeyQ");
    await sleep(250);
  }
  await until(a, (side) => window.__game.state.camera === "glance" && window.__game.state.glance === side, towardB, {
    what: "B 쪽 옆자리 보기",
  });

  assert.deepEqual((await state(b)).audio.loaded, [], "B의 음원 다운로드는 멈춰 있어야 한다");
  assert.equal(await game(b, () => window.__game.game.radio.song), null, "B의 라디오는 곡을 받지 못해 조용해야 한다");
  const seen = [await remainingOf(a, b.guestId)];
  for (let bite = 1; bite <= fullBowl; bite++) {
    const button = act(b, bite === fullBowl ? "국물까지 마시기" : "한입 먹기");
    await button.waitFor({ timeout: 15000 });
    await button.click();
    await until(b, (left) => window.__game.state.me.visit.remaining === left, fullBowl - bite, {
      what: `B ${bite}번째 입`,
    });
    await until(a, ({ id, left }) => window.__game.state.guests.find((g) => g.id === id).visit.remaining === left, {
      id: b.guestId,
      left: fullBowl - bite,
    });
    seen.push(await remainingOf(a, b.guestId));
    if (bite === 2) {
      await settle(a);
      await sleep(900);
      const seenFromA = await game(
        a,
        ([id, stool]) => {
          const actor = window.__game.state.actors.find((item) => item.id === id);
          return {
            head: window.__game.locate("head", id),
            bowl: window.__game.locate("bowl", stool),
            seat: actor.seat,
            clip: actor.shot ?? actor.base,
            dish: window.__game.state.bowls[stool].dish,
          };
        },
        [b.guestId, stoolB],
      );
      assert.ok(seenFromA.head.onScreen, "A의 화면에 B의 얼굴이 보여야 한다");
      assert.ok(seenFromA.bowl.onScreen, "A의 화면에 B의 그릇이 보여야 한다");
      assert.equal(seenFromA.seat, 1, "A의 화면에서 B는 의자에 앉아 있어야 한다");
      assert.ok(["eat", "sit_idle"].includes(seenFromA.clip), "B는 앉아서 먹는 동작이어야 한다");
      assert.equal(seenFromA.dish, "kimchi", "A의 화면에서 B의 그릇은 B가 주문한 라멘이어야 한다");
      await shot(a, "10-glance-neighbour-eating-desktop");
    }
  }
  assert.deepEqual(seen, [5, 4, 3, 2, 1, 0], "A가 본 B의 남은 입 수가 하나씩 줄어야 한다");
  for (const page of [a, c])
    await until(page, (stool) => window.__game.state.bowls[stool]?.remaining === 0, stoolB, {
      what: "빈 그릇",
    });
  await b.getByText("잘 먹었습니다.", { exact: true }).waitFor();
  assert.equal((await state(b)).me.visit.phase, "finished");
  assert.ok(
    await a.evaluate((id) => window.__game.events.some((e) => e.kind === "finished" && e.id === id), b.guestId),
  );
  await sleep(3200);
  await shot(b, "11-finished-desktop");

  // 사장님의 전언: once, to the guest who has just finished, and everyone seated sees it.
  for (const page of [a, b, c])
    await until(page, () => window.__game.events.some((e) => e.kind === "news"), null, {
      what: "사장님의 전언",
    });
  const [firstNews] = await newsSeen(b);
  const firstLine = OWNER_LINE.news(firstNews);
  assert.ok(firstLine, `전언 "${firstNews.topic}"에 문장이 있어야 한다`);
  // A server that is already running has a night behind it: its owner may have spoken earlier,
  // to another guest and about something else. Only a fresh server fixes who hears what, and when.
  if (!deployed) {
    assert.equal(firstNews.id, b.guestId, "전언은 방금 다 먹은 손님에게 건넨다");
    assert.equal(firstLine, "오늘 밤 골목에서 3그릇 나갔어요.");
    for (const page of [a, b, c]) {
      await until(page, (text) => window.__game.state.ownerView.said?.text === text, firstLine, {
        what: "전언 말풍선",
      });
      assert.ok((await state(page)).bubbles >= 1, "전언은 사장님의 말풍선으로 보인다");
      assert.equal((await newsSeen(page)).length, 1, `${page.label}: 전언은 한 번만 온다`);
    }
  }
  await shot(b, "11-owner-news-desktop");
  pass("음원 다운로드가 멈춰도 다섯 입을 모두 먹고, 옆자리 손님이 앉아 먹는 모습과 줄어드는 그릇(5→0)을 봄");

  await a.keyboard.press("KeyQ");
  await until(a, () => window.__game.state.camera !== "glance" || window.__game.state.glance === "left" || window.__game.state.glance === "right", null);

  // 7. Leaving frees the stool for everyone.
  await act(b, "일어서기").click();
  await until(b, () => window.__game.state.me.stool === null && window.__game.state.camera === "follow", null, {
    what: "B 일어서기",
  });
  for (const page of [a, c]) {
    await until(page, (stool) => window.__game.state.stools[stool] === null, stoolB, {
      what: "빈 자리",
    });
    await until(page, (stool) => window.__game.state.bowls[stool]?.left, stoolB, { what: "남겨진 그릇" });
    assert.deepEqual(
      (await state(page)).bowls[stoolB],
      { dish: "kimchi", remaining: 0, left: true, away: false, caption: null },
      "떠난 손님의 빈 그릇은 자리에 남는다",
    );
  }
  await settle(b);
  await sleep(1200);
  await shot(b, "12-back-in-the-rain-desktop");
  await b.goto("about:blank");
  for (const page of [a, c]) {
    await until(page, () => window.__game.state.guests.length === 2, null, { what: "손님 두 명" });
    assert.ok(await page.evaluate((id) => window.__game.events.some((e) => e.kind === "left" && e.id === id), b.guestId));
  }
  await pillSays(a, "1번째 포장마차 · 2명");
  pass("일어서면 모두에게 자리가 비고 그릇은 남으며, 떠나면 손님 수가 줄어듦");

  // 8. 식지 않은 자리: the next guest finds the bowl, sits there, and the owner clears it.
  const d = b;
  await d.goto(url + "/" + query);
  await enter(d, "새벽", "c", 3);
  // The switch this browser turned on earlier comes back on, and the room hears it with the first hello.
  assert.equal(await d.locator("#calm").isChecked(), true);
  assert.equal((await state(d)).me.calm, true, "장난 받지 않기는 이 브라우저에 남아 입장할 때 방에 전해진다");
  await until(a, (id) => window.__game.state.guests.find((guest) => guest.id === id)?.calm === true, d.guestId, {
    what: "다시 들어온 손님의 장난 받지 않기",
  });
  await until(d, (stool) => window.__game.state.bowls[stool]?.left, stoolB, {
    what: "새 손님이 남겨진 그릇을 본다",
  });
  // On a server with a night behind it a bowl from another cart may already have been set
  // down here and washed, so the stack is counted from where this cart stands now.
  assert.deepEqual(
    (await d.evaluate(() => window.__game.game.snapshot.left))
      .filter((bowl) => !deployed || !bowl.away)
      .map((bowl) => [bowl.stool, bowl.dish, bowl.remaining, bowl.away]),
    [[stoolB, "kimchi", 0, false]],
  );
  const washed = await d.evaluate(() => window.__game.game.snapshot.stack);
  if (!deployed) assert.equal(washed, 0, "아직 씻은 그릇이 없다");
  assert.equal(await d.evaluate(() => window.__game.game.bowls.stack.count), washed, "그릇 탑은 방의 수와 같다");
  const leftAt = contract.world.stoolX[stoolB];
  await teleport(d, leftAt, 2.7);
  await settle(d);
  await sleep(600);
  await shot(d, "13-left-bowl-desktop");
  await teleport(d, leftAt, 1.9);
  // What the live region holds at the end of each frame: only that can be read out.
  await d.evaluate(() => {
    const region = document.querySelector("#announce");
    window.spokenLines = [];
    const sample = () => {
      const text = region.textContent;
      if (text && text !== window.spokenLines.at(-1)) window.spokenLines.push(text);
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await act(d, "앉기").click();
  await until(d, (stool) => window.__game.state.me.stool === stool, stoolB, { what: "남겨진 그릇 자리에 앉기" });
  for (const page of [a, c, d]) {
    const cleared = await until(
      page,
      (id) => window.__game.events.find((e) => e.kind === "cleared" && e.id === id),
      d.guestId,
      { what: "그릇을 치움" },
    );
    assert.deepEqual(
      [cleared.stool, cleared.dish, cleared.remaining, cleared.away, cleared.by, cleared.stack],
      [stoolB, "kimchi", 0, false, "sit", washed + 1],
    );
    await until(page, () => window.__game.state.ownerView.said?.kind === "clearing", null, {
      what: "치워 드릴게요",
    });
  }
  assert.equal((await state(a)).ownerView.said.text, "치워 드릴게요.");
  await d.locator("#toast.show").filter({ hasText: WARM_SEAT }).waitFor();
  await until(
    d,
    (lines) => lines.every((line) => window.spokenLines.some((text) => text.includes(line))),
    [`내가 ${stoolB + 1}번 자리에 앉았어요.`, "사장님: 치워 드릴게요.", WARM_SEAT],
    { timeout: 5000, what: "앉은 자리, 사장님의 말, 따뜻한 자리 안내가 모두 화면 낭독기에 남음" },
  );
  await until(d, () => window.__game.state.ownerView.clip === "wipe", null, { what: "사장님의 행주질" });
  await shot(d, "14-clearing-left-bowl-desktop");
  for (const page of [a, c, d])
    await until(
      page,
      ({ want, live }) => {
        const game = window.__game.game;
        const stack = game.bowls.stack;
        return (
          game.snapshot.stack === want &&
          game.snapshot.left.filter((bowl) => !live || !bowl.away).length === 0 &&
          stack.count === want &&
          stack.drawn === Math.min(want, stack.cap ?? want) &&
          stack.leaving.length === 0
        );
      },
      { want: washed + 1, live: Boolean(deployed) },
      { what: `그릇 탑에 한 그릇 더 (${page.label})` },
    );
  for (const page of [a, c])
    assert.equal((await state(page)).bowls[stoolB], null, "치운 자리에는 그릇이 없다");
  await pillSays(a, "1번째 포장마차 · 3명");
  pass("새 손님이 남겨진 그릇을 보고 앉자 사장님이 치워 그릇 탑에 올림");

  const told = await until(
    d,
    (id) => window.__game.events.find((e) => e.kind === "news" && e.id === id),
    d.guestId,
    { timeout: 45000, what: "새 손님에게 건네는 전언" },
  );
  const toldLine = OWNER_LINE.news(told);
  assert.ok(toldLine, `전언 "${told.topic}"에 문장이 있어야 한다`);
  if (!deployed) assert.match(toldLine, /전에 얼큰 김치 라멘 드신 분이 다녀가셨어요\.$/);
  await until(d, (text) => window.__game.state.ownerView.said?.text === text, toldLine, {
    what: "새 손님이 보는 전언 말풍선",
  });
  await shot(d, "15-news-for-the-next-guest-desktop");
  assert.equal((await newsSeen(d)).length, 1, "새 손님도 전언을 한 번만 듣는다");
  await until(a, () => window.__game.events.filter((e) => e.kind === "news").length === 2, null, {
    what: "먼저 온 손님도 두 번째 전언을 봄",
  });
  assert.notEqual((await newsSeen(a))[0].topic, told.topic, "같은 소식을 연달아 말하지 않는다");
  pass(`사장님의 전언: "${firstLine}" 다음에 "${toldLine}"`);

  // 9. The line. A cart holds twelve guests and has six stools, so five bots take the stools the
  // three browsers leave. A server that is already running keeps its own waits, which are too long here.
  if (deployed) console.log("SKIP 줄, 호출, 포장마차 고르기: 이미 떠 있는 서버의 대기 시간으로는 확인하지 않음");
  else {
    bots.push(...(await joinBots(url, room, 5, "봇")));
    const mouth = contract.world.alleyRun.minZ;
    /** Out in the alley, far enough that the walk to a stool outlasts the time a page takes to notice a dead link. */
    const alleyZ = 14;
    const taken = [stoolA, stoolB, stoolC];
    const open = [0, 1, 2, 3, 4, 5].filter((stool) => !taken.includes(stool));
    const takeStool = async (bot, stool) => {
      await bot.sit(stool);
      bot.act("order");
    };
    for (const [n, stool] of open.entries()) await takeStool(bots[n], stool);
    // A and C leave their bowls and two more bots sit down in their places.
    for (const [page, bot] of [[a, bots[3]], [c, bots[4]]]) {
      await game(page, () => window.__game.act("stand"));
      await until(page, () => window.__game.state.me.stool === null && window.__game.state.camera === "follow", null, {
        what: "일어서기",
      });
      await takeStool(bot, seats[page.guestId]);
    }
    await everyoneSees("여섯 자리가 모두 참", () => window.__game.state.stools.every((holder) => holder !== null));
    // Bots with a bowl in front of them are never asked for their stool, and the owner has said all he has to say to them.
    for (const bot of bots) await bot.until(() => bot.me.visit.phase === "served", "봇의 라멘", 90000);
    await everyoneSees("손님 여덟 명", () => window.__game.state.guests.length === 8);
    await pillSays(a, "1번째 포장마차 · 8명");
    for (const page of [a, c]) {
      await barStatus(page, "자리가 모두 찼어요.");
      await act(page, "줄 서기").waitFor();
      assert.equal(await act(page, "앉기").count(), 0, "빈 자리가 없으면 앉기 대신 줄 서기가 나온다");
    }
    pass("손님 여덟 명이 한 포장마차에 있고, 여섯 자리가 차자 서 있는 손님에게 줄 서기가 나옴");

    // C and A join the line. C's thumb taps twice: the second tap lands where "줄에서 나가기" has
    // taken the button's place, and does not take C out of the line again.
    const waitButton = await act(c, "줄 서기").boundingBox();
    for (const pause of [250, 0]) {
      await c.touchscreen.tap(waitButton.x + waitButton.width / 2, waitButton.y + waitButton.height / 2);
      await sleep(pause);
    }
    await a.locator("#world").focus();
    await a.keyboard.press("KeyE");
    // D has sat without ordering all this while, so the owner asks for the stool at once. D hears it from
    // him and reads the seconds in the button that answers him; no sentence is laid over his bubble.
    await ownerSays(d, "asked", "주문하실 분께 자리 좀 부탁드릴게요.", d.guestId);
    await until(d, () => document.querySelector("#bar-detail").innerText === "기다리는 손님이 있어요. 시간 안에 주문해 주세요.", null, {
      what: "자리를 부탁받은 손님의 행동 막대",
    });
    const askSeconds = await d.evaluate(() =>
      parseInt(document.querySelector('#bar-actions [data-act="order"] .count')?.textContent, 10),
    );
    assert.ok(
      askSeconds > 0 && askSeconds <= RULES.idleStandMs / 1000,
      `자리를 내어 줄 때까지 남은 시간이 주문하기 버튼에 보인다 (${askSeconds}초)`,
    );
    assert.equal(
      await d.locator("#toast.show").filter({ hasText: "기다리는 손님이 있어요" }).count(),
      0,
      "사장님이 말로 한 부탁을 안내 문장으로 또 덮지 않는다",
    );
    await everyoneSees(
      "두 번 눌러도 줄 두 명",
      (ids) => JSON.stringify(window.__game.state.waiting) === JSON.stringify(ids),
      [c.guestId, a.guestId],
    );
    await barStatus(c, "대기 1번째");
    await barStatus(a, "대기 2번째");
    // Each walks to a place of their own in the line, in its order, and everyone sees them there.
    await standsAt([a, c, d], [c.guestId, a.guestId], [lineSlot(0).at, lineSlot(1).at], "줄의 첫째와 둘째 자리");
    // A walk ends at the place and the guest then turns to the cart, so each page is read once it has stopped and turned.
    for (const [page, n] of [[c, 0], [a, 1]])
      await until(
        page,
        ([x, z]) => {
          const { walking, pose } = window.__game.state;
          return !walking && Math.hypot(pose.x - x, pose.z - z) < 0.15 && Math.cos(pose.yaw) < -0.5;
        },
        [lineSlot(n).at[0], lineSlot(n).at[2]],
        { what: `제 줄 자리에 서서 포장마차를 봄 (${page.label})`, timeout: 5000 },
      );
    // In the line the keys do not walk: A stays, and is told how to leave it.
    const still = (await state(a)).pose;
    await a.locator("#world").focus();
    await a.keyboard.down("KeyW");
    await sleep(700);
    await a.keyboard.up("KeyW");
    await toastSays(a, "줄에서 나가려면 X를 누르세요.");
    const after = (await state(a)).pose;
    assert.ok(Math.hypot(after.x - still.x, after.z - still.z) < 0.05, `줄에 선 손님은 걷는 키로 줄을 벗어나지 않는다 ${JSON.stringify({ still, after })}`);
    // 어깨 톡톡: A taps C, right ahead. C turns round with a question mark while A looks away whistling, and the third browser sees it.
    await pressOn(a, "body", c.guestId);
    await until(a, (id) => window.__game.state.play.ring === id, c.guestId, { what: "바로 앞 손님을 고름" });
    await a.locator("#ring-actions").getByRole("button", { name: "어깨 톡톡", exact: true }).click();
    for (const page of [a, c, d]) {
      const staged = await until(
        page,
        (id) => window.__game.state.play.staged.find((item) => item.play === "tap" && item.id === id),
        a.guestId,
        { what: `어깨 톡톡 (${page.label})` },
      );
      assert.deepEqual([staged.to, staged.notes.tapped, staged.notes.whistled], [c.guestId, c.guestId, a.guestId]);
      const turned = staged.notes.turned ?? {};
      assert.ok(Math.cos(turned[c.guestId]) > 0.5, `${page.label}: 앞사람이 뒤로 돌아본다 ${JSON.stringify(turned)}`);
      assert.ok(Math.cos(turned[a.guestId] - Math.PI) < 0, `${page.label}: 톡톡 친 손님은 딴 데를 본다 ${JSON.stringify(turned)}`);
    }
    await toastSays(c, "누가 어깨를 톡톡 쳤어요. 뒤를 돌아봤지만…");
    await game(a, () => window.__game.game.closeRing());
    pass("어깨 톡톡: 줄에서 바로 앞 손님의 어깨를 치면, 그 손님은 물음표를 띄우며 돌아보고 친 손님은 딴 데를 보며 휘파람을 불고, 다른 브라우저도 봄");
    await act(c, "줄에서 나가기").waitFor();
    for (const page of [a, d]) await pillSays(page, "1번째 포장마차 · 8명 · 대기 2");
    await pillSays(c, "1번째 · 대기 2");
    assert.match(
      await c.locator("#guests").getAttribute("aria-label"),
      /^1번째 포장마차 · 손님 8명 · 대기 2명 · 오늘 밤 포장마차 \d+곳$/,
      "알림 칸은 화면 낭독기에 대기 수를 말한다",
    );
    const crowded = await topRow(c);
    assert.ok(
      crowded.rows === 1 && crowded.left >= crowded.brand && crowded.right <= crowded.width,
      `대기 수가 붙어도 휴대폰 위쪽 줄은 한 줄로 화면 안에 있어야 한다 ${JSON.stringify(crowded)}`,
    );
    await until(
      d,
      ([first, second]) => {
        const badge = (id) => window.__game.state.actors.find((actor) => actor.id === id)?.badge;
        return badge(first) === "1" && badge(second) === "2";
      },
      [c.guestId, a.guestId],
      { what: "이름표의 줄 번호" },
    );
    await act(d, "주문하기").waitFor();
    assert.equal(await act(d, "줄 서기").count(), 0, "앉은 손님의 행동 막대는 줄이 생겨도 그대로다");
    await shot(c, "16-waiting-phone");
    await shot(d, "16-line-from-the-stool-desktop");
    pass("두 손님이 줄을 서자 알림 칸과 이름표에 대기 수와 번호가 뜨고, 사장님이 주문 없이 앉은 손님에게 자리를 부탁함");

    // The owner stands D up: the stand clip plays, the stool is kept for the head of the line, and he calls them.
    await until(
      a,
      (id) => {
        const actor = window.__game.state.actors.find((item) => item.id === id);
        return actor?.shot === "stand_up" && actor.seat < 1;
      },
      d.guestId,
      { timeout: RULES.idleStandMs + 15000, what: "일으켜 세워진 손님이 일어서는 동작으로 보임" },
    );
    const stoodUp = await a.evaluate(
      (id) => window.__game.events.find((e) => e.kind === "stood" && e.id === id && e.by === "owner"),
      d.guestId,
    );
    assert.deepEqual([stoodUp?.stool, stoodUp?.why], [stoolB, "idle"], "사장님이 주문 없이 앉아 있던 손님을 일으킨다");
    await Promise.all([
      toastSays(d, "기다리는 손님께 자리를 내어 드렸어요. 다시 줄을 설 수 있어요."),
      until(a, () => window.__game.state.ownerView.said?.kind === "stoodUp", null, { what: "일으켜 세우며 건네는 말" }),
    ]);
    await ownerSays(a, "called", "민지 님, 자리 났어요!", c.guestId);
    await until(d, () => window.__game.state.me.stool === null && window.__game.state.camera === "follow", null, {
      what: "일으켜 세워진 손님의 시점",
    });
    await barStatus(c, `자리가 났어요! ${stoolB + 1}번 자리`);
    await act(c, "자리로 가기").waitFor();
    // C steps out of the line in front of the kept stool, and A walks up to the head of it.
    await standsAt([a, d], [c.guestId], [calledSpot(stoolB).at], "불린 손님은 맡아 둔 의자 앞으로 비켜섬", 0.3);
    await standsAt([a, c, d], [a.guestId], [lineSlot(0).at], "둘째가 맨 앞 자리로 걸어 나옴");
    pass("줄: 두 손님이 저마다 제 줄 자리에 서고, 앞사람이 불리자 비켜서고 뒷사람이 한 칸 앞으로 걸어 나옴");
    assert.deepEqual(
      (await state(c)).held.map((hold) => [hold.stool, hold.id, hold.accepted]),
      [[stoolB, c.guestId, false]],
      "빈 자리는 줄 맨 앞 손님 몫으로 맡아 둔다",
    );
    assert.ok(await c.locator("#bar.call").count(), "불린 손님의 행동 막대는 표시가 난다");
    const countdown = () =>
      c.evaluate(() => {
        const button = document.querySelector('#bar-actions [data-act="accept"]');
        window.callButton ??= button;
        // Every rebuild of the bar from here on, for the message of a failure.
        if (!window.barLog) {
          window.barLog = [];
          const bar = document.getElementById("bar-actions");
          new MutationObserver(() =>
            window.barLog.push(`${Math.round(performance.now())} ${document.getElementById("bar-status").textContent} [${bar.textContent}]`),
          ).observe(bar, { childList: true });
        }
        return {
          same: window.callButton === button,
          seconds: parseInt(button?.querySelector(".count").textContent, 10),
          at: Math.round(performance.now()),
          rebuilt: window.barLog,
        };
      });
    const before = await countdown();
    assert.ok(before.seconds > 0 && before.seconds <= RULES.callMs / 1000, `남은 시간이 버튼에 보인다 (${before.seconds}초)`);
    await pillSays(c, "1번째 · 대기 2");
    assert.equal(
      await d.evaluate((id) => window.__game.state.actors.find((actor) => actor.id === id)?.badge, c.guestId),
      "차례",
      "불린 손님의 이름표는 차례라고 단다",
    );
    await shot(c, "17-call-phone");
    await shot(a, "17-call-desktop");

    // A reads the cart sheet while C is being called. The keys are the sheet's own while it is open, so
    // "줄에서 나가기" (X) does nothing; and a guest who would give up a place in the line is asked first.
    await a.locator("#servers-open").click();
    await a.locator("#carts").waitFor();
    await a.keyboard.press("KeyX");
    await a.getByRole("button", { name: NEW_CART }).click();
    await a.getByText("줄에서 나와 새 포장마차로 갈까요? 지금 순서는 없어져요.").waitFor();
    await a.getByRole("button", { name: "그대로 있기" }).click();
    assert.ok(await a.locator("#carts").isHidden());
    await a.locator("#servers-open").click();
    await a.locator("#carts").waitFor();
    const stayed = await state(a);
    assert.deepEqual(
      [stayed.waiting, stayed.alley.cart, stayed.me.stool],
      [[a.guestId], 1, null],
      "고르는 칸이 열려 있는 동안 누른 X도, 그대로 있기도 줄의 자리를 그대로 둔다",
    );

    // D stands right behind the empty stool and may not take it: there is a line.
    await act(d, "줄 서기").waitFor();
    assert.equal(await act(d, "앉기").count(), 0, "맡아 둔 자리 옆에 서 있어도 앉기는 나오지 않는다");
    await game(d, (stool) => window.__game.game.client.act("sit", { stool }), stoolB);
    await toastSays(d, "기다리는 손님이 먼저예요. 줄을 서 주세요.");
    const jump = await d.evaluate(() => window.__game.events.findLast((e) => e.kind === "refused" && e.action === "sit"));
    assert.deepEqual([jump.reason, jump.ahead], ["full", 2], "새치기는 앞에 기다리는 손님 수와 함께 거절된다");
    assert.equal((await state(d)).me.stool, null);
    const later = await countdown();
    assert.ok(later.same && later.seconds < before.seconds, `남은 시간은 같은 버튼 안에서 줄어든다 ${JSON.stringify({ before, later })}`);
    // To D the kept stool is ground like any other: a tap on it is not a walk to sit there.
    const keptStool = await game(d, (stool) => window.__game.locate("stool", stool), stoolB);
    assert.ok(keptStool.onScreen, "맡아 둔 의자가 화면에 보인다");
    const tappedAfter = await d.evaluate(() => performance.now());
    await d.mouse.click(keptStool.x, keptStool.y);
    const tap = await until(
      d,
      (since) => {
        const last = window.__game.state.lastTap;
        return last && last.at > since ? { mode: last.mode, stool: last.stool ?? null } : null;
      },
      tappedAfter,
      { what: "맡아 둔 의자를 누름" },
    );
    assert.deepEqual(tap, { mode: "follow", stool: null }, "남에게 맡아 둔 의자는 눌러도 앉으러 가지 않는다");
    pass("사장님이 손님을 일으켜 세우고 줄 맨 앞 손님을 부르며, 그 자리에 다른 손님은 앉지 못함");

    // C does not answer, and sets out for the kept stool from the far end of the alley as a tap on it
    // would. The call runs out on the way: the place is lost with a line that says so, the walk stops
    // where C is, and the stool passes to A.
    await game(
      c,
      ([stool, z]) => {
        const { teleport, game } = window.__game;
        teleport(-0.4, z, Math.PI);
        game.loco.walkTo(game.routeToStool(stool), () => game.client.act("sit", { stool }));
      },
      [stoolB, contract.world.alleyRun.maxZ - 1],
    );
    await toastSays(c, "시간 안에 누르지 않아 순서가 지나갔어요. 다시 줄을 설 수 있어요.");
    const lost = await c.evaluate((id) => window.__game.events.find((e) => e.kind === "unwaited" && e.id === id), c.guestId);
    assert.deepEqual([lost.why, lost.stool], ["expired", stoolB]);
    const halted = await state(c);
    assert.ok(
      !halted.walking && halted.pose.z > mouth + 1,
      `차례가 지나가면 맡아 두었던 자리로 가던 걸음도 멈춘다 ${JSON.stringify(halted.pose)}`,
    );
    await act(c, "줄 서기").waitFor();
    await ownerSays(a, "called", "동규 님, 자리 났어요!", a.guestId);
    await barStatus(a, `자리가 났어요! ${stoolB + 1}번 자리`);
    assert.ok(await a.locator("#carts").isHidden(), "불리면 고르는 칸이 닫히고 자리로 가기가 보인다");

    // A answers from out in the alley and walks in. On the way the link drops: the call is lost with
    // it, the place at the head of the line is not, and nobody else gets the stool. Called, A is out
    // of the line and may walk anywhere, so A first goes out into the alley.
    await game(a, ([x, z]) => window.__game.teleport(x, z, Math.PI), [0.6, alleyZ]);
    await until(a, (z) => window.__game.state.me.z > z - 1, alleyZ, { what: "A는 골목 저편에 서 있음" });
    await a.locator("#world").focus();
    await a.keyboard.press("KeyE");
    await until(a, (id) => window.__game.events.some((e) => e.kind === "accepted" && e.id === id), a.guestId, {
      what: "호출을 받음",
    });
    assert.ok((await state(a)).walking, "자리로 가기를 누르면 맡아 둔 자리로 걸어간다");
    await a.evaluate(() => window.cutLink());
    await until(
      d,
      (id) => {
        const { waiting, held } = window.__game.state;
        return held.length === 0 && waiting.length === 1 && waiting[0] === id;
      },
      a.guestId,
      { what: "끊긴 손님은 부름을 잃고 줄 맨 앞에 남음" },
    );
    await until(a, () => window.__game.state.status === "offline", null, { what: "혼자 도는 방" });
    assert.ok((await state(a)).walking, "연결이 끊겨 혼자 도는 방이 된 뒤에도 걷던 길을 마저 걷는다");
    // Alone, no stool is kept for anyone: the walk ends at the stool and A stays standing. Sitting down
    // there would bring A back as a guest who gave up the place in the line.
    await until(a, () => !window.__game.state.walking, null, { what: "혼자 도는 방에서 걸음을 마침" });
    await sleep(400);
    const alone = await state(a);
    assert.deepEqual(
      [alone.status, alone.me.stool, alone.me.visit.phase, alone.camera],
      ["offline", null, "street", "follow"],
      "혼자 도는 방에서는 걸어가던 자리에 저절로 앉지 않는다",
    );
    assert.ok(
      Math.hypot(alone.pose.x - contract.world.stoolX[stoolB], alone.pose.z - contract.world.stoolZ - 0.62) < 0.4,
      `골목 저편에서 걷기 시작해 의자 앞까지 온다 ${JSON.stringify(alone.pose)}`,
    );
    await a.evaluate(() => window.mendLink());
    await until(a, () => window.__game.state.status === "online", null, { what: "다시 연결" });
    await barStatus(a, `자리가 났어요! ${stoolB + 1}번 자리`);
    const back = await state(a);
    assert.deepEqual(
      [back.me.stool, back.waiting, back.held.map((hold) => [hold.stool, hold.id, hold.accepted])],
      [null, [], [[stoolB, a.guestId, false]]],
      "돌아온 손님은 줄 맨 앞에서 다시 불린다",
    );
    await a.keyboard.press("KeyE");
    await until(a, (stool) => window.__game.state.me.stool === stool, stoolB, { what: "맡아 둔 자리까지 걸어가 앉음" });
    await until(a, () => window.__game.state.camera === "seat", null, { what: "앉은 시점" });
    await everyoneSees("줄이 비었음", () => {
      const { waiting, held } = window.__game.state;
      return waiting.length === 0 && held.length === 0;
    });
    await pillSays(a, "1번째 포장마차 · 8명");
    pass("받지 않은 호출은 지나가 다음 손님에게 넘어가고, 받은 손님은 연결이 끊겼다 돌아와도 맡아 둔 자리까지 걸어가 앉음");

    // The cart sheet. Every stool is taken, so the sheet offers a new cart; C opens it and arrives at its alley mouth.
    // The alley's news comes at most once a second, so the sheet is read once it has caught up with the room.
    await until(
      c,
      () => {
        const alley = window.__game.state.alley;
        return alley?.canOpen === true && alley.chain[0].seated === 6 && alley.chain[0].waiting === 0;
      },
      null,
      { what: "여섯 자리가 차고 줄이 비어 새 포장마차를 열 수 있음" },
    );
    await c.locator("#servers-open").tap();
    await c.locator("#carts").waitFor();
    assert.equal(await c.locator("#servers-open").getAttribute("aria-expanded"), "true");
    const rows = (page) =>
      page.locator("#carts-list button").evaluateAll((list) =>
        list.map((row) => [row.innerText.replace(/\s+/g, " ").trim(), row.getAttribute("aria-current"), row.disabled]),
      );
    assert.deepEqual(await rows(c), [["1번째 · 손님 8명 · 대기 0명 지금 여기", "true", true]]);
    // A refusal while the sheet is open: its sentence shows under the sheet, not over its rows.
    await game(c, () => window.__game.game.go({ cart: 1 }));
    await toastSays(c, "지금 계신 포장마차예요.");
    const stacked = await c.evaluate(() => ({
      sheet: document.querySelector("#carts").getBoundingClientRect().bottom,
      toast: document.querySelector("#toast").getBoundingClientRect().top,
    }));
    assert.ok(stacked.toast >= stacked.sheet, `휴대폰에서 안내 문장은 고르는 칸을 가리지 않는다 ${JSON.stringify(stacked)}`);
    await shot(c, "18-cart-sheet-phone");
    await c.getByRole("button", { name: NEW_CART }).tap();
    await until(c, () => window.__game.state.alley?.cart === 2, null, { what: "새 포장마차로 옮김" });
    await toastSays(c, "2번째 포장마차로 옮겼어요.");
    await sleep(1500);
    const arrived = await state(c);
    assert.deepEqual(
      [arrived.id, arrived.me.name, arrived.me.look.body, arrived.me.visit.phase, arrived.me.stool, arrived.status],
      [c.guestId, "민지", "d", "street", null, "online"],
      "옮긴 손님은 같은 이름과 모습으로 서 있다",
    );
    assert.ok(
      arrived.me.z > mouth + 1.5 && arrived.me.z < mouth + 5 && Math.abs(arrived.pose.z - arrived.me.z) < 0.5,
      `옮긴 손님은 골목 어귀에 도착해 그 자리에 서 있다 (z ${arrived.me.z}, 화면 ${arrived.pose.z})`,
    );
    assert.equal(arrived.guests.length, 1);
    assert.deepEqual(
      [arrived.bubbles, arrived.ownerView.said],
      [0, null],
      "먼저 있던 포장마차에서 하던 말은 따라오지 않는다",
    );
    assert.ok(await c.locator("#carts").isHidden(), "옮긴 뒤에는 고르는 칸이 닫힌다");
    await pillSays(c, "2번째 · 1명");
    await until(c, () => document.querySelectorAll("#lamps .lamp").length === 2, null, { what: "등불 두 개" });
    await settle(c);
    await shot(c, "19-arrived-at-cart-2-phone");
    for (const page of [a, d])
      await until(page, (id) => window.__game.events.some((e) => e.kind === "left" && e.id === id), c.guestId, {
        what: "먼저 있던 포장마차에서는 떠난 것으로 보임",
      });

    // D is on their feet and goes over without being asked. A sits, is asked first, stays, then goes.
    await until(
      d,
      () => {
        const chain = window.__game.state.alley?.chain ?? [];
        return chain.length === 2 && chain[0].guests === 7 && chain[1].guests === 1;
      },
      null,
      { what: "포장마차 두 곳" },
    );
    await d.locator("#servers-open").click();
    assert.deepEqual(await rows(d), [
      ["1번째 · 손님 7명 · 대기 0명 지금 여기", "true", true],
      ["2번째 · 손님 1명 · 대기 0명 빈 자리 6", null, false],
    ]);
    assert.ok(await d.locator("#carts-new").isHidden(), "빈 자리가 있는 포장마차가 있으면 새로 열지 않는다");
    await shot(d, "18-cart-sheet-desktop");
    await d.getByRole("button", { name: "2번째 포장마차 · 손님 1명" }).click();
    await until(d, () => window.__game.state.alley?.cart === 2, null, { what: "D가 2번째 포장마차로" });
    await until(c, () => window.__game.state.guests.length === 2, null, { what: "2번째 포장마차에 손님 둘" });
    assert.deepEqual(
      await c.evaluate((id) => {
        const guest = window.__game.state.guests.find((item) => item.id === id);
        return [guest.name, guest.look.body];
      }, d.guestId),
      ["새벽", "c"],
    );

    await until(a, () => window.__game.state.alley?.chain[1]?.guests === 2, null, { what: "2번째 포장마차에 손님 둘이라는 소식" });
    await a.locator("#servers-open").click();
    await a.getByRole("button", { name: "2번째 포장마차 · 손님 2명" }).click();
    await a.getByText("자리에서 일어나 2번째 포장마차로 갈까요?").waitFor();
    await shot(a, "18-cart-sheet-asks-desktop");
    await a.getByRole("button", { name: "그대로 있기" }).click();
    assert.ok(await a.locator("#carts").isHidden());
    assert.deepEqual([(await state(a)).me.stool, (await state(a)).alley.cart], [stoolB, 1], "그대로 있으면 자리도 그대로다");
    await a.locator("#servers-open").click();
    await a.getByRole("button", { name: "2번째 포장마차 · 손님 2명" }).click();
    await a.getByRole("button", { name: "옮기기" }).click();
    await until(a, () => window.__game.state.alley?.cart === 2 && window.__game.state.camera === "follow", null, {
      what: "앉아 있던 A가 2번째 포장마차로",
    });
    const moved = await a.evaluate(() => {
      const { id, actors, me } = window.__game.state;
      const actor = actors.find((item) => item.id === id);
      return { stool: me.stool, seat: actor.seat, z: actor.position[2] };
    });
    assert.ok(
      moved.stool === null && moved.seat === 0 && moved.z > mouth + 1.5,
      `앉아 있다 옮긴 손님은 의자에서 미끄러져 오지 않고 골목 어귀에 서 있다 ${JSON.stringify(moved)}`,
    );
    await everyoneSees("세 손님이 2번째 포장마차에", () => window.__game.state.guests.length === 3);
    for (const page of [a, d]) await pillSays(page, "2번째 포장마차 · 3명");
    await pillSays(c, "2번째 · 3명");
    await bots[0].until(
      (bot) => bot.state.guests.length === 5 && bot.state.stools[stoolB] === null,
      "먼저 있던 포장마차에는 봇 다섯만 남고 A의 자리가 빔",
    );
    pass("포장마차 고르기: 새 포장마차를 열어 골목 어귀에 도착하고, 서 있는 손님은 바로, 앉은 손님은 물어본 뒤에 옮김");

    // From the end of the counter, between the last stool and the post, the way to the far stool goes
    // out behind the stools and along them, not into the stool beside the guest.
    await teleport(d, 2.35, 1.04);
    await game(d, () => {
      const { loco, routeToStool, client } = window.__game.game;
      loco.walkTo(routeToStool(0), () => client.act("sit", { stool: 0 }));
    });
    await until(d, () => window.__game.state.me.stool === 0, null, { what: "카운터 끝에서 반대쪽 끝 의자까지 걸어가 앉음" });
    pass("카운터 오른쪽 끝에 선 손님이 1번 자리까지 걸어가 앉음");
  }

  // 10. Phone layout and health.
  assert.ok(
    await c.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    "휴대폰 화면이 가로로 넘치면 안 된다",
  );
  const topBar = await topRow(c);
  assert.equal(topBar.rows, 1, "휴대폰 위쪽 줄은 한 줄이어야 한다");
  assert.ok(
    topBar.left >= topBar.brand && topBar.right <= topBar.width,
    `등불 줄이 있어도 위쪽 줄은 화면 안에 있어야 한다 ${JSON.stringify(topBar)}`,
  );
  for (const page of [a, c]) {
    const stats = await page.evaluate(() => window.__game.stats());
    assert.ok(stats.calls > 0 && stats.triangles > 0, "화면을 그리고 있어야 한다");
    console.log(
      `INFO ${page.label}: ${stats.tier}, ${stats.fps}fps, 드로콜 ${stats.calls}, 삼각형 ${stats.triangles}, 버퍼 ${stats.buffer.join("x")}`,
    );
  }
  const errors = guests.flatMap((page) => page.errors);
  assert.deepEqual(errors, [], "페이지 오류가 없어야 한다");
  assert.deepEqual(
    guests.flatMap((page) => page.consoleErrors),
    [],
    "콘솔 오류가 없어야 한다",
  );
  pass("휴대폰 레이아웃, 페이지 오류 0건, 콘솔 오류 0건");

  // 11. 국자와 깽판, in a cart of its own with short ladle waits. The browsers of the visit are closed
  // first: six pages drawing at once would leave each too few frames to time a clip against.
  if (deployed) console.log("SKIP 국자와 깽판: 이미 떠 있는 서버의 국자 시간으로는 확인하지 않음");
  else {
    for (const page of guests.splice(0)) await page.context().close();
    await ladleAndPranks();
  }
} finally {
  await finish();
}
