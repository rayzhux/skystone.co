// Functional checks for the site and its stone, in a real browser. Run against the local build or the live site.
//
// Usage: node tools/check.mjs [base-url]     e.g. node tools/check.mjs https://skystone.co
//        ONLY=sizes,less node tools/check.mjs     only some of the groups, by function name
// Terms that must never appear on the page can be added, one per line, to tools/banned.local.txt (not committed).
import fs from 'node:fs';
import { base, launch, openStone, show } from './lib.mjs';

const server = await base(process.argv[2]);
const BASE = server.url;
let failed = 0;
const errors = [];
const ok = (c, m, more = '') => { if (!c) failed++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}${more === '' ? '' : `  (${more})`}`); };
const tick = (page, n, dt = 1 / 30) => page.evaluate(({ n, dt }) => { for (let i = 0; i < n; i++) window.__stone.tick(dt); window.__stone.render(); }, { n, dt });
// the slabs as they are drawn: place on the screen, figure, how far it has changed, how far it is turned
const slabs = (page) => page.evaluate(() => { const { places, now, step } = window.__stone, n = step(1, 1 / 60); return Array.from({ length: n }, (_, i) => { const d = places.data.subarray(i * 16, i * 16 + 16); return { x: d[0], y: d[1] - now.pad, w: d[2], h: d[3], turn: d[7], figure: d[9], t: d[10], light: d[11] }; }); });
// how far from the clean page a spot on the canvas is, 0 to 1
const colour = (page, x, y) => page.evaluate(({ x, y }) => {
  const { now, render } = window.__stone, c = document.getElementById('stone'), gl = c.getContext('webgl2'), k = c.width / now.w, px = new Uint8Array(4);
  render();
  gl.readPixels(Math.round(x * k), Math.round(c.height - (y + now.pad) * k), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return [...px].slice(0, 3);
}, { x, y });

// How clearly the words can be read: the contrast of each with what the canvas shows behind it. The least is returned.
const contrast = (page, selector) => page.evaluate((selector) => {
  const { now, render } = window.__stone, c = document.getElementById('stone'), gl = c.getContext('webgl2'), k = c.width / now.w, bar = document.querySelector('.bar').offsetHeight;
  const lin = (v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, light = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  render();
  let least = [99, ''];
  for (const el of document.querySelectorAll(selector)) {
    const text = document.createRange(), ink = light(...getComputedStyle(el).color.match(/[\d.]+/g).map(Number)), all = [];
    text.selectNodeContents(el);
    for (const r of text.getClientRects()) {
      if (r.width < 4 || r.top < bar || r.bottom > innerHeight) continue;
      const w = Math.max(1, Math.round(r.width * k)), h = Math.max(1, Math.round(r.height * k)), px = new Uint8Array(w * h * 4);
      gl.readPixels(Math.round(r.left * k), Math.round(c.height - (r.bottom + now.pad) * k), w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let i = 0; i < px.length; i += 28) { const L = light(px[i], px[i + 1], px[i + 2]); all.push((Math.max(L, ink) + 0.05) / (Math.min(L, ink) + 0.05)); }
    }
    const it = all.sort((a, b) => a - b)[Math.floor(all.length * 0.02)] ?? 99;
    if (it < least[0]) least = [it, el.textContent.trim().slice(0, 24)];
  }
  return least;
}, selector);

const banned = ['construction', 'real estate', 'China', 'manufacturing'];
const local = new URL('./banned.local.txt', import.meta.url);
if (fs.existsSync(local)) banned.push(...fs.readFileSync(local, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean));

const browser = await launch();
const size = { width: 1200, height: 700 };

async function wallAndServices() {
  const { page, context } = await openStone(browser, BASE, { query: 'h=16', viewport: size, errors });
  await tick(page, 2);
  const early = (await slabs(page)).filter((s) => s.figure <= 1);
  await tick(page, 100);
  const wall = await slabs(page), r = await page.evaluate(() => { const b = document.querySelector('[data-stone="wall"]').getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; });
  ok(early.every((s) => s.h < r[3] * 0.6) && wall.length === 5 && Math.abs(wall[0].h - r[3]) < 1 && Math.abs(wall[4].x + wall[4].w - r[0] - r[2]) < 2, 'the wall rises out of the floor and fills its place');
  const [dark, bright, page0] = [await colour(page, r[0] + 60, r[1] + 40), await colour(page, r[0] + r[2] * 0.6, r[1] + r[3] + 30), await colour(page, 20, 690)];
  ok(Math.max(...dark) < 120 && Math.min(...page0) > 245 && Math.min(...bright) < 240 && Math.max(...bright) > 225, 'and its light falls on the page', `stone ${dark}, light ${bright}, page ${page0}`);
  await show(page, '.disciplines', { offset: 420 });
  const half = await slabs(page);
  ok(half.some((s) => s.turn > 0.3) && half.some((s) => s.t > 0.1 && s.t < 0.95), 'on the way to the services the slabs turn and change');
  await show(page, '.disciplines', { offset: 100 });
  const there = (await slabs(page)).slice(0, 5), want = await page.evaluate(() => [...document.querySelectorAll('[data-stone="slab"]')].map((e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; }));
  ok(there.every((s, i) => s.figure === i + 1 && s.t === 1 && s.turn === 0 && Math.abs(s.x - want[i][0]) < 1.5 && Math.abs(s.w - want[i][2]) < 2 && Math.abs(s.h - want[i][3]) < 1.5), 'and each stands over its own discipline');
  const b = want[1];
  await page.mouse.move(b[0] + 20, b[1] + 60);
  await tick(page, 2);
  await page.mouse.move(b[0] + 120, b[1] + 120, { steps: 5 });
  await tick(page, 25);
  const lit = (await slabs(page))[1];
  ok(lit.light > 0.1 && lit.turn !== 0, 'a slab lights up and turns a little under the pointer');
  ok(await page.evaluate(() => window.__stone.fluid.uniforms().uGive === 1), 'and the stone gives');
  await page.mouse.move(5, 690);
  await tick(page, 700);
  ok(await page.evaluate(() => window.__stone.fluid.uniforms().uGive === 0), 'then comes to rest');
  await context.close();
}

async function processAndContact() {
  const { page, context } = await openStone(browser, BASE, { query: 'nointro&h=16', viewport: size, errors, permissions: ['clipboard-read', 'clipboard-write'] });
  const later = () => page.evaluate(() => document.querySelectorAll('.stages .is-later').length), seen = [];
  const span = await page.evaluate(() => document.getElementById('process').offsetHeight - innerHeight);
  for (const p of [0, 0.35, 0.65, 1]) { await show(page, '#process', { offset: -span * p }); seen.push(await later()); }
  ok(seen[0] === 3 && seen.at(-1) === 0 && seen.every((n, i) => !i || n <= seen[i - 1]), 'the light passes the four stages one by one', seen.join(', '));
  await show(page, '#contact');
  const worst = await contrast(page, '#contact h2, #contact .lede, #contact .btn-line, #contact dt, #contact dd');
  ok(worst[0] >= 4.5, 'the words on the contact wall stand out', `at least ${worst[0].toFixed(1)}:1, at “${worst[1]}”`);
  // the same place seen at rest, during a scroll and during a very fast one: how far the canvas reaches past the screen, and what it shows
  const views = await page.evaluate(() => {
    const { now, step } = window.__stone, c = document.getElementById('stone'), gl = c.getContext('webgl2'), k = c.width / now.w, y = scrollY, w = c.width, h = Math.round(innerHeight * k);
    const all = [[y - 400, y, y], [y - 40, y], [y - 400, y]].map((tops) => {
      for (const top of tops) { scrollTo({ top, behavior: 'instant' }); step(1, 0); }
      const px = new Uint8Array(w * h * 4), r = c.getBoundingClientRect();
      gl.readPixels(0, c.height - Math.round(now.pad * k) - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return { px, held: c.classList.contains('held'), above: -r.top, below: r.bottom - innerHeight };
    });
    return all.map(({ px, ...it }) => ({ ...it, other: px.reduce((n, v, i) => n + (Math.abs(v - all[0].px[i]) > 3), 0) / px.length }));
  });
  ok(views[1].below > views[0].below + 40 && views[1].above > 0 && !views[1].held && views[2].held && views.every((s) => s.other < 1e-3), 'a scroll is drawn ahead of, and the picture stays the same', views.map((s) => `${Math.round(s.below)} px${s.held ? ' held' : ''}, ${(s.other * 100).toFixed(2)}% other`).join('; '));
  await page.click('[data-copy]');
  await page.waitForTimeout(100);
  ok(await page.evaluate(() => navigator.clipboard.readText()) === 'contact@skystone.co' && /copied/.test(await page.textContent('[data-copy-note]')), 'the address can be copied');
  await context.close();
}

async function hours() {
  const desk = { ...size, words: [[0, '.eyebrow, h1, .more, .hour'], ['.disciplines', '.disciplines h3, .disciplines p', 100], ['#process', '#process :is(h2, h3, p)']] };
  const phone = { width: 390, height: 780, words: [[0, '.eyebrow, h1, .more, .hour'], ['.disciplines', '.disciplines h3, .disciplines p', 80], ['.stages', '.stages :is(h3, p)', 80]] };
  await Promise.all([desk, phone].map(async ({ words: places, ...viewport }) => {
    const { page, context } = await openStone(browser, BASE, { query: 'nointro&h=12', viewport, errors }), low = [];
    let least = [99, '', 0];
    for (const h of [2.5, 7, 8.5, 12.5, 16, 17.4, 18, 21]) {
      await page.evaluate((h) => { window.__stone.now.hour = h; }, h);
      for (const [where, sel, offset = 0] of places) {
        await show(page, where, { offset, frames: 2 });
        const c = await contrast(page, sel);
        if (c[0] < least[0]) least = [...c, h];
        if (c[0] < 4.5) low.push(`${c[0].toFixed(1)}:1 at ${h}, “${c[1]}”`);
      }
    }
    ok(!low.length, `every word stands out from its light at eight hours of the day, ${viewport.width} px wide`, low.join('; ') || `at least ${least[0].toFixed(1)}:1, at “${least[1]}”, hour ${least[2]}`);
    await context.close();
  }));
}

async function words() {
  const { page, context } = await openStone(browser, BASE, { query: 'nointro', viewport: size, errors });
  const text = await page.evaluate(() => document.body.innerText + ' ' + document.head.innerHTML);
  const hits = banned.filter((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\b|$)`, 'i').test(text));
  ok(!hits.length, `no retired or excluded terms on the page (${banned.length} checked)`, hits.join(', '));
  ok(text.includes('This website is for informational purposes only and does not constitute financial, legal, or investment advice.') && text.includes('Skystone Partners L.L.C-FZ') && text.includes('© 2024–2026'), 'legal copy is in place');
  ok(/Open now|Closed now/.test(await page.textContent('[data-office]')), 'office hours', (await page.textContent('[data-office]')).trim());
  ok(/Dubai, \d\d:\d\d/.test(await page.textContent('[data-hour]')), 'the wall says what lights it', (await page.textContent('[data-hour]')).trim());
  const fonts = await page.evaluate(() => [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')))]);
  ok(fonts.includes('Commissioner'), 'the typeface loads', fonts.join(', '));
  const outside = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => new URL(r.name).host).filter((h) => h !== location.host && !/^fonts\.(googleapis|gstatic)\.com$/.test(h) && !/cloudflareinsights/.test(h)));
  ok(!outside.length, 'nothing is loaded from anywhere the privacy page does not name', [...new Set(outside)].join(', '));
  const stores = await page.evaluate(() => [document.cookie, localStorage.length, sessionStorage.length].join());
  ok(stores === ',0,0', 'no cookies and nothing stored');
  await context.close();
}

