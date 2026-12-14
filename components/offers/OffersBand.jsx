'use client';
import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { OFFERS } from '@/data/site';
import { reducedMotion } from '@/lib/env';
import { scrollState } from '@/lib/scroll';
import './offers.css';

/** An orange band of offers lying across the seam between Riders and Types (pseudocode 18). */
export default function OffersBand() {
  const band = useRef(null);
  const track = useRef(null);

  useEffect(() => {
    const el = band.current;
    const tr = track.current;
    if (reducedMotion()) return undefined;
    let visible = false;
    let setW = 1;
    let x = 0;
    let speed = 70;
    let dir = 1;
    let lean = 0;
    const measure = () => { setW = tr.firstElementChild.getBoundingClientRect().width || 1; };
    measure();
    document.fonts?.ready.then(measure);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { rootMargin: '20% 0px' });
    io.observe(el);
    const ro = new ResizeObserver(measure);
    ro.observe(tr.firstElementChild);
    const tick = (t, dms) => {
      if (!visible) return;
      const dt = Math.min(0.05, (dms || 16) / 1000);
      const v = scrollState.velocity;
      if (Math.abs(v) > 0.5) dir = Math.sign(v);
      speed += (dir * (70 + Math.min(Math.abs(v) * 26, 1500)) - speed) * 0.08;
      x -= speed * dt;
      x = ((x % setW) + setW) % setW - setW;
      lean += (Math.max(-16, Math.min(16, -v * 0.4)) - lean) * 0.12;
      tr.style.transform = `translate3d(${x.toFixed(1)}px,0,0) skewX(${lean.toFixed(2)}deg)`;
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      io.disconnect();
      ro.disconnect();
    };
  }, []);

  const set = (k) => (
    <span className="offers-set" key={k} aria-hidden={k > 0 ? 'true' : undefined}>
      {OFFERS.map((o) => (
        <span className="offers-item" key={o}>
          <span className="offers-text">{o}</span>
          <span className="offers-bars" aria-hidden="true"><i /><i /><i /><i /></span>
        </span>
      ))}
    </span>
  );

  return (
    <div ref={band} className="offers" role="region" aria-label="Current offers">
      <div className="offers-band">
        <div ref={track} className="offers-track">{[0, 1, 2].map(set)}</div>
      </div>
    </div>
  );
}
