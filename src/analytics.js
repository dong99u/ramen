/**
 * What a visit tells PostHog: this guest's own room events, what other guests
 * did to them, and the moments the page goes out of view. What anyone typed,
 * names, room codes and other guests' ids never leave. The library is its own
 * chunk, fetched beside the models when the page opens, but nothing is sent
 * until the visit looks like a person (`whenHuman`): the datacenter scanners
 * that open every new address leave before that, so they never become
 * visitors. What happened before then waits and goes after, every event alike.
 *
 *   page_hidden    { stage, progress?, ms, seen, meal? }  the page went out of view: a
 *                  tab switch, an app switch or the page closing. The last one of a visit
 *                  is where it ended. `stage` loading | start | alley | failed;
 *                  `progress` the loading bar's percent, while loading; `ms` since the
 *                  page was opened; `seen` the page was ever in view; `meal` as below, on a stool.
 *                  While loading it is what this visit says as it goes, so a person who
 *                  watched the bar and left for good is counted; `load_unfinished` is what
 *                  the next visit in the same browser finds, and alone sees a load the
 *                  phone killed without a word. Count leavers from one or the other, not both.
 *   refused       { action, reason, play?, page, wait_s?, of?, held? }  this guest tried
 *                  something and was told no: by the page before sending (`page`), or by
 *                  the room. `wait_s` how long until it opens, in whole seconds, when the
 *                  refusal said; `of` whose it was to change (me | them) and `held` what was
 *                  in that hand, when it said
 *   request_ended  { play, role, answer }  a request of a kind that asks first, as the
 *                  `asker` or the `asked`: answer yes, or why not (no, expired, left, far…)
 *   played_on_me   { play, by, why? }  something done to this guest, by another `guest`
 *                  (heckle, shake, steal, tell) or the `owner` (rap with its why, scold)
 *   stood_up       { meal, by, why? }  off the stool: `meal` menu (not ordered yet) |
 *                  ordered | eaten, `by` self | owner (with his why: idle, done)
 *   jumped         { count, up }  this guest's 1st, 10th and 50th jump of the visit
 *                  (a jump is many a minute, so not each one); `up` the jump left
 *                  from the top of something, a bench or a crate
 *   game_started   { game, players, role }  a round of a game on the park's field began
 *                  with this guest in it: `players` how many, `role` it (the 술래) | hider | runner (だるまさんが転んだ)
 *   game_ended     { game, players, role?, result, why, won? }  that round ended: `result`
 *                  it | hiders | runners (who won) | off (called off: `why` it, the 술래 left, or few),
 *                  `won` whether this guest's side did
 *   goshuin_stamped   { stand, full }  the room took this guest's press at a stand of the stamp
 *                  rally (shared/rally.js): which stand, and whether that seal filled the book
 *   goshuin_completed { stand }  the press that filled the 고슈인초, with the stand it ended at
 *   goshuin_opened { seals, of, via }  the 고슈인초 was opened: how many seals of how many, `via`
 *                  button (its button or key) | full (it opened itself when it filled)
 *   demae_started   { to }  this guest took a delivery (shared/demae.js): the address the room picked
 *   demae_delivered { to, soup, seconds, score, ranked }  the room counted the bowl they handed over: the soup
 *                  left (0 to 100), the room's time, the points, and whether it counted for a class (never which)
 *   demae_failed    { to, why }  the delivery ended with no bowl counted: `why` late (the limit) | quit (그만두기) |
 *                  sat | line | game (they did something else) | stray (walked off with it) | tooFast | soup (the
 *                  room would not believe the result)
 *   wheel_opened   { for, via }  the action wheel came up: `for` guest (the plays for
 *                  the guest in focus) | self (the guest's own emotes and greetings), `via`
 *                  key (Tab held) | button (인사) | prompt (더 보기 on a prompt) | press (a long press on a guest)
 */
import { isCheckRoom } from "../shared/carts.js";

import { plays } from "../shared/play.js";

const KEY = "phc_tPFaFd9kqHzzY4pFpn2YZXJjZvLK6xqKQYFte7586DyX";
const HOST = "https://us.i.posthog.com";
const PERF_EVERY_MS = 60000;

const asksFirst = (kind) => Boolean(plays[kind]?.consent);
const ended = (event, role, answer) => ["request_ended", { play: event.play, role, answer }];
const onMe = (event) => [
  "played_on_me",
  { play: event.play, by: event.by ?? "guest", ...(event.why ? { why: event.why } : null) },
];

/**
 * Room event kind → what it makes when this guest did it: [name, props], a list of
 * those, or null. `view` is { guests, meal }: the room as this page sees it, and
 * how far this guest's meal had come before the event, and how many times they have jumped (`jumps`, this event's jump counted).
 */
