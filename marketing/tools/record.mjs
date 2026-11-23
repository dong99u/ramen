// Records a vertical 9:16 promo clip from the live game at full device resolution.
//   node marketing/tools/record.mjs <scene> [--base=https://bambiramen.com] [--weather=rain] [--resolve=<ip>]
// Writes marketing/clips/raw/<scene>-<stamp>.mp4, starting when the guest is in the alley
// (loading is not filmed). Visits carry ?team=1 so the analytics funnel skips them.
// Playwright's recordVideo films at CSS-pixel size, so this collects CDP screencast frames
// (device pixels) and times them by their own timestamps.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as joinPath } from "node:path";
import { chromium } from "@playwright/test";

const argv = process.argv.slice(2);
const args = Object.fromEntries(argv.filter((a) => a.startsWith("--")).map((a) => a.slice(2).split("=")));
const scene = argv.find((a) => !a.startsWith("--")) ?? "alley";
const base = args.base ?? "https://bambiramen.com";
const weather = args.weather ?? "rain";
const out = new URL("../clips/raw/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const room = () => "promo-" + Math.random().toString(36).slice(2, 10);

async function until(page, fn, arg, what, timeout = 60000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.evaluate(fn, arg).catch(() => false)) return;
    await sleep(150);
  }
  throw new Error(`timed out: ${what}`);
}

async function join(browser, code, name) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  await page.goto(`${base}/?room=${code}&weather=${weather}&team=1${args.query ? `&${args.query}` : ""}`);
  await until(page, () => ["start", "error"].includes(window.__game?.boot.stage), null, "loading", 180000);
  await page.locator("#name").fill(name);
  await page.getByRole("button", { name: "골목으로 들어가기" }).click();
  await until(page, () => window.__game.state?.me && window.__game.state.status === "online", null, "online");
  return page;
}

/** Starts collecting device-pixel frames from a page; stop() returns them. */
async function film(page) {
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    frames.push({ data, t: metadata.timestamp });
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1080, maxHeight: 1920 });
  return async () => {
    await cdp.send("Page.stopScreencast").catch(() => {});
    return frames;
  };
}

function encode(frames, file) {
  const dir = mkdtempSync(joinPath(tmpdir(), "promo-"));
  const lines = [];
  frames.forEach((f, i) => {
    const name = joinPath(dir, `${String(i).padStart(5, "0")}.jpg`);
    writeFileSync(name, Buffer.from(f.data, "base64"));
    const next = frames[i + 1]?.t ?? f.t + 1 / 30;
    lines.push(`file '${name}'`, `duration ${Math.max(next - f.t, 0.001).toFixed(4)}`);
  });
  lines.push(`file '${joinPath(dir, `${String(frames.length - 1).padStart(5, "0")}.jpg`)}'`);
  writeFileSync(joinPath(dir, "list.txt"), lines.join("\n"));
  const r = spawnSync("ffmpeg", [
    "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", joinPath(dir, "list.txt"),
    "-vf", "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,fps=30",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", file,
  ], { stdio: "inherit" });
  rmSync(dir, { recursive: true, force: true });
  if (r.status !== 0) throw new Error("ffmpeg failed");
}

