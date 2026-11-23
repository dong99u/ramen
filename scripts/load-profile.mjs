#!/usr/bin/env node
// How long a phone in the field waits before it can play: loads the production
// build in Chromium dressed as an iPhone, on a throttled network and CPU, and
// writes what it saw to test-results/load-profile-<label>.json.
//
//   npm run build && node scripts/load-profile.mjs [label]
//
//   RUNS=3              how many cold loads (the report gives the median)
//   DOWN_MBIT=9         download speed, RTT_MS=150 round trip, CPU=4 slowdown
//   RAMEN_URL=https://… profile a server that is already running
//   RAMEN_GL=swiftshader software rendering (default off macOS)
//
// Marks, in ms from navigation start and MB received by then:
//   form   the nickname form is on screen
//   enter  "골목으로 들어가기" can be pressed (pressed at once)
//   walk   the guest is in the alley with the action bar up
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "@playwright/test";

const label = process.argv[2] ?? "run";
const runs = Number(process.env.RUNS ?? 3);
const net = {
  down: Number(process.env.DOWN_MBIT ?? 9),
  up: Number(process.env.UP_MBIT ?? 3),
  rtt: Number(process.env.RTT_MS ?? 150),
  cpu: Number(process.env.CPU ?? 4),
};
const out = fileURLToPath(new URL("../test-results/", import.meta.url));
mkdirSync(out, { recursive: true });

const software =
  process.env.RAMEN_GL === "swiftshader" ||
  (process.env.RAMEN_GL !== "gpu" && process.platform !== "darwin");
const glArgs = software
  ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
  : ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"];

async function startServer() {
  const child = spawn(process.execPath, ["server.js"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, HOST: "127.0.0.1", PORT: "0" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const [line] = await Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(([code]) => {
      throw new Error("먼저 npm run build를 실행해 주세요. 서버 종료 " + code);
    }),
  ]);
  const url = String(line).match(/http:\/\/localhost:\d+/)?.[0]?.replace("localhost", "127.0.0.1");
  return { child, url };
}

/** In the page: notes the moment each mark first holds, polled every 50 ms so a busy main thread still gets seen. */
function watchMarks() {
  const seen = {};
  const visible = (el) => el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const check = () => {
    const form = document.getElementById("start");
    const enter = document.getElementById("enter");
    if (!seen.form && visible(form) && Number(getComputedStyle(form).opacity) > 0.5) seen.form = performance.now();
    if (!seen.enter && seen.form && enter && !enter.disabled && visible(enter)) {
      seen.enter = performance.now();
      // When each file of the first screen was in, and when each loading step began.
      window.__measures = Object.fromEntries(
        performance.getEntriesByType("measure").map((entry) => [entry.name, [Math.round(entry.startTime), Math.round(entry.duration)]]),
      );
      window.__files = Object.fromEntries(
        performance
          .getEntriesByType("resource")
          .filter((entry) => entry.name.includes("/models/"))
          .map((entry) => [new URL(entry.name).pathname, Math.round(entry.responseEnd)]),
      );
    }
    const stage = document.getElementById("enter-label")?.textContent.replace(/\s*\d+%$/, "");
    if (stage && !(stage in (window.__stages ??= {}))) window.__stages[stage] = Math.round(performance.now());
    if (!seen.walk && window.__game?.state?.me && visible(document.getElementById("help"))) seen.walk = performance.now();
    for (const [mark, at] of Object.entries(seen)) if (!window.__marked?.[mark]) (window.__marked ??= {})[mark] = (window.__mark(mark, at), true);
  };
  setInterval(check, 50);
}

