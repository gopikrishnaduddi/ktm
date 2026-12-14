'use client';
import { slatsStore } from '@/lib/open-bike';
import { useStore } from '@/lib/store';
import './slats.css';

/** Five orange slats that cover a jump across the page. */
export default function Slats() {
  const phase = useStore(slatsStore, (s) => s.phase);
  return (
    <div className="slats" data-phase={phase} aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => <span key={i} style={{ '--i': i }} />)}
    </div>
  );
}
