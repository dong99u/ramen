// 고슈인: the page's side of the stamp rally that is not a thing of the scene.
// It keeps the guest's book (src/rally/book.js, in the record that remembers a
// regular), shows the seal landing on its page when the room takes a press,
// and opens the 고슈인초 from its button or its key. The stands themselves, the
// key over them and what the others see are the play kind's (play/goshuin.js).
import { bookModel, pressed, sealedIds, wearsSeal } from "./book.js";
import { bookHtml, momentHtml } from "./sheet.js";
import "./rally.css";

/** The book's button beside the scene: a tool of the page's own, which sends nothing. */
export const BOOK_TOOL = "goshuin_book";
export const BOOK_KEY = "J";
/** Milliseconds the page with its fresh seal stays over the scene, as rally.css animates it. */
const MOMENT_MS = 3400;

/**
 * { load(), save(book) }  reads and keeps the book (the regular's record)
 * hud                     `openSheet`, `closeSheet`, `sheetOpen`, `announce`
 * track(name, props)      analytics
 * host                    the element the moment is shown in (#game)
 */
export function createRally({ load, save, hud, track = () => {}, host = document.getElementById("game") }) {
  let book = load();
  let open = false;
  let body = null;
  let moment = null;
  let momentTimer = null;
  /** The stand whose seal is the freshest of this visit: its page lands again when the book is next opened. */
  let fresh = null;

  function draw() {
    if (!body) return;
    const model = bookModel(book, fresh);
    body.innerHTML = bookHtml(model);
    body.dataset.count = String(model.count);
    body.querySelector(".gs-fresh")?.scrollIntoView({ block: "nearest" });
  }

  function openBook(via = "button") {
    if (open) return;
    body = document.createElement("div");
    body.className = "gs-book";
    open = true;
    hud.openSheet({
      title: "고슈인초",
      body,
      kind: "goshuin",
      onClose() {
        open = false;
        body = null;
        fresh = null;
      },
    });
    draw();
    const model = bookModel(book);
    track("goshuin_opened", { seals: model.count, of: model.total, via });
  }

  function closeBook() {
    if (open) hud.closeSheet();
  }

  /**
   * Moves the moment down past a box of the HUD it would lie over. The help box grows with what it has to say (a
   * fireworks show adds a row of keys), so where the page lands is measured, not assumed.
   */
  function clearOf(other) {
    if (!moment || !other || other.hidden) return;
    const frame = host.getBoundingClientRect();
    const box = other.getBoundingClientRect();
    const [left, top] = [moment.offsetLeft, moment.offsetTop];
    const [right, bottom] = [left + moment.offsetWidth, top + moment.offsetHeight];
    const gap = 8;
    const over = left < box.right - frame.left + gap && box.left - frame.left - gap < right && top < box.bottom - frame.top + gap && box.top - frame.top - gap < bottom;
    if (over) moment.style.top = `${Math.round(box.bottom - frame.top + gap)}px`;
  }

  function showMoment(page, model) {
    clearTimeout(momentTimer);
    moment?.remove();
    moment = document.createElement("div");
    moment.id = "goshuin-moment";
    moment.setAttribute("aria-hidden", "true");
    moment.dataset.stand = page.id;
    moment.innerHTML = momentHtml(page, model);
    host.append(moment);
    clearOf(document.getElementById("help"));
    momentTimer = setTimeout(() => {
      moment?.remove();
      moment = null;
    }, MOMENT_MS);
  }

  function onKey(event) {
    if (event.code !== `Key${BOOK_KEY}` || event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
    if (document.activeElement?.matches?.("input, select, textarea")) return;
    // The key that opens the book also shuts it. Opening is the tool's (hud.js reads the tools' keys, and
    // marks the press it took as handled): that press is not also this one's to shut the book with.
    if (!open || event.defaultPrevented) return;
    event.preventDefault();
    closeBook();
  }
  window.addEventListener("keydown", onKey);

  return {
    /** The button beside the scene, as hud.js `setTools` draws one. */
    tool: () => ({ kind: BOOK_TOOL, label: "고슈인초", icon: "book", key: BOOK_KEY, off: null }),
    open: openBook,
    close: closeBook,
    toggle(via) {
      if (open) closeBook();
      else openBook(via);
    },
    /** The stands the book has, by id, and whether its guest wears the mark: what the next hello says. */
    get sealed() {
      return sealedIds(book);
    },
    get worn() {
      return wearsSeal(book);
    },
    /**
     * The room took this guest's press at `stand`, and with `full` said the
     * book is full. The book is kept at once; the page with its seal is shown
     * over the scene for a moment, and a full book opens when that is over.
     * Answers the book's model, or null for a stand this build does not know.
     */
    pressed({ stand, full = false }, now = Date.now()) {
      const result = pressed(book, stand, now, full);
      if (result.book === book) return null;
      book = result.book;
      save(book);
      fresh = stand;
      const model = bookModel(book, stand);
      const page = model.pages.find((item) => item.id === stand);
      if (open) draw();
      else if (page) showMoment(page, model);
      if (full) {
        clearTimeout(momentTimer);
        momentTimer = setTimeout(() => {
          moment?.remove();
          moment = null;
          openBook("full");
        }, open ? 0 : MOMENT_MS - 500);
      }
      return model;
    },
    /** What the book shows right now, for the browser test. */
    describe() {
      const model = bookModel(book);
      return { open, count: model.count, total: model.total, seals: sealedIds(book), worn: model.worn, moment: moment?.dataset.stand ?? null };
    },
    dispose() {
      window.removeEventListener("keydown", onKey);
      clearTimeout(momentTimer);
      moment?.remove();
      closeBook();
    },
  };
}
