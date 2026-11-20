// End-to-end visit against the built app: two desktop browsers and one
// phone-sized browser share a room, walk in, sit, order, eat and leave. The
// guest who leaves comes back as a new guest, finds the bowl still on the
// counter, and sits where it stands. Then bots take the other stools, so the
// same three browsers see a full cart: the line, the owner asking a sitter for
// the stool, a call that runs out and passes on, a call that is answered from
// out in the alley and survives a dropped link, a sit the line refuses, and
// the cart sheet moving each of them to a new cart.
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
import { joinBots } from "../scripts/bots.mjs";
import { NEW_CART, OWNER_LINE, WARM_SEAT } from "../src/present/tables.js";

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
const RULES = { cookMs: 4500, callMs: 12000, holdMs: 9000, idleAskMs: 5000, idleStandMs: 10000 };

const deployed = process.env.RAMEN_URL?.replace(/\/+$/, "");
const server = deployed
  ? null
  : spawn(process.execPath, ["server.js"], {
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: "0",
        ROOM_RULES: JSON.stringify(RULES),
      },
      stdio: ["ignore", "pipe", "inherit"],
    });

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

async function openGuest(label, options, { stallAudio = false, meterAudio = false, cutLink = false } = {}) {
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
    /^1번째 포장마차 · 손님 3명 · 오늘 밤 포장마차 \d+곳 · 포장마차 고르기$/,
    "알림 칸은 화면 낭독기에 포장마차 번호와 손님 수, 골목의 포장마차 수, 누르면 하는 일을 말한다",
  );
  assert.deepEqual(
    await c.locator("#guests").evaluate((pill) => [pill.tagName, pill.disabled, pill.getAttribute("aria-expanded")]),
    ["BUTTON", false, "false"],
    "알림 칸은 포장마차를 고르는 버튼이다",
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
  await a.getByRole("button", { name: "인사" }).click();
  await a.locator("#chips").getByRole("button", { name: "맛있게 드세요!" }).click();
  assert.ok(await a.locator("#chips").isHidden(), "인사를 건넨 뒤에는 다시 접혀야 한다");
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
  assert.ok((await state(b)).bubbles >= 1, "인사는 3D 말풍선으로도 보인다");
  await c.getByRole("button", { name: "인사" }).tap();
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

  await c.getByRole("button", { name: "인사" }).tap();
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
  await c.getByRole("button", { name: "인사" }).tap();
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
  await c.touchscreen.tap(ownBowl.x, ownBowl.y);
  await until(c, () => window.__game.state.me.visit.remaining === 4, null, { what: "C 그릇을 눌러 한입" });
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
    // A place in the line does not depend on where its guest stands: A goes back out into the alley.
    await game(a, ([x, z]) => window.__game.teleport(x, z, Math.PI), [0.6, alleyZ]);
    await act(c, "줄에서 나가기").waitFor();
    for (const page of [a, d]) await pillSays(page, "1번째 포장마차 · 8명 · 대기 2");
    await pillSays(c, "1번째 · 대기 2");
    assert.match(
      await c.locator("#guests").getAttribute("aria-label"),
      /^1번째 포장마차 · 손님 8명 · 대기 2명 · 오늘 밤 포장마차 \d+곳 · 포장마차 고르기$/,
      "알림 칸은 화면 낭독기에 대기 수와, 누르면 포장마차를 고른다는 것을 말한다",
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
        return { same: window.callButton === button, seconds: parseInt(button.querySelector(".count").textContent, 10) };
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
    await a.locator("#guests").click();
    await a.locator("#carts").waitFor();
    await a.keyboard.press("KeyX");
    await a.getByRole("button", { name: NEW_CART }).click();
    await a.getByText("줄에서 나와 새 포장마차로 갈까요? 지금 순서는 없어져요.").waitFor();
    await a.getByRole("button", { name: "그대로 있기" }).click();
    assert.ok(await a.locator("#carts").isHidden());
    await a.locator("#guests").click();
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
    assert.ok(later.same && later.seconds < before.seconds, "남은 시간은 같은 버튼 안에서 줄어든다");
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
    // it, the place at the head of the line is not, and nobody else gets the stool.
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
    await c.locator("#guests").tap();
    await c.locator("#carts").waitFor();
    assert.equal(await c.locator("#guests").getAttribute("aria-expanded"), "true");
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
    await d.locator("#guests").click();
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
    await a.locator("#guests").click();
    await a.getByRole("button", { name: "2번째 포장마차 · 손님 2명" }).click();
    await a.getByText("자리에서 일어나 2번째 포장마차로 갈까요?").waitFor();
    await shot(a, "18-cart-sheet-asks-desktop");
    await a.getByRole("button", { name: "그대로 있기" }).click();
    assert.ok(await a.locator("#carts").isHidden());
    assert.deepEqual([(await state(a)).me.stool, (await state(a)).alley.cart], [stoolB, 1], "그대로 있으면 자리도 그대로다");
    await a.locator("#guests").click();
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
} finally {
  for (const bot of bots) bot.leave();
  await browser?.close();
  server?.kill();
}
