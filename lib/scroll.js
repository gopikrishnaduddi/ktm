// One clock for everything: Lenis is driven from the GSAP ticker (prompt 3, pseudocode 1).
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { isTouch, reducedMotion } from './env';

let lenis = null;
let started = false;
let lockCount = 0;
export const scrollState = { menuJumpAt: -1e9, lastScrollAt: 0, velocity: 0 };

export function initScroll() {
  if (started) return lenis;
  started = true;
  gsap.registerPlugin(ScrollTrigger);
  gsap.ticker.lagSmoothing(0);
  ScrollTrigger.config({ ignoreMobileResize: true });
  const touch = isTouch();
  if (!reducedMotion() && !touch) {
    lenis = new Lenis({ lerp: 0.11, smoothWheel: true, syncTouch: false, autoRaf: false });
    lenis.on('scroll', (e) => {
      scrollState.velocity = e.velocity;
      scrollState.lastScrollAt = performance.now();
      ScrollTrigger.update();
    });
    gsap.ticker.add((time) => lenis.raf(time * 1000));
  } else {
    let lastY = window.scrollY;
    let lastT = performance.now();
    window.addEventListener(
      'scroll',
      () => {
        const now = performance.now();
        const dy = window.scrollY - lastY;
        scrollState.velocity = (dy / Math.max(1, now - lastT)) * 16;
        lastY = window.scrollY;
        lastT = now;
        scrollState.lastScrollAt = now;
      },
      { passive: true },
    );
    gsap.ticker.add(() => {
      if (performance.now() - scrollState.lastScrollAt > 120) scrollState.velocity *= 0.85;
    });
  }
  return lenis;
}

export const getLenis = () => lenis;

function resolve(target) {
  if (typeof target === 'number') return target;
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  if (!el) return null;
  return el.getBoundingClientRect().top + window.scrollY;
}

/** The one helper every link and button uses to move the page. */
export function scrollTo(target, { duration = 1.4, offset = 0, immediate = false, menu = false, onComplete } = {}) {
  const y = resolve(target);
  if (y == null) return;
  const top = Math.max(0, y + offset);
  let done = onComplete;
  if (menu) {
    // The header stays out for the whole jump, however long a slow phone takes, and the
    // header's short grace period starts only when the page has come to rest.
    scrollState.menuJumpAt = Infinity;
    const rest = () => { if (scrollState.menuJumpAt === Infinity) scrollState.menuJumpAt = performance.now(); };
    done = () => { rest(); onComplete?.(); };
    setTimeout(rest, (duration + 3) * 1000); // never stuck
  }
  if (lenis && !immediate) {
    lenis.scrollTo(top, { duration, easing: (t) => 1 - Math.pow(1 - t, 4), force: true, onComplete: done });
  } else if (lenis && immediate) {
    lenis.scrollTo(top, { immediate: true, force: true });
    done?.();
  } else {
    window.scrollTo({ top, behavior: immediate || reducedMotion() ? 'auto' : 'smooth' });
    if (done) {
      // native smooth scrolling sets its own pace: wait for the page to stop where supported
      let called = false;
      const once = () => { if (!called) { called = true; done(); } };
      const ends = !immediate && 'onscrollend' in window;
      if (ends) window.addEventListener('scrollend', once, { once: true });
      setTimeout(once, immediate ? 0 : (duration + (ends ? 1.5 : 0)) * 1000);
    }
  }
}

/** Stop the page under an overlay. Counted, so nested overlays behave. */
export function lockScroll() {
  initScroll();
  lockCount += 1;
  if (lockCount === 1) {
    lenis?.stop();
    document.documentElement.classList.add('is-locked');
  }
}
export function unlockScroll() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) {
    lenis?.start();
    document.documentElement.classList.remove('is-locked');
  }
}

export function refreshScroll() {
  ScrollTrigger.refresh();
}
