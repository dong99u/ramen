// 불꽃놀이: the show over the alley on the page. It follows the server clock
// to the show that is on or next (GET /festival names it, the daily times
// stand in while there is no word), plans the show's bursts and the guests'
// own as they come, lights and sounds them, and keeps the HUD's chip, the
// 불꽃 쏘기 and 하늘 보기 buttons and the preset sheet.
import * as THREE from "three";
import { affiliationLabel } from "../../shared/festival.js";
import {
  DAILY,
  PRESETS,
  SHOW,
  chipLine,
  launchSpot,
  phaseOf,
  planOf,
  presetById,
  showAround,
  takesLaunch,
  winnerLine,
} from "../../shared/fireworks.js";
import { boom, launch as launchSound } from "../audio/fireworks-sound.js";
import { createFireworkSky } from "../vfx/fireworks.js";
import "./fireworks.css";

/** Metres a second sound goes: a burst is heard after it is seen. */
const SOUND_SPEED = 343;
/** A burst is planned this long before its rocket goes up, so a slow frame does not skip it. */
const LEAD_MS = 300;
/** Asks GET /festival again at most this often while the show it named is over. */
const ASK_MS = 15000;


const right = new THREE.Vector3();
const toBurst = new THREE.Vector3();
/** The one planned burst being handed to the sparks, filled again for each. */
const planned1 = { t: 0, x: 0, y: 0, z: 0, size: 0, preset: "", launchX: 0, at: 0, seed: 0, label: null };
/** The plane flat bursts and labels lie in: this page's camera's right and up. */
const facing = { right: new THREE.Vector3(), up: new THREE.Vector3() };
const WORLD_UP = new THREE.Vector3(0, 1, 0);

/** What `?fireworks=` asks for: a show of this page alone starting now, or ten minutes off for the chip. */
function previewShow(asked, now) {
  if (asked === "now") return { start: now - 6000, end: now - 6000 + SHOW.ms };
  if (asked === "soon") return { start: now + 7 * 60000 + 20000, end: now + 7 * 60000 + 20000 + SHOW.ms };
  return null;
}

function seedOf(show, n, own) {
  return (Math.imul(Math.floor(show.start / 1000), 2654435761) ^ Math.imul(n + 1, own ? 0x9e3779b1 : 0x85ebca6b)) >>> 0;
}

/**
 * scene, hud, audio  where it draws and sounds
 * quality            the tier of the visit (the pool of sparks)
 * camera, moon       the view (bursts face it, sounds are timed from it) and the light a burst tints
 * serverNow          the room's clock
 * address            GET /festival of the room server, or null
 * track              analytics.capture
 * client, me         the room client and this guest as the snapshot has them (functions)
 */
