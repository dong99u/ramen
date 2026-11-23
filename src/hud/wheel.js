// The action wheel: everything that can be done right now, on a ring round the
// middle of the screen, as a game's weapon wheel. Held open with Tab, a slice
// is picked by where the mouse lies from the middle or by the arrow keys, and
// letting Tab go does it. Opened by a press (the 인사 button, "더 보기" on a
// prompt, a long press on a guest) it stays until a slice is pressed or it is
// put away. A slice with choices (재촉하기, 인사말) opens them in its place as
// a short list. It draws what it is given and reports a choice; it knows no
// kind of play.
import { icon } from "../icons.js";

/** Pixels from the middle within which the mouse picks no slice. */
const DEAD = 38;
/** Keys that pick by direction: the slice nearest that way from the middle. */
const ARROW = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
/** Keys that do the slice picked. */
const DO_KEYS = ["Enter", "NumpadEnter", "Space", "KeyE"];

/**
 * root     the wheel's element: a #wheel section holding #wheel-items, #wheel-title, #wheel-now
 * onChoose(item, target, pick)  a slice was done: `item` as the model gave it,
 *          `target` the model's, `pick` the number of the choice of a slice with choices
 * onClose()  the wheel went away
 *
 * open(model, { held, expand })
 *   model   { title, target, items: [{ id, label, icon, off, picks, pressed }] }
 *           `off` true dims a slice; pressing it is still reported, so the guest
 *           is told why. `pressed` marks a slice that is a switch and is on
 *   held    true while a key holds it open: letting the key go does the picked slice
 *   expand  the id of a slice with choices to open at once
 */
export function createWheel({ root, onChoose, onClose }) {
  const list = root.querySelector("#wheel-items");
  const title = root.querySelector("#wheel-title");
  const now = root.querySelector("#wheel-now");
  const coarse = matchMedia("(pointer: coarse)");
  let model = null;
  /** The slice whose choices are up in place of the ring, or null. */
  let level = null;
  let picked = null;
  let held = false;

  /** What is on screen: the ring's slices, or the choices of `level`. */
  const slices = () =>
    level ? level.picks.map((label, pick) => ({ ...level, label, pick })) : (model?.items ?? []);
  const angleOf = (i, count) => -Math.PI / 2 + (i * 2 * Math.PI) / count;
  const hint = () =>
    coarse.matches ? "눌러서 고르세요" : held ? "마우스나 방향키로 고르고 Tab을 떼세요" : "눌러서 고르거나 방향키와 Enter";

  function draw() {
    const items = slices();
    root.classList.toggle("picks", Boolean(level));
    title.textContent = level ? level.label : (model.title ?? "나");
    list.innerHTML = items
      .map((item, i) => {
        const look = item.pick === undefined ? icon(item.icon) : "";
        const on = item.pressed === undefined ? "" : ` aria-pressed="${item.pressed}"`;
        const off = item.off ? ' aria-disabled="true"' : "";
        return `<button type="button" class="slot" data-i="${i}"${off}${on}>${look}<span></span><kbd>${i + 1}</kbd></button>`;
      })
      .join("");
    [...list.children].forEach((button, i) => {
      // Labels are the game's own words, set as text all the same (a greeting can be any sentence).
      button.querySelector("span").textContent = items[i].label;
      if (!level) button.style.setProperty("--a", `${(angleOf(i, items.length) * 180) / Math.PI}deg`);
    });
    select(picked);
  }

  function select(i) {
    picked = i;
    [...list.children].forEach((button, n) => button.classList.toggle("on", n === i));
    const item = i === null ? null : slices()[i];
    now.textContent = item ? item.label : hint();
  }

  function open(next, { held: keyHeld = false, expand = null } = {}) {
    model = next;
    held = keyHeld;
    level = expand ? (model.items.find((item) => item.id === expand && item.picks && !item.off) ?? null) : null;
    picked = null;
    root.hidden = false;
    draw();
  }

  function close() {
    if (!model) return;
    model = level = picked = null;
    held = false;
    root.hidden = true;
    list.innerHTML = "";
    onClose?.();
  }

  function choose(i) {
    const item = slices()[i];
    if (!item) return close();
    if (!level && item.picks && !item.off) {
      level = item;
      held = false;
      picked = null;
      draw();
      return;
    }
    const target = model.target;
    close();
    onChoose(item, target, item.pick ?? null);
  }

  /** The slice nearest the direction (dx, dy) from the middle, screen y down. */
  function nearest(dx, dy) {
    const items = slices();
    if (level) return dy < 0 ? Math.max(0, (picked ?? items.length) - 1) : Math.min(items.length - 1, (picked ?? -1) + 1);
    const want = Math.atan2(dy, dx);
    let best = null;
    let gap = Infinity;
    items.forEach((_, i) => {
      const angle = angleOf(i, items.length);
      const off = Math.abs(Math.atan2(Math.sin(angle - want), Math.cos(angle - want)));
      if (off < gap) {
        gap = off;
        best = i;
      }
    });
    return best;
  }

  window.addEventListener("mousemove", (event) => {
    if (!model || level) return;
    const box = list.getBoundingClientRect();
    const dx = event.clientX - (box.left + box.width / 2);
    const dy = event.clientY - (box.top + box.height / 2);
    if (Math.hypot(dx, dy) > DEAD) select(nearest(dx, dy));
  });
  list.addEventListener("click", (event) => {
    const button = event.target.closest("button.slot");
    if (button) choose(Number(button.dataset.i));
  });
  list.addEventListener("pointerover", (event) => {
    const button = event.target.closest("button.slot");
    if (button && event.pointerType === "mouse") select(Number(button.dataset.i));
  });
  // A press beside the slices puts the wheel away.
  root.addEventListener("pointerdown", (event) => {
    if (!event.target.closest("button.slot")) close();
  });

  return {
    open,
    close,
    get isOpen() {
      return model !== null;
    },
    /** What the wheel shows, for the browser test: its title, its slices and the one picked. */
    describe() {
      if (!model) return null;
      return {
        title: title.textContent,
        target: model.target,
        level: level?.id ?? null,
        slices: slices().map((item) => ({ id: item.id, label: item.label, off: Boolean(item.off), pressed: item.pressed ?? null })),
        picked,
      };
    },
    /** A key while the wheel is open: it takes every key, so nothing behind it moves or opens. */
    key(event) {
      if (event.code === "Escape") return event.preventDefault(), close();
      if (event.code === "Tab") return event.preventDefault();
      if (event.repeat) return;
      const way = ARROW[event.code];
      if (way) return event.preventDefault(), select(nearest(way[0], way[1]));
      const digit = /^(Digit|Numpad)([1-9])$/.exec(event.code);
      if (digit) return event.preventDefault(), choose(Number(digit[2]) - 1);
      if (DO_KEYS.includes(event.code) && picked !== null) return event.preventDefault(), choose(picked);
    },
    /** The key that held the wheel open came up: the picked slice is done, or the wheel goes. */
    release() {
      if (!model || !held) return;
      held = false;
      if (picked === null) return close();
      choose(picked);
    },
  };
}
