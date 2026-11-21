import contract from "../../shared/contract.json" with { type: "json" };
import { plays, whyNot } from "../../shared/play.js";

const clips = contract.clips.guest;

/**
 * Why the guest cannot do `kind` right now, as { reason, ... }, or null when
 * they can. The table's own answer (`whyNot`, the check the room runs) comes
 * first, then what the page knows of the room's count: a request already out
 * and the kind's cooldown.
 *
 * view { now, sky, me, cart, eating, asking, cooling, rules, kinds, staged }
 *   now      server milliseconds
 *   sky      the pinned weather kind, or null for the shared sky at `now`
 *   me       this guest as the snapshot lists them, or null before the room answers
 *   cart     the snapshot, for a kind whose own condition reads the cart (the
 *            line, a bench seat that is taken)
 *   eating   in a bite: the mouthful has the whole body
 *   asking   a request of this guest waits for its answer
 *   cooling  { [kind]: server ms from which the kind may be done again }
 *   rules    the room's rules (`client.rules`): a place that moves with the clock is asked with them
 *   kinds    the kinds this room takes; absent, every kind of the table
 *   staged   the plays this page put on show lately, each { play, id, to, t }:
 *            for a kind that only one guest does at a time (the cat)
 *
 * `pick` is the choice of a kind that has several (a line to shout, a seat of
 * the bench). `hands` false is for a kind that asks nothing of the guest's
 * body, so a mouthful does not stop it.
 */
export function allowed(kind, view, target = null, { pick, hands = true } = {}) {
  if (!view.me) return { reason: "connecting" };
  if (view.kinds && !view.kinds.includes(kind)) return { reason: "noPlay" };
  if (hands && view.eating) return { reason: "bite" };
  const rule = plays[kind];
  const no = whyNot(rule, {
    now: view.now,
    sky: view.sky ?? null,
    rules: view.rules ?? null,
    actor: view.me,
    target,
    pick,
    cart: view.cart ?? null,
  });
  if (no) return no;
  const wait = (view.cooling?.[kind] ?? 0) - view.now;
  if (wait > 0) return { reason: "tooSoon", wait };
  return rule.consent && view.asking ? { reason: "asking" } : null;
}

/**
 * An emote: a layered clip the guest plays alone, seated or standing, from the
 * row in the greeting panel. `face` is what the face does meanwhile
 * ({ smile, mouth } 0..1). `sound` is { key, marks, volume, rates }: the
 * recording `key` at each of the clip's `marks` (a name in the contract's
 * `marks`), the nth at `rates[n]`.
 */
export function emote({ kind, label, icon, did, face, sound = null }) {
  const clip = clips[kind];
  return {
    kind,
    label,
    icon,
    did,
    offer: "emote",
    available: (view) => allowed(kind, view),
    stage(ctx, event) {
      if (!ctx.perform(event.id, kind, face)) return;
      if (!sound) return;
      clip.marks[sound.marks].forEach((second, n) =>
        ctx.mark(second, sound.marks, () =>
          ctx.sound(sound.key, {
            among: [event.id],
            volume: sound.volume,
            rate: sound.rates[n % sound.rates.length],
          }),
        ),
      );
    },
  };
}
