import contract from "../../shared/contract.json" with { type: "json" };
import { allowed } from "./emote.js";
import { named } from "./words.js";

const clip = contract.clips.guest.wobble;
const { tips } = clip.marks;
/**
 * How the stool goes with the guest on it. It leans `angle` radians at the
 * first swing, to the guest's own left as the clip does, and each swing after
 * is `fade` of the one before to the other side; it stands again by `still`
 * seconds, when the clip has the guest's hand on the counter.
 */
export const ROCK = { angle: 0.085, fade: 0.82, still: 1.25 };
/** A guest in a mouthful is shaken once it is swallowed, if that is within this many seconds. */
const WAIT = 2.8;
/** The swings on which the stool creaks, with the pace of the recording, and the rings the broth makes. */
const CREAKS = [
  [0, 0.9],
  [2, 1.1],
];
const SLOSH = { strength: 1.1, reach: 0.05 };

/** Radians the stool leans `age` seconds into the wobble: positive to the guest's own left. */
export function stoolLean(age) {
  const points = [[0, 0], ...tips.map((at, n) => [at, ROCK.angle * (n % 2 ? -1 : 1) * ROCK.fade ** n]), [ROCK.still, 0]];
  if (age <= 0 || age >= ROCK.still) return 0;
  const next = points.findIndex(([at]) => at > age);
  const [from, a] = points[next - 1];
  const [to, b] = points[next];
  const k = (age - from) / (to - from);
  return a + (b - a) * (0.5 - 0.5 * Math.cos(Math.PI * k));
}

/**
 * 의자 흔들기: a guest on their feet behind a stool shakes it. The guest on it
 * is thrown side to side (`wobble`), the stool leans with them, the broth in
 * their bowl slops from rim to rim and the stool creaks. It costs them
 * nothing: no bite, no time.
 */
export default {
  kind: "shake",
  label: "의자 흔들기",
  icon: "shake",
  offer: "guest",
  clips: { guest: ["wobble"] },
  /** In the ring for a guest on their feet, around a guest on a stool. */
  shown: (view, target) => Boolean(view.me) && view.me.stool === null && target?.stool != null,
  available: (view, target) => allowed("shake", view, target),
  line(event, { myId, names }) {
    if (event.id === myId) return `${named(names, event.to)}의 의자를 흔들었어요.`;
    if (event.to === myId) return `${named(names, event.id)}이 의자를 흔들었어요!`;
    return `${named(names, event.id)}이 ${named(names, event.to)}의 의자를 흔들었어요.`;
  },
  stage(ctx, event) {
    ctx.turn(event.id, event.to, { seconds: clip.duration });
    ctx.settled(event.to, WAIT, () => {
      if (!ctx.seated(event.to)) return;
      ctx.react(event.to, "wobble");
      ctx.note({ rocked: true });
      const stool = ctx.stool(event.to);
      ctx.each(ROCK.still, (age) => stool?.rock(stoolLean(age)), () => stool?.rock(0));
      tips.forEach((second, n) =>
        ctx.after(second, () => ctx.bowl(event.to)?.slosh(n % 2 ? 1 : -1, SLOSH)),
      );
      for (const [tip, rate] of CREAKS)
        ctx.after(tips[tip], () =>
          ctx.sound("stoolCreak", { among: [event.to], part: "seat", volume: 0.6, rate }),
        );
    });
  },
};
