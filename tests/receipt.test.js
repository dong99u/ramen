import assert from "node:assert/strict";
import { test } from "node:test";
import { CARD } from "../src/regular.js";
import { RECEIPT, receiptName, receiptOf, receiptRows, receiptTime } from "../src/receipt.js";

const at = new Date(2026, 10, 21, 21, 30, 5);
const sky = { kind: "snow", tempC: -3 };

test("영수증 카드: 가게 이름, 일시, 날씨와 기온, 라멘과 값, 합계, 한입, 옆자리, 도장, 주소가 차례로 찍힌다", () => {
  const rows = receiptRows(
    receiptOf({ at, sky, bowls: ["miso", "tantan"], bites: 10, neighbours: ["민지", "철수", "민지"], stamps: 3 }),
  );
  const text = rows.map((row) => [row.left, row.right].filter(Boolean).join(" | ")).filter(Boolean);
  assert.deepEqual(text, [
    "밤비 라멘",
    "골목 끝 라멘 포장마차",
    "일시 | 2026.11.21 (토) 21:30",
    "날씨 | 눈 내리는 겨울밤 · −3°C",
    "미소 버터 라멘 | 8,000",
    "탄탄멘 | 8,500",
    "합계 | 16,500원",
    "한입 | 10번",
    "옆자리 | 민지, 철수",
    `단골 도장 | ★★★☆☆ 3/${CARD}`,
    "또 오세요!",
    "bambiramen.com",
  ]);
  assert.equal(rows.at(-1).left, RECEIPT.url);
  assert.ok(rows.some((row) => row.kind === "bars"));
});

test("영수증 카드: 혼자 먹었으면 옆자리 줄이 없고, 옆자리가 많으면 넷까지 적고 나머지는 센다", () => {
  const alone = receiptRows(receiptOf({ at, sky, bowls: ["shoyu"], bites: 5 }));
  assert.equal(alone.some((row) => row.left === "옆자리"), false);
  const crowd = receiptRows(receiptOf({ at, sky, bowls: ["shoyu"], bites: 5, neighbours: ["가", "나", "다", "라", "마", "바"] }));
  assert.equal(crowd.find((row) => row.left === "옆자리").right, "가, 나, 다, 라 외 2명");
  const plain = receiptRows(receiptOf({ at, sky: null, bowls: ["pizza", "shoyu"], bites: 2, stamps: 9 }));
  assert.equal(plain.some((row) => row.left === "날씨"), false, "날씨를 모르면 줄을 빼고");
  assert.equal(plain.find((row) => row.kind === "total").right, "7,000원", "모르는 라멘은 값에 들지 않는다");
  assert.equal(plain.find((row) => row.left === "단골 도장").right, `★★★★★ ${CARD}/${CARD}`);
});

test("영수증 카드: 시각과 파일 이름은 사진과 같은 식으로 적는다", () => {
  assert.equal(receiptTime(at), "2026.11.21 (토) 21:30");
  assert.equal(receiptName(at), "bambi-ramen-20261121-213005-receipt.png");
});
