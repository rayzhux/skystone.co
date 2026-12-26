// Checks of the site in a real browser: the building runs, the words are right, the page works without it too.
//
// Usage: node tools/check.mjs [base-url]     e.g. node tools/check.mjs https://skystone.co
//        SOFTWARE_GL=1 node tools/check.mjs  on a machine without a graphics card
// Terms that must never appear on the page can be added, one per line, to tools/banned.local.txt (not committed).
import fs from 'node:fs';
import { base, launch } from './lib.mjs';

const server = await base(process.argv[2]), BASE = server.url, errors = [], results = [];
const ok = (c, m) => results.push([!!c, m]);
const squash = (s) => s.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const built = (page) => page.waitForFunction(() => document.documentElement.classList.contains('built'), null, { timeout: 90000 });
const watch = (page, name) => { page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); }); };

const banned = ['construction', 'real estate', 'China', 'manufacturing', 'meteorite'];
const local = new URL('./banned.local.txt', import.meta.url);
if (fs.existsSync(local)) banned.push(...fs.readFileSync(local, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean));
const copy = {}; { let at = null; for (const l of fs.readFileSync(new URL('./copy.txt', import.meta.url), 'utf8').split('\n')) { if (/^\[.*\]$/.test(l)) copy[at = l.slice(1, -1)] = []; else if (at && l.trim()) copy[at].push(l.trim()); } }

const browser = await launch();
const visit = async (opts, path, name, fn) => { const ctx = await browser.newContext(opts), page = await ctx.newPage(); watch(page, name); try { await fn(page, await page.goto(BASE + path, { waitUntil: 'load' })); } catch (e) { ok(false, `${name}: ${e.message.split('\n')[0]}`); } await ctx.close(); };
// brings every room and every heading in, one window at a time, without waiting for the pictures between
const tour = (page) => page.evaluate(async () => {
  const B = window.__building, S = B.S; document.documentElement.style.scrollBehavior = 'auto'; window.requestAnimationFrame = () => 0; S.settled = true;
  const late = () => [...S.rooms.filter((r) => r.on && !r.room), ...S.cuts.filter((c) => c.on && !c.cut)].length;
  for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) { scrollTo(0, y); dispatchEvent(new Event('scroll')); await new Promise((f) => setTimeout(f, 120)); }
  for (let i = 0; i < 400 && late(); i++) { dispatchEvent(new Event('scroll')); await new Promise((f) => setTimeout(f, 50)); }
  const times = []; for (let y = 0; y <= document.documentElement.scrollHeight - innerHeight; y += 60) times.push(B.timeAt(y));
  return { late: late(), rooms: S.rooms.filter((r) => r.on).length, cuts: S.cuts.filter((c) => c.on).length, forward: times.every((t, i) => !i || t >= times[i - 1] - 1e-9), from: times[0], to: times[times.length - 1], gl: B.gl.getError() };
});

