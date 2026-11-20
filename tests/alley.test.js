import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { createAlley, nightOf } from "../alley.js";

const minute = 60000;
const seoul = (text) => Date.parse(text + "+09:00");

function clockAt(text) {
  const clock = { t: seoul(text) };
  clock.now = () => clock.t;
  clock.set = (next) => {
    clock.t = seoul(next);
  };
  return clock;
}

function scratch(t) {
  const directory = mkdtempSync(join(tmpdir(), "ramen-alley-"));
  t.after(() => {
    chmodSync(directory, 0o700);
    rmSync(directory, { recursive: true, force: true });
  });
  return directory;
}

const nights = [
  ["새벽 6시부터 다음 날 5시 59분까지", "2026-11-20T06:00:00", "2026-11-21T05:59:59", 0],
  ["자정을 넘겨도", "2026-11-20T23:59:59", "2026-11-21T00:00:01", 0],
  ["새벽 5시 59분과 6시는", "2026-11-20T05:59:59", "2026-11-20T06:00:00", 1],
  ["하루 뒤 같은 시각은", "2026-11-20T21:00:00", "2026-11-21T21:00:00", 1],
];

for (const [name, from, to, apart] of nights) {
  test(`오늘 밤: ${name} ${apart === 0 ? "같은 밤이다" : "다음 밤이다"}`, () => {
    assert.equal(nightOf(seoul(to)) - nightOf(seoul(from)), apart);
  });
}

test("오늘 밤: 넘어가는 시각은 서울 시각으로 정하고 바꿀 수 있다", () => {
  const noon = (text) => nightOf(seoul(text), 12);
  assert.equal(noon("2026-11-20T11:59:59") + 1, noon("2026-11-20T12:00:00"));
  assert.equal(noon("2026-11-20T12:00:00"), noon("2026-11-21T11:59:59"));
  assert.equal(nightOf(Date.parse("2026-11-19T21:00:00Z")), nightOf(seoul("2026-11-20T06:00:00")));
});

const tallies = [
  [[], 0, null],
  [["miso"], 1, { dish: "miso", count: 1 }],
  [["miso", "shoyu"], 2, null],
  [["miso", "shoyu", "miso"], 3, { dish: "miso", count: 2 }],
  [["tantan", "miso", "tantan", "miso", "kimchi"], 5, null],
];

for (const [served, bowls, top] of tallies) {
  test(`오늘 밤 나간 그릇: ${served.join(", ") || "아직 없음"} → ${bowls}그릇, 가장 많이 나간 라멘 ${top?.dish ?? "없음"}`, () => {
    const alley = createAlley({ now: clockAt("2026-11-20T21:00:00").now });
    for (const dish of served) alley.served(dish);
    const facts = alley.facts();
    assert.deepEqual(
      { bowls: facts.bowls, top: facts.top, yesterday: facts.yesterday },
      { bowls, top, yesterday: 0 },
    );
  });
}

const stack = (n) => ({ stack: n, told: null, last: null, left: [] });

test("밤이 바뀌면 오늘 밤은 0부터 세고 어제의 합계를 기억한다", () => {
  const clock = clockAt("2026-11-20T21:00:00");
  const alley = createAlley({ now: clock.now });
  const night = alley.facts().night;
  for (const dish of ["miso", "miso", "shoyu"]) alley.served(dish);
  alley.remember("lane", stack(3));

  clock.set("2026-11-21T05:59:00");
  alley.finished("kimchi", "lane", clock.t);
  assert.equal(alley.roll(), false);
  assert.equal(alley.facts().bowls, 3);

  clock.set("2026-11-21T06:00:00");
  assert.equal(alley.roll(), true);
  assert.deepEqual(alley.facts(), { night: night + 1, bowls: 0, yesterday: 3, top: null });
  assert.equal(alley.recall("lane"), null, "그릇 탑도 새 밤에는 처음부터 쌓는다");
  assert.deepEqual(
    alley.borrow("other"),
    { dish: "kimchi", at: seoul("2026-11-21T05:59:00") },
    "방금 비운 그릇은 밤이 바뀌어도 방금 비운 그릇이다",
  );
  assert.equal(alley.roll(), false);

  alley.served("tantan");
  clock.set("2026-11-23T20:00:00");
  assert.equal(alley.roll(), true);
  assert.deepEqual(
    alley.facts(),
    { night: night + 3, bowls: 0, yesterday: 0, top: null },
    "하루를 건너뛰면 어제는 0그릇이다",
  );
});

