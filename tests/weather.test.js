import test from "node:test";
import assert from "node:assert/strict";
import {
  GUST,
  RAIN_FLOOR,
  SNOW_FLOOR,
  readPin,
  weatherAt,
  weatherLine,
  weatherSound,
} from "../shared/weather.js";

const NIGHT = Date.UTC(2026, 10, 20, 13, 0, 0);

test("관측값이 없으면 비가 계속 내리고 눈 관측값이 있으면 눈만 내린다", () => {
  const seen = { rain: [1, 0], snow: [1, 0] };
  for (let at = 0; at <= 2 * 60 * 60_000; at += 1000) {
    const rain = weatherAt(NIGHT + at);
    const snow = weatherAt(NIGHT + at, { observed: "snow" });
    assert.deepEqual([rain.kind, rain.snow, rain.dust], ["rain", 0, 0]);
    assert.deepEqual([snow.kind, snow.rain, snow.dust], ["snow", 0, 1]);
    assert.ok(rain.rain >= RAIN_FLOOR && rain.rain <= 1);
    assert.ok(snow.snow >= SNOW_FLOOR && snow.snow <= 1);
    seen.rain = [Math.min(seen.rain[0], rain.rain), Math.max(seen.rain[1], rain.rain)];
    seen.snow = [Math.min(seen.snow[0], snow.snow), Math.max(seen.snow[1], snow.snow)];
  }
  assert.ok(seen.rain[0] < 0.4 && seen.rain[1] > 0.95, "비가 굵어졌다 가늘어진다");
  assert.ok(seen.snow[1] - seen.snow[0] > 0.25, "눈발이 굵어졌다 가늘어진다");
});

test("같은 관측값과 서버 시각에는 같은 하늘이다", () => {
  const options = { observed: "snow" };
  const serverTime = NIGHT + 431_907;
  const expected = weatherAt(serverTime, options);
  for (const deviceClock of [serverTime - 90_000, serverTime + 4_200, 0]) {
    const skew = serverTime - deviceClock;
    assert.deepEqual(weatherAt(deviceClock + skew, options), expected);
  }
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
      const sky = weatherAt(NIGHT + at, { observed: "snow", pin: readPin(pin) });
      const live = weatherAt(NIGHT + at);
      assert.deepEqual({ ...sky, gust: 0, windAngle: 0 }, { ...held, gust: 0, windAngle: 0 }, `${pin} ${at}ms`);
      assert.equal(sky.gust, live.gust);
      assert.equal(sky.windAngle, live.windAngle);
    }
  for (const text of [null, undefined, "", "hail", "SNOW", "snow ", "rain,snow"]) {
    assert.equal(readPin(text), null, String(text));
    assert.deepEqual(weatherAt(NIGHT + 400_000, { pin: readPin(text) }), weatherAt(NIGHT + 400_000));
  }
});

test("머리말은 하늘을 따라간다", () => {
  assert.equal(weatherLine(weatherAt(NIGHT)), "비 오는 겨울밤 · −1°C");
  assert.equal(weatherLine(weatherAt(NIGHT, { observed: "snow" })), "눈 내리는 겨울밤 · −3°C");
  assert.equal(weatherLine(weatherAt(NIGHT, { pin: "sleet" })), "진눈깨비 내리는 겨울밤 · −2°C");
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
