'use client';
import { useEffect, useRef, useState } from 'react';
import { bikeById, REELS } from '@/data/site';
import { openBike } from '@/lib/open-bike';
import { lockScroll, unlockScroll } from '@/lib/scroll';
import { createStore, useStore } from '@/lib/store';
import Button from '../button/Button';
import Icon from '../button/Icon';
import Headline from '../text/Headline';

export const reelStore = createStore({ open: false, index: 0, from: null, opener: null });

/** Full-screen reel viewer that works like the apps on your phone (pseudocode 21). */
export default function ReelViewer() {
  const dlg = useRef(null);
  const card = useRef(null);
  const video = useRef(null);
  const { open, index, from } = useStore(reelStore);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [prog, setProg] = useState(0);
  const g = useRef({ press: null, holdT: 0 });
  const reel = REELS[index];
  const bike = bikeById(reel.bike);

  const go = (d) => reelStore.set((s) => ({ ...s, index: (s.index + d + REELS.length) % REELS.length }));
  const close = () => reelStore.set((s) => ({ ...s, open: false }));

  // open: real dialog, page stops behind, the video grows out of the exact card
  useEffect(() => {
    const d = dlg.current;
    if (!open) return undefined;
    d.showModal?.();
    lockScroll();
    const c = card.current;
    if (from && c && !document.documentElement.classList.contains('reduced')) {
      const r = c.getBoundingClientRect();
      const sx = from.w / r.width;
      const sy = from.h / r.height;
      c.animate(
        [
          { transform: `translate(${from.x - r.left}px, ${from.y - r.top}px) scale(${sx}, ${sy})`, borderRadius: '22px' },
          { transform: 'none', borderRadius: '28px' },
        ],
        { duration: 700, easing: 'cubic-bezier(0.16,1,0.3,1)' },
      );
    }
    return () => {
      unlockScroll();
      if (d.open) d.close();
      const op = reelStore.get().opener;
      if (op?.isConnected) op.focus({ preventScroll: true });
    };
  }, [open, from]);

  // one video element for all reels, so a phone that allowed sound once keeps allowing it
  useEffect(() => {
    const v = video.current;
    if (!open || !v) return;
    v.src = `/media/reels/${reel.id}.mp4`;
    v.muted = muted;
    setProg(0);
    setPlaying(true);
    const p = v.play();
    if (p) {
      p.catch(() => {
        // sound refused: play without sound and show the button as muted
        v.muted = true;
        setMuted(true);
        v.play().catch(() => setPlaying(false));
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, index]);

  useEffect(() => {
    const v = video.current;
    if (!v) return undefined;
    const onTime = () => setProg(v.duration ? v.currentTime / v.duration : 0);
    const onEnd = () => go(1);
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('ended', onEnd);
    return () => {
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('ended', onEnd);
    };
  }, []);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) { v.play().catch(() => {}); setPlaying(true); } else { v.pause(); setPlaying(false); }
  };
  const toggleMute = () => {
    const v = video.current;
    v.muted = !v.muted;
    setMuted(v.muted);
    if (!v.muted) v.play().catch(() => {});
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === ' ') { e.preventDefault(); toggle(); }
      else if (e.key === 'm' || e.key === 'M') toggleMute();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // gestures: tap sides to skip, middle to pause, hold to pause, swipe to skip, pull down to close
  const down = (e) => {
    if (e.target.closest('button, a')) return;
    const st = g.current;
    st.press = { x: e.clientX, y: e.clientY, t: performance.now(), mode: 'tap' };
    clearTimeout(st.holdT);
    st.holdT = setTimeout(() => {
      if (st.press && st.press.mode === 'tap') {
        st.press.mode = 'hold';
        video.current?.pause();
        setPlaying(false);
      }
    }, 220);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e) => {
    const p = g.current.press;
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.hypot(dx, dy) > 10 && p.mode === 'tap') p.mode = 'move';
    if (p.mode === 'hold' && Math.hypot(dx, dy) > 10) p.mode = 'move';
    if (p.mode === 'move' && dy > Math.abs(dx) && dy > 0) {
      p.pull = true;
      const k = Math.min(1, dy / 400);
      card.current.style.transform = `translateY(${dy}px) scale(${1 - k * 0.12})`;
    }
  };
  const up = (e) => {
    const st = g.current;
    const p = st.press;
    clearTimeout(st.holdT);
    st.press = null;
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (p.mode === 'hold') {
      video.current?.play().catch(() => {});
      setPlaying(true);
      return;
    }
    if (p.pull) {
      if (dy > 110) close();
      else card.current.animate([{ transform: card.current.style.transform }, { transform: 'none' }], { duration: 350, easing: 'cubic-bezier(0.16,1,0.3,1)' });
      card.current.style.transform = '';
      return;
    }
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
      go(dx < 0 ? 1 : -1);
      return;
    }
    if (p.mode === 'tap') {
      const r = card.current.getBoundingClientRect();
      const fx = (e.clientX - r.left) / r.width;
      if (fx < 1 / 3) go(-1);
      else if (fx > 2 / 3) go(1);
      else toggle();
    }
  };

  const seeIt = (e) => {
    const id = bike.id;
    close();
    // close first, and only when the viewer is gone open the bike
    setTimeout(() => openBike(id, e.target), 380);
  };

  const prevR = REELS[(index - 1 + REELS.length) % REELS.length];
  const nextR = REELS[(index + 1) % REELS.length];
  return (
    <dialog ref={dlg} className="viewer" aria-label={`Reel: ${reel.title}`} onCancel={(e) => { e.preventDefault(); close(); }} onClose={close}>
      <div className="viewer-glow" aria-hidden="true" style={{ backgroundImage: `url(/media/reels/${reel.id}-poster-sm.webp)` }} />
      <div className="viewer-stage">
        <button type="button" className="viewer-side viewer-side--prev" onClick={() => go(-1)} aria-label={`Previous reel: ${prevR.title}`}>
          <img src={`/media/reels/${prevR.id}-poster-sm.webp`} alt="" />
          <span className="t-head">{prevR.title}</span>
        </button>
        <div ref={card} className="viewer-card" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <video ref={video} className="viewer-video" playsInline preload="auto" poster={`/media/reels/${reel.id}-poster.webp`} />
          <div className="viewer-shade" aria-hidden="true" />
          <div className="viewer-bars" aria-hidden="true">
            {REELS.map((r, i) => (
              <span key={r.id} className="viewer-bar"><i style={{ transform: `scaleX(${i < index ? 1 : i === index ? prog : 0})` }} /></span>
            ))}
          </div>
          <div className="viewer-top">
            <span className="viewer-avatar" aria-hidden="true">KB</span>
            <span className="viewer-who"><b>KTM Bikeville</b><span>{reel.place}</span></span>
            <button type="button" className="viewer-icon" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}><Icon name={playing ? 'pause' : 'play'} /></button>
            <button type="button" className="viewer-icon" onClick={toggleMute} aria-label={muted ? 'Sound on' : 'Mute'} aria-pressed={muted}><Icon name={muted ? 'mute' : 'sound'} /></button>
            <button type="button" className="viewer-icon" onClick={close} aria-label="Close"><Icon name="close" /></button>
          </div>
          <div className="viewer-bottom" data-cue-host="" data-on={open ? 'true' : 'false'}>
            <Headline key={reel.id} as="h3" text={reel.title} className="viewer-title" interactive={false} />
            <p className="viewer-story">{reel.story}</p>
            <div className="viewer-bike">
              <span className="viewer-bike-text">
                <span className="viewer-bike-kicker">{reel.exact ? 'Filmed on' : 'Closest match'}</span>
                <b>{bike.name}</b>
                <span>{bike.priceText}</span>
              </span>
              <Button kind="orange" size="sm" cue={false} onClick={seeIt}>See it</Button>
            </div>
          </div>
        </div>
        <button type="button" className="viewer-side viewer-side--next" onClick={() => go(1)} aria-label={`Next reel: ${nextR.title}`}>
          <img src={`/media/reels/${nextR.id}-poster-sm.webp`} alt="" />
          <span className="t-head">{nextR.title}</span>
        </button>
      </div>
      <p className="viewer-keys">Arrow keys to skip. Space to pause. Esc to close.</p>
    </dialog>
  );
}
