'use client';
import { useEffect, useRef, useState } from 'react';
import { watchCue } from '@/lib/cue';
import './text.css';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * Every number on the site. Each digit is a drum of 0 to 9 that spins to its value.
 * `format` turns the number into the text shown (grouping, currency, suffix).
 */
export default function Odometer({ value, format = (v) => String(v), className = '', cue = true, label }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(cue ? null : value);
  const live = useRef(!cue);

  useEffect(() => {
    if (!cue) return;
    return watchCue(ref.current, () => {
      live.current = true;
      setShown(value);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cue]);

  useEffect(() => {
    if (live.current) setShown(value);
  }, [value]);

  const target = format(value);
  // before the entrance, every digit stands at 0 but the shape of the number is already right
  const text = shown == null ? target.replace(/\d/g, '0') : format(shown);
  const chars = [...text];
  return (
    <span ref={ref} className={`odo ${className}`}>
      <span className="sr-only">{label ?? target}</span>
      <span className="odo-in" aria-hidden="true">
        {chars.map((ch, i) => {
          const key = chars.length - i; // keyed from the right, so changing lengths roll in place
          if (!/\d/.test(ch)) {
            return <span className="odo-c" key={`c${key}`}>{ch}</span>;
          }
          const d = +ch;
          return (
            <span className="odo-d" key={`d${key}`} style={{ '--n': d, '--k': i }}>
              <span className="odo-strip">
                {DIGITS.map((n) => <span key={n}>{n}</span>)}
              </span>
              <span className="odo-sizer">0</span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
