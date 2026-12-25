// Functional checks for the site and its artwork, in a real browser. Run against the local build or the live site.
//
// Usage: node tools/check.mjs [base-url]     e.g. node tools/check.mjs https://skystone.co
// Terms that must never appear on the page can be added, one per line, to tools/banned.local.txt (not committed).
import fs from 'node:fs';
import { base, launch, openArt, show } from './lib.mjs';

const server = await base(process.argv[2]);
const BASE = server.url;
let failed = 0;
const errors = [];
const ok = (c, m, more = '') => { if (!c) failed++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}${more === '' ? '' : `  (${more})`}`); };
const tick = (page, n, dt = 1 / 30) => page.evaluate(({ n, dt }) => { for (let i = 0; i < n; i++) window.__art.tick(dt); window.__art.step(1); }, { n, dt });
const hour = (page) => page.evaluate(() => window.__art.ctx.sky.hour);
const sunAt = (page) => page.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('[data-sun]')).transform); return [m.e, m.f]; });
const near = (a, b, by = 0.05) => Math.abs(a - b) < by;

const banned = ['construction', 'real estate', 'China', 'manufacturing'];
const local = new URL('./banned.local.txt', import.meta.url);
if (fs.existsSync(local)) banned.push(...fs.readFileSync(local, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean));

const browser = await launch();
const size = { width: 900, height: 600 };

async function sunAndClock() {
  const { page, context } = await openArt(browser, BASE, { query: 'nointro&seed=7&h=11', viewport: size, errors });
  await show(page);
  const start = await hour(page), [x, y] = await sunAt(page), read = await page.textContent('[data-clock-time]');
  await page.mouse.move(x + 4, y + 4);
  await page.mouse.down();
  await page.mouse.move(x + 154, y + 20, { steps: 4 });
  await tick(page, 30);
  const later = await hour(page), [x1] = await sunAt(page);
  ok(later > start + 1, 'dragging the sun moves the day on', `${start.toFixed(2)} -> ${later.toFixed(2)}`);
  ok(near(x1 - x, 150, 12), 'and it stays under the hand');
  ok((await page.textContent('[data-clock-time]')) !== read, 'the clock follows');
  await page.mouse.up();
  await page.click('[data-clock]');
  await tick(page, 200);
  ok(near(await hour(page), start), 'the clock button goes back to now');
  await page.focus('[data-sun]');
  await page.keyboard.press('ArrowRight'); await tick(page, 120);
  const a = await hour(page);
  await page.keyboard.press('PageUp'); await tick(page, 120);
  const b = await hour(page);
  await page.keyboard.press('Home'); await tick(page, 200);
  ok(near(a, start + 0.25) && near(b, start + 2.25) && near(await hour(page), start), 'arrow keys, Page Up and Home work the sun');
  const said = await page.getAttribute('[data-sun]', 'aria-valuetext');
  ok(/^\d\d:\d\d, \w/.test(said), 'the slider says the time in words', said);

  const t = await page.evaluate(() => window.__art.ctx.time);
  await page.click('[data-still]');
  await tick(page, 60);
  ok(await page.getAttribute('[data-still]', 'aria-pressed') === 'true' && await page.evaluate(() => window.__art.ctx.time) - t < 0.05, 'the still button stops the artwork');

  await page.click('[data-sound]');
  await page.waitForFunction(() => window.__art.ctx.sound, null, { timeout: 5000 }).catch(() => {});
  ok(await page.getAttribute('[data-sound]', 'aria-pressed') === 'true' && await page.evaluate(() => !!window.__art.ctx.sound), 'sound turns on when asked for');
  await page.click('[data-sound]');
  ok(await page.evaluate(() => !window.__art.ctx.sound), 'and off');
  await context.close();
}

async function pieces() {
  const { page, context } = await openArt(browser, BASE, { query: 'nointro&seed=7&h=16', viewport: size, errors });
  for (const [id, name, seconds] of [['investment-advisory', 'hold', 7], ['management-consulting', 'comb', 7], ['programme-management', 'conduct', 8], ['implementation-oversight', 'set', 9], ['strategic-insights', 'look', 5]]) {
    await show(page, `#${id}`);
    await page.evaluate((n) => document.querySelector(`[data-show="${n}"]`).click(), name);
    await tick(page, Math.round(seconds * 24), 1 / 24);
    const p = await page.evaluate((n) => +getComputedStyle(document.querySelector(`[data-scene="${n}"]`)).getPropertyValue('--p') || 0, name);
    ok(p > 0.9, `"Show me" works for ${name}`, `${Math.round(p * 100)}% of the word`);
  }
  ok(await page.evaluate(() => document.querySelectorAll('[data-index] .is-done').length) >= 4, 'words brought out are marked in the index');
  await context.close();
}

