import { emote } from "./emote.js";

/** 박수: five claps in front of the chest, one recorded clap on each, no two at the same pitch. */
export default emote({
  kind: "clap",
  label: "박수",
  icon: "clap",
  did: "박수를 쳤어요.",
  face: { smile: 0.7 },
  sound: { key: "clap", marks: "claps", volume: 0.55, rates: [1, 1.05, 0.96, 1.03, 0.98] },
});
