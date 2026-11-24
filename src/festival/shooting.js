// 사격(射的): the guest's own round at the cork-gun stall, played in the
// alley itself. Opening the place asks the room to stand the guest at the
// counter (shared/play.js `shoot`); once it has, the camera goes over their
// shoulder (`aim`, the director's "aim" view), a crosshair follows the mouse
// or the finger, and each click or lift of the finger fires a cork: one that
// knocks a prize down comes back, and the round ends when six have not, or
// when its time is up.
// The page knocks the prizes down itself (shooting-stall.js); the room only
// shows the cart each cork and, at the end, judges the round and counts it
// for the guest's class. Nothing here is a panel: the crosshair, the corks
// left, the time and the score are drawn small over the view.
import * as THREE from "three";
import contract from "../../shared/contract.json" with { type: "json" };
import { affiliationLabel } from "../../shared/festival.js";
import { rankOf, readStandings } from "../../shared/leaderboard.js";
import { PRIZE_KINDS, SHOOTING, clearedOf, corkPick, hitsOf, prizeById, scoreOf } from "../../shared/shooting.js";
import { createRankSign } from "./rank-sign.js";
import "./shooting.css";

const stall = contract.world.festival.shooting;
const BEST_STORE = "ramen-shooting-best";

/**
 * The view over the shoulder, framed like a third-person shooter: the eye is
 * `back` metres behind the stand, `right` to its right and `up` high, and
 * it looks at the shelves. Far enough back and out to the side that the
 * guest's head and shoulder sit small at the left edge, clear of the
 * shelves, with the rifle reaching in toward them; high enough that the
 * line over the head passes under the bottom shelf. A fine pointer sees
 * every shelf at once and aims with the mouse. A finger gets a closer view,
 * `span` metres of shelf across, that slides after the crosshair; it stands
 * further out still, because a tall screen's narrow frame would otherwise be
 * filled by the guest's arm.
 */
const VIEW = Object.freeze({
  fine: { back: 1.3, right: 0.85, up: 2.1, fov: 34 },
  coarse: { back: 0.95, right: 0.7, up: 2.0, span: 1.5, follow: 4, fovMin: 46, fovMax: 74 },
});
/** The view's own kick when a cork pops: metres the eye's aim rises, and the seconds it takes to settle. */
const KICK = Object.freeze({ rise: 0.035, seconds: 0.18 });
/** A finger moves the crosshair this many times as far as it slides, so a short drag crosses the shelves. */
const TOUCH_GAIN = 1.25;
/** Seconds the round waits after the last cork for the prizes to stop moving before it ends, at most. */
const SETTLE_MS = 2200;
/** Seconds the result stays up over the view once the round is over. */
const RESULT_MS = 6000;
/** The page ends the round this long before the room's `roundMs`, so the result is always in time. */
const EARLY_MS = 500;
/** A cork on its way to knock a prize down comes back when the prize falls, or after this long at the latest. */
const BACK_MS = 2500;

/** Why the room did not count a round (shared/shooting.js `judge`), in the guest's words. */
const UNCOUNTED = {
  noRound: "서버가 시작을 보지 못해 기록하지 않았어요.",
  late: "너무 늦게 닿아 기록하지 않았어요.",
  clock: "판의 시간이 맞지 않아 기록하지 않았어요.",
  fast: "너무 빨리 쏴서 기록하지 않았어요.",
  unseen: "서버가 본 코르크보다 많이 맞아 기록하지 않았어요.",
  offline: "혼자 있는 방이라 기록하지 않아요.",
  connecting: "서버에 닿지 않아 기록하지 않았어요.",
};
const WALK_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

const store = {
  get() {
    try {
      const kept = JSON.parse(localStorage.getItem(BEST_STORE) ?? "null");
      return Number.isInteger(kept?.score) ? kept : null;
    } catch {
      return null;
    }
  },
  set(value) {
    try {
      localStorage.setItem(BEST_STORE, JSON.stringify(value));
    } catch {}
  },
};

/** Writes a node's text only when it changed: the marks are brought up to date every frame. */
const say = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** The middle of the shelves and how far they reach to either side. */
const SHELVES = {
  x: stall.shelves[0].minX,
  y: (stall.shelves[0].y + stall.shelves.at(-1).y) / 2 + 0.08,
  z: (stall.walk.minZ + stall.walk.maxZ) / 2,
  half: (stall.shelves[0].maxZ - stall.shelves[0].minZ) / 2,
};

