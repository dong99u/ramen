// 축제: the boards of the alley and the places that open on the page. It keeps
// the notes this page knows (GET /festival, then each `note` the room sends),
// draws them on the boards, and builds the festival sheet for a place.
import { dishById } from "../../shared/dishes.js";
import { NOTE, fortuneFor, kstDate, kstDay, readNote } from "../../shared/festival.js";
import { createBoards } from "./boards.js";
import { createGoldfish } from "./goldfish.js";
import { createShooting } from "./shooting.js";
import { boardSheet, omikujiSheet } from "./sheets.js";

const HIDDEN_STORE = "ramen-hidden-notes";
const VISITOR_STORE = "ramen-visitor";
const DRAWN_STORE = "ramen-omikuji";
/** Notes a guest hid on this browser, kept at most. */
const HIDDEN_MOST = 300;

const store = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {}
  },
};

/** What each board's sheet says. */
const BOARDS = {
  review: {
    title: "맛집 후기",
    lede: "다녀간 손님들이 남긴 한 줄이에요. 새 후기가 위에 있어요.",
    empty: "아직 후기가 없어요. 한 그릇 비우고 첫 후기를 남겨 보세요.",
    placeholder: "한 줄 후기를 적어 주세요",
    button: "후기 붙이기",
  },
  ema: {
    title: "소원 판",
    lede: "에마에 소원을 적어 걸어 두세요. 다음 손님도 읽어요.",
    empty: "아직 걸린 소원이 없어요. 첫 소원을 걸어 보세요.",
    placeholder: "소원을 적어 주세요",
    button: "소원 걸기",
  },
};

const LOCKED = {
  offline: "혼자 있는 방에서는 쪽지를 남길 수 없어요. 서버에 연결되면 다시 열어 주세요.",
  noBowl: "이 포장마차에서 라멘 한 그릇을 다 비우면 후기를 남길 수 있어요.",
};

