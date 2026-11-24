import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { startSeoulWeather } from "../seoul-weather.js";

test("서버 시작과 30분마다 김포 실황을 확인하고 오래된 눈 관측은 비로 돌린다", async (t) => {
  const halfHour = 30 * 60_000;
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: Date.UTC(2026, 10, 24, 3) });
  const calls = [];
  const skies = [];
  const report = (wxString, age = 0, icaoId = "RKSS") => ({
    icaoId,
    obsTime: (Date.now() - age) / 1000,
    wxString,
  });
  const answers = [
    () => Response.json([report(null), report("SN", 0, "RKSI")]),
    () => Response.json([report("-RASN BR")]),
    () => Response.json([report("DRSN BLSN"), report("-SN", halfHour)]),
    () => Response.json([report("-SHSN", 1000)]),
    () => new Response(null, { status: 503 }),
    () => new Response(null, { status: 204 }),
    () => Response.json([report("-SN", 91 * 60_000)]),
  ];
  const stop = startSeoulWeather((kind) => skies.push(kind), {
    request: async (url, { signal }) => {
      calls.push({ url, at: Date.now(), signal });
      return answers.shift()();
    },
  });
  t.after(stop);

  await setImmediate();
  assert.deepEqual(skies, ["rain"]);
  assert.equal(new URL(calls[0].url).searchParams.get("ids"), "RKSS");
  t.mock.timers.tick(halfHour - 1);
  assert.equal(calls.length, 1);
  t.mock.timers.tick(1);
  await setImmediate();
  assert.deepEqual(skies, ["rain", "snow"]);
  for (let index = 0; index < 5; index += 1) {
    t.mock.timers.tick(halfHour);
    await setImmediate();
  }
  assert.deepEqual(skies, ["rain", "snow", "rain", "snow", "snow", "snow", "rain"]);
  assert.deepEqual(calls.slice(1).map(({ at }, index) => at - calls[index].at), Array(6).fill(halfHour));

  stop();
  assert.equal(calls.at(-1).signal.aborted, true);
  t.mock.timers.tick(halfHour);
  assert.equal(calls.length, 7);
});
