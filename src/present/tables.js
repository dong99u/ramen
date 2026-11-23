// The presentation layer as tables. Everything on screen is derived from the
// room snapshot and its events through the functions in this file. Nothing
// here keeps state, so the same snapshot always draws the same cart.
//
// Guest  { id, name, look:{body,scarf,star?}, x, z, yaw, moving, stool, visit:{phase,dish,remaining} }
// Owner  { mode, guestId, dish, until }
// Event  { kind, id, ... }
import contract from "../../shared/contract.json" with { type: "json" };
import { dishById, fullBowl } from "../../shared/dishes.js";
import { bestCart, cartName, freeSeats } from "../../shared/carts.js";
import { LINE } from "../../shared/line.js";
import { playLine } from "../play/index.js";
import { answerRefusal, playRefusal } from "../play/words.js";
import { FULL_LINE, regularLine } from "../regular.js";

const clips = contract.clips;

export const SEATED = (guest) => guest.stool !== null && guest.stool !== undefined;

/** Looping clip for a guest. `pose` is the live pose (`airborne` while a jump has the feet off the floor), `cover` 0..1 under the canopy. */
export function guestBaseClip(guest, pose, cover) {
  if (SEATED(guest)) return "sit_idle";
  if (pose?.airborne) return "jump_air";
  if (pose?.moving) return pose.running ? "run" : "walk";
  return cover > 0.5 ? "idle" : "shiver";
}

/** One-shot clip an event starts on the guest it names. `queue` waits for the running shot. */
export const GUEST_EVENT_CLIP = {
  sat: () => ({ clip: "sit_down" }),
  stood: () => ({ clip: "stand_up" }),
  bite: (event) => ({ clip: event.sip ? "sip" : "eat" }),
  finished: () => ({ clip: "satisfied", queue: true }),
  said: () => ({ clip: "wave", layer: true }),
};

/**
 * Seconds into the eat or sip clip at which things happen. The lengths are the
 * contract's, which tools/check-assets.mjs holds the GLB clips to; the moments
 * inside a clip come from the contract's notes. `slurpSound` is when the slurp
 * recording starts.
 */
export const BITE_TIMING = {
  eat: { duration: clips.guest.eat.duration, dip: 0.5, mouth: 1.2, bowlChanges: 0.85, slurpSound: 1.4, swallow: 2.05 },
  sip: { duration: clips.guest.sip.duration, dip: 0.6, mouth: 1.1, bowlChanges: 1.6, slurpSound: 1.15, swallow: 2.3 },
};

export const CAMERA_BY_PHASE = {
  street: "follow",
  menu: "seat",
  cooking: "seat",
  served: "bowl",
  finished: "seat",
};

/** Which camera mode owns the view. */
export function cameraMode({ started, me, glance, eating = false, sky = false, aim = false }) {
  if (!started || !me) return "portrait";
  // 사격 (festival/shooting.js): over the shooter's shoulder at the shelves, for as long as the round is on.
  if (!SEATED(me) && aim) return "aim";
  // 하늘 보기 (festival/fireworks.js): the guest looks up at the show, from a stool between bites.
  if (!SEATED(me)) return sky ? "sky" : "follow";
  if (glance) return "glance";
  if (sky && !eating) return "sky";
  if (eating && me.visit.phase === "finished") return "bowl";
  return CAMERA_BY_PHASE[me.visit.phase] ?? "seat";
}

/** Clip lengths the owner timeline is built on. The bowl touches the counter half way through serve. */
export const OWNER_CLIPS = {
  plate: 1.6,
  serve: clips.owner.serve.duration,
  serveTouch: clips.owner.serve.duration / 2,
};

/**
 * What the owner is doing with the order he is working on, from the snapshot's
 * owner.mode, the seconds left until owner.until, and how long the walk from
 * the stove to that guest's stool takes.
 *   cook  -> at the stove
 *   plate -> at the stove, toppings going into the bowl
 *   carry -> walking the bowl over
 *   serve -> setting it down (the serve clip, bowl still in his hands)
 *   set   -> the bowl is on the counter, hands coming back
 */
export function ownerStage(owner, secondsLeft, walkSeconds) {
  if (owner.mode === "cooking") {
    if (secondsLeft > OWNER_CLIPS.plate + walkSeconds) return "cook";
    if (secondsLeft > walkSeconds) return "plate";
    return "carry";
  }
  if (owner.mode === "serving") {
    if (secondsLeft > OWNER_CLIPS.serve) return "carry";
    if (secondsLeft > OWNER_CLIPS.serve - OWNER_CLIPS.serveTouch) return "serve";
    return "set";
  }
  return null;
}

/** Per stage: where he stands, whether the bowl is in his hands, the clip he plays. */
export const OWNER_STAGE = {
  cook: { spot: "cook", holds: false, base: "cook" },
  plate: { spot: "cook", holds: true, shot: "plate" },
  carry: { spot: "stool", holds: true },
  serve: { spot: "stool", holds: true, shot: "serve" },
  set: { spot: "stool", holds: false },
};

/**
 * When no order is in hand: where the owner stands and where he looks, per
 * owner.mode. `stool` is in front of the stool of owner.guestId and `stay` is
 * where he is; with `turn` he turns his body to that guest, and `stern` takes
 * the smile off his face.
 */
export const OWNER_MODE = {
  idle: { spot: "idle", look: "nearest" },
  greeting: { spot: "idle", look: "guest" },
  cooking: { spot: "cook", look: null },
  serving: { spot: "idle", look: "guest" },
  rap: { spot: "stool", look: "guest", stern: true },
  scold: { spot: "stay", look: "guest", turn: true, stern: true },
};

/**
 * Where along the counter the owner rests when no order is in his hands.
 * It depends on the guests in the snapshot and nothing else, so every client
 * stands him in the same place. `home` is owner_idle's x and `plaqueX` the x
 * of each dish's plaque on the back wall.
 *
 * For a guest reading the menu he stands beside that guest's line of sight to
 * the plaque in hand, always on the same side of it, so the plaque is never
 * behind his head and he, the plaque and the sample bowl fit a phone held
 * upright. `sight` is how far along that line his head is; he keeps `beside`
 * metres off it and never goes more than `reach` from the stool.
 * For a guest who has finished he stands a step toward home from their stool.
 * He keeps a stool's width away from anyone eating, so his hands stay out of
 * their close-up. With several guests to attend he takes the one nearest home.
 */
const MENU_STAND = { sight: 0.48, beside: 0.28, reach: 0.55 };
const FINISHED_STEP = 0.3;
const REST_SLOTS = [0, -0.7, 0.7, -1.4, 1.4];
const REST_CLEARANCE = 1;

