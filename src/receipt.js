import { dishById } from "../shared/dishes.js";
import { weatherLine } from "../shared/weather.js";
import { photoName } from "./play/photo.js";
import { CARD } from "./regular.js";

/**
 * 영수증 카드: what a guest who ate is handed as they stand up, as a thermal
 * receipt drawn on a 2D canvas. `receiptOf` gathers the sitting into a model,
 * `receiptRows` lays it out as a table of rows, and `drawReceipt` is the only
 * part that touches a canvas. The first two are pure.
 *
 * A row: { kind: "title" | "center" | "small" | "row" | "total" | "rule" | "bars", left?, right? }
 */
export const RECEIPT = { shop: "밤비 라멘", under: "골목 끝 라멘 포장마차", url: "bambiramen.com", thanks: "또 오세요!", most: 4 };

const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
const two = (n) => String(n).padStart(2, "0");
const won = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const priceOf = (dish) => Number(String(dishById[dish]?.price ?? "0").replace(/,/g, "")) || 0;

/** "2026.11.21 (토) 21:30" */
export const receiptTime = (at) =>
  `${at.getFullYear()}.${two(at.getMonth() + 1)}.${two(at.getDate())} (${DAYS[at.getDay()]}) ${two(at.getHours())}:${two(at.getMinutes())}`;

/** "bambi-ramen-20261121-213045-receipt.png", named as a photo is (play/photo.js). */
export const receiptName = (at) => photoName(at).replace(/\.jpg$/, "-receipt.png");

/**
 * The receipt of a sitting: `bowls` the dishes served in it, `bites` taken,
 * the names of the guests seated alongside, `stamps` on the card, the sky
 * (shared/weather.js) and the moment `at`.
 */
export function receiptOf({ at, sky, bowls = [], bites = 0, neighbours = [], stamps = 0 }) {
  const items = bowls.filter((dish) => dishById[dish]).map((dish) => ({ name: dishById[dish].name, price: priceOf(dish) }));
  const names = [...new Set(neighbours.filter(Boolean))];
  return {
    when: receiptTime(at),
    weather: sky ? weatherLine(sky) : null,
    items,
    total: items.reduce((sum, item) => sum + item.price, 0),
    bites,
    neighbours: names,
    stamps: Math.min(CARD, Math.max(0, stamps)),
    seed: at.getTime(),
  };
}

/** The receipt laid out, top to bottom. */
export function receiptRows(receipt) {
  const rows = [
    { kind: "title", left: RECEIPT.shop },
    { kind: "small", left: RECEIPT.under },
    { kind: "rule" },
    { kind: "row", left: "일시", right: receipt.when },
  ];
  if (receipt.weather) rows.push({ kind: "row", left: "날씨", right: receipt.weather });
  rows.push({ kind: "rule" });
  for (const item of receipt.items) rows.push({ kind: "row", left: item.name, right: won(item.price) });
  rows.push({ kind: "rule" }, { kind: "total", left: "합계", right: `${won(receipt.total)}원` });
  rows.push({ kind: "row", left: "한입", right: `${receipt.bites}번` });
  if (receipt.neighbours.length) {
    const shown = receipt.neighbours.slice(0, RECEIPT.most);
    const more = receipt.neighbours.length - shown.length;
    rows.push({ kind: "row", left: "옆자리", right: shown.join(", ") + (more > 0 ? ` 외 ${more}명` : "") });
  }
  rows.push({
    kind: "row",
    left: "단골 도장",
    right: `${"★".repeat(receipt.stamps)}${"☆".repeat(CARD - receipt.stamps)} ${receipt.stamps}/${CARD}`,
  });
  rows.push({ kind: "rule" }, { kind: "center", left: RECEIPT.thanks }, { kind: "bars" }, { kind: "small", left: RECEIPT.url });
  return rows;
}

