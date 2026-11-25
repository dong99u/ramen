#!/usr/bin/env node
// Plays the whole visit on the built game in a real GPU browser and saves a
// screenshot of every stage to test-results/shots/. Run `npm run build` first.
//
//   node scripts/shots.mjs [solo-desktop] [solo-phone] [trio] [perf] [--quick]
//   node scripts/shots.mjs tour-phone-low tour-desktop-medium   (four fixed views of one tier)
//   node scripts/shots.mjs props-phone-low                      (the alley's small props and the cart's side, where thinned phone models break first)
//   node scripts/shots.mjs food-desktop-high food-phone-low     (every dish served and mid-bite on one tier)
//   node scripts/shots.mjs food                                 (the four food runs: desktop and phone, high and low)
//
//   node scripts/shots.mjs weather-desktop-high weather-phone-low   (spawn, walk, cart, seat and bite under rain, sleet and snow)
//   node scripts/shots.mjs weather                                  (both weather runs)
//
//   node scripts/shots.mjs alley   (a second cart, the owner's news, a typed line, the bowl left behind and the stack)
//   node scripts/shots.mjs line    (a full cart, the line, a call on a phone, the server sheet, and a long line seen from the alley and from a stool)
//   node scripts/shots.mjs play    (a run, the four emotes standing and seated on a full and a low model, the prompts over a stool, the vending
//                                   machine and another guest, the action wheel, the request bubble and 하이파이브)
//   node scripts/shots.mjs jump    (a jump at the top of its arc on the jumper's screen and on another's, a hop up onto the bench, the phone's jump button)
//   node scripts/shots.mjs ladle   (the owner's ladle on each of the four bodies, a stolen topping and the telling, a heckle, the scolding, a shaken stool)
//   node scripts/shots.mjs festival   (the matsuri corners from the spawn, the takoyaki stall, the shrine, the goldfish booth and the review board,
//                                      desktop high and phone low, with draw calls and triangles; festival-desktop-high or festival-phone-low for one)
//   node scripts/shots.mjs shooting   (the 사격 stall from the street, a round over the shoulder with the mouse or a finger, a prize going over,
//                                      the result, and on desktop what another guest sees; shooting-desktop-high or shooting-phone-low for one)
//   node scripts/shots.mjs park       (공원 under rain and under snow, desktop high and phone low: the alley's far end turned round to, the
//                                      side lane, the passage, the gate, the field from its middle and from each corner, with draw calls and
//                                      triangles beside the alley's own; park-desktop-high-rain, park-phone-low-snow, ... for one)
//
//   node scripts/shots.mjs kankeri    (깡통차기 on the park's field, desktop high and phone low: the can in its chalk circle, the key over it
//                                      while a game gathers, the 술래's count behind shut eyes, 찾았다 over a hider, the pen and the result,
//                                      with the card of each moment and the frames of a catch and of a kick that frees the pen;
//                                      rounds are played until each of the two has been 술래 once)
//   node scripts/shots.mjs daruma     (だるまさんが転んだ on the same field: the chalk lit while it gathers, the line, the chant, a runner who
//                                      moves carried to the box, 끊었다 and the result, each on both screens, and a guest standing by)
//   node scripts/shots.mjs keidoro    (ケイドロ: the jail lit, the count, 잡았다 and 풀어 주기 with their frames, the result, a guest standing
//                                      by, and the clock of a round's last ten seconds)
//
//   node scripts/shots.mjs around  (골목 under rain and under snow: the vending machine and the can, 건배, the bench, the cat on every perch and changing perch, a stroke, a photo)
//   node scripts/shots.mjs around-rain around-snow   (one sky)
//
// WEATHER_KINDS=snow limits a weather run to those skies. SHOTS_OUT=/some/dir saves there instead of test-results/shots/.
// FOOD_DISHES=tantan,kimchi limits a food run to those dishes. SHOTS_DPR=2 shoots the desktop at two device pixels
// per CSS pixel, for looking closely at food.
//
// SHOTS_MOTION=reduce shoots as a guest who asked for less motion sees it, and SHOTS_SKY=snow plays the three
// 놀이터 놀이 under snow instead of rain.
//
// With no argument every run happens. --quick eats one dish instead of five. RAMEN_GL=swiftshader forces software GL.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { dishIds, fullBowl } from "../shared/dishes.js";
import { WEATHER_KINDS } from "../shared/weather.js";
import { lineSlot } from "../shared/line.js";
import { joinBot, joinBots } from "./bots.mjs";

const out = process.env.SHOTS_OUT
  ? process.env.SHOTS_OUT.replace(/\/?$/, "/")
  : fileURLToPath(new URL("../test-results/shots/", import.meta.url));
mkdirSync(out, { recursive: true });

const quick = process.argv.includes("--quick");
const wanted = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const runs = wanted.length
  ? wanted
  : ["solo-desktop", "solo-phone", "trio", "alley", "line", "play", "jump", "ladle", "around", "food", "perf"];
const software = process.env.RAMEN_GL === "swiftshader";
const glArgs = software
  ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
  : ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"];

/** SHOTS_MOTION=reduce shoots as a guest who asked for less motion sees it. */
const MOTION = process.env.SHOTS_MOTION === "reduce" ? { reducedMotion: "reduce" } : {};
/** SHOTS_SKY=snow plays the 놀이터 놀이 under that sky; rain when it is not said, so one run's frame costs can be set beside another's. */
const SKY = WEATHER_KINDS.includes(process.env.SHOTS_SKY) ? process.env.SHOTS_SKY : "rain";
const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: Number(process.env.SHOTS_DPR ?? 1), ...MOTION };
const PHONE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  ...MOTION,
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Room codes hold 24 characters; a longer one lands every run in the default room. */
const roomCode = () => "shots-" + Math.random().toString(36).slice(2, 10);
const errors = [];
let browser;
let url;

async function until(page, fn, arg, { timeout = 60000, what = "" } = {}) {
  const started = Date.now();
  for (;;) {
    const value = await page.evaluate(fn, arg);
    if (value) return value;
    if (Date.now() - started > timeout) {
      await page.screenshot({ path: `${out}failure-${page.tag}.jpg`, type: "jpeg" }).catch(() => {});
      const seen = await page
        .evaluate(() =>
          JSON.stringify({
            status: window.__game.state?.status,
            me: window.__game.state?.me,
            owner: window.__game.state?.ownerView,
            events: window.__game.events.slice(-8).map((e) => `${e.kind}:${e.stool ?? ""}${e.reason ?? ""}`),
          }),
        )
        .catch(() => "");
      throw new Error(`시간 초과 (${page.tag}): ${what}\n${seen}`);
    }
    await sleep(60);
  }
}

const state = (page) => page.evaluate(() => window.__game.state);
const act = (page, id, payload) => page.evaluate(([i, p]) => window.__game.act(i, p), [id, payload]);
const hold = (page, on) => page.evaluate((flag) => (window.__game.paused = flag), on);
/** Until guest `id` is in focus on a page and their prompt is up, the camera still. */
async function focusOn(page, id) {
  await until(page, (target) => window.__game.state.play.focus === `guest:${target}` && !document.getElementById("prompt").hidden, id, {
    what: "손님 위의 프롬프트",
  });
  await sleep(300);
}
/** Until the action wheel is up. */
async function wheelUp(page) {
  await until(page, () => !document.getElementById("wheel").hidden, null, { what: "휠" });
  await sleep(250);
}
/** A finger held on a phone's screen until it is a long press, through the browser's own touch input. */
async function longPress(page, at) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x, y: at.y }] });
  await sleep(750);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

async function settle(page) {
  await sleep(250);
  await until(page, () => !window.__game.state.blending, null, { what: "camera blend" });
  await sleep(350);
}

/** Freezes the frame loop, takes the page with its HUD, and lets it run again. */
async function shot(page, name) {
  await hold(page, true);
  await page.screenshot({ path: `${out}${page.tag}-${name}.jpg`, type: "jpeg", quality: 88 });
  await hold(page, false);
  console.log(`SHOT ${page.tag}-${name}.jpg`);
}

/**
 * The sky follows the clock, so two runs minutes apart would be shot and measured in different
 * scenes. Every run that does not name a sky is held at full rain, the one the pictures were tuned at.
 */
const underOneSky = (query) => (/(^|&)weather=/.test(query) ? query : `${query}&weather=rain`);

async function open(tag, options, query, base = url) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.tag = tag;
  page.on("pageerror", (error) => errors.push(`${tag}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${tag} console: ${message.text()}`);
  });
  await page.goto(`${base}/?${underOneSky(query)}`);
  await until(page, () => ["start", "error"].includes(window.__game?.boot.stage), null, {
    timeout: 120000,
    what: "loading",
  });
  const boot = await page.evaluate(() => window.__game.boot);
  assert.equal(boot.stage, "start", `${tag} 로딩 실패: ${boot.error}`);
  return page;
}

async function enter(page, name, body, scarf) {
  await page.locator("#name").fill(name);
  await page.locator(`#bodies input[value="${body}"]`).check({ force: true });
  await page.locator("#scarves input").nth(scarf).check({ force: true });
  await sleep(900);
}

async function start(page) {
  await page.getByRole("button", { name: "골목으로 들어가기" }).click();
  await until(page, () => window.__game.state?.me && window.__game.state.status === "online", null, {
    what: "온라인 입장",
  });
  page.guestId = (await state(page)).me.id;
}

async function place(page, x, z, yaw = Math.PI) {
  await page.evaluate(([px, pz, py]) => window.__game.teleport(px, pz, py), [x, z, yaw]);
  await until(
    page,
    ([px, pz]) => {
      const me = window.__game.state.me;
      return Math.hypot(me.x - px, me.z - pz) < 0.4;
    },
    [x, z],
    { what: "자리 잡기" },
  );
}

async function sitAt(page, stool) {
  const x = [-1.75, -1.05, -0.35, 0.35, 1.05, 1.75][stool];
  await place(page, x, 1.85);
  await sleep(400);
  await act(page, "sit", { stool });
  await until(page, (s) => window.__game.state.me.stool === s, stool, { what: "앉기" });
}

async function choose(page, dish) {
  await act(page, "choose", { dish });
  const stool = (await state(page)).me.stool;
  await until(
    page,
    ([s, d]) => window.__game.state.bowls[s]?.dish === d && window.__game.state.menu.selected === d,
    [stool, dish],
    { what: "견본 그릇 " + dish },
  );
}

/** Starts a bite and stops the world `at` seconds into it. */
async function biteAndHold(eater, watcher, at) {
  const before = (await state(eater)).me.visit.remaining;
  await until(eater, () => !window.__game.state.actors.some((a) => a.id === window.__game.state.id && a.eating), null, {
    what: "이전 한입",
  });
  await until(eater, () => window.__game.act("eat"), null, { what: "한입" });
  await until(eater, (left) => window.__game.state.me.visit.remaining === left, before - 1, { what: "한입 반영" });
  await until(
    watcher,
    ([id, time]) => {
      const actor = window.__game.state.actors.find((item) => item.id === id);
      if (!actor || actor.biteTime < time) return false;
      window.__game.paused = true;
      return true;
    },
    [eater.guestId, at],
    { what: "한입 순간" },
  );
}

async function finishBite(page) {
  await until(page, () => !window.__game.state.actors.find((a) => a.id === window.__game.state.id)?.eating, null, {
    what: "한입 끝",
  });
}

async function waitStage(page, stage, extra = () => true) {
  await until(
    page,
    ([wantedStage]) => window.__game.state.ownerView.stage === wantedStage,
    [stage],
    { what: "주인 " + stage },
  );
  return extra;
}

async function solo(tag, options, query) {
  const page = await open(tag, options, `room=${roomCode()}&${query}`);
  await enter(page, "동규", "a", 0);
  await shot(page, "01-start-card");
  await start(page);
  await settle(page);
  await sleep(1200);
  await shot(page, "02-alley-spawn");

  await act(page, "walk");
  await sleep(3200);
  await shot(page, "03-walking");
  await until(page, (id) => window.__game.events.some((e) => e.kind === "greeted" && e.id === id), page.guestId, {
    what: "주인의 인사",
  });
  await sleep(1100);
  await shot(page, "04-approach-greeting");
  await until(page, () => !window.__game.state.walking && window.__game.state.pose.z < 3, null, { what: "도착" });
  await sleep(500);
  await shot(page, "05-at-the-cart");

  await act(page, "sit");
  await until(page, () => window.__game.state.me.stool !== null, null, { what: "앉기" });
  await sleep(650);
  await shot(page, "06-sitting-down");
  await until(page, () => window.__game.state.camera === "seat", null, { what: "앉은 시점" });
  await settle(page);

  for (const dish of dishIds) {
    await choose(page, dish);
    await sleep(900);
    await shot(page, `07-menu-${dish}`);
  }

  const meals = quick ? dishIds.slice(0, 1) : dishIds;
  for (const [index, dish] of meals.entries()) {
    const first = index === 0;
    await choose(page, dish);
    await act(page, "order");
    if (first) {
      await until(page, () => window.__game.state.ownerView.stage === "cook" && window.__game.state.ownerView.arrived, null, {
        what: "조리",
      });
      await sleep(1500);
      await shot(page, "08-owner-cooking");
      await waitStage(page, "carry");
      await sleep(350);
      await shot(page, "09-owner-carrying");
      await waitStage(page, "serve");
      await sleep(650);
      await shot(page, "10-owner-serving");
    }
    await until(page, () => window.__game.state.me.visit.phase === "served" && window.__game.state.camera === "bowl", null, {
      what: "서빙",
    });
    await settle(page);
    await sleep(600);
    await shot(page, first ? "11-served-bowl" : `11-served-bowl-${dish}`);
    await biteAndHold(page, page, 1.0);
    await shot(page, `12-bite-${dish}`);
    await finishBite(page);
    for (let bite = 2; bite < fullBowl; bite++) {
      await until(page, () => window.__game.act("eat"), null, { what: "한입" });
      await sleep(300);
      await finishBite(page);
      if (first && bite === 3) {
        await sleep(300);
        await shot(page, "13-half-eaten");
      }
    }
    await biteAndHold(page, page, 1.35);
    if (first) await shot(page, "14-sip");
    else await hold(page, false);
    await until(page, () => window.__game.state.me.visit.phase === "finished", null, { what: "다 먹음" });
    await finishBite(page);
    if (first) {
      await sleep(1800);
      await settle(page);
      await shot(page, "15-finished-bowl");
    }
    if (index < meals.length - 1) {
      await act(page, "again");
      await until(page, () => window.__game.state.me.visit.phase === "menu", null, { what: "한 그릇 더" });
      await settle(page);
    }
  }

  await act(page, "stand");
  await until(page, () => window.__game.state.me.stool === null && window.__game.state.camera === "follow", null, {
    what: "일어서기",
  });
  await sleep(900);
  await shot(page, "16-standing-up");
  await page.evaluate(() => window.__game.walkTo(0.4, 9.5));
  await sleep(3600);
  await shot(page, "17-leaving");
  const stats = await page.evaluate(() => window.__game.stats());
  console.log(`INFO ${tag}: ${stats.tier} ${stats.fps}fps calls ${stats.calls} tris ${stats.triangles} buffer ${stats.buffer.join("x")}`);
  await page.context().close();
}

async function trio() {
  const room = `room=${roomCode()}`;
  const a = await open("trio-desktop", DESKTOP, room);
  const b = await open("trio-desktop-b", DESKTOP, room);
  const c = await open("trio-phone", PHONE, room);
  await enter(a, "동규", "a", 0);
  await enter(b, "하루", "b", 1);
  await enter(c, "민지", "d", 2);
  for (const page of [a, b, c]) await start(page);
  for (const page of [a, b, c])
    await until(page, () => window.__game.state.guests.length === 3, null, { what: "손님 세 명" });
  await place(a, 0, 15.5);
  await place(b, 0.9, 13.2);
  await place(c, -0.9, 17.6);
  await settle(a);
  await sleep(1500);
  await shot(a, "01-alley-three-guests");
  await shot(c, "01-alley-three-guests");

  await sitAt(b, 3);
  await sitAt(c, 1);
  await place(a, 0.2, 4.6);
  await sleep(1800);
  await shot(a, "02-neighbours-seated-from-the-street");
  await sitAt(a, 2);
  for (const page of [a, b, c]) await until(page, () => window.__game.state.camera === "seat", null, { what: "앉은 시점" });
  const dishes = { a: "shoyu", b: "kimchi", c: "miso" };
  await choose(a, dishes.a);
  await choose(b, dishes.b);
  await choose(c, dishes.c);
  await settle(a);
  await settle(c);
  await shot(a, "03-seated-menu");
  await shot(c, "03-seated-menu");
  for (const page of [b, c, a]) await act(page, "order");
  for (const page of [a, b, c])
    await until(page, () => window.__game.state.guests.every((guest) => guest.visit.phase === "served"), null, {
      timeout: 120000,
      what: "모두 서빙",
    });
  const seen = await a.evaluate(() =>
    window.__game.state.guests.map((guest) => ({
      name: guest.name,
      stool: guest.stool,
      dish: guest.visit.dish,
      bowl: window.__game.state.bowls[guest.stool]?.dish,
    })),
  );
  console.log("INFO trio seen from A:", JSON.stringify(seen));

  await glanceTo(a, "left");
  await shot(a, "04-left-neighbour-with-bowl");
  await biteAndHold(c, a, 1.05);
  await shot(a, "05-left-neighbour-eating");
  await finishBite(c);
  await glanceTo(a, "right");
  await shot(a, "06-right-neighbour-with-bowl");
  await biteAndHold(b, a, 1.05);
  await shot(a, "07-right-neighbour-eating");
  await finishBite(b);

  await glanceTo(c, "right");
  await biteAndHold(a, c, 1.05);
  await shot(c, "05-neighbour-eating");
  await finishBite(a);
  await glanceTo(c, null);
  await sleep(400);
  await shot(c, "06-own-bowl-with-neighbours");

  while ((await state(b)).me.visit.remaining > 1) {
    await until(b, () => window.__game.act("eat"), null, { what: "B 한입" });
    await sleep(300);
    await finishBite(b);
  }
  await biteAndHold(b, a, 1.4);
  await shot(a, "08-right-neighbour-sipping");
  await finishBite(b);
  await until(a, (id) => window.__game.state.guests.find((g) => g.id === id).visit.remaining === 0, b.guestId, {
    what: "A가 본 B의 빈 그릇",
  });
  await sleep(2600);
  await shot(a, "09-right-neighbour-finished");
  await glanceTo(a, null);
  await act(b, "stand");
  await until(b, () => window.__game.state.me.stool === null, null, { what: "B 일어서기" });
  await sleep(1300);
  await shot(a, "10-own-bowl-after-neighbour-left");
  await b.evaluate(() => window.__game.walkTo(0.5, 9));
  await sleep(3200);
  await shot(b, "11-leaving");
  for (const page of [a, c]) {
    const stats = await page.evaluate(() => window.__game.stats());
    console.log(`INFO ${page.tag}: ${stats.tier} ${stats.fps}fps calls ${stats.calls} tris ${stats.triangles} buffer ${stats.buffer.join("x")}`);
  }
  for (const page of [a, b, c]) await page.context().close();
}

