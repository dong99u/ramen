/**
 * What a visit tells PostHog: this guest's own room events, what other guests
 * did to them, and the moments the page goes out of view. What anyone typed,
 * names, room codes and other guests' ids never leave. The library is its own
 * chunk, fetched beside the models when the page opens, so a visitor who
 * leaves during loading still counts as a visit.
 *
 *   page_hidden    { stage, progress?, ms, seen, meal? }  the page went out of view: a
 *                  tab switch, an app switch or the page closing. The last one of a visit
 *                  is where it ended. `stage` loading | start | alley | failed;
 *                  `progress` the loading bar's percent, while loading; `ms` since the
 *                  page was opened; `seen` the page was ever in view; `meal` as below, on a stool
 *   refused        { action, reason, play?, page }  this guest tried something and was
 *                  told no: by the page before sending (`page`), or by the room
 *   request_ended  { play, role, answer }  a request of a kind that asks first, as the
 *                  `asker` or the `asked`: answer yes, or why not (no, expired, left, far…)
 *   played_on_me   { play, by, why? }  something done to this guest, by another `guest`
 *                  (heckle, shake, steal, tell) or the `owner` (rap with its why, scold)
 *   stood_up       { meal, by, why? }  off the stool: `meal` menu (not ordered yet) |
 *                  ordered | eaten, `by` self | owner (with his why: idle, done)
 */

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
 * how far this guest's meal had come before the event.
 */
const fromRoom = {
  joined: (event, view) => ["joined_cart", { others: view.guests - 1, carried: event.carried }],
  sat: () => ["sat", {}],
  ordered: (event) => ["ordered", { dish: event.dish, ahead: event.ahead }],
  finished: (event) => ["ate", { dish: event.dish }],
  waited: (event) => ["queued", { place: event.place }],
  unwaited: (event) => (event.why === "self" ? ["left_queue", {}] : null),
  // What the owner does is about the guest it is done to: the event carries their id.
  played: (event) => {
    if (event.by) return onMe(event);
    const did = ["played", { play: event.play, with_other: Boolean(event.to) }];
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
    },
  ],
  stood: (event, view) => [
    "stood_up",
    { meal: view.meal ?? null, by: event.by ?? "self", ...(event.why ? { why: event.why } : null) },
  ],
  said: (event) => ["chatted", { preset: event.phrase !== null && event.phrase !== undefined }],
  went: () => ["changed_cart", {}],
};

/** What another guest's event makes when it is aimed at this guest. */
const atMe = {
  played: (event) => (asksFirst(event.play) ? ended(event, "asked", "yes") : onMe(event)),
  declined: (event) => ended(event, "asked", event.why),
};

/** The analytics events, each [name, props], a room event makes for the guest `myId`. */
export function eventsFor(event, myId, view) {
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

/** How far this guest's meal has come on the stool, after one of the room's events: null off it. */
export function mealAfter(meal, event, myId) {
  if (event.id !== myId) return meal;
  const next = { sat: "menu", ordered: "ordered", finished: "eaten", stood: null };
  return Object.hasOwn(next, event.kind) ? next[event.kind] : meal;
}

/** Tracking runs on the public site only, unless the address asks with ?track=1 or ?track=0. */
export function wantsTracking({ search, hostname, prod, webdriver }) {
  const asked = new URLSearchParams(search).get("track");
  if (asked !== null) return asked === "1";
  const local = /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/.test(hostname);
  return prod && !webdriver && !local;
}

const TEAM_KEY = "ramen.team";

/**
 * Whether this browser belongs to someone who builds the game. `?team=1` marks it
 * once and the mark stays; `?team=0` clears it. Marked visits are still sent,
 * tagged `team`, so the project's internal-traffic filter can leave them out.
 */
export function isTeam({ search, store }) {
  const asked = new URLSearchParams(search).get("team");
  try {
    const storage = store();
    if (asked === "1") storage.setItem(TEAM_KEY, "1");
    if (asked === "0") storage.removeItem(TEAM_KEY);
    return storage.getItem(TEAM_KEY) === "1";
  } catch {
    return asked === "1";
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
export function createAnalytics({ enabled, canvas = false, team = false }) {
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
   * `progress` is what the loading bar shows (hud.js `setLoading`).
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

  async function load() {
    if (!enabled || posthog) return;
    try {
      ({ default: posthog } = await import("posthog-js"));
    } catch {
      enabled = false;
      return;
    }
    posthog.init(KEY, {
      api_host: HOST,
      person_profiles: "always",
      capture_exceptions: true,
      session_recording: {
        maskAllInputs: true,
        captureCanvas: { recordCanvas: canvas, canvasFps: 1, canvasQuality: "0.3" },
      },
    });
    if (team) posthog.register({ team: true });
    for (const [name, props, options] of queue.splice(0)) posthog.capture(name, props, options);
  }

  return {
    capture,
    load,
    recordsCanvas: enabled && canvas,

    loaded({ startedAt, tier, firstTier, phone, gl }) {
      stage = "start";
      capture("alley_loaded", {
        load_ms: Math.round(performance.now() - startedAt),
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
      const follow = (event) => {
        const view = { guests: client.state?.guests.length ?? 1, meal };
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