/** The ids of the notes this browser hid. */
function readHidden() {
  try {
    const kept = JSON.parse(store.get(HIDDEN_STORE) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** A key of this browser for the omikuji, made once and kept. */
function visitorKey() {
  let key = store.get(VISITOR_STORE);
  if (!key || !/^[a-z0-9]{12,40}$/.test(key)) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    key = Array.from(bytes, (byte) => "abcdefghijklmnopqrstuvwxyz0123456789"[byte % 36]).join("");
    store.set(VISITOR_STORE, key);
  }
  return key;
}

/** The text a guest copies of today's card, for a chat. */
export const fortuneText = (card, link) =>
  [
    `[밤비 라멘 오미쿠지] ${card.date}`,
    `${card.grade} · ${card.line}`,
    `행운의 메뉴 ${card.dishName} · 행운의 자리 ${card.stool}번`,
    link,
  ].join("\n");

/**
 * scene, hud     where the boards and the sheet go
 * address        GET /festival of the room server, or null to read none
 * track          analytics.capture
 * me, client     this guest as the snapshot has them, and the room client (functions)
 * play           does a kind of the play table (game.js doPlay), with the kind's pick: the bow at the shrine, a cork
 * serverNow      the room's clock
 * sound          plays a recording of the game's (audio.js `play`)
 * stall          the 사격 stall the play round mounted (play/shooting.js), or null before the room
 * camera, canvas the scene's camera and the canvas it draws on, for aiming in the alley
 * boards         whatever else keeps a board of tonight's standings, by its game ({ connect(room), read(body), describe() }): 데마에.
 *                It follows the same room and the same GET /festival; whoever made it puts it away.
 */
export function createFestival({ scene, hud, address = null, track = () => {}, me, client, play, serverNow, sound = () => {}, stall = () => null, camera, canvas, boards: others = {} }) {
  const boards = createBoards({ scene });
  /** The festival's games, by the place that opens each: { open(), connect(room), read(body), describe(), dispose() }. */
  const games = {
    goldfish: createGoldfish({ scene, hud, me, client, play, serverNow, sound }),
    shooting: createShooting({ scene, hud, me, client, play, stall, camera, canvas }),
  };
  const notes = Object.fromEntries(NOTE.boards.map((board) => [board, []]));
  const hidden = new Set(readHidden());
  /** The sheet that is up: { id, view, key } with `key` what it was last drawn from. */
  let open = null;
  /** How many bowls the guest had when their last review went up: the help box stops offering one for that bowl. */
  let reviewed = null;
  let unhook = [];

  const shown = (board) => notes[board].filter((note) => !hidden.has(note.id));

  function boardModel(board) {
    const mine = me();
    const online = client()?.status === "online";
    const bowls = mine?.bowls ?? 0;
    const finished = mine?.visit?.phase === "finished" ? dishById[mine.visit.dish]?.name : null;
    let write = null;
    let locked = null;
    if (!online) locked = LOCKED.offline;
    else if (board === "review" && bowls < 1) locked = LOCKED.noBowl;
    else if (board === "review") write = { badge: `오늘 ${bowls}그릇 비움${finished ? ` · ${finished}` : ""}` };
    else write = { badge: null };
    return { notes: shown(board), now: serverNow(), write, locked };
  }

  function drawSheet(force = false) {
    if (!open?.board) return;
    const model = boardModel(open.id);
    const key = JSON.stringify([model.notes.length, model.notes[0]?.id, model.write, model.locked, Math.floor(model.now / 60000)]);
    if (!force && key === open.key) return;
    open.key = key;
    open.view.update(model);
  }

  function redraw() {
    boards.setNotes(shown("review"), shown("ema"));
    drawSheet(true);
  }

  async function refresh() {
    if (!address) return;
    try {
      const response = await fetch(address, { cache: "no-store" });
      if (!response.ok) return;
      const body = await response.json();
      const kept = body?.boards;
      for (const board of NOTE.boards)
        notes[board] = (Array.isArray(kept?.[board]) ? kept[board] : []).map(readNote).filter((note) => note?.board === board);
      for (const game of [...Object.values(games), ...Object.values(others)]) game.read(body);
    } catch {
      return;
    }
    redraw();
  }

  function add(raw) {
    const note = readNote(raw);
    if (!note) return;
    notes[note.board] = [note, ...notes[note.board].filter((other) => other.id !== note.id)].slice(0, NOTE.keep);
    redraw();
  }

  function remove(id) {
    for (const board of NOTE.boards) notes[board] = notes[board].filter((note) => note.id !== id);
    redraw();
  }

  /** Takes a note off this browser's boards for good. Nobody else's change. */
  function hide(id) {
    hidden.add(id);
    store.set(HIDDEN_STORE, JSON.stringify([...hidden].slice(-HIDDEN_MOST)));
    redraw();
    hud.toast("이 쪽지를 내 화면에서 숨겼어요.");
  }

  function openBoard(id, { write = false } = {}) {
    const words = BOARDS[id];
    const view = boardSheet({
      ...words,
      onWrite: (text, tint) => client()?.note(id, text, tint),
      onHide: hide,
    });
    open = { id, board: true, view, key: null };
    drawSheet(true);
    hud.openSheet({
      title: words.title,
      body: view.node,
      kind: id,
      onClose: () => {
        if (open?.view === view) open = null;
      },
    });
    if (write && matchMedia("(pointer: fine)").matches) view.focus();
    refresh();
  }

  function todayCard() {
    const day = kstDay(serverNow());
    const fortune = fortuneFor(visitorKey(), day);
    return { ...fortune, date: kstDate(day), dishName: dishById[fortune.dish]?.name ?? fortune.dish };
  }
  const drawnToday = () => Number(store.get(DRAWN_STORE)) === kstDay(serverNow());

  async function copyCard(card) {
    const text = fortuneText(card, location.origin);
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
    hud.toast(copied ? "운세를 복사했어요. 채팅에 붙여 넣어 보세요." : text, copied ? undefined : { pick: true });
  }

  function openOmikuji() {
    let card = drawnToday() ? todayCard() : null;
    const view = omikujiSheet({
      onShake() {
        const again = drawnToday();
        card = todayCard();
        store.set(DRAWN_STORE, String(card.day));
        view.update({ card, again: true });
        track("omikuji_drawn", { grade: card.grade, again });
        hud.announce(`오늘의 운세는 ${card.grade}. ${card.line}`);
        // Everyone at the cart sees the guest bow to the shrine.
        if (me()?.stool === null) play("bow");
      },
      onCopy: () => card && copyCard(card),
    });
    view.update({ card, again: Boolean(card) });
    open = { id: "omikuji", board: false, view, key: null };
    hud.openSheet({
      title: "오미쿠지",
      body: view.node,
      kind: "omikuji",
      onClose: () => {
        if (open?.view === view) open = null;
      },
    });
  }

  return {
    /** Opens a place's sheet: "review", "ema" or "omikuji". `write` puts the cursor in the write box. */
    open(id, options) {
      track("place_opened", { place: id });
      if (id === "omikuji") openOmikuji();
      else if (BOARDS[id]) openBoard(id, options);
      else games[id]?.open();
      return true;
    },
    /** Follows a room connection: its notes, and this guest's own answer to a note. */
    connect(room) {
      for (const off of unhook) off();
      unhook = [
        room.on("note", add),
        room.on("unnote", remove),
        room.on("status", (status) => {
          if (status === "online") refresh();
          drawSheet();
        }),
        room.on("event", (event) => {
          if (event.kind !== "noted" || event.id !== room.id) return;
          if (event.board === "review") reviewed = me()?.bowls ?? null;
          if (open?.id === event.board) open.view.clear();
        }),
      ];
      for (const game of [...Object.values(games), ...Object.values(others)]) game.connect(room);
      refresh();
    },
    /** Brought up to date with the help box: the write box follows the bowls and the link. */
    update() {
      drawSheet();
    },
    /** The view over the shoulder while a 사격 round is on, brought up to date for this frame, or null (shooting.js `aim`). */
    aim: (dt) => games.shooting.aim(dt),
    /** The bowls the guest had when they last put a review up (tables.js actionBar `reviewed`). */
    get reviewed() {
      return reviewed;
    },
    /** What this page shows of the festival, for the browser test. */
    describe: () => ({
      boards: boards.describe(),
      notes: Object.fromEntries(NOTE.boards.map((board) => [board, shown(board).map((note) => ({ id: note.id, text: note.text, bowls: note.bowls ?? null, tag: note.tag }))])),
      open: open?.id ?? null,
      ...Object.fromEntries(Object.entries(games).map(([id, game]) => [id, game.describe()])),
    }),
    refresh,
    dispose() {
      for (const off of unhook) off();
      for (const game of Object.values(games)) game.dispose();
      boards.dispose();
    },
  };
}
