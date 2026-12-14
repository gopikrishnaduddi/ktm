import './text.css';

/** On hover of its parent (.roll-host) each letter rolls up and an identical one rolls in. */
export default function RollingLabel({ text, className = '' }) {
  return (
    <span className={`roll ${className}`}>
      <span className="sr-only">{text}</span>
      <span className="roll-in" aria-hidden="true">
        {[...text].map((ch, i) => (
          <span className="roll-ch" key={i} style={{ '--i': i }}>
            {ch === ' ' ? ' ' : ch}
          </span>
        ))}
      </span>
    </span>
  );
}
