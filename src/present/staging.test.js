import assert from "node:assert/strict";
import test from "node:test";
import { EFFECTS, SIDES, TONES } from "../play/session.js";
import { BODY, beatsOf, bodyAt } from "../play/staging.js";
import { STINGERS } from "../audio/stingers.js";

const near = (a, b) => Math.abs(a - b) < 1e-9;

test("들려 가는 몸: 선 자리에서 웅크렸다가 공중을 지나 놓인 자리에 내려앉고, 미끄러지거나 깜빡이지 않는다", () => {
  const { seconds, off, down, height } = BODY.whisk;
  const start = bodyAt("whisk", 0);
  assert.deepEqual([start.along, start.lift, start.tall, start.fade], [0, 0, 1, 1], "선 자리에서 시작한다");
  const crouch = bodyAt("whisk", seconds * off * 0.99);
  assert.ok(crouch.along === 0 && crouch.lift === 0 && crouch.tall < 0.75 && crouch.wide > 1.1, "발이 뜨기 전에는 제자리에서 웅크린다");
  const top = bodyAt("whisk", (seconds * (off + down)) / 2);
  assert.ok(near(top.lift, height) && near(top.along, 0.5) && top.tall > 1, "가는 길의 한가운데에서 가장 높다");
  const steps = Array.from({ length: 40 }, (_, n) => bodyAt("whisk", (seconds * n) / 40));
  assert.ok(steps.every((step, n) => n === 0 || step.along >= steps[n - 1].along), "되돌아가지 않는다");
  assert.ok(steps.every((step) => step.fade === 1), "몸은 내내 보인다");
  const landed = bodyAt("whisk", seconds * down + 1e-6);
  assert.ok(near(landed.along, 1) && landed.lift === 0 && landed.tall < 0.7, "놓인 자리에 내려앉으며 납작해진다");
  const last = bodyAt("whisk", seconds - 1e-6);
  assert.ok(Math.abs(last.tall - 1) < 0.01 && near(last.spin, 0), "제 모습으로 돌아와 끝난다");
  assert.equal(bodyAt("whisk", seconds), null, "끝나면 방이 둔 자리의 몸 그대로다");
  assert.deepEqual(beatsOf("whisk", 0, seconds), ["off", "down"]);
  assert.deepEqual([beatsOf("whisk", 0, seconds * off * 0.9), beatsOf("whisk", seconds * off * 0.9, seconds * off * 1.1), beatsOf("whisk", seconds * down * 0.99, seconds * down * 1.01)], [[], ["off"], ["down"]], "발이 뜨는 프레임과 닿는 프레임에 한 번씩");
});

test("움직임을 줄인 손님: 호도 흔들림도 없이, 같은 시간 동안 선 자리에서 흐려졌다가 놓인 자리에서 또렷해진다", () => {
  const { seconds } = BODY.whisk;
  const steps = Array.from({ length: 41 }, (_, n) => bodyAt("whisk", (seconds * n) / 41, { still: true }));
  assert.ok(steps.every((step) => step.lift === 0 && step.tall === 1 && step.wide === 1 && step.spin === 0), "들리지도 찌그러지지도 돌지도 않는다");
  assert.ok(steps.every((step) => step.along === 0 || step.along === 1), "가는 길 위에는 그려지지 않는다");
  assert.deepEqual([steps[0].fade, steps[0].along, steps.at(-1).along], [1, 0, 1]);
  assert.ok(Math.min(...steps.map((step) => step.fade)) < 0.06 && steps.at(-1).fade > 0.9, "자리가 바뀌는 순간에는 보이지 않는다");
  assert.equal(bodyAt("whisk", seconds, { still: true }), null);
  for (const fx of ["stomp", "hop", "cheer"]) assert.deepEqual(bodyAt(fx, BODY[fx].seconds / 2, { still: true }), { along: 1, lift: 0, wide: 1, tall: 1, spin: 0, fade: 1 }, `${fx}: 제자리의 몸은 그대로 서 있다`);
});

test("밟는 발과 뛰는 몸: 제자리에서 떴다가 내려오고, 어디로도 가지 않는다", () => {
  for (const fx of ["stomp", "hop", "cheer"]) {
    const { seconds, off, down, height } = BODY[fx];
    assert.ok(near(bodyAt(fx, (seconds * (off + down)) / 2).lift, height), fx);
    assert.equal(bodyAt(fx, seconds * down + 1e-6).lift, 0, fx);
    assert.equal(bodyAt(fx, seconds), null, fx);
  }
  assert.ok(bodyAt("stomp", BODY.stomp.seconds * BODY.stomp.down + 1e-6).tall < bodyAt("hop", BODY.hop.seconds * BODY.hop.down + 1e-6).tall, "밟는 발이 더 세게 내려온다");
  assert.ok(BODY.cheer.height > BODY.hop.height && bodyAt("cheer", (BODY.cheer.seconds * (BODY.cheer.off + BODY.cheer.down)) / 2).spin > 3, "이긴 손님은 더 높이, 한 바퀴 돌며 뛴다");
  assert.equal(bodyAt("burst", 0.1), null, "몸을 쓰지 않는 효과");
});

test("순간의 색과 소리: 톤마다 편의 색과 길이가 있고, 톤의 소리는 모두 만들어 둔 것이다", () => {
  for (const [tone, { side, seconds, sound }] of Object.entries(TONES)) {
    assert.ok(SIDES[side], `${tone}: 편의 색`);
    assert.ok(seconds >= 1.4 && seconds <= (TONES[tone].result ? 3.5 : 2.2), `${tone}: ${seconds}초`);
    assert.ok(sound === null || typeof STINGERS[sound] === "function", `${tone}: ${sound}`);
  }
  for (const name of ["whistle", "tick", "alarm", "thud", "whisk", "pop", "fanfare", "win", "lose"]) assert.equal(typeof STINGERS[name], "function", name);
  assert.deepEqual(Object.keys(BODY).filter((fx) => !EFFECTS.includes(fx)), [], "몸을 쓰는 효과는 모두 무대의 효과다");
});