/** The over-the-shoulder shot for an aspect ratio and a finger or a mouse, looking at `look` (Vector3). */
export function aimShot(aspect, coarse, look, out = { position: new THREE.Vector3(), target: new THREE.Vector3(), fov: 50 }) {
  const [x, , z] = stall.use.at;
  const view = coarse ? VIEW.coarse : VIEW.fine;
  const facing = new THREE.Vector3(Math.sin(stall.use.yaw), 0, Math.cos(stall.use.yaw));
  const right = facing.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
  out.position.set(x, view.up, z).addScaledVector(facing, -view.back).addScaledVector(right, view.right);
  out.target.copy(look);
  if (!coarse) out.fov = view.fov;
  else {
    const depth = SHELVES.x - out.position.x;
    const across = Math.atan(VIEW.coarse.span / 2 / depth);
    const fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(across) / aspect));
    out.fov = THREE.MathUtils.clamp(fov, VIEW.coarse.fovMin, VIEW.coarse.fovMax);
  }
  return out;
}

/**
 * scene, hud        where the board goes, the live region, and the controls the round puts away (`setShooting`)
 * me, client        this guest as the snapshot has them, and the room client (functions)
 * play(kind, pick)  does a kind of the play table (game.js doPlay): false when it may not
 * stall()           the stall the play kind mounted (play/shooting.js), or null before the room
 * camera, canvas    the scene's camera and the canvas it draws on
 */
