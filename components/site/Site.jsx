'use client';
import { useEffect } from 'react';
import { initScroll, scrollTo } from '@/lib/scroll';
import { isTouch, reducedMotion } from '@/lib/env';
import Header from '../header/Header';
import Hero from '../hero/Hero';
import Preloader from '../preloader/Preloader';
import Bikes from '../bikes/Bikes';
import Riders from '../riders/Riders';
import OffersBand from '../offers/OffersBand';
import Types from '../types/Types';
import Engineering from '../engineering/Engineering';
import Blogs from '../blogs/Blogs';
import Trade from '../trade/Trade';
import Footer from '../footer/Footer';
import CartPanel from '../cart/CartPanel';
import Slats from './Slats';
import { watchSleep } from '@/lib/sleep';

export default function Site() {
  useEffect(() => {
    // the inline script sets these before paint; set them again in case anything re-rendered <html>
    const de = document.documentElement;
    de.classList.add('js');
    if (isTouch()) de.classList.add('touch');
    if (reducedMotion()) de.classList.add('reduced');
    initScroll();
    document.querySelectorAll('section, footer').forEach((el) => watchSleep(el));
    // a hook for the automated checks in scripts/: jump without smoothing
    window.__jump = (y) => scrollTo(y, { immediate: true });
  }, []);
  return (
    <>
      <a className="skip" href="#bikes">Skip to the bikes</a>
      <Preloader />
      <Header />
      <main id="main">
        <Hero />
        <Bikes />
        <div className="seam">
          <Riders />
          <OffersBand />
          <Types />
        </div>
        <Engineering />
        <Blogs />
        <Trade />
      </main>
      <Footer />
      <CartPanel />
      <Slats />
    </>
  );
}
