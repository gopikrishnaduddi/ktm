'use client';
import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { BIKES, MENU } from '@/data/site';
import { cart, cartStore } from '@/lib/cart';
import { openBike } from '@/lib/open-bike';
import { lockScroll, scrollState, scrollTo, unlockScroll } from '@/lib/scroll';
import { configStore, useStore } from '@/lib/store';
import Button from '../button/Button';
import Icon from '../button/Icon';
import RollingLabel from '../text/RollingLabel';
import './header.css';

export default function Header() {
  const ref = useRef(null);
  const navRef = useRef(null);
  const [current, setCurrent] = useState('home');
  const [bikesOpen, setBikesOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const count = useStore(cartStore, (s) => s.items.length);
  const cfgOpen = useStore(configStore, (s) => !!s.open);
  const closeT = useRef(0);
  const lastCount = useRef(count);
  const badge = useRef(null);
  const geo = useRef({ tops: [], length: 1, links: [] });
  const sheetRef = useRef(null);
  const openRef = useRef(false);
  openRef.current = bikesOpen || sheet;

  // measure only when the page changes size, never while scrolling
  useEffect(() => {
    const measure = () => {
      const y = window.scrollY;
      geo.current.tops = MENU.map((m) => {
        const el = document.getElementById(m.id);
        return el ? el.getBoundingClientRect().top + y : Infinity;
      });
      geo.current.length = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const nav = navRef.current;
      if (nav) {
        geo.current.links = [...nav.querySelectorAll('.hdr-link')].map((a) => ({ x: a.offsetLeft, w: a.offsetWidth }));
        placePill(nav.querySelector('.hdr-cur'), geo.current.links[MENU.findIndex((m) => m.id === currentRef.current)]);
      }
    };
    const currentRef = { current: 'home' };
    measureCur.current = currentRef;
    let rt = 0;
    const onResize = () => { clearTimeout(rt); rt = setTimeout(measure, 120); };
    measure();
    window.addEventListener('resize', onResize);
    const ro = new ResizeObserver(onResize);
    ro.observe(document.body);
    document.fonts?.ready.then(measure);

    let lastY = window.scrollY;
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const y = window.scrollY;
      const down = y > lastY + 0.5;
      const up = y < lastY - 0.5;
      lastY = y;
      el.dataset.compact = y > 24 ? 'true' : 'false';
      const menuJump = performance.now() - scrollState.menuJumpAt < 700;
      if (down && y > 320 && !openRef.current && !menuJump) el.dataset.hidden = 'true';
      else if (up || y <= 320 || menuJump) el.dataset.hidden = 'false';
      el.style.setProperty('--progress', Math.min(1, y / geo.current.length).toFixed(4));
      const line = y + window.innerHeight * 0.45;
      let cur = 0;
      geo.current.tops.forEach((t, i) => { if (t <= line) cur = i; });
      if (y >= geo.current.length - 4) cur = MENU.length - 1;
      const id = MENU[cur].id;
      if (id !== currentRef.current) {
        currentRef.current = id;
        setCurrent(id);
        placePill(navRef.current?.querySelector('.hdr-cur'), geo.current.links[cur]);
      }
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    window.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);
  const measureCur = useRef(null);

  // the badge pops when the number changes
  useEffect(() => {
    if (count !== lastCount.current && badge.current) {
      gsap.fromTo(badge.current, { scale: 1.7 }, { scale: 1, duration: 0.6, ease: 'elastic.out(1, 0.45)' });
    }
    lastCount.current = count;
  }, [count]);

  // phone sheet locks the page behind it
  useEffect(() => {
    if (!sheet) return;
    lockScroll();
    const onKey = (e) => { if (e.key === 'Escape') setSheet(false); };
    window.addEventListener('keydown', onKey);
    sheetRef.current?.querySelector('a, button')?.focus();
    return () => {
      unlockScroll();
      window.removeEventListener('keydown', onKey);
    };
  }, [sheet]);

  const go = (e, id) => {
    e.preventDefault();
    setSheet(false);
    setBikesOpen(false);
    const el = document.getElementById(id);
    if (!el) return;
    // pinned films: land where the story starts
    scrollTo(el, { menu: true, duration: 1.6 });
  };

  const hoverLink = (e) => {
    const nav = navRef.current;
    const a = e.currentTarget;
    placePill(nav?.querySelector('.hdr-hov'), { x: a.offsetLeft, w: a.offsetWidth }, true);
  };
  const leaveNav = () => {
    const h = navRef.current?.querySelector('.hdr-hov');
    if (h) h.style.opacity = '0';
  };
  const openPanel = () => {
    clearTimeout(closeT.current);
    setBikesOpen(true);
  };
  const closePanel = () => {
    clearTimeout(closeT.current);
    closeT.current = setTimeout(() => setBikesOpen(false), 160);
  };
  const pickBike = (id, e) => {
    setBikesOpen(false);
    setSheet(false);
    openBike(id, e?.currentTarget);
  };

  return (
    <>
      <header ref={ref} className="hdr" data-compact="false" data-hidden="false" data-config={cfgOpen ? 'true' : 'false'}>
        <div className="hdr-pill">
          <span className="hdr-edge loop" aria-hidden="true" />
          <a href="#home" className="hdr-logo" onClick={(e) => go(e, 'home')} aria-label="KTM Bikeville, back to the top">
            <span className="hdr-ktm">KTM</span>
            <span className="hdr-bv">BIKEVILLE</span>
          </a>
          <nav ref={navRef} className="hdr-nav" aria-label="Main" onPointerLeave={leaveNav}>
            <span className="hdr-cur" aria-hidden="true" />
            <span className="hdr-hov" aria-hidden="true" />
            <ul>
              {MENU.map((m) => (
                <li key={m.id} className={m.id === 'bikes' ? 'hdr-has-panel' : undefined} onPointerEnter={m.id === 'bikes' ? openPanel : undefined} onPointerLeave={m.id === 'bikes' ? closePanel : undefined}>
                  <a
                    href={`#${m.id}`}
                    className={`hdr-link roll-host${current === m.id ? ' is-current' : ''}`}
                    aria-current={current === m.id ? 'location' : undefined}
                    onClick={(e) => go(e, m.id)}
                    onPointerEnter={hoverLink}
                  >
                    <RollingLabel text={m.label} />
                    {m.id === 'bikes' ? <Icon name="chevron" size={14} className="hdr-chev" /> : null}
                  </a>
                  {m.id === 'bikes' ? (
                    <button type="button" className="hdr-panel-toggle" aria-expanded={bikesOpen} aria-controls="hdr-bikes" aria-label="Show the five bikes" onClick={() => setBikesOpen((v) => !v)} />
                  ) : null}
                </li>
              ))}
            </ul>
          </nav>
          <div className="hdr-actions">
            <button type="button" className="hdr-icon" aria-label={`Cart, ${count} ${count === 1 ? 'bike' : 'bikes'}`} onClick={() => cart.open()}>
              <Icon name="cart" />
              <span ref={badge} className="hdr-badge" data-empty={count === 0 ? 'true' : 'false'} aria-hidden="true">{count}</span>
            </button>
            <button type="button" className="hdr-icon hdr-account" aria-label="Account">
              <Icon name="user" />
            </button>
            <Button kind="orange" size="sm" className="hdr-cta" cue={false} href="#contact" onClick={(e) => go(e, 'contact')}>Test ride</Button>
            <button type="button" className="hdr-burger" aria-label="Menu" aria-expanded={sheet} aria-controls="hdr-sheet" onClick={() => setSheet((v) => !v)}>
              <span /><span />
            </button>
          </div>
          <span className="hdr-progress" aria-hidden="true" />
        </div>
        <div
          id="hdr-bikes"
          className="hdr-bikes"
          data-open={bikesOpen ? 'true' : 'false'}
          onPointerEnter={openPanel}
          onPointerLeave={closePanel}
          onKeyDown={(e) => { if (e.key === 'Escape') setBikesOpen(false); }}
        >
          <ul>
            {BIKES.map((b, i) => (
              <li key={b.id} style={{ '--i': i }}>
                <button type="button" tabIndex={bikesOpen ? 0 : -1} onClick={(e) => pickBike(b.id, e)} className="roll-host">
                  <img src={b.photoSmall} alt="" width="210" height="140" loading="lazy" decoding="async" />
                  <span className="hdr-bike-name"><RollingLabel text={b.name} /></span>
                  <span className="hdr-bike-price">{b.priceText}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </header>

      <div id="hdr-sheet" ref={sheetRef} className="sheet" data-open={sheet ? 'true' : 'false'} role="dialog" aria-modal="true" aria-label="Menu" hidden={!sheet}>
        <ol className="sheet-list">
          {MENU.map((m, i) => (
            <li key={m.id} style={{ '--i': i }}>
              <a href={`#${m.id}`} onClick={(e) => go(e, m.id)} aria-current={current === m.id ? 'location' : undefined}>
                <span className="sheet-n">{String(i + 1).padStart(2, '0')}</span>
                <span className="sheet-name t-head">{m.label}</span>
              </a>
            </li>
          ))}
        </ol>
        <div className="sheet-foot">
          <Button kind="orange" size="lg" cue={false} href="#contact" onClick={(e) => go(e, 'contact')}>Book a test ride</Button>
          <button type="button" className="sheet-close" onClick={() => setSheet(false)} aria-label="Close menu">
            <Icon name="close" size={22} />
          </button>
        </div>
      </div>
    </>
  );
}

function placePill(el, at, show) {
  if (!el || !at) return;
  el.style.transform = `translateX(${at.x}px)`;
  el.style.width = `${at.w}px`;
  if (show) el.style.opacity = '1';
}
