'use client';
import { useEffect, useRef, useState } from 'react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { TRADE } from '@/data/site';
import { isTouch } from '@/lib/env';
import { scrollTo } from '@/lib/scroll';
import Button from '../button/Button';
import Headline from '../text/Headline';
import Paragraph from '../text/Paragraph';
import './trade.css';

/** Two photos cut by one leaning line. The side you point at gets wider. */
export default function Trade() {
  const frame = useRef(null);
  const [side, setSide] = useState(null);

  useEffect(() => {
    if (isTouch()) return undefined; // on touch the stylesheet does the drift
    const st = ScrollTrigger.create({
      trigger: frame.current,
      start: 'top bottom',
      end: 'bottom top',
      onUpdate: (self) => frame.current?.style.setProperty('--drift', (self.progress - 0.5).toFixed(4)),
    });
    return () => st.kill();
  }, []);

  return (
    <section id="trade" className="section trade defer" aria-label="Buy or sell a bike">
      <div ref={frame} className="trade-frame" data-side={side || 'none'} onPointerLeave={() => setSide(null)}>
        <article className="trade-half trade-half--sell" onPointerEnter={() => setSide('sell')} onFocus={() => setSide('sell')}>
          <img className="trade-photo" src={TRADE.sell.photo} alt="A bike waiting in a garage" loading="lazy" decoding="async" />
          <div className="trade-shade" aria-hidden="true" />
          <div className="trade-text">
            <Headline text={TRADE.sell.title} className="trade-title" />
            <Paragraph className="trade-line">{TRADE.sell.text}</Paragraph>
            <Button kind="dark" onClick={() => scrollTo('#contact', { duration: 1.6 })}>{TRADE.sell.button}</Button>
          </div>
        </article>
        <article className="trade-half trade-half--buy" onPointerEnter={() => setSide('buy')} onFocus={() => setSide('buy')}>
          <img className="trade-photo" src={TRADE.buy.photo} alt="Three bikes in the showroom" loading="lazy" decoding="async" />
          <div className="trade-shade" aria-hidden="true" />
          <div className="trade-text">
            <Headline text={TRADE.buy.title} className="trade-title" />
            <Paragraph className="trade-line">{TRADE.buy.text}</Paragraph>
            <Button kind="orange" onClick={() => scrollTo('#bikes', { duration: 1.8 })}>{TRADE.buy.button}</Button>
          </div>
        </article>
        <span className="trade-line-cut" aria-hidden="true" />
      </div>
    </section>
  );
}
