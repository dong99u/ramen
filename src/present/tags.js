// Name tags of guests who stand close together on screen.

const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const raised = (rect, by) => ({ left: rect.left, right: rect.right, top: rect.top - by, bottom: rect.bottom - by });

/** The word a name tag carries after the name of a guest the server seats itself (regulars.js), or null. */
export const regularMark = (guest) => (guest?.regular ? "단골" : null);

/** How many people a list of guests holds: the regulars are not counted where a cart says how many guests it has. */
export const peopleIn = (guests = []) => guests.filter((guest) => !guest.regular).length;

/** Pixels between a name and the one it stepped over. */
export const TAG_GAP = 4;

/**
 * Which names are drawn, and where, when twelve guests would otherwise pile
 * theirs into a wall over the counter.
 *
 * A name gives way to every nearer name. It stays where it is when it covers
 * none of them. When it does, it moves up just far enough to stand on the
 * highest name it covers, and is left out if that puts it over yet another
 * name. A name that would cover a speech bubble is left out as well. So
 * guests seen side by side or along a line each keep their name, guests seen
 * one behind another show two names and no more, no name ever stands two
 * rows above its guest, the names kept are those of the guests nearest the
 * viewer, and a name left out comes back as soon as the guests move apart.
 *
 * `tags` are screen rectangles { left, right, top, bottom } in pixels, the
 * nearest guest first; `bubbles` the bubbles on screen. Returns one
 * { show, rise } per tag, `rise` in pixels.
 */
export function layTags(tags, bubbles = [], gap = TAG_GAP) {
  const placed = [];
  const hidden = { show: false, rise: 0 };
  return tags.map((tag) => {
    if (bubbles.some((bubble) => overlaps(tag, bubble))) return hidden;
    const covered = placed.filter((other) => overlaps(tag, other));
    const rise = covered.length ? tag.bottom - Math.min(...covered.map((other) => other.top)) + gap : 0;
    const spot = rise ? raised(tag, rise) : tag;
    if (rise && [...bubbles, ...placed].some((other) => overlaps(spot, other))) return hidden;
    placed.push(spot);
    return { show: true, rise };
  });
}
