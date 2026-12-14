'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { bikeById, TYPES } from '@/data/site';
import { isTouch } from '@/lib/env';
import { watchCue } from '@/lib/cue';
import { openBike } from '@/lib/open-bike';
import Button from '../button/Button';
import Paragraph from '../text/Paragraph';
import './types.css';

const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export default function Types() {
  const section = useRef(null);
  const row = useRef(null);
  const [open, setOpen] = useState(2);
  const [picked, setPicked] = useState(() => TYPES.map(() => 0));
  const timer = useRef(0);

  // the doors roll down out of the offers band when the section appears
  useEffect(() => watchCue(row.current, () => row.current.classList.add('is-in')), []);

  // each name gets its own width so they all end up equally wide in the open door
  useIso(() => {
    const el = row.current;
    if (!el) return undefined;
    const measure = () => {
      const door = el.querySelector('.door.is-open .door-inner');
      if (!door) return;
      const upright = window.innerWidth / window.innerHeight < 0.82;
      const box = el.querySelector('.door.is-open');
      const W = (upright ? box.clientWidth : door.clientWidth) - (upright ? 36 : 56);
      const probe = document.createElement('span');
      probe.className = 'door-probe t-head';
      el.appendChild(probe);
      const w = TYPES.map((t) => {
        probe.textContent = t.name.toUpperCase();
        probe.style.fontStretch = '50%';
        const w50 = probe.getBoundingClientRect().width;
        probe.style.fontStretch = '125%';
        const w125 = probe.getBoundingClientRect().width;
        return { w50, w125 };
      });
      probe.remove();
      const H = box.clientHeight;
      let F = Math.max(...w.map((v) => (W * 100) / v.w125));
      F = Math.min(F, H * (upright ? 0.2 : 0.22), ...w.map((v) => (W * 100) / v.w50));
      el.style.setProperty('--fs-open', `${F.toFixed(1)}px`);
      [...el.querySelectorAll('.door')].forEach((d, i) => {
        const { w50, w125 } = w[i];
        const target = (W * 100) / F;
        const s = Math.max(50, Math.min(125, 50 + (75 * (target - w50)) / Math.max(1, w125 - w50)));
        d.style.setProperty('--st', `${s.toFixed(1)}%`);
      });
    };
    let rt = 0;
    const onResize = () => { clearTimeout(rt); rt = setTimeout(measure, 150); };
    const t = setTimeout(measure, 60);
    document.fonts?.ready.then(measure);
    window.addEventListener('resize', onResize);
    return () => { clearTimeout(t); window.removeEventListener('resize', onResize); };
  }, [open]);

  const hoverOpen = (i) => {
    if (isTouch()) return;
    clearTimeout(timer.current);
    // sweeping across must not open them all
    timer.current = setTimeout(() => setOpen(i), 90);
  };
  const cancel = () => clearTimeout(timer.current);

  return (
    <section ref={section} id="types" className="section types defer" aria-label="Types of bike">
      <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
        <filter id="two-ink" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values="0.3 0.55 0.15 0 0  0.3 0.55 0.15 0 0  0.3 0.55 0.15 0 0  0 0 0 1 0" />
          <feComponentTransfer>
            <feFuncR type="table" tableValues="0.06 0.55 1 1" />
            <feFuncG type="table" tableValues="0.05 0.22 0.45 0.8" />
            <feFuncB type="table" tableValues="0.05 0.06 0.02 0.62" />
          </feComponentTransfer>
        </filter>
      </svg>
      <h2 className="sr-only">Types: find your kind of riding</h2>
      <div ref={row} className="doors" onPointerLeave={cancel}>
        {TYPES.map((t, i) => {
          const isOpen = open === i;
          const bike = bikeById(t.bikes[picked[i]] || t.bikes[0]);
          return (
            <article
              key={t.id}
              className={`door${isOpen ? ' is-open' : ''}`}
              style={{ '--d': i }}
              onPointerEnter={() => hoverOpen(i)}
              data-cue-host=""
              data-on={isOpen ? 'true' : 'false'}
            >
              <div className="door-inner">
                <h3 className="door-title">
                  <button
                    type="button"
                    className="door-name t-head"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(i)}
                    onFocus={() => setOpen(i)}
                  >
                    {[...t.name.toUpperCase()].map((ch, k) => (
                      <span key={k} className="door-ch" style={{ '--i': k }}>{ch}</span>
                    ))}
                  </button>
                </h3>
                <div className="door-art" aria-hidden="true">
                  <span className="door-shadow" />
                  <img className="door-print" src={bike.photo} alt="" loading="lazy" decoding="async" />
                  <img className="door-photo" src={bike.photo} alt="" loading="lazy" decoding="async" />
                </div>
                <div className="door-body" inert={isOpen ? undefined : true}>
                  <Paragraph className="door-line">{t.line}</Paragraph>
                  <ul className="door-models" aria-label={`${t.name} models`}>
                    {t.bikes.map((id, k) => {
                      const b = bikeById(id);
                      const on = (picked[i] || 0) === k;
                      return (
                        <li key={id}>
                          <button
                            type="button"
                            className="door-model"
                            aria-pressed={on}
                            onClick={() => setPicked((p) => p.map((v, j) => (j === i ? k : v)))}
                          >
                            <span className="door-marker" aria-hidden="true" />
                            <span className="door-model-name">{b.name}</span>
                            <span className="door-model-price">{b.priceText}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <Button kind="dark" onClick={(e) => openBike(bike.id, e.currentTarget)} cue={false}>Configure</Button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