const fromRoom = {
  joined: (event, view) => ["joined_cart", { others: view.guests - 1, carried: event.carried }],
  sat: () => ["sat", {}],
  ordered: (event) => ["ordered", { dish: event.dish, ahead: event.ahead }],
  finished: (event) => ["ate", { dish: event.dish }],
  waited: (event) => ["queued", { place: event.place }],
  unwaited: (event) => (event.why === "self" ? ["left_queue", {}] : null),
  // What the owner does is about the guest it is done to: the event carries their id.
  played: (event, view) => {
    if (event.by) return onMe(event);
    const did = Object.hasOwn(fromPlay, event.play)
      ? fromPlay[event.play](event, view)
      : [
          "played",
          {
            play: event.play,
            with_other: Boolean(event.to),
            ...(event.to ? { with_regular: view.regulars?.has(event.to) ?? false } : null),
          },
        ];
    return asksFirst(event.play) ? [did, ended(event, "asker", "yes")] : did;
  },
  declined: (event) => ended(event, "asker", event.why),
  refused: (event) => [
    "refused",
    {
      action: event.action,
      reason: event.reason,
      ...(event.play ? { play: event.play } : null),
      page: event.page === true,
      ...(Number.isFinite(event.wait) ? { wait_s: Math.round(event.wait / 1000) } : null),
      ...(event.of ? { of: event.of } : null),
      ...(event.held ? { held: event.held } : null),
    },
  ],
  stood: (event, view) => [
    "stood_up",
    { meal: view.meal ?? null, by: event.by ?? "self", ...(event.why ? { why: event.why } : null) },
  ],
  said: (event) => ["chatted", { preset: event.phrase !== null && event.phrase !== undefined }],
  went: () => ["changed_cart", {}],
  // 축제: which board and how many bowls, never what was written.
  noted: (event) => ["note_written", { board: event.board, bowls: event.bowls ?? 0 }],
  // 불꽃놀이: the preset and whether a 소속 went up with it, never which.
  launched: (event) => ["firework_launched", { preset: event.preset, tagged: Boolean(event.tagged) }],
  // 금붕어 뜨기: how a round went and whether it counted for a class, never which class.
  scooped: (event) => ["goldfish_scooped", { fish: event.fish, score: event.score, ranked: event.rank != null }],
  // 사격: how a round went and whether it counted for a class, never which class.
  shot_scored: (event) => ["shooting_scored", { shots: event.shots, hits: event.hits, score: event.score, ranked: event.rank != null }],
  // 데마에: how a delivery went and whether it counted for a class, never which class; and how one ended with nothing counted.
  delivered: (event) => ["demae_delivered", { to: event.to, soup: event.soup, seconds: Math.round(event.ms / 1000), score: event.score, ranked: event.rank != null }],
  undelivered: (event) => ["demae_failed", { to: event.to, why: event.why }],
};

/** The jumps of a visit that are told: the first, and then whether it caught on. */
const JUMPS_TOLD = [1, 10, 50];

/** A kind of the play table that is an analytics event of its own, by kind: [name, props], or null for nothing. */
const fromPlay = {
  takoyaki: () => ["takoyaki_bought", {}],
  takoyaki_share: (event) => ["takoyaki_shared", { hot: Boolean(event.hot) }],
  jump: (event, view) => (JUMPS_TOLD.includes(view.jumps) ? ["jumped", { count: view.jumps, up: event.from > 0 }] : null),
  // 사격: a cork is a beat of a round, which `shooting_scored` counts whole.
  cork: () => null,
  // 데마에: taking one is its start; the bowl handed over is `demae_delivered`, which the room tells this guest apart.
  demae: (event) => ["demae_started", { to: event.to }],
  demae_done: () => null,
  // 고슈인: which stand, and once more when that seal filled the book.
  goshuin: (event) => [
    ["goshuin_stamped", { stand: event.stand, full: Boolean(event.full) }],
    ...(event.full ? [["goshuin_completed", { stand: event.stand }]] : []),
  ],
};

/**
 * What a page counts of the cart: the people in it, never the regulars the
 * server seats itself (regulars.js), and which guests those regulars are.
 */
export function viewOf(guests = []) {
  const regulars = new Set(guests.filter((guest) => guest.regular).map((guest) => guest.id));
  return { guests: guests.length - regulars.size || 1, regulars };
}

/** What another guest's event makes when it is aimed at this guest. */
const atMe = {
  played: (event) => (asksFirst(event.play) ? ended(event, "asked", "yes") : onMe(event)),
  declined: (event) => ended(event, "asked", event.why),
};

