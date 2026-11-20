/**
 * Which ad plays at a wall-clock time. It takes the time and keeps no state,
 * so every guest in a room sees the same ad at the same moment. `blend` runs
 * 0 to 1 over the first `fadeSeconds` of a slot, with `previous` fading out.
 */
export function adSlot(nowMs, count, seconds, fadeSeconds) {
  if (count === 0) return null;
  const slotMs = seconds * 1000;
  const slot = Math.floor(nowMs / slotMs);
  const index = slot % count;
  const previous = (index + count - 1) % count;
  const into = nowMs - slot * slotMs;
  const blend = count === 1 || fadeSeconds <= 0 ? 1 : Math.min(1, into / (fadeSeconds * 1000));
  return { index, previous, blend };
}
