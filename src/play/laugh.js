import { emote } from "./emote.js";

/** 웃기: leaning back with the hands on the belly, the mouth open for as long as the shoulders shake. */
export default emote({
  kind: "laugh",
  label: "웃기",
  icon: "laugh",
  did: "크게 웃었어요.",
  face: { smile: 1, mouth: 0.55 },
});