const wide = { viewport: { width: 1440, height: 900 } }, phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
await Promise.all([
  visit(wide, '/?live&noon&dpr=.5', 'desktop', async (page) => {
    await built(page); const r = await tour(page);
    ok(!r.late && r.rooms === 9 && r.cuts === 13, `desktop: ${r.rooms} rooms and ${r.cuts} carved texts arrive (${r.late} missing)`);
    ok(r.forward && r.from > 8 && r.from < 8.6 && r.to > 17 && r.to < 17.22, `the sun only moves forward, from ${r.from.toFixed(1)} to ${r.to.toFixed(1)} hours`); ok(r.gl === 0, 'no graphics errors');
    ok(/Open now|Closed/.test(await page.textContent('[data-office]')), `office status: "${(await page.textContent('[data-office]')).trim()}"`);
    await page.evaluate(() => { document.querySelector('[data-copy]').click(); }); await page.waitForTimeout(200);
    ok(/Copied|contact@skystone\.co/.test(await page.textContent('.copy-status')), 'copying the address gives an answer');
    await page.evaluate(() => { document.querySelector('[data-stage="2"]').dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' })); }); ok(await page.evaluate(() => window.__building.S.pick) === 12.9, 'pointing at a stage sends the shadow to its hour');
    const fonts = await page.evaluate(() => [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')))]); ok(fonts.includes('Geist') && fonts.includes('Hedvig Letters Serif'), `fonts loaded: ${fonts.join(', ')}`);
    ok(await page.evaluate(() => ['practice', 'services', 'process', 'clients', 'contact'].every((id) => document.getElementById(id) && document.querySelector(`.nav-links a[href="#${id}"]`))), 'every link in the navigation has a section');
    ok(await page.evaluate(() => document.querySelector('.contact .stone-btn-sun').getAttribute('href')) === 'mailto:contact@skystone.co', 'the email button writes to contact@skystone.co');
  }),
  visit(phone, '/?live&noon&dpr=.6', 'phone', async (page) => {
    await built(page); const r = await tour(page); ok(!r.late && r.rooms === 10, `phone: ${r.rooms} rooms arrive (${r.late} missing)`);
    await page.evaluate(() => scrollTo(0, 0)); await page.tap('.nav-menu'); ok(await page.getAttribute('.nav-menu', 'aria-expanded') === 'true' && await page.isVisible('.nav-links a[href="#process"]'), 'phone: the menu opens');
    await page.keyboard.press('Escape'); ok(await page.getAttribute('.nav-menu', 'aria-expanded') === 'false', 'phone: Escape closes the menu'); await page.tap('.nav-menu'); await page.tap('.nav-links a[href="#process"]'); await page.waitForTimeout(300);
    ok(await page.getAttribute('.nav-menu', 'aria-expanded') === 'false' && await page.evaluate(() => Math.abs(document.getElementById('process').getBoundingClientRect().top) < innerHeight), 'phone: a link closes the menu and goes there');
  }),
  visit({ ...wide, reducedMotion: 'reduce' }, '/', 'less motion', async (page) => {
    const s = await page.evaluate(() => ({ still: document.documentElement.dataset.still, seen: getComputedStyle(document.querySelector('.hall')).backgroundImage, cut: document.querySelectorAll('.is-cut').length })); ok(s.still === 'motion' && /hall\.webp/.test(s.seen) && !s.cut, 'less motion: still pictures, plain text');
    for (const [path, name] of [['/', 'home'], ['/privacy/', 'privacy'], ['/no-such-page', 'not found']]) {
      const res = await page.goto(BASE + path, { waitUntil: 'load' }), text = squash(await page.evaluate(() => { const c = document.body.cloneNode(true); c.querySelectorAll('script,style').forEach((e) => e.remove()); c.querySelectorAll('br,dt,dd,h1,h2,h3,p,li,a,div,span').forEach((e) => { if (e.tagName === 'BR' || !['A', 'SPAN'].includes(e.tagName)) e.append(' '); }); return c.textContent; })) + ' ' + squash(await page.evaluate(() => document.head.innerHTML));
      const gone = (copy[path] || copy['/404.html']).filter((l) => !text.includes(l)), hits = banned.filter((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\b|$)`, 'i').test(text));
      ok(!gone.length, `${name}: the approved words are all there${gone.length ? ` except: ${gone.join(' | ')}` : ''}`); ok(!hits.length, `${name}: no retired or excluded terms (${banned.length} checked${hits.length ? `: ${hits.join(', ')}` : ''})`);
      ok(res.status() === (path === '/no-such-page' ? 404 : 200), `${name}: status ${res.status()}`);
    }
  }),
  visit({ ...wide, javaScriptEnabled: false }, '/', 'no scripts', async (page) => { ok(await page.isVisible('h1') && await page.isVisible('#contact .stone-btn-sun') && !(await page.isVisible('.building')), 'no scripts: the page can be read and used'); }),
  ...[320, 390, 768, 1024, 1440, 2200].map((width) => visit({ viewport: { width, height: 800 }, reducedMotion: 'reduce' }, '/', `${width} wide`, async (page) => { const w = await page.evaluate(() => { const vw = document.documentElement.clientWidth, out = [...document.querySelectorAll('h1,h2,h3,p,dt,dd,a,button,span')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && !e.closest('.skip,.sr-only,.nav-links') && (b.right > vw + 1 || b.left < -1); }); return { over: document.documentElement.scrollWidth - vw, out: out.slice(0, 3).map((e) => e.textContent.trim().slice(0, 30)) }; }); ok(w.over <= 0 && !w.out.length, `${width} wide: nothing sticks out${w.out.length ? ` except ${w.out.join(', ')}` : ''}`); })),
]);
await browser.close();
{
  const b = await launch({ args: ['--disable-webgl', '--disable-webgl2'] }), page = await b.newPage(wide); await page.goto(`${BASE}/`, { waitUntil: 'load' });
  ok(await page.evaluate(() => document.documentElement.dataset.still) === 'graphics', 'no graphics card: still pictures'); await b.close();
}
await server.close();
for (const [c, m] of results) console.log((c ? 'PASS ' : 'FAIL ') + m);
console.log(errors.length ? `page errors:\n${errors.join('\n')}` : 'no page errors');
if (errors.length || results.some(([c]) => !c)) process.exit(1);
