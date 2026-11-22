// Takes clean 1080x1920 reference stills (no buttons, no nameplates) for image-to-video tools.
//   npm run build   (in <root>)
//   node marketing/tools/refs.mjs --root=<a checkout of main>
// Runs <root>/server.js on a free port with the owner's ladle sped up, puts two browsers at the
// counter, and saves marketing/refs/<name>.jpg: the alley in rain and snow, walking in, the bowl,
// the ladle landing on a neighbour and on yourself, a topping being stolen, and the thief rapped.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith("--")).map((a) => a.slice(2).split("=")));
const root = args.root;
if (!root) throw new Error("--root=<checkout of main> is required");
const out = new URL("../refs/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const hour = 3600000;
const rules = { cookMs: 2500, slowMs: 6000, slowHurriedMs: 6000, lingerMs: hour, rapAgainMs: hour, idleAskMs: hour, doneAskMs: hour };
const server = spawn(process.execPath, ["server.js"], {
  cwd: root,
  env: { ...process.env, HOST: "127.0.0.1", PORT: "0", ROOM_RULES: JSON.stringify(rules) },
  stdio: ["ignore", "pipe", "inherit"],
});
const [line] = await once(server.stdout, "data");
const base = String(line).match(/http:\/\/localhost:\d+/)[0].replace("localhost", "127.0.0.1");

async function until(page, fn, arg, what, timeout = 90000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.evaluate(fn, arg).catch(() => false)) return;
    await sleep(120);
  }
  throw new Error(`${page.tag}: timed out on ${what}`);
}
const act = (page, id, payload) => page.evaluate(([i, p]) => window.__game.act(i, p), [id, payload]);
const state = (page) => page.evaluate(() => window.__game.state);
const settle = async (page) => {
  await sleep(250);
  await until(page, () => !window.__game.state.blending, null, "camera blend");
  await sleep(350);
};

/** Hides every DOM layer over the canvas, saves the frame, and brings the layers back. */
async function still(page, name) {
  await page.evaluate(() => document.documentElement.classList.add("clean"));
  await page.screenshot({ path: `${out}${name}.jpg`, type: "jpeg", quality: 92 });
  await page.evaluate(() => document.documentElement.classList.remove("clean"));
  console.log(`REF ${name}.jpg`);
}

/** The frame the `marks`th mark of the next `play` about guest `id` lands; the page stays paused. */
const holdAtMark = (page, play, id, marks) =>
  page.evaluate(
    ([name, guest, count]) =>
      new Promise((resolve, reject) => {
        const started = Date.now();
        const since = window.__game.game.serverNow();
        const timer = setInterval(() => {
          const item = window.__game.game.playing.staged.findLast((e) => e.play === name && e.id === guest && e.t >= since);
          if (item && item.marks.length >= count) window.__game.paused = true;
          else if (Date.now() - started < 60000) return;
          clearInterval(timer);
          if (window.__game.paused) resolve();
          else reject(new Error(`no ${name} mark ${count}`));
        }, 4);
      }),
    [play, id, marks],
  );
const letGo = (pages) => Promise.all(pages.map((p) => p.evaluate(() => (window.__game.paused = false))));

async function open(browser, tag, query, name, body, scarf) {
  const ctx = await browser.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.tag = tag;
  await page.goto(`${base}/?${query}&quality=high`);
  await until(page, () => window.__game?.boot.stage === "start", null, "loading", 120000);
  await page.addStyleTag({ content: "html.clean body *{visibility:hidden!important} html.clean canvas{visibility:visible!important}" });
  await page.locator("#name").fill(name);
  await page.locator(`#bodies input[value="${body}"]`).check({ force: true });
  await page.locator("#scarves input").nth(scarf).check({ force: true });
  await sleep(600);
  await page.getByRole("button", { name: "골목으로 들어가기" }).click();
  await until(page, () => window.__game.state?.me && window.__game.state.status === "online", null, "online");
  page.guestId = (await state(page)).me.id;
  return page;
}

async function sitAt(page, stool) {
  const x = [-1.75, -1.05, -0.35, 0.35, 1.05, 1.75][stool];
  await page.evaluate(([px, pz, py]) => window.__game.teleport(px, pz, py), [x, 1.85, Math.PI]);
  await sleep(400);
  await act(page, "sit", { stool });
  await until(page, (s) => window.__game.state.me.stool === s, stool, "sit");
  await until(page, () => window.__game.state.camera === "seat", null, "seat view");
  await settle(page);
}

async function glanceTo(page, side) {
  for (let i = 0; i < 4 && (await state(page)).glance !== side; i++) {
    await act(page, "glance");
    await sleep(250);
  }
  await settle(page);
}

const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  const room = "refs-" + Math.random().toString(36).slice(2, 8);

  const snow = await open(browser, "snow", `room=${room}-s&weather=snow`, "밤비", "b", 1);
  await settle(snow);
  await sleep(2500);
  await still(snow, "alley-snow");
  await snow.context().close();

  const a = await open(browser, "a", `room=${room}&weather=rain`, "동규", "c", 0);
  await settle(a);
  await sleep(1500);
  await still(a, "alley-rain");
  await act(a, "walk");
  await sleep(3000);
  await still(a, "walking-in");
  await until(a, () => !window.__game.state.walking, null, "arrive");

  const b = await open(browser, "b", `room=${room}&weather=rain`, "하루", "a", 3);
  const pages = [a, b];
  await sitAt(a, 2);
  await sitAt(b, 3);
  await glanceTo(a, "right");
  await sleep(800);
  await still(a, "neighbours-at-counter");
  await act(a, "glance");

  await act(a, "choose", { dish: "miso" });
  await act(a, "order");
  await act(b, "choose", { dish: "shoyu" });
  await act(b, "order");
  for (const p of pages) await until(p, () => window.__game.state.me.visit.phase === "served", null, "served");
  await settle(a);
  await sleep(500);
  await still(a, "bowl");

  // Neither eats, so the owner comes with the ladle: B's head from A's stool, and B's own view.
  await glanceTo(a, "right");
  await Promise.all(pages.map((p) => holdAtMark(p, "rap", b.guestId, 1)));
  await still(a, "ladle-on-neighbour");
  await still(b, "ladle-own-view");
  await letGo(pages);
  await until(a, (id) => window.__game.game.playing.staged.findLast((e) => e.play === "rap" && e.id === id)?.marks.length >= 3, a.guestId, "both rapped");
  await sleep(3000);

  // A steals from B; B tells; the owner raps A.
  await glanceTo(a, "right");
  await a.evaluate((id) => window.__game.game.pick(id), b.guestId);
  await until(a, () => !document.getElementById("ring").hidden, null, "ring");
  await a.locator("#ring-actions").getByRole("button", { name: "토핑 뺏기", exact: true }).click();
  await until(b, (id) => window.__game.game.playing.staged.some((e) => e.play === "steal" && e.id === id), a.guestId, "steal");
  await sleep(430);
  await still(b, "topping-stolen");
  await still(a, "stealing-own-view");
  await until(b, () => !document.getElementById("ask").hidden, null, "tell prompt");
  await glanceTo(b, "left");
  const struck = Promise.all(pages.map((p) => holdAtMark(p, "rap", a.guestId, 1)));
  await b.locator("#ask-yes").click();
  await struck;
  await still(b, "thief-rapped");
  await letGo(pages);
} finally {
  await browser.close();
  server.kill();
}
