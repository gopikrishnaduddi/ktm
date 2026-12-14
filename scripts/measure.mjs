// Speed numbers on a slowed-down phone profile (prompt 26).
//
//   npm run build && npm start            (in another terminal)
//   node scripts/measure.mjs [--url http://localhost:3000] [--cpu 4] [--laptop]
//
// Reports: first picture on screen, intro gone, data for a full visit (scrolling the whole
// page), the longest freeze (long task) and the share of late frames (> 25 ms) while scrolling.
import { chromium } from 'playwright';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const URL = arg('url', 'http://localhost:3000/');
const CPU = +arg('cpu', '4');
const laptop = argv.includes('--laptop');

// Chrome draws with the graphics chip; SOFTWARE_GL=1 forces software drawing (frame numbers then mean little).
const GL_ARGS = ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(process.env.SOFTWARE_GL ? ['--use-angle=swiftshader'] : [])];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: GL_ARGS });
const ctx = await browser.newContext(laptop ? { viewport: { width: 1440, height: 900 } } : { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Network.enable');
let bytes = 0;
cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength || 0; });
if (!laptop) {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  // a fast 4G line
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 });
}
await page.addInitScript(() => {
  window.__m = { fcp: 0, longest: 0, frames: [] };
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.name === 'first-contentful-paint') window.__m.fcp = e.startTime; })).observe({ type: 'paint', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__m.longest = Math.max(window.__m.longest, e.duration); })).observe({ type: 'longtask', buffered: true });
});
const t0 = Date.now();
await page.goto(URL, { waitUntil: 'load' });
await page.waitForFunction(() => !document.querySelector('.pre') || getComputedStyle(document.querySelector('.pre')).visibility === 'hidden', null, { timeout: 20000 });
const introGone = Date.now() - t0;
// scroll the whole page like a visitor, a screen at a time, and record frame times
await page.evaluate(async () => {
  const frames = [];
  let last = performance.now();
  let on = true;
  const loop = (t) => { frames.push(t - last); last = t; if (on) requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  const H = document.documentElement.scrollHeight - innerHeight;
  for (let y = 0; y <= H; y += innerHeight * 0.25) {
    window.scrollTo(0, y);
    await new Promise((r) => setTimeout(r, 140));
  }
  on = false;
  window.__m.frames = frames.slice(2);
});
await page.waitForTimeout(1500);
const m = await page.evaluate(() => window.__m);
const late = m.frames.filter((f) => f > 25).length / Math.max(1, m.frames.length);
console.log(`profile:                 ${laptop ? 'laptop' : `phone, CPU x${CPU}, fast 4G`}`);
console.log(`first picture on screen: ${(m.fcp / 1000).toFixed(2)} s`);
console.log(`intro gone, page usable: ${(introGone / 1000).toFixed(2)} s`);
console.log(`data for a full visit:   ${(bytes / 1e6).toFixed(1)} MB`);
console.log(`longest freeze:          ${Math.round(m.longest)} ms`);
console.log(`frames that came late:   ${(late * 100).toFixed(1)} % of ${m.frames.length}`);
await browser.close();