test("다른 포장마차의 그릇: 다른 포장마차가 10분 안에 비운 가장 새 그릇만, 어느 포장마차인지 없이 건넨다", () => {
  const clock = clockAt("2026-11-20T21:00:00");
  const alley = createAlley({ now: clock.now, recentBowls: 3 });
  const t0 = clock.t;
  assert.equal(alley.borrow("lane"), null);
  alley.finished("tantan", "lane", t0);
  alley.finished("miso", "lane-2", t0 + minute);
  clock.t = t0 + 2 * minute;

  const rows = [
    ["lane", undefined, { dish: "miso", at: t0 + minute }],
    ["lane-2", undefined, { dish: "tantan", at: t0 }],
    ["private-room", undefined, { dish: "miso", at: t0 + minute }],
    ["private-room", t0, { dish: "miso", at: t0 + minute }],
    ["private-room", t0 + minute, null],
  ];
  for (const [code, after, bowl] of rows)
    assert.deepEqual(alley.borrow(code, after), bowl, `${code} ${after}`);

  clock.t = t0 + 10 * minute + 1;
  assert.deepEqual(alley.borrow("lane-2"), null, "10분이 지난 그릇은 건네지 않는다");
  assert.deepEqual(alley.borrow("lane"), { dish: "miso", at: t0 + minute });

  for (const dish of ["shoyu", "kimchi", "tonkotsu"]) alley.finished(dish, "lane-3", clock.t);
  assert.deepEqual(alley.borrow("lane-3"), null, "가장 새 그릇 몇 개만 기억한다");
});

test("포장마차의 흔적: 코드별로 기억하고, 빈 흔적은 지우고, 오래 안 쓴 것부터 잊는다", () => {
  const alley = createAlley({ now: clockAt("2026-11-20T21:00:00").now, keptCarts: 2 });
  assert.equal(alley.recall("lane"), null);
  alley.remember("lane", stack(4));
  alley.remember("other", stack(1));
  assert.deepEqual(alley.recall("lane"), stack(4));
  assert.equal(alley.recall("lane-2"), null);

  alley.remember("lane", stack(5));
  alley.remember("third", stack(2));
  assert.equal(alley.recall("other"), null, "가장 오래 손대지 않은 포장마차를 잊는다");
  assert.deepEqual(alley.recall("lane"), stack(5));

  alley.remember("lane", stack(0));
  assert.equal(alley.recall("lane"), null);

  const snowy = { ...stack(0), kept: { snowman: 2 } };
  alley.remember("lane", snowy);
  assert.deepEqual(alley.recall("lane"), snowy, "놀이가 남긴 것만 있어도 빈 흔적이 아니다");
});

const kept = {
  stack: 7,
  told: "topDish",
  last: { dish: "tantan", at: seoul("2026-11-20T21:04:00"), id: "abcdefgh12" },
  left: [
    {
      stool: 3,
      dish: "tantan",
      remaining: 2,
      at: seoul("2026-11-20T21:04:00"),
      away: false,
      clearAt: seoul("2026-11-20T21:05:30"),
    },
  ],
};

function busyNight(alley, clock) {
  for (const dish of ["miso", "tantan", "miso"]) alley.served(dish);
  alley.finished("miso", "secret-room", clock.t);
  alley.remember("secret-room", kept);
}

