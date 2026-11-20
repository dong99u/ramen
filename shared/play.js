import contract from "./contract.json" with { type: "json" };
import { weatherAt } from "./weather.js";

const { world, clips } = contract;
const ground = ([x, , z]) => Object.freeze({ x, z });

/**
 * Where a guest stands to use each thing in the alley, from `world.play`. A
 * place with several spots is told apart by the input's `pick`.
 */
export const places = Object.freeze({
  vending: [ground(world.play.vending.stand.at)],
  bench: world.play.bench.seats.map((seat) => ground(seat.approach)),
  snowman: [ground(world.play.snowman.build.at)],
});

const clipMs = (name) => Math.round(clips.guest[name].duration * 1000);
/** An emote may be done again once its clip has played out. */
const emote = (clip) => Object.freeze({ cooldownMs: clipMs(clip), perMinute: 10 });

/**
 * Everything a guest can do to the alley or to another guest, by kind. An entry
 * is data and, where the kind changes the room, one pure function.
 *
 *   who         "seated" | "standing"; absent, either
 *   phase       the phases of the visit it may be done in; absent, any
 *   holds       what the guest must have in hand (`guest.hold`)
 *   target      absent, nobody; or
 *                 { guest: true, who?, phase?, holds?, metres?, stools? }
 *                   another guest of the cart. `who` may also be "same": as the
 *                   one who does it, both on stools or both on their feet. Two
 *                   seated guests are within reach `stools` apart, any other
 *                   pair `metres` apart; with neither, the whole cart is.
 *                 { place, metres }
 *                   a name in `places`, or a function of the room's time that
 *                   answers a spot (or null while there is none)
 *   picks       the input's `pick` must be a whole number below this
 *   consent     the target is asked first and it happens when they say yes
 *   secret      with consent: after the yes each of the two picks one of this
 *               many, unseen, and `apply` gets both as `input.picks`
 *   prank       the target may opt out of it (`guest.calm`)
 *   weather     the kind of sky it needs, by the shared weather at the room's time
 *   cooldownMs  how long before the same guest may do it again
 *   perMinute   how many of it one guest may do in a minute
 *   state       what the kind keeps where everyone may see it: each name with
 *               the value it starts at (a number, a string, a boolean or null),
 *               under how long it lasts
 *                 room   the cart's, also while the cart stands empty
 *                 guest  a guest's, for as long as they are at the cart
 *                 seat   a guest's, until they leave the stool
 *                 bowl   a guest's, until their next bowl is set down or they
 *                        leave the stool
 *               The room gives every guest and itself these fields, puts them
 *               back to the start when their time is over, and lists one in the
 *               snapshot whenever it is not at its start.
 *   memory      the same for what only the room may know: never in a snapshot
 *   needs(view) a condition of the kind's own that a page can check as well:
 *               view is { now, actor, target, pick, cart } and it answers a
 *               reason, or nothing. `cart` is the room here and the snapshot on
 *               a page, so it may read only `state` (absent from a snapshot
 *               while at its start) and what a snapshot lists.
 *   guard(room, actor, target, input)
 *               anything else that forbids it and only the room can tell: a
 *               reason, or nothing
 *   auto(room)  for a kind the server starts and no guest can send: who it is
 *               due for right now, as [{ target?, ...input }]. It only reads;
 *               `apply` must leave the room so that it is not due again. There
 *               is nobody who does it, so `who`, `phase` and `holds` say
 *               nothing here; `weather`, `prank` and the conditions of a
 *               `target: { guest: true, who?, phase?, holds? }` hold as for any
 *               kind, and a guest whose socket is closed is passed over.
 *   owner       with auto: the owner does it, so only while he is free, one at a
 *               time, and nothing else of his follows for a moment
 *   apply(room, actor, target, input)
 *               changes the room and answers what everyone hears: nothing or
 *               the numbers of the one `played` event, or a list in which an
 *               entry with a `kind` is another event. No clock but `room.now`.
 */
export const plays = Object.freeze({
  clap: emote("clap"),
  bow: emote("bow"),
  laugh: emote("laugh"),
  rub_hands: emote("rub_hands"),
  highfive: Object.freeze({
    target: Object.freeze({ guest: true, who: "same", metres: 1.6, stools: 1 }),
    consent: true,
    cooldownMs: 3000,
    perMinute: 6,
  }),
});

