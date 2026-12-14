// Headline letters (pseudocode 4). The word keeps its size: what one letter gains,
// its neighbours give up. One ticker for every headline; read all boxes first, then write.
import gsap from 'gsap';
import { bell, ease, isTouch, reducedMotion } from '@/lib/env';
import { scrollState } from '@/lib/scroll';

const items = new Set();
let pointer = { x: -1e5, y: -1e5 };
let started = false;
let fontsReady = false;
let io = null;

export const restStretch = (i, n) => (n <= 1 ? 100 : 50 + 75 * Math.pow(i / (n - 1), 1.5));

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    pointer = { x: e.clientX, y: e.clientY };
  }, { passive: true });
  document.addEventListener('pointerleave', () => { pointer = { x: -1e5, y: -1e5 }; });
  document.fonts?.ready.then(() => {
    fontsReady = true;
    items.forEach(measure);
  });
  let rt = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => items.forEach(measure), 180);
  });
  io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      for (const it of items) {
        if (it.el !== e.target) continue;
        it.visible = e.isIntersecting;
        if (it.visible && !it.measured) measure(it);
      }
    }
  }, { rootMargin: '10% 0px' });
  gsap.ticker.add(tick);
}

function measure(it) {
  if (!fontsReady || !it.el.isConnected || !it.enabled) return;
  // never measure while hidden: zero widths would lock the words shut
  if (!it.el.offsetWidth || !it.el.offsetHeight) {
    it.measured = false;
    return;
  }
  const { letters, words } = it;
  words.forEach((w) => { w.el.style.width = ''; });
  letters.forEach((l) => { l.g.style.fontStretch = '50%'; });
  letters.forEach((l) => { l.narrow = l.box.offsetWidth; });
  letters.forEach((l) => { l.g.style.fontStretch = '125%'; });
  letters.forEach((l) => { l.wide = l.box.offsetWidth; });
  letters.forEach((l) => { l.g.style.fontStretch = `${l.rest}%`; l.stretch = l.rest; });
  letters.forEach((l) => {
    l.even = l.box.offsetWidth;
    l.cx = l.box.offsetLeft + l.even / 2;
    l.cy = l.box.offsetTop + l.box.offsetHeight / 2;
  });
  words.forEach((w) => {
    w.el.style.width = `${w.el.getBoundingClientRect().width}px`;
  });
  it.size = parseFloat(getComputedStyle(it.el).fontSize) || 80;
  it.measured = true;
}

function tick(time, deltaMs) {
  if (!items.size) return;
  const dt = Math.min(0.05, (deltaMs || 16) / 1000);
  const now = performance.now();
  const active = [];
  let moving = false;
  for (const it of items) {
    if (!it.visible || !it.measured || !it.enabled) continue;
    active.push(it);
    if (it.moving || now - it.sweepAt < 1300) moving = true;
  }
  if (!active.length) return;
  if (now - scrollState.lastScrollAt < 120 && !moving) return;
  // READ
  const rects = active.map((it) => it.el.getBoundingClientRect());
  // COMPUTE + WRITE
  active.forEach((it, k) => {
    const r = rects[k];
    const reach = it.size * 1.15;
    const sweepT = (now - it.sweepAt) / 1150;
    const sweeping = sweepT >= 0 && sweepT <= 1;
    const sx = r.left - reach + (r.width + reach * 2) * sweepT;
    let anyOpen = false;
    for (const l of it.letters) {
      const x = r.left + l.cx;
      const y = r.top + l.cy;
      const a = bell(Math.hypot(pointer.x - x, pointer.y - y), reach);
      const b = sweeping ? bell(x - sx, reach) : 0;
      const goal = Math.max(a, b);
      l.open += (goal - l.open) * ease(goal > l.open ? 15 : 4.5, dt);
      if (l.open < 0.002) l.open = 0;
      if (l.open > 0) anyOpen = true;
    }
    for (const w of it.words) {
      let grow = 0;
      let room = 0;
      for (const l of w.letters) {
        grow += l.open * (l.wide - l.even);
        room += (1 - l.open) * (l.even - l.narrow);
      }
      const give = grow > 0 ? Math.min(1, room / grow) : 0;
      const take = room > 0 ? Math.min(1, grow / room) : 0;
      for (const l of w.letters) {
        const change = l.open * give * (l.wide - l.even) - (1 - l.open) * take * (l.even - l.narrow);
        let s;
        if (change >= 0) s = l.rest + (125 - l.rest) * (l.wide > l.even ? change / (l.wide - l.even) : 0);
        else s = l.rest - (l.rest - 50) * (l.even > l.narrow ? -change / (l.even - l.narrow) : 0);
        s = Math.round(Math.max(50, Math.min(125, s)) * 2) / 2;
        if (s !== l.stretch) {
          l.stretch = s;
          l.g.style.fontStretch = `${s}%`;
        }
        const o = Math.round(l.open * 50) / 50;
        if (o !== l.o) {
          l.o = o;
          l.g.style.setProperty('--o', o);
        }
      }
    }
    it.moving = anyOpen;
  });
}

export function registerHeadline(el, { interactive = true } = {}) {
  if (typeof window === 'undefined' || reducedMotion() || isTouch()) return { pass() {}, dispose() {} };
  start();
  const wordEls = [...el.querySelectorAll('.hl-word')];
  const letters = [];
  const words = wordEls.map((we) => {
    const ls = [...we.querySelectorAll('.hl-ch')].map((box) => {
      const g = box.firstElementChild;
      const rest = parseFloat(g.dataset.rest || '62');
      const l = { box, g, rest, stretch: rest, open: 0, o: 0, narrow: 0, wide: 0, even: 0, cx: 0, cy: 0 };
      letters.push(l);
      return l;
    });
    return { el: we, letters: ls };
  });
  const it = { el, letters, words, visible: false, measured: false, enabled: interactive, sweepAt: -1e9, moving: false, size: 80 };
  items.add(it);
  io.observe(el);
  if (fontsReady) measure(it);
  return {
    pass() { it.sweepAt = performance.now(); },
    remeasure() { measure(it); },
    dispose() {
      items.delete(it);
      io?.unobserve(el);
    },
  };
}
