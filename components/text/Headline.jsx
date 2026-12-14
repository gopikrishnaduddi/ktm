'use client';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { watchCue } from '@/lib/cue';
import { registerHeadline, restStretch } from './headline-engine';
import './text.css';

/**
 * Headline: every letter its own element inside a word masked at the bottom.
 * Letters climb in on entrance; the LAST word runs narrow to wide at rest; letters open
 * under the cursor while the rest of the word squeezes by the same amount.
 * `text` may contain "\n" for a forced line break.
 */
const Headline = forwardRef(function Headline(
  { text, as: Tag = 'h2', className = '', stretchLast = true, interactive = true, passOnEnter = false, onEntered, id, style },
  outer,
) {
  const ref = useRef(null);
  const api = useRef(null);

  useImperativeHandle(outer, () => ({
    el: ref.current,
    pass: () => api.current?.pass(),
    play: () => ref.current?.classList.add('is-in'),
  }));

  useEffect(() => {
    const el = ref.current;
    api.current = registerHeadline(el, { interactive });
    let t = 0;
    const stop = watchCue(
      el,
      () => {
        el.classList.remove('is-reset');
        el.classList.add('is-in');
        const total = 950 + el.querySelectorAll('.hl-ch').length * 26;
        clearTimeout(t);
        t = setTimeout(() => {
          if (passOnEnter) api.current?.pass();
          onEntered?.();
        }, Math.min(total, 1400));
      },
      () => {
        el.classList.add('is-reset');
        el.classList.remove('is-in');
      },
    );
    return () => {
      stop();
      clearTimeout(t);
      api.current?.dispose();
    };
  }, [text, interactive, passOnEnter, onEntered]);

  const lines = text.split('\n');
  const allWords = lines.flatMap((l) => l.split(' ').filter(Boolean));
  const lastWordIndex = allWords.length - 1;
  let wi = 0;
  let ci = 0;
  return (
    <Tag ref={ref} id={id} className={`hl t-head ${className}`} aria-label={text.replace(/\n/g, ' ')} style={style}>
      {lines.map((line, li) => (
        <span className="hl-line" key={li}>
          {line.split(' ').filter(Boolean).map((word, k, arr) => {
            const isLast = stretchLast && wi === lastWordIndex && allWords.length > 1;
            const wordIndex = wi++;
            const chars = [...word];
            return (
              <span key={k}>
                <span className="hl-word" aria-hidden="true" style={{ '--wi': wordIndex }}>
                  <span className="hl-wi">
                    {chars.map((ch, j) => {
                      const rest = isLast ? restStretch(j, chars.length) : null;
                      const i = ci++;
                      return (
                        <span className="hl-ch" key={j} style={{ '--i': i }}>
                          <span className="hl-g" data-rest={rest ?? undefined} style={rest ? { fontStretch: `${rest.toFixed(1)}%` } : undefined}>
                            {ch}
                          </span>
                        </span>
                      );
                    })}
                  </span>
                </span>
                {k < arr.length - 1 ? ' ' : null}
              </span>
            );
          })}
        </span>
      ))}
    </Tag>
  );
});

export default Headline;