const poseOf = (guest) => (guest.stool === null ? "standing" : "seated");

/** What about this guest, as they are, a rule does not allow. `of` says whose turn it is to change. */
function unfit(rule, guest, of, other) {
  const need = rule.who === "same" ? poseOf(other) : rule.who;
  if (need && poseOf(guest) !== need) return { reason: "pose", of, need };
  if (rule.phase && !rule.phase.includes(guest.visit.phase))
    return { reason: "phase", of };
  if (rule.holds && guest.hold !== rule.holds)
    return { reason: "hold", of, need: rule.holds };
  return null;
}

function within({ metres, stools }, actor, target) {
  if (stools !== undefined && actor.stool !== null && target.stool !== null)
    return Math.abs(actor.stool - target.stool) <= stools;
  if (metres === undefined) return stools === undefined;
  return Math.hypot(actor.x - target.x, actor.z - target.z) <= metres;
}

const named = (why) => (typeof why === "string" ? { reason: why } : (why ?? null));

/**
 * Why a guest may not do this, as { reason, ... }, or null when the table has
 * nothing against it. It reads guests as the room keeps them and as a snapshot
 * lists them, so a page can ask before it offers: `cart` is the room, or on a
 * page the snapshot. What only the room knows (how often, who is already
 * asked, a kind's own guard) is not in here.
 */
export function whyNot(rule, { now, sky = null, actor, target = null, pick, cart = null }) {
  const mine = unfit(rule, actor, "me");
  if (mine) return mine;
  if (rule.weather && weatherAt(now, sky).kind !== rule.weather)
    return { reason: "weather", need: rule.weather };
  if (rule.picks && !(Number.isInteger(pick) && pick >= 0 && pick < rule.picks))
    return { reason: "pick" };
  const aim = rule.target;
  if (aim?.place) {
    const at =
      typeof aim.place === "function" ? aim.place(now) : places[aim.place][pick ?? 0];
    if (!at) return { reason: "target" };
    if (Math.hypot(actor.x - at.x, actor.z - at.z) > aim.metres)
      return { reason: "far" };
  }
  if (aim?.guest) {
    if (!target || target.id === actor.id) return { reason: "target" };
    if (target.gone) return { reason: "away" };
    const theirs = unfit(aim, target, "them", actor);
    if (theirs) return theirs;
    if (!within(aim, actor, target)) return { reason: "far" };
    if (rule.prank && target.calm) return { reason: "calm" };
  }
  return named(rule.needs?.({ now, actor, target, pick, cart: cart ?? {} }));
}

/**
 * Whether a kind the server starts may happen now, about this guest or about
 * nobody. Nobody does such a kind, so only the sky and what the entry asks of
 * its target are looked at; a guest whose socket is closed would not see it.
 */
export function mayStart(rule, { now, sky = null, target = null }) {
  if (rule.weather && weatherAt(now, sky).kind !== rule.weather) return false;
  if (!target) return !rule.target?.guest;
  if (target.gone || (rule.prank && target.calm)) return false;
  return !rule.target?.guest || unfit(rule.target, target, "them") === null;
}

const lives = ["room", "guest", "seat", "bowl"];
const plain = (value) =>
  value === null || ["number", "string", "boolean"].includes(typeof value);

/**
 * Every field the kinds of a table keep, from their `state` and `memory`:
 * [{ name, start, life, seen }]. Two kinds may name the same field when they
 * say the same about it. A table that says anything else is a mistake in the
 * code, told at once.
 */
export function fieldsOf(table) {
  const fields = new Map();
  for (const [kind, rule] of Object.entries(table))
    for (const seen of [true, false])
      for (const [life, kept] of Object.entries(rule[seen ? "state" : "memory"] ?? {}))
        for (const [name, start] of Object.entries(kept)) {
          const field = { name, start, life, seen };
          const other = fields.get(name);
          const fits =
            lives.includes(life) &&
            plain(start) &&
            (!other ||
              (Object.is(other.start, start) && other.life === life && other.seen === seen));
          if (!fits) throw new Error(`play table: ${kind} cannot keep "${name}" like that`);
          fields.set(name, field);
        }
  return [...fields.values()];
}
