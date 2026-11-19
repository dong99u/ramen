// The presentation layer as tables. Everything on screen is derived from the
// room snapshot and its events through the functions in this file. Nothing
// here keeps state, so the same snapshot always draws the same cart.
//
// Guest  { id, name, look:{body,scarf}, x, z, yaw, moving, stool, visit:{phase,dish,remaining} }
// Owner  { mode, guestId, dish, until }
// Event  { kind, id, ... }
import { dishById, fullBowl } from "../../shared/dishes.js";

export const SEATED = (guest) => guest.stool !== null && guest.stool !== undefined;

/** Looping clip for a guest. `pose` is the live pose, `cover` 0..1 under the canopy. */
export function guestBaseClip(guest, pose, cover) {
  if (SEATED(guest)) return "sit_idle";
  if (pose?.moving) return "walk";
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

/** Seconds into the eat or sip clip at which things happen, from contract.clips notes. */
export const BITE_TIMING = {
  eat: { duration: 2.6, dip: 0.5, mouth: 1.2, bowlChanges: 0.85, slurp: 1.1, swallow: 2.05 },
  sip: { duration: 3.0, dip: 0.6, mouth: 1.1, bowlChanges: 1.6, slurp: 1.15, swallow: 2.3 },
};

export const CAMERA_BY_PHASE = {
  street: "follow",
  menu: "seat",
  cooking: "seat",
  served: "bowl",
  finished: "seat",
};

/** Which camera mode owns the view. */
export function cameraMode({ started, me, glance, eating = false }) {
  if (!started || !me) return "portrait";
  if (!SEATED(me)) return "follow";
  if (glance) return "glance";
  if (eating && me.visit.phase === "finished") return "bowl";
  return CAMERA_BY_PHASE[me.visit.phase] ?? "seat";
}

/** Clip lengths the owner timeline is built on, from contract.clips.owner. */
export const OWNER_CLIPS = { plate: 1.6, serve: 2.0, serveTouch: 1.0 };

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

/** When no order is in hand: where the owner stands and where he looks, per owner.mode. */
export const OWNER_MODE = {
  idle: { spot: "idle", look: "nearest" },
  greeting: { spot: "idle", look: "guest" },
  cooking: { spot: "cook", look: null },
  serving: { spot: "idle", look: "guest" },
};

/**
 * Where along the counter the owner rests when no order is in his hands.
 * He stands off to the side of a guest who is reading the menu, far enough
 * that his head is clear of all five plaques from that guest's stool, and he
 * keeps a stool's width away from anyone with a bowl so his hands stay out of
 * their close-up. `current` is where he rests now; he only moves when he must.
 */
const MENU_SIDESTEP = [0.18, -0.18, -0.53, 0.53, 0.18, -0.18];
const REST_SLOTS = [0, -0.7, 0.7, -1.4, 1.4];
const REST_CLEARANCE = 1;

export function ownerRestX(guests, stoolX, current) {
  const seated = guests.filter(SEATED);
  const reading = seated.filter((guest) => guest.visit.phase === "menu");
  if (reading.length) {
    const spots = reading.map((guest) => stoolX[guest.stool] + MENU_SIDESTEP[guest.stool]);
    return spots.reduce((best, x) => (Math.abs(x - current) < Math.abs(best - current) ? x : best));
  }
  if (!seated.length) return 0;
  const busy = seated.map((guest) => stoolX[guest.stool]);
  const room = (x) => Math.min(Infinity, ...busy.map((taken) => Math.abs(taken - x)));
  if (room(current) >= REST_CLEARANCE) return current;
  let best = REST_SLOTS[0];
  for (const slot of REST_SLOTS) {
    if (room(slot) >= REST_CLEARANCE) return slot;
    if (room(slot) > room(best)) best = slot;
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
    return { dish, remaining, place: "counter" };
  return null;
}

export const OWNER_LINE = {
  greeted: () => "어서 오세요! 추운데 얼른 앉으세요.",
  ordered: (event) => `네, 금방 해 드릴게요! ${dishById[event.dish]?.name ?? "라멘"} 하나!`,
  served: () => "맛있게 드세요!",
  goodbye: () => "감사합니다, 또 오세요!",
};

/** The recorded voice for each owner line. */
export const OWNER_VOICE = {
  greeted: "welcome",
  ordered: "ordered",
  served: "enjoy",
  goodbye: "goodbye",
};

/**
 * Loop levels for the ambience bed.
 * cover 0..1 under the canopy, cooking 0..1, distances in metres, walking true
 * while the listener's own avatar is walking.
 */
export function ambience({ cover, cooking, stoveDistance, kettleDistance, walking }) {
  const near = (distance, spread) => 1 / (1 + (distance * distance) / spread);
  return {
    rain: 0.64 - 0.54 * cover,
    roof: 0.42 * cover,
    boil: (0.05 + 0.5 * cooking) * near(stoveDistance, 6),
    kettle: 0.2 * near(kettleDistance, 2.5),
    steps: walking ? 0.5 - 0.15 * cover : 0,
  };
}

/** Camera modes in which the local guest's own body is not drawn. */
export const FIRST_PERSON = { seat: true, bowl: true, glance: true };

const key = (label, hint) => ({ label, hint });

/**
 * The contextual action bar. Returns { status, detail, actions[] }.
 * view: { me, dish, nearStool, cartDistance, autoWalking, eating, glance, neighbours, queueAhead }
 */
export function actionBar(view) {
  const { me } = view;
  if (!me) return { status: "골목에 들어서는 중…", detail: "", actions: [] };
  const phase = me.visit.phase;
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
    if (view.nearStool !== null && view.nearStool !== undefined)
      return {
        status: "빈 자리가 있어요.",
        detail: `${view.nearStool + 1}번 자리`,
        actions: [{ id: "sit", ...key("앉기", "E"), primary: true }],
      };
    return {
      status: view.cartDistance > 7 ? "저 앞 불빛이 라멘 포장마차예요." : "포장마차 앞이에요. 빈 자리로 가 보세요.",
      detail: "WASD · 방향키 · 화면을 눌러 이동",
      actions: [
        {
          id: "walk",
          ...key(view.autoWalking ? "멈추기" : "포장마차로 걸어가기", "F"),
          primary: true,
          pressed: view.autoWalking,
        },
      ],
    };
  }
  if (phase === "menu")
    return {
      status: dish ? `${dish.name} · ${dish.price}원` : "메뉴판에서 라멘을 골라 보세요.",
      detail: dish ? dish.note : "나무 메뉴판을 누르거나 ◀ ▶ 로 고를 수 있어요.",
      actions: [
        { id: "prev", ...key("◀", "←"), label: "이전 라멘", glyph: "◀" },
        { id: "next", ...key("▶", "→"), label: "다음 라멘", glyph: "▶" },
        { id: "order", ...key("주문하기", "Enter"), primary: true, disabled: !dish },
        ...glance,
        { id: "stand", ...key("일어서기", "X") },
      ],
    };
  if (phase === "cooking")
    return {
      status:
        view.queueAhead > 0
          ? `앞 손님 ${view.queueAhead}명의 라멘을 만들고 있어요.`
          : `사장님이 ${dish?.name ?? "라멘"}을 만들고 있어요.`,
      detail: "면 삶는 소리가 들려요.",
      actions: glance,
    };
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
  if (phase === "finished")
    return {
      status: "잘 먹었습니다.",
      detail: `${dish?.name ?? "라멘"} 한 그릇을 비웠어요.`,
      remaining: 0,
      actions: [
        { id: "again", ...key("한 그릇 더", "Enter"), primary: true },
        ...glance,
        { id: "stand", ...key("일어서기", "X") },
      ],
    };
  return { status: "", detail: "", actions: [] };
}

/** What the guest is told when the room turns an action down. */
export const REFUSAL = {
  full: "지금은 빈 자리가 없어요.",
  far: "자리에 조금 더 가까이 가 주세요.",
  connecting: "골목에 연결하는 중이에요. 잠시만요.",
};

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
      return `${who} 자리에서 일어났어요.`;
    case "greeted":
      return mine ? "사장님: " + OWNER_LINE.greeted() : null;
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
      return mine ? (REFUSAL[event.reason] ?? null) : null;
    default:
      return null;
  }
}
