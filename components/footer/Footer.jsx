'use client';
import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { bikeById, MENU, SHOWROOM } from '@/data/site';
import { isTouch, reducedMotion } from '@/lib/env';
import { scrollTo } from '@/lib/scroll';
import { onIntroDone } from '@/lib/store';
import Button from '../button/Button';
import Icon from '../button/Icon';
import RollingLabel from '../text/RollingLabel';
import './footer.css';

const BIKE = bikeById('rc-390');
const REAR = BIKE.rear;
const FRONT = BIKE.front;
// the side stand hangs from just behind the engine
const STAND = { x: REAR[0] + (FRONT[0] - REAR[0]) * 0.42, y: 0.79 };

export default function Footer() {
  const stage = useRef(null);
  const head = useRef(null);
  const bikeRef = useRef(null);
  const dip = useRef(null);
  const wheelie = useRef(null);
  const stand = useRef(null);
  const dashes = useRef(null);
  const [arrived, setArrived] = useState(false);
  const roadAnim = useRef(null);

  useEffect(() => {
    const el = stage.current;
    const touch = isTouch();
    if (reducedMotion()) {
      el.classList.add('is-parked');
      setArrived(true);
      return undefined;
    }
    let tl = null;
    const ride = () => {
      if (touch) {
        // one browser animation, no script on every frame; the headline rises by itself
        el.classList.add('is-riding-css');
        setTimeout(() => { el.classList.add('is-parked'); setArrived(true); }, 2000);
        return;
      }
      const b = bikeRef.current;
      const h = head.current;
      const hb = () => h.getBoundingClientRect();
      const bw = b.offsetWidth;
      const startX = -(b.offsetLeft + bw + 40);
      const proxy = { x: startX };
      const reveal = () => {
        const br = b.getBoundingClientRect();
        const rear = br.left + REAR[0] * br.width;
        const r = hb();
        const shown = Math.max(0, Math.min(r.width, rear - r.left));
        h.style.clipPath = `inset(-20% ${(r.width - shown).toFixed(1)}px -20% 0)`;
      };
      gsap.set(stand.current, { rotate: 72 });
      tl = gsap.timeline({ onComplete: () => { setArrived(true); h.style.clipPath = 'none'; el.classList.add('is-parked'); } });
      tl.to(proxy, { x: 0, duration: 2, ease: 'power4.out', onUpdate: () => { b.style.transform = `translateX(${proxy.x.toFixed(1)}px)`; reveal(); } }, 0);
      tl.to(dip.current, { rotate: 3, duration: 0.4, ease: 'power2.out' }, 0.95);
      tl.to(dip.current, { rotate: 0, duration: 0.9, ease: 'elastic.out(1, 0.45)' }, 1.35);
      tl.to(stand.current, { rotate: 0, duration: 0.35, ease: 'back.out(2)' }, 1.9);
      tl.add(() => el.classList.add('is-cta'), 0.7);
    };
    let io = null;
    const off = onIntroDone(() => {
      io = new IntersectionObserver(([e]) => {
        if (e.isIntersecting) {
          io.disconnect();
          ride();
        }
      }, { threshold: 0.3 });
      io.observe(el);
    });
    return () => {
      off();
      io?.disconnect();
      tl?.kill();
    };
  }, []);

  // rev: hover or focus the main button, only after the arrival
  const rev = (on) => {
    if (!arrived || isTouch() || reducedMotion()) return;
    const d = dashes.current;
    if (!roadAnim.current) {
      roadAnim.current = d.animate([{ backgroundPositionX: '0px' }, { backgroundPositionX: '-240px' }], { duration: 420, iterations: Infinity });
      roadAnim.current.playbackRate = 0;
    }
    const a = roadAnim.current;
    const r = { v: a.playbackRate };
    gsap.to(r, { v: on ? 1 : 0, duration: on ? 0.4 : 0.9, ease: on ? 'power2.in' : 'power3.out', onUpdate: () => { a.playbackRate = r.v; } });
    if (on) {
      gsap.to(wheelie.current, { rotate: -14, duration: 0.7, ease: 'back.out(1.6)' });
      gsap.to(stand.current, { rotate: 72, duration: 0.3, ease: 'power2.out' });
    } else {
      gsap.to(wheelie.current, { rotate: 0, duration: 0.9, ease: 'bounce.out' });
      gsap.to(stand.current, { rotate: 0, duration: 0.4, ease: 'back.out(2)', delay: 0.7 });
    }
  };

  const go = (e, id) => {
    e.preventDefault();
    scrollTo(`#${id}`, { menu: true, duration: 1.8 });
  };

  return (
    <footer id="contact" className="ft defer" data-ground="orange" aria-label="Contact">
      <div className="ft-plate">
        <span className="ft-bolt ft-bolt--l" aria-hidden="true" />
        <span className="ft-bolt ft-bolt--r" aria-hidden="true" />
        <div ref={stage} className="ft-stage">
          <h2 ref={head} className="ft-head t-head" aria-label="Ride the thrill. Own the road.">
            <span className="ft-line" aria-hidden="true">Ride the thrill.</span>
            <span className="ft-line" aria-hidden="true">Own the <span className="ft-chrome loop">road.</span></span>
          </h2>
          <div className="ft-cta">
            <p className="ft-cta-text">Come down to the showroom on MG Road and take one out.</p>
            <Button
              kind="light"
              icon="arrow-up-right"
              halo
              cue={false}
              href={`mailto:${SHOWROOM.email}?subject=Test%20ride`}
              onPointerEnter={() => rev(true)}
              onPointerLeave={() => rev(false)}
              onFocus={() => rev(true)}
              onBlur={() => rev(false)}
            >
              Book a test ride
            </Button>
          </div>
          <div ref={bikeRef} className="ft-bike" aria-hidden="true" style={{ '--ar': `${BIKE.size[0]} / ${BIKE.size[1]}` }}>
            <div ref={wheelie} className="ft-pivot" style={{ transformOrigin: `${REAR[0] * 100}% ${REAR[1] * 100}%` }}>
              <div ref={dip} className="ft-pivot" style={{ transformOrigin: `${FRONT[0] * 100}% ${FRONT[1] * 100}%` }}>
                <span ref={stand} className="ft-stand" style={{ left: `${STAND.x * 100}%`, top: `${STAND.y * 100}%` }} />
                <img src={BIKE.photo} alt="" width={BIKE.size[0]} height={BIKE.size[1]} loading="lazy" decoding="async" />
              </div>
            </div>
          </div>
          <div className="ft-road" aria-hidden="true"><span ref={dashes} className="ft-dashes" /></div>
        </div>

        <div className="ft-info">
          <nav aria-label="Footer">
            <h3>Explore</h3>
            <ul className="ft-links">
              {MENU.filter((m) => m.id !== 'contact').map((m) => (
                <li key={m.id}><a href={`#${m.id}`} className="roll-host" onClick={(e) => go(e, m.id)}><RollingLabel text={m.label} /></a></li>
              ))}
            </ul>
          </nav>
          <div>
            <h3>Showroom</h3>
            <address>{SHOWROOM.name}<br />{SHOWROOM.address[0]}<br />{SHOWROOM.address[1]}</address>
          </div>
          <div>
            <h3>Opening hours</h3>
            <dl className="ft-hours">
              {SHOWROOM.hours.map(([d, h]) => (
                <div key={d}><dt>{d}</dt><dd>{h}</dd></div>
              ))}
            </dl>
          </div>
          <div>
            <h3>Say hello</h3>
            <a className="ft-mail" href={`mailto:${SHOWROOM.email}`}>{SHOWROOM.email}</a>
            <ul className="ft-social">
              {SHOWROOM.socials.map((s) => (
                <li key={s.id}>
                  <a href={s.href} aria-label={s.label} target="_blank" rel="noreferrer" className="ft-soc"><Icon name={s.id} size={18} /></a>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="ft-bottom">
          <p>© 2026 KTM Bikeville, MG Road, Bengaluru.</p>
          <a href="#home" className="ft-top roll-host" onClick={(e) => go(e, 'home')}>
            <RollingLabel text="Back to top" />
            <Icon name="arrow-up-right" size={16} />
          </a>
        </div>
      </div>
    </footer>
  );
}