export function createShooting({ scene, hud, me, client, play, stall: stallOf, camera, canvas }) {
  const sign = createRankSign({
    scene,
    name: "shooting_sign",
    at: { x: stall.counter.x - 0.03, y: stall.counter.top + 0.26, z: stall.walk.minZ + 0.38, yaw: -Math.PI / 2, floor: stall.counter.top },
    size: [0.5, 0.34],
    title: "오늘 밤 사격 반 순위",
    empty: Object.values(PRIZE_KINDS)
      .slice(-3)
      .map((kind) => `${kind.name} ${kind.points}점`)
      .join(" · "),
  });
  let board = readStandings(null);
  /**
   * The round: { phase: "wait" | "play" | "over", startedAt, shots, left,
   * out, score, nextAt, cross: { x, y }, look, counted, result, ... }, or
   * null. `left` is the corks the round may still lose, `out` those of them
   * on their way to knock a prize down, to come back when it falls.
   */
  let round = null;
  let hudNode = null;
  let unhook = [];
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const shot = { position: new THREE.Vector3(), target: new THREE.Vector3(), fov: 50 };
  const coarse = () => matchMedia("(pointer: coarse)").matches;
  const online = () => client()?.status === "online";

  // ---------------------------------------------------------------- the marks over the view
  function drawHud() {
    if (!round) return hudNode?.remove(), (hudNode = null);
    if (!hudNode) {
      hudNode = el("div", "shoot-hud");
      hudNode.setAttribute("aria-hidden", "true");
      hudNode.append(
        el("div", "shoot-cross"),
        el("div", "shoot-score"),
        el("div", "shoot-corks"),
        el("b", "shoot-back", "+1"),
        el("div", "shoot-time"),
        el("p", "shoot-tip"),
        el("div", "shoot-result"),
      );
      const stop = el("button", "shoot-stop", "그만하기");
      stop.type = "button";
      stop.addEventListener("click", () => end("closed"));
      hudNode.append(stop);
      document.body.append(hudNode);
    }
    const playing = round.phase === "play";
    hudNode.dataset.phase = round.phase;
    const cross = hudNode.querySelector(".shoot-cross");
    cross.hidden = !playing;
    const rect = canvas.getBoundingClientRect();
    cross.style.transform = `translate(${rect.left + round.cross.x}px, ${rect.top + round.cross.y}px)`;
    const loading = Math.max(0, round.nextAt - performance.now()) / SHOOTING.reloadMs;
    cross.style.setProperty("--load", String(1 - Math.min(1, loading)));
    say(hudNode.querySelector(".shoot-score"), round.phase === "wait" ? "준비…" : `${round.score}점`);
    const corks = hudNode.querySelector(".shoot-corks");
    if (corks.childElementCount !== SHOOTING.corks) corks.replaceChildren(...Array.from({ length: SHOOTING.corks }, () => el("i")));
    [...corks.children].forEach((dot, n) => {
      dot.classList.toggle("spent", n >= round.left);
      dot.classList.toggle("out", n >= round.left - round.out && n < round.left);
    });
    const left = playing ? Math.max(0, Math.ceil((SHOOTING.roundMs - EARLY_MS - (performance.now() - round.startedAt)) / 1000)) : 0;
    say(hudNode.querySelector(".shoot-time"), playing ? `${left}초` : "");
    hudNode.querySelector(".shoot-time").classList.toggle("hurry", playing && left <= 10);
    say(
      hudNode.querySelector(".shoot-tip"),
      round.phase !== "play" || round.shots.length > 0
        ? ""
        : `${coarse() ? "끌어서 겨누고, 손을 떼면 쏴요" : "클릭이나 Space로 쏴요 · Esc 그만"}\n경품을 떨어뜨리면 코르크가 돌아와요`,
    );
    hudNode.querySelector(".shoot-stop").hidden = !playing || !coarse();
    const result = hudNode.querySelector(".shoot-result");
    result.hidden = !round.result;
    const lines = round.result ? resultLines(round.result) : [];
    if (result.dataset.lines !== lines.join("\n")) {
      result.dataset.lines = lines.join("\n");
      result.replaceChildren(...lines.map((line, n) => el(n ? "p" : "strong", "", line)));
    }
  }

  function resultLines(result) {
    const aff = me()?.aff ?? null;
    const lines = [`${result.score}점 · 경품 ${result.hits}개`];
    if (result.cleared) lines.push(`선반을 ${result.cleared}번 다 비웠어요!`);
    if (result.record) lines.push("내 최고 기록!");
    if (result.waiting) lines.push("기록하는 중…");
    else if (result.uncounted) lines.push(result.uncounted);
    else if (!aff) lines.push("소속을 고르면 반 순위에 올라가요.");
    else lines.push(`${affiliationLabel(aff)} 오늘 밤 ${result.rank ?? rankOf(board, aff) ?? "-"}위`);
    return lines;
  }

  // ---------------------------------------------------------------- input while the round is on
  function aimFromScreen(x, y) {
    const rect = canvas.getBoundingClientRect();
    round.cross.x = THREE.MathUtils.clamp(x, 0, rect.width);
    round.cross.y = THREE.MathUtils.clamp(y, 0, rect.height);
  }

  function onPointer(event) {
    if (round?.phase !== "play" || event.target !== canvas) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const touch = event.pointerType !== "mouse";
    if (event.type === "pointerdown") {
      if (touch) round.drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      else if (event.button === 0) {
        aimFromScreen(event.clientX - rect.left, event.clientY - rect.top);
        fire();
      }
      return;
    }
    if (event.type === "pointermove") {
      if (!touch) aimFromScreen(event.clientX - rect.left, event.clientY - rect.top);
      else if (round.drag?.id === event.pointerId) {
        aimFromScreen(round.cross.x + (event.clientX - round.drag.x) * TOUCH_GAIN, round.cross.y + (event.clientY - round.drag.y) * TOUCH_GAIN);
        Object.assign(round.drag, { x: event.clientX, y: event.clientY });
      }
      return;
    }
    if (touch && round.drag?.id === event.pointerId) {
      round.drag = null;
      if (event.type === "pointerup") fire();
    }
  }

  /** While the round is on the keys are the round's: Escape ends it, a walk key ends it and walks. */
  function onKey(event) {
    if (round?.phase !== "play" || event.target?.matches?.("input, textarea")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      return end("closed");
    }
    if (WALK_KEYS.has(event.code)) return end("walked");
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    event.stopImmediatePropagation();
    if (event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) fire();
    }
  }

  const POINTER_EVENTS = ["pointerdown", "pointermove", "pointerup", "pointercancel"];
  function listen(on) {
    const how = on ? "addEventListener" : "removeEventListener";
    for (const type of POINTER_EVENTS) window[how](type, onPointer, { capture: true, passive: false });
    window[how]("keydown", onKey, true);
    document[how]("visibilitychange", onHidden);
    canvas.classList.toggle("shoot-aiming", on);
    // The bar, the stick and the buttons go away while the guest aims, as for a photo; the round's own marks stay.
    hud.setShooting(on);
  }

  function onHidden() {
    if (document.hidden && round?.phase === "play") end("closed");
  }

  // ---------------------------------------------------------------- the round
  function start() {
    const rect = canvas.getBoundingClientRect();
    const look = new THREE.Vector3(SHELVES.x, SHELVES.y, SHELVES.z);
    Object.assign(round, {
      phase: "play",
      startedAt: performance.now(),
      shots: [],
      left: SHOOTING.corks,
      out: 0,
      score: 0,
      nextAt: 0,
      cross: { x: rect.width / 2, y: rect.height * (coarse() ? 0.45 : 0.42) },
      look,
      result: null,
      drag: null,
      timer: setTimeout(() => end("time"), SHOOTING.roundMs - EARLY_MS),
    });
    stallOf()?.stall.restock();
    listen(true);
    hud.announce(`사격 시작. 코르크 ${SHOOTING.corks}발, 경품을 떨어뜨린 코르크는 돌아와요.`);
  }

  /** The cork counter's "+1", played again for each cork that comes back. */
  function popBack() {
    const back = hudNode?.querySelector(".shoot-back");
    if (!back) return;
    back.classList.remove("pop");
    void back.offsetWidth;
    back.classList.add("pop");
  }

  /**
   * A cork at the crosshair, if the gun is loaded and one is in hand. Whether
   * it knocks the prize down is settled as it leaves the gun (the stall makes
   * it come out so, and the cart's pick says so): one that does comes back
   * when the prize falls, one that does not is lost.
   */
  function fire() {
    const now = performance.now();
    const part = stallOf();
    const id = client()?.id;
    if (round?.phase !== "play" || !part || !id || round.left - round.out <= 0 || now < round.nextAt) return false;
    const rect = canvas.getBoundingClientRect();
    ndc.set((round.cross.x / rect.width) * 2 - 1, -(round.cross.y / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const aim = part.stall.target(raycaster.ray);
    const fell = aim.prize ? part.stall.predict(aim.prize, aim.height) : false;
    round.shots.push({ ms: Math.round(now - round.startedAt), prize: fell ? aim.prize : null });
    round.nextAt = now + SHOOTING.reloadMs;
    round.kickAt = now;
    const mine = round;
    let back = !fell;
    const giveBack = () => {
      if (back) return;
      back = true;
      mine.out -= 1;
      mine.score += prizeById[aim.prize].points;
      if (mine !== round || mine.phase !== "play") return;
      hud.announce(`${prizeById[aim.prize].name}을 떨어뜨렸어요. ${prizeById[aim.prize].points}점, 코르크가 돌아와요.`);
      popBack();
      drawHud();
    };
    if (fell) {
      round.out += 1;
      setTimeout(giveBack, BACK_MS);
    } else round.left -= 1;
    part.stall.fire({ by: id, from: part.stall.muzzle(id), to: aim.point, prize: aim.prize, height: aim.height, fell, onFall: giveBack });
    play("cork", corkPick({ prize: aim.prize, fell, cell: aim.cell ?? 0 }));
    if (round.left === 0) {
      clearTimeout(round.timer);
      round.timer = setTimeout(() => end("spent"), 600);
      round.settleBy = now + SETTLE_MS;
    }
    return true;
  }

  /** Ends the round: what fell so far goes to the room, the view comes back from over the shoulder. */
  function end(why) {
    if (!round || round.phase !== "play") return;
    const part = stallOf();
    // The last cork may still be in the air or its prize still rocking: give it a moment.
    const shown = part?.stall.describe();
    const moving = shown && (shown.corks > 0 || shown.prizes.some((prize) => prize.tilt > 0 && prize.state === "stand"));
    if (why === "spent" && moving && performance.now() < round.settleBy) {
      round.timer = setTimeout(() => end("spent"), 150);
      return;
    }
    clearTimeout(round.timer);
    listen(false);
    round.drag = null;
    round.phase = "over";
    const shots = round.shots.map(({ ms, prize }) => ({ ms, prize }));
    const score = scoreOf(shots);
    const best = store.get();
    const record = score > 0 && (!best || score > best.score);
    if (record) store.set({ score, hits: hitsOf(shots) });
    round.result = {
      why,
      score,
      hits: hitsOf(shots),
      cleared: clearedOf(shots),
      shots: shots.length,
      record,
      rank: null,
      waiting: round.counted,
      uncounted: round.counted ? null : UNCOUNTED.offline,
    };
    if (round.counted) client()?.shooting(shots);
    const id = client()?.id;
    if (id) part?.stall.aimAt(id, null);
    hud.announce(resultLines(round.result).join(" "));
    const ended = round;
    setTimeout(() => {
      if (round === ended) round = null;
      drawHud();
    }, RESULT_MS);
  }

  // ---------------------------------------------------------------- the room
  function onEvent(event) {
    if (!round || event.id !== client()?.id) return;
    if (event.kind === "played" && event.play === "shoot" && round.phase === "wait") start();
    if (event.kind === "refused" && event.action === "play" && event.play === "shoot" && round.phase === "wait") round = null;
    if (event.kind === "shot_scored" && round.result) Object.assign(round.result, { waiting: false, rank: event.rank ?? null });
    if (event.kind === "refused" && event.action === "shooting" && round.result)
      Object.assign(round.result, { waiting: false, uncounted: UNCOUNTED[event.reason] ?? UNCOUNTED.noRound });
    drawHud();
  }

  function setBoard(standings) {
    board = readStandings(standings);
    sign.show(board.classes);
  }

  return {
    /** Steps up to the counter: the round starts when the room has the guest there. */
    open() {
      if (round?.phase === "play" || round?.phase === "wait") return true;
      if (!stallOf() || !me()) return false;
      if (!play("shoot")) return false;
      round = { phase: "wait", counted: online(), shots: [], left: SHOOTING.corks, out: 0, score: 0, nextAt: 0, cross: { x: 0, y: 0 }, result: null };
      drawHud();
      return true;
    },
    /**
     * Brought up to date every frame: the view over the shoulder while the
     * round is on (the director's `aim` scene), else null. The gun follows
     * the crosshair and a finger's view slides after it.
     */
    aim(dt) {
      if (round?.phase !== "play") return null;
      const part = stallOf();
      const id = client()?.id;
      const rect = canvas.getBoundingClientRect();
      if (coarse()) {
        // A finger's closer view slides after the crosshair, never past the shelves' ends.
        const off = (round.cross.x / Math.max(1, rect.width) - 0.5) * VIEW.coarse.span;
        const want = THREE.MathUtils.clamp(round.look.z + off, SHELVES.z - SHELVES.half + VIEW.coarse.span / 2, SHELVES.z + SHELVES.half - VIEW.coarse.span / 2);
        const step = Math.min(1, dt * VIEW.coarse.follow) * (want - round.look.z);
        round.look.z += step;
      }
      aimShot(camera.aspect, coarse(), round.look, shot);
      // The pop kicks the view up a touch with the gun, and it settles before the next cork is loaded.
      const kick = 1 - Math.min(1, (performance.now() - (round.kickAt ?? -Infinity)) / 1000 / KICK.seconds);
      shot.target.y += KICK.rise * kick * kick;
      if (part && id) {
        ndc.set((round.cross.x / Math.max(1, rect.width)) * 2 - 1, -(round.cross.y / Math.max(1, rect.height)) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
        part.stall.aimAt(id, part.stall.target(raycaster.ray).point);
      }
      drawHud();
      return shot;
    },
    /** Follows a room connection: tonight's standings and the answers to this guest's rounds. */
    connect(room) {
      for (const off of unhook) off();
      unhook = [room.on("event", onEvent), room.on("board", (message) => message.game === "shooting" && setBoard(message.standings))];
    },
    /** What GET /festival said (festival/index.js `refresh`). */
    read(body) {
      setBoard(body?.leaderboards?.shooting ?? null);
    },
    /** What this page shows of the game, for the browser test. */
    describe: () => ({
      open: Boolean(round),
      phase: round?.phase ?? null,
      left: round?.left ?? null,
      out: round?.out ?? null,
      score: round?.score ?? null,
      shots: round?.shots?.map((one) => ({ ...one })) ?? [],
      cross: round?.cross ? { ...round.cross } : null,
      result: round?.result ? { ...round.result } : null,
      fov: round?.phase === "play" ? Math.round(shot.fov) : null,
      sign: sign.describe(),
      board: board.classes.slice(0, 3).map((row) => ({ ...row })),
      best: store.get(),
    }),
    /** Fires at a point of the screen (CSS pixels of the canvas), for the browser test. */
    fireAt(x, y) {
      if (round?.phase !== "play") return false;
      aimFromScreen(x, y);
      return fire();
    },
    dispose() {
      for (const off of unhook) off();
      if (round?.phase === "play") end("closed");
      clearTimeout(round?.timer);
      listen(false);
      round = null;
      drawHud();
      sign.dispose();
    },
  };
}
