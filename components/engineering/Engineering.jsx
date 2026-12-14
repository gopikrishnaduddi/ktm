'use client';
import { useEffect, useRef, useState } from 'react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { FramePlayer } from '@/lib/frame-player';
import { watchNear } from '@/lib/sleep';
import Headline from '../text/Headline';
import Paragraph from '../text/Paragraph';
import './engineering.css';

const CAPTIONS = [
  { at: 0, title: 'Built for the Dirt', text: 'Every KTM is tested where it matters most, off the tarmac.' },
  { at: 0.34, title: 'Engineered to Push Limits', text: 'Precision suspension and race-bred power, ready for any terrain.' },
  { at: 0.67, title: 'Ready When You Are', text: 'From the showroom to the trail, in one ride.' },
];

// narrow screens: (progress, part of the picture in the middle, width in screen widths)
// whole bike -> rear wheel -> along the loose parts -> front wheel -> whole bike
const PAN = [[0, 0.5, 1], [0.14, 0.5, 1], [0.3, 0.16, 2.6], [0.48, 0.47, 2.6], [0.64, 0.86, 2.6], [0.8, 0.5, 1], [1, 0.5, 1]];
const sCurve = (t) => t * t * (3 - 2 * t);

function panAt(p) {
  for (let i = 0; i < PAN.length - 1; i++) {
    const [p0, f0, w0] = PAN[i];
    const [p1, f1, w1] = PAN[i + 1];
    if (p >= p0 && p <= p1) {
      const t = sCurve((p - p0) / Math.max(1e-6, p1 - p0));
      return [f0 + (f1 - f0) * t, w0 + (w1 - w0) * t];
    }
  }
  return [0.5, 1];
}

/** Draw the film: cover on wide screens; on narrow ones pan along the parts (pseudocode 8). */
function drawFilm(ctx, bmp, cw, ch, progress) {
  const bw = bmp.width;
  const bh = bmp.height;
  if (cw / ch >= 1.15) {
    const s = Math.max(cw / bw, ch / bh);
    ctx.drawImage(bmp, (cw - bw * s) / 2, (ch - bh * s) / 2, bw * s, bh * s);
    return;
  }
  const [focus, wf] = panAt(progress);
  // enough to fill the height, but at most 2.6 screen widths: any wider cuts the wheels off
  const dw = Math.min(cw * wf, (ch * bw) / bh, cw * 2.6);
  const dh = (dw * bh) / bw;
  let x0 = cw / 2 - focus * dw;
  x0 = Math.min(0, Math.max(cw - dw, x0));
  const y0 = (ch - dh) / 2;
  ctx.fillStyle = '#0b0b0d';
  if (y0 > 0) {
    // carry the first and last line of pixels on to the edge, and darken them
    ctx.drawImage(bmp, 0, 0, bw, 1, x0, 0, dw, y0 + 1);
    ctx.drawImage(bmp, 0, bh - 1, bw, 1, x0, y0 + dh - 1, dw, ch - (y0 + dh) + 1);
    const top = ctx.createLinearGradient(0, 0, 0, y0);
    top.addColorStop(0, 'rgba(8,8,10,0.92)');
    top.addColorStop(1, 'rgba(8,8,10,0.1)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, cw, y0);
    const bot = ctx.createLinearGradient(0, y0 + dh, 0, ch);
    bot.addColorStop(0, 'rgba(8,8,10,0.1)');
    bot.addColorStop(1, 'rgba(8,8,10,0.92)');
    ctx.fillStyle = bot;
    ctx.fillRect(0, y0 + dh, cw, ch - y0 - dh);
  }
  ctx.drawImage(bmp, x0, y0, dw, dh);
}

export default function Engineering() {
  const section = useRef(null);
  const canvas = useRef(null);
  const [cap, setCap] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let player = null;
    const cleanups = [];
    let last = 0;
    const st = ScrollTrigger.create({
      trigger: section.current,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => {
        player?.setProgress(self.progress);
        let c = 0;
        CAPTIONS.forEach((v, i) => { if (self.progress >= v.at) c = i; });
        if (c !== last) {
          last = c;
          setCap(c);
        }
      },
    });
    cleanups.push(() => st.kill());
    // start loading 2.5 screens before it comes into view; decode only within one screen
    cleanups.push(watchNear(section.current, '250% 0px 250% 0px', (near) => {
      if (near && !player) {
        player = new FramePlayer({ canvas: canvas.current, base: '/media/engineering', phoneWidth: 1280, draw: drawFilm, onReady: () => setReady(true) });
        player.setProgress(st.progress);
      }
    }));
    cleanups.push(watchNear(section.current, '100% 0px 100% 0px', (near) => player?.setNear(near)));
    let rt = 0;
    const onResize = () => { clearTimeout(rt); rt = setTimeout(() => player?.resize(), 150); };
    window.addEventListener('resize', onResize);
    cleanups.push(() => window.removeEventListener('resize', onResize));
    return () => {
      cleanups.forEach((f) => f());
      player?.dispose();
    };
  }, []);

  return (
    <section ref={section} id="engineering" className="section engineering defer" aria-label="Engineering">
      <div className="pin eng-pin">
        <img className="eng-poster" src="/media/engineering/poster-desktop.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" />
        <canvas ref={canvas} className={`eng-canvas${ready ? ' is-ready' : ''}`} aria-hidden="true" />
        <div className="eng-shade" aria-hidden="true" />
        <div className="eng-captions">
          {CAPTIONS.map((c, i) => (
            <div key={c.title} className="eng-cap" data-cue-host="" data-on={cap === i ? 'true' : 'false'} aria-hidden={cap === i ? undefined : 'true'}>
              <Headline text={c.title.replace(' to ', ' to\n').replace('the Dirt', '\nthe Dirt').replace('When You', 'When\nYou')} className="eng-title" />
              <Paragraph className="eng-text" delay={200}>{c.text}</Paragraph>
            </div>
          ))}
        </div>
        <p className="sr-only">A KTM 1390 Super Duke R comes apart and goes back together: trellis frame, LC8 V-twin engine, WP Apex forks, fuel tank, swingarm, exhaust, LED headlight and cast wheels.</p>
      </div>
    </section>
  );
}