async function eatBites(page, bites) {
  for (let bite = 0; bite < bites; bite++) {
    await until(page, () => window.__game.act("eat"), null, { what: "한입" });
    await sleep(300);
    await finishBite(page);
  }
}

const logSays = (page, text) =>
  until(page, (line) => document.querySelector("#log").innerText.includes(line), text, { what: `대화 기록 "${text}"` });

/**
 * The shared alley in one short run: a second cart and its lantern, the
 * owner's news, a typed line with the field open on the phone, the bowl a
 * guest leaves behind and the stack it ends on. It needs carts of two seats
 * and short waits, so it runs on a server of its own.
 */
async function alley() {
  const own = serve({ capacity: 2, cookMs: 2500, newsMs: 600, mealNewsMs: 1500, newsGapMs: 1500, clearMs: 9000 });
  try {
    const base = await own.url;
    const room = `room=${roomCode()}&quality=`;
    const a = await open("alley-desktop", DESKTOP, room + "high", base);
    const b = await open("alley-phone", PHONE, room + "low", base);
    const c = await open("alley-desktop-c", DESKTOP, room + "high", base);
    await enter(a, "동규", "a", 0);
    await enter(b, "민지", "d", 2);
    await enter(c, "하루", "b", 1);
    await start(a);
    await start(b);
    await start(c);
    await until(c, () => window.__game.game.client.alley?.cart === 2, null, { what: "두 번째 포장마차" });
    for (const page of [a, b, c])
      await until(page, () => document.querySelectorAll("#lamps .lamp").length === 2, null, { what: "등불 두 개" });
    await shot(c, "1-second-cart");
    await shot(b, "1-two-lanterns");

    await sitAt(a, 0);
    await until(a, () => window.__game.state.ownerView.said?.kind === "news", null, { what: "사장님의 전언" });
    await settle(a);
    await shot(a, "2-owner-news");

    await sitAt(b, 1);
    await until(b, () => window.__game.state.camera === "seat", null, { what: "앉은 시점" });
    await settle(b);
    await b.locator("#chat").tap();
    await b.locator("#wheel .slot", { hasText: "말하기" }).tap();
    await b.locator("#line-text").tap();
    await b.keyboard.type("눈 오는 날엔 역시 라멘이죠");
    await shot(b, "3-chat-field");
    await b.locator("#line-send").tap();
    await logSays(a, "눈 오는 날엔 역시 라멘이죠");
    await sleep(500);
    await shot(a, "3-chat-heard");
    await a.locator("#world").focus();
    await a.keyboard.press("KeyT");
    await a.keyboard.type("여기는 탄탄멘이 제일 맛있대요. 추운 날엔 얼큰한 국물이 최고죠!");
    await a.keyboard.press("Enter");
    await logSays(b, "탄탄멘이 제일 맛있대요");
    await sleep(500);
    await shot(b, "3-chat-reply");

    const served = () =>
      until(b, () => window.__game.state.me.visit.phase === "served" && window.__game.state.camera === "bowl", null, {
        what: "서빙",
      });
    await choose(b, "miso");
    await act(b, "order");
    await served();
    await eatBites(b, fullBowl);
    await until(b, () => window.__game.state.me.visit.phase === "finished", null, { what: "다 먹음" });
    await act(b, "again");
    await until(b, () => window.__game.state.me.visit.phase === "menu", null, { what: "한 그릇 더" });
    await choose(b, "kimchi");
    await act(b, "order");
    await served();
    await eatBites(b, 2);
    await act(b, "stand");
    await until(a, () => window.__game.state.bowls[1]?.left, null, { what: "남겨진 그릇" });
    await place(b, 0.9, 4.2);
    await sleep(600);
    await until(a, () => window.__game.state.bubbles === 0, null, { what: "사장님의 배웅 인사 끝" });
    await shot(a, "4-left-bowl");

    await until(a, () => window.__game.events.some((e) => e.kind === "cleared" && e.by === "owner"), null, {
      what: "사장님이 그릇을 치움",
    });
    await until(
      a,
      () => {
        const { stack } = window.__game.game.bowls;
        return stack.drawn === 2 && stack.leaving.length === 0;
      },
      null,
      { what: "그릇 탑 두 그릇" },
    );
    await sleep(600);
    await shot(a, "5-stack");
    for (const page of [a, b, c]) await page.context().close();
  } finally {
    own.child.kill();
  }
}

/** A key-cap a guest can press: in the prompt over the thing in focus, or in the help box. */
const barButton = (page, label) => page.locator("#prompt, #help-actions").getByRole("button", { name: label });
const press = (page, locator) => (page.tag.includes("phone") ? locator.tap() : locator.click());

/**
 * 줄: bots fill the stools of one cart and stand in the line, and three pages look on: a page in the
 * line walks to its place in it, then moves up and is called, and the server sheet opens. Then a long
 * line, eleven guests down the right side of the alley, from the alley and from a stool. Calls are
 * short and nobody is asked to leave, so the pictures do not depend on how long a shot takes.
 */
async function line() {
  const own = serve({ cookMs: 2500, callMs: 12000, holdMs: 12000, idleAskMs: 3600000, doneAskMs: 3600000 });
  const bots = [];
  /** Until the page's guest stands still at its place `n` of the line, facing the cart. */
  const inPlace = (page, n) =>
    until(
      page,
      ([x, z]) => {
        const { pose, walking } = window.__game.state;
        return !walking && Math.hypot(pose.x - x, pose.z - z) < 0.2;
      },
      [lineSlot(n).at[0], lineSlot(n).at[2]],
      { what: `줄의 ${n + 1}번째 자리` },
    );
  const stand = (bot, n) => bot.wait(lineSlot(n).at[0], lineSlot(n).at[2]);
  try {
    const base = await own.url;
    const code = roomCode();
    const room = `room=${code}&quality=`;
    const seated = await joinBots(base, code, 5, "앉은 손님");
    bots.push(...seated);
    for (const [stool, bot] of seated.entries()) await bot.sit(stool);

    const a = await open("line-desktop", DESKTOP, room + "high", base);
    const b = await open("line-phone", PHONE, room + "low", base);
    const c = await open("line-desktop-c", DESKTOP, room + "high", base);
    await enter(a, "동규", "a", 0);
    await enter(b, "민지", "d", 2);
    await enter(c, "하루", "b", 1);
    await start(a);
    await sitAt(a, 5);

    const queue = await joinBots(base, code, 3, "줄 선 손님");
    bots.push(...queue);
    for (const [n, bot] of queue.entries()) await stand(bot, n);
    await start(b);
    await start(c);
    await place(b, 0.6, 3.6);
    await barButton(b, "줄 서기").waitFor();
    await settle(b);
    await shot(b, "1-full-cart");
    await press(b, barButton(b, "줄 서기"));
    await barButton(b, "줄에서 나가기").waitFor();
    await inPlace(b, 3);
    await place(c, -0.4, 4.3);
    await until(c, () => window.__game.state.actors.filter((actor) => actor.badge).length === 4, null, {
      what: "이름표의 줄 번호",
    });
    await settle(b);
    await settle(c);
    await sleep(900);
    await shot(b, "2-waiting");
    await shot(c, "2-line");
    await until(a, () => window.__game.state.camera === "seat", null, { what: "앉은 시점" });
    await settle(a);
    await shot(a, "2-line-from-the-stool");

    await press(b, b.locator("#servers-open"));
    await b.locator("#carts-new").waitFor();
    await sleep(300);
    await shot(b, "3-sheet-new-cart");
    await press(b, b.locator("#servers-open"));

    // The bots ahead give up their places and step out of the way, as a page in the line would.
    for (const [n, bot] of queue.entries()) {
      bot.act("unwait");
      bot.stand(-1.4, 6.5 + n * 0.9);
    }
    await barButton(b, "줄에서 나가기").waitFor();
    await until(b, (id) => window.__game.state.waiting[0] === id, b.guestId, { what: "줄의 맨 앞" });
    await inPlace(b, 0);
    await sleep(600);
    await shot(c, "3-moved-up");
    seated[2].act("stand");
    await barButton(b, "자리로 가기").waitFor();
    await until(c, () => window.__game.state.ownerView.said?.kind === "called", null, { what: "사장님의 호출" });
    await sleep(700);
    await shot(b, "4-call");
    await shot(c, "4-call-owner");
    await press(b, barButton(b, "자리로 가기"));
    await until(b, () => window.__game.state.walking, null, { what: "자리로 걷기" });
    await sleep(900);
    await shot(b, "5-walking-to-the-stool");
    await until(b, () => window.__game.state.me.stool === 2, null, { what: "불린 자리에 앉기" });
    await settle(b);
    await shot(b, "5-seated");

    await press(c, c.locator("#servers-open"));
    await press(c, c.locator("#carts-new"));
    await until(c, () => window.__game.state.alley?.cart === 2, null, { what: "새 포장마차" });
    await settle(c);
    await sleep(900);
    await shot(c, "6-arrived-at-cart-2");
    await press(c, c.locator("#servers-open"));
    await c.locator("#carts-list button").nth(1).waitFor();
    await sleep(300);
    await shot(c, "6-sheet");
    await press(c, c.locator("#servers-open"));
    await press(b, b.locator("#servers-open"));
    await press(b, b.locator("#carts-list button").nth(1));
    await b.locator("#carts-yes").waitFor();
    await sleep(300);
    await shot(b, "6-sheet-asks");
    await press(b, b.locator("#carts-no"));
    for (const page of [a, b, c]) await page.context().close();
    for (const bot of bots.splice(0)) bot.leave();

    // A long line in the public alley: six bots on the stools, nine bots in the line and two pages behind them,
    // seen from the alley, from beside the line, and from the last stool.
    const crowd = await joinBots(base, "bambi", 15, "손님");
    bots.push(...crowd);
    for (const [stool, bot] of crowd.slice(0, 5).entries()) await bot.sit(stool);
    const d = await open("long-line-desktop", DESKTOP, "room=bambi&quality=high", base);
    const e = await open("long-line-phone", PHONE, "room=bambi&quality=low", base);
    const f = await open("long-line-stool", DESKTOP, "room=bambi&quality=high", base);
    const g = await open("long-line-alley", DESKTOP, "room=bambi&quality=high", base);
    await enter(f, "하루", "b", 1);
    await start(f);
    await sitAt(f, 5);
    await enter(g, "새벽", "c", 3);
    await start(g);
    await place(g, -0.6, 15.5, Math.PI + 0.12);
    for (const [n, bot] of crowd.slice(5, 14).entries()) await stand(bot, n);
    await enter(d, "동규", "a", 0);
    await enter(e, "민지", "d", 2);
    await shot(d, "7-start-card");
    await shot(e, "7-start-card");
    await start(d);
    await start(e);
    await press(d, barButton(d, "줄 서기"));
    await inPlace(d, 9);
    await press(e, barButton(e, "줄 서기"));
    await inPlace(e, 10);
    await until(d, () => window.__game.state.waiting.length === 11, null, { what: "줄 열한 명" });
    await settle(d);
    await settle(e);
    await sleep(1200);
    await shot(d, "8-in-the-line");
    await shot(e, "8-in-the-line");
    // From the alley: a guest who is not in the line stands back up it and looks along it at the cart.
    crowd[14].stand(-0.9, 16.5);
    await g.evaluate(() => window.__game.game.director.cutTo(window.__game.state.pose));
    await settle(g);
    await sleep(1200);
    await shot(g, "8-line-from-the-alley");
    await place(g, -1.2, 5.6, Math.PI / 2 + 0.5);
    await g.evaluate(() => window.__game.game.director.cutTo(window.__game.state.pose));
    await settle(g);
    await sleep(1200);
    await shot(g, "8-beside-the-line");
    // From the last stool. A guest on it faces the counter and the line stands behind them, further
    // round than a neck turns, so the picture is taken from their eyes turned round over the shoulder:
    // the frame loop holds still, the camera is put at the head and pointed at the line, one frame drawn.
    await until(f, () => window.__game.state.camera === "seat", null, { what: "앉은 시점" });
    await settle(f);
    const look = await f.evaluate(([x, z]) => {
      const live = window.__game;
      live.paused = true;
      const { camera } = live.engine;
      live.game.actors.get(live.state.id).headPosition(camera.position);
      camera.position.y += 0.04;
      camera.lookAt(x, 1.25, z);
      camera.updateMatrixWorld();
      const frame = live.screenshot("image/jpeg", 0.88);
      live.paused = false;
      return frame;
    }, [lineSlot(4).at[0], lineSlot(4).at[2]]);
    writeFileSync(`${out}${f.tag}-8-line-from-the-stool.jpg`, Buffer.from(look.split(",")[1], "base64"));
    console.log(`SHOT ${f.tag}-8-line-from-the-stool.jpg`);
    for (const page of [d, e, f, g]) await page.context().close();
  } finally {
    for (const bot of bots) bot.leave();
    own.child.kill();
  }
}

/** Turns the seated camera to a side ("left" | "right") or back to the bowl (null). */
/** Seconds into each play clip at which it reads best: the palms together, the deepest bow, the fold of a laugh. */
const PLAY_MOMENT = { clap: 0.6, bow: 0.72, laugh: 1.25, rub_hands: 1.0, highfive: 0.5 };

/** Waits until `watcher` shows guest `id` at `second` of the layered clip `clip`, then holds every page still. */
async function holdAtClip(pages, watcher, id, clip, second) {
  await until(
    watcher,
    ([guest, name, at]) => {
      const actor = window.__game.game.actors.get(guest);
      const staged = window.__game.state.play.staged.findLast((item) => item.play === name && (item.id === guest || item.to === guest));
      if (actor?.animator.state.layer !== name || !staged) return false;
      return (window.__game.game.serverNow() - staged.t) / 1000 >= at;
    },
    [id, clip, second],
    { what: `${clip} ${second}초`, timeout: 15000 },
  );
  await Promise.all(pages.map((page) => hold(page, true)));
}
const letGo = (pages) => Promise.all(pages.map((page) => hold(page, false)));
const plain = (page, name) =>
  page
    .screenshot({ path: `${out}${page.tag}-${name}.jpg`, type: "jpeg", quality: 88 })
    .then(() => console.log(`SHOT ${page.tag}-${name}.jpg`));

/**
 * 놀이: a desktop on the high tier and a 390 px phone on the low one, so each
 * emote is seen once on a full model (the phone's guest, on the desktop) and
 * once on a light one (the desktop's guest, on the phone), standing in front
 * of the cart and seated at the counter. Then the ring, the request prompt
 * and the slap of a 하이파이브, and a run.
 */
