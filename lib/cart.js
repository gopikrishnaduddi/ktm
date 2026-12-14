// Cart store (pseudocode 23): one entry is a bike in one finish.
import { createStore } from './store';

export const cartStore = createStore({ items: [], open: false });

export const cartKey = (bike, finish) => `${bike}|${finish}`;

export const cart = {
  add(bike, finish) {
    const key = cartKey(bike, finish);
    cartStore.set((s) => (s.items.some((i) => i.key === key) ? s : { ...s, items: [...s.items, { key, bike, finish }] }));
  },
  remove(key) {
    cartStore.set((s) => ({ ...s, items: s.items.filter((i) => i.key !== key) }));
  },
  has(bike, finish) {
    return cartStore.get().items.some((i) => i.key === cartKey(bike, finish));
  },
  open() { cartStore.set({ open: true }); },
  close() { cartStore.set({ open: false }); },
  toggle() { cartStore.set((s) => ({ ...s, open: !s.open })); },
};
