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
  await page.goto(`${base}/?room=${code}&weather=${weather}&team=1`);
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
