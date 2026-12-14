// Tests the production build like a visitor would (prompt 27). Every step: pass or fail.
//
//   npm run build && npm start            (in another terminal)
//   node scripts/check-visit.mjs [--url http://localhost:3000] [--engine chromium|webkit]
//
// Set CHROME_PATH to use an installed Chrome. WebKit needs `npx playwright install webkit`.
import { chromium, webkit } from 'playwright';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const URL = arg('url', 'http://localhost:3000/');
const ENGINE = arg('engine', 'chromium');
const MENU = ['home', 'bikes', 'riders', 'types', 'engineering', 'blogs', 'trade', 'contact'];
const BIKES = ['1290-super-adventure-s', '1390-super-duke-r', '350-exc-f', '390-enduro-r', 'rc-390'];
const FINISHES = ['Factory orange', 'Stealth black', 'Podium white', 'Factory blue'];
const LOOKS = ['Studio', 'Sunset', 'Night'];

// ONLY="regex" reruns just the matching steps (the ride-in always runs; others depend on it)
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
const results = [];
const consoleErrors = [];
async function step(name, fn) {
  if (ONLY && !ONLY.test(name) && !/ride in/.test(name)) return;
  const t = Date.now();
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
  } catch (e) {
    results.push({ name, ok: false, err: String(e.message || e).split('\n')[0] });
    console.log(`FAIL  ${name}: ${String(e.message || e).split('\n')[0]}`);
  }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

