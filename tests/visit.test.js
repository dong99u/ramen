import test from "node:test";
import assert from "node:assert/strict";
import { dishes, fullBowl } from "../shared/dishes.js";
import {
  advance,
  can,
  freshVisit,
  nextBiteIsSip,
  phases,
  readVisit,
  seatedPhases,
} from "../shared/visit.js";

const frozen = (visit) => Object.freeze({ ...visit });

function visitAt(phase, dish = "miso") {
  const steps = {
    street: [],
    menu: ["sit"],
    cooking: ["sit", "order"],
    served: ["sit", "order", "serve"],
    finished: ["sit", "order", "serve", ...Array(fullBowl).fill("eat")],
  }[phase];
  let visit = { ...freshVisit(), dish };
  for (const step of steps) visit = advance(visit, step);
  assert.equal(visit.phase, phase);
  return frozen(visit);
}

for (const { id, name } of dishes) {
  test(name + ": 앉아서 고르고 주문해 다섯 입 먹고, 한 그릇 더 시키거나 일어선다", () => {
    let visit = frozen(freshVisit());
    assert.deepEqual(visit, { phase: "street", dish: "shoyu", remaining: 5 });

    visit = frozen(advance(visit, "sit"));
    assert.equal(visit.phase, "menu");
    visit = frozen(advance(visit, "choose", id));
    assert.equal(visit.dish, id);
    visit = frozen(advance(visit, "order"));
    assert.equal(visit.phase, "cooking");
    visit = frozen(advance(visit, "serve"));
    assert.deepEqual(visit, { phase: "served", dish: id, remaining: fullBowl });

    for (let left = fullBowl - 1; left >= 0; left -= 1) {
      assert.equal(nextBiteIsSip(visit), left === 0);
      visit = frozen(advance(visit, "eat"));
      assert.equal(visit.remaining, left);
      assert.equal(visit.phase, left === 0 ? "finished" : "served");
    }
    assert.equal(advance(visit, "eat"), visit, "빈 그릇은 더 먹을 수 없다");

    const again = advance(visit, "again");
    assert.deepEqual(again, { phase: "menu", dish: id, remaining: fullBowl });
    assert.deepEqual(advance(visit, "stand"), {
      phase: "street",
      dish: id,
      remaining: fullBowl,
    });
  });
}

test("단계에 맞지 않는 행동은 방문 상태를 바꾸지 않는다", () => {
  const refused = {
    street: ["choose", "order", "serve", "eat", "again", "stand"],
    menu: ["sit", "serve", "eat", "again"],
    cooking: ["sit", "choose", "order", "eat", "again"],
    served: ["sit", "choose", "order", "serve", "again"],
    finished: ["sit", "choose", "order", "serve", "eat"],
  };
  assert.deepEqual(Object.keys(refused), phases);
  for (const phase of phases) {
    const visit = visitAt(phase);
    for (const action of refused[phase]) {
      assert.equal(can(visit, action, "tantan"), false, phase + " " + action);
      assert.equal(advance(visit, action, "tantan"), visit);
    }
  }
});

test("메뉴에 없는 라멘이나 모르는 행동은 받아들이지 않는다", () => {
  const menu = visitAt("menu");
  assert.equal(advance(menu, "choose", "ice"), menu);
  assert.equal(advance(menu, "choose"), menu);
  assert.equal(advance(menu, "dance"), menu);
  assert.equal(advance(menu, "constructor"), menu);
  assert.equal(advance(menu, "toString"), menu);
});

test("자리에 앉은 어느 단계에서든 일어서면 골목으로 돌아가고 고른 메뉴는 기억한다", () => {
  for (const phase of seatedPhases)
    assert.deepEqual(advance(visitAt(phase, "kimchi"), "stand"), {
      phase: "street",
      dish: "kimchi",
      remaining: fullBowl,
    });
});

test("방문 상태를 밖에서 받을 때는 앞뒤가 맞는 것만 통과한다", () => {
  for (const phase of phases)
    assert.deepEqual(readVisit({ ...visitAt(phase), extra: 1 }), visitAt(phase));
  for (const broken of [
    null,
    "served",
    { phase: "served", dish: "shoyu", remaining: 0 },
    { phase: "served", dish: "shoyu", remaining: 6 },
    { phase: "served", dish: "shoyu", remaining: 2.5 },
    { phase: "finished", dish: "shoyu", remaining: 1 },
    { phase: "menu", dish: "shoyu", remaining: 2 },
    { phase: "menu", dish: "pizza", remaining: 5 },
    { phase: "eating", dish: "shoyu", remaining: 5 },
  ])
    assert.equal(readVisit(broken), null, JSON.stringify(broken));
});
