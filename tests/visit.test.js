import test from "node:test";
import assert from "node:assert/strict";
import { freshVisit, advance, menu } from "../src/visit.js";

for (const { id, name } of menu) {
  test(name + " 주문, 세 입 식사, 재주문과 퇴장", () => {
    let visit = advance(freshVisit(), "enter", id);
    assert.equal(visit.dish, id);
    assert.equal(visit.phase, "menu");
    visit = advance(visit, "order");
    assert.equal(visit.phase, "cooking");
    visit = advance(visit, "serve");
    assert.equal(visit.phase, "served");
    for (const remaining of [2, 1, 0]) {
      visit = advance(visit, "eat");
      assert.equal(visit.remaining, remaining);
    }
    assert.equal(visit.phase, "finished");
    assert.equal(advance(visit, "eat"), visit);
    assert.equal(advance(visit, "again").remaining, 3);
    assert.deepEqual(advance(visit, "leave"), freshVisit());
  });
}
test("골목에서 바로 먹거나 없는 메뉴를 주문할 수 없다", () => {
  const street = freshVisit();
  assert.equal(advance(street, "eat"), street);
  assert.equal(advance(street, "enter", "ice"), street);
});
