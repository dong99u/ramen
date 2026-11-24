import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { WebSocket } from "ws";
import { closeCodes } from "../shared/protocol.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const fastRules = { cookMs: 90, serveMs: 30, biteMs: 25 };
const appScript = "console.log('ramen');\n".repeat(40);

function site(t) {
  const directory = mkdtempSync(join(tmpdir(), "ramen-site-"));
  mkdirSync(join(directory, "assets"));
  writeFileSync(
    join(directory, "index.html"),
    "<!doctype html><title>밤비 라멘</title><div id=app></div>",
  );
  const script = join(directory, "assets", "app-3f9a1c.js");
  writeFileSync(script, appScript);
  writeFileSync(script + ".br", brotliCompressSync(appScript));
  writeFileSync(script + ".gz", gzipSync(appScript));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function run(t, script, args, env, cwd = root) {
  const child = spawn(process.execPath, [script, ...args], {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const output = { out: [], err: [] };
  createInterface({ input: child.stdout }).on("line", (line) => output.out.push(line));
  createInterface({ input: child.stderr }).on("line", (line) => output.err.push(line));
  const exited = once(child, "exit").then(([code]) => code);
  t.after(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill("SIGTERM");
    await Promise.race([exited, sleep(5000)]);
    child.kill("SIGKILL");
  });
  const line = async (pattern, ms = 8000) => {
    const deadline = Date.now() + ms;
    for (;;) {
      const found = output.out.find((entry) => pattern.test(entry));
      if (found) return found;
      if (Date.now() > deadline || child.exitCode !== null)
        throw Error(
          `출력에서 ${pattern}을 찾지 못함:\n${output.out.join("\n")}\n${output.err.join("\n")}`,
        );
      await sleep(20);
    }
  };
  return { child, output, exited, line };
}

const portOpen = (port) =>
  new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });

function join_(url, token) {
  const ws = new WebSocket(url);
  const messages = [];
  ws.on("message", (raw) => messages.push(JSON.parse(raw)));
  ws.on("error", () => {});
  ws.on("open", () => ws.send(JSON.stringify({ type: "hello", token, name: "점검" })));
  const until = async (type) => {
    for (let n = 0; n < 200; n += 1) {
      const found = messages.find((message) => message.type === type);
      if (found) return found;
      await sleep(10);
    }
    throw Error(type + " 메시지가 오지 않음");
  };
  return { ws, until };
}