test("저장: 바뀐 뒤 잠시 모아 한 번에 쓰고, 다시 뜨면 그대로 이어진다", async (t) => {
  const directory = join(scratch(t), "nested", "data");
  const file = join(directory, "alley.json");
  const clock = clockAt("2026-11-20T21:05:00");
  const first = createAlley({ file, now: clock.now, saveMs: 40 });
  assert.equal(existsSync(file), false, "바뀐 것이 없으면 쓰지 않는다");
  busyNight(first, clock);
  assert.equal(existsSync(file), false, "바뀔 때마다 쓰지 않는다");
  await sleep(120);
  assert.deepEqual(
    readdirSync(directory).sort(),
    ["alley.json", "alley.key"],
    "임시 파일은 이름을 바꿔 끼운 뒤 남지 않는다",
  );
  const text = readFileSync(file, "utf8");
  assert.ok(!text.includes("secret-room"), "방 코드는 파일에 적지 않는다");
  const guessed = createHash("sha256").update("secret-room").digest("base64url").slice(0, 16);
  assert.ok(!text.includes(guessed), "방 코드를 하나씩 넣어 해시를 맞춰 봐도 파일만으로는 알아낼 수 없다");
  for (const name of ["alley.json", "alley.key"])
    assert.equal(statSync(join(directory, name)).mode & 0o777, 0o600, name + "은 서버 계정만 읽는다");

  const elsewhere = join(scratch(t), "alley.json");
  const other = createAlley({ file: elsewhere, now: clock.now });
  busyNight(other, clock);
  other.save();
  const cartsIn = (path) => Object.keys(JSON.parse(readFileSync(path, "utf8")).carts);
  assert.equal(cartsIn(file).length, 1);
  assert.notDeepEqual(cartsIn(elsewhere), cartsIn(file), "같은 방 코드도 서버마다 다른 이름으로 적힌다");

  const second = createAlley({ file, now: clock.now });
  assert.deepEqual(second.facts(), first.facts());
  assert.deepEqual(second.facts().top, { dish: "miso", count: 2 });
  assert.deepEqual(second.recall("secret-room"), kept);
  assert.deepEqual(second.borrow("lane"), { dish: "miso", at: clock.t });
  assert.equal(second.borrow("secret-room"), null);

  second.served("kimchi");
  second.save();
  assert.equal(createAlley({ file, now: clock.now }).facts().bowls, 4, "끌 때는 기다리지 않고 바로 쓴다");

  clock.set("2026-11-21T07:00:00");
  const nextNight = createAlley({ file, now: clock.now });
  assert.deepEqual(
    { ...nextNight.facts(), night: 0 },
    { night: 0, bowls: 0, yesterday: 4, top: null },
    "밤이 바뀐 뒤 다시 뜨면 어제의 합계로 넘긴다",
  );
  assert.equal(nextNight.recall("secret-room"), null);
});

test("저장: 파일이 없으면 메모리만 쓰고, 깨진 파일은 버리고 새로 시작한다", async (t) => {
  const clock = clockAt("2026-11-20T21:05:00");
  const memoryOnly = createAlley({ now: clock.now, saveMs: 10 });
  busyNight(memoryOnly, clock);
  memoryOnly.save();
  assert.equal(memoryOnly.facts().bowls, 3);

  const file = join(scratch(t), "alley.json");
  writeFileSync(file, '{"night": 12, "dishes": {"miso"');
  const warned = t.mock.method(console, "warn", () => {});
  const fresh = createAlley({ file, now: clock.now });
  assert.equal(warned.mock.callCount(), 1);
  assert.deepEqual({ ...fresh.facts(), night: 0 }, { night: 0, bowls: 0, yesterday: 0, top: null });

  writeFileSync(
    file,
    JSON.stringify({
      night: nightOf(clock.t),
      yesterday: -4,
      dishes: { miso: 2, pizza: 9, shoyu: "many" },
      recent: [{ dish: "pizza", at: clock.t, cart: "x" }, null, { dish: "miso" }],
      carts: { abc: { stack: 2 }, bad: null, bare: { stack: 0 } },
    }),
  );
  const partial = createAlley({ file, now: clock.now });
  assert.deepEqual(
    { ...partial.facts(), night: 0 },
    { night: 0, bowls: 2, yesterday: 0, top: { dish: "miso", count: 2 } },
    "읽을 수 있는 값만 남긴다",
  );
  assert.equal(partial.borrow("lane"), null);
});

test("저장: 쓸 수 없는 폴더는 시작할 때 이유를 말하고, 도중에 못 쓰게 되면 알리고 메모리로 이어 간다", (t) => {
  if (process.getuid?.() === 0) return t.skip("root는 어디든 쓸 수 있음");
  const directory = scratch(t);
  const file = join(directory, "alley.json");
  const { now } = clockAt("2026-11-20T21:05:00");
  const alley = createAlley({ file, now });

  chmodSync(directory, 0o500);
  assert.throws(() => createAlley({ file }), /DATA_DIR에 쓸 수 없습니다/);

  const complained = t.mock.method(console, "error", () => {});
  alley.served("miso");
  alley.save();
  alley.served("miso");
  alley.save();
  assert.equal(complained.mock.callCount(), 1, "같은 고장을 되풀이해 알리지 않는다");
  assert.match(complained.mock.calls[0].arguments[0], /저장하지 못했습니다/);
  assert.equal(alley.facts().bowls, 2);
  assert.equal(existsSync(file), false);

  chmodSync(directory, 0o700);
  alley.save();
  assert.equal(createAlley({ file, now }).facts().bowls, 2, "다시 쓸 수 있게 되면 밀린 것을 적는다");
});
