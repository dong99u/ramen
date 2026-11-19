export const fullBowl = 5;

export const dishes = [
  {
    id: "shoyu",
    name: "쇼유 라멘",
    japanese: "醤油ラーメン",
    note: "맑은 간장 육수와 차슈",
    description:
      "간장 향이 은은한 맑은 국물에 돌돌 만 차슈와 반숙 달걀을 얹었어요.",
    price: "7,000",
    toppings: ["chashu", "chashu", "ajitama", "menma", "naruto", "nori", "scallion"],
  },
  {
    id: "miso",
    name: "미소 버터 라멘",
    japanese: "味噌バターコーン",
    note: "고소한 버터와 옥수수",
    description:
      "구수한 미소 국물에 달큰한 옥수수를 담았어요. 버터가 녹을 때 국물을 한 모금 드세요.",
    price: "8,000",
    toppings: ["butter", "corn", "sprouts", "chashu", "nori", "scallion"],
  },
  {
    id: "tantan",
    name: "탄탄멘",
    japanese: "担々麺",
    note: "매콤한 고추기름과 참깨",
    description:
      "볶은 참깨와 고추기름을 풀고 다진 고기를 올렸어요. 매콤한 국물이 언 손을 녹여 줄 거예요.",
    price: "8,500",
    toppings: ["mince", "bokchoy", "bokchoy", "peanut", "chilithread", "scallion"],
  },
  {
    id: "tonkotsu",
    name: "돈코츠 라멘",
    japanese: "豚骨ラーメン",
    note: "뽀얗게 우린 돼지뼈 육수",
    description:
      "밤새 우린 뽀얀 국물에 마늘 기름을 한 바퀴 둘렀어요. 진하고 고소해요.",
    price: "8,500",
    toppings: ["chashu", "chashu", "ajitama", "kikurage", "benishoga", "nori", "scallion"],
  },
  {
    id: "kimchi",
    name: "얼큰 김치 라멘",
    japanese: "キムチラーメン",
    note: "칼칼한 김치와 돼지고기",
    description:
      "잘 익은 김치와 돼지고기를 볶아 얼큰하게 끓였어요. 노른자를 터뜨려 드세요.",
    price: "8,000",
    toppings: ["kimchi", "pork", "pork", "yolk", "sprouts", "gim", "scallion"],
  },
];

export const dishIds = dishes.map((dish) => dish.id);
export const dishById = Object.fromEntries(
  dishes.map((dish) => [dish.id, dish]),
);