test("server.js: 시작 줄, 정적 파일, /healthz, 방 소켓, 깔끔한 종료", async (t) => {
  const server = run(t, "server.js", [], {
    PORT: "0",
    HOST: "127.0.0.1",
    STATIC_DIR: site(t),
    ROOM_RULES: JSON.stringify({ ...fastRules, hack: 1, capacity: "many" }),
  });
  const banner = await server.line(/localhost/);
  assert.match(banner, /^밤비 라멘 {2}http:\/\/localhost:\d+$/);
  const origin = banner.match(/http:\/\/localhost:\d+/)[0].replace("localhost", "127.0.0.1");

  const home = await fetch(origin + "/");
  assert.equal(home.status, 200);
  assert.match(home.headers.get("content-type"), /text\/html/);
  assert.equal(home.headers.get("cache-control"), "no-cache");
  assert.match(await home.text(), /밤비 라멘/);
  assert.equal((await fetch(origin + "/?room=bambi-1a2b")).status, 200, "초대 링크");

  const asset = await fetch(origin + "/assets/app-3f9a1c.js");
  assert.equal(asset.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(asset.headers.get("x-content-type-options"), "nosniff");
  for (const [accepted, encoding] of [["br, gzip", "br"], ["gzip", "gzip"], ["identity", null]]) {
    const packed = await fetch(origin + "/assets/app-3f9a1c.js", {
      headers: { "Accept-Encoding": accepted },
    });
    assert.equal(packed.headers.get("content-encoding"), encoding, accepted);
    assert.equal(packed.headers.get("vary"), "Accept-Encoding");
    assert.equal(await packed.text(), appScript, "빌드가 만든 압축본을 그대로 내보낸다");
  }
  assert.equal((await fetch(origin + "/no-such-page")).status, 404);

  const health = async () => (await fetch(origin + "/healthz?probe=1")).json();
  const idle = await health();
  assert.deepEqual(
    { ok: idle.ok, rooms: idle.rooms, guests: idle.guests, sockets: idle.sockets },
    { ok: true, rooms: 0, guests: 0, sockets: 0 },
  );
  assert.equal(typeof idle.uptime, "number");

  const guest = join_(origin.replace("http", "ws") + "/room?room=health", "server-test-token-01");
  const welcome = await guest.until("welcome");
  assert.equal(welcome.room, "health");
  assert.deepEqual(
    { cookMs: welcome.rules.cookMs, serveMs: welcome.rules.serveMs, biteMs: welcome.rules.biteMs },
    fastRules,
    "ROOM_RULES로 빠른 규칙을 줄 수 있다",
  );
  assert.equal(welcome.state.stools.length, 6, "모르는 규칙은 무시된다");
  const busy = await health();
  assert.deepEqual([busy.rooms, busy.guests, busy.sockets], [1, 1, 1]);
  assert.ok(!JSON.stringify(busy).includes("health"), "방 코드는 밖에 알리지 않는다");

  const closed = once(guest.ws, "close");
  server.child.kill("SIGTERM");
  assert.equal((await closed)[0], closeCodes.goingAway);
  assert.equal(await server.exited, 0);
});

test("server.js: ROOM_RULES로 캔이 식는 시간과 고양이가 머무는 시간을 줄이고, 고양이를 자리 번호로 붙잡아 둘 수 있다", async (t) => {
  const server = run(t, "server.js", [], {
    PORT: "0",
    HOST: "127.0.0.1",
    STATIC_DIR: site(t),
    ROOM_RULES: JSON.stringify({ ...fastRules, canMs: 5000, catMs: 20000, cat: 2 }),
  });
  const port = (await server.line(/localhost/)).match(/:(\d+)$/)[1];
  const guest = join_(`ws://127.0.0.1:${port}/room?room=lane`, "server-test-token-04");
  const { rules, plays } = await guest.until("welcome");
  assert.deepEqual(
    { canMs: rules.canMs, catMs: rules.catMs, cat: rules.cat },
    { canMs: 5000, catMs: 20000, cat: 2 },
    "화면은 환영 인사의 규칙으로 같은 고양이를 계산한다",
  );
  assert.ok(["can", "drink", "cheers", "bench", "pet", "photo"].every((kind) => plays.includes(kind)));
  guest.ws.close();
});

test("server.js: 빌드가 없거나 포트가 쓰이는 중이면 이유를 말하고 끝난다", async (t) => {
  const unbuilt = run(t, "server.js", [], {
    PORT: "0",
    STATIC_DIR: join(tmpdir(), "ramen-no-such-dist"),
  });
  assert.notEqual(await unbuilt.exited, 0);
  assert.ok(unbuilt.output.err.some((line) => line.includes("npm run build")));

  const directory = site(t);
  const first = run(t, "server.js", [], { PORT: "0", HOST: "127.0.0.1", STATIC_DIR: directory });
  const port = (await first.line(/localhost/)).match(/:(\d+)$/)[1];
  const second = run(t, "server.js", [], { PORT: port, HOST: "127.0.0.1", STATIC_DIR: directory });
  assert.equal(await second.exited, 1);
  assert.deepEqual(second.output.err, [`포트 ${port}은 이미 사용 중입니다. PORT를 바꿔 주세요.`]);
});

test("server.js: DATA_DIR을 주면 끌 때 골목 기록을 남겨 다시 뜬 서버가 이어받고, 쓸 수 없는 폴더면 이유를 말하고 뜨지 않는다", async (t) => {
  const data = mkdtempSync(join(tmpdir(), "ramen-data-"));
  t.after(() => {
    chmodSync(data, 0o700);
    rmSync(data, { recursive: true, force: true });
  });
  const env = {
    PORT: "0",
    HOST: "127.0.0.1",
    STATIC_DIR: site(t),
    ROOM_RULES: JSON.stringify(fastRules),
    DATA_DIR: join(data, "alley"),
  };
  const start = async (token) => {
    const server = run(t, "server.js", [], env);
    const port = (await server.line(/localhost/)).match(/:(\d+)$/)[1];
    const guest = join_(`ws://127.0.0.1:${port}/room?room=records`, token);
    return { server, guest, welcome: await guest.until("welcome") };
  };

  const first = await start("server-test-token-02");
  assert.equal(first.welcome.alley.bowls, 0);
  let bowls = 0;
  first.guest.ws.on("message", (raw) => {
    const message = JSON.parse(raw);
    if (message.type === "alley") bowls = message.alley.bowls;
  });
  for (const message of [
    { type: "move", x: 0, z: 2, yaw: 3, moving: false },
    { type: "act", action: "sit", stool: 2 },
    { type: "act", action: "order" },
  ])
    first.guest.ws.send(JSON.stringify(message));
  for (let n = 0; n < 500 && bowls < 1; n += 1) await sleep(10);
  assert.equal(bowls, 1, "라멘이 나가면 골목 소식이 온다");
  first.server.child.kill("SIGTERM");
  assert.equal(await first.server.exited, 0);
  const saved = readFileSync(join(data, "alley", "alley.json"), "utf8");
  assert.deepEqual(JSON.parse(saved).dishes, { shoyu: 1 });
  assert.ok(!saved.includes("records"), "방 코드는 파일에 적지 않는다");

  const second = await start("server-test-token-03");
  assert.equal(second.welcome.alley.bowls, 1, "다시 뜬 서버가 오늘 밤 그릇 수를 이어받는다");
  second.server.child.kill("SIGTERM");
  await second.server.exited;

  if (process.getuid?.() === 0) return;
  chmodSync(data, 0o500);
  const locked = run(t, "server.js", [], { ...env, DATA_DIR: join(data, "elsewhere") });
  assert.notEqual(await locked.exited, 0);
  assert.ok(locked.output.err.some((line) => line.includes("DATA_DIR에 쓸 수 없습니다")));
});

function fakeCloudflared(t) {
  const directory = mkdtempSync(join(tmpdir(), "ramen-tunnel-"));
  const binary = join(directory, "cloudflared");
  const record = join(directory, "record.json");
  writeFileSync(
    binary,
    `#!${process.execPath}
const { writeFileSync } = require("node:fs");
const record = ${JSON.stringify(record)};
writeFileSync(record, JSON.stringify({ args: process.argv.slice(2), stopped: false }));
console.error("2026-11-19T10:00:00Z INF Requesting new quick Tunnel on trycloudflare.com...");
console.error("2026-11-19T10:00:01Z INF |  https://rainy-night-ramen-cart.trycloudflare.com  |");
process.on("SIGTERM", () => {
  writeFileSync(record, JSON.stringify({ args: process.argv.slice(2), stopped: true }));
  process.exit(0);
});
setInterval(() => {}, 1000);
`,
  );
  chmodSync(binary, 0o755);
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return { binary, read: () => JSON.parse(readFileSync(record, "utf8")) };
}

test("online.mjs: 서버와 터널을 띄우고, 알려 주는 주소는 모두 같은 방으로 간다", async (t) => {
  const tunnel = fakeCloudflared(t);
  const online = run(t, "scripts/online.mjs", ["--room=Rainy-Night", "--port=0", "--wait=0"], {
    STATIC_DIR: site(t),
    CLOUDFLARED: tunnel.binary,
    HOST: "127.0.0.1",
  });
  const invite = await online.line(/초대 링크/);
  assert.match(
    invite,
    /초대 링크\s+https:\/\/rainy-night-ramen-cart\.trycloudflare\.com\/\?room=rainy-night$/,
  );
  const mine = await online.line(/내 컴퓨터/);
  assert.match(mine, /내 컴퓨터\s+http:\/\/localhost:\d+\/\?room=rainy-night$/);
  await online.line(/끝내려면/);
  const links = online.output.out.filter((entry) => /https?:\/\//.test(entry));
  assert.ok(links.length >= 2);
  for (const link of links)
    assert.match(link, /\/\?room=rainy-night$/, "어느 주소로 들어와도 같은 방이다: " + link);
  const port = Number(mine.match(/localhost:(\d+)/)[1]);
  assert.deepEqual(tunnel.read().args, [
    "tunnel",
    "--no-autoupdate",
    "--url",
    "http://127.0.0.1:" + port,
  ]);
  const health = await (await fetch(`http://127.0.0.1:${port}/healthz`)).json();
  assert.equal(health.ok, true);

  online.child.kill("SIGTERM");
  assert.equal(await online.exited, 0);
  assert.equal(tunnel.read().stopped, true, "터널도 함께 닫힌다");
  assert.equal(await portOpen(port), false, "서버도 함께 닫힌다");
});

test("online.mjs: 터널 없이도 뜨고, 잘못된 옵션과 없는 cloudflared는 이유를 말한다", async (t) => {
  const directory = site(t);
  const missing = join(tmpdir(), "ramen-no-cloudflared");
  const env = { STATIC_DIR: directory, CLOUDFLARED: missing, HOST: "127.0.0.1" };

  const local = run(t, "scripts/online.mjs", ["--no-tunnel", "--port=0"], env);
  const link = await local.line(/내 컴퓨터/);
  assert.match(link, /http:\/\/localhost:\d+\/\?room=bambi-[0-9a-f]{4}$/);
  await local.line(/끝내려면/);
  const links = local.output.out.filter((entry) => /https?:\/\//.test(entry));
  const room = link.match(/room=(.+)$/)[1];
  for (const entry of links)
    assert.ok(entry.endsWith("/?room=" + room), "어느 주소로 들어와도 같은 방이다: " + entry);
  assert.equal(new Set(links).size, links.length, "같은 줄을 두 번 보여 주지 않는다");
  const port = Number(link.match(/localhost:(\d+)/)[1]);
  assert.equal(await portOpen(port), true);
  local.child.kill("SIGINT");
  assert.equal(await local.exited, 0);
  assert.equal(await portOpen(port), false);

  const badRoom = run(t, "scripts/online.mjs", ["--room=Bad Code!", "--no-tunnel"], env);
  assert.equal(await badRoom.exited, 1);
  assert.ok(badRoom.output.err.some((line) => line.includes("방 코드")));

  const noBinary = run(t, "scripts/online.mjs", ["--port=0"], env);
  assert.equal(await noBinary.exited, 1);
  assert.ok(noBinary.output.err.some((line) => line.includes("cloudflared를 찾지 못했습니다")));
});

function projectCopy(t, buildScript) {
  const directory = mkdtempSync(join(tmpdir(), "ramen-project-"));
  for (const entry of ["server.js", "room.js", "alley.js", "regulars.js", "seoul-weather.js", "shared", "scripts"])
    cpSync(join(root, entry), join(directory, entry), { recursive: true });
  symlinkSync(join(root, "node_modules"), join(directory, "node_modules"));
  writeFileSync(join(directory, "build.mjs"), buildScript);
  writeFileSync(
    join(directory, "package.json"),
    JSON.stringify({ type: "module", scripts: { build: "node build.mjs" } }),
  );
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test("online.mjs: dist가 없으면 먼저 빌드하고, 빌드가 실패하면 서버를 띄우지 않는다", async (t) => {
  const built = projectCopy(
    t,
    `import { mkdirSync, writeFileSync } from "node:fs";
mkdirSync("dist");
writeFileSync("dist/index.html", "<!doctype html><title>갓 지은 밤비 라멘</title>");`,
  );
  const env = { STATIC_DIR: "", HOST: "127.0.0.1" };
  const online = run(t, "scripts/online.mjs", ["--no-tunnel", "--port=0"], env, built);
  const link = await online.line(/내 컴퓨터.*room=/, 30000);
  assert.ok(online.output.out.some((entry) => entry.includes("먼저 빌드합니다")));
  assert.ok(existsSync(join(built, "dist", "index.html")));
  const origin = link.match(/http:\/\/localhost:\d+/)[0].replace("localhost", "127.0.0.1");
  assert.match(await (await fetch(origin + "/")).text(), /갓 지은 밤비 라멘/);
  online.child.kill("SIGTERM");
  assert.equal(await online.exited, 0);

  const second = run(t, "scripts/online.mjs", ["--no-tunnel", "--port=0"], env, built);
  await second.line(/내 컴퓨터.*room=/, 30000);
  assert.ok(
    !second.output.out.some((entry) => entry.includes("먼저 빌드합니다")),
    "이미 빌드가 있으면 다시 빌드하지 않는다",
  );
  second.child.kill("SIGTERM");
  await second.exited;

  const broken = projectCopy(t, "process.exit(3);");
  const failed = run(t, "scripts/online.mjs", ["--no-tunnel", "--port=0"], env, broken);
  assert.equal(await failed.exited, 1);
  assert.ok(failed.output.err.some((entry) => entry.includes("빌드에 실패했습니다")));
  assert.ok(!failed.output.out.some((entry) => entry.includes("room=")));
});
