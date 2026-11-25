// 데마에: the page's side of a delivery that is not a thing of the scene. It
// carries this guest's own bowl (carrier.js: the soup is spilt here, from the
// guest's own movement), draws the strip that says where to and how much soup
// is left, hands the bowl over at the door, and shows the result card and
// tonight's board. The okamochi, the lantern and the keys in the world are
// the play kinds' (play/demae.js).
import { ADDRESSES, DEMAE, addressById, addressIndex } from "../../shared/demae.js";
import { readStandings } from "../../shared/leaderboard.js";
import { createRankSign } from "../festival/rank-sign.js";
import { icon } from "../icons.js";
import { FAILED, cardOf, clock, nightOf, toward } from "./card.js";
import { createCarrier, kickedInto } from "./carrier.js";
import "./demae.css";

const BEST_STORE = "ramen-demae-best";
/** Milliseconds the result card stays, and a failed one. */
const CARD_MS = { done: 9000, failed: 5000 };
/** Milliseconds a spill's note stays on the strip, and 그만두기 waits for its second press. */
const NOTE_MS = 1400;
const SURE_MS = 3000;
/** How long a snapshot may lag the room's word of a delivery's start or its end before this page believes the snapshot. */
const LAG_MS = 4000;
/** The strip counts the limit down once this little of it is left. */
const HURRY_MS = 30000;
/** A can another guest kicked that rolls into the feet bumps the box, and then not again for this long. */
const KICKED_REST_MS = 1500;

/** Where the board stands: against the cart's flank beside the okamochi, facing the guest who takes one. */
const BOARD = { x: DEMAE.pickup.box.maxX + 0.02, y: 1.2, z: DEMAE.pickup.box.maxZ + 0.42, yaw: Math.PI / 2, floor: 0 };

const SPILT = { jump: "점프!", land: "쿵!", bump: "부딪혔어요!" };
const REFUSED = { far: "주소 앞까지 가서 건네 주세요.", connecting: "서버에 닿지 않았어요. 다시 건네 주세요.", noRound: "들고 있는 배달이 없어요." };

