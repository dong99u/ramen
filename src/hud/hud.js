import { cleanLine, graphemes, lineLimits } from "../../shared/chat.js";
import { CAMPUSES, CLASSES, readAffiliation } from "../../shared/festival.js";
import { cleanName, limits } from "../../shared/protocol.js";
import { bodies, fullBowl, scarfColors } from "../config.js";
import { icon } from "../icons.js";
import { LOG } from "../present/speech.js";
import { LAMPS, NEW_CART, PICK_CART, cartPill, confirmMove } from "../present/tables.js";

const $ = (id) => document.getElementById(id);
const LAMP_OUT_MS = 2000;
const BODY_LABEL = { a: "하나", b: "두리", c: "세나", d: "네오" };
const STORE = "ramen-guest";
const CALM_STORE = "ramen-calm";
/** Pixels from a picked guest to the middle of each button of the ring, and the degrees between two buttons. */
const RING = { radius: 96, step: 46, edge: 12, picks: 300 };
const KEY_HINT = {
  Enter: "Enter",
  NumpadEnter: "Enter",
  Space: "Space",
  KeyE: "E",
  KeyF: "F",
  KeyQ: "Q",
  KeyR: "R",
  KeyG: "G",
  KeyX: "X",
  ArrowLeft: "←",
  ArrowRight: "→",
};

/** The words on the prompt's two buttons when what is asked names none of its own. */
const ASK = { yes: "받기", no: "거절" };

/** Enter talks when the action bar has no use for it; T always does. */
const TALK_KEYS = ["Enter", "NumpadEnter", "KeyT"];
/** Lines the live region reads out together at most. */
const SPOKEN_MOST = 4;
/** From this many letters on, the field shows how many of `lineLimits.length` are used. */
const COUNT_FROM = 40;

/** The first `most` letters as a reader counts them, so an emoji is one. */
function clip(text, most) {
  const parts = graphemes(text);
  return parts.length > most ? parts.slice(0, most).join("") : text;
}
const clipName = (text) => clip(text, limits.nameLength);

function readStored() {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "null") ?? {};
  } catch {
    return {};
  }
}

/**
 * The HTML controls: loading, start card, action bar, greeting chips and the
 * line field, the log of what was said, the cart pill and its sheet, mute,
 * invite link, quality select, toasts and the live region. It draws what it is
 * given and reports clicks and keys. It keeps no visit state.
 *
 * `onSay(said)` gets a greeting's number or a typed line and answers false when
 * it could not be sent; `onHide(guestId)` is the viewer asking not to hear a guest;
 * `onGo(choice)` is a cart picked in the sheet, `{ cart }` or `{ open: true }`.
 *
 * 놀이: the emote row, the ring around a picked guest and the request prompt
 * are drawn from what the play registry offers ({ kind, label, icon, off }),
 * so this file knows no kind. `onPlay(kind, guestId, pick)` is a press on one
 * of them (guestId null from the emote row; `pick` the number of the choice
 * of a kind that has several; a button that is `off` reports its press too,
 * so the guest can be told why), `onAnswer(n, yes)` the answer to the prompt
 * `n`, `onCalm(on)` the 장난 받지 않기 switch, `onRingClose()` anything that
 * puts the ring away.
 */
