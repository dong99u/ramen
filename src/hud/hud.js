import { cleanLine, graphemes, lineLimits } from "../../shared/chat.js";
import { cleanName, limits } from "../../shared/protocol.js";
import { bodies, fullBowl, scarfColors } from "../config.js";
import { icon } from "../icons.js";
import { LOG } from "../present/speech.js";
import { LAMPS, cartPill } from "../present/tables.js";

const $ = (id) => document.getElementById(id);
const LAMP_OUT_MS = 2000;
const BODY_LABEL = { a: "하나", b: "두리", c: "세나", d: "네오" };
const STORE = "ramen-guest";
const KEY_HINT = {
  Enter: "Enter",
  NumpadEnter: "Enter",
  Space: "Space",
  KeyE: "E",
  KeyF: "F",
  KeyQ: "Q",
  KeyX: "X",
  ArrowLeft: "←",
  ArrowRight: "→",
};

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
 * line field, the log of what was said, mute, invite link, quality select,
 * toasts and the live region. It draws what it is given and reports clicks and
 * keys. It keeps no visit state.
 *
 * `onSay(said)` gets a greeting's number or a typed line and answers false when
 * it could not be sent; `onHide(guestId)` is the viewer asking not to hear a guest.
 */
export function createHud({ onStart, onLook, onAction, onSay, onHide, onMute, onQuality, onInvite }) {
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
  $("start").addEventListener("change", (event) => {
    if (event.target.name === "body") look.body = event.target.value;
    if (event.target.name === "scarf") look.scarf = event.target.value;
    onLook({ ...look });
  });
  $("start").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = cleanName($("name").value);
    try {
      localStorage.setItem(STORE, JSON.stringify({ name, ...look }));
    } catch {}
    $("enter").disabled = true;
    onStart({ name, look: { ...look } });
  });

  let toastTimer;
  /** `pick` keeps the message up longer and lets the guest select its text. */
  function toast(message, { pick = false } = {}) {
    $("toast").textContent = message;
    $("toast").classList.add("show");
    $("toast").classList.toggle("pick", pick);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("show", "pick"), pick ? 12000 : 2800);
  }

  game.addEventListener("click", (event) => {
    if (event.detail && document.activeElement?.matches?.("button") && !$("bar").hidden) focusWorld();
  });

  let barKey = "";
  let actions = [];
  $("bar-actions").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-act]");
    if (button && !button.disabled) onAction(button.dataset.act);
  });

  function setBar(model) {
    const key = JSON.stringify(model);
    if (key === barKey) return;
    barKey = key;
    actions = model.actions;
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
        const classes = ["act", action.primary ? "main" : "", action.glyph ? "glyph" : ""].join(" ");
        const pressed = action.pressed === undefined ? "" : ` aria-pressed="${action.pressed}"`;
        const label = action.glyph ? ` aria-label="${action.label}" title="${action.label}"` : "";
        const hint = action.glyph ? "" : `<kbd>${action.hint}</kbd>`;
        return `<button class="${classes}" data-act="${action.id}"${pressed}${label} ${action.disabled ? "disabled" : ""}>${action.glyph ?? action.label}${hint}</button>`;
      })
      .join("");
    if (focused)
      $("bar-actions").querySelector(`[data-act="${focused}"]:not(:disabled)`)?.focus({ preventScroll: true });
  }

  window.addEventListener("keydown", (event) => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    const typing = document.activeElement?.matches?.("input, select, textarea");
    if (typing || $("bar").hidden) return;
    if (event.code === "KeyM") {
      $("audio").click();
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
    if (!event.target.closest("#log")) closeOffer();
  });
  window.addEventListener("keydown", (event) => {
    if (event.code !== "Escape" || event.isComposing) return;
    setSayOpen(false);
    closeOffer();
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

  const spoken = [];
  let speaking = false;
  const pill = { count: 1, status: "connecting", alley: null };
  const narrow = matchMedia("(max-width: 720px)");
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
    $("guests-text").innerHTML = model.parts
      .map((part) => `<span${part.long ? ' class="long"' : ""}>${part.text}</span>`)
      .join("");
    drawLamps(model.lamps);
    $("alley-open").hidden = model.open === null;
    $("alley-open").textContent = model.open === null ? "" : `오늘 밤 포장마차 ${model.open}곳`;
  }

  narrow.addEventListener("change", drawPill);

  return {
    look,
    toast,
    setBar,
    setLoading(fraction, stage, detail) {
      const percent = Math.round(fraction * 100);
      $("progress-fill").style.width = percent + "%";
      $("progress").setAttribute("aria-valuenow", String(percent));
      $("loading-stage").textContent = stage;
      $("loading-detail").textContent = detail ?? percent + "%";
    },
    showStart() {
      $("loading").classList.add("done");
      $("start").hidden = false;
      setTimeout(() => ($("loading").hidden = true), 800);
    },
    showGame() {
      $("start").hidden = true;
      $("bar").hidden = false;
      $("say").hidden = false;
      $("tools").hidden = false;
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
