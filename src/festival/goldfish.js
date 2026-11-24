// 금붕어 뜨기: the booth's sheet and its round. Opening it puts the tub over
// the whole screen (goldfish-game.js); a round starts once the room has seen
// the guest crouch at the tub (shared/play.js `goldfish`), and its catch goes
// to the room, which judges it, counts it for the guest's class and answers
// with the class's rank. The board on the booth shows tonight's top three.
import { affiliationLabel } from "../../shared/festival.js";
import { FISH, fishKinds, fishOf, scoreOf } from "../../shared/goldfish.js";
import { rankOf, readStandings } from "../../shared/leaderboard.js";
import { icon } from "../icons.js";
import { playRefusal } from "../play/words.js";
import { createScoopGame } from "./goldfish-game.js";
import { createSign } from "./goldfish-sign.js";
import "./goldfish.css";

const BEST_STORE = "ramen-goldfish-best";

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** Why the room did not count a round, in the sheet's words (shared/goldfish.js `judge`). */
const UNCOUNTED = {
  noRound: "이번 판은 서버가 시작을 보지 못해 기록하지 않았어요.",
  late: "판이 끝나고 너무 늦게 닿아 기록하지 않았어요.",
  clock: "판의 시간이 맞지 않아 기록하지 않았어요.",
  tooMany: "그 시간에 뜰 수 있는 것보다 많아 기록하지 않았어요.",
  offline: "혼자 있는 방이라 기록하지 않아요.",
  connecting: "서버에 닿지 않아 기록하지 않았어요.",
};

/** How the round ended, as the result card's title. */
const ENDS = { torn: "포이가 찢어졌어요!", time: "시간 끝!", empty: "수조를 다 떴어요!", closed: "그만 떴어요" };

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

/** "금붕어 3 · 데메킨 1 · 황금 금붕어 1", leaving out the kinds not caught. */
export const catchLine = (caught) =>
  fishKinds
    .filter((kind) => caught[kind] > 0)
    .map((kind) => `${FISH[kind].name} ${caught[kind]}`)
    .join(" · ") || "한 마리도 못 떴어요";

/** The text a guest copies of a round, for a chat. */
export const resultText = ({ caught, rank, aff }, link) =>
  [
    "[밤비 라멘 금붕어 뜨기]",
    `금붕어 ${fishOf(caught)}마리 · ${scoreOf(caught)}점 (${catchLine(caught)})`,
    ...(aff && rank ? [`${affiliationLabel(aff)} 오늘 밤 ${rank}위`] : []),
    link,
  ].join("\n");

/**
 * scene, hud      where the board and the sheet go
 * me, client      this guest as the snapshot has them, and the room client (functions)
 * play            does a kind of the play table (game.js doPlay): answers false when it may not
 * serverNow       the room's clock
 * sound           plays a recording of the game's (audio.js `play`)
 */