async function sizes() {
  const spills = [];
  const { page, context } = await openStone(browser, BASE, { query: 'nointro&h=11', viewport: { width: 320, height: 640 }, errors });
  for (const width of [320, 390, 600, 768, 961, 1024, 1180, 1440, 2200]) {
    await page.setViewportSize({ width, height: 700 });
    await page.waitForTimeout(60);
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) spills.push(width);
  }
  ok(!spills.length, 'nothing spills sideways from 320 to 2200 px', spills.join(', '));
  await context.close();

  // left to run by itself, it changes its own resolution, and people resize windows: that must never show an empty canvas
  const ctx = await browser.newContext({ viewport: { width: 700, height: 500 } }), live = await ctx.newPage();
  live.on('pageerror', (e) => errors.push(e.message));
  await live.addInitScript(() => {
    const proto = HTMLCanvasElement.prototype, own = Object.getOwnPropertyDescriptor(proto, 'width'), draw = WebGL2RenderingContext.prototype.drawArrays;
    let empty = false;
    window.__resized = window.__blank = window.__frames = 0;
    Object.defineProperty(proto, 'width', { ...own, set(v) { own.set.call(this, v); if (this.id !== 'stone') return; empty = true; window.__resized++; queueMicrotask(() => { if (empty) window.__blank++; }); } });
    WebGL2RenderingContext.prototype.drawArrays = function (...a) { if (!this.getParameter(this.FRAMEBUFFER_BINDING)) { empty = false; window.__frames++; } return draw.apply(this, a); };
  });
  await live.goto(`${BASE}/?h=11`, { waitUntil: 'load' });
  await live.waitForFunction(() => document.documentElement.classList.contains('live'), null, { timeout: 30000 });
  for (const width of [640, 760, 700]) { await live.setViewportSize({ width, height: 500 }); await live.waitForTimeout(500); }
  await live.waitForFunction(() => window.__frames > 12, null, { timeout: 15000 }).catch(() => {});
  const [resized, blank, frames] = await live.evaluate(() => [window.__resized, window.__blank, window.__frames]);
  ok(frames > 12 && resized >= 3 && !blank, 'it runs by itself, and a new size never leaves it empty', `${frames} frames, ${resized} sizes, ${blank} empty`);
  await ctx.close();

  const small = await openStone(browser, BASE, { query: 'nointro&h=11', viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, errors }), p = small.page;
  await show(p, 0);
  await p.tap('[data-menu]');
  await p.waitForTimeout(400);
  ok(await p.getAttribute('[data-menu]', 'aria-expanded') === 'true' && await p.isVisible('.links a[href="#process"]'), 'the menu opens on a phone');
  await p.keyboard.press('Escape');
  await p.waitForSelector('.links a[href="#process"]', { state: 'hidden', timeout: 4000 }).catch(() => {});
  ok(!(await p.isVisible('.links a[href="#process"]')), 'Escape closes it');
  await p.tap('[data-menu]');
  await p.waitForTimeout(400);
  await p.tap('.links a[href="#process"]');
  await p.waitForTimeout(1200);
  const at = await p.evaluate(() => document.getElementById('process').getBoundingClientRect().top);
  ok(await p.getAttribute('[data-menu]', 'aria-expanded') === 'false' && Math.abs(at) < 200, 'following a link closes it and goes there', `${Math.round(at)} px from the top`);
  await small.context.close();
}