export function ownerRestX(guests, stoolX, home = 0, plaqueX = {}) {
  const seated = guests.filter(SEATED).sort((a, b) => a.stool - b.stool);
  const nearestHome = (spots) =>
    spots.reduce((best, x) => (Math.abs(x - home) < Math.abs(best - home) ? x : best));
  const reading = seated.filter((guest) => guest.visit.phase === "menu");
  if (reading.length)
    return nearestHome(
      reading.map((guest) => {
        const stool = stoolX[guest.stool];
        const side = guest.stool < stoolX.length / 2 ? -1 : 1;
        const plaque = plaqueX[guest.visit.dish] ?? home;
        const step = (plaque - stool) * MENU_STAND.sight + side * MENU_STAND.beside;
        return stool + Math.max(-MENU_STAND.reach, Math.min(MENU_STAND.reach, step));
      }),
    );
  if (!seated.length) return home;
  const eating = seated
    .filter((guest) => guest.visit.phase !== "finished")
    .map((guest) => stoolX[guest.stool]);
  const room = (x) => Math.min(Infinity, ...eating.map((taken) => Math.abs(taken - x)));
  const thanked = seated
    .filter((guest) => guest.visit.phase === "finished")
    .map((guest) => stoolX[guest.stool] + Math.sign(home - stoolX[guest.stool] || 1) * FINISHED_STEP)
    .filter((x) => room(x) >= REST_CLEARANCE);
  if (thanked.length) return nearestHome(thanked);
  let best = home + REST_SLOTS[0];
  for (const slot of REST_SLOTS) {
    if (room(home + slot) >= REST_CLEARANCE) return home + slot;
    if (room(home + slot) > room(best)) best = home + slot;
  }
  return best;
}

/** What stands on the counter (or in the owner's hands) for one guest. */
export function bowlFor(guest, owner, isMe, stage = null) {
  if (!SEATED(guest)) return null;
  const { phase, dish, remaining } = guest.visit;
  if (!dish) return null;
  if (phase === "menu")
    return isMe ? { dish, remaining: fullBowl, place: "sample" } : null;
  if (phase === "cooking") {
    if (owner?.guestId !== guest.id || !stage) return null;
    if (OWNER_STAGE[stage].holds) return { dish, remaining: fullBowl, place: "owner" };
    if (stage === "set") return { dish, remaining: fullBowl, place: "counter" };
    return null;
  }
  if (phase === "served" || phase === "finished")
    return { dish, remaining, place: "counter", lost: guest.lost ?? null };
  return null;
}

const whole = (value, least = 1) => Number.isInteger(value) && value >= least;
/** 이/가, 을/를: the first form follows a final consonant. */
function particle(word, closed, open) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 === 0 ? open : closed;
}
const PLACES = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열"];
const places = (count) => (PLACES[count] ? `${PLACES[count]} 곳` : `${count}곳`);

/**
 * 사장님의 전언: one sentence per `news` topic of shared/room-core.js. Each
 * returns null when the event lacks what the sentence needs.
 */
export const NEWS_LINE = {
  lastGuest({ dish, minutes }) {
    const name = dishById[dish]?.name;
    if (!name || !whole(minutes, 0)) return null;
    return `${minutes === 0 ? "방금 전에" : `${minutes}분 전에`} ${name} 드신 분이 다녀가셨어요.`;
  },
  topDish({ dish }) {
    const name = dishById[dish]?.name;
    return name ? `오늘은 ${name}${particle(name, "이", "가")} 제일 많이 나갔네요.` : null;
  },
  nextFull: ({ cart }) => (whole(cart) ? `${cart}번째 포장마차는 지금 만석이래요.` : null),
  bowls({ count }) {
    if (!whole(count)) return null;
    return count === 1 ? "오늘 밤 골목의 첫 그릇이 나갔어요." : `오늘 밤 골목에서 ${count}그릇 나갔어요.`;
  },
  carts: ({ count }) => (whole(count, 2) ? `오늘 밤 골목에 포장마차가 ${places(count)} 열렸어요.` : null),
  yesterday: ({ count }) => (whole(count) ? `어제는 ${count}그릇 나갔어요.` : null),
  review: ({ text }) => (typeof text === "string" && text ? `‘${text}’ 하셨대요.` : null),
};

/** The owner's sentence for a `news` event, or null for a topic this client has no words for. */
export function ownerNews(event) {
  return Object.hasOwn(NEWS_LINE, event.topic) ? NEWS_LINE[event.topic](event) : null;
}

/** What he says to a sitter the line is waiting on, by the `why` of `asked` and of his `stood`. */
const ASK_LINE = {
  idle: "주문하실 분께 자리 좀 부탁드릴게요.",
  done: "다 드셨으면 자리 좀 내 주세요~",
};
const STOOD_UP_LINE = {
  idle: "죄송해요, 기다리시는 분 먼저 모실게요.",
  done: "감사합니다! 다음 손님 모실게요.",
};

/** 사장님의 국자: what he says as he sets off for the stool, by the `why` of the `rap`. */
const RAP_LINE = {
  slow: "식기 전에 얼른 드세요!",
  done: ASK_LINE.done,
  thief: "남의 그릇에 손대면 안 돼요!",
};

export const OWNER_LINE = {
  rap: (event) => RAP_LINE[event.why] ?? null,
  scold: () => "줄에서 떠들지 마세요!",
  greeted: () => "어서 오세요! 추운데 얼른 앉으세요.",
  greetedFull: () => "어서 오세요! 자리가 다 찼어요. 줄을 서시면 불러 드릴게요.",
  greetedWaiting: () => "어서 오세요! 자리 나면 바로 불러 드릴게요.",
  called: (event) => `${event.name || "손님"} 님, 자리 났어요!`,
  asked: (event) => ASK_LINE[event.why] ?? null,
  stoodUp: (event) => STOOD_UP_LINE[event.why] ?? null,
  ordered: (event) => `네, 금방 해 드릴게요! ${dishById[event.dish]?.name ?? "라멘"} 하나!`,
  served: () => "맛있게 드세요!",
  goodbye: () => "감사합니다, 또 오세요!",
  clearing: () => "치워 드릴게요.",
  news: ownerNews,
  // 단골 도장 (src/regular.js): said by this page to its own guest, in turn with his other lines.
  regular: regularLine,
  stampFull: () => FULL_LINE,
};

/**
 * How the owner speaks. A bubble stays `seconds`; he keeps turned to the guest
 * he speaks to for the time the line takes to say. News is the one line that
 * waits its turn: it is held up to `patience` seconds while another bubble is
 * up or an order is in hand, and dropped after that.
 */
export const OWNER_SPEECH = {
  seconds: { news: 3.5 },
  bubble: 4.2,
  perLetter: 0.075,
  least: 0.9,
  patience: 5,
};

