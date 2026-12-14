// Film that plays with the scroll (prompt 8, pseudocode 7). Used by the hero and engineering.
import gsap from 'gsap';
import { ease, isTouch } from './env';

const STEPS = [16, 8, 4, 2, 1];
const KEEP = 20;
const DECODE_AT_ONCE = 3;
const DOWNLOADS_AT_ONCE = 4;

let worker = null;
let workerOk = true;
const waiting = new Map();
let nextId = 1;

function decode(blob) {
  if (typeof Worker !== 'undefined' && workerOk) {
    try {
      if (!worker) {
        worker = new Worker('/workers/decode.js');
        worker.onmessage = (e) => {
          const cb = waiting.get(e.data.id);
          waiting.delete(e.data.id);
          if (cb) cb(e.data.bmp || null);
        };
        worker.onerror = () => { workerOk = false; };
      }
      const id = nextId++;
      return new Promise((res) => {
        waiting.set(id, res);
        worker.postMessage({ id, blob });
      });
    } catch {
      workerOk = false;
    }
  }
  return createImageBitmap(blob).catch(() => null);
}

/** Which set of pictures suits this screen. */
export function chooseSet({ tall = false, phoneWidth = 960 } = {}) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const touch = isTouch();
  const phone = Math.min(w, h) < 600 || (touch && w < 700);
  if (phone) {
    if (tall && h > w) return { dir: 'tall', count: 150, stride: 1, w: 540, h: 960 };
    return { dir: 'phone', count: 150, stride: 1, w: phoneWidth, h: (phoneWidth * 9) / 16 };
  }
  if (touch) return { dir: 'desktop', count: 150, stride: 2, w: 1920, h: 1080 }; // tablets: every second frame
  return { dir: 'desktop', count: 300, stride: 1, w: 1920, h: 1080 };
}

export class FramePlayer {
  constructor({ canvas, base, tall = false, phoneWidth = 960, draw = null, onReady = null }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    this.base = base;
    this.opts = { tall, phoneWidth };
    this.customDraw = draw;
    this.onReady = onReady;
    this.touch = isTouch();
    this.position = 0;
    this.goal = 0;
    this.dirOfTravel = 1;
    this.progress = 0;
    this.near = false;
    this.drawn = -1;
    this.dirty = true;
    this.ready = false;
    this.disposed = false;
    const c = navigator.connection;
    this.minStep = c && (c.saveData || /(^|-)2g|3g/.test(c.effectiveType || '')) ? 4 : 1;
    this.pick();
    this.resize();
    this.tick = this.tick.bind(this);
    gsap.ticker.add(this.tick);
  }

  pick() {
    const set = chooseSet(this.opts);
    if (this.set && set.dir === this.set.dir && set.stride === this.set.stride) return;
    this.releaseAll();
    this.set = set;
    this.count = set.count;
    this.urls = Array.from({ length: set.count }, (_, i) => `${this.base}/${set.dir}/${String(i * set.stride + 1).padStart(4, '0')}.webp`);
    this.blobs = new Map();
    this.bitmaps = new Map();
    this.decoding = new Set();
    this.inflight = 0;
    this.queue = [];
    const seen = new Set();
    for (const s of STEPS) {
      if (s < this.minStep) break;
      for (let i = 0; i < this.count; i += s) if (!seen.has(i)) { seen.add(i); this.queue.push(i); }
    }
    this.position = this.goal = this.progress * (this.count - 1);
    this.drawn = -1;
    this.pump();
  }

  releaseAll() {
    this.bitmaps?.forEach((b) => b.close?.());
    this.bitmaps?.clear();
  }

  resize() {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.drawn = -1;
    }
    this.pick();
  }

  setNear(near) {
    if (near === this.near) return;
    this.near = near;
    if (near) {
      this.pump();
      this.plan();
    } else {
      // more than a screen away: give the pictures back and pause the downloads
      this.releaseAll();
      this.drawn = -1;
    }
  }

  setProgress(p) {
    this.progress = p;
    const g = p * (this.count - 1);
    if (g !== this.goal) this.dirOfTravel = g > this.goal ? 1 : -1;
    this.goal = g;
    if (!this.touch || Math.abs(this.goal - this.position) > this.count / 3) this.position = this.goal;
    this.plan();
  }

  allowed(i) {
    if (!this.near) return i % 8 === 0;
    return true;
  }

  pump() {
    if (this.disposed) return;
    while (this.inflight < DOWNLOADS_AT_ONCE) {
      const k = this.queue.findIndex((i) => this.allowed(i));
      if (k < 0) return;
      const i = this.queue.splice(k, 1)[0];
      const set = this.set;
      this.inflight++;
      fetch(this.urls[i])
        .then((r) => (r.ok ? r.blob() : null))
        .catch(() => null)
        .then((blob) => {
          if (set !== this.set || this.disposed) return;
          this.inflight--;
          if (blob) this.blobs.set(i, blob);
          this.plan();
          this.pump();
        });
    }
  }

  plan() {
    if (!this.near || this.disposed) return;
    const pos = this.position;
    const dir = this.dirOfTravel;
    const score = (i) => {
      const d = (i - pos) * dir;
      return d >= 0 ? d : -d * 2;
    };
    const have = [...this.blobs.keys()].sort((a, b) => score(a) - score(b));
    const wanted = new Set(have.slice(0, KEEP));
    for (const [i, bmp] of this.bitmaps) {
      if (!wanted.has(i)) {
        bmp.close?.();
        this.bitmaps.delete(i);
      }
    }
    for (const i of wanted) {
      if (this.decoding.size >= DECODE_AT_ONCE) break;
      if (this.bitmaps.has(i) || this.decoding.has(i)) continue;
      this.decoding.add(i);
      const set = this.set;
      decode(this.blobs.get(i)).then((bmp) => {
        if (set !== this.set || this.disposed) { bmp?.close?.(); return; }
        this.decoding.delete(i);
        if (bmp) {
          if (this.near) this.bitmaps.set(i, bmp);
          else bmp.close?.();
        }
        this.dirty = true;
        this.plan();
      });
    }
  }

  nearest() {
    const c = Math.round(this.position);
    for (let o = 0; o < this.count; o++) {
      if (this.bitmaps.has(c + o)) return c + o;
      if (this.bitmaps.has(c - o)) return c - o;
    }
    return -1;
  }

  tick(_t, deltaMs) {
    if (!this.near || this.disposed) return;
    const dt = Math.min(0.05, (deltaMs || 16) / 1000);
    if (this.touch && this.position !== this.goal) {
      this.position += (this.goal - this.position) * ease(13, dt);
      if (Math.abs(this.goal - this.position) < 0.01) this.position = this.goal;
      this.plan();
    }
    const i = this.nearest();
    if (i < 0) return;
    if (i === this.drawn && !this.dirty && !this.customDraw) return;
    this.dirty = false;
    this.drawn = i;
    const bmp = this.bitmaps.get(i);
    const { width: cw, height: ch } = this.canvas;
    if (this.customDraw) {
      this.customDraw(this.ctx, bmp, cw, ch, this.progress);
    } else {
      const s = Math.max(cw / bmp.width, ch / bmp.height);
      const w = bmp.width * s;
      const h = bmp.height * s;
      this.ctx.drawImage(bmp, (cw - w) / 2, (ch - h) / 2, w, h);
    }
    if (!this.ready) {
      this.ready = true;
      this.onReady?.();
    }
  }

  dispose() {
    this.disposed = true;
    gsap.ticker.remove(this.tick);
    this.releaseAll();
  }
}
