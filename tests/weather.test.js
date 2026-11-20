import test from "node:test";
import assert from "node:assert/strict";
import {
  CYCLE_MS,
  GUST,
  PHASES,
  RAIN_FLOOR,
  SNOW_FLOOR,
  readPin,
  weatherAt,
  weatherLine,
  weatherSound,
} from "../shared/weather.js";

/** A night in late November, cut to the start of a cycle. */
const NIGHT = Math.floor(Date.UTC(2026, 10, 20, 13, 0, 0) / CYCLE_MS) * CYCLE_MS;
const AMOUNTS = ["rain", "snow", "frozen", "dust", "gust", "windAngle"];
const seconds = (s) => s * 1000;

test("12분 주기: 비, 진눈깨비, 눈, 진눈깨비, 다시 비", () => {
  const table = [
    [0, "rain"],
    [140, "rain"],
    [284.999, "rain"],
    [285, "sleet"],
    [359.999, "sleet"],
    [360, "snow"],
    [480, "snow"],
    [599.999, "snow"],
    [600, "sleet"],
    [674.999, "sleet"],
    [675, "rain"],
    [719.999, "rain"],
    [720, "rain"],
    [720 + 285, "sleet"],
    [-45, "rain"],
    [-46, "sleet"],
  ];
  for (const [at, kind] of table)
    assert.equal(weatherAt(NIGHT + seconds(at)).kind, kind, `${at}초`);
  assert.equal(PHASES.at(-1).until, CYCLE_MS);
  assert.equal(CYCLE_MS, 12 * 60 * 1000);
});

test("주기가 돌아오면 같은 단계와 같은 눈 덮임이 돌아온다", () => {
  for (let at = 0; at < CYCLE_MS; at += 7_300) {
    const now = weatherAt(NIGHT + at);
    const next = weatherAt(NIGHT + at + 5 * CYCLE_MS);
    assert.equal(next.kind, now.kind);
    assert.equal(next.frozen, now.frozen);
    assert.equal(next.dust, now.dust);
    assert.equal(next.tempC, now.tempC);
  }
});

test("같은 밀리초에는 누가 언제 물어도 같은 하늘이다", () => {
  const moments = [0, 1, 17_333, 285_000, 431_907, 600_000, CYCLE_MS - 1, 3 * CYCLE_MS + 123_456];
  const first = moments.map((at) => weatherAt(NIGHT + at));
  for (let at = 0; at < CYCLE_MS; at += 9_871) weatherAt(NIGHT + at);
  moments.reverse().forEach((at, index) =>
    assert.deepEqual(weatherAt(NIGHT + at), first[first.length - 1 - index], `${at}ms`),
  );

  const serverTime = NIGHT + 431_907;
  for (const deviceClock of [serverTime - 90_000, serverTime + 4_200, 0]) {
    const skew = serverTime - deviceClock;
    assert.deepEqual(weatherAt(deviceClock + skew), weatherAt(serverTime), "시계가 틀린 기기도 서버 시각으로는 같다");
  }
});

test("단계 경계와 주기 끝에서 값이 튀지 않는다", () => {
  const borders = [...PHASES.map((phase) => phase.until), 0, -CYCLE_MS, GUST.slotMs, 7 * GUST.slotMs, 47_000, 13_000, 61_000];
  for (const border of borders) {
    const before = weatherAt(NIGHT + border - 1);
    const after = weatherAt(NIGHT + border + 1);
    for (const key of AMOUNTS)
      assert.ok(Math.abs(after[key] - before[key]) < 0.002, `${border}ms의 ${key}: ${before[key]} → ${after[key]}`);
  }
});

test("한 주기를 0.1초씩 훑어도 어느 값도 한 번에 크게 뛰지 않는다", () => {
  let last = weatherAt(NIGHT - 100);
  const worst = Object.fromEntries(AMOUNTS.map((key) => [key, 0]));
  for (let at = 0; at <= CYCLE_MS + 100; at += 100) {
    const now = weatherAt(NIGHT + at);
    for (const key of AMOUNTS) worst[key] = Math.max(worst[key], Math.abs(now[key] - last[key]));
    last = now;
  }
  const limit = { rain: 0.02, snow: 0.02, frozen: 0.005, dust: 0.005, gust: 0.25, windAngle: 0.04 };
  for (const key of AMOUNTS) assert.ok(worst[key] < limit[key], `${key}가 0.1초에 ${worst[key]}만큼 변했다`);
});

