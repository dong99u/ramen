// What the festival sheet shows for each place: the review wall, the ema
// board and the omikuji. Everything a guest typed goes in as text, never as
// markup. Each builder answers { node, update(model) } and keeps no state the
// controller (festival/index.js) does not hand it.
import { graphemes } from "../../shared/chat.js";
import { dishById } from "../../shared/dishes.js";
import { NOTE } from "../../shared/festival.js";
import { icon } from "../icons.js";
import { TINTS } from "./boards.js";

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** "방금", "12분 전", "3시간 전", "2일 전". */
export function ago(at, now) {
  const minutes = Math.floor(Math.max(0, now - at) / 60000);
  if (minutes < 1) return "방금";
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}시간 전` : `${Math.floor(hours / 24)}일 전`;
}

/** One note of a list: its paper, its words, who left it and when. */
function noteItem(note, now, onHide) {
  const item = el("li", "fest-note");
  item.style.setProperty("--tint", TINTS[note.tint] ?? TINTS[0]);
  item.dataset.id = note.id;
  item.append(el("p", "fest-text", note.text));
  const foot = el("footer");
  foot.append(el("b", "", note.name));
  if (note.tag) foot.append(el("span", "fest-tag", note.tag));
  if (note.bowls) foot.append(el("span", "fest-stamp", `${note.bowls}그릇`));
  if (note.dish && dishById[note.dish]) foot.append(el("span", "", dishById[note.dish].name));
  foot.append(el("time", "", ago(note.at, now)));
  item.append(foot);
  const hide = el("button", "fest-hide", "숨기기");
  hide.type = "button";
  hide.setAttribute("aria-label", `${note.name} 님의 쪽지 숨기기`);
  hide.onclick = () => onHide(note.id);
  item.append(hide);
  return item;
}

/** The write box of a board: a line of up to NOTE.length letters and a paper colour. */
function writeBox({ placeholder, button, onWrite }) {
  const form = el("form", "fest-write");
  form.autocomplete = "off";
  const badge = el("p", "fest-badge");
  const field = el("input");
  Object.assign(field, { type: "text", name: "note", placeholder, enterKeyHint: "send", spellcheck: false });
  field.setAttribute("aria-label", placeholder);
  const count = el("small", "fest-count", `0/${NOTE.length}`);
  const clip = (event) => {
    if (event.isComposing) return;
    const parts = graphemes(field.value);
    if (parts.length > NOTE.length) field.value = parts.slice(0, NOTE.length).join("");
    count.textContent = `${Math.min(parts.length, NOTE.length)}/${NOTE.length}`;
  };
  field.addEventListener("input", clip);
  field.addEventListener("compositionend", clip);
  const tints = el("div", "fest-tints");
  tints.setAttribute("role", "radiogroup");
  tints.setAttribute("aria-label", "쪽지 색");
  let tint = Math.floor(Math.random() * TINTS.length);
  TINTS.forEach((color, n) => {
    const label = el("label");
    const input = el("input");
    Object.assign(input, { type: "radio", name: "tint", value: String(n), checked: n === tint });
    input.setAttribute("aria-label", `쪽지 색 ${n + 1}`);
    input.onchange = () => (tint = n);
    const swatch = el("span", "fest-swatch");
    swatch.style.background = color;
    label.append(input, swatch);
    tints.append(label);
  });
  const send = el("button", "act main", button);
  send.type = "submit";
  const row = el("div", "fest-row");
  row.append(tints, count, send);
  form.append(badge, field, row);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = field.value.trim();
    if (!text) return field.focus();
    onWrite(text, tint);
  });
  return {
    form,
    badge,
    clear() {
      field.value = "";
      count.textContent = `0/${NOTE.length}`;
    },
    focus: () => field.focus({ preventScroll: true }),
  };
}

/**
 * A board's sheet. model: { notes, now, write: null | { badge }, locked: string | null }
 *   write   the write box is there, with `badge` over it (the bowls of a review)
 *   locked  why there is no write box (no bowl yet, playing alone)
 */
export function boardSheet({ lede, empty, placeholder, button, onWrite, onHide }) {
  const node = el("div", "fest fest-board");
  node.append(el("p", "fest-lede", lede));
  const box = writeBox({ placeholder, button, onWrite });
  const locked = el("p", "fest-locked");
  const list = el("ol", "fest-notes");
  const none = el("p", "fest-empty", empty);
  node.append(box.form, locked, list, none);
  let shownKey = "";
  return {
    node,
    focus: box.focus,
    clear: box.clear,
    update({ notes, now, write, locked: why }) {
      box.form.hidden = !write;
      box.badge.hidden = !write?.badge;
      box.badge.textContent = write?.badge ?? "";
      locked.hidden = !why;
      locked.textContent = why ?? "";
      none.hidden = notes.length > 0;
      const key = notes.map((note) => note.id).join("|") + "@" + Math.floor(now / 60000);
      if (key === shownKey) return;
      shownKey = key;
      list.replaceChildren(...notes.map((note) => noteItem(note, now, onHide)));
    },
  };
}

/**
 * 오미쿠지. model: { card: null | fortune, again: boolean }. Shaking plays the
 * box for a moment, then shows today's card; the same card on every shake of
 * the day.
 */
export function omikujiSheet({ onShake, onCopy }) {
  const node = el("div", "fest fest-omikuji");
  const box = el("div", "omikuji-box");
  box.setAttribute("aria-hidden", "true");
  box.append(el("span", "omikuji-stick"), el("span", "omikuji-label", "おみくじ"));
  const lede = el("p", "fest-lede");
  const shake = el("button", "act main omikuji-shake");
  shake.type = "button";
  const card = el("article", "omikuji-card");
  card.setAttribute("aria-live", "polite");
  const copy = el("button", "act omikuji-copy");
  copy.type = "button";
  copy.innerHTML = icon("copy");
  copy.append(" 결과 복사");
  copy.onclick = () => onCopy();
  node.append(box, lede, shake, card, copy);
  let shaking = false;
  let model = { card: null, again: false };

  function draw() {
    const { card: fortune, again } = model;
    lede.textContent = again
      ? "오늘의 운세는 이미 뽑았어요. 다시 흔들어도 같은 점괘가 나와요."
      : "상자를 흔들어 오늘의 운세를 뽑아 보세요. 하루에 한 장이에요.";
    shake.textContent = again ? "다시 흔들기" : "흔들어 뽑기";
    card.hidden = !fortune || shaking;
    copy.hidden = !fortune || shaking;
    if (!fortune) return;
    card.replaceChildren();
    card.dataset.grade = fortune.grade;
    card.append(el("p", "omikuji-date", fortune.date), el("h3", "omikuji-grade", fortune.grade), el("p", "omikuji-line", fortune.line));
    const lucky = el("dl", "omikuji-lucky");
    lucky.append(el("dt", "", "행운의 메뉴"), el("dd", "", fortune.dishName), el("dt", "", "행운의 자리"), el("dd", "", `${fortune.stool}번`));
    card.append(lucky);
  }

  shake.onclick = () => {
    if (shaking) return;
    shaking = true;
    box.classList.remove("shaking");
    void box.offsetWidth;
    box.classList.add("shaking");
    shake.disabled = true;
    draw();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => {
      shaking = false;
      box.classList.remove("shaking");
      shake.disabled = false;
      onShake();
    }, reduced ? 150 : 1100);
  };

  return {
    node,
    update(next) {
      model = next;
      draw();
    },
    get shaking() {
      return shaking;
    },
  };
}
