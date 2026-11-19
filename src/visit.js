export const menu = [
  {
    id: "shoyu",
    name: "쇼유 라멘",
    japanese: "醤油ラーメン",
    note: "맑은 간장 육수와 차슈",
    description:
      "간장 향이 은은한 맑은 국물에 돌돌 만 차슈와 반숙 달걀을 얹었어요.",
    broth: "맑고 담백한 맛",
    color: "#d9ae6e",
  },
  {
    id: "miso",
    name: "미소 버터 라멘",
    japanese: "味噌バター",
    note: "고소한 버터와 옥수수",
    description:
      "구수한 미소 국물에 달큰한 옥수수를 담았어요. 버터가 녹을 때 국물을 한 모금 드세요.",
    broth: "고소하고 부드러운 맛",
    color: "#d2bd85",
  },
  {
    id: "tantan",
    name: "탄탄멘",
    japanese: "担々麺",
    note: "매콤한 고추기름과 참깨",
    description:
      "볶은 참깨와 고추기름을 풀고 다진 고기를 올렸어요. 매콤한 국물이 언 손을 녹여 줄 거예요.",
    broth: "칼칼하고 진한 맛",
    color: "#e79773",
  },
];

export const fullBowl = 3;
export const freshVisit = () => ({
  phase: "street",
  dish: "shoyu",
  remaining: fullBowl,
});

export function advance(visit, action, dish = visit.dish) {
  if (action === "leave") return freshVisit();
  if (!menu.some((item) => item.id === dish)) return visit;
  switch (visit.phase) {
    case "street":
      return action === "enter"
        ? { phase: "menu", dish, remaining: fullBowl }
        : visit;
    case "menu":
      if (action === "choose") return { ...visit, dish };
      return action === "order" ? { ...visit, phase: "cooking" } : visit;
    case "cooking":
      return action === "serve" ? { ...visit, phase: "served" } : visit;
    case "served":
      if (action !== "eat") return visit;
      return {
        ...visit,
        remaining: visit.remaining - 1,
        phase: visit.remaining === 1 ? "finished" : "served",
      };
    case "finished":
      return action === "again"
        ? { ...visit, phase: "menu", remaining: fullBowl }
        : visit;
    default:
      return visit;
  }
}
