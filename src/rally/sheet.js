// 고슈인초, drawn: a page per stand as a 御朱印 is laid out, in plain SVG. The
// red seal (朱印) in the middle with the stand's character cut in it, the
// place's name brushed down over it in black, 奉拝 at the top right and the
// day it was pressed down the left. A page not yet pressed shows only where
// the seal will go. Everything here answers markup as text; index.js puts it
// on the page.
import { bookCaption, sealSeed } from "./book.js";

const W = 220;
const H = 320;
/** The red seal: its middle and half its side. */
const SEAL = { x: 110, y: 168, half: 60 };

const escape = (text) => String(text).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);

/**
 * The ink of the two brushes, as SVG filters every page shares: the edge of a
 * stroke wanders, and the ink misses the paper in specks (the seal) or in
 * streaks along the stroke (the brush running dry).
 */
export const defsHtml = () => `<svg class="gs-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>
<filter id="gs-red" x="-8%" y="-8%" width="116%" height="116%">
<feTurbulence type="fractalNoise" baseFrequency="0.04 0.055" numOctaves="2" seed="3" result="warp"/>
<feDisplacementMap in="SourceGraphic" in2="warp" scale="3.2" xChannelSelector="R" yChannelSelector="G" result="rough"/>
<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="11" result="grain"/>
<feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 5.5" result="holes"/>
<feComposite in="rough" in2="holes" operator="in"/>
</filter>
<filter id="gs-black" x="-8%" y="-8%" width="116%" height="116%">
<feTurbulence type="fractalNoise" baseFrequency="0.06 0.04" numOctaves="2" seed="7" result="warp"/>
<feDisplacementMap in="SourceGraphic" in2="warp" scale="2.2" xChannelSelector="G" yChannelSelector="R" result="rough"/>
<feTurbulence type="fractalNoise" baseFrequency="0.5 0.035" numOctaves="1" seed="5" result="streak"/>
<feColorMatrix in="streak" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -12 8.3" result="dry"/>
<feComposite in="rough" in2="dry" operator="in"/>
</filter>
</defs></svg>`;

/** Text set downward, a character a line, about a middle line: the SVG a brush column is. */
function column(text, { x, top, size, gap = 1.04, cls }) {
  const chars = [...text];
  return `<g class="${cls}" font-size="${size}" text-anchor="middle">${chars
    .map((char, n) => `<text x="${x}" y="${(top + size * 0.86 + n * size * gap).toFixed(1)}">${escape(char)}</text>`)
    .join("")}</g>`;
}

/** The seal's outline and its character or two, in a square whose corners the ink has rounded. */
function sealMark(kanji, cls) {
  const { x, y, half } = SEAL;
  const chars = [...kanji];
  const size = chars.length === 1 ? 84 : 50;
  const glyphs =
    chars.length === 1
      ? `<text x="${x}" y="${y + size * 0.355}" font-size="${size}">${escape(chars[0])}</text>`
      : chars.map((char, n) => `<text x="${x}" y="${y - 8 + n * 52}" font-size="${size}">${escape(char)}</text>`).join("");
  return `<g class="${cls}" text-anchor="middle">
<rect x="${x - half}" y="${y - half}" width="${half * 2}" height="${half * 2}" rx="7" fill="none" stroke-width="6"/>
<rect x="${x - half + 9}" y="${y - half + 9}" width="${half * 2 - 18}" height="${half * 2 - 18}" rx="3" fill="none" stroke-width="1.6"/>
${glyphs}</g>`;
}

/**
 * One page of the book, { id, n, kanji, ja, name, sealed, date, fresh } as
 * book.js `bookModel` lists them: a figure with the page's art and, under it
 * in plain letters, where it is and the day.
 */
export function pageHtml(page) {
  const turn = ((sealSeed(page.id) % 9) - 4) * 0.7;
  const jaSize = Math.min(40, Math.floor(214 / [...page.ja].length));
  const jaTop = SEAL.y - ([...page.ja].length * jaSize * 1.04) / 2;
  const art = page.sealed
    ? `<g class="gs-seal"><g transform="rotate(${turn.toFixed(1)} ${SEAL.x} ${SEAL.y})" filter="url(#gs-red)">${sealMark(page.kanji, "gs-red")}
<g class="gs-red" text-anchor="middle"><circle cx="186" cy="282" r="15" fill="none" stroke-width="2.6"/><text x="186" y="289" font-size="19">巡</text></g></g></g>
<g class="gs-brush" filter="url(#gs-black)">${column(page.ja, { x: SEAL.x, top: jaTop, size: jaSize, cls: "gs-ink gs-name" })}
${column("奉拝", { x: 187, top: 26, size: 23, cls: "gs-ink" })}
${column(page.date.era + page.date.day, { x: 31, top: 62, size: 15.5, gap: 1.07, cls: "gs-ink gs-date" })}</g>`
    : `<g class="gs-ghost" text-anchor="middle">${sealMark(page.kanji, "gs-faint")}</g>`;
  const label = page.sealed ? `${page.name}, ${page.date.plain} 찍음` : `${page.name}, 아직 찍지 않았어요`;
  return `<li class="gs-page${page.sealed ? " sealed" : " blank"}${page.fresh ? " gs-fresh" : ""}" data-stand="${escape(page.id)}" aria-label="${escape(label)}">
<figure><div class="gs-paper"><svg viewBox="0 0 ${W} ${H}" role="img" aria-hidden="true" focusable="false">${art}</svg></div>
<figcaption><b>${escape(page.name)}</b><small>${page.sealed ? escape(page.date.plain) : "아직"}</small></figcaption></figure></li>`;
}

/** The book's cloth cover, with its title slip, how far the rally has come and, on a full book, 満願. */
export function coverHtml(model) {
  return `<li class="gs-cover${model.worn ? " worn" : ""}" aria-label="고슈인초 표지, ${model.count} / ${model.total}">
<figure><div class="gs-cloth"><div class="gs-slip"><span lang="ja">御朱印帳</span></div>
<p class="gs-count"><b>${model.count}</b><i>/</i>${model.total}</p>
${model.worn ? `<svg class="gs-done" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><g filter="url(#gs-red)" class="gs-red" text-anchor="middle"><circle cx="50" cy="50" r="43" fill="none" stroke-width="5"/><circle cx="50" cy="50" r="35" fill="none" stroke-width="1.4"/><text x="50" y="46" font-size="30">満</text><text x="50" y="78" font-size="30">願</text></g></svg>` : ""}</div>
<figcaption><b>밤비 골목 순례</b><small>${model.worn && model.doneDate ? `${escape(model.doneDate.plain)} 만원` : "스탬프 랠리"}</small></figcaption></figure></li>`;
}

/** The whole book: the ink's filters, what it says under its title, the cover and the pages. */
export function bookHtml(model) {
  return `${defsHtml()}<p class="gs-lede">${escape(bookCaption(model))}</p>
<ol class="gs-pages">${coverHtml(model)}${model.pages.map(pageHtml).join("")}</ol>
<p class="gs-foot">단골 도장과는 다른 책이에요. 단골 도장은 라멘을 먹을 때, 고슈인은 스탬프대에서 찍어요.</p>`;
}

/** The seal landing on its page, shown for a moment to the guest who pressed: one page, with the ink's filters. */
export function momentHtml(page, model) {
  return `${defsHtml()}<ol class="gs-pages">${pageHtml({ ...page, fresh: true })}</ol>
<p class="gs-tally"><b>${escape(page.kanji)}</b> ${escape(page.name)} 도장 <i>${model.count} / ${model.total}</i></p>`;
}
