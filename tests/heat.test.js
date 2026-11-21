import assert from "node:assert/strict";
import { test } from "node:test";
import { BLOW, FEEL, HEAT, HOW, band, biteHow, blowsFirst, heat, steamOf } from "../src/ramen/heat.js";
import { biteHows } from "../shared/protocol.js";

test("먹는 순간의 리듬: 갓 나온 그릇은 뜨겁고, 시간이 지나면 딱 좋은 때를 지나 알맞게 식는다", () => {
  assert.equal(heat({ since: 0 }), 1);
  assert.equal(band(heat({ since: 0 })), "hot");
  const bands = [];
  for (let since = 0; since <= 60; since += 0.5) bands.push(band(heat({ since })));
  const order = bands.filter((item, i) => item !== bands[i - 1]);
  assert.deepEqual(order, ["hot", "sweet", "good"], "식는 차례는 뜨거움, 딱 좋음, 알맞음 한 번씩");
  const sweet = bands.filter((item) => item === "sweet").length * 0.5;
  assert.ok(sweet >= 2 && sweet <= 4, `딱 좋은 때는 한입 한 번 길이쯤 열린다 (${sweet}초)`);
  assert.equal(heat({ since: 3600 }), HEAT.floor, "아무리 오래 두어도 바닥 아래로는 식지 않는다");
});

test("먹는 순간의 리듬: 한입과 불기가 그릇을 식히고, 불기는 기다리기보다 빠르다", () => {
  assert.ok(heat({ since: 2, bites: 2 }) < heat({ since: 2, bites: 0 }));
  const waited = 1 - heat({ since: 1 });
  const blown = 1 - heat({ since: 1, blown: 1 });
  assert.equal(Math.round((blown / waited) * 100) / 100, HEAT.blowRate);
  for (const since of [-5, 0, 3, 9, 30])
    for (const bites of [0, 1, 4])
      for (const blown of [0, 0.5, 3]) {
        const h = heat({ since, bites, blown });
        assert.ok(h >= HEAT.floor && h <= 1, `0..1 안 (${since}, ${bites}, ${blown}): ${h}`);
      }
});

test("먹는 순간의 리듬: 언제 놓였는지 모르는 그릇은 뜨겁지도 딱 좋지도 않고, 김은 평소대로다", () => {
  for (const since of [null, undefined, NaN, Infinity]) assert.equal(heat({ since }), null);
  assert.equal(band(null), "good");
  assert.equal(blowsFirst(null), false);
  assert.equal(biteHow(null), null);
  assert.equal(steamOf(null), 1);
});

test("먹는 순간의 리듬: 뜨거울 때 누르면 먼저 불고, 딱 좋을 때는 후루룩, 그 뒤로는 그냥 한입", () => {
  assert.equal(blowsFirst(heat({ since: 0 })), true);
  assert.equal(blowsFirst(heat({ since: 9 })), false);
  assert.equal(biteHow(heat({ since: 0 })), "blow");
  assert.equal(biteHow(heat({ since: 9 })), "slurp");
  assert.equal(biteHow(heat({ since: 20 })), null);
  assert.equal(biteHow(heat({ since: 20 }), true), "blow", "불고 나서 알맞게 식은 한입은 분 한입");
  assert.equal(biteHow(heat({ since: 3, blown: 2 }), true), "slurp", "오래 불어 딱 좋게 식히면 후루룩");
  for (const how of Object.values(HOW).filter(Boolean)) {
    assert.ok(biteHows.includes(how), `방이 받는 한입: ${how}`);
    assert.ok(FEEL[how]?.text, `내 화면에 뜨는 말: ${how}`);
  }
  assert.ok(BLOW.min > 0 && BLOW.hold < 0.45, "길게 누르기는 탭(0.45초)보다 먼저 알아챈다");
});

test("먹는 순간의 리듬: 김은 뜨거울수록 세고, 뜨거움이 끝나는 곳에서 눈에 띄게 가라앉는다", () => {
  let last = Infinity;
  for (let h = 1; h >= HEAT.floor; h -= 0.01) {
    const s = steamOf(h);
    assert.ok(s <= last + 1e-9, `식을수록 김이 늘지 않는다 (${h.toFixed(2)})`);
    last = s;
  }
  assert.ok(steamOf(HEAT.hot + 0.001) - steamOf(HEAT.hot) > 0.3, "뜨거움에서 딱 좋음으로 넘어갈 때 김이 확 준다");
  assert.ok(steamOf(1) > 1.5 && steamOf(HEAT.floor) < 0.5);
});