/**
 * Lines about the line. One of these waits until he has finished saying the
 * line before it, up to `OWNER_TURN_PATIENCE` seconds, so a guest who is
 * stood up and the guests who are called for the stools that came free are
 * each spoken to; and a greeting does not cut into one. What he says with his
 * ladle in hand takes its turn with them.
 */
export const OWNER_TURN = { called: true, asked: true, stoodUp: true, rap: true, scold: true };
export const OWNER_TURN_PATIENCE = 9;
/**
 * Seconds a line he says with his ladle in hand (a `stern` row of OWNER_MODE)
 * stands alone: what he has to say to anyone else waits that long, and until
 * the clip is over. The room starts nothing of his own within its `ownerGapMs`
 * of a line; this is the same pause for the lines that answer a guest, which
 * the room does not hold back.
 */
export const OWNER_STERN_GAP = 4;

/** Seconds a line takes to say. */
export function speakingTime(line, seconds = OWNER_SPEECH.bubble) {
  return Math.min(seconds - 0.5, OWNER_SPEECH.least + line.length * OWNER_SPEECH.perLetter);
}

/**
 * 식지 않은 자리: how the owner takes a left bowl away after a `cleared` event.
 * He wipes for `seconds`, standing within `reach` metres of that stool: right
 * at it when nobody sits there, a little aside when the guest who sat down is
 * reading the menu past him. When he had to walk there he still wipes for
 * `least` seconds, and gives up `longest` seconds after the event. The
 * bowl waits for him at most `wait[by]` seconds, is drawn back over the inner
 * edge of the counter in `pull`, goes down behind it in `sink`, and `wash`
 * seconds later a clean bowl lands on the stack. A bowl whose `cleared` never
 * arrives (a guest came back to it) is dropped after `limbo` seconds.
 */
export const CLEARING = {
  seconds: 2.4,
  least: 1.2,
  longest: 4.5,
  reach: { sit: 0.32, owner: 0.06 },
  near: 0.6,
  wait: { sit: 0.9, owner: 1.1 },
  pull: 0.5,
  back: 0.4,
  sink: 0.3,
  drop: 0.3,
  wash: 0.4,
  limbo: 2,
};

/** Where he stands to clear a stool: his rest place, brought within reach of it. `by` is the event's. */
export function clearingX(restX, stoolX, by) {
  const reach = CLEARING.reach[by] ?? CLEARING.reach.owner;
  return Math.max(stoolX - reach, Math.min(stoolX + reach, restX));
}

/** A bowl of the snapshot's `left` list as a BowlSpec, or null for a dish this client cannot draw. */
export function leftBowl(entry) {
  if (!dishById[entry.dish]) return null;
  return {
    dish: entry.dish,
    remaining: entry.remaining,
    place: "left",
    at: entry.at,
    away: Boolean(entry.away),
  };
}

/**
 * The last thread of steam over a left bowl, 0..1 of a noodle lift's steam:
 * thin from the moment it is left, gone after `LEFT_STEAM.seconds`.
 */
export const LEFT_STEAM = { level: 0.5, seconds: 70 };
export function leftSteam(ageMs) {
  const age = Math.max(0, ageMs / 1000);
  return LEFT_STEAM.level * Math.max(0, 1 - age / LEFT_STEAM.seconds);
}

/** Chopsticks laid across a left bowl: a chord `offset` metres toward the guest, turned `yaw` off the counter's edge. */
export const LEFT_STICKS = { offset: 0.038, yaw: 0.14 };

/** The line over a bowl that came from another cart. It names no guest and no cart. */
export function awayCaption(entry, now) {
  const name = dishById[entry.dish]?.name;
  if (!name) return null;
  const minutes = Math.floor(Math.max(0, now - entry.at) / 60000);
  return `다른 포장마차 · ${minutes < 1 ? "방금" : `${minutes}분 전에`} 비운 ${name}`;
}

/** A caption shows while its bowl is within `angle` radians of where the camera looks and `far` metres of it. */
export const CAPTION_GAZE = { angle: 0.3, far: 7 };

/**
 * The stack of washed bowls at the stove end of the counter, on the owner's
 * side between the water jug and the first stool. `cap` bowls are drawn
 * however many the night has seen. It is not drawn in the eating close-up of
 * the guest at that stool, where it would stand in the corner of the picture;
 * it goes and comes back `veil` seconds into the camera's move, while the
 * frame is changing anyway. `at` is metres from that `stool`'s bowl,
 * `nest` how far each bowl stands above the one under it as a share of its
 * height, `drift` how far a bowl sits off the one below. A new bowl comes
 * down from `fall` metres in `land` seconds.
 */
export const STACK = {
  cap: 12,
  stool: 0,
  at: { x: -0.23, z: -0.14 },
  nest: 0.33,
  drift: 0.004,
  fall: 0.07,
  land: 0.16,
  veil: 0.3,
};

/**
 * What the stack shows next: { shown, drop }, the number of bowls and whether
 * the one that makes the difference comes down from above. `shown` is what it
 * shows now, null before it has shown the room's count; `count` is the room's
 * stack; `flying` the bowls the owner has taken that are not on it yet;
 * `awaited` the left bowls gone from the counter whose `cleared` has not come.
 * The first count, a new night and a jump after time away are shown as they
 * are; otherwise each bowl lands on its own. While a bowl is on its way the
 * stack never loses one: on a stalled link a `cleared` can overtake the
 * snapshot that counts its bowl, and the count is then an old one.
 */
export function stackStep(shown, count, flying = 0, awaited = 0) {
  const landed = Math.max(0, count - flying);
  const settled = Math.max(0, landed - awaited);
  if (shown === null || settled > shown + 2) return { shown: settled, drop: false };
  if (landed < shown) return { shown: flying > 0 ? shown : landed, drop: false };
  if (settled > shown) return { shown: shown + 1, drop: true };
  return { shown, drop: false };
}

function hash(n) {
  let x = Math.imul(n + 1, 0x9e3779b1);
  x ^= x >>> 15;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
}

/**
 * The bowls of the stack, bottom first, for a count of washed bowls:
 * { dish, x, z, yaw } with x and z in metres off the stack's centre. Every
 * client draws the same crooked tower for the same count. A full stack keeps
 * its height and its top bowl is the newest one.
 */
export function stackBowls(count, dishIds = Object.keys(dishById)) {
  const shown = Math.max(0, Math.min(STACK.cap, Math.floor(count) || 0));
  const bowls = [];
  let x = 0;
  let z = 0;
  for (let slot = 0; slot < shown; slot++) {
    const index = slot === STACK.cap - 1 ? count - 1 : slot;
    if (slot > 0) {
      x += (hash(slot * 3) - 0.5) * 2 * STACK.drift;
      z += (hash(slot * 3 + 1) - 0.5) * 2 * STACK.drift;
    }
    bowls.push({
      index,
      dish: dishIds[Math.floor(hash(index * 3 + 2) * dishIds.length)],
      x,
      z,
      yaw: hash(slot * 7 + 5) * Math.PI * 2,
    });
  }
  return bowls;
}

