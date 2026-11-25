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
// 골목 is the last part of the visit, back in the full cart: the cat on one perch in every browser
// with its head on a guest, a stroke with the purr, a can from the vending machine, a sip, 건배, the
// bench closed to a guest in the line, both its seats taken from out of the line, a guest who joins
// the line from the bench walking to their place in it, and a
// photo taken on the desktop and on the phone, each saved picture read back pixel by pixel.
// Last, the two rounds in one cart, on a third server: a guest with a can is rapped, shaken and
// robbed and keeps the can, a thief's can stands on the counter while the hand is at the neighbour's
// bowl, the ladle lands on a guest who sips and on one who clinks cans as it comes down, a guest in
// the line heckles from the bench (a bot, which no page walks to its place), and a page nobody looked at comes back to a can and a bench seat
// it never saw taken, with the controls a photo's countdown had put away and without the guest whose
// stroke of the cat ended meanwhile.
// 금붕어 뜨기 runs on a fifth server: a desktop guest scoops a fish with the mouse and tears the
// paper, the others see the crouch at the tub, the catch over the guest's head and the class board,
// and the phone opens the booth by tapping the tub and scoops by touch.
// 공원 comes right after the three walk in: one of them walks from the spawn out of the alley's far end, down the
// side lane and through the passage onto the park's field, the park being read on the way; the pages that have
// not read it do not draw them, and one who walks to the end of the lane sees them up the passage.
// 깡통차기 runs last, on a server of its own with short counts: three guests gather at the can, the 술래
// counts on a dark screen, finds one hider and beats them back to the can, the other kicks the can out and
// frees them, and the 술래 catches both for a result on all three screens.
// ケイドロ runs after that, on a server with a short count and a long immunity: three guests gather at the jail, the
// one the room makes police counts on a dark screen, catches a thief who then cannot leave the jail, the other thief
// lets them out, the freed thief's name tag counts down the time they cannot be caught, and both are caught for a result.
// 고슈인 runs last, on a server of its own whose rally is full at three seals: a press at a stand in the alley and at one in the park, what the guest beside sees, the book on a desktop
// and on a phone, the book after a reload, and the seal on the name tag of a guest whose book is full.
// 데마에 has a server of its own whose every delivery goes to the 선술집: a desktop guest takes the okamochi, another page sees it in
// their hand and no lantern, walking keeps the soup and a run and a jump spill it, the bowl is handed over for a card and a row on
// the board, and the phone takes one and gives it up with its strip clear of every other control (the last part of the full visit, or RAMEN_ONLY=demae).
// Run `npm run build` first. Screenshots land in test-results/.
//
//   RAMEN_GL=swiftshader     software rendering (default off macOS)
//   RAMEN_URL=https://host   test a server that is already running, in its own room
//   RAMEN_ONLY=ladle         only 국자와 깽판, for a quick look at that part
//   RAMEN_ONLY=join          only the cart where 국자와 깽판 meets 골목
//   RAMEN_ONLY=festival      only 축제: the review wall, the ema board and the omikuji
//   RAMEN_ONLY=fireworks     only 불꽃놀이: the countdown, the show, a firework each and the winner
//   RAMEN_ONLY=goldfish      only 금붕어 뜨기: the tub, the scoop, the result and the class board
//   RAMEN_ONLY=takoyaki      only 타코야키: buying, eating and feeding a friend in the line
//   RAMEN_ONLY=park          only 공원: the walk from the spawn onto the field, and who sees whom there
//   RAMEN_ONLY=kankeri       only 깡통차기: a round of kick the can on the park's field, three guests
//   RAMEN_ONLY=daruma        only だるまさんが転んだ: a round at the park's north lamp, three guests
//   RAMEN_ONLY=keidoro       only ケイドロ: a round of cops and robbers round the chalk jail, three guests
//   RAMEN_ONLY=beigoma       only ベーゴマ: a round of tops on the chalk ring west of the can, three guests
//   RAMEN_ONLY=goshuin       only 고슈인: the stamp rally's stands, a press, the book on a desktop and a phone, a full book
//   RAMEN_ONLY=demae         only 데마에: a delivery taken, carried, spilt and handed over, the board, and one given up on a phone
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
import { RALLY, STANDS, standById, standIndex, useSpot } from "../shared/rally.js";
import { ADDRESSES, DEMAE } from "../shared/demae.js";
import { firstModels } from "../src/assets/lazy.js";
import { kinds } from "../src/play/index.js";
import { onStreet } from "../src/world/colliders.js";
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
/** 골목: the cat is held on the perch by the bench, and a can goes cold in a minute and a half. */
const ALLEY = { canMs: 90000, cat: 1 };
const RULES = { cookMs: 4500, callMs: 12000, holdMs: 9000, idleAskMs: 5000, idleStandMs: 10000, askMs: 5000, ...NO_LADLE, ...ALLEY };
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
/**
 * The cart where the two rounds meet: a guest who does not eat is rapped once, `slowMs` after the
 * bowl, and a can stays warm for the whole of it.
 */
/** 깡통차기: a gathering that does not run out under the test, short counts, and a hunt that only ends by catching. */
const KANKERI_RULES = { ...NO_LADLE, kankeriCountMs: 7000, kankeriRecountMs: 5000, kankeriRoundMs: HOUR, kankeriAimMs: 4000, gameOverMs: 9000 };
const JOIN_RULES = { ...LADLE_RULES, slowMs: 9000, slowHurriedMs: 9000, canMs: HOUR, cat: 1 };
/**
 * だるまさんが転んだ: the chant and the look last until the 술래 presses the key (their longest is far off), so
 * each can be looked at; the key comes a second and a half in.
 */
const DARUMA_RULES = { ...NO_LADLE, darumaReadyMs: 6000, darumaChantMinMs: 1500, darumaChantMaxMs: 40000, darumaLookMinMs: 1500, darumaLookMaxMs: 120000, darumaRoundMs: HOUR, gameOverMs: 9000 };
/**
 * ケイドロ: a gathering that does not run out under the test, a short count, a chase that only ends by catching, and
 * an immunity long enough to be looked at from the police guest's screen before it is over.
 */
const KEIDORO_RULES = { ...NO_LADLE, keidoroCountMs: 8000, keidoroSafeMs: 15000, keidoroRoundMs: HOUR, gameOverMs: 9000 };
/** ベーゴマ: a short throw, then a battle long enough to clash, not to wait out. */
const BEIGOMA_RULES = { ...NO_LADLE, beigomaThrowMs: 6000, beigomaBattleMs: 15000, gameOverMs: 9000 };
/** 고슈인: a rally that three seals fill, so a full book can be seen without walking the whole map. */
const GOSHUIN_RULES = { ...NO_LADLE, goshuinFull: 3 };
/** 데마에: every delivery goes to the first address of the table (the 선술집, a short walk from the cart), with a short rest between two and a short limit. */
const DEMAE_TEST_RULES = { ...NO_LADLE, demaeTo: 1, demaeRestMs: 1500, demaeLimitMs: 120000 };
const only = process.env.RAMEN_ONLY ?? null;

const deployed = process.env.RAMEN_URL?.replace(/\/+$/, "");
const servers = [];
/** A game server of our own with these rules, on a port it picks. `address()` resolves to where it listens. */
function startServer(rules, env = {}) {
  const child = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, HOST: "127.0.0.1", PORT: "0", ROOM_RULES: JSON.stringify(rules), ROOM_REGULARS: "0", ...env },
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

async function enter(page, name, body, scarf, { aff = null, shoot = null } = {}) {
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
  const fetched = await page.evaluate(() => [
    ...new Set(
      performance
        .getEntriesByType("resource")
        .map((entry) => new URL(entry.name).pathname)
        .filter((path) => path.startsWith("/models/"))
        .map((path) => path.replace(/_low\.glb$/, ".glb")),
    ),
  ].sort());
  const ownBody = fetched.filter((path) => path.startsWith("/models/guest_"));
  assert.equal(ownBody.length, 1, `첫 화면은 손님 몸 하나만 받는다: ${ownBody}`);
  assert.deepEqual(
    fetched,
    firstModels(Object.keys(contract.models), ownBody[0].slice("/models/guest_".length, -".glb".length))
      .map((name) => contract.models[name])
      .sort(),
    "첫 화면에는 골목, 포장마차, 축제 자리, 사장님, 라멘과 내 몸만 받고(낮은 화질은 가벼운 판), 다른 몸과 소품은 아직 받지 않아야 한다",
  );
  // The card says which cart the invite link leads to, and there is nothing to pick.
  await until(
    page,
    (line) => document.querySelector("#door").textContent === line,
    "초대받은 포장마차 · " + new URL(page.url()).searchParams.get("room"),
    { what: "초대받은 포장마차를 말하는 한 줄" },
  );
  assert.equal(await page.locator("#servers, label.server").count(), 0, "시작 카드에 고를 서버 목록이 없다");
  await page.locator("#name").fill(name);
  await page.locator(`#bodies input[value="${body}"]`).check({ force: true });
  await page.locator("#scarves input").nth(scarf).check({ force: true });
  if (aff) {
    await page.locator("#aff-campus").selectOption(aff[0]);
    await page.locator("#aff-class").selectOption(aff[1]);
  }
  if (shoot) await page.screenshot({ path: `${out}${shoot}-${page.viewportSize().width > 720 ? "desktop" : "phone"}.jpg`, type: "jpeg", quality: 85 });
  await page.getByRole("button", { name: "골목으로 들어가기" }).click();
  await until(page, () => window.__game.state?.me, null, { what: "입장" });
  await page.locator("#help").waitFor();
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

/** A key-cap the guest can press: in the prompt over the thing in focus, or in the help box. */
const act = (page, label) => page.locator("#prompt, #help-actions").getByRole("button", { name: label });
const isPhone = (page) => page.label.startsWith("휴대폰");
/**
 * Does what the prompt in the world offers, the way the guest does: E on a desktop, once the
 * prompt over the thing in focus says `label`; a tap on the prompt itself on a phone.
 */
async function useFocus(page, label) {
  const button = page.locator("#prompt").getByRole("button", { name: label });
  await button.waitFor();
  // A dimmed key-cap is aria-disabled, which Playwright will not press unless forced; a forced tap skips its wait for a still target.
  if (isPhone(page)) return button.tap((await button.getAttribute("aria-disabled")) === "true" ? { force: true } : {});
  await page.locator("#world").focus();
  await page.keyboard.press("KeyE");
}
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
  until(page, (wanted) => document.querySelector("#help-status").innerText === wanted, text, {
    what: `도움말 상자 "${text}"`,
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
 * looping clip under it, how far the right hand moved from where it rested, and `ended` once the
 * clip has left the body; and for a 하이파이브 how squarely the two faced each other and how near
 * their hands came. The hand rests only when no layered clip but the one of what is carried weighs
 * on the body: a clip that has ended still fades off it for a moment (the animator's state names no
 * layer by then), and a clip begun in that moment is measured from where the hand truly rests, not
 * from halfway out of the one before.
 */
const watchPlay = (page) =>
  page.evaluate((layered) => {
    const live = window.__game.game;
    const Vector = live.world.seats[0].position.constructor;
    const seen = (window.__seen = { layers: {}, faced: Infinity, gap: Infinity, bases: {} });
    const rest = {};
    const was = {};
    const off = (angle) => Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
    // three.js keeps a mixer's actions in `_actions`; the weight a fading clip still has is not public otherwise.
    const fading = ({ mixer, state }) =>
      mixer._actions.some(
        (action) =>
          action.isScheduled() &&
          action.getEffectiveWeight() > 0 &&
          action.getClip().name !== state.hold &&
          layered.includes(action.getClip().name),
      );
    clearInterval(window.__seenTimer);
    window.__seenTimer = setInterval(() => {
      for (const [id, actor] of live.actors) {
        const { layer, base } = actor.animator.state;
        (seen.bases[id] ??= {})[base] = true;
        if (was[id] && was[id] !== layer) seen.layers[id][was[id]].ended = true;
        was[id] = layer;
        const hand = actor.handPosition(new Vector()).sub(actor.rig.object.position);
        if (!layer) {
          if (!fading(actor.animator)) rest[id] = hand;
          continue;
        }
        const entry = ((seen.layers[id] ??= {})[layer] ??= { base, lift: 0, ended: false });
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
  }, Object.keys(contract.clips.guest).filter((name) => contract.clips.guest[name].layer));
const seenPlay = (page) => page.evaluate(() => window.__seen);
/**
 * Until every page has seen guest `id`'s layered clip `play` leave the body again, however slowly
 * its frames came: the clip runs on the game's clock, which a slow frame holds back (main.js), so a
 * wait of the clip's length can end with the clip still on and the next one cutting it short.
 */
const playedOut = async (pages, play, id) => {
  for (const page of pages)
    await until(page, ([clip, who]) => window.__seen.layers[who]?.[clip]?.ended, [play, id], {
      what: `${play}이(가) 끝까지 돎 (${page.label})`,
    });
};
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
/** A slice of the open action wheel, by its label. */
const slot = (page, label) => page.locator("#wheel .slot").filter({ has: page.getByText(label, { exact: true }) });
/** An emote from the guest's own wheel (the 인사 button), as the guest presses it. */
async function emote(page, label) {
  const press = (locator) => (isPhone(page) ? locator.tap() : locator.click());
  await press(page.getByRole("button", { name: "인사", exact: true }));
  await press(slot(page, label));
  assert.ok(await page.locator("#wheel").isHidden(), "감정 표현을 고르면 휠은 닫힌다");
}
/** A press on what a debug `locate` finds on a page: a guest's body or name tag. */
async function pressOn(page, kind, id) {
  const at = await until(page, ([what, who]) => window.__game.locate(what, who), [kind, id], {
    what: `${kind} 위치 (${page.label})`,
  });
  if (isPhone(page)) await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
}
/** A finger held on a point of a phone's screen until it is a long press, through the browser's own touch input. */
async function longPress(page, at) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x, y: at.y }] });
  await sleep(750);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}
/** The prompt over the thing in focus as the guest reads it, or null: its id, its labels, which are dimmed, and "더 보기". */
const promptOf = (page) =>
  page.evaluate(() => {
    const el = document.getElementById("prompt");
    if (el.hidden) return null;
    const box = (node) => {
      const rect = node.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
    };
    return {
      id: window.__game.state.play.focus,
      labels: [...el.querySelectorAll("[data-use] span")].map((span) => span.innerText),
      off: [...el.querySelectorAll("[data-use]")].map((button) => button.getAttribute("aria-disabled") === "true"),
      more: Boolean(el.querySelector("[data-more]")),
      buttons: [...el.querySelectorAll("button")].map(box),
      width: innerWidth,
      height: innerHeight,
    };
  });
/** Until guest `id` is in focus on a page, their prompt up over them. */
const focusOn = (page, id) =>
  until(page, (target) => window.__game.state.play.focus === `guest:${target}` && !document.getElementById("prompt").hidden, id, {
    what: `손님에게 초점과 프롬프트 (${page.label})`,
  });
/** What the action wheel shows, or null while it is closed: its title and its slices. */
const wheelOf = (page) =>
  page.evaluate(() => {
    const wheel = document.getElementById("wheel");
    if (wheel.hidden) return null;
    return {
      title: document.getElementById("wheel-title").innerText,
      buttons: [...wheel.querySelectorAll(".slot")].map((button) => {
        const rect = button.getBoundingClientRect();
        return {
          label: button.querySelector("span").innerText.trim(),
          off: button.getAttribute("aria-disabled") === "true",
          pressed: button.getAttribute("aria-pressed"),
          width: rect.width,
          height: rect.height,
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
        };
      }),
      width: innerWidth,
      height: innerHeight,
    };
  });
/**
 * Opens the action wheel of guest `id`, who is in focus or is picked first: Tab held down on a
 * desktop (still down when this returns, as a player holds it), a long press on the guest on a phone.
 */
async function openWheel(page, id) {
  if (isPhone(page)) {
    const at = await until(page, (who) => window.__game.locate("body", who), id, { what: `손님 위치 (${page.label})` });
    await longPress(page, at);
  } else {
    if ((await state(page)).play.focus !== `guest:${id}`) await pressOn(page, "body", id);
    await focusOn(page, id);
    await page.locator("#world").focus();
    await page.keyboard.down("Tab");
  }
  await until(page, () => !document.getElementById("wheel").hidden, null, { what: `휠 (${page.label})` });
  return wheelOf(page);
}
/**
 * Does a slice of the open wheel: a click with Tab still held, then Tab let go; a tap on a phone.
 * A dimmed slice is marked aria-disabled, which Playwright will not press; a guest can, and is told why.
 */
async function wheelDo(page, label) {
  if (isPhone(page)) return slot(page, label).tap({ force: true });
  await slot(page, label).click({ force: true });
  await page.keyboard.up("Tab");
}
/** Puts the open wheel away with nothing done: Escape and Tab let go, or a tap beside it. */
async function closeWheel(page) {
  if (isPhone(page)) await page.touchscreen.tap(6, Math.round(page.viewportSize().height * 0.5));
  else {
    await page.keyboard.press("Escape");
    await page.keyboard.up("Tab");
  }
  await until(page, () => document.getElementById("wheel").hidden, null, { what: `휠 닫힘 (${page.label})` });
}
const askOf = (page) =>
  page.evaluate(() => {
    const ask = document.getElementById("ask");
    if (ask.hidden) return null;
    const rect = ask.getBoundingClientRect();
    return {
      line: document.getElementById("ask-line").innerText,
      count: document.getElementById("ask-count").innerText,
      box: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
    };
  });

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
  const cart = "test-ladle-" + Math.random().toString(36).slice(2, 8);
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
  await press(c, slot(c, "장난 받지 않기"));
  await until(a, (id) => window.__game.state.guests.find((guest) => guest.id === id)?.calm === true, c.guestId, {
    what: "장난 받지 않기가 다른 손님에게 보임",
  });
  await c.keyboard.press("Escape");
  await dine(c, stoolC, "tantan");
  await dine(b, stoolB, "miso");
  /** Turns a seated guest's view to the neighbour on `side`, who comes into focus by being looked at, and opens their wheel. */
  const pickNeighbour = async (page, side, id) => {
    for (let n = 0; n < 3 && (await state(page)).glance !== side; n++) await game(page, () => window.__game.act("glance"));
    await until(page, (wanted) => window.__game.state.camera === "glance" && window.__game.state.glance === wanted && !window.__game.state.blending, side, {
      what: `${side} 옆자리 보기`,
    });
    await focusOn(page, id);
    return openWheel(page, id);
  };
  const calmRing = await pickNeighbour(b, "right", c.guestId);
  assert.deepEqual(
    calmRing.buttons.map((button) => [button.label, button.off]),
    [["하이파이브", false], ["토핑 뺏기", true]],
    "장난 받지 않는 손님의 휠: 장난은 흐리게 뜬다",
  );
  await wheelDo(b, "토핑 뺏기");
  await toasted(b, "이 손님은 조용히 드시고 싶대요.");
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
  assert.deepEqual(
    (await pickNeighbour(b, "left", a.guestId)).buttons.map((button) => [button.label, button.off]),
    [["하이파이브", false], ["토핑 뺏기", false]],
    "나란히 앉은 손님의 휠",
  );
  await wheelDo(b, "토핑 뺏기");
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
  assert.match(tellAsk, /^동규 님이 토핑을 집어 갔어요\s+Y\s+사장님한테 이르기\s*\d+초\s+N\s+봐주기$/, "뺏긴 손님에게 이를지 묻는다: Y와 N이 적힌 두 키");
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
  assert.equal((await pickNeighbour(b, "left", a.guestId)).buttons.find((button) => button.label === "토핑 뺏기").off, true, "한 그릇에서는 한 번만 뺏을 수 있다");
  await wheelDo(b, "토핑 뺏기");
  await toasted(b, "이미 누가 하나 집어 갔어요.");
  pass(`토핑 뺏어 먹기와 이르기: ${dish[theft.topping]} 한 조각이 옆 손님 입으로 가고, 이른 뒤 도둑이 국자를 맞음`);

  // 재촉하기: the cart fills, B gives up the stool and joins the line. Only a guest who waits may heckle.
  await sleep(owner.rap.duration * 1000);
  await game(b, () => window.__game.act("stand"));
  await until(b, () => window.__game.state.me.stool === null && window.__game.state.camera === "follow", null, { what: "B 일어서기" });
  const filling = await joinBots(base, cart, 4, "봇");
  bots.push(...filling);
  for (const [n, stool] of [0, 1, stoolB, 5].entries()) await filling[n].sit(stool);
  await stand(b, 2.1, 2.8);
  assert.ok(
    !(await openWheel(b, a.guestId)).buttons.some((button) => button.label === "재촉하기"),
    "줄에 서지 않은 손님의 휠에는 재촉하기가 없다",
  );
  await closeWheel(b);
  await useFocus(b, "줄 서기");
  await until(b, () => window.__game.state.waiting.includes(window.__game.state.me.id), null, { what: "줄 서기" });
  for (const page of everyone) await watch(page);
  const heckle = async (line) => {
    await openWheel(b, a.guestId);
    await slot(b, "재촉하기").click();
    await b.locator("#wheel.picks").waitFor();
    const choices = await b.locator("#wheel .slot span").allInnerTexts();
    await wheelDo(b, heckleLines[line]);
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
  await focusOn(b, a.guestId);
  await useFocus(b, "의자 흔들기");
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
  await focusOn(b, a.guestId);
  await useFocus(b, "의자 흔들기");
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

/**
 * 국자와 골목, in a cart of their own. A takes a can, sits down and does not eat: the owner raps A all
 * the same, and B, looking on, sees the can in A's hand through the flinch. A bot shakes A's stool and
 * A keeps the can. A bot with a can on the next stool takes a topping off A's bowl: its can stands on
 * the counter while the hand is busy and is back in the hand after. A tells, and the thief sips as the
 * ladle comes down; a bot on A's other side is rapped for not eating and clinks cans with A as it
 * comes down: on both pages every hit finds the head. The cart fills, a bot sits on the bench, joins
 * the line from there and heckles A from there with the fist over the bench pose. Last a bot crouches to the cat
 * and B's page is hidden as it counts down to a photo: meanwhile the stroke ends and that bot walks
 * off, and another takes a can and the other seat of the bench. B comes back to all of it from the
 * snapshot, with its controls on screen, no picture taken and nobody drawn by the cat.
 */
async function ladleInTheAlley() {
  const base = await startServer(JOIN_RULES).address();
  assert.ok(base, "국자와 골목 서버 주소를 읽지 못했다");
  const cart = "test-join-" + Math.random().toString(36).slice(2, 8);
  const address = `${base}/?room=${cart}&weather=rain${software ? "&quality=low" : ""}`;
  const a = await openGuest("데스크톱 A (만남)", desktop, { address });
  const b = await openGuest("데스크톱 B (만남)", desktop, { address });
  await enter(a, "하루", "a", 1);
  await enter(b, "동규", "c", 2);
  const { stoolX, stoolZ } = contract.world;
  const { vending, bench } = contract.world.play;
  const owner = contract.clips.owner;
  const [stoolA, stoolThief] = [2, 3];
  const helpers = [];
  /** A bot at the cart. `look` picks its body and scarf as scripts/bots.mjs counts them: the next in turn unless said. */
  const helper = async (name, look = helpers.length) => {
    const bot = await joinBot(base, cart, name, look);
    helpers.push(bot);
    return bot;
  };
  /**
   * Looks with body a. The owner carries his ladle to the head as it is (actors/owner.js `AIM`), and how
   * much of a sip or a turn that covers depends on how high the body sits: on b and c a sip is covered
   * (2.5 cm from the crown with nothing holding the head), on a it is not (6 cm and more, a miss).
   */
  const BODY_A = [contract.guestLooks.body.length, contract.guestLooks.body.length * 2];
  const guestOn = (page, id) => page.evaluate((who) => window.__game.state.guests.find((guest) => guest.id === who) ?? null, id);
  const actorOn = (page, id) => page.evaluate((who) => window.__game.state.actors.find((actor) => actor.id === who) ?? null, id);
  const canOn = (page, id) => page.evaluate((who) => window.__game.state.play.can?.[who] ?? null, id);
  /** A guest's can drawn in the hand on a page: it has left the machine's tray and the arm holds it. */
  const inHand = (page, id, what) =>
    until(
      page,
      (who) =>
        window.__game.state.play.can?.[who]?.where === "hand" &&
        ["hold_can", "hold_can_seated"].includes(window.__game.state.actors.find((actor) => actor.id === who)?.hold),
      id,
      { what: `${what} (${page.label})` },
    );
  /**
   * The newest staging of `play` about guest `id` on a page, once it has come as far as `need` says:
   * ["marks", n] that many marks, ["mark", name] a mark of that name, ["note", name] that note written.
   */
  const staged = (page, play, id, [how, wanted], what) =>
    until(
      page,
      ([kind, who, test, arg]) => {
        const item = window.__game.state.play.staged.findLast((entry) => entry.play === kind && entry.id === who);
        if (!item) return null;
        const there = {
          marks: () => item.marks.length >= arg,
          mark: () => item.marks.some((mark) => mark.name === arg),
          note: () => Boolean(item.notes[arg]),
        };
        return there[test]() ? item : null;
      },
      [play, id, how, wanted],
      { what: `${what} (${page.label})`, timeout: 45000 },
    );
  /**
   * Notes on a page, every few frames and per guest, what each clip of theirs was played with: where
   * their can was drawn while a whole-body clip ran, and under a layered clip the clip the body was
   * settled in and how far the body was from `spots[id]` ([x, z]) at the most.
   */
  const watch = (page, spots = {}) =>
    page.evaluate((places) => {
      const live = window.__game.game;
      const seen = (window.__join = { shots: {}, layers: {} });
      clearInterval(window.__joinTimer);
      window.__joinTimer = setInterval(() => {
        const cans = live.parts.can ?? {};
        for (const [id, actor] of live.actors) {
          const { shot, layer, base } = actor.animator.state;
          if (shot) {
            const note = ((seen.shots[id] ??= {})[shot] ??= { cans: {}, low: Infinity });
            if (cans[id]) {
              note.cans[cans[id].where] = (note.cans[cans[id].where] ?? 0) + 1;
              note.low = Math.min(note.low, cans[id].at[1]);
            }
          }
          if (layer) {
            const note = ((seen.layers[id] ??= {})[layer] ??= { settled: {}, bases: {}, strayed: 0 });
            note.settled[actor.settledIn ?? "none"] = true;
            note.bases[base] = true;
            const at = actor.rig.object.position;
            if (places[id]) note.strayed = Math.max(note.strayed, Math.hypot(at.x - places[id][0], at.z - places[id][1]));
          }
        }
      }, 30);
    }, spots);
  const seen = (page) => page.evaluate(() => window.__join);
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

  // A takes a can from the machine and carries it to a stool; B looks on from the alley.
  await stand(b, 0.9, 4.2);
  await teleport(a, vending.stand.at[0], vending.stand.at[2]);
  await until(a, () => window.__game.game.play("can"), null, { what: "A가 캔을 뽑음", timeout: 10000 });
  await until(a, () => window.__game.state.me.hold === "can", null, { what: "A의 손에 캔" });
  await inHand(b, a.guestId, "A의 캔");
  await teleport(a, stoolX[stoolA], stoolZ + 0.7);
  await game(a, (index) => window.__game.act("sit", { stool: index }), stoolA);
  await until(a, (index) => window.__game.state.me.stool === index, stoolA, { what: "A가 앉음" });
  await game(a, () => window.__game.act("choose", { dish: "shoyu" }));
  await until(a, () => window.__game.state.me.visit.dish === "shoyu", null, { what: "메뉴 고르기" });
  await game(a, () => window.__game.act("order"));
  await watch(b);
  await until(a, () => window.__game.state.me.visit.phase === "served", null, { what: "라멘이 나옴" });
  const servedAt = await game(a, (id) => window.__game.events.findLast((e) => e.kind === "served" && e.id === id).t, a.guestId);

  // The ladle is never refused: a can in the hand does not keep it off, and the can stays there.
  const hits = owner.rap.marks.hits.length;
  const rap = await staged(b, "rap", a.guestId, ["marks", 3], "캔을 든 손님의 국자");
  const rapEvent = await game(b, (id) => window.__game.events.findLast((e) => e.kind === "played" && e.play === "rap" && e.id === id), a.guestId);
  assert.deepEqual([rapEvent.by, rapEvent.why, rapEvent.hits], ["owner", "slow", hits], "먹지 않는 손님에게 온 국자다");
  const waited = rapEvent.t - servedAt;
  assert.ok(waited >= JOIN_RULES.slowMs && waited < JOIN_RULES.slowMs + 4000, `캔을 들었어도 같은 때에 온다 (${waited} ms)`);
  const landed = rap.marks.filter((mark) => mark.name === "hits" && mark.sound?.key === "ladleRap");
  assert.equal(landed.length, hits, `캔을 든 손님의 머리에 국자가 다 떨어진다 ${JSON.stringify(rap.marks)}`);
  await until(b, (id) => window.__join.shots[id]?.flinch_seated && window.__game.state.actors.find((actor) => actor.id === id)?.shot === null, a.guestId, {
    what: "맞은 손님이 움찔하고 다시 앉음",
  });
  const flinch = (await seen(b)).shots[a.guestId].flinch_seated;
  assert.deepEqual(Object.keys(flinch.cans), ["hand"], `움찔하는 동안 캔은 손에서 떠나지 않는다 ${JSON.stringify(flinch)}`);
  assert.ok(flinch.low > 0.6, `움찔하는 손에 들린 캔은 바닥에 있지 않다 (${flinch.low} m)`);
  assert.equal((await guestOn(b, a.guestId)).hold, "can", "맞고 나서도 방은 캔을 든 손님으로 안다");
  assert.equal((await state(a)).me.hold, "can");
  await inHand(b, a.guestId, "맞은 뒤의 캔");
  const told = await staged(a, "rap", a.guestId, ["note", "reported"], "맞은 손님이 듣는 말");
  assert.equal(told.notes.reported, "사장님 국자에 두 대 맞았어요.");
  await shot(b, "30-rap-with-can-desktop");
  pass("캔을 든 손님의 국자: 캔을 들고 먹지 않아도 같은 때에 두 대를 맞고, 움찔하는 동안에도 맞은 뒤에도 캔은 손에 있음");

  // 의자 흔들기: a bot behind A's stool. A wobbles with the can in the hand.
  const shaker = await helper("흔드는 봇");
  shaker.stand(stoolX[stoolA], stoolZ + 0.55);
  await shaker.until(() => Math.hypot(shaker.me.x - stoolX[stoolA], shaker.me.z - stoolZ - 0.55) < 0.1, "의자 뒤에 섬");
  await watch(b);
  shaker.play("shake", { target: a.guestId });
  await staged(b, "shake", shaker.id, ["note", "rocked"], "흔들린 의자");
  await until(b, (id) => window.__join.shots[id]?.wobble && window.__game.state.actors.find((actor) => actor.id === id)?.shot === null, a.guestId, {
    what: "휘청한 손님이 다시 앉음",
  });
  const wobble = (await seen(b)).shots[a.guestId].wobble;
  assert.deepEqual(Object.keys(wobble.cans), ["hand"], `의자가 흔들려도 캔은 손에 있다 ${JSON.stringify(wobble)}`);
  assert.equal((await guestOn(b, a.guestId)).hold, "can");
  pass("캔을 든 손님의 의자 흔들기: 휘청하는 동안에도 캔은 손에 있음");

  // 토핑 뺏어 먹기: a bot with a can on the next stool. Its can is put down for the reach, as for a mouthful.
  const thief = await helper("캔 든 도둑", BODY_A[0]);
  thief.stand(vending.stand.at[0], vending.stand.at[2]);
  thief.play("can");
  await thief.until(() => thief.me.hold === "can", "도둑 봇의 캔");
  await thief.sit(stoolThief);
  await inHand(b, thief.id, "도둑의 캔");
  await sleep(3200);
  await watch(b);
  thief.play("steal", { target: a.guestId });
  await staged(b, "steal", thief.id, ["mark", "grab"], "뺏어 가는 토핑");
  await until(b, (id) => window.__join.shots[id]?.eat && window.__game.state.actors.find((actor) => actor.id === id)?.shot === null, thief.id, {
    what: "도둑이 손을 거둠",
  });
  const reach = (await seen(b)).shots[thief.id].eat;
  assert.ok(reach.cans.counter > 5, `손이 옆 그릇에 가 있는 동안 도둑의 캔은 카운터에 서 있다 ${JSON.stringify(reach)}`);
  const theft = await game(b, (id) => window.__game.state.play.staged.findLast((item) => item.play === "steal" && item.id === id), thief.id);
  assert.ok(theft.notes.piece, `그릇에서 한 조각이 나온다 ${JSON.stringify(theft.notes)}`);
  assert.ok(theft.notes.carried.moved > 25, `그 조각은 캔을 내려놓은 손까지 간다 (${theft.notes.carried.moved} cm)`);
  await inHand(b, thief.id, "뺏어 먹은 뒤 도둑의 캔");
  const [robber, robbed] = [await guestOn(b, thief.id), await guestOn(b, a.guestId)];
  assert.deepEqual([robber.hold, robbed.hold, typeof robbed.lost], ["can", "can", "number"], "뺏은 손님도 뺏긴 손님도 캔을 들고 있고, 그릇은 한 조각이 빈다");
  await shot(b, "31-steal-with-can-desktop");
  pass("캔을 든 도둑: 토핑을 집으러 가는 동안 캔을 카운터에 세워 두고, 다 먹고 다시 손에 듦");

  // Nobody drinks their way out from under the ladle. A tells on the thief, and the thief sips so that the
  // can is at the mouth when the ladle comes down: both hits find the head on every page.
  const leadMs = await game(a, () => window.__game.game.client.rules.rapLeadMs);
  const firstHitMs = leadMs + owner.rap.marks.hits[0] * 1000;
  const rapOf = (bot, why) => (event) => event.kind === "played" && event.play === "rap" && event.id === bot.id && event.why === why;
  /** The room and this test share a clock: waits until that moment of it. */
  const at = (t) => sleep(Math.max(0, t - Date.now()));
  /** A rap of `bot` as each page staged it: every hit must have rung on the head, with the clip `layer` seen under way before. */
  const allLand = async (bot, layer, what) => {
    for (const page of [a, b]) {
      const item = await staged(page, "rap", bot.id, ["marks", 3], what);
      const swings = item.marks.filter((mark) => mark.name === "hits");
      const gaps = `${page.label}: 국자와 정수리 사이 ${JSON.stringify(swings.map((mark) => mark.reach?.gap ?? null))} cm`;
      assert.ok((await seen(page)).layers[bot.id]?.[layer], `${page.label}: ${what}, 국자가 오기 전에 ${layer} 동작이 보였다`);
      assert.equal(swings.filter((mark) => mark.sound?.key === "ladleRap").length, hits, `${what}: 한 대도 빗나가지 않는다. ${gaps}`);
    }
    await until(b, (id) => window.__join.shots[id]?.flinch_seated && window.__game.state.actors.find((actor) => actor.id === id)?.shot === null, bot.id, {
      what: `${what}: 맞고 움찔한 뒤 다시 앉음`,
    });
    const flinched = (await seen(b)).shots[bot.id].flinch_seated;
    assert.deepEqual(Object.keys(flinched.cans), ["hand"], `${what}: 움찔하는 동안에도 캔은 손에 있다 ${JSON.stringify(flinched)}`);
    const told = await staged(b, "rap", bot.id, ["note", "reported"], what);
    assert.equal(told.notes.reported, `${bot.name} 님이 사장님 국자에 두 대 맞았어요.`, `${what}: 지켜본 손님이 듣는 말`);
    assert.equal((await guestOn(b, bot.id)).hold, "can");
  };
  for (const page of [a, b]) await watch(page);
  await until(a, () => window.__game.game.play("tell"), null, { what: "A가 사장님께 이름", timeout: 8000 });
  await thief.until(() => thief.events.some(rapOf(thief, "thief")), "이른 뒤 도둑에게 오는 국자", 30000);
  const toldRap = thief.events.find(rapOf(thief, "thief"));
  await at(toldRap.t + firstHitMs - 1000);
  thief.play("drink");
  await allLand(thief, "drink_seated", "한 모금 마시던 도둑의 국자");
  const sip = thief.events.find((event) => event.kind === "played" && event.play === "drink" && event.id === thief.id);
  assert.ok(sip && sip.t > toldRap.t && sip.t < toldRap.t + firstHitMs, `그 한 모금은 사장님이 걸어오는 동안 시작됐다 ${JSON.stringify(sip)}`);
  await inHand(b, thief.id, "맞은 뒤 도둑의 캔");
  pass("한 모금 마시던 도둑의 국자: 일러바친 도둑이 캔을 입에 대도 두 대 다 머리에 떨어지고, 캔은 손에 남음");

  // Nor with a 건배. A bot with a can on A's other side does not eat; when the owner comes for it, it asks A
  // for a 건배, and A says yes a second before the ladle falls. The request outlives the start of the rap,
  // the two turn to clink, and the ladle still finds the head on the page of A and of B looking on.
  const slowpoke = await helper("느린 손님", BODY_A[1]);
  slowpoke.stand(vending.stand.at[0], vending.stand.at[2]);
  slowpoke.play("can");
  await slowpoke.until(() => slowpoke.me.hold === "can", "느린 손님의 캔");
  await slowpoke.sit(stoolA - 1);
  await inHand(b, slowpoke.id, "느린 손님의 캔");
  slowpoke.act("choose", { dish: "shoyu" });
  await sleep(150);
  slowpoke.act("order");
  await slowpoke.until(() => slowpoke.me.visit.phase === "served", "느린 손님의 라멘", 30000);
  for (const page of [a, b]) await watch(page);
  await slowpoke.until(() => slowpoke.events.some(rapOf(slowpoke, "slow")), "먹지 않는 봇에게 오는 국자", 30000);
  const slowRap = slowpoke.events.find(rapOf(slowpoke, "slow"));
  slowpoke.play("cheers", { target: a.guestId });
  const request = await until(a, () => window.__game.state.play.request, null, { what: "국자가 오는 중에 받은 건배 청", timeout: 5000 });
  await at(slowRap.t + firstHitMs - 1100);
  await game(a, (n) => window.__game.game.answer(n, true), request.n);
  await allLand(slowpoke, "cheers_seated", "건배하던 손님의 국자");
  const clink = slowpoke.events.find((event) => event.kind === "played" && event.play === "cheers" && event.id === slowpoke.id);
  assert.ok(clink && clink.t > slowRap.t && clink.t < slowRap.t + firstHitMs, `국자가 시작된 뒤에도 청은 살아 있었고, 떨어지기 전에 건배가 됐다 ${JSON.stringify(clink)}`);
  assert.equal((await state(a)).me.hold, "can");
  pass("건배하던 손님의 국자: 국자가 오는 중에 받은 건배로 몸을 돌려도 두 대 다 머리에 떨어짐");

  // 벤치에서 재촉하기: the cart fills, a bot sits on the bench, joins the line from there and shouts at A.
  // A bot has no page to walk it to its place in the line, so it stays on the bench while it waits.
  const filling = [slowpoke];
  for (const stool of [0, 4, 5]) {
    const bot = await helper(`자리 ${stool + 1}`);
    await bot.sit(stool);
    filling.push(bot);
  }
  const heckler = await helper("벤치의 재촉꾼");
  const [seat] = bench.seats;
  heckler.stand(seat.approach[0], seat.approach[2]);
  heckler.play("bench", { pick: 0 });
  await heckler.until(() => heckler.me.bench === 0, "벤치에 앉음");
  heckler.act("wait");
  await heckler.until(() => heckler.state.waiting.includes(heckler.id), "벤치에 앉은 채 줄 서기");
  for (const page of [a, b])
    await until(page, (id) => window.__game.state.actors.find((actor) => actor.id === id)?.settled === "sit_bench", heckler.id, {
      what: `벤치에 앉은 손님 (${page.label})`,
    });
  await sleep(1200);
  for (const page of [a, b]) await watch(page, { [heckler.id]: [seat.at[0], seat.at[2]] });
  heckler.play("heckle", { target: a.guestId, pick: 1 });
  for (const page of [a, b]) {
    const shout = await staged(page, "heckle", heckler.id, ["mark", "beats"], "벤치에서 외친 재촉");
    assert.equal(shout.notes.said?.text, heckleLines[1], `${page.label}: 고른 말이 뜬다`);
    await until(page, (id) => window.__join.layers[id]?.fist_shake && window.__game.state.actors.find((actor) => actor.id === id)?.layer === null, heckler.id, {
      what: `주먹을 내림 (${page.label})`,
    });
    const fist = (await seen(page)).layers[heckler.id].fist_shake;
    assert.deepEqual(
      [Object.keys(fist.settled), Object.keys(fist.bases)],
      [["sit_bench"], ["sit_bench"]],
      `${page.label}: 주먹은 벤치에 앉은 자세 위에 덧입혀진다 ${JSON.stringify(fist)}`,
    );
    assert.ok(fist.strayed < 0.12, `${page.label}: 재촉하는 동안 벤치의 제자리에 앉아 있다 (${fist.strayed.toFixed(2)} m)`);
  }
  assert.deepEqual([heckler.me.bench, heckler.state.waiting], [0, [heckler.id]], "재촉하고도 벤치에 앉아 줄의 자리를 지킨다");
  await until(a, (id) => window.__game.events.some((e) => e.kind === "played" && e.play === "heckle" && e.to === id), a.guestId, { what: "재촉을 들음" });
  // Nobody on the bench is a target: the shaker walks up to the bench and is turned down by the room.
  shaker.stand(seat.approach[0] - 0.5, seat.approach[2]);
  await shaker.until(() => Math.hypot(shaker.me.x - seat.approach[0], shaker.me.z - seat.approach[2]) < 1, "벤치 곁에 섬");
  shaker.play("shake", { target: heckler.id });
  await shaker.until(() => shaker.events.some((e) => e.kind === "refused" && e.play === "shake" && e.reason === "pose" && e.of === "them"), "벤치의 손님은 흔들 수 없음");
  await shot(b, "32-heckle-from-bench-desktop");
  pass("벤치에서 재촉하기: 줄에 자리가 있는 손님은 벤치에 앉은 채 주먹을 흔들며 외치고, 벤치의 손님은 흔들리지 않음");

  // A page nobody looks at. A bot crouches to the cat, B starts a photo and is hidden mid-countdown; meanwhile
  // the stroke ends and that bot walks off, and another takes a can and the other seat of the bench. Back, B
  // has its controls, took no picture, draws can and bench from the snapshot, and nobody is left by the cat.
  const stroker = await helper("고양이 곁의 봇");
  const beside = contract.world.play.catPerches[JOIN_RULES.cat - 1].pet.at;
  const [awayX, awayZ] = [0.5, 6];
  stroker.stand(beside[0], beside[2]);
  await stroker.until(() => Math.hypot(stroker.me.x - beside[0], stroker.me.z - beside[2]) < 0.1, "고양이 곁에 섬");
  await until(b, () => window.__game.game.play("photo"), null, { what: "B가 사진을 찍기 시작함", timeout: 15000 });
  await until(b, () => document.getElementById("game").classList.contains("shooting") && document.getElementById("count").textContent !== "", null, {
    what: "사진을 세는 중",
  });
  stroker.play("pet");
  await heardPlay(b, "played", "pet", stroker.id);
  await until(b, (id) => window.__game.state.actors.find((actor) => actor.id === id)?.settled === "crouch_idle", stroker.id, { what: "쪼그려 앉은 손님이 보임" });
  await setHidden(b, true);
  const late = await helper("늦게 온 봇");
  late.stand(vending.stand.at[0], vending.stand.at[2]);
  late.play("can");
  await late.until(() => late.me.hold === "can", "늦게 온 봇의 캔");
  late.stand(bench.seats[1].approach[0], bench.seats[1].approach[2]);
  late.play("bench", { pick: 1 });
  await late.until(() => late.me.bench === 1, "늦게 온 봇이 벤치에 앉음");
  for (const play of ["can", "bench"]) await heardPlay(b, "played", play, late.id);
  await sleep(4000);
  stroker.stand(awayX, awayZ);
  await stroker.until(() => Math.hypot(stroker.me.x - awayX, stroker.me.z - awayZ) < 0.1, "쓰다듬고 떠남");
  await until(b, (id) => window.__game.state.guests.some((guest) => guest.id === id && guest.z > 5), stroker.id, { what: "떠난 손님의 스냅숏" });
  await setHidden(b, false);
  // The stroke ended while nobody looked: its time is not counted from the first frame back.
  await sleep(400);
  const gone = await actorOn(b, stroker.id);
  assert.equal(gone.settled, null, `보지 않던 사이에 끝난 쓰다듬기는 돌아와서 이어지지 않는다 ${JSON.stringify(gone)}`);
  assert.ok(
    Math.hypot(gone.position[0] - awayX, gone.position[2] - awayZ) < 0.3 && gone.shot === null,
    `쓰다듬던 손님은 고양이 곁이 아니라 지금 서 있는 곳에 보인다 ${JSON.stringify(gone)}`,
  );
  await sleep(800);
  const back = await game(b, (id) => {
    const live = window.__game.state;
    return {
      shooting: document.getElementById("game").classList.contains("shooting"),
      count: document.getElementById("count").textContent,
      picture: !document.getElementById("picture").hidden,
      staged: live.play.staged.filter((item) => item.id === id).map((item) => item.play),
      shot: live.play.staged.findLast((item) => item.play === "photo")?.marks.some((mark) => mark.name === "shot") ?? false,
    };
  }, late.id);
  assert.deepEqual(
    back,
    { shooting: false, count: "", picture: false, staged: [], shot: false },
    "보지 않던 화면: 세다 만 사진은 찍지 않고 단추들이 돌아오며, 그동안의 캔과 벤치는 재생하지 않는다",
  );
  await inHand(b, late.id, "보지 않던 사이에 뽑은 캔");
  assert.equal((await actorOn(b, late.id)).settled, "sit_bench", "보지 않던 사이에 앉은 손님은 벤치에 앉아 있다");
  assert.equal((await canOn(b, late.id)).open, false);
  assert.ok(await b.locator("#side button").first().isVisible(), "사진 단추가 다시 보인다");
  pass("보지 않던 화면: 돌아오면 세다 만 사진은 없던 일이 되고, 그사이 뽑은 캔과 벤치에 앉은 손님은 스냅숏대로 보이며, 그사이 끝난 쓰다듬기의 손님은 고양이 곁에 남아 있지 않음");

  const errors = [a, b].flatMap((page) => [...page.errors, ...page.consoleErrors]);
  assert.deepEqual(errors, [], "국자와 골목이 만나는 동안 페이지와 콘솔 오류가 없어야 한다");
  for (const bot of helpers) bot.leave();
}

const desktop = { viewport: { width: 1440, height: 900 } };
const phone = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};


/**
 * 축제: the boards and the shrine, on a server of their own. A guest with a 소속 eats a bowl and puts
 * a review up from the bar; another browser sees the post-it on the cork and in the sheet. The
 * second bowl makes the bar's 후기 남기기 say so. The phone draws an omikuji, gets the same card
 * again, copies it, and the others see the bow; the phone hangs a wish the others see on the rack.
 */
async function festivalRound() {
  const base = await startServer({ ...RULES, cookMs: 2500 }).address();
  assert.ok(base, "축제 서버 주소를 읽지 못했다");
  const cart = "test-fest-" + Math.random().toString(36).slice(2, 8);
  const address = `${base}/?room=${cart}&weather=rain${software ? "&quality=low" : ""}`;
  const a = await openGuest("데스크톱 A (축제)", desktop, { address });
  const b = await openGuest("데스크톱 B (축제)", desktop, { address });
  const c = await openGuest("휴대폰 C (축제)", phone, { address });
  await c.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
  const { stoolX, stoolZ, festival: F } = contract.world;
  const fest = (page) => page.evaluate(() => window.__game.state.festival);
  const sheetOf = (page) =>
    page.evaluate(() => {
      const sheet = document.getElementById("sheet");
      return sheet.hidden ? null : { kind: sheet.dataset.kind, title: document.getElementById("sheet-title").textContent };
    });
  const atPlace = async (page, use) => {
    await teleport(page, use.at[0], use.at[2]);
    await game(page, (yaw) => window.__game.game.director.faceAlong(yaw), use.yaw);
    await settle(page);
  };
  /**
   * A few steps back from a place, looking `aside` radians off its thing `at`, so the thing stands
   * beside the guest's own body in the frame and not behind it.
   */
  const lookingAt = async (page, [x, , z], from, aside) => {
    await teleport(page, from[0], from[1]);
    await game(page, (yaw) => window.__game.game.director.faceAlong(yaw), Math.atan2(x - from[0], z - from[1]) + aside);
    await settle(page);
  };

  await enter(a, "하루", "a", 1, { aff: ["서울", "3"], shoot: "40-start-affiliation" });
  await enter(b, "동규", "c", 2);
  await enter(c, "민지", "d", 3, { shoot: "40-start-affiliation" });
  await everyoneSees("하루의 소속", (id) => {
    const guest = window.__game.state.guests.find((one) => one.id === id);
    return guest?.aff?.campus === "서울" && guest.aff.cls === 3;
  }, a.guestId);
  assert.equal((await state(b)).guests.find((guest) => guest.id === c.guestId).aff, undefined, "고르지 않은 손님은 소속이 없다");
  pass("시작 카드에서 고른 소속이 같은 포장마차의 모두에게 보인다");

  // A review: a bowl first, then the bar offers it.
  const stool = 2;
  await teleport(a, stoolX[stool], stoolZ + 0.7);
  await game(a, (index) => window.__game.act("sit", { stool: index }), stool);
  await until(a, (index) => window.__game.state.me.stool === index, stool, { what: "A 앉기" });
  await game(a, () => window.__game.game.festival.open("review"));
  await until(a, () => document.querySelector("#sheet .fest-locked:not([hidden])"), null, { what: "그릇 전의 후기 판" });
  assert.match(await a.locator("#sheet .fest-locked").innerText(), /한 그릇을 다 비우면/);
  await a.keyboard.press("Escape");
  const eatUp = async (page) => {
    await game(page, () => window.__game.act("order"));
    await until(page, () => window.__game.state.me.visit.phase === "served", null, { what: "라멘이 나옴", timeout: 40000 });
    await until(
      page,
      () => {
        if (window.__game.state.me.visit.phase === "finished" && !window.__game.state.actors.find((x) => x.id === window.__game.state.id)?.eating) return true;
        window.__game.act("eat");
        return false;
      },
      null,
      { what: "다 먹기", timeout: 60000 },
    );
  };
  await eatUp(a);
  await until(a, () => window.__game.state.me.bowls === 1, null, { what: "서버가 센 한 그릇" });
  await act(a, "후기 남기기").waitFor();
  await act(a, "후기 남기기").click();
  await until(a, () => document.getElementById("sheet").dataset.kind === "review" && !document.getElementById("sheet").hidden, null, { what: "후기 판 열림" });
  assert.match(await a.locator("#sheet .fest-badge").innerText(), /오늘 1그릇 비움/);
  await a.locator("#sheet .fest-write input[type=text]").fill("너무 맛있어서 두 그릇 먹었어요");
  await a.locator("#sheet .fest-write button[type=submit]").click();
  await toastSays(a, "후기를 붙였어요");
  const written = await until(a, () => window.__game.state.festival.notes.review[0], null, { what: "A의 후기" });
  assert.deepEqual([written.text, written.bowls, written.tag], ["너무 맛있어서 두 그릇 먹었어요", 1, "서울 3반"]);
  await a.keyboard.press("Escape");
  await until(a, () => ![...document.querySelectorAll("#help-actions button")].some((button) => button.dataset.act === "review"), null, {
    what: "남긴 그릇에는 더 권하지 않는다",
    timeout: 3000,
  });
  pass("한 그릇을 비운 손님이 도움말 상자의 후기 남기기로 후기를 붙이고, 후기에 서버가 센 그릇과 소속이 붙는다");

  // Another guest sees it on the cork and in the sheet, and can only read.
  await lookingAt(b, F.reviewBoard.rect.centre, [-1.6, 3.2], -0.5);
  await until(b, (id) => window.__game.state.festival.boards.review[0] === id, written.id, { what: "B의 후기 판에 붙은 쪽지" });
  await shot(b, "41-review-board-desktop");
  await atPlace(b, F.reviewBoard.use);
  await act(b, "맛집 후기").waitFor();
  await b.locator("#world").focus();
  await b.keyboard.press("KeyE");
  await until(b, () => document.getElementById("sheet").dataset.kind === "review" && !document.getElementById("sheet").hidden, null, { what: "B의 후기 판 열림" });
  await b.locator("#sheet .fest-note", { hasText: "너무 맛있어서 두 그릇 먹었어요" }).waitFor();
  assert.match(await b.locator("#sheet .fest-note").first().innerText(), /하루[\s\S]*서울 3반[\s\S]*1그릇/);
  assert.ok(await b.locator("#sheet .fest-write").isHidden(), "그릇을 비우지 않은 손님에게는 쓰는 칸이 없다");
  await shot(b, "42-review-sheet-desktop");
  await b.keyboard.press("Escape");
  await teleport(b, 1.6, 4.4);
  // Nearer the board than the takoyaki counter: at the counter the stall has the focus, and its key, kept on the screen, stands over the board.
  await lookingAt(c, F.reviewBoard.rect.centre, [-2.2, 3.1], -0.38);
  await until(c, (id) => window.__game.state.festival.boards.review[0] === id, written.id, { what: "C의 후기 판" });
  await shot(c, "41-review-board-phone");
  const tap = await game(c, () => window.__game.locate("place", { kind: "fest_review" }));
  assert.ok(tap?.onScreen, "후기 판이 화면에 보인다");
  await c.touchscreen.tap(tap.x, tap.y);
  await until(c, () => document.getElementById("sheet").dataset.kind === "review" && !document.getElementById("sheet").hidden, null, { what: "판을 눌러 연 후기 판" });
  await shot(c, "42-review-sheet-phone");
  await c.locator("#sheet-close").click();
  pass("다른 두 브라우저가 판의 포스트잇과 후기 판에서 같은 후기를 읽고, 판을 누르거나 E로 연다");

  // The second bowl: the bar says how many.
  await game(a, () => window.__game.act("again"));
  await until(a, () => window.__game.state.me.visit.phase === "menu", null, { what: "한 그릇 더" });
  await eatUp(a);
  await until(a, () => window.__game.state.me.bowls === 2, null, { what: "두 그릇째" });
  const second = act(a, "후기 남기기");
  await second.waitFor();
  assert.match(await second.innerText(), /오늘 2그릇째/);
  assert.ok(await second.evaluate((button) => button.classList.contains("festive")), "두 그릇째부터 눈에 띈다");
  await settle(a);
  await shot(a, "43-second-bowl-desktop");
  pass("두 그릇째에는 도움말 상자가 오늘 2그릇째 · 후기 남기기로 권한다");

  // 오미쿠지 on the phone: the box, a card, the same card again, the copy, the bow the others see.
  await atPlace(c, F.shrine.pray);
  await act(c, "오미쿠지 뽑기").waitFor();
  await useFocus(c, "오미쿠지 뽑기");
  await until(c, () => document.getElementById("sheet").dataset.kind === "omikuji" && !document.getElementById("sheet").hidden, null, { what: "오미쿠지 열림" });
  await c.getByRole("button", { name: "흔들어 뽑기" }).click();
  await c.locator(".omikuji-card:not([hidden])").waitFor();
  const card = await c.locator(".omikuji-card").innerText();
  assert.match(card, /(대길|중길|소길|말길|길|흉)/);
  assert.match(card, /행운의 메뉴[\s\S]*행운의 자리[\s\S]*번/);
  await shot(c, "44-omikuji-phone");
  await until(a, (id) => window.__game.events.some((e) => e.kind === "played" && e.play === "bow" && e.id === id), c.guestId, { what: "A가 C의 절을 봄" });
  await c.getByRole("button", { name: "다시 흔들기" }).click();
  await sleep(1400);
  assert.equal(await c.locator(".omikuji-card").innerText(), card, "다시 흔들어도 같은 카드");
  await c.locator(".omikuji-copy").click();
  await toastSays(c, "운세를 복사했어요");
  const copied = await c.evaluate(() => navigator.clipboard.readText());
  assert.ok(copied.startsWith("[밤비 라멘 오미쿠지]") && copied.includes(card.split("\n").find((line) => /길|흉/.test(line)).trim()), copied);
  await c.locator("#sheet-close").click();
  await c.reload();
  await enter(c, "민지", "d", 3);
  await atPlace(c, F.shrine.pray);
  await useFocus(c, "오미쿠지 뽑기");
  await c.locator(".omikuji-card:not([hidden])").waitFor();
  assert.equal(await c.locator(".omikuji-card").innerText(), card, "다시 들어와도 오늘의 카드는 같다");
  await c.locator("#sheet-close").click();
  await atPlace(a, F.shrine.pray).catch(() => {});
  pass("오미쿠지: 흔들면 카드가 나오고, 다시 흔들어도 다시 들어와도 같은 카드, 결과 복사, 다른 손님은 절하는 모습을 봄");

  // 소원 판: the phone hangs a wish, the desktop sees the plaque and the list.
  await atPlace(c, F.ema.use);
  await useFocus(c, "소원 걸기");
  await until(c, () => document.getElementById("sheet").dataset.kind === "ema" && !document.getElementById("sheet").hidden, null, { what: "소원 판 열림" });
  await c.locator("#sheet .fest-write input[type=text]").fill("싸피 수료하고 취업하게 해 주세요");
  await c.locator("#sheet .fest-write button[type=submit]").click();
  await toastSays(c, "소원을 걸었어요");
  await c.locator("#sheet .fest-note", { hasText: "싸피 수료하고" }).waitFor();
  await shot(c, "45-ema-sheet-phone");
  await c.locator("#sheet-close").click();
  const wish = await until(c, () => window.__game.state.festival.notes.ema[0], null, { what: "C의 소원" });
  await teleport(c, 1.6, 4.4);
  await lookingAt(b, [3.6, 0, 2.9], [3.9, 3.7], -0.6);
  await until(b, (id) => window.__game.state.festival.boards.ema[0] === id, wish.id, { what: "B의 에마 걸이에 걸린 소원" });
  await shot(b, "45-ema-rack-desktop");
  await atPlace(b, F.ema.use);
  await useFocus(b, "소원 걸기");
  await b.locator("#sheet .fest-note", { hasText: "싸피 수료하고 취업하게 해 주세요" }).waitFor();
  await shot(b, "45-ema-sheet-desktop");
  await b.locator("#sheet-close").click();
  const listed = await (await fetch(base + "/festival")).json();
  assert.deepEqual(
    [listed.boards.review.map((note) => note.text), listed.boards.ema.map((note) => note.text)],
    [["너무 맛있어서 두 그릇 먹었어요"], ["싸피 수료하고 취업하게 해 주세요"]],
    "GET /festival이 두 판을 돌려준다",
  );
  pass("소원 판: 휴대폰이 건 소원이 데스크톱의 에마 걸이와 소원 판에 보이고, GET /festival에도 있다");

  assert.deepEqual(guests.flatMap((page) => page.errors), [], "축제: 페이지 오류가 없어야 한다");
  assert.deepEqual(guests.flatMap((page) => page.consoleErrors), [], "축제: 콘솔 오류가 없어야 한다");
}

async function fireworksRound() {
  // A show of its own, a little more than a minute off, so the chip counts down before it.
  const start = Date.now() + 80000;
  const showMs = 45000;
  const base = await startServer({ ...RULES }, { FESTIVAL_SHOWS: JSON.stringify({ at: [start], ms: showMs }) }).address();
  assert.ok(base, "불꽃놀이 서버 주소를 읽지 못했다");
  const tail = `&weather=rain${software ? "&quality=low" : ""}`;
  const near = "fw-" + Math.random().toString(36).slice(2, 8);
  const far = "fw-" + Math.random().toString(36).slice(2, 8);
  const a = await openGuest("데스크톱 A (불꽃)", desktop, { address: `${base}/?room=${near}${tail}` });
  const b = await openGuest("데스크톱 B (불꽃)", desktop, { address: `${base}/?room=${near}${tail}` });
  const c = await openGuest("휴대폰 C (불꽃, 다른 포장마차)", phone, { address: `${base}/?room=${far}${tail}` });
  await Promise.all([
    enter(a, "하루", "a", 1, { aff: ["서울", "3"] }),
    enter(b, "동규", "c", 2, { aff: ["서울", "3"] }),
    enter(c, "민지", "d", 3),
  ]);
  const fw = (page) => page.evaluate(() => window.__game.state.fireworks);
  const pages = [a, b, c];
  const clock = new Date(start + 9 * HOUR).toISOString().slice(11, 16);

  for (const page of pages)
    await until(page, (at) => new RegExp(`^불꽃놀이 ${at} · (\\d+분 전|곧 시작)$`).test(window.__game.state.fireworks.chip ?? ""), clock, { what: "불꽃놀이 칩" });
  assert.equal((await fw(a)).launch, null, "시작 전에는 쏠 수 없다");
  await shot(a, "50-fireworks-soon-desktop");
  await shot(c, "50-fireworks-soon-phone");
  pass(`불꽃놀이 10분 전부터 칩이 "불꽃놀이 ${clock} · N분 전"으로 센다`);

  // A waits on a stool, B stands in the alley, C is in another cart.
  const stool = 2;
  await teleport(a, contract.world.stoolX[stool], contract.world.stoolZ + 0.7);
  await game(a, (index) => window.__game.act("sit", { stool: index }), stool);
  await until(a, (index) => window.__game.state.me.stool === index, stool, { what: "A 앉기" });
  for (const page of pages)
    await until(page, () => window.__game.state.fireworks.phase === "on" && window.__game.state.fireworks.burning > 0, null, {
      timeout: 120000,
      what: "불꽃놀이 시작",
    });
  const shows = await Promise.all(pages.map(fw));
  assert.deepEqual(shows.map((one) => one.show.start), [start, start, start], "모든 포장마차가 같은 불꽃놀이");
  const planned = shows.map((one) => one.planned);
  assert.ok(Math.max(...planned) - Math.min(...planned) <= 2, `같은 순간에 같은 불꽃까지 띄운다: ${planned}`);
  await toastSays(b, "불꽃놀이가 시작됐어요");
  await until(a, () => window.__game.state.fireworks.booms > 0, null, { what: "불꽃 소리" });
  pass("불꽃놀이가 서버 시계로 모든 포장마차에서 같은 순간에 시작하고, 같은 계획의 불꽃이 뜨고 소리가 난다");

  // 하늘 보기 from the stool, then A's firework.
  await a.locator(".fw-sky").click();
  await until(a, () => window.__game.state.camera === "sky", null, { what: "하늘 보기" });
  await a.locator(".fw-launch").click();
  await until(a, () => document.getElementById("sheet").dataset.kind === "fireworks" && !document.getElementById("sheet").hidden, null, { what: "불꽃 고르기" });
  assert.equal(await a.locator(".fw-preset").count(), 6);
  assert.match(await a.locator("#sheet .fest-lede").innerText(), /서울 3반/);
  await shot(a, "51-fireworks-picker-desktop");
  await a.locator('.fw-preset[data-preset="heart"]').click();
  await toastSays(a, "불꽃을 쏘아 올렸어요");
  for (const page of pages)
    await until(page, () => window.__game.state.fireworks.rows[0]?.tag === "서울 3반" && window.__game.state.fireworks.guests.length === 1, null, { what: "A의 불꽃" });
  await until(a, () => {
    const button = window.__game.state.fireworks.launch;
    return button?.disabled && button.label === "한 발 쐈어요";
  }, null, { what: "한 발 뒤에 닫힌 불꽃 쏘기" });
  await sleep(2200);
  await shot(a, "52-fireworks-sky-desktop");
  pass("자리에서 하늘 보기로 올려다보고, 고른 하트 불꽃이 소속을 달고 다른 포장마차까지 모두에게 뜨며, 한 발 뒤에는 버튼이 닫힌다");

  // B from the alley with the keyboard, C on the phone without a 소속.
  await b.locator("#world").focus();
  await b.keyboard.press("KeyB");
  await until(b, () => document.getElementById("sheet").dataset.kind === "fireworks" && !document.getElementById("sheet").hidden, null, { what: "B 불꽃 고르기" });
  await b.locator('.fw-preset[data-preset="hoshi"]').click();
  await c.locator(".fw-launch").tap();
  await c.locator('.fw-preset[data-preset="ring"]').tap();
  for (const page of pages)
    await until(page, () => window.__game.state.fireworks.guests.length === 3, null, { what: "세 발" });
  assert.deepEqual((await fw(c)).rows, [{ tag: "서울 3반", n: 2 }], "소속 없는 불꽃은 세지 않는다");
  await c.locator(".fw-sky").tap();
  await until(c, () => window.__game.state.camera === "sky", null, { what: "C 하늘 보기" });
  await sleep(2000);
  await shot(c, "52-fireworks-sky-phone");
  pass("골목에 선 손님은 B 키로, 다른 포장마차의 휴대폰은 눌러서 한 발씩 쏘고, 소속별로 센다");

  // The end: the winner on every page, and GET /festival keeps the day's tally.
  for (const page of pages)
    await until(page, () => window.__game.state.fireworks.chip === "이번 불꽃 1등: 서울 3반 (2발)", null, { timeout: showMs + 20000, what: "불꽃 1등" });
  await until(a, () => window.__game.state.camera === "seat", null, { what: "끝나면 하늘 보기를 거둔다" });
  await settle(a);
  await settle(c);
  await shot(a, "53-fireworks-winner-desktop");
  await shot(c, "53-fireworks-winner-phone");
  const board = (await (await fetch(base + "/festival")).json()).leaderboards.fireworks;
  assert.deepEqual(board.shows.map(({ start: at, launches, rows }) => [at, launches, rows]), [[start, 3, [{ tag: "서울 3반", n: 2 }]]]);
  pass("끝나면 모든 화면에 \"이번 불꽃 1등: 서울 3반 (2발)\"이 뜨고, GET /festival에 오늘의 집계가 남는다");

  assert.deepEqual(guests.flatMap((page) => page.errors), [], "불꽃놀이: 페이지 오류가 없어야 한다");
  assert.deepEqual(guests.flatMap((page) => page.consoleErrors), [], "불꽃놀이: 콘솔 오류가 없어야 한다");
}

/**
 * 금붕어 뜨기, on a server of its own that rests eight seconds between rounds. A desktop guest with a
 * 소속 opens the booth from the bar, catches a fish with the mouse by following it under the scoop,
 * tears the paper by stirring, and reads the result card with the class's rank; the others see the
 * guest crouch at the tub, the catch over their head and the board on the booth. The phone opens the
 * booth by tapping the tub, scoops by touch with the scoop riding above the finger, and its round
 * counts for the same class.
 */
async function goldfishRound() {
  const base = await startServer({ ...RULES, goldfishRestMs: 8000 }).address();
  assert.ok(base, "금붕어 서버 주소를 읽지 못했다");
  const cart = "gold-" + Math.random().toString(36).slice(2, 8);
  const address = `${base}/?room=${cart}&weather=rain${software ? "&quality=low" : ""}`;
  const a = await openGuest("데스크톱 A (금붕어)", desktop, { address });
  const b = await openGuest("데스크톱 B (금붕어)", desktop, { address });
  const c = await openGuest("휴대폰 C (금붕어)", phone, { address });
  for (const page of [a, c]) await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
  const { use, tub } = contract.world.festival.goldfish;
  const tubMiddle = [(tub.minX + tub.maxX) / 2, tub.y, (tub.minZ + tub.maxZ) / 2];
  const goldfish = (page) => page.evaluate(() => window.__game.state.festival.goldfish);
  const facing = async (page, from, at, aside = 0) => {
    await teleport(page, from[0], from[1]);
    await game(page, (yaw) => window.__game.game.director.faceAlong(yaw), Math.atan2(at[0] - from[0], at[2] - from[1]) + aside);
    await settle(page);
  };
  /** Presses the scoop into the water over a red fish, follows it under the paper and lifts. True when it came up. */
  async function scoopOne(page, press) {
    const before = await goldfish(page);
    const caught = (view) => Object.values(view.game.caught).reduce((sum, n) => sum + n, 0);
    const { water } = before.game;
    const middle = { x: (water.from.x + water.to.x) / 2, y: (water.from.y + water.to.y) / 2 };
    const fish = before.game.fish
      .filter((one) => one.kind === "red")
      .sort((p, q) => Math.hypot(p.x - middle.x, p.y - middle.y) - Math.hypot(q.x - middle.x, q.y - middle.y))[0];
    const where = async () => (await goldfish(page)).game.fish.find((one) => one.id === fish.id);
    let at = fish;
    await press.down(at.x, at.y);
    for (let t = 0; t < 14; t += 1) {
      await sleep(60);
      at = (await where()) ?? at;
      await press.move(at.x, at.y);
    }
    await press.up();
    await sleep(150);
    return caught(await goldfish(page)) > caught(before);
  }
  /** Stirs the scoop round fast until the paper tears. */
  async function stir(page, press) {
    const { water } = (await goldfish(page)).game;
    const middle = { x: (water.from.x + water.to.x) / 2, y: (water.from.y + water.to.y) / 2 };
    const r = Math.min(Math.abs(water.to.x - water.from.x), Math.abs(water.to.y - water.from.y)) * 0.3;
    await press.down(middle.x + r, middle.y);
    for (let n = 0; n < 400 && !(await goldfish(page)).game.torn; n += 1) await press.move(middle.x + Math.cos(n * 0.9) * r, middle.y + Math.sin(n * 0.9) * r);
    await press.up();
  }
  const mouse = (page) => ({
    down: async (x, y) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
    },
    move: (x, y) => page.mouse.move(x, y),
    up: () => page.mouse.up(),
  });
  /** A finger on the phone's screen. The scoop rides `finger` pixels above it, so the finger goes that far below the fish. */
  async function finger(page) {
    const cdp = await page.context().newCDPSession(page);
    const lift = (await goldfish(page)).game.finger;
    const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: y + lift }] });
    return { down: (x, y) => touch("touchStart", x, y), move: (x, y) => touch("touchMove", x, y), up: () => touch("touchEnd") };
  }

  await enter(a, "하루", "a", 1, { aff: ["서울", "3"] });
  await enter(b, "동규", "c", 2, { aff: ["대전", "1"] });
  await enter(c, "민지", "d", 3, { aff: ["서울", "3"] });
  assert.deepEqual((await goldfish(b)).sign, [], "아직 아무도 뜨지 않은 밤의 판");
  await facing(b, [-0.15, 18.2], tubMiddle, 0.12);
  await shot(b, "50-goldfish-booth-desktop");
  pass("금붕어 뜨기 부스에 오늘 밤 반 순위 판이 걸려 있고, 기록이 없으면 그렇게 적혀 있다");

  // A at the tub: the bar offers it, the sheet covers the screen.
  await teleport(a, use.at[0], use.at[2]);
  await game(a, (yaw) => window.__game.game.director.faceAlong(yaw), use.yaw);
  await act(a, "금붕어 뜨기").waitFor();
  await useFocus(a, "금붕어 뜨기");
  await until(a, () => document.getElementById("sheet").dataset.kind === "goldfish" && !document.getElementById("sheet").hidden, null, { what: "금붕어 창" });
  const box = await a.locator("#sheet").boundingBox();
  assert.ok(box.x <= 1 && box.y <= 1 && box.width >= 1439 && box.height >= 899, `금붕어 창은 화면을 다 덮는다: ${JSON.stringify(box)}`);
  await a.locator(".gf-intro").waitFor();
  await until(a, () => window.__game.state.festival.goldfish.game.fish.length >= 10, null, { what: "수조의 금붕어" });
  assert.equal((await goldfish(a)).game.turned, false, "넓은 화면에서는 수조를 옆으로 길게");
  await sleep(600);
  await a.screenshot({ path: `${out}51-goldfish-intro-desktop.jpg`, type: "jpeg", quality: 85 });
  await a.locator(".gf-start").click();
  await until(a, () => window.__game.state.festival.goldfish.phase === "play", null, { what: "판 시작" });
  for (const page of [b, c])
    await until(page, (id) => window.__game.state.actors.find((actor) => actor.id === id)?.settled === "crouch_idle", a.guestId, {
      what: `${page.label}가 쪼그려 앉은 A를 봄`,
    });
  await sleep(500);
  await shot(b, "52-goldfish-crouch-desktop");
  pass("수조 앞에서 그 위에 뜬 E로 금붕어 뜨기를 하면 수조가 화면을 다 덮고, 판을 시작하면 다른 손님들은 수조 앞에 쪼그려 앉은 모습을 본다");

  let scooped = 0;
  for (let n = 0; n < 8 && scooped < 1; n += 1) if (await scoopOne(a, mouse(a))) scooped += 1;
  assert.ok(scooped >= 1, "금붕어 밑에서 기다렸다 들어 올리면 뜬다");
  await sleep(200);
  await a.screenshot({ path: `${out}53-goldfish-play-desktop.jpg`, type: "jpeg", quality: 85 });
  await stir(a, mouse(a));
  await until(a, () => window.__game.state.festival.goldfish.phase === "over", null, { what: "찢어져 끝난 판" });
  const result = await until(a, () => {
    const seen = window.__game.state.festival.goldfish.result;
    return seen && !seen.waiting ? seen : null;
  }, null, { what: "서버가 센 결과" });
  assert.equal(result.why, "torn");
  assert.equal(result.rank, 1);
  const fish = Object.values(result.caught).reduce((sum, n) => sum + n, 0);
  assert.ok(fish >= 1);
  await a.locator(".gf-result .gf-rank", { hasText: "서울 3반 오늘 밤 1위" }).waitFor();
  assert.match(await a.locator(".gf-result .gf-end").innerText(), /찢어졌어요/);
  assert.match(await a.locator(".gf-result .gf-total").innerText(), new RegExp(`${fish}마리 · ${result.score}점`));
  await sleep(400);
  await a.screenshot({ path: `${out}54-goldfish-result-desktop.jpg`, type: "jpeg", quality: 85 });
  pass("휘저으면 포이가 찢어져 판이 끝나고, 결과 카드에 마릿수와 점수와 우리 반의 오늘 밤 순위가 나온다");

  const bubble = await until(b, (id) => window.__game.state.play.staged.findLast((item) => item.play === "goldfish_done" && item.id === id), a.guestId, { what: "B가 본 결과" });
  assert.equal(bubble.notes.said.text, `금붕어 ${fish}마리!`);
  await until(b, (id) => !window.__game.state.actors.find((actor) => actor.id === id)?.settled, a.guestId, { what: "결과 뒤에 일어선 A" });
  await until(b, (score) => JSON.stringify(window.__game.state.festival.goldfish.sign) === JSON.stringify([["서울", 3, score]]), result.score, { what: "B의 반 순위 판" });
  await shot(b, "55-goldfish-bubble-desktop");
  await facing(b, [-1.3, 19.2], [tub.minX + 0.15, 0, tub.maxZ + 0.25], 0.1);
  await shot(b, "55-goldfish-sign-desktop");
  const listed = await (await fetch(base + "/festival")).json();
  assert.deepEqual(listed.leaderboards.goldfish.classes.map((row) => [row.campus, row.cls, row.best, row.plays]), [["서울", 3, result.score, 1]]);
  assert.ok(!JSON.stringify(listed.leaderboards).includes("하루"), "순위에는 이름이 없다");
  pass("같은 포장마차의 손님은 A의 머리 위에 뜬 마릿수를 보고, 부스의 판과 GET /festival에 서울 3반이 오른다");

  const again = a.locator(".gf-again");
  const left = await a.evaluate(() => window.__game.state.festival.goldfish.next - window.__game.game.client.serverNow());
  if (left > 1500) {
    assert.ok(await again.isDisabled(), "한 판 더는 쉬는 시간 동안 잠겨 있다");
    assert.match(await again.innerText(), /한 판 더 \(\d+초\)/);
  }
  await a.locator(".gf-copy").click();
  await toastSays(a, "결과를 복사했어요");
  const copied = await a.evaluate(() => navigator.clipboard.readText());
  assert.ok(copied.startsWith("[밤비 라멘 금붕어 뜨기]") && copied.includes(`금붕어 ${fish}마리`) && copied.includes("서울 3반 오늘 밤 1위"), copied);
  await until(a, () => !document.querySelector(".gf-again").disabled, null, { what: "한 판 더가 풀림", timeout: 15000 });
  await again.click();
  await until(a, () => window.__game.state.festival.goldfish.phase === "play", null, { what: "두 번째 판" });
  await a.keyboard.press("KeyW");
  assert.equal((await goldfish(a)).phase, "play", "판 중에는 걷는 키가 손님을 수조에서 떼지 않는다");
  await a.keyboard.press("Escape");
  await until(a, () => document.getElementById("sheet").hidden, null, { what: "창 닫힘" });
  await until(b, (id) => window.__game.state.play.staged.filter((item) => item.play === "goldfish_done" && item.id === id).length === 2, a.guestId, { what: "닫아서 끝난 판도 센다" });
  pass("결과 복사, 쉬는 시간이 지나면 한 판 더, 판 중에 창을 닫으면 그때까지 뜬 것으로 끝난다");

  // C on the phone: taps the tub from up the alley, walks over, plays by touch.
  await facing(c, [-0.9, 18.4], tubMiddle, 0.2);
  await shot(c, "56-goldfish-booth-phone");
  const tap = await game(c, () => window.__game.locate("place", { kind: "fest_goldfish" }));
  assert.ok(tap?.onScreen, "수조가 화면에 보인다");
  await c.touchscreen.tap(tap.x, tap.y);
  await until(c, () => document.getElementById("sheet").dataset.kind === "goldfish" && !document.getElementById("sheet").hidden, null, { what: "수조를 눌러 연 금붕어 창", timeout: 20000 });
  await c.locator(".gf-intro").waitFor();
  assert.equal((await goldfish(c)).game.turned, true, "세로 화면에서는 수조를 세워 길게");
  await sleep(600);
  await c.screenshot({ path: `${out}51-goldfish-intro-phone.jpg`, type: "jpeg", quality: 85 });
  await c.locator(".gf-start").tap();
  await until(c, () => window.__game.state.festival.goldfish.phase === "play", null, { what: "C의 판 시작" });
  const touch = await finger(c);
  let touched = false;
  for (let n = 0; n < 10 && !touched; n += 1) touched = await scoopOne(c, touch);
  const stuck = touched ? null : await c.evaluate(() => { const g = window.__game.state.festival.goldfish; const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return JSON.stringify({ phase: g.phase, torn: g.game?.torn, paper: g.game?.paper, caught: g.game?.caught, left: g.game?.left, finger: g.game?.finger, top: top?.id || top?.className, fish: g.game?.fish?.length }); });
  assert.ok(touched, `손가락으로도 금붕어 밑에서 기다렸다 들어 올리면 뜬다 ${stuck}`);
  await sleep(200);
  await c.screenshot({ path: `${out}53-goldfish-play-phone.jpg`, type: "jpeg", quality: 85 });
  await stir(c, touch);
  const theirs = await until(c, () => {
    const seen = window.__game.state.festival.goldfish.result;
    return seen && !seen.waiting ? seen : null;
  }, null, { what: "C의 결과" });
  assert.equal(theirs.why, "torn");
  assert.equal(theirs.rank, 1, "같은 반의 기록");
  await sleep(400);
  await c.screenshot({ path: `${out}54-goldfish-result-phone.jpg`, type: "jpeg", quality: 85 });
  const after = await (await fetch(base + "/festival")).json();
  assert.equal(after.leaderboards.goldfish.classes[0].plays, 3, "서울 3반: A의 두 판과 C의 한 판");
  pass("휴대폰: 수조를 눌러 걸어가 열고, 손가락 위로 뜬 포이로 뜨고, 찢어지면 같은 반의 기록이 된다");

  assert.deepEqual(guests.flatMap((page) => page.errors), [], "금붕어: 페이지 오류가 없어야 한다");
  assert.deepEqual(guests.flatMap((page) => page.consoleErrors), [], "금붕어: 콘솔 오류가 없어야 한다");
}

/**
 * 타코야키, on a server of its own with a short griddle. A buys a tray at the stall: every browser
 * sees the vendor turn the balls and say so, B at the stall meanwhile is told to wait, and the tray
 * lands in A's hand with six balls for all three. A eats one (the first is always hot). Then bots
 * fill the stools, the phone joins the line and cannot leave it to buy, and A, outside the line,
 * feeds the phone a ball it accepts from its place in the line.
 */
async function takoyakiRound() {
  // The line's own asking is off: C keeps the first place for the whole round. A sitter stood up for C would
  // have the owner call C to the stool, and an unanswered call outranks the request C is to be shown (play/pick.js).
  const base = await startServer({ ...RULES, takoyakiMs: 2500, idleAskMs: HOUR }).address();
  assert.ok(base, "타코야키 서버 주소를 읽지 못했다");
  const cart = "tako-" + Math.random().toString(36).slice(2, 8);
  const address = `${base}/?room=${cart}&weather=rain${software ? "&quality=low" : ""}`;
  const a = await openGuest("데스크톱 A (타코야키)", desktop, { address });
  const b = await openGuest("데스크톱 B (타코야키)", desktop, { address });
  const c = await openGuest("휴대폰 C (타코야키)", phone, { address });
  await enter(a, "하루", "a", 1);
  await enter(b, "동규", "c", 2);
  await enter(c, "민지", "d", 3);
  const { customer } = contract.world.festival.takoyaki;
  /** B a few steps off, looking at A at the stall from the side. */
  const watchA = async () => {
    const from = [customer.at[0] + 1.7, customer.at[2] + 1.1];
    await teleport(b, from[0], from[1]);
    await game(b, (yaw) => window.__game.game.director.faceAlong(yaw), Math.atan2(customer.at[0] - from[0], customer.at[2] - 0.4 - from[1]) + 0.35);
    await settle(b);
  };
  await everyoneSees("도로를 바라보고 서 있는 가게 사람", () => window.__game.state.play.takoyaki?.vendor?.clip === "idle");

  await stand(a, customer.at[0], customer.at[2]);
  await barStatus(a, "타코야키 포장마차예요.");
  await shot(a, "50-takoyaki-stall-desktop");
  await useFocus(a, "타코야키 사기");
  await everyoneSees(
    "가게 사람이 A의 배를 굽는다",
    (id) => window.__game.state.play.takoyaki.vendor?.busy && window.__game.state.guests.find((guest) => guest.id === id)?.trayAt > 0,
    a.guestId,
  );
  await everyoneSees("가게 사람의 말", () => window.__game.state.play.takoyaki.vendor?.said === "네! 금방 구워 드릴게요~");
  await barStatus(a, "타코야키를 굽고 있어요.");
  await teleport(b, customer.at[0] + 0.45, customer.at[2] + 0.2);
  await barStatus(b, "앞 손님 타코야키를 굽는 중이에요.");
  assert.equal(await act(b, "타코야키 사기").count(), 0, "앞 손님 것을 굽는 동안에는 사기 버튼이 없다");
  await everyoneSees("A의 손에 여섯 알이 든 배", (id) => {
    const tray = window.__game.state.play.takoyaki.trays[id];
    return tray?.balls === 6 && tray.where === "hand";
  }, a.guestId);
  await act(b, "타코야키 사기").waitFor();
  await watchA();
  await shot(b, "51-takoyaki-handed-desktop");
  pass("타코야키 사기: 가게 사람이 철판을 돌리며 말하고, 기다리는 손님에게는 기다리라고 하고, 배가 모두의 화면에서 손에 들림");

  await act(a, "한 알 먹기").click();
  for (const page of [a, b, c]) {
    const staged = await stagedPlay(page, "takoyaki_eat", a.guestId, 2);
    assert.deepEqual(staged.notes.said, { text: "앗 뜨거!", tone: "shout" }, `${page.label}: 갓 구운 첫 알은 뜨겁다`);
  }
  await everyoneSees("한 알 줄어든 배", (id) => window.__game.state.play.takoyaki.trays[id]?.balls === 5, a.guestId);
  await shot(b, "52-takoyaki-hot-desktop");
  pass("한 알 먹기: 모두의 화면에서 배의 알이 줄고, 첫 알에 앗 뜨거!");

  const filling = await joinBots(base, cart, 6, "봇");
  bots.push(...filling);
  for (const [n, bot] of filling.entries()) await bot.sit(n);
  await teleport(c, 1.2, 4.4);
  await useFocus(c, "줄 서기");
  await standsAt([a, b, c], [c.guestId], [lineSlot(0).at], "C가 줄의 첫 자리에 섬");
  await game(c, () => window.__game.game.play("takoyaki"));
  await toastSays(c, "줄에 선 동안은 사러 갈 수 없어요. 줄 밖의 친구가 나눠 줄 수 있어요.");

  await stand(a, 1.25, 3.5);
  await pressOn(a, "body", c.guestId);
  await focusOn(a, c.guestId);
  await openWheel(a, c.guestId);
  await wheelDo(a, "나눠 주기");
  await toastSays(a, "민지 님께 타코야키를 하나 내밀었어요.");
  await until(c, () => !document.getElementById("ask").hidden, null, { what: "줄에 선 C에게 온 청" });
  assert.equal((await askOf(c)).line, "하루 님이 타코야키를 하나 먹여 준대요");
  await shot(c, "53-takoyaki-ask-phone");
  await c.locator("#ask").getByRole("button", { name: "받기" }).tap();
  for (const page of [a, b, c]) {
    await heardPlay(page, "played", "takoyaki_share", a.guestId);
    await until(page, ([from, to]) => {
      const staged = window.__game.state.play.staged.findLast((item) => item.play === "takoyaki_share" && item.id === from && item.to === to);
      return staged?.notes.said;
    }, [a.guestId, c.guestId], { what: `받은 손님의 반응 (${page.label})` });
  }
  await everyoneSees("또 한 알 줄어든 배", (id) => window.__game.state.play.takoyaki.trays[id]?.balls === 4, a.guestId);
  await teleport(b, -0.3, 5.3);
  await game(b, () => window.__game.game.director.faceAlong(2.75));
  await settle(b);
  assert.ok((await state(c)).waiting.includes(c.guestId), "받은 손님은 줄의 제자리에 그대로 있다");
  await standsAt([a, b, c], [c.guestId], [lineSlot(0).at], "받은 뒤에도 줄의 첫 자리");
  await shot(b, "54-takoyaki-shared-desktop");
  await shot(c, "54-takoyaki-shared-phone");
  pass("하나 나눠 주기: 줄 밖의 손님이 줄에 선 손님에게 청하고, 받으면 한 알이 그 입으로 가고, 받은 손님은 제자리를 지킴");

  assert.deepEqual(guests.flatMap((page) => page.errors), [], "타코야키: 페이지 오류가 없어야 한다");
  assert.deepEqual(guests.flatMap((page) => page.consoleErrors), [], "타코야키: 콘솔 오류가 없어야 한다");
}

/**
 * 공원. Past the alley's far end a side lane and a passage lead to the park, which a page reads only when
 * its own guest comes near. A walks there from the spawn. B does not see A there until B's own page has the
 * park: B walks to the end of the side lane, which is the alley's own model, and looks up the passage. C
 * never leaves the spawn. A and B end where they began.
 */
async function parkWalk(a, b, c) {
  const [fieldX, , fieldZ] = contract.world.park.spots.field;
  const [, lane, passage] = contract.world.sideLane.walk;
  const laneZ = (lane.minZ + lane.maxZ) / 2;
  // The east side of the passage, clear of the car stop in the middle of the gate.
  const passX = passage.maxX - 0.5;
  const parkFiles = (page) =>
    page.evaluate(() =>
      performance.getEntriesByType("resource").map((entry) => new URL(entry.name).pathname).filter((path) => /^\/models\/park(_low)?\.glb$/.test(path)),
    );
  const drawn = (page, id) => game(page, (guest) => window.__game.state.actors.find((actor) => actor.id === guest)?.shown, id);
  const walk = (page, route) => game(page, (points) => window.__game.game.loco.walkTo(points), route);
  const arrived = (page, x, z, what) =>
    until(
      page,
      ([px, pz]) => {
        const { pose, walking } = window.__game.state;
        return !walking && Math.hypot(pose.x - px, pose.z - pz) < 0.3;
      },
      [x, z],
      { timeout: 60000, what },
    );
  const home = new Map();
  for (const page of [a, b, c]) {
    home.set(page, (await state(page)).pose);
    assert.deepEqual(
      [(await state(page)).districts, await parkFiles(page)],
      [{ park: "out" }, []],
      `${page.label}: 처음 서는 곳에서는 공원을 읽지 않고, 청한 적도 없다`,
    );
  }

  await walk(a, [
    { x: 0.2, z: contract.world.alleyRun.maxZ - 1 },
    { x: 0.2, z: laneZ },
    { x: passX, z: laneZ },
    { x: passX, z: contract.world.park.rect.minZ + 1.8 },
    { x: fieldX, z: fieldZ },
  ]);
  const asked = await until(a, () => (window.__game.state.districts.park === "out" ? null : window.__game.state.pose), null, {
    what: "A가 골목 끝에 가까이 가면 공원을 읽기 시작",
  });
  assert.ok(
    asked.z > contract.world.spawnZ[1] && asked.z < contract.world.alleyRun.maxZ + 1,
    `공원은 처음 서는 곳을 지나 골목 끝에서 청한다: z ${asked.z}`,
  );
  const read = await until(a, () => (window.__game.state.districts.park === "in" ? window.__game.state.pose : null), null, {
    what: "A의 페이지에 공원이 들어옴",
  });
  assert.ok(read.z < contract.world.park.rect.minZ, `A가 샛길을 나서기 전에 공원이 서 있다: z ${read.z}`);
  await arrived(a, fieldX, fieldZ, "A가 공원 한가운데까지 걸어감");
  await until(a, ([x, z]) => Math.hypot(window.__game.state.me.x - x, window.__game.state.me.z - z) < 0.4, [fieldX, fieldZ], {
    what: "방도 A를 공원 한가운데에 둔다",
  });
  assert.equal((await parkFiles(a)).length, 1, "공원 모델은 한 번 받는다");
  assert.ok((await game(a, () => window.__game.stats().lights)).some((name) => name.startsWith("light_park_")), "공원의 등이 켜져 있다");
  await settle(a);
  await shot(a, "01-park-field-desktop");

  // B and C are still at the spawn: their pages have no park, and A, who stands where they have no ground, is not drawn.
  for (const page of [b, c]) {
    await until(
      page,
      ([id, x, z]) => {
        const actor = window.__game.state.actors.find((item) => item.id === id);
        return actor && Math.hypot(actor.position[0] - x, actor.position[2] - z) < 0.5;
      },
      [a.guestId, fieldX, fieldZ],
      { what: `${page.label}도 A가 공원에 있다는 것은 안다` },
    );
    assert.deepEqual(
      [(await state(page)).districts, await parkFiles(page), await drawn(page, a.guestId)],
      [{ park: "out" }, [], false],
      `${page.label}: 공원을 읽지 않은 페이지는 공원에 선 손님을 그리지 않는다`,
    );
  }

  await walk(b, [
    { x: -0.4, z: contract.world.alleyRun.maxZ - 1 },
    { x: -0.4, z: laneZ },
    { x: passX, z: laneZ },
  ]);
  await arrived(b, passX, laneZ, "B가 옆길 끝까지 걸어감");
  await until(b, () => window.__game.state.districts.park === "in", null, { what: "B의 페이지에도 공원이 들어옴" });
  await game(b, () => window.__game.game.director.faceAlong(0));
  await settle(b);
  await until(
    b,
    (id) => window.__game.state.actors.find((actor) => actor.id === id)?.shown && window.__game.locate("body", id)?.onScreen,
    a.guestId,
    { what: "샛길 쪽을 보면 B의 화면에 공원에 선 A가 보인다" },
  );
  const open = await game(
    b,
    (id) => {
      const live = window.__game.game;
      const eye = window.__game.engine.camera.position;
      const to = live.actors.get(id).headPosition(eye.clone()).sub(eye);
      const length = to.length();
      return live.world.physics.castRay(eye, to.normalize(), length) / length;
    },
    a.guestId,
  );
  assert.ok(open > 0.999, `B의 눈과 A 사이를 가로막는 벽이 없다: ${open}`);
  await shot(b, "01-park-from-lane-desktop");
  assert.deepEqual(
    [(await state(c)).districts, await parkFiles(c), await drawn(c, a.guestId), await drawn(c, b.guestId)],
    [{ park: "out" }, [], false, true],
    "골목에 남은 C는 공원을 읽지 않았고, 옆길에 선 B는 보고 공원에 선 A는 보지 않는다",
  );

  // Back down the alley the park is taken out again, and the two stand where they stood.
  for (const page of [a, b]) {
    await teleport(page, home.get(page).x, 12);
    await until(page, () => window.__game.state.districts.park === "out", null, { what: `${page.label}: 멀어지면 공원을 내려놓는다` });
    await stand(page, home.get(page).x, home.get(page).z);
    assert.deepEqual(
      [(await state(page)).districts, (await parkFiles(page)).length],
      [{ park: "out" }, 1],
      `${page.label}: 처음 서던 곳에서는 다시 읽지 않는다`,
    );
  }
  for (const page of [b, c]) await until(page, (id) => window.__game.state.actors.find((actor) => actor.id === id)?.shown, a.guestId, { what: "골목으로 돌아온 A는 다시 보인다" });
  pass("공원: 처음 서는 곳에서는 청하지 않던 공원을 골목 끝에서 읽고, A는 옆길과 샛길로 공원 한가운데까지 걸어가며, 공원을 읽지 않은 페이지는 A를 그리지 않고, 옆길 끝에 선 B는 샛길 너머로 A를 봄");
}

/**
 * 놀이터 놀이: has a page keep, from here on, every card of a moment it shows ("title · sub") and how high each
 * guest's body has been off the ground, as `window.__moments`.
 */
const watchMoments = (page) =>
  page.evaluate(() => {
    const seen = (window.__moments = { cards: [], high: {} });
    const card = document.getElementById("moment");
    new MutationObserver(() => {
      const text = `${document.getElementById("moment-title").textContent} · ${document.getElementById("moment-sub").textContent}`;
      if (!card.hidden && seen.cards.at(-1) !== text) seen.cards.push(text);
    }).observe(card, { childList: true, characterData: true, subtree: true, attributes: true });
    const measure = () => {
      for (const [id, actor] of window.__game.game?.actors ?? []) seen.high[id] = Math.max(seen.high[id] ?? 0, actor.rig.object.position.y);
      requestAnimationFrame(measure);
    };
    requestAnimationFrame(measure);
  });
/** Until a page has shown the card of a moment that reads `text` ("title · sub"). */
const carded = (page, text) => until(page, (wanted) => window.__moments.cards.includes(wanted), text, { what: `"${text}" 카드 (${page.label})` });
/** Until a page has drawn guest `id`'s body carried through the air (a whisk of vfx/gamefx.js), and has played `effects`. */
const whisked = (page, id, effects) =>
  until(page, ([guest, wanted]) => window.__moments.high[guest] > 1.2 && wanted.every((fx) => window.__game.state.stage.played.includes(fx)), [id, effects], { what: `${page.label}: 잡힌 손님이 공중으로 들려 감 (${effects})` });

/**
 * 놀이터 놀이: a guest sets off for (x, z) and jumps on the same frame, the way their own hand would (Space on a
 * desktop, the round button on a phone): a jump that carries them forward onto what they were making for.
 */
const leapTo = (page, x, z) =>
  page.evaluate(([tx, tz, thumb]) => {
    window.__game.walkTo(tx, tz);
    if (thumb) {
      const button = document.getElementById("jump");
      button.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 77, bubbles: true }));
      setTimeout(() => button.dispatchEvent(new PointerEvent("pointerup", { pointerId: 77, bubbles: true })), 320);
    } else {
      document.getElementById("world").focus();
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", bubbles: true }));
      setTimeout(() => window.dispatchEvent(new KeyboardEvent("keyup", { code: "Space", bubbles: true })), 320);
    }
  }, [x, z, isPhone(page)]);

/**
 * 놀이 방법: a guest who has been here before. Their browser has every game's card as read and every first-time
 * line as said (src/play/guide.js `readLearnt`), so nothing teaches itself to them. Before they enter.
 */
const seasoned = (page) =>
  page.evaluate(() => {
    const games = ["kankeri", "daruma", "keidoro", "beigoma"];
    const firsts = games.flatMap((kind) => ["fenced", "found", "freed", "caught", "call", "dash"].map((one) => `${kind}:${one}`));
    localStorage.setItem("ramen-guide", JSON.stringify({ cards: games, firsts }));
  });
/** Whether two boxes of a page lie over one another, by the ids of their elements; one that is not shown lies over nothing. */
const overlaps = (page, mine, others) =>
  page.evaluate(([own, rest]) => {
    const box = (id) => {
      const node = document.getElementById(id);
      if (!node || !(node.checkVisibility?.() ?? !node.hidden)) return null;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 ? rect : null;
    };
    const p = box(own);
    return p ? rest.filter((id) => { const q = box(id); return q && p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom; }) : null;
  }, [mine, others]);

/**
 * 놀이터 놀이의 몸짓: the buttons a thumb presses on a phone (the dash and the shouts), which of them are shown, and
 * whether any lies over another control (the stick, the jump button, the band, the buttons at the side and the
 * top, the help box), is smaller than a thumb (44 px) or runs off the screen.
 */
const thumbs = (page) =>
  page.evaluate(() => {
    const mine = ["dash", "call-0", "call-1"];
    const boxes = Object.fromEntries([...mine, "jump", "stick", "side", "playground", "top", "talk", "help"].map((id) => [id, document.getElementById(id)]).filter(([, node]) => node && (node.checkVisibility?.() ?? !node.hidden)).map(([id, node]) => [id, node.getBoundingClientRect()]).filter(([, box]) => box.width > 0 && box.height > 0));
    const over = (p, q) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;
    const ids = Object.keys(boxes);
    const shown = ids.filter((id) => mine.includes(id));
    return {
      shown,
      out: shown.flatMap((a) => ids.filter((b) => b !== a && (!mine.includes(b) || a < b) && over(boxes[a], boxes[b])).map((b) => `${a}+${b}`)),
      small: shown.filter((id) => Math.min(boxes[id].width, boxes[id].height) < 44),
      inside: shown.every((id) => boxes[id].left >= 0 && boxes[id].right <= innerWidth && boxes[id].top >= 0 && boxes[id].bottom <= innerHeight),
    };
  });

/** 공원 in a cart of its own, for RAMEN_ONLY=park. */
async function parkRound() {
  const base = await startServer(RULES).address();
  assert.ok(base, "공원 서버 주소를 읽지 못했다");
  const address = `${base}/?room=park-${Math.random().toString(36).slice(2, 8)}&weather=rain${software ? "&quality=low" : ""}`;
  const a = await openGuest("데스크톱 A (공원)", desktop, { address });
  await enter(a, "동규", "a", 0);
  const b = await openGuest("데스크톱 B (공원)", desktop, { address });
  await enter(b, "하루", "b", 1);
  const c = await openGuest("휴대폰 C (공원)", phone, { address });
  await enter(c, "민지", "d", 2);
  await everyoneSees("손님 세 명", () => window.__game.state.guests.length === 3);
  await parkWalk(a, b, c);
  assert.deepEqual(guests.flatMap((page) => page.errors), [], "공원: 페이지 오류가 없어야 한다");
  assert.deepEqual(guests.flatMap((page) => page.consoleErrors), [], "공원: 콘솔 오류가 없어야 한다");
}

/**
 * 깡통차기 (shared/kankeri.js) in a cart of its own: three guests on the park's field. Whoever the room
 * picks as 술래, the round goes the same way: the count on a dark screen, a hider behind the shrubs whom
 * the 술래 is offered nothing over, a find in the open and the race back to the can won, the pen, a kick
 * that frees the caught guest and sets the 술래 counting again, and both caught for the result.
 */
async function kankeriRound() {
  const base = await startServer(KANKERI_RULES).address();
  assert.ok(base, "깡통차기 서버 주소를 읽지 못했다");
  const address = `${base}/?room=kankeri-${Math.random().toString(36).slice(2, 8)}&weather=rain${software ? "&quality=low" : ""}`;
  const a = await openGuest("데스크톱 A (깡통차기)", desktop, { address });
  await seasoned(a);
  await enter(a, "동규", "a", 0);
  const b = await openGuest("데스크톱 B (깡통차기)", desktop, { address });
  await seasoned(b);
  await enter(b, "하루", "b", 1);
  const c = await openGuest("휴대폰 C (깡통차기)", phone, { address });
  await seasoned(c);
  await enter(c, "민지", "d", 2);
  const all = [a, b, c];
  await everyoneSees("손님 세 명", () => window.__game.state.guests.length === 3);

  const { circle, pen, ground } = contract.world.park.kankeri;
  const post = { x: circle.x, z: circle.z - 0.55 };
  /** Until a page draws the game's chalk on the ground: the marks `ids`, and `id` in `colour` when one is named. */
  const lit = (page, ids, what, [id, colour] = []) =>
    until(page, ([wanted, one, hex]) => wanted.every((mark) => window.__game.state.marks.find((drawn) => drawn.id === mark)?.level > 0.15) && (!one || window.__game.state.marks.find((drawn) => drawn.id === one).colour === hex), [ids, id ?? null, colour ?? null], { what: `${page.label}: ${what}` });
  const canHome = [circle.x, 0.135, circle.z];
  const at = (dx, dz) => [circle.x + dx, circle.z + dz];
  const toward = ([x, z], [tx, tz]) => Math.atan2(tx - x, tz - z);
  const kind = (page) => (isPhone(page) ? "phone" : "desktop");
  /** Puts a guest somewhere on the field, turned (and their camera with them) to look at `target`. */
  const put = async (page, spot, target = [circle.x, circle.z]) => {
    const yaw = toward(spot, target);
    await game(page, ([x, z, turn]) => window.__game.teleport(x, z, turn), [...spot, yaw]);
    await game(page, (turn) => window.__game.game.director.faceAlong(turn), yaw);
    await until(page, ([x, z]) => Math.hypot(window.__game.state.me.x - x, window.__game.state.me.z - z) < 0.4, spot, { what: `${page.label}: 방이 아는 자리` });
  };
  /** Turns a guest where they stand. */
  const face = async (page, target) => {
    const { pose } = await state(page);
    const yaw = toward([pose.x, pose.z], target);
    await game(page, ([x, z, turn]) => window.__game.teleport(x, z, turn), [pose.x, pose.z, yaw]);
    await game(page, (turn) => window.__game.game.director.faceAlong(turn), yaw);
  };
  const watch = (page) =>
    page.evaluate(() => {
      const seen = (window.__kankeri = { toasts: [] });
      const node = document.getElementById("toast");
      new MutationObserver(() => {
        if (node.classList.contains("show") && seen.toasts.at(-1) !== node.textContent) seen.toasts.push(node.textContent);
      }).observe(node, { childList: true, characterData: true, subtree: true, attributes: true });
    });
  const toasted = (page, text) => until(page, (wanted) => window.__kankeri.toasts.includes(wanted), text, { what: `"${text}" (${page.label})` });
  const phase = (name, what) => everyoneSees(what, (wanted) => window.__game.state.game?.phase === wanted, name);
  const banner = (page) =>
    page.evaluate(() => {
      const node = document.getElementById("playground");
      const dark = document.getElementById("dark");
      return {
        shown: !node.hidden,
        result: node.classList.contains("result"),
        title: document.getElementById("playground-title").textContent,
        detail: document.getElementById("playground-detail").textContent,
        step: document.getElementById("playground-step").textContent,
        time: document.getElementById("playground-time").textContent,
        dark: !dark.hidden && getComputedStyle(dark).display !== "none",
        count: document.getElementById("dark-count").textContent,
        line: document.getElementById("dark-line").textContent,
      };
    });
  const badgeOf = (page, id) => game(page, (guest) => window.__game.state.actors.find((actor) => actor.id === guest)?.badge ?? null, id);
  const theCan = (page) => game(page, () => window.__game.state.litter.find((can) => can.id === "kick_can") ?? null);
  const inPen = ({ x, z }) => x >= pen.minX && x <= pen.maxX && z >= pen.minZ && z <= pen.maxZ;
  for (const page of all) await watch(page);
  for (const page of all) await watchMoments(page);

  // 1. The can in its circle, and the key over it.
  await put(a, at(0, 1.7));
  await put(b, at(1.7, 0.3));
  await put(c, at(-1.7, 0.3));
  for (const page of all) {
    await until(page, () => window.__game.state.districts.park === "in", null, { what: `${page.label}: 공원이 들어옴`, timeout: 60000 });
    const can = await until(page, () => window.__game.state.litter.find((item) => item.id === "kick_can"), null, { what: `${page.label}: 운동장의 깡통` });
    assert.deepEqual([can.at, can.state, can.resting], [canHome, "free", true], `${page.label}: 깡통은 원 한가운데 서 있다`);
  }
  await act(a, "깡통차기").waitFor();
  await settle(a);
  await settle(c);
  await shot(a, "40-kankeri-circle-desktop");
  await shot(c, "40-kankeri-circle-phone");
  assert.equal((await state(a)).game, null, "아직 놀이가 없다");
  assert.deepEqual((await state(b)).marks, [], "놀이가 없으면 땅은 그대로다");

  // 2. The gathering: A opens it, the others are told and join with the same key, and A starts it.
  await useFocus(a, "깡통차기");
  await phase("gathering", "모으는 중");
  await toasted(a, "깡통차기를 열었어요. 친구가 모이면 시작을 누르세요.");
  await toasted(b, "동규 님이 공원에서 깡통차기를 열었어요. 운동장 원에서 E를 누르면 껴요.");
  await toasted(c, "동규 님이 공원에서 깡통차기를 열었어요. 운동장 원의 깡통을 누르면 껴요.");
  // The ground says a game is on, to the guest who opened it and to the two who have not joined: the circle and the pen are lit.
  for (const page of all) await lit(page, ["circle", "pen"], "모으는 동안 원과 우리가 땅에서 빛남");
  await act(b, "끼기").waitFor();
  await until(b, () => /^깡통차기 · 1명$/.test(document.getElementById("playground-title").textContent), null, { what: "B가 모으는 중인 놀이를 본다" });
  await shot(b, "41-kankeri-gathering-desktop");
  await shot(c, "41-kankeri-gathering-phone");
  await useFocus(b, "끼기");
  await toasted(b, "깡통차기에 꼈어요 · 2명");
  await useFocus(c, "끼기");
  await toasted(a, "민지 님이 깡통차기에 꼈어요 · 3명");
  await everyoneSees("세 명이 낌", () => window.__game.state.game?.players.length === 3);
  for (const page of all) assert.equal(await until(page, (id) => window.__game.state.actors.find((actor) => actor.id === id)?.badge, b.guestId, { what: "낀 손님의 표시" }), "참가");
  assert.equal(await act(b, "끼기").count(), 0, "이미 낀 손님에게는 키가 없다");

  // 2b. 나가기 on the banner: the phone taps it, a desktop presses X, the others see the roster shrink, and both join again.
  const leaveKey = (page) => page.locator("#playground-leave");
  const rosterIs = (count, what) => everyoneSees(what, (wanted) => document.getElementById("playground-title").textContent === wanted, `깡통차기 · ${count}명`);
  for (const page of all) await leaveKey(page).waitFor();
  // On the phone the key is a thumb's size, on the screen, and on top of nothing else a thumb presses.
  const thumb = await c.evaluate(() => {
    const box = (node) => node.getBoundingClientRect();
    const key = box(document.getElementById("playground-leave"));
    const others = [...document.querySelectorAll("#stick, #jump, #help, #prompt, #talk, #side, #top, #audio, #invite")].filter((node) => node.checkVisibility?.() ?? !node.hidden);
    const over = others.filter((node) => { const r = box(node); return r.width > 0 && r.left < key.right && key.left < r.right && r.top < key.bottom && key.top < r.bottom; }).map((node) => node.id);
    const hit = document.elementFromPoint(key.left + key.width / 2, key.top + key.height / 2);
    return { height: Math.round(key.height), inside: key.left >= 0 && key.right <= innerWidth && key.top >= 0 && key.bottom <= innerHeight, over, hit: hit?.closest("button")?.id ?? null, text: document.getElementById("playground-leave").innerText.trim() };
  });
  assert.deepEqual(thumb, { height: thumb.height, inside: true, over: [], hit: "playground-leave", text: "나가기" }, "휴대폰의 나가기는 다른 버튼과 겹치지 않는다");
  assert.ok(thumb.height >= 40, `휴대폰의 나가기는 엄지로 누를 만하다: ${thumb.height}px`);
  await shot(c, "41-kankeri-leave-phone");
  await leaveKey(c).tap();
  await toasted(c, "깡통차기에서 빠졌어요.");
  await toasted(a, "민지 님이 깡통차기에서 빠졌어요.");
  await rosterIs(2, "휴대폰 C가 나가 둘이 남음");
  assert.deepEqual((await state(a)).game.players, [a.guestId, b.guestId]);
  for (const page of all) assert.equal(await until(page, (id) => (window.__game.state.actors.find((actor) => actor.id === id)?.badge ?? null) === null, c.guestId, { what: `${page.label}: 나간 손님의 표시가 사라짐` }), true);
  assert.equal(await leaveKey(c).isVisible(), false, "나간 손님에게는 나가기가 없다");
  assert.equal((await banner(c)).detail, "원에서 끼면 같이 해요", "나간 손님은 구경하는 손님의 띠를 본다");
  await b.locator("#world").focus();
  await b.keyboard.press("KeyX");
  await toasted(b, "깡통차기에서 빠졌어요.");
  await rosterIs(1, "데스크톱 B가 X로 나가 연 손님만 남음");
  const hostKey = (page) => page.locator("#playground-host");
  const hostSays = (page) => hostKey(page).locator("span").textContent();
  /** The roster of a page's band: each chip's name and whether it wears the host's crown. */
  const chips = (page) => page.evaluate(() => [...document.querySelectorAll("#playground-roster .chip")].map((chip) => [chip.querySelector("span").textContent, Boolean(chip.querySelector("em"))]));
  assert.equal(await act(a, "시작").count(), 0, "혼자 남은 손님은 시작하지 못한다");
  assert.deepEqual([await hostKey(a).isVisible(), (await banner(a)).step], [false, "한 명 더 끼면 시작할 수 있어요"], "띠에도 시작이 없고, 까닭을 읽는다");
  await sleep(plays.kankeri.cooldownMs + 200);
  await useFocus(b, "끼기");
  await rosterIs(2, "B가 다시 낌");
  await shot(a, "41-kankeri-leave-desktop");
  pass("깡통차기 나가기: 휴대폰은 띠의 나가기를 눌러, 데스크톱은 X로 빠지고, 남은 손님은 줄어든 명단을 보고, 다시 낀다");

  // 2c. Nothing starts by itself: the band counts down to no start and says who starts it. A, whose game it is, has 시작; B reads A's name; C, who has not joined again, reads how to join.
  await hostKey(a).waitFor();
  await until(b, () => document.getElementById("playground-step").textContent === "동규 님이 시작하면 벌어져요", null, { what: "B가 누가 시작하는지 읽는다" });
  assert.deepEqual([(await banner(a)).step, (await banner(a)).time, await hostSays(a), await hostKey(b).isVisible(), (await banner(c)).detail], ["친구가 모이면 시작을 누르세요", "", "시작", false, "원에서 끼면 같이 해요"]);
  for (const page of all) assert.deepEqual(await chips(page), [["동규", true], ["하루", false]], `${page.label}: 명단의 연 손님`);
  await shot(a, "41-kankeri-host-desktop");
  await shot(b, "41-kankeri-joined-desktop");
  await shot(c, "41-kankeri-passer-phone");
  // A starts it with the key over the can: three seconds on it begins, and both who are in it read the count. C is a second late.
  // The same key a moment after joining is not taken as a start (the kind's own pause): a guest takes longer than that.
  await sleep(plays.kankeri.cooldownMs + 200);
  await useFocus(a, "시작");
  await until(b, () => document.getElementById("playground-detail").textContent === "곧 시작해요" && /^[123]$/.test(document.getElementById("count").textContent), null, { what: "B가 시작을 세는 숫자를 본다" });
  await until(a, () => document.getElementById("playground-detail").textContent === "곧 시작해요" && document.getElementById("playground-host").hidden, null, { what: "세는 동안 A에게는 시작 키가 없다" });
  await phase("counting", "C 없이 시작");
  assert.deepEqual((await state(a)).game.players, [a.guestId, b.guestId]);
  await until(c, () => document.getElementById("playground-title").textContent === "깡통차기 진행 중", null, { what: "못 낀 C는 구경하는 띠를 본다" });
  assert.equal(await act(c, "끼기").count(), 0, "못 낀 손님에게는 끼는 키가 없다");
  // 응원: the guest who stands by has one thing to do. A thumb on it claps, shouts 와아! and is heard from there; nothing of the game changes, and it rests three seconds.
  await until(c, () => !document.getElementById("call-0").hidden && document.getElementById("call-0").querySelector("b")?.textContent === "응원", null, { what: "구경하는 휴대폰의 응원 버튼" });
  const watching = await thumbs(c);
  assert.deepEqual([watching.shown, watching.out, watching.small, watching.inside], [["call-0"], [], [], true], `휴대폰: 응원 버튼은 하나이고 다른 것과 겹치지 않는다 ${JSON.stringify(watching)}`);
  assert.equal(await c.locator("#dash").isVisible(), false, "구경하는 손님에게는 대시가 없다");
  assert.equal(await c.locator("#playground-hint").textContent(), "응원으로 힘을 보태요", "구경하는 손님의 띠가 할 일을 말한다");
  await c.locator("#call-0").tap();
  for (const page of all) await until(page, (id) => window.__game.events.some((event) => event.kind === "game" && event.what === "call" && event.call === "cheer" && event.id === id), c.guestId, { what: `${page.label}: 응원을 들음` });
  for (const page of [a, b]) await until(page, (id) => window.__game.state.stage.played.includes("clap") && window.__game.state.actors.find((actor) => actor.id === id)?.layer === "clap", c.guestId, { what: `${page.label}: 응원하는 손님이 박수를 친다` });
  assert.deepEqual([(await state(a)).game.phase, (await state(a)).game.players], ["counting", [a.guestId, b.guestId]], "응원은 판에 아무 일도 일으키지 않는다");
  await until(c, () => document.getElementById("call-0").classList.contains("wait"), null, { what: "응원한 버튼이 쉰다" });
  await shot(c, "41-kankeri-cheer-phone");
  pass("깡통차기 응원: 못 끼고 구경하는 휴대폰의 응원 버튼을 누르면 박수를 치고, 낀 손님들이 그것을 보고 들음");
  // 다시 모으기: only A has it, also behind shut eyes; one press asks, the second calls the game back to its gathering with the same two in it.
  await hostKey(a).waitFor();
  assert.deepEqual([await hostSays(a), await hostKey(b).isVisible(), await hostKey(c).isVisible()], ["다시 모으기", false, false]);
  await a.locator("#world").focus();
  await a.keyboard.press("KeyZ");
  assert.equal(await hostSays(a), "한 번 더");
  await shot(a, "41-kankeri-regather-ask-desktop");
  assert.equal((await state(a)).game.phase, "counting", "한 번 누른 것으로는 접히지 않는다");
  await a.keyboard.press("KeyZ");
  await phase("gathering", "다시 모으는 중");
  await carded(a, "다시 모아요 · 판을 접었어요 · 못 낀 친구를 기다려요");
  await carded(b, "다시 모아요 · 동규 님이 판을 접었어요 · 못 낀 친구를 기다려요");
  await toasted(c, "동규 님이 공원에서 깡통차기를 다시 모아요. 운동장 원의 깡통을 누르면 껴요.");
  const regathered = (await state(b)).game;
  assert.deepEqual([regathered.players, regathered.by, regathered.it ?? null, regathered.caught ?? null], [[a.guestId, b.guestId], a.guestId, null, null], "같은 손님, 같은 연 손님, 술래는 없다");
  for (const page of [a, b]) {
    await until(page, () => document.getElementById("dark").hidden, null, { what: `${page.label}: 감았던 눈이 떠짐` });
    assert.equal(await badgeOf(page, page.guestId), "참가", `${page.label}: 다시 참가`);
  }
  await useFocus(c, "끼기");
  await rosterIs(3, "못 꼈던 C가 낌");
  await shot(c, "41-kankeri-regathered-phone");
  // This time A starts it with 시작 on the band, and the phone reads the count too.
  await hostKey(a).click();
  await until(c, () => /^[123]$/.test(document.getElementById("count").textContent), null, { what: "휴대폰이 시작을 세는 숫자를 본다" });
  pass("깡통차기 다시 모으기: 못 낀 C를 두고 시작한 판을 연 손님 A가 Z 두 번으로 접고, C가 낀 뒤 띠의 시작으로 다시 시작한다");
  await phase("counting", "술래가 세는 중");
  const begun = (await state(a)).game;
  assert.ok(all.some((page) => page.guestId === begun.it), "술래는 낀 손님 가운데 하나다");
  const seeker = all.find((page) => page.guestId === begun.it);
  const [first, second] = all.filter((page) => page !== seeker);
  pass(`깡통차기 모으기: A가 열고 B와 C(휴대폰)가 끼고 A가 시작, 술래는 ${seeker.guestName}`);

  // 3. The count: the 술래's screen is dark and their feet stay at the can; the others see the count and run.
  // The start is a card over the middle of the screen, who is 술래 on it, and not a toast as well.
  await carded(seeker, "내가 술래! · 눈을 감고 열을 세요");
  await carded(first, `술래는 ${seeker.guestName}! · 숨으세요!`);
  assert.deepEqual((await first.evaluate(() => window.__kankeri.toasts)).filter((text) => text.includes("술래")), [], "카드가 말한 일은 알림으로 또 뜨지 않는다");
  const counting = await until(seeker, () => !document.getElementById("dark").hidden && /^[1-7]$/.test(document.getElementById("dark-count").textContent), null, { what: "술래의 어두운 화면과 세는 숫자" }).then(() => banner(seeker));
  assert.deepEqual([counting.dark, counting.line, counting.title], [true, "눈을 감고 열을 세요.", "눈을 감고 세는 중"]);
  const shut = await seeker.evaluate(() => {
    const key = document.getElementById("playground-leave");
    const { left, top, width, height } = key.getBoundingClientRect();
    return [document.elementFromPoint(left + width / 2, top + height / 2)?.closest("button")?.id ?? null, ["title", "step", "hint", "roster", "time"].filter((part) => document.getElementById(`playground-${part}`).checkVisibility())];
  });
  assert.deepEqual(shut, ["playground-leave", []], "눈을 감은 술래의 화면에는 띠의 글 없이 나가기만 남는다");
  // A game that runs cannot be come back to: one press only asks.
  await leaveKey(first).click();
  await until(first, () => document.getElementById("playground-leave").innerText.includes("한 번 더"), null, { what: "벌어진 판의 나가기는 한 번 더 묻는다" });
  assert.equal((await state(first)).game.players.length, 3, "한 번 누른 것으로는 빠지지 않는다");
  const veil = await seeker.evaluate(() => {
    const dark = document.getElementById("dark").getBoundingClientRect();
    return [Math.round(dark.width) === innerWidth, Math.round(dark.height) === innerHeight, getComputedStyle(document.getElementById("dark")).backgroundColor];
  });
  assert.deepEqual(veil, [true, true, "rgb(4, 5, 10)"], "어둠은 화면 전체를 덮는다");
  await shot(seeker, `42-kankeri-count-${kind(seeker)}`);
  await game(seeker, ([x, z]) => window.__game.walkTo(x, z), at(4, 3));
  await sleep(900);
  const still = (await state(seeker)).pose;
  assert.ok(Math.hypot(still.x - post.x, still.z - post.z) < 0.05, `세는 동안 술래는 깡통 곁에 서 있다 (${still.x}, ${still.z})`);
  const hiding = await banner(first);
  assert.deepEqual([hiding.dark, hiding.title, hiding.step, hiding.detail, /^[1-7]$/.test(hiding.time)], [false, `술래 ${seeker.guestName} 님이 세는 중`, "숨으세요!", "잡힘 0/2", true], "숨는 손님도 세는 숫자를 보고, 할 일을 띠에서 읽는다");
  for (const page of all) assert.equal(await badgeOf(page, seeker.guestId), "술래", `${page.label}: 술래의 이름표`);
  // Every player is marked for the whole game: the word and the colour of their side on the tag, and a ring of that colour under their feet.
  const marked = (page, id, what) => until(page, (guest) => { const mark = window.__game.state.actors.find((actor) => actor.id === guest)?.mark; return mark?.ring && mark; }, id, { what: `${page.label}: ${what}` });
  for (const page of all) {
    assert.deepEqual(await marked(page, seeker.guestId, "술래 발밑의 고리"), { side: "it", ring: true });
    assert.deepEqual([await marked(page, first.guestId, "숨는 손님 발밑의 고리"), await badgeOf(page, first.guestId)], [{ side: "run", ring: true }, "숨는 중"], `${page.label}: 숨는 손님도 표시를 단다`);
  }
  const roster = await first.evaluate(() => [...document.querySelectorAll("#playground-roster .chip")].map((chip) => [[...chip.childNodes].filter((node) => node.nodeName !== "EM").map((node) => node.textContent).join(""), chip.classList.contains("me")]));
  assert.deepEqual(roster, [[`술래${seeker.guestName}`, false], [first.guestName, true], [second.guestName, false]], "띠의 명단: 술래부터, 내 이름에는 테두리");
  await lit(first, ["circle", "pen"], "술래가 세는 동안 원이 술래의 색", ["circle", "#ff5340"]);
  const [hideX, , hideZ] = contract.world.park.hides.behindShrubsSouth;
  await put(first, at(4, -2));
  await put(second, [hideX, hideZ]);
  await shot(first, `42-kankeri-hide-${kind(first)}`);
  await phase("hunting", "술래가 찾으러 감");
  // On the phone the band is the one place its guest reads: the help box is away, and the band, the card of the hunt, the stick and 점프 lie clear of one another.
  await c.locator("#moment.on").waitFor();
  // The card has punched in and stands still.
  await sleep(500);
  const laid = await c.evaluate(() => {
    const shown = (id) => {
      const node = document.getElementById(id);
      if (!node || !(node.checkVisibility?.() ?? !node.hidden)) return null;
      const box = node.getBoundingClientRect();
      return box.width > 0 && box.height > 0 ? box : null;
    };
    const over = (p, q) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;
    const ids = ["playground", "moment", "help", "stick", "jump", "side", "top"];
    const out = ids.flatMap((one, n) => ids.slice(n + 1).filter((other) => shown(one) && shown(other) && over(shown(one), shown(other))).map((other) => `${one}+${other}`));
    const size = (id) => parseFloat(getComputedStyle(document.getElementById(id)).fontSize);
    return { out, card: shown("moment") !== null, help: shown("help") !== null, type: [size("playground-title") >= 20, size("playground-step") >= 16, size("playground-time") >= 34, size("moment-title") >= 32, size("moment-sub") >= 18] };
  });
  assert.deepEqual(laid, { out: [], card: true, help: false, type: [true, true, true, true, true] }, "휴대폰: 띠와 카드, 조이스틱, 점프가 겹치지 않고 도움말 상자는 비켜 있으며, 띠와 카드의 글은 멀리서도 읽힌다");
  await until(seeker, () => document.getElementById("dark").hidden, null, { what: "술래의 화면이 다시 밝아짐" });
  await carded(seeker, "찾으러 간다! · 숨은 친구를 찾아요");
  await carded(first, "술래가 온다! · 들키지 않게 숨어요");
  const big = await a.evaluate(() => ["moment-title", "moment-sub"].map((id) => parseFloat(getComputedStyle(document.getElementById(id)).fontSize)));
  assert.ok(big[0] >= 44 && big[1] >= 18, `데스크톱: 카드의 글은 멀리서도 읽힌다 ${big}`);
  pass("깡통차기 세기: 술래의 화면은 어둡고 발은 깡통 곁에 묶여 있으며, 모두가 세는 숫자를 봄");

  // 3b. The field has an edge: a hider who makes for the alley stops at the park's gate, on their own page and in the room, and their band says why.
  await put(first, [8, ground.minZ + 1.2], [8, ground.minZ - 4]);
  await game(first, ([x, z]) => window.__game.walkTo(x, z), [8, ground.minZ - 4]);
  await until(first, () => document.getElementById("playground-hint").textContent === "놀이 중에는 공원 밖으로 나갈 수 없어요", null, { what: "문턱에서 멈춘 손님의 띠가 까닭을 말함" });
  await sleep(900);
  const fenced = await state(first);
  assert.ok(fenced.pose.z >= ground.minZ - 0.01 && fenced.me.z >= ground.minZ - 0.01, `숨는 손님은 공원 밖으로 걸어 나가지 못한다 ${JSON.stringify([fenced.pose.z, fenced.me.z])}`);
  if (isPhone(first)) await shot(first, "42-kankeri-fenced-phone");
  await game(first, () => window.__game.game.loco.stop());
  await put(first, at(4, -2));
  await until(first, () => document.getElementById("playground-hint").textContent !== "놀이 중에는 공원 밖으로 나갈 수 없어요", null, { what: "문턱을 떠나면 띠가 할 일로 돌아옴" });
  pass("깡통차기 울타리: 숨는 손님은 공원 문턱에서 멈추고, 띠가 까닭을 말함");

  // 4. A hider behind the shrubs is within reach and gives nothing away: no key over them, no name tag.
  await put(seeker, [19.9, 41.3], [hideX, hideZ]);
  await sleep(1500);
  const blind = await game(seeker, (id) => ({ focus: window.__game.state.focus?.id ?? null, tag: window.__game.game.actors.get(id).tagBox, mark: window.__game.game.actors.get(id).mark }), second.guestId);
  assert.deepEqual(blind, { focus: null, tag: null, mark: { side: "run", ring: false } }, "덤불 뒤에 숨은 손님 위에는 이름표도 없고, 발밑의 고리도 없다");
  assert.deepEqual(await marked(first, second.guestId, "같은 편의 화면"), { side: "run", ring: true }, "숨은 손님끼리는 서로의 고리를 본다");
  // The 술래 looks straight at where the hider is, from well within reach, for longer than a call takes: with the shrubs between, nothing fills and nobody is called.
  await sleep(KANKERI_RULES.kankeriAimMs + 600);
  assert.deepEqual([(await state(seeker)).stage.aim, (await state(seeker)).game.aim ?? null, (await state(seeker)).game.phase], [null, null, "hunting"], "가려진 손님은 바라봐도 불리지 않는다");

  // 5. A find in the open: no key. The 술래 looks at the hider, a ring fills round them on every screen, and that is the call. Then the race back to the can won: the hider goes to the pen.
  await put(seeker, at(2, -1), at(4, -2));
  await until(seeker, () => window.__game.state.stage.aim > 0.15, null, { what: "술래가 바라보는 손님 둘레의 고리가 찬다" });
  assert.equal(await seeker.locator("#prompt").getByRole("button").count(), 0, "숨은 손님 위에는 누를 것이 뜨지 않는다");
  await until(first, (id) => window.__game.state.game?.aim?.id === id && window.__game.state.stage.aim > 0, first.guestId, { what: "보이는 손님도 제 둘레의 고리를 본다" });
  assert.equal(await first.locator("#playground-step").textContent(), "술래가 보고 있어요!", "술래의 눈이 닿은 손님의 띠");
  await shot(seeker, `43-kankeri-find-${kind(seeker)}`);
  await shot(first, `43-kankeri-aimed-${kind(first)}`);
  await phase("racing", "술래가 바라본 끝에 부름");
  await until(seeker, () => window.__game.state.stage.aim === null, null, { what: "부르고 나면 고리가 사라진다" });
  assert.deepEqual([(await state(first)).game.found, (await state(first)).game.caught], [[first.guestId], []], "부른 것만으로는 잡히지 않는다");
  await carded(first, "들켰다! 깡통으로! · 술래보다 먼저 차면 살아요");
  await carded(seeker, `${first.guestName} 찾았다! · 깡통으로 달려가 밟아요`);
  await carded(second, `${first.guestName} 들켰다! · 지금 깡통을 차면 살릴 수 있어요`);
  for (const page of all) await until(page, () => window.__game.state.stage.played.includes("bang"), null, { what: `${page.label}: 들킨 손님 위의 느낌표` });
  assert.equal(await until(second, (id) => window.__game.state.actors.find((actor) => actor.id === id)?.badge, first.guestId, { what: "들킨 손님의 표시" }), "들킴");
  await until(seeker, (wanted) => document.getElementById("playground-hint").textContent === wanted, "깡통에 부딪히면 밟아요. 뛰어올라 내려서면 더 세게!", { timeout: 15000, what: "술래의 띠는 몸으로 할 일을 말한다" });
  // The 술래 walks back into the can: the body on it is the foot on it. Nothing is pressed.
  await game(seeker, ([x, z]) => window.__game.walkTo(x, z), at(0.3, -0.3));
  await everyoneSees("잡힘", (id) => window.__game.state.game?.caught.includes(id) && window.__game.state.game.phase === "hunting", first.guestId);
  await carded(first, "잡혔다! · 친구가 깡통을 차 주면 풀려나요");
  await carded(seeker, `잡았다! · ${first.guestName} · 깡통 밟았다`);
  await carded(second, `${first.guestName} 잡혔다! · 깡통을 차면 풀려나요`);
  // The caught guest does not blink into the pen: on every page the 술래 stamps on the can and the body is carried there through the air.
  for (const page of all) await whisked(page, first.guestId, ["stomp", "whisk"]);
  await until(first, ([minX, maxX, minZ, maxZ]) => {
    const { pose } = window.__game.state;
    return pose.x >= minX && pose.x <= maxX && pose.z >= minZ && pose.z <= maxZ;
  }, [pen.minX, pen.maxX, pen.minZ, pen.maxZ], { what: "잡힌 손님이 우리에 섬" });
  await game(first, ([x, z]) => window.__game.walkTo(x, z), at(5, 0));
  await sleep(1500);
  const penned = await state(first);
  assert.ok(inPen(penned.pose) && inPen(penned.me), `잡힌 손님은 우리 밖으로 걸어 나가지 못한다 ${JSON.stringify([penned.pose.x, penned.pose.z])}`);
  await game(first, () => window.__game.game.loco.stop());
  for (const page of all) assert.equal(await until(page, (id) => window.__game.state.actors.find((actor) => actor.id === id)?.badge === "잡힘" && "잡힘", first.guestId, { what: "잡힌 손님의 표시" }), "잡힘");
  assert.equal((await banner(first)).detail, "잡힘 1/2");
  // The 술래 looks at the pen from beside the circle, their camera turned a little so their own back does not hide it.
  await put(seeker, at(2.6, 1.3), [pen.minX + 0.3, pen.minZ + 0.6]);
  await game(seeker, (turn) => window.__game.game.director.faceAlong(turn), toward(at(2.6, 1.3), [pen.minX + 0.3, pen.minZ + 0.6]) - 0.45);
  await settle(seeker);
  await shot(seeker, `44-kankeri-pen-${kind(seeker)}`);
  await shot(first, `44-kankeri-caught-${kind(first)}`);
  pass("깡통차기 찾기: 덤불 뒤의 손님은 드러나지 않고, 부른 손님은 술래가 깡통을 밟아야 잡혀 우리에 서며, 우리 밖으로 나가지 못함");

  // 6. The other hider kicks the can out of the circle: the caught guest is free and the 술래 counts again.
  await put(seeker, at(5, 3));
  await put(second, at(-1.3, 0));
  await game(second, ([x, z]) => window.__game.walkTo(x, z), at(2.8, 0));
  await phase("recount", "깡통이 원 밖으로 차임");
  const freed = (await state(first)).game;
  assert.deepEqual([freed.caught, freed.found], [[], []], "잡힌 손님이 풀려난다");
  await carded(second, "깡! · 모두 풀려났어요");
  await carded(first, `풀려났다! · ${second.guestName} 님이 깡통을 찼어요 · 달아나요!`);
  await carded(seeker, "깡통이 차였다! · 원에서 다섯을 다시 세요");
  for (const page of all) await until(page, () => ["burst", "hop"].every((fx) => window.__game.state.stage.played.includes(fx)), null, { what: `${page.label}: 깡통과 우리가 터지고 풀려난 손님이 뜀` });
  const again = await until(seeker, () => !document.getElementById("dark").hidden && /^[1-5]$/.test(document.getElementById("dark-count").textContent), null, { what: "술래가 다시 셈" }).then(() => banner(seeker));
  assert.equal(again.line, "깡통이 차였어요. 다섯을 다시 세요.");
  const back = (await state(seeker)).pose;
  assert.ok(Math.hypot(back.x - post.x, back.z - post.z) < 0.05, "술래는 원으로 돌아와 있다");
  await shot(seeker, `45-kankeri-recount-${kind(seeker)}`);
  await shot(first, `45-kankeri-freed-${kind(first)}`);
  for (const page of all) assert.equal(await until(page, (id) => window.__game.state.actors.find((actor) => actor.id === id)?.badge === "숨는 중" && "숨는 중", first.guestId, { what: "풀려난 손님의 표시가 숨는 중으로 돌아옴" }), "숨는 중");
  // The two hiders stand on opposite sides of the can, so the 술래 turns to each in turn.
  await put(first, at(-3.5, 1.5));
  await phase("hunting", "다시 찾으러 감");
  for (const page of all) {
    const can = await until(page, ([x, y, z]) => {
      const item = window.__game.state.litter.find((entry) => entry.id === "kick_can");
      return item.resting && Math.hypot(item.at[0] - x, item.at[1] - y, item.at[2] - z) < 0.01 && item;
    }, canHome, { what: `${page.label}: 깡통이 원으로 돌아와 섬` });
    assert.equal(can.state, "free");
  }
  pass("깡통차기 차기: 잡히지 않은 손님이 깡통을 원 밖으로 차면 잡힌 손님이 풀려나고, 술래는 어두운 화면에서 다시 세며, 깡통은 원으로 돌아옴");

  // 7. Both called out and caught, one after the other: the result on all three screens, and then no game.
  // The first from a step off the can, and the 술래 jumps onto it: a stomp out of the air, told with more of a bang. The second from beside the can: the body is on it already, and the call is the catch.
  for (const [n, hider] of [first, second].entries()) {
    const { pose } = await state(hider);
    if (n === 0) await put(seeker, at(0, -1.4), [pose.x, pose.z]);
    else await face(seeker, [pose.x, pose.z]);
    await everyoneSees("부름", (id) => window.__game.state.game?.found.includes(id) || window.__game.state.game?.caught.includes(id), hider.guestId);
    if (n === 0) {
      assert.deepEqual((await state(seeker)).game.caught, [], "깡통에서 한 걸음 반 떨어져서는 부른 것만으로 잡히지 않는다");
      await leapTo(seeker, circle.x, circle.z);
    }
    await everyoneSees("잡힘", (id) => window.__game.state.game?.caught.includes(id), hider.guestId);
    if (n === 0) {
      for (const page of all) await until(page, () => window.__game.events.some((event) => event.kind === "game" && event.what === "caught" && event.perfect) && window.__game.state.stage.played.includes("slam"), null, { what: `${page.label}: 뛰어올라 내려선 완벽한 밟기` });
      await carded(seeker, `완벽한 밟기! · ${hider.guestName} · 깡통 밟았다`);
      await game(seeker, () => window.__game.game.loco.stop());
      await put(seeker, at(0, -0.55), at(0, 0));
    }
  }
  await phase("over", "끝");
  // The result is a scene. Its card is the largest a game shows, and on the phone it lies clear of the band and the thumbs.
  await c.locator("#moment.result.on").waitFor();
  await sleep(500);
  const ended = await c.evaluate(() => {
    const shown = (id) => {
      const node = document.getElementById(id);
      if (!node || !(node.checkVisibility?.() ?? !node.hidden)) return null;
      const box = node.getBoundingClientRect();
      return box.width > 0 && box.height > 0 ? box : null;
    };
    const over = (p, q) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;
    const ids = ["playground", "moment", "stick", "jump", "side", "top"];
    const card = shown("moment");
    return {
      out: ids.flatMap((one, n) => ids.slice(n + 1).filter((other) => shown(one) && shown(other) && over(shown(one), shown(other))).map((other) => `${one}+${other}`)),
      inside: card.left >= 0 && card.right <= innerWidth,
      big: parseFloat(getComputedStyle(document.getElementById("moment-title")).fontSize) >= 40,
    };
  });
  assert.deepEqual(ended, { out: [], inside: true, big: true }, "휴대폰: 결과의 카드는 화면 안에서 크게 뜨고 띠, 조이스틱, 점프와 겹치지 않는다");
  for (const page of all) await shot(page, `46-kankeri-result-${page === seeker ? "it" : "hider"}-${kind(page)}`);
  for (const page of all) {
    const result = await until(page, () => document.getElementById("playground").classList.contains("result"), null, { what: `${page.label}: 결과` }).then(() => banner(page));
    assert.deepEqual(
      [result.shown, result.title, result.detail, result.time, result.dark],
      [true, page === seeker ? "술래의 승리!" : `술래 ${seeker.guestName} 님의 승리!`, "깡통차기 · 모두 잡혔어요", "", false],
      `${page.label}: 결과`,
    );
    await carded(page, `술래의 승리! · 모두 잡혔어요 · ${page === seeker ? "이겼어요" : "졌어요"}`);
    // Nobody's mark vanishes: the winner wears 승리 in gold with a gold ring, the caught keep 잡힘, and the band lists them in that order.
    assert.equal(await until(page, (id) => window.__game.state.actors.find((actor) => actor.id === id)?.badge === "승리" && "승리", seeker.guestId, { what: `${page.label}: 이긴 술래의 표시` }), "승리");
    if (page !== seeker) assert.deepEqual(await marked(page, seeker.guestId, "이긴 술래 발밑의 금색 고리"), { side: "win", ring: true });
    assert.equal(await badgeOf(page, first.guestId), "잡힘", `${page.label}: 진 손님은 마지막 역할을 단다`);
    const chips = await page.evaluate(() => [...document.querySelectorAll("#playground-roster .chip")].map((chip) => [[...chip.childNodes].filter((node) => node.nodeName !== "EM").map((node) => node.textContent).join(""), chip.classList.contains("dim")]));
    assert.deepEqual(chips.map(([text, dim]) => [text.replace(/^(승리|잡힘|술래)/, ""), dim]).sort(), [[seeker.guestName, false], [first.guestName, true], [second.guestName, true]].sort(), `${page.label}: 결과의 명단`);
    assert.equal(chips[0][0], `승리${seeker.guestName}`, `${page.label}: 명단은 이긴 손님부터`);
    // 한 판 더 is A's, whose game it is; the others read who can press it.
    if (page === a) assert.equal(await hostSays(a), "한 판 더", "연 손님의 결과 띠에는 한 판 더가 있다");
    else assert.deepEqual([await hostKey(page).isVisible(), await page.locator("#playground-hint").textContent()], [false, "동규 님이 한 판 더 모을 수 있어요"], `${page.label}: 누가 한 판 더 모을 수 있는지 읽는다`);
    await until(page, () => ["cheer", "hop"].every((fx) => window.__game.state.stage.played.includes(fx)), null, { what: `${page.label}: 이긴 술래가 기뻐 뛰고 우리의 손님이 뛰어나옴` });
    await lit(page, ["circle", "pen"], "결과가 떠 있는 동안 땅의 표시는 금색", ["circle", "#ffb224"]);
  }
  // Whoever was in the pen is let out with the result: they walk off across the field.
  await game(first, ([x, z]) => window.__game.walkTo(x, z), at(5, 0));
  await until(first, ([minX, maxX, minZ, maxZ]) => {
    const { pose } = window.__game.state;
    return !(pose.x >= minX && pose.x <= maxX && pose.z >= minZ && pose.z <= maxZ);
  }, [pen.minX, pen.maxX, pen.minZ, pen.maxZ], { what: "결과가 뜨면 잡혔던 손님이 우리에서 걸어 나옴" });
  await everyoneSees("놀이가 사라짐", () => window.__game.state.game === null);
  for (const page of all) {
    await until(page, () => document.getElementById("playground").hidden, null, { what: "결과가 내려감" });
    assert.equal(await badgeOf(page, seeker.guestId), null);
  }
  await put(first, at(0, 1.7));
  await act(first, "깡통차기").waitFor();
  assert.deepEqual(guests.flatMap((page) => page.errors), [], "깡통차기: 페이지 오류가 없어야 한다");
  assert.deepEqual(guests.flatMap((page) => page.consoleErrors), [], "깡통차기: 콘솔 오류가 없어야 한다");
  for (const page of all) await until(page, () => window.__game.state.marks.length === 0, null, { what: `${page.label}: 놀이가 끝나면 땅의 표시도 사라짐` });
  pass("깡통차기 결과: 모두 잡히면 세 화면에 술래의 승리가 큰 카드로 뜨고, 이긴 술래는 금색 승리를 달고 뛰며 잡힌 손님은 우리에서 풀려나고, 잠시 뒤 놀이가 사라져 누구든 다시 열 수 있음");
}

/**
 * だるまさんが転んだ (shared/daruma.js) in a cart of its own: three guests at the park's north lamp. Whoever
 * the room picks as 술래, the round goes the same way: a runner left in front of the line is stood on it, the
 * 술래 chants on a dark screen with their back to the field and every other page sees that back, the 술래's
 * key turns them and every page sees them turn, the runner who walks under their eyes goes to the box, and
 * the other one reaches the post in the next chant and wins it.
 */
async function darumaRound() {
  const base = await startServer(DARUMA_RULES).address();
  assert.ok(base, "다루마상 서버 주소를 읽지 못했다");
  const address = `${base}/?room=daruma-${Math.random().toString(36).slice(2, 8)}&weather=rain${software ? "&quality=low" : ""}`;
  const a = await openGuest("데스크톱 A (다루마상)", desktop, { address });
  await seasoned(a);
  await enter(a, "동규", "a", 0);
  const b = await openGuest("데스크톱 B (다루마상)", desktop, { address });
  await seasoned(b);
  await enter(b, "하루", "b", 1);
  const c = await openGuest("휴대폰 C (다루마상)", phone, { address });
  await seasoned(c);
  await enter(c, "민지", "d", 2);
  const all = [a, b, c];
  await everyoneSees("손님 세 명", () => window.__game.state.guests.length === 3);

  const { post, stand, line, box } = contract.world.park.daruma;
  const { circle } = contract.world.park.kankeri;
  const NAME = "다루마상가 코론다";
  const by = (dx, dz) => [stand.x + dx, stand.z + dz];
  const toward = ([x, z], [tx, tz]) => Math.atan2(tx - x, tz - z);
  const kind = (page) => (isPhone(page) ? "phone" : "desktop");
  const put = async (page, spot, target = [post.x, post.z]) => {
    const yaw = toward(spot, target);
    await game(page, ([x, z, turn]) => window.__game.teleport(x, z, turn), [...spot, yaw]);
    await game(page, (turn) => window.__game.game.director.faceAlong(turn), yaw);
    await until(page, ([x, z]) => Math.hypot(window.__game.state.me.x - x, window.__game.state.me.z - z) < 0.4, spot, { what: `${page.label}: 방이 아는 자리` });
  };
  const watch = (page) =>
    page.evaluate(() => {
      const seen = (window.__daruma = { toasts: [] });
      const node = document.getElementById("toast");
      new MutationObserver(() => {
        if (node.classList.contains("show") && seen.toasts.at(-1) !== node.textContent) seen.toasts.push(node.textContent);
      }).observe(node, { childList: true, characterData: true, subtree: true, attributes: true });
    });
  const toasted = (page, text) => until(page, (wanted) => window.__daruma.toasts.includes(wanted), text, { what: `"${text}" (${page.label})` });
  const phase = (name, what) => everyoneSees(what, (wanted) => window.__game.state.game?.phase === wanted, name);
  const banner = (page) =>
    page.evaluate(() => {
      const node = document.getElementById("playground");
      const dark = document.getElementById("dark");
      return {
        shown: !node.hidden,
        result: node.classList.contains("result"),
        title: document.getElementById("playground-title").textContent,
        detail: document.getElementById("playground-detail").textContent,
        step: document.getElementById("playground-step").textContent,
        time: document.getElementById("playground-time").textContent,
        dark: !dark.hidden && getComputedStyle(dark).display !== "none",
        words: dark.classList.contains("words"),
        count: document.getElementById("dark-count").textContent,
        line: document.getElementById("dark-line").textContent,
      };
    });
  const badgeOf = (page, id) => game(page, (guest) => window.__game.state.actors.find((actor) => actor.id === guest)?.badge ?? null, id);
  /** Waits until the body of guest `id`, as `page` draws it, is turned to `yaw`. */
  const faces = (page, id, yaw, what) => until(page, ([guest, want]) => {
    const drawn = window.__game.state.actors.find((actor) => actor.id === guest)?.yaw;
    return drawn !== undefined && Math.abs(Math.atan2(Math.sin(drawn - want), Math.cos(drawn - want))) < 0.2;
  }, [id, yaw], { what: `${page.label}: ${what}` });
  const inBox = ({ x, z }) => x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ;
  /** The controls of a phone that lie over one another, as "a+b": the game's prompt and banner against what a thumb presses. */
  const clashes = (page) =>
    page.evaluate(() => {
      const shown = (id) => {
        const node = document.getElementById(id);
        if (!node || !(node.checkVisibility?.() ?? !node.hidden)) return null;
        const box = node.getBoundingClientRect();
        return box.width > 0 && box.height > 0 ? box : null;
      };
      const over = (p, q) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;
      const out = [];
      for (const mine of ["prompt", "playground"])
        for (const other of ["stick", "jump", "help", "talk", "side", "top", "playground"]) {
          const [p, q] = [shown(mine), shown(other)];
          if (mine !== other && p && q && over(p, q)) out.push(`${mine}+${other}`);
        }
      const key = shown("prompt");
      return { out, prompt: key ? { inside: key.left >= 0 && key.right <= innerWidth && key.top >= 0 && key.bottom <= innerHeight, height: Math.round(key.height) } : null };
    });
  for (const page of all) await watch(page);
  for (const page of all) await watchMoments(page);

  // 1. The post, and the key on it. While this game gathers, the can of 깡통차기 offers nothing.
  await put(a, by(0.4, -1.1));
  await put(b, by(-1.1, -1.4));
  await put(c, by(1.2, -1.5));
  for (const page of all) await until(page, () => window.__game.state.districts.park === "in", null, { what: `${page.label}: 공원이 들어옴`, timeout: 60000 });
  await act(a, "다루마상").waitFor();
  await act(c, "다루마상").waitFor();
  await settle(a);
  await settle(c);
  await shot(a, "50-daruma-post-desktop");
  await shot(c, "50-daruma-post-phone");
  assert.equal((await state(a)).game, null, "아직 놀이가 없다");
  await useFocus(a, "다루마상");
  await phase("gathering", "모으는 중");
  await toasted(a, `${NAME}를 열었어요. 친구가 모이면 시작을 누르세요.`);
  await toasted(b, `동규 님이 공원에서 ${NAME}를 열었어요. 운동장 북쪽 가로등에서 E를 누르면 껴요.`);
  await toasted(c, `동규 님이 공원에서 ${NAME}를 열었어요. 운동장 북쪽 가로등을 누르면 껴요.`);
  await put(b, [circle.x + 1.2, circle.z + 0.3], [circle.x, circle.z]);
  await sleep(800);
  assert.equal(await act(b, "깡통차기").count(), 0, "다루마상을 모으는 동안 깡통에는 키가 없다");
  assert.equal(await act(b, "끼기").count(), 0, "깡통의 키로 다루마상에 끼지도 않는다");
  await put(b, by(-1.1, -1.4));
  await useFocus(b, "끼기");
  await toasted(b, `${NAME}에 꼈어요 · 2명`);
  await useFocus(c, "끼기");
  await toasted(a, `민지 님이 ${NAME}에 꼈어요 · 3명`);
  await everyoneSees("세 명이 낌", () => window.__game.state.game?.players.length === 3);
  // The banner is brought up to date ten times a second.
  await until(c, (title) => document.getElementById("playground-title").textContent === title, `${NAME} · 3명`, { what: "휴대폰의 띠에 세 명" });
  assert.equal((await banner(c)).detail, "친구를 모으는 중");
  const gathered = await clashes(c);
  assert.deepEqual(gathered.out, [], "휴대폰: 모으는 동안 띠와 키가 다른 버튼과 겹치지 않는다");
  await shot(b, "51-daruma-gathering-desktop");
  await shot(c, "51-daruma-gathering-phone");
  assert.equal((await banner(c)).step, "동규 님이 시작하면 벌어져요", "낀 손님은 누가 시작하는지 읽는다");
  // Nothing starts by itself: A, whose game it is, presses 시작 on the band, and three seconds on it begins.
  assert.equal(await a.locator("#playground-host span").textContent(), "시작");
  await a.locator("#playground-host").click();
  await until(c, () => /^[123]$/.test(document.getElementById("count").textContent), null, { what: "휴대폰이 시작을 세는 숫자를 본다" });
  await phase("ready", "술래가 뽑힘");
  const begun = (await state(a)).game;
  const seeker = all.find((page) => page.guestId === begun.it);
  assert.ok(seeker, "술래는 낀 손님 가운데 하나다");
  const [first, second] = all.filter((page) => page !== seeker);
  pass(`다루마상 모으기: A가 기둥에서 열고 B와 C(휴대폰)가 끼고 A가 띠의 시작으로 시작, 그동안 깡통에는 키가 없고, 술래는 ${seeker.guestName}`);

  // 2. Ready: the 술래 is bound at the post, looking out over the field. One runner goes behind the line, the other is left where they are.
  await carded(seeker, "내가 술래! · 기둥 앞에서 기다려요");
  await carded(first, `술래는 ${seeker.guestName}! · 출발선 뒤로!`);
  await until(seeker, ([x, z]) => Math.hypot(window.__game.state.pose.x - x, window.__game.state.pose.z - z) < 0.05, [stand.x, stand.z], { what: "술래가 기둥 앞에 섬" });
  await game(seeker, ([x, z]) => window.__game.walkTo(x, z), by(3, -4));
  await put(first, [stand.x - 1.5, line.z - 1.2]);
  await faces(first, seeker.guestId, Math.PI, "준비하는 술래는 운동장을 본다");
  const bound = (await state(seeker)).pose;
  assert.ok(Math.hypot(bound.x - stand.x, bound.z - stand.z) < 0.05, `술래의 발은 기둥 앞에 묶여 있다 (${bound.x}, ${bound.z})`);
  for (const page of all) assert.equal(await badgeOf(page, seeker.guestId), "술래", `${page.label}: 술래의 이름표`);
  for (const page of all) assert.equal(await until(page, (id) => { const actor = window.__game.state.actors.find((one) => one.id === id); return actor?.mark?.ring && actor.badge; }, first.guestId, { what: `${page.label}: 달리는 손님의 표시와 발밑의 고리` }), "달리는 중");
  assert.deepEqual([(await banner(first)).title, (await banner(first)).step, (await banner(first)).detail], [`술래 ${seeker.guestName} 님`, "출발선 뒤로 가세요!", "잡힘 0/2"]);
  await phase("chant", "술래가 외치기 시작함");
  await carded(second, "출발! · 출발선에 섰어요 · 외치는 동안만 움직여요");
  await carded(first, "출발! · 술래가 외치는 동안만 움직여요");
  const lined = await until(second, (z) => Math.abs(window.__game.state.pose.z - z) < 0.05 && window.__game.state, line.z - 0.4, { what: "선 앞에 있던 손님이 제 화면에서도 선 위에 섬" });
  assert.ok(Math.abs(lined.me.z - (line.z - 0.4)) < 0.4 && lined.pose.x >= line.minX && lined.pose.x <= line.maxX, "방도 그 손님을 선 위에서 안다");
  pass("다루마상 준비: 술래는 기둥 앞에 묶여 운동장을 보고, 선 앞에 남아 있던 손님은 출발선 위에 세워짐");

  // 3. The chant: the 술래's screen is dark with the chant on it, every other page sees their back, and the runners walk.
  const chanting = await until(seeker, () => !document.getElementById("dark").hidden && /^다/.test(document.getElementById("dark-count").textContent), null, { what: "술래의 어두운 화면과 외치는 말" }).then(() => banner(seeker));
  assert.deepEqual([chanting.dark, chanting.words, /^다(루(마(상(가(코(론)?)?)?)?)?)?…$/.test(chanting.count)], [true, true, true], `어둠 위의 말: ${chanting.count}`);
  const heard = await banner(first);
  assert.deepEqual([heard.dark, /^다(루(마(상(가(코(론)?)?)?)?)?)?…$/.test(heard.title), heard.detail, /^\d+:\d\d$/.test(heard.time)], [false, true, "잡힘 0/2", true], `달리는 손님의 띠: ${heard.title}`);
  assert.equal(heard.step, "지금이에요! 술래에게 달려가요.", "달리는 손님은 할 일을 띠에서 읽는다");
  for (const page of [first, second]) await faces(page, seeker.guestId, 0, "외치는 술래는 기둥을 보고 등을 보인다");
  await put(second, [stand.x + 1.5, line.z + 0.3], [stand.x, stand.z]);
  await game(first, ([x, z]) => window.__game.walkTo(x, z), [stand.x - 1.5, line.z + 2.5]);
  await until(first, () => !window.__game.state.walking, null, { what: "외치는 동안 걸어감" });
  assert.deepEqual((await state(first)).game.caught, [], "외치는 동안 걸은 손님은 잡히지 않는다");
  await act(seeker, "돌아보기").waitFor();
  const blind = await clashes(seeker);
  assert.deepEqual([blind.out, blind.prompt?.inside], [[], true], `${seeker.label}: 눈을 감은 화면의 키는 화면 안에 있고 띠와 겹치지 않는다`);
  if (isPhone(seeker)) assert.ok(blind.prompt.height >= 40, `휴대폰의 돌아보기는 엄지로 누를 만하다: ${blind.prompt.height}px`);
  if (!isPhone(seeker)) assert.deepEqual((await clashes(c)).out, [], "휴대폰: 외치는 동안 띠가 다른 버튼과 겹치지 않는다");
  await shot(seeker, `52-daruma-chant-it-${kind(seeker)}`);
  await shot(first, `52-daruma-chant-runner-${kind(first)}`);
  await shot(second, `52-daruma-chant-runner-${kind(second)}`);
  assert.equal(await act(first, "돌아보기").count(), 0, "달리는 손님에게는 술래의 키가 없다");
  pass("다루마상 외침: 술래의 화면은 어둡고 말이 한 글자씩 뜨며, 다른 화면은 기둥을 보는 술래의 등을 보고, 그동안 걸은 손님은 잡히지 않음");

  // 4. The turn: the 술래 presses the key, every page sees them turn to the field, and a runner who walks then is caught.
  await useFocus(seeker, "돌아보기");
  await phase("look", "술래가 돌아봄");
  for (const page of [first, second]) await faces(page, seeker.guestId, Math.PI, "돌아본 술래는 운동장을 본다");
  await until(seeker, () => document.getElementById("dark").hidden, null, { what: "술래의 화면이 다시 밝아짐" });
  await until(first, (title) => document.getElementById("playground-title").textContent === title, `술래 ${seeker.guestName} 님이 보고 있어요`, { what: "달리는 손님의 띠가 돌아봄을 말함" });
  const looking = await banner(first);
  assert.deepEqual([looking.title, looking.step, looking.detail], [`술래 ${seeker.guestName} 님이 보고 있어요`, "멈춰요!", "잡힘 0/2"]);
  assert.equal((await banner(seeker)).title, "돌아봤어요");
  await sleep(1200);
  assert.deepEqual((await state(first)).game.caught, [], "가만히 선 손님은 잡히지 않는다");
  await settle(seeker);
  await shot(seeker, `53-daruma-look-it-${kind(seeker)}`);
  await shot(first, `53-daruma-look-runner-${kind(first)}`);
  await shot(second, `53-daruma-look-runner-${kind(second)}`);
  assert.deepEqual((await clashes(c)).out, [], "휴대폰: 보는 동안 띠와 키가 다른 버튼과 겹치지 않는다");
  await game(second, ([x, z]) => window.__game.walkTo(x, z), [stand.x + 1.5, line.z + 2.5]);
  await everyoneSees("움직인 손님이 잡힘", (id) => window.__game.state.game?.caught.includes(id), second.guestId);
  await carded(second, "움직였다! · 기둥 옆에서 기다려요");
  await carded(first, `${second.guestName} 움직였다! · 술래가 볼 때는 멈춰요`);
  await carded(seeker, `${second.guestName} 움직였다! · 기둥 옆에 세웠어요`);
  for (const page of all) await whisked(page, second.guestId, ["bang", "whisk"]);
  await until(second, ([minX, maxX, minZ, maxZ]) => {
    const { pose } = window.__game.state;
    return pose.x >= minX && pose.x <= maxX && pose.z >= minZ && pose.z <= maxZ;
  }, [box.minX, box.maxX, box.minZ, box.maxZ], { what: "잡힌 손님이 기둥 옆 칸에 섬" });
  await game(second, ([x, z]) => window.__game.walkTo(x, z), by(0, -6));
  await sleep(1500);
  const boxed = await state(second);
  assert.ok(inBox(boxed.pose) && inBox(boxed.me), `잡힌 손님은 칸 밖으로 걸어 나가지 못한다 ${JSON.stringify([boxed.pose.x, boxed.pose.z])}`);
  await game(second, () => window.__game.game.loco.stop());
  for (const page of all) assert.equal(await until(page, (id) => window.__game.state.actors.find((actor) => actor.id === id)?.badge === "잡힘" && "잡힘", second.guestId, { what: "잡힌 손님의 표시" }), "잡힘");
  assert.deepEqual((await state(first)).game.caught, [second.guestId], "그동안 가만히 선 손님은 그대로다");
  await shot(seeker, `54-daruma-caught-it-${kind(seeker)}`);
  await shot(second, `54-daruma-caught-${kind(second)}`);
  pass("다루마상 돌아봄: 술래가 키로 돌아보는 것을 다른 화면도 보고, 그때 걸은 손님은 모두에게 알려진 뒤 기둥 옆 칸에 서며 칸 밖으로 나가지 못함");

  // 5. The next chant, and the cut: no key. The free runner walks up to the 술래 while they chant, and the body on their back is 끊었다.
  await useFocus(seeker, "다시 외치기");
  await phase("chant", "다시 외침");
  for (const page of [first, second]) await faces(page, seeker.guestId, 0, "다시 등을 돌린 술래");
  await put(first, by(-0.5, -1.4));
  await sleep(700);
  assert.equal(await first.locator("#prompt").getByRole("button").count(), 0, "달리는 손님에게는 누를 것이 뜨지 않는다");
  assert.equal((await state(first)).game.phase, "chant", "한 걸음 반 떨어져서는 아무 일도 일어나지 않는다");
  await until(first, (wanted) => document.getElementById("playground-hint").textContent === wanted, "술래의 등에 몸이 닿으면 이겨요. 말이 끝나면 멈춰요.", { timeout: 15000, what: "달리는 손님의 띠는 몸으로 할 일을 말한다" });
  if (isPhone(first)) assert.deepEqual((await clashes(first)).out, [], "휴대폰: 술래 곁에서 띠가 다른 버튼과 겹치지 않는다");
  await settle(first);
  await shot(first, `55-daruma-touch-${kind(first)}`);
  await game(first, ([x, z]) => window.__game.walkTo(x, z), by(0, -0.3));
  await phase("over", "끝");
  await game(first, () => window.__game.game.loco.stop());
  for (const page of all) await until(page, () => window.__game.state.stage.played.includes("hit"), null, { what: `${page.label}: 닿은 두 몸이 멎음` });
  for (const page of all) {
    const result = await until(page, () => document.getElementById("playground").classList.contains("result"), null, { what: `${page.label}: 결과` }).then(() => banner(page));
    assert.deepEqual(
      [result.shown, result.title, result.detail, result.time, result.dark],
      [true, "달린 쪽의 승리!", page === first ? `${NAME} · 술래의 등에 닿았어요` : `${NAME} · ${first.guestName} 님이 술래의 등에 닿았어요`, "", false],
      `${page.label}: 결과`,
    );
    await carded(page, page === first ? "달린 쪽의 승리! · 내가 끊었어요 · 이겼어요" : `달린 쪽의 승리! · ${first.guestName} 님이 끊었어요 · ${page === seeker ? "졌어요" : "이겼어요"}`);
    for (const runner of [first, second]) assert.equal(await until(page, (id) => window.__game.state.actors.find((actor) => actor.id === id)?.badge === "승리" && "승리", runner.guestId, { what: `${page.label}: 이긴 쪽의 표시` }), "승리");
    assert.equal(await badgeOf(page, seeker.guestId), "술래", `${page.label}: 진 술래는 마지막 역할을 단다`);
    await until(page, () => window.__game.state.stage.played.includes("cheer"), null, { what: `${page.label}: 이긴 쪽이 기뻐 뜀` });
    await shot(page, `56-daruma-result-${page === seeker ? "it" : "runner"}-${kind(page)}`);
  }
  await everyoneSees("놀이가 사라짐", () => window.__game.state.game === null);
  for (const page of all) {
    await until(page, () => document.getElementById("playground").hidden, null, { what: "결과가 내려감" });
    assert.equal(await badgeOf(page, seeker.guestId), null);
  }
  await act(first, "다루마상").waitFor();
  assert.deepEqual(guests.flatMap((page) => page.errors), [], "다루마상: 페이지 오류가 없어야 한다");
  assert.deepEqual(guests.flatMap((page) => page.consoleErrors), [], "다루마상: 콘솔 오류가 없어야 한다");
  pass("다루마상 결과: 다시 외치는 동안 술래에게 걸어가 몸이 닿자 누른 것 없이 끊었다가 되고 세 화면에 달린 쪽의 승리가 뜨고, 잠시 뒤 놀이가 사라져 누구든 다시 열 수 있음");
}

/**
 * ケイドロ (shared/keidoro.js) in a cart of its own: three guests at the chalk jail north of the can, so the room
 * makes one of them police. Whoever that is, the round goes the same way: the count on a dark screen with the
 * police guest's feet bound in the jail, a thief who cannot walk out of the park, a catch from within reach and the
 * jail that keeps the caught, the other thief's 풀어 주기 at the jail's edge, the freed thief's name tag counting
 * down while 잡았다 is not offered over them, and both caught for the result.
 */
async function keidoroRound() {
  const base = await startServer(KEIDORO_RULES).address();
  assert.ok(base, "케이도로 서버 주소를 읽지 못했다");
  const address = `${base}/?room=keidoro-${Math.random().toString(36).slice(2, 8)}&weather=rain${software ? "&quality=low" : ""}`;
  const a = await openGuest("데스크톱 A (케이도로)", desktop, { address });
  await enter(a, "동규", "a", 0);
  const b = await openGuest("데스크톱 B (케이도로)", desktop, { address });
  // 놀이 방법: B has played before; A and the phone are new to the game, and are taught it.
  await seasoned(b);
  await enter(b, "하루", "b", 1);
  const c = await openGuest("휴대폰 C (케이도로)", phone, { address });
  await enter(c, "민지", "d", 2);
  const all = [a, b, c];
  await everyoneSees("손님 세 명", () => window.__game.state.guests.length === 3);

  const { jail, gate, ground } = contract.world.park.keidoro;
  const { circle } = contract.world.park.kankeri;
  const NAME = "케이도로";
  const middle = [(jail.minX + jail.maxX) / 2, (jail.minZ + jail.maxZ) / 2];
  const by = (dx, dz) => [gate.x + dx, gate.z + dz];
  const toward = ([x, z], [tx, tz]) => Math.atan2(tx - x, tz - z);
  const kind = (page) => (isPhone(page) ? "phone" : "desktop");
  const put = async (page, spot, target = middle) => {
    const yaw = toward(spot, target);
    await game(page, ([x, z, turn]) => window.__game.teleport(x, z, turn), [...spot, yaw]);
    await game(page, (turn) => window.__game.game.director.faceAlong(turn), yaw);
    await until(page, ([x, z]) => Math.hypot(window.__game.state.me.x - x, window.__game.state.me.z - z) < 0.4, spot, { what: `${page.label}: 방이 아는 자리` });
  };
  const watch = (page) =>
    page.evaluate(() => {
      const seen = (window.__keidoro = { toasts: [] });
      const node = document.getElementById("toast");
      new MutationObserver(() => {
        if (node.classList.contains("show") && seen.toasts.at(-1) !== node.textContent) seen.toasts.push(node.textContent);
      }).observe(node, { childList: true, characterData: true, subtree: true, attributes: true });
    });
  const toasted = (page, text) => until(page, (wanted) => window.__keidoro.toasts.includes(wanted), text, { what: `"${text}" (${page.label})` });
  const phase = (name, what) => everyoneSees(what, (wanted) => window.__game.state.game?.phase === wanted, name);
  const banner = (page) =>
    page.evaluate(() => {
      const node = document.getElementById("playground");
      const dark = document.getElementById("dark");
      return {
        shown: !node.hidden,
        result: node.classList.contains("result"),
        title: document.getElementById("playground-title").textContent,
        detail: document.getElementById("playground-detail").textContent,
        step: document.getElementById("playground-step").textContent,
        time: document.getElementById("playground-time").textContent,
        dark: !dark.hidden && getComputedStyle(dark).display !== "none",
        count: document.getElementById("dark-count").textContent,
        line: document.getElementById("dark-line").textContent,
      };
    });
  const badgeOf = (page, id) => game(page, (guest) => window.__game.state.actors.find((actor) => actor.id === guest)?.badge ?? null, id);
  const badgeIs = (page, id, badge, what) => until(page, ([guest, want]) => (window.__game.state.actors.find((actor) => actor.id === guest)?.badge ?? null) === want, [id, badge], { what: `${page.label}: ${what}` });
  const inJail = ({ x, z }) => x >= jail.minX && x <= jail.maxX && z >= jail.minZ && z <= jail.maxZ;
  /** The controls of a phone that lie over one another, as "a+b": the game's prompt and banner against what a thumb presses. */
  const clashes = (page) =>
    page.evaluate(() => {
      const shown = (id) => {
        const node = document.getElementById(id);
        if (!node || !(node.checkVisibility?.() ?? !node.hidden)) return null;
        const box = node.getBoundingClientRect();
        return box.width > 0 && box.height > 0 ? box : null;
      };
      const over = (p, q) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;
      const out = [];
      for (const mine of ["prompt", "playground"])
        for (const other of ["stick", "jump", "help", "talk", "side", "top", "playground"]) {
          const [p, q] = [shown(mine), shown(other)];
          if (mine !== other && p && q && over(p, q)) out.push(`${mine}+${other}`);
        }
      const key = shown("prompt");
      return { out, prompt: key ? { inside: key.left >= 0 && key.right <= innerWidth && key.top >= 0 && key.bottom <= innerHeight, height: Math.round(key.height) } : null };
    });
  for (const page of all) await watch(page);
  for (const page of all) await watchMoments(page);

  // 1. The jail, and the key at its gate. The can a few metres south keeps its own key, and loses it while this game gathers.
  await put(a, by(0.3, 0.8));
  await put(b, [circle.x + 1.2, circle.z + 0.3], [circle.x, circle.z]);
  await put(c, by(0.8, 0.5));
  for (const page of all) await until(page, () => window.__game.state.districts.park === "in", null, { what: `${page.label}: 공원이 들어옴`, timeout: 60000 });
  await act(a, NAME).waitFor();
  await act(c, NAME).waitFor();
  await act(b, "깡통차기").waitFor();
  assert.equal(await act(b, NAME).count(), 0, "깡통 곁에서는 깡통의 키가 뜬다");
  assert.equal(await act(a, "깡통차기").count(), 0, "감옥의 문에서는 감옥의 키가 뜬다");
  await settle(a);
  await settle(c);
  await shot(a, "60-keidoro-jail-desktop");
  await shot(c, "60-keidoro-jail-phone");
  assert.equal((await state(a)).game, null, "아직 놀이가 없다");
  // 놀이 방법, before a game is opened: at a game's place the help box has the key to its card. B, at the can, reads 깡통차기's and puts it away with Esc.
  const guide = (page) =>
    page.evaluate(() => {
      const panel = document.getElementById("guide");
      const px = (node) => parseFloat(getComputedStyle(node).fontSize);
      const body = document.getElementById("guide-body");
      return panel.hidden
        ? null
        : {
            kind: panel.dataset.kind,
            title: document.getElementById("guide-title").textContent,
            intro: document.getElementById("guide-intro").textContent,
            steps: [...document.querySelectorAll("#guide-steps li strong")].map((node) => node.textContent),
            icons: document.querySelectorAll("#guide-steps .guide-icon svg").length,
            win: document.querySelectorAll("#guide-win li").length,
            controls: [...document.querySelectorAll("#guide-controls dt")].map((node) => node.textContent),
            sizes: { title: px(document.getElementById("guide-title")), step: Math.min(...[...document.querySelectorAll("#guide-steps strong, #guide h3")].map(px)), text: Math.min(...[...document.querySelectorAll("#guide-intro, #guide-steps .guide-text, #guide-win li, #guide-controls dt, #guide-controls dd")].map(px)) },
            scrolls: body.scrollHeight > body.clientHeight + 1 ? getComputedStyle(body).overflowY : "fits",
            inside: (({ left, right, top, bottom }) => left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight)(panel.getBoundingClientRect()),
          };
    });
  await act(b, "놀이 방법").waitFor();
  await act(b, "놀이 방법").click();
  const canCard = await until(b, () => !document.getElementById("guide").hidden, null, { what: "깡통 앞에서 연 놀이 방법" }).then(() => guide(b));
  assert.deepEqual([canCard.kind, canCard.title, canCard.steps.length], ["kankeri", "깡통차기", 4], "깡통 앞의 놀이 방법은 깡통차기의 것이다");
  await b.locator("#world").focus();
  await b.keyboard.press("Escape");
  assert.equal(await guide(b), null, "Esc로 닫힌다");
  await useFocus(a, NAME);
  await phase("gathering", "모으는 중");
  // A has never played: the card comes up by itself as they open the game, and can be read from alone.
  const opened = await until(a, () => !document.getElementById("guide").hidden, null, { what: "처음 연 손님에게 놀이 방법이 저절로 뜸" }).then(() => guide(a));
  assert.deepEqual([opened.kind, opened.title, opened.steps, opened.icons, opened.win], ["keidoro", NAME, ["경찰과 도둑으로 나뉘어요", "도둑은 달아나요", "몸이 닿으면 잡혀요", "감옥에 부딪히면 풀려나요"], 4, 2], "이름, 차례대로의 네 걸음과 그림, 두 편이 이기는 법");
  assert.ok(opened.sizes.title >= 20 && opened.sizes.step >= 20 && opened.sizes.text >= 16 && opened.inside, `데스크톱: 제목은 20px, 글은 16px 이상이고 화면 안에 있다 ${JSON.stringify(opened.sizes)}`);
  assert.ok(opened.controls.includes("W A S D") && opened.controls.includes("C"), "키보드의 조작을 말한다");
  assert.match(opened.intro, /경찰과 도둑/);
  await shot(a, "61-keidoro-guide-desktop");
  await toasted(a, `${NAME}를 열었어요. 친구가 모이면 시작을 누르세요.`);
  await toasted(b, `동규 님이 공원에서 ${NAME}를 열었어요. 운동장의 분필 감옥에서 E를 누르면 껴요.`);
  await toasted(c, `동규 님이 공원에서 ${NAME}를 열었어요. 운동장의 분필 감옥을 누르면 껴요.`);
  await sleep(800);
  assert.equal(await act(b, "깡통차기").count(), 0, "케이도로를 모으는 동안 깡통에는 키가 없다");
  assert.equal(await act(b, "끼기").count(), 0, "깡통의 키로 케이도로에 끼지도 않는다");
  await put(b, by(-0.8, 0.6));
  await useFocus(b, "끼기");
  await toasted(b, `${NAME}에 꼈어요 · 2명`);
  await sleep(600);
  assert.equal(await guide(b), null, "해 본 손님에게는 저절로 뜨지 않는다");
  // The host reads the card with the game's keys in reach: 시작 is on the band and over the jail, and the card covers neither.
  await a.locator("#playground-host").waitFor();
  await act(a, "시작").waitFor();
  assert.deepEqual(await overlaps(a, "guide", ["playground", "prompt", "help"]), [], "연 손님의 시작 키를 카드가 가리지 않는다");
  await useFocus(c, "끼기");
  await toasted(a, `민지 님이 ${NAME}에 꼈어요 · 3명`);
  // The phone is new too: its card lies between the band and the thumbs, and scrolls there.
  const thumbed = await until(c, () => !document.getElementById("guide").hidden, null, { what: "처음 낀 휴대폰에 놀이 방법이 저절로 뜸" }).then(() => guide(c));
  assert.deepEqual([thumbed.kind, thumbed.steps.length, thumbed.inside], ["keidoro", 4, true]);
  assert.ok(thumbed.sizes.title >= 20 && thumbed.sizes.step >= 20 && thumbed.sizes.text >= 16, `휴대폰: 제목은 20px, 글은 16px 이상 ${JSON.stringify(thumbed.sizes)}`);
  assert.ok(thumbed.controls.includes("왼쪽 막대") && !thumbed.controls.includes("W A S D"), "엄지의 조작을 말한다");
  assert.ok(["auto", "scroll", "fits"].includes(thumbed.scrolls), "길면 그 안에서 스크롤된다");
  assert.deepEqual(await overlaps(c, "guide", ["playground", "stick", "jump", "top", "playground-leave", "band-guide"]), [], "휴대폰: 카드가 띠와 띠의 키, 조이스틱, 점프 버튼을 가리지 않는다");
  await shot(c, "61-keidoro-guide-phone");
  // It closes with a tap outside it, and the band's own key brings it back.
  await c.touchscreen.tap(8, (await c.evaluate(() => document.getElementById("guide").getBoundingClientRect().bottom)) + 6);
  assert.equal(await guide(c), null, "바깥을 누르면 닫힌다");
  await c.locator("#band-guide").tap();
  assert.equal((await guide(c)).kind, "keidoro", "띠의 놀이 방법 키로 다시 연다");
  await c.locator("#guide-close").tap();
  assert.equal(await guide(c), null, "닫기로 닫힌다");
  await a.locator("#guide-ok").click();
  assert.equal(await guide(a), null);
  await a.locator("#world").focus();
  await a.keyboard.press("Slash");
  assert.equal((await guide(a))?.kind, "keidoro", "?로 다시 연다");
  await a.keyboard.press("Slash");
  assert.equal(await guide(a), null, "?로 닫는다");
  assert.deepEqual([(await game(a, () => window.__game.game.learnt.cards)), (await game(b, () => window.__game.game.learnt.cards.length))], [["keidoro"], 4], "읽은 카드는 브라우저에 남는다");
  pass("놀이 방법: 처음 연 손님과 처음 낀 휴대폰에 카드가 저절로 뜨고, 해 본 손님에게는 뜨지 않으며, ?와 띠의 키로 다시 열고, 휴대폰에서 띠와 조이스틱과 점프를 가리지 않음");
  await everyoneSees("세 명이 낌", () => window.__game.state.game?.players.length === 3);
  await until(c, (title) => document.getElementById("playground-title").textContent === title, `${NAME} · 3명`, { what: "휴대폰의 띠에 세 명" });
  assert.equal((await banner(c)).detail, "친구를 모으는 중");
  for (const page of all) await badgeIs(page, b.guestId, "참가", "낀 손님의 표시");
  assert.deepEqual((await clashes(c)).out, [], "휴대폰: 모으는 동안 띠와 키가 다른 버튼과 겹치지 않는다");
  await shot(b, "61-keidoro-gathering-desktop");
  await shot(c, "61-keidoro-gathering-phone");
  assert.equal((await banner(c)).step, "동규 님이 시작하면 벌어져요", "낀 손님은 누가 시작하는지 읽는다");
  // Nothing starts by itself: A, whose game it is, starts it with the key at the gate, and three seconds on it begins.
  await sleep(plays.keidoro.cooldownMs + 200);
  // A card left open while the game gathers does not stay over the round: it is put away when the round begins.
  await c.locator("#band-guide").tap();
  assert.equal((await guide(c)).kind, "keidoro");
  await useFocus(a, "시작");
  await until(c, () => /^[123]$/.test(document.getElementById("count").textContent), null, { what: "휴대폰이 시작을 세는 숫자를 본다" });
  await phase("counting", "경찰이 뽑힘");
  await until(c, () => document.getElementById("guide").hidden, null, { what: "판이 시작되면 열어 둔 놀이 방법이 닫힌다" });
  const begun = (await state(a)).game;
  assert.equal(begun.its.length, 1, "셋이면 경찰은 하나다");
  const cop = all.find((page) => page.guestId === begun.its[0]);
  assert.ok(cop, "경찰은 낀 손님 가운데 하나다");
  const [first, second] = all.filter((page) => page !== cop);
  pass(`케이도로 모으기: A가 감옥의 문에서 열고 B와 C(휴대폰)가 끼고 A가 시작, 그동안 깡통에는 키가 없고, 경찰은 ${cop.guestName}`);

  // 2. The count: the police guest's screen is dark and their feet are bound in the jail; the thieves scatter, and cannot leave the park.
  await carded(cop, "내가 경찰! · 눈을 감고 열을 세요");
  await carded(first, `나는 도둑! · 경찰은 ${cop.guestName} · 달아나요!`);
  const counting = await until(cop, () => !document.getElementById("dark").hidden && /^\d+$/.test(document.getElementById("dark-count").textContent), null, { what: "경찰의 어두운 화면과 세는 숫자" }).then(() => banner(cop));
  // 내 역할: after the card of the role, each reads their own brief while the count runs: the police guest under the count on the dark screen, a thief as a card at the side.
  const briefOf = (page, id) => page.evaluate((root) => { const node = document.getElementById(root); return node.checkVisibility() ? [".brief-badge", ".brief-goal", ".brief-watch", ".brief-how"].map((part) => node.querySelector(part).textContent) : null; }, id);
  await until(cop, () => document.getElementById("dark-brief").checkVisibility(), null, { what: "경찰의 어두운 화면에 역할 소개" });
  assert.deepEqual([(await briefOf(cop, "dark-brief")).slice(0, 2), await briefOf(cop, "brief")], [["경찰", "도둑을 모두 감옥에 넣어요."], null], "경찰의 소개는 숫자 아래에 뜨고 옆의 카드는 없다");
  for (const thief of [first, second]) {
    await until(thief, () => document.getElementById("brief").checkVisibility(), null, { what: `${thief.label}: 도둑의 역할 소개` });
    const brief = await briefOf(thief, "brief");
    assert.deepEqual(brief.slice(0, 3), ["도둑", "잡히지 않고 버티고, 잡힌 친구를 풀어 줘요.", "경찰의 몸에 닿으면 잡혀요. 풀어 주는 사람은 무적이 아니에요."]);
    assert.match(brief[3], isPhone(thief) ? /막대를 끝까지/ : /Shift로 달리고 C로 대시/, "손에 든 기기의 조작을 말한다");
    const placed = await thief.evaluate(() => { const box = document.getElementById("brief").getBoundingClientRect(); return { middle: box.left < innerWidth / 2 && box.right > innerWidth / 2 && box.top < innerHeight / 2 && box.bottom > innerHeight / 2, inside: box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight, text: Math.min(...[...document.querySelectorAll("#brief .brief-goal, #brief .brief-watch, #brief .brief-how")].map((node) => parseFloat(getComputedStyle(node).fontSize))) }; });
    assert.deepEqual([placed.middle, placed.inside, placed.text >= 16], [false, true, true], `${thief.label}: 소개는 화면 한가운데를 가리지 않고 글이 16px 이상이다 ${JSON.stringify(placed)}`);
    assert.deepEqual(await overlaps(thief, "brief", ["playground", "stick", "jump", "dash", "side", "top", "help", "moment"]), [], `${thief.label}: 소개가 띠, 조이스틱, 점프, 대시와 겹치지 않는다`);
  }
  await shot(cop, `62-keidoro-brief-police-${kind(cop)}`);
  await shot(first, `62-keidoro-brief-thief-${kind(first)}`);
  await shot(second, `62-keidoro-brief-thief-${kind(second)}`);
  // A thief puts theirs away; the other's goes by itself when the count ends.
  if (isPhone(second)) await second.locator("#brief-close").tap();
  else await second.locator("#brief-close").click();
  assert.equal(await briefOf(second, "brief"), null, "닫기로 치운다");
  assert.deepEqual([counting.dark, counting.line], [true, "경찰이에요. 눈을 감고 열을 세요."]);
  const posted = (await state(cop)).pose;
  assert.ok(inJail(posted), `경찰은 감옥 안에 선다 (${posted.x}, ${posted.z})`);
  await game(cop, ([x, z]) => window.__game.walkTo(x, z), [14, 47]);
  await until(first, (title) => document.getElementById("playground-title").textContent === title, "도둑이에요 · 달아나요!", { what: "도둑의 띠가 제 편을 말함" });
  const running = await banner(first);
  assert.deepEqual([running.dark, running.title, running.detail, /^\d+$/.test(running.time)], [false, "도둑이에요 · 달아나요!", `경찰 ${cop.guestName} · 세는 중`, true], "도둑의 띠");
  for (const page of all) {
    await badgeIs(page, cop.guestId, "경찰", "경찰의 이름표");
    if (page !== cop) await badgeIs(page, second.guestId, "도둑", "도둑의 이름표");
  }
  await put(second, [12.6, 49.2], [14, 47]);
  // The first thief makes for the alley: the park's gate is as far as they get, on their own page and in the room.
  await put(first, [8, ground.minZ + 1.2], [8, ground.minZ - 4]);
  await game(first, ([x, z]) => window.__game.walkTo(x, z), [8, ground.minZ - 4]);
  await until(first, () => document.getElementById("playground-hint").textContent === "놀이 중에는 공원 밖으로 나갈 수 없어요", null, { what: "문턱에서 멈춘 도둑의 띠가 까닭을 말함" });
  await sleep(1200);
  const fenced = await state(first);
  assert.ok(fenced.pose.z >= ground.minZ - 0.01 && fenced.me.z >= ground.minZ - 0.01, `도둑은 공원 밖으로 걸어 나가지 못한다 ${JSON.stringify([fenced.pose.z, fenced.me.z])}`);
  await game(first, () => window.__game.game.loco.stop());
  const bound = (await state(cop)).pose;
  assert.ok(Math.hypot(bound.x - posted.x, bound.z - posted.z) < 0.05, "세는 동안 경찰의 발은 묶여 있다");
  assert.deepEqual((await clashes(c)).out, [], "휴대폰: 세는 동안 띠가 다른 버튼과 겹치지 않는다");
  await shot(cop, `62-keidoro-count-police-${kind(cop)}`);
  await shot(second, `62-keidoro-count-thief-${kind(second)}`);
  await put(first, [5.2, 47.5], [8.9, 49.5]);
  await phase("chase", "경찰이 잡으러 감");
  await carded(cop, "잡으러 간다! · 도둑에게 부딪히면 잡아요");
  await carded(first, "경찰이 온다! · 달아나요!");
  await until(cop, () => document.getElementById("dark").hidden, null, { what: "경찰의 화면이 밝아짐" });
  for (const page of all) await until(page, () => !document.getElementById("brief").checkVisibility() && !document.getElementById("dark-brief").checkVisibility(), null, { what: `${page.label}: 다 세면 역할 소개가 사라짐` });
  // 처음 겪는 일: a guest new to the game reads one larger line the first time a thing comes up; B, who has played, reads the short hint only.
  for (const page of all) {
    const taught = await until(page, () => document.getElementById("playground-step").textContent !== "", null, { what: `${page.label}: 쫓는 판의 띠` }).then(() => page.evaluate(() => { const node = document.getElementById("playground-first"); return [node.textContent, node.checkVisibility(), document.getElementById("playground-hint").checkVisibility(), parseFloat(getComputedStyle(node).fontSize)]; }));
    if (page === b) assert.deepEqual(taught.slice(0, 3), ["", false, true], "해 본 손님의 띠에는 짧은 한 줄만 있다");
    else assert.ok(/^(메롱으로 경찰을 놀릴 수 있어요|대시가 준비됐어요)/.test(taught[0]) && taught[1] && !taught[2] && taught[3] >= 16, `${page.label}: 처음인 손님의 띠는 큰 한 줄로 설명한다 ${JSON.stringify(taught)}`);
  }
  pass("케이도로 세기: 경찰의 화면은 어둡고 발은 감옥에 묶여 있으며, 도둑은 달아나되 공원 문턱에서 멈춤");

  // 3. The catch: no key does it. Nothing happens from across the field or a step short; the police guest who runs into the thief has caught them, and the caught thief is kept in the jail.
  await until(cop, (title) => document.getElementById("playground-title").textContent === title, "경찰이에요", { what: "경찰의 띠가 제 편을 말함" });
  await until(first, (title) => document.getElementById("playground-title").textContent === title, "도둑이에요", { what: "도둑의 띠" });
  const chasing = await banner(cop);
  assert.deepEqual([chasing.title, chasing.detail, /^\d+:\d\d$/.test(chasing.time)], ["경찰이에요", "남은 도둑 2/2", true], "경찰의 띠: 제 편, 남은 도둑, 남은 시간");
  await until(cop, (wanted) => document.getElementById("playground-hint").textContent === wanted, "도둑에게 달려가 부딪히면 잡아요.", { timeout: 15000, what: "경찰의 띠는 몸으로 할 일을 말한다" });
  assert.equal((await banner(first)).title, "도둑이에요");

  // 3a. The dash: every player of the chase has it, on C or the round button over the jump button. It carries its guest two metres in a third of a second, the others see the streak, and it rests four seconds: pressed again at once it does nothing.
  const press = async (page, key, thumb) => {
    if (isPhone(page)) return page.locator(thumb).dispatchEvent("pointerdown", { pointerId: 31, bubbles: true }).then(() => page.locator(thumb).dispatchEvent("click"));
    await page.locator("#world").focus();
    await page.keyboard.press(key);
  };
  for (const page of all) await until(page, () => !document.getElementById("dash").hidden && document.getElementById("dash").classList.contains("ready"), null, { what: `${page.label}: 대시 버튼이 준비됨` });
  const hands = await thumbs(c);
  assert.deepEqual([hands.out, hands.small, hands.inside, hands.shown.includes("dash")], [[], [], true, true], `휴대폰: 대시와 외침 버튼이 조이스틱, 점프, 띠, 옆 단추와 겹치지 않고 엄지에 맞는 크기다 ${JSON.stringify(hands)}`);
  await put(first, [5.2, 47.5], [9.2, 47.5]);
  const before = (await state(first)).pose;
  const ticks = await game(first, () => window.__game.state.stage.count);
  await press(first, "KeyC", "#dash");
  await until(first, ([x, z]) => Math.hypot(window.__game.state.pose.x - x, window.__game.state.pose.z - z) > 1.9, [before.x, before.z], { what: "대시한 손님이 2 m쯤 나아감" });
  await sleep(500);
  const after = await state(first);
  const went = Math.hypot(after.pose.x - before.x, after.pose.z - before.z);
  assert.ok(went > 1.9 && went < 2.5, `대시는 0.35초에 2.14 m: ${went.toFixed(2)}`);
  assert.ok(after.pose.x > before.x + 1.8 && Math.abs(after.pose.z - before.z) < 0.4, "보던 쪽으로 곧게 나아간다");
  await until(first, ([x, z]) => Math.hypot(window.__game.state.me.x - x, window.__game.state.me.z - z) < 0.3, [after.pose.x, after.pose.z], { what: "방도 대시한 자리를 그대로 받아 줌" });
  assert.ok((await game(first, () => window.__game.state.stage.count)) > ticks, "대시한 손님의 화면에 자국이 남는다");
  for (const page of [cop, second]) await until(page, (id) => window.__game.events.some((event) => event.kind === "played" && event.play === "dash" && event.id === id) && window.__game.state.stage.played.includes("streak"), first.guestId, { what: `${page.label}: 다른 손님의 대시를 봄` });
  assert.equal(await first.locator("#dash").evaluate((node) => node.classList.contains("ready")), false, "쓰고 나면 버튼이 쉰다");
  await press(first, "KeyC", "#dash");
  await sleep(600);
  const rested = (await state(first)).pose;
  assert.ok(Math.hypot(rested.x - after.pose.x, rested.z - after.pose.z) < 0.2, "쉬는 동안 다시 누르면 아무 일도 없다");
  assert.equal(await cop.locator("#dash").evaluate((node) => !node.hidden), true, "경찰에게도 같은 대시가 있다");
  await until(first, () => document.getElementById("dash").classList.contains("ready"), null, { what: "4초 뒤 대시가 돌아옴" });
  pass("케이도로 대시: C나 엄지 버튼으로 0.35초에 2 m를 나아가고, 다른 화면도 그 자국을 보며, 4초를 쉰다");

  // 3b. 메롱: a free thief's one shout. Everyone reads it over their head; the police guest alone gets a mark over where it came from.
  const shoutKeys = (page) => page.evaluate((thumb) => [0, 1].map((n) => document.getElementById(thumb ? `call-${n}` : `band-call-${n}`)).filter((node) => !node.hidden && node.checkVisibility()).map((node) => node.querySelector("b").textContent), isPhone(page));
  assert.deepEqual([await shoutKeys(first), await shoutKeys(cop)], [["메롱"], []], "달아나는 도둑에게는 메롱 하나, 경찰에게는 외침이 없다");
  await press(first, "Digit1", "#call-0");
  for (const page of all) await until(page, (id) => window.__game.events.some((event) => event.kind === "game" && event.what === "call" && event.call === "taunt" && event.id === id), first.guestId, { what: `${page.label}: 메롱을 들음` });
  await until(cop, () => window.__game.state.stage.marks.length === 1 && window.__game.state.stage.marks[0].side === "alert", null, { what: "경찰의 화면에 메롱이 난 자리의 표시" });
  assert.deepEqual((await state(second)).stage.marks, [], "다른 도둑의 화면에는 그 표시가 없다");
  assert.deepEqual((await first.evaluate(() => window.__keidoro.toasts)).filter((text) => text.includes("메롱")), [], "외침은 말풍선이지 알림이 아니다");
  await until(first, (thumb) => document.getElementById(thumb ? "call-0" : "band-call-0").classList.contains("wait"), isPhone(first), { what: "외친 버튼이 쉰다" });
  await shot(cop, `63-keidoro-taunt-police-${kind(cop)}`);
  await shot(first, `63-keidoro-taunt-thief-${kind(first)}`);
  pass("케이도로 메롱: 도둑의 외침이 머리 위에 뜨고, 경찰의 화면에만 그 자리가 표시됨");
  const lair = (await state(second)).pose;
  await put(cop, [lair.x - 4, lair.z], [lair.x, lair.z]);
  await put(cop, [lair.x - 1.6, lair.z], [lair.x, lair.z]);
  await sleep(700);
  assert.equal(await cop.locator("#prompt").getByRole("button").count(), 0, "도둑 위에는 누를 것이 뜨지 않는다");
  assert.deepEqual((await state(cop)).game.jailed, [], "한 걸음 반 떨어져서는 아무 일도 일어나지 않는다");
  await settle(cop);
  await shot(cop, `63-keidoro-catch-${kind(cop)}`);
  // The police guest walks into the thief: the bodies meet, and that is the catch.
  await game(cop, ([x, z]) => window.__game.walkTo(x, z), [lair.x, lair.z]);
  await everyoneSees("도둑이 잡힘", (id) => window.__game.state.game?.jailed.includes(id), second.guestId);
  await carded(second, "잡혔다! · 친구가 감옥에 부딪히면 풀려나요");
  await carded(cop, `잡았다! · ${second.guestName} · 남은 도둑 1명`);
  await carded(first, `${second.guestName} 잡혔다! · 감옥에 부딪히면 풀어 줄 수 있어요`);
  for (const page of all) await whisked(page, second.guestId, ["hit", "whisk"]);
  assert.equal((await game(cop, () => window.__game.events.filter((event) => event.kind === "played" && event.play === "keidoro_catch").length)), 0, "잡은 일은 놀이의 소식으로만 온다");
  await until(second, ([minX, maxX, minZ, maxZ]) => {
    const { pose } = window.__game.state;
    return pose.x >= minX && pose.x <= maxX && pose.z >= minZ && pose.z <= maxZ;
  }, [jail.minX, jail.maxX, jail.minZ, jail.maxZ], { what: "잡힌 도둑이 제 화면에서도 감옥에 섬" });
  await game(cop, () => window.__game.game.loco.stop());
  await game(second, ([x, z]) => window.__game.walkTo(x, z), [14, 47]);
  await sleep(1500);
  const jailed = await state(second);
  assert.ok(inJail(jailed.pose) && inJail(jailed.me), `잡힌 도둑은 감옥 밖으로 걸어 나가지 못한다 ${JSON.stringify([jailed.pose.x, jailed.pose.z])}`);
  await game(second, () => window.__game.game.loco.stop());
  for (const page of all) await badgeIs(page, second.guestId, "잡힘", "잡힌 도둑의 표시");
  await until(second, (title) => document.getElementById("playground-title").textContent === title, "잡혔어요", { what: "잡힌 도둑의 띠" });
  assert.deepEqual([(await banner(second)).title, (await banner(second)).detail], ["잡혔어요", "남은 도둑 1/2"]);
  assert.deepEqual((await clashes(c)).out, [], "휴대폰: 쫓는 동안 띠와 키가 다른 버튼과 겹치지 않는다");
  // The police guest looks at the jail from its west side; the free thief comes up on its east.
  await put(cop, [jail.minX - 1.6, jail.minZ + 0.4], middle);
  await settle(cop);
  // 3c. A caught thief is not idle: 살려 줘 beats the jail for the free thief, 저기 있어 points the nearest police guest out to them, and the band says so.
  assert.deepEqual(await shoutKeys(second), ["살려 줘", "저기 있어"], "갇힌 도둑의 외침 둘");
  await until(second, (wanted) => document.getElementById("playground-hint").textContent === wanted, "살려 줘로 친구를 부르고, 저기 있어로 경찰 자리를 알려 줘요.", { timeout: 15000, what: "갇힌 도둑의 띠가 할 일을 말한다" });
  assert.equal(await second.locator("#dash").evaluate((node) => node.hidden), true, "감옥 안에서는 대시가 없다");
  if (isPhone(second)) {
    const jailedHands = await thumbs(second);
    assert.deepEqual([jailedHands.out, jailedHands.small, jailedHands.inside, jailedHands.shown], [[], [], true, ["call-0", "call-1"]], `휴대폰: 외침 버튼 둘이 다른 것과 겹치지 않는다 ${JSON.stringify(jailedHands)}`);
  }
  // From the jail the camera is the guest's own: a drag looks round the field for where the police guest went.
  const looked = await second.evaluate(async () => {
    const canvas = document.getElementById("world");
    const before = window.__game.game.director.heading;
    const at = (type, x) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: 41, clientX: x, clientY: innerHeight * 0.6, bubbles: true, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
    at("pointerdown", innerWidth * 0.5);
    for (let n = 1; n <= 8; n += 1) at("pointermove", innerWidth * 0.5 + n * 14);
    at("pointerup", innerWidth * 0.5 + 112);
    await new Promise((done) => setTimeout(done, 400));
    return Math.abs(Math.atan2(Math.sin(window.__game.game.director.heading - before), Math.cos(window.__game.game.director.heading - before)));
  });
  assert.ok(looked > 0.1, `갇힌 손님은 감옥에서 둘러볼 수 있다: ${looked.toFixed(2)} rad`);
  await press(second, "Digit1", "#call-0");
  await until(first, () => window.__game.state.stage.marks.some((mark) => mark.side === "alert" && !mark.id) && window.__game.state.stage.played.includes("flash"), null, { what: "잡히지 않은 도둑의 화면에 감옥 위의 표시" });
  assert.equal((await state(cop)).stage.marks.length, 0, "경찰의 화면에는 표시가 없다");
  await press(second, "Digit2", "#call-1");
  await until(first, (id) => window.__game.state.stage.marks.some((mark) => mark.id === id && mark.side === "it"), cop.guestId, { what: "잡히지 않은 도둑의 화면에 경찰을 가리키는 화살표" });
  assert.equal((await state(cop)).stage.marks.length, 0, "가리켜진 경찰은 모른다");
  await shot(first, `64-keidoro-spotted-${kind(first)}`);
  await shot(cop, `64-keidoro-jail-police-${kind(cop)}`);
  await shot(second, `64-keidoro-jailed-${kind(second)}`);
  pass("케이도로 잡힌 손님: 살려 줘에 감옥이 뛰고, 저기 있어에 가장 가까운 경찰이 가리켜지며, 둘 다 잡히지 않은 도둑의 화면에만 보임");
  pass("케이도로 잡기: 누를 것은 뜨지 않고, 경찰이 도둑에게 걸어가 몸이 닿자 두 몸이 멎었다가 도둑이 감옥으로 들려 가며, 잡힌 도둑은 감옥에 서서 나가지 못함");

  // 4. The break-out: the free thief runs into the jail's side, everyone is out, and a name tag counts down what a police guest's touch waits for.
  await put(first, [jail.maxX + 2.1, jail.minZ + 1], middle);
  await sleep(700);
  assert.equal(await first.locator("#prompt").getByRole("button").count(), 0, "감옥에는 누를 것이 뜨지 않는다");
  assert.deepEqual((await state(first)).game.jailed, [second.guestId], "두 걸음 밖에서는 아무 일도 일어나지 않는다");
  await until(first, (wanted) => document.getElementById("playground-hint").textContent === wanted, "감옥의 금으로 달려가 부딪히면 모두 풀려나요.", { timeout: 15000, what: "도둑의 띠는 몸으로 할 일을 말한다" });
  await settle(first);
  await shot(first, `65-keidoro-free-key-${kind(first)}`);
  await game(first, ([x, z]) => window.__game.walkTo(x, z), [jail.maxX - 0.3, jail.minZ + 1]);
  await everyoneSees("모두 풀려남", (id) => window.__game.state.game?.jailed.length === 0 && window.__game.state.game.safe?.[id] > 0, second.guestId);
  await game(first, () => window.__game.game.loco.stop());
  await carded(first, "풀어 줬다! · 1명이 풀려났어요");
  await carded(second, `풀려났다! · ${first.guestName} 님이 풀어 줬어요 · 달아나요!`);
  await carded(cop, `도둑이 풀려났다! · ${first.guestName} 님이 감옥을 열었어요`);
  for (const page of all) await until(page, () => window.__game.state.stage.played.includes("burst"), null, { what: `${page.label}: 감옥이 터져 열림` });
  const freedAt = await state(first);
  assert.ok(Math.hypot(Math.max(jail.minX - freedAt.pose.x, 0, freedAt.pose.x - jail.maxX), Math.max(jail.minZ - freedAt.pose.z, 0, freedAt.pose.z - jail.maxZ)) <= 0.8, "감옥의 금에 몸이 닿은 순간에 풀었다");
  for (const page of all) await until(page, (id) => /^무적 \d+$/.test(window.__game.state.actors.find((actor) => actor.id === id)?.badge ?? ""), second.guestId, { what: `${page.label}: 풀려난 도둑의 이름표가 남은 시간을 센다` });
  await until(second, () => /무적/.test(document.getElementById("playground-detail").textContent), null, { what: "풀려난 도둑의 띠" });
  assert.match((await banner(second)).detail, /^남은 도둑 2\/2 · 무적 \d+초$/, "풀려난 도둑의 띠");
  // The thief who opened the jail runs off; the police guest steps right up to the freed one, body to body: nothing happens while the tag counts.
  await put(first, [5.2, 47.5], [8.9, 49.5]);
  const loose = (await state(second)).pose;
  await put(cop, [loose.x - 0.6, loose.z], [loose.x, loose.z]);
  await sleep(900);
  assert.match(await badgeOf(cop, second.guestId), /^무적 \d+$/, "경찰의 화면에서 읽는 무적");
  assert.deepEqual((await state(cop)).game.jailed, [], "방금 풀려난 도둑은 곁에 선 경찰의 몸이 닿아 있어도 잡히지 않는다");
  await settle(cop);
  await shot(cop, `66-keidoro-safe-police-${kind(cop)}`);
  await shot(second, `66-keidoro-safe-thief-${kind(second)}`);
  assert.deepEqual((await clashes(c)).out, [], "휴대폰: 풀려난 뒤에도 띠와 키가 다른 버튼과 겹치지 않는다");
  // 5. The freed thief stood where they were: the moment the time is up the touch counts, with nothing pressed. Then the other, run down: the police have won on all three screens.
  await everyoneSees("무적이 끝나자 닿아 있던 도둑이 잡힘", (id) => window.__game.state.game?.jailed.includes(id), second.guestId, { timeout: 40000 });
  pass("케이도로 풀어 주기: 도둑이 감옥의 금에 부딪히자 모두 풀려나고, 풀려난 도둑의 이름표가 무적 시간을 세는 동안에는 곁에 선 경찰에게 잡히지 않다가 시간이 끝나자 잡힘");
  const last = (await state(first)).pose;
  await put(cop, [last.x + 2, last.z], [last.x, last.z]);
  await game(cop, ([x, z]) => window.__game.walkTo(x, z), [last.x, last.z]);
  await phase("over", "끝");
  for (const page of all) {
    const result = await until(page, () => document.getElementById("playground").classList.contains("result"), null, { what: `${page.label}: 결과` }).then(() => banner(page));
    assert.deepEqual([result.shown, result.title, result.detail, result.time, result.dark], [true, "경찰의 승리!", `${NAME} · 도둑이 모두 잡혔어요`, "", false], `${page.label}: 결과`);
    await carded(page, `경찰의 승리! · 도둑이 모두 잡혔어요 · ${page === cop ? "이겼어요" : "졌어요"}`);
    await badgeIs(page, cop.guestId, "승리", "이긴 경찰의 이름표");
    await badgeIs(page, first.guestId, "잡힘", "진 도둑은 마지막 역할을 단다");
    await until(page, () => ["cheer", "hop"].every((fx) => window.__game.state.stage.played.includes(fx)), null, { what: `${page.label}: 이긴 경찰이 기뻐 뛰고 감옥의 도둑이 뛰어나옴` });
    await shot(page, `67-keidoro-result-${page === cop ? "police" : "thief"}-${kind(page)}`);
  }
  assert.deepEqual((await clashes(c)).out, [], "휴대폰: 결과의 띠가 다른 버튼과 겹치지 않는다");
  await everyoneSees("놀이가 사라짐", () => window.__game.state.game === null);
  for (const page of all) {
    await until(page, () => document.getElementById("playground").hidden, null, { what: "결과가 내려감" });
    assert.equal(await badgeOf(page, cop.guestId), null);
  }
  await put(a, by(0.3, 0.8));
  await act(a, NAME).waitFor();
  assert.deepEqual(guests.flatMap((page) => page.errors), [], "케이도로: 페이지 오류가 없어야 한다");
  assert.deepEqual(guests.flatMap((page) => page.consoleErrors), [], "케이도로: 콘솔 오류가 없어야 한다");
  await game(cop, () => window.__game.game.loco.stop());
  pass("케이도로 결과: 두 도둑이 한꺼번에 감옥에 있게 되자 세 화면에 경찰의 승리가 뜨고, 잠시 뒤 놀이가 사라져 누구든 다시 열 수 있음");
}

/**
 * 고슈인 스탬프 랠리 (shared/rally.js) in a cart of its own, on a server whose rally is full at three seals.
 * A guest presses at a stand in the alley and at one in the park, the guest beside them sees it, the book
 * opens on a desktop and on a phone, a reload finds the book as it was left, and the third seal fills it:
 * everyone is told once, and the guest wears the red seal on their name tag from then on.
 */
async function goshuinRound() {
  const base = await startServer(GOSHUIN_RULES).address();
  assert.ok(base, "고슈인 서버 주소를 읽지 못했다");
  const address = `${base}/?room=goshuin-${Math.random().toString(36).slice(2, 8)}&weather=rain${software ? "&quality=low" : ""}`;
  const a = await openGuest("데스크톱 A (고슈인)", desktop, { address });
  await enter(a, "동규", "a", 0);
  const b = await openGuest("데스크톱 B (고슈인)", desktop, { address });
  await enter(b, "하루", "b", 1);
  const c = await openGuest("휴대폰 C (고슈인)", phone, { address });
  await enter(c, "민지", "d", 2);
  const all = [a, b, c];
  await everyoneSees("손님 세 명", () => window.__game.state.guests.length === 3);

  const alleyIds = STANDS.filter((stand) => stand.district === "alley").map((stand) => stand.id);
  const parkIds = STANDS.filter((stand) => stand.district === "park").map((stand) => stand.id);
  const kind = (page) => (isPhone(page) ? "phone" : "desktop");
  /** Puts a guest somewhere, turned (and their camera with them) the way `yaw` looks. */
  const put = async (page, { x, z, yaw }) => {
    await game(page, ([px, pz, turn]) => window.__game.teleport(px, pz, turn), [x, z, yaw]);
    await game(page, (turn) => window.__game.game.director.faceAlong(turn), yaw);
    await until(page, ([px, pz]) => Math.hypot(window.__game.state.me.x - px, window.__game.state.me.z - pz) < 0.4, [x, z], { what: `${page.label}: 방이 아는 자리` });
  };
  /** In front of a stand, where a guest presses; `back` metres short of it and `side` metres to the guest's right. */
  const before = (id, back = 0, side = 0) => {
    const spot = useSpot(standById[id]);
    return { x: spot.x - Math.sin(spot.yaw) * back + Math.cos(spot.yaw) * side, z: spot.z - Math.cos(spot.yaw) * back - Math.sin(spot.yaw) * side, yaw: spot.yaw };
  };
  const watch = (page) =>
    page.evaluate(() => {
      const seen = (window.__goshuin = { toasts: [] });
      const node = document.getElementById("toast");
      new MutationObserver(() => {
        if (node.classList.contains("show") && seen.toasts.at(-1) !== node.textContent) seen.toasts.push(node.textContent);
      }).observe(node, { childList: true, characterData: true, subtree: true, attributes: true });
    });
  const toasted = (page, text) => until(page, (wanted) => window.__goshuin.toasts.includes(wanted), text, { what: `"${text}" (${page.label})` });
  const toasts = (page) => page.evaluate(() => window.__goshuin.toasts);
  const rally = (page) => game(page, () => window.__game.state.rally);
  const stands = (page) => game(page, () => window.__game.state.play.goshuin);
  const pressed = (page, id) =>
    until(page, ([me, stand]) => window.__game.events.some((event) => event.kind === "played" && event.play === "goshuin" && event.id === me && event.stand === stand), [page.guestId, id], { what: `${page.label}: ${id} 도장` });
  /** What of the page lies over a box of it, by id: the things a thumb presses and the boxes a guest reads. */
  const overlaps = (page, selector, others = "#stick, #jump, #help, #side, #top, #talk, #playground") =>
    page.evaluate(
      ([own, rest]) => {
        const box = document.querySelector(own).getBoundingClientRect();
        const shown = [...document.querySelectorAll(rest)].filter((node) => node.checkVisibility?.({ visibilityProperty: true }) ?? !node.hidden);
        return {
          inside: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight,
          over: shown.filter((node) => { const r = node.getBoundingClientRect(); return r.width > 0 && r.left < box.right && box.left < r.right && r.top < box.bottom && box.top < r.bottom; }).map((node) => node.id),
        };
      },
      [selector, others],
    );
  const book = (page) =>
    page.evaluate(() => {
      const sheet = document.getElementById("sheet");
      const box = sheet.getBoundingClientRect();
      const pages = [...sheet.querySelectorAll(".gs-page")];
      const widths = pages.map((node) => Math.round(node.getBoundingClientRect().width));
      return {
        open: !sheet.hidden,
        kind: sheet.dataset.kind ?? null,
        title: document.getElementById("sheet-title").textContent,
        inside: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight,
        pages: pages.length,
        sealed: pages.filter((node) => node.classList.contains("sealed")).map((node) => node.dataset.stand),
        dates: pages.filter((node) => node.classList.contains("sealed")).map((node) => node.querySelector("figcaption small").textContent),
        names: pages.map((node) => node.querySelector("figcaption b").textContent),
        columns: new Set(pages.map((node) => Math.round(node.getBoundingClientRect().left))).size,
        narrowest: Math.min(...widths),
        cover: sheet.querySelector(".gs-count")?.textContent.replace(/\s+/g, "") ?? null,
        worn: Boolean(sheet.querySelector(".gs-cover.worn .gs-done")),
        lede: sheet.querySelector(".gs-lede")?.textContent ?? null,
        seals: sheet.querySelectorAll(".gs-page.sealed .gs-seal").length,
        helpHidden: getComputedStyle(document.getElementById("help")).visibility === "hidden",
      };
    });
  const sealOf = (page, id) => game(page, (guest) => window.__game.state.actors.find((actor) => actor.id === guest)?.seal ?? null, id);
  for (const page of all) await watch(page);

  // 1. The stands of the alley are there for everyone from the start; the park's come with the park.
  for (const page of all) {
    const seen = await until(page, (count) => (window.__game.state.play.goshuin?.drawn.length >= count ? window.__game.state.play.goshuin : null), alleyIds.length, { what: `${page.label}: 골목의 스탬프대`, timeout: 60000 });
    assert.deepEqual([seen.drawn, seen.read, seen.solid], [alleyIds, [], STANDS.length], `${page.label}: 골목의 스탬프대만 서 있고, 모두 막혀 있다`);
    assert.deepEqual(await rally(page), { open: false, count: 0, total: STANDS.length, seals: [], worn: false, moment: null }, `${page.label}: 빈 고슈인초`);
    assert.equal(await page.locator('#side button[aria-label="고슈인초"]').count(), 1, `${page.label}: 고슈인초 버튼`);
  }
  // A guest cannot walk through a stand: the walk toward it from the front ends at its desk.
  await put(a, before("festival", 1.2));
  await game(a, ([x, z]) => window.__game.walkTo(x, z), [standById.festival.at[0], standById.festival.at[2]]);
  await sleep(2500);
  const stopped = (await state(a)).pose;
  assert.ok(Math.abs(stopped.x - standById.festival.at[0]) > RALLY.box.depth / 2 + 0.2, `스탬프대는 지나갈 수 없다: x ${stopped.x.toFixed(2)}`);
  pass("고슈인: 세 화면에 골목의 스탬프대 넷이 서 있고, 걸어서 지나갈 수 없음");

  // 2. The key over a stand, on the desktop and on the phone, and the stand close up in both tiers.
  await put(a, before("festival"));
  await put(b, before("festival", 0.9, 1.3));
  await put(c, before("lane"));
  await act(a, "도장 찍기").waitFor();
  await barStatus(a, "축제 골목 스탬프대예요.");
  await act(c, "도장 찍기").waitFor();
  await settle(a);
  await settle(b);
  await settle(c);
  await shot(a, "70-goshuin-stand-desktop");
  await shot(b, "70-goshuin-stand-beside-desktop");
  await shot(c, "70-goshuin-stand-phone");
  const key = await overlaps(c, "#prompt");
  assert.deepEqual(key, { inside: true, over: [] }, "휴대폰: 스탬프대 위의 키는 화면 안에 있고 다른 버튼과 겹치지 않는다");

  // 3. A presses: the seal lands on its page for A, B beside them sees and hears it, and nobody is told across the room.
  await useFocus(a, "도장 찍기");
  await pressed(a, "festival");
  const moment = await until(a, () => document.getElementById("goshuin-moment")?.dataset.stand ?? null, null, { what: "A의 화면에 도장이 찍히는 종이" });
  assert.equal(moment, "festival");
  assert.deepEqual(
    await a.evaluate(() => {
      const node = document.getElementById("goshuin-moment");
      return [node.querySelectorAll(".gs-page.sealed.gs-fresh .gs-seal").length, node.querySelector(".gs-tally").textContent.replace(/\s+/g, " ").trim(), getComputedStyle(node).pointerEvents];
    }),
    [1, "祭 축제 골목 도장 1 / " + STANDS.length, "none"],
    "붉은 도장이 찍힌 한 장과 몇 번째인지, 그리고 그 종이는 조작을 가로막지 않는다",
  );
  await sleep(700);
  await shot(a, "71-goshuin-press-desktop");
  await shot(b, "71-goshuin-press-seen-desktop");
  const seen = await stagedPlay(b, "goshuin", a.guestId, 1);
  assert.deepEqual([seen.notes.said, seen.marks.map((mark) => [mark.name, mark.sound?.key])], [{ text: "祭 도장 쾅!", tone: "guest" }, [["press", "bowlDown"]]], "B는 A의 머리 위에서 어느 도장인지 읽고, 도장 소리를 듣는다");
  assert.deepEqual((await rally(a)).seals, ["festival"]);
  assert.deepEqual([(await rally(b)).count, (await rally(c)).count], [0, 0], "다른 손님의 책은 그대로다");
  assert.equal((await state(a)).me.look.seal, undefined, "한 장으로는 표가 붙지 않는다");
  assert.deepEqual((await toasts(b)).concat(await toasts(c)).filter((line) => line.includes("도장")), [], "도장 하나는 방 전체에 알리지 않는다");
  // The stand says quietly that it is in the book, and offers no key; pressing again is refused in so many words.
  await until(a, () => window.__game.state.play.goshuin.read.includes("festival"), null, { what: "찍은 스탬프대의 조용한 한 줄" });
  assert.equal(await act(a, "도장 찍기").count(), 0, "이미 찍은 스탬프대에는 키가 없다");
  await until(a, () => !document.getElementById("goshuin-moment"), null, { what: "종이가 들어감" });
  await game(a, (pick) => window.__game.game.play("goshuin", null, pick), standIndex("festival"));
  await toasted(a, "이 스탬프대의 도장은 이미 받았어요.");
  await shot(a, "71-goshuin-pressed-stand-desktop");
  pass("고슈인: 스탬프대 위의 키, 도장이 찍히는 종이, 옆 손님이 보는 머리 위의 한 줄과 소리, 이미 찍은 스탬프대의 조용한 한 줄");

  // 4. The book on the desktop: its key opens and shuts it, its button and Escape too.
  await a.locator("#world").focus();
  await a.keyboard.press("KeyJ");
  await until(a, () => !document.getElementById("sheet").hidden, null, { what: "J로 고슈인초 열기" });
  const first = await book(a);
  assert.deepEqual(
    [first.kind, first.title, first.inside, first.pages, first.sealed, first.cover, first.worn, first.seals, first.helpHidden],
    ["goshuin", "고슈인초", true, STANDS.length, ["festival"], "1/" + STANDS.length, false, 1, true],
    "고슈인초: 스탬프대마다 한 장, 찍은 장에 붉은 도장",
  );
  assert.match(first.dates[0], /^\d{4}\. \d{1,2}\. \d{1,2}\.$/, "찍은 날짜");
  assert.deepEqual(first.names, STANDS.map((stand) => stand.seal.name), "장마다 그곳의 이름");
  assert.equal(first.columns, 5, "넓은 화면에서는 한 줄에 다섯 장");
  assert.equal(await a.locator("#stamps").isHidden(), true, "단골 도장 카드와는 다른 것이다");
  await a.keyboard.press("KeyJ");
  await until(a, () => document.getElementById("sheet").hidden, null, { what: "J로 고슈인초 닫기" });
  await a.locator('#side button[aria-label="고슈인초"]').click();
  await until(a, () => !document.getElementById("sheet").hidden, null, { what: "버튼으로 고슈인초 열기" });
  await a.keyboard.press("Escape");
  await until(a, () => document.getElementById("sheet").hidden, null, { what: "Esc로 고슈인초 닫기" });

  // 5. The park's stands come with the park: A presses at the gate, the phone at the clock.
  await put(a, before("park"));
  await put(c, before("clock"));
  for (const page of [a, c]) {
    await until(page, () => window.__game.state.districts.park === "in", null, { what: `${page.label}: 공원이 들어옴`, timeout: 60000 });
    await until(page, (ids) => ids.every((id) => window.__game.state.play.goshuin.drawn.includes(id)), parkIds, { what: `${page.label}: 공원의 스탬프대` });
  }
  assert.deepEqual((await stands(b)).drawn.filter((id) => parkIds.includes(id)), [], "공원을 읽지 않은 화면에는 공원의 스탬프대가 서 있지 않다");
  await useFocus(a, "도장 찍기");
  await pressed(a, "park");
  assert.deepEqual((await rally(a)).seals, ["festival", "park"]);
  await settle(c);
  await shot(c, "72-goshuin-park-stand-phone");
  await useFocus(c, "도장 찍기");
  await pressed(c, "clock");
  await until(c, () => document.getElementById("goshuin-moment")?.dataset.stand === "clock", null, { what: "휴대폰의 도장 종이" });
  await sleep(900);
  const card = await overlaps(c, "#goshuin-moment", "#stick, #jump, #help, #side, #top, #talk, #playground, #prompt");
  assert.deepEqual(card, { inside: true, over: [] }, "휴대폰: 도장이 찍히는 종이는 조이스틱, 점프 버튼, 도움말 상자, 위쪽 버튼과 겹치지 않는다");
  await shot(c, "72-goshuin-press-phone");
  await until(c, () => !document.getElementById("goshuin-moment"), null, { what: "휴대폰의 종이가 들어감" });

  // 6. The book on the phone: its button opens it over the lower part of the screen, two pages across.
  await c.locator('#side button[aria-label="고슈인초"]').tap();
  await until(c, () => !document.getElementById("sheet").hidden, null, { what: "휴대폰에서 고슈인초 열기" });
  const small = await book(c);
  assert.deepEqual([small.inside, small.pages, small.sealed, small.cover, small.columns, small.helpHidden], [true, STANDS.length, ["clock"], "1/" + STANDS.length, 2, true], "휴대폰의 고슈인초: 화면 안에 두 장씩");
  assert.ok(small.narrowest >= 150, `휴대폰에서도 한 장이 읽을 만큼 크다: ${small.narrowest}px`);
  // The page pressed last lands again as the book opens: the picture waits for the ink.
  await sleep(1800);
  await shot(c, "73-goshuin-book-phone");
  await c.locator(".gs-page.sealed").scrollIntoViewIfNeeded();
  await sleep(300);
  await shot(c, "73-goshuin-book-page-phone");
  await c.locator("#sheet-close").tap();
  await until(c, () => document.getElementById("sheet").hidden, null, { what: "휴대폰에서 고슈인초 닫기" });
  await a.keyboard.press("KeyJ");
  await until(a, () => document.querySelectorAll("#sheet .gs-page.sealed").length === 2, null, { what: "A의 책에 두 장" });
  await sleep(1800);
  await shot(a, "73-goshuin-book-desktop");
  await a.keyboard.press("KeyJ");
  pass("고슈인: 공원의 스탬프대는 공원과 함께 서고, 데스크톱과 휴대폰에서 고슈인초가 열리며 휴대폰에서 다른 버튼과 겹치지 않음");

  // 7. The book is the guest's across visits: a reload is a new guest to the room, and the room hears what the book has.
  await a.reload();
  await enter(a, "동규", "a", 0);
  await watch(a);
  assert.deepEqual((await rally(a)).seals, ["festival", "park"], "다시 온 손님의 책은 그대로다");
  await until(a, () => window.__game.state.me.seals > 0, null, { what: "방이 지난 방문의 도장을 안다" });
  await put(a, before("festival"));
  await until(a, () => window.__game.state.play.goshuin.read.includes("festival"), null, { what: "지난 방문에 찍은 스탬프대의 한 줄" });
  assert.equal(await act(a, "도장 찍기").count(), 0, "지난 방문에 찍은 스탬프대에는 키가 없다");

  // 8. The third seal fills this server's short rally: everyone is told once, the book opens with 満願, and A wears the seal.
  await put(a, before("lane"));
  await put(b, before("lane", 1.4, 1.2));
  await useFocus(a, "도장 찍기");
  await pressed(a, "lane");
  const FULL = "동규 님이 고슈인초를 다 채웠어요! 満願";
  await toasted(b, FULL);
  await toasted(c, FULL);
  for (const page of all) assert.equal(await until(page, (id) => window.__game.state.guests.find((guest) => guest.id === id)?.look.seal === true, a.guestId, { what: `${page.label}: 다 채운 손님의 모습` }), true);
  for (const page of [b, c]) assert.equal(await until(page, (id) => window.__game.state.actors.find((actor) => actor.id === id)?.seal === true, a.guestId, { what: `${page.label}: 이름표의 붉은 도장` }), true);
  assert.deepEqual([await sealOf(b, b.guestId), await sealOf(b, c.guestId)], [false, false], "다 채우지 않은 손님의 이름표에는 없다");
  assert.equal((await stagedPlay(b, "goshuin", a.guestId, 1)).notes.said.text, "고슈인초 완성! 満願");
  await settle(b);
  await shot(b, "74-goshuin-full-seen-desktop");
  await until(a, () => !document.getElementById("sheet").hidden && document.querySelector("#sheet .gs-cover.worn .gs-done"), null, { what: "다 채운 고슈인초가 열림" });
  const done = await book(a);
  assert.deepEqual([done.sealed, done.worn, (await rally(a)).worn], [["festival", "lane", "park"], true, true], "다 채운 책의 표지에 満願");
  assert.equal(done.lede, "새 스탬프대가 생겼어요. " + (STANDS.length - 3) + "곳이 남았어요.", "다 채운 뒤에 장이 늘어난 책: 표는 그대로이고 남은 곳을 말한다");
  await sleep(1500);
  await shot(a, "74-goshuin-full-book-desktop");
  await a.keyboard.press("Escape");
  // Told once: a later seal is a seal like any other.
  await put(a, before("cart"));
  await useFocus(a, "도장 찍기");
  await pressed(a, "cart");
  await sleep(600);
  for (const page of [b, c]) assert.equal((await toasts(page)).filter((line) => line === FULL).length, 1, `${page.label}: 다 채웠다는 말은 한 번만`);

  // 9. The mark is the guest's on their next visit too.
  await a.reload();
  await enter(a, "동규", "a", 0);
  assert.equal((await state(a)).me.look.seal, true, "다음 방문에도 표를 달고 온다");
  for (const page of [b, c]) await until(page, (id) => window.__game.state.actors.find((actor) => actor.id === id)?.seal === true, a.guestId, { what: `${page.label}: 다시 온 손님의 이름표` });
  assert.deepEqual((await toasts(b)).filter((line) => line === FULL).length, 1, "다시 왔다고 또 알리지 않는다");
  await put(a, before("festival", 0.3));
  await put(c, before("festival", 2.1, -0.5));
  await put(b, before("festival", 2.4, 0.7));
  await settle(c);
  await settle(b);
  await shot(c, "75-goshuin-mark-phone");
  await shot(b, "75-goshuin-mark-desktop");

  assert.deepEqual(guests.flatMap((page) => page.errors), [], "고슈인: 페이지 오류가 없어야 한다");
  assert.deepEqual(guests.flatMap((page) => page.consoleErrors), [], "고슈인: 콘솔 오류가 없어야 한다");
  pass("고슈인 완성: 다시 들어와도 책이 그대로이고, 세 번째 도장에 방의 모두가 한 번 듣고, 그 손님은 다음 방문에도 이름표에 붉은 도장을 달고 있음");
}

/**
 * 데마에 (出前). Three browsers in a cart of their own, on a server whose every delivery goes to the 선술집
 * and whose limit is short: A takes the okamochi at the cart's flank, B sees it in A's hand, and only A
 * sees the lantern at the door. A walks (the soup stays), runs (it spills) and jumps (it spills a lot),
 * hands the bowl over at the door and reads the result card and the class board; the phone takes one and
 * gives it up; and on the phone the delivery's strip and its card lie on nothing else, the game's banner
 * included.
 */
async function demaeRound() {
  const base = await startServer(DEMAE_TEST_RULES).address();
  assert.ok(base, "데마에 서버 주소를 읽지 못했다");
  const address = `${base}/?room=demae-${Math.random().toString(36).slice(2, 8)}&weather=rain${software ? "&quality=low" : ""}`;
  const a = await openGuest("데스크톱 A (데마에)", desktop, { address });
  await enter(a, "동규", "a", 0, { aff: ["서울", "3"] });
  const b = await openGuest("데스크톱 B (데마에)", desktop, { address });
  await enter(b, "하루", "b", 1);
  const c = await openGuest("휴대폰 C (데마에)", phone, { address });
  await enter(c, "민지", "d", 2);
  const all = [a, b, c];
  await everyoneSees("손님 세 명", () => window.__game.state.guests.length === 3);

  const to = ADDRESSES[DEMAE_TEST_RULES.demaeTo - 1];
  const door = { x: to.at[0], z: to.at[2], yaw: to.facing };
  const pickup = { x: DEMAE.pickup.at[0], z: DEMAE.pickup.at[2], yaw: DEMAE.pickup.yaw };
  /** Puts a guest somewhere, turned (and their camera with them) the way `yaw` looks. */
  const put = async (page, { x, z, yaw }) => {
    await game(page, ([px, pz, turn]) => window.__game.teleport(px, pz, turn), [x, z, yaw]);
    await game(page, (turn) => window.__game.game.director.faceAlong(turn), yaw);
    await until(page, ([px, pz]) => Math.hypot(window.__game.state.me.x - px, window.__game.state.me.z - pz) < 0.4, [x, z], { what: `${page.label}: 방이 아는 자리` });
  };
  const demae = (page) => game(page, () => window.__game.state.demae);
  const scene = (page) => game(page, () => window.__game.state.play.demae);
  const heard = (page, kind, more = {}) =>
    until(page, ([want, extra]) => window.__game.events.findLast((event) => event.kind === want && Object.entries(extra).every(([key, value]) => event[key] === value)) ?? null, [kind, more], { what: `${page.label}: ${kind} ${JSON.stringify(more)}` });
  /** What of the page lies over a box of it, by id: the things a thumb presses and the boxes a guest reads. */
  const overlaps = (page, selector, others = "#stick, #jump, #help, #side, #top, #talk, #playground, #toast.show") =>
    page.evaluate(
      ([own, rest]) => {
        const box = document.querySelector(own).getBoundingClientRect();
        const shown = [...document.querySelectorAll(rest)].filter((node) => node.checkVisibility?.({ visibilityProperty: true }) ?? !node.hidden);
        return {
          inside: box.width > 0 && box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight,
          over: shown.filter((node) => { const r = node.getBoundingClientRect(); return r.width > 0 && r.left < box.right && box.left < r.right && r.top < box.bottom && box.top < r.bottom; }).map((node) => node.id),
        };
      },
      [selector, others],
    );
  const kind = (page) => (isPhone(page) ? "phone" : "desktop");

  // 1. The okamochi waits at the cart's flank for everyone, solid, with the board beside it; nobody carries and nobody has a marker.
  for (const page of all) {
    const seen = await until(page, () => (window.__game.state.play.demae?.rack ? window.__game.state.play.demae : null), null, { what: `${page.label}: 포장마차 옆의 오카모치`, timeout: 60000 });
    assert.deepEqual([seen.solid, seen.held, seen.marker], [1, {}, null], `${page.label}: 오카모치가 서 있고 아무도 들고 있지 않다`);
    const mine = await demae(page);
    assert.deepEqual([mine.carrying, mine.strip, mine.card, mine.sign], [false, false, null, []], `${page.label}: 배달이 없는 화면`);
    assert.equal(await page.locator("#demae").isHidden(), true);
  }
  // A guest cannot walk through it: a walk at it from the alley's side ends short of its middle.
  await put(a, { x: pickup.x + 0.2, z: pickup.z, yaw: pickup.yaw });
  await game(a, ([x, z]) => window.__game.walkTo(x, z), [DEMAE.pickup.rack[0], DEMAE.pickup.rack[2]]);
  await sleep(1800);
  assert.ok((await state(a)).pose.x > DEMAE.pickup.box.maxX + 0.2, "오카모치는 지나갈 수 없다");
  // Away from it, with an empty hand, it says what it is; the key is over it at the cart's flank.
  await put(a, pickup);
  await put(b, { x: pickup.x + 0.9, z: pickup.z + 1.2, yaw: Math.atan2(-0.9, -1.2) });
  // Beside A and a little up the flank: nearer the okamochi than the bench behind them.
  await put(c, { x: pickup.x - 0.05, z: pickup.z + 0.55, yaw: pickup.yaw });
  await act(a, "배달 가기").waitFor();
  await barStatus(a, "배달 나가는 오카모치예요.");
  await act(c, "배달 가기").waitFor();
  // The caption is keyed off B's camera ground (src/play/demae.js), not their feet: after a park round the follow may still sit over the park for a beat.
  await until(b, () => window.__game.state.play.demae?.read === true, null, { what: "빈손으로 가까이 온 손님에게 오카모치가 이름을 말한다" });
  await settle(a);
  await settle(c);
  await shot(a, "80-demae-pickup-desktop");
  await shot(c, "80-demae-pickup-phone");
  assert.deepEqual(await overlaps(c, "#prompt"), { inside: true, over: [] }, "휴대폰: 오카모치 위의 키는 화면 안에 있고 다른 버튼과 겹치지 않는다");
  pass("데마에: 포장마차 옆에 오카모치와 반 순위 판이 서 있고, 지나갈 수 없으며, 그 위에 키가 뜸");

  // 2. A takes a delivery: the owner calls the address, the box is in A's hand on every page, and only A has the lantern.
  await useFocus(a, "배달 가기");
  const taken = await heard(a, "played", { play: "demae", id: a.guestId });
  assert.equal(taken.to, to.id);
  await ownerSays(a, "demae", OWNER_LINE.demae({ to: to.id }), a.guestId);
  const mine = await until(a, () => (window.__game.state.demae.carrying ? window.__game.state.demae : null), null, { what: "A의 배달" });
  assert.deepEqual([mine.to, mine.soup, mine.strip, mine.card], [to.id, 100, true, null]);
  assert.equal(await a.locator("#demae-name").textContent(), to.name);
  assert.equal(await a.locator("#demae-soup").textContent(), "100%");
  await barStatus(a, to.name + "으로 배달 중이에요.");
  assert.equal(await act(a, "배달 가기").count(), 0, "든 손님에게는 배달 가기가 뜨지 않는다");
  for (const page of all) {
    const seen = await until(page, (id) => (window.__game.state.play.demae.held[id]?.shown ? window.__game.state : null), a.guestId, { what: `${page.label}: A의 손에 든 오카모치` });
    const actor = seen.actors.find((item) => item.id === a.guestId);
    const box = seen.play.demae.held[a.guestId].at;
    assert.equal(actor.hold, "hold_can", `${page.label}: 든 팔의 자세`);
    assert.ok(Math.hypot(box[0] - actor.hand[0], box[1] - actor.hand[1], box[2] - actor.hand[2]) < 0.2, `${page.label}: 오카모치는 손에 있다 (${box} 대 ${actor.hand})`);
    assert.equal(seen.guests.find((guest) => guest.id === a.guestId).hold, "okamochi");
  }
  const marked = await until(a, () => (window.__game.state.play.demae.marker?.lantern ? window.__game.state.play.demae.marker : null), null, { what: "A의 出前 등불" });
  assert.equal(marked.to, to.id);
  assert.equal(marked.beam, true);
  assert.ok(Math.hypot(marked.at[0] - door.x, marked.at[1] - door.z) < 0.6, "등불은 주소에 선다");
  assert.deepEqual([(await scene(b)).marker, (await scene(c)).marker], [null, null], "등불은 든 손님에게만 보인다");
  assert.deepEqual([(await demae(b)).carrying, await b.locator("#demae").isHidden()], [false, true], "다른 손님의 화면에는 배달 띠가 없다");
  await settle(a);
  await settle(b);
  await shot(a, "81-demae-taken-desktop");
  await shot(b, "81-demae-box-seen-desktop");
  await put(c, { x: pickup.x + 0.2, z: pickup.z + 1.5, yaw: Math.atan2(-0.2, -1.5) });
  await settle(c);
  await shot(c, "81-demae-box-seen-phone");
  assert.deepEqual(await overlaps(a, "#demae", "#help, #side, #top, #talk, #playground"), { inside: true, over: [] }, "데스크톱: 배달 띠는 다른 상자와 겹치지 않는다");
  pass("데마에: 배달을 받으면 사장님이 주소를 부르고, 세 화면에서 오카모치가 손에 들리며, 등불은 든 손님에게만 섬");

  // 3. Walking keeps the soup; a run spills it; a jump spills a lot, at the take-off and at the landing.
  await put(a, { x: 0.4, z: 22, yaw: Math.PI });
  await a.locator("#world").focus();
  await sleep(1200);
  assert.equal((await demae(a)).soup, 100, "서 있는 동안은 그대로");
  await a.keyboard.down("KeyW");
  await sleep(2200);
  const walked = await demae(a);
  assert.deepEqual([walked.soup, walked.spilt.run], [100, 0], "걸어서는 한 방울도 흘리지 않는다");
  assert.ok((await state(a)).pose.z < 20, "걸어서 나아갔다");
  await a.keyboard.down("ShiftLeft");
  await until(a, () => window.__game.state.pose.running, null, { what: "달리기" });
  await sleep(2000);
  await shot(a, "82-demae-running-desktop");
  await a.keyboard.up("ShiftLeft");
  await a.keyboard.up("KeyW");
  const ran = await demae(a);
  assert.ok(ran.soup < 100 && ran.soup >= 85, `2초 달리면 조금 흘린다: ${ran.soup}`);
  assert.ok(ran.spilt.run > 2 && ran.spilt.jump === 0, JSON.stringify(ran.spilt));
  assert.equal(await a.locator("#demae-soup").textContent(), ran.soup + "%");
  await sleep(1600);
  assert.equal((await demae(a)).slosh, 0, "걸음을 멈추면 출렁임이 가라앉는다");
  await a.keyboard.down("Space");
  await until(a, () => window.__game.state.demae.spilt.jump > 0, null, { what: "점프에 흘림" });
  assert.match(await a.locator("#demae-note").textContent(), /^점프! −10$/, "띠가 무엇에 얼마나 흘렸는지 잠깐 말한다");
  await sleep(200);
  await a.keyboard.up("Space");
  const landed = await until(a, () => (window.__game.state.demae.spilt.land > 0 ? window.__game.state.demae : null), null, { what: "착지에 흘림" });
  assert.deepEqual([landed.spilt.jump, landed.spilt.land, landed.soup], [10, 5, ran.soup - 15], "점프 한 번에 뛸 때 10, 내려설 때 5");
  await heard(b, "played", { play: "jump", id: a.guestId });
  pass(`데마에: 걸으면 100%, 2초 달려 ${ran.soup}%, 점프 한 번에 ${landed.soup}%`);

  // 4. At the door: the key, the bowl handed over, the card, the line over the head, and the board.
  await put(a, { x: door.x + 1.6, z: door.z + 0.4, yaw: Math.atan2(-1.6, -0.4) });
  await put(b, { x: door.x + 2.2, z: door.z + 2.4, yaw: Math.atan2(-2.2, -2.4) });
  await settle(a);
  await shot(a, "83-demae-door-desktop");
  await game(a, ([x, z]) => window.__game.walkTo(x, z), [door.x, door.z]);
  await act(a, "배달 왔습니다!").waitFor();
  assert.equal((await demae(a)).soup, landed.soup, "걸어서 다가가는 길은 흘리지 않는다");
  await sleep(900);
  await useFocus(a, "배달 왔습니다!");
  const done = await heard(a, "delivered", { id: a.guestId });
  assert.deepEqual([done.to, done.soup, done.rank, done.only], [to.id, landed.soup, 1, a.guestId]);
  assert.ok(done.score >= done.soup && done.ms > 5000, JSON.stringify(done));
  const after = await until(a, () => (window.__game.state.demae.card ? window.__game.state.demae : null), null, { what: "결과 카드" });
  assert.deepEqual([after.carrying, after.strip, after.card.kind, after.last.score, after.best.score], [false, false, "done", done.score, done.score]);
  for (const text of ["배달 완료! " + to.name, done.score + "점", "국물 " + done.soup + "%", "오늘 밤 내 최고 기록!", "서울 3반 오늘 밤 1위"]) assert.ok(after.card.text.includes(text), `결과 카드에 "${text}": ${after.card.text}`);
  assert.deepEqual(await overlaps(a, "#demae-card", "#help, #side, #top, #talk, #playground"), { inside: true, over: [] }, "데스크톱: 결과 카드는 다른 상자와 겹치지 않는다");
  await shot(a, "84-demae-card-desktop");
  const shout = await stagedPlay(b, "demae_done", a.guestId, 0);
  assert.deepEqual(shout.notes.said, { text: `배달 완료! ${done.score}점`, tone: "guest" }, "B는 A의 머리 위에서 점수를 읽는다");
  await shot(b, "84-demae-done-seen-desktop");
  for (const page of all) {
    await until(page, (id) => !window.__game.state.play.demae.held[id] && window.__game.state.guests.find((guest) => guest.id === id).hold === undefined, a.guestId, { what: `${page.label}: A의 손이 빔` });
    const board = await until(page, () => (window.__game.state.demae.sign.length ? window.__game.state.demae : null), null, { what: `${page.label}: 배달 반 순위 판` });
    assert.deepEqual([board.sign, board.board.map((row) => [row.campus, row.cls, row.best, row.plays])], [[["서울", 3, done.score]], [["서울", 3, done.score, 1]]], `${page.label}: 판에 서울 3반`);
  }
  assert.equal((await scene(a)).marker, null, "배달이 끝나면 등불이 꺼진다");
  const listed = await (await fetch(base + "/festival")).json();
  assert.deepEqual(listed.leaderboards.demae.classes.map((row) => [row.campus, row.cls, row.best]), [["서울", 3, done.score]], "GET /festival의 배달 순위");
  await put(a, pickup);
  await put(b, { x: pickup.x + 1.1, z: pickup.z + 0.9, yaw: Math.atan2(-1.6, -0.5) });
  await settle(b);
  await shot(b, "84-demae-board-desktop");
  pass(`데마에: 주소에서 그릇을 건네 ${done.score}점, 결과 카드와 머리 위의 한 줄, 포장마차의 반 순위 판과 GET /festival`);

  // 5. The phone takes one: the strip lies on nothing else, also with the game's banner up; then 그만두기, twice.
  await put(c, pickup);
  await useFocus(c, "배달 가기");
  await heard(c, "played", { play: "demae", id: c.guestId });
  await until(c, () => window.__game.state.demae.strip, null, { what: "휴대폰의 배달 띠" });
  await settle(c);
  assert.deepEqual(await overlaps(c, "#demae"), { inside: true, over: [] }, "휴대폰: 배달 띠는 조이스틱, 점프 버튼, 도움말 상자, 위쪽 버튼, 사진과 고슈인초 버튼과 겹치지 않는다");
  assert.equal(await c.locator("#side button").count(), 2, "사진 버튼과 고슈인초 버튼이 그대로 있다");
  await shot(c, "85-demae-strip-phone");
  // The game's banner: B opens 깡통차기 on the field and the phone walks by with its bowl.
  const circle = contract.world.park.kankeri.circle;
  await put(b, { x: circle.x, z: circle.z + 1.7, yaw: Math.PI });
  await put(c, { x: circle.x + 4, z: circle.z + 4, yaw: Math.atan2(-4, -4) });
  await until(b, () => window.__game.state.districts.park === "in", null, { what: "B의 공원", timeout: 60000 });
  await until(c, () => window.__game.state.districts.park === "in", null, { what: "C의 공원", timeout: 60000 });
  await useFocus(b, "깡통차기");
  await until(c, () => !document.getElementById("playground").hidden, null, { what: "휴대폰에 놀이 띠" });
  await settle(c);
  assert.deepEqual(await overlaps(c, "#demae"), { inside: true, over: [] }, "휴대폰: 놀이 띠가 떠 있어도 배달 띠는 겹치지 않는다");
  assert.deepEqual(await overlaps(c, "#playground", "#stick, #jump, #help, #side, #top, #talk, #demae"), { inside: true, over: [] });
  await barStatus(c, to.name + "으로 배달 중이에요.");
  await shot(c, "85-demae-strip-and-banner-phone");
  assert.equal((await demae(c)).carrying, true, "곁을 지나가기만 해서는 배달이 끝나지 않는다");
  // 그만두기 asks twice.
  await c.locator("#demae-quit").tap();
  await until(c, () => document.querySelector("#demae-quit span").textContent === "한 번 더", null, { what: "한 번 더" });
  assert.equal((await demae(c)).carrying, true, "한 번 눌러서는 그만두지 않는다");
  await c.locator("#demae-quit").tap();
  const quit = await heard(c, "undelivered", { id: c.guestId });
  assert.deepEqual([quit.to, quit.why], [to.id, "quit"]);
  const gone = await until(c, () => (window.__game.state.demae.card ? window.__game.state.demae : null), null, { what: "휴대폰의 취소 카드" });
  assert.deepEqual([gone.carrying, gone.strip, gone.card.kind, gone.last.why], [false, false, "failed", "quit"]);
  assert.ok(gone.card.text.includes("배달 취소"), gone.card.text);
  assert.deepEqual(await overlaps(c, "#demae-card"), { inside: true, over: [] }, "휴대폰: 결과 카드는 다른 버튼과 겹치지 않는다");
  await shot(c, "86-demae-quit-phone");
  for (const page of all) await until(page, (id) => !window.__game.state.play.demae.held[id], c.guestId, { what: `${page.label}: C의 손이 빔` });
  assert.deepEqual((await demae(a)).board.map((row) => row.plays), [1], "그만둔 배달은 순위에 세지 않는다");
  // B opened a game with nothing in hand; one who joins it with a bowl puts the bowl down.
  await game(b, () => window.__game.game.leaveGame());
  await until(b, () => window.__game.state.game === null, null, { what: "놀이가 접힘" });
  for (const page of all) assert.deepEqual(page.errors, [], `${page.label}: 페이지 오류 없음`);
  pass("데마에: 휴대폰에서 배달 띠와 결과 카드가 다른 버튼, 놀이 띠와 겹치지 않고, 그만두기는 두 번 눌러야 함");
}

/**
 * ベーゴマ (shared/beigoma.js) in a cart of its own: three guests at the chalk ring west of the can.
 * They open it, throw along the way they face, see the tops, and read the result once a top leaves the ring.
 */
async function beigomaRound() {
  const base = await startServer(BEIGOMA_RULES).address();
  assert.ok(base, "베이고마 서버 주소를 읽지 못했다");
  const address = `${base}/?room=beigoma-${Math.random().toString(36).slice(2, 8)}&weather=rain${software ? "&quality=low" : ""}`;
  const a = await openGuest("데스크톱 A (베이고마)", desktop, { address });
  await enter(a, "동규", "a", 0);
  const b = await openGuest("데스크톱 B (베이고마)", desktop, { address });
  await seasoned(b);
  await enter(b, "하루", "b", 1);
  const c = await openGuest("휴대폰 C (베이고마)", phone, { address });
  await enter(c, "민지", "d", 2);
  const all = [a, b, c];
  await everyoneSees("손님 세 명", () => window.__game.state.guests.length === 3);

  const { dohyo, stand } = contract.world.park.beigoma;
  const { circle } = contract.world.park.kankeri;
  const NAME = "베이고마";
  const clear = [stand.x, stand.z - 0.95];
  const rim = (turns) => {
    const x = dohyo.x + Math.cos(turns) * (dohyo.radius + 0.5);
    const z = dohyo.z + Math.sin(turns) * (dohyo.radius + 0.5);
    return [x, z, Math.atan2(dohyo.x - x, dohyo.z - z)];
  };
  const put = async (page, spot) => {
    await game(page, ([x, z, turn]) => window.__game.teleport(x, z, turn), spot);
    await game(page, (turn) => window.__game.game.director.faceAlong(turn), spot[2]);
    await until(page, ([x, z]) => Math.hypot(window.__game.state.me.x - x, window.__game.state.me.z - z) < 0.4, spot, { what: `${page.label}: 방이 아는 자리` });
  };
  const phase = (name, what) => everyoneSees(what, (wanted) => window.__game.state.game?.phase === wanted, name);

  await put(a, [...clear, 0]);
  await put(c, [clear[0] + 0.35, clear[1] - 0.15, 0.2]);
  await put(b, [circle.x + 1.2, circle.z, Math.PI]);
  for (const page of all) await until(page, () => window.__game.state.districts.park === "in", null, { what: `${page.label}: 공원이 들어옴`, timeout: 60000 });
  await act(a, NAME).waitFor();
  await act(b, "깡통차기").waitFor();
  assert.equal(await act(a, "깡통차기").count(), 0, "도효에서는 깡통의 키가 뜨지 않는다");
  await useFocus(a, NAME);
  await phase("gathering", "모으는 중");
  const opened = await until(a, () => !document.getElementById("guide").hidden, null, { what: "처음 연 손님에게 놀이 방법이 뜸" }).then(() =>
    a.evaluate(() => document.getElementById("guide").dataset.kind),
  );
  assert.equal(opened, "beigoma");
  await a.locator("#guide-ok").click();
  await put(b, [clear[0] - 0.35, clear[1] + 0.1, 0.3]);
  await useFocus(b, "끼기");
  await useFocus(c, "끼기");
  if (!(await c.evaluate(() => document.getElementById("guide").hidden))) await c.locator("#guide-close").tap();
  await everyoneSees("세 명이 낌", () => window.__game.state.game?.players.length === 3);
  await shot(a, "87-beigoma-gathering-desktop");
  await shot(c, "87-beigoma-gathering-phone");
  await sleep(plays.beigoma.cooldownMs + 200);
  await useFocus(a, "시작");
  await phase("throwing", "던지는 중");
  assert.equal((await state(a)).game.it, undefined, "술래는 없다");
  await put(a, rim(0));
  await put(b, rim(Math.PI / 2));
  await put(c, rim(-Math.PI / 2));
  for (const page of all) await useFocus(page, "던지기");
  await until(a, () => Object.values(window.__game.state.game?.tops ?? {}).filter(Boolean).length >= 2, null, { what: "팽이 둘" });
  await until(a, () => window.__game.game.tops.count() >= 1, null, { what: "화면에 팽이" });
  await shot(a, "88-beigoma-tops-desktop");
  await shot(c, "88-beigoma-tops-phone");
  await until(
    a,
    () => {
      const gameState = window.__game.state.game;
      const tops = gameState?.tops ?? {};
      return Object.values(tops).some((top) => top?.out) || gameState?.phase === "over";
    },
    null,
    { timeout: 25000, what: "팽이가 나가거나 판이 끝남" },
  );
  await phase("over", "결과");
  await until(a, () => document.getElementById("playground").classList.contains("result"), null, { what: "결과 카드" });
  const title = await a.locator("#playground-title").innerText();
  assert.match(title, /승리|무승부/);
  await shot(a, "89-beigoma-result-desktop");
  await shot(c, "89-beigoma-result-phone");
  pass("베이고마: 도효에서 열고, 바라보는 쪽으로 던지고, 팽이가 보이고, 결과가 뜬다");
}

async function finish() {
  for (const bot of bots) bot.leave();
  await browser?.close();
  for (const child of servers) child.kill();
}

try {
  browser = await chromium.launch({ args: glArgs });
  const alone = { ladle: ladleAndPranks, join: ladleInTheAlley, festival: festivalRound, fireworks: fireworksRound, goldfish: goldfishRound, takoyaki: takoyakiRound, park: parkRound, kankeri: kankeriRound, daruma: darumaRound, keidoro: keidoroRound, beigoma: beigomaRound, goshuin: goshuinRound, demae: demaeRound }[only];
  if (alone) {
    await alone();
    await finish();
    process.exit(0);
  }
  assert.equal(only, null, `RAMEN_ONLY는 ladle, join, festival, fireworks, goldfish, takoyaki, park, kankeri, daruma, keidoro, beigoma, goshuin, demae 가운데 하나여야 한다: ${only}`);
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

  // 1a. 공원: A walks from the spawn onto the field, and B sees A there from the end of the side lane.
  await parkWalk(a, b, c);

  // 1b. 공개 골목. Without an invite there is nothing to pick: the start card says how many guests are in
  // the public alley, and a bare address and a link to what was 2호점 or 3호점 all lead into it.
  const bare = (room = null) => "/" + [room && "room=" + room, software && "quality=low"].filter(Boolean).map((part, n) => (n ? "&" : "?") + part).join("");
  const loaded = (page) =>
    until(page, () => ["start", "error"].includes(window.__game?.boot.stage), null, { timeout: 90000, what: "loading" });
  const doorSays = (page, text) =>
    until(page, (wanted) => document.querySelector("#door").textContent === wanted, text, { what: `시작 카드의 한 줄 "${text}"` });
  const walkIn = async (page, name) => {
    await page.locator("#name").fill(name);
    await page.getByRole("button", { name: "골목으로 들어가기" }).click();
    await until(page, () => window.__game.state?.me, null, { what: name + " 입장" });
  };
  const forget = async (page) => {
    guests.splice(guests.indexOf(page), 1);
    await page.context().close();
  };
  const FULL = "골목이 가득 찼어요. 잠시 뒤에 다시 와 주세요.";
  if (deployed) console.log("SKIP 공개 골목: 떠 있는 서버의 공개 골목에는 실제 손님이 있음");
  else {
    const early = await joinBot(url, "bambi-3", "먼저 온 손님", 3);
    const e = await openGuest("데스크톱 E", desktop, { address: url + bare() });
    await loaded(e);
    await doorSays(e, "지금 골목에 손님 1명");
    assert.equal(await e.locator("#servers, label.server").count(), 0, "시작 카드에 고를 서버 목록이 없다");
    await shot(e, "02-start-card-desktop");
    await walkIn(e, "골목 손님");
    await until(e, () => window.__game.state.alley?.public === true, null, { what: "공개 골목의 소식" });
    const there = await state(e);
    assert.deepEqual(
      [there.room, there.alley.chain, there.guests.map((guest) => guest.name).sort()],
      ["bambi", [], ["골목 손님", "먼저 온 손님"]],
      "코드 없이 온 손님은 공개 골목에서, 예전 3호점 링크로 먼저 온 손님을 본다",
    );
    await pillSays(e, "밤비 골목 · 2명");
    assert.match(await e.locator("#guests").getAttribute("aria-label"), /^밤비 골목 · 손님 2명 · 오늘 밤 포장마차 \d+곳$/);
    assert.ok(await e.locator("#servers-open").isHidden(), "공개 골목에는 서버 버튼이 없다");
    assert.equal(await e.locator("#lamps .lamp").count(), 0, "서버마다 켜던 등불 줄도 없다");

    // A link someone shared when there were three public servers still works, and leads here.
    const g = await openGuest("데스크톱 G", desktop, { address: url + bare("bambi-2") });
    await loaded(g);
    await doorSays(g, "지금 골목에 손님 2명");
    await walkIn(g, "옛 링크 손님");
    assert.equal((await state(g)).room, "bambi", "예전 2호점 링크는 공개 골목으로 온다");
    for (const page of [e, g]) await until(page, () => window.__game.state.guests.length === 3, null, { what: "한 골목의 세 손님" });
    await pillSays(g, "밤비 골목 · 3명");
    const listed = await (await fetch(url + "/carts")).json();
    assert.deepEqual([listed.world.guests, listed.world.full], [3, false]);
    assert.deepEqual(listed.carts.map((cart) => [cart.code, cart.guests]), [["bambi", 3]], "셋 가운데 고르던 페이지가 읽는 목록에는 공개 골목 하나만 있다");
    await shot(e, "02-public-alley-desktop");
    early.leave();
    await forget(e);
    await forget(g);

    // An alley that fills while the card still shows it open turns the guest away, and the card comes back and says why.
    const small = startServer({ ...RULES, capacity: 1 });
    const smallUrl = await small.address();
    const f = await openGuest("데스크톱 F", desktop, { address: smallUrl + bare() });
    await loaded(f);
    const stale = { world: { seated: 0, seats: 6, waiting: 0, lineMax: 15, guests: 0, full: false }, weather: "rain" };
    await f.route("**/carts", (route) => route.fulfill({ json: stale }));
    const taker = await joinBot(smallUrl, "bambi", "마지막 자리 손님", 1);
    await f.locator("#name").fill("늦은 손님");
    await f.getByRole("button", { name: "골목으로 들어가기" }).click();
    await toastSays(f, FULL);
    await f.locator("#start").waitFor();
    assert.equal(await f.locator("#door").innerText(), FULL);
    assert.deepEqual([(await state(f)).started, await f.locator("#help").isHidden()], [false, true], "시작 카드로 돌아온다");
    assert.equal((await (await fetch(smallUrl + "/carts")).json()).world.full, true);
    await f.unroute("**/carts");
    taker.leave();
    await until(f, async () => !(await (await fetch("/carts", { cache: "no-store" })).json()).world.full, null, { what: "자리가 난 골목" });
    await walkIn(f, "늦은 손님");
    assert.equal((await state(f)).room, "bambi", "자리가 나면 같은 골목에 들어간다");
    await forget(f);
    small.kill();
    pass("공개 골목: 시작 카드에 고를 서버 없이 골목의 손님 수가 뜨고, 코드 없는 주소와 예전 2호점·3호점 링크가 모두 같은 골목에서 만나며, 안에는 서버 버튼과 등불 줄이 없고, 가득 찬 골목은 돌려보내 까닭을 말함");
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
  assert.ok(await a.locator("#line").isHidden(), "보낸 뒤에는 말 적는 줄이 접힌다");
  await a.keyboard.press("KeyT");
  await a.keyboard.type("보내지 않은 말");
  await a.keyboard.press("Escape");
  assert.ok(await a.locator("#line").isHidden(), "Esc는 말 적는 줄을 닫는다");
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

  // 점프: Space on a desktop and the round button on a phone; another browser draws the same arc.
  /** The highest a page draws guest `id` over `ms`, and the clips it shows them in meanwhile. */
  const topOf = (page, id, ms = 1300) =>
    page.evaluate(
      async ([guest, span]) => {
        let top = 0;
        const bases = new Set();
        const began = performance.now();
        while (performance.now() - began < span) {
          const actor = window.__game.game.actors.get(guest);
          top = Math.max(top, actor.rig.object.position.y);
          bases.add(actor.animator.state.base);
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        return { top, bases: [...bases], y: window.__game.game.actors.get(guest).rig.object.position.y };
      },
      [id, ms],
    );
  await stand(a, 0.4, 14);
  await a.locator("#world").focus();
  const sampled = Promise.all([topOf(a, a.guestId), topOf(b, a.guestId)]);
  await sleep(100);
  await a.keyboard.down("Space");
  await sleep(400);
  await a.keyboard.up("Space");
  const [ownJump, seenJump] = await sampled;
  assert.ok(ownJump.top > 0.5 && ownJump.top < 0.56, `누르고 있으면 0.55 m 가까이 뛴다 (${ownJump.top.toFixed(3)} m)`);
  assert.ok(seenJump.top > 0.45 && seenJump.top < 0.56, `다른 브라우저도 같은 높이로 그린다 (${seenJump.top.toFixed(3)} m)`);
  assert.ok(seenJump.bases.includes("jump_air"), `다른 브라우저가 공중의 클립을 본다 (${seenJump.bases.join(", ")})`);
  assert.deepEqual([ownJump.y, seenJump.y], [0, 0], "둘 다 땅에 내려선다");
  const leaps = (await state(c)).pose.leaps;
  const tapped = topOf(a, c.guestId, 1200);
  await sleep(100);
  await c.locator("#jump").tap();
  const hop = await tapped;
  assert.equal((await state(c)).pose.leaps, leaps + 1, "휴대폰의 점프 버튼으로 뛴다");
  assert.ok(hop.top > 0.1 && hop.top < ownJump.top, `톡 누르면 낮게 뛰고, 다른 브라우저도 본다 (${hop.top.toFixed(3)} m)`);
  pass(`점프: Space를 누르고 있으면 ${ownJump.top.toFixed(2)} m, 다른 브라우저에 ${seenJump.top.toFixed(2)} m로 보이고, 휴대폰 버튼을 톡 누르면 ${hop.top.toFixed(2)} m`);

  // The three stand close: A and B side by side, C a step ahead of them, every camera behind its guest.
  await stand(a, 0.6, 9);
  await stand(b, -0.6, 9);
  await stand(c, 0, 7.9);
  await sleep(600);
  for (const page of [a, b, c]) await watchPlay(page);
  // An emote a kind shows only to some guests (a sip, to one who holds a can) is not in the row here.
  const emotes = Object.values(kinds).filter((kind) => kind.offer === "emote" && !kind.shown);
  // The guest's own wheel: the emotes the registry offers, then the greetings, the chat line and the 장난 받지 않기 switch.
  await a.getByRole("button", { name: "인사", exact: true }).click();
  assert.deepEqual(
    (await wheelOf(a)).buttons.map((button) => button.label),
    [...emotes.map((kind) => kind.label), "인사말", "말하기", "장난 받지 않기"],
    "인사 버튼의 휠: 감정 표현은 등록부에서 나온다",
  );
  await closeWheel(a);
  // Tab held with a guest in focus opens that guest's wheel: C stands a step ahead of A.
  await a.locator("#world").focus();
  await a.keyboard.down("Tab");
  await until(a, () => !document.getElementById("wheel").hidden, null, { what: "바라보는 손님의 휠" });
  assert.equal((await wheelOf(a)).title, "민지 님", "바라보는 손님이 있으면 그 손님의 휠");
  await closeWheel(a);
  // With nobody near, Tab opens the guest's own wheel; the mouse picks a slice by its direction and letting Tab go does it.
  await stand(a, 0.6, 12.5);
  await a.locator("#world").focus();
  await a.keyboard.down("Tab");
  await until(a, () => !document.getElementById("wheel").hidden, null, { what: "Tab을 누르는 동안의 휠" });
  const ownWheel = await wheelOf(a);
  assert.equal(ownWheel.title, "나", "바라보는 손님이 없으면 내 휠");
  const firstSlice = ownWheel.buttons[0];
  const middle = { x: ownWheel.width / 2, y: ownWheel.height / 2 };
  await a.mouse.move(middle.x, middle.y);
  await a.mouse.move((firstSlice.left + firstSlice.right) / 2, (firstSlice.top + firstSlice.bottom) / 2, { steps: 4 });
  assert.equal(await a.evaluate(() => document.querySelector("#wheel .slot.on span")?.innerText), emotes[0].label, "마우스를 민 쪽의 조각이 골라진다");
  await a.keyboard.up("Tab");
  for (const page of [a, b, c]) await heardPlay(page, "played", emotes[0].kind, a.guestId);
  await playedOut([a, b, c], emotes[0].kind, a.guestId);
  assert.ok(await a.locator("#wheel").isHidden(), "Tab을 떼면 고른 것을 하고 휠은 닫힌다");
  await stand(a, 0.6, 9);
  // The watch starts afresh, so the emote just played does not count as the next one played out.
  for (const page of [a, b, c]) await watchPlay(page);
  for (const kind of emotes) {
    await emote(a, kind.label);
    for (const page of [a, b, c]) await heardPlay(page, "played", kind.kind, a.guestId);
    await playedOut([a, b, c], kind.kind, a.guestId);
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

  // Picking a guest: a click on the body puts the prompt over them, a click elsewhere lets go of them and still walks.
  await stand(b, -0.6, 9);
  await pressOn(b, "body", a.guestId);
  await focusOn(b, a.guestId);
  let prompt = await promptOf(b);
  assert.deepEqual(
    [prompt.id, prompt.labels, prompt.off, prompt.more],
    [`guest:${a.guestId}`, ["하이파이브"], [false], false],
    "몸을 누른 손님 위에 그 손님에게 할 수 있는 첫 일이 E로 뜬다",
  );
  assert.deepEqual([(await state(b)).lastTap.did, (await state(b)).play.picked], ["pick", a.guestId]);
  assert.equal((await state(b)).walking, false, "손님을 고르는 누름은 걷지 않는다");
  const aside = await game(b, (pose) => window.__game.locate("ground", { x: pose.x - 1.6, z: pose.z - 1 }), (await state(b)).pose);
  await b.mouse.click(aside.x, aside.y);
  await until(b, () => window.__game.state.play.picked === null, null, { what: "다른 곳을 누르면 고른 손님을 놓음" });
  assert.deepEqual(
    [(await state(b)).lastTap.did, (await state(b)).walking],
    ["walk", true],
    "고른 손님을 놓는 누름도 걷는 누름이다",
  );
  await stand(b, -0.6, 9);
  const beside = await game(b, (id) => {
    const actor = window.__game.game.actors.get(id).rig.object.position;
    return window.__game.locate("ground", { x: actor.x + 0.75, z: actor.z });
  }, a.guestId);
  await b.mouse.click(beside.x, beside.y);
  await sleep(300);
  assert.deepEqual(
    [(await state(b)).lastTap.did, (await state(b)).play.picked],
    ["walk", null],
    "손님 발 옆의 바닥을 누르면 고르기가 아니라 걷기다",
  );
  await stand(b, -0.6, 9);
  await pressOn(b, "body", a.guestId);
  await until(b, (id) => window.__game.state.play.picked === id, a.guestId, { what: "다시 고르기" });
  await b.keyboard.press("Escape");
  await until(b, () => window.__game.state.play.picked === null, null, { what: "Esc는 고른 손님을 놓는다" });

  // 하이파이브 accepted: asked with E from the prompt, answered with Y on the bubble over the asker, played by both, seen by the third.
  const askMs = await a.evaluate(() => window.__game.game.client.rules.askMs);
  await pressOn(b, "body", a.guestId);
  await focusOn(b, a.guestId);
  await b.keyboard.press("KeyE");
  await toastSays(b, "동규 님께 하이파이브를 청했어요.");
  await until(b, () => window.__game.state.play.picked === null, null, { what: "청하면 고른 손님을 놓는다" });
  await until(a, () => !document.getElementById("ask").hidden, null, { what: "청을 받은 손님의 알림" });
  const asked = await askOf(a);
  assert.equal(asked.line, "하루 님이 하이파이브를 청해요");
  assert.match(asked.count, new RegExp(`^[${Math.round(askMs / 1000) - 1}${Math.round(askMs / 1000)}]초$`), "남은 시간을 센다");
  const askerHead = await game(a, (id) => window.__game.locate("head", id), b.guestId);
  assert.ok(
    askerHead.onScreen && Math.abs((asked.box.left + asked.box.right) / 2 - askerHead.x) < 160 && asked.box.bottom <= askerHead.y,
    `알림은 청한 손님의 머리 위에 뜬다 ${JSON.stringify({ box: asked.box, head: askerHead })}`,
  );
  assert.equal(await askOf(c), null, "청은 두 손님만 안다");
  await pressOn(a, "body", c.guestId);
  await sleep(200);
  assert.equal(await promptOf(a), null, "답할 청이 있는 동안에는 E 프롬프트가 뜨지 않는다");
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
  pass("손님 고르기와 하이파이브 받기: 바라보는 손님 위의 E로 청하고, 청한 손님 머리 위의 알림에서 Y로 받고, 둘이 마주 보고 손이 맞닿는 순간에 소리가 남");

  // Declined, from the phone: a tap on a name tag puts the prompt over that guest, and the prompt itself is the button.
  await pressOn(c, "tag", b.guestId);
  await focusOn(c, b.guestId);
  prompt = await promptOf(c);
  for (const button of prompt.buttons)
    assert.ok(button.width >= 44 && button.height >= 44 && button.left >= 0 && button.right <= prompt.width, `휴대폰 프롬프트는 엄지 크기로 화면 안에 있다 (${JSON.stringify(button)})`);
  await c.locator("#prompt").getByRole("button", { name: "하이파이브" }).tap();
  await until(b, () => !document.getElementById("ask").hidden, null, { what: "B가 청을 받음" });
  assert.equal((await askOf(b)).line, "민지 님이 하이파이브를 청해요");
  await b.locator("#ask-no").click();
  await toastSays(c, "하루 님이 다음에 하재요.");
  await askGone(b, "거절하면 알림이 사라진다");
  // A phone has no Tab: a long press on the guest opens their wheel, and a press beside it puts it away.
  assert.equal((await openWheel(c, b.guestId)).title, "하루 님", "휴대폰은 손님을 길게 눌러 그 손님의 휠을 연다");
  await closeWheel(c);
  assert.ok(
    !(await c.evaluate((id) => window.__game.events.some((e) => e.kind === "played" && e.play === "highfive" && e.id === id), c.guestId)),
    "거절한 하이파이브는 일어나지 않는다",
  );

  // Left to run out. Meanwhile the asker is told why they cannot ask anyone else.
  await pressOn(a, "body", c.guestId);
  await focusOn(a, c.guestId);
  await a.keyboard.press("KeyE");
  await until(c, () => !document.getElementById("ask").hidden, null, { what: "C가 청을 받음" });
  assert.equal((await askOf(c)).line, "동규 님이 하이파이브를 청해요");
  await pressOn(a, "body", b.guestId);
  // A's own copy of the request can land a frame after C's prompt is up, and the prompt dims with it.
  await until(
    a,
    (id) => window.__game.state.play.focus === `guest:${id}` && document.querySelector("#prompt [data-use]")?.getAttribute("aria-disabled") === "true",
    b.guestId,
    { what: "답을 기다리는 동안 다른 청은 흐리게 보인다" },
  );
  // A dimmed prompt still takes E, and the guest is told why.
  await a.keyboard.press("KeyE");
  // Within its cooldown the room would say "too soon", after it "you are still asking": either is the reason.
  await toastSays(a, /^(조금 쉬었다 해 주세요\.|먼저 청한 것의 답을 기다리는 중이에요\.)$/);
  await a.keyboard.press("Escape");
  await until(a, () => window.__game.state.play.picked === null, null, { what: "고른 손님 놓기" });
  await toastSays(a, "민지 님의 답이 없었어요.");
  await askGone(c, "시간이 지난 청은 알림에서 사라진다");
  assert.ok(
    await a.evaluate((id) => window.__game.events.some((e) => e.kind === "declined" && e.why === "expired" && e.to === id), c.guestId),
  );
  assert.equal(plays.highfive.consent, true);
  pass("하이파이브 거절과 시간 초과: 휴대폰은 이름표를 눌러 그 손님 위에 뜬 엄지 크기의 프롬프트로 청하고, 청한 손님은 까닭을 들음");

  // The props of later rounds are not downloaded until something asks for one, and then once.
  const propsFetched = (page) =>
    page.evaluate(() => performance.getEntriesByType("resource").filter((entry) => entry.name.endsWith("/models/props.glb")).length);
  // The loading bar never waits for them (`enter` checked that); the alley's cat asks for them once the visit has begun.
  assert.ok((await propsFetched(a)) <= 1, "소품은 한 번보다 많이 받지 않는다");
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
  await useFocus(c, "앉기");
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
    await playedOut([a, b, c], kind.kind, c.guestId);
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

  // 장난 받지 않기: a switch on the guest's own wheel, kept in the browser and told to the room.
  await b.getByRole("button", { name: "인사", exact: true }).click();
  assert.equal((await wheelOf(b)).buttons.find((button) => button.label === "장난 받지 않기").pressed, "false");
  await slot(b, "장난 받지 않기").click();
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
  assert.ok(await a.locator("#wheel").isHidden(), "인사말은 인사 버튼을 누르기 전에는 접혀 있어야 한다");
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
  await slot(a, "인사말").click();
  await slot(a, "맛있게 드세요!").click();
  assert.ok(await a.locator("#wheel").isHidden(), "인사를 건넨 뒤에는 휠이 닫혀야 한다");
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
  await slot(c, "인사말").tap();
  await slot(c, "안녕하세요!").tap();
  await logLine(a, "민지", "안녕하세요!").waitFor();
  pass("인사가 다른 손님에게 도착하고, 옆자리 손님이 고개를 돌렸다가 되돌림");

  // A typed line at the counter: Space is a letter, not a bite. The phone sends with its button.
  await a.locator("#world").focus();
  await a.keyboard.press("Enter");
  await a.keyboard.type("국물이 진하네요 씨발 ");
  await a.keyboard.press("Enter");
  for (const page of [b, c]) await logLine(page, "동규", "국물이 진하네요 **").waitFor();
  assert.equal(await remainingOf(a, a.guestId), fullBowl, "말에 든 빈칸은 한입 먹기가 아니다");

  // A phone has no T: 말하기 on the guest's own wheel opens the line.
  await c.getByRole("button", { name: "인사", exact: true }).tap();
  await slot(c, "말하기").tap();
  const field = c.locator("#line-text");
  await field.tap();
  assert.equal(await field.evaluate((el) => getComputedStyle(el).fontSize), "16px", "휴대폰이 화면을 확대하지 않는 글자 크기");
  await c.keyboard.type("저는 미소 버터 라멘이에요");
  const fieldBox = await field.boundingBox();
  const viewHeight = await c.evaluate(() => window.visualViewport.height);
  assert.ok(
    fieldBox.y > viewHeight / 2 && fieldBox.y + fieldBox.height <= viewHeight,
    `말 적는 줄은 자판이 남긴 화면의 아래 끝에 붙는다 (${JSON.stringify(fieldBox)}, ${viewHeight})`,
  );
  await shot(c, "08-typing-phone");
  await c.getByRole("button", { name: "보내기" }).tap();
  for (const page of [a, b]) await logLine(page, "민지", "저는 미소 버터 라멘이에요").waitFor();
  await logLine(c, "나", "저는 미소 버터 라멘이에요").waitFor();
  assert.ok(await c.locator("#line").isHidden(), "휴대폰에서도 보낸 뒤에는 말 적는 줄이 접힌다");
  await until(c, () => window.__game.state.camera === "bowl" && !window.__game.state.blending, null, {
    what: "C의 그릇 클로즈업",
  });
  assert.ok(
    await c.evaluate(() => {
      const log = document.querySelector("#log").getBoundingClientRect();
      const bowl = window.__game.locate("bowl", window.__game.state.me.stool);
      return log.top > bowl.y + 60;
    }),
    "대화 기록은 클로즈업의 그릇 아래, 화면 끝에 머문다",
  );
  await shot(a, "08-typed-line-desktop");
  await shot(c, "08-typed-line-phone");

  // Hiding a guest is this viewer's own: B stops seeing C's words, A still sees them.
  await logLine(b, "민지", "저는 미소 버터 라멘이에요").getByRole("button").first().click();
  await b.getByRole("button", { name: "이 손님 말 숨기기" }).click();
  await b.locator("#toast.show").filter({ hasText: "민지 님의 말을 숨겼어요." }).waitFor();
  assert.equal(await b.locator("#log li").filter({ hasText: "민지" }).count(), 0, "숨긴 손님의 말은 기록에서도 사라진다");
  await c.getByRole("button", { name: "인사", exact: true }).tap();
  await slot(c, "인사말").tap();
  await slot(c, "따뜻하네요.").tap();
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
    const button = document.querySelector("#help-actions button").getBoundingClientRect();
    const under = document.elementFromPoint(button.left + button.width / 2, button.top + button.height / 2);
    return { top: log.top, height: log.height, limit: innerHeight * 0.4, bowl: bowl.y, button: Boolean(under?.closest("#log")) };
  });
  assert.ok(covered.top > covered.bowl + 60, `넓은 글자로 채운 말도 클로즈업의 그릇을 가리지 않는다 ${JSON.stringify(covered)}`);
  assert.ok(covered.height <= covered.limit + 1 && !covered.button, `대화 기록은 화면 아래 끝에 낮게 머물고 단추를 덮지 않는다 ${JSON.stringify(covered)}`);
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
  await d.getByRole("button", { name: "인사", exact: true }).click();
  assert.equal((await wheelOf(d)).buttons.find((button) => button.label === "장난 받지 않기").pressed, "true", "인사 휠의 장난 받지 않기가 켜져 있다");
  await closeWheel(d);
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
  await useFocus(d, "앉기");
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
  // A server with a night behind it has news for every guest who sits, so the cart before d may have heard several.
  await until(a, (id) => window.__game.events.some((e) => e.kind === "news" && e.id === id), d.guestId, {
    what: "먼저 온 손님도 새 손님의 전언을 봄",
  });
  const heard = await newsSeen(a);
  const at = heard.findIndex((news) => news.id === d.guestId);
  assert.ok(at > 0, "새 손님의 전언 앞에 먼저 온 손님의 전언이 있다");
  assert.notEqual(heard[at - 1].topic, told.topic, "같은 소식을 연달아 말하지 않는다");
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
      assert.equal(await act(page, "앉기").count(), 0, "빈 자리가 없으면 의자 위의 앉기는 뜨지 않는다");
    }
    // 포장마차로 걸어가기 (F) goes to the back of the line, where 줄 서기 floats over the place to stand.
    await act(c, "포장마차로 걸어가기").tap();
    await a.locator("#world").focus();
    await a.keyboard.press("KeyF");
    for (const page of [a, c]) {
      await until(page, () => !window.__game.state.walking, null, { what: `줄 끝까지 걸어감 (${page.label})`, timeout: 30000 });
      await act(page, "줄 서기").waitFor();
      assert.equal((await state(page)).play.focus, "wait", "줄 끝에서는 줄 서기에 초점이 간다");
    }
    pass("손님 여덟 명이 한 포장마차에 있고, 여섯 자리가 차자 서 있는 손님은 줄 끝까지 걸어가 그 위의 줄 서기를 봄");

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
    await until(d, () => document.querySelector("#help-detail").innerText === "기다리는 손님이 있어요. 시간 안에 주문해 주세요.", null, {
      what: "자리를 부탁받은 손님의 도움말 상자",
    });
    const askSeconds = await d.evaluate(() =>
      parseInt(document.querySelector('#help-actions [data-act="order"] .count')?.textContent, 10),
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
    await focusOn(a, c.guestId);
    await openWheel(a, c.guestId);
    await wheelDo(a, "어깨 톡톡");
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
    assert.ok(await c.locator("#help.call").count(), "불린 손님의 도움말 상자는 표시가 난다");
    const countdown = () =>
      c.evaluate(() => {
        const button = document.querySelector('#help-actions [data-act="accept"]');
        window.callButton ??= button;
        // Every rebuild of the bar from here on, for the message of a failure.
        if (!window.barLog) {
          window.barLog = [];
          const bar = document.getElementById("help-actions");
          new MutationObserver(() =>
            window.barLog.push(`${Math.round(performance.now())} ${document.getElementById("help-status").textContent} [${bar.textContent}]`),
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
    await until(d, () => document.querySelector("#help-status").innerText.startsWith("자리가 없어요"), null, { what: "D의 도움말 상자: 자리가 없어요" });
    assert.equal(await act(d, "앉기").count(), 0, "맡아 둔 자리 옆에 서 있어도 앉기는 나오지 않는다");
    await game(d, (stool) => window.__game.game.client.act("sit", { stool }), stoolB);
    await toastSays(d, "기다리는 손님이 먼저예요. 줄을 서 주세요.");
    const jump = await d.evaluate(() => window.__game.events.findLast((e) => e.kind === "refused" && e.action === "sit"));
    assert.deepEqual([jump.reason, jump.ahead], ["full", 2], "새치기는 앞에 기다리는 손님 수와 함께 거절된다");
    assert.equal((await state(d)).me.stool, null);
    // The button counts whole seconds and the steps since the first reading can take less than one
    // (842 ms on a quiet machine): the second reading waits for the count to move, or for the button to go.
    const later = await until(
      c,
      (first) => {
        const button = document.querySelector('#help-actions [data-act="accept"]');
        const seconds = parseInt(button?.querySelector(".count").textContent, 10);
        if (button && window.callButton === button && !(seconds < first)) return null;
        return { same: window.callButton === button, seconds, at: Math.round(performance.now()), rebuilt: window.barLog };
      },
      before.seconds,
      { what: "호출 버튼의 남은 시간이 줄어듦", timeout: 4000 },
    );
    assert.ok(later.same && later.seconds < before.seconds, `남은 시간은 같은 버튼 안에서 줄어든다 ${JSON.stringify({ before, later })}`);
    console.log(
      `INFO 호출 버튼: ${before.seconds}초에서 ${later.at - before.at} ms 뒤 ${later.seconds}초, 그사이 막대를 다시 그린 횟수 ${later.rebuilt.length - before.rebuilt.length}`,
    );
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
    await until(c, () => document.querySelector("#help-status").innerText.startsWith("자리가 없어요"), null, { what: "C는 다시 줄을 설 수 있다" });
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
    // The sheet is drawn from the bar's model, which is a tenth of a second behind the news the wait above read.
    await until(c, () => document.querySelector("#carts-list button")?.innerText.includes("대기 0명"), null, { what: "고르는 칸이 빈 줄을 따라잡음" });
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

  // 9b. 골목: the cat, the vending machine and the can, 건배, the bench and the photo. The cart's rules
  // hold the cat on the perch by the bench and let a can go cold in a minute and a half.
  if (deployed) console.log("SKIP 골목: 고양이 자리와 캔이 식는 시간을 정해 둔 서버에서만 확인함");
  else {
    const { vending, bench, catPerches } = contract.world.play;
    const perch = catPerches[RULES.cat - 1];
    const tap = (page, locator) => (page === c ? locator.tap() : locator.click());
    const catOf = (page) => page.evaluate(() => window.__game.state.play.pet ?? null);
    const canOf = (page, id) => page.evaluate((guest) => window.__game.state.play.can?.[guest] ?? null, id);
    const actorOf = (page, id) => page.evaluate((guest) => window.__game.state.actors.find((actor) => actor.id === guest) ?? null, id);
    const guestOf = (page, id) => page.evaluate((guest) => window.__game.state.guests.find((item) => item.id === guest) ?? null, id);
    const apart = (one, two) => Math.hypot(one[0] - two[0], one[1] - two[1], one[2] - two[2]);
    const heardSince = (page, play, id, since) =>
      until(page, ([wanted, who, from]) => window.__game.events.some((e) => e.kind === "played" && e.play === wanted && e.id === who && e.t >= from), [play, id, since], {
        what: `${play} (${page.label})`,
      });
    /**
     * Watches two guests on a page every few frames, until a layered clip of theirs has come and gone
     * or `ms` have passed: how near their two cans came, and how far each body was from `spots`
     * ([x, z] each) at the most, while either played the clip.
     */
    const watchPair = (page, ids, ms, spots = null) =>
      page.evaluate(
        ([pair, lasts, places]) =>
          new Promise((resolve) => {
            const live = window.__game.game;
            const seen = { cans: Infinity, strayed: 0, bases: {}, frames: 0 };
            const from = performance.now();
            const timer = setInterval(() => {
              const actors = pair.map((id) => live.actors.get(id));
              const playing = actors.every(Boolean) && actors.some((actor) => actor.animator.state.layer);
              if (playing) {
                seen.frames += 1;
                const cans = pair.map((id) => live.parts.can?.[id]?.at);
                if (cans[0] && cans[1]) seen.cans = Math.min(seen.cans, Math.hypot(...cans[0].map((v, n) => v - cans[1][n])));
                actors.forEach((actor, n) => {
                  seen.bases[actor.animator.state.base] = true;
                  const at = actor.rig.object.position;
                  if (places) seen.strayed = Math.max(seen.strayed, Math.hypot(at.x - places[n][0], at.z - places[n][1]));
                });
              }
              if (performance.now() - from < lasts && (playing || !seen.frames)) return;
              clearInterval(timer);
              resolve({ ...seen, bases: Object.keys(seen.bases) });
            }, 30);
          }),
        [ids, ms, spots],
        // A step that fails while this still watches closes the browser: that step's own error is the one to read.
      ).catch(() => ({ cans: Infinity, strayed: Infinity, bases: [], frames: 0 }));
    /** A saved picture as a browser decodes it: its size, how bright and how varied it is, and the mark in its corner. */
    const pictureOf = (page, base64) =>
      page.evaluate(async (data) => {
        const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" }));
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const pen = canvas.getContext("2d");
        pen.drawImage(bitmap, 0, 0);
        const { data: pixels } = pen.getImageData(0, 0, canvas.width, canvas.height);
        let sum = 0;
        let squares = 0;
        let count = 0;
        const colours = new Set();
        for (let i = 0; i < pixels.length; i += 4 * 37) {
          const light = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
          sum += light;
          squares += light * light;
          count += 1;
          colours.add((pixels[i] >> 3) * 1024 + (pixels[i + 1] >> 3) * 32 + (pixels[i + 2] >> 3));
        }
        // The mark is pale cream letters in the lower right corner.
        let cream = 0;
        for (let y = Math.floor(canvas.height * 0.9); y < canvas.height; y += 1)
          for (let x = Math.floor(canvas.width * 0.6); x < canvas.width; x += 1) {
            const i = (y * canvas.width + x) * 4;
            if (pixels[i] > 225 && pixels[i + 1] > 205 && pixels[i + 2] > 170 && pixels[i] >= pixels[i + 2]) cream += 1;
          }
        const mean = sum / count;
        return { width: canvas.width, height: canvas.height, mean, spread: Math.sqrt(squares / count - mean * mean), colours: colours.size, cream };
      }, base64);
    const assertPicture = (seen, wide, tall, who) => {
      assert.ok(seen.width >= wide && seen.height >= tall, `${who}: 화면보다 작지 않은 사진 (${seen.width}×${seen.height})`);
      assert.ok(
        seen.mean > 6 && seen.spread > 8 && seen.colours > 150,
        `${who}: 저장한 사진은 빈 화면이 아니라 골목이다 (밝기 ${seen.mean.toFixed(1)}, 퍼짐 ${seen.spread.toFixed(1)}, 색 ${seen.colours}가지)`,
      );
      assert.ok(seen.cream > 40, `${who}: 사진 구석에 "밤비 라멘" 글씨가 있다 (${seen.cream}픽셀)`);
    };

    // Back to the first cart, where five bots sit with their bowls and one stool is free.
    for (const page of [a, c, d]) {
      await game(page, () => window.__game.game.go({ cart: 1 }));
      await until(page, () => window.__game.state.alley?.cart === 1 && window.__game.state.me?.stool === null && window.__game.state.camera === "follow", null, {
        what: `첫 포장마차로 돌아옴 (${page.label})`,
      });
    }
    await stand(a, 3.6, 1.25);
    await stand(c, 0.3, 9);
    await stand(d, -1.5, 6.5);

    // The cat: one for the cart, on the perch the room's clock gives, the same in every browser.
    for (const page of [a, c, d])
      await until(page, () => window.__game.state.play.pet?.loaded && window.__game.state.play.pet.shown, null, { what: `고양이 (${page.label})` });
    for (const page of [a, c, d]) {
      const cat = await catOf(page);
      assert.deepEqual([cat.perch, cat.phase, cat.clip, cat.at], [perch.id, "sitting", "sit_idle", perch.at], `${page.label}: 고양이는 방이 정한 자리에 앉아 있다`);
    }
    // It turns its head to the nearest guest: A stands on its left, then walks round to its right.
    const limit = (60 * Math.PI) / 180 + 0.01;
    const headTurned = (page, side) =>
      until(page, (sign) => window.__game.state.play.pet.look.yaw * sign > 0.4, side, { what: `고양이가 고개를 돌림 (${page.label})` });
    for (const page of [a, c, d]) await headTurned(page, 1);
    const leftLook = (await catOf(c)).look;
    assert.ok(Math.abs(leftLook.yaw) <= limit && leftLook.pitch < -0.1, `고양이는 목이 닿는 만큼만 돌려 손님을 올려다본다 ${JSON.stringify(leftLook)}`);
    await stand(a, 3.7, -0.9);
    for (const page of [a, c, d]) await headTurned(page, -1);
    const blinked = await c.evaluate(
      () =>
        new Promise((resolve) => {
          const until = performance.now() + 15000;
          const look = () => {
            if (window.__game.state.play.pet.blink > 0.3) resolve(true);
            else if (performance.now() > until) resolve(false);
            else requestAnimationFrame(look);
          };
          look();
        }),
    );
    assert.ok(blinked, "고양이가 눈을 깜빡인다");
    await shot(a, "20-cat-desktop");

    // 쓰다듬기: the bar offers it at the spot beside the cat; the guest crouches, the cat purrs with its eyes shut, a heart rises.
    await teleport(a, perch.pet.at[0], perch.pet.at[2]);
    await barStatus(a, "고양이가 앉아 있어요.");
    assert.deepEqual((await promptOf(a))?.labels, ["쓰다듬기"], "고양이 옆에 서면 고양이 위에 쓰다듬기가 뜬다");
    await useFocus(a, "쓰다듬기");
    for (const page of [a, c, d]) await heardPlay(page, "played", "pet", a.guestId);
    for (const page of [a, c, d]) {
      await until(page, () => window.__game.state.play.pet.purring && window.__game.state.play.pet.heart, null, { what: `고양이가 가르랑거림 (${page.label})` });
      const cat = await catOf(page);
      assert.deepEqual([cat.clip, cat.blink], ["purr", 1], `${page.label}: 가르랑거리는 동안 눈을 감는다`);
      const crouched = await actorOf(page, a.guestId);
      assert.equal(crouched.settled, "crouch_idle", `${page.label}: 손님은 쪼그려 앉는다`);
      assert.ok(
        Math.hypot(crouched.position[0] - perch.pet.at[0], crouched.position[2] - perch.pet.at[2]) < 0.15,
        `${page.label}: 고양이 옆 정해진 자리에서 쓰다듬는다 ${JSON.stringify(crouched.position)}`,
      );
      assert.ok(apart(crouched.hand, [perch.at[0], perch.at[1] + 0.3, perch.at[2]]) < 0.3, `${page.label}: 손이 고양이 머리 위에 있다 ${JSON.stringify(crouched.hand)}`);
    }
    assert.deepEqual([(await catOf(a)).purr.key, (await catOf(a)).purr.own, (await catOf(a)).purr.heard], ["catPurr", true, true], "쓰다듬는 손님에게 가르랑 소리가 들린다");
    assert.deepEqual([(await catOf(c)).purr.own, (await catOf(c)).purr.at], [false, perch.at], "다른 손님에게는 고양이가 있는 곳에서 들린다");
    await shot(c, "20-pet-seen-phone");
    await until(c, (id) => window.__game.state.actors.find((actor) => actor.id === id).settled === null && !window.__game.state.play.pet.purring, a.guestId, {
      what: "쓰다듬기가 끝나 일어섬",
    });
    pass("고양이: 세 브라우저에서 같은 자리에 앉아 가까운 손님 쪽으로 고개를 돌리고 눈을 깜빡이며, 쓰다듬으면 손님이 쪼그려 앉고 가르랑 소리와 하트가 남");

    // One stroke at a time, and the guest who strokes sees it. A's camera is behind them, where a walk
    // up to the cat from the cart leaves it; D stands within reach of the same spot, at A's back.
    // D faces the cat, so the cat is what D is turned to (play/focus.js), not the bench beside it.
    await game(d, ([x, z, yaw]) => window.__game.teleport(x, z, yaw), [perch.pet.at[0] - 0.45, perch.pet.at[2] - 0.1, perch.pet.yaw]);
    await game(d, (yaw) => window.__game.game.director.faceAlong(yaw), perch.pet.yaw);
    await settle(d);
    await barStatus(d, "고양이가 앉아 있어요.");
    await game(a, (yaw) => window.__game.game.director.faceAlong(yaw), perch.pet.yaw);
    await settle(a);
    /** Where A's own camera is: radians round from straight behind them, and the pixels between the cat's head and their own middle. */
    const ownView = () =>
      a.evaluate((facing) => {
        const live = window.__game;
        const lens = live.engine.camera;
        const { x, z } = live.state.pose;
        const Vector = lens.position.constructor;
        const on = (point) => {
          const flat = new Vector(...point).project(lens);
          return [((flat.x + 1) / 2) * innerWidth, ((1 - flat.y) / 2) * innerHeight];
        };
        const round = Math.atan2(lens.position.x - x, lens.position.z - z) - (facing + Math.PI);
        const [head, body] = [on(live.state.play.pet.head), on([x, 0.45, z])];
        return {
          round: Math.abs(Math.atan2(Math.sin(round), Math.cos(round))),
          apart: Math.hypot(head[0] - body[0], head[1] - body[1]),
          head,
          inside: head[0] > 0 && head[0] < innerWidth && head[1] > 0 && head[1] < innerHeight,
        };
      }, perch.pet.yaw);
    const behind = await ownView();
    assert.ok(behind.round < 0.5, `쓰다듬기 전에는 카메라가 등 뒤에 있다 ${JSON.stringify(behind)}`);
    const strokeFrom = await a.evaluate(() => window.__game.game.serverNow());
    await until(a, () => window.__game.game.play("pet"), null, { what: "A가 다시 쓰다듬음", timeout: 10000 });
    for (const page of [a, c, d]) await heardSince(page, "pet", a.guestId, strokeFrom);
    assert.equal(await game(d, () => window.__game.game.play("pet")), false, "쓰다듬는 손님이 있으면 곁의 손님은 쓰다듬지 못한다");
    const bodies = await Promise.all([a, d].map((page) => actorOf(c, page.guestId)));
    assert.deepEqual(bodies.map((body) => body.settled), ["crouch_idle", null], "쪼그려 앉은 손님은 한 명이다");
    // The stroke is short, so A's camera and D's page are watched side by side.
    const [turned] = await Promise.all([
      (async () => {
        let view = await ownView();
        for (let n = 0; n < 25 && view.round <= 1.1; n += 1) {
          await sleep(80);
          view = await ownView();
        }
        return view;
      })().catch(() => null),
      (async () => {
        await toastSays(d, "다른 손님이 쓰다듬고 있어요.");
        // The bar is drawn a few times a second: the button goes with its next drawing.
        await act(d, "쓰다듬기").waitFor({ state: "detached", timeout: 2000 });
        // The room says the same to a page that asks anyway.
        await game(d, () => window.__game.game.client.play("pet"));
        await until(d, (from) => window.__game.events.some((e) => e.kind === "refused" && e.play === "pet" && e.reason === "taken" && e.t >= from), strokeFrom, {
          what: "방도 둘째 쓰다듬기를 거절함",
        });
      })(),
    ]);
    assert.ok(turned?.round > 1.1, `쓰다듬는 동안 제 카메라는 옆으로 돌아와 있다 ${JSON.stringify(turned)}`);
    assert.ok(turned.inside && turned.apart > 50, `제 몸이 고양이를 가리지 않는다 ${JSON.stringify(turned)}`);
    await shot(a, "20-pet-own-view-desktop");
    // When the stroke is over the cat is free again: D's turn.
    await until(d, () => window.__game.game.places().some((spot) => spot.kind === "pet" && spot.off === null), null, { what: "A의 쓰다듬기가 끝나 고양이가 비어 있음", timeout: 15000 });
    await sleep(250);
    const turnFrom = await d.evaluate(() => window.__game.game.serverNow());
    assert.equal(await game(d, () => window.__game.game.play("pet")), true, "A가 끝난 뒤에는 D가 쓰다듬는다");
    for (const page of [c, d]) await heardSince(page, "pet", d.guestId, turnFrom);
    await until(c, ([one, two]) => {
      const settled = (id) => window.__game.state.actors.find((actor) => actor.id === id).settled;
      return settled(one) === null && settled(two) === "crouch_idle";
    }, [a.guestId, d.guestId], { what: "이번에는 D가 쪼그려 앉음" });
    await until(c, (id) => window.__game.state.actors.find((actor) => actor.id === id).settled === null && !window.__game.state.play.pet.purring, d.guestId, {
      what: "D의 쓰다듬기가 끝남",
    });
    await stand(d, -1.5, 6.5);
    pass("고양이는 한 번에 한 손님만: 곁의 손님은 까닭을 듣고 기다렸다 쓰다듬고, 쓰다듬는 손님의 카메라는 옆으로 돌아 고양이와 하트가 보임");

    // (The can of 깡통차기 on the park's field, which A walked through on the way to the park, is not one of these.)
    // 빈 캔 (src/world/litter.js): the empty cans by the vending machine lie still until a guest walks
    // through them. Then they are knocked about, lie still again, and are still on the street.
    const machine = vending.stand.at;
    await teleport(a, machine[0] + 0.25, machine[2] + 1.05);
    const lying = await until(a, () => {
      const cans = window.__game.state.litter.filter((can) => can.id !== "kick_can");
      return cans.length > 0 && cans.every((can) => can.resting) && cans;
    }, null, { what: "자판기 옆 빈 캔이 가만히 놓여 있음" });
    assert.equal(lying.length, 5, "빈 캔 다섯 개");
    // D stands down the alley, in the same cart, and notes whose each can is while A walks through them.
    const sameAs = (page, cans, what) =>
      until(page, (theirs) => {
        const mine = window.__game.state.litter.filter((can) => can.id !== "kick_can");
        const near = (can) => {
          const other = theirs.find((entry) => entry.id === can.id);
          return other && Math.hypot(can.at[0] - other.at[0], can.at[1] - other.at[1], can.at[2] - other.at[2]) <= 0.05;
        };
        return mine.length === theirs.length && mine.every((can) => can.resting && near(can)) && mine;
      }, cans, { what });
    await sameAs(d, lying, "D의 화면에도 캔이 같은 자리에 놓여 있음");
    for (const page of [a, d])
      await page.evaluate(() => {
        window.litterSeen = new Set();
        window.litterWatch = setInterval(() => {
          for (const can of window.__game.state.litter.filter((can) => can.id !== "kick_can")) window.litterSeen.add(can.state);
        }, 20);
      });
    await game(a, ([x, z]) => window.__game.walkTo(x, z), [-2.33, 12.1]);
    await until(a, () => !window.__game.state.walking, null, { what: "캔이 있는 구석까지 걸어감" });
    const walked = (await state(a)).pose;
    assert.ok(Math.hypot(walked.x + 2.33, walked.z - 12.1) < 0.15, `캔은 손님의 길을 막지 않는다 (${walked.x.toFixed(2)}, ${walked.z.toFixed(2)})`);
    const kicked = await until(a, (before) => {
      const cans = window.__game.state.litter.filter((can) => can.id !== "kick_can");
      const moved = cans.some((can, i) => Math.hypot(can.at[0] - before[i].at[0], can.at[2] - before[i].at[2]) > 0.05);
      return moved && cans.every((can) => can.resting) && cans;
    }, lying, { what: "걸어가 부딪힌 캔이 밀려났다가 다시 멈춤" });
    for (const can of kicked) {
      assert.ok(onStreet(can.at[0], can.at[2]), `캔은 골목 안에 있다 (${can.at})`);
      assert.ok(can.at[1] > 0 && can.at[1] < 0.2, `캔은 땅 위에 있다 (${can.at})`);
      assert.ok(Math.hypot(can.at[0] - walked.x, can.at[2] - walked.z) > 0.27, `캔은 손님 발 밖에 있다 (${can.at})`);
    }
    await shot(a, "20-litter-kicked");
    pass("자판기 옆 빈 캔: 걸어가 부딪히면 밀려나고, 다시 멈추고, 골목 안에 남음");

    // 굴러다니는 것 (shared/loose.js): the cans are the cart's. A's page rolled them and told the room;
    // D saw them roll and has them where A has them, and so does a guest who comes in afterwards.
    const elsewhere = (await state(d)).pose;
    assert.ok(Math.hypot(elsewhere.x - walked.x, elsewhere.z - walked.z) > 4, "D는 캔에서 떨어져 서 있다");
    const seenByD = await sameAs(d, kicked, "D의 화면에서도 캔이 A의 화면과 같은 자리(5 cm 안)에 멈춤");
    const [whoseOnA, whoseOnD] = await Promise.all(
      [a, d].map((page) =>
        page.evaluate(() => {
          clearInterval(window.litterWatch);
          return [...window.litterSeen].sort();
        }),
      ),
    );
    assert.deepEqual(whoseOnA, ["free", "mine"], "A의 화면에서 캔은 A의 것이었다가 놓였다");
    assert.deepEqual(whoseOnD, ["free", "theirs"], "D의 화면에서 캔은 A의 것이었다가 놓였다");
    assert.ok(
      seenByD.some((can) => Math.hypot(can.at[0] - lying.find((was) => was.id === can.id).at[0], can.at[2] - lying.find((was) => was.id === can.id).at[2]) > 0.05),
      "D의 화면에서도 캔이 밀려나 있다",
    );
    await shot(d, "20-litter-kicked-seen-by-other");
    if (deployed) console.log("SKIP 늦게 온 손님의 캔: 떠 있는 서버에는 손님을 더 들이지 않음");
    else {
      const late = await openGuest("데스크톱 G (늦게 온 손님)", desktop);
      await enter(late, "나중", "b", 4);
      await stand(late, 0.6, 8.5);
      await sameAs(late, kicked, "늦게 온 손님의 화면에도 캔이 A의 화면과 같은 자리(5 cm 안)에 있음");
      await shot(late, "20-litter-kicked-seen-by-late-guest");
      await late.evaluate(() => window.__game.game.client.close());
      await forget(late);
      await everyoneSees("늦게 온 손님이 나감", (id) => !window.__game.state.guests.some((guest) => guest.id === id), late.guestId);
    }
    pass("굴러다니는 빈 캔: A가 찬 캔을 같은 포장마차의 D가 같은 자리에서 보고, 늦게 온 손님도 거기서 봄");

    // The vending machine: the bar offers it at the machine, the can drops and is in the hand in every browser.
    const began = await a.evaluate(() => window.__game.game.serverNow());
    await teleport(a, machine[0], machine[2]);
    await barStatus(a, "자판기 앞이에요.");
    await useFocus(a, "캔 뽑기");
    for (const page of [a, c, d]) await heardSince(page, "can", a.guestId, began);
    await everyoneSees("A가 캔을 듦", (id) => window.__game.state.guests.find((guest) => guest.id === id)?.hold === "can", a.guestId);
    const vended = await stagedPlay(a, "can", a.guestId, 0);
    assert.deepEqual(vended.sounds.map((sound) => [sound.key, sound.own, sound.heard]), [["vendingClunk", true, true]], "자판기 소리");
    await stand(c, machine[0] + 1.3, machine[2] + 1.1);
    for (const page of [a, c, d]) {
      await until(page, (id) => window.__game.state.play.can?.[id]?.where === "hand", a.guestId, { what: `손에 든 캔 (${page.label})` });
      await until(page, (id) => window.__game.state.actors.find((actor) => actor.id === id).hold === "hold_can", a.guestId, { what: `캔 든 팔 (${page.label})` });
      const [can, holder] = [await canOf(page, a.guestId), await actorOf(page, a.guestId)];
      assert.ok(apart(can.at, holder.hand) < 0.15, `${page.label}: 캔은 그 손님의 오른손에 있다 (${apart(can.at, holder.hand).toFixed(2)} m)`);
      assert.equal(can.open, false, "아직 따지 않은 캔");
    }
    await barStatus(a, "저 앞 불빛이 라멘 포장마차예요.");
    assert.equal(await act(a, "캔 뽑기").count(), 0, "캔을 든 손님에게는 캔 뽑기가 나오지 않는다");
    assert.equal(await game(a, () => window.__game.game.play("can")), false);
    await toastSays(a, "캔은 하나씩만 들 수 있어요.");
    await shot(c, "21-can-held-seen-phone");

    // A sip: the first one opens the can, the second does not.
    await act(a, "마시기").click();
    for (const page of [a, c, d]) await heardPlay(page, "played", "drink", a.guestId);
    const firstSip = await stagedPlay(a, "drink", a.guestId, 2);
    assert.deepEqual(firstSip.marks.map((mark) => [mark.name, mark.sound.key, mark.sound.heard]), [["open", "canOpen", true], ["sip", "sip", true]], "첫 모금은 캔을 딴다");
    await until(c, (id) => window.__seen.layers[id]?.drink?.lift > 0.2, a.guestId, { what: "다른 브라우저에서 캔을 입으로 가져감" });
    for (const page of [c, d]) assert.equal((await canOf(page, a.guestId)).open, true, `${page.label}: 딴 캔`);
    await until(a, () => window.__game.game.play("drink"), null, { what: "둘째 모금", timeout: 10000 });
    await until(
      a,
      (id) => {
        const sips = window.__game.state.play.staged.filter((item) => item.play === "drink" && item.id === id);
        return sips.length === 2 && sips[1].marks.length === 1 && sips[1].marks[0].name === "sip";
      },
      a.guestId,
      { what: "둘째 모금에는 따는 소리가 없다" },
    );

    // 하이파이브 with a can in the hand: A holds one, C's hands are free. Standing, the can is put away
    // for the slap and is back in A's hand after it. D watches from the side, a little up the alley.
    await stand(a, -0.5, 9.2);
    await stand(c, 0.3, 9.2);
    await teleport(d, 1.2, 11.8);
    await game(d, (yaw) => window.__game.game.director.faceAlong(yaw), Math.atan2(-0.1 - 1.2, 9.2 - 11.8) + 0.25);
    await settle(d);
    await pressOn(a, "body", c.guestId);
    await focusOn(a, c.guestId);
    assert.deepEqual((await promptOf(a)).labels, ["하이파이브"], "캔을 든 손님이 빈손인 손님을 보면 E는 하이파이브다");
    await a.keyboard.press("KeyE");
    await toastSays(a, "민지 님께 하이파이브를 청했어요.");
    await until(c, () => !document.getElementById("ask").hidden, null, { what: "캔을 든 손님의 하이파이브 청" });
    await c.locator("#ask-yes").tap();
    for (const page of [a, c, d]) await heardPlay(page, "played", "highfive", a.guestId);
    const slapping = (id) => {
      const live = window.__game.state;
      return live.actors.find((actor) => actor.id === id)?.layer === "highfive" && live.play.can?.[id]?.where === "away";
    };
    await Promise.all([
      until(d, slapping, a.guestId, { what: "하이파이브 동안 캔은 손에 없다 (D)", timeout: 10000 }).then(() => shot(d, "21-highfive-with-can-desktop")),
      until(c, slapping, a.guestId, { what: "하이파이브 동안 캔은 손에 없다 (C)", timeout: 10000 }),
    ]);
    for (const page of [a, c, d])
      await until(
        page,
        (id) => window.__game.state.play.can?.[id]?.where === "hand" && !window.__game.state.actors.find((actor) => actor.id === id)?.layer,
        a.guestId,
        { what: `하이파이브가 끝나면 캔은 다시 손에 (${page.label})`, timeout: 10000 },
      );
    assert.equal(
      await game(d, (id) => window.__game.state.guests.find((guest) => guest.id === id)?.hold, a.guestId),
      "can",
      "손뼉을 친 뒤에도 방은 캔을 든 손님으로 안다",
    );
    await stand(d, -1.5, 6.5);
    pass("캔을 든 손님과 빈손인 손님의 하이파이브: E로 청하고 받으면 손뼉을 치는 동안 캔은 내려놓고, 끝나면 다시 손에 듦");

    // The phone's guest taps the machine from a few steps away, walks up to it and takes a can too.
    await teleport(c, machine[0] + 1.7, machine[2]);
    await game(c, () => window.__game.game.director.faceAlong(-Math.PI / 2));
    await settle(c);
    await pressOn(c, "place", { kind: "can" });
    assert.equal((await state(c)).lastTap.did, "place", "자판기를 누르면 자판기로 간다");
    await everyoneSees("C도 캔을 듦", (id) => window.__game.state.guests.find((guest) => guest.id === id)?.hold === "can", c.guestId);
    await until(a, (id) => window.__game.state.play.can?.[id]?.where === "hand", c.guestId, { what: "C의 캔" });

    // 건배: the ring shows it to a guest with a can, and between two cans the prompt offers it before 하이파이브.
    await stand(c, 0.6, 9.2);
    await pressOn(a, "body", c.guestId);
    await focusOn(a, c.guestId);
    const cheersPrompt = await promptOf(a);
    assert.deepEqual([cheersPrompt.labels, cheersPrompt.more], [["건배"], true], "캔을 든 두 손님 사이의 E는 건배이고, 휠에 더 있다");
    assert.deepEqual(
      (await openWheel(a, c.guestId)).buttons.map((button) => [button.label, button.off]),
      [["하이파이브", false], ["건배", false]],
      "캔을 든 손님의 휠: 하이파이브도 건배도 된다",
    );
    await closeWheel(a);
    await focusOn(a, c.guestId);
    await a.keyboard.press("KeyE");
    await toastSays(a, "민지 님께 건배를 청했어요.");
    await until(c, () => !document.getElementById("ask").hidden, null, { what: "건배를 청하는 알림" });
    const toast = await askOf(c);
    assert.equal(toast.line, "동규 님이 건배를 청해요");
    // The countdown of a 건배 is the countdown of any request: never more than the room gives a request.
    assert.match(toast.count, new RegExp(`^[${RULES.askMs / 1000 - 1}${RULES.askMs / 1000}]초$`), `건배를 청한 남은 시간 (${toast.count})`);
    const clinking = watchPair(d, [a.guestId, c.guestId], 8000);
    await c.locator("#ask-yes").tap();
    for (const page of [a, c, d]) await heardPlay(page, "played", "cheers", a.guestId);
    await toastSays(a, "민지 님과 건배했어요.");
    for (const page of [a, c, d]) {
      const clink = await stagedPlay(page, "cheers", a.guestId, 1);
      const [mark] = clink.marks;
      const late = mark.at - clink.t - contract.clips.guest.cheers.marks.contact * 1000;
      assert.deepEqual([clink.to, mark.name, mark.sound.key], [c.guestId, "contact", "canClink"]);
      assert.ok(late > -60 && late < 320, `${page.label}: 캔이 부딪히는 소리는 계약의 맞닿는 시각에 난다 (${Math.round(late)}ms 차이)`);
      assert.ok(mark.sound.spread < 0.25, `${page.label}: 그때 두 손은 맞닿아 있다 (가운데에서 ${mark.sound.spread.toFixed(2)} m)`);
      assert.equal(mark.sound.own, page !== d, `${page.label}: 두 손님에게는 바로, 구경하는 손님에게는 캔이 만난 곳에서 들린다`);
    }
    assert.ok((await seenPlay(c)).layers[a.guestId]?.cheers, "다른 브라우저에서 건배하는 팔이 보인다");
    const clinked = await clinking;
    assert.ok(clinked.frames > 5 && clinked.cans < 0.2, `서서 하는 건배에서 두 캔이 실제로 만난다 (가장 가까울 때 ${clinked.cans.toFixed(2)} m, ${clinked.frames}번 봄)`);
    for (const page of [a, c]) assert.equal((await state(page)).me.hold, "can", "건배한 뒤에도 캔은 손에 있다");
    await shot(a, "22-cheers-desktop");
    pass("자판기와 캔: 누르면 덜컹 소리와 함께 캔이 나와 세 브라우저에서 손에 들려 있고, 첫 모금에 캔을 따며, 캔을 든 두 손님이 건배하면 맞닿는 순간에 소리가 남");

    // The bench. D takes the last stool and orders, so the cart is full, and C joins the line first:
    // a guest in the line keeps their place in it, so the bench is not for them. Out of the line C sits down.
    await teleport(d, contract.world.stoolX[stoolB], contract.world.stoolZ + 0.7);
    await game(d, (stool) => window.__game.act("sit", { stool }), stoolB);
    await until(d, (stool) => window.__game.state.me.stool === stool, stoolB, { what: "D가 남은 자리에 앉음" });
    await until(d, () => window.__game.act("order"), null, { what: "D의 주문" });
    await everyoneSees("여섯 자리가 다시 참", () => window.__game.state.stools.every((holder) => holder !== null));
    await teleport(c, 1.2, 3.4);
    await barStatus(c, "자리가 모두 찼어요.");
    await useFocus(c, "줄 서기");
    await barStatus(c, "대기 1번째");
    const [seat0, seat1] = bench.seats;
    assert.deepEqual(
      await game(c, () => window.__game.game.places().filter((spot) => spot.kind === "bench").map((spot) => spot.off?.reason ?? null)),
      ["queued", "queued"],
      "줄에 선 손님에게 벤치는 닫혀 있다",
    );
    assert.equal(await game(c, () => window.__game.game.play("bench", null, 0)), false);
    await toastSays(c, "줄에 서 있는 동안은 제자리를 지켜 주세요.");
    // A press this soon after "줄 서기" would be read as the same press: leave once it is not.
    await until(c, () => window.__game.act("unwait"), null, { what: "줄에서 나가기를 누름" });
    await until(c, (id) => !window.__game.state.waiting.includes(id), c.guestId, { what: "C가 줄에서 나감" });
    await teleport(c, seat0.approach[0], seat0.approach[2]);
    await act(c, "벤치에 앉기").waitFor();
    const promptRows = await c.evaluate(() => new Set([...document.querySelectorAll("#prompt button")].map((button) => Math.round(button.getBoundingClientRect().top))).size);
    assert.equal(promptRows, 1, "휴대폰의 프롬프트는 한 줄이다");
    await useFocus(c, "벤치에 앉기");
    await everyoneSees("C가 벤치에 앉음", (id) => window.__game.state.guests.find((guest) => guest.id === id)?.bench === 0, c.guestId);
    for (const page of [a, c, d]) {
      await until(page, (id) => window.__game.state.actors.find((actor) => actor.id === id).base === "sit_bench", c.guestId, { what: `벤치에 앉은 자세 (${page.label})` });
      await sleep(700);
      const sitter = await actorOf(page, c.guestId);
      assert.ok(
        Math.hypot(sitter.position[0] - seat0.at[0], sitter.position[2] - seat0.at[2]) < 0.05,
        `${page.label}: 벤치 자리에 앉아 있다 ${JSON.stringify(sitter.position)}`,
      );
      assert.equal(sitter.hold, "hold_can", `${page.label}: 벤치에서도 캔은 손에 있다`);
    }
    const onBench = await state(c);
    assert.deepEqual([onBench.me.stool, onBench.waiting, onBench.camera], [null, [], "follow"], "줄 밖의 손님이 벤치에 앉음");

    // The second seat. The first is taken: the bar offers the free one, and the taken one says why.
    await teleport(a, seat1.approach[0], seat1.approach[2]);
    await act(a, "벤치에 앉기").waitFor();
    // The cart is full, so the bar's own line is the line's; what the bench says of itself is the spot's.
    assert.deepEqual(
      await game(a, () => window.__game.game.places().filter((spot) => spot.kind === "bench").map((spot) => [spot.status, spot.off?.reason ?? null])),
      [["벤치에 한 자리가 비어 있어요.", "taken"], ["벤치에 한 자리가 비어 있어요.", null]],
      "한 자리에 손님이 앉아 있으면 벤치가 비어 있다고 하지 않는다",
    );
    assert.equal(await game(a, () => window.__game.game.play("bench", null, 0)), false);
    await toastSays(a, "누가 앉아 있는 자리예요.");
    await useFocus(a, "벤치에 앉기");
    await everyoneSees("A가 둘째 자리에 앉음", (id) => window.__game.state.guests.find((guest) => guest.id === id)?.bench === 1, a.guestId);
    // Seated, the guest is not offered the bench again.
    await act(a, "벤치에 앉기").waitFor({ state: "detached" });
    await until(c, (id) => window.__game.state.actors.find((actor) => actor.id === id).base === "sit_bench", a.guestId, { what: "둘째 자리에 앉은 자세" });
    await sleep(700);
    await shot(d, "23-bench-both-desktop");
    await shot(c, "23-bench-phone");
    // 건배 on the bench: the two stay on their seats and turn to each other, as on two stools.
    const benchClink = watchPair(d, [c.guestId, a.guestId], 12000, [seat0, seat1].map((seat) => [seat.at[0], seat.at[2]]));
    const clinkFrom = await a.evaluate(() => window.__game.game.serverNow());
    await until(a, (id) => window.__game.game.play("cheers", id), c.guestId, { what: "벤치에서 건배를 청함", timeout: 10000 });
    await until(c, () => !document.getElementById("ask").hidden, null, { what: "벤치에서 받은 건배 알림" });
    await c.locator("#ask-yes").tap();
    for (const page of [a, c, d]) await heardSince(page, "cheers", a.guestId, clinkFrom);
    const benched = await benchClink;
    assert.ok(benched.frames > 5, `벤치의 건배를 지켜봤다 (${benched.frames}번)`);
    assert.deepEqual(benched.bases, ["sit_bench"], "건배하는 동안에도 벤치에 앉은 자세다");
    assert.ok(benched.strayed < 0.06, `벤치에 앉은 두 손님은 건배하면서 자리에서 밀려나지 않는다 (${benched.strayed.toFixed(2)} m)`);
    assert.ok(benched.cans < 0.2, `벤치에서도 두 캔이 만난다 (가장 가까울 때 ${benched.cans.toFixed(2)} m)`);
    assert.deepEqual([(await guestOf(d, a.guestId)).bench, (await guestOf(d, c.guestId)).bench], [1, 0], "건배한 뒤에도 둘 다 벤치에 앉아 있다");
    await until(d, (ids) => ids.every((id) => !window.__game.state.actors.find((actor) => actor.id === id).layer?.startsWith("cheers")), [a.guestId, c.guestId], {
      what: "벤치의 건배가 끝남",
    });
    // Walking off is getting up.
    await a.locator("#world").focus();
    await a.keyboard.down("KeyA");
    await everyoneSees("A가 걸어서 일어남", (id) => window.__game.state.guests.find((guest) => guest.id === id)?.bench == null, a.guestId);
    await a.keyboard.up("KeyA");
    await until(c, (id) => window.__game.state.actors.find((actor) => actor.id === id).settled === null, a.guestId, { what: "일어선 자세" });
    assert.equal((await guestOf(a, c.guestId)).bench, 0, "옆 손님은 그대로 앉아 있다");

    // Joining the line from the bench gets C up: their page walks them to their place in the line.
    await game(c, () => window.__game.act("wait"));
    await everyoneSees("줄을 서자 벤치에서 일어남", (id) => window.__game.state.guests.find((guest) => guest.id === id)?.bench == null, c.guestId);
    await standsAt([a, c, d], [c.guestId], [lineSlot(0).at], "벤치에서 일어나 줄의 첫 자리로 걸어감");
    assert.deepEqual((await state(c)).waiting, [c.guestId], "줄의 첫째");
    await shot(c, "24-from-the-bench-to-the-line-phone");
    // A stool comes free: the call reaches C in the line, and answering it walks them to the stool.
    bots[0].act("stand");
    await act(c, "자리로 가기").waitFor();
    const called = (await state(c)).held.find((hold) => hold.id === c.guestId).stool;
    await act(c, "자리로 가기").tap();
    await until(c, (stool) => window.__game.state.me.stool === stool, called, { what: "줄에서 맡아 둔 자리까지 걸어가 앉음", timeout: 20000 });
    await until(c, () => window.__game.state.camera === "seat", null, { what: "앉은 시점" });
    // On the stool the can is still held; the guest's own eyes see it standing beside their place.
    await until(a, (id) => window.__game.state.actors.find((actor) => actor.id === id).hold === "hold_can_seated", c.guestId, { what: "앉아서 든 캔" });
    await until(c, (id) => window.__game.state.play.can?.[id]?.where === "counter", c.guestId, { what: "내 자리의 캔은 카운터에" });
    // Getting up, the can leaves the counter with the hand. The room takes the stool away while the body
    // is still on it, and the frames in between must draw.
    await game(c, () => window.__game.act("stand"));
    await until(c, (id) => window.__game.state.me.stool === null && window.__game.state.play.can?.[id]?.where === "hand", c.guestId, { what: "일어선 손님의 캔은 다시 손에" });
    await until(a, (id) => window.__game.state.actors.find((actor) => actor.id === id).hold === "hold_can", c.guestId, { what: "일어서서 든 캔" });
    assert.deepEqual(c.errors, [], "캔을 들고 일어서는 동안 페이지 오류가 없다");
    pass("벤치: 줄에 선 손님에게는 닫혀 있고, 줄 밖의 손님과 둘째 자리의 손님이 앉아 건배하며, 걸어가면 일어나고, 벤치에서 줄을 서면 일어나 제 줄 자리로 가고, 호출로 자리까지 가서 앉으며, 캔은 앉으면 카운터에, 일어서면 다시 손에 있음");

    // 사진 on the desktop: the others are told, the controls leave the screen for three seconds, the file is saved.
    await stand(a, 2.2, 4.2);
    const camera = a.locator("#side").getByRole("button", { name: "사진" });
    const cameraBox = await c.locator("#side").getByRole("button", { name: "사진" }).boundingBox();
    assert.ok(cameraBox.width >= 44 && cameraBox.height >= 44, `휴대폰의 사진 단추는 엄지 크기다 (${cameraBox.width}×${cameraBox.height})`);
    const download = a.waitForEvent("download");
    await camera.click();
    await until(a, () => document.getElementById("game").classList.contains("shooting") && /^[123]$/.test(document.getElementById("count").textContent), null, {
      what: "사진 초읽기",
    });
    assert.deepEqual(
      await a.evaluate(() => ["top", "help", "side"].map((id) => getComputedStyle(document.getElementById(id)).opacity)),
      ["0", "0", "0"],
      "초읽기 동안 조작 단추는 화면에서 사라진다",
    );
    for (const page of [c, d]) await toastSays(page, "동규 님이 사진을 찍어요. 찰칵!");
    const savedFile = await download;
    assert.match(savedFile.suggestedFilename(), /^bambi-ramen-\d{8}-\d{6}\.jpg$/);
    const savedBytes = readFileSync(await savedFile.path());
    writeFileSync(`${out}25-photo-desktop.jpg`, savedBytes);
    const size = await a.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    assertPicture(await pictureOf(a, savedBytes.toString("base64")), size.width, size.height, "데스크톱");
    await until(a, () => !document.getElementById("game").classList.contains("shooting") && !document.getElementById("picture").hidden, null, {
      what: "사진을 찍은 뒤 조작 단추가 돌아오고 찍은 사진이 보임",
    });
    // On the desktop the card's button copies the picture as a PNG, so one paste puts it into an MM chat.
    assert.equal(await a.locator("#picture-keep").innerText(), "복사", "데스크톱의 사진 카드는 MM에 붙여 넣도록 복사한다");
    await a.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(a.url()).origin });
    await a.locator("#picture-keep").click();
    await toastSays(a, "MM 대화창에");
    const copied = await a.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      const blob = await item.getType("image/png");
      const bitmap = await createImageBitmap(blob);
      return { types: item.types, width: bitmap.width, height: bitmap.height };
    });
    assert.deepEqual(copied.types, ["image/png"], "복사된 사진은 PNG다");
    assert.ok(copied.width >= size.width && Math.abs(copied.width / copied.height - size.width / size.height) < 0.01, `복사된 사진은 화면 비율 그대로다 (${copied.width}×${copied.height})`);
    const shotMarks = (await stagedPlay(a, "photo", a.guestId, 4)).marks;
    assert.deepEqual(shotMarks.map((mark) => mark.name), ["count", "count", "shutter", "shot"]);
    assert.deepEqual([shotMarks[2].sound.key, shotMarks[2].sound.heard], ["shutter", true], "찰칵 소리");
    assert.ok(shotMarks[3].at - (await stagedPlay(a, "photo", a.guestId, 4)).t >= 2900, "초읽기는 삼 초다");
    await a.locator("#picture-close").click();
    assert.equal(await game(a, () => window.__game.game.play("photo")), false);
    await toastSays(a, "조금 쉬었다 해 주세요.");

    // On the phone the picture goes to the share sheet. This browser has none, so one that keeps the file stands in.
    await c.evaluate(() => {
      Object.defineProperty(navigator, "canShare", { value: (data) => Boolean(data?.files?.length), configurable: true });
      Object.defineProperty(navigator, "share", {
        value: async (data) => {
          window.__shared = { file: data.files[0], title: data.title };
        },
        configurable: true,
      });
    });
    await c.locator("#side").getByRole("button", { name: "사진" }).tap();
    for (const page of [a, d]) await toastSays(page, "민지 님이 사진을 찍어요. 찰칵!");
    const sharedFile = await until(
      c,
      async () => {
        const shared = window.__shared;
        if (!shared) return null;
        const bytes = new Uint8Array(await shared.file.arrayBuffer());
        let text = "";
        for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return { name: shared.file.name, type: shared.file.type, title: shared.title, data: btoa(text) };
      },
      null,
      { what: "휴대폰이 사진을 공유 창으로 넘김" },
    );
    assert.deepEqual([sharedFile.type, sharedFile.title, /^bambi-ramen-.*\.jpg$/.test(sharedFile.name)], ["image/jpeg", "밤비 라멘", true]);
    writeFileSync(`${out}25-photo-phone.jpg`, Buffer.from(sharedFile.data, "base64"));
    const phoneSize = await c.evaluate(() => ({ width: innerWidth * devicePixelRatio, height: innerHeight * devicePixelRatio }));
    assertPicture(await pictureOf(c, sharedFile.data), Math.min(phoneSize.width, 780), Math.min(phoneSize.height, 1688), "휴대폰");
    assert.equal(await c.locator("#picture-keep").innerText(), "공유하기", "공유 창이 있는 휴대폰에서는 다시 공유할 수 있다");
    await c.locator("#picture-close").tap();
    pass("사진: 데스크톱은 파일로, 휴대폰은 공유 창으로 골목이 찍힌 사진을 내보내고, 곁의 손님들은 찰칵 알림을 받음");

    // The can goes cold: gone from the hand in every browser, and only its guest is told.
    await until(a, (id) => window.__game.events.some((e) => e.kind === "played" && e.play === "can_cold" && e.id === id), a.guestId, {
      what: "A의 캔이 식음",
      timeout: RULES.canMs + 15000,
    });
    await everyoneSees("식은 캔은 손에서 사라짐", (id) => !window.__game.state.guests.find((guest) => guest.id === id)?.hold && !window.__game.state.play.can?.[id], a.guestId);
    await until(c, (id) => window.__game.state.actors.find((actor) => actor.id === id).hold === null, a.guestId, { what: "캔 든 팔이 내려감" });
    await act(a, "마시기").waitFor({ state: "detached" });
    pass("캔은 시간이 지나면 식어 손에서 사라짐");

    // A picture taken while the bowl is on its way: on the phone the card is small, leaves the screen
    // for the eating close-up, and is back with its button when the guest gets up.
    const freeStool = (await state(c)).stools.findIndex((holder) => holder === null);
    assert.ok(freeStool >= 0, "휴대폰 손님이 앉을 자리가 하나 있다");
    await teleport(c, contract.world.stoolX[freeStool], contract.world.stoolZ + 0.7);
    await game(c, (stool) => window.__game.act("sit", { stool }), freeStool);
    await until(c, (stool) => window.__game.state.me.stool === stool && window.__game.state.camera === "seat", freeStool, { what: "휴대폰 손님이 앉음" });
    await until(c, () => window.__game.act("order"), null, { what: "휴대폰 손님의 주문" });
    const cardOf = () =>
      c.evaluate(() => {
        const card = document.getElementById("picture");
        const box = card.getBoundingClientRect();
        return { hidden: card.hidden, shown: getComputedStyle(card).display !== "none", bottom: box.bottom, height: box.height, screen: innerHeight };
      });
    await until(c, () => window.__game.game.play("photo"), null, { what: "주문하고 기다리며 사진", timeout: 15000 });
    await until(c, () => !document.getElementById("picture").hidden, null, { what: "찍은 사진이 보임", timeout: 10000 });
    await until(c, () => window.__game.state.camera === "bowl" && document.getElementById("game").classList.contains("closeup"), null, {
      what: "라멘이 나와 클로즈업",
      timeout: 30000,
    });
    const overBowl = await cardOf();
    assert.deepEqual([overBowl.hidden, overBowl.shown], [false, false], "클로즈업에서는 찍은 사진이 그릇 위에 있지 않다");
    await shot(c, "26-closeup-after-photo-phone");
    await game(c, () => window.__game.act("stand"));
    await until(c, () => window.__game.state.camera === "follow", null, { what: "휴대폰 손님이 일어섬" });
    await until(c, () => document.getElementById("picture-image").complete && document.getElementById("picture-image").naturalWidth > 0, null, { what: "찍은 사진이 그려짐" });
    const back = await cardOf();
    assert.deepEqual([back.hidden, back.shown], [false, true], "클로즈업이 끝나면 찍은 사진과 공유 단추가 돌아와 있다");
    assert.ok(back.height > 150 && back.bottom < back.screen * 0.62, `휴대폰에서 찍은 사진은 화면 위쪽에 작게 보인다 ${JSON.stringify(back)}`);
    await shot(c, "26-photo-card-phone");
    assert.equal(await c.locator("#picture-keep").innerText(), "공유하기");
    await c.locator("#picture-close").tap();
    await until(c, () => document.getElementById("picture").hidden, null, { what: "사진을 닫음" });
    pass("기다리며 찍은 사진: 휴대폰에서 작게 보이고, 먹는 클로즈업에서는 그릇을 가리지 않으며, 일어서면 다시 보임");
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
  if (deployed) {
    console.log("SKIP 국자와 깽판: 이미 떠 있는 서버의 국자 시간으로는 확인하지 않음");
    console.log("SKIP 축제, 불꽃놀이, 금붕어 뜨기: 후기, 소원, 불꽃 집계, 반 순위는 골목 전체에 남으므로 떠 있는 서버의 판에는 쓰지 않음");
    console.log("SKIP 타코야키: 굽는 시간을 줄인 서버에서만 확인함");
    console.log("SKIP 깡통차기: 세는 시간을 줄인 서버에서만 확인함");
  } else {
    for (const page of guests.splice(0)) await page.context().close();
    await ladleAndPranks();
    // 12. 국자와 골목 in one cart, with the pages of the part before it closed for the same reason.
    for (const page of guests.splice(0)) await page.context().close();
    await ladleInTheAlley();
    // 13. 축제, on a fourth server.
    for (const page of guests.splice(0)) await page.context().close();
    await festivalRound();
    // 14. 불꽃놀이, on a fifth server with a show scheduled a minute ahead.
    for (const page of guests.splice(0)) await page.context().close();
    await fireworksRound();
    // 15. 금붕어 뜨기, on a sixth server.
    for (const page of guests.splice(0)) await page.context().close();
    await goldfishRound();
    // 16. 타코야키, on a seventh server.
    for (const page of guests.splice(0)) await page.context().close();
    await takoyakiRound();
    // 17. 깡통차기, on an eighth server.
    for (const page of guests.splice(0)) await page.context().close();
    await kankeriRound();
    // 18. だるまさんが転んだ, on a ninth server.
    for (const page of guests.splice(0)) await page.context().close();
    await darumaRound();
    // 19. ケイドロ, on a tenth server.
    for (const page of guests.splice(0)) await page.context().close();
    await keidoroRound();
    // 20. ベーゴマ, on an eleventh server.
    for (const page of guests.splice(0)) await page.context().close();
    await beigomaRound();
    // 21. 고슈인, on a twelfth server.
    for (const page of guests.splice(0)) await page.context().close();
    await goshuinRound();
    // 22. 데마에, on a thirteenth server.
    for (const page of guests.splice(0)) await page.context().close();
    await demaeRound();
  }
} finally {
  await finish();
}