async function open(browser, { w = 1440, h = 900, touch = false, reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch && w < 1000, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => consoleErrors.push(`${w}x${h}: ${e}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) consoleErrors.push(`${w}x${h}: ${m.text()}`); });
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => !document.querySelector('.pre') || getComputedStyle(document.querySelector('.pre')).opacity === '0', null, { timeout: 8000 });
  await page.waitForTimeout(400);
  return { ctx, page };
}

async function reset(page) {
  for (let i = 0; i < 3; i++) {
    const busy = await page.evaluate(() => !!document.querySelector('dialog[open]') || document.querySelector('.cfg')?.dataset.open === 'true');
    if (!busy) break;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(900);
  }
  await page.waitForTimeout(400);
}

const jump = (page, id, p = 0) => page.evaluate(([sid, prog]) => {
  const s = document.getElementById(sid);
  const y = s.getBoundingClientRect().top + window.scrollY + Math.max(0, s.offsetHeight - window.innerHeight) * prog;
  window.__jump(y);
}, [id, p]);
const landed = (page, id) => page.evaluate((sid) => {
  const r = document.getElementById(sid).getBoundingClientRect();
  return Math.abs(r.top) < 90 || (r.top <= 0 && r.bottom >= window.innerHeight - 2);
}, id);

// Chrome draws with the graphics chip; SOFTWARE_GL=1 forces software drawing (for machines without one).
const GL_ARGS = ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(process.env.SOFTWARE_GL ? ['--use-angle=swiftshader'] : [])];
const browser = await (ENGINE === 'webkit' ? webkit : chromium).launch({
  executablePath: ENGINE === 'chromium' ? process.env.CHROME_PATH || undefined : undefined,
  args: ENGINE === 'chromium' ? [...GL_ARGS, '--autoplay-policy=no-user-gesture-required'] : [],
});

// ---------------------------------------------------------------- laptop
{
  const { ctx, page } = await open(browser);
  for (const id of MENU) {
    await step(`header link "${id}" lands on its section`, async () => {
      await page.evaluate(() => window.scrollY > 400 && window.__jump(window.scrollY - 300));
      await page.waitForTimeout(300);
      await page.click(`.hdr-link[href="#${id}"]`, { force: true });
      await page.waitForTimeout(2400);
      expect(await landed(page, id), `not on #${id}`);
    });
  }
  for (const id of MENU.filter((m) => m !== 'contact')) {
    await step(`footer link "${id}" lands on its section`, async () => {
      await jump(page, 'contact');
      await page.waitForTimeout(500);
      await page.click(`.ft-links a[href="#${id}"]`, { force: true });
      await page.waitForTimeout(2600);
      expect(await landed(page, id), `not on #${id}`);
    });
  }
  await step('bikes ride in and park, names appear', async () => {
    await jump(page, 'bikes', 0.35);
    await page.waitForSelector('.bikes-names.is-parked', { timeout: 20000 });
  });
  for (const id of BIKES) {
    await step(`hover ${id}: name turns orange`, async () => {
      await reset(page);
      await page.waitForTimeout(1200); // the camera glides back to the line-up first
      await page.hover(`[data-bike="${id}"] .bike-hit`, { force: true });
      // allow for slow machines: the colour has to arrive within 4 s
      await page.waitForFunction((bid) => /255, 102, 0/.test(getComputedStyle(document.querySelector(`[data-bike="${bid}"] .bike-label-name`)).color), id, { timeout: 4000 }).catch(() => {});
      const c = await page.$eval(`[data-bike="${id}"] .bike-label-name`, (e) => getComputedStyle(e).color);
      if (!/255, 102, 0/.test(c)) {
        // say what is under the pointer, to tell a covered name from a slow one
        const under = await page.$eval(`[data-bike="${id}"] .bike-hit`, (e) => {
          const r = e.getBoundingClientRect();
          const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return `${at?.closest('[data-bike]')?.dataset.bike || at?.className || at?.tagName}; hovered: ${[...document.querySelectorAll(':hover')].pop()?.className}`;
        });
        expect(false, `colour ${c}; under the pointer: ${under}`);
      }
    });
    await step(`open ${id}, every finish and every look, go back`, async () => {
      await page.click(`[data-bike="${id}"] .bike-hit`, { force: true });
      await page.waitForSelector('.cfg[data-open="true"]', { timeout: 5000 });
      for (const f of FINISHES) {
        await page.click(`.cfg [aria-label="${f}"]`);
        await page.waitForTimeout(250);
        expect(await page.$eval(`.cfg [aria-label="${f}"]`, (e) => e.getAttribute('aria-checked')) === 'true', `${f} not chosen`);
      }
      for (const l of LOOKS) {
        await page.click(`.cfg-looks button:has-text("${l}")`);
        await page.waitForTimeout(250);
        expect(await page.$eval(`.cfg-looks button:has-text("${l}")`, (e) => e.getAttribute('aria-checked')) === 'true', `${l} not chosen`);
      }
      await page.click('.cfg-back');
      await page.waitForSelector('.cfg[data-open="false"]', { timeout: 8000 });
      await page.waitForTimeout(400);
      const back = await page.evaluate((bid) => document.activeElement?.closest(`[data-bike="${bid}"]`) != null, id);
      expect(back, 'focus did not return to the bike');
    });
  }
  await step('Escape closes the configurator', async () => {
    await reset(page);
    await page.waitForTimeout(1200);
    await page.click('[data-bike="rc-390"] .bike-hit', { force: true });
    await page.waitForSelector('.cfg[data-open="true"]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.cfg[data-open="false"]', { timeout: 8000 });
  });
  await step('add to cart, badge pops, view cart, edit, remove, empty cart', async () => {
    await reset(page);
    await page.waitForTimeout(1200);
    await page.click('[data-bike="350-exc-f"] .bike-hit', { force: true });
    await page.waitForSelector('.cfg[data-open="true"]');
    await page.click('.cfg [aria-label="Factory orange"]');
    await page.click('.cfg-actions .btn');
    await page.waitForTimeout(300);
    expect((await page.textContent('.hdr-badge')).trim() === '1', 'badge is not 1');
    expect((await page.textContent('.cfg-actions .btn')).includes('View cart'), 'button did not become View cart');
    await page.click('.cfg-actions .btn');
    await page.waitForSelector('dialog.cart[open]');
    await page.click('.cart-actions button:has-text("Edit")');
    await page.waitForTimeout(900);
    expect(await page.$eval('.cfg [aria-label="Factory orange"]', (e) => e.getAttribute('aria-checked')) === 'true', 'edit did not restore the finish');
    await page.click('.hdr-icon[aria-label^="Cart"]', { force: true }).catch(() => {});
    await page.evaluate(() => document.querySelector('.cfg-actions .btn')?.click());
    await page.waitForSelector('dialog.cart[open]');
    await page.click('.cart-actions button:has-text("Remove")');
    await page.waitForSelector('.cart-empty');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.cfg[data-open="false"]', { timeout: 8000 });
  });
  for (const room of ['Dirt', 'Track', 'Street', 'Trust']) {
    await step(`gallery room plate "${room}" walks there`, async () => {
      await reset(page);
      if (room === 'Dirt') { await jump(page, 'riders', 0.5); await page.waitForTimeout(1500); }
      await page.click(`.riders-room:has-text("${room}")`);
      await page.waitForTimeout(6500);
      expect(await page.$eval(`.riders-room:has-text("${room}")`, (e) => e.getAttribute('aria-current')) === 'true', 'plate not lit');
    });
  }
  for (const id of BIKES) {
    await step(`corridor bike ${id} opens in the configurator`, async () => {
      await reset(page);
      await jump(page, 'riders', 0.4);
      await page.waitForTimeout(600);
      await page.evaluate((bid) => [...document.querySelectorAll('#riders .sr-only button')].find((b) => b.textContent.includes(document.querySelector(`[data-bike="${bid}"]`).querySelector('.roll .sr-only').textContent))?.click(), id);
      await page.waitForSelector('.cfg[data-open="true"]', { timeout: 6000 });
      await page.waitForTimeout(800); // the slats finish their sweep
      await page.keyboard.press('Escape');
      await page.waitForSelector('.cfg[data-open="false"]', { timeout: 8000 });
    });
  }
  await step('every door and every model', async () => {
    await reset(page);
    await jump(page, 'types');
    await page.waitForTimeout(900);
    const doors = await page.$$('.door');
    for (let i = 0; i < doors.length; i++) {
      await page.hover(`.door:nth-child(${i + 1})`, { force: true });
      await page.waitForFunction((n) => document.querySelector(`.door:nth-child(${n})`).classList.contains('is-open'), i + 1, { timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(900); // the doors slide for 0.8 s
      expect(await page.$eval(`.door:nth-child(${i + 1})`, (e) => e.classList.contains('is-open')), `door ${i + 1} did not open`);
      const models = await page.$$(`.door:nth-child(${i + 1}) .door-model`);
      for (let k = 0; k < models.length; k++) {
        await page.click(`.door:nth-child(${i + 1}) li:nth-child(${k + 1}) .door-model`);
        expect(await page.$eval(`.door:nth-child(${i + 1}) li:nth-child(${k + 1}) .door-model`, (e) => e.getAttribute('aria-pressed')) === 'true', 'model not on');
      }
    }
  });
  await step('reel wheel: next, previous, pause, drag', async () => {
    await reset(page);
    await jump(page, 'blogs');
    await page.waitForTimeout(800);
    const before = await page.$eval('.reel-card', (e) => e.style.transform);
    await page.click('button[aria-label="Next reel"]');
    await page.waitForTimeout(900);
    await page.click('button[aria-label="Previous reel"]');
    await page.waitForTimeout(900);
    await page.click('.blogs-pause button');
    expect(await page.$eval('.blogs-pause button', (e) => e.getAttribute('aria-pressed')) === 'true', 'pause not pressed');
    await page.click('.blogs-pause button');
    const box = await page.$eval('.blogs-stage', (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(box.x, box.y);
    await page.mouse.down();
    await page.mouse.move(box.x - 260, box.y, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(900);
    const after = await page.$eval('.reel-card', (e) => e.style.transform);
    expect(before !== after, 'the wheel did not move');
    expect(!(await page.$('dialog.viewer[open]')), 'a drag opened a reel');
  });
  await step('reel viewer: open, skip, pause, mute, close', async () => {
    await page.click('.reel-card.is-mid .reel-btn', { force: true });
    await page.waitForSelector('dialog.viewer[open]');
    const t0 = await page.textContent('.viewer-title');
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(500);
    expect((await page.textContent('.viewer-title')) !== t0, 'did not skip');
    await page.keyboard.press(' ');
    await page.waitForTimeout(200);
    expect(await page.$('.viewer-top button[aria-label="Play"]'), 'did not pause');
    await page.keyboard.press('m');
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    expect(!(await page.$('dialog.viewer[open]')), 'did not close');
  });
  await step('keyboard only: tab to Bikes and press Enter', async () => {
    await page.evaluate(() => window.__jump(0));
    await page.waitForTimeout(400);
    await page.focus('.hdr-logo');
    let found = false;
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      if (await page.evaluate(() => document.activeElement?.getAttribute('href') === '#bikes')) { found = true; break; }
    }
    expect(found, 'Bikes link not reachable by Tab');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(2400);
    expect(await landed(page, 'bikes'), 'Enter did not move to the bikes');
  });
  await ctx.close();
}

// ---------------------------------------------------------------- phone
{
  const { ctx, page } = await open(browser, { w: 390, h: 844, touch: true });
  for (const id of MENU) {
    await step(`phone menu "${id}" lands on its section`, async () => {
      await page.click('.hdr-burger', { force: true });
      await page.waitForSelector('.sheet[data-open="true"]');
      await page.click(`.sheet a[href="#${id}"]`);
      await page.waitForTimeout(2200);
      expect(await landed(page, id), `not on #${id}`);
    });
  }
  await step('phone: tap a bike opens the configurator, nothing scrolls', async () => {
    await jump(page, 'bikes', 0.35);
    await page.waitForSelector('.bikes-names.is-parked', { timeout: 20000 });
    await page.tap('[data-bike="1390-super-duke-r"] .bike-hit', { force: true });
    await page.waitForSelector('.cfg[data-open="true"]');
    await page.waitForTimeout(1200);
    const over = await page.$eval('.cfg', (e) => e.scrollHeight - e.clientHeight);
    expect(over <= 1, `panel scrolls by ${over}px`);
    await page.tap('.cfg-back');
    await page.waitForSelector('.cfg[data-open="false"]');
  });
  await step('phone turned on its side half way down the page', async () => {
    await jump(page, 'types');
    await page.waitForTimeout(600);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(1500);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(wide <= 1, `page is ${wide}px too wide`);
    const tall = await page.evaluate(() => document.getElementById('types').offsetHeight - window.innerHeight);
    expect(tall <= 1, `types is ${tall}px taller than the screen`);
  });
  await ctx.close();
}

// ---------------------------------------------------------------- tablet
{
  const { ctx, page } = await open(browser, { w: 820, h: 1180, touch: true });
  for (const id of MENU) {
    await step(`tablet menu "${id}" lands on its section`, async () => {
      await page.tap('.hdr-burger');
      await page.waitForSelector('.sheet[data-open="true"]');
      await page.tap(`.sheet a[href="#${id}"]`);
      await page.waitForTimeout(2200);
      expect(await landed(page, id), `not on #${id}`);
    });
  }
  await step('tablet: tap a bike, pick a finish and a look, back', async () => {
    await jump(page, 'bikes', 0.35);
    await page.waitForSelector('.bikes-names.is-parked', { timeout: 20000 });
    await page.tap('[data-bike="350-exc-f"] .bike-hit', { force: true });
    await page.waitForSelector('.cfg[data-open="true"]');
    await page.waitForTimeout(1200);
    await page.tap(`.cfg [aria-label="${FINISHES[1]}"]`);
    await page.tap(`.cfg-looks button:has-text("${LOOKS[2]}")`);
    await page.waitForTimeout(300);
    expect(await page.$eval(`.cfg [aria-label="${FINISHES[1]}"]`, (e) => e.getAttribute('aria-checked')) === 'true', 'finish not chosen');
    const over = await page.$eval('.cfg', (e) => e.scrollHeight - e.clientHeight);
    expect(over <= 1, `panel scrolls by ${over}px`);
    await page.tap('.cfg-back');
    await page.waitForSelector('.cfg[data-open="false"]', { timeout: 8000 });
  });
  await step('tablet: tap every door open', async () => {
    await reset(page);
    await jump(page, 'types');
    await page.waitForTimeout(900);
    const n = (await page.$$('.door')).length;
    for (let i = 0; i < n; i++) {
      await page.tap(`.door:nth-child(${i + 1}) .door-name`);
      await page.waitForFunction((n) => document.querySelector(`.door:nth-child(${n})`).classList.contains('is-open'), i + 1, { timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(900);
      expect(await page.$eval(`.door:nth-child(${i + 1})`, (e) => e.classList.contains('is-open')), `door ${i + 1} did not open`);
    }
  });
  await step('tablet: tap a reel open, close it', async () => {
    await jump(page, 'blogs');
    await page.waitForTimeout(800);
    await page.tap('.reel-card.is-mid .reel-btn', { force: true });
    await page.waitForSelector('dialog.viewer[open]');
    await page.waitForTimeout(600);
    await page.tap('.viewer-top button[aria-label="Close"]');
    await page.waitForTimeout(600);
    expect(!(await page.$('dialog.viewer[open]')), 'did not close');
  });
  await step('tablet turned to landscape: nothing too wide or too tall', async () => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.waitForTimeout(1500);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(wide <= 1, `page is ${wide}px too wide`);
    const tall = await page.evaluate(() => document.getElementById('blogs').offsetHeight - window.innerHeight);
    expect(tall <= 1, `the reels are ${tall}px taller than the screen`);
  });
  await ctx.close();
}

// ---------------------------------------------------------------- reduced motion
{
  const { ctx, page } = await open(browser, { reduced: true });
  await step('reduced motion: no Lenis, text already there, intro skipped', async () => {
    expect(await page.evaluate(() => !document.documentElement.classList.contains('lenis')), 'Lenis is running');
    const t = await page.$eval('.hero-msg[data-on="true"] .hl-ch', (e) => getComputedStyle(e).transform);
    expect(t === 'none', `letters still moving: ${t}`);
  });
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} steps passed${consoleErrors.length ? `, ${consoleErrors.length} console error(s):` : ', no console errors.'}`);
consoleErrors.slice(0, 20).forEach((e) => console.log(`  ! ${e.slice(0, 220)}`));
process.exit(failed.length || consoleErrors.length ? 1 : 0);
