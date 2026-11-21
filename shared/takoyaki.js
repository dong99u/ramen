// 타코야키: the stall in the left pocket. A guest at its customer spot buys a
// boat tray, the vendor turns the balls for a few seconds and hands it over,
// and from then on the guest eats the balls one by one or feeds one to
// another guest who says yes. The tray is the guest's `hold`, like the can,
// so it is one thing in the hand at a time.
import contract from "./contract.json" with { type: "json" };

const stall = contract.world.festival.takoyaki;

export const TAKOYAKI = Object.freeze({
  /** Balls in a tray. The sign says eight for 500円; the alley's trays hold six and cost nothing. */
  balls: 6,
  /** How long the vendor turns the balls before the tray is handed over: the room's `takoyakiMs`, or this. */
  cookMs: 4000,
  /** Metres from the customer spot within which a guest is served. */
  reach: 0.8,
  /** Where a guest stands to buy, facing the stall. */
  customer: Object.freeze({ x: stall.customer.at[0], z: stall.customer.at[2], yaw: stall.customer.yaw }),
  /** Every this many changes of the room, a ball out of a tray that is not fresh is still hot. */
  hotEvery: 3,
});

const cookMs = (rules) => rules.takoyakiMs ?? TAKOYAKI.cookMs;

/** The guest whose tray the vendor is making, or null. Reads the room, and a snapshot on a page. */
export const servingOf = (cart) =>
  [...(cart.guests?.values() ?? [])].find((guest) => guest.trayAt > 0) ?? null;

/** Nothing to eat yet: the tray is still on the griddle. */
const ready = ({ actor }) => (actor.tako > 0 ? null : "cooking");

/**
 * The first ball out of a fresh tray is always hot; after that one in every
 * `hotEvery` changes of the room. Every page reads it off the event.
 */
const hotBall = (room, giver) => giver.tako === TAKOYAKI.balls || room.rev % TAKOYAKI.hotEvery === 0;

/** One ball leaves the tray. The empty tray is gone from the hand. */
function takeBall(room, giver) {
  const hot = hotBall(room, giver);
  giver.tako -= 1;
  if (giver.tako === 0) giver.hold = null;
  return { left: giver.tako, hot };
}

export const takoyakiKinds = {
  /**
   * 타코야키 사기: at the customer spot, with an empty hand, while the vendor
   * is not busy with someone else's tray. The tray is the guest's at once, so
   * nothing else goes into that hand meanwhile; its balls come with
   * `takoyaki_ready`. A guest in the line keeps their place and cannot come.
   */
  takoyaki: {
    who: "standing",
    target: { place: () => TAKOYAKI.customer, metres: TAKOYAKI.reach },
    cooldownMs: 3000,
    state: { guest: { hold: null, tako: 0, trayAt: 0 } },
    needs: ({ actor, cart }) => {
      if (actor.hold) return actor.hold === "tako" ? "tray" : { reason: "full", of: "me" };
      return servingOf(cart) ? "taken" : null;
    },
    apply(room, actor) {
      const until = room.now + cookMs(room.rules);
      Object.assign(actor, { hold: "tako", tako: 0, trayAt: until });
      return { until };
    },
  },
  /**
   * The vendor hands the tray over. For a guest whose socket is closed, when
   * they are back: he keeps it on the counter and makes no other meanwhile.
   * Wherever the guest went in those seconds, the tray reaches their hand.
   */
  takoyaki_ready: {
    auto: (room) =>
      [...room.guests.values()]
        .filter((guest) => guest.trayAt > 0 && room.now >= guest.trayAt)
        .map((target) => ({ target })),
    apply(room, nobody, target) {
      Object.assign(target, { trayAt: 0, tako: TAKOYAKI.balls });
      return { balls: TAKOYAKI.balls };
    },
  },
  /** 한 알 먹기: one ball from the tray in the hand, standing, on a stool, on the bench or in the line. */
  takoyaki_eat: {
    holds: "tako",
    cooldownMs: Math.round(contract.clips.guest.drink.duration * 1000),
    perMinute: 12,
    needs: ready,
    apply: (room, actor) => takeBall(room, actor),
  },
  /**
   * 하나 나눠 주기: one ball fed to another guest, who is asked first. Both on
   * their feet within reach, neighbours on stools, or one standing beside one
   * who sits or waits in the line: someone outside the line can treat a
   * friend who keeps their place in it. It is no prank, so 장난 받지 않기 does
   * not stop it; the limits of any request do.
   */
  takoyaki_share: {
    holds: "tako",
    target: { guest: true, metres: 1.6, stools: 1 },
    consent: true,
    cooldownMs: 3000,
    perMinute: 6,
    needs: ready,
    apply: (room, actor) => takeBall(room, actor),
  },
};
