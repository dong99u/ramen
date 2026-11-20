export const fullBowl = 5;

export const dishes = [
  {
    id: "shoyu",
    name: "쇼유 라멘",
    note: "맑은 간장 육수와 차슈",
    price: "7,000",
    toppings: ["chashu", "chashu", "ajitama", "menma", "naruto", "nori", "scallion"],
  },
  {
    id: "miso",
    name: "미소 버터 라멘",
    note: "고소한 버터와 옥수수",
    price: "8,000",
    toppings: ["butter", "corn", "sprouts", "chashu", "nori", "scallion"],
  },
  {
    id: "tantan",
    name: "탄탄멘",
    note: "매콤한 고추기름과 참깨",
    price: "8,500",
    toppings: ["mince", "bokchoy", "bokchoy", "peanut", "chilithread", "scallion"],
  },
  {
    id: "tonkotsu",
    name: "돈코츠 라멘",
    note: "뽀얗게 우린 돼지뼈 육수",
    price: "8,500",
    toppings: ["chashu", "chashu", "ajitama", "kikurage", "benishoga", "nori", "scallion"],
  },
  {
    id: "kimchi",
    name: "얼큰 김치 라멘",
    note: "칼칼한 김치와 돼지고기",
    price: "8,000",
    toppings: ["kimchi", "pork", "pork", "yolk", "sprouts", "gim", "scallion"],
  },
];

export const dishIds = dishes.map((dish) => dish.id);
export const dishById = Object.fromEntries(
  dishes.map((dish) => [dish.id, dish]),
);