async function less() {
  const calm = await openStone(browser, BASE, { query: 'h=16', viewport: size, reducedMotion: 'reduce', errors });
  await tick(calm.page, 60);
  await show(calm.page, '.disciplines', { offset: 420 });
  ok((await slabs(calm.page)).every((s) => s.turn === 0) && await calm.page.evaluate(() => window.__stone.now.time === 0 && document.getElementById('process').offsetHeight < innerHeight * 1.6), 'reduced motion: the stone is still, nothing travels and nothing is pinned');
  await calm.context.close();

  const lost = await openStone(browser, BASE, { query: 'nointro&h=11', viewport: size, errors });
  await lost.page.evaluate(() => { const gl = document.getElementById('stone').getContext('webgl2'); window.__gl = gl.getExtension('WEBGL_lose_context'); window.__was = window.__stone; window.__gl.loseContext(); });
  await lost.page.waitForTimeout(300);
  ok(await lost.page.evaluate(() => document.documentElement.classList.contains('no-stone')), 'if the graphics are lost, pictures stand in for them');
  await lost.page.evaluate(() => window.__gl.restoreContext());
  await lost.page.waitForFunction(() => window.__stone !== window.__was, null, { timeout: 20000 }).catch(() => {});
  ok(await lost.page.evaluate(() => window.__stone !== window.__was && document.documentElement.className.includes('live') && !document.documentElement.className.includes('no-stone')), 'and they come back');
  await lost.context.close();

  const bare = await browser.newContext({ viewport: size }), page = await bare.newPage(), missing = [];
  page.on('response', (r) => { if (r.status() >= 400 && !/no-such-page/.test(r.url())) missing.push(r.url()); });
  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return /webgl/.test(kind) ? null : get.call(this, kind, ...a); }; });
  await page.goto(`${BASE}/`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  const stills = await page.evaluate(() => [...document.querySelectorAll('.stone')].filter((e) => !/stills\/[\w-]+\.jpg/.test(getComputedStyle(e).backgroundImage)).length);
  ok(stills === 0 && !(await page.isVisible('[data-hour]')), 'no WebGL: every slab has its picture, and nothing talks about the sun');
  const p = await page.goto(`${BASE}/privacy/`, { waitUntil: 'load' });
  ok(p.status() === 200 && /Privacy/.test(await page.textContent('h1')) && (await page.textContent('main')).includes('Cloudflare Web Analytics'), 'privacy page', p.status());
  const n = await page.goto(`${BASE}/no-such-page`, { waitUntil: 'load' });
  ok(n.status() === 404 && /isn’t here/.test(await page.textContent('h1')), 'unknown addresses are a 404', n.status());
  ok(!missing.length, 'no missing files', missing.join(', '));
  await bare.close();
}

const jobs = [wallAndServices, processAndContact, hours, words, sizes, less].filter((job) => !process.env.ONLY || process.env.ONLY.split(',').includes(job.name));
await Promise.all([0, 1, 2].map(async () => {
  while (jobs.length) { const job = jobs.shift(); try { await job(); } catch (e) { ok(false, `${job.name}: ${e.message.split('\n')[0]}`); } }
}));
await browser.close();
await server.close();
console.log(errors.length ? `page errors:\n${[...new Set(errors)].join('\n')}` : 'no page errors');
if (failed || errors.length) process.exit(1);
