// Small facts about the visitor's device, read once and on change.
export const isBrowser = typeof window !== 'undefined';

const mq = (q) => (isBrowser ? window.matchMedia(q) : null);

export const isTouch = () => !!mq('(hover: none), (pointer: coarse)')?.matches;
export const reducedMotion = () => !!mq('(prefers-reduced-motion: reduce)')?.matches;

/** Layouts are chosen by the shape of the screen, not only its width. */
export function screenShape(w = isBrowser ? window.innerWidth : 1440, h = isBrowser ? window.innerHeight : 900) {
  const r = w / h;
  if (r < 0.82) return 'upright';
  if (h < 520 && r > 1.3) return 'low'; // a phone on its side
  return 'wide';
}

export function isPhone() {
  if (!isBrowser) return false;
  return Math.min(window.innerWidth, window.innerHeight) < 600 && isTouch();
}

export function isTablet() {
  if (!isBrowser) return false;
  const m = Math.min(window.innerWidth, window.innerHeight);
  return isTouch() && m >= 600;
}

export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Moving a value by this share of the gap each frame looks the same at 60 and at 120 fps. */
export const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
export const bell = (d, reach) => Math.exp(-(d * d) / (reach * reach));
