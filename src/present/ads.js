/**
 * Which ad plays at a wall-clock time. It takes the time and keeps no state,
 * so every guest in a room sees the same ad at the same moment. The slide
 * durations and fade are in milliseconds, as is the elapsed time returned.
 */
export function adSlot(nowMs, durationsMs, fadeMs) {
  const count = durationsMs.length;
  if (count === 0) return null;

  const cycleMs = durationsMs.reduce((total, durationMs) => total + durationMs, 0);
  let elapsedMs = nowMs % cycleMs;
  if (elapsedMs < 0) elapsedMs += cycleMs;
  let index = 0;
  while (elapsedMs >= durationsMs[index]) {
    elapsedMs -= durationsMs[index];
    index += 1;
  }

  const previous = (index + count - 1) % count;
  const blend = count === 1 || fadeMs <= 0 ? 1 : Math.min(1, elapsedMs / fadeMs);
  return { index, previous, elapsedMs, blend };
}
