import { cleanName, limits } from "../../shared/protocol.js";
import { bodies, fullBowl, scarfColors } from "../config.js";
import { icon } from "../icons.js";

const $ = (id) => document.getElementById(id);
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

const segmenter =
  typeof Intl !== "undefined" && Intl.Segmenter
    ? new Intl.Segmenter("ko", { granularity: "grapheme" })
    : null;

/** The first `limits.nameLength` letters as a reader counts them, so an emoji is one. */
function clipName(text) {
  const parts = segmenter
    ? Array.from(segmenter.segment(text), (part) => part.segment)
    : Array.from(text);
  return parts.length > limits.nameLength ? parts.slice(0, limits.nameLength).join("") : text;
}

function readStored() {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "null") ?? {};
  } catch {
    return {};
  }
}

/**
 * The HTML controls: loading, start card, action bar, greeting chips, mute,
 * invite link, quality select, toasts and the live region. It draws what it is
 * given and reports clicks and keys. It keeps no visit state.
 */
export function createHud({ onStart, onLook, onAction, onSay, onMute, onQuality, onInvite }) {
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
    if (!hint) return;
    const action = actions.find((item) => item.hint === hint && !item.disabled);
    if (!action) return;
    if (document.activeElement?.matches?.("button") && (hint === "Enter" || hint === "Space")) return;
    event.preventDefault();
    onAction(action.id);
  });

  $("audio").onclick = () => onMute();
  $("invite").onclick = () => onInvite();
  $("quality").onchange = () => {
    onQuality($("quality").value);
    focusWorld();
  };
  function setChipsOpen(open) {
    if (open) {
      const frame = game.getBoundingClientRect();
      const chat = $("chat").getBoundingClientRect();
      $("chips").style.setProperty("--chips-right", `${Math.round(frame.right - chat.right)}px`);
    }
    $("chips").classList.toggle("open", open);
    $("chat").setAttribute("aria-expanded", String(open));
  }
  $("chat").onclick = () => setChipsOpen(!$("chips").classList.contains("open"));
  game.addEventListener("pointerdown", (event) => {
    if (!event.target.closest("#chips, #chat")) setChipsOpen(false);
  });
  window.addEventListener("keydown", (event) => {
    if (event.code === "Escape") setChipsOpen(false);
  });
  $("chips").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-say]");
    if (!button) return;
    onSay(Number(button.dataset.say));
    setChipsOpen(false);
    for (const chip of $("chips").children) chip.disabled = true;
    setTimeout(() => {
      for (const chip of $("chips").children) chip.disabled = false;
    }, 1400);
  });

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
      $("chips").hidden = false;
      $("tools").hidden = false;
      focusWorld();
    },
    setChips(phrases) {
      $("chips").innerHTML = phrases
        .map((phrase, i) => `<button data-say="${i}">${phrase}</button>`)
        .join("");
    },
    setGuests(count, status) {
      $("guests").dataset.status = status;
      const text =
        status === "connecting"
          ? ["골목 ", "연결 중"]
          : status === "offline"
            ? ["연결 끊김 · ", "혼자 식사"]
            : ["골목 손님 ", `${count}명`];
      $("guests").innerHTML = `<span class="long">${text[0]}</span><span>${text[1]}</span>`;
      $("guests").setAttribute("aria-label", text.join(""));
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
    announce(message) {
      $("announce").textContent = "";
      requestAnimationFrame(() => ($("announce").textContent = message));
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
