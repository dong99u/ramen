import contract from "../../shared/contract.json" with { type: "json" };
import { named } from "./words.js";

const clips = contract.clips.owner;
/** His clip by the number of hits the room sends. */
const CLIP = { 1: "rap_once", 2: "rap" };
/** From his line to the start of his clip, for a room that does not say (shared/room-core.js `rapLeadMs`). */
const LEAD_MS = 1500;
/**
 * A guest in a mouthful when the ladle lands flinches once it is swallowed, if
 * that is within this many seconds; after that the moment has passed.
 */
const FLINCH_WAIT = 1.2;
/** The knock to the camera of the guest who is rapped: metres and seconds. */
const KNOCK = { size: 0.03, seconds: 0.4 };
/** Seconds after the last hit that the stars begin to circle, with the twinkle. */
const DIZZY = { after: 0.15, stars: 3, seconds: 1.6 };
/**
 * Centimetres from the middle of the ladle's cup to the crown beyond which a
 * swing has not found the head. On a head that sits still the cup comes down
 * within 3.5 cm; a guest in a mouthful has theirs 6 cm and more from there.
 */
const MISS = 5;
/**
 * Seconds before the first hit from which the head is the ladle's: a sip, a
 * clink or a bow under way is broken off and a stool that had turned turns
 * back, and none of them begins until the ladle has fallen. Longer than a
 * layered clip takes to fade (0.15) and a turn to ease back (0.3), so the
 * head sits where the swing is aimed.
 */
const BRACE = 0.35;
/** Seconds after the last hit that the guest is told what landed. */
const TOLD_AFTER = 0.05;

/**
 * A star struck off the head by one hit: it starts on the crown, 0.12 m under
 * the socket it is placed from, and goes up and to one side as it spins.
 */
const struck = (side) => ({
  seconds: 0.55,
  motion: (age, k) => ({
    x: side * 0.16 * k,
    y: -0.1 + 0.3 * k - 0.16 * k * k,
    z: 0.05 * k,
    spin: age * 16,
    scale: 1.7 * Math.sin(Math.PI * Math.min(1, k * 1.15)) ** 0.5,
  }),
});

/** One of the stars that circle the head afterwards, `n` of `of`. */
const circling = (n, of) => ({
  seconds: DIZZY.seconds,
  motion(age, k) {
    const angle = age * 5.5 + (n / of) * Math.PI * 2;
    return {
      x: Math.cos(angle) * 0.17,
      y: 0.02 + 0.02 * Math.sin(age * 8 + n * 2),
      z: Math.sin(angle) * 0.17,
      spin: age * 7 + n,
      scale: 1.35 * Math.min(1, age * 7) * Math.min(1, (1 - k) * 5),
    };
  },
});

const HITS = { 1: "한 대", 2: "두 대" };

/**
 * 사장님의 국자. The room starts it: he says his line, walks to the guest's
 * stool in `rapLeadMs` and plays `rap` or `rap_once`. At each of the clip's
 * hits the ladle rings on the head, a star flies off it and the camera of the
 * guest it lands on is knocked; the guest flinches from the first one, and
 * stars circle the head after the last. A guest who stood up on his way over
 * dodges all of it, and a swing that does not find the head is only a swing.
 * From just before the first hit the guest's body is held for it: nothing they
 * do with a can, an arm or a bow carries the head out from under the ladle.
 * A slow eater who does as he says, and takes a bite before the ladle has
 * fallen for the last time, is spared what is left of it. What the guest is
 * told is what landed, once it has.
 */
export default {
  kind: "rap",
  label: "국자",
  icon: "ladle",
  offer: "auto",
  clips: { owner: ["rap", "rap_once"], guest: ["flinch_seated"] },
  props: ["fx_star"],
  later: true,
  line(event, { myId, names }) {
    const hits = HITS[event.hits] ?? HITS[2];
    return event.id === myId
      ? `사장님 국자에 ${hits} 맞았어요.`
      : `${named(names, event.id)}이 사장님 국자에 ${hits} 맞았어요.`;
  },
  stage(ctx, event) {
    const name = CLIP[event.hits] ?? CLIP[2];
    const { marks, aim } = clips[name];
    const lead = (ctx.rules.rapLeadMs ?? LEAD_MS) / 1000;
    const first = lead + marks.hits[0];
    const last = lead + marks.hits.at(-1);
    let landed = 0;
    ctx.owner.says("rap");
    if (!ctx.owner.plays(name, { at: lead, to: event.id, aim, marks: marks.hits })) return;
    // He told them to eat. Once they do, he takes the ladle back; a thief is not let off for eating.
    if (event.why === "slow") ctx.each(last - ctx.late, () => ctx.eating(event.id) && (ctx.owner.stops(), true));
    // Nobody sips or clinks their way out from under it. A guest in a mouthful is left to it, as before.
    if (ctx.late < first) ctx.after(first - BRACE - ctx.late, () => ctx.seated(event.id) && ctx.brace(event.id, BRACE));
    marks.hits.forEach((second, n) =>
      ctx.mark(lead + second, "hits", () => {
        if (!ctx.seated(event.id)) return;
        const reach = ctx.owner.reach(event.id);
        ctx.note({ reach });
        // A model without a ladle to measure answers nothing, and the hit counts.
        if (reach && reach.gap > MISS) return;
        landed += 1;
        ctx.sound("ladleRap", { among: [event.id], part: "head", volume: 1, rate: n ? 1.06 : 1 });
        ctx.over(event.id, "fx_star", struck(n % 2 ? -1 : 1));
        if (landed === 1) ctx.react(event.id, "flinch_seated", { wait: FLINCH_WAIT });
        ctx.knock(event.id, KNOCK.size, KNOCK.seconds);
      }),
    );
    ctx.mark(last + DIZZY.after, "dizzy", () => {
      if (!landed || !ctx.seated(event.id)) return;
      ctx.sound("dizzy", { among: [event.id], part: "head", volume: 0.35 });
      for (let n = 0; n < DIZZY.stars; n++) ctx.over(event.id, "fx_star", circling(n, DIZZY.stars));
    });
    ctx.after(last + TOLD_AFTER - ctx.late, () => landed && ctx.report({ ...event, hits: landed }));
  },
};