async function sharing() {
  const { page, context } = await openArt(browser, BASE, { query: 'nointro&seed=7&h=11', viewport: size, errors, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  await show(page, '[data-keep]', 30);
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-save]')]);
  const png = fs.readFileSync(await file.path());
  ok(png.readUInt32BE(16) === 1080 && png.readUInt32BE(20) === 1350, 'the stone can be kept as a picture', file.suggestedFilename());
  await page.click('[data-link]');
  await page.waitForTimeout(150);
  const link = await page.evaluate(() => navigator.clipboard.readText());
  ok(/\/#stone-[0-9a-z]{12}$/.test(link), 'and as a link', link);
  await page.click('[data-copy]');
  await page.waitForTimeout(100);
  ok(await page.evaluate(() => navigator.clipboard.readText()) === 'contact@skystone.co', 'the address can be copied');
  await context.close();

  const guest = await openArt(browser, BASE, { query: `nointro&seed=99&h=11#${link.split('#')[1]}`, viewport: size, errors });
  await show(guest.page, '[data-keep]', 20);
  ok(/Someone/.test(await guest.page.textContent('[data-stone-title]')) && await guest.page.isVisible('[data-own]'), 'the link opens on that stone', await guest.page.textContent('[data-stone-name]'));
  await guest.context.close();
}

async function words() {
  const { page, context } = await openArt(browser, BASE, { query: 'nointro&still', errors });
  const text = await page.evaluate(() => document.body.innerText + ' ' + document.head.innerHTML);
  const hits = banned.filter((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\b|$)`, 'i').test(text));
  ok(!hits.length, `no retired or excluded terms on the page (${banned.length} checked)`, hits.join(', '));
  ok(text.includes('This website is for informational purposes only and does not constitute financial, legal, or investment advice.') && text.includes('Skystone Partners L.L.C-FZ') && text.includes('© 2024–2026'), 'legal copy is in place');
  ok(/Open now|Closed now/.test(await page.textContent('[data-office]')), 'office hours', (await page.textContent('[data-office]')).trim());
  const fonts = await page.evaluate(() => [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')))]);
  ok(fonts.includes('Geist') && fonts.includes('Marcellus'), 'both typefaces load', fonts.join(', '));
  const outside = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => new URL(r.name).host).filter((h) => h !== location.host && !/^fonts\.(googleapis|gstatic)\.com$/.test(h) && !/cloudflareinsights/.test(h)));
  ok(!outside.length, 'nothing is loaded from anywhere the privacy page does not name', [...new Set(outside)].join(', '));
  const off = await page.evaluate(() => {
    const { zones, tick, ctx } = window.__art, z = zones.at(-1);
    scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    tick(1 / 30);
    const r = z.art.getBoundingClientRect();
    return Math.abs((1 - z.base - (z.frame.y0 + z.frame.y1) / 2) * ctx.view.h - (r.top + r.bottom) / 2);
  });
  ok(off < 2, 'at the foot of the page the visitor’s stone is still beside its words', `${off.toFixed(1)} px off`);
  await context.close();
}

async function small() {
  const { page, context } = await openArt(browser, BASE, { query: 'nointro&seed=7&h=11', viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, errors });
  await show(page);
  await page.tap('[data-menu]');
  await page.waitForTimeout(400);
  ok(await page.getAttribute('[data-menu]', 'aria-expanded') === 'true' && await page.isVisible('.links a[href="#process"]'), 'the menu opens on a phone');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.links a[href="#process"]', { state: 'hidden', timeout: 4000 }).catch(() => {});
  ok(!(await page.isVisible('.links a[href="#process"]')), 'Escape closes it');
  await page.tap('[data-menu]');
  await page.waitForTimeout(400);
  await page.tap('.links a[href="#process"]');
  await page.waitForTimeout(400);
  ok(await page.getAttribute('[data-menu]', 'aria-expanded') === 'false', 'and so does following a link');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing spills sideways');
  await context.close();
}

async function less() {
  const calm = await openArt(browser, BASE, { query: 'seed=7&h=17.2', viewport: size, reducedMotion: 'reduce', errors });
  ok(await calm.page.evaluate(() => window.__art.ctx.still && document.documentElement.classList.contains('settled')), 'reduced motion: the artwork begins still, without its opening');
  await calm.context.close();

  const lost = await openArt(browser, BASE, { query: 'nointro&seed=7&h=11', viewport: size, errors });
  await lost.page.evaluate(() => { window.__gl = window.__art.ctx.gl.getExtension('WEBGL_lose_context'); window.__was = window.__art; window.__gl.loseContext(); });
  await lost.page.waitForTimeout(300);
  ok(!(await lost.page.evaluate(() => document.documentElement.classList.contains('live'))), 'if the graphics are lost, the page stands in for them');
  await lost.page.evaluate(() => window.__gl.restoreContext());
  await lost.page.waitForFunction(() => window.__art !== window.__was, null, { timeout: 20000 }).catch(() => {});
  ok(await lost.page.evaluate(() => window.__art !== window.__was && document.documentElement.classList.contains('live')), 'and they come back');
  await lost.context.close();

  const bare = await browser.newContext({ viewport: size });
  const page = await bare.newPage();
  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return /webgl/.test(kind) ? null : get.call(this, kind, ...a); }; });
  await page.goto(`${BASE}/`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  ok(await page.evaluate(() => document.documentElement.classList.contains('no-art')) && !(await page.isVisible('[data-sun]')) && !(await page.isVisible('[data-tools]')) && !(await page.isVisible('[data-keep]')), 'no WebGL: a picture instead, and no controls for what is not there');
  const p = await page.goto(`${BASE}/privacy/`, { waitUntil: 'load' });
  ok(p.status() === 200 && /Privacy/.test(await page.textContent('h1')), 'privacy page', p.status());
  const n = await page.goto(`${BASE}/no-such-page`, { waitUntil: 'load' });
  ok(n.status() === 404 && /isn’t here/.test(await page.textContent('h1')), 'unknown addresses are a 404', n.status());
  await bare.close();
}

const jobs = [sunAndClock, pieces, sharing, words, small, less];
await Promise.all([0, 1, 2].map(async () => {
  while (jobs.length) { const job = jobs.shift(); try { await job(); } catch (e) { ok(false, `${job.name}: ${e.message.split('\n')[0]}`); } }
}));
await browser.close();
await server.close();
console.log(errors.length ? `page errors:\n${errors.join('\n')}` : 'no page errors');
if (failed || errors.length) process.exit(1);