async function play() {
  const room = roomCode();
  const desk = await open("play-desktop", DESKTOP, `room=${room}&quality=high`);
  const phone = await open("play-phone", PHONE, `room=${room}&quality=low`);
  await enter(desk, "동규", "a", 0);
  await enter(phone, "하루", "d", 3);
  await start(desk);
  await start(phone);
  const pages = [desk, phone];
  await until(desk, () => window.__game.state.guests.length === 2, null, { what: "두 손님" });
  const doPlay = (page, kind, target) =>
    page.evaluate(([k, t]) => window.__game.game.play(k, t ?? null), [kind, target]);
  const lookAlong = async (page, yaw) => {
    await page.evaluate((along) => window.__game.game.director.faceAlong(along), yaw);
    await settle(page);
  };
  /** Each plays every emote in turn while the other watches, and the watcher's page is shot at its best moment. */
  async function emotes(where, arrange = async () => {}) {
    for (const [doer, watcher] of [
      [phone, desk],
      [desk, phone],
    ]) {
      await arrange(doer, watcher);
      for (const kind of ["clap", "bow", "laugh", "rub_hands"]) {
        await until(doer, (k) => window.__game.game.play(k), kind, { what: `${kind} 하기`, timeout: 10000 });
        await holdAtClip(pages, watcher, doer.guestId, kind, PLAY_MOMENT[kind]);
        await plain(watcher, `${where}-${kind}`);
        await letGo(pages);
        await sleep(2600);
      }
    }
  }

  // Standing in front of the cart: the one who plays faces the other's camera from beside the other's shoulder.
  await emotes("standing", async (doer, watcher) => {
    await place(watcher, 0.75, 6.4, Math.PI);
    await place(doer, -0.3, 4.9, 0.25);
    await lookAlong(watcher, Math.PI);
    await sleep(1200);
  });

  // Face to face a metre apart, each camera looking at the pair from the side.
  await place(desk, 0.55, 4.6, -Math.PI / 2);
  await place(phone, -0.55, 4.6, Math.PI / 2);
  for (const page of pages) await lookAlong(page, Math.PI);
  await sleep(800);

  // The guest's own wheel, from the 인사 button: the emotes, the greetings, the chat line and the switch.
  await desk.getByRole("button", { name: "인사", exact: true }).click();
  await wheelUp(desk);
  await desk.mouse.move(720, 640);
  await sleep(200);
  await shot(desk, "wheel-own");
  await desk.keyboard.press("Escape");
  await phone.getByRole("button", { name: "인사", exact: true }).tap();
  await wheelUp(phone);
  await shot(phone, "wheel-own");
  await phone.touchscreen.tap(6, 420);
  await place(phone, -0.55, 4.6, Math.PI / 2);

  // The prompt over the guest one looks at: [E] 하이파이브 beside them. The phone picks with a tap on the name tag.
  await focusOn(desk, phone.guestId);
  await shot(desk, "prompt-guest");
  const tag = await phone.evaluate((id) => window.__game.locate("tag", id), desk.guestId);
  await phone.touchscreen.tap(tag.x, tag.y);
  await focusOn(phone, desk.guestId);
  await shot(phone, "prompt-guest");
  // The wheel of that guest: Tab held on the desktop, a long press on the phone.
  await desk.locator("#world").focus();
  await desk.keyboard.down("Tab");
  await wheelUp(desk);
  await shot(desk, "wheel-guest");
  await desk.keyboard.press("Escape");
  await desk.keyboard.up("Tab");
  const body = await phone.evaluate((id) => window.__game.locate("body", id), desk.guestId);
  await longPress(phone, body);
  await wheelUp(phone);
  await shot(phone, "wheel-guest");
  await phone.touchscreen.tap(6, 420);

  // 하이파이브: E on the desktop, the bubble over the asker's head on the phone, and the slap on both screens.
  await focusOn(desk, phone.guestId);
  await desk.locator("#world").focus();
  await desk.keyboard.press("KeyE");
  await until(phone, () => !document.getElementById("ask").hidden, null, { what: "청하는 알림" });
  await sleep(300);
  await shot(phone, "request");
  await shot(desk, "requested");
  await phone.locator("#ask-yes").tap();
  await holdAtClip(pages, desk, phone.guestId, "highfive", PLAY_MOMENT.highfive);
  await plain(desk, "standing-highfive");
  await plain(phone, "standing-highfive");
  await letGo(pages);
  await sleep(3200);

  // The prompt on a wide screen.
  await doPlay(phone, "highfive", desk.guestId);
  await until(desk, () => !document.getElementById("ask").hidden, null, { what: "데스크톱 알림" });
  await sleep(300);
  await shot(desk, "request");
  await desk.locator("#ask-no").click();
  await sleep(600);

  // A run past the other guest: the run clip, the larger splashes.
  await place(desk, 0.35, 13, Math.PI);
  await place(phone, -0.45, 6.2, 0.4);
  await lookAlong(phone, Math.PI);
  await lookAlong(desk, Math.PI);
  await desk.locator("#world").focus();
  await desk.keyboard.down("ShiftLeft");
  await desk.keyboard.down("KeyW");
  await until(desk, () => window.__game.state.pose.z < 6.4, null, { what: "달리기" });
  await Promise.all(pages.map((page) => hold(page, true)));
  await plain(desk, "run");
  await plain(phone, "run-seen");
  await letGo(pages);
  await desk.keyboard.up("KeyW");
  await desk.keyboard.up("ShiftLeft");

  // Walking up to things: a free stool and the vending machine float their keys over themselves.
  for (const [page, x] of [[desk, -0.35], [phone, 1.05]]) {
    await place(page, x, 2.5, Math.PI);
    await until(page, () => window.__game.state.play.focus?.startsWith("stool:"), null, { what: "의자의 프롬프트" });
    await settle(page);
    await shot(page, "prompt-stool");
  }
  const vending = (await desk.evaluate(() => window.__game.game.places())).find((spot) => spot.kind === "can").stand;
  for (const page of pages) {
    await place(page, vending.x, vending.z, vending.yaw);
    await until(page, () => window.__game.state.play.focus === "place:can", null, { what: "자판기의 프롬프트" });
    await aimCamera(page, vending.yaw + 0.5);
    await sleep(600);
    await shot(page, "prompt-vending");
  }

  // Seated on neighbouring stools, looking at each other.
  await sitAt(desk, 2);
  await sitAt(phone, 3);
  for (const page of pages) await until(page, () => window.__game.state.camera === "seat", null, { what: "앉은 시점" });
  await sleep(1200);
  for (const page of pages) {
    await act(page, "glance");
    await until(page, () => window.__game.state.camera === "glance", null, { what: "옆자리 보기" });
    await settle(page);
  }
  await emotes("seated");
  // Looking at the neighbour puts them in focus: their prompt is up without a click.
  await focusOn(desk, phone.guestId);
  await shot(desk, "seated-prompt");
  await focusOn(phone, desk.guestId);
  await shot(phone, "seated-prompt");
  await desk.locator("#world").focus();
  await desk.keyboard.press("KeyE");
  await until(phone, () => !document.getElementById("ask").hidden, null, { what: "앉아서 청하는 알림" });
  await sleep(300);
  await shot(phone, "seated-request");
  await phone.locator("#ask-yes").tap();
  await holdAtClip(pages, desk, phone.guestId, "highfive", PLAY_MOMENT.highfive);
  await plain(desk, "seated-highfive");
  await plain(phone, "seated-highfive");
  await letGo(pages);
  await sleep(1500);

  // The request in the eating close-up: in the bar, the bowl clear of it.
  for (const page of pages) await act(page, "glance");
  await choose(phone, "shoyu");
  await act(phone, "order");
  await until(phone, () => window.__game.state.me.visit.phase === "served", null, { what: "라멘 나옴", timeout: 90000 });
  await until(phone, () => window.__game.state.camera === "bowl", null, { what: "그릇 클로즈업" });
  await settle(phone);
  await sleep(2500);
  await doPlay(desk, "highfive", phone.guestId);
  await until(phone, () => !document.getElementById("ask").hidden, null, { what: "클로즈업 알림" });
  await sleep(600);
  await shot(phone, "closeup-request");
  await phone.locator("#ask-no").tap();
  for (const page of pages) await page.context().close();
}

/**
 * Holds a page still on the frame in which its next staging of `play` about guest `id` gets its
 * `marks`th mark: for a rap, the frame the ladle is on the head.
 */
const holdAtMark = (page, play, id, marks) =>
  page.evaluate(
    ([name, guest, count]) =>
      new Promise((resolve, reject) => {
        const started = Date.now();
        const since = window.__game.game.serverNow();
        const timer = setInterval(() => {
          const item = window.__game.game.playing.staged.findLast((entry) => entry.play === name && entry.id === guest && entry.t >= since);
          if (item && item.marks.length >= count) window.__game.paused = true;
          else if (Date.now() - started < 60000) return;
          clearInterval(timer);
          if (window.__game.paused) resolve();
          else reject(new Error(`${name}의 표시 ${count}개를 보지 못했다`));
        }, 4);
      }),
    [play, id, marks],
  );

/**
 * 국자와 깽판: a desktop on the high tier and a 390 px phone on the low one, side by side at the
 * counter. Bots of each of the four bodies sit beside them, do not eat and are rapped: each is shot
 * on the frame the ladle lands, from the stool next to it on one device and from two stools away on
 * the other. Then the two are rapped themselves, the desktop steals a topping from the phone, the
 * phone tells, and with the cart full the desktop joins the line, heckles, is scolded and shakes
 * the phone's stool. Last the phone's guest joins the line too, for the choice of lines at 390 px.
 */
/**
 * 점프: a desktop on the high tier and a phone on the low one, in one cart by
 * the pocket park's bench. The desktop's guest jumps in place, held, and is
 * shot at the top of the arc on its own screen and then on the phone, which
 * draws the same jump from the room's event; then it hops up onto the bench
 * and stands there on both screens. Last the phone's guest jumps with the
 * round button beside the stick.
 */
/** A camera of our own across the pocket park from the bench, over the cart's crate: the jump side on. */
const SIDE = { cam: [2.2, 1.55, 1.9], at: [4.35, 0.85, -0.95], fov: 62 };

async function jump() {
  const room = roomCode();
  const desk = await open("jump-desktop", DESKTOP, `room=${room}&quality=high`);
  const phone = await open("jump-phone", PHONE, `room=${room}&quality=low`);
  await enter(desk, "동규", "a", 0);
  await enter(phone, "하루", "d", 3);
  await start(desk);
  await start(phone);
  await until(desk, () => window.__game.state.guests.length === 2, null, { what: "두 손님" });
  const lookAlong = async (page, yaw) => {
    await page.evaluate((along) => window.__game.game.director.faceAlong(along), yaw);
    await settle(page);
  };
  const own = (page) => page.evaluate(() => ({ ...window.__game.game.loco.pose }));
  const drawn = (page, id) =>
    page.evaluate((guest) => {
      const actor = window.__game.game.actors.get(guest);
      return { y: actor.rig.object.position.y, base: actor.animator.state.base, shot: actor.animator.state.shot };
    }, id);
  /** Holds `page` still the moment it draws guest `id` with the feet above `y`. */
  const holdAbove = (page, id, y, what) =>
    until(
      page,
      ([guest, height]) => {
        const actor = window.__game.game.actors.get(guest);
        if (!actor || actor.rig.object.position.y < height) return false;
        window.__game.paused = true;
        return true;
      },
      [id, y],
      { what, timeout: 6000 },
    );

  // In front of the bench, side on to the desktop's camera; the phone's guest watches from the open park.
  await place(desk, 3.85, -0.9, Math.PI / 2);
  await place(phone, 3.3, 1.7, 2.75);
  await lookAlong(desk, 0.2);
  await lookAlong(phone, 2.75);
  await sleep(1200);

  // A held jump in place, at the top of its arc on the jumper's own screen, then on the phone.
  await desk.keyboard.down("Space");
  await holdAbove(desk, desk.guestId, 0.46, "점프 꼭대기 (내 화면)");
  const top = await own(desk);
  await plain(desk, "air-own");
  await hold(desk, false);
  await holdAbove(phone, desk.guestId, 0.42, "점프 꼭대기 (다른 화면)");
  const seen = await drawn(phone, desk.guestId);
  await plain(phone, "air-other");
  await freeShot(phone, "air-other-side", SIDE.cam, SIDE.at, SIDE.fov);
  await hold(phone, false);
  await desk.keyboard.up("Space");
  assert.equal(seen.base, "jump_air", "다른 화면에서도 공중의 클립");
  await until(phone, (id) => window.__game.game.actors.get(id).rig.object.position.y === 0, desk.guestId, { what: "다른 화면에서 착지" });
  console.log(`JUMP own ${top.y.toFixed(3)} m (${top.leaps} leap), drawn on the phone ${seen.y.toFixed(3)} m, ${seen.base}/${seen.shot}`);

  // Up onto the bench: a walk at it with the button held, and the guest stands on its seat on both screens.
  await sleep(600);
  await desk.evaluate(() => window.__game.game.loco.walkTo([{ x: 4.7, z: -0.9 }]));
  await desk.keyboard.down("Space");
  await sleep(260);
  await desk.keyboard.up("Space");
  await until(desk, () => {
    const pose = window.__game.game.loco.pose;
    return !pose.airborne && pose.floor > 0.4;
  }, null, { what: "벤치 위 (내 화면)", timeout: 6000 });
  await until(phone, (id) => Math.abs(window.__game.game.actors.get(id).rig.object.position.y - 0.42) < 0.01, desk.guestId, {
    what: "벤치 위 (다른 화면)",
  });
  await sleep(1500);
  const up = await own(desk);
  assert.ok(Math.abs(up.y - 0.42) < 0.01 && up.x > 4.3, `벤치 위에 선다: ${JSON.stringify(up)}`);
  await shot(desk, "bench-own");
  await freeShot(desk, "bench-own-side", SIDE.cam, SIDE.at, SIDE.fov);
  await freeShot(phone, "bench-other-side", SIDE.cam, SIDE.at, SIDE.fov);
  console.log(`BENCH own y ${up.y.toFixed(3)} floor ${up.floor} at x ${up.x.toFixed(2)}`);

  // Off the edge again: it falls back to the ground on its own.
  await desk.evaluate(() => window.__game.game.loco.walkTo([{ x: 3.7, z: -0.9 }]));
  await until(desk, () => window.__game.game.loco.pose.y === 0 && !window.__game.game.loco.pose.airborne, null, { what: "내려오기" });

  // The phone's jump button, level with the stick; a tap is a short hop.
  await place(phone, 2.0, 2.6, Math.PI);
  await sleep(800);
  await shot(phone, "button");
  const before = (await own(phone)).leaps;
  await phone.locator("#jump").tap();
  await until(phone, (n) => window.__game.game.loco.pose.leaps > n, before, { what: "점프 버튼" });
  await until(desk, (id) => window.__game.state.play.staged.some((item) => item.play === "jump" && item.id === id), phone.guestId, {
    what: "버튼 점프가 다른 화면에",
  });
  console.log("JUMP BUTTON tap hop seen on the desktop");
  await desk.context().close();
  await phone.context().close();
}

async function ladle() {
  const hour = 3600000;
  const own = serve({ cookMs: 2500, slowMs: 6000, slowHurriedMs: 6000, lingerMs: hour, rapAgainMs: hour, idleAskMs: hour, doneAskMs: hour });
  const bots = [];
  try {
    const base = await own.url;
    const code = roomCode();
    const desk = await open("ladle-desktop", DESKTOP, `room=${code}&quality=high`, base);
    const phone = await open("ladle-phone", PHONE, `room=${code}&quality=low`, base);
    await enter(desk, "동규", "c", 0);
    await enter(phone, "하루", "a", 3);
    await start(desk);
    await start(phone);
    const pages = [desk, phone];
    const [deskStool, phoneStool] = [2, 3];
    await sitAt(desk, deskStool);
    await sitAt(phone, phoneStool);
    /** The wheel of the guest just picked: Tab held on the desktop (let go after its slice is clicked), a long press on the phone. */
    const ringOpen = async (page) => {
      const id = await until(page, () => (!document.getElementById("prompt").hidden && window.__game.state.play.picked) || null, null, { what: "프롬프트" });
      if (page.tag.includes("phone")) await longPress(page, await page.evaluate((who) => window.__game.locate("body", who), id));
      else {
        await page.locator("#world").focus();
        await page.keyboard.down("Tab");
      }
      await wheelUp(page);
    };
    const ringButton = (page, label) => page.locator("#wheel .slot").filter({ has: page.getByText(label, { exact: true }) });
    const pick = (page, id) => page.evaluate((target) => window.__game.game.pick(target), id);

    // The four bodies under the ladle: a and c on the desktop's side, b and d on the phone's.
    for (const [n, body] of ["a", "b", "c", "d"].entries()) {
      const stool = n % 2 ? phoneStool + 1 : deskStool - 1;
      const bot = await joinBot(base, code, `손님 ${body}`, n);
      bots.push(bot);
      await bot.sit(stool);
      bot.act("order");
      for (const page of pages) await glanceTo(page, n % 2 ? "right" : "left");
      await Promise.all(pages.map((page) => holdAtMark(page, "rap", bot.id, 1)));
      for (const page of pages) await plain(page, `rap-${body}-hit`);
      await letGo(pages);
      if (n === 0) {
        await until(desk, (id) => window.__game.game.playing.staged.findLast((item) => item.play === "rap" && item.id === id).marks.length >= 3, bot.id, {
          what: "별",
        });
        await sleep(450);
        for (const page of pages) await shot(page, `rap-${body}-stars`);
      }
      await sleep(3200);
      bot.leave();
      bots.pop();
      await until(desk, (id) => !window.__game.state.guests.some((guest) => guest.id === id), bot.id, { what: "손님이 떠남" });
    }

    // The two at the counter are served and rapped themselves: the ladle from under it.
    for (const page of pages) await act(page, "glance");
    await choose(desk, "miso");
    await act(desk, "order");
    await choose(phone, "shoyu");
    await act(phone, "order");
    for (const page of pages)
      await until(page, () => window.__game.state.me.visit.phase === "served", null, { what: "라멘 나옴", timeout: 90000 });
    await Promise.all(pages.map((page) => holdAtMark(page, "rap", phone.guestId, 1)));
    await plain(phone, "rapped-own-view");
    await plain(desk, "rapped-neighbour-closeup");
    await letGo(pages);
    await until(desk, (id) => window.__game.game.playing.staged.findLast((item) => item.play === "rap" && item.id === id)?.marks.length >= 3, desk.guestId, {
      what: "두 손님 모두 국자를 맞음",
      timeout: 90000,
    });
    await sleep(3000);

    // 토핑 뺏어 먹기 and 사장님한테 이르기.
    await glanceTo(desk, "right");
    await pick(desk, phone.guestId);
    await ringOpen(desk);
    await sleep(200);
    await shot(desk, "steal-ring");
    await ringButton(desk, "토핑 뺏기").click();
    await desk.keyboard.up("Tab");
    await until(phone, (id) => window.__game.game.playing.staged.some((item) => item.play === "steal" && item.id === id), desk.guestId, { what: "뺏어 먹기" });
    await sleep(430);
    await shot(phone, "steal-leaving-bowl");
    await until(phone, () => !document.getElementById("ask").hidden, null, { what: "이르기 알림" });
    await sleep(900);
    await shot(phone, "tell-prompt");
    await glanceTo(phone, "left");
    // The owner sets off the moment he is told, so the pages are set to hold before the telling.
    const struck = Promise.all(pages.map((page) => holdAtMark(page, "rap", desk.guestId, 1)));
    await phone.locator("#ask-yes").tap();
    await struck;
    await plain(phone, "thief-rapped");
    await plain(desk, "thief-own-view");
    await letGo(pages);
    await sleep(4000);

    // The cart fills. The desktop's guest gives up the stool, joins the line and heckles.
    await act(desk, "stand");
    await until(desk, () => window.__game.state.me.stool === null && window.__game.state.camera === "follow", null, { what: "일어서기" });
    const filling = await joinBots(base, code, 5, "손님");
    bots.push(...filling);
    for (const [n, stool] of [0, 1, deskStool, 4, 5].entries()) await filling[n].sit(stool);
    const [spotX, , spotZ] = lineSlot(0).at;
    await place(desk, spotX, spotZ);
    await desk.evaluate(() => window.__game.game.director.faceAlong(Math.PI + 0.5));
    await press(desk, barButton(desk, "줄 서기"));
    await until(desk, () => window.__game.state.waiting.includes(window.__game.state.me.id), null, { what: "줄 서기" });
    await settle(desk);
    await pick(desk, phone.guestId);
    await ringOpen(desk);
    await sleep(200);
    await shot(desk, "line-ring");
    await ringButton(desk, "재촉하기").click();
    await desk.locator("#wheel.picks").waitFor();
    await sleep(200);
    await shot(desk, "heckle-lines");
    const shouted = holdAtMark(desk, "heckle", desk.guestId, 1);
    await ringButton(desk, "빨리 먹고 나와!!!").click();
    await desk.keyboard.up("Tab");
    await shouted;
    await sleep(120);
    await plain(desk, "heckle-shout");
    await hold(desk, false);
    await sleep(500);
    await shot(phone, "heckled-own-view");
    for (const line of [1, 2]) {
      await sleep(3300);
      await desk.evaluate(([id, said]) => window.__game.game.play("heckle", id, said), [phone.guestId, line]);
    }
    await until(desk, (id) => window.__game.game.playing.staged.some((item) => item.play === "scold" && item.id === id), desk.guestId, { what: "꾸중" });
    await sleep(1100);
    await shot(desk, "scolded");
    await sleep(2500);

    // 의자 흔들기, from behind the phone guest's stool. In the line the guest keeps to the place, so they step out first.
    await act(desk, "unwait");
    await until(desk, () => !window.__game.state.waiting.includes(window.__game.state.me.id), null, { what: "줄에서 나옴" });
    await place(desk, [-1.75, -1.05, -0.35, 0.35, 1.05, 1.75][phoneStool] + 0.55, 1.15 + 0.75);
    await desk.evaluate(() => window.__game.game.director.faceAlong(Math.PI - 0.6));
    await settle(desk);
    await pick(desk, phone.guestId);
    await ringOpen(desk);
    await sleep(200);
    await shot(desk, "behind-ring");
    await ringButton(desk, "의자 흔들기").click();
    await desk.keyboard.up("Tab");
    await until(desk, (id) => window.__game.game.playing.staged.some((item) => item.play === "shake" && item.id === id), desk.guestId, { what: "의자 흔들기" });
    await sleep(140);
    await shot(desk, "shake-first-swing");
    await sleep(170);
    await shot(phone, "shaken-own-view");
    await sleep(60);
    await shot(desk, "shake-second-swing");
    await sleep(2500);

    // Back into the line, at its head, so the stool the phone's guest leaves is kept for the desktop's.
    await press(desk, barButton(desk, "줄 서기"));
    await until(desk, () => window.__game.state.waiting[0] === window.__game.state.me.id, null, { what: "다시 줄 서기" });
    // The phone's guest in the line: the choice of lines on a 390 px screen. The stool it leaves is
    // kept for the desktop's guest, who waits first, so the cart stays full.
    await act(phone, "stand");
    await until(phone, () => window.__game.state.me.stool === null && window.__game.state.camera === "follow", null, { what: "일어서기" });
    const [nextX, , nextZ] = lineSlot(1).at;
    await place(phone, nextX, nextZ);
    await phone.evaluate(() => window.__game.game.director.faceAlong(Math.PI + 0.5));
    await press(phone, barButton(phone, "줄 서기"));
    await until(phone, () => window.__game.state.waiting.includes(window.__game.state.me.id), null, { what: "줄 서기" });
    await settle(phone);
    await pick(phone, filling[3].id);
    await ringOpen(phone);
    await sleep(200);
    await shot(phone, "line-ring");
    await press(phone, ringButton(phone, "재촉하기"));
    await phone.locator("#wheel.picks").waitFor();
    await sleep(200);
    await shot(phone, "heckle-lines");
    const called = holdAtMark(phone, "heckle", phone.guestId, 1);
    await press(phone, ringButton(phone, "뒤에 줄 있어요!!!"));
    await called;
    await sleep(120);
    await plain(phone, "heckle-shout");
    await hold(phone, false);
    for (const page of pages) await page.context().close();
  } finally {
    for (const bot of bots) bot.leave();
    own.child.kill();
  }
}

