'use client';
import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { BIKES, PROMISES, RIDER_PHOTOS, ROOMS, TRUST_TEXT } from '@/data/site';
import { isTouch } from '@/lib/env';
import { openBike } from '@/lib/open-bike';
import { scrollState, scrollTo } from '@/lib/scroll';
import { watchNear } from '@/lib/sleep';
import { onIntroDone } from '@/lib/store';
import Headline from '../text/Headline';
import Odometer from '../text/Odometer';
import Paragraph from '../text/Paragraph';
import './riders.css';

const idle = (fn) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 900 }) : setTimeout(fn, 60));

export default function Riders() {
  const section = useRef(null);
  const pin = useRef(null);
  const canvas = useRef(null);
  const gal = useRef(null);
  const stRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [room, setRoom] = useState('dirt');
  const [end, setEnd] = useState(false);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    let disposed = false;
    let started = false;
    const cleanups = [];
    const st = ScrollTrigger.create({
      trigger: section.current,
      start: 'top bottom',
      end: 'bottom bottom',
      onUpdate: (self) => gal.current?.setProgress(self.progress),
    });
    stRef.current = st;
    cleanups.push(() => st.kill());
    const start = async () => {
      const { Gallery } = await import('@/lib/three/gallery/Gallery');
      if (disposed) return;
      const g = new Gallery({
        canvas: canvas.current,
        touch: isTouch(),
        bikes: BIKES,
        photos: RIDER_PHOTOS,
        promises: PROMISES,
        onRoom: setRoom,
        onEnd: (p) => setEnd(p > 0.9),
        onHover: (id) => {
          setHover(id);
          if (canvas.current) canvas.current.style.cursor = id ? 'pointer' : '';
        },
      });
      gal.current = g;
      try {
        await g.build();
      } catch (err) {
        console.warn('gallery failed', err);
        return;
      }
      if (disposed) { g.dispose(); return; }
      g.setProgress(st.progress);
      g.walked = -6 + 72 * Math.min(1, st.progress / 0.9);
      setReady(true);
      const io = new IntersectionObserver(([e]) => g.setActive(e.isIntersecting));
      io.observe(section.current);
      cleanups.push(() => io.disconnect());
      const tick = (t, dms) => g.frame(Math.min(0.05, (dms || 16) / 1000));
      gsap.ticker.add(tick);
      cleanups.push(() => gsap.ticker.remove(tick));
      let rt = 0;
      const onResize = () => { clearTimeout(rt); rt = setTimeout(() => g.resize(), 120); };
      window.addEventListener('resize', onResize);
      cleanups.push(() => window.removeEventListener('resize', onResize));
    };
    // built only when the visitor is within two screens of it
    const off = onIntroDone(() => {
      cleanups.push(watchNear(section.current, '200% 0px 200% 0px', (near) => {
        if (near && !started) {
          started = true;
          idle(start);
        }
      }));
    });
    cleanups.push(off);
    return () => {
      disposed = true;
      cleanups.forEach((fn) => fn());
      gal.current?.dispose();
      gal.current = null;
    };
  }, []);

  const toXY = (e) => {
    const r = pin.current.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1)];
  };
  const lastPick = useRef(0);
  const onMove = (e) => {
    if (e.pointerType === 'touch' || !gal.current) return;
    const [x, y] = toXY(e);
    gal.current.setPointer(x, y);
    const now = performance.now();
    if (now - lastPick.current > 60 && now - scrollState.lastScrollAt > 80) {
      lastPick.current = now;
      gal.current.pick(x, y);
    }
  };
  const onClick = (e) => {
    if (!gal.current) return;
    const [x, y] = toXY(e);
    const id = gal.current.pick(x, y);
    if (id) openBike(id, e.currentTarget);
  };

  const goRoom = (id) => {
    const st = stRef.current;
    const g = gal.current;
    if (!st) return;
    const p = g ? g.progressForRoom(id) : ROOMS.findIndex((r) => r.id === id) * 0.225;
    const y = st.start + p * (st.end - st.start);
    const dist = Math.abs(y - window.scrollY) / Math.max(1, st.end - st.start);
    // further rooms take longer, so it never turns into a sprint
    scrollTo(y, { duration: Math.min(4, 1.4 + dist * 3.2) });
  };

  return (
    <section ref={section} id="riders" className="section riders" aria-label="Riders gallery">
      <div ref={pin} className="pin riders-pin" onPointerMove={onMove} onClick={onClick}>
        <canvas ref={canvas} className={`riders-canvas${ready ? ' is-ready' : ''}`} aria-hidden="true" />
        {!ready ? (
          <div className="riders-wait" aria-hidden="true">
            <span className="t-head">Ridden by passion</span>
          </div>
        ) : null}
        <div className={`riders-end${end ? ' is-on' : ''}`} data-cue-host="" data-on={end ? 'true' : 'false'} aria-hidden={end ? undefined : 'true'}>
          <Paragraph className="riders-end-text">{TRUST_TEXT}</Paragraph>
          <p className="riders-rating">
            <Odometer value={4.8} format={(v) => v.toFixed(1)} label="4.8 out of 5 customer rating" />
            <span className="riders-star" aria-hidden="true">★</span>
            <span className="riders-rating-label">customer rating</span>
          </p>
        </div>
        <nav className="riders-rooms" aria-label="Gallery rooms">
          {ROOMS.map((r) => (
            <button key={r.id} type="button" className="riders-room" aria-current={room === r.id ? 'true' : undefined} onClick={() => goRoom(r.id)}>
              <span>{r.name}</span>
            </button>
          ))}
        </nav>
        {hover ? <p className="sr-only" aria-live="polite">{BIKES.find((b) => b.id === hover)?.name}: click to configure</p> : null}
        <div className="sr-only">
          <Headline as="h2" text="Ridden by passion" interactive={false} />
          {ROOMS.map((r) => (
            <section key={r.id} aria-label={r.name}>
              <h3>{r.name}: {r.line}</h3>
              <ul>
                {RIDER_PHOTOS.filter((p) => p.room === r.id).map((p) => <li key={p.id}>{p.title}: {p.caption}</li>)}
                {r.id === 'trust' ? PROMISES.map((p) => <li key={p}>{p}</li>) : null}
              </ul>
            </section>
          ))}
          <p>Powered by trust. {TRUST_TEXT}</p>
          <ul>
            {BIKES.map((b) => (
              <li key={b.id}><button type="button" onClick={(e) => openBike(b.id, e.currentTarget)}>Configure the {b.name}</button></li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
