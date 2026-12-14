'use client';
import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { REELS } from '@/data/site';
import durations from '@/data/reel-durations.json';
import { ease, isPhone, isTouch, reducedMotion } from '@/lib/env';
import IconButton from '../button/IconButton';
import Icon from '../button/Icon';
import Headline from '../text/Headline';
import Paragraph from '../text/Paragraph';
import ReelViewer, { reelStore } from './ReelViewer';
import './blogs.css';

const RING = [...REELS, ...REELS, ...REELS]; // repeat so the ring is always wider than the screen
export const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export default function Blogs() {
  const ringRef = useRef(null);
  const pauseRef = useRef(null);
  const ctl = useRef({});
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  useEffect(() => {
    const ring = ringRef.current;
    const cards = [...ring.children];
    const N = cards.length;
    const touch = isTouch();
    let pos = 0;
    let goal = null;
    let restUntil = 0;
    let drag = null;
    let swallow = false;
    let hover = false;
    let focused = false;
    let visible = false;
    let cardW = 300;
    let mid = -1;
    const playing = new Set();
    const measure = () => { cardW = cards[0].offsetWidth || 300; };
    measure();

    const wrap = (o) => ((((o % N) + N) % N) + N / 2) % N - N / 2;
    const place = () => {
      const half = window.innerWidth / 2;
      for (let i = 0; i < N; i++) {
        const o = wrap(i - pos);
        const a = Math.abs(o);
        const x = Math.sign(o) * 1.12 * Math.pow(a, 1.055) * cardW;
        const z = -0.4 * Math.pow(a, 1.4) * cardW;
        const turn = Math.sign(o) * Math.min(a * 9, 45);
        const c = cards[i];
        const show = Math.abs(x) - cardW * 0.7 < half;
        if (show !== (c.dataset.show === '1')) {
          c.dataset.show = show ? '1' : '0';
          c.style.visibility = show ? '' : 'hidden';
        }
        if (show) {
          c.style.transform = `translate3d(${x.toFixed(1)}px,0,${z.toFixed(1)}px) rotateY(${turn.toFixed(2)}deg)`;
          c.style.zIndex = String(100 - Math.round(a * 10));
        }
      }
    };
    const videos = () => {
      const m = ((Math.round(pos) % N) + N) % N;
      if (m === mid) return;
      mid = m;
      cards.forEach((c, i) => c.classList.toggle('is-mid', i === m));
      // only the middle card and its two neighbours play (phones: only the middle one)
      const want = new Set(isPhone() ? [m] : [m, (m + 1) % N, (m - 1 + N) % N]);
      cards.forEach((c, i) => {
        const v = c.querySelector('video');
        if (!v) return;
        if (want.has(i) && visible && !reducedMotion()) {
          if (!v.src) v.src = v.dataset.src;
          if (!playing.has(i)) {
            playing.add(i);
            v.play().catch(() => {});
          }
        } else if (playing.has(i)) {
          playing.delete(i);
          v.pause();
        }
      });
    };
    const ringFill = (f) => pauseRef.current?.style.setProperty('--fill', f.toFixed(3));

    const tick = (t, dms) => {
      if (!visible) return;
      const dt = Math.min(0.05, (dms || 16) / 1000);
      const now = performance.now();
      if (drag) {
        // position follows the finger
      } else if (goal != null) {
        pos += (goal - pos) * ease(7, dt);
        if (Math.abs(goal - pos) < 0.002) {
          pos = goal;
          goal = null;
          restUntil = now + 2500;
        }
      } else if (!pausedRef.current && !hover && !focused && now > restUntil && !reelStore.get().open && !reducedMotion()) {
        pos += 0.13 * dt;
      }
      place();
      videos();
      ringFill(pausedRef.current ? 0 : pos - Math.floor(pos));
      const mv = cards[mid]?.querySelector('video');
      if (mv && mv.duration) cards[mid].style.setProperty('--p', (mv.currentTime / mv.duration).toFixed(3));
    };
    gsap.ticker.add(tick);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      mid = -1;
      if (!visible) {
        playing.forEach((i) => cards[i].querySelector('video')?.pause());
        playing.clear();
      }
    }, { rootMargin: '10% 0px' });
    io.observe(ring);

    const settleTo = (g) => {
      goal = Math.round(g);
      restUntil = performance.now() + 2500;
    };
    ctl.current = {
      next: () => settleTo((goal ?? pos) + 1),
      prev: () => settleTo((goal ?? pos) - 1),
    };

    const down = (e) => {
      if (e.button !== 0) return;
      drag = { x: e.clientX, start: pos, moved: 0, t: performance.now(), v: 0, lastX: e.clientX, lastT: performance.now() };
      goal = null;
    };
    const move = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      drag.moved = Math.max(drag.moved, Math.abs(dx));
      pos = drag.start - dx / (cardW * 1.12);
      const now = performance.now();
      const dtm = Math.max(1, now - drag.lastT);
      drag.v = (-(e.clientX - drag.lastX) / (cardW * 1.12)) / (dtm / 1000);
      drag.lastX = e.clientX;
      drag.lastT = now;
    };
    const up = () => {
      if (!drag) return;
      if (drag.moved > 6) swallow = true;
      // a quick flick carries further
      settleTo(pos + Math.max(-3, Math.min(3, drag.v * 0.25)));
      drag = null;
    };
    const click = (e) => {
      if (swallow) {
        e.preventDefault();
        e.stopPropagation();
        swallow = false;
      }
    };
    const wheel = (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      pos += e.deltaX / (cardW * 1.6);
      goal = null;
      clearTimeout(ctl.current.wt);
      ctl.current.wt = setTimeout(() => settleTo(pos), 140);
      restUntil = performance.now() + 2500;
    };
    const enter = () => { if (!touch) hover = true; };
    const leave = () => { hover = false; };
    const fin = () => { focused = true; };
    const fout = () => { focused = ring.contains(document.activeElement); };
    ring.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    ring.addEventListener('click', click, true);
    ring.addEventListener('wheel', wheel, { passive: false });
    ring.addEventListener('pointerenter', enter);
    ring.addEventListener('pointerleave', leave);
    ring.addEventListener('focusin', fin);
    ring.addEventListener('focusout', () => setTimeout(fout, 0));
    window.addEventListener('resize', measure);
    place();
    return () => {
      gsap.ticker.remove(tick);
      io.disconnect();
      ring.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      ring.removeEventListener('click', click, true);
      ring.removeEventListener('wheel', wheel);
      window.removeEventListener('resize', measure);
    };
  }, []);

  const openReel = (i, e) => {
    const r = e.currentTarget.getBoundingClientRect();
    reelStore.set({ open: true, index: i % REELS.length, from: { x: r.left, y: r.top, w: r.width, h: r.height }, opener: e.currentTarget });
  };

  return (
    <section id="blogs" className="section blogs defer" data-ground="light" aria-label="Rider blogs">
      <div className="blogs-head">
        <Headline text="Rider blogs" className="blogs-title" />
        <Paragraph className="blogs-line">Wheelies, burnouts and long empty roads, from KTM riders. Tap a reel to watch it with the sound on.</Paragraph>
        <div className="blogs-ctrl">
          <IconButton icon="chev-left" label="Previous reel" move="left" kind="dark" size="lg" onClick={() => ctl.current.prev?.()} />
          <span ref={pauseRef} className="blogs-pause">
            <IconButton icon={paused ? 'play' : 'pause'} label={paused ? 'Play the wheel' : 'Pause the wheel'} kind="solid" size="lg" pressed={paused} onClick={() => setPaused((v) => !v)} />
            <svg className="blogs-ring" viewBox="0 0 70 70" aria-hidden="true"><circle cx="35" cy="35" r="33" pathLength="1" /></svg>
          </span>
          <IconButton icon="chev-right" label="Next reel" move="right" kind="dark" size="lg" onClick={() => ctl.current.next?.()} />
        </div>
      </div>
      <div className="blogs-stage">
        <ul ref={ringRef} className="blogs-ring-cards" aria-label="Reels">
          {RING.map((r, i) => {
            const d = durations[r.id]?.duration || 12;
            return (
              <li key={i} className="reel-card" data-show="1">
                <button type="button" className="reel-btn" onClick={(e) => openReel(i, e)} aria-label={`Play ${r.title}, ${r.place}, ${fmtTime(d)}`} tabIndex={i < REELS.length ? 0 : -1}>
                  <img className="reel-poster" src={`/media/reels/${r.id}-poster-sm.webp`} alt="" loading="lazy" decoding="async" draggable="false" />
                  <video className="reel-video" muted playsInline loop preload="none" data-src={`/media/reels/${r.id}-loop.mp4`} aria-hidden="true" />
                  <span className="reel-shade" aria-hidden="true" />
                  <span className="reel-tag" aria-hidden="true">{r.tag}</span>
                  <span className="reel-len" aria-hidden="true">{fmtTime(d)}</span>
                  <span className="reel-play" aria-hidden="true"><Icon name="play" size={26} /></span>
                  <span className="reel-info" aria-hidden="true">
                    <span className="reel-title t-head">{r.title}</span>
                    <span className="reel-place">{r.place}</span>
                    <span className="reel-progress"><i /></span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <ReelViewer />
    </section>
  );
}