/** A page's scene from any point, without its HUD and name tags: the frame loop is held while the camera is away. */
async function freeShot(page, name, cam, at, fov = 45) {
  const data = await page.evaluate(
    ([from, to, angle]) => {
      const handle = window.__game;
      const was = handle.paused;
      handle.paused = true;
      const camera = handle.engine.camera;
      const kept = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), fov: camera.fov };
      camera.position.set(...from);
      camera.fov = angle;
      camera.updateProjectionMatrix();
      camera.lookAt(...to);
      camera.updateMatrixWorld(true);
      handle.engine.overlay.visible = false;
      const picture = handle.screenshot("image/jpeg", 0.9);
      handle.engine.overlay.visible = true;
      camera.position.copy(kept.position);
      camera.quaternion.copy(kept.quaternion);
      camera.fov = kept.fov;
      camera.updateProjectionMatrix();
      handle.paused = was;
      return picture;
    },
    [cam, at, fov],
  );
  writeFileSync(`${out}${page.tag}-${name}.jpg`, Buffer.from(data.split(",")[1], "base64"));
  console.log(`SHOT ${page.tag}-${name}.jpg`);
}

/**
 * What a frame costs a page where it stands, printed as one line: the least and the most draw calls and
 * triangles of sixteen frames (a frame that redraws the wet ground's mirror costs more), and the median
 * milliseconds of eighteen frames drawn one after the other and read back. `without` counts the same view with
 * the chalk a 놀이터 놀이 lights on the ground left out, so the two lines side by side say what that chalk costs.
 */
async function cost(page, name, { without = false } = {}) {
  const seen = await page.evaluate(async (off) => {
    // A 놀이터 놀이's chalk on the ground (src/vfx/gamemarks.js) is taken out of the camera's sight for the count, and put back.
    const marks = [];
    if (off) window.__game.engine.scene.traverse((thing) => thing.isMesh && thing.renderOrder === 1 && thing.material?.alphaMap && thing.material.vertexColors && marks.push(thing));
    for (const mark of marks) mark.layers.set(31);
    const frames = [];
    for (let n = 0; n < 16; n++) {
      await new Promise((next) => requestAnimationFrame(next));
      frames.push(window.__game.stats());
    }
    const gl = window.__game.engine.renderer.getContext();
    const pixel = new Uint8Array(4);
    const times = [];
    for (let n = 0; n < 24; n++) {
      const t0 = performance.now();
      window.__game.game.frame(0, performance.now() / 1000);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      times.push(performance.now() - t0);
    }
    times.splice(0, 6);
    times.sort((x, y) => x - y);
    for (const mark of marks) mark.layers.set(0);
    return { frames, ms: times[times.length >> 1], marks: marks.length };
  }, without);
  const span = (key) => {
    const values = seen.frames.map((stats) => stats[key]);
    const [low, high] = [Math.min(...values), Math.max(...values)];
    return low === high ? String(low) : `${low}-${high}`;
  };
  console.log(`INFO ${page.tag} ${name}${without ? ` without its ${seen.marks} marks on the ground` : ""}: ${seen.frames[0].tier} calls ${span("calls")} tris ${span("triangles")} frame ${seen.ms.toFixed(1)} ms`);
}

/**
 * Frames of a stage of a 놀이터 놀이 (src/vfx/gamefx.js) as the page draws them, from the guest's own camera: it
 * starts when the next effect is played and saves `count` pictures `everyMs` apart, each noted with how far in it
 * is and which bodies the effects have. Begin it before the key that sets the stage off.
 */