export function createHud({
  onStart,
  onLook,
  onAction,
  onSay,
  onHide,
  onGo,
  onMute,
  onQuality,
  onInvite,
  onPlay,
  onAnswer,
  onCalm,
  onRingClose,
}) {
  const game = $("game");
  const focusWorld = () => $("world").focus({ preventScroll: true });
  document.querySelectorAll("[data-i]").forEach((el) => (el.outerHTML = icon(el.dataset.i)));

  const stored = readStored();
  const look = {
    body: bodies.includes(stored.body) ? stored.body : bodies[Math.floor(Math.random() * bodies.length)],
    scarf: scarfColors.includes(stored.scarf)
      ? stored.scarf
      : scarfColors[Math.floor(Math.random() * scarfColors.length)],
  };
  $("name").value = typeof stored.name === "string" ? clipName(stored.name) : "";
  const clipTyped = (event) => {
    if (event.isComposing) return;
    const clipped = clipName($("name").value);
    if (clipped !== $("name").value) $("name").value = clipped;
  };
  $("name").addEventListener("input", clipTyped);
  $("name").addEventListener("compositionend", clipTyped);

  $("bodies").innerHTML = bodies
    .map(
      (body) =>
        `<label><input type="radio" name="body" value="${body}" ${body === look.body ? "checked" : ""}><span class="chip">${BODY_LABEL[body] ?? body}</span></label>`,
    )
    .join("");
  $("scarves").innerHTML = scarfColors
    .map(
      (color, i) =>
        `<label><input type="radio" name="scarf" value="${color}" aria-label="목도리 색 ${i + 1}" ${color === look.scarf ? "checked" : ""}><span class="swatch" style="background:${color}"></span></label>`,
    )
    .join("");
  /** 소속 on the start card: a campus and a class, or none. The class waits for a campus. */
  let affiliation = readAffiliation(stored.aff);
  $("aff-campus").innerHTML =
    `<option value="">선택 안 함</option>` + CAMPUSES.map((campus) => `<option value="${campus}">${campus}</option>`).join("");
  $("aff-class").innerHTML =
    `<option value="">반</option>` +
    Array.from({ length: CLASSES }, (_, i) => `<option value="${i + 1}">${i + 1}반</option>`).join("");
  $("aff-campus").value = affiliation?.campus ?? "";
  $("aff-class").value = affiliation ? String(affiliation.cls) : "";
  function readPicked() {
    if (!$("aff-campus").value) $("aff-class").value = "";
    $("aff-class").disabled = !$("aff-campus").value;
    affiliation = readAffiliation({ campus: $("aff-campus").value, cls: Number($("aff-class").value) });
  }
  readPicked();
  for (const id of ["aff-campus", "aff-class"]) $(id).addEventListener("change", readPicked);

  $("start").addEventListener("change", (event) => {
    if (event.target.name === "body") look.body = event.target.value;
    if (event.target.name === "scarf") look.scarf = event.target.value;
    onLook({ ...look });
  });
  /** The start card is up while the alley loads; its button opens when `setReady` says the alley is built. */
  let ready = false;
  /**
   * 서버 고르기 on the start card (present/tables.js serverRows). A row the guest
   * picks stays theirs while the list refreshes; the room goes with the press.
   */
  let servers = null;
  let chosenServer = null;
  let serverKey = "";
  /** The row "골목으로 들어가기" goes to: the guest's own pick while it may still be entered, else the one the list offers. */
  const pickedServer = () =>
    servers?.rows.find((row) => row.code === chosenServer && !row.full)?.code ?? servers?.picked ?? null;
  function drawServers() {
    if (!servers) return;
    const list = $("servers");
    const key = servers.rows.map((row) => row.code).join("|");
    if (key !== serverKey) {
      serverKey = key;
      list.replaceChildren(
        ...servers.rows.map((row) => {
          const label = document.createElement("label");
          label.className = "server";
          const input = document.createElement("input");
          Object.assign(input, { type: "radio", name: "server", value: row.code });
          const title = document.createElement("b");
          const text = document.createElement("span");
          const note = document.createElement("small");
          label.append(input, title, text, note);
          return label;
        }),
      );
    }
    list.querySelectorAll("label.server").forEach((label, i) => {
      const row = servers.rows[i];
      const [input, title, text, note] = label.children;
      input.disabled = row.full;
      input.checked = row.code === pickedServer();
      label.classList.toggle("best", row.best);
      label.classList.toggle("full", row.full);
      title.textContent = row.title;
      text.textContent = row.text;
      note.textContent = row.note ?? "";
      input.setAttribute("aria-label", [row.title, row.text, row.note].filter(Boolean).join(" · "));
    });
    if (!$("servers-note").dataset.held) $("servers-note").textContent = servers.note ?? "";
  }
  $("servers").addEventListener("change", (event) => {
    if (event.target.name !== "server") return;
    chosenServer = event.target.value;
    delete $("servers-note").dataset.held;
  });

  $("start").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!ready) return;
    const name = cleanName($("name").value);
    try {
      localStorage.setItem(STORE, JSON.stringify({ name, ...look, aff: affiliation }));
    } catch {}
    $("enter").disabled = true;
    onStart({ name, look: { ...look }, room: pickedServer(), aff: affiliation, affBefore: readAffiliation(stored.aff) });
  });

  const narrow = matchMedia("(max-width: 720px)");
  let toastTimer;
  /** On a phone the cart sheet lies where a toast would: while it is open the toast goes under it. */
  function placeToast() {
    const under = !$("carts").hidden && narrow.matches;
    $("toast").style.top = under ? `${Math.round($("carts").getBoundingClientRect().bottom + 8)}px` : "";
  }
  /** `pick` keeps the message up longer and lets the guest select its text. */
  function toast(message, { pick = false } = {}) {
    placeToast();
    $("toast").textContent = message;
    $("toast").classList.add("show");
    $("toast").classList.toggle("pick", pick);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("show", "pick"), pick ? 12000 : 2800);
  }

  /**
   * A little word that pops up over the bowl and floats off: 먹는 순간의 리듬
   * (src/ramen/heat.js `FEEL`). `tone` "slurp" sparkles. It is felt, not read:
   * the live region does not say it.
   */
  function pop(text, tone = "") {
    const node = $("pop");
    node.textContent = text;
    node.className = "";
    void node.offsetWidth;
    node.className = `show ${tone}`.trim();
  }

  let stampTimer;
  /**
   * 단골 도장: the card slides in with a slot per dish (src/regular.js
   * `stampCard`), the stamp that just landed thuds down, and it slides out
   * again by itself or at a tap.
   */
  function showStamps(card) {
    const node = $("stamps");
    $("stamp-slots").innerHTML = card.slots
      .map(
        (slot) =>
          `<li class="${slot.stamped ? "stamped" : ""}${slot.fresh ? " fresh" : ""}"><span class="seal" aria-hidden="true">${slot.stamped ? "밤비" : ""}</span><span class="dish">${slot.label}</span></li>`,
      )
      .join("");
    $("stamp-caption").textContent = card.caption;
    node.classList.toggle("full", card.full);
    node.hidden = false;
    node.classList.remove("in");
    void node.offsetWidth;
    node.classList.add("in");
    clearTimeout(stampTimer);
    stampTimer = setTimeout(hideStamps, 7000);
  }
  function hideStamps() {
    clearTimeout(stampTimer);
    const node = $("stamps");
    node.classList.remove("in");
    stampTimer = setTimeout(() => (node.hidden = true), 450);
  }
  $("stamps").addEventListener("click", hideStamps);

  game.addEventListener("click", (event) => {
    if (event.detail && document.activeElement?.matches?.("button") && !$("bar").hidden) focusWorld();
  });

  let barKey = "";
  let actions = [];
  $("bar-actions").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-act]");
    if (button && !button.disabled) onAction(button.dataset.act);
  });

  /** A countdown changes every second; the buttons are rebuilt only when something else does, so a press is never lost between two of them. */
  const counted = (seconds) => `${seconds}초`;
  function setBar(model) {
    const key = JSON.stringify(model, (name, value) => (name === "seconds" ? undefined : value));
    if (key === barKey) {
      for (const action of model.actions) {
        if (action.seconds === undefined) continue;
        const count = $("bar-actions").querySelector(`[data-act="${action.id}"] .count`);
        if (count && count.textContent !== counted(action.seconds)) count.textContent = counted(action.seconds);
      }
      return;
    }
    barKey = key;
    actions = model.actions;
    $("bar").classList.toggle("call", Boolean(model.call));
    $("bar-status").textContent = model.status;
    $("bar-detail").textContent = model.detail;
    $("bar-dots").innerHTML =
      model.remaining === undefined
        ? ""
        : Array.from(
            { length: fullBowl },
            (_, i) => `<i class="${i < model.remaining ? "" : "empty"}"></i>`,
          ).join("");
    const focused = document.activeElement?.dataset?.act;
    $("bar-actions").innerHTML = model.actions
      .map((action) => {
        const classes = ["act", action.primary ? "main" : "", action.glyph ? "glyph" : "", action.festive ? "festive" : ""].join(" ");
        const pressed = action.pressed === undefined ? "" : ` aria-pressed="${action.pressed}"`;
        const label = action.glyph ? ` aria-label="${action.label}" title="${action.label}"` : "";
        const hint = action.glyph ? "" : `<kbd>${action.hint}</kbd>`;
        const count = action.seconds === undefined ? "" : `<span class="count">${counted(action.seconds)}</span>`;
        const lead = action.lead ? `<span class="lead">${action.lead}</span>` : "";
        return `<button class="${classes}" data-act="${action.id}"${pressed}${label} ${action.disabled ? "disabled" : ""}>${lead}${action.glyph ?? action.label}${count}${hint}</button>`;
      })
      .join("");
    if (focused)
      $("bar-actions").querySelector(`[data-act="${focused}"]:not(:disabled)`)?.focus({ preventScroll: true });
  }

  window.addEventListener("keydown", (event) => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    const typing = document.activeElement?.matches?.("input, select, textarea");
    if (typing || $("bar").hidden || !$("carts").hidden || !$("sheet").hidden) return;
    if (event.code === "KeyM") {
      $("audio").click();
      return;
    }
    if (askN !== null && (event.code === "KeyY" || event.code === "KeyN")) {
      event.preventDefault();
      onAnswer(askN, event.code === "KeyY");
      return;
    }
    const hint = KEY_HINT[event.code];
    const onButton = document.activeElement?.matches?.("button");
    const action = hint && actions.find((item) => item.hint === hint && !item.disabled);
    if (action) {
      if (onButton && (hint === "Enter" || hint === "Space")) return;
      event.preventDefault();
      onAction(action.id);
      return;
    }
    if (!TALK_KEYS.includes(event.code) || (onButton && hint === "Enter")) return;
    event.preventDefault();
    setSayOpen(true, { focus: true });
  });

  $("audio").onclick = () => onMute();
  $("invite").onclick = () => onInvite();
  $("quality").onchange = () => {
    onQuality($("quality").value);
    focusWorld();
  };
  const field = $("line-text");
  const finePointer = matchMedia("(pointer: fine)");
  /** The greetings and the line field under the 인사 button. While it is open the log shows its older lines too. */
  function setSayOpen(open, { focus = false } = {}) {
    if (open) {
      setCartsOpen(false);
      const edge = $("talk").getBoundingClientRect().right;
      const chat = $("chat").getBoundingClientRect().right;
      $("say").style.setProperty("--say-right", `${Math.max(0, Math.round(edge - chat))}px`);
    }
    $("say").classList.toggle("open", open);
    game.classList.toggle("talking", open);
    $("chat").setAttribute("aria-expanded", String(open));
    if (open && focus) field.focus({ preventScroll: true });
    if (!open && $("say").contains(document.activeElement)) focusWorld();
  }
  $("chat").onclick = () => {
    const open = !$("say").classList.contains("open");
    setSayOpen(open, { focus: finePointer.matches });
  };
  game.addEventListener("pointerdown", (event) => {
    if (!event.target.closest("#say, #chat, #log")) setSayOpen(false);
    if (!event.target.closest("#carts, #servers-open")) setCartsOpen(false);
    if (!event.target.closest("#log")) closeOffer();
    // A tap on the scene is the game's to read: it may pick another guest.
    if (!event.target.closest("#ring, #world")) onRingClose();
  });
  window.addEventListener("keydown", (event) => {
    if (event.code !== "Escape" || event.isComposing) return;
    if (!$("sheet").hidden) return closeSheet();
    setSayOpen(false);
    setCartsOpen(false);
    closeOffer();
    onRingClose();
  });
  $("chips").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-say]");
    if (!button) return;
    onSay(Number(button.dataset.say));
    setSayOpen(false);
    for (const chip of $("chips").children) chip.disabled = true;
    setTimeout(() => {
      for (const chip of $("chips").children) chip.disabled = false;
    }, 1400);
  });

  const playButton = (offer) =>
    `<button type="button" data-play="${offer.kind}"${offer.off ? ' aria-disabled="true"' : ""}>${icon(offer.icon)}<span>${offer.label}</span></button>`;
  const offerKey = (list) => JSON.stringify(list.map((offer) => [offer.kind, offer.label, offer.icon, Boolean(offer.off)]));

  let emoteKey = "";
  /** The emote row under the greetings, from the play registry's offers. */
  function setEmotes(list) {
    const key = offerKey(list);
    if (key === emoteKey) return;
    emoteKey = key;
    $("emotes").innerHTML = list.map(playButton).join("");
  }
  $("emotes").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-play]");
    if (!button) return;
    onPlay(button.dataset.play, null);
    if (button.getAttribute("aria-disabled") !== "true") setSayOpen(false);
  });

  let toolKey = "";
  let tools = [];
  /** The buttons that stand beside the scene, from the play registry's offers: { kind, label, icon, off, key }. */
  function setTools(list) {
    const key = offerKey(list);
    tools = list;
    if (key === toolKey) return;
    toolKey = key;
    $("side").innerHTML = list
      .map(
        (offer) =>
          `<button type="button" class="tool" data-play="${offer.kind}" aria-label="${offer.label}" title="${offer.label}${offer.key ? ` (${offer.key})` : ""}"${offer.off ? ' aria-disabled="true"' : ""}>${icon(offer.icon)}</button>`,
      )
      .join("");
  }
  $("side").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-play]");
    if (!button) return;
    onPlay(button.dataset.play, null);
    focusWorld();
  });
  window.addEventListener("keydown", (event) => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
    const typing = document.activeElement?.matches?.("input, select, textarea");
    if (typing || $("bar").hidden || $("side").hidden || !$("sheet").hidden || game.classList.contains("closeup")) return;
    const tool = tools.find((offer) => offer.key && event.code === `Key${offer.key}`);
    if (!tool) return;
    event.preventDefault();
    onPlay(tool.kind, null);
  });

  /** The picture card: what its button and its closing do, and the timer that puts it away. */
  let picture = null;
  let pictureTimer;
  /** The milliseconds the card still has on screen, and when they began to run (null while they are held). */
  let pictureLeft = 0;
  let pictureSince = null;
  function showPicture(model) {
    clearTimeout(pictureTimer);
    picture?.close?.();
    picture = model;
    $("picture").hidden = !model;
    if ($("picture").contains(document.activeElement) && !model) focusWorld();
    if (!model) return $("picture-image").removeAttribute("src");
    $("picture-image").src = model.url;
    $("picture-image").alt = model.alt ?? "방금 찍은 사진";
    $("picture").setAttribute("aria-label", model.alt ?? "방금 찍은 사진");
    $("picture-keep").textContent = model.label;
    pictureLeft = 12000;
    pictureSince = null;
    runPicture(!game.classList.contains("closeup"));
  }
  /**
   * The card's seconds run only while it can be seen. The eating close-up
   * hides it (style.css), so a picture taken while the bowl was on its way is
   * still there to keep when the guest looks up from the bowl.
   */
  function runPicture(on) {
    clearTimeout(pictureTimer);
    if (!picture) return;
    if (pictureSince !== null) pictureLeft -= performance.now() - pictureSince;
    pictureSince = on ? performance.now() : null;
    if (on) pictureTimer = setTimeout(() => showPicture(null), Math.max(0, pictureLeft));
  }
  $("picture-keep").onclick = () => picture?.press();
  $("picture-close").onclick = () => showPicture(null);

  let calm = false;
  try {
    calm = localStorage.getItem(CALM_STORE) === "yes";
  } catch {}
  $("calm").checked = calm;
  $("calm").addEventListener("change", () => {
    calm = $("calm").checked;
    try {
      localStorage.setItem(CALM_STORE, calm ? "yes" : "no");
    } catch {}
    onCalm(calm);
  });

  let ringKey = "";
  let ringOf = null;
  /** The kind of the ring whose choices are up in place of the ring's buttons, or null. */
  let ringPicks = null;
  let ringActions = [];
  /**
   * The ring of actions for a picked guest, or null for none.
   * { id, name, x, y, actions }: x, y are the guest's place on the canvas in
   * CSS pixels. On a wide screen the buttons stand on an arc beside the guest
   * and follow them; on a narrow one they are a row above the action bar,
   * clear of the stick. A kind with `picks` opens them when it is pressed: a
   * short list of what to say, in the ring's place.
   */
  function setRing(model) {
    const el = $("ring");
    if (!model) {
      if (ringOf === null) return;
      ringOf = null;
      ringPicks = null;
      ringKey = "";
      if (el.contains(document.activeElement)) focusWorld();
      el.hidden = true;
      return;
    }
    if (model.id !== ringOf) ringPicks = null;
    const choosing = model.actions.find((offer) => offer.kind === ringPicks && offer.picks && !offer.off) ?? null;
    if (!choosing) ringPicks = null;
    const key = model.id + model.name + offerKey(model.actions) + (ringPicks ?? "");
    if (key !== ringKey) {
      ringKey = key;
      ringOf = model.id;
      ringActions = model.actions;
      $("ring-name").textContent = `${model.name || "손님"} 님`;
      const count = model.actions.length;
      const step = Math.min(RING.step, 360 / Math.max(1, count));
      $("ring-actions").classList.toggle("picks", Boolean(choosing));
      $("ring-actions").innerHTML = choosing
        ? choosing.picks.map((label, i) => `<button type="button" data-play="${choosing.kind}" data-pick="${i}"></button>`).join("")
        : model.actions.map(playButton).join("");
      [...$("ring-actions").children].forEach((button, i) => {
        // The choices are sentences of the game's own, set as text all the same.
        if (choosing) button.textContent = choosing.picks[i];
        else button.style.setProperty("--a", `${90 + (i - (count - 1) / 2) * step}deg`);
      });
      el.hidden = false;
    }
    const frame = game.getBoundingClientRect();
    if (narrow.matches) {
      el.style.transform = "";
      el.style.setProperty("--ring-bottom", `${Math.round(frame.bottom - $("bar").getBoundingClientRect().top + 8)}px`);
      return;
    }
    const reach = RING.radius + 40 + RING.edge;
    const floor = $("bar").hidden ? frame.height : $("bar").getBoundingClientRect().top - frame.top;
    const x = Math.min(frame.width - (choosing ? RING.picks : reach), Math.max(reach, model.x));
    const y = Math.min(floor - reach, Math.max(reach + 48, model.y));
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
  $("ring-actions").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-play]");
    if (!button || ringOf === null) return;
    const kind = button.dataset.play;
    const offer = ringActions.find((item) => item.kind === kind);
    if (button.dataset.pick !== undefined) onPlay(kind, ringOf, Number(button.dataset.pick));
    else if (offer?.picks && !offer.off) ringPicks = kind;
    else onPlay(kind, ringOf);
  });

  /**
   * How far the bar's top is from the bottom of the game, for the stick, which
   * sits just above the bar on a narrow screen (--bar-top in style.css). A
   * stick under a thumb stays where it is until the thumb lifts: the walk is
   * read from where the thumb is in it.
   */
  function liftStick() {
    const stick = $("stick");
    if (stick.classList.contains("held")) return;
    const top = $("bar").hidden ? 0 : $("bar").getBoundingClientRect().top;
    if (top > 0) stick.style.setProperty("--bar-top", `${Math.round(game.getBoundingClientRect().bottom - top)}px`);
    else stick.style.removeProperty("--bar-top");
  }
  new ResizeObserver(liftStick).observe($("bar"));
  for (const type of ["pointerup", "pointercancel"])
    $("stick").addEventListener(type, () => setTimeout(liftStick));

  let askN = null;
  /**
   * The one prompt, or null for none: { n, line, seconds, yes, no }. `yes`
   * and `no` are the words of its two buttons, 받기 and 거절 when it names
   * none. It takes the place of the bar's own text, so the bar grows by no
   * more than a line and nothing new lies over the scene.
   */
  function setAsk(model) {
    const shown = Boolean(model);
    if ($("ask").hidden === shown) {
      if (!shown && $("ask").contains(document.activeElement)) focusWorld();
      $("ask").hidden = !shown;
      $("bar").classList.toggle("asking", shown);
    }
    askN = model?.n ?? null;
    if (!model) return;
    if ($("ask-line").textContent !== model.line) $("ask-line").textContent = model.line;
    for (const [id, label] of [["ask-yes-label", model.yes ?? ASK.yes], ["ask-no-label", model.no ?? ASK.no]])
      if ($(id).textContent !== label) $(id).textContent = label;
    const left = counted(Math.max(0, model.seconds));
    if ($("ask-count").textContent !== left) $("ask-count").textContent = left;
  }
  $("ask-yes").onclick = () => askN !== null && onAnswer(askN, true);
  $("ask-no").onclick = () => askN !== null && onAnswer(askN, false);

  let sentLine = "";
  function drawCount() {
    const used = graphemes(field.value).length;
    $("line-count").textContent = used >= COUNT_FROM ? `${used}/${lineLimits.length}` : "";
  }
  const clipLine = (event) => {
    if (event.isComposing) return;
    const clipped = clip(field.value, lineLimits.length);
    if (clipped !== field.value) field.value = clipped;
    drawCount();
  };
  field.addEventListener("input", clipLine);
  field.addEventListener("compositionend", clipLine);
  $("line").addEventListener("submit", (event) => {
    event.preventDefault();
    const text = cleanLine(field.value);
    if (text && onSay(text) === false) return;
    sentLine = text;
    field.value = "";
    drawCount();
    setSayOpen(false);
  });

  const view = window.visualViewport;
  /**
   * What the on-screen keyboard leaves of the page. The panel is kept inside
   * it so the field stays in view, and a page the browser slid up to show the
   * field is put back, because the scene is laid out for the whole screen.
   */
  function fitView() {
    game.style.setProperty("--view-h", `${Math.round(view.height)}px`);
    if (view.offsetTop > 0 && document.activeElement === field) window.scrollTo(0, 0);
  }
  if (view) {
    view.addEventListener("resize", fitView);
    view.addEventListener("scroll", fitView);
    fitView();
  }

  function closeOffer() {
    for (const item of $("log").querySelectorAll(".picked")) {
      item.classList.remove("picked");
      item.querySelector(".hide")?.remove();
    }
  }
  $("log").addEventListener("click", (event) => {
    const hide = event.target.closest(".hide");
    if (hide) return onHide(hide.closest("li").dataset.guest);
    const line = event.target.closest("button.said");
    const picked = line?.closest("li");
    const again = picked?.classList.contains("picked");
    closeOffer();
    if (!picked || again) return;
    const offer = document.createElement("button");
    offer.type = "button";
    offer.className = "hide";
    offer.textContent = "이 손님 말 숨기기";
    picked.classList.add("picked");
    picked.append(offer);
  });

  /** One line of the log. Text goes in as text, so nothing a guest types is ever markup or a link. */
  function addLine({ id, name, text, mine }) {
    const item = document.createElement("li");
    item.dataset.guest = id;
    const line = document.createElement(mine ? "p" : "button");
    line.className = "said";
    if (!mine) line.type = "button";
    const who = document.createElement("b");
    who.textContent = name;
    const what = document.createElement("span");
    what.textContent = text;
    const words = document.createElement("span");
    words.className = "words";
    words.append(who, " ", what);
    line.append(words);
    item.append(line);
    $("log").append(item);
    while ($("log").children.length > LOG.keep) $("log").firstElementChild.remove();
    setTimeout(() => item.classList.add("old"), LOG.seconds * 1000);
    setTimeout(() => item.classList.add("gone"), (LOG.seconds + LOG.fade) * 1000);
  }

  /** The cart sheet's model (present/tables.js cartSheet), and the choice it is asking about. */
  let sheet = null;
  let asking = null;
  let sheetKey = "";
  function drawCarts() {
    if ($("carts").hidden || !sheet) return;
    const key = JSON.stringify([sheet, asking]);
    if (key === sheetKey) return;
    sheetKey = key;
    const list = $("carts-list");
    const kept = [...list.querySelectorAll("button")];
    const same =
      kept.length === sheet.rows.length && kept.every((row, i) => row.dataset.cart === String(sheet.rows[i].cart));
    if (!same)
      list.replaceChildren(
        ...sheet.rows.map((row) => {
          const item = document.createElement("li");
          const button = document.createElement("button");
          button.type = "button";
          button.className = "cart";
          button.dataset.cart = String(row.cart);
          button.append(document.createElement("span"), document.createElement("small"));
          item.append(button);
          return item;
        }),
      );
    list.querySelectorAll("button").forEach((button, i) => {
      const row = sheet.rows[i];
      button.disabled = row.mine || row.full;
      button.toggleAttribute("aria-current", row.mine);
      if (row.mine) button.setAttribute("aria-current", "true");
      button.setAttribute("aria-label", row.label);
      button.firstElementChild.textContent = row.text;
      button.lastElementChild.textContent = row.note ?? "";
    });
    $("carts-title").textContent = sheet.title ?? PICK_CART;
    $("carts-new").hidden = !sheet.open;
    $("carts-new").textContent = NEW_CART;
    $("carts").classList.toggle("asking", Boolean(asking));
    $("carts-confirm").hidden = !asking;
    $("carts-ask").textContent = asking
      ? confirmMove({ cart: asking.cart ?? null, leaving: sheet.leaving, phase: sheet.phase, named: sheet.named })
      : "";
    placeToast();
  }
  function setCartsOpen(open, { focus = false } = {}) {
    if (open === !$("carts").hidden || (open && !sheet)) return;
    if (open) setSayOpen(false);
    asking = null;
    sheetKey = "";
    $("carts").hidden = !open;
    $("servers-open").setAttribute("aria-expanded", String(open));
    drawCarts();
    placeToast();
    if (open && focus) $("carts").querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
    if (!open && $("carts").contains(document.activeElement)) focusWorld();
  }
  /** A guest who would give up a stool or a place in the line is asked first. */
  function pick(choice) {
    if (sheet?.leaving && !asking) {
      asking = choice;
      drawCarts();
      $("carts-yes").focus({ preventScroll: true });
      return;
    }
    setCartsOpen(false);
    onGo(choice);
  }
  // `detail` is 0 for a press of Enter or Space: the keyboard is then walked into the sheet.
  $("servers-open").onclick = (event) => setCartsOpen($("carts").hidden, { focus: event.detail === 0 });
  $("carts-list").addEventListener("click", (event) => {
    const row = event.target.closest("button[data-cart]");
    if (row && !row.disabled) pick({ cart: Number(row.dataset.cart) });
  });
  $("carts-new").onclick = () => pick({ open: true });
  $("carts-yes").onclick = () => pick(asking);
  $("carts-no").onclick = () => setCartsOpen(false);

  const spoken = [];
  let speaking = false;
  const pill = { count: 1, status: "connecting", alley: null, waiting: 0 };
  const lampOf = new Map();
  /**
   * One lantern per cart, kept by cart number so a cart that opens fades in
   * and one that closes dims out over `LAMP_OUT_MS` instead of the row jumping.
   */
  function drawLamps(lamps) {
    const live = new Set(lamps.map((lamp) => lamp.cart));
    for (const lamp of lamps) {
      let el = lampOf.get(lamp.cart);
      if (!el) {
        el = document.createElement("i");
        el.className = "lamp new";
        el.style.order = String(lamp.cart);
        lampOf.set(lamp.cart, el);
        $("lamps").append(el);
        const lit = el;
        requestAnimationFrame(() => lit.classList.remove("new"));
      }
      el.classList.remove("out");
      el.classList.toggle("mine", lamp.mine);
      el.style.setProperty("--fill", lamp.fill.toFixed(2));
    }
    for (const [cart, el] of lampOf) {
      if (live.has(cart) || el.classList.contains("out")) continue;
      el.classList.add("out");
      setTimeout(() => {
        if (!el.classList.contains("out")) return;
        el.remove();
        if (lampOf.get(cart) === el) lampOf.delete(cart);
      }, LAMP_OUT_MS);
    }
  }

  let pillKey = "";
  function drawPill() {
    const model = cartPill({ ...pill, most: narrow.matches ? LAMPS.narrow : LAMPS.most });
    const key = pill.status + JSON.stringify(model);
    if (key === pillKey) return;
    pillKey = key;
    const guests = $("guests");
    guests.dataset.status = pill.status;
    guests.toggleAttribute("data-lamps", model.lamps.length > 0);
    guests.setAttribute("aria-label", model.label);
    $("servers-open").disabled = !model.pick;
    if (!model.pick) setCartsOpen(false);
    $("guests-text").innerHTML = model.parts
      .map((part) => `<span${part.long ? ' class="long"' : ""}>${part.text}</span>`)
      .join("");
    drawLamps(model.lamps);
    $("alley-open").hidden = model.open === null;
    $("alley-open").textContent = model.open === null ? "" : `오늘 밤 포장마차 ${model.open}곳`;
  }

  narrow.addEventListener("change", drawPill);

  /**
   * The festival sheet: one panel for whatever a place of the festival opens
   * (festival/index.js). It lies over the scene, at the bottom on a phone and
   * at the right on a wide screen, and closes with its button, Escape or
   * `closeSheet`. `body` is a node the caller builds and keeps.
   */
  let sheetClose = null;
  function openSheet({ title, body, onClose = null, kind = "" }) {
    sheetClose?.();
    sheetClose = onClose;
    setSayOpen(false);
    setCartsOpen(false);
    onRingClose();
    $("sheet").dataset.kind = kind;
    $("sheet-title").textContent = title;
    $("sheet-body").replaceChildren(body);
    $("sheet").hidden = false;
    game.classList.add("sheeted");
  }
  function closeSheet() {
    if ($("sheet").hidden) return;
    const was = sheetClose;
    sheetClose = null;
    $("sheet").hidden = true;
    game.classList.remove("sheeted");
    $("sheet-body").replaceChildren();
    if ($("sheet").contains(document.activeElement) || document.activeElement === document.body) focusWorld();
    was?.();
  }
  $("sheet-close").onclick = () => closeSheet();

  return {
    look,
    /** 소속 as the start card has it: { campus, cls } or null. */
    get affiliation() {
      return affiliation;
    },
    openSheet,
    closeSheet,
    get sheetOpen() {
      return !$("sheet").hidden;
    },
    /** 장난 받지 않기 as this browser last left it. */
    get calm() {
      return calm;
    },
    toast,
    pop,
    showStamps,
    hideStamps,
    setBar,
    setEmotes,
    setRing,
    setAsk,
    setTools,
    /** A picture is being taken: the controls leave the screen until it is over. */
    setShooting(on) {
      game.classList.toggle("shooting", on);
    },
    /** The seconds of a countdown over the middle of the scene, or null for none. */
    setCount(text) {
      const count = $("count");
      count.textContent = text ?? "";
      count.classList.remove("tick");
      if (text) {
        void count.offsetWidth;
        count.classList.add("tick");
      }
    },
    /** One white blink of the whole screen. A guest who asked for less motion gets none. */
    flash() {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const light = $("flash");
      light.classList.remove("on");
      void light.offsetWidth;
      light.classList.add("on");
    },
    /** Shows a picture with one button, { url, label, press, close }, or puts it away with null. */
    showPicture,
    setLoading(fraction, stage, detail) {
      const percent = Math.round(fraction * 100);
      $("progress-fill").style.width = percent + "%";
      $("progress").setAttribute("aria-valuenow", String(percent));
      $("loading-stage").textContent = stage;
      $("loading-detail").textContent = detail ?? percent + "%";
      if (ready) return;
      $("enter").style.setProperty("--loaded", percent + "%");
      $("enter-label").textContent = `${stage} ${percent}%`;
    },
    /** The alley is built: "골목으로 들어가기" can be pressed. */
    setReady() {
      ready = true;
      $("enter").classList.remove("loading");
      $("enter").style.removeProperty("--loaded");
      $("enter-label").textContent = "골목으로 들어가기";
      $("enter").disabled = false;
    },
    /** The start card, first after loading and again when a full cart turned the guest away (`message`). */
    showStart({ message = null } = {}) {
      $("loading").classList.add("done");
      setTimeout(() => ($("loading").hidden = true), 800);
      setCartsOpen(false);
      setSayOpen(false);
      setRing(null);
      setAsk(null);
      for (const id of ["bar", "say", "tools"]) $(id).hidden = true;
      $("stick").hidden = true;
      $("start").hidden = false;
      $("enter").disabled = !ready;
      if (message) {
        $("servers-note").textContent = message;
        $("servers-note").dataset.held = "1";
        toast(message);
      }
    },
    /** The start card's list of servers (present/tables.js serverRows). */
    setServers(model) {
      servers = model;
      drawServers();
    },
    /** The server the guest picked on the start card, or null while they have picked none. */
    get chosenServer() {
      return chosenServer;
    },
    showGame() {
      $("start").hidden = true;
      $("bar").hidden = false;
      $("say").hidden = false;
      $("tools").hidden = false;
      $("side").hidden = false;
      focusWorld();
    },
    setChips(phrases) {
      $("chips").innerHTML = phrases
        .map((phrase, i) => `<button data-say="${i}">${phrase}</button>`)
        .join("");
    },
    setGuests(count, status) {
      pill.count = count;
      pill.status = status;
      drawPill();
    },
    /** The room client's alley view, or null: this cart's number, its chain's lanterns, the carts open tonight. */
    setAlley(alley) {
      pill.alley = alley;
      drawPill();
    },
    /** How many guests of this cart wait for a stool: the pill's "대기 N". */
    setLine(waiting) {
      if (pill.waiting === waiting) return;
      pill.waiting = waiting;
      drawPill();
    },
    /** The cart sheet's rows (present/tables.js cartSheet), or null when there is nothing to choose. */
    setCarts(model) {
      sheet = model;
      if (!model) setCartsOpen(false);
      else drawCarts();
    },
    closeCarts() {
      setCartsOpen(false);
    },
    /** The line under the cart's name: the weather right now. */
    setSky(text) {
      $("sky").textContent = text;
    },
    setSound(on) {
      $("audio").innerHTML = icon(on ? "sound" : "muted");
      const label = on ? "소리 끄기" : "소리 켜기";
      $("audio").title = label;
      $("audio").setAttribute("aria-label", label);
      $("audio").setAttribute("aria-pressed", String(on));
    },
    setQuality(choice) {
      $("quality").value = choice;
    },
    setStick(visible) {
      $("stick").hidden = !visible;
    },
    addLine,
    /** Takes a guest's lines out of the log. */
    dropLines(guestId) {
      for (const item of [...$("log").children])
        if (item.dataset.guest === guestId) item.remove();
    },
    /** Puts back a line the room would not take, so it is not typed twice. */
    restoreLine() {
      if (field.value) return;
      field.value = sentLine;
      drawCount();
    },
    /** In the eating close-up the log keeps to its newest lines, clear of the bowl. */
    setCloseUp(on) {
      game.classList.toggle("closeup", on);
      runPicture(!on);
    },
    /**
     * Says a line through the live region. Lines of one frame are said
     * together, in order: written one by one, only the last would be read.
     * A hidden tab draws no frame, so no more than `SPOKEN_MOST` wait for one.
     */
    announce(message) {
      spoken.push(message);
      if (spoken.length > SPOKEN_MOST) spoken.shift();
      if (speaking) return;
      speaking = true;
      $("announce").textContent = "";
      requestAnimationFrame(() => {
        speaking = false;
        $("announce").textContent = spoken.splice(0).join(" ");
      });
    },
    showError(message) {
      $("error").hidden = false;
      $("error").textContent = message;
    },
    /** A message that stays over the scene until it is cleared with null. */
    setNotice(message) {
      $("notice").hidden = !message;
      $("notice").textContent = message ?? "";
    },
    focusWorld,
    /** CSS pixels of the canvas that controls cover, so the camera can frame around them. */
    insets() {
      const frame = game.getBoundingClientRect();
      const wide = frame.width > 720;
      if (!$("start").hidden) {
        const card = $("start").getBoundingClientRect();
        return wide
          ? { left: card.right - frame.left, bottom: 0 }
          : { left: 0, bottom: frame.bottom - card.top };
      }
      if (!$("bar").hidden) {
        const bar = $("bar").getBoundingClientRect();
        return { left: 0, bottom: frame.bottom - bar.top };
      }
      return { left: 0, bottom: 0 };
    },
    isTyping() {
      return Boolean(document.activeElement?.matches?.("input, select, textarea"));
    },
    get stick() {
      return $("stick");
    },
  };
}
