// End-to-end visit against the built app: two desktop browsers and one
// phone-sized browser share a room, walk in, sit, order, eat and leave. The
// guest who leaves comes back as a new guest, finds the bowl still on the
// counter, and sits where it stands.
// Run `npm run build` first. Screenshots land in test-results/.
//
//   RAMEN_GL=swiftshader     software rendering (default off macOS)
//   RAMEN_URL=https://host   test a server that is already running, in its own room
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dishById, fullBowl } from "../shared/dishes.js";
import { OWNER_LINE, WARM_SEAT } from "../src/present/tables.js";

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

const deployed = process.env.RAMEN_URL?.replace(/\/+$/, "");
const server = deployed
  ? null
  : spawn(process.execPath, ["server.js"], {
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: "0",
        ROOM_RULES: JSON.stringify({ cookMs: 4500 }),
      },
      stdio: ["ignore", "pipe", "inherit"],
    });

let browser;
let url;
const guests = [];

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

async function openGuest(label, options, { stallAudio = false, meterAudio = false } = {}) {
  const context = await browser.newContext(options);
  if (stallAudio) await context.route("**/audio/**", () => {});
  const page = await context.newPage();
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
  await page.goto(url + "/" + query);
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
    Object.values(contract.models).sort(),
    "계약에 적힌 GLB 여덟 개를 모두, 낮은 화질에서는 가벼운 판으로 내려받아야 한다",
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

async function everyoneSees(what, fn, arg) {
  for (const page of guests.filter((item) => !item.isClosed()))
    await until(page, fn, arg, { what: `${what} (${page.label})` });
}

try {
  if (deployed) url = deployed;
  else {
    const [line] = await Promise.race([
      once(server.stdout, "data"),
      once(server, "exit").then(([code]) => {
        throw new Error("먼저 npm run build를 실행해 주세요. 서버 종료 " + code);
      }),
    ]);
    url = String(line)
      .match(/http:\/\/localhost:\d+/)?.[0]
      ?.replace("localhost", "127.0.0.1");
  }
  assert.ok(url, "서버 주소를 읽지 못했다");

  browser = await chromium.launch({ args: glArgs });
  const desktop = { viewport: { width: 1440, height: 900 } };
  const phone = {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  };

  // 1. Loading, the start card, sound.
  const a = await openGuest("데스크톱 A", desktop, { meterAudio: true });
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

  // 2. Walking in: keyboard, auto-walk, tap, touch stick.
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

  // 5. Greetings.
  assert.ok(await a.locator("#chips").isHidden(), "인사말은 인사 버튼을 누르기 전에는 접혀 있어야 한다");
  await a.getByRole("button", { name: "인사" }).click();
  await a.locator("#chips").getByRole("button", { name: "맛있게 드세요!" }).click();
  assert.ok(await a.locator("#chips").isHidden(), "인사를 건넨 뒤에는 다시 접혀야 한다");
  for (const page of [b, c]) {
    await until(
      page,
      (id) => window.__game.events.some((e) => e.kind === "said" && e.id === id && e.text === "맛있게 드세요!"),
      a.guestId,
      { what: "인사 도착" },
    );
    await page.locator("#toast.show").filter({ hasText: "동규: 맛있게 드세요!" }).waitFor();
  }
  assert.ok((await state(b)).bubbles >= 1, "인사는 3D 말풍선으로도 보인다");
  await c.getByRole("button", { name: "인사" }).tap();
  await c.locator("#chips").getByRole("button", { name: "안녕하세요!" }).tap();
  await a.locator("#toast.show").filter({ hasText: "민지: 안녕하세요!" }).waitFor();
  pass("인사가 다른 손님에게 도착");

  // 6. Eating. B's sound files never arrive.
  const remainingOf = (page, id) =>
    page.evaluate((guestId) => window.__game.state.guests.find((g) => g.id === guestId).visit.remaining, id);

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
  await c.touchscreen.tap(ownBowl.x, ownBowl.y);
  await until(c, () => window.__game.state.me.visit.remaining === 4, null, { what: "C 그릇을 눌러 한입" });
  await sleep(900);
  await shot(c, "09-bite-phone");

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
  assert.equal(firstNews.id, b.guestId, "전언은 방금 다 먹은 손님에게 건넨다");
  const firstLine = OWNER_LINE.news(firstNews);
  assert.ok(firstLine, `전언 "${firstNews.topic}"에 문장이 있어야 한다`);
  if (!deployed) assert.equal(firstLine, "오늘 밤 골목에서 3그릇 나갔어요.");
  for (const page of [a, b, c]) {
    await until(page, (text) => window.__game.state.ownerView.said?.text === text, firstLine, {
      what: "전언 말풍선",
    });
    assert.ok((await state(page)).bubbles >= 1, "전언은 사장님의 말풍선으로 보인다");
    assert.equal((await newsSeen(page)).length, 1, `${page.label}: 전언은 한 번만 온다`);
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
  await until(d, (stool) => window.__game.state.bowls[stool]?.left, stoolB, {
    what: "새 손님이 남겨진 그릇을 본다",
  });
  assert.deepEqual(
    (await d.evaluate(() => window.__game.game.snapshot.left)).map((bowl) => [bowl.stool, bowl.dish, bowl.remaining, bowl.away]),
    [[stoolB, "kimchi", 0, false]],
  );
  assert.equal(await d.evaluate(() => window.__game.game.bowls.stack.count), 0, "아직 씻은 그릇이 없다");
  const leftAt = contract.world.stoolX[stoolB];
  await teleport(d, leftAt, 2.7);
  await settle(d);
  await sleep(600);
  await shot(d, "13-left-bowl-desktop");
  await teleport(d, leftAt, 1.9);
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
      [stoolB, "kimchi", 0, false, "sit", 1],
    );
    await until(page, () => window.__game.state.ownerView.said?.kind === "clearing", null, {
      what: "치워 드릴게요",
    });
  }
  assert.equal((await state(a)).ownerView.said.text, "치워 드릴게요.");
  await d.locator("#toast.show").filter({ hasText: WARM_SEAT }).waitFor();
  await until(d, () => window.__game.state.ownerView.clip === "wipe", null, { what: "사장님의 행주질" });
  await shot(d, "14-clearing-left-bowl-desktop");
  for (const page of [a, c, d])
    await until(
      page,
      () => {
        const game = window.__game.game;
        const stack = game.bowls.stack;
        return (
          game.snapshot.stack === 1 &&
          game.snapshot.left.length === 0 &&
          stack.count === 1 &&
          stack.drawn === 1 &&
          stack.leaving.length === 0
        );
      },
      null,
      { what: `그릇 탑에 한 그릇 (${page.label})` },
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

  // 9. Phone layout and health.
  assert.ok(
    await c.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    "휴대폰 화면이 가로로 넘치면 안 된다",
  );
  const topBar = await c.evaluate(() => {
    const boxes = [...document.querySelectorAll("#tools > *")].map((el) => el.getBoundingClientRect());
    return {
      rows: new Set(boxes.map((box) => Math.round(box.top))).size,
      left: Math.min(...boxes.map((box) => box.left)),
      right: Math.max(...boxes.map((box) => box.right)),
      brand: document.querySelector(".brand").getBoundingClientRect().right,
      width: innerWidth,
    };
  });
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
} finally {
  await browser?.close();
  server?.kill();
}