/**
 * 포장마차 번호와 등불 줄: what the pill in the top bar shows.
 *   parts  the text, `long` parts are left out on a narrow screen; with a line, the guest count is one of them
 *   lamps  one lantern per cart of this chain: { cart, fill 0..1, mine }, at most `most` of them
 *          around this cart (LAMPS.narrow is what fits a 390 px phone beside the other buttons)
 *   open   carts open in the whole alley tonight, or null
 *   label  the same for a screen reader
 *   pick   the pill opens the cart sheet: there is an alley to choose from, on a server that
 *          moves guests between carts (it is the one that sends `places`)
 * `alley` is the room client's alley view; null offline or on an older server.
 * `waiting` is how many guests of this cart wait for a stool. A lantern is lit
 * by the guests in its cart against the stools, so six guests or twelve are
 * the same full lantern.
 */
export const LAMPS = { most: 6, narrow: 3 };
export function cartPill({
  count,
  status,
  alley = null,
  waiting = 0,
  capacity = contract.world.stoolCount,
  most = LAMPS.most,
}) {
  if (status === "connecting")
    return { parts: [{ text: "골목 ", long: true }, { text: "연결 중" }], lamps: [], open: null, label: "골목 연결 중" };
  const fill = (guests, seats) => Math.max(0, Math.min(1, guests / Math.max(1, seats)));
  if (status === "offline")
    return {
      parts: [{ text: "연결 끊김 · ", long: true }, { text: "혼자 식사" }],
      lamps: [{ cart: 1, fill: fill(count, capacity), mine: true }],
      open: null,
      label: "연결 끊김 · 혼자 식사",
    };
  if (!alley || !whole(alley.cart))
    return {
      parts: [{ text: "골목 손님 ", long: true }, { text: `${count}명` }],
      lamps: [],
      open: null,
      label: `골목 손님 ${count}명`,
    };
  const chain = Array.isArray(alley.chain) ? alley.chain.filter((entry) => whole(entry?.cart)) : [];
  const mine = Math.max(0, chain.findIndex((entry) => entry.cart === alley.cart));
  const from = Math.max(0, Math.min(mine - Math.floor(most / 2), chain.length - most));
  const lamps = chain.slice(from, from + most).map((entry) => ({
    cart: entry.cart,
    fill: fill(entry.guests, alley.capacity ?? capacity),
    mine: entry.cart === alley.cart,
  }));
  const open = whole(alley.open) ? alley.open : null;
  const line = whole(waiting) ? waiting : 0;
  const named = alley.public === true;
  return {
    parts: [
      ...(named ? [{ text: cartName(alley.cart) }] : [{ text: `${alley.cart}번째` }, { text: " 포장마차", long: true }]),
      // Beside the other buttons a 390 px phone has room for one count: with a line, how long it is.
      { text: ` · ${count}명`, long: line > 0 },
      ...(line ? [{ text: ` · 대기 ${line}` }] : []),
    ],
    lamps,
    open,
    pick: chain.length > 0 && whole(alley.places),
    label: [
      named ? cartName(alley.cart) : `${alley.cart}번째 포장마차`,
      `손님 ${count}명`,
      line ? `대기 ${line}명` : null,
      chain.length > 1 ? `이어진 포장마차 ${chain.length}곳` : null,
      open ? `오늘 밤 포장마차 ${open}곳` : null,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

/** What the pill says it does, after what it shows, for a screen reader: the 서버 button beside it opens the sheet. */
export const PICK_CART = "포장마차 고르기";
/** The title of the sheet, and of the button that opens it, among the public carts. */
export const PICK_SERVER = "서버 고르기";

/**
 * 서버 고르기 on the start card: one row per public cart, after the private cart an
 * invite link names, if it names one. `carts` is the list GET /carts answers, null
 * while none has come (or the server cannot be reached); `chosen` is the code the
 * guest picked. The row picked is theirs while they can still go in there, else
 * the one `bestCart` offers.
 *   rows    [{ code, title, text, note, full, picked, best }]
 *   picked  the code "골목으로 들어가기" takes the guest to
 *   note    a line under the list while there is no list to show, or null
 */
export function serverRows({ carts = null, invite = null, chosen = null, fallback = "bambi" }) {
  const list = Array.isArray(carts) ? carts : [];
  const best = invite ?? bestCart(list)?.code ?? null;
  const rows = list.map((cart) => {
    const free = freeSeats(cart);
    const note = cart.full
      ? "가득 참"
      : free
        ? `빈 자리 ${free}`
        : cart.waiting >= cart.lineMax
          ? "줄이 꽉 참"
          : "줄 서기";
    return {
      code: cart.code,
      title: cartName(cart.n),
      text: `손님 ${cart.guests}명 · 대기 ${cart.waiting}명`,
      note,
      full: cart.full,
      best: cart.code === best,
    };
  });
  if (invite) rows.unshift({ code: invite, title: "초대받은 포장마차", text: invite, note: null, full: false, best: true });
  const keep = rows.find((row) => row.code === chosen && !row.full);
  const picked = keep ? chosen : (best ?? chosen ?? invite ?? fallback);
  for (const row of rows) row.picked = row.code === picked;
  const note = carts === null ? "서버 목록을 불러오는 중이에요." : best === null ? "모든 서버가 가득 찼어요. 잠시 뒤에 다시 골라 주세요." : null;
  return { rows, picked, note };
}

/** Told on the start card when the cart the guest picked was full by the time they got to its door. */
export const turnedAway = (code, n) =>
  `${n ? `${cartName(n)}이` : "그 포장마차가"} 가득 찼어요. 다른 곳을 골라 주세요.`;

/**
 * A guest in the line of a public cart hears of another one with a stool free right now:
 * its name, or null. `alley` is the room client's alley view.
 */
export function freeElsewhere(alley) {
  if (alley?.public !== true || !Array.isArray(alley.chain)) return null;
  const stools = alley.capacity ?? contract.world.stoolCount;
  const other = alley.chain.find(
    (entry) => entry.cart !== alley.cart && entry.waiting === 0 && entry.seated < stools && entry.guests < (alley.places ?? Infinity),
  );
  return other ? cartName(other.cart) : null;
}

/**
 * 줄: where one guest stands with the stools, read from the snapshot alone.
 *   call     the stool kept for them, { stool, until, accepted }, or null
 *   place    their number in the line, 0 when they are not in it
 *   stools   the stools the room would let them sit on right now
 *   maySit, mayWait   which of "앉기" and "줄 서기" the room would take
 *   count    guests waiting for a stool, the called ones too: the pill's "대기 N"
 *   waiting  guests in the line itself; "한 그릇 더" is refused while there are any
 *   full     the line has no place left (`most`, the room's lineMax, at most the places it has)
 * An older server sends neither list, and then nobody ever waits.
 */
export function lineOf(state, id, most = LINE.places) {
  const waiting = state?.waiting ?? [];
  const held = state?.held ?? [];
  const call = held.find((hold) => hold.id === id) ?? null;
  const place = waiting.indexOf(id) + 1;
  const open = (state?.stools ?? []).flatMap((holder, stool) =>
    holder === null && !held.some((hold) => hold.stool === stool) ? [stool] : [],
  );
  const stools = call ? [call.stool] : waiting.length ? [] : open;
  const maySit = stools.length > 0;
  return {
    call,
    place,
    stools,
    maySit,
    mayWait: !call && !place && !maySit,
    count: waiting.length + held.length,
    waiting: waiting.length,
    full: waiting.length >= Math.min(most, LINE.places),
  };
}

/**
 * Which of the owner's greetings is for a guest who walks up. The room greets
 * every guest alike; only the snapshot knows whether this one can sit down,
 * has to join the line, or stands in it already.
 */
export function greetingFor(state, id) {
  const line = lineOf(state, id);
  return line.place ? "greetedWaiting" : line.maySit ? "greeted" : "greetedFull";
}

/** What a guest's name tag carries about the line: their number in it, "차례" once called, or null. */
export const CALLED_BADGE = "차례";
export function lineBadge(state, id) {
  const place = (state?.waiting ?? []).indexOf(id) + 1;
  if (place) return String(place);
  return (state?.held ?? []).some((hold) => hold.id === id) ? CALLED_BADGE : null;
}

/** The plate at the head of a guest's name tag: their place in the line, else the ★ of a full stamp card (단골 도장). */
export function nameBadge(state, guest) {
  return lineBadge(state, guest.id) ?? (guest.look?.star ? STAR_BADGE : null);
}
export const STAR_BADGE = "★";

/** Said to a guest in the line who tries to walk off: they stay in their place, and how to leave it. */
export const lineHold = (touch) =>
  touch ? "줄에 서 있어요. 나가려면 줄에서 나가기를 누르세요." : "줄에 서 있어요. 줄에서 나가려면 X를 누르세요.";

/**
 * 포장마차 고르기: the sheet the pill opens, or null when there is no alley to
 * choose from.
 *   rows   one per open cart of this chain: { cart, text, note, mine, full, label }
 *          `note` is what a guest wants to know before walking over
 *   open   "새 포장마차 열기" is offered
 *   leaving  what the guest gives up by going, asked about before they go:
 *          "seat" (a stool, and what is on the counter; `phase` says what), "line" (a place or a call), or null
 * `me` is the viewer's guest, `line` their lineOf().
 */
export const NEW_CART = "새 포장마차 열기";
export function cartSheet({ alley, me = null, line = null }) {
  if (!alley || !whole(alley.cart)) return null;
  const chain = Array.isArray(alley.chain) ? alley.chain.filter((entry) => whole(entry?.cart)) : [];
  if (!chain.length) return null;
  const stools = alley.capacity ?? contract.world.stoolCount;
  const places = whole(alley.places) ? alley.places : Infinity;
  const count = (value) => (whole(value, 0) ? value : 0);
  const named = alley.public === true;
  const rows = chain.map((entry) => {
    const mine = entry.cart === alley.cart;
    const guests = count(entry.guests);
    const waiting = count(entry.waiting);
    const free = waiting ? 0 : Math.max(0, stools - count(entry.seated ?? guests));
    const full = !mine && guests >= places;
    const note = mine ? "지금 여기" : full ? "가득 참" : free ? `빈 자리 ${free}` : null;
    const name = named ? cartName(entry.cart) : `${entry.cart}번째`;
    const text = `${name} · 손님 ${guests}명 · 대기 ${waiting}명`;
    return {
      cart: entry.cart,
      text,
      note,
      mine,
      full,
      label: [named ? name : `${name} 포장마차`, `손님 ${guests}명`, `대기 ${waiting}명`, note].filter(Boolean).join(" · "),
    };
  });
  const leaving = me && SEATED(me) ? "seat" : line && (line.call || line.place) ? "line" : null;
  return {
    rows,
    title: named ? PICK_SERVER : PICK_CART,
    named,
    open: !named && alley.canOpen === true,
    leaving,
    phase: leaving === "seat" ? me.visit.phase : null,
  };
}

/** The question a guest who would give something up is asked before moving. `cart` is null for a new cart. */
export function confirmMove({ cart, leaving, phase = null, named = false }) {
  // 호점 ends in a consonant and takes 으로; a 포장마차 takes 로.
  const where = !whole(cart) ? "새 포장마차로" : named ? `${cartName(cart)}으로` : `${cart}번째 포장마차로`;
  if (leaving === "line") return `줄에서 나와 ${where} 갈까요? 지금 순서는 없어져요.`;
  const loss =
    phase === "cooking"
      ? " 주문한 라멘은 취소돼요."
      : phase === "served"
        ? " 먹던 라멘은 두고 가요."
        : "";
  return `자리에서 일어나 ${where} 갈까요?${loss}`;
}

/** The recorded voice for a rap, by its `why`. */
const RAP_VOICE = { slow: "eatUp", done: "makeRoom", thief: "handsOff" };

/**
 * The recorded voice for each owner line: a key of the audio files, or a
 * function of the event for a line that depends on it. A line with no
 * recording is a bubble only.
 */
export const OWNER_VOICE = {
  greeted: "welcome",
  ordered: "ordered",
  served: "enjoy",
  goodbye: "goodbye",
  clearing: "clearing",
  asked: (event) => (event.why === "idle" ? "seatPlease" : event.why === "done" ? "makeRoom" : null),
  rap: (event) => RAP_VOICE[event.why] ?? null,
  scold: () => "hush",
};

/** The audio key of an owner line, or null. `event` is the one the line was said for. */
export function ownerVoice(kind, event = {}) {
  const voice = OWNER_VOICE[kind];
  return (typeof voice === "function" ? voice(event) : voice) ?? null;
}

/**
 * The guest's own footsteps at a run against a walk: how much louder, and the
 * pace of the recording. A run's stride is longer, not quicker, than the
 * hurried walk the walking speed makes of the walk clip, so the pace is set by
 * ear and not by the feet.
 */
export const RUN_STEPS = { level: 1.35, rate: 1.85 };

/**
 * Loop levels for the ambience bed.
 * cover 0..1 under the canopy, cooking 0..1, distances in metres, walking true
 * while the listener's own avatar is walking, running while it runs. `stride`
 * is the rate the walk or run clip plays at.
 */
export function ambience({ cover, cooking, stoveDistance, kettleDistance, walking, running = false, stride = 1 }) {
  const near = (distance, spread) => 1 / (1 + (distance * distance) / spread);
  const steps = walking ? 0.5 - 0.15 * cover : 0;
  return {
    rain: 0.64 - 0.54 * cover,
    roof: 0.42 * cover,
    boil: (0.05 + 0.5 * cooking) * near(stoveDistance, 6),
    kettle: 0.2 * near(kettleDistance, 2.5),
    steps: running ? steps * RUN_STEPS.level : steps,
    stepRate: running ? stride * RUN_STEPS.rate : stride,
  };
}

/** What one footfall throws up from the wet ground: the ring's radius in metres, its seconds, and the height of the spray. */
export const FOOT_SPLASH = {
  walk: { radius: 0.13, life: 0.42, spray: 0 },
  run: { radius: 0.3, life: 0.6, spray: 0.26 },
};

/**
 * The splash of one footfall, or null where the step lands dry under the
 * canopy. `cover` is 0..1 under the canopy and `snow` 0..1 how much snow lies:
 * lying snow takes most of the water out of a step.
 */
export function footSplash({ running, cover, snow = 0 }) {
  if (cover > 0.5) return null;
  return { ...(running ? FOOT_SPLASH.run : FOOT_SPLASH.walk), level: 1 - 0.75 * Math.min(1, Math.max(0, snow)) };
}

/** Camera modes in which the local guest's own body is not drawn. */
export const FIRST_PERSON = { seat: true, bowl: true, glance: true, sky: true };

const key = (label, hint) => ({ label, hint });

/**
 * 후기 남기기: offered in the help box of a guest who has just emptied a bowl here,
 * until they put a review up for it (`reviewed`, the bowls they had then). From
 * the second bowl it says how many and stands out; `lead` is the part a phone
 * leaves out.
 */
function reviewAction(me, reviewed) {
  const bowls = me.bowls ?? 0;
  if (bowls < 1 || reviewed === bowls) return [];
  const action = { id: "review", ...key("후기 남기기", "R") };
  return [bowls >= 2 ? { ...action, lead: `오늘 ${bowls}그릇째 · `, festive: true } : action];
}

/** How to walk and run, read under the help box's status out in the alley: with keys, and with the touch stick. */
const WALK_HINT = {
  keys: "WASD · 방향키 · 화면을 눌러 이동 · Shift 달리기",
  touch: "화면을 눌러 이동 · 스틱을 끝까지 밀면 달려요",
};

const NO_LINE = { call: null, place: 0, mayWait: false, count: 0, waiting: 0, full: false };
/** Metres from the cart beyond which a guest is still out in the alley. */
const FAR = 7;

/**
 * The help box: what the guest is doing and the keys that do the next thing,
 * in the corner like a game's help text. Returns { status, detail, actions[], call? }.
 * view: { me, dish, nearStool, cartDistance, autoWalking, eating, glance, neighbours, queueAhead,
 *         ownerStage, line, callSeconds, asked, touch, reviewed }
 * `touch` is true where the guest walks with the on-screen stick.
 * ownerStage is set only while the owner works on this guest's order. `line` is
 * the guest's lineOf(), `callSeconds` what is left of their call. `asked` is
 * { why, seconds } once the owner has asked this sitter for the stool: while
 * the ask stands, the seconds count down in the button that answers him, as a
 * call's do. The room forgets an ask without a word when nobody waits any more.
 *
 * A guest on their feet reads one of five boxes, in this order:
 *   called      "자리로 가기" with the seconds left, the one primary button; `call` marks the box
 *   in the line "대기 N번째" and "줄에서 나가기"
 *   no stool    the line is the way in: its back has the prompt "줄 서기" (play/focus.js)
 *   at a stool  the stool has the prompt "앉기"
 *   otherwise   "포장마차로 걸어가기"
 * Sitting down and joining the line are the prompts' in the world, not the box's.
 * An action with `seconds` shows them counting down; the HUD redraws only that number.
 * `idle` marks the box that has nothing better to say than how to walk.
 */
export function actionBar(view) {
  const { me } = view;
  if (!me) return { status: "골목에 들어서는 중…", detail: "", actions: [] };
  const phase = me.visit.phase;
  const asked =
    view.asked?.seconds > 0 && view.line?.waiting > 0 && ASKED_PHASE[view.asked.why] === phase
      ? { seconds: view.asked.seconds }
      : null;
  const dish = me.visit.dish ? dishById[me.visit.dish] : null;
  const glance = view.neighbours
    ? [
        {
          id: "glance",
          ...key(
            !view.glance ? "옆자리 보기" : view.moreSides ? "반대쪽 보기" : "내 자리 보기",
            "Q",
          ),
          pressed: Boolean(view.glance),
        },
      ]
    : [];
  if (!SEATED(me)) {
    const line = view.line ?? NO_LINE;
    const walk = {
      id: "walk",
      ...key(view.autoWalking ? "멈추기" : "포장마차로 걸어가기", "F"),
      pressed: view.autoWalking,
    };
    const stroll = view.cartDistance > FAR ? [walk] : [];
    if (line.call)
      return {
        status: line.call.accepted
          ? `${line.call.stool + 1}번 자리를 맡아 두었어요.`
          : `자리가 났어요! ${line.call.stool + 1}번 자리`,
        detail: line.call.accepted
          ? "시간 안에 앉지 않으면 순서가 지나가요."
          : "시간 안에 누르지 않으면 순서가 지나가요.",
        call: true,
        actions: [
          {
            id: "accept",
            ...key("자리로 가기", "E"),
            primary: true,
            seconds: Math.max(0, view.callSeconds ?? 0),
            pressed: Boolean(line.call.accepted && view.autoWalking),
          },
          { id: "unwait", ...key("양보하기", "X") },
        ],
      };
    if (line.place)
      return {
        status: `대기 ${line.place}번째`,
        detail: view.elsewhere
          ? `${view.elsewhere}에 빈 자리가 있어요 · 위쪽 서버 버튼으로 옮길 수 있어요`
          : view.touch
          ? "자리가 나면 불러 드려요. 줄에서는 제자리에 서 있어요."
          : "자리가 나면 불러 드려요. 줄에서는 제자리에 서 있어요 · X 줄에서 나가기",
        actions: [{ id: "unwait", ...key("줄에서 나가기", "X") }],
      };
    if (line.mayWait && line.full)
      return {
        status: `줄이 꽉 찼어요 · 대기 ${line.count}명`,
        detail: "다른 포장마차를 골라 보세요.",
        actions: stroll,
      };
    if (line.mayWait)
      return {
        status: line.count ? `자리가 없어요 · 대기 ${line.count}명` : "자리가 모두 찼어요.",
        detail: view.touch ? "줄 끝의 줄 서기를 누르면 자리가 날 때 불러 드려요." : "줄 끝에서 E를 누르면 자리가 날 때 불러 드려요.",
        actions: [{ ...walk, primary: true }],
      };
    if (view.nearStool !== null && view.nearStool !== undefined)
      return {
        status: "빈 자리가 있어요.",
        detail: view.touch ? `${view.nearStool + 1}번 자리 · 의자 위의 앉기를 누르세요` : `${view.nearStool + 1}번 자리 · E를 누르면 앉아요`,
        actions: [],
      };
    return {
      status: view.cartDistance > FAR ? "저 앞 불빛이 라멘 포장마차예요." : "포장마차 앞이에요. 빈 자리로 가 보세요.",
      detail: view.touch ? WALK_HINT.touch : WALK_HINT.keys,
      actions: [{ ...walk, primary: true }],
      idle: true,
    };
  }
  if (phase === "menu")
    return {
      status: dish ? `${dish.name} · ${dish.price}원` : "메뉴판에서 라멘을 골라 보세요.",
      detail: asked ? ASKED_BAR.idle : dish ? dish.note : "나무 메뉴판을 누르거나 ◀ ▶ 로 고를 수 있어요.",
      actions: [
        { id: "prev", ...key("◀", "←"), label: "이전 라멘", glyph: "◀" },
        { id: "next", ...key("▶", "→"), label: "다음 라멘", glyph: "▶" },
        { id: "order", ...key("주문하기", "Enter"), primary: true, disabled: !dish, ...asked },
        ...glance,
        { id: "stand", ...key("일어서기", "X") },
      ],
    };
  if (phase === "cooking") {
    const name = dish?.name ?? "라멘";
    if (view.ownerStage === "plate")
      return { status: `사장님이 ${name}을 그릇에 담고 있어요.`, detail: "거의 다 됐어요.", actions: glance };
    if (["carry", "serve", "set"].includes(view.ownerStage))
      return { status: `사장님이 ${name}을 내오고 있어요.`, detail: "뜨거우니 조심하세요.", actions: glance };
    return {
      status:
        view.queueAhead > 0
          ? `앞 손님 ${view.queueAhead}명의 라멘을 만들고 있어요.`
          : `사장님이 ${name}을 만들고 있어요.`,
      detail: "면 삶는 소리가 들려요.",
      actions: glance,
    };
  }
  if (phase === "served")
    return {
      status: dish?.name ?? "라멘",
      detail: `남은 ${me.visit.remaining}입`,
      remaining: me.visit.remaining,
      actions: [
        {
          id: "eat",
          ...key(
            view.eating
              ? "맛보는 중…"
              : me.visit.remaining === 1
                ? "국물까지 마시기"
                : "한입 먹기",
            "Space",
          ),
          primary: true,
          disabled: view.eating,
        },
        ...glance,
      ],
    };
  if (phase === "finished" && view.eating)
    return {
      status: dish?.name ?? "라멘",
      detail: "국물까지 마시는 중…",
      remaining: 0,
      actions: [],
    };
  if (phase === "finished" && view.line?.waiting > 0)
    return {
      status: "잘 먹었습니다.",
      detail: asked ? ASKED_BAR.done : REFUSAL.waiting,
      remaining: 0,
      actions: [...glance, ...reviewAction(me, view.reviewed), { id: "stand", ...key("일어서기", "X"), primary: true, ...asked }],
    };
  if (phase === "finished")
    return {
      status: "잘 먹었습니다.",
      detail: `${dish?.name ?? "라멘"} 한 그릇을 비웠어요.`,
      remaining: 0,
      actions: [
        { id: "again", ...key("한 그릇 더", "Enter"), primary: true },
        ...reviewAction(me, view.reviewed),
        ...glance,
        { id: "stand", ...key("일어서기", "X") },
      ],
    };
  return { status: "", detail: "", actions: [] };
}

/** The phase a sitter is asked for the stool in, by the `why` of `asked`, and what their bar says meanwhile. */
const ASKED_PHASE = { idle: "menu", done: "finished" };
const ASKED_BAR = {
  idle: "기다리는 손님이 있어요. 시간 안에 주문해 주세요.",
  done: "기다리는 손님이 있어요. 곧 자리를 내어 드려요.",
};

/** What the guest is told when the room turns an action down, by the refusal's reason. */
export const REFUSAL = {
  full: "지금은 빈 자리가 없어요.",
  far: "자리에 조금 더 가까이 가 주세요.",
  connecting: "골목에 연결하는 중이에요. 잠시만요.",
  free: "빈 자리가 있어요. 바로 앉으세요.",
  already: "이미 줄에 서 있어요.",
  lineFull: "줄이 꽉 찼어요. 다른 포장마차를 골라 보세요.",
  notWaiting: "지금은 줄에 서 있지 않아요.",
  notCalled: "아직 차례가 아니에요.",
  waiting: "기다리는 손님이 있어 한 그릇 더는 어려워요.",
  offline: "혼자 식사 중이라 다른 포장마차로 갈 수 없어요.",
};

/** A sit the line forbids, by how the guest came to ask: they pressed sit, or came back to a stool they had. */
const LINE_FIRST = "기다리는 손님이 먼저예요. 줄을 서 주세요.";
const LINE_SINCE = "자리를 비운 사이에 줄이 생겼어요. 줄을 서면 차례에 불러 드려요.";
const FULL_SINCE = "자리를 비운 사이에 자리가 다 찼어요. 줄을 서면 자리가 날 때 불러 드려요.";

/** The cart chooser's own refusals; a reason it does not name reads as in REFUSAL. */
const GO_REFUSAL = {
  full: "그 포장마차는 손님이 가득 찼어요.",
  gone: "그 포장마차는 방금 문을 닫았어요.",
  here: "지금 계신 포장마차예요.",
  free: "이 포장마차에 빈 자리가 있어요. 여기 앉으세요.",
  tooSoon: "방금 옮기셨어요. 잠시 뒤에 다시 골라 주세요.",
};

/**
 * The sentence for a `refused` event, or null when there is nothing to say:
 * the help box never offers what `phase` forbids, and a second press of "자리로 가기"
 * that reaches the room after the first is not news.
 */
export function refusal(event) {
  const { action, reason } = event;
  if (action === "play") return playRefusal(event);
  if (action === "answer") return answerRefusal(event);
  if (action === "line") return tooFast(event.wait);
  if (action === "accept" && reason === "already") return null;
  if (action === "go") return GO_REFUSAL[reason] ?? REFUSAL[reason] ?? null;
  if (action === "note") return noteRefusal(event);
  if (action === "firework") return FIREWORK_REFUSAL[reason] ?? null;
  if (action === "sit" && reason === "full") {
    if (event.returning) return event.ahead > 0 ? LINE_SINCE : FULL_SINCE;
    return event.ahead > 0 ? LINE_FIRST : REFUSAL.full;
  }
  return REFUSAL[reason] ?? null;
}

/** 후기와 소원: told to the guest whose note went up, by its board. */
const NOTED = { review: "후기를 붙였어요. 다음 손님이 읽을 거예요.", ema: "소원을 걸었어요." };

/** Told to a guest whose note the room would not put up, by the reason. */
export function noteRefusal({ reason, wait }) {
  if (reason === "tooSoon") return `쪽지는 3분에 한 장이에요. ${Math.max(1, Math.ceil((wait ?? 0) / 60000))}분 뒤에 다시 남겨 주세요.`;
  return NOTE_REFUSAL[reason] ?? null;
}
const NOTE_REFUSAL = {
  noBowl: "이 포장마차에서 한 그릇을 다 비우면 후기를 남길 수 있어요.",
  tooMany: "오늘 밤에는 쪽지를 여섯 장 남기셨어요. 내일 또 남겨 주세요.",
  offline: "혼자 있는 방에서는 쪽지를 남길 수 없어요.",
  connecting: REFUSAL.connecting,
};

/** 불꽃놀이: told to a guest whose firework the room would not launch, by the reason. */
const FIREWORK_REFUSAL = {
  again: "이번 불꽃놀이에는 이미 한 발 쐈어요. 다음 불꽃놀이에 또 쏘세요.",
  noShow: "불꽃놀이가 하는 동안에만 쏠 수 있어요.",
  offline: "혼자 있는 방에서는 불꽃을 쏠 수 없어요.",
  connecting: REFUSAL.connecting,
};

/** Told to the guest whose call ran out, by the `why` of `unwaited`. */
const UNWAITED = {
  self: "줄에서 나왔어요.",
  expired: "시간 안에 누르지 않아 순서가 지나갔어요. 다시 줄을 설 수 있어요.",
  late: "시간 안에 앉지 못해 순서가 지나갔어요. 다시 줄을 설 수 있어요.",
};

/** Read out to the sitter the owner has asked for the stool: what happens, and in how long. Their bar counts the seconds. */
const ASKED = {
  idle: (seconds) => `기다리는 손님이 있어요. ${seconds}초 안에 주문하지 않으면 자리를 내어 드려요.`,
  done: (seconds) => `기다리는 손님이 있어요. ${seconds}초 뒤에 자리를 내어 드려요.`,
};
const secondsUntil = (event) => Math.max(1, Math.round((event.until - event.t) / 1000));

/** Told to a guest who typed faster than the cart listens. `waitMs` is how long the room asks them to wait. */
export const tooFast = (waitMs) =>
  `말이 너무 빨라요. ${Math.max(1, Math.ceil(waitMs / 1000))}초 뒤에 다시 말해 주세요.`;

/** Told to the viewer who chose not to hear a guest for the rest of the visit. */
export const hushed = (name) => `${name || "손님"} 님의 말을 숨겼어요.`;

/** Told to a guest who sits where another guest's bowl still stood. */
export const WARM_SEAT = "아직 따뜻한 자리예요.";

/** Line for the live region and the event feed. `names` maps guest id to name. */
export function announce(event, { myId, names }) {
  const mine = event.id === myId;
  const who = mine ? "내가" : `${names.get(event.id) ?? "손님"} 님이`;
  const dish = dishById[event.dish]?.name;
  switch (event.kind) {
    case "joined":
      return mine ? null : `${names.get(event.id) ?? "손님"} 님이 골목에 들어왔어요.`;
    case "left":
      return mine ? null : `${event.name ?? names.get(event.id) ?? "손님"} 님이 골목을 떠났어요.`;
    case "sat":
      return `${who} ${event.stool + 1}번 자리에 앉았어요.`;
    case "stood":
      if (event.by !== "owner") return `${who} 자리에서 일어났어요.`;
      return mine
        ? "기다리는 손님께 자리를 내어 드렸어요. 다시 줄을 설 수 있어요."
        : `${names.get(event.id) ?? "손님"} 님이 기다리는 손님께 자리를 내어 주었어요.`;
    case "waited":
      return mine
        ? `줄을 섰어요. 대기 ${event.place}번째예요.`
        : `${names.get(event.id) ?? "손님"} 님이 줄을 섰어요.`;
    case "called":
      return mine ? `자리가 났어요! ${secondsUntil(event)}초 안에 자리로 가기를 눌러 주세요.` : null;
    case "accepted":
      return mine ? `${event.stool + 1}번 자리를 맡아 두었어요. ${secondsUntil(event)}초 안에 앉아 주세요.` : null;
    case "unwaited":
      return mine ? (UNWAITED[event.why] ?? null) : null;
    case "asked":
      return mine ? (ASKED[event.why]?.(secondsUntil(event)) ?? null) : null;
    case "went":
      return mine && whole(event.cart) ? `${event.cart}번째 포장마차로 옮겼어요.` : null;
    case "greeted":
      return mine ? "사장님: " + (OWNER_LINE[event.greeting] ?? OWNER_LINE.greeted)() : null;
    case "ordered":
      return `${who} ${dish ?? "라멘"}을 주문했어요.`;
    case "cooking":
      return mine ? `사장님이 ${dish ?? "라멘"}을 만들기 시작했어요.` : null;
    case "served":
      return mine ? "라멘이 나왔어요. " + OWNER_LINE.served() : `${names.get(event.id) ?? "손님"} 님의 ${dish ?? "라멘"}이 나왔어요.`;
    case "bite":
      return mine ? `남은 ${event.remaining}입` : null;
    case "finished":
      return `${who} 한 그릇을 비웠어요.`;
    case "said":
      return event.text ? `${mine ? "나" : (names.get(event.id) ?? "손님")}: ${event.text}` : null;
    case "refused":
      return mine ? refusal(event) : null;
    case "played":
    case "requested":
    case "declined":
      return playLine(event, { myId, names });
    case "noted":
      return mine ? (NOTED[event.board] ?? null) : null;
    case "moved":
      if (!mine) return null;
      return `손님이 가득 차서 ${whole(event.cart) ? `${event.cart}번째` : "옆"} 포장마차로 안내했어요.`;
    case "cleared":
      if (event.by === "sit") return mine && !event.away ? WARM_SEAT : null;
      return `사장님이 ${event.stool + 1}번 자리의 그릇을 치웠어요.`;
    default:
      return null;
  }
}
