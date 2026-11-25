import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dishes } from "../shared/dishes.js";
import { closeCodes } from "../shared/protocol.js";
import { connectRoom } from "../src/net/room-client.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const filesUnder = (directory) =>
  readdirSync(join(root, directory), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)));

const sources = [
  ...["src", "shared", "scripts", "dev"].flatMap(filesUnder),
  "room.js",
  "alley.js",
  "server.js",
  "index.html",
].filter((path) => /\.(m?js|html)$/.test(path) && !path.endsWith(".test.js"));
const text = new Map(sources.map((path) => [path, read(path)]));
const mentions = (source, name) =>
  source.match(new RegExp(`(?<![\\w$])${name}(?![\\w$])`, "g"))?.length ?? 0;
const readAsProperty = (name, among = [...text.values()]) =>
  among.some((source) => new RegExp(`\\.${name}(?![\\w$])`).test(source));

function importsOf(path) {
  const found = [];
  const bindings =
    /(?:import|export)\s*(\*\s*as\s+[\w$]+|\{[^}]*\})\s*from\s*["'](\.[^"']+)["']/g;
  for (const [, what, from] of text.get(path).matchAll(bindings)) {
    const target = relative(root, resolve(root, dirname(path), from));
    if (what.startsWith("*")) {
      found.push({ target, taken: (name) => readAsProperty(name) });
      continue;
    }
    const names = what
      .slice(1, -1)
      .split(",")
      .map((part) => part.trim().split(/\s+as\s+/)[0]);
    found.push({ target, taken: (name) => names.includes(name) });
  }
  return found;
}

const modules = [
  "shared/dishes.js",
  "shared/visit.js",
  "shared/room-core.js",
  "shared/play.js",
  "shared/protocol.js",
  "room.js",
  "alley.js",
  "src/net/room-client.js",
];

test("서버와 공용 모듈이 내보내는 이름은 모두 어딘가에서 쓰인다", async () => {
  const imports = sources.flatMap((path) =>
    importsOf(path).map((entry) => ({ ...entry, by: path })),
  );
  const unused = [];
  for (const path of modules) {
    const own = text
      .get(path)
      .replace(/export\s*\{[^}]*\}\s*from\s*["'][^"']+["'];?/g, "");
    for (const name of Object.keys(await import(join(root, path)))) {
      const imported = imports.some(
        (entry) => entry.target === path && entry.by !== path && entry.taken(name),
      );
      if (!imported && mentions(own, name) < 2) unused.push(`${path}: ${name}`);
    }
  }
  assert.deepEqual(unused, []);
});

test("종료 코드와 메뉴 항목에는 쓰이지 않는 값이 없다", () => {
  const everything = [...text.values(), read("tests/room.test.js")].join("\n");
  const idleCodes = Object.keys(closeCodes).filter(
    (name) => !everything.includes("closeCodes." + name),
  );
  assert.deepEqual(idleCodes, []);

  const screen = [...text]
    .filter(([path]) => path.startsWith("src/") || path.startsWith("dev/"))
    .map(([, source]) => source);
  const assetBuild = read("tools/blender/ramen/build.py");
  const fields = [...new Set(dishes.flatMap((dish) => Object.keys(dish)))];
  const unread = fields.filter(
    (field) => !readAsProperty(field, screen) && !assetBuild.includes(field + ":"),
  );
  assert.deepEqual(unread, [], "화면도 모델 빌드도 읽지 않는 메뉴 항목");
});

test("방 연결이 내놓는 것은 약속한 인터페이스뿐이다", (t) => {
  const client = connectRoom();
  t.after(() => client.close());
  assert.deepEqual(Object.keys(client).sort(), [
    "act",
    "alley",
    "answer",
    "book",
    "callGame",
    "calm",
    "close",
    "demae",
    "firework",
    "gaze",
    "go",
    "goldfish",
    "id",
    "keepsLoose",
    "leaveGame",
    "loose",
    "move",
    "note",
    "on",
    "phrases",
    "pick",
    "play",
    "regatherGame",
    "room",
    "rules",
    "sample",
    "sampleLoose",
    "say",
    "serverNow",
    "shooting",
    "star",
    "startGame",
    "state",
    "status",
  ]);
});
