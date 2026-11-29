import { MAX_TICKS, type Note } from './music';

export function groupDelta(notes: Note[], start: number, pitch: number) {
  return {
    start: Math.max(
      -Math.min(...notes.map((n) => n.start)),
      Math.min(start, ...notes.map((n) => MAX_TICKS - n.start - n.duration)),
    ),
    pitch: Math.max(
      -Math.min(...notes.map((n) => n.pitch)),
      Math.min(pitch, 127 - Math.max(...notes.map((n) => n.pitch))),
    ),
  };
}

/** Slab intersection catches notes crossed between sparse pointer events. */
export function segmentIntersectsRect(
  from: { x: number; y: number },
  to: { x: number; y: number },
  rect: { x: number; y: number; width: number; height: number },
) {
  let enter = 0,
    exit = 1;
  for (const axis of ['x', 'y'] as const) {
    const delta = to[axis] - from[axis];
    const low = rect[axis],
      high = low + (axis === 'x' ? rect.width : rect.height);
    if (delta === 0) {
      if (from[axis] < low || from[axis] > high) return false;
    } else {
      const a = (low - from[axis]) / delta,
        b = (high - from[axis]) / delta;
      enter = Math.max(enter, Math.min(a, b));
      exit = Math.min(exit, Math.max(a, b));
      if (enter > exit) return false;
    }
  }
  return true;
}
