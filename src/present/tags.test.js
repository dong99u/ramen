import assert from "node:assert/strict";
import test from "node:test";
import { TAG_GAP, layTags, peopleIn, regularMark } from "./tags.js";

/** A name 60 px wide and 26 px high whose left edge is at `x`, standing on the line `y`. */
const tag = (x, y = 100) => ({ left: x, right: x + 60, top: y - 26, bottom: y });
const up = 26 + TAG_GAP;

test("이름표는 가까운 손님 것부터 놓이고, 겹치면 한 줄 올라가고, 그래도 겹치면 숨는다", () => {
  const rows = [
    ["떨어져 선 두 손님은 둘 다 제자리", [tag(0), tag(80)], [], [[true, 0], [true, 0]]],
    ["겹친 두 손님은 먼 쪽이 한 줄 위로", [tag(0), tag(30)], [], [[true, 0], [true, up]]],
    [
      "한 자리에 셋이 겹치면 셋째는 보이지 않는다",
      [tag(0), tag(20), tag(40)],
      [],
      [[true, 0], [true, up], [false, 0]],
    ],
    [
      "셋째가 둘째와는 겹치지 않으면 둘째 옆, 위 줄에 놓인다",
      [tag(0), tag(-40), tag(40)],
      [],
      [[true, 0], [true, up], [true, up]],
    ],
    [
      "숨은 이름표는 자리를 차지하지 않는다",
      [tag(0), tag(20), tag(40), tag(70)],
      [],
      [[true, 0], [true, up], [false, 0], [true, 0]],
    ],
    [
      "비스듬히 선 줄은 저마다 앞사람 이름 바로 위에 올라서서 모두 보인다",
      [tag(0, 100), tag(40, 110), tag(80, 120)],
      [],
      [[true, 0], [true, 10 + up], [true, 0]],
    ],
    ["말풍선에 가린 이름표는 숨는다", [tag(0)], [{ left: 20, right: 200, top: 60, bottom: 110 }], [[false, 0]]],
    [
      "올라간 자리가 말풍선에 닿아도 숨는다",
      [tag(0), tag(30)],
      [{ left: 40, right: 200, top: 40, bottom: 72 }],
      [[true, 0], [false, 0]],
    ],
  ];
  for (const [why, tags, bubbles, want] of rows)
    assert.deepEqual(
      layTags(tags, bubbles).map((laid) => [laid.show, laid.rise]),
      want,
      why,
    );
});

test("단골의 이름표에만 단골이라고 붙는다", () => {
  assert.equal(regularMark({ id: "a", name: "택시 박씨", regular: true }), "단골");
  assert.equal(regularMark({ id: "b", name: "단골" }), null, "이름을 단골로 지어도 표시는 붙지 않는다");
  assert.equal(regularMark(null), null);
  assert.equal(peopleIn([{ id: "me" }, { id: "taxi", regular: true }, { id: "nurse", regular: true }]), 1, "손님 수에는 사람만");
});

test("열두 손님이 앞뒤로 겹쳐 서도 이름표는 벽을 쌓지 않는다", () => {
  const crowds = {
    "한 사람 뒤에 한 사람씩": Array.from({ length: 12 }, (_, i) => tag(i * 9, 100 - i)),
    "카운터에 여섯, 그 뒤에 여섯": Array.from({ length: 12 }, (_, i) => tag((i % 6) * 50 + (i < 6 ? 0 : 20), i < 6 ? 100 : 92)),
    "멀어질수록 높아지는 줄": Array.from({ length: 12 }, (_, i) => tag(i * 6, 100 - i * 12)),
  };
  for (const [why, crowd] of Object.entries(crowds)) {
    const laid = layTags(crowd);
    const shown = laid.filter((item) => item.show);
    assert.equal(laid[0].show, true, `${why}: 가장 가까운 손님의 이름은 늘 보인다`);
    assert.ok(Math.max(...shown.map((item) => item.rise)) < 2 * up, `${why}: 이름은 제 손님 위로 두 줄 넘게 올라가지 않는다`);
    const drawn = crowd
      .map((rect, i) => ({ ...rect, top: rect.top - laid[i].rise, bottom: rect.bottom - laid[i].rise }))
      .filter((_, i) => laid[i].show);
    for (const a of drawn)
      for (const b of drawn)
        if (a !== b)
          assert.ok(
            !(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom),
            `${why}: 보이는 이름표끼리는 겹치지 않는다`,
          );
  }
  const stacked = layTags(crowds["한 사람 뒤에 한 사람씩"]).filter((item) => item.show);
  assert.ok(stacked.length <= 4, "한 자리에 겹쳐 선 열두 명의 이름은 벽을 쌓지 않고 빠진다");
});
