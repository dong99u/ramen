/**
 * What a visit tells PostHog. Each room event of this guest's own maps to one
 * analytics event; what anyone typed, and anyone else's events, never leave.
 * The library is its own chunk, fetched beside the models when the page opens,
 * but nothing is sent until the visit looks like a person (`whenHuman`): the
 * datacenter scanners that open every new address leave before that, so they
 * never become visitors. What happened before then waits and goes after.
 */
import { isCheckRoom } from "../shared/carts.js";

const KEY = "phc_tPFaFd9kqHzzY4pFpn2YZXJjZvLK6xqKQYFte7586DyX";
const HOST = "https://us.i.posthog.com";
const PERF_EVERY_MS = 60000;

/** Room event kind → [analytics event, its properties]. `view` is the room as this page sees it. */
const fromRoom = {
  joined: (event, view) => ["joined_cart", { others: view.guests - 1, carried: event.carried }],
  sat: () => ["sat", {}],
  ordered: (event) => ["ordered", { dish: event.dish, ahead: event.ahead }],
  finished: (event) => ["ate", { dish: event.dish }],
  waited: (event) => ["queued", { place: event.place }],
  unwaited: (event) => (event.why === "self" ? ["left_queue", {}] : null),
  played: (event, view) =>
    Object.hasOwn(fromPlay, event.play)
      ? fromPlay[event.play](event)
      : [
          "played",
          {
            play: event.play,
            with_other: Boolean(event.to),
            ...(event.to ? { with_regular: view.regulars?.has(event.to) ?? false } : null),
          },
        ],
  said: (event) => ["chatted", { preset: event.phrase !== null && event.phrase !== undefined }],
  went: () => ["changed_cart", {}],
  // 축제: which board and how many bowls, never what was written.
  noted: (event) => ["note_written", { board: event.board, bowls: event.bowls ?? 0 }],
  // 금붕어 뜨기: how a round went and whether it counted for a class, never which class.
  scooped: (event) => ["goldfish_scooped", { fish: event.fish, score: event.score, ranked: event.rank != null }],
};

/** A kind of the play table that is an analytics event of its own, by kind. */
const fromPlay = {
  takoyaki: () => ["takoyaki_bought", {}],
  takoyaki_share: (event) => ["takoyaki_shared", { hot: Boolean(event.hot) }],
};

/**
 * What a page counts of the cart: the people in it, never the regulars the
 * server seats itself (regulars.js), and which guests those regulars are.
 */
export function viewOf(guests = []) {
  const regulars = new Set(guests.filter((guest) => guest.regular).map((guest) => guest.id));
  return { guests: guests.length - regulars.size || 1, regulars };
}

/** The analytics event a room event makes for the guest `myId`, or null. */
export function eventFor(event, myId, view) {
  if (event.id !== myId || !Object.hasOwn(fromRoom, event.kind)) return null;
  return fromRoom[event.kind](event, view);
}

/**
 * 영수증 카드 (src/receipt.js): offered when a guest who ate stands up, and
 * handed on. `via` is "share" (the share sheet) or "download". Only counts
 * leave, never the names on it.
 */
export function receiptEvent(stage, { receipt = null, via = null } = {}) {
  if (stage === "shown")
    return ["receipt_shown", { bowls: receipt.items.length, bites: receipt.bites, neighbours: receipt.neighbours.length, stamps: receipt.stamps }];
  if (stage === "shared") return ["receipt_shared", { via }];
  return null;
}

/** Tracking runs on the public site only, unless the address asks with ?track=1 or ?track=0. */
export function wantsTracking({ search, hostname, prod, webdriver }) {
  const asked = new URLSearchParams(search).get("track");
  if (asked !== null) return asked === "1";
  const local = /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/.test(hostname);
  return prod && !webdriver && !local;
}

const TEAM_KEY = "ramen.team";
const BOOT_KEY = "ramen.boot";
const HUMAN_KEY = "ramen.human";
const HUMAN_INPUT = ["pointerdown", "touchstart", "keydown", "wheel"];
/** How long the page has to be in view, all told, to count as a person without any input. */
export const HUMAN_VISIBLE_MS = 10000;

