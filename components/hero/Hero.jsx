'use client';
import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { HERO_MESSAGES, HERO_STATS } from '@/data/site';
import { FramePlayer } from '@/lib/frame-player';
import { initScroll } from '@/lib/scroll';
import { watchNear } from '@/lib/sleep';
import Icon from '../button/Icon';
import Headline from '../text/Headline';
import Odometer from '../text/Odometer';
import Paragraph from '../text/Paragraph';
import './hero.css';

export default function Hero() {
  const section = useRef(null);
  const canvas = useRef(null);
  const [active, setActive] = useState(0);
  const [cueGone, setCueGone] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    initScroll();
    const player = new FramePlayer({ canvas: canvas.current, base: '/media/hero', tall: true, phoneWidth: 960, onReady: () => setReady(true) });
    const stopNear = watchNear(section.current, '100% 0px 100% 0px', (near) => player.setNear(near));
    let lastIdx = 0;
    const st = ScrollTrigger.create({
      trigger: section.current,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => {
        const p = self.progress;
        player.setProgress(p);
        let idx = -1;
        HERO_MESSAGES.forEach((m, i) => { if (p >= m.from && p < m.to) idx = i; });
        if (idx !== lastIdx) {
          lastIdx = idx;
          setActive(idx);
        }
        setCueGone(p > 0.12);
      },
    });
    let rt = 0;
    const onResize = () => { clearTimeout(rt); rt = setTimeout(() => player.resize(), 150); };
    window.addEventListener('resize', onResize);
    return () => {
      st.kill();
      stopNear();
      player.dispose();
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <section ref={section} id="home" className="section hero" aria-label="Welcome">
      <div className="pin hero-pin">
        <picture className="hero-poster" aria-hidden="true">
          <source media="(max-width: 700px) and (orientation: portrait)" srcSet="/media/hero/poster-tall.webp" />
          <source media="(max-width: 900px)" srcSet="/media/hero/poster-phone.webp" />
          <img src="/media/hero/poster-desktop.webp" alt="" fetchPriority="high" decoding="async" />
        </picture>
        <canvas ref={canvas} className={`hero-canvas${ready ? ' is-ready' : ''}`} aria-hidden="true" />
        <div className="hero-shade" aria-hidden="true" />

        <div className="hero-messages">
          {HERO_MESSAGES.map((m, i) => (
            <div key={i} className={`hero-msg hero-msg--${m.align}`} data-cue-host="" data-on={active === i ? 'true' : 'false'} aria-hidden={active === i ? undefined : 'true'}>
              {m.kicker ? <p className="hero-kicker t-kicker">{m.kicker}</p> : null}
              <Headline as={i === 0 ? 'h1' : 'h2'} text={m.title} className={i === 0 ? 'hero-title hero-title--big' : 'hero-title'} passOnEnter={i === 0} />
              <Paragraph className="hero-text" delay={260}>{m.text}</Paragraph>
            </div>
          ))}
        </div>

        <div className={`hero-cue${cueGone ? ' is-gone' : ''}`} aria-hidden="true">
          <span className="hero-cue-ring">
            <Icon name="chevron" size={18} className="hero-cue-a loop" />
            <Icon name="chevron" size={18} className="hero-cue-b loop" />
          </span>
        </div>

        <ul className="hero-stats" aria-label="KTM Bikeville in numbers">
          {HERO_STATS.map((s) => (
            <li key={s.label}>
              <Icon name={s.icon} size={26} className="hero-stat-icon" />
              <span className="hero-stat-text">
                <Odometer value={s.value} format={(v) => `${v}${s.suffix}`} className="hero-stat-num" label={`${s.value}${s.suffix} ${s.label.toLowerCase()}`} />
                <span className="hero-stat-label" aria-hidden="true">{s.label}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
