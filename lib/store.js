import { useSyncExternalStore } from 'react';

/** A tiny shared store: get, set, subscribe. No library. */
export function createStore(initial) {
  let state = initial;
  const listeners = new Set();
  return {
    get: () => state,
    set(patch) {
      const next = typeof patch === 'function' ? patch(state) : { ...state, ...patch };
      if (next === state) return;
      state = next;
      listeners.forEach((l) => l(state));
    },
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

export function useStore(store, select = (s) => s) {
  return useSyncExternalStore(
    store.subscribe,
    () => select(store.get()),
    () => select(store.get()),
  );
}

// ------------------------------------------------------------------ app-wide stores
/** preloader: is the intro still on screen */
export const introStore = createStore({ showing: true });

export function onIntroDone(fn) {
  if (!introStore.get().showing) {
    fn();
    return () => {};
  }
  return introStore.subscribe((s) => {
    if (!s.showing) fn();
  });
}

/** the configurator: which bike is open, its finish and lighting look */
export const configStore = createStore({ open: null, finish: null, look: 'studio', instant: false });

/** overlays that lock the page (menus, dialogs) */
export const lockStore = createStore({ count: 0 });