const FONT = `"Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif`;
/** Pixels: the canvas, the paper on it, the paper's inner margin, and each kind of row's height and type. */
const PAGE = { width: 720, margin: 44, pad: 40, tooth: 12 };
const KIND = {
  title: { height: 76, font: `800 46px ${FONT}` },
  small: { height: 40, font: `500 22px ${FONT}` },
  center: { height: 54, font: `700 28px ${FONT}` },
  row: { height: 44, font: `500 25px ${FONT}` },
  total: { height: 56, font: `800 30px ${FONT}` },
  rule: { height: 26 },
  bars: { height: 78 },
};

/** Draws `rows` (receiptRows) as a thermal receipt on a new canvas made with `make`, and answers it. */
export function drawReceipt(rows, make = () => document.createElement("canvas"), seed = 1) {
  const { width, margin, pad, tooth } = PAGE;
  const paperHeight = pad * 2 + rows.reduce((sum, row) => sum + KIND[row.kind].height, 0);
  const canvas = make();
  canvas.width = width;
  canvas.height = paperHeight + margin * 2;
  const pen = canvas.getContext("2d");
  pen.fillStyle = "#1c1714";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  // the paper, torn in teeth along the top and the bottom
  const left = margin;
  const right = width - margin;
  const top = margin;
  const bottom = margin + paperHeight;
  pen.beginPath();
  pen.moveTo(left, top + tooth);
  for (let x = left; x < right; x += tooth * 2) {
    pen.lineTo(x + tooth, top);
    pen.lineTo(Math.min(right, x + tooth * 2), top + tooth);
  }
  pen.lineTo(right, bottom - tooth);
  for (let x = right; x > left; x -= tooth * 2) {
    pen.lineTo(x - tooth, bottom);
    pen.lineTo(Math.max(left, x - tooth * 2), bottom - tooth);
  }
  pen.closePath();
  pen.fillStyle = "#f8f4ea";
  pen.fill();

  const ink = "#2b2520";
  const inner = { left: left + pad, right: right - pad };
  const fit = (text, most) => {
    if (pen.measureText(text).width <= most) return text;
    let cut = text;
    while (cut.length > 1 && pen.measureText(cut + "…").width > most) cut = cut.slice(0, -1);
    return cut + "…";
  };
  let y = top + pad;
  for (const row of rows) {
    const { height, font } = KIND[row.kind];
    const mid = y + height / 2;
    pen.fillStyle = ink;
    pen.strokeStyle = ink;
    pen.textBaseline = "middle";
    if (font) pen.font = font;
    if (row.kind === "rule") {
      pen.setLineDash([8, 7]);
      pen.lineWidth = 2;
      pen.beginPath();
      pen.moveTo(inner.left, mid);
      pen.lineTo(inner.right, mid);
      pen.stroke();
      pen.setLineDash([]);
    } else if (row.kind === "bars") {
      let s = seed >>> 0 || 1;
      for (let x = inner.left + 40; x < inner.right - 40; ) {
        s = (s * 1664525 + 1013904223) >>> 0;
        const bar = 2 + (s % 4) * 2;
        pen.fillRect(x, y + 12, bar, height - 24);
        x += bar + 3 + ((s >>> 8) % 3) * 2;
      }
    } else if (row.kind === "row" || row.kind === "total") {
      pen.textAlign = "left";
      pen.fillText(row.left, inner.left, mid);
      const label = pen.measureText(row.left).width;
      pen.textAlign = "right";
      pen.fillText(fit(row.right, inner.right - inner.left - label - 24), inner.right, mid);
    } else {
      pen.textAlign = "center";
      const x = (inner.left + inner.right) / 2;
      pen.fillText(row.left, x, mid);
      // the lantern of the cart before its name, as on a photo (play/photo.js)
      if (row.kind === "title") {
        const half = pen.measureText(row.left).width / 2;
        pen.fillStyle = "#e0662f";
        pen.beginPath();
        pen.arc(x - half - 24, mid, 10, 0, Math.PI * 2);
        pen.fill();
      }
    }
    y += height;
  }
  return canvas;
}