/** 놀이터 놀이: what a player is called in each game, the 술래's side first. That side's name is also what the result says when it wins. */
const GAME_SIDES = { kankeri: ["it", "hider"], daruma: ["it", "runner"], keidoro: ["police", "thief"] };

/** 놀이터 놀이: a round's start and its end, for a guest who is in it. The event is the room's, about nobody in particular. */
function fromGame(event, myId) {
  if (!event.players?.includes(myId)) return [];
  const round = { game: event.game, players: event.players.length };
  const [it, other] = GAME_SIDES[event.game] ?? GAME_SIDES.kankeri;
  const role = (event.its ?? [event.it]).includes(myId) ? it : other;
  if (event.what === "start") return [["game_started", { ...round, role }]];
  if (event.what === "over")
    return [["game_ended", { ...round, role, result: event.winner, why: event.why, won: (event.winner === it) === (role === it) }]];
  if (event.what === "off" && event.begun) return [["game_ended", { ...round, result: "off", why: event.why }]];
  // A game its host called back to the gathering ended there; one gathered again from its result had ended already.
  if (event.what === "regather" && !event.again) return [["game_ended", { ...round, result: "off", why: "regather" }]];
  return [];
}

/** The analytics events, each [name, props], a room event makes for the guest `myId`. */
export function eventsFor(event, myId, view) {
  if (event.kind === "game") return fromGame(event, myId);
  const table = event.id === myId ? fromRoom : event.to === myId ? atMe : null;
  if (!table || !Object.hasOwn(table, event.kind)) return [];
  const made = table[event.kind](event, view);
  if (!made) return [];
  return Array.isArray(made[0]) ? made : [made];
}

/** `page_hidden`'s properties: the loading bar only while loading, the meal only at the cart and on a stool. */
export function hiddenProps({ stage, bar, ms, seen, meal }) {
  return {
    stage,
    ...(stage === "loading" ? { progress: Number(bar ?? 0) } : null),
    ms: Math.round(ms),
    seen,
    ...(stage === "alley" && meal ? { meal } : null),
  };
}

/** How many times this guest has jumped this visit, counting the room's event `event`. */
export const jumpsAfter = (jumps, event, myId) =>
  jumps + (event.kind === "played" && event.play === "jump" && event.id === myId ? 1 : 0);

/** How far this guest's meal has come on the stool, after one of the room's events: null off it. */
export function mealAfter(meal, event, myId) {
  if (event.id !== myId) return meal;
  const next = { sat: "menu", ordered: "ordered", finished: "eaten", stood: null };
  return Object.hasOwn(next, event.kind) ? next[event.kind] : meal;
}

/**
 * 영수증 카드 (src/receipt.js): offered when a guest who ate stands up, and
 * handed on. `via` is "share" (the share sheet), "copy" (the clipboard, for
 * MM) or "download". Only counts leave, never the names on it.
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
  let stage = "loading";
  let meal = null;

  function capture(name, props = {}, options = undefined) {
    if (!enabled) return;
    if (posthog) posthog.capture(name, props, options);
    else queue.push([name, props, options]);
  }

  /**
   * Once each time the page goes out of view, and for a tab opened behind
   * others and closed unseen, when it closes. A beacon outlives the page.
   * `progress` is what the loading bar shows (hud.js `setLoading`). Like every
   * event it waits for the visit to look like a person, beacon and all; a page
   * closed before then was not a visitor, so nothing goes.
   */
  if (enabled && globalThis.document) {
    let seen = !document.hidden;
    let away = false;
    const hidden = () => {
      if (away) return;
      away = true;
      const bar = document.getElementById("progress")?.getAttribute("aria-valuenow");
      capture("page_hidden", hiddenProps({ stage, bar, ms: performance.now(), seen, meal }), {
        transport: "sendBeacon",
        send_instantly: true,
      });
    };
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return hidden();
      away = false;
      seen = true;
    });
    addEventListener("pagehide", hidden);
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
    for (const [name, props, options] of queue.splice(0)) posthog.capture(name, props, options);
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
      stage = "start";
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
      stage = "failed";
      capture("load_failed", { error: String(error?.message ?? error).slice(0, 200) });
    },

    /**
     * Follows one room connection: this guest's own events, what is done to them,
     * and the moments it drops. `page` (the game) tells what it turned down
     * itself, in the shape of the room's `refused`.
     */
    watch(client, page = null) {
      stage = "alley";
      let jumps = 0;
      const follow = (event) => {
        jumps = jumpsAfter(jumps, event, client.id);
        const view = { ...viewOf(client.state?.guests), meal, jumps };
        for (const made of eventsFor(event, client.id, view)) capture(...made);
        meal = mealAfter(meal, event, client.id);
      };
      client.on("event", follow);
      page?.onRefused?.(follow);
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
