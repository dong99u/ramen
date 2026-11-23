import contract from "../../shared/contract.json" with { type: "json" };
import { allowed } from "./emote.js";

const { bench } = contract.world.play;

/** Where the body of a guest on seat `n` is drawn: on the ground under the seat, facing out. */
export const seatOf = (n) => ({ x: bench.seats[n].at[0], z: bench.seats[n].at[2], yaw: bench.seats[n].yaw });

/**
 * 벤치: the two seats of the bench in the pocket park. For the room a guest
 * on the bench stands in front of their seat (the line, a call and the stools
 * treat them as on their feet); the snapshot's `bench` says which seat they
 * are drawn on. Walking off is getting up.
 */
export default {
  kind: "bench",
  label: "벤치에 앉기",
  icon: "bench",
  offer: "place",
  clips: { guest: ["sit_bench"] },
  did: "벤치에 앉았어요.",
  available: (view, target, pick) => allowed("bench", view, null, { pick }),
  spots(view) {
    const shared = view.cart?.guests?.some((guest) => guest.bench != null) ?? false;
    return bench.seats.map((seat, pick) => ({
      pick,
      at: [seat.at[0], bench.seatHeight + 0.04, seat.at[2]],
      reach: 0.3,
      stand: { x: seat.approach[0], z: seat.approach[2], yaw: seat.yaw },
      status: shared ? "벤치에 한 자리가 비어 있어요." : "벤치가 비어 있어요.",
      detail: "앉아서 쉬어 가세요. 줄을 서 있어도 순서는 그대로예요.",
      off: allowed("bench", view, null, { pick }),
    }));
  },
  /** What the help box reads while the guest sits there and has nothing more pressing. */
  bar: (view) =>
    view.me?.bench == null ? null : { status: "벤치에 앉아 쉬는 중이에요.", detail: "걸어가면 일어나요." },
  mount(ctx) {
    /** By guest id: the seat their body is settled on, and the body it was said to. */
    const drawn = new Map();
    return {
      update({ guests }) {
        const here = new Set();
        for (const guest of guests) {
          const actor = ctx.actorOf(guest.id);
          if (!actor) continue;
          here.add(guest.id);
          const seat = guest.bench ?? null;
          const was = drawn.get(guest.id);
          if (was?.actor === actor && was.seat === seat) continue;
          if (seat !== null || was?.actor === actor) actor.settle(seat === null ? null : { ...seatOf(seat), clip: "sit_bench" });
          drawn.set(guest.id, { actor, seat });
        }
        for (const id of [...drawn.keys()]) if (!here.has(id)) drawn.delete(id);
      },
      dispose() {
        drawn.clear();
      },
    };
  },
  stage(ctx, event) {
    const seat = bench.seats[event.seat];
    if (seat) ctx.soundAt("stool", [seat.at[0], bench.seatHeight, seat.at[2]], { by: event.id, volume: 0.35, rate: 0.85 });
  },
};
