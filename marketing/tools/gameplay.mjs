// Films real gameplay clips for the reels at 1080x1920: the owner's ladle seen from the next stool
// and from under it, a topping being stolen with the victim's 사장님한테 이르기 prompt, and the
// thief rapped. Buttons are hidden except in the steal clip, where the prompt is the point.
//   npm run build   (in <root>)
//   node marketing/tools/gameplay.mjs --root=<a checkout of main> [--width=540] [--out=game]
// Writes marketing/clips/<out>/<name>.mp4. Runs <root>/server.js locally with the ladle sped up.
// --width is the CSS viewport width (height follows at 9:16); 360 films the phone layout, whose
// buttons and text take 1.5 times more of the frame than at 540.
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith("--")).map((a) => a.slice(2).split("=")));
if (!args.root) throw new Error("--root=<checkout of main> is required");
const out = new URL(`../clips/${args.out ?? "game"}/`, import.meta.url).pathname;
const width = Number(args.width ?? 540);
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const hour = 3600000;
const rules = { cookMs: 2500, slowMs: 6000, slowHurriedMs: 6000, lingerMs: hour, rapAgainMs: hour, idleAskMs: hour, doneAskMs: hour };
const server = spawn(process.execPath, ["server.js"], {
  cwd: args.root,
  env: { ...process.env, HOST: "127.0.0.1", PORT: "0", ROOM_RULES: JSON.stringify(rules) },
  stdio: ["ignore", "pipe", "inherit"],
});
const [line] = await once(server.stdout, "data");
const base = String(line).match(/http:\/\/localhost:\d+/)[0].replace("localhost", "127.0.0.1");

async function until(page, fn, arg, what, timeout = 90000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.evaluate(fn, arg).catch(() => false)) return;
    await sleep(100);
  }
  throw new Error(`${page.tag}: timed out on ${what}`);
}
const act = (page, id, payload) => page.evaluate(([i, p]) => window.__game.act(i, p), [id, payload]);
const state = (page) => page.evaluate(() => window.__game.state);
const clean = (page, on) => page.evaluate((flag) => document.documentElement.classList.toggle("clean", flag), on);
const settle = async (page) => {
  await sleep(250);
  await until(page, () => !window.__game.state.blending, null, "camera blend");
  await sleep(350);
};
/** Waits for the `marks`th ladle mark on guest `id` in a rap staged after `since` (server time). */
const rapped = (page, id, marks, since) =>
  until(page, ([guest, n, t]) => window.__game.game.playing.staged.findLast((e) => e.play === "rap" && e.id === guest && e.t >= t)?.marks.length >= n, [id, marks, since], `rap on ${id}`);
const now = (page) => page.evaluate(() => window.__game.game.serverNow());

async function open(browser, tag, name, body, scarf) {
  const ctx = await browser.newContext({ viewport: { width, height: Math.round((width * 16) / 9) }, deviceScaleFactor: 1080 / width });
  const page = await ctx.newPage();
  page.tag = tag;
  await page.goto(`${base}/?room=${room}&weather=rain&quality=high`);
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

/** Collects device-pixel screencast frames until the returned stop() is called. */
async function film(page) {
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    frames.push({ data, t: metadata.timestamp });
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1080, maxHeight: 1920 });
  return async (name) => {
    await cdp.send("Page.stopScreencast").catch(() => {});
    encode(frames, `${out}${name}.mp4`);
    console.log(`CLIP ${name}.mp4 ${(frames.at(-1).t - frames[0].t).toFixed(1)}s`);
  };
}

function encode(frames, file) {
  const dir = mkdtempSync(join(tmpdir(), "game-"));
  const list = [];
  frames.forEach((f, i) => {
    const name = join(dir, `${String(i).padStart(5, "0")}.jpg`);
    writeFileSync(name, Buffer.from(f.data, "base64"));
    list.push(`file '${name}'`, `duration ${Math.max((frames[i + 1]?.t ?? f.t + 1 / 30) - f.t, 0.001).toFixed(4)}`);
  });
  list.push(`file '${join(dir, `${String(frames.length - 1).padStart(5, "0")}.jpg`)}'`);
  writeFileSync(join(dir, "list.txt"), list.join("\n"));
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(dir, "list.txt"),
    "-vf", "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,fps=30",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", file], { stdio: "inherit" });
  rmSync(dir, { recursive: true, force: true });
  if (r.status !== 0) throw new Error("ffmpeg failed");
}

const room = "game-" + Math.random().toString(36).slice(2, 8);
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  const a = await open(browser, "a", "동규", "c", 0);
  const b = await open(browser, "b", "하루", "a", 3);
  await sitAt(a, 2);
  await sitAt(b, 3);
  await act(a, "choose", { dish: "miso" });
  await act(a, "order");
  await act(b, "choose", { dish: "shoyu" });
  await act(b, "order");
  for (const p of [a, b]) await until(p, () => window.__game.state.me.visit.phase === "served", null, "served");
  await glanceTo(a, "right");
  await settle(b);

  // Nobody eats: the owner comes for both. A watches B; B sees it from under the ladle.
  await clean(a, true);
  await clean(b, true);
  const servedAt = await now(a);
  const stopA = await film(a);
  const stopB = await film(b);
  await rapped(a, b.guestId, 2, servedAt);
  await rapped(a, a.guestId, 2, servedAt);
  await sleep(1800);
  await stopA("ladle-neighbour");
  await stopB("ladle-own-view");
  await sleep(2500);

  // A steals from B; B's screen, buttons shown, gets the 사장님한테 이르기 prompt.
  await clean(a, false);
  await clean(b, false);
  await glanceTo(a, "right");
  const stopSteal = await film(b);
  await sleep(1000);
  await a.evaluate((id) => window.__game.game.pick(id), b.guestId);
  await until(a, () => !document.getElementById("ring").hidden, null, "ring");
  await a.locator("#ring-actions").getByRole("button", { name: "토핑 뺏기", exact: true }).click();
  await until(b, () => !document.getElementById("ask").hidden, null, "tell prompt");
  await sleep(1800);
  await stopSteal("steal-tell-prompt");

  // B tells and looks over at A, who is rapped.
  await clean(b, true);
  await glanceTo(b, "left");
  const toldAt = await now(b);
  const stopThief = await film(b);
  await sleep(500);
  await b.evaluate(() => document.getElementById("ask-yes").click());
  await rapped(b, a.guestId, 2, toldAt);
  await sleep(1800);
  await stopThief("thief-rapped");
} finally {
  await browser.close();
  server.kill();
}
