import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sirv from "sirv";
import { answerCarts, answerFestival, attachRoom } from "./room.js";
import { startSeoulWeather } from "./seoul-weather.js";
import { defaultRules } from "./shared/room-core.js";

const directory = process.env.STATIC_DIR
  ? resolve(process.env.STATIC_DIR)
  : fileURLToPath(new URL("./dist/", import.meta.url));
if (!existsSync(directory + "/index.html"))
  throw Error("먼저 npm run build를 실행해 주세요.");

function numberFromEnv(name) {
  const value = Number(process.env[name]);
  return process.env[name] !== undefined && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

function rulesFromEnv() {
  if (!process.env.ROOM_RULES) return undefined;
  const given = JSON.parse(process.env.ROOM_RULES);
  return Object.fromEntries(
    Object.entries(given).filter(
      ([key, value]) =>
        Object.hasOwn(defaultRules, key) && Number.isFinite(value) && value > 0,
    ),
  );
}

const options = Object.fromEntries(
  Object.entries({
    rules: rulesFromEnv(),
    graceMs: numberFromEnv("ROOM_GRACE_MS"),
    maxSockets: numberFromEnv("MAX_SOCKETS"),
    maxSocketsPerAddress: numberFromEnv("MAX_SOCKETS_PER_ADDRESS"),
    dataDir: process.env.DATA_DIR ? resolve(process.env.DATA_DIR) : undefined,
    shows: process.env.FESTIVAL_SHOWS ? JSON.parse(process.env.FESTIVAL_SHOWS) : undefined,
    regulars: process.env.ROOM_REGULARS !== "0",
    observeWeather: startSeoulWeather,
  }).filter(([, value]) => value !== undefined),
);

const cachePolicy = (pathname) =>
  pathname.startsWith("/assets/")
    ? "public, max-age=31536000, immutable"
    : "no-cache";

const serve = sirv(directory, {
  etag: true,
  single: false,
  gzip: true,
  brotli: true,
  setHeaders(response, pathname) {
    response.setHeader("Cache-Control", cachePolicy(pathname));
    response.setHeader("X-Content-Type-Options", "nosniff");
  },
});

const startedAt = Date.now();
let rooms;

function health(response) {
  const body = JSON.stringify({
    ok: true,
    uptime: Math.round((Date.now() - startedAt) / 1000),
    ...rooms.stats(),
  });
  response.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(body);
}

const server = createServer((request, response) => {
  const path = request.url?.split("?")[0];
  if (path === "/healthz") return health(response);
  if (path === "/carts") return answerCarts(rooms, response);
  if (path === "/festival" || path?.startsWith("/festival/"))
    return answerFestival(rooms, request, response, { path, adminToken: process.env.ADMIN_TOKEN || null });
  serve(request, response, () => {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
  });
});
rooms = attachRoom(server, options);

const port = Number(process.env.PORT ?? 4173);
server.once("error", (error) => {
  console.error(
    error.code === "EADDRINUSE"
      ? `포트 ${port}은 이미 사용 중입니다. PORT를 바꿔 주세요.`
      : error.message,
  );
  process.exit(1);
});
server.listen(port, process.env.HOST || "0.0.0.0", () =>
  console.log("밤비 라멘  http://localhost:" + server.address().port),
);

function stop() {
  rooms.shutdown();
  server.close(() => process.exit(0));
  server.closeAllConnections();
  setTimeout(() => process.exit(0), 3000).unref();
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
