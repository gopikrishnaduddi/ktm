// Opens the site at every screen size, measures every section and reports any that is
// taller than the screen or wider than the page (prompt 25).
//
//   npm run build && npm start            (in another terminal)
//   node scripts/check-fit.mjs [--url http://localhost:3000] [--shots out/fit] [--only 390x844]
//
// Uses Playwright's Chromium; set CHROME_PATH to use an installed Chrome instead.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]?.startsWith('--') ? true : all[i + 1] ?? true]] : a), []));
const URL = args.url || 'http://localhost:3000/';
const SHOTS = args.shots && args.shots !== true ? args.shots : null;

export const SIZES = [
  // phones upright
  [320, 568], [360, 640], [360, 780], [375, 667], [390, 844], [393, 852], [412, 915], [430, 932],
  // tablets
  [768, 1024], [820, 1180], [1024, 1366], [1024, 768], [1180, 820],
  // laptops
  [1280, 720], [1366, 768], [1440, 900], [1536, 864], [1920, 1080],
  // phones on their side
  [667, 375], [844, 390], [932, 430],
];

const SECTIONS = ['home', 'bikes', 'riders', 'types', 'engineering', 'blogs', 'trade', 'contact'];

async function checkSize(browser, [w, h]) {
  const touch = Math.min(w, h) < 900 && !(w >= 1180 && h >= 720);
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch && w < 1000, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // a slow machine can miss the load event once after many runs: try a second time
  for (let attempt = 0; ; attempt++) {
    try { await page.goto(URL, { waitUntil: 'load', timeout: 60000 }); break; } catch (e) { if (attempt >= 1) throw e; }
  }
  await page.waitForTimeout(3800);
  const problems = [];
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (sideways > 1) problems.push(`page is ${sideways}px wider than the screen`);
  for (const id of SECTIONS) {
    await page.evaluate((sid) => {
      const s = document.getElementById(sid);
      const y = s.getBoundingClientRect().top + window.scrollY;
      const range = Math.max(0, s.offsetHeight - window.innerHeight);
      // pinned sections: look half way through; others: at their top
      (window.__jump || window.scrollTo)(y + (range ? range * 0.5 : 0), 0);
    }, id);
    await page.waitForTimeout(700);
    const res = await page.evaluate((sid) => {
      const s = document.getElementById(sid);
      const pin = s.querySelector(':scope > .pin');
      const box = (pin || s).getBoundingClientRect();
      const out = [];
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      if (!pin && s.offsetHeight > vh + 1) out.push(`section is ${s.offsetHeight - vh}px taller than the screen`);
      const els = (pin || s).querySelectorAll('h1, h2, h3, p, a, button, li, img, dl, address');
      for (const el of els) {
        if (el.closest('.sr-only, [aria-hidden="true"], dialog, .bikes-names, .hdr, .door:not(.is-open) .door-body, .cfg[data-open="false"]')) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
        // what a visitor can see: clipped by any parent that hides its overflow
        const rr = el.getBoundingClientRect();
        const r = { left: rr.left, right: rr.right, top: rr.top, bottom: rr.bottom };
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
          const o = getComputedStyle(p);
          if (o.overflow !== 'visible' || o.clipPath !== 'none') {
            const pr = p.getBoundingClientRect();
            r.left = Math.max(r.left, pr.left); r.right = Math.min(r.right, pr.right);
            r.top = Math.max(r.top, pr.top); r.bottom = Math.min(r.bottom, pr.bottom);
          }
        }
        if (r.right - r.left <= 0 || r.bottom - r.top <= 0 || rr.width === 0) continue;
        // text that a parent cuts off is a real problem; pictures cropped on purpose are not
        if (el.tagName !== 'IMG' && (rr.bottom > r.bottom + 2 || rr.right > r.right + 2) && !el.closest('.blogs-ring-cards, .offers, .doors, .door-art')) {
          out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} is cut off by its frame`);
        }
        const name = `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.split(' ')[0]}` : ''}`;
        if (r.bottom > Math.min(box.bottom, vh) + 2) out.push(`${name} sticks out at the bottom by ${Math.round(r.bottom - Math.min(box.bottom, vh))}px`);
        if (r.right > vw + 2 && !el.closest('.blogs-ring-cards, .offers, .doors')) out.push(`${name} sticks out at the right by ${Math.round(r.right - vw)}px`);
        if (r.left < -2 && !el.closest('.doors, .blogs-ring-cards, .offers')) out.push(`${name} sticks out at the left by ${Math.round(-r.left)}px`);
      }
      return [...new Set(out)].slice(0, 6);
    }, id);
    res.forEach((p) => problems.push(`${id}: ${p}`));
    if (SHOTS) {
      fs.mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS, `${w}x${h}-${id}.png`) });
    }
  }
  await ctx.close();
  return { size: `${w}x${h}`, problems, errors };
}

// Chrome draws with the graphics chip; SOFTWARE_GL=1 forces software drawing (for machines without one).
const GL_ARGS = ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(process.env.SOFTWARE_GL ? ['--use-angle=swiftshader'] : [])];
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: GL_ARGS,
});
const only = args.only ? SIZES.filter(([w, h]) => `${w}x${h}` === args.only) : SIZES;
let bad = 0;
for (const s of only) {
  const r = await checkSize(browser, s);
  if (r.problems.length || r.errors.length) bad++;
  console.log(`${r.size.padEnd(10)} ${r.problems.length ? 'FIX' : 'ok'}`);
  r.problems.forEach((p) => console.log(`   - ${p}`));
  r.errors.forEach((e) => console.log(`   ! ${e.slice(0, 200)}`));
}
await browser.close();
console.log(bad ? `\n${bad} size(s) need work.` : '\nEvery section fits every screen.');
process.exit(bad ? 1 : 0);
