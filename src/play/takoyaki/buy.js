import { TAKOYAKI, servingOf } from "../../../shared/takoyaki.js";
import contract from "../../../shared/contract.json" with { type: "json" };
import { allowed } from "../emote.js";
import { mountStall } from "./stall.js";

const F = contract.world.festival.takoyaki;
const stand = TAKOYAKI.customer;
/** The middle of the griddle, a tap on it. */
const GRIDDLE = F.griddle.at;

/** What the help box says at the stall, and while the guest's own tray is on the griddle. */
export const STALL_BAR = {
  here: { status: "타코야키 포장마차예요.", detail: "갓 구운 여섯 알, 그냥 드려요." },
  waiting: { status: "앞 손님 타코야키를 굽는 중이에요.", detail: "잠깐만 기다려 주세요." },
  mine: { status: "타코야키를 굽고 있어요.", detail: "곧 손에 들려 드려요." },
};

const near = (me) => Math.hypot(me.x - stand.x, me.z - stand.z) <= TAKOYAKI.reach;

/**
 * 타코야키 사기: at the stall's customer spot. The vendor says he is on it and
 * turns the balls faster until the tray is handed over (ready.js). The part
 * of the scene it mounts is the stall's: the vendor, the griddle, the trays.
 */
export default {
  kind: "takoyaki",
  label: "타코야키 사기",
  icon: "takoyaki",
  offer: "place",
  clips: {},
  did: "타코야키를 주문했어요.",
  available: (view) => allowed("takoyaki", view),
  spots: (view) => [
    { at: GRIDDLE, reach: 0.5, stand, ...STALL_BAR.here, off: allowed("takoyaki", view) },
  ],
  bar(view) {
    const me = view.me;
    if (!me || me.stool !== null) return null;
    if (me.hold === "tako" && me.trayAt > 0) return STALL_BAR.mine;
    const serving = servingOf(view.cart ?? {});
    return serving && serving.id !== me.id && near(me) ? STALL_BAR.waiting : null;
  },
  mount: mountStall,
  stage(ctx, event) {
    ctx.parts.takoyaki?.order(event.id);
    ctx.face(event.id, stand.yaw, 1.5);
  },
};
