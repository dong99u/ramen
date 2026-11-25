import { cleanLine, graphemes, lineLimits } from "../../shared/chat.js";
import { CAMPUSES, CLASSES, readAffiliation } from "../../shared/festival.js";
import { cleanName, limits } from "../../shared/protocol.js";
import { bodies, fullBowl, scarfColors } from "../config.js";
import { icon } from "../icons.js";
import { SIDES, TONES } from "../play/session.js";
import { LOG } from "../present/speech.js";
import { LAMPS, NEW_CART, PICK_CART, cartPill, confirmMove } from "../present/tables.js";
import { createWheel } from "./wheel.js";

const $ = (id) => document.getElementById(id);
const LAMP_OUT_MS = 2000;
const BODY_LABEL = { a: "하나", b: "두리", c: "세나", d: "네오" };
const STORE = "ramen-guest";
const CALM_STORE = "ramen-calm";
/**
 * Pixels the things that float over the world keep from the edges of the
 * screen: the top row of buttons above, the rest around. A prompt beside a
 * guest stands `beside` pixels to the right of them; a bubble over a head
 * stands `over` pixels above it, clear of the name tag.
 */
const FLOAT = { top: 64, edge: 10, beside: 26, over: 40, docked: 78, low: 0.62 };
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

/** Enter talks when the help box has no use for it; T always does. */
const TALK_KEYS = ["Enter", "NumpadEnter", "KeyT"];
/** 놀이터 놀이의 몸짓: the keys of the dash and of the first and second shout (hud.js `setMoves`). */
const MOVE_KEYS = { KeyC: { of: "dash" }, Digit1: { of: "calls", n: 0 }, Digit2: { of: "calls", n: 1 } };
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
 * The HTML controls: loading, start card, the help box in the corner, the
 * prompt and the request bubble that float over the world, the action wheel,
 * the chat line and the log of what was said, the cart pill and its sheet,
 * mute, invite link, quality select, toasts and the live region. It draws what
 * it is given and reports clicks and keys. It keeps no visit state.
 *
 * Keys, like a game's: E does what the prompt in the world offers, Tab held
 * opens the wheel, T or Enter the chat line, Y and N answer a request, and the
 * help box's own keys (주문하기 Enter, 일어서기 X…) are printed on its key-caps.
 * On a touch screen every key-cap is itself the button.
 *
 * `onSay(said)` gets a greeting's number or a typed line and answers false when
 * it could not be sent; `onHide(guestId)` is the viewer asking not to hear a guest;
 * `onGo(choice)` is a cart picked in the sheet, `{ cart }` or `{ open: true }`.
 *
 * 놀이: the prompt, the wheel and the request bubble are drawn from what the
 * play registry offers ({ kind, label, icon, off }), so this file knows no
 * kind. `onUse()` is E or a press on the prompt; `onWheel({ self })` answers
 * the wheel to open (of the guest in focus, or the guest's own with `self`);
 * `onPlay(kind, guestId, pick)` is a slice of the wheel (guestId null on the
 * guest's own wheel; `pick` the number of the choice of a kind that has
 * several; a slice that is `off` reports its press too, so the guest can be
 * told why), `onWheelOpened({ guest, via })` the wheel coming up,
 * `onAnswer(n, yes)` the answer to the request `n`, `onCalm(on)` the 장난 받지
 * 않기 switch on the guest's own wheel, `onUnfocus()` Escape letting go of a
 * guest picked by a tap, `onLeaveGame()` the 나가기 of the game's banner (X),
 * `onHostGame(action)` its host's key (Z): "start" or "regather",
 * `onDash()` the dash (C, or its round button) and `onCall(what)` a shout
 * (1 and 2, or its button), `onGuide(kind)` the band's 놀이 방법 key (?).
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
  onUse,
  onWheel,
  onWheelOpened,
  onAnswer,
  onCalm,
  onUnfocus,
  onLeaveGame,
  onHostGame,
  onDash,
  onCall,
  onGuide,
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
   * The start card's line about the door (present/tables.js doorLine). What a
   * full room said when it turned the guest away stays until they try it again.
   */
  let door = null;
  let turned = null;
  const drawDoor = () => ($("door").textContent = turned ?? door ?? "");

  $("start").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!ready) return;
    const name = cleanName($("name").value);
    try {
      localStorage.setItem(STORE, JSON.stringify({ name, ...look, aff: affiliation }));
    } catch {}
    $("enter").disabled = true;
    turned = null;
    drawDoor();
    onStart({ name, look: { ...look }, aff: affiliation, affBefore: readAffiliation(stored.aff) });
  });

  const narrow = matchMedia("(max-width: 720px)");
  let toastTimer;
  /**
   * On a phone the cart sheet lies where a toast would: while it is open the toast goes under it. So does the band
   * of a 놀이터 놀이, with the help box under that: the toast goes under them both.
   */
  function placeToast() {
    const bottom = (id) => $(id).getBoundingClientRect().bottom;
    const over = !narrow.matches ? 0 : !$("carts").hidden ? bottom("carts") : !$("playground").hidden ? Math.max(bottom("playground"), bottom("help")) : 0;
    $("toast").style.top = over ? `${Math.round(over + 8)}px` : "";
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
    if (event.detail && document.activeElement?.matches?.("button") && !$("help").hidden) focusWorld();
  });

  let helpKey = "";
  let actions = [];
  $("help-actions").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-act]");
    if (button && !button.disabled) onAction(button.dataset.act);
  });

  /** A countdown changes every second; the key-caps are rebuilt only when something else does, so a press is never lost between two of them. */
  const counted = (seconds) => `${seconds}초`;
  /** One key-cap: the key, then what it does. A cap with a glyph (◀ ▶) shows the glyph and says its label. */
  function keyCap(action) {
    const classes = ["key", action.primary ? "main" : "", action.festive ? "festive" : ""].join(" ");
    const pressed = action.pressed === undefined ? "" : ` aria-pressed="${action.pressed}"`;
    const label = action.glyph ? ` aria-label="${action.label}" title="${action.label}"` : "";
    const count = action.seconds === undefined ? "" : `<span class="count">${counted(action.seconds)}</span>`;
    const lead = action.lead ? `<span class="lead">${action.lead}</span>` : "";
    const what = action.glyph ? `<span class="glyph">${action.glyph}</span>` : `<span>${lead}${action.label}</span>`;
    return `<button type="button" class="${classes}" data-act="${action.id}"${pressed}${label} ${action.disabled ? "disabled" : ""}><kbd>${action.hint}</kbd>${what}${count}</button>`;
  }
  /**
   * The help box (present/tables.js `actionBar`): what the guest is doing, in
   * the top left corner as a game's help text, and the keys that do the next
   * thing. `call` marks the box while the line calls the guest.
   */
  function setHelp(model) {
    const key = JSON.stringify(model, (name, value) => (name === "seconds" ? undefined : value));
    if (key === helpKey) {
      for (const action of model.actions) {
        if (action.seconds === undefined) continue;
        const count = $("help-actions").querySelector(`[data-act="${action.id}"] .count`);
        if (count && count.textContent !== counted(action.seconds)) count.textContent = counted(action.seconds);
      }
      return;
    }
    helpKey = key;
    actions = model.actions;
    $("help").classList.toggle("call", Boolean(model.call));
    $("help").classList.toggle("idle", Boolean(model.idle));
    $("help-status").textContent = model.status;
    $("help-detail").textContent = model.detail;
    $("help-dots").innerHTML =
      model.remaining === undefined
        ? ""
        : Array.from(
            { length: fullBowl },
            (_, i) => `<i class="${i < model.remaining ? "" : "empty"}"></i>`,
          ).join("");
    const focused = document.activeElement?.dataset?.act;
    $("help-actions").innerHTML = model.actions.map(keyCap).join("");
    if (focused)
      $("help-actions").querySelector(`[data-act="${focused}"]:not(:disabled)`)?.focus({ preventScroll: true });
  }

  /** The scene has the keyboard: nothing of the page (a button, a field) holds it. */
  const worldHasKeys = () => [null, document.body, $("world")].includes(document.activeElement);

  window.addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
    if (wheel.isOpen) return wheel.key(event);
    // A picture's countdown or a round at the shooting gallery has the screen: no prompt, no wheel.
    if (event.repeat || game.classList.contains("shooting")) return;
    const typing = document.activeElement?.matches?.("input, select, textarea");
    if (typing || $("help").hidden || !$("carts").hidden || !$("sheet").hidden) return;
    if (event.code === "KeyM") {
      $("audio").click();
      return;
    }
    if (askN !== null && (event.code === "KeyY" || event.code === "KeyN")) {
      event.preventDefault();
      onAnswer(askN, event.code === "KeyY");
      return;
    }
    // Tab moves between the page's buttons as ever while one of them has the keyboard.
    if (event.code === "Tab" && worldHasKeys()) {
      event.preventDefault();
      openWheel(onWheel({ self: false }), { held: true, via: "key" });
      return;
    }
    if (event.code === "KeyE" && prompt) {
      event.preventDefault();
      onUse();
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
    // 놀이터 놀이: X is the banner's 나가기, unless the help box has an X of its own (a place in the line), and Z its host's key.
    const key = { KeyX: leaveKey, KeyZ: hostKey }[event.code];
    if (key && !$("playground").hidden && !key.button.hidden) {
      event.preventDefault();
      key.press();
      return;
    }
    // 놀이 방법: ? on a band that has the key opens the card of its game, and closes one that is open.
    if (event.code === "Slash" && guideKind && !$("playground").hidden && !$("band-guide").hidden) {
      event.preventDefault();
      if ($("guide").hidden) onGuide(guideKind);
      else showGuide(null);
      return;
    }
    // 놀이터 놀이의 몸짓: C is the dash, 1 and 2 the shouts the guest has just now.
    const move = MOVE_KEYS[event.code];
    if (move && moves[move.of]?.[move.n ?? 0]) {
      event.preventDefault();
      pressMove(move);
      return;
    }
    if (!TALK_KEYS.includes(event.code) || (onButton && hint === "Enter")) return;
    event.preventDefault();
    setChatOpen(true);
  });
  window.addEventListener("keyup", (event) => {
    if (event.code === "Tab") wheel.release();
  });
  // A Tab held while the window lost the keyboard never comes up: the wheel goes.
  window.addEventListener("blur", () => wheel.release());

  $("audio").onclick = () => onMute();
  $("invite").onclick = () => onInvite();
  $("quality").onchange = () => {
    onQuality($("quality").value);
    focusWorld();
  };
  const field = $("line-text");
  /**
   * The chat line: a slim field at the bottom left, under the log of what was
   * said, opened with T or Enter (or 말하기 on the wheel) and closed by sending,
   * Escape or a press elsewhere. While it is open the log shows its older lines too.
   */
  function setChatOpen(open) {
    if (open) {
      setCartsOpen(false);
      wheel.close();
    }
    $("line").hidden = !open;
    game.classList.toggle("talking", open);
    if (open) field.focus({ preventScroll: true });
    if (!open && $("line").contains(document.activeElement)) focusWorld();
  }
  game.addEventListener("pointerdown", (event) => {
    // 놀이 방법: a press anywhere else puts the card away; the band's own keys and the thumbs' controls are pressed through it.
    if (!$("guide").hidden && !event.target.closest("#guide, #playground, #stick, #jump, #help")) showGuide(null);
    if (!event.target.closest("#line, #log")) setChatOpen(false);
    if (!event.target.closest("#carts, #servers-open")) setCartsOpen(false);
    if (!event.target.closest("#log")) closeOffer();
  });
  window.addEventListener("keydown", (event) => {
    if (event.code !== "Escape" || event.isComposing || wheel.isOpen) return;
    if (!$("sheet").hidden) return closeSheet();
    if (!$("guide").hidden) return showGuide(null);
    setChatOpen(false);
    setCartsOpen(false);
    closeOffer();
    onUnfocus();
  });

  /** The greetings, said from the guest's own wheel (인사말). */
  let phrases = [];
  let greetedAt = -Infinity;
  /**
   * The room takes one greeting in so many milliseconds (room-core `sayMs`): a
   * greeting chosen sooner after the last is said once the room will take it,
   * not dropped.
   */
  const GREET_MS = 1300;
  /**
   * What the guest's own wheel adds to the emotes the game gives it: the
   * greetings, the chat line and the 장난 받지 않기 switch. Each is the HUD's
   * own, so a slice of them never reaches `onPlay`.
   */
  const OWN = {
    greet: {
      slice: () => ({ id: "greet", label: "인사말", icon: "message", picks: phrases }),
      choose(pick) {
        const wait = greetedAt + GREET_MS - performance.now();
        greetedAt = performance.now() + Math.max(0, wait);
        if (wait > 0) setTimeout(() => onSay(pick), wait);
        else onSay(pick);
      },
    },
    chat: { slice: () => ({ id: "chat", label: "말하기", icon: "send" }), choose: () => setChatOpen(true) },
    calm: {
      slice: () => ({ id: "calm", label: "장난 받지 않기", icon: "calm", pressed: calm }),
      choose() {
        calm = !calm;
        try {
          localStorage.setItem(CALM_STORE, calm ? "yes" : "no");
        } catch {}
        onCalm(calm);
      },
    },
  };
  const wheel = createWheel({
    root: $("wheel"),
    onChoose(item, target, pick) {
      if (!target && Object.hasOwn(OWN, item.id)) OWN[item.id].choose(pick);
      else onPlay(item.id, target, pick);
      if (!$("line").contains(document.activeElement)) focusWorld();
    },
    onClose() {
      game.classList.remove("wheeling");
    },
  });
  /**
   * Opens the wheel for what `onWheel` answered: { title, target, items }, each
   * item a play offer ({ kind, label, icon, off, picks }). The guest's own
   * wheel (no target) has the HUD's own slices after the emotes.
   */
  function openWheel(model, { held = false, via, expand = null } = {}) {
    if (!model) return;
    setChatOpen(false);
    setCartsOpen(false);
    const plays = model.items.map(({ kind, label, icon: look, off, picks }) => ({ id: kind, label, icon: look, off: Boolean(off), picks }));
    const items = model.target ? plays : [...plays, ...Object.values(OWN).map((own) => own.slice())];
    wheel.open({ title: model.title, target: model.target, items }, { held, expand });
    game.classList.add("wheeling");
    onWheelOpened({ guest: Boolean(model.target), via });
  }
  $("chat").onclick = () => openWheel(onWheel({ self: true }), { via: "button" });

  /**
   * The prompt over the thing in focus, or null for none:
   * { id, x, y, beside, verbs: [{ key, label, off }], more }, x and y the
   * anchor's place on the canvas in CSS pixels. It stands over the anchor, or
   * `beside` it (a guest, whose face it would hide), kept on the screen. Each
   * key-cap is a button: a tap on a phone does what E does. "더 보기" (Tab) opens
   * the wheel of the guest in focus.
   */
  let prompt = null;
  let promptKey = "";
  function setPrompt(model) {
    const el = $("prompt");
    prompt = model;
    if (!model) {
      if (!el.hidden && el.contains(document.activeElement)) focusWorld();
      el.hidden = true;
      promptKey = "";
      return;
    }
    const key = JSON.stringify([model.id, model.verbs, model.more, model.beside]);
    if (key !== promptKey) {
      promptKey = key;
      const verbs = model.verbs.map(
        (verb) => `<button type="button" class="key main" data-use${verb.off ? ' aria-disabled="true"' : ""}><kbd>${verb.key}</kbd><span></span></button>`,
      );
      const more = model.more ? [`<button type="button" class="key" data-more><kbd>Tab</kbd><span>더 보기</span></button>`] : [];
      el.innerHTML = [...verbs, ...more].join("");
      el.querySelectorAll("[data-use] span").forEach((span, i) => (span.textContent = model.verbs[i].label));
      el.classList.toggle("beside", Boolean(model.beside));
      el.hidden = false;
    }
    float(el, model, model.beside ? "beside" : "over");
  }
  $("prompt").addEventListener("click", (event) => {
    if (event.target.closest("[data-use]")) onUse();
    else if (event.target.closest("[data-more]")) openWheel(onWheel({ self: false }), { via: "prompt" });
  });

  /**
   * Puts an element that floats over the world at its anchor ({ x, y } in CSS
   * pixels of the canvas, or null x for none in view), kept inside the screen:
   * `over` stands it above the point, `beside` to its side, and with no point
   * it waits at the top in the middle (`docked`), or lower down for a prompt that
   * is always docked (`dock: "low"`, at `FLOAT.low` of the height).
   */
  function float(el, at, how) {
    const frame = game.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    let x;
    let y;
    if (at.x === null || at.x === undefined) {
      x = (frame.width - box.width) / 2;
      y = at.dock === "low" ? frame.height * FLOAT.low : FLOAT.docked;
    } else if (how === "beside") {
      // Beside on the right, or on the left near the right edge: never pushed back over the guest it is about.
      x = at.x + FLOAT.beside + box.width <= frame.width - FLOAT.edge ? at.x + FLOAT.beside : at.x - FLOAT.beside - box.width;
      y = at.y - box.height / 2;
    } else {
      x = at.x - box.width / 2;
      y = at.y - box.height - (how === "head" ? FLOAT.over : 0);
    }
    x = Math.min(frame.width - box.width - FLOAT.edge, Math.max(FLOAT.edge, x));
    y = Math.min(frame.height - box.height - FLOAT.edge, Math.max(FLOAT.top, y));
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  let toolKey = "";
  let tools = [];
  /** The buttons that stand beside the scene, from the play registry's offers: { kind, label, icon, off, key }. */
  function setTools(list) {
    const key = JSON.stringify(list.map((offer) => [offer.kind, offer.label, offer.icon, Boolean(offer.off)]));
    tools = list;
    if (key === toolKey) return;
    toolKey = key;
    // A phone's game band hangs under this column (style.css), however many buttons it has.
    game.style.setProperty("--side-n", String(Math.max(1, list.length)));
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
    if (typing || wheel.isOpen || $("help").hidden || $("side").hidden || !$("sheet").hidden || game.classList.contains("closeup")) return;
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

  /** 장난 받지 않기, as this browser last left it: a switch on the guest's own wheel. */
  let calm = false;
  try {
    calm = localStorage.getItem(CALM_STORE) === "yes";
  } catch {}
  $("jump").innerHTML = icon("jump");

  let askN = null;
  /**
   * The request bubble, or null for none: { n, line, seconds, yes, no, x, y }.
   * It floats over the head of the guest who asks (x, y in CSS pixels of the
   * canvas), or at the top of the screen with no head in view (x null).
   * `yes` and `no` are the words of its two key-caps, 받기 and 거절 when it
   * names none; Y and N press them, and so does a tap.
   */
  function setAsk(model) {
    const shown = Boolean(model);
    if ($("ask").hidden === shown) {
      if (!shown && $("ask").contains(document.activeElement)) focusWorld();
      $("ask").hidden = !shown;
    }
    askN = model?.n ?? null;
    if (!model) return;
    if ($("ask-line").textContent !== model.line) $("ask-line").textContent = model.line;
    for (const [id, label] of [["ask-yes-label", model.yes ?? ASK.yes], ["ask-no-label", model.no ?? ASK.no]])
      if ($(id).textContent !== label) $(id).textContent = label;
    const left = counted(Math.max(0, model.seconds));
    if ($("ask-count").textContent !== left) $("ask-count").textContent = left;
    float($("ask"), model, "head");
  }
  // What a key of a running game does cannot be taken back (나가기, 다시 모으기): it wants a second press within three seconds.
  const SURE_MS = 3000;
  /** A key of the band, { button, press, set }: `set(label, asks)` is what it says and whether it wants the second press, `press` a press of it, which does `done` once it is sure. */
  function sureKey(id, done) {
    const button = $(id);
    const span = button.querySelector("span");
    let label = "";
    let asks = false;
    let sure = 0;
    const say = (text) => {
      if (span.textContent !== text) span.textContent = text;
    };
    const press = () => {
      if (asks && performance.now() > sure) {
        sure = performance.now() + SURE_MS;
        say("한 번 더");
        setTimeout(() => performance.now() >= sure && say(label), SURE_MS + 20);
        return;
      }
      sure = 0;
      say(label);
      done();
    };
    button.onclick = () => {
      press();
      focusWorld();
    };
    return {
      button,
      press,
      set(text, wants) {
        asks = wants;
        if (text === label) return;
        label = text;
        sure = 0;
        say(label);
      },
    };
  }
  /**
   * 놀이터 놀이의 몸짓, as `setMoves` last had them: `dash` [{ ready }] or none, and `calls` [{ what, label, icon,
   * ready }], `ready` 0..1 how far each has come back (1: it can be done).
   */
  let moves = { dash: [], calls: [] };
  let movesKey = "";
  function pressMove({ of, n = 0 }) {
    const move = moves[of][n];
    if (!move) return;
    if (of === "dash") onDash();
    else onCall(move.what);
  }
  $("dash").insertAdjacentHTML("afterbegin", icon("dash"));
  // A thumb's press counts as it lands, not as it lifts: a dash is of the moment.
  $("dash").addEventListener("pointerdown", (event) => {
    event.preventDefault();
    pressMove({ of: "dash" });
  });
  for (const n of [0, 1])
    for (const id of [`call-${n}`, `band-call-${n}`])
      $(id).onclick = () => {
        pressMove({ of: "calls", n });
        focusWorld();
      };
  /** 놀이 방법: the game whose card the band's key opens, and the role brief as it was last drawn. */
  let guideKind = null;
  let briefKey = "";
  let briefShut = false;
  let briefAt = 0;
  /** How long after a role is dealt its brief comes up: the card of the role's reveal has the screen first (play/session.js `TONES.start`). */
  const BRIEF_AFTER_MS = TONES.start.seconds * 1000 + 150;
  $("band-guide").onclick = () => {
    if ($("guide").hidden) onGuide(guideKind);
    else showGuide(null);
    focusWorld();
  };
  $("guide-close").onclick = $("guide-ok").onclick = () => showGuide(null);
  $("brief-close").onclick = () => {
    briefShut = true;
    $("brief").hidden = true;
    focusWorld();
  };
  /** Where the card of 놀이 방법 has room: under the band where the band is in its way, and on a phone over the stick and the jump button. */
  function placeGuide() {
    const frame = game.getBoundingClientRect();
    const band = $("playground").hidden ? null : $("playground").getBoundingClientRect();
    if (narrow.matches) {
      const thumbs = ["stick", "jump"].map((id) => $(id)).filter((node) => !node.hidden).map((node) => node.getBoundingClientRect().top);
      const side = $("side").hidden ? 0 : $("side").getBoundingClientRect().bottom;
      game.style.setProperty("--guide-top", `${Math.round(Math.max(band ? band.bottom : 0, band ? 0 : side, 56) - frame.top + 8)}px`);
      game.style.setProperty("--guide-bottom", `${Math.round(frame.bottom - Math.min(frame.bottom - 8, ...thumbs) + 8)}px`);
      return;
    }
    const card = $("guide").getBoundingClientRect();
    game.style.setProperty("--guide-top", `${band && band.right > card.left - 8 ? Math.round(band.bottom - frame.top + 8) : 60}px`);
  }
  /**
   * 놀이 방법: the card of a game, { kind, name, native, intro, steps: [{ icon, title, text }], win: [line],
   * controls: [{ key, does }], touch } (play/playground.js `guideCard`), or null to put it away. It is no modal:
   * the guest walks on under it, and its host starts the game with it open. It closes with its buttons, Escape,
   * ? and a press outside it.
   */
  function showGuide(card) {
    const panel = $("guide");
    if (!card) {
      if (panel.hidden) return;
      panel.hidden = true;
      game.classList.remove("guiding");
      if (panel.contains(document.activeElement)) focusWorld();
      return;
    }
    $("guide-title").textContent = card.name;
    $("guide-intro").textContent = card.intro;
    $("guide-steps").replaceChildren(
      ...card.steps.map((step, n) => {
        const item = document.createElement("li");
        const glyph = document.createElement("span");
        glyph.className = "guide-icon";
        glyph.innerHTML = icon(step.icon) + `<em>${n + 1}</em>`;
        const title = document.createElement("strong");
        title.textContent = step.title;
        const text = document.createElement("span");
        text.className = "guide-text";
        text.textContent = step.text;
        item.append(glyph, title, text);
        return item;
      }),
    );
    $("guide-win").replaceChildren(
      ...card.win.map((line) => {
        const item = document.createElement("li");
        item.textContent = line;
        return item;
      }),
    );
    $("guide-controls-title").textContent = card.touch ? "엄지로 하는 법" : "키보드로 하는 법";
    $("guide-controls").replaceChildren(
      ...card.controls.flatMap(({ key, does }) => {
        const [term, what] = [document.createElement("dt"), document.createElement("dd")];
        term.textContent = key;
        what.textContent = does;
        return [term, what];
      }),
    );
    panel.dataset.kind = card.kind;
    panel.hidden = false;
    game.classList.add("guiding");
    $("guide-body").scrollTop = 0;
    placeGuide();
  }
  /** One role's brief written into the card at the side or the block behind shut eyes. */
  function writeBrief(root, brief) {
    const badge = root.querySelector(".brief-badge");
    badge.textContent = brief.badge;
    badge.style.setProperty("--side", SIDES[brief.side].colour);
    badge.style.setProperty("--side-ink", SIDES[brief.side].ink);
    root.querySelector(".brief-goal").textContent = brief.goal;
    root.querySelector(".brief-watch").textContent = brief.watch;
    root.querySelector(".brief-how").textContent = brief.how;
  }
  /** 내 역할: the brief of the band's model (play/guide.js `briefOf`), on the dark screen under the count or as the card at the side, a beat after the role was dealt; null puts it away. */
  function drawBrief(model) {
    const brief = model?.brief ?? null;
    const key = brief ? JSON.stringify(brief) : "";
    if (key !== briefKey) {
      briefKey = key;
      briefShut = false;
      briefAt = performance.now() + BRIEF_AFTER_MS;
      if (brief) for (const id of ["brief", "dark-brief"]) writeBrief($(id), brief);
    }
    const shown = Boolean(brief) && !briefShut && performance.now() >= briefAt;
    $("dark-brief").hidden = !(shown && model.dark);
    $("brief").hidden = !(shown && !model.dark);
  }
  const leaveKey = sureKey("playground-leave", () => onLeaveGame());
  /** What the host's key says to the room when it is pressed: "start" or "regather". */
  let hostAction = null;
  const hostKey = sureKey("playground-host", () => onHostGame(hostAction));
  /** One chip of the band's roster: the side's dot (for the 술래 and for a winner, the side's word in its colour) and the name; `dim` is one who lost, and `host` the guest whose game it is, who wears a crown. */
  function rosterChip({ name, side, badge, me, dim = false, host = false }) {
    const { colour, ink, lead = false, struck = false } = SIDES[side];
    const chip = document.createElement("li");
    chip.className = ["chip", lead ? "lead" : "", struck ? "struck" : "", me ? "me" : "", dim ? "dim" : ""].filter(Boolean).join(" ");
    chip.style.setProperty("--side", colour);
    chip.style.setProperty("--side-ink", ink);
    chip.title = [name, badge, host ? "연 손님" : null].filter(Boolean).join(" · ");
    const dot = document.createElement(lead ? "b" : "i");
    if (lead) dot.textContent = badge;
    const text = document.createElement("span");
    text.textContent = name;
    chip.append(dot, text);
    if (host) {
      const crown = document.createElement("em");
      crown.textContent = "♛";
      chip.append(crown);
    }
    return chip;
  }
  let rosterKey = "";
  let bandKey = "";
  /** The band changed what it says: on a phone the help box and the toast make room under it. */
  function settleBand(model) {
    const key = model ? JSON.stringify(model, (name, value) => (name === "time" || name === "dark" ? undefined : value)) + narrow.matches : "";
    if (key === bandKey) return;
    bandKey = key;
    if (model && narrow.matches) game.style.setProperty("--band-b", `${Math.round($("playground").getBoundingClientRect().bottom)}px`);
    else game.style.removeProperty("--band-b");
    if ($("toast").classList.contains("show")) placeToast();
    if (!$("guide").hidden) placeGuide();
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
    setChatOpen(false);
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
    $("carts-title").textContent = PICK_CART;
    $("carts-new").hidden = !sheet.open;
    $("carts-new").textContent = NEW_CART;
    $("carts").classList.toggle("asking", Boolean(asking));
    $("carts-confirm").hidden = !asking;
    $("carts-ask").textContent = asking
      ? confirmMove({ cart: asking.cart ?? null, leaving: sheet.leaving, phase: sheet.phase })
      : "";
    placeToast();
  }
  function setCartsOpen(open, { focus = false } = {}) {
    if (open === !$("carts").hidden || (open && !sheet)) return;
    if (open) setChatOpen(false);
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
    $("servers-open").hidden = model.chain === false;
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
    setChatOpen(false);
    setCartsOpen(false);
    wheel.close();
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

  /** The seconds of a countdown over the middle of the scene, or null for none. */
  function setCount(text) {
    const count = $("count");
    count.textContent = text ?? "";
    count.classList.remove("tick");
    if (text) {
      void count.offsetWidth;
      count.classList.add("tick");
    }
  }
  /** 놀이터 놀이: the second of a gathering's countdown that is up, and the timer that takes a moment's card down. */
  let bandCount = null;
  let momentTimer;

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
    showStamps,
    hideStamps,
    setHelp,
    setPrompt,
    setAsk,
    setTools,
    openWheel,
    /** Puts the wheel away, as Escape does. */
    closeWheel() {
      wheel.close();
    },
    get wheelOpen() {
      return wheel.isOpen;
    },
    /** What the wheel shows, for the browser test (wheel.js `describe`). */
    get wheel() {
      return wheel.describe();
    },
    /** A picture is being taken: the controls leave the screen until it is over. */
    setShooting(on) {
      game.classList.toggle("shooting", on);
    },
    setCount,
    /**
     * 놀이터 놀이: the card of a moment (play/session.js `moment`), { tone, title, sub }: the big word of what just
     * happened over the middle of the scene, in the colour and for the seconds of its tone (`TONES`); the card of
     * a result is larger and stays longer. It takes no press and is read by nobody's screen reader: the sentence
     * of the same event is announced.
     */
    moment({ tone, title, sub }) {
      const { side, seconds, big = false, result = false } = TONES[tone];
      const card = $("moment");
      $("moment-title").textContent = title;
      $("moment-sub").textContent = sub;
      card.dataset.tone = tone;
      card.classList.toggle("big", big);
      card.classList.toggle("result", result);
      card.style.setProperty("--moment-colour", SIDES[side].colour);
      card.style.setProperty("--moment-ink", SIDES[side].ink);
      card.style.setProperty("--moment-seconds", `${seconds}s`);
      // What was being said over the scene makes way: the card is the news now.
      if (!$("toast").classList.contains("pick")) $("toast").classList.remove("show");
      card.hidden = false;
      card.classList.remove("on");
      void card.offsetWidth;
      card.classList.add("on");
      clearTimeout(momentTimer);
      momentTimer = setTimeout(() => (card.hidden = true), seconds * 1000);
    },
    /**
     * 놀이터 놀이: the band of the game that is on (play/session.js `band`), { size, title, detail, step, hint, time,
     * last, dark, leave, host, roster, result }, or null for none. `last` is the last seconds of a round: the time beats
     * in the alarm colour. `size` is how much of it there is: "full" for a guest who
     * plays, "watch" for one who stands by, "chip" for one elsewhere in the room. `step` is the one thing to do
     * next and `hint` how; `roster` [{ name, side, badge, me, dim }] is a chip a player. `dark` { count, line, words } shuts
     * the screen behind a count: the 술래's eyes. `leave` puts 나가기 on it, and "ask" makes it want a second press.
     * `host` { action, label, ask } is the key of the guest whose game it is (play/session.js `hostKey`), beside 나가기; in the roster that guest's chip has `host`.
     * `count` is a second of the last of a gathering, big over the middle of the scene (`setCount`).
     */
    setGame(model) {
      const count = model?.count ?? null;
      if (count !== bandCount) setCount((bandCount = count));
      $("playground").hidden = !model;
      $("dark").hidden = !model?.dark;
      // What the rest of the screen does about it (style.css): the prompt's keys grow beside a band, and a phone's help box is put away while its guest plays and while a result is up.
      if ((game.dataset.band ?? "") !== (model?.size ?? "")) game.dataset.band = model?.size ?? "";
      game.classList.toggle("playing", Boolean(model?.leave || model?.result));
      drawBrief(model);
      guideKind = model?.guide?.kind ?? null;
      $("band-guide").hidden = !model?.guide;
      if (!model) return settleBand(null);
      if (model.guide && $("band-guide").querySelector("span").textContent !== model.guide.label) $("band-guide").querySelector("span").textContent = model.guide.label;
      $("playground").classList.toggle("teaching", Boolean(model.first));
      $("playground").dataset.size = model.size;
      // Behind shut eyes the count is the whole screen: the banner would say it twice, and keeps only its 나가기.
      $("playground").classList.toggle("blind", Boolean(model.dark));
      // Words behind shut eyes (a chant) are set smaller than a count.
      $("dark").classList.toggle("words", Boolean(model.dark?.words));
      $("playground-leave").hidden = !model.leave;
      leaveKey.set("나가기", model.leave === "ask");
      hostKey.button.hidden = !model.host;
      hostAction = model.host?.action ?? null;
      if (model.host) {
        hostKey.set(model.host.label, model.host.ask);
        hostKey.button.classList.toggle("ask", model.host.ask);
      }
      $("playground").classList.toggle("result", Boolean(model.result));
      $("playground").classList.toggle("last", Boolean(model.last));
      const texts = {
        "playground-title": model.title,
        "playground-detail": model.detail,
        "playground-step": model.step ?? "",
        "playground-hint": model.hint ?? "",
        "playground-first": model.first?.line ?? "",
        "playground-time": model.time ?? "",
        "dark-count": model.dark?.count ?? "",
        "dark-line": model.dark?.line ?? "",
      };
      for (const [id, text] of Object.entries(texts)) if ($(id).textContent !== text) $(id).textContent = text;
      const roster = JSON.stringify(model.roster);
      if (roster !== rosterKey) {
        rosterKey = roster;
        $("playground-roster").replaceChildren(...model.roster.map(rosterChip));
      }
      settleBand(model);
    },
    /**
     * 놀이터 놀이의 몸짓: the dash and the shouts of the guest right now, { dash: { ready } | null, calls: [{ what,
     * label, icon, ready }] }, `ready` 0..1 how far each has come back from its last use. The dash is a round
     * button whose rim fills as it comes back (over the jump button on a phone, in the corner with its key C with
     * a mouse); a shout is a button with its word (over the dash on a phone, a key of the band, 1 and 2, with a
     * mouse). One that is not ready is dimmed and still pressed: the room says how long.
     */
    setMoves({ dash = null, calls = [] } = {}) {
      moves = { dash: dash ? [dash] : [], calls };
      $("moves").hidden = !dash && !calls.length;
      $("dash").hidden = !dash;
      if (dash) {
        $("dash").style.setProperty("--ready", String(Math.round(dash.ready * 100) / 100));
        $("dash").classList.toggle("ready", dash.ready >= 1);
      }
      const key = JSON.stringify(calls.map(({ what, label, icon: glyph }) => [what, label, glyph]));
      for (const n of [0, 1]) {
        const call = calls[n] ?? null;
        for (const id of [`call-${n}`, `band-call-${n}`]) {
          const button = $(id);
          button.hidden = !call;
          if (!call) continue;
          button.classList.toggle("wait", call.ready < 1);
          if (key === movesKey) continue;
          button.querySelector("span").innerHTML = icon(call.icon) + `<b></b>`;
          button.querySelector("b").textContent = call.label;
          button.setAttribute("aria-label", call.label);
        }
      }
      movesKey = key;
    },
    showGuide,
    /** Whether the card of 놀이 방법 is open, and of which game. */
    get guide() {
      return $("guide").hidden ? null : $("guide").dataset.kind;
    },
    /** The dash was done: its button gives for a moment. */
    dashed() {
      const button = $("dash");
      button.classList.add("go");
      setTimeout(() => button.classList.remove("go"), 160);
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
      setChatOpen(false);
      wheel.close();
      setPrompt(null);
      setAsk(null);
      for (const id of ["help", "talk", "tools"]) $(id).hidden = true;
      $("stick").hidden = $("jump").hidden = true;
      $("start").hidden = false;
      $("enter").disabled = !ready;
      if (message) {
        turned = message;
        drawDoor();
        toast(message);
      }
    },
    /** The start card's line about the door, or null for none. */
    setDoor(text) {
      door = text;
      drawDoor();
    },
    showGame() {
      $("start").hidden = true;
      $("help").hidden = false;
      $("talk").hidden = false;
      $("tools").hidden = false;
      $("side").hidden = false;
      focusWorld();
    },
    /** The greetings of the guest's own wheel (인사말), in the order the room numbers them. */
    setChips(list) {
      phrases = list;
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
    /** The touch stick, and beside it the jump button for a guest who may jump there (`jump`). */
    setStick(visible, jump = visible) {
      $("stick").hidden = !visible;
      game.classList.toggle("sticking", visible);
      $("jump").hidden = !jump;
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
    /** On a stool, where the scene's top left is the owner: the help box keeps to another corner (style.css). */
    setSeated(on) {
      game.classList.toggle("seated", on);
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
      return { left: 0, bottom: 0 };
    },
    isTyping() {
      return Boolean(document.activeElement?.matches?.("input, select, textarea"));
    },
    get stick() {
      return $("stick");
    },
    get jumpButton() {
      return $("jump");
    },
  };
}
