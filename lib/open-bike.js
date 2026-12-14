// Opening a bike from anywhere (pseudocode 15): header menu, gallery, doors, reels, cart.
import { scrollTo } from './scroll';
import { configStore, createStore } from './store';

export const slatsStore = createStore({ phase: 'idle' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let busy = false;

function showroomPinned() {
  const s = document.getElementById('bikes');
  if (!s) return false;
  const r = s.getBoundingClientRect();
  return r.top <= 2 && r.bottom >= window.innerHeight - 2;
}

export async function openBike(id, opener, { finish = null } = {}) {
  if (busy) return;
  const back = opener || (typeof document !== 'undefined' ? document.activeElement : null);
  if (showroomPinned()) {
    configStore.set({ open: id, finish, look: 'studio', instant: false, opener: back });
    return;
  }
  busy = true;
  const reduced = document.documentElement.classList.contains('reduced');
  slatsStore.set({ phase: 'in' });
  await wait(reduced ? 0 : 560);
  const s = document.getElementById('bikes');
  if (s) scrollTo(s.offsetTop + window.innerHeight * 0.35, { immediate: true });
  configStore.set({ open: id, finish, look: 'studio', instant: true, opener: back });
  await wait(reduced ? 0 : 160);
  slatsStore.set({ phase: 'out' });
  await wait(reduced ? 0 : 620);
  slatsStore.set({ phase: 'idle' });
  busy = false;
}

export function closeBike() {
  const { opener } = configStore.get();
  configStore.set({ open: null, instant: false });
  if (opener && opener.isConnected) setTimeout(() => opener.focus?.({ preventScroll: true }), 50);
}