const scenes = {
  // Walk in from the alley mouth, get greeted, sit down.
  async alley(browser) {
    const page = await join(browser, room(), "밤비");
    await sleep(800);
    const stop = await film(page);
    await sleep(1200);
    await page.evaluate(() => window.__game.act("walk"));
    await until(page, () => !window.__game.state.walking && window.__game.state.pose.z < 3, null, "arrive");
    await sleep(400);
    await page.evaluate(() => window.__game.act("sit"));
    await until(page, () => window.__game.state.camera === "seat", null, "seated");
    await sleep(3000);
    return stop();
  },

  // 불꽃놀이: waits for the next show (12:40 or 18:10 Seoul; --query=fireworks=now starts one on this
  // screen only), looks up at the sky from a stool (--spot=seat) or the alley (--spot=alley) and
  // fires one heart when the server allows it.
  async fireworks(browser) {
    const page = await join(browser, room(), "밤비");
    if ((args.spot ?? "seat") === "seat") {
      await page.evaluate(() => window.__game.teleport(-0.35, 1.85, Math.PI));
      await sleep(800);
      await page.evaluate(() => window.__game.act("sit", { stool: 2 }));
      await until(page, () => window.__game.state.camera === "seat", null, "seated");
    }
    await until(page, () => window.__game.state.fireworks.phase === "on" && window.__game.state.fireworks.burning > 0, null, "show", 30 * 60000);
    await page.locator(".fw-sky").click();
    await until(page, () => window.__game.state.camera === "sky", null, "sky");
    await sleep(1500);
    const stop = await film(page);
    await sleep(Number(args.before ?? 5000));
    if (await page.locator(".fw-launch:not([disabled])").count()) {
      await page.locator(".fw-launch").click();
      await page.locator('.fw-preset[data-preset="heart"]').click({ timeout: 5000 }).catch(() => {});
    }
    await sleep(Number(args.after ?? 9000));
    return stop();
  },

  // 타코야키 나눠 주기: A buys a tray at the stall, then feeds B one ball, filmed by a third guest C
  // standing off to the side with the HUD hidden (speech bubbles stay). B's own view, with the 받기
  // prompt, is written next to it as takoyaki-b. --cx/--cz/--turn move C.
  async takoyaki(browser) {
    const code = room();
    const a = await join(browser, code, "하루");
    const b = await join(browser, code, "밤비");
    const c = await join(browser, code, "구경꾼");
    const { customer } = (await import("../../shared/contract.json", { with: { type: "json" } })).default.world.festival.takoyaki;
    const [ax, , az] = customer.at;
    const place = async (page, x, z, yaw) => {
      await page.evaluate(([px, pz, y]) => window.__game.teleport(px, pz, y), [x, z, yaw]);
      await until(page, ([px, pz]) => Math.hypot(window.__game.state.me.x - px, window.__game.state.me.z - pz) < 0.4, [x, z], "teleport");
      await page.evaluate((y) => window.__game.game.director.faceAlong(y), yaw);
    };
    const toward = (fx, fz, tx, tz) => Math.atan2(tx - fx, tz - fz);
    const bx = ax + 0.75, bz = az + 0.25;
    const cx = ax + Number(args.cx ?? 1.7), cz = az + Number(args.cz ?? 1.3);
    await place(a, ax, az, Math.PI);
    await place(b, bx, bz, toward(bx, bz, ax, az));
    await place(c, cx, cz, toward(cx, cz, ax + 0.35, az - 0.3) + Number(args.turn ?? 0));
    await c.addStyleTag({ content: "#top,#bar,#stick,#side,#shoot,#ring,#ask,#talk,#stamps,.toast,#toast{display:none!important}" });
    // The follow camera drifts while C stands still; hold it on A and B for the whole take.
    await c.evaluate((y) => { window.__hold = setInterval(() => window.__game.game.director.faceAlong(y), 250); }, toward(cx, cz, ax + 0.35, az - 0.3) + Number(args.turn ?? 0));
    await sleep(2500);
    const stopC = await film(c);
    const stopB = await film(b);
    await sleep(1200);
    await a.locator("#bar-actions").getByRole("button", { name: "타코야키 사기" }).click();
    const aid = await a.evaluate(() => window.__game.state.me.id);
    await until(a, (id) => window.__game.state.play.takoyaki.trays[id]?.balls === 6 && window.__game.state.play.takoyaki.trays[id].where === "hand", aid, "tray", 30000);
    await sleep(800);
    // A turns to B and holds a ball out; B takes it.
    const bid = await b.evaluate(() => window.__game.state.me.id);
    await a.evaluate((y) => window.__game.game.director.faceAlong(y), toward(ax, az, bx, bz));
    await sleep(900);
    await until(a, (id) => window.__game.locate("body", id)?.onScreen, bid, "b on screen");
    const at = await a.evaluate((id) => window.__game.locate("body", id), bid);
    await a.mouse.click(at.x, at.y);
    await a.locator("#ring-actions").getByRole("button", { name: "나눠 주기", exact: true }).click();
    await until(b, () => !document.getElementById("ask").hidden, null, "ask");
    await sleep(900);
    await b.locator("#ask").getByRole("button", { name: "받기" }).click();
    await sleep(Number(args.after ?? 5000));
    const framesB = await stopB();
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    encode(framesB, `${out}takoyaki-b-${stamp}.mp4`);
    console.log(`CLIP ${out}takoyaki-b-${stamp}.mp4 frames=${framesB.length}`);
    return stopC();
  },
};

// --resolve=<ip> pins the base host to an address, for a machine whose DNS cache still lacks it.
const pin = args.resolve ? [`--host-resolver-rules=MAP ${new URL(base).hostname} ${args.resolve}`] : [];
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", ...pin] });
try {
  const frames = await scenes[scene](browser);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const file = `${out}${scene}-${stamp}.mp4`;
  encode(frames, file);
  const span = frames.at(-1).t - frames[0].t;
  console.log(`CLIP ${file} frames=${frames.length} seconds=${span.toFixed(1)} fps=${(frames.length / span).toFixed(1)}`);
} finally {
  await browser.close();
}
