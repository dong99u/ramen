/**
 * Handing a picture on (the photo, the receipt). A phone whose browser shares
 * files opens the share sheet. A desktop copies the picture, so one paste puts
 * it into a Mattermost (MM) chat, a KakaoTalk room or Discord: SSAFY guests
 * play at their desks with MM open beside the game. A browser that cannot put
 * a picture on the clipboard saves the file.
 */

/** "share" | "copy" | "save", each with its button and what the guest is told after it. */
export const WAYS = {
  share: { label: "공유하기", done: null },
  copy: { label: "복사", done: (paste) => `복사했어요. MM 대화창에 ${paste}로 붙여 넣으세요.` },
  save: { label: "저장", done: () => "저장했어요." },
};

/** The way this browser hands `file` on. */
export function wayFor(file, { touch, nav = navigator, win = globalThis } = {}) {
  if (touch && nav.canShare?.({ files: [file] })) return "share";
  if (nav.clipboard?.write && win.ClipboardItem) return "copy";
  return "save";
}

/** The paste keys the guest knows. */
export const pasteKeys = (nav = navigator) => (/Mac|iPhone|iPad/.test(nav.platform ?? "") ? "⌘V" : "Ctrl+V");

function save(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Hands `file` on the `way` given, and answers the way it went: null when the
 * guest closed the share sheet. A copy that the browser refuses saves instead.
 * The clipboard takes only PNG, so `picture` (the canvas) is drawn again as
 * one; the blob goes in as a promise, which keeps Safari's tap alive.
 */
export async function handOff(way, { file, picture, title, text }) {
  if (way === "share")
    return navigator.share({ files: [file], title, text }).then(
      () => "share",
      () => null,
    );
  if (way === "copy") {
    const png = new Promise((done, fail) => picture.toBlob((blob) => (blob ? done(blob) : fail(new Error("no png"))), "image/png"));
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      return "copy";
    } catch {
      // the copy failed: the file is the way left
    }
  }
  save(file);
  return "save";
}
