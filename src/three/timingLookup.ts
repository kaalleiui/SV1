/**
 * O(log N) binary-search timing lookups for ordered SceneBeats, WordTimings, and subtitle chunks.
 */

export function findBeatBinary<T extends { start: number }>(beats: readonly T[], t: number): T {
  const n = beats.length;
  if (n === 0) {
    throw new Error('findBeatBinary called with empty beats array.');
  }
  if (t <= beats[0].start) return beats[0];
  if (t >= beats[n - 1].start) return beats[n - 1];

  let lo = 0;
  let hi = n - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (beats[mid].start <= t) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return beats[ans];
}

export function findSpanBinary<T extends { start: number; end: number }>(
  items: readonly T[],
  t: number,
): T | null {
  const n = items.length;
  if (n === 0) return null;

  let lo = 0;
  let hi = n - 1;
  let candidate = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (items[mid].start <= t) {
      candidate = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (candidate < 0) return null;

  const item = items[candidate];
  if (t >= item.start && t < item.end) return item;

  // Guard against minor overlap from manual boundary adjustments
  for (let i = candidate - 1; i >= 0 && i >= candidate - 2; i--) {
    if (t >= items[i].start && t < items[i].end) return items[i];
  }
  return null;
}