async function frames(page, name, { count = 8, everyMs = 120 } = {}) {
  const taken = await page.evaluate(
    ([most, gap]) =>
      new Promise((resolve) => {
        const handle = window.__game;
        const stage = handle.game.gamefx;
        const base = stage.describe().count;
        const pictures = [];
        let began = null;
        let last = -Infinity;
        const asked = performance.now();
        const step = (t) => {
          const now = stage.describe();
          if (began === null && now.count > base) began = t;
          if (began !== null && t - last >= gap) {
            last = t;
            pictures.push({ picture: handle.screenshot("image/jpeg", 0.86), note: `${Math.round(t - began)}ms ${now.acts.map((act) => `${act.fx} ${act.age}`).join(", ")} stars ${now.stars} rings ${now.ripples}` });
          }
          if (pictures.length >= most || (began === null && performance.now() - asked > 20000)) return resolve(pictures);
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    [count, everyMs],
  );
  assert.ok(taken.length, `${page.tag}: ${name}의 장면이 벌어지지 않았다`);
  taken.forEach((frame, n) => {
    writeFileSync(`${out}${page.tag}-${name}-${n}.jpg`, Buffer.from(frame.picture.split(",")[1], "base64"));
    console.log(`SHOT ${page.tag}-${name}-${n}.jpg  ${frame.note}`);
  });
}

/**
 * Frames of the cat in motion as they are drawn, one every other frame of the page, from a camera of our
 * own: it starts when the cat begins to hop ("hop") or to arrive ("arriving") and saves `count` pictures.
 * Answers what the cat was doing in each.
 */
async function burst(page, when, cam, at, fov, count, name) {
  const frames = await page.evaluate(
    ([moment, from, to, angle, most]) =>
      new Promise((resolve) => {
        const handle = window.__game;
        const camera = handle.engine.camera;
        const taken = [];
        let skip = 0;
        const step = () => {
          const cat = handle.state.play.pet;
          const on = moment === "hop" ? cat.phase === "leaving" && cat.hop > 0 : cat.phase === "arriving";
          if (taken.length >= most || (taken.length && !on && cat.hop === 0)) return resolve(taken);
          if ((on || (taken.length && cat.phase === "away")) && skip++ % 2 === 0) {
            const kept = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), fov: camera.fov };
            camera.position.set(...from);
            camera.fov = angle;
            camera.updateProjectionMatrix();
            camera.lookAt(...to);
            camera.updateMatrixWorld(true);
            handle.engine.overlay.visible = false;
            taken.push({ picture: handle.screenshot("image/jpeg", 0.88), note: `${cat.phase} hop ${cat.hop.toFixed(2)} shown ${cat.shown}` });
            handle.engine.overlay.visible = true;
            camera.position.copy(kept.position);
            camera.quaternion.copy(kept.quaternion);
            camera.fov = kept.fov;
            camera.updateProjectionMatrix();
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    [when, cam, at, fov, count],
  );
  frames.forEach((frame, n) => {
    writeFileSync(`${out}${page.tag}-${name}-${n}.jpg`, Buffer.from(frame.picture.split(",")[1], "base64"));
    console.log(`SHOT ${page.tag}-${name}-${n}.jpg`);
  });
  return frames.map((frame, n) => `${name}-${n}: ${frame.note}`);
}

/** Where each perch of the cat is looked at from: about 5 m away, about 1 m away, and where a guest stands for it to look at. */
const CAT_VIEW = {
  bench: { far: [0.6, 1.5, 2.6], near: [3.95, 0.55, 0.6], guest: [4.1, 1.5] },
  crate: { far: [-0.2, 1.5, 3.3], near: [-3.8, 0.75, 2.15], guest: [-3.9, 0.3] },
  bucket: { far: [0.7, 1.5, 6.0], near: [3.55, 0.55, 2.15], guest: [3.9, 1.1] },
  lantern: { far: [4.2, 1.55, -0.5], near: [4.45, 1.3, 3.3], guest: [3.5, 3.0] },
};
/** Seconds into a play at which it reads best: the can at the lips, the two cans together, the hand on the cat. */
const AROUND_MOMENT = { drink: 1.15, cheers: 0.8, pet: 1.7 };

/**
 * 골목 under one sky ("rain" or "snow"): a desktop on the high tier and a 390 px phone on the low one
 * in one cart whose cat is held on the perch by the bench. The vending machine and the can in the hand,
 * a sip, 건배 standing, the bench with both seats taken, the cat from 5 m and from 1 m with its head on
 * a guest, a stroke, the can and 건배 on neighbouring stools, the can beside the bowl during a bite, and
 * a photo on each with the notice the other gets. Then, in a cart whose cat moves every fifteen seconds,
 * every perch from 5 m and 1 m and the frames of the cat leaving one and arriving at the next.
 */
async function around(sky) {
  const tag = `around-${sky}`;
  const held = serve({ cookMs: 6000, cat: 1 });
  const moving = serve({ cookMs: 6000, catMs: 15000 });
  const { vending, bench, catPerches } = JSON.parse(readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8")).world.play;
  try {
    const base = await held.url;
    const room = roomCode();
    const desk = await open(`${tag}-desktop`, { ...DESKTOP, acceptDownloads: true }, `room=${room}&quality=high&weather=${sky}`, base);
    const phone = await open(`${tag}-phone`, PHONE, `room=${room}&quality=low&weather=${sky}`, base);
    // A third guest only looks on: a seated guest's own page does not draw their body, so two at the counter are seen from here.
    const eye = await open(`${tag}-watcher`, DESKTOP, `room=${room}&quality=high&weather=${sky}`, base);
    await enter(desk, "동규", "a", 0);
    await enter(phone, "하루", "d", 3);
    await enter(eye, "새벽", "c", 5);
    await start(desk);
    await start(phone);
    await start(eye);
    await place(eye, -3.6, 3.4, 2);
    const pages = [desk, phone, eye];
    await until(desk, () => window.__game.state.guests.length === 3, null, { what: "세 손님" });
    await until(desk, () => window.__game.state.play.pet?.loaded, null, { what: "고양이" });
    const doPlay = (page, kind, target, pick) =>
      until(page, ([k, t, p]) => window.__game.game.play(k, t ?? null, p ?? undefined), [kind, target, pick], { what: `${kind} 하기`, timeout: 15000 });
    const lookAlong = async (page, yaw) => {
      await page.evaluate((along) => window.__game.game.director.faceAlong(along), yaw);
      await settle(page);
    };
    /** Holds every page still once `watcher` is `second` seconds into the last `play` of guest `id`. */
    const holdAt = async (watcher, play, id, second) => {
      await until(
        watcher,
        ([name, guest, at]) => {
          const staged = window.__game.state.play.staged.findLast((item) => item.play === name && (item.id === guest || item.to === guest));
          return staged && (window.__game.game.serverNow() - staged.t) / 1000 >= at;
        },
        [play, id, second],
        { what: `${play} ${second}초`, timeout: 15000 },
      );
      await Promise.all(pages.map((page) => hold(page, true)));
    };
    const stand = vending.stand;

    // The vending machine: the prompt, the can in the tray, the can in the hand, a sip.
    await place(desk, stand.at[0], stand.at[2], stand.yaw);
    await place(phone, stand.at[0] + 1.1, stand.at[2] + 1.2, -2.4);
    await lookAlong(desk, -Math.PI / 2);
    await lookAlong(phone, -2.4);
    await sleep(600);
    await shot(desk, "vending-prompt");
    await shot(phone, "vending-seen");
    await doPlay(desk, "can");
    await holdAt(phone, "can", desk.guestId, 0.7);
    for (const page of [desk, phone]) await freeShot(page, "vending-tray", [-1.3, 1.0, 12.0], [-2.38, 0.5, 11.25], 38);
    await letGo(pages);
    await until(desk, (id) => window.__game.state.play.can?.[id]?.where === "hand", desk.guestId, { what: "손에 든 캔" });
    await sleep(900);
    await shot(desk, "can-held");
    for (const page of [desk, phone]) await freeShot(page, "can-held-close", [-2.02, 1.25, 10.3], [-2.02, 1.1, 11.25], 34);
    await doPlay(desk, "drink");
    await holdAt(phone, "drink", desk.guestId, AROUND_MOMENT.drink);
    for (const page of [desk, phone]) await freeShot(page, "sip", [-2.02, 1.45, 10.35], [-2.02, 1.35, 11.25], 34);
    await letGo(pages);
    await sleep(1800);

    // 건배, standing: the phone's guest takes a can too; the ring on the desktop, the prompt on the phone.
    await place(phone, stand.at[0], stand.at[2], stand.yaw);
    await sleep(500);
    await press(phone, barButton(phone, "캔 뽑기"));
    await until(phone, (id) => window.__game.state.play.can?.[id]?.where === "hand", phone.guestId, { what: "휴대폰 손님의 캔" });
    await place(desk, -0.5, 9.2, Math.PI / 2);
    await place(phone, 0.6, 9.2, -Math.PI / 2);
    for (const page of [desk, phone]) await lookAlong(page, Math.PI);
    await sleep(900);
    await shot(phone, "can-bar");
    const body = await desk.evaluate((id) => window.__game.locate("body", id), phone.guestId);
    await desk.mouse.click(body.x, body.y);
    await focusOn(desk, phone.guestId);
    await shot(desk, "prompt-cheers");
    const name = await phone.evaluate((id) => window.__game.locate("tag", id), desk.guestId);
    await phone.touchscreen.tap(name.x, name.y);
    await focusOn(phone, desk.guestId);
    await shot(phone, "prompt-cheers");
    // With a can in each hand, E over the other guest is 건배.
    await desk.locator("#world").focus();
    await desk.keyboard.press("KeyE");
    await until(phone, () => !document.getElementById("ask").hidden, null, { what: "건배를 청하는 알림" });
    await sleep(300);
    await shot(phone, "request");
    await phone.locator("#ask-yes").tap();
    await holdAt(desk, "cheers", desk.guestId, AROUND_MOMENT.cheers);
    await plain(desk, "cheers-standing");
    await plain(phone, "cheers-standing");
    for (const page of [desk, phone]) await freeShot(page, "cheers-standing-close", [0.05, 1.5, 10.6], [0.05, 1.4, 9.2], 36);
    await letGo(pages);
    await sleep(2400);

    // The bench: the prompt, one guest seated, then both seats, and the cat beside it looking at them.
    const [first, second] = bench.seats;
    await place(desk, first.approach[0], first.approach[2], first.yaw);
    await place(phone, second.approach[0] - 0.6, second.approach[2] - 0.2, 1.2);
    await lookAlong(desk, Math.PI / 2);
    await lookAlong(phone, Math.PI / 2);
    await sleep(500);
    await shot(desk, "bench-prompt");
    await desk.locator("#world").focus();
    await desk.keyboard.press("KeyE");
    await until(desk, () => window.__game.state.me.bench === 0, null, { what: "벤치에 앉기" });
    await sleep(1600);
    await shot(desk, "bench-own");
    await shot(phone, "bench-seen");
    await place(phone, second.approach[0], second.approach[2], second.yaw);
    await sleep(500);
    await shot(phone, "bench-prompt");
    await press(phone, barButton(phone, "벤치에 앉기"));
    await until(phone, () => window.__game.state.me.bench === 1, null, { what: "둘째 자리" });
    await sleep(1600);
    await shot(phone, "bench-own");
    for (const page of [desk, phone]) await freeShot(page, "bench-both", [2.5, 1.25, 0.3], [4.75, 0.7, -0.8], 40);
    await doPlay(desk, "drink");
    await holdAt(phone, "drink", desk.guestId, AROUND_MOMENT.drink);
    for (const page of [desk, phone]) await freeShot(page, "bench-sip", [3.2, 1.1, -0.2], [4.7, 0.9, -0.75], 36);
    await letGo(pages);
    await sleep(1500);

    // The cat by the bench: from 5 m and from 1 m, its head on a guest to one side and then the other, a stroke.
    const perch = catPerches[0];
    const cat = [perch.at[0], perch.at[1] + 0.2, perch.at[2]];
    await desk.keyboard.down("KeyA");
    await sleep(300);
    await desk.keyboard.up("KeyA");
    await until(desk, () => window.__game.state.me.bench == null, null, { what: "걸어서 일어나기" });
    await place(desk, 3.4, 1.3, 2.2);
    await sleep(1500);
    for (const page of [desk, phone]) {
      await freeShot(page, "cat-5m", CAT_VIEW.bench.far, cat, 50);
      await freeShot(page, "cat-1m-looks-left", CAT_VIEW.bench.near, cat, 40);
    }
    await place(desk, 3.9, -0.5, 0.6);
    await sleep(1500);
    for (const page of [desk, phone]) await freeShot(page, "cat-1m-looks-right", CAT_VIEW.bench.near, cat, 40);
    await place(desk, perch.pet.at[0], perch.pet.at[2], perch.pet.yaw);
    await lookAlong(desk, Math.PI / 2);
    await sleep(600);
    await shot(desk, "cat-prompt");
    await desk.keyboard.press("KeyE");
    await holdAt(phone, "pet", desk.guestId, AROUND_MOMENT.pet);
    await plain(desk, "pet-own");
    for (const page of [desk, phone]) {
      await freeShot(page, "pet", [3.55, 0.85, 1.25], [4.6, 0.3, 0.1], 40);
      await freeShot(page, "pet-cat", [4.3, 0.45, -0.75], [4.75, 0.25, 0.06], 36);
    }
    await letGo(pages);
    await sleep(3200);

    // A photo on each: the countdown without the controls, the notice the other guest gets, the picture kept.
    await phone.evaluate(() => window.__game.walkTo(3.6, 1.6));
    await until(phone, () => window.__game.state.me.bench == null, null, { what: "휴대폰 손님도 일어나기" });
    await place(desk, 1.9, 4.6, 2.6);
    await place(phone, 3.3, 2.6, -0.6);
    await lookAlong(desk, 2.6 - Math.PI);
    await lookAlong(phone, 2.4);
    await sleep(800);
    await shot(desk, "camera-button");
    await shot(phone, "camera-button");
    const saved = desk.waitForEvent("download");
    await desk.locator("#side").getByRole("button", { name: "사진" }).click();
    await until(desk, () => document.getElementById("count").textContent === "2", null, { what: "사진 초읽기" });
    await plain(desk, "photo-countdown");
    await plain(phone, "photo-notice");
    await (await saved).saveAs(`${out}${tag}-desktop-photo-saved.jpg`);
    console.log(`SHOT ${tag}-desktop-photo-saved.jpg`);
    await sleep(600);
    await plain(desk, "photo-kept");
    await desk.locator("#picture-close").click();
    await phone.evaluate(() => {
      Object.defineProperty(navigator, "canShare", { value: (data) => Boolean(data?.files?.length), configurable: true });
      Object.defineProperty(navigator, "share", {
        value: async (data) => {
          window.__shared = data.files[0];
        },
        configurable: true,
      });
    });
    await phone.locator("#side").getByRole("button", { name: "사진" }).tap();
    await until(phone, () => document.getElementById("count").textContent === "1", null, { what: "휴대폰 초읽기" });
    await plain(phone, "photo-countdown");
    await plain(desk, "photo-notice");
    const shared = await until(
      phone,
      async () => {
        if (!window.__shared) return null;
        const bytes = new Uint8Array(await window.__shared.arrayBuffer());
        let text = "";
        for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return btoa(text);
      },
      null,
      { what: "휴대폰이 공유한 사진" },
    );
    writeFileSync(`${out}${tag}-phone-photo-shared.jpg`, Buffer.from(shared, "base64"));
    console.log(`SHOT ${tag}-phone-photo-shared.jpg`);
    await sleep(500);
    await plain(phone, "photo-kept");
    await phone.locator("#picture-close").tap();

    // At the counter: the can in a seated hand, 건배 on neighbouring stools, and the can beside the bowl during a bite.
    await sitAt(desk, 2);
    await sitAt(phone, 3);
    for (const page of [desk, phone]) await until(page, () => window.__game.state.camera === "seat", null, { what: "앉은 시점" });
    await sleep(1500);
    await shot(desk, "seated-own-can");
    for (const page of [eye, phone]) await freeShot(page, "seated-cans", [1.35, 1.45, 0.1], [0, 1.15, 0.95], 40);
    await doPlay(desk, "cheers", phone.guestId);
    await until(phone, () => !document.getElementById("ask").hidden, null, { what: "앉아서 건배 알림" });
    await phone.locator("#ask-yes").tap();
    await holdAt(desk, "cheers", desk.guestId, AROUND_MOMENT.cheers);
    await plain(desk, "cheers-seated-own");
    await plain(phone, "cheers-seated-own");
    for (const page of [eye, phone]) {
      await freeShot(page, "cheers-seated", [1.45, 1.6, 0.05], [0, 1.25, 0.9], 40);
      await freeShot(page, "cheers-seated-behind", [0, 1.65, 1.92], [0, 1.3, 0.6], 44);
    }
    await letGo(pages);
    await sleep(2200);
    await doPlay(phone, "drink");
    await holdAt(desk, "drink", phone.guestId, AROUND_MOMENT.drink);
    await plain(phone, "seated-sip-own");
    for (const page of [eye, desk]) await freeShot(page, "seated-sip", [1.6, 1.5, 0.15], [0.35, 1.3, 1.0], 38);
    await letGo(pages);
    await choose(desk, "shoyu");
    await act(desk, "order");
    await until(desk, () => window.__game.state.me.visit.phase === "served", null, { what: "라멘 나옴", timeout: 90000 });
    await until(desk, () => window.__game.state.camera === "bowl", null, { what: "그릇 클로즈업" });
    await settle(desk);
    await sleep(2000);
    await shot(desk, "closeup-with-can");
    await act(desk, "eat");
    await until(phone, (id) => window.__game.state.actors.find((actor) => actor.id === id)?.biteTime > 1.1, desk.guestId, { what: "한입" });
    await Promise.all(pages.map((page) => hold(page, true)));
    for (const page of [eye, phone]) await freeShot(page, "bite-can-on-counter", [0.45, 1.5, 1.7], [-0.2, 1.0, 0.55], 40);
    await letGo(pages);
    for (const page of pages) await page.context().close();
  } finally {
    held.child.kill();
  }

  // The cat that moves: every perch from 5 m and 1 m on both tiers, then the frames of one change of perch.
  try {
    const base = await moving.url;
    const room = roomCode();
    const desk = await open(`${tag}-desktop`, DESKTOP, `room=${room}&quality=high&weather=${sky}`, base);
    const phone = await open(`${tag}-phone`, PHONE, `room=${room}&quality=low&weather=${sky}`, base);
    await enter(desk, "동규", "a", 0);
    await enter(phone, "하루", "d", 3);
    await start(desk);
    await start(phone);
    const pages = [desk, phone];
    await until(desk, () => window.__game.state.play.pet?.loaded, null, { what: "고양이" });
    await until(phone, () => window.__game.state.play.pet?.loaded, null, { what: "휴대폰의 고양이" });
    const seen = new Set();
    while (seen.size < catPerches.length) {
      const id = await until(
        desk,
        (done) => {
          const cat = window.__game.state.play.pet;
          return cat.phase === "sitting" && !done.includes(cat.perch) ? cat.perch : null;
        },
        [...seen],
        { what: "고양이가 다음 자리에 앉음", timeout: 90000 },
      );
      seen.add(id);
      const perch = catPerches.find((item) => item.id === id);
      const view = CAT_VIEW[id];
      const cat = [perch.at[0], perch.at[1] + 0.2, perch.at[2]];
      await place(desk, view.guest[0], view.guest[1], 0);
      await sleep(1300);
      for (const page of pages) {
        await freeShot(page, `perch-${id}-5m`, view.far, cat, 50);
        await freeShot(page, `perch-${id}-1m`, view.near, cat, 40);
      }
      // The change of perch, seen from 5 m and from 1 m: the stretch, the hop off, the empty perch, and the hop onto the next.
      const frames = [];
      const phases = async (wanted, count, gap) => {
        await until(desk, (phase) => window.__game.state.play.pet.phase === phase, wanted, { what: `고양이 ${wanted}`, timeout: 30000 });
        for (let n = 0; n < count; n += 1) {
          const cat = await desk.evaluate(() => window.__game.state.play.pet);
          frames.push(`${wanted} ${n}: ${cat.perch} hop ${cat.hop.toFixed(2)} shown ${cat.shown} clip ${cat.clip}`);
          await sleep(gap);
        }
      };
      await until(desk, () => window.__game.state.play.pet.phase === "leaving", null, { what: "고양이가 일어남", timeout: 30000 });
      const heading = await desk.evaluate(() => window.__game.state.play.pet.next);
      await sleep(1800);
      await freeShot(desk, `leave-${id}-0-stretch`, view.near, cat, 40);
      const upcoming = catPerches.find((item) => item.id === heading);
      const leaving = burst(desk, "hop", view.near, cat, 40, 14, `leave-${id}-1m`);
      const seenFar = burst(phone, "hop", view.far, cat, 50, 14, `leave-${id}-5m`);
      frames.push(...(await leaving), ...(await seenFar));
      await phases("away", 1, 0);
      await freeShot(desk, `leave-${id}-gone`, view.near, cat, 40);
      const spot = [upcoming.at[0], upcoming.at[1] + 0.2, upcoming.at[2]];
      frames.push(...(await burst(desk, "arriving", CAT_VIEW[upcoming.id].near, spot, 40, 14, `arrive-${upcoming.id}-1m`)));
      console.log(`INFO ${tag}: ${frames.join("; ")}`);
    }
    for (const page of pages) await page.context().close();
  } finally {
    moving.child.kill();
  }
}

async function glanceTo(page, side) {
  for (let i = 0; i < 4 && (await state(page)).glance !== side; i++) {
    await act(page, "glance");
    await sleep(250);
  }
  assert.equal((await state(page)).glance, side, `${page.tag}: ${side} 쪽 보기`);
  await settle(page);
}

/** A quick look at fixed places on one tier, for tuning light and effects. */
async function tour(device, options, tier) {
  const tag = `tour-${device}-${tier}`;
  const page = await open(tag, options, `room=${roomCode()}&quality=${tier}`);
  await enter(page, "동규", "c", 3);
  await start(page);
  await settle(page);
  await sleep(1500);
  await shot(page, "1-spawn");
  await place(page, 0.3, 11.5);
  await sleep(1800);
  await shot(page, "2-mid-alley");
  await place(page, -0.4, 4.8);
  await sleep(2600);
  await shot(page, "3-cart");
  await sitAt(page, 1);
  await until(page, () => window.__game.state.camera === "seat", null, { what: "앉은 시점" });
  await settle(page);
  await choose(page, "kimchi");
  await sleep(1600);
  await shot(page, "4-menu");
  await page.context().close();
}

/** How far one CSS pixel of drag turns the follow camera (src/camera/director.js LOOK_SPEED). */
const LOOK_SPEED = 0.0052;

/** Drags on the canvas until the follow camera looks along `bearing` (radians, 0 = +Z, positive toward +X). */
async function aimCamera(page, bearing) {
  const { width, height } = page.viewportSize();
  for (let round = 0; round < 5; round++) {
    const now = await page.evaluate(() => {
      const e = window.__game.engine.camera.matrixWorld.elements;
      return Math.atan2(-e[8], -e[10]);
    });
    const delta = Math.atan2(Math.sin(bearing - now), Math.cos(bearing - now));
    if (Math.abs(delta) < 0.03) return;
    let left = -delta / LOOK_SPEED;
    while (Math.abs(left) > 2) {
      const step = Math.max(-width * 0.3, Math.min(width * 0.3, left));
      await page.mouse.move(width / 2 - step / 2, height * 0.35);
      await page.mouse.down();
      await page.mouse.move(width / 2 + step / 2, height * 0.35, { steps: 6 });
      await page.mouse.up();
      left -= step;
    }
    await sleep(400);
  }
}

/**
 * The matsuri corners of festival.glb as a guest in the alley sees them
 * (shared/contract.json world.festival), with the draw calls and triangles of
 * every frame. Each view is [shot, where the guest stands (x, z), radians the
 * camera turns away from the target, target]: the guest faces the place and
 * the camera looks a little aside, so the guest does not hide it.
 */
const FESTIVAL_VIEWS = [
  ["2-takoyaki", -2.2, 4.25, 0.45, (f) => f.takoyaki.griddle.at],
  ["3-shrine", 2.6, 3.5, -0.45, (f) => f.shrine.omikuji],
  ["4-goldfish", -0.3, 19.0, 0.3, (f) => [(f.goldfish.tub.minX + f.goldfish.tub.maxX) / 2, 0, (f.goldfish.tub.minZ + f.goldfish.tub.maxZ) / 2]],
  ["5-review", -1.7, 3.3, 0.45, (f) => f.reviewBoard.rect.centre],
  ["6-shooting", 0.2, 20.8, 0.35, (f) => [f.shooting.shelves[0].minX, 0, (f.shooting.walk.minZ + f.shooting.walk.maxZ) / 2]],
];

async function festival(device, options, tier) {
  const tag = `festival-${device}-${tier}`;
  const page = await open(tag, options, `room=${roomCode()}&quality=${tier}`);
  await enter(page, "동규", "b", 1);
  await start(page);
  await settle(page);
  await sleep(1500);
  const where = JSON.parse(readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8")).world.festival;
  const report = async (name) => {
    const stats = await page.evaluate(() => window.__game.stats());
    console.log(`INFO ${tag} ${name}: ${stats.tier} calls ${stats.calls} tris ${stats.triangles}`);
  };
  await shot(page, "1-spawn");
  await report("1-spawn");
  // Each place of the festival floats its key over itself once the guest stands at it.
  const spots = (await page.evaluate(() => window.__game.game.places())).filter((spot) => spot.kind.startsWith("fest_") || spot.kind === "takoyaki");
  for (const spot of spots) {
    await place(page, spot.stand.x, spot.stand.z, spot.stand.yaw);
    await until(page, (kind) => window.__game.state.play.focus === `place:${kind}` && !document.getElementById("prompt").hidden, spot.kind, {
      what: `${spot.label}의 프롬프트`,
    });
    await aimCamera(page, spot.stand.yaw + 0.45);
    await sleep(900);
    await shot(page, `6-prompt-${spot.kind.replace("fest_", "")}`);
  }
  for (const [name, x, z, aside, target] of FESTIVAL_VIEWS) {
    const [tx, , tz] = target(where);
    const yaw = Math.atan2(tx - x, tz - z);
    await place(page, x, z, yaw);
    await sleep(500);
    await aimCamera(page, yaw + aside);
    await sleep(1500);
    await shot(page, name);
    await report(name);
  }
  await page.context().close();
}

/**
 * 공원: the way out of the alley and the park it leads to, as a guest who walks
 * there sees them (shared/contract.json world.park), with the draw calls and
 * triangles of every frame beside the alley's own from the spawn. Each view is
 * [shot, where the guest stands (x, z), the bearing the camera looks along].
 */
const PARK_VIEWS = [
  ["02-far-end", 0.3, 22.0, 0],
  ["03-side-lane", 1.0, 27.9, Math.PI / 2],
  ["04-passage", 8.8, 29.6, 0],
  ["05-gate", 8.2, 37.4, 0.1],
  ["06-field-north", 8.9, 49.5, 0],
  ["07-field-east", 8.9, 49.5, Math.PI / 2],
  ["08-field-south", 8.9, 49.5, Math.PI],
  ["09-field-west", 8.9, 49.5, -Math.PI / 2],
  ["10-corner-sw", -4.4, 39.8, 0.94],
  ["11-corner-se", 22.6, 39.9, -0.96],
  ["12-corner-ne", 21.6, 64.5, -2.44],
  ["13-corner-nw", -5.0, 64.4, 2.39],
  ["14-swings", 0.4, 47.6, -1.75],
  ["15-slide", 7.4, 57.4, -0.15],
  ["16-sandbox", 13.4, 58.0, 0.25],
  ["17-pipes-mound", 17.4, 48.9, 1.45],
  ["18-fountain-bars", 0.2, 42.4, -2.35],
  ["19-panda", 2.9, 58.6, -0.5],
  ["20-over-the-hedge", 21.6, 62.6, 0.6],
];

async function park(device, options, tier, sky) {
  const tag = `park-${device}-${tier}-${sky}`;
  const page = await open(tag, options, `room=${roomCode()}&quality=${tier}&weather=${sky}`);
  await enter(page, "동규", "b", 1);
  await start(page);
  await settle(page);
  await sleep(1500);
  // A frame that redraws the wet ground's mirror costs more than one that does not, and below the high
  // tier not every frame does: the least and the most of a run of frames are both printed.
  const report = async (name) => {
    const seen = await page.evaluate(async () => {
      const frames = [];
      for (let n = 0; n < 16; n++) {
        await new Promise((next) => requestAnimationFrame(next));
        frames.push(window.__game.stats());
      }
      return frames;
    });
    const span = (key) => {
      const values = seen.map((stats) => stats[key]);
      const [low, high] = [Math.min(...values), Math.max(...values)];
      return low === high ? String(low) : `${low}-${high}`;
    };
    console.log(`INFO ${tag} ${name}: ${seen[0].tier} calls ${span("calls")} tris ${span("triangles")} park ${await page.evaluate(() => window.__game.state.districts.park)}`);
  };
  // The alley's own numbers, from where a guest first stands, before the park is read.
  await shot(page, "01-alley-from-spawn");
  await report("01-alley-from-spawn");
  for (const [name, x, z, bearing] of PARK_VIEWS) {
    await place(page, x, z, bearing);
    if (z > 24) await until(page, () => window.__game.state.districts.park === "in", null, { what: "공원 읽기" });
    await sleep(500);
    await aimCamera(page, bearing);
    await sleep(1500);
    await shot(page, name);
    await report(name);
  }
  await page.context().close();
}

/** 놀이터 놀이: stands a guest on the field turned to `target`, their camera `aside` radians off that line so their own back does not hide it. */
async function standAt(page, spot, target, aside = 0.5) {
  const yaw = Math.atan2(target[0] - spot[0], target[1] - spot[1]);
  await place(page, spot[0], spot[1], yaw);
  await page.evaluate((turn) => window.__game.game.director.faceAlong(turn), yaw + aside);
  await settle(page);
}
/** 놀이터 놀이: presses the key of the prompt that reads `label`, with E on a desktop and a thumb on a phone. */
async function pressKey(page, label) {
  const button = page.locator("#prompt").getByRole("button", { name: label });
  await button.waitFor();
  if (page.tag.endsWith("phone")) return button.tap();
  await page.locator("#world").focus();
  await page.keyboard.press("KeyE");
}
/** 놀이터 놀이: a guest walks to (x, z) on their own feet: the acts of a game are done by running into things, not by a key. */
const walkInto = (page, [x, z]) => page.evaluate(([tx, tz]) => window.__game.walkTo(tx, tz), [x, z]);
/** 놀이터 놀이: a guest sets off for (x, z) and jumps on the same frame, as their own hand would (Space on a desktop, the round button on a phone). */
const leapInto = (page, [x, z]) =>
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
  }, [x, z, page.tag.endsWith("phone")]);
/**
 * 놀이 방법: a guest who has been here before, so nothing teaches itself over the pictures: every game's card is read
 * and every first-time line said (src/play/guide.js), but for the lines named in `but` ("kind:situation"). Before they enter.
 */
const seasoned = (page, but = []) =>
  page.evaluate((keep) => {
    const games = ["kankeri", "daruma", "keidoro", "beigoma"];
    const firsts = games.flatMap((kind) => ["fenced", "found", "freed", "caught", "call", "dash"].map((one) => `${kind}:${one}`)).filter((key) => !keep.includes(key));
    localStorage.setItem("ramen-guide", JSON.stringify({ cards: games, firsts }));
  }, but);
/** 놀이 방법: the card of the game that is on, opened with the band's own key (? on a desktop, the key itself on a phone), shot as `name`, and put away. */
async function guideShot(page, name) {
  if (page.tag.endsWith("phone")) await page.locator("#band-guide").tap();
  else {
    await page.locator("#world").focus();
    await page.keyboard.press("Slash");
  }
  await until(page, () => !document.getElementById("guide").hidden, null, { what: "놀이 방법 카드" });
  await sleep(350);
  await shot(page, name);
  if (!page.tag.endsWith("phone")) {
    // The rest of the card, scrolled to: who wins and the controls.
    await page.evaluate(() => document.getElementById("guide-body").scrollTo(0, 9999));
    await sleep(200);
    await shot(page, `${name}-more`);
  } else {
    for (const n of [1, 2]) {
      await page.evaluate((k) => { const body = document.getElementById("guide-body"); body.scrollTo(0, (body.scrollHeight - body.clientHeight) * (k / 2)); }, n);
      await sleep(200);
      await shot(page, `${name}-more-${n}`);
    }
  }
  await page.locator("#guide-close").click();
}
/** 내 역할: once a page shows its role's brief (the card at the side, or the lines under the count behind shut eyes), shot as `name`. */
async function briefShot(page, name) {
  await until(page, () => document.getElementById("brief").checkVisibility() || document.getElementById("dark-brief").checkVisibility(), null, { what: "역할 소개" });
  await sleep(250);
  await shot(page, name);
}
/** 놀이터 놀이: a guest dashes, as their own hand would: C on a desktop, the round button over the jump button on a phone. */
const dashOf = async (page) => {
  if (page.tag.endsWith("phone")) return page.locator("#dash").dispatchEvent("pointerdown", { pointerId: 31, bubbles: true });
  await page.locator("#world").focus();
  await page.keyboard.press("KeyC");
};
/** 놀이터 놀이: until every page has the game in phase `name` (null: no game). */
const phaseOn = (pages, name) => Promise.all(pages.map((page) => until(page, (wanted) => (window.__game.state.game?.phase ?? null) === wanted, name, { what: `놀이의 ${name}` })));
/** 놀이터 놀이: the park and the game's chalk are in, on a page that stands on the field. */
const parkIn = (page) => until(page, () => window.__game.state.districts.park === "in" && window.__game.state.litter.some((can) => can.id === "kick_can"), null, { what: "공원과 깡통" });

/**
 * 깡통차기 (shared/kankeri.js): rounds of three on the park's field, a desktop
 * guest, a phone guest and a bot, on a server with short counts. The room
 * picks the 술래, so rounds are played until the desktop and the phone have
 * each been it once: a round the bot would hunt in is called off by the bot
 * leaving. Shots, each on both screens: the can in its chalk circle with the
 * key over it, the gathering (끼기 for the one who has not joined, the banner
 * for the one who has), the count (dark for the 술래, the banner for a
 * hider), 찾았다 over a hider in the open and what that hider reads, the pen
 * from outside and from inside, and the result. Then two bots play and the
 * two guests look on: the chip in the alley while it gathers and while it
 * runs, the band of a guest who stands by on the field, and the help box at
 * the can of a game that runs. The moments are shot too: the card of the
 * start, of the hunt, of a find, of a catch and of a kick, and the frames of
 * a catch (the 술래's stamp and the body carried to the pen, as the 술래, as
 * another hider and as the caught guest see it) and of a kick that frees the
 * pen (`frames`). Last, with the phone as the host: the gathering band with
 * 시작 on it, the 3, 2, 1 after its press and the start it runs into, then
 * 다시 모으기 asking once more and the gathering it calls the game back to.
 */
async function kankeri() {
  // The 술래's look takes three times as long as in a real room, so a picture can catch the ring half full.
  const rules = { kankeriCountMs: 8000, kankeriRecountMs: 5000, kankeriRoundMs: 3600000, kankeriAimMs: 1500, gameOverMs: 9000 };
  const field = serve(rules);
  const base = await field.url;
  const room = roomCode();
  const contract = JSON.parse(readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8"));
  const { circle, pen, ground } = contract.world.park.kankeri;
  const at = (dx, dz) => [circle.x + dx, circle.z + dz];
  const toward = ([x, z], [tx, tz]) => Math.atan2(tx - x, tz - z);
  /** Where the desktop stands for the can's key: beside the circle and clear of the pen, which is ケイドロ's jail and has a key of its own. */
  const CAN_SIDE = at(1.5, 1.6);
  const desk = await open("kankeri-desktop", DESKTOP, `room=${room}&quality=high&weather=${SKY}`, base);
  await seasoned(desk, ["kankeri:found"]);
  await enter(desk, "동규", "a", 0);
  await start(desk);
  /** Where a guest first stands, in the alley: where the desktop looks on from when it is not in the park. */
  const home = (await state(desk)).pose;
  const phone = await open("kankeri-phone", PHONE, `room=${room}&quality=low&weather=${SKY}`, base);
  await seasoned(phone, ["kankeri:found"]);
  await enter(phone, "민지", "d", 2);
  await start(phone);
  const pages = [desk, phone];
  const stand = (page, spot, target = [circle.x, circle.z], aside = 0.5) => standAt(page, spot, target, aside);
  const phaseIs = (name) => phaseOn(pages, name);
  const press = pressKey;
  /** The field from above the fence, with no guest's back in the way: what the ground says. */
  const fromAbove = (page, name) => freeShot(page, name, [circle.x + 4.2, 3.4, circle.z - 5.2], [circle.x, 0, circle.z + 0.9], 42);
  let bot = null;
  const comeIn = async () => {
    bot = await joinBot(base, room, "하루", 1);
    bot.stand(...at(1.9, -0.9));
  };
  await comeIn();
  for (const page of pages) {
    await stand(page, page === desk ? CAN_SIDE : at(-2.2, 0.9));
    await until(page, () => window.__game.state.districts.park === "in" && window.__game.state.litter.some((can) => can.id === "kick_can"), null, { what: "공원과 깡통" });
  }
  await sleep(1500);
  for (const page of pages) {
    await page.locator("#prompt").getByRole("button", { name: "깡통차기" }).waitFor();
    await shot(page, "01-circle-and-can");
    await cost(page, "01-circle-and-can");
  }
  // The circle from above the fence, with no guest's back in the way.
  await fromAbove(desk, "01-circle-from-above");

  const done = new Set();
  // The room picks the 술래 out of three, so a page's turn can be a while coming: a round it is not shot in is short.
  for (let round = 0; done.size < pages.length && round < 24; round++) {
    // The one who has not been 술래 yet joins, so theirs is the 끼기 prompt this round.
    const [opener, joiner] = done.has(phone) ? [phone, desk] : [desk, phone];
    await stand(desk, CAN_SIDE);
    await stand(phone, at(-2.2, 0.9));
    bot.stand(...at(1.9, -0.9));
    await press(opener, "깡통차기");
    await phaseIs("gathering");
    await joiner.locator("#prompt").getByRole("button", { name: "끼기" }).waitFor();
    await sleep(600);
    if (round < 2) await shot(joiner, "02-gathering-join");
    if (round < 1) await fromAbove(desk, "02-gathering-from-above");
    await press(joiner, "끼기");
    bot.play("kankeri");
    await until(opener, () => window.__game.state.game?.players.length === 3, null, { what: "세 명이 낌" });
    await opener.locator("#prompt").getByRole("button", { name: "시작" }).waitFor();
    await sleep(600);
    if (round < 2) await shot(opener, "02-gathering-start");
    if (round < 2) await shot(joiner, "02-gathering-joined");
    // 놀이 방법: the game's card on both screens, while the gathering waits for its host.
    if (round < 1) for (const page of pages) await guideShot(page, "02-guide");
    await press(opener, "시작");
    await phaseIs("counting");
    // 내 역할: each page's own brief while the 술래 counts.
    if (round < 1) await Promise.all(pages.map((page) => briefShot(page, "03-brief")));
    await sleep(450);
    if (round < 1) for (const page of pages) await shot(page, "02-start");
    const { it } = (await state(desk)).game;
    const seeker = pages.find((page) => page.guestId === it) ?? null;
    if (!seeker) {
      // The bot would hunt: it walks out, the round is called off, and another bot comes in for the next.
      bot.leave();
      await Promise.all(pages.map((page) => until(page, () => window.__game.state.game === null, null, { what: "판이 접힘" })));
      await comeIn();
      continue;
    }
    // A round whose 술래 has been shot already is played through without pictures.
    const snap = done.has(seeker) ? async () => {} : shot;
    const hider = pages.find((page) => page !== seeker);
    await until(seeker, () => !document.getElementById("dark").hidden && /^[2-8]$/.test(document.getElementById("dark-count").textContent), null, { what: "술래의 어두운 화면" });
    await snap(seeker, "03-count-it");
    await stand(hider, at(4.2, -2.2), [circle.x, circle.z], 0.45);
    await snap(hider, "03-count-hider");
    bot.stand(...at(-4.5, -1.5));
    await phaseIs("hunting");
    // The 술래 opens their eyes looking north, away from the two who hide: whoever they look at for long enough is called out, and these pictures want nobody called yet.
    await seeker.evaluate(() => window.__game.game.director.faceAlong(0));
    await sleep(500);
    await snap(seeker, "03-hunt-it");
    if (!done.has(seeker))
      for (const page of pages) {
        await cost(page, "03-hunt");
        await cost(page, "03-hunt", { without: true });
        await cost(page, "03-hunt");
        await cost(page, "03-hunt", { without: true });
      }
    if (!done.has(seeker)) await fromAbove(desk, "03-hunt-from-above");
    // The field has an edge: the hider makes for the alley and stops at the park's gate, and the band says why.
    if (!done.has(seeker)) {
      // Clear of the car stop in the middle of the gate, which would stop them a step short of the edge.
      await stand(hider, [8, ground.minZ + 1.2], [8, ground.minZ - 4], 0.35);
      await hider.evaluate(([x, z]) => window.__game.walkTo(x, z), [8, ground.minZ - 4]);
      await until(hider, () => document.getElementById("playground-hint").textContent.includes("공원 밖으로"), null, { what: "문턱에서 멈춘 손님의 띠" });
      await sleep(500);
      await shot(hider, "03-fenced");
      await hider.evaluate(() => window.__game.game.loco.stop());
    }
    const film = done.has(seeker) ? async () => [] : frames;
    // The bot is called out and caught first. No key: the 술래 looks at the bot from a step off the can until the ring round it is full, then walks into the can: the stamp and a body whisked to the pen, as the 술래 and as a hider see them.
    await stand(hider, at(4.2, -2.2), at(-1.5, 0.6), 0.2);
    await stand(seeker, at(0.9, -1.2), at(-4.5, -1.5), 0.4);
    await until(seeker, (id) => window.__game.state.game?.found.includes(id), bot.id, { what: "봇을 바라봐 부름" });
    await seeker.evaluate((turn) => window.__game.game.director.faceAlong(turn), toward(at(0.9, -1.2), at(-2, 1.5)));
    await settle(seeker);
    const far = Promise.all([film(seeker, "catch-by-it"), film(hider, "catch-watched")]);
    await walkInto(seeker, at(0.25, -0.3));
    await far;
    await until(seeker, (id) => window.__game.state.game?.caught.includes(id), bot.id, { what: "봇이 잡힘" });
    await seeker.evaluate(() => window.__game.game.loco.stop());
    // The hider kicks the can out of its circle: the burst at the can and at the pen, and the freed bot's hop.
    await stand(seeker, at(3.2, -2.4), at(0, 1.4), 0.25);
    await stand(hider, at(-1.3, 0), at(2.8, 0), 0);
    const kick = film(seeker, "free");
    await hider.evaluate(([x, z]) => window.__game.walkTo(x, z), at(2.8, 0));
    await phaseIs("recount");
    await sleep(350);
    await snap(hider, "05-kicked");
    await kick;
    bot.stand(...at(-4.5, -1.5));
    await stand(hider, at(4.2, -2.2), [circle.x, circle.z], 0.45);
    await phaseIs("hunting");
    // The 술래 looks at the hider in the open: the ring round them fills on both screens, and the hider's band says the 술래's eyes are on them.
    await stand(seeker, at(1.3, -0.9), at(4.2, -2.2), 0.55);
    await until(seeker, () => window.__game.state.stage.aim >= 0.35, null, { what: "바라보는 손님 둘레의 고리" });
    await snap(seeker, "04-find");
    await snap(hider, "04-aimed");
    await phaseIs("racing");
    await sleep(600);
    await snap(hider, "04-found");
    await snap(seeker, "04-found-it");
    await snap(seeker, "05-step-on-the-can");
    // The 술래 jumps onto the can: a stomp out of the air (`stomp-perfect`, the frames 50 ms apart), and the catch on the caught guest's own screen: the camera goes with the body, and the card says it.
    const own = Promise.all([film(hider, "catch-own"), film(seeker, "stomp-perfect", { count: 12, everyMs: 50 })]);
    await leapInto(seeker, [circle.x, circle.z]);
    await until(seeker, (id) => window.__game.state.game?.caught.includes(id), hider.guestId, { what: "잡힘" });
    await seeker.evaluate(() => window.__game.game.loco.stop());
    await sleep(450);
    for (const page of done.has(seeker) ? [] : pages) {
      await page.screenshot({ path: `${out}${page.tag}-05-${page === seeker ? "got" : "caught"}.jpg`, type: "jpeg", quality: 88 });
      console.log(`SHOT ${page.tag}-05-${page === seeker ? "got" : "caught"}.jpg`);
    }
    await own;
    await until(hider, ([minX, maxX]) => window.__game.state.pose.x >= minX && window.__game.state.pose.x <= maxX && window.__game.state.pose.z > 51, [pen.minX, pen.maxX], { what: "우리에 섬" });
    await stand(seeker, at(2.6, 1.3), [pen.minX + 0.3, pen.minZ + 0.6], -0.45);
    await sleep(900);
    await snap(seeker, "06-pen");
    await hider.evaluate((turn) => window.__game.game.director.faceAlong(turn), Math.PI + 0.5);
    await settle(hider);
    await snap(hider, "06-in-the-pen");
    // The end, as the caught hider sees it from the pen: the 술래, a step off the can, looks the bot out and walks into the can: the last catch, the 술래's jump for joy, and the pen let open.
    await hider.evaluate((turn) => window.__game.game.director.faceAlong(turn), Math.PI + 0.25);
    await settle(hider);
    await stand(seeker, at(0.9, -1.2), at(-4.5, -1.5), 0.4);
    await until(seeker, (id) => window.__game.state.game?.found.includes(id), bot.id, { what: "봇을 바라봐 부름" });
    const end = film(hider, "end", { count: 16 });
    await walkInto(seeker, at(0.25, -0.3));
    await phaseIs("over");
    await seeker.evaluate(() => window.__game.game.loco.stop());
    await sleep(700);
    await snap(seeker, "07-result-it");
    await end;
    await snap(hider, "07-result-hider");
    if (!done.has(seeker)) await fromAbove(desk, "07-result-from-above");
    done.add(seeker);
    await Promise.all(pages.map((page) => until(page, () => window.__game.state.game === null, null, { what: "놀이가 끝남" })));
    await sleep(600);
  }
  assert.equal(done.size, pages.length, "데스크톱과 휴대폰이 한 번씩 술래가 되어야 한다");

  // The game from outside: two bots play a round and the two guests look on, from the alley and from the field.
  const friend = await joinBot(base, room, "유나", 3);
  bot.stand(...at(0.7, -0.6));
  friend.stand(...at(-0.8, -0.5));
  await place(desk, home.x, home.z, home.yaw);
  await stand(phone, at(-2.4, 2.6));
  await sleep(600);
  bot.play("kankeri");
  await phaseIs("gathering");
  await settle(desk);
  await sleep(600);
  await shot(desk, "08-elsewhere-gathering");
  friend.play("kankeri");
  await until(desk, () => window.__game.state.game?.players.length === 2, null, { what: "봇 둘이 낌" });
  await sleep(700);
  bot.play("kankeri");
  await phaseIs("hunting");
  await sleep(600);
  await shot(desk, "08-elsewhere-running");
  await stand(desk, at(3.4, 3.6));
  await stand(phone, at(-2.4, 2.6));
  await sleep(600);
  for (const page of pages) await shot(page, "09-watching");
  for (const page of pages) await cost(page, "09-watching");
  // At the can of a game that runs there is no key: the help box says why.
  for (const page of pages) {
    await stand(page, page === desk ? at(1.2, 1.3) : at(-1.2, 1.3));
    await until(page, () => document.getElementById("help-status").textContent.includes("벌어지는 중"), null, { what: "깡통 앞의 도움말" });
    await sleep(400);
    await shot(page, "10-watching-at-the-can");
  }
  friend.leave();
  bot.leave();
  for (const page of pages) await page.context().close();
  field.child.kill();

  // The host's keys, with the phone as the host: 시작 on the band of a gathering, the 3, 2, 1 it sets off over the middle of both screens and the card of the start, then 다시 모으기 on the band of the game.
  const brief = serve(rules);
  const briefBase = await brief.url;
  const briefRoom = roomCode();
  const pair = [];
  for (const [tag, options, name, body, scarf, quality] of [["kankeri-desktop", DESKTOP, "동규", "a", 0, "high"], ["kankeri-phone", PHONE, "민지", "d", 2, "low"]]) {
    const page = await open(tag, options, `room=${briefRoom}&quality=${quality}&weather=${SKY}`, briefBase);
    await enter(page, name, body, scarf);
    await start(page);
    await stand(page, pair.length ? at(-2.2, 0.9) : CAN_SIDE);
    await until(page, () => window.__game.state.districts.park === "in" && window.__game.state.litter.some((can) => can.id === "kick_can"), null, { what: "공원과 깡통" });
    pair.push(page);
  }
  const host = pair[1];
  const hostKey = host.locator("#playground-host");
  await press(host, "깡통차기");
  await press(pair[0], "끼기");
  await hostKey.waitFor();
  await sleep(600);
  for (const page of pair) await shot(page, "11-gathered");
  await hostKey.tap();
  await Promise.all(pair.map((page) => until(page, () => document.getElementById("count").textContent === "3", null, { what: "시작을 세는 3초" })));
  await sleep(250);
  for (const page of pair) await shot(page, "11-count");
  await Promise.all(pair.map((page) => until(page, () => window.__game.state.game?.phase === "counting", null, { what: "세고 나서 시작" })));
  await sleep(450);
  for (const page of pair) await shot(page, "11-start");
  // 다시 모으기, once the 술래 has counted and no screen is dark: the first press asks once more, the second calls the game back to its gathering.
  await phaseOn(pair, "hunting");
  await sleep(600);
  for (const page of pair) await shot(page, "12-hunting");
  await hostKey.tap();
  await sleep(300);
  for (const page of pair) await shot(page, "12-regather-ask");
  await hostKey.tap();
  await phaseOn(pair, "gathering");
  await sleep(450);
  for (const page of pair) await shot(page, "12-regathered");
  await sleep(2600);
  for (const page of pair) await shot(page, "12-gathering-again");
  for (const page of pair) await page.context().close();
  brief.child.kill();
}

/** 놀이터 놀이: two guests of a stage, a desktop on the high tier and a phone on the low one, in `room` of the server at `base`. */
async function fieldPair(tag, base, room) {
  // Both have played before, but have never been caught in this game: the band's larger line of a first time is in the pictures of a catch.
  const desk = await open(`${tag}-desktop`, DESKTOP, `room=${room}&quality=high&weather=${SKY}`, base);
  await seasoned(desk, [`${tag}:caught`]);
  await enter(desk, "동규", "a", 0);
  await start(desk);
  const phone = await open(`${tag}-phone`, PHONE, `room=${room}&quality=low&weather=${SKY}`, base);
  await seasoned(phone, [`${tag}:caught`]);
  await enter(phone, "민지", "d", 2);
  await start(phone);
  return [desk, phone];
}

/**
 * 놀이터 놀이: a game of `kind` is opened by the desktop at `spots` (where the desktop, the phone and the bot stand to
 * press its key `label`) and begun with the three in it, again and again until the room has picked one of the two
 * pages as 술래: a round the bot would be it in is called off by the bot leaving. `shoot(round)` is called while the
 * first round gathers, with the phone's 끼기 up. Answers { seeker, other, bot }: the page that is 술래, the other
 * page and the bot, both on the other side.
 */
async function fieldRound(pages, base, room, { kind, label, spots, target, first, shoot }) {
  const [desk, phone] = pages;
  for (let round = 0; round < 24; round++) {
    const bot = await joinBot(base, room, "하루", 1);
    bot.stand(...spots[2]);
    await standAt(desk, spots[0], target);
    await standAt(phone, spots[1], target);
    await pressKey(desk, label);
    await phaseOn(pages, "gathering");
    await phone.locator("#prompt").getByRole("button", { name: "끼기" }).waitFor();
    await sleep(600);
    if (round === 0) await shoot();
    await pressKey(phone, "끼기");
    bot.play(kind);
    await until(desk, () => window.__game.state.game?.players.length === 3, null, { what: "세 명이 낌" });
    await desk.locator("#prompt").getByRole("button", { name: "시작" }).waitFor();
    await sleep(600);
    // 놀이 방법: the game's card on both screens, while the gathering waits for its host.
    if (round === 0) for (const page of pages) await guideShot(page, "02-guide");
    await pressKey(desk, "시작");
    await phaseOn(pages, first);
    // 내 역할: each page's own brief while the game counts in (the first round's: whichever part the room dealt them).
    if (round === 0) await Promise.all(pages.map((page) => briefShot(page, "03-brief")));
    const game = (await state(desk)).game;
    const its = game.its ?? [game.it];
    const seeker = pages.find((page) => its.includes(page.guestId)) ?? null;
    if (seeker) return { seeker, other: pages.find((page) => page !== seeker), bot };
    bot.leave();
    await phaseOn(pages, null);
    await sleep(400);
  }
  throw new Error(`${kind}: 두 화면 가운데 하나가 술래가 되지 않았다`);
}

/**
 * だるまさんが転んだ (shared/daruma.js): one round of three on the park's field, a desktop guest, a phone guest and
 * a bot, on a server whose chant and look last until the 술래 presses. The 술래 is one of the two pages
 * (`fieldRound`), so each moment is shot on both screens, one as the 술래 and one as a runner: the post with its
 * key, the gathering with the chalk lit (and from above), the start, the runners sent behind the line, the chant
 * behind shut eyes and from the line, the frames of a runner who moves under the 술래's look and is carried to the
 * box (`catch-by-it`, `catch-watched`), the box with someone in it, 끊었다 at the post, and the frames of the end
 * (`end`) with the result. Then two bots play and the two guests stand by.
 */
async function daruma() {
  // The wait at the line is long enough for the role's brief to be shot and for the room to have the runner behind the line: it believes a player only as fast as they can run.
  const rules = { darumaReadyMs: 14000, darumaChantMinMs: 1500, darumaChantMaxMs: 40000, darumaLookMinMs: 1500, darumaLookMaxMs: 120000, darumaRoundMs: 3600000, gameOverMs: 9000 };
  const field = serve(rules);
  const base = await field.url;
  const room = roomCode();
  const { stand, line, box } = JSON.parse(readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8")).world.park.daruma;
  const by = (dx, dz) => [stand.x + dx, stand.z + dz];
  const post = [stand.x, stand.z];
  const pages = await fieldPair("daruma", base, room);
  const [desk, phone] = pages;
  /** The north half of the field from over its middle: the post, the box and the runners coming up it. */
  const fromAbove = (page, name) => freeShot(page, name, [stand.x + 5.5, 4.6, line.z + 1.5], [stand.x + 0.6, 0, stand.z - 3.2], 46);
  for (const page of pages) {
    await standAt(page, page === desk ? by(1.3, -1.1) : by(-1.3, -1.1), post);
    await parkIn(page);
  }
  await sleep(1200);
  for (const page of pages) {
    await page.locator("#prompt").getByRole("button", { name: "다루마상" }).waitFor();
    await shot(page, "01-post");
  }
  const { seeker, other, bot } = await fieldRound(pages, base, room, {
    kind: "daruma",
    label: "다루마상",
    spots: [by(1.3, -1.1), by(-1.3, -1.1), by(0.1, -1.7)],
    target: post,
    first: "ready",
    async shoot() {
      for (const page of pages) await shot(page, "02-gathering");
      await fromAbove(desk, "02-gathering-from-above");
    },
  });
  await sleep(450);
  await shot(seeker, "03-start-it");
  await shot(other, "03-start-runner");
  // The runners get behind the line while it beats.
  await standAt(other, [stand.x - 1.6, line.z - 1.1], post, 0.3);
  bot.stand(stand.x + 1.6, line.z - 1);
  await shot(other, "03-ready-runner");
  await fromAbove(desk, "03-ready-from-above");
  await phaseOn(pages, "chant");
  await sleep(700);
  await shot(seeker, "04-chant-it");
  await shot(other, "04-chant-runner");
  // They come up the field while the 술래 chants; the bot is the one who will not stop.
  await standAt(other, [stand.x - 1.6, line.z + 4.2], post, 0.35);
  bot.stand(stand.x + 1.6, line.z + 3.4);
  await sleep(500);
  await fromAbove(desk, "04-chant-from-above");
  for (const page of pages) {
    await cost(page, "04-chant");
    await cost(page, "04-chant", { without: true });
  }
  await pressKey(seeker, "돌아보기");
  await phaseOn(pages, "look");
  // The grace to come to a stop is over: the bot takes two more steps.
  await sleep(900);
  await shot(other, "05-look-runner");
  const caught = Promise.all([frames(seeker, "catch-by-it"), frames(other, "catch-watched")]);
  bot.stand(stand.x + 1.6, line.z + 5.2);
  await caught;
  await until(seeker, (id) => window.__game.state.game?.caught.includes(id), bot.id, { what: "움직인 봇이 잡힘" });
  await sleep(500);
  await shot(seeker, "05-caught-it");
  await fromAbove(desk, "05-caught-from-above");
  // The next chant, and the cut. No key: the runner, a step and a half off, walks into the 술래's back (`touch`, the frames 50 ms apart).
  await pressKey(seeker, "다시 외치기");
  await phaseOn(pages, "chant");
  await standAt(other, by(-0.6, -1.25), [box.minX, box.minZ], 0.2);
  await sleep(400);
  await shot(other, "06-touch");
  const end = Promise.all([frames(seeker, "end", { count: 16 }), frames(other, "touch", { count: 12, everyMs: 50 })]);
  await walkInto(other, by(0, -0.3));
  await phaseOn(pages, "over");
  await other.evaluate(() => window.__game.game.loco.stop());
  await sleep(700);
  await shot(other, "07-result-runner");
  await end;
  await shot(seeker, "07-result-it");
  await fromAbove(desk, "07-result-from-above");
  await phaseOn(pages, null);
  bot.leave();

  // The game from outside: two bots play and the two guests stand by on the field while the 술래 chants.
  const [one, two] = [await joinBot(base, room, "하루", 1), await joinBot(base, room, "유나", 3)];
  one.stand(...by(0.6, -1));
  two.stand(...by(-0.6, -1.2));
  await standAt(desk, by(4.2, -5.5), post, 0.3);
  await standAt(phone, by(-3.4, -5), post, 0.3);
  one.play("daruma");
  await phaseOn(pages, "gathering");
  two.play("daruma");
  await until(desk, () => window.__game.state.game?.players.length === 2, null, { what: "봇 둘이 낌" });
  await sleep(700);
  one.play("daruma");
  await phaseOn(pages, "ready");
  for (const runner of [one, two]) runner.stand(stand.x + (runner === one ? 1.2 : -1.2), line.z - 1);
  await phaseOn(pages, "chant");
  await sleep(1600);
  for (const page of pages) await shot(page, "08-watching");
  one.leave();
  two.leave();
  for (const page of pages) await page.context().close();
  field.child.kill();
}

/**
 * ケイドロ (shared/keidoro.js): one round of three on the park's ground, a desktop guest, a phone guest and a bot,
 * on a server with a short count. The police guest is one of the two pages (`fieldRound`), so each moment is shot
 * on both screens, one as police and one as a thief: the jail with its key, the gathering with the chalk lit (and
 * from above), the start, the count behind shut eyes and the jail in the police's colour, the chase, 잡았다 over a
 * thief and the frames of the catch (`catch-by-police`, `catch-watched`), the jail with someone in it and its
 * door lit, 풀어 주기 and the frames of the jail bursting open (`free`), the freed thief's count, the last catch
 * on the caught thief's own screen (`catch-own`), and the frames of the end (`end`) with the result. Then two
 * bots play and the two guests stand by. Last, on a server whose chase lasts fifteen seconds, the band's clock in
 * its last ten seconds and the result of a round the thieves lasted out.
 */
async function keidoro() {
  const rules = { keidoroCountMs: 7000, keidoroSafeMs: 6000, keidoroRoundMs: 3600000, gameOverMs: 9000 };
  const field = serve(rules);
  const base = await field.url;
  const room = roomCode();
  const { jail, gate } = JSON.parse(readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8")).world.park.keidoro;
  const by = (dx, dz) => [gate.x + dx, gate.z + dz];
  const cell = [(jail.minX + jail.maxX) / 2, (jail.minZ + jail.maxZ) / 2];
  /** Where the thieves run to, out on the field's east side, and where the police guest stands to lay a hand on one there. */
  const AWAY = [14, 47];
  const BESIDE = [13.1, 47.5];
  const SPOTS = [by(0.85, 0.75), by(-0.85, 0.75), by(0, 1.15)];
  const pages = await fieldPair("keidoro", base, room);
  const [desk, phone] = pages;
  /** The jail from over the field's east side, with no guest's back in the way. */
  const fromAbove = (page, name) => freeShot(page, name, [cell[0] + 5.2, 3.6, cell[1] - 4.4], [cell[0] + 0.4, 0, cell[1] - 0.2], 42);
  for (const page of pages) {
    await standAt(page, SPOTS[pages.indexOf(page)], cell);
    await parkIn(page);
  }
  await sleep(1200);
  for (const page of pages) {
    await page.locator("#prompt").getByRole("button", { name: "케이도로" }).waitFor();
    await shot(page, "01-jail");
  }
  const { seeker: police, other: thief, bot } = await fieldRound(pages, base, room, {
    kind: "keidoro",
    label: "케이도로",
    spots: SPOTS,
    target: cell,
    first: "counting",
    async shoot() {
      for (const page of pages) await shot(page, "02-gathering");
      await fromAbove(desk, "02-gathering-from-above");
    },
  });
  await sleep(450);
  await shot(police, "03-start-police");
  await shot(thief, "03-start-thief");
  // The thieves scatter while the police guest counts in the jail.
  bot.stand(...AWAY);
  await standAt(thief, [12.4, 50], cell, 0.35);
  await until(police, () => !document.getElementById("dark").hidden && /^[2-6]$/.test(document.getElementById("dark-count").textContent), null, { what: "경찰의 어두운 화면" });
  await shot(police, "03-count-police");
  await shot(thief, "03-count-thief");
  await fromAbove(desk, "03-count-from-above");
  await phaseOn(pages, "chase");
  await sleep(500);
  await shot(police, "04-chase-police");
  await shot(thief, "04-chase-thief");
  for (const page of pages) {
    await cost(page, "04-chase");
    await cost(page, "04-chase", { without: true });
  }
  // The dash, on both screens: the guest from their own camera, the streak behind them and the two metres it carries them (`dash`, the frames 50 ms apart), and the button's rim empty after it.
  for (const page of pages) {
    await standAt(page, page === police ? [8.6, 45.6] : [12.4, 50.4], page === police ? [12.6, 45.6] : [12.4, 46.4], 0.3);
    await until(page, () => document.getElementById("dash").classList.contains("ready"), null, { what: "대시가 준비됨" });
    const dashed = frames(page, "dash", { count: 10, everyMs: 50 });
    await dashOf(page);
    await dashed;
    await shot(page, "04-dashed");
  }
  // The police guest runs the bot down. No key: a step off nothing happens (`05-catch-near`), and the bodies meeting is the catch: the two stop dead, and the thief is carried to the jail (`tag`, the frames 50 ms apart).
  await standAt(police, BESIDE, AWAY, 0.5);
  await standAt(thief, [13.6, 51.2], [11.4, 49.6], 0.1);
  await sleep(600);
  await shot(police, "05-catch-near");
  const caught = Promise.all([frames(police, "catch-by-police"), frames(thief, "catch-watched"), frames(police, "tag", { count: 12, everyMs: 50 })]);
  await walkInto(police, AWAY);
  await caught;
  await until(police, (id) => window.__game.state.game?.jailed.includes(id), bot.id, { what: "봇이 갇힘" });
  await police.evaluate(() => window.__game.game.loco.stop());
  await standAt(thief, [11.9, 54.3], cell, 0.3);
  await sleep(700);
  await shot(thief, "05-jailed");
  await fromAbove(desk, "05-jailed-from-above");
  // The free thief, a step off the jail's line (`06-free-near`), runs into it and lets the bot out.
  await standAt(police, [12.6, 50.2], cell, 0.3);
  await standAt(thief, [jail.maxX + 0.9, cell[1]], cell, 0.5);
  await sleep(600);
  await shot(thief, "06-free-near");
  const freed = frames(police, "free");
  await walkInto(thief, [jail.maxX - 0.2, cell[1]]);
  await until(police, () => window.__game.state.game?.jailed.length === 0, null, { what: "풀려남" });
  await thief.evaluate(() => window.__game.game.loco.stop());
  await sleep(450);
  await shot(thief, "06-freed-thief");
  await freed;
  await shot(police, "06-freed-police");
  bot.stand(...AWAY);
  // Once the freed thief can be caught again the police guest takes both, the page's thief last: the catch on their own screen, and the end.
  await standAt(police, BESIDE, AWAY, 0.5);
  await walkInto(police, AWAY);
  await until(police, (id) => window.__game.state.game?.jailed.includes(id), bot.id, { what: "봇이 다시 갇힘" });
  await standAt(thief, [5.4, 48], [6.6, 48.3], 0.6);
  await standAt(police, [6.6, 48.3], [5.4, 48], 0.5);
  const last = Promise.all([frames(thief, "catch-own"), frames(police, "end", { count: 16 })]);
  await walkInto(police, [5.4, 48]);
  await phaseOn(pages, "over");
  await police.evaluate(() => window.__game.game.loco.stop());
  await sleep(600);
  await thief.screenshot({ path: `${out}${thief.tag}-07-result-thief.jpg`, type: "jpeg", quality: 88 });
  console.log(`SHOT ${thief.tag}-07-result-thief.jpg`);
  await last;
  await shot(police, "07-result-police");
  await fromAbove(desk, "07-result-from-above");
  await phaseOn(pages, null);
  bot.leave();

  // The game from outside: two bots play and the two guests stand by on the field while the police bot counts.
  const [one, two] = [await joinBot(base, room, "하루", 1), await joinBot(base, room, "유나", 3)];
  one.stand(...by(0.5, 0.9));
  two.stand(...by(-0.5, 0.9));
  await standAt(desk, [12.6, 50.2], cell, 0.3);
  await standAt(phone, [5.4, 50.4], cell, -0.3);
  one.play("keidoro");
  await phaseOn(pages, "gathering");
  two.play("keidoro");
  await until(desk, () => window.__game.state.game?.players.length === 2, null, { what: "봇 둘이 낌" });
  await sleep(700);
  one.play("keidoro");
  await phaseOn(pages, "counting");
  await sleep(1500);
  for (const page of pages) await shot(page, "08-watching");
  one.leave();
  two.leave();
  for (const page of pages) await page.context().close();
  field.child.kill();

  // The last seconds of a round, on a server whose chase lasts fifteen: the band's clock in the alarm colour, and the result of a round the thieves lasted out.
  const brief = serve({ ...rules, keidoroCountMs: 3000, keidoroRoundMs: 15000 });
  const briefBase = await brief.url;
  const briefRoom = roomCode();
  const pair = await fieldPair("keidoro", briefBase, briefRoom);
  for (const page of pair) {
    await standAt(page, SPOTS[pair.indexOf(page)], cell);
    await parkIn(page);
  }
  const helper = await joinBot(briefBase, briefRoom, "하루", 1);
  helper.stand(...SPOTS[2]);
  await pressKey(pair[0], "케이도로");
  await pressKey(pair[1], "끼기");
  helper.play("keidoro");
  await until(pair[0], () => window.__game.state.game?.players.length === 3, null, { what: "세 명이 낌" });
  await pair[0].locator("#prompt").getByRole("button", { name: "시작" }).waitFor();
  await sleep(600);
  await pressKey(pair[0], "시작");
  await phaseOn(pair, "chase");
  helper.stand(...AWAY);
  for (const page of pair) if (!(await state(page)).game.its.includes(page.guestId)) await standAt(page, page === pair[0] ? [12.4, 50] : [5.4, 50.4], cell, 0.3);
  await Promise.all(pair.map((page) => until(page, () => document.getElementById("playground").classList.contains("last") && Number(document.getElementById("playground-time").textContent.slice(2)) <= 7, null, { what: "마지막 10초" })));
  for (const page of pair) await shot(page, "09-last-seconds");
  await phaseOn(pair, "over");
  await sleep(1400);
  for (const page of pair) await shot(page, "09-result-time");
  helper.leave();
  for (const page of pair) await page.context().close();
  brief.child.kill();
}

/**
 * 사격: the stall from the street, a round on it, and the round as another
 * guest at the cart sees it. The shooter steps up and opens the place the way
 * E does (`fest:shooting`), aims with the mouse or by dragging a finger, and
 * fires all six corks at prizes high on their bodies, so most of them go
 * over. Shots: the corner from the street, the view over the shoulder, the
 * crosshair on a prize, a cork in the air, a prize going off its shelf, the
 * result, and (desktop) the watcher's view of the shooter and of the result.
 */
async function shooting(device, options, tier) {
  const tag = `shooting-${device}-${tier}`;
  const room = roomCode();
  const f = JSON.parse(readFileSync(new URL("../shared/contract.json", import.meta.url), "utf8")).world.festival.shooting;
  const page = await open(tag, options, `room=${room}&quality=${tier}`);
  await enter(page, "동규", "b", 1);
  await start(page);
  await settle(page);
  const report = async (name) => {
    const stats = await page.evaluate(() => window.__game.stats());
    console.log(`INFO ${tag} ${name}: ${stats.tier} calls ${stats.calls} tris ${stats.triangles}`);
  };
  const bay = [f.shelves[0].minX, 1.2, (f.walk.minZ + f.walk.maxZ) / 2];
  const from = [0.3, 22.2];
  const toward = Math.atan2(bay[0] - from[0], bay[2] - from[1]);
  await place(page, from[0], from[1], toward);
  await sleep(500);
  await aimCamera(page, toward + 0.25);
  await sleep(1500);
  await shot(page, "1-street");
  await report("1-street");

  let watcher = null;
  if (device === "desktop") {
    watcher = await open(`${tag}-watcher`, DESKTOP, `room=${room}&quality=medium`);
    watcher.tag = `${tag}-watcher`;
    await enter(watcher, "하루", "c", 2);
    await start(watcher);
    await settle(watcher);
    const spot = [1.1, 21.0];
    const look = Math.atan2(4.6 - spot[0], 18.0 - spot[1]);
    await place(watcher, spot[0], spot[1], look);
    await sleep(500);
    await aimCamera(watcher, look - 0.15);
  }

  await place(page, f.use.at[0], f.use.at[2], f.use.yaw);
  await sleep(400);
  assert.ok(await page.evaluate(() => window.__game.act("fest:shooting")), "사격 판을 연다");
  await until(page, () => window.__game.state.festival.shooting.phase === "play", null, { what: "사격 시작" });
  await settle(page);
  await sleep(500);
  await shot(page, "2-aim");
  await report("2-aim");
  if (watcher) {
    await until(watcher, (id) => window.__game.state.play.shoot?.standing.includes(id), page.guestId, { what: "계산대 앞의 손님" });
    await sleep(800);
    await shot(watcher, "1-shooter");
  }

  const cdp = device === "phone" ? await page.context().newCDPSession(page) : null;
  const crossAt = () => page.evaluate(() => {
    const box = document.querySelector(".shoot-cross").getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
  const prizeAt = (id) => {
    const prize = f.prizes.find((one) => one.id === id);
    return page.evaluate((point) => window.__game.locate("point", point), [prize.at[0] - prize.size[0] / 2, prize.at[1] + prize.size[1] * 0.85, prize.at[2]]);
  };
  /** Puts the crosshair on a prize: the mouse goes there, or a finger drags it there and lifts, which fires. */
  async function aimAt(id) {
    if (!cdp) {
      const at = await prizeAt(id);
      await page.mouse.move(at.x, at.y, { steps: 8 });
      return;
    }
    const finger = { x: 300, y: 560 };
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [finger] });
    for (let round = 0; round < 8; round += 1) {
      const [at, cross] = [await prizeAt(id), await crossAt()];
      const dx = at.x - cross.x;
      const dy = at.y - cross.y;
      if (Math.hypot(dx, dy) < 3) break;
      for (let step = 1; step <= 4; step += 1) {
        finger.x += dx / 1.25 / 4;
        finger.y += dy / 1.25 / 4;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...finger }] });
      }
      await sleep(300);
    }
  }
  async function fire() {
    if (cdp) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    else {
      await page.mouse.down();
      await page.mouse.up();
    }
  }

  const targets = ["prize_02", "prize_05", "prize_10", "prize_00", "prize_09", "prize_04"];
  for (const [n, id] of targets.entries()) {
    await aimAt(id);
    await sleep(150);
    if (n === 0) await shot(page, "3-crosshair");
    await fire();
    if (n === 0) {
      await sleep(110);
      await shot(page, "4-cork");
      await sleep(450);
      await shot(page, "5-fall");
    }
    if (watcher && n === 2) {
      await sleep(120);
      await shot(watcher, "2-cork");
    }
    await sleep(900);
  }
  await until(page, () => window.__game.state.festival.shooting.result && !window.__game.state.festival.shooting.result.waiting, null, { what: "사격 결과" });
  await sleep(300);
  const round = await page.evaluate(() => window.__game.state.festival.shooting);
  console.log(`INFO ${tag} round: ${round.shots.length} corks, ${round.result.hits} down, ${round.result.score}점, uncounted ${round.result.uncounted}`);
  assert.equal(round.shots.length, 6, "여섯 발을 다 쐈다");
  assert.ok(round.result.hits >= 1, "적어도 하나는 떨어졌다");
  await shot(page, "6-result");
  if (watcher) {
    await sleep(200);
    await shot(watcher, "3-result");
    await watcher.context().close();
  }
  await page.context().close();
}

/**
 * Fixed views of the alley's small props (vending machine, crates, scooter,
 * shutters) and the cart from the side, where a thinned phone model shows its
 * seams first. Run it on the low tier after changing tools/make-low.mjs.
 */
async function props(device, options, tier) {
  const tag = `props-${device}-${tier}`;
  const page = await open(tag, options, `room=${roomCode()}&quality=${tier}`);
  await enter(page, "동규", "c", 3);
  await start(page);
  await settle(page);
  // PROPS_SWITCH=low enters on `tier` and then picks that quality in play, the way the 화질 button does.
  if (process.env.PROPS_SWITCH) {
    await page.evaluate((choice) => window.__game.setQuality(choice), process.env.PROPS_SWITCH);
    await sleep(4000);
    await settle(page);
  }
  // The follow camera keeps looking up the alley after a teleport, so each view drags it round:
  // the orbit turns 0.0052 rad per dragged pixel (LOOK_SPEED in src/camera/director.js).
  const views = [
    ["1-vending", 0.9, 12.6, -230],
    ["2-across", -0.9, 11.6, 300],
    ["3-back", 0.3, 8.5, 600],
    ["4-cart-side", 1.8, 5.6, -150],
  ];
  const box = await page.locator("canvas").first().boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height * 0.4;
  for (const [name, x, z, drag] of views) {
    await place(page, x, z);
    await sleep(600);
    for (let left = drag; Math.abs(left) > 0; ) {
      const step = Math.sign(left) * Math.min(Math.abs(left), box.width * 0.35);
      await page.mouse.move(cx - step / 2, cy);
      await page.mouse.down();
      await page.mouse.move(cx + step / 2, cy, { steps: 12 });
      await page.mouse.up();
      left -= step;
    }
    await sleep(1600);
    await shot(page, name);
  }
  await page.context().close();
}

/**
 * Every dish as the guest sees it: the served bowl once its steam has built
 * up, then one second into the first mouthful. The guest stands up between
 * dishes instead of finishing each bowl.
 */
async function food(device, options, tier) {
  const tag = `food-${device}-${tier}`;
  const page = await open(tag, options, `room=${roomCode()}&quality=${tier}`);
  await enter(page, "동규", "a", 0);
  await start(page);
  const only = (process.env.FOOD_DISHES ?? "").split(",").filter(Boolean);
  const menu = only.length ? only : dishIds;
  for (const dish of menu) {
    await sitAt(page, 2);
    await until(page, () => window.__game.state.camera === "seat", null, { what: "앉은 시점" });
    await choose(page, dish);
    await act(page, "order");
    if (dish === menu[0]) {
      const stage = await until(
        page,
        () => {
          const { me, ownerView } = window.__game.state;
          if (me.visit.phase === "served") return "served";
          return ownerView.stage === "cook" && ownerView.arrived ? "cook" : null;
        },
        null,
        { what: "조리" },
      );
      if (stage === "cook") {
        await sleep(1200);
        await shot(page, "cooking");
      }
    }
    await until(page, () => window.__game.state.me.visit.phase === "served" && window.__game.state.camera === "bowl", null, {
      what: "서빙",
    });
    await settle(page);
    await sleep(2600);
    await shot(page, `${dish}-served`);
    await biteAndHold(page, page, 1.0);
    await shot(page, `${dish}-bite`);
    await finishBite(page);
    await act(page, "stand");
    await until(page, () => window.__game.state.me.stool === null && window.__game.state.camera === "follow", null, {
      what: "일어서기",
    });
    await sleep(500);
  }
  await page.context().close();
}

/**
 * One sky held with ?weather=: the alley from the spawn (three frames a third
 * of a second apart, to see what moves), the walk to the cart, the cart from
 * outside the noren, the seated view and the eating close-up.
 */
async function weather(device, options, tier, kind) {
  const tag = `weather-${device}-${tier}-${kind}`;
  const page = await open(tag, options, `room=${roomCode()}&quality=${tier}&weather=${kind}`);
  await enter(page, "동규", "a", 0);
  await start(page);
  await settle(page);
  await sleep(2500);
  for (const frame of ["a", "b", "c"]) {
    await shot(page, `1-spawn-${frame}`);
    await sleep(330);
  }
  await act(page, "walk");
  await sleep(4200);
  await shot(page, "2-walking");
  await until(page, () => !window.__game.state.walking && window.__game.state.pose.z < 3, null, { what: "도착" });
  await place(page, 0.2, 4.4);
  await sleep(2200);
  await shot(page, "3-cart");
  await sitAt(page, 2);
  await until(page, () => window.__game.state.camera === "seat", null, { what: "앉은 시점" });
  await settle(page);
  await choose(page, "shoyu");
  await sleep(1200);
  await shot(page, "4-seat");
  await act(page, "order");
  await until(page, () => window.__game.state.me.visit.phase === "served" && window.__game.state.camera === "bowl", null, {
    what: "서빙",
  });
  await settle(page);
  await sleep(2600);
  await shot(page, "5-served");
  await biteAndHold(page, page, 1.0);
  await shot(page, "6-bite");
  await finishBite(page);
  const sky = await page.evaluate(() => window.__game.game.sky);
  const stats = await page.evaluate(() => window.__game.stats());
  console.log(
    `INFO ${tag}: "${sky.line}" drops ${sky.falling.drops} + flakes ${sky.falling.flakes} of ${sky.falling.budget}, ${stats.tier} ${stats.fps}fps calls ${stats.calls}`,
  );
  assert.ok(sky.falling.drops + sky.falling.flakes <= sky.falling.budget, `${tag}: 입자 예산 초과`);
  await page.context().close();
}

/** Draw calls, triangles and frame time per tier at fixed viewpoints. */
async function perf() {
  const rows = [];
  for (const [device, options] of [
    ["desktop 1440x900", DESKTOP],
    ["phone 390x844", PHONE],
  ]) {
    for (const tier of ["low", "medium", "high"]) {
      const tag = `perf-${device.split(" ")[0]}-${tier}`;
      const page = await open(tag, options, `room=${roomCode()}&quality=${tier}`);
      await enter(page, "동규", "a", 0);
      await start(page);
      await settle(page);
      const sample = async (where) => {
        await sleep(1500);
        const result = await page.evaluate(
          () =>
            new Promise((resolve) => {
              const times = [];
              let last = performance.now();
              let frames = 0;
              function step() {
                const now = performance.now();
                times.push(now - last);
                last = now;
                if (++frames < 150) requestAnimationFrame(step);
                else {
                  times.sort((x, y) => x - y);
                  const stats = window.__game.stats();
                  resolve({
                    median: times[times.length >> 1],
                    p95: times[Math.floor(times.length * 0.95)],
                    calls: stats.calls,
                    triangles: stats.triangles,
                    buffer: stats.buffer.join("x"),
                    tier: stats.tier,
                    lights: stats.lights.length,
                  });
                }
              }
              requestAnimationFrame(step);
            }),
        );
        const cpu = await page.evaluate(() => {
          const times = [];
          const gl = window.__game.engine.renderer.getContext();
          const pixel = new Uint8Array(4);
          for (let i = 0; i < 24; i++) {
            const t0 = performance.now();
            window.__game.game.frame(0, performance.now() / 1000);
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
            times.push(performance.now() - t0);
          }
          times.splice(0, 6);
          times.sort((x, y) => x - y);
          return times[times.length >> 1];
        });
        rows.push({ device, where, ...result, frame: cpu });
      };
      await sample("alley spawn");
      await sitAt(page, 2);
      await until(page, () => window.__game.state.camera === "seat", null, { what: "앉은 시점" });
      await settle(page);
      await sample("seated at the counter");
      if (tier === "low" || tier === "high") {
        await hold(page, true);
        await page.screenshot({ path: `${out}${tag}-seated.jpg`, type: "jpeg", quality: 88 });
        await hold(page, false);
      }
      await page.context().close();
    }
  }
  console.log("\n| device | tier | view | buffer | draw calls | triangles | frame ms (sync) | rAF median ms | rAF p95 ms |");
  console.log("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const row of rows)
    console.log(
      `| ${row.device} | ${row.tier} | ${row.where} | ${row.buffer} | ${row.calls} | ${row.triangles} | ${row.frame.toFixed(1)} | ${row.median.toFixed(1)} | ${row.p95.toFixed(1)} |`,
    );
  writeFileSync(`${out}perf.json`, JSON.stringify(rows, null, 2));
}

/** A game server with these room rules; `url` resolves once it listens. */
function serve(rules) {
  const child = spawn(process.execPath, ["server.js"], {
    cwd: fileURLToPath(new URL("../", import.meta.url)),
    env: { ...process.env, HOST: "127.0.0.1", PORT: "0", ROOM_RULES: JSON.stringify(rules), ROOM_REGULARS: "0" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const listening = Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(([code]) => {
      throw new Error("먼저 npm run build를 실행해 주세요. 서버 종료 " + code);
    }),
  ]).then(([line]) => {
    const address = String(line).match(/http:\/\/localhost:\d+/)?.[0]?.replace("localhost", "127.0.0.1");
    assert.ok(address, "서버 주소를 읽지 못했다");
    return address;
  });
  return { child, url: listening };
}

const server = serve({ cookMs: Number(process.env.SHOTS_COOK_MS ?? 6000) });

try {
  url = await server.url;
  browser = await chromium.launch({ args: glArgs });
  if (runs.includes("solo-desktop")) await solo("desktop", DESKTOP, "quality=high");
  if (runs.includes("solo-phone")) await solo("phone", PHONE, "quality=low");
  if (runs.includes("trio")) await trio();
  if (runs.includes("alley")) await alley();
  if (runs.includes("line")) await line();
  if (runs.includes("play")) await play();
  if (runs.includes("jump")) await jump();
  if (runs.includes("ladle")) await ladle();
  for (const sky of ["rain", "snow"])
    if (runs.includes("around") || runs.includes(`around-${sky}`)) await around(sky);
  for (const run of runs) {
    const [, device, tier] = run.match(/^tour-(desktop|phone)-(low|medium|high)$/) ?? [];
    if (device) await tour(device, device === "phone" ? PHONE : DESKTOP, tier);
    const [, propDevice, propTier] = run.match(/^props-(desktop|phone)-(low|medium|high)$/) ?? [];
    if (propDevice) await props(propDevice, propDevice === "phone" ? PHONE : DESKTOP, propTier);
  }
  for (const run of runs.includes("festival") ? ["festival-desktop-high", "festival-phone-low"] : runs) {
    const [, device, tier] = run.match(/^festival-(desktop|phone)-(low|medium|high)$/) ?? [];
    if (device) await festival(device, device === "phone" ? PHONE : DESKTOP, tier);
  }
  for (const run of runs.includes("park") ? ["park-desktop-high-rain", "park-desktop-high-snow", "park-phone-low-rain", "park-phone-low-snow"] : runs) {
    const [, device, tier, sky] = run.match(/^park-(desktop|phone)-(low|medium|high)-(rain|snow)$/) ?? [];
    if (device) await park(device, device === "phone" ? PHONE : DESKTOP, tier, sky);
  }
  if (runs.includes("kankeri")) await kankeri();
  if (runs.includes("daruma")) await daruma();
  if (runs.includes("keidoro")) await keidoro();
  for (const run of runs.includes("shooting") ? ["shooting-desktop-high", "shooting-phone-low"] : runs) {
    const [, device, tier] = run.match(/^shooting-(desktop|phone)-(low|medium|high)$/) ?? [];
    if (device) await shooting(device, device === "phone" ? PHONE : DESKTOP, tier);
  }
  const foods = runs.includes("food")
    ? ["food-desktop-high", "food-desktop-low", "food-phone-high", "food-phone-low"]
    : runs;
  await Promise.all(
    foods.map((run) => {
      const [, device, tier] = run.match(/^food-(desktop|phone)-(low|medium|high)$/) ?? [];
      return device ? food(device, device === "phone" ? PHONE : DESKTOP, tier) : null;
    }),
  );
  const skies = (process.env.WEATHER_KINDS ?? "").split(",").filter((kind) => WEATHER_KINDS.includes(kind));
  for (const run of runs.includes("weather") ? ["weather-desktop-high", "weather-phone-low"] : runs) {
    const [, device, tier] = run.match(/^weather-(desktop|phone)-(low|medium|high)$/) ?? [];
    if (!device) continue;
    for (const kind of skies.length ? skies : WEATHER_KINDS)
      await weather(device, device === "phone" ? PHONE : DESKTOP, tier, kind);
  }
  if (runs.includes("perf")) await perf();
  if (errors.length) {
    console.log("PAGE ERRORS\n" + errors.join("\n"));
    process.exitCode = 1;
  } else console.log("PASS 페이지 오류 0건");
} finally {
  await browser?.close();
  server.child.kill();
}
