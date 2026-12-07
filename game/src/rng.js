// Seeded arithmetic kit shared by simulation, staging and menus.
//
// Screenshot scenes are replayed from a seed, so every random choice in
// the match flows through makeRng(); Math.random is reserved for purely
// cosmetic browser-side jitter outside the deterministic core.

export const TAU = Math.PI * 2;

/** Pin `value` inside the closed interval [low, high]. */
export function clamp(value, low, high) {
  if (value < low) return low;
  if (value > high) return high;
  return value;
}

/** Linear blend: t=0 yields `from`, t=1 yields `to`. */
export function lerp(from, to, t) {
  return from + (to - from) * t;
}

/** Euclidean gap between two pitch points. */
export function dist(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Heading from one point toward another, radians, +x is zero. */
export function angleTo(ax, ay, bx, by) {
  return Math.atan2(by - ay, bx - ax);
}

/**
 * Signed shortest turn from heading `a` onto heading `b`.
 * Result always lands in (-PI, PI], whichever way the inputs wrap.
 */
export function angleDiff(a, b) {
  const wrapped = ((b - a) % TAU + TAU) % TAU;
  return wrapped > Math.PI ? wrapped - TAU : wrapped;
}

/** Swing heading `a` a fraction `t` of the short way toward `b`. */
export function angleLerp(a, b, t) {
  return a + angleDiff(a, b) * clamp(t, 0, 1);
}

/** Cubic ease-out used by banner pops and other UI motion. */
export function easeOut(t) {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

/** Smoothstep, handy for fades that should start and end gently. */
export function smoothstep(t) {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

/**
 * mulberry32 stream factory. The generator is tiny and fast; what
 * matters here is that one seed always replays one identical match.
 * Helpers ride along so call sites read as intent, not arithmetic.
 */
export function makeRng(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  }

  const api = {
    next,
    /** Float in [low, high). */
    range(low, high) {
      return low + next() * (high - low);
    },
    /** Integer in [low, high], both ends included. */
    int(low, high) {
      return low + Math.floor(next() * (high - low + 1));
    },
    /** One element of a non-empty list. */
    pick(items) {
      return items[Math.floor(next() * items.length)];
    },
    /** True with the given probability. */
    chance(probability) {
      return next() < probability;
    },
    /** Fisher-Yates shuffle of a copy; the input list is left alone. */
    shuffled(items) {
      const deck = [...items];
      for (let i = deck.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      return deck;
    },
    /** Draw `count` distinct entries without replacement. */
    sample(items, count) {
      return api.shuffled(items).slice(0, Math.min(count, items.length));
    },
  };
  return api;
}

/** Broadcast clock text: 4044 seconds becomes "67:24". */
export function clockText(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const minutePart = Math.floor(whole / 60);
  const secondPart = whole - minutePart * 60;
  return `${minutePart}:${secondPart < 10 ? '0' : ''}${secondPart}`;
}
