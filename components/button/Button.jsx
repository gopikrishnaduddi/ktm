'use client';
import { forwardRef, useEffect, useRef } from 'react';
import { isTouch } from '@/lib/env';
import { watchCue } from '@/lib/cue';
import RollingLabel from '../text/RollingLabel';
import Icon from './Icon';
import './button.css';

/**
 * One Button for the whole site: a pill with a round disc at its end, like a wheel,
 * holding an arrow. kinds: orange | outline | dark | light
 */
const Button = forwardRef(function Button(
  { children, kind = 'orange', href, onClick, icon = 'arrow', halo = false, className = '', size = 'md', cue = true, type = 'button', ...rest },
  outer,
) {
  const ref = useRef(null);
  const setRef = (el) => {
    ref.current = el;
    if (typeof outer === 'function') outer(el);
    else if (outer) outer.current = el;
  };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const enter = () => {
      el.style.setProperty('--w', `${el.offsetWidth}px`);
      void el.offsetWidth;
      el.classList.add('is-in');
    };
    const stopCue = cue ? watchCue(el, enter) : (enter(), () => {});
    if (isTouch()) return stopCue;
    let raf = 0;
    let tx = 0;
    let ty = 0;
    const move = (e) => {
      const r = el.getBoundingClientRect();
      tx = e.clientX - (r.left + r.width / 2);
      ty = e.clientY - (r.top + r.height / 2);
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const apply = () => {
      raf = 0;
      const k = (v, s, m) => Math.max(-m, Math.min(m, v * s));
      el.style.setProperty('--mx', `${k(tx, 0.22, 9)}px`);
      el.style.setProperty('--my', `${k(ty, 0.22, 9)}px`);
      el.style.setProperty('--ax', `${k(tx, 0.34, 14)}px`);
      el.style.setProperty('--ay', `${k(ty, 0.34, 14)}px`);
    };
    const leave = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      ['--mx', '--my', '--ax', '--ay'].forEach((p) => el.style.setProperty(p, '0px'));
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      stopCue();
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      cancelAnimationFrame(raf);
    };
  }, [cue]);

  const ripple = (e) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const s = document.createElement('span');
    s.className = 'btn-ripple';
    const x = (e.clientX ?? r.left + r.width / 2) - r.left;
    const y = (e.clientY ?? r.top + r.height / 2) - r.top;
    s.style.left = `${x}px`;
    s.style.top = `${y}px`;
    el.querySelector('.btn-body')?.appendChild(s);
    s.animate([{ transform: 'translate(-50%,-50%) scale(0)', opacity: 0.45 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 }], { duration: 650, easing: 'cubic-bezier(0.16,1,0.3,1)' }).onfinish = () => s.remove();
    el.classList.remove('is-shock');
    void el.offsetWidth;
    el.classList.add('is-shock');
  };

  const content = (
    <>
      <span className="btn-body">
        <span className="btn-flood" aria-hidden="true" />
        <span className="btn-label">
          <RollingLabel text={typeof children === 'string' ? children : ''} />
        </span>
        <span className="btn-wheel" aria-hidden="true">
          <span className="btn-arrows">
            <Icon name={icon} size={18} className="btn-a1" />
            <Icon name={icon} size={18} className="btn-a2" />
          </span>
        </span>
      </span>
      {halo ? <span className="btn-halo loop" aria-hidden="true" /> : null}
      <span className="btn-ring" aria-hidden="true" />
    </>
  );
  const cls = `btn btn--${kind} btn--${size} roll-host ${className}`;
  if (href) {
    return (
      <a ref={setRef} className={cls} href={href} onClick={(e) => { ripple(e); onClick?.(e); }} {...rest}>
        {content}
      </a>
    );
  }
  return (
    <button ref={setRef} type={type} className={cls} onClick={(e) => { ripple(e); onClick?.(e); }} {...rest}>
      {content}
    </button>
  );
});

export default Button;
