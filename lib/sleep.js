// Sleeping sections (prompt 3, pseudocode 2): one observer marks sections that are
// more than a little out of view. CSS pauses their decorative loops; scripts can listen.
const listeners = new Map();
let io = null;

function ensure() {
  if (io || typeof window === 'undefined') return io;
  io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const awake = e.isIntersecting;
        if (awake) e.target.removeAttribute('data-asleep');
        else e.target.setAttribute('data-asleep', '');
        listeners.get(e.target)?.forEach((fn) => fn(awake));
      }
    },
    { rootMargin: '10% 0px 10% 0px' },
  );
  return io;
}

export function watchSleep(el, fn) {
  if (!el) return () => {};
  ensure();
  if (!listeners.has(el)) {
    listeners.set(el, new Set());
    io.observe(el);
  }
  if (fn) listeners.get(el).add(fn);
  return () => {
    if (fn) listeners.get(el)?.delete(fn);
  };
}

/** Run fn(visible) when the element is within `margin` of the screen. */
export function watchNear(el, margin, fn) {
  if (!el || typeof window === 'undefined') return () => {};
  const o = new IntersectionObserver((entries) => entries.forEach((e) => fn(e.isIntersecting)), { rootMargin: margin });
  o.observe(el);
  return () => o.disconnect();
}