async function profileOnce(browser, url, n) {
  const context = await browser.newContext({ ...devices["iPhone 13"], serviceWorkers: "block" });
  // An iPhone reports no deviceMemory and few cores, which starts it on the low tier.
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 4 });
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: net.rtt,
    downloadThroughput: (net.down * 1e6) / 8,
    uploadThroughput: (net.up * 1e6) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: net.cpu });

  const requests = new Map();
  cdp.on("Network.requestWillBeSent", ({ requestId, request }) => {
    if (!requests.has(requestId)) requests.set(requestId, { url: request.url, bytes: 0, done: false });
  });
  cdp.on("Network.dataReceived", ({ requestId, encodedDataLength }) => {
    const entry = requests.get(requestId);
    if (entry) entry.bytes += encodedDataLength;
  });
  cdp.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
    const entry = requests.get(requestId);
    if (entry) Object.assign(entry, { bytes: Math.max(entry.bytes, encodedDataLength), done: true });
  });
  const received = () => [...requests.values()].reduce((sum, entry) => sum + entry.bytes, 0);
  const byFile = () =>
    Object.fromEntries(
      [...requests.values()]
        .filter((entry) => entry.bytes > 20000)
        .map((entry) => [new URL(entry.url).pathname, Math.round(entry.bytes / 1000)]),
    );

  const marks = {};
  const pressed = new Promise((resolve) => (marks.onEnter = resolve));
  await page.exposeFunction("__mark", (mark, at) => {
    marks[mark] = { ms: Math.round(at), mb: Math.round(received() / 1e4) / 100 };
    if (mark === "form") marks.form.files = byFile();
    if (mark === "enter") {
      marks.enter.files = byFile();
      marks.onEnter();
    }
  });
  await page.addInitScript(watchMarks);
  page.on("pageerror", (error) => console.error("  page error:", error.message));

  const room = "profile-" + Math.random().toString(36).slice(2, 8);
  const began = Date.now();
  const step = (what) => process.env.VERBOSE && console.error(`  ${what} at ${Date.now() - began} ms`);
  await page.goto(url + "/?room=" + room, { waitUntil: "commit" });
  const timeout = 180000;
  let timer;
  await Promise.race([
    pressed,
    new Promise((_, reject) => (timer = setTimeout(() => reject(new Error("골목으로 들어가기를 누를 수 없었다")), timeout))),
  ]).finally(() => clearTimeout(timer));
  step("enter");
  await page.locator("#enter").click();
  step("clicked");
  await page.waitForFunction(() => window.__marked?.walk, null, { timeout: 60000, polling: 100 });
  step("walking");
  const tier = await page.evaluate(() => window.__game.quality);
  const steps = await page.evaluate(() => ({ files: window.__files, stages: window.__stages, measures: window.__measures }));
  // What the next minute brings in, once the guest is walking.
  await page.waitForTimeout(Number(process.env.LINGER_MS ?? 10000));
  const run = {
    n,
    tier: tier.tier,
    form: marks.form,
    enter: marks.enter,
    walk: marks.walk,
    modelsInMs: steps.files,
    stagesMs: steps.stages,
    stepsMs: steps.measures,
    afterWalkMb: Math.round(received() / 1e4) / 100,
    afterWalkFiles: byFile(),
  };
  delete marks.onEnter;
  step("measured");
  await context.close();
  step("closed");
  return run;
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
};

const server = process.env.RAMEN_URL ? null : await startServer();
const url = process.env.RAMEN_URL?.replace(/\/+$/, "") ?? server.url;
const browser = await chromium.launch({ args: glArgs });
const results = [];
try {
  for (let n = 1; n <= runs; n++) {
    const run = await profileOnce(browser, url, n);
    results.push(run);
    console.log(
      `#${n} ${run.tier}: form ${run.form.ms} ms (${run.form.mb} MB), enter ${run.enter.ms} ms (${run.enter.mb} MB), walk ${run.walk.ms} ms, ${run.afterWalkMb} MB 10 s later`,
    );
  }
} finally {
  await browser.close();
  server?.child.kill();
}

const summary = Object.fromEntries(
  ["form", "enter", "walk"].map((mark) => [
    mark,
    { ms: median(results.map((run) => run[mark].ms)), mb: median(results.map((run) => run[mark].mb)) },
  ]),
);
summary.afterWalkMb = median(results.map((run) => run.afterWalkMb));
const report = { label, at: new Date().toISOString(), network: net, gl: software ? "swiftshader" : "gpu", median: summary, runs: results };
const path = out + `load-profile-${label}.json`;
writeFileSync(path, JSON.stringify(report, null, 2) + "\n");
console.log("median", JSON.stringify(summary));
console.log("saved", path);
