#!/usr/bin/env node
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseRoomCode } from "../shared/protocol.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const usage = `사용법: node scripts/online.mjs [--room=<코드>] [--port=<번호>] [--no-tunnel] [--wait=<초>]

  --room=<코드>   초대 링크에 넣을 방 코드 (소문자, 숫자, 하이픈 24자까지)
  --port=<번호>   서버 포트 (기본 PORT 환경 변수 또는 4173, 쓰는 중이면 빈 포트)
  --no-tunnel     공개 터널 없이 서버만 띄우고 내부 주소를 보여 줍니다
  --wait=<초>     공개 주소가 응답할 때까지 기다리는 시간 (기본 45)

  CLOUDFLARED 환경 변수로 cloudflared 실행 파일 위치를 바꿀 수 있습니다.`;

function readArgs(argv) {
  const flags = { tunnel: true, room: null, port: null, wait: 45 };
  for (const arg of argv) {
    const [name, value] = arg.split("=");
    if (name === "--no-tunnel") flags.tunnel = false;
    else if (name === "--room") flags.room = value;
    else if (name === "--port") flags.port = value;
    else if (name === "--wait") flags.wait = Number(value);
    else if (name === "--help" || name === "-h") flags.help = true;
    else throw Error("모르는 옵션: " + arg);
  }
  return flags;
}

const children = new Set();
let stopping = false;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  const force = setTimeout(() => {
    for (const child of children) child.kill("SIGKILL");
    process.exit(code);
  }, 4000);
  const poll = setInterval(() => {
    if (children.size > 0) return;
    clearInterval(poll);
    clearTimeout(force);
    process.exit(code);
  }, 50);
}

function fail(message) {
  console.error("\n" + message);
  stop(1);
  return new Promise(() => {});
}

function start(command, args, options) {
  const child = spawn(command, args, { cwd: root, ...options });
  children.add(child);
  child.once("exit", () => children.delete(child));
  child.once("error", () => children.delete(child));
  return child;
}

const ended = (child) =>
  new Promise((resolve) => {
    child.once("exit", (code) => resolve(code ?? 1));
    child.once("error", () => resolve(1));
  });

async function build() {
  if (process.env.STATIC_DIR || existsSync(root + "dist/index.html")) return;
  console.log("dist가 없어서 먼저 빌드합니다.");
  const code = await ended(start("npm", ["run", "build"], { stdio: "inherit" }));
  if (code !== 0) await fail("빌드에 실패했습니다. 위 오류를 확인해 주세요.");
}

function serve(port) {
  const server = start(process.execPath, ["server.js"], {
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  return new Promise((resolve) => {
    createInterface({ input: server.stdout }).on("line", (line) => {
      const found = line.match(/http:\/\/localhost:(\d+)/);
      if (found) resolve({ server, port: Number(found[1]) });
    });
    server.once("exit", () => resolve({ server, port: null }));
  });
}

async function startServer(wanted) {
  const first = await serve(wanted ?? process.env.PORT ?? 4173);
  if (first.port !== null) return first;
  if (wanted !== null) return fail(`포트 ${wanted}에서 서버를 띄우지 못했습니다.`);
  console.log("기본 포트를 쓸 수 없어 빈 포트를 고릅니다.");
  const second = await serve(0);
  return second.port === null ? fail("서버를 띄우지 못했습니다.") : second;
}

async function healthy(origin) {
  try {
    const response = await fetch(origin + "/healthz", {
      signal: AbortSignal.timeout(4000),
    });
    return response.ok && (await response.json()).ok === true;
  } catch {
    return false;
  }
}

async function waitHealthy(origin, seconds) {
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline && !stopping) {
    if (await healthy(origin)) return true;
    await sleep(1000);
  }
  return false;
}

function openTunnel(port) {
  const binary = process.env.CLOUDFLARED ?? "/opt/homebrew/bin/cloudflared";
  if (!existsSync(binary))
    return fail(
      `cloudflared를 찾지 못했습니다 (${binary}).\n설치: brew install cloudflared, 또는 CLOUDFLARED=<경로>를 지정해 주세요.`,
    );
  const tunnel = start(
    binary,
    ["tunnel", "--no-autoupdate", "--url", "http://127.0.0.1:" + port],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  return new Promise((resolve) => {
    const tail = [];
    const timer = setTimeout(
      () => resolve(fail("터널 주소를 40초 안에 받지 못했습니다.\n" + tail.join("\n"))),
      40000,
    );
    const onLine = (line) => {
      tail.push(line);
      if (tail.length > 12) tail.shift();
      const found = line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (!found) return;
      clearTimeout(timer);
      resolve(found[0]);
    };
    createInterface({ input: tunnel.stdout }).on("line", onLine);
    createInterface({ input: tunnel.stderr }).on("line", onLine);
    tunnel.once("exit", (code) => {
      clearTimeout(timer);
      if (!stopping)
        resolve(fail(`터널이 종료되었습니다 (코드 ${code}).\n` + tail.join("\n")));
    });
  });
}

const lanAddress = () =>
  Object.values(networkInterfaces())
    .flat()
    .find((entry) => entry.family === "IPv4" && !entry.internal)?.address;

const columns = (text) =>
  [...text].reduce((sum, char) => sum + (char.codePointAt(0) > 0x2e7f ? 2 : 1), 0);

function report(rows) {
  const width = Math.max(...rows.map(([label]) => columns(label)));
  for (const [label, value] of rows)
    console.log("  " + label + " ".repeat(width - columns(label) + 2) + value);
}

async function main() {
  const flags = readArgs(process.argv.slice(2));
  if (flags.help) return console.log(usage);
  const room =
    flags.room === null
      ? "bambi-" + randomBytes(2).toString("hex")
      : parseRoomCode(flags.room);
  if (!room) throw Error("방 코드는 소문자, 숫자, 하이픈으로 24자까지입니다.");
  if (flags.port !== null && !/^\d{1,5}$/.test(flags.port))
    throw Error("포트는 숫자여야 합니다.");

  process.once("SIGINT", () => stop(0));
  process.once("SIGTERM", () => stop(0));

  await build();
  const { server, port } = await startServer(flags.port);
  server.once("exit", () => {
    if (!stopping) fail("서버가 종료되었습니다.");
  });
  const local = "http://localhost:" + port;
  if (!(await waitHealthy("http://127.0.0.1:" + port, 10)))
    await fail("서버가 /healthz에 응답하지 않습니다.");

  const lan = lanAddress();
  const localRows = [
    ["내 컴퓨터", local],
    ...(lan ? [["같은 와이파이", `http://${lan}:${port}/?room=${room}`]] : []),
  ];

  if (!flags.tunnel) {
    console.log("\n밤비 라멘 (터널 없음)");
    report([...localRows, ["방 링크", `${local}/?room=${room}`]]);
    console.log("\n끝내려면 Ctrl+C");
    return;
  }

  console.log("공개 터널을 여는 중입니다.");
  const origin = await openTunnel(port);
  const reachable = flags.wait > 0 && (await waitHealthy(origin, flags.wait));
  console.log("\n밤비 라멘 온라인");
  report([
    ["공개 주소", origin],
    ["초대 링크", `${origin}/?room=${room}`],
    ...localRows,
  ]);
  if (!reachable)
    console.log(
      "\n공개 주소가 아직 응답하지 않습니다. 새 터널은 주소가 퍼지는 데 1분쯤 걸릴 수 있어요.",
    );
  console.log("\n끝내려면 Ctrl+C. 이 창을 닫으면 링크도 닫힙니다.");
}

main().catch((error) => fail(error.message));
