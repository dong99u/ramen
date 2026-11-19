import { dishIds, fullBowl } from "./dishes.js";

export const phases = ["street", "menu", "cooking", "served", "finished"];
export const seatedPhases = ["menu", "cooking", "served", "finished"];

export const freshVisit = (dish = dishIds[0]) => ({
  phase: "street",
  dish,
  remaining: fullBowl,
});

const stand = (visit) => freshVisit(visit.dish);

function bite(visit) {
  const remaining = visit.remaining - 1;
  return { ...visit, remaining, phase: remaining > 0 ? "served" : "finished" };
}

const transitions = {
  street: {
    sit: (visit) => ({ ...visit, phase: "menu", remaining: fullBowl }),
  },
  menu: {
    choose: (visit, dish) => ({ ...visit, dish }),
    order: (visit) => ({ ...visit, phase: "cooking", remaining: fullBowl }),
    stand,
  },
  cooking: {
    serve: (visit) => ({ ...visit, phase: "served", remaining: fullBowl }),
    stand,
  },
  served: { eat: bite, stand },
  finished: {
    again: (visit) => ({ ...visit, phase: "menu", remaining: fullBowl }),
    stand,
  },
};

export function can(visit, action, dish) {
  if (!Object.hasOwn(transitions[visit.phase] ?? {}, action)) return false;
  return action !== "choose" || dishIds.includes(dish);
}

export function advance(visit, action, dish) {
  return can(visit, action, dish)
    ? transitions[visit.phase][action](visit, dish)
    : visit;
}

export const nextBiteIsSip = (visit) =>
  visit.phase === "served" && visit.remaining === 1;

const remainingRange = {
  street: [fullBowl, fullBowl],
  menu: [fullBowl, fullBowl],
  cooking: [fullBowl, fullBowl],
  served: [1, fullBowl],
  finished: [0, 0],
};

export function readVisit(value) {
  if (!value || typeof value !== "object") return null;
  const { phase, dish, remaining } = value;
  if (!phases.includes(phase) || !dishIds.includes(dish)) return null;
  const [low, high] = remainingRange[phase];
  if (!Number.isInteger(remaining) || remaining < low || remaining > high)
    return null;
  return { phase, dish, remaining };
}