export function createGoldfish({ scene, hud, me, client, play, serverNow, sound = () => {} }) {
  const sign = createSign({ scene });
  let board = readStandings(null);
  /** The sheet while it is up: { view, phase, next, result, ... }. */
  let open = null;
  let unhook = [];

  const online = () => client()?.status === "online";

  function setBoard(standings) {
    board = readStandings(standings);
    sign.show(board.classes);
    if (open?.phase === "over") drawResult();
  }

  // ---------------------------------------------------------------- the sheet
  function button(label, main = false) {
    const node = el("button", main ? "act main" : "act", label);
    node.type = "button";
    return node;
  }

  function legend() {
    const list = el("ul", "gf-legend");
    for (const kind of fishKinds) {
      const item = el("li");
      item.dataset.kind = kind;
      item.append(el("i"), el("span", "", `${FISH[kind].name} ${FISH[kind].points}점`));
      list.append(item);
    }
    return list;
  }

  function intro(note = null) {
    const card = el("div", "gf-card gf-intro");
    card.append(el("h3", "", "금붕어 뜨기"));
    card.append(el("p", "gf-how", "포이를 물에 넣고 금붕어 밑에서 잠깐 기다렸다가 들어 올리세요. 종이는 물속에 오래 있을수록, 빨리 휘저을수록, 무거운 금붕어를 들수록 약해져요. 테두리 가까이로 건지면 종이가 덜 젖어요."));
    card.append(legend());
    const best = store.get();
    if (best) card.append(el("p", "gf-best", `내 최고 기록 ${best.score}점 · ${best.fish}마리`));
    if (note) card.append(el("p", "gf-note", note));
    const start = button("시작", true);
    start.classList.add("gf-start");
    start.onclick = begin;
    card.append(start);
    open.start = start;
    return card;
  }

  function begin() {
    if (!open || open.phase === "play" || open.phase === "wait") return;
    open.view.show();
    if (!online()) {
      open.counted = false;
      return run();
    }
    if (!play("goldfish")) {
      open.view.panel(intro("지금은 시작할 수 없어요. 수조 앞에 서서 다시 열어 주세요."));
      return;
    }
    open.phase = "wait";
    open.counted = true;
    if (open.start) {
      open.start.disabled = true;
      open.start.textContent = "준비…";
    }
  }

  function run() {
    open.phase = "play";
    open.result = null;
    open.view.panel(null);
    open.view.begin();
  }

  function ended({ caught, ms, why }) {
    if (!open) return;
    open.phase = "over";
    const score = scoreOf(caught);
    const best = store.get();
    const record = !best || score > best.score;
    if (record && score > 0) store.set({ score, fish: fishOf(caught) });
    open.result = { caught, ms, why, score, record: record && score > 0, best: best?.score ?? null, rank: null, waiting: open.counted, uncounted: null };
    if (open.counted) client()?.goldfish(caught, ms);
    else open.result.uncounted = UNCOUNTED.offline;
    drawResult();
  }

  function drawResult() {
    const result = open?.result;
    if (!result) return;
    const aff = me()?.aff ?? null;
    const card = el("div", "gf-card gf-result");
    card.dataset.why = result.why;
    card.append(el("p", "gf-end", ENDS[result.why] ?? ENDS.closed));
    const big = el("p", "gf-total");
    big.append(el("b", "", String(fishOf(result.caught))), "마리 · ", el("b", "", String(result.score)), "점");
    card.append(big);
    card.append(el("p", "gf-catch", catchLine(result.caught)));
    if (result.record) card.append(el("p", "gf-record", "내 최고 기록!"));
    else if (result.best !== null) card.append(el("p", "gf-best", `내 최고 기록 ${result.best}점`));
    const standing = el("p", "gf-rank");
    if (result.waiting) standing.textContent = "기록하는 중…";
    else if (result.uncounted) standing.textContent = result.uncounted;
    else if (!aff) standing.textContent = "시작 카드에서 소속을 고르면 반 순위에 올라가요.";
    else standing.textContent = `${affiliationLabel(aff)} 오늘 밤 ${result.rank ?? rankOf(board, aff) ?? "-"}위`;
    card.append(standing);
    if (board.classes.length) {
      const top = el("ol", "gf-top");
      for (const row of board.classes.slice(0, 3)) {
        const item = el("li", "", `${row.campus} ${row.cls}반`);
        if (aff && row.campus === aff.campus && row.cls === aff.cls) item.classList.add("mine");
        item.append(el("span", "", `${row.best}점`));
        top.append(item);
      }
      card.append(top);
    }
    const row = el("div", "gf-row");
    const again = button("한 판 더", true);
    again.classList.add("gf-again");
    again.onclick = () => {
      if (again.disabled) return;
      begin();
    };
    const copy = button("");
    copy.innerHTML = icon("copy");
    copy.append(" 결과 복사");
    copy.classList.add("gf-copy");
    copy.onclick = () => copyResult({ caught: result.caught, rank: result.rank, aff });
    row.append(again, copy);
    card.append(row);
    open.again = again;
    open.view.panel(card);
    paceAgain();
  }

  /** The 한 판 더 button waits out the room's rest after a round, counting down. */
  function paceAgain() {
    clearTimeout(open?.paceTimer);
    if (!open?.again) return;
    const wait = Math.max(0, (open.next ?? 0) - serverNow());
    open.again.disabled = wait > 0 || open.phase === "wait";
    open.again.textContent = wait > 0 ? `한 판 더 (${Math.ceil(wait / 1000)}초)` : "한 판 더";
    if (wait > 0) open.paceTimer = setTimeout(paceAgain, Math.min(1000, wait % 1000 || 1000));
  }

  async function copyResult(round) {
    const text = resultText(round, location.origin);
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      const field = document.createElement("textarea");
      field.value = text;
      field.style.cssText = "position:fixed;left:0;top:0;opacity:0";
      document.body.append(field);
      field.select();
      try {
        copied = document.execCommand("copy");
      } catch {}
      field.remove();
    }
    hud.toast(copied ? "결과를 복사했어요. 채팅에 붙여 넣어 보세요." : text, copied ? undefined : { pick: true });
  }

  /** Keys walk the guest off the spot and end the round: while the sheet is up they go to it alone, but Escape closes it. */
  function holdKeys(event) {
    if (event.key === "Escape" || event.target?.matches?.("input, textarea")) return;
    event.stopImmediatePropagation();
  }

  function onHidden() {
    if (document.hidden && open?.view.playing) open.view.end("closed");
  }

  function close() {
    if (!open) return;
    // A round that is on ends here, and what it caught so far still goes to the room.
    if (open.view.playing) open.view.end("closed");
    const was = open;
    open = null;
    clearTimeout(was.paceTimer);
    was.view.dispose();
    window.removeEventListener("keydown", holdKeys, true);
    document.removeEventListener("visibilitychange", onHidden);
  }

  function openSheet() {
    if (open) return true;
    const view = createScoopGame({ sound, onEnd: (result) => ended(result) });
    open = { view, phase: "intro", next: 0, result: null, counted: false, start: null, again: null, paceTimer: 0 };
    hud.openSheet({ title: "금붕어 뜨기", body: view.node, kind: "goldfish", onClose: close });
    window.addEventListener("keydown", holdKeys, true);
    document.addEventListener("visibilitychange", onHidden);
    view.show();
    view.panel(intro(online() ? null : UNCOUNTED.offline));
    return true;
  }

  // ---------------------------------------------------------------- the room
  function onEvent(event) {
    if (!open) return;
    const mine = event.id === client()?.id;
    if (!mine) return;
    if (event.kind === "played" && event.play === "goldfish" && open.phase === "wait") run();
    if (event.kind === "refused" && event.play === "goldfish") {
      if (event.wait > 0) open.next = event.t + event.wait;
      if (open.phase === "wait") {
        open.phase = open.result ? "over" : "intro";
        const why = playRefusal({ ...event });
        if (open.result) drawResult();
        else open.view.panel(intro(why));
        hud.toast(why);
      }
    }
    // The room's answer to the catch is when its round ended, counted or not: the next opens its rest after that.
    if (event.kind === "scooped" && open.result) {
      Object.assign(open.result, { waiting: false, rank: event.rank ?? null });
      open.next = event.t + (client()?.rules?.goldfishRestMs ?? 0);
      drawResult();
    }
    if (event.kind === "refused" && event.action === "goldfish" && open.result) {
      Object.assign(open.result, { waiting: false, uncounted: UNCOUNTED[event.reason] ?? UNCOUNTED.noRound });
      open.next = event.t + (client()?.rules?.goldfishRestMs ?? 0);
      drawResult();
    }
  }

  return {
    open: openSheet,
    /** Follows a room connection: tonight's standings and the answers to this guest's rounds. */
    connect(room) {
      for (const off of unhook) off();
      unhook = [
        room.on("event", onEvent),
        room.on("board", (message) => message.game === "goldfish" && setBoard(message.standings)),
      ];
    },
    /** What GET /festival said (festival/index.js `refresh`). */
    read(body) {
      setBoard(body?.leaderboards?.goldfish ?? null);
    },
    /** What this page shows of the game, for the browser test. */
    describe: () => ({
      open: Boolean(open),
      phase: open?.phase ?? null,
      game: open?.view.describe() ?? null,
      result: open?.result ? { ...open.result } : null,
      next: open?.next ?? null,
      sign: sign.describe(),
      board: board.classes.slice(0, 3).map((row) => ({ ...row })),
      best: store.get(),
    }),
    dispose() {
      for (const off of unhook) off();
      close();
      sign.dispose();
    },
  };
}