test("비 구간에는 비가 그치지 않고, 눈 구간에는 눈만 내리고, 하늘이 비는 순간은 없다", () => {
  const seen = { rain: [1, 0], snow: [1, 0] };
  for (let cycle = 0; cycle < 6; cycle++)
    for (let at = 0; at < CYCLE_MS; at += 250) {
      const sky = weatherAt(NIGHT + cycle * CYCLE_MS + at);
      for (const key of ["rain", "snow", "frozen", "dust", "gust"])
        assert.ok(sky[key] >= 0 && sky[key] <= 1, `${key} ${sky[key]}`);
      if (sky.kind === "rain") {
        assert.ok(sky.rain >= RAIN_FLOOR, `비 구간 ${at}ms에 비가 ${sky.rain}`);
        assert.equal(sky.snow, 0);
        seen.rain = [Math.min(seen.rain[0], sky.rain), Math.max(seen.rain[1], sky.rain)];
      }
      if (sky.kind === "snow") {
        assert.equal(sky.rain, 0);
        assert.ok(sky.snow >= SNOW_FLOOR, `눈 구간 ${at}ms에 눈이 ${sky.snow}`);
        seen.snow = [Math.min(seen.snow[0], sky.snow), Math.max(seen.snow[1], sky.snow)];
      }
      assert.ok(sky.rain + sky.snow > 0.2, `${at}ms에 아무것도 내리지 않는다`);
    }
  assert.ok(seen.rain[0] < 0.4 && seen.rain[1] > 0.95, `비가 굵어졌다 가늘어진다: ${seen.rain}`);
  assert.ok(seen.snow[1] - seen.snow[0] > 0.25, `눈발이 굵어졌다 가늘어진다: ${seen.snow}`);
});

test("진눈깨비는 비가 눈으로, 눈이 비로 넘어가는 사이다", () => {
  const table = [
    [285, 0],
    [303.75, 0.15625],
    [322.5, 0.5],
    [360, 1],
    [480, 1],
    [600, 1],
    [637.5, 0.5],
    [675, 0],
  ];
  for (const [at, frozen] of table)
    assert.ok(Math.abs(weatherAt(NIGHT + seconds(at)).frozen - frozen) < 1e-9, `${at}초`);
  const middle = weatherAt(NIGHT + seconds(322.5));
  assert.ok(middle.rain > 0 && middle.snow > 0, "진눈깨비 한가운데에는 비와 눈이 함께 내린다");
});

test("눈은 눈이 내리는 동안 쌓이고 비가 돌아오면 녹는다", () => {
  const dust = (at) => weatherAt(NIGHT + seconds(at)).dust;
  const table = [
    [0, 0],
    [200, 0],
    [322, 0],
    [470, 1],
    [600, 1],
    [700, 0],
    [719, 0],
  ];
  for (const [at, value] of table) assert.equal(dust(at), value, `${at}초`);
  for (let at = 323; at < 469; at += 5) assert.ok(dust(at + 5) > dust(at), `${at}초에 쌓이는 중`);
  for (let at = 609; at < 695; at += 5) assert.ok(dust(at + 5) < dust(at), `${at}초에 녹는 중`);
  assert.ok(dust(680) > 0, "비가 돌아온 직후에는 아직 남아 있다");
});

test("돌풍은 정해진 순간에 불고, 칸의 경계에서는 바람이 잔다", () => {
  let gusts = 0;
  let strongest = 0;
  const slots = 400;
  for (let slot = 0; slot < slots; slot++) {
    const start = NIGHT + slot * GUST.slotMs;
    assert.equal(weatherAt(start).gust, 0, "칸의 시작");
    assert.ok(weatherAt(start + GUST.slotMs - 1).gust < 1e-6, "칸의 끝");
    let peak = 0;
    for (let at = 0; at < GUST.slotMs; at += 200) peak = Math.max(peak, weatherAt(start + at).gust);
    if (peak > 0) {
      gusts += 1;
      assert.ok(peak >= 0.5 && peak <= 1, `돌풍 세기 ${peak}`);
    }
    strongest = Math.max(strongest, peak);
  }
  assert.ok(gusts > slots * 0.4 && gusts < slots * 0.7, `${slots}칸에 돌풍 ${gusts}번`);
  assert.ok(strongest > 0.9);
});

