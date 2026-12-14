'use client';
import { forwardRef } from 'react';
import Icon from './Icon';
import './button.css';

/** Round button that fills from the side the cursor came in. move: left | right | turn | none */
const IconButton = forwardRef(function IconButton(
  { icon, label, onClick, move = 'none', kind = 'dark', className = '', size = 'md', pressed, ...rest },
  ref,
) {
  const enter = (e) => {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy) || 1;
    el.style.setProperty('--fx', `${50 + (dx / d) * 50}%`);
    el.style.setProperty('--fy', `${50 + (dy / d) * 50}%`);
  };
  return (
    <button
      ref={ref}
      type="button"
      className={`ibtn ibtn--${kind} ibtn--${size} ibtn-move-${move} ${className}`}
      aria-label={label}
      aria-pressed={pressed}
      onPointerEnter={enter}
      onClick={onClick}
      {...rest}
    >
      <span className="ibtn-fill" aria-hidden="true" />
      <Icon name={icon} size={size === 'sm' ? 16 : 20} />
    </button>
  );
});

export default IconButton;
