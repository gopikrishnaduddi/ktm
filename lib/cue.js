// When things make their entrance (prompt 4, pseudocode 3).
// Once, when the text first comes into view. Inside a parent that switches on and off
// (marked data-cue-host, with data-on="true|false") it plays each time the parent switches on.
// Nothing plays behind the preloader.
import { introStore, onIntroDone } from './store';

export function watchCue(el, play, reset) {
  if (!el) return () => {};
  const host = el.parentElement?.closest('[data-cue-host]') || null;
  let due = !host || host.dataset.on === 'true';
  let seen = false;
  let done = false;
  let io = null;
  let mo = null;

  const check = () => {
    if (done || !due || !seen || introStore.get().showing) return;
    due = false;
    if (!host) {
      done = true;
      io?.disconnect();
    }
    play();
  };

  io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          seen = true;
          check();
        }
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.01 },
  );
  io.observe(el);

  if (host) {
    let was = host.dataset.on === 'true';
    mo = new MutationObserver(() => {
      const on = host.dataset.on === 'true';
      if (on === was) return;
      was = on;
      if (on) {
        due = true;
        check();
      } else {
        due = false;
        reset?.();
      }
    });
    mo.observe(host, { attributes: true, attributeFilter: ['data-on'] });
  }
  const off = onIntroDone(check);
  return () => {
    io?.disconnect();
    mo?.disconnect();
    off();
  };
}