/**
 * Resolves once this visit looks like a person, with how it showed it:
 * `"input"` for a real tap, click, key or wheel (`isTrusted`), `"time"` for
 * the page in view for `visibleMs` in all (someone watching the loading bar),
 * `"before"` when an earlier visit in this browser already showed it.
 * Scanners open the page and close it within seconds without touching it.
 */
export function whenHuman({
  win,
  doc,
  store,
  visibleMs = HUMAN_VISIBLE_MS,
  now = () => performance.now(),
  after = (ms, fn) => {
    const id = setTimeout(fn, ms);
    return () => clearTimeout(id);
  },
}) {
  return new Promise((resolve) => {
    try {
      if (store().getItem(HUMAN_KEY) === "1") return resolve("before");
    } catch {}
    let left = visibleMs;
    let since = null;
    let cancel = null;
    const done = (how) => {
      for (const type of HUMAN_INPUT) win.removeEventListener(type, onInput, true);
      doc.removeEventListener("visibilitychange", onView);
      cancel?.();
      try {
        store().setItem(HUMAN_KEY, "1");
      } catch {}
      resolve(how);
    };
    const onInput = (event) => event.isTrusted && done("input");
    function onView() {
      if (doc.hidden && since !== null) {
        left -= now() - since;
        since = null;
        cancel();
      } else if (!doc.hidden && since === null) {
        since = now();
        cancel = after(Math.max(0, left), () => done("time"));
      }
    }
    for (const type of HUMAN_INPUT) win.addEventListener(type, onInput, { capture: true, passive: true });
    doc.addEventListener("visibilitychange", onView);
    onView();
  });
}

/**
 * The analytics event for the note an earlier load left behind, or null when
 * there is none. A load writes its note as it starts and takes it away once
 * the alley is up (or failed and said so), so a note still there is a load
 * that never finished. iOS ends a page that runs out of memory without a
 * word: such a load is neither `closed` (the page was left, pagehide) nor
 * `hidden` (it went to the background) when it stopped.
 */
export function unfinishedLoad(note, now) {
  if (!note || typeof note.at !== "number") return null;
  return [
    "load_unfinished",
    {
      ago_s: Math.max(0, Math.round((now - note.at) / 1000)),
      lasted_ms: Math.max(0, Math.round((note.last ?? note.at) - note.at)),
      progress: note.progress ?? 0,
      hidden: Boolean(note.hidden),
      closed: Boolean(note.closed),
      phone: Boolean(note.phone),
    },
  ];
}

/**
 * This load's note in `store` (localStorage): `begin` writes it and answers
 * the event for the one before it, `update` adds what happened since,
 * `finish` takes it away. A store that throws (private mode) keeps no note.
 */
export function createBootNote({ store, now = Date.now }) {
  let note = null;
  const save = () => {
    try {
      store().setItem(BOOT_KEY, JSON.stringify(note));
    } catch {}
  };
  return {
    begin(fields = {}) {
      let before = null;
      try {
        before = JSON.parse(store().getItem(BOOT_KEY) ?? "null");
      } catch {}
      note = { at: now(), last: now(), progress: 0, ...fields };
      save();
      return unfinishedLoad(before, now());
    },
    update(fields) {
      if (!note) return;
      Object.assign(note, fields, { last: now() });
      save();
    },
    finish() {
      if (!note) return;
      note = null;
      try {
        store().removeItem(BOOT_KEY);
      } catch {}
    },
  };
}

/**
 * Whether this browser belongs to someone who builds the game. `?team=1` marks it
 * once and the mark stays; `?team=0` clears it. Opening one of our check rooms
 * (`room=ph*`, `tv-*`, `test-*`) or forcing tracking with `?track=` marks it
 * too, since only we do that. Marked visits are still sent, tagged `team`, so
 * the project's internal-traffic filter can leave them out.
 */
