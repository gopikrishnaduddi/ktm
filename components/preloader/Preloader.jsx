'use client';
import { useEffect, useRef, useState } from 'react';
import { reducedMotion } from '@/lib/env';
import { lockScroll, refreshScroll, unlockScroll } from '@/lib/scroll';
import { introStore } from '@/lib/store';
import './preloader.css';

const idle = (timeout = 400) =>
  new Promise((res) => {
    if ('requestIdleCallback' in window) requestIdleCallback(() => res(), { timeout });
    else setTimeout(res, 16);
  });

/** Lay out the sections below the hero one at a time, each in an idle moment. */
async function layoutDeferred(urgent) {
  const els = [...document.querySelectorAll('.defer')];
  for (const el of els) {
    if (!urgent.value) await idle();
    else await new Promise((r) => requestAnimationFrame(r));
    el.classList.remove('defer');
    void el.offsetHeight;
  }
  refreshScroll();
}

export default function Preloader() {
  const ref = useRef(null);
  const [state, setState] = useState('on');

  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.scrollTo(0, 0);
    lockScroll();
    const video = ref.current.querySelector('video');
    const urgent = { value: false };
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      urgent.value = true;
      setState('leaving');
      unlockScroll();
      introStore.set({ showing: false });
      setTimeout(() => setState('gone'), 650);
    };
    layoutDeferred(urgent);
    if (reducedMotion()) {
      const t = setTimeout(finish, 250);
      return () => { clearTimeout(t); if (!done) { done = true; unlockScroll(); } };
    }
    video.playbackRate = 1;
    const p = video.play();
    if (p) p.catch(() => {});
    video.addEventListener('ended', finish);
    video.addEventListener('error', finish);
    // never hold the page back: skip if not running after 1.4 s, gone after 3.2 s whatever happens
    const t1 = setTimeout(() => {
      if (video.paused || video.currentTime < 0.05) finish();
    }, 1400);
    const t2 = setTimeout(finish, 3200);
    return () => {
      if (!done) { done = true; unlockScroll(); }
      clearTimeout(t1);
      clearTimeout(t2);
      video.removeEventListener('ended', finish);
      video.removeEventListener('error', finish);
    };
  }, []);

  if (state === 'gone') return null;
  return (
    <div ref={ref} className={`pre pre--${state}`} aria-hidden="true">
      <video className="pre-film" muted playsInline preload="auto" poster="/media/logo/logo-poster.webp" disablePictureInPicture>
        <source src="/media/logo/logo.webm" type="video/webm" />
        <source src="/media/logo/logo.mp4" type="video/mp4" />
      </video>
    </div>
  );
}
