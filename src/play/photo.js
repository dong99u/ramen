import { WAYS, handOff, pasteKeys, wayFor } from "../handoff.js";
import { allowed } from "./emote.js";

/**
 * 사진. `seconds` is the countdown, the same on every page (the event carries
 * no numbers). Guests within `near` metres of the one with the camera are
 * told, so they can pose. The shutter's recording has its clack `lead`
 * seconds in, so it starts that long before the frame is taken.
 */
export const PHOTO = { seconds: 3, near: 8, lead: 0.25, mark: "밤비 라멘", quality: 0.92 };

const SAVED = { save: "사진을 저장했어요.", copy: "사진을 저장했어요. 복사하면 MM에 바로 붙여 넣을 수 있어요." };
const FAILED = "사진을 만들지 못했어요. 다시 찍어 주세요.";
const two = (n) => String(n).padStart(2, "0");

/** "bambi-ramen-20261120-213045.jpg" */
export const photoName = (at) =>
  `bambi-ramen-${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}.jpg`;

/** Writes the small mark into the lower right corner of a picture (a 2D canvas) and answers the picture. */
export function stamp(picture, text = PHOTO.mark) {
  const pen = picture.getContext("2d");
  const size = Math.max(14, Math.round(Math.min(picture.width, picture.height) * 0.028));
  const pad = Math.round(size * 0.95);
  pen.font = `600 ${size}px "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif`;
  pen.textAlign = "right";
  pen.textBaseline = "alphabetic";
  pen.shadowColor = "rgba(0, 0, 0, 0.6)";
  pen.shadowBlur = size * 0.4;
  pen.fillStyle = "rgba(255, 238, 214, 0.94)";
  pen.fillText(text, picture.width - pad, picture.height - pad);
  // the lantern of the cart before its name
  const width = pen.measureText(text).width;
  pen.fillStyle = "rgba(255, 146, 72, 0.96)";
  pen.beginPath();
  pen.arc(picture.width - pad - width - size * 0.6, picture.height - pad - size * 0.36, size * 0.22, 0, Math.PI * 2);
  pen.fill();
  return picture;
}

/**
 * Hands the picture to the guest (handoff.js): through the share sheet on a
 * phone whose browser shares files, as a download anywhere else. The picture
 * stays on screen for a while with a button that shares it again, or on a
 * desktop copies it for MM, because a share sheet and the clipboard may only
 * be used from a tap and the countdown has used the tap up.
 */
function keep(ctx, picture) {
  picture.toBlob(
    (blob) => {
      if (!blob) return ctx.toast(FAILED);
      const file = new File([blob], photoName(new Date()), { type: blob.type });
      const url = URL.createObjectURL(blob);
      const way = wayFor(file, { touch: ctx.screen.touch });
      const press = () =>
        handOff(way, { file, picture, title: PHOTO.mark }).then((went) => {
          const told = WAYS[went]?.done;
          if (told) ctx.toast(told(pasteKeys()));
        });
      if (way === "share") press();
      else {
        handOff("save", { file });
        ctx.toast(SAVED[way]);
      }
      ctx.screen.picture({
        url,
        label: way === "save" ? "다시 저장" : WAYS[way].label,
        press,
        close: () => URL.revokeObjectURL(url),
      });
    },
    "image/jpeg",
    PHOTO.quality,
  );
}

/**
 * The one with the camera: the controls go away, the seconds count down, and
 * the frame is taken as the scene is at that instant.
 */
function shoot(ctx) {
  const { screen } = ctx;
  if (ctx.late >= PHOTO.seconds) return;
  screen.curtain(true);
  screen.count(String(PHOTO.seconds - Math.floor(ctx.late)));
  for (let n = 1; n < PHOTO.seconds; n += 1) ctx.mark(n, "count", () => screen.count(String(PHOTO.seconds - n)));
  ctx.mark(PHOTO.seconds - PHOTO.lead, "shutter", () => ctx.sound("shutter", { among: [ctx.me], volume: 0.6 }));
  ctx.mark(PHOTO.seconds, "shot", () => {
    screen.count(null);
    const picture = stamp(screen.capture());
    screen.flash();
    screen.curtain(false);
    keep(ctx, picture);
  });
}

/**
 * The camera button. The room carries only the notice: everyone at the cart
 * hears that a guest has started the countdown, and the picture never leaves
 * the page of the one who takes it.
 */
export default {
  kind: "photo",
  label: "사진",
  icon: "camera",
  offer: "tool",
  key: "P",
  clips: {},
  did: "사진을 찍어요.",
  available: (view) => allowed("photo", view),
  stage(ctx, event) {
    if (event.id === ctx.me) shoot(ctx);
    else if (ctx.apart(event.id) <= PHOTO.near) ctx.toast(`${ctx.nameOf(event.id)} 님이 사진을 찍어요. 찰칵!`);
  },
};
