'use client';
import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { BIKES, FINISHES } from '@/data/site';
import { isTouch } from '@/lib/env';
import { closeBike, openBike } from '@/lib/open-bike';
import { lockScroll, unlockScroll } from '@/lib/scroll';
import { watchNear } from '@/lib/sleep';
import { configStore, onIntroDone, useStore } from '@/lib/store';
import Headline from '../text/Headline';
import Paragraph from '../text/Paragraph';
import RollingLabel from '../text/RollingLabel';
import ConfigPanel from './ConfigPanel';
import './bikes.css';

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

const idle = (fn) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 900 }) : setTimeout(fn, 60));

export default function Bikes() {
  const section = useRef(null);
  const pin = useRef(null);
  const canvas = useRef(null);
  const names = useRef(null);
  const heading = useRef(null);
  const room = useRef(null);
  const [ready, setReady] = useState(false);
  const [parked, setParked] = useState(false);
  const [webgl, setWebgl] = useState(true);
  const open = useStore(configStore, (s) => s.open);
  const instant = useStore(configStore, (s) => s.instant);
  const finish = useStore(configStore, (s) => s.finish);
  const look = useStore(configStore, (s) => s.look);

  // names and prices follow the bikes (written straight to the DOM, not through React)
  const placeNames = (rects) => {
    const box = names.current;
    if (!box) return;
    rects.forEach((r) => {
      const el = box.querySelector(`[data-bike="${r.id}"]`);
      if (!el) return;
      el.style.transform = `translate3d(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px, 0)`;
      el.style.width = `${Math.max(40, r.w).toFixed(1)}px`;
      el.style.height = `${Math.max(40, r.h).toFixed(1)}px`;
      el.dataset.visible = r.visible ? 'true' : 'false';
      // bikes in front sit above the ones behind, where their boxes overlap
      el.style.zIndex = String(Math.round(20 + r.z * 10));
    });
  };

  // the screen shares the 3D view must keep clear: the heading above, names below, the panel at the side
  const measureFrame = () => {
    const sr = room.current;
    if (!sr || !pin.current) return;
    const ph = pin.current.getBoundingClientRect();
    const hb = heading.current?.getBoundingClientRect();
    const headingShare = hb ? Math.min(0.45, (hb.bottom - ph.top + 12) / ph.height) : 0.24;
    const wide = ph.width / ph.height >= 0.82;
    const panel = pin.current.querySelector('.cfg');
    const panelShare = wide && panel ? panel.offsetWidth / ph.width : 0;
    const upright = !wide;
    sr.setFrame({ headingShare: upright ? headingShare : Math.min(headingShare, 0.3) * 0.62, namesShare: upright ? 0.07 : 0.08, panelShare });
  };

  useEffect(() => {
    let disposed = false;
    let started = false;
    const cleanups = [];
    const start = async () => {
      if (!hasWebGL()) {
        setWebgl(false);
        setParked(true);
        return;
      }
      const { Showroom } = await import('@/lib/three/showroom/Showroom');
      if (disposed) return;
      const sr = new Showroom({
        canvas: canvas.current,
        bikes: BIKES,
        finishes: FINISHES,
        touch: isTouch(),
        onNames: placeNames,
        onParked: (p) => setParked(p),
        onReady: () => setReady(true),
      });
      room.current = sr;
      try {
        await sr.build();
      } catch (err) {
        console.warn('showroom failed, showing the still line-up', err);
        setWebgl(false);
        setParked(true);
        return;
      }
      if (disposed) { sr.dispose(); return; }
      measureFrame();
      sr.resize();
      // only run while the section is on screen
      const io = new IntersectionObserver(([e]) => sr.setActive(e.isIntersecting), { rootMargin: '0px' });
      io.observe(section.current);
      cleanups.push(() => io.disconnect());
      const tick = (t, dms) => sr.frame(Math.min(0.05, (dms || 16) / 1000));
      gsap.ticker.add(tick);
      cleanups.push(() => gsap.ticker.remove(tick));
      // arrival: when the section is 0.3 screens from being pinned; then it runs on time, not on scroll
      const st = ScrollTrigger.create({ trigger: section.current, start: 'top 30%', onEnter: () => sr.arrive() });
      const st2 = ScrollTrigger.create({ trigger: section.current, start: 'top bottom', onLeaveBack: () => sr.resetArrival() });
      cleanups.push(() => { st.kill(); st2.kill(); });
      if (section.current.getBoundingClientRect().top < window.innerHeight * 0.3) sr.arrive();
      const cfg = configStore.get();
      if (cfg.open) sr.open(cfg.open, true);
      let rt = 0;
      const onResize = () => {
        clearTimeout(rt);
        rt = setTimeout(() => { measureFrame(); sr.resize(); }, 120);
      };
      window.addEventListener('resize', onResize);
      cleanups.push(() => window.removeEventListener('resize', onResize));
      const onMove = (e) => {
        const r = pin.current.getBoundingClientRect();
        sr.setPointer(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
      };
      if (!isTouch()) {
        pin.current.addEventListener('pointermove', onMove);
        cleanups.push(() => pin.current?.removeEventListener('pointermove', onMove));
      }
    };
    // three.js loads only in the browser, after the hero is usable, when the visitor gets close
    const offIntro = onIntroDone(() => {
      const stop = watchNear(section.current, '150% 0px 150% 0px', (near) => {
        if (near && !started) {
          started = true;
          idle(start);
        }
      });
      cleanups.push(stop);
    });
    cleanups.push(offIntro);
    return () => {
      disposed = true;
      cleanups.forEach((fn) => fn());
      room.current?.dispose();
      room.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // opening and closing the configurator
  useEffect(() => {
    const sr = room.current;
    if (open) {
      lockScroll();
      requestAnimationFrame(measureFrame);
      if (sr?.ready) sr.open(open, instant);
      return () => {
        unlockScroll();
        room.current?.close();
      };
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (open && finish) room.current?.setFinish(finish);
  }, [open, finish]);
  useEffect(() => {
    if (open && look) room.current?.setLook(look);
  }, [open, look]);

  // drag to look around the bike
  const drag = useRef(null);
  const onDown = (e) => {
    if (!open || e.target.closest('.cfg')) return;
    drag.current = { x: e.clientX };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onDragMove = (e) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    drag.current.x = e.clientX;
    room.current?.drag(-dx * 0.008);
  };
  const onUp = () => { drag.current = null; };

  const choose = (id, e) => openBike(id, e.currentTarget);

  return (
    <section ref={section} id="bikes" className={`section bikes${open ? ' is-config' : ''}`} aria-label="Choose your KTM">
      <div
        ref={pin}
        className="pin bikes-pin"
        onPointerDown={onDown}
        onPointerMove={onDragMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <canvas ref={canvas} className={`bikes-canvas${ready ? ' is-ready' : ''}`} aria-hidden="true" />
        {!webgl ? (
          <div className="bikes-still" aria-hidden="true">
            {BIKES.slice().reverse().map((b) => <img key={b.id} src={b.photoSmall} alt="" loading="lazy" />)}
          </div>
        ) : null}
        <div ref={heading} className="bikes-head">
          <Headline text="Choose your KTM" className="bikes-title" />
          <Paragraph className="bikes-sub" delay={200}>Select a bike to configure it.</Paragraph>
        </div>
        <ul ref={names} className={`bikes-names${parked ? ' is-parked' : ''}${!webgl ? ' is-still' : ''}`} aria-label="Bikes">
          {BIKES.map((b) => (
            <li key={b.id} data-bike={b.id} className="bike-name" data-visible="false">
              <button
                type="button"
                className="bike-hit roll-host"
                onClick={(e) => choose(b.id, e)}
                onPointerEnter={() => room.current?.setHover(b.id)}
                onPointerLeave={() => room.current?.setHover(null)}
                onFocus={() => room.current?.setHover(b.id)}
                onBlur={() => room.current?.setHover(null)}
                aria-label={`${b.name}, ${b.priceText}. Configure`}
                tabIndex={parked && !open ? 0 : -1}
              >
                <span className="bike-label" aria-hidden="true">
                  <span className="bike-label-name t-head"><RollingLabel text={b.name} /></span>
                  <span className="bike-label-price">{b.priceText}</span>
                  <span className="bike-label-line" />
                </span>
              </button>
            </li>
          ))}
        </ul>
        <ConfigPanel onClose={closeBike} />
      </div>
    </section>
  );
}