test("?weather= 는 하늘을 붙잡아 두고, 바람은 계속 분다", () => {
  const table = [
    ["rain", { kind: "rain", rain: 1, snow: 0, frozen: 0, dust: 0, tempC: -1 }],
    ["sleet", { kind: "sleet", rain: 0.42, snow: 0.45, frozen: 0.5, dust: 0.3, tempC: -2 }],
    ["snow", { kind: "snow", rain: 0, snow: 1, frozen: 1, dust: 1, tempC: -3 }],
  ];
  for (const [pin, held] of table)
    for (const at of [0, 100_000, 400_000, 650_000]) {
      const sky = weatherAt(NIGHT + at, readPin(pin));
      const live = weatherAt(NIGHT + at);
      assert.deepEqual({ ...sky, gust: 0, windAngle: 0 }, { ...held, gust: 0, windAngle: 0 }, `${pin} ${at}ms`);
      assert.equal(sky.gust, live.gust);
      assert.equal(sky.windAngle, live.windAngle);
    }
  for (const text of [null, undefined, "", "hail", "SNOW", "snow ", "rain,snow"]) {
    assert.equal(readPin(text), null, String(text));
    assert.deepEqual(weatherAt(NIGHT + 400_000, readPin(text)), weatherAt(NIGHT + 400_000));
  }
});

test("머리말은 하늘을 따라간다", () => {
  const table = [
    [100, "비 오는 겨울밤 · −1°C"],
    [300, "진눈깨비 내리는 겨울밤 · −1°C"],
    [322.5, "진눈깨비 내리는 겨울밤 · −2°C"],
    [350, "진눈깨비 내리는 겨울밤 · −3°C"],
    [480, "눈 내리는 겨울밤 · −3°C"],
    [637.5, "진눈깨비 내리는 겨울밤 · −2°C"],
    [700, "비 오는 겨울밤 · −1°C"],
  ];
  for (const [at, line] of table) assert.equal(weatherLine(weatherAt(NIGHT + seconds(at))), line, `${at}초`);
  assert.equal(weatherLine({ kind: "rain", tempC: 1 }), "비 오는 겨울밤 · 1°C");
  assert.equal(weatherLine({ kind: "rain", tempC: 0 }), "비 오는 겨울밤 · 0°C");
});

test("빗소리와 지붕 소리는 하늘을 따라간다", () => {
  const sky = (rain, snow, frozen, gust = 0) => weatherSound({ rain, snow, frozen, gust });
  const downpour = sky(1, 0, 0);
  const drizzle = sky(RAIN_FLOOR, 0, 0);
  const sleet = sky(0.42, 0.45, 0.5);
  const snow = sky(0, 1, 1);

  assert.equal(downpour.rain, 1, "가장 센 비가 지금까지의 빗소리 크기다");
  assert.equal(downpour.roof, 1);
  assert.equal(downpour.drips, 1);
  for (const bed of ["rain", "roof"]) {
    assert.ok(drizzle[bed] < downpour[bed] * 0.5, `가랑비의 ${bed}`);
    assert.ok(drizzle[bed] > 0.25, `가랑비에도 ${bed} 소리는 들린다`);
    assert.ok(snow[bed] > 0 && snow[bed] < 0.2, `눈의 ${bed}는 아주 작다`);
    assert.ok(snow[bed + "Tone"] < 1000, `눈의 ${bed}는 먹먹하다`);
    assert.ok(downpour[bed + "Tone"] > 12_000, `비의 ${bed}는 트여 있다`);
    assert.ok(sleet[bed + "Tone"] < downpour[bed + "Tone"] && sleet[bed + "Tone"] > snow[bed + "Tone"]);
    assert.ok(sky(0.6, 0, 0, 1)[bed] > sky(0.6, 0, 0)[bed], `돌풍이 불면 ${bed}가 커진다`);
  }
  assert.ok(sky(0.6, 0, 0, 1).roof / sky(0.6, 0, 0).roof > sky(0.6, 0, 0, 1).rain / sky(0.6, 0, 0).rain, "지붕이 더 크게 반응한다");
  assert.equal(snow.drips, 0, "눈이 오면 처마 물방울이 멎는다");
  assert.ok(drizzle.drips > 0.3 && drizzle.drips < downpour.drips);
});
