'use client';
import { useEffect, useRef } from 'react';
import { bikeById, FINISHES, rupees } from '@/data/site';
import { cart, cartStore } from '@/lib/cart';
import { openBike } from '@/lib/open-bike';
import { lockScroll, unlockScroll } from '@/lib/scroll';
import { configStore, useStore } from '@/lib/store';
import Button from '../button/Button';
import IconButton from '../button/IconButton';
import Odometer from '../text/Odometer';
import './cart.css';

/** A panel from the right, in a real dialog element. */
export default function CartPanel() {
  const ref = useRef(null);
  const opener = useRef(null);
  const { items, open } = useStore(cartStore);
  const total = items.reduce((s, i) => s + (bikeById(i.bike)?.price || 0), 0);

  useEffect(() => {
    const d = ref.current;
    if (!open) return undefined;
    opener.current = document.activeElement;
    d.showModal?.();
    lockScroll();
    return () => {
      unlockScroll();
      d.classList.add('is-closing');
      setTimeout(() => {
        d.classList.remove('is-closing');
        if (d.open) d.close();
      }, 380);
      if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    };
  }, [open]);

  const edit = (it, e) => {
    cart.close();
    setTimeout(() => {
      if (configStore.get().open) configStore.set({ open: it.bike, finish: it.finish, look: 'studio' });
      else openBike(it.bike, e?.target, { finish: it.finish });
    }, 300);
  };
  const toBikes = () => {
    cart.close();
    if (configStore.get().open) return;
    setTimeout(() => document.getElementById('bikes')?.scrollIntoView({ behavior: 'smooth' }), 300);
  };

  return (
    <dialog ref={ref} className="cart" aria-label="Your cart" onCancel={(e) => { e.preventDefault(); cart.close(); }} onClick={(e) => { if (e.target === ref.current) cart.close(); }}>
      <div className="cart-panel">
        <header className="cart-head">
          <h2 className="t-head">Your cart</h2>
          <IconButton icon="close" label="Close cart" move="turn" kind="light" onClick={() => cart.close()} />
        </header>
        {items.length === 0 ? (
          <div className="cart-empty">
            <p>Nothing here yet. Pick a bike, choose its finish and add it.</p>
            <Button kind="orange" cue={false} onClick={toBikes}>See the bikes</Button>
          </div>
        ) : (
          <ul className="cart-list">
            {items.map((it) => {
              const b = bikeById(it.bike);
              const f = FINISHES.find((v) => v.id === it.finish);
              return (
                <li key={it.key} className="cart-item">
                  <img src={b.photoSmall} alt="" width="140" height="94" />
                  <div className="cart-item-text">
                    <b>{b.name}</b>
                    <span className="cart-finish"><i style={{ background: f?.swatch }} />{f?.name}</span>
                    <span className="cart-price">{b.priceText}</span>
                  </div>
                  <div className="cart-actions">
                    <button type="button" onClick={(e) => edit(it, e)}>Edit</button>
                    <button type="button" onClick={() => cart.remove(it.key)}>Remove</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <footer className="cart-foot">
          <span>Total</span>
          <b className="cart-total"><Odometer value={total} format={rupees} cue={false} /></b>
        </footer>
      </div>
    </dialog>
  );
}
