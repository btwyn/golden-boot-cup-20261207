// Deterministic randomness plus the small numeric helpers every other
// module leans on. Screenshot scenes replay from a seed, so nothing here
// may reach for Math.random: a given seed must always tell the same story.

export const TAU = Math.PI * 2;

export const clamp = (value, low, high) =>
  value < low ? low : value > high ? high : value;

export const lerp = (from, to, t) => from + (to - from) * t;

export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

export const angleTo = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax);

/** Signed smallest turn from angle `a` to angle `b`, in (-PI, PI]. */
export function angleDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

/** Ease one heading toward another along the short way round. */
export function angleLerp(a, b, t) {
  return a + angleDiff(a, b) * clamp(t, 0, 1);
}

/** Cubic ease-out, for banner pops and other UI motion. */
export const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

/**
 * A mulberry32 stream. Tiny, fast, and good enough for a football match;
 * crucially it is fully determined by the seed it starts from.
 */
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (low, high) => low + next() * (high - low),
    int: (low, high) => low + Math.floor(next() * (high - low + 1)),
    pick: (items) => items[Math.floor(next() * items.length)],
    chance: (probability) => next() < probability,
  };
}

/** Match-clock seconds as broadcast text, e.g. 4044 -> "67:24". */
export function clockText(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}