export function createFireworks({ scene, hud, audio, quality, camera, moon, serverNow, address = null, track = () => {}, client, me }) {
  const asked = new URLSearchParams(location.search).get("fireworks");
  const preview = previewShow(asked, serverNow());
  const sky = createFireworkSky({ scene, quality, moon, epoch: Math.floor(serverNow() / 1000) * 1000 });
  /** What the room server said: the show on or next, and when it was asked. */
  let told = null;
  let askedAt = -Infinity;
  /** The show being drawn, its plan and how far into it bursts are planned. */
  let current = null;
  let plan = [];
  let cursor = 0;
  /** The guest bursts planned, by "show:n", and each show's tally as last heard. */
  const planned = new Set();
  const rows = new Map();
  /** The shows this guest launched in. */
  const launched = new Set();
  let skyward = false;
  /** Bursts handed to the speakers so far. */
  let booms = 0;
  let result = null;
  let unhook = [];
  let seated = false;
  let started = false;
  /** Whether this show's start was told: once, with how to look up. */
  let hinted = false;

  const root = document.createElement("div");
  root.className = "fw";
  root.hidden = true;
  root.innerHTML = `<span class="fw-chip" role="status"></span><button type="button" class="key main fw-launch"><kbd>B</kbd><span>불꽃 쏘기</span></button><button type="button" class="key fw-sky" aria-pressed="false"><kbd>H</kbd><span>하늘 보기</span></button>`;
  const chip = root.querySelector(".fw-chip");
  const launchButton = root.querySelector(".fw-launch");
  const launchLabel = launchButton.querySelector("span");
  const skyButton = root.querySelector(".fw-sky");
  document.getElementById("help")?.append(root);

  async function ask() {
    if (!address) return;
    askedAt = performance.now();
    try {
      const answer = await fetch(address, { cache: "no-store" });
      if (!answer.ok) return;
      const board = (await answer.json())?.leaderboards?.fireworks;
      if (!board) return;
      told = { show: board.show ?? null };
      for (const show of board.shows ?? []) if (Array.isArray(show.rows)) rows.set(show.start, show.rows);
    } catch {}
  }

  /** The show on or next: the preview, the server's word while online, else the daily times. */
  function showAt(now) {
    if (preview) return preview;
    const online = client()?.status === "online";
    if (online && told && (!told.show || now < told.show.end)) return told.show;
    if (online && address && performance.now() - askedAt > ASK_MS) ask();
    return online && told ? null : showAround(now, DAILY);
  }

  function hear(burst, now) {
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    const distance = Math.max(8, toBurst.set(burst.x, burst.y, burst.z).distanceTo(camera.position));
    const pan = toBurst.sub(camera.position).normalize().dot(right);
    const volume = Math.min(1, 26 / distance);
    const until = (burst.at - now) / 1000;
    if (audio.voice?.(boom, { delay: until + distance / SOUND_SPEED, volume, size: burst.size / 8, crackle: presetById[burst.preset]?.shape === "crackle", pan })) booms += 1;
    const rise = until - SHOW.riseMs / 1000;
    if (rise >= 0) audio.voice?.(launchSound, { delay: rise + distance / SOUND_SPEED, volume: volume * 0.6 });
  }

  /**
   * A flat burst and its label face where this page's eye is, not where it
   * points: a view that is turning (하늘 보기 swings round) would lay them edge on.
   */
  function face(burst) {
    toBurst.set(burst.x, burst.y, burst.z).sub(camera.position).normalize();
    facing.right.crossVectors(toBurst, WORLD_UP);
    if (facing.right.lengthSq() < 1e-4) facing.right.setFromMatrixColumn(camera.matrixWorld, 0);
    facing.right.normalize();
    facing.up.crossVectors(facing.right, toBurst).normalize();
    return facing;
  }

  function fire(burst, now) {
    sky.burst(burst, face(burst));
    if (burst.at >= now - 200) hear(burst, now);
  }

  /** A guest's firework, heard from the room or launched in a preview. */
  function guestBurst({ show, n, preset, tag, at }, now) {
    const key = show + ":" + n;
    if (planned.has(key) || !presetById[preset]) return;
    planned.add(key);
    const shown = { start: show, end: show + SHOW.ms };
    const burstAt = at + SHOW.riseMs;
    if (burstAt + 4000 < now) return;
    fire({ ...launchSpot(shown, n), at: burstAt, preset, label: tag, seed: seedOf(shown, n, true) }, now);
  }

  function follow(show) {
    if (show?.start === current?.start) return;
    if (current && serverNow() >= current.end) finish(current);
    hinted = false;
    current = show;
    plan = show ? planOf(show) : [];
    cursor = 0;
  }

  function finish(show) {
    const line = winnerLine(rows.get(show.start) ?? []);
    result = { line: line ?? "불꽃놀이가 끝났어요. 다음에 또 봐요!", until: performance.now() + SHOW.resultMs };
    hud.announce(result.line);
    if (skyward) setSky(false);
    if (document.getElementById("sheet")?.dataset.kind === "fireworks") hud.closeSheet();
  }

  function setSky(on) {
    skyward = on;
    skyButton.setAttribute("aria-pressed", String(on));
    if (on) track("fireworks_sky", {});
  }

  function openPicker() {
    const body = document.createElement("div");
    body.className = "fw-sheet";
    const tag = affiliationLabel(me()?.aff ?? null);
    body.innerHTML = `<p class="fest-lede">${tag ? `한 번 쏠 수 있어요. 불꽃에 <b>${tag}</b>이 함께 떠요.` : "한 번 쏠 수 있어요. 시작 카드에서 소속을 고르면 불꽃에 반 이름이 함께 떠요."}</p><div class="fw-presets"></div>`;
    const list = body.querySelector(".fw-presets");
    for (const preset of PRESETS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "fw-preset";
      button.dataset.preset = preset.id;
      button.style.setProperty("--a", preset.colors[0]);
      button.style.setProperty("--b", preset.colors[1]);
      button.innerHTML = `<i class="fw-swatch fw-${preset.shape}" aria-hidden="true"></i><span>${preset.label}</span>`;
      button.onclick = () => shoot(preset.id);
      list.append(button);
    }
    hud.openSheet({ title: "불꽃 쏘기", body, kind: "fireworks" });
    list.querySelector("button")?.focus({ preventScroll: true });
  }

  function shoot(preset) {
    const now = serverNow();
    const show = showAt(now);
    hud.closeSheet();
    if (!takesLaunch(now, show)) return say("불꽃놀이가 하는 동안에만 쏠 수 있어요.");
    if (preview) {
      used();
      guestBurst({ show: show.start, n: 1000 + Math.floor(Math.random() * 1000), preset, tag: affiliationLabel(me()?.aff ?? null), at: now }, now);
      return say("불꽃을 쏘아 올렸어요!");
    }
    client()?.firework(preset);
  }

  /** This guest's one firework of the show is gone: the button closes at once, not on the next frame. */
  function used() {
    if (!current) return;
    launched.add(current.start);
    launchButton.disabled = true;
    launchLabel.textContent = "한 발 쐈어요";
  }

  function say(line) {
    hud.toast(line);
    hud.announce(line);
  }

  function press(which) {
    if (which === "launch" && !launchButton.disabled) openPicker();
    if (which === "sky" && !skyButton.hidden) setSky(!skyward);
  }
  launchButton.onclick = () => press("launch");
  skyButton.onclick = () => press("sky");
  function onKey(event) {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.isComposing || root.hidden) return;
    if (document.activeElement?.matches?.("input, select, textarea") || hud.sheetOpen) return;
    const which = { KeyB: "launch", KeyH: "sky" }[event.code];
    if (!which) return;
    event.preventDefault();
    press(which);
  }
  window.addEventListener("keydown", onKey);

  let chipText = null;
  function draw(now, show) {
    const phase = phaseOf(now, show);
    const on = phase === "on" && started;
    if (on && !hinted) {
      hinted = true;
      const touch = matchMedia("(pointer: coarse)").matches;
      say(`불꽃놀이가 시작됐어요! ${touch ? "하늘 보기를 눌러" : "하늘 보기(H)로"} 올려다보세요.`);
    }
    if (result && performance.now() > result.until) result = null;
    const text = on || phase === "soon" ? chipLine(now, show) : result?.line ?? null;
    if (text !== chipText) chip.textContent = chipText = text ?? "";
    root.classList.toggle("on", on);
    root.classList.toggle("done", !on && phase !== "soon" && Boolean(result));
    root.hidden = !started || !text;
    launchButton.hidden = !on;
    const used = Boolean(show && launched.has(show.start));
    launchButton.disabled = used || !takesLaunch(now, show);
    const label = used ? "한 발 쐈어요" : "불꽃 쏘기";
    if (launchLabel.textContent !== label) launchLabel.textContent = label;
    skyButton.hidden = !on;
    if (skyward && !on) setSky(false);
  }

  return {
    /** Follows a room connection: the guests' fireworks, this guest's answer, the show it names. */
    connect(room) {
      for (const off of unhook) off();
      unhook = [
        room.on("firework", ({ launch, rows: tally }) => {
          if (Array.isArray(tally)) rows.set(launch.show, tally);
          guestBurst(launch, serverNow());
        }),
        room.on("status", (status) => status === "online" && ask()),
        room.on("event", (event) => {
          if (event.action !== "firework" || event.id !== room.id) return;
          // A refusal is told by the game like any other (tables.js `refusal`).
          if (event.kind === "launched") say(event.tagged ? "불꽃을 쏘아 올렸어요! 반 이름도 함께 떠요." : "불꽃을 쏘아 올렸어요!");
          if (event.kind === "launched" || event.reason === "again") used();
        }),
      ];
      ask();
    },
    /** One frame: `seated` and `started` are this guest's, so the buttons know what to offer. */
    update(frame) {
      seated = Boolean(frame.seated);
      started = Boolean(frame.started);
      // On foot the view looks up only while the guest stands still.
      if (skyward && !seated && frame.moving) setSky(false);
      const now = serverNow();
      const show = showAt(now);
      follow(show);
      if (show && now >= show.start - SHOW.riseMs - LEAD_MS)
        while (cursor < plan.length && show.start + plan[cursor].t - SHOW.riseMs - LEAD_MS <= now) {
          const burst = plan[cursor];
          const at = show.start + burst.t;
          if (at + 4000 >= now) {
            Object.assign(planned1, burst);
            planned1.at = at;
            planned1.seed = seedOf(show, cursor, false);
            fire(planned1, now);
          }
          cursor += 1;
        }
      sky.update(now);
      draw(now, show);
    },
    /** True while a seated guest looks up at the show (tables.js cameraMode `sky`). */
    get skyward() {
      return skyward;
    },
    /** What this page shows of the fireworks, for the browser test. */
    describe() {
      const now = serverNow();
      const show = showAt(now);
      return {
        phase: phaseOf(now, show),
        show,
        chip: root.hidden ? null : chipText,
        launch: launchButton.hidden ? null : { disabled: launchButton.disabled, label: launchLabel.textContent },
        skyButton: !skyButton.hidden,
        skyward,
        planned: cursor,
        guests: [...planned],
        rows: show ? (rows.get(show.start) ?? []) : [],
        result: result?.line ?? null,
        booms,
        ...sky.describe(now),
      };
    },
    dispose() {
      for (const off of unhook) off();
      window.removeEventListener("keydown", onKey);
      root.remove();
      sky.dispose();
    },
  };
}
