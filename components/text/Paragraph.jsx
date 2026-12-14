'use client';
import { useEffect, useRef } from 'react';
import { watchCue } from '@/lib/cue';
import './text.css';

/** The words arrive one after the other, orange and leaning, and cool down. */
export default function Paragraph({ children, as: Tag = 'p', className = '', delay = 0 }) {
  const ref = useRef(null);
  const text = typeof children === 'string' ? children : String(children ?? '');
  useEffect(() => {
    const el = ref.current;
    return watchCue(
      el,
      () => {
        el.classList.remove('is-reset');
        el.classList.add('is-in');
      },
      () => {
        el.classList.add('is-reset');
        el.classList.remove('is-in');
      },
    );
  }, [text]);
  const words = text.split(' ');
  return (
    <Tag ref={ref} className={`para ${className}`} style={{ '--d': `${delay}ms` }}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="para-words">
        {words.map((w, i) => (
          <span key={i}>
            <span className="pw" style={{ '--i': i }}>{w}</span>
            {i < words.length - 1 ? ' ' : null}
          </span>
        ))}
      </span>
    </Tag>
  );
}