export function isTeam({ search, store }) {
  const params = new URLSearchParams(search);
  const asked = params.get("team");
  const checking = asked !== "0" && (params.has("track") || isCheckRoom(params.get("room")));
  try {
    const storage = store();
    if (asked === "1" || checking) storage.setItem(TEAM_KEY, "1");
    if (asked === "0") storage.removeItem(TEAM_KEY);
    return storage.getItem(TEAM_KEY) === "1";
  } catch {
    return asked === "1" || checking;
  }
}

function gpuName(gl) {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : null;
}

/**
 * `canvas` records the alley itself into the replay, one frame a second. That
 * needs the renderer to keep each frame (preserveDrawingBuffer) and uploads
 * about 3.5 MB a minute at 1280×800, so phones leave it out and replay the HUD only.
 */
export function createAnalytics({ enabled, canvas = false, team = false, human = async () => "before" }) {
  const queue = [];
  let posthog = null;

  function capture(name, props = {}) {
    if (!enabled) return;
    if (posthog) posthog.capture(name, props);
    else queue.push([name, props]);
  }

  let loading = false;
  async function load() {
    if (!enabled || loading) return;
    loading = true;
    let lib;
    try {
      ({ default: lib } = await import("posthog-js"));
    } catch {
      enabled = false;
      return;
    }
    const shown = await human();
    const stamp = { human: shown, ...(team ? { team: true } : {}) };
    lib.init(KEY, {
      // Stamped on every event, the first $pageview included, which init can send before register() would run.
      before_send: (event) => (event ? { ...event, properties: { ...event.properties, ...stamp } } : event),
      api_host: HOST,
      person_profiles: "always",
      capture_exceptions: true,
      session_recording: {
        maskAllInputs: true,
        captureCanvas: { recordCanvas: canvas, canvasFps: 1, canvasQuality: "0.3" },
      },
    });
    posthog = lib;
    for (const [name, props] of queue.splice(0)) posthog.capture(name, props);
  }

  return {
    capture,
    load,
    recordsCanvas: enabled && canvas,

    /**
     * Follows this load with a note (`createBootNote`) and reports the last
     * load if it never finished. `progress(fraction)` and `finish()` go to the note.
     */
    trackBoot({ store, phone }) {
      const note = createBootNote({ store });
      const before = note.begin({ phone });
      if (before) capture(...before);
      let shown = 0;
      const onHidden = () => document.hidden && note.update({ hidden: true });
      const onLeave = () => note.update({ closed: true });
      document.addEventListener("visibilitychange", onHidden);
      addEventListener("pagehide", onLeave);
      return {
        progress(fraction) {
          const step = Math.floor(fraction * 10) / 10;
          if (step > shown) note.update({ progress: (shown = step) });
        },
        finish() {
          note.finish();
          document.removeEventListener("visibilitychange", onHidden);
          removeEventListener("pagehide", onLeave);
        },
      };
    },

    loaded({ startedAt, formAt, tier, firstTier, phone, gl }) {
      capture("alley_loaded", {
        load_ms: Math.round(performance.now() - startedAt),
        form_ms: Math.round(formAt),
        page_ms: Math.round(performance.now()),
        tier,
        first_tier: firstTier,
        phone,
        gpu: gpuName(gl),
      });
    },

    failed(error) {
      capture("load_failed", { error: String(error?.message ?? error).slice(0, 200) });
    },

    /** Follows one room connection: this guest's own events, and the moments it drops. */
    watch(client) {
      client.on("event", (event) => {
        const made = eventFor(event, client.id, viewOf(client.state?.guests));
        if (made) capture(...made);
      });
      client.on("status", (status) => {
        if (status === "offline") capture("went_offline");
      });
    },

    /** One frame-rate sample a minute while the guest plays and the page is in view. */
    sampleFps({ fps, tier, playing }) {
      setInterval(() => {
        if (playing() && !document.hidden) capture("fps_sample", { fps: fps(), tier: tier() });
      }, PERF_EVERY_MS);
    },
  };
}