const store = {
  get(night) {
    try {
      const kept = JSON.parse(localStorage.getItem(BEST_STORE) ?? "null");
      return kept?.night === night && Number.isInteger(kept.score) ? kept : null;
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

/**
 * scene, hud       where the board and the toasts go
 * me, client       this guest as the snapshot has them, and the room client (functions)
 * play(kind)       does a kind of the play table (game.js doPlay): answers false when it may not
 * serverNow        the room's clock
 * host             the element the strip and the card are shown in (#game)
 */
export function createDemae({ scene, hud, me, client, play, serverNow, host = document.getElementById("game") }) {
  const sign = createRankSign({ scene, name: "demae_board", at: BOARD, size: [0.5, 0.34], title: "出前 배달 반 순위", empty: "소속을 고르면 반 순위에 올라가요" });
  let board = readStandings(null);
  let unhook = [];
  /** The delivery this guest carries: { to, address, at, until, carrier, sent, note, kicked }, or null. */
  let run = null;
  /** The last result, for the browser test and the card. */
  let last = null;
  let cardTimer = null;
  let sureUntil = 0;
  /** When the last delivery ended on this page (performance.now()): a snapshot from before the room's word of it is not taken for a new one. */
  let endedAt = -Infinity;

  // ------------------------------------------------------------------ the DOM
  const strip = document.createElement("section");
  strip.id = "demae";
  strip.hidden = true;
  strip.setAttribute("aria-label", "배달");
  strip.innerHTML =
    '<div class="dm-to"><span class="dm-mark">出前</span><strong id="demae-name"></strong></div>' +
    '<div class="dm-way"><i id="demae-arrow">' + icon("compass") + '</i><b id="demae-metres"></b></div>' +
    '<div class="dm-soup" id="demae-meter" role="meter" aria-label="남은 국물" aria-valuemin="0" aria-valuemax="100"><i id="demae-fill"></i><b id="demae-soup"></b><em id="demae-note"></em></div>' +
    '<b class="dm-time" id="demae-time"></b>' +
    '<button class="key" id="demae-quit" type="button" aria-label="배달 그만두기"><kbd>X</kbd><span>그만두기</span></button>';
  const card = document.createElement("section");
  card.id = "demae-card";
  card.hidden = true;
  card.setAttribute("role", "status");
  // After the game's banner, so the two never lie on each other (demae.css).
  (document.getElementById("playground") ?? host.lastElementChild).after(strip, card);
  const $ = (id) => strip.querySelector("#" + id);
  const drawn = {};
  /** Writes a text only when it changed: the strip is drawn every frame. */
  const say = (id, text) => {
    if (drawn[id] === text) return;
    drawn[id] = text;
    $(id).textContent = text;
  };

  const online = () => client()?.status === "online";

  function setBoard(standings) {
    board = readStandings(standings);
    sign.show(board.classes);
  }

  function hideCard() {
    clearTimeout(cardTimer);
    card.hidden = true;
  }
  card.addEventListener("click", hideCard);

  function showCard(lines, kind) {
    clearTimeout(cardTimer);
    card.dataset.kind = kind;
    card.replaceChildren(
      ...lines.filter(([, text]) => text).map(([name, text]) => {
        const row = document.createElement(name === "big" ? "strong" : name === "title" ? "h3" : "p");
        row.className = "dc-" + name;
        row.textContent = text;
        return row;
      }),
    );
    card.hidden = false;
    cardTimer = setTimeout(hideCard, CARD_MS[kind] ?? CARD_MS.done);
  }

  function begin(to, at, until) {
    const address = addressById[to];
    if (!address) return;
    run = { to, address, at, until, carrier: createCarrier(client()?.rules ?? {}), sent: 0, note: null, kicked: -Infinity, seen: false, since: performance.now() };
    hideCard();
    sureUntil = 0;
    $("demae-quit").querySelector("span").textContent = "그만두기";
    say("demae-name", address.name);
    strip.hidden = false;
    host.classList.add("delivering");
  }

  function end() {
    run = null;
    endedAt = performance.now();
    strip.hidden = true;
    host.classList.remove("delivering");
  }

  function quit() {
    if (!run) return;
    const label = $("demae-quit").querySelector("span");
    if (performance.now() > sureUntil) {
      sureUntil = performance.now() + SURE_MS;
      label.textContent = "한 번 더";
      setTimeout(() => performance.now() >= sureUntil && (label.textContent = "그만두기"), SURE_MS + 20);
      return;
    }
    sureUntil = 0;
    label.textContent = "그만두기";
    play("demae_quit");
  }
  $("demae-quit").addEventListener("click", () => {
    quit();
    hud.focusWorld?.();
  });

  function onKey(event) {
    if (!run || event.code !== "KeyX" || event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
    if (document.activeElement?.matches?.("input, select, textarea") || event.defaultPrevented) return;
    event.preventDefault();
    quit();
  }
  window.addEventListener("keydown", onKey);

  function spilt(what) {
    if (!what || what.cause === "run" || !run) return;
    run.note = { text: SPILT[what.cause] + " −" + Math.round(what.lost), until: performance.now() + NOTE_MS };
    strip.classList.remove("hit");
    // Read back so the class's animation starts over for a second spill.
    void strip.offsetWidth;
    strip.classList.add("hit");
  }

  // ----------------------------------------------------------------- the room
  function onEvent(event) {
    const mine = event.id === client()?.id;
    if (event.kind === "played" && event.play === "demae" && mine) {
      begin(event.to, event.t, event.until);
      if (run) hud.announce(toward(run.address.name) + " 배달을 나가요. 걸으면 국물이 그대로이고, 달리거나 뛰면 흘려요.");
    }
    if (event.kind === "played" && event.play === "demae_bump" && event.to === client()?.id && run) spilt(run.carrier.bump());
    if (event.kind === "delivered" && mine) {
      const night = nightOf(serverNow());
      const best = store.get(night);
      const lines = cardOf(event, { best: best?.score ?? null, aff: me()?.aff ?? null, board, online: online() });
      if (lines.record) store.set({ night, score: event.score, soup: event.soup, ms: event.ms, to: event.to });
      last = { ...event, kind: "delivered", best: Math.max(best?.score ?? 0, event.score), record: lines.record };
      end();
      showCard([["title", lines.title + " " + lines.where], ["big", lines.big], ["how", lines.how], ["best", lines.best], ["rank", lines.rank]], "done");
      hud.announce(lines.where + " 배달 완료. " + lines.big + ". " + lines.how);
    }
    if (event.kind === "undelivered" && mine) {
      const line = FAILED[event.why] ?? FAILED.quit;
      last = { kind: "undelivered", to: event.to, why: event.why };
      end();
      showCard([["title", event.why === "quit" ? "배달 취소" : "배달 실패"], ["how", line]], "failed");
      hud.announce(line);
    }
    if (event.kind === "refused" && event.action === "demae" && mine) {
      if (run) run.sent = 0;
      // What ends the delivery is told by its `undelivered`: only what leaves the bowl in the hand is said here.
      if (REFUSED[event.reason]) hud.toast(REFUSED[event.reason]);
    }
  }

  return {
    /** Whether this guest carries a delivery, as this page has it. */
    get carrying() {
      return run !== null;
    },
    /**
     * Once a frame. `pose` is the guest's own on the street (null on a stool),
     * `heading` the yaw the camera looks along, `cans` the loose things as
     * world/litter.js describes them: one another guest kicked that rolls
     * into the feet bumps the box.
     */
    update(dt, { pose = null, heading = 0, cans = null } = {}) {
      const mine = me();
      const now = serverNow();
      // The snapshot is the truth of whether a delivery is on: one this page missed the start or the end of is taken up
      // or put down. The room's events and its snapshots do not come in step, so each is given a moment to catch up.
      const stamp = performance.now();
      if (!run && mine?.demae != null && ADDRESSES[mine.demae] && stamp - endedAt > LAG_MS) begin(ADDRESSES[mine.demae].id, now, now + (client()?.rules?.demaeLimitMs ?? 0));
      if (run && mine?.demae != null) run.seen = true;
      if (run && mine && mine.demae == null && (run.seen || stamp - run.since > LAG_MS)) end();
      if (!run) return;
      if (pose) {
        spilt(run.carrier.step(dt, pose));
        if (cans && stamp - run.kicked > KICKED_REST_MS && kickedInto(cans, pose)) {
          run.kicked = stamp;
          spilt(run.carrier.bump());
        }
      }
      const { soup, slosh } = run.carrier;
      say("demae-soup", soup + "%");
      if (drawn.fill !== soup) {
        drawn.fill = soup;
        $("demae-fill").style.width = soup + "%";
        $("demae-meter").setAttribute("aria-valuenow", String(soup));
      }
      const sloshing = Math.round(slosh * 10) / 10;
      if (drawn.slosh !== sloshing) {
        drawn.slosh = sloshing;
        strip.style.setProperty("--slosh", String(sloshing));
      }
      const left = run.until - now;
      const hurry = left < HURRY_MS;
      say("demae-time", hurry ? "남은 " + clock(left) : clock(now - run.at));
      if (drawn.hurry !== hurry) strip.classList.toggle("hurry", (drawn.hurry = hurry));
      const note = run.note && run.note.until > performance.now() ? run.note.text : "";
      say("demae-note", note);
      if (pose) {
        const [x, , z] = run.address.at;
        const metres = Math.hypot(x - pose.x, z - pose.z);
        say("demae-metres", metres < DEMAE.reach ? "도착" : Math.round(metres) + " m");
        // Up on the strip is where the camera looks; yaw turns toward +X, which is to the camera's left.
        const turn = Math.round(((heading - Math.atan2(x - pose.x, z - pose.z)) * 180) / Math.PI / 5) * 5;
        if (drawn.turn !== turn) {
          drawn.turn = turn;
          $("demae-arrow").style.transform = "rotate(" + turn + "deg)";
        }
      }
    },
    /** 배달 왔습니다: hands the bowl over with what is left in it. The room answers `delivered`, `undelivered` or `refused`. */
    handOver() {
      if (!run) return false;
      if (performance.now() - run.sent < 1200) return true;
      run.sent = performance.now();
      client()?.demae(run.carrier.soup);
      return true;
    },
    quit,
    onEvent,
    /** Follows a room connection: tonight's standings. The room's events come through game.js, in the order it stages them. */
    connect(room) {
      for (const off of unhook) off();
      unhook = [room.on("board", (message) => message.game === "demae" && setBoard(message.standings))];
    },
    /** What GET /festival said (festival/index.js `refresh`). */
    read(body) {
      setBoard(body?.leaderboards?.demae ?? null);
    },
    /** What this page shows of the delivery, for the browser test. */
    describe: () => ({
      carrying: run !== null,
      to: run?.to ?? null,
      soup: run?.carrier.soup ?? null,
      slosh: run ? Math.round(run.carrier.slosh * 100) / 100 : null,
      spilt: run?.carrier.spilt ?? null,
      strip: !strip.hidden,
      card: card.hidden ? null : { kind: card.dataset.kind, text: card.textContent },
      last: last && { ...last },
      sign: sign.describe(),
      board: board.classes.slice(0, 3).map((row) => ({ ...row })),
      best: store.get(nightOf(serverNow())),
      index: run ? addressIndex(run.to) : null,
    }),
    dispose() {
      for (const off of unhook) off();
      window.removeEventListener("keydown", onKey);
      clearTimeout(cardTimer);
      strip.remove();
      card.remove();
      host.classList.remove("delivering");
      sign.dispose();
    },
  };
}
