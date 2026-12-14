'use client';
import { useEffect, useRef, useState } from 'react';
import { bikeById, FINISHES, LOOKS, rupees } from '@/data/site';
import { cart, cartKey, cartStore } from '@/lib/cart';
import { configStore, useStore } from '@/lib/store';
import Button from '../button/Button';
import Icon from '../button/Icon';
import Headline from '../text/Headline';
import Odometer from '../text/Odometer';
import RollingLabel from '../text/RollingLabel';

export default function ConfigPanel({ onClose }) {
  const ref = useRef(null);
  const open = useStore(configStore, (s) => s.open);
  const finishSel = useStore(configStore, (s) => s.finish);
  const look = useStore(configStore, (s) => s.look);
  const items = useStore(cartStore, (s) => s.items);
  const [shown, setShown] = useState(null);

  useEffect(() => {
    if (open) setShown(open);
  }, [open]);

  // Escape listens all the time and asks the store, so a key pressed the moment the panel
  // opens is never lost between the panel appearing and an effect catching up.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && configStore.get().open && !cartStore.get().open) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(() => ref.current?.querySelector('.cfg-back')?.focus({ preventScroll: true }), 60);
    return () => clearTimeout(t);
  }, [open]);

  const bike = bikeById(open || shown);
  if (!bike) return <aside className="cfg" data-open="false" aria-hidden="true" />;
  const finish = finishSel || bike.photoFinish;
  const f = FINISHES.find((v) => v.id === finish) || FINISHES[0];
  const inCart = items.some((i) => i.key === cartKey(bike.id, finish));

  return (
    <aside
      ref={ref}
      className="cfg"
      data-open={open ? 'true' : 'false'}
      aria-hidden={open ? undefined : 'true'}
      aria-label={`${bike.name} configurator`}
      inert={open ? undefined : true}
    >
      <button type="button" className="cfg-back roll-host" onClick={onClose}>
        <span className="cfg-back-arrows" aria-hidden="true">
          <Icon name="arrow-left" size={18} className="cfg-a1" />
          <Icon name="arrow-left" size={18} className="cfg-a2" />
        </span>
        <RollingLabel text="Back to all bikes" />
      </button>
      <div className="cfg-body" data-cue-host="" data-on={open ? 'true' : 'false'}>
        <Headline as="h2" text={bike.name} className="cfg-name" />
        <p className="cfg-price">
          <Odometer value={bike.price} format={rupees} cue={false} label={bike.priceText} />
        </p>
        <div className="cfg-group">
          <p className="cfg-label" id="cfg-finish-label">
            <span>Finish</span>
            <span className="cfg-label-val">{f.name}</span>
          </p>
          <div className="cfg-swatches" role="radiogroup" aria-labelledby="cfg-finish-label">
            {FINISHES.map((v) => (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={v.id === finish}
                aria-label={v.name}
                className="cfg-swatch"
                style={{ '--c': v.swatch }}
                onClick={() => configStore.set({ finish: v.id })}
              />
            ))}
          </div>
        </div>
        <div className="cfg-group">
          <p className="cfg-label" id="cfg-look-label"><span>Lighting</span></p>
          <div className="cfg-looks" role="radiogroup" aria-labelledby="cfg-look-label">
            {LOOKS.map((l) => (
              <button key={l.id} type="button" role="radio" aria-checked={l.id === look} onClick={() => configStore.set({ look: l.id })}>
                {l.name}
              </button>
            ))}
          </div>
        </div>
        <dl className="cfg-specs">
          {bike.specs.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="cfg-actions">
          <Button kind="orange" icon={inCart ? 'arrow' : 'plus'} cue={false} onClick={() => (inCart ? cart.open() : cart.add(bike.id, finish))}>
            {inCart ? 'View cart' : 'Add to cart'}
          </Button>
          <p className="cfg-hint">Drag the bike to look around it.</p>
        </div>
      </div>
    </aside>
  );
}
